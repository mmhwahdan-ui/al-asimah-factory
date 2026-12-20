package com.alasimah.factorysync;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Automatically resumes the 24/7 background sync service after phone reboot.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String act = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(act) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(act)) {
            if (SyncPrefs.isServiceEnabled(context)) {
                try {
                    FactorySyncService.startService(context);
                } catch (Exception ignored) {}
            }
        }
    }
}
