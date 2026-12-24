package com.alasimah.factorysync;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public final class SyncPrefs {
    public static final String PREF_NAME = "al_asimah_factory_sync_prefs";
    public static final String FIREBASE_URL = "https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean.json";
    public static final String FIREBASE_STAMP_URL = "https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/syncStamp.json";
    public static final String FIREBASE_LAST_LOG_ID_URL = "https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/auditLogs/0/id.json";
    public static final String CLOUD_OTA_BASE_URL = "https://mmhwahdan-ui.github.io/al-asimah-factory/";
    public static final int DEFAULT_PORT = 8095;
    public static final int LOCAL_BRIDGE_PORT = 18095;
    private static final String STATE_FILE_NAME = "carried_state.json";

    private SyncPrefs() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static boolean isServiceEnabled(Context ctx) {
        return prefs(ctx).getBoolean("service_enabled", true);
    }

    public static void setServiceEnabled(Context ctx, boolean enabled) {
        prefs(ctx).edit().putBoolean("service_enabled", enabled).apply();
    }

    public static String getPcLanUrl(Context ctx) {
        return prefs(ctx).getString("pc_lan_url", "");
    }

    public static void setPcLanUrl(Context ctx, String url) {
        String clean = url == null ? "" : url.trim();
        while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
        if (!clean.isEmpty() && !clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = "http://" + clean;
        }
        if (!clean.isEmpty() && !clean.matches(".*:\\d+$")) {
            clean = clean + ":" + DEFAULT_PORT;
        }
        prefs(ctx).edit().putString("pc_lan_url", clean).apply();
    }

    public static String getCarrierName(Context ctx) {
        String v = prefs(ctx).getString("carrier_name", "موبايل المصنع");
        return (v == null || v.trim().isEmpty()) ? "موبايل المصنع" : v.trim();
    }

    public static void setCarrierName(Context ctx, String name) {
        prefs(ctx).edit().putString("carrier_name", name == null ? "موبايل المصنع" : name.trim()).apply();
    }

    public static boolean hasPendingCloudUpload(Context ctx) {
        return prefs(ctx).getBoolean("pending_cloud_upload", false);
    }

    public static void setPendingCloudUpload(Context ctx, boolean pending, int lanVer, int changesCount) {
        prefs(ctx).edit()
                .putBoolean("pending_cloud_upload", pending)
                .putInt("pending_lan_version", lanVer)
                .putInt("pending_changes_count", changesCount)
                .apply();
    }

    public static int getPendingLanVersion(Context ctx) {
        return prefs(ctx).getInt("pending_lan_version", 0);
    }

    public static int getPendingChangesCount(Context ctx) {
        return prefs(ctx).getInt("pending_changes_count", 0);
    }

    public static int getLastSeenLanVersion(Context ctx) {
        return prefs(ctx).getInt("last_seen_lan_version", 0);
    }

    public static void setLastSeenLanVersion(Context ctx, int ver) {
        prefs(ctx).edit().putInt("last_seen_lan_version", ver).apply();
    }

    public static int getPendingAckToPcVersion(Context ctx) {
        return prefs(ctx).getInt("pending_ack_to_pc_version", 0);
    }

    public static void setPendingAckToPcVersion(Context ctx, int ver) {
        prefs(ctx).edit().putInt("pending_ack_to_pc_version", ver).apply();
    }

    public static long getLastCloudStampV(Context ctx) {
        return prefs(ctx).getLong("last_cloud_stamp_v", 0L);
    }

    public static void setLastCloudStampV(Context ctx, long v) {
        prefs(ctx).edit().putLong("last_cloud_stamp_v", v).apply();
    }

    public static long getLastCloudPullMs(Context ctx) {
        return prefs(ctx).getLong("last_cloud_pull_ms", 0L);
    }

    public static void setLastCloudPullMs(Context ctx, long ms) {
        prefs(ctx).edit().putLong("last_cloud_pull_ms", ms).apply();
    }

    public static String getLastStatusText(Context ctx) {
        return prefs(ctx).getString("last_status_text", "جاهز للمزامنة بين كمبيوتر المصنع والسحابة");
    }

    public static void setLastStatusText(Context ctx, String text) {
        prefs(ctx).edit().putString("last_status_text", text == null ? "" : text).apply();
    }

    public static boolean isLanCurrentlyConnected(Context ctx) {
        return prefs(ctx).getBoolean("lan_connected", false);
    }

    public static void setLanCurrentlyConnected(Context ctx, boolean connected) {
        prefs(ctx).edit().putBoolean("lan_connected", connected).apply();
    }

    public static boolean isCloudCurrentlyReachable(Context ctx) {
        return prefs(ctx).getBoolean("cloud_reachable", false);
    }

    public static void setCloudCurrentlyReachable(Context ctx, boolean reachable) {
        prefs(ctx).edit().putBoolean("cloud_reachable", reachable).apply();
    }

    public static boolean hasPendingPcPush(Context ctx) {
        return prefs(ctx).getBoolean("pending_pc_push", false);
    }

    public static void setPendingPcPush(Context ctx, boolean pending) {
        prefs(ctx).edit().putBoolean("pending_pc_push", pending).apply();
    }

    public static int getLocalStateVersion(Context ctx) {
        return prefs(ctx).getInt("local_state_version", 0);
    }

    public static synchronized int bumpLocalStateVersion(Context ctx) {
        int next = getLocalStateVersion(ctx) + 1;
        prefs(ctx).edit().putInt("local_state_version", next).apply();
        return next;
    }

    public static long getLastOtaCheckMs(Context ctx) {
        return prefs(ctx).getLong("last_ota_check_ms", 0L);
    }

    public static void setLastOtaCheckMs(Context ctx, long ms) {
        prefs(ctx).edit().putLong("last_ota_check_ms", ms).apply();
    }

    public static String getLastSeenAuditLogId(Context ctx) {
        return prefs(ctx).getString("last_seen_audit_log_id", "");
    }

    public static void setLastSeenAuditLogId(Context ctx, String id) {
        prefs(ctx).edit().putString("last_seen_audit_log_id", id == null ? "" : id).apply();
    }

    public static String getLastPickupTime(Context ctx) {
        return prefs(ctx).getString("last_pickup_time", "لم يتم بعد");
    }

    public static void setLastPickupTimeNow(Context ctx) {
        prefs(ctx).edit().putString("last_pickup_time", nowShortAr()).apply();
    }

    public static String getLastCloudUploadTime(Context ctx) {
        return prefs(ctx).getString("last_cloud_upload_time", "لم يتم بعد");
    }

    public static void setLastCloudUploadTimeNow(Context ctx) {
        prefs(ctx).edit().putString("last_cloud_upload_time", nowShortAr()).apply();
    }

    public static String nowShortAr() {
        return new SimpleDateFormat("dd/MM HH:mm:ss", Locale.US).format(new Date());
    }

    public static synchronized void appendLog(Context ctx, String message) {
        try {
            String raw = prefs(ctx).getString("sync_logs_json", "[]");
            JSONArray arr = new JSONArray(raw);
            JSONArray next = new JSONArray();
            next.put("[" + nowShortAr() + "] " + message);
            int limit = Math.min(arr.length(), 24);
            for (int i = 0; i < limit; i++) {
                next.put(arr.optString(i, ""));
            }
            prefs(ctx).edit().putString("sync_logs_json", next.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static synchronized String getLogsAsText(Context ctx) {
        try {
            String raw = prefs(ctx).getString("sync_logs_json", "[]");
            JSONArray arr = new JSONArray(raw);
            if (arr.length() == 0) return "لا توجد أحداث مسجلة بعد — اضغط (مزامنة فورية الآن) أو اتصل بواي فاي المصنع.";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < arr.length(); i++) {
                if (i > 0) sb.append("\n");
                sb.append(arr.optString(i, ""));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    public static synchronized JSONObject readCarriedState(Context ctx) {
        File f = new File(ctx.getFilesDir(), STATE_FILE_NAME);
        if (!f.exists() || f.length() < 10) return null;
        try (FileInputStream fis = new FileInputStream(f);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            String json = new String(bos.toByteArray(), StandardCharsets.UTF_8);
            JSONObject obj = new JSONObject(json);
            JSONArray users = obj.optJSONArray("users");
            if (users == null || users.length() == 0) return null;
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    public static synchronized boolean writeCarriedState(Context ctx, JSONObject state) {
        if (state == null) return false;
        JSONArray users = state.optJSONArray("users");
        if (users == null || users.length() == 0) return false;
        File dir = ctx.getFilesDir();
        File tmp = new File(dir, STATE_FILE_NAME + ".tmp");
        File dest = new File(dir, STATE_FILE_NAME);
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            byte[] data = state.toString().getBytes(StandardCharsets.UTF_8);
            fos.write(data);
            fos.getFD().sync();
        } catch (Exception e) {
            return false;
        }
        if (dest.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dest.delete();
        }
        return tmp.renameTo(dest);
    }
}
