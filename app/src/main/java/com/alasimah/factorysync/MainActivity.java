package com.alasimah.factorysync;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Single-Icon Unified Al-Asimah Factory Android App (v2.0):
 * - Opens the FULL Factory ERP directly in full-screen offline-first WebView (http://127.0.0.1:18095/).
 * - Automatically discovers ANY Factory PC IP on port 8095, syncs data & OTA updates (including server self-updates!)
 *   over local Wi-Fi (0 bytes internet) OR directly with Firebase Cloud whenever internet is available!
 * - Compact corner status pill opens the Sync Diagnostics & Auto-IP overlay anytime without leaving the app.
 */
public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQ_CODE = 301;

    private WebView webView;
    private TextView pillStatus;
    private ScrollView syncDrawerOverlay;

    private TextView tvServiceBadge;
    private TextView tvStatusSummary;
    private TextView tvMetaDetails;
    private TextView tvLogs;
    private EditText etPcUrl;
    private EditText etCarrierName;
    private Button btnToggleService;

    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (FactorySyncService.BROADCAST_OTA_UPDATED.equals(intent.getAction())) {
                int ver = intent.getIntExtra("version", 0);
                Toast.makeText(MainActivity.this, "🚀 تم تحديث التطبيق تلقائياً إلى الإصدار v" + ver + " — جاري التنشيط...", Toast.LENGTH_LONG).show();
                if (webView != null) {
                    webView.postDelayed(() -> webView.reload(), 800);
                }
            }
            refreshUi();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 1) Guarantee embedded local web bridge & seeded web_ota/ are running BEFORE loading WebView!
        OtaWebStore.ensureSeededFromAssets(this);
        FactorySyncService.ensureLocalBridgeRunning(this);

        // 2) Start 24/7 background sync service
        requestNotificationPermissionIfNeeded();
        if (SyncPrefs.isServiceEnabled(this) && !FactorySyncService.isServiceRunning()) {
            FactorySyncService.startService(this);
        }

        // 3) Build Full-Screen Unified WebView + Corner Status Pill + Sync Drawer Overlay
        buildUnifiedUi();
        loadLocalBridgeUrl();
        refreshUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        IntentFilter filter = new IntentFilter();
        filter.addAction(FactorySyncService.BROADCAST_STATUS_UPDATED);
        filter.addAction(FactorySyncService.BROADCAST_OTA_UPDATED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(statusReceiver, filter);
        }
        FactorySyncService.ensureLocalBridgeRunning(this);
        FactorySyncService.requestSyncNow(this);
        refreshUi();
    }

    @Override
    protected void onPause() {
        try {
            unregisterReceiver(statusReceiver);
        } catch (Exception ignored) {}
        super.onPause();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQ_CODE) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (syncDrawerOverlay != null && syncDrawerOverlay.getVisibility() == View.VISIBLE) {
            syncDrawerOverlay.setVisibility(View.GONE);
            return;
        }
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){ if(typeof closeModal==='function' && document.getElementById('modal-root') && document.getElementById('modal-root').innerHTML.trim()!==''){ closeModal(); return 'MODAL_CLOSED'; } return 'NO_MODAL'; })()",
                    val -> {
                        if (val != null && val.contains("MODAL_CLOSED")) return;
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            long now = System.currentTimeMillis();
                            if (now - lastBackPressMs < 2000) {
                                finish();
                            } else {
                                lastBackPressMs = now;
                                Toast.makeText(MainActivity.this, "اضغط رجوع مرة أخرى للخروج (المزامنة ستظل شغالة في الخلفية)", Toast.LENGTH_SHORT).show();
                            }
                        }
                    }
            );
            return;
        }
        super.onBackPressed();
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 201);
            }
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void buildUnifiedUi() {
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.parseColor("#F8FAFC"));

        // 1) Full-screen ERP WebView
        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setAllowContentAccess(true);
        ws.setJavaScriptCanOpenWindowsAutomatically(true);
        ws.setSupportMultipleWindows(false);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ws.setMediaPlaybackRequiresUserGesture(false);

        webView.addJavascriptInterface(new AndroidUnifiedJsBridge(), "AndroidUnifiedApp");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String url = uri.toString();
                // Keep local unified bridge inside WebView
                if (url.startsWith("http://127.0.0.1:" + SyncPrefs.LOCAL_BRIDGE_PORT)) {
                    return false;
                }
                // Open WhatsApp, phone dialer, mailto, or external links cleanly in native Android apps!
                if (url.startsWith("whatsapp:") || url.startsWith("https://wa.me/") || url.startsWith("https://api.whatsapp.com/")
                        || url.startsWith("tel:") || url.startsWith("mailto:") || url.startsWith("intent:")) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                        startActivity(intent);
                        return true;
                    } catch (Exception ignored) {
                        return true;
                    }
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                // Hook window.print() to trigger native Android Print / Save PDF seamlessly!
                view.evaluateJavascript(
                        "(function(){ if(!window.__androidPrintHooked && window.AndroidUnifiedApp){ window.__androidPrintHooked=true; window.print=function(){ window.AndroidUnifiedApp.printCurrentPage(document.title || 'مصنع العاصمة'); }; } })();",
                        null
                );
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("🏭 مصنع العاصمة")
                        .setMessage(message)
                        .setPositiveButton("حسناً", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("🏭 تأكيد الإجراء")
                        .setMessage(message)
                        .setPositiveButton("تأكيد", (d, w) -> result.confirm())
                        .setNegativeButton("إلغاء", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue == null ? "" : defaultValue);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("🏭 مصنع العاصمة")
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton("موافق", (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton("إلغاء", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCb, FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = filePathCb;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ_CODE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        container.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        // 2) Sleek floating compact Sync Status Pill (top-left corner — tap to view/manage auto-IP & sync status)
        pillStatus = new TextView(this);
        pillStatus.setText("🏭 المزامنة");
        pillStatus.setTextColor(Color.WHITE);
        pillStatus.setTextSize(11.5f);
        pillStatus.setTypeface(Typeface.DEFAULT_BOLD);
        pillStatus.setPadding(dp(10), dp(5), dp(10), dp(5));
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#CC0F766E"));
        pillBg.setCornerRadius(dp(18));
        pillStatus.setBackground(pillBg);
        pillStatus.setElevation(dp(6));
        pillStatus.setOnClickListener(v -> {
            refreshUi();
            syncDrawerOverlay.setVisibility(View.VISIBLE);
        });
        FrameLayout.LayoutParams pillLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.START
        );
        pillLp.setMargins(dp(10), dp(10), dp(10), dp(14));
        container.addView(pillStatus, pillLp);

        // 3) Collapsible Sync & Auto-IP Diagnostics Overlay (hidden by default!)
        syncDrawerOverlay = buildSyncDiagnosticsDrawer();
        syncDrawerOverlay.setVisibility(View.GONE);
        container.addView(syncDrawerOverlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        setContentView(container);
    }

    private void loadLocalBridgeUrl() {
        String url = "http://127.0.0.1:" + SyncPrefs.LOCAL_BRIDGE_PORT + "/";
        webView.postDelayed(() -> webView.loadUrl(url), 120);
    }

    private ScrollView buildSyncDiagnosticsDrawer() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#F1F5F9"));
        scroll.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        scroll.setClickable(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        root.setPadding(pad, pad, pad, pad);
        scroll.addView(root);

        // Header Card with Back to ERP button
        LinearLayout headerCard = makeCard("#0F766E");
        TextView title = new TextView(this);
        title.setText("🏭 حالة الاتصال والمزامنة التلقائية (أيقونة واحدة)");
        title.setTextColor(Color.WHITE);
        title.setTextSize(17.5f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        headerCard.addView(title);

        TextView sub = new TextView(this);
        sub.setText("التطبيق يكتشف أي IP لكمبيوتر المصنع تلقائياً على الواي فاي، ويزامن البيانات وتحديثات السيستم مع السحابة وكمبيوتر المصنع بدون أي تدخل.");
        sub.setTextColor(Color.parseColor("#CCFBF1"));
        sub.setTextSize(12.5f);
        sub.setPadding(0, dp(6), 0, dp(10));
        headerCard.addView(sub);

        Button btnCloseDrawer = makeButton("⬅️ العودة إلى برنامج مصنع العاصمة", "#1E293B");
        btnCloseDrawer.setOnClickListener(v -> syncDrawerOverlay.setVisibility(View.GONE));
        headerCard.addView(btnCloseDrawer, fullParams(dp(2)));
        root.addView(headerCard);

        // Live Status Card
        LinearLayout statusCard = makeCard("#FFFFFF");
        tvServiceBadge = new TextView(this);
        tvServiceBadge.setTextSize(14.5f);
        tvServiceBadge.setTypeface(Typeface.DEFAULT_BOLD);
        statusCard.addView(tvServiceBadge);

        tvStatusSummary = new TextView(this);
        tvStatusSummary.setTextSize(13.5f);
        tvStatusSummary.setTextColor(Color.parseColor("#0F172A"));
        tvStatusSummary.setPadding(0, dp(8), 0, dp(6));
        statusCard.addView(tvStatusSummary);

        tvMetaDetails = new TextView(this);
        tvMetaDetails.setTextSize(12.5f);
        tvMetaDetails.setTextColor(Color.parseColor("#475569"));
        statusCard.addView(tvMetaDetails);
        root.addView(statusCard);

        // Settings Card (Auto-discovered PC IP + Carrier Name)
        LinearLayout cfgCard = makeCard("#FFFFFF");
        TextView lblPc = new TextView(this);
        lblPc.setText("💻 عنوان كمبيوتر المصنع المكتشف تلقائياً (أي IP):");
        lblPc.setTextSize(13);
        lblPc.setTypeface(Typeface.DEFAULT_BOLD);
        lblPc.setTextColor(Color.parseColor("#0F172A"));
        cfgCard.addView(lblPc);

        etPcUrl = new EditText(this);
        etPcUrl.setHint("يُكتشف تلقائياً على واي فاي المصنع");
        etPcUrl.setText(SyncPrefs.getPcLanUrl(this));
        etPcUrl.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        etPcUrl.setTextDirection(View.TEXT_DIRECTION_LTR);
        etPcUrl.setGravity(Gravity.LEFT);
        cfgCard.addView(etPcUrl);

        TextView lblName = new TextView(this);
        lblName.setText("👤 اسم صاحب الموبايل:");
        lblName.setTextSize(13);
        lblName.setTypeface(Typeface.DEFAULT_BOLD);
        lblName.setTextColor(Color.parseColor("#0F172A"));
        lblName.setPadding(0, dp(6), 0, 0);
        cfgCard.addView(lblName);

        etCarrierName = new EditText(this);
        etCarrierName.setHint("المدير الإداري");
        etCarrierName.setText(SyncPrefs.getCarrierName(this));
        cfgCard.addView(etCarrierName);

        LinearLayout rowSave = new LinearLayout(this);
        rowSave.setOrientation(LinearLayout.HORIZONTAL);
        rowSave.setPadding(0, dp(6), 0, 0);

        Button btnSave = makeButton("💾 حفظ", "#0F766E");
        btnSave.setOnClickListener(v -> {
            SyncPrefs.setPcLanUrl(this, etPcUrl.getText().toString());
            SyncPrefs.setCarrierName(this, etCarrierName.getText().toString());
            etPcUrl.setText(SyncPrefs.getPcLanUrl(this));
            Toast.makeText(this, "✅ تم الحفظ", Toast.LENGTH_SHORT).show();
            FactorySyncService.requestSyncNow(this);
            refreshUi();
        });
        rowSave.addView(btnSave, weightedParams(1, dp(4)));

        Button btnDiscover = makeButton("🔍 اكتشاف IP تلقائي", "#0284C7");
        btnDiscover.setOnClickListener(v -> {
            SyncPrefs.setCarrierName(this, etCarrierName.getText().toString());
            FactorySyncService.requestDiscoverNow(this);
            Toast.makeText(this, "🔍 جاري البحث عن كمبيوتر المصنع...", Toast.LENGTH_SHORT).show();
        });
        rowSave.addView(btnDiscover, weightedParams(1, dp(4)));
        cfgCard.addView(rowSave);
        root.addView(cfgCard);

        // Quick Controls Card
        LinearLayout ctrlCard = makeCard("#FFFFFF");
        Button btnSyncNow = makeButton("🔄 مزامنة وفحص التحديثات الآن (المصنع ↔ السحابة)", "#16A34A");
        btnSyncNow.setOnClickListener(v -> {
            FactorySyncService.requestSyncNow(this);
            Toast.makeText(this, "🔄 جاري المزامنة وفحص التحديثات...", Toast.LENGTH_SHORT).show();
        });
        ctrlCard.addView(btnSyncNow, fullParams(dp(4)));

        Button btnReloadWeb = makeButton("🔃 تنشيط شاشة البرنامج الآن", "#0284C7");
        btnReloadWeb.setOnClickListener(v -> {
            syncDrawerOverlay.setVisibility(View.GONE);
            if (webView != null) webView.reload();
        });
        ctrlCard.addView(btnReloadWeb, fullParams(dp(4)));

        btnToggleService = makeButton("⏹️ إيقاف المزامنة الخلفية", "#DC2626");
        btnToggleService.setOnClickListener(v -> {
            if (FactorySyncService.isServiceRunning()) {
                FactorySyncService.stopServiceNow(this);
                Toast.makeText(this, "⏹️ تم إيقاف المزامنة الخلفية", Toast.LENGTH_SHORT).show();
            } else {
                SyncPrefs.setServiceEnabled(this, true);
                FactorySyncService.startService(this);
                Toast.makeText(this, "▶️ تم تشغيل المزامنة الخلفية 24/7", Toast.LENGTH_SHORT).show();
            }
            refreshUi();
        });
        ctrlCard.addView(btnToggleService, fullParams(dp(4)));

        Button btnBattery = makeButton("🔋 السماح بالعمل في الخلفية بدون توقف (سامسونج/شاومي)", "#D97706");
        btnBattery.setOnClickListener(v -> openBatteryOptimizationExemption());
        ctrlCard.addView(btnBattery, fullParams(dp(4)));
        root.addView(ctrlCard);

        // Activity Log Card
        LinearLayout logCard = makeCard("#0F172A");
        TextView logHdr = new TextView(this);
        logHdr.setText("📋 سجل آخر حركات المزامنة والتحديثات:");
        logHdr.setTextColor(Color.parseColor("#38BDF8"));
        logHdr.setTextSize(13);
        logHdr.setTypeface(Typeface.DEFAULT_BOLD);
        logCard.addView(logHdr);

        tvLogs = new TextView(this);
        tvLogs.setTextColor(Color.parseColor("#E2E8F0"));
        tvLogs.setTextSize(11.5f);
        tvLogs.setPadding(0, dp(8), 0, 0);
        logCard.addView(tvLogs);
        root.addView(logCard);

        return scroll;
    }

    private class AndroidUnifiedJsBridge {
        @JavascriptInterface
        public void openSyncDrawer() {
            runOnUiThread(() -> {
                refreshUi();
                if (syncDrawerOverlay != null) syncDrawerOverlay.setVisibility(View.VISIBLE);
            });
        }

        @JavascriptInterface
        public void triggerSyncNow() {
            FactorySyncService.requestSyncNow(MainActivity.this);
        }

        @JavascriptInterface
        public void printCurrentPage(final String jobTitle) {
            runOnUiThread(() -> {
                try {
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (pm != null && webView != null) {
                        String name = (jobTitle == null || jobTitle.trim().isEmpty()) ? "AlAsimah_Report" : jobTitle.trim();
                        PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(name);
                        pm.print(name, adapter, new PrintAttributes.Builder().build());
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "تعذر فتح الطباعة: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    private void openBatteryOptimizationExemption() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null && pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    Toast.makeText(this, "✅ التطبيق مستثنى بالفعل وشغال 24/7 بدون توقف!", Toast.LENGTH_LONG).show();
                    return;
                }
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getPackageName()));
                startActivity(intent);
            }
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {}
        }
    }

    private void refreshUi() {
        boolean running = FactorySyncService.isServiceRunning();
        boolean lanOk = SyncPrefs.isLanCurrentlyConnected(this);
        boolean cloudOk = SyncPrefs.isCloudCurrentlyReachable(this);
        boolean pending = SyncPrefs.hasPendingCloudUpload(this);
        int cnt = SyncPrefs.getPendingChangesCount(this);
        int otaVer = OtaWebStore.getLocalOtaVersion(this);
        String pcUrl = SyncPrefs.getPcLanUrl(this);

        // Update compact corner pill
        if (pillStatus != null) {
            GradientDrawable pillBg = new GradientDrawable();
            pillBg.setCornerRadius(dp(18));
            if (pending) {
                pillStatus.setText("📲 معلق (" + Math.max(1, cnt) + ") • v" + otaVer);
                pillBg.setColor(Color.parseColor("#DDD97706"));
            } else if (lanOk) {
                pillStatus.setText("📶 المصنع • v" + otaVer);
                pillBg.setColor(Color.parseColor("#DD0F766E"));
            } else if (cloudOk) {
                pillStatus.setText("☁️ السحابة • v" + otaVer);
                pillBg.setColor(Color.parseColor("#DD0284C7"));
            } else {
                pillStatus.setText("📴 أوفلاين • v" + otaVer);
                pillBg.setColor(Color.parseColor("#DD475569"));
            }
            pillStatus.setBackground(pillBg);
        }

        if (tvServiceBadge == null) return;

        if (running) {
            tvServiceBadge.setText("🟢 المزامنة الخلفية شغالة 24/7 (الإصدار المحلي v" + otaVer + ")");
            tvServiceBadge.setTextColor(Color.parseColor("#047857"));
            btnToggleService.setText("⏹️ إيقاف المزامنة الخلفية");
            setButtonColor(btnToggleService, "#DC2626");
        } else {
            tvServiceBadge.setText("🔴 المزامنة الخلفية متوقفة (الإصدار المحلي v" + otaVer + ")");
            tvServiceBadge.setTextColor(Color.parseColor("#DC2626"));
            btnToggleService.setText("▶️ تشغيل المزامنة الخلفية 24/7");
            setButtonColor(btnToggleService, "#0F766E");
        }

        tvStatusSummary.setText(SyncPrefs.getLastStatusText(this));
        String details =
                "• كمبيوتر المصنع: " + (lanOk ? "✅ متصل الآن (" + pcUrl + ")" : "⚪ غير متصل بواي فاي المصنع حالياً") + "\n" +
                "• اتصال السحابة: " + (cloudOk ? "☁️✅ متصل بالإنترنت والسحابة" : "⚪ أوفلاين (شغال من الكاش المحلي)") + "\n" +
                "• تحديثات معلقة للرفع: " + (pending ? "📲 يوجد (" + Math.max(1, cnt) + ") تحديث بانتظار الإنترنت" : "✅ كل البيانات مرفوعة ومطابقة") + "\n" +
                "• إصدار النظام المحفوظ بالموبايل: v" + otaVer + "\n" +
                "• آخر سحب من المصنع: " + SyncPrefs.getLastPickupTime(this) + " | آخر رفع: " + SyncPrefs.getLastCloudUploadTime(this);
        tvMetaDetails.setText(details);
        tvLogs.setText(SyncPrefs.getLogsAsText(this));

        if (!pcUrl.isEmpty() && etPcUrl != null && etPcUrl.getText().toString().trim().isEmpty()) {
            etPcUrl.setText(pcUrl);
        }
    }

    private LinearLayout makeCard(String bgHex) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setCornerRadius(dp(14));
        card.setBackground(bg);
        int p = dp(14);
        card.setPadding(p, p, p, p);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.bottomMargin = dp(12);
        card.setLayoutParams(lp);
        return card;
    }

    private Button makeButton(String text, String colorHex) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextSize(13.5f);
        b.setAllCaps(false);
        setButtonColor(b, colorHex);
        return b;
    }

    private void setButtonColor(Button b, String colorHex) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(colorHex));
        gd.setCornerRadius(dp(10));
        b.setBackground(gd);
    }

    private LinearLayout.LayoutParams fullParams(int marginPx) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = marginPx;
        lp.bottomMargin = marginPx;
        return lp;
    }

    private LinearLayout.LayoutParams weightedParams(float w, int marginPx) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                0,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                w
        );
        lp.leftMargin = marginPx;
        lp.rightMargin = marginPx;
        return lp;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
