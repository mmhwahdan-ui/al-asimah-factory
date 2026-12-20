package com.alasimah.factorysync;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Automatically finds the factory PC running lan_sync_server.js (port 8095)
 * on the current Wi-Fi router subnet in ~1.5 seconds even if DHCP changes the PC IP!
 */
public final class LanDiscovery {

    private LanDiscovery() {}

    public static String getPhoneWifiPrefix() {
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface ni = ifaces.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                String name = ni.getName().toLowerCase();
                if (name.contains("rmnet") || name.contains("ccmni") || name.contains("tun") || name.contains("pdp")) {
                    continue;
                }
                for (InetAddress addr : Collections.list(ni.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                        String ip = addr.getHostAddress();
                        if (ip != null && (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172."))) {
                            int lastDot = ip.lastIndexOf('.');
                            if (lastDot > 0) return ip.substring(0, lastDot + 1);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    public static JSONObject probeUrl(String baseUrl, int timeoutMs) {
        if (baseUrl == null || baseUrl.trim().isEmpty()) return null;
        HttpURLConnection conn = null;
        try {
            URL url = new URL(baseUrl + "/api/lan-status");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setUseCaches(false);
            if (conn.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }
            JSONObject obj = new JSONObject(sb.toString());
            if ("factory_lan_relay".equals(obj.optString("mode", ""))) {
                return obj;
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    public static String discoverFactoryPcOnWifi(int port) {
        String prefix = getPhoneWifiPrefix();
        if (prefix.isEmpty()) return "";

        ExecutorService pool = Executors.newFixedThreadPool(36);
        AtomicReference<String> found = new AtomicReference<>("");
        List<Callable<Void>> tasks = new ArrayList<>();
        for (int i = 1; i <= 254; i++) {
            final String candidate = "http://" + prefix + i + ":" + port;
            tasks.add(() -> {
                if (!found.get().isEmpty()) return null;
                JSONObject st = probeUrl(candidate, 550);
                if (st != null) {
                    found.compareAndSet("", candidate);
                }
                return null;
            });
        }
        try {
            List<Future<Void>> futures = pool.invokeAll(tasks, 6, TimeUnit.SECONDS);
            for (Future<Void> f : futures) {
                if (!f.isDone()) f.cancel(true);
            }
        } catch (Exception ignored) {
        } finally {
            pool.shutdownNow();
        }
        return found.get();
    }
}
