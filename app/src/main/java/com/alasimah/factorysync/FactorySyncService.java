package com.alasimah.factorysync;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.IBinder;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 24/7 Background Foreground Service:
 * 1) Over Factory Wi-Fi (0 bytes internet): pulls new factory PC records & sends back cloud ACK + HQ updates.
 * 2) Over Cellular 4G / any internet: smart-merges & uploads carried factory records to Firebase Cloud.
 * 3) Zero conflict with PC direct internet or Hotspot!
 */
public class FactorySyncService extends Service {

    public static final String ACTION_START = "com.alasimah.factorysync.START";
    public static final String ACTION_STOP = "com.alasimah.factorysync.STOP";
    public static final String ACTION_SYNC_NOW = "com.alasimah.factorysync.SYNC_NOW";
    public static final String ACTION_DISCOVER_NOW = "com.alasimah.factorysync.DISCOVER_NOW";
    public static final String BROADCAST_STATUS_UPDATED = "com.alasimah.factorysync.STATUS_UPDATED";

    private static final String CHANNEL_SERVICE = "al_asimah_sync_service";
    private static final String CHANNEL_ALERTS = "al_asimah_sync_alerts";
    private static final int NOTIF_SERVICE_ID = 1001;
    private static final int NOTIF_ALERT_ID = 1002;

    private static volatile boolean isRunningFlag = false;

    private ScheduledExecutorService scheduler;
    private final AtomicBoolean cycleRunning = new AtomicBoolean(false);
    private ConnectivityManager.NetworkCallback networkCallback;
    private long lastAutoDiscoveryMs = 0L;

    public static boolean isServiceRunning() {
        return isRunningFlag;
    }

    public static void startService(Context ctx) {
        Intent i = new Intent(ctx, FactorySyncService.class);
        i.setAction(ACTION_START);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(i);
        } else {
            ctx.startService(i);
        }
    }

    public static void requestSyncNow(Context ctx) {
        Intent i = new Intent(ctx, FactorySyncService.class);
        i.setAction(ACTION_SYNC_NOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(i);
        } else {
            ctx.startService(i);
        }
    }

    public static void requestDiscoverNow(Context ctx) {
        Intent i = new Intent(ctx, FactorySyncService.class);
        i.setAction(ACTION_DISCOVER_NOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(i);
        } else {
            ctx.startService(i);
        }
    }

    public static void stopServiceNow(Context ctx) {
        SyncPrefs.setServiceEnabled(ctx, false);
        Intent i = new Intent(ctx, FactorySyncService.class);
        i.setAction(ACTION_STOP);
        ctx.startService(i);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
        startForegroundSafe(buildServiceNotification(SyncPrefs.getLastStatusText(this)));
        isRunningFlag = true;
        scheduler = Executors.newSingleThreadScheduledExecutor();
        registerNetworkWatcher();
        scheduler.scheduleWithFixedDelay(() -> runSyncCycle(false, false), 2, 20, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            isRunningFlag = false;
            stopForeground(true);
            stopSelf();
            notifyUi();
            return START_NOT_STICKY;
        }
        SyncPrefs.setServiceEnabled(this, true);
        startForegroundSafe(buildServiceNotification(SyncPrefs.getLastStatusText(this)));
        if (ACTION_DISCOVER_NOW.equals(action)) {
            scheduler.execute(() -> runSyncCycle(true, true));
        } else if (ACTION_SYNC_NOW.equals(action)) {
            scheduler.execute(() -> runSyncCycle(true, false));
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        isRunningFlag = false;
        unregisterNetworkWatcher();
        if (scheduler != null) {
            scheduler.shutdownNow();
        }
        notifyUi();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startForegroundSafe(Notification notif) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_SERVICE_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_SERVICE_ID, notif);
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel svc = new NotificationChannel(
                    CHANNEL_SERVICE,
                    "خدمة مزامنة مصنع العاصمة (24/7)",
                    NotificationManager.IMPORTANCE_LOW
            );
            svc.setDescription("مزامنة تلقائية في الخلفية بين كمبيوتر المصنع والسحابة");
            nm.createNotificationChannel(svc);

            NotificationChannel alerts = new NotificationChannel(
                    CHANNEL_ALERTS,
                    "إشعارات اكتمال رفع بيانات المصنع",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            alerts.setDescription("تنبيه فوري عند سحب بيانات المصنع أو رفعها للسحابة");
            nm.createNotificationChannel(alerts);
        }
    }

    private Notification buildServiceNotification(String subtitle) {
        Intent openIntent = new Intent(this, MainActivity.class);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, 0, openIntent, piFlags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_SERVICE)
                : new Notification.Builder(this);
        return b.setContentTitle("مصنع العاصمة — المزامنة الخلفية شغالة")
                .setContentText(subtitle)
                .setSmallIcon(R.drawable.ic_launcher_factory)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private void updateServiceNotification(String statusText) {
        SyncPrefs.setLastStatusText(this, statusText);
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIF_SERVICE_ID, buildServiceNotification(statusText));
            }
        } catch (Exception ignored) {}
        notifyUi();
    }

    private void postEventNotification(String title, String body) {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
            PendingIntent pi = PendingIntent.getActivity(this, 1, openIntent, piFlags);
            Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, CHANNEL_ALERTS)
                    : new Notification.Builder(this);
            Notification n = b.setContentTitle(title)
                    .setContentText(body)
                    .setSmallIcon(R.drawable.ic_launcher_factory)
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build();
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ALERT_ID, n);
        } catch (Exception ignored) {}
    }

    private void registerNetworkWatcher() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm == null) return;
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    if (scheduler != null && !scheduler.isShutdown()) {
                        scheduler.schedule(() -> runSyncCycle(false, false), 2, TimeUnit.SECONDS);
                    }
                }
            };
            cm.registerNetworkCallback(new NetworkRequest.Builder().build(), networkCallback);
        } catch (Exception ignored) {}
    }

    private void unregisterNetworkWatcher() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm != null && networkCallback != null) {
                cm.unregisterNetworkCallback(networkCallback);
            }
        } catch (Exception ignored) {}
    }

    private void notifyUi() {
        try {
            Intent b = new Intent(BROADCAST_STATUS_UPDATED);
            b.setPackage(getPackageName());
            sendBroadcast(b);
        } catch (Exception ignored) {}
    }

    private void runSyncCycle(boolean manual, boolean forceDiscover) {
        if (!cycleRunning.compareAndSet(false, true)) return;
        try {
            String pcUrl = SyncPrefs.getPcLanUrl(this);
            JSONObject lanStatus = !pcUrl.isEmpty() ? LanDiscovery.probeUrl(pcUrl, 2200) : null;

            // Auto-discover factory PC on local Wi-Fi if unreachable or requested
            long nowMs = System.currentTimeMillis();
            boolean shouldDiscover = forceDiscover || (lanStatus == null && (pcUrl.isEmpty() || (nowMs - lastAutoDiscoveryMs > 90_000L)));
            if (shouldDiscover && !LanDiscovery.getPhoneWifiPrefix().isEmpty()) {
                lastAutoDiscoveryMs = nowMs;
                if (manual || forceDiscover) {
                    SyncPrefs.appendLog(this, "🔍 جاري البحث عن كمبيوتر المصنع على شبكة الواي فاي...");
                    notifyUi();
                }
                String discovered = LanDiscovery.discoverFactoryPcOnWifi(SyncPrefs.DEFAULT_PORT);
                if (!discovered.isEmpty()) {
                    pcUrl = discovered;
                    SyncPrefs.setPcLanUrl(this, discovered);
                    lanStatus = LanDiscovery.probeUrl(discovered, 2500);
                    SyncPrefs.appendLog(this, "✅ تم العثور على كمبيوتر المصنع تلقائياً: " + discovered);
                } else if (forceDiscover) {
                    SyncPrefs.appendLog(this, "⚠️ لم يتم العثور على كمبيوتر المصنع على شبكة الواي فاي الحالية.");
                }
            }

            // STEP A: Sync with Factory PC over local Wi-Fi (0 bytes internet!)
            if (lanStatus != null) {
                SyncPrefs.setLanCurrentlyConnected(this, true);
                handleFactoryLanSync(pcUrl, lanStatus, manual);
            } else {
                SyncPrefs.setLanCurrentlyConnected(this, false);
            }

            // STEP B: Sync with Firebase Cloud if phone has internet (4G / any Wi-Fi)
            handleCloudSync(pcUrl, lanStatus != null, manual);

            // Update quiet persistent status bar summary
            if (SyncPrefs.hasPendingCloudUpload(this)) {
                int cnt = Math.max(1, SyncPrefs.getPendingChangesCount(this));
                updateServiceNotification("📲 محمول (" + cnt + ") تحديث من المصنع — بانتظار الإنترنت للرفع");
            } else if (SyncPrefs.isLanCurrentlyConnected(this)) {
                updateServiceNotification("📶 متصل بكمبيوتر المصنع — كل البيانات محدثة");
            } else {
                updateServiceNotification("☁️ جاهز وفي الخلفية — آخر رفع: " + SyncPrefs.getLastCloudUploadTime(this));
            }
        } catch (Exception e) {
            if (manual) {
                SyncPrefs.appendLog(this, "⚠️ تنبيه مزامنة: " + e.getMessage());
            }
        } finally {
            cycleRunning.set(false);
            notifyUi();
        }
    }

    private void handleFactoryLanSync(String pcUrl, JSONObject lanStatus, boolean manual) {
        int pcLanVer = lanStatus.optInt("lanVersion", 0);
        boolean pcHasUnsynced = lanStatus.optBoolean("hasUnsyncedCloudChanges", false);
        int pcUnsyncedCount = Math.max(1, lanStatus.optInt("unsyncedChangesCount", 1));
        String carrierName = SyncPrefs.getCarrierName(this);

        // 1) If phone uploaded to Cloud while outside on 4G, deliver ACK + fresh HQ cloud updates to Factory PC!
        int pendingAckVer = SyncPrefs.getPendingAckToPcVersion(this);
        JSONObject localCarried = SyncPrefs.readCarriedState(this);
        if (pendingAckVer > 0 && localCarried != null) {
            JSONObject ackRes = postLanCloudAck(pcUrl, pendingAckVer, carrierName, localCarried);
            if (ackRes != null && ackRes.optBoolean("ok", false)) {
                SyncPrefs.setPendingAckToPcVersion(this, 0);
                JSONObject returnedState = ackRes.optJSONObject("state");
                if (returnedState != null) {
                    SyncPrefs.writeCarriedState(this, SmartMerge.mergeState(localCarried, returnedState));
                }
                JSONObject newSt = ackRes.optJSONObject("status");
                if (newSt != null) {
                    pcLanVer = newSt.optInt("lanVersion", pcLanVer);
                    pcHasUnsynced = newSt.optBoolean("hasUnsyncedCloudChanges", false);
                    pcUnsyncedCount = Math.max(1, newSt.optInt("unsyncedChangesCount", 1));
                }
                SyncPrefs.appendLog(this, "💻✅ تم تسليم تحديثات السحابة وتأكيد الرفع لكمبيوتر المصنع.");
            }
        }

        // 2) Pull latest factory PC data over local Wi-Fi if PC has unsynced edits or newer version!
        int lastSeenVer = SyncPrefs.getLastSeenLanVersion(this);
        int pendingVer = SyncPrefs.getPendingLanVersion(this);
        boolean needPull = manual || localCarried == null || pcLanVer > lastSeenVer || (pcHasUnsynced && pcLanVer > pendingVer);
        if (needPull) {
            try {
                String qName = URLEncoder.encode(carrierName, "UTF-8");
                String raw = httpRequest(pcUrl + "/api/data?carrier=1&carrierName=" + qName, "GET", null, 8000);
                if (raw != null && raw.length() > 20) {
                    JSONObject pcData = new JSONObject(raw);
                    JSONArray users = pcData.optJSONArray("users");
                    if (users != null && users.length() > 0) {
                        JSONObject merged = localCarried != null ? SmartMerge.mergeState(localCarried, pcData) : pcData;
                        SyncPrefs.writeCarriedState(this, merged);
                        SyncPrefs.setLastSeenLanVersion(this, pcLanVer);
                        SyncPrefs.setLastPickupTimeNow(this);

                        if (pcHasUnsynced) {
                            boolean isNewPickup = !SyncPrefs.hasPendingCloudUpload(this) || pcLanVer > pendingVer;
                            SyncPrefs.setPendingCloudUpload(this, true, pcLanVer, pcUnsyncedCount);
                            if (isNewPickup || manual) {
                                String msg = "📲 تم سحب (" + pcUnsyncedCount + ") تحديث من كمبيوتر المصنع على موبايلك";
                                SyncPrefs.appendLog(this, msg);
                                postEventNotification("تم استلام بيانات المصنع", msg + " — ستُرفع للسحابة تلقائياً فور توفر الإنترنت.");
                            }
                        } else if (manual) {
                            SyncPrefs.appendLog(this, "📶 كمبيوتر المصنع متزامن بالفعل (لا توجد حركات معلقة).");
                        }
                    }
                }
            } catch (Exception e) {
                if (manual) SyncPrefs.appendLog(this, "⚠️ تعذر قراءة بيانات كمبيوتر المصنع: " + e.getMessage());
            }
        }
    }

    private void handleCloudSync(String pcUrl, boolean pcCurrentlyReachable, boolean manual) {
        boolean hasPending = SyncPrefs.hasPendingCloudUpload(this);
        long nowMs = System.currentTimeMillis();

        // If carrying unsynced factory PC data -> upload immediately as soon as internet responds!
        if (hasPending) {
            JSONObject carried = SyncPrefs.readCarriedState(this);
            if (carried == null) {
                SyncPrefs.setPendingCloudUpload(this, false, 0, 0);
                return;
            }
            try {
                String cloudRaw = httpRequest(SyncPrefs.FIREBASE_URL, "GET", null, 12000);
                if (cloudRaw == null || cloudRaw.length() < 20) return;
                JSONObject liveCloud = new JSONObject(cloudRaw);
                JSONObject merged = SmartMerge.mergeState(liveCloud, carried);
                if (!SmartMerge.isSafeToPushToCloud(liveCloud, merged)) {
                    SyncPrefs.appendLog(this, "🛡️ تم إيقاف الرفع لحماية بيانات السحابة (فحص الأمان).");
                    return;
                }
                long stampNow = System.currentTimeMillis();
                JSONObject stampObj = new JSONObject();
                stampObj.put("v", stampNow);
                merged.put("syncStamp", stampObj);

                String putRes = httpRequest(SyncPrefs.FIREBASE_URL, "PUT", merged.toString(), 18000);
                if (putRes != null) {
                    // Bump tiny syncStamp so all HQ users refresh immediately
                    try {
                        httpRequest(SyncPrefs.FIREBASE_STAMP_URL, "PUT", "{\"v\":" + stampNow + "}", 5000);
                    } catch (Exception ignored) {}

                    int uploadedCount = Math.max(1, SyncPrefs.getPendingChangesCount(this));
                    int ackVer = SyncPrefs.getPendingLanVersion(this);

                    SyncPrefs.writeCarriedState(this, merged);
                    SyncPrefs.setLastCloudStampV(this, stampNow);
                    SyncPrefs.setLastCloudPullMs(this, stampNow);
                    SyncPrefs.setLastCloudUploadTimeNow(this);
                    SyncPrefs.setPendingCloudUpload(this, false, 0, 0);
                    SyncPrefs.setPendingAckToPcVersion(this, ackVer);

                    String okMsg = "☁️✅ تم رفع (" + uploadedCount + ") تحديث من المصنع للسحابة بنجاح!";
                    SyncPrefs.appendLog(this, okMsg);
                    postEventNotification("تم رفع بيانات المصنع للسحابة", okMsg);

                    // If PC is also reachable right now, immediately ACK back!
                    if (pcCurrentlyReachable && !pcUrl.isEmpty()) {
                        JSONObject ackRes = postLanCloudAck(pcUrl, ackVer, SyncPrefs.getCarrierName(this), merged);
                        if (ackRes != null && ackRes.optBoolean("ok", false)) {
                            SyncPrefs.setPendingAckToPcVersion(this, 0);
                        }
                    }
                }
            } catch (Exception ignored) {
                // No internet yet -> stay silent, retry automatically on next tick or NetworkCallback!
            }
            return;
        }

        // Not carrying pending factory uploads: silently check tiny 25-byte syncStamp every 3 minutes
        // so phone always brings fresh HQ cloud updates back to the factory PC!
        if (!manual && (nowMs - SyncPrefs.getLastCloudPullMs(this) < 180_000L)) {
            return;
        }
        try {
            String stampRaw = httpRequest(SyncPrefs.FIREBASE_STAMP_URL, "GET", null, 5000);
            if (stampRaw == null || stampRaw.isEmpty()) return;
            JSONObject stObj = new JSONObject(stampRaw);
            long remoteV = stObj.optLong("v", 0L);
            if (remoteV > 0 && remoteV != SyncPrefs.getLastCloudStampV(this)) {
                String cloudRaw = httpRequest(SyncPrefs.FIREBASE_URL, "GET", null, 12000);
                if (cloudRaw != null && cloudRaw.length() > 20) {
                    JSONObject liveCloud = new JSONObject(cloudRaw);
                    JSONObject local = SyncPrefs.readCarriedState(this);
                    JSONObject merged = local != null ? SmartMerge.mergeState(local, liveCloud) : liveCloud;
                    if (SyncPrefs.writeCarriedState(this, merged)) {
                        SyncPrefs.setLastCloudStampV(this, remoteV);
                        SyncPrefs.setLastCloudPullMs(this, nowMs);
                        SyncPrefs.setPendingAckToPcVersion(this, Math.max(1, SyncPrefs.getLastSeenLanVersion(this)));
                        SyncPrefs.appendLog(this, "☁️⬇️ تم سحب تحديثات جديدة من الشركة (ستُنقل لكمبيوتر المصنع عند العودة).");
                        if (pcCurrentlyReachable && !pcUrl.isEmpty()) {
                            JSONObject ackRes = postLanCloudAck(pcUrl, SyncPrefs.getLastSeenLanVersion(this), SyncPrefs.getCarrierName(this), merged);
                            if (ackRes != null && ackRes.optBoolean("ok", false)) {
                                SyncPrefs.setPendingAckToPcVersion(this, 0);
                                SyncPrefs.appendLog(this, "💻✅ تم تحديث كمبيوتر المصنع ببيانات الشركة الجديدة.");
                            }
                        }
                    }
                }
            } else {
                SyncPrefs.setLastCloudPullMs(this, nowMs);
            }
        } catch (Exception ignored) {}
    }

    private JSONObject postLanCloudAck(String pcUrl, int ackedVer, String carrierName, JSONObject mergedState) {
        try {
            JSONObject body = new JSONObject();
            body.put("ackedLanVersion", ackedVer);
            body.put("carrierName", carrierName);
            body.put("state", mergedState);
            String res = httpRequest(pcUrl + "/api/lan-cloud-ack", "POST", body.toString(), 9000);
            if (res != null && !res.isEmpty()) {
                return new JSONObject(res);
            }
        } catch (Exception ignored) {}
        return null;
    }

    private String httpRequest(String urlStr, String method, String jsonBody, int timeoutMs) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setUseCaches(false);
            if (jsonBody != null) {
                byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return null;
            }
            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = is.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return new String(bos.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
