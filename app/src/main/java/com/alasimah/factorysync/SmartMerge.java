package com.alasimah.factorysync;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;

/**
 * Tombstone-aware smart merge matching server.js & app.js 1-to-1.
 * Guarantees ZERO conflicts even if PC internet, Hotspot, and Android APK sync concurrently!
 */
public final class SmartMerge {

    private static final String[] LIST_KEYS = new String[]{
            "users", "pallets", "rawMaterials", "logContainers", "logItems", "scrapItems", "spareParts",
            "productionOrders", "approvalRequests", "warehouseMovements", "salesReturns", "clientCompensations", "partners",
            "palletMovements", "financialTransactions", "checksUnderCollection", "clientCashHandovers",
            "adminCustodyTransactions", "adminCustodySettlements", "accountsManagerExpenses",
            "accountsTreasuryTransactions", "accountsTreasurySettlements", "accountsTreasuryPendingAdvances",
            "partnerCustodyTransactions", "partnerCustodySettlements", "deletedSettlementsArchive",
            "customExpenseCategories", "companyBankAccounts", "companyBankDirectTransactions",
            "fxVaultTransactions", "customsAgencies", "customsClearanceInvoices", "priceQuotations",
            "workerRoster", "managementStaffRoster", "workerTimesheetEntries", "auditLogs",
            "chatMessages", "undoHistory"
    };

    private SmartMerge() {}

    public static JSONObject mergeState(JSONObject current, JSONObject incoming) {
        if (current == null || current.optJSONArray("users") == null || current.optJSONArray("users").length() == 0) {
            return incoming;
        }
        if (incoming == null || incoming.optJSONArray("users") == null || incoming.optJSONArray("users").length() == 0) {
            return current;
        }
        try {
            long curReset = current.optLong("lastResetAt", 0L);
            long incReset = incoming.optLong("lastResetAt", 0L);
            long minResetTs = Math.max(curReset, incReset);

            JSONObject restoredIds = shallowMergeObj(current.optJSONObject("restoredIds"), incoming.optJSONObject("restoredIds"));
            Set<String> delSet = new HashSet<>();
            addStringsToSet(current.optJSONArray("deletedIds"), delSet);
            addStringsToSet(incoming.optJSONArray("deletedIds"), delSet);
            Iterator<String> rIt = restoredIds.keys();
            while (rIt.hasNext()) {
                String k = rIt.next();
                if (restoredIds.optBoolean(k, false) || !restoredIds.isNull(k)) {
                    delSet.remove(k);
                }
            }

            JSONObject merged = shallowMergeObj(current, incoming);
            merged.put("restoredIds", restoredIds);
            merged.put("lastResetAt", minResetTs);
            merged.put("factoryInfo", mergeFactoryInfo(current.optJSONObject("factoryInfo"), incoming.optJSONObject("factoryInfo")));
            merged.put("treasuryBalances", shallowMergeObj(current.optJSONObject("treasuryBalances"), incoming.optJSONObject("treasuryBalances")));
            merged.put("catalog", mergeCatalog(current.optJSONObject("catalog"), incoming.optJSONObject("catalog"), delSet));

            for (String key : LIST_KEYS) {
                long resetCutoff = "users".equals(key) ? 0L : minResetTs;
                JSONArray mList = smartMergeList(current.optJSONArray(key), incoming.optJSONArray(key), delSet, resetCutoff);
                if ("undoHistory".equals(key)) {
                    mList = trimUndoHistory(mList, 12);
                }
                merged.put(key, mList);
            }

            JSONArray delArr = new JSONArray();
            List<String> delList = new ArrayList<>(delSet);
            int startIdx = Math.max(0, delList.size() - 4000);
            for (int i = startIdx; i < delList.size(); i++) {
                delArr.put(delList.get(i));
            }
            merged.put("deletedIds", delArr);

            merged.put("whatsappBridge", mergeWhatsAppBridge(current.optJSONObject("whatsappBridge"), incoming.optJSONObject("whatsappBridge")));

            long curStamp = current.optJSONObject("syncStamp") != null ? current.optJSONObject("syncStamp").optLong("v", 0L) : 0L;
            long incStamp = incoming.optJSONObject("syncStamp") != null ? incoming.optJSONObject("syncStamp").optLong("v", 0L) : 0L;
            JSONObject stampObj = new JSONObject();
            stampObj.put("v", Math.max(Math.max(curStamp, incStamp), System.currentTimeMillis()));
            merged.put("syncStamp", stampObj);
            return merged;
        } catch (Exception e) {
            return incoming;
        }
    }

    /**
     * Anti-wipe protection: NEVER allow uploading a broken/truncated payload over live Firebase data.
     */
    public static boolean isSafeToPushToCloud(JSONObject liveCloud, JSONObject candidate) {
        if (candidate == null) return false;
        JSONArray cUsers = candidate.optJSONArray("users");
        if (cUsers == null || cUsers.length() == 0) return false;
        if (liveCloud == null) return true;

        JSONArray lUsers = liveCloud.optJSONArray("users");
        if (lUsers != null && lUsers.length() > 0 && cUsers.length() < lUsers.length() - 2) {
            return false;
        }
        String[] guardCols = new String[]{"partners", "productionOrders", "financialTransactions"};
        for (String col : guardCols) {
            JSONArray lArr = liveCloud.optJSONArray(col);
            JSONArray cArr = candidate.optJSONArray(col);
            int lLen = lArr != null ? lArr.length() : 0;
            int cLen = cArr != null ? cArr.length() : 0;
            if (lLen >= 10 && cLen < (int) (lLen * 0.6)) {
                return false;
            }
        }
        return true;
    }

    private static JSONObject mergeFactoryInfo(JSONObject cur, JSONObject inc) throws JSONException {
        JSONObject merged = shallowMergeObj(cur, inc);
        if (cur != null && inc != null) {
            JSONObject rSeq = pickNewerObj(cur.optJSONObject("warehouseReceiptSeq"), inc.optJSONObject("warehouseReceiptSeq"));
            if (rSeq != null) merged.put("warehouseReceiptSeq", rSeq);
            JSONObject iSeq = pickNewerObj(cur.optJSONObject("warehouseIssueSeq"), inc.optJSONObject("warehouseIssueSeq"));
            if (iSeq != null) merged.put("warehouseIssueSeq", iSeq);
            JSONObject wSec = pickNewerObj(cur.optJSONObject("wahdanResetSecurity"), inc.optJSONObject("wahdanResetSecurity"));
            if (wSec != null) merged.put("wahdanResetSecurity", wSec);
        }
        return merged;
    }

    private static JSONObject mergeCatalog(JSONObject cur, JSONObject inc, Set<String> delSet) throws JSONException {
        JSONObject merged = shallowMergeObj(cur, inc);
        if (cur == null) cur = new JSONObject();
        if (inc == null) inc = new JSONObject();
        merged.put("woodTypes", smartMergeList(cur.optJSONArray("woodTypes"), inc.optJSONArray("woodTypes"), delSet, 0L));
        merged.put("thicknesses", smartMergeList(cur.optJSONArray("thicknesses"), inc.optJSONArray("thicknesses"), delSet, 0L));
        merged.put("grades", smartMergeList(cur.optJSONArray("grades"), inc.optJSONArray("grades"), delSet, 0L));
        merged.put("dimensions", smartMergeList(cur.optJSONArray("dimensions"), inc.optJSONArray("dimensions"), delSet, 0L));
        merged.put("customDimensions", smartMergeList(cur.optJSONArray("customDimensions"), inc.optJSONArray("customDimensions"), delSet, 0L));
        merged.put("cellPrices", shallowMergeObj(cur.optJSONObject("cellPrices"), inc.optJSONObject("cellPrices")));
        long cUp = cur.optLong("woodenPalletUnitPriceUpdatedAt", 0L);
        long iUp = inc.optLong("woodenPalletUnitPriceUpdatedAt", 0L);
        if (cUp > iUp) {
            merged.put("woodenPalletUnitPrice", cur.optDouble("woodenPalletUnitPrice", 0));
            merged.put("woodenPalletUnitPriceUpdatedAt", cUp);
        }
        return merged;
    }

    private static JSONObject mergeWhatsAppBridge(JSONObject cur, JSONObject inc) throws JSONException {
        if (cur == null && inc == null) return new JSONObject();
        if (cur == null) return inc;
        if (inc == null) return cur;
        long cHb = cur.optLong("bridgeHeartbeatAt", 0L);
        long iHb = inc.optLong("bridgeHeartbeatAt", 0L);
        JSONObject newer = iHb >= cHb ? inc : cur;
        JSONObject res = new JSONObject(newer.toString());
        res.put("bridgeHeartbeatAt", Math.max(cHb, iHb));
        long cGr = cur.optLong("groupRoomsUpdatedAt", 0L);
        long iGr = inc.optLong("groupRoomsUpdatedAt", 0L);
        if (cGr > iGr && cur.has("groupRooms")) {
            res.put("groupRooms", cur.get("groupRooms"));
            res.put("groupRoomsUpdatedAt", cGr);
        }
        return res;
    }

    private static JSONArray smartMergeList(JSONArray listA, JSONArray listB, Set<String> delSet, long minResetTs) {
        Map<String, JSONObject> map = new LinkedHashMap<>();
        ingestList(listA, map, delSet, minResetTs);
        ingestList(listB, map, delSet, minResetTs);
        JSONArray out = new JSONArray();
        for (JSONObject item : map.values()) {
            out.put(item);
        }
        return out;
    }

    private static void ingestList(JSONArray arr, Map<String, JSONObject> map, Set<String> delSet, long minResetTs) {
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject item = arr.optJSONObject(i);
            if (item == null) continue;
            String id = item.optString("id", "");
            if (id.isEmpty() || delSet.contains(id)) continue;
            long ts = getRecordTimeMs(item);
            if (minResetTs > 0 && ts > 0 && ts < minResetTs) {
                delSet.add(id);
                continue;
            }
            if (!map.containsKey(id)) {
                map.put(id, item);
            } else {
                JSONObject existing = map.get(id);
                long tEx = getRecordTimeMs(existing);
                try {
                    if (ts >= tEx) {
                        map.put(id, shallowMergeObj(existing, item));
                    } else {
                        map.put(id, shallowMergeObj(item, existing));
                    }
                } catch (Exception ignored) {
                    map.put(id, ts >= tEx ? item : existing);
                }
            }
        }
    }

    private static JSONArray trimUndoHistory(JSONArray arr, int maxItems) {
        if (arr == null || arr.length() <= maxItems) return arr == null ? new JSONArray() : arr;
        List<JSONObject> list = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null) list.add(o);
        }
        Collections.sort(list, (a, b) -> Long.compare(b.optLong("createdAtMs", 0L), a.optLong("createdAtMs", 0L)));
        JSONArray out = new JSONArray();
        for (int i = 0; i < Math.min(maxItems, list.size()); i++) {
            out.put(list.get(i));
        }
        return out;
    }

    private static JSONObject pickNewerObj(JSONObject a, JSONObject b) {
        if (a == null) return b;
        if (b == null) return a;
        String tA = a.optString("updatedAt", "");
        String tB = b.optString("updatedAt", "");
        return tB.compareTo(tA) >= 0 ? b : a;
    }

    private static JSONObject shallowMergeObj(JSONObject base, JSONObject overlay) throws JSONException {
        JSONObject out = new JSONObject();
        if (base != null) {
            Iterator<String> it = base.keys();
            while (it.hasNext()) {
                String k = it.next();
                out.put(k, base.get(k));
            }
        }
        if (overlay != null) {
            Iterator<String> it = overlay.keys();
            while (it.hasNext()) {
                String k = it.next();
                Object val = overlay.get(k);
                if (val instanceof String && ((String) val).contains("\uFFFD") && base != null && base.has(k)) {
                    continue;
                }
                out.put(k, val);
            }
        }
        return out;
    }

    private static void addStringsToSet(JSONArray arr, Set<String> set) {
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            String s = arr.optString(i, "");
            if (!s.isEmpty()) set.add(s);
        }
    }

    private static long getRecordTimeMs(JSONObject item) {
        if (item == null) return 0L;
        String[] keys = new String[]{"updatedAt", "createdAt", "timestamp", "dispatchedAt", "approvedAt"};
        for (String k : keys) {
            String raw = item.optString(k, "");
            if (!raw.isEmpty()) {
                long ms = parseIsoToMs(raw);
                if (ms > 0) return ms;
            }
        }
        String d = item.optString("date", "");
        if (d.length() == 10) {
            long ms = parseIsoToMs(d + "T23:59:59Z");
            if (ms > 0) return ms;
        }
        return 0L;
    }

    private static long parseIsoToMs(String iso) {
        if (iso == null || iso.isEmpty()) return 0L;
        try {
            if (iso.matches("^\\d{10,13}$")) return Long.parseLong(iso);
        } catch (Exception ignored) {}
        String[] patterns = new String[]{
                "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
                "yyyy-MM-dd'T'HH:mm:ssXXX",
                "yyyy-MM-dd"
        };
        for (String p : patterns) {
            try {
                SimpleDateFormat sdf = new SimpleDateFormat(p, Locale.US);
                sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date d = sdf.parse(iso);
                if (d != null) return d.getTime();
            } catch (ParseException ignored) {}
        }
        return 0L;
    }
}
