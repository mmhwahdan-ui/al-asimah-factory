package com.alasimah.factorysync;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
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
 * Instant Zero-Touch Factory PC Discovery:
 * 1) Primary (~50-400ms): UDP Broadcast ping on port 41895 -> PC replies immediately with exact IP:8095!
 * 2) Fallback (~1.5-4s): 36-thread parallel subnet HTTP probe on port 8095 if router blocks UDP broadcast.
 */
public final class LanDiscovery {

    public static final int UDP_DISCOVERY_PORT = 41895;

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

    /**
     * Ultra-fast UDP discovery (< 1 second): sends "AL_ASIMAH_DISCOVER" broadcast on port 41895
     * and waits for the Factory PC's instant JSON reply with its live LAN IP!
     */
    public static String discoverViaUdpBroadcast(int defaultPort, int timeoutMs) {
        String prefix = getPhoneWifiPrefix();
        if (prefix.isEmpty()) return "";
        DatagramSocket sock = null;
        try {
            sock = new DatagramSocket();
            sock.setBroadcast(true);
            sock.setSoTimeout(timeoutMs);

            byte[] ping = "AL_ASIMAH_DISCOVER".getBytes(StandardCharsets.UTF_8);
            String[] targets = new String[]{prefix + "255", "255.255.255.255"};
            for (String t : targets) {
                try {
                    InetAddress addr = InetAddress.getByName(t);
                    DatagramPacket pkt = new DatagramPacket(ping, ping.length, addr, UDP_DISCOVERY_PORT);
                    sock.send(pkt);
                } catch (Exception ignored) {}
            }

            byte[] recvBuf = new byte[2048];
            long deadline = System.currentTimeMillis() + timeoutMs;
            while (System.currentTimeMillis() < deadline) {
                int rem = (int) Math.max(100, deadline - System.currentTimeMillis());
                sock.setSoTimeout(rem);
                DatagramPacket resp = new DatagramPacket(recvBuf, recvBuf.length);
                try {
                    sock.receive(resp);
                } catch (SocketTimeoutException te) {
                    break;
                }
                String payload = new String(resp.getData(), 0, resp.getLength(), StandardCharsets.UTF_8).trim();
                if (!payload.startsWith("{")) continue;
                try {
                    JSONObject obj = new JSONObject(payload);
                    if ("factory_lan_relay".equals(obj.optString("mode", ""))) {
                        int port = obj.optInt("port", defaultPort);
                        String senderIp = resp.getAddress() != null ? resp.getAddress().getHostAddress() : "";
                        String declaredIp = obj.optString("lanIp", "");
                        String ipToUse = (senderIp != null && !senderIp.isEmpty() && !senderIp.startsWith("127."))
                                ? senderIp : declaredIp;
                        if (ipToUse != null && !ipToUse.isEmpty() && !ipToUse.startsWith("127.")) {
                            String candidate = "http://" + ipToUse + ":" + port;
                            if (probeUrl(candidate, 1200) != null) {
                                return candidate;
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            if (sock != null) {
                try { sock.close(); } catch (Exception ignored) {}
            }
        }
        return "";
    }

    public static String discoverFactoryPcOnWifi(int port) {
        // 1) Try ultra-fast UDP broadcast first (~50-400ms!)
        String udpFound = discoverViaUdpBroadcast(port, 1100);
        if (!udpFound.isEmpty()) return udpFound;

        // 2) Fallback: fast parallel HTTP scan across current Wi-Fi subnet
        String prefix = getPhoneWifiPrefix();
        if (prefix.isEmpty()) return "";

        ExecutorService pool = Executors.newFixedThreadPool(40);
        AtomicReference<String> found = new AtomicReference<>("");
        List<Callable<Void>> tasks = new ArrayList<>();
        for (int i = 1; i <= 254; i++) {
            final String candidate = "http://" + prefix + i + ":" + port;
            tasks.add(() -> {
                if (!found.get().isEmpty()) return null;
                JSONObject st = probeUrl(candidate, 500);
                if (st != null) {
                    found.compareAndSet("", candidate);
                }
                return null;
            });
        }
        try {
            List<Future<Void>> futures = pool.invokeAll(tasks, 5, TimeUnit.SECONDS);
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
