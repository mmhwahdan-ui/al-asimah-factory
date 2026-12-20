package com.alasimah.factorysync;

import android.Manifest;
import android.app.Activity;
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
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Simple, crystal-clear Arabic RTL screen for Admin Manager & Warehouse Keeper.
 * Once started, user can close this screen completely — sync keeps running 24/7 in background!
 */
public class MainActivity extends Activity {

    private TextView tvServiceBadge;
    private TextView tvStatusSummary;
    private TextView tvMetaDetails;
    private TextView tvLogs;
    private EditText etPcUrl;
    private EditText etCarrierName;
    private Button btnToggleService;

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshUi();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        buildUi();
        requestNotificationPermissionIfNeeded();
        if (SyncPrefs.isServiceEnabled(this) && !FactorySyncService.isServiceRunning()) {
            FactorySyncService.startService(this);
        }
        refreshUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        IntentFilter filter = new IntentFilter(FactorySyncService.BROADCAST_STATUS_UPDATED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(statusReceiver, filter);
        }
        refreshUi();
    }

    @Override
    protected void onPause() {
        try {
            unregisterReceiver(statusReceiver);
        } catch (Exception ignored) {}
        super.onPause();
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 201);
            }
        }
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#F1F5F9"));
        scroll.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        root.setPadding(pad, pad, pad, pad);
        scroll.addView(root);

        // Header Card
        LinearLayout headerCard = makeCard("#0F766E");
        TextView title = new TextView(this);
        title.setText("🏭 مزامنة مصنع العاصمة (24/7)");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        headerCard.addView(title);

        TextView sub = new TextView(this);
        sub.setText("مزامنة تلقائية في الخلفية بين كمبيوتر المصنع والسحابة بدون فتح المتصفح وبدون أي تعارض مع نت المصنع أو الهوت سبوت.");
        sub.setTextColor(Color.parseColor("#CCFBF1"));
        sub.setTextSize(13);
        sub.setPadding(0, dp(6), 0, 0);
        headerCard.addView(sub);
        root.addView(headerCard);

        // Live Status Card
        LinearLayout statusCard = makeCard("#FFFFFF");
        tvServiceBadge = new TextView(this);
        tvServiceBadge.setTextSize(15);
        tvServiceBadge.setTypeface(Typeface.DEFAULT_BOLD);
        statusCard.addView(tvServiceBadge);

        tvStatusSummary = new TextView(this);
        tvStatusSummary.setTextSize(14);
        tvStatusSummary.setTextColor(Color.parseColor("#0F172A"));
        tvStatusSummary.setPadding(0, dp(8), 0, dp(6));
        statusCard.addView(tvStatusSummary);

        tvMetaDetails = new TextView(this);
        tvMetaDetails.setTextSize(12.5f);
        tvMetaDetails.setTextColor(Color.parseColor("#475569"));
        statusCard.addView(tvMetaDetails);
        root.addView(statusCard);

        // Settings Card (PC IP + Carrier Name)
        LinearLayout cfgCard = makeCard("#FFFFFF");
        TextView lblPc = new TextView(this);
        lblPc.setText("💻 رابط كمبيوتر المصنع على الواي فاي (يُكتشف تلقائياً):");
        lblPc.setTextSize(13.5f);
        lblPc.setTypeface(Typeface.DEFAULT_BOLD);
        lblPc.setTextColor(Color.parseColor("#0F172A"));
        cfgCard.addView(lblPc);

        etPcUrl = new EditText(this);
        etPcUrl.setHint("مثال: http://192.168.1.25:8095");
        etPcUrl.setText(SyncPrefs.getPcLanUrl(this));
        etPcUrl.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        etPcUrl.setTextDirection(View.TEXT_DIRECTION_LTR);
        etPcUrl.setGravity(Gravity.LEFT);
        cfgCard.addView(etPcUrl);

        TextView lblName = new TextView(this);
        lblName.setText("👤 اسم صاحب الموبايل (مثل: المدير الإداري أو أمين المخزن):");
        lblName.setTextSize(13.5f);
        lblName.setTypeface(Typeface.DEFAULT_BOLD);
        lblName.setTextColor(Color.parseColor("#0F172A"));
        lblName.setPadding(0, dp(8), 0, 0);
        cfgCard.addView(lblName);

        etCarrierName = new EditText(this);
        etCarrierName.setHint("المدير الإداري");
        etCarrierName.setText(SyncPrefs.getCarrierName(this));
        cfgCard.addView(etCarrierName);

        LinearLayout rowSave = new LinearLayout(this);
        rowSave.setOrientation(LinearLayout.HORIZONTAL);
        rowSave.setPadding(0, dp(8), 0, 0);

        Button btnSave = makeButton("💾 حفظ الإعدادات", "#0F766E");
        btnSave.setOnClickListener(v -> {
            SyncPrefs.setPcLanUrl(this, etPcUrl.getText().toString());
            SyncPrefs.setCarrierName(this, etCarrierName.getText().toString());
            etPcUrl.setText(SyncPrefs.getPcLanUrl(this));
            Toast.makeText(this, "✅ تم حفظ الإعدادات", Toast.LENGTH_SHORT).show();
            FactorySyncService.requestSyncNow(this);
            refreshUi();
        });
        rowSave.addView(btnSave, weightedParams(1, dp(4)));

        Button btnDiscover = makeButton("🔍 بحث تلقائي على الواي فاي", "#0284C7");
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
        Button btnSyncNow = makeButton("🔄 مزامنة فورية الآن (كمبيوتر المصنع ↔ السحابة)", "#16A34A");
        btnSyncNow.setOnClickListener(v -> {
            FactorySyncService.requestSyncNow(this);
            Toast.makeText(this, "🔄 جاري المزامنة الآن...", Toast.LENGTH_SHORT).show();
        });
        ctrlCard.addView(btnSyncNow, fullParams(dp(4)));

        btnToggleService = makeButton("⏹️ إيقاف الخدمة الخلفية", "#DC2626");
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

        Button btnBattery = makeButton("🔋 السماح بالعمل في الخلفية بدون توقف (مهم لسامسونج/شاومي)", "#D97706");
        btnBattery.setOnClickListener(v -> openBatteryOptimizationExemption());
        ctrlCard.addView(btnBattery, fullParams(dp(4)));
        root.addView(ctrlCard);

        // Activity Log Card
        LinearLayout logCard = makeCard("#0F172A");
        TextView logHdr = new TextView(this);
        logHdr.setText("📋 سجل آخر حركات المزامنة:");
        logHdr.setTextColor(Color.parseColor("#38BDF8"));
        logHdr.setTextSize(13.5f);
        logHdr.setTypeface(Typeface.DEFAULT_BOLD);
        logCard.addView(logHdr);

        tvLogs = new TextView(this);
        tvLogs.setTextColor(Color.parseColor("#E2E8F0"));
        tvLogs.setTextSize(12);
        tvLogs.setPadding(0, dp(8), 0, 0);
        logCard.addView(tvLogs);
        root.addView(logCard);

        setContentView(scroll);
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
        boolean pending = SyncPrefs.hasPendingCloudUpload(this);
        int cnt = SyncPrefs.getPendingChangesCount(this);
        String pcUrl = SyncPrefs.getPcLanUrl(this);

        if (running) {
            tvServiceBadge.setText("🟢 خدمة المزامنة الخلفية شغالة 24/7 (يمكنك قفل هذه الشاشة)");
            tvServiceBadge.setTextColor(Color.parseColor("#047857"));
            btnToggleService.setText("⏹️ إيقاف الخدمة الخلفية");
            setButtonColor(btnToggleService, "#DC2626");
        } else {
            tvServiceBadge.setText("🔴 خدمة المزامنة الخلفية متوقفة");
            tvServiceBadge.setTextColor(Color.parseColor("#DC2626"));
            btnToggleService.setText("▶️ تشغيل الخدمة الخلفية 24/7");
            setButtonColor(btnToggleService, "#0F766E");
        }

        tvStatusSummary.setText(SyncPrefs.getLastStatusText(this));
        String details =
                "• اتصال كمبيوتر المصنع: " + (lanOk ? "✅ متصل الآن (" + pcUrl + ")" : "⚪ خارج واي فاي المصنع") + "\n" +
                "• البيانات المحمولة للرفع للسحابة: " + (pending ? "📲 يوجد (" + Math.max(1, cnt) + ") تحديث بانتظار الإنترنت" : "☁️✅ لا يوجد — كل البيانات مرفوعة") + "\n" +
                "• آخر سحب من كمبيوتر المصنع: " + SyncPrefs.getLastPickupTime(this) + "\n" +
                "• آخر رفع ناجح للسحابة: " + SyncPrefs.getLastCloudUploadTime(this);
        tvMetaDetails.setText(details);
        tvLogs.setText(SyncPrefs.getLogsAsText(this));

        if (!pcUrl.isEmpty() && etPcUrl.getText().toString().trim().isEmpty()) {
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
