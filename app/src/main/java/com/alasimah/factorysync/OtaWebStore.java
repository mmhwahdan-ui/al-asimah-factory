package com.alasimah.factorysync;

import android.content.Context;
import android.content.res.AssetManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

/**
 * Manages the local offline web application bundle in filesDir/web_ota/
 * and performs SHA-256 verified bidirectional OTA updates:
 *   - Seeds from bundled APK assets/web/ on first launch or APK upgrade (100% offline boot!)
 *   - Cloud (GitHub Pages) -> Phone web_ota/ (automatically upgrades UI + stashes lan_sync_server.ota.js!)
 *   - Phone web_ota/ <-> Factory PC (pushes newer updates + server self-update to offline PC, or pulls from PC!)
 */
public final class OtaWebStore {

    private static final String WEB_DIR_NAME = "web_ota";
    private static final String MANIFEST_NAME = "version_manifest.json";
    private static final Object LOCK = new Object();

    private OtaWebStore() {}

    public static File getWebDir(Context ctx) {
        File dir = new File(ctx.getFilesDir(), WEB_DIR_NAME);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    public static int getLocalOtaVersion(Context ctx) {
        try {
            JSONObject m = readLocalManifest(ctx);
            if (m != null) {
                int v = m.optInt("version", 0);
                if (v > 0) return v;
            }
        } catch (Exception ignored) {}
        return 0;
    }

    public static JSONObject readLocalManifest(Context ctx) {
        synchronized (LOCK) {
            File f = new File(getWebDir(ctx), MANIFEST_NAME);
            if (!f.exists()) return null;
            try {
                byte[] b = readFileBytes(f);
                return new JSONObject(new String(b, StandardCharsets.UTF_8));
            } catch (Exception e) {
                return null;
            }
        }
    }

    /**
     * Ensures filesDir/web_ota/ is seeded from APK assets/web/ on first install
     * OR whenever the APK itself ships a newer bundled version than what's on disk.
     */
    public static void ensureSeededFromAssets(Context ctx) {
        synchronized (LOCK) {
            try {
                File webDir = getWebDir(ctx);
                File indexFile = new File(webDir, "index.html");
                int diskVer = getLocalOtaVersion(ctx);
                int assetVer = readAssetManifestVersion(ctx);

                if (indexFile.exists() && diskVer >= assetVer && diskVer > 0) {
                    return;
                }
                copyAssetDirRecursive(ctx.getAssets(), "web", webDir);
            } catch (Exception ignored) {}
        }
    }

    private static int readAssetManifestVersion(Context ctx) {
        try (InputStream is = ctx.getAssets().open("web/" + MANIFEST_NAME)) {
            byte[] b = readStreamBytes(is);
            JSONObject obj = new JSONObject(new String(b, StandardCharsets.UTF_8));
            return obj.optInt("version", 0);
        } catch (Exception e) {
            return 0;
        }
    }

    private static void copyAssetDirRecursive(AssetManager am, String assetPath, File outDir) throws Exception {
        String[] children = am.list(assetPath);
        if (children == null || children.length == 0) {
            return;
        }
        if (!outDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            outDir.mkdirs();
        }
        for (String name : children) {
            String childAsset = assetPath + "/" + name;
            File childOut = new File(outDir, name);
            String[] sub = am.list(childAsset);
            if (sub != null && sub.length > 0) {
                copyAssetDirRecursive(am, childAsset, childOut);
            } else {
                try (InputStream is = am.open(childAsset)) {
                    byte[] data = readStreamBytes(is);
                    writeFileAtomic(childOut, data);
                }
            }
        }
    }

    /**
     * Checks GitHub Pages version_manifest.json and downloads ONLY changed files (verified with SHA-256).
     * Returns new version > 0 if updated, or 0 if already up to date / unreachable.
     */
    public static int syncOtaFromCloud(Context ctx) {
        try {
            ensureSeededFromAssets(ctx);
            String manifestUrl = SyncPrefs.CLOUD_OTA_BASE_URL + MANIFEST_NAME + "?t=" + System.currentTimeMillis();
            byte[] rawManifest = fetchUrlBytes(manifestUrl, 9000);
            if (rawManifest == null || rawManifest.length < 20) return 0;

            JSONObject remoteManifest = new JSONObject(new String(rawManifest, StandardCharsets.UTF_8));
            int remoteVer = remoteManifest.optInt("version", 0);
            JSONArray files = remoteManifest.optJSONArray("files");
            if (remoteVer <= 0 || files == null || files.length() == 0) return 0;

            int localVer = getLocalOtaVersion(ctx);
            if (remoteVer < localVer) return 0;

            File webDir = getWebDir(ctx);
            Map<String, byte[]> staged = new HashMap<>();
            int changedCount = 0;

            for (int i = 0; i < files.length(); i++) {
                JSONObject entry = files.optJSONObject(i);
                if (entry == null) continue;
                String rel = entry.optString("path", "").trim();
                String expectedSha = entry.optString("sha256", "").trim().toLowerCase();
                if (!isSafeRelPath(rel)) continue;

                File existing = new File(webDir, rel);
                if (existing.exists() && !expectedSha.isEmpty()) {
                    String curSha = sha256Hex(readFileBytes(existing));
                    if (expectedSha.equals(curSha)) {
                        continue; // Already identical on disk!
                    }
                }

                String fileUrl = SyncPrefs.CLOUD_OTA_BASE_URL + rel + "?v=" + remoteVer + "&t=" + System.currentTimeMillis();
                byte[] downloaded = fetchUrlBytes(fileUrl, 25000);
                if (downloaded == null || downloaded.length == 0) {
                    return 0; // Abort cleanly; keep current working version intact
                }
                if (!expectedSha.isEmpty()) {
                    String actualSha = sha256Hex(downloaded);
                    if (!expectedSha.equals(actualSha)) {
                        return 0; // SHA-256 mismatch -> abort!
                    }
                }
                if ("index.html".equals(rel) && !new String(downloaded, StandardCharsets.UTF_8).contains("id=\"app\"")) {
                    return 0;
                }
                staged.put(rel, downloaded);
                changedCount++;
            }

            if (changedCount == 0 && remoteVer <= localVer) {
                return 0;
            }

            synchronized (LOCK) {
                for (Map.Entry<String, byte[]> e : staged.entrySet()) {
                    writeFileAtomic(new File(webDir, e.getKey()), e.getValue());
                }
                writeFileAtomic(new File(webDir, MANIFEST_NAME), remoteManifest.toString(2).getBytes(StandardCharsets.UTF_8));
            }
            return remoteVer;
        } catch (Exception ignored) {
            return 0;
        }
    }

    /**
     * Bidirectional OTA over local Factory Wi-Fi (0 bytes internet!):
     * - If Phone has newer version than PC -> pushes changed files (including lan_sync_server.ota.js!) to PC /api/lan-ota-push!
     * - If PC has newer version than Phone -> pulls changed files from PC into Phone web_ota/!
     * Returns status text if an update occurred, or "" if already identical.
     */
    public static String syncOtaWithFactoryPc(Context ctx, String pcUrl) {
        if (pcUrl == null || pcUrl.trim().isEmpty()) return "";
        try {
            ensureSeededFromAssets(ctx);
            byte[] pcManRaw = fetchUrlBytes(pcUrl + "/api/lan-ota-manifest", 4000);
            if (pcManRaw == null || pcManRaw.length < 10) return "";
            JSONObject pcManifest = new JSONObject(new String(pcManRaw, StandardCharsets.UTF_8));
            if (!pcManifest.optBoolean("ok", false)) return "";

            int pcVer = pcManifest.optInt("version", 0);
            JSONObject phoneManifest = readLocalManifest(ctx);
            int phoneVer = phoneManifest != null ? phoneManifest.optInt("version", 0) : 0;

            // Direction 1: Phone -> Factory PC (push newer updates carried from Company/4G!)
            if (phoneVer > pcVer && phoneManifest != null) {
                JSONArray phoneFiles = phoneManifest.optJSONArray("files");
                if (phoneFiles == null || phoneFiles.length() == 0) return "";

                Map<String, String> pcHashes = new HashMap<>();
                JSONArray pcFilesArr = pcManifest.optJSONArray("files");
                if (pcFilesArr != null) {
                    for (int i = 0; i < pcFilesArr.length(); i++) {
                        JSONObject pf = pcFilesArr.optJSONObject(i);
                        if (pf != null) {
                            pcHashes.put(pf.optString("path", ""), pf.optString("sha256", "").toLowerCase());
                        }
                    }
                }

                File webDir = getWebDir(ctx);
                JSONObject diffFiles = new JSONObject();
                int count = 0;
                for (int i = 0; i < phoneFiles.length(); i++) {
                    JSONObject entry = phoneFiles.optJSONObject(i);
                    if (entry == null) continue;
                    String rel = entry.optString("path", "").trim();
                    String sha = entry.optString("sha256", "").toLowerCase();
                    if (!isSafeRelPath(rel)) continue;
                    if (!sha.isEmpty() && sha.equals(pcHashes.get(rel))) continue;

                    File f = new File(webDir, rel);
                    if (!f.exists()) return ""; // Missing file -> abort push
                    byte[] bytes = readFileBytes(f);
                    if (!sha.isEmpty() && !sha.equals(sha256Hex(bytes))) return "";
                    diffFiles.put(rel, new String(bytes, StandardCharsets.UTF_8));
                    count++;
                }

                if (count > 0) {
                    JSONObject payload = new JSONObject();
                    payload.put("manifest", phoneManifest);
                    payload.put("files", diffFiles);
                    payload.put("carrierName", SyncPrefs.getCarrierName(ctx));
                    String resStr = postJson(pcUrl + "/api/lan-ota-push", payload.toString(), SyncPrefs.getCarrierName(ctx), 25000);
                    if (resStr != null && !resStr.isEmpty()) {
                        JSONObject resObj = new JSONObject(resStr);
                        if (resObj.optBoolean("ok", false) && !resObj.optBoolean("skipped", false)) {
                            boolean srvUpd = resObj.optBoolean("serverSelfUpdated", false);
                            return "🚀✅ تم نقل تحديث السيستم (v" + phoneVer + ") تلقائياً إلى كمبيوتر المصنع (" + count + " ملف" + (srvUpd ? " + تحديث السيرفر نفسه" : "") + ")!";
                        }
                    }
                }
            }
            // Direction 2: Factory PC -> Phone (pull newer updates from Factory PC over local Wi-Fi!)
            else if (pcVer > phoneVer) {
                JSONArray pcFiles = pcManifest.optJSONArray("files");
                if (pcFiles == null || pcFiles.length() == 0) return "";
                File webDir = getWebDir(ctx);
                Map<String, byte[]> staged = new HashMap<>();

                for (int i = 0; i < pcFiles.length(); i++) {
                    JSONObject entry = pcFiles.optJSONObject(i);
                    if (entry == null) continue;
                    String rel = entry.optString("path", "").trim();
                    String expectedSha = entry.optString("sha256", "").toLowerCase();
                    if (!isSafeRelPath(rel)) continue;

                    File existing = new File(webDir, rel);
                    if (existing.exists() && !expectedSha.isEmpty()) {
                        if (expectedSha.equals(sha256Hex(readFileBytes(existing)))) continue;
                    }
                    byte[] data = fetchUrlBytes(pcUrl + "/" + rel + "?v=" + pcVer, 15000);
                    if (data == null || data.length == 0) return "";
                    if (!expectedSha.isEmpty() && !expectedSha.equals(sha256Hex(data))) return "";
                    staged.put(rel, data);
                }

                if (!staged.isEmpty()) {
                    synchronized (LOCK) {
                        for (Map.Entry<String, byte[]> e : staged.entrySet()) {
                            writeFileAtomic(new File(webDir, e.getKey()), e.getValue());
                        }
                        JSONObject saveMan = new JSONObject();
                        saveMan.put("version", pcVer);
                        saveMan.put("tag", "v" + pcVer);
                        saveMan.put("files", pcFiles);
                        writeFileAtomic(new File(webDir, MANIFEST_NAME), saveMan.toString(2).getBytes(StandardCharsets.UTF_8));
                    }
                    return "📲✅ تم تحديث التطبيق على موبايلك تلقائياً إلى الإصدار v" + pcVer + " من كمبيوتر المصنع!";
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    public static boolean isSafeRelPath(String rel) {
        if (rel == null || rel.isEmpty()) return false;
        if (rel.contains("..") || rel.startsWith("/") || rel.contains("\\") || rel.contains("/")) return false;
        if (MANIFEST_NAME.equals(rel)) return false;
        return rel.matches("^[a-zA-Z0-9_\\-\\.]+$");
    }

    public static byte[] readFileBytes(File f) throws Exception {
        try (FileInputStream fis = new FileInputStream(f)) {
            return readStreamBytes(fis);
        }
    }

    private static byte[] readStreamBytes(InputStream is) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = is.read(buf)) != -1) {
            bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    private static void writeFileAtomic(File dst, byte[] data) throws Exception {
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists()) {
            //noinspection ResultOfMethodCallIgnored
            parent.mkdirs();
        }
        File tmp = new File(dst.getParentFile(), dst.getName() + ".ota.tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(data);
            fos.getFD().sync();
        }
        if (dst.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dst.delete();
        }
        if (!tmp.renameTo(dst)) {
            try (FileOutputStream fos = new FileOutputStream(dst)) {
                fos.write(data);
            }
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    public static String sha256Hex(byte[] data) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(data);
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) {
            sb.append(String.format("%02x", b & 0xff));
        }
        return sb.toString();
    }

    private static byte[] fetchUrlBytes(String urlStr, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(urlStr);
            conn = (HttpURLConnection) u.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(true);
            conn.setUseCaches(false);
            conn.setRequestProperty("Cache-Control", "no-cache");
            if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) return null;
            try (InputStream is = conn.getInputStream()) {
                return readStreamBytes(is);
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String postJson(String urlStr, String jsonBody, String carrierName, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(urlStr);
            conn = (HttpURLConnection) u.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setDoOutput(true);
            byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("X-Carrier-Name", URLEncoder.encode(carrierName == null ? "موبايل المصنع" : carrierName, "UTF-8"));
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }
            if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) return null;
            try (InputStream is = conn.getInputStream()) {
                return new String(readStreamBytes(is), StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
