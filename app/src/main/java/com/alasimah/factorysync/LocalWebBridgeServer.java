package com.alasimah.factorysync;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Embedded pure-Java localhost HTTP server bound strictly to 127.0.0.1:18095.
 * Gives the Android WebView ONE permanent origin forever:
 *   - 100% instant offline boot from filesDir/web_ota/ (seeded from APK assets & auto-updated via OTA)
 *   - Unified /api/lan-status & /api/data endpoints that seamlessly merge with BOTH
 *     auto-discovered Factory PC (any IP!) AND Firebase Cloud via FactorySyncService!
 */
public final class LocalWebBridgeServer {

    private final Context appCtx;
    private final int port;
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private ExecutorService workers;
    private Thread acceptThread;

    public LocalWebBridgeServer(Context ctx, int port) {
        this.appCtx = ctx.getApplicationContext();
        this.port = port;
    }

    public synchronized void start() {
        if (running) return;
        OtaWebStore.ensureSeededFromAssets(appCtx);
        running = true;
        workers = Executors.newCachedThreadPool();
        acceptThread = new Thread(() -> {
            try {
                serverSocket = new ServerSocket(port, 32, InetAddress.getByName("127.0.0.1"));
                serverSocket.setReuseAddress(true);
                while (running && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        workers.execute(() -> handleClient(client));
                    } catch (Exception ignored) {
                        if (!running) break;
                    }
                }
            } catch (Exception ignored) {
                running = false;
            }
        }, "LocalWebBridgeAccept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    public synchronized void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {}
        try {
            if (workers != null) workers.shutdownNow();
        } catch (Exception ignored) {}
    }

    public boolean isRunning() {
        return running && serverSocket != null && !serverSocket.isClosed();
    }

    private void handleClient(Socket sock) {
        try (Socket s = sock) {
            s.setSoTimeout(15000);
            InputStream rawIn = new BufferedInputStream(s.getInputStream(), 16384);
            OutputStream out = s.getOutputStream();

            String requestLine = readAsciiLine(rawIn);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].trim().toUpperCase(Locale.US);
            String fullTarget = parts[1].trim();
            int qIdx = fullTarget.indexOf('?');
            String pathOnly = qIdx >= 0 ? fullTarget.substring(0, qIdx) : fullTarget;

            Map<String, String> headers = new HashMap<>();
            String hLine;
            while ((hLine = readAsciiLine(rawIn)) != null && !hLine.isEmpty()) {
                int c = hLine.indexOf(':');
                if (c > 0) {
                    headers.put(hLine.substring(0, c).trim().toLowerCase(Locale.US), hLine.substring(c + 1).trim());
                }
            }

            if ("OPTIONS".equals(method)) {
                sendBytes(out, 204, "text/plain", new byte[0], true);
                return;
            }

            byte[] reqBody = null;
            if ("POST".equals(method) || "PUT".equals(method)) {
                int contentLen = 0;
                try {
                    contentLen = Integer.parseInt(headers.getOrDefault("content-length", "0"));
                } catch (Exception ignored) {}
                if (contentLen > 0 && contentLen < 35 * 1024 * 1024) {
                    reqBody = readExactBytes(rawIn, contentLen);
                } else {
                    reqBody = new byte[0];
                }
            }

            // API Routes
            if ("/api/lan-status".equals(pathOnly)) {
                handleLanStatus(out);
                return;
            }
            if ("/api/data".equals(pathOnly)) {
                if ("GET".equals(method)) {
                    handleGetData(out);
                } else if ("POST".equals(method) || "PUT".equals(method)) {
                    handlePostData(out, reqBody);
                } else {
                    sendJson(out, 405, "{\"ok\":false,\"error\":\"Method not allowed\"}");
                }
                return;
            }
            if ("/api/lan-ota-manifest".equals(pathOnly)) {
                JSONObject m = OtaWebStore.readLocalManifest(appCtx);
                JSONObject resp = new JSONObject();
                resp.put("ok", true);
                resp.put("version", m != null ? m.optInt("version", 0) : 0);
                resp.put("tag", "v" + (m != null ? m.optInt("version", 0) : 0));
                resp.put("files", m != null && m.optJSONArray("files") != null ? m.optJSONArray("files") : new JSONArray());
                sendJson(out, 200, resp.toString());
                return;
            }

            // Static Web Bundle from filesDir/web_ota/
            serveStaticFile(out, pathOnly);
        } catch (Exception ignored) {}
    }

    private void handleLanStatus(OutputStream out) throws Exception {
        int otaVer = OtaWebStore.getLocalOtaVersion(appCtx);
        JSONObject st = new JSONObject();
        st.put("ok", true);
        st.put("mode", "factory_lan_relay");
        st.put("isAndroidUnifiedApp", true);
        st.put("lanIp", "127.0.0.1");
        st.put("port", port);
        st.put("lanUrl", "http://127.0.0.1:" + port);
        st.put("pcLanUrl", SyncPrefs.getPcLanUrl(appCtx));
        st.put("pcConnected", SyncPrefs.isLanCurrentlyConnected(appCtx));
        st.put("lanVersion", SyncPrefs.getLocalStateVersion(appCtx));
        st.put("hasUnsyncedCloudChanges", SyncPrefs.hasPendingCloudUpload(appCtx));
        st.put("unsyncedChangesCount", SyncPrefs.getPendingChangesCount(appCtx));
        st.put("pcDirectCloudOnline", SyncPrefs.isCloudCurrentlyReachable(appCtx));
        st.put("otaVersion", otaVer);
        st.put("otaTag", "v" + otaVer);
        st.put("serverTime", SyncPrefs.nowShortAr());
        sendJson(out, 200, st.toString());
    }

    private void handleGetData(OutputStream out) throws Exception {
        JSONObject cur = SyncPrefs.readCarriedState(appCtx);
        if (cur == null) {
            sendJson(out, 200, "{}");
            return;
        }
        sendJson(out, 200, cur.toString());
    }

    private void handlePostData(OutputStream out, byte[] reqBody) throws Exception {
        if (reqBody == null || reqBody.length < 2) {
            sendJson(out, 400, "{\"ok\":false,\"error\":\"Empty body\"}");
            return;
        }
        String bodyStr = new String(reqBody, StandardCharsets.UTF_8);
        JSONObject incoming = new JSONObject(bodyStr);
        JSONArray users = incoming.optJSONArray("users");
        if (users == null || users.length() == 0) {
            sendJson(out, 400, "{\"ok\":false,\"error\":\"Invalid state\"}");
            return;
        }
        JSONObject existing = SyncPrefs.readCarriedState(appCtx);
        JSONObject merged = existing != null ? SmartMerge.mergeState(existing, incoming) : incoming;
        SyncPrefs.writeCarriedState(appCtx, merged);

        int newLocalVer = SyncPrefs.bumpLocalStateVersion(appCtx);
        int curPending = SyncPrefs.getPendingChangesCount(appCtx);
        SyncPrefs.setPendingCloudUpload(appCtx, true, Math.max(newLocalVer, SyncPrefs.getPendingLanVersion(appCtx)), Math.min(999, curPending + 1));
        SyncPrefs.setPendingPcPush(appCtx, true);

        // Immediately wake background sync so it pushes to Factory PC (if on Factory Wi-Fi) AND/OR Firebase Cloud (if online)!
        FactorySyncService.requestSyncNow(appCtx);

        JSONObject resp = new JSONObject();
        resp.put("ok", true);
        resp.put("lanVersion", newLocalVer);
        resp.put("savedAt", System.currentTimeMillis());
        sendJson(out, 200, resp.toString());
    }

    private void serveStaticFile(OutputStream out, String pathOnly) throws Exception {
        String rel = pathOnly == null ? "" : pathOnly;
        while (rel.startsWith("/")) rel = rel.substring(1);
        if (rel.isEmpty()) rel = "index.html";
        if (rel.contains("..")) {
            sendJson(out, 403, "{\"ok\":false,\"error\":\"Forbidden\"}");
            return;
        }
        File webDir = OtaWebStore.getWebDir(appCtx);
        File target = new File(webDir, rel);
        if (!target.exists() || target.isDirectory()) {
            target = new File(webDir, "index.html");
        }
        if (!target.exists()) {
            sendBytes(out, 404, "text/plain; charset=utf-8", "App files initializing...".getBytes(StandardCharsets.UTF_8), true);
            return;
        }
        byte[] content = OtaWebStore.readFileBytes(target);
        String mime = guessMime(target.getName());
        boolean noCache = target.getName().endsWith(".html") || target.getName().endsWith(".js") || target.getName().endsWith(".css") || target.getName().endsWith(".json");
        sendBytes(out, 200, mime, content, noCache);
    }

    private String guessMime(String name) {
        String n = name.toLowerCase(Locale.US);
        if (n.endsWith(".html")) return "text/html; charset=utf-8";
        if (n.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".json")) return "application/json; charset=utf-8";
        if (n.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void sendJson(OutputStream out, int status, String json) throws Exception {
        sendBytes(out, status, "application/json; charset=utf-8", json.getBytes(StandardCharsets.UTF_8), true);
    }

    private void sendBytes(OutputStream out, int status, String contentType, byte[] body, boolean noCache) throws Exception {
        String reason = status == 200 ? "OK" : status == 204 ? "No Content" : status == 400 ? "Bad Request" : status == 404 ? "Not Found" : "Error";
        StringBuilder hdr = new StringBuilder();
        hdr.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n");
        hdr.append("Content-Type: ").append(contentType).append("\r\n");
        hdr.append("Content-Length: ").append(body.length).append("\r\n");
        hdr.append("Access-Control-Allow-Origin: *\r\n");
        hdr.append("Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS\r\n");
        hdr.append("Access-Control-Allow-Headers: Content-Type, X-Carrier-Name\r\n");
        hdr.append("Cache-Control: ").append(noCache ? "no-store, no-cache, must-revalidate" : "public, max-age=86400").append("\r\n");
        hdr.append("Connection: close\r\n\r\n");
        out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));
        if (body.length > 0) out.write(body);
        out.flush();
    }

    private static String readAsciiLine(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream(128);
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') bos.write(b);
        }
        if (b == -1 && bos.size() == 0) return null;
        return new String(bos.toByteArray(), StandardCharsets.US_ASCII);
    }

    private static byte[] readExactBytes(InputStream in, int len) throws Exception {
        byte[] out = new byte[len];
        int off = 0;
        while (off < len) {
            int r = in.read(out, off, len - off);
            if (r == -1) break;
            off += r;
        }
        if (off == len) return out;
        byte[] trimmed = new byte[off];
        System.arraycopy(out, 0, trimmed, 0, off);
        return trimmed;
    }
}
