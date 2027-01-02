const CACHE_NAME = 'al-asimah-factory-v383';
const META_CACHE_NAME = 'al-asimah-sw-meta-v1';
const FIREBASE_DEFAULT_URL = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean.json';
const FIREBASE_SYNC_STAMP_URL = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/syncStamp.json';

const CRITICAL_ASSETS = [
  './',
  './index.html',
  './version_manifest.json',
  './styles.css?v=366',
  './client_compensations.js?v=356',
  './app.js?v=383',
  './ai_advisor_ui.js?v=359',
  './windows_workspace.js?v=374',
  './arabic_spell_guard.js?v=368',
  './pallet_deposit_vault.js?v=317'
];

const ASSETS = [
  './',
  './index.html',
  './version_manifest.json',
  './print.html?v=323',
  './styles.css?v=366',
  './ui_customizer.js?v=252',
  './treasury_settlements.js?v=382',
  './bank_customs_ledger.js?v=252',
  './pallet_deposit_vault.js?v=317',
  './fx_currency_vault.js?v=252',
  './scrap_analytics.js?v=252',
  './table_auto_totals.js?v=334',
  './user_guide.js?v=252',
  './cloud_shield.js?v=252',
  './quotations.js?v=340',
  './master_backup_pdf.js?v=252',
  './executive_suite.js?v=270',
  './cash_handover_custody.js?v=264',
  './monthly_audit_radar.js?v=264',
  './view_persistence.js?v=252',
  './interactive_excel_export.js?v=252',
  './client_portal_admin.js?v=291',
  './factory_push_pwa.js?v=345',
  './whatsapp_chat_bridge.js?v=291',
  './client_compensations.js?v=356',
  './app.js?v=383',
  './ai_advisor_ui.js?v=359',
  './windows_workspace.js?v=374',
  './arabic_spell_guard.js?v=368',
  './manifest.webmanifest',
  './icons/logo.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache critical boot assets FIRST in parallel so offline boot is guaranteed fast
      await Promise.allSettled(CRITICAL_ASSETS.map(a => cache.add(a).catch(() => {})));
      const rest = ASSETS.filter(a => !CRITICAL_ASSETS.includes(a));
      await Promise.allSettled(rest.map(a => cache.add(a).catch(() => {})));
    }).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Only delete old caches if the new cache actually succeeded in storing index.html & app.js (prevents bricking offline mode!)
      const newCache = await caches.open(CACHE_NAME);
      const hasNewApp = Boolean(await newCache.match('./app.js?v=354', { ignoreSearch: true }));
      if (hasNewApp) {
        const keys = await caches.keys();
        const oldKeys = keys.filter((k) => k !== CACHE_NAME && k !== META_CACHE_NAME && !k.startsWith('al-asimah-client-portal-'));
        await Promise.all(oldKeys.map((k) => caches.delete(k)));
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const reqUrl = event.request.url || '';
  if (
    reqUrl.includes('/api/') ||
    reqUrl.includes('firebaseio.com') ||
    reqUrl.includes('al-asimah-local') ||
    reqUrl.includes('workers.dev') ||
    reqUrl.includes('portal.html')
  ) {
    return;
  }
  if (event.request.method !== 'GET') return;

  // v319 Hardened Immutable Assets (?v=...) & icons:
  // Exact cache hit -> instant (5ms). Offline -> instant fallback. Online -> generous 30s timeout so large app.js (~3MB) NEVER aborts mid-download!
  const isImmutableAsset = /[?&]v=\d+/.test(reqUrl) || reqUrl.includes('/icons/') || reqUrl.includes('cdnjs.cloudflare.com');
  if (isImmutableAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const exactHit = await cache.match(event.request, { ignoreSearch: false });
        if (exactHit) return exactHit;

        const anyFallback = await caches.match(event.request, { ignoreSearch: true });
        if (anyFallback && typeof self !== 'undefined' && self.navigator && self.navigator.onLine === false) {
          return anyFallback;
        }
        const controller = (anyFallback && typeof AbortController === 'function') ? new AbortController() : null;
        const timer = controller ? setTimeout(() => { try { controller.abort(); } catch (_) {} }, 30000) : null;
        try {
          const res = await fetch(event.request, controller ? { signal: controller.signal } : undefined);
          if (timer) clearTimeout(timer);
          if (res && res.ok) {
            cache.put(event.request, res.clone()).catch(() => {});
            return res;
          }
          if (anyFallback) return anyFallback;
          return res;
        } catch (err) {
          if (timer) clearTimeout(timer);
          if (anyFallback) return anyFallback;
          throw err;
        }
      })()
    );
    return;
  }

  // v319 HARDENED HTML Navigation (index.html):
  // Offline -> instant cached copy. Online -> 4s timeout when cached copy exists.
  event.respondWith(
    (async () => {
      const cachedHit =
        (await caches.match(event.request, { ignoreSearch: false })) ||
        (await caches.match(event.request, { ignoreSearch: true })) ||
        (await caches.match('./index.html'));

      if (cachedHit && typeof self !== 'undefined' && self.navigator && self.navigator.onLine === false) {
        return cachedHit;
      }
      const controller = (cachedHit && typeof AbortController === 'function') ? new AbortController() : null;
      const timer = controller ? setTimeout(() => { try { controller.abort(); } catch (_) {} }, 4000) : null;
      try {
        const netReq = new Request(event.request.url, { cache: 'no-cache', credentials: 'same-origin' });
        const res = await fetch(netReq, controller ? { signal: controller.signal } : undefined);
        if (timer) clearTimeout(timer);
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
          return res;
        }
        if (cachedHit) return cachedHit;
        return res;
      } catch (_) {
        if (timer) clearTimeout(timer);
      }

      if (cachedHit) return cachedHit;

      // Final direct network retry (without custom Request/Abort) before returning a clean recovery page
      try {
        const directRes = await fetch(event.request);
        if (directRes) return directRes;
      } catch (_) {}

      return new Response(
        '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مصنع العاصمة</title></head><body style="font-family:Tahoma,Arial,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#f8fafc;color:#0f172a;text-align:center;padding:24px;"><div style="font-size:2.4rem;margin-bottom:10px;">🏭</div><h2 style="margin:0 0 8px;">تعذر الاتصال بالخادم مؤقتاً</h2><p style="color:#475569;margin:0 0 18px;">تأكد من اتصال الإنترنت ثم اضغط إعادة المحاولة</p><button onclick="location.reload()" style="background:#0f766e;color:#fff;border:none;border-radius:10px;padding:12px 24px;font-size:1rem;font-weight:bold;cursor:pointer;">🔄 إعادة المحاولة الآن</button></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    })()
  );
});

// ============================================================================
// BACKGROUND WORKFLOW NOTIFICATIONS & OFFLINE AUTO-SYNC ENGINE (WhatsApp-Style)
// ============================================================================
function isFullAdminSw(user) {
  return Boolean(user && (user.roleKey === 'ceo' || user.roleKey === 'projects_manager'));
}

function isWarehouseKeeperOnlySw(user) {
  if (!user) return false;
  return Boolean(
    user.roleKey === 'warehouse_keeper' ||
    user.id === 'u-6' ||
    (user.name && user.name.includes('مخزن')) ||
    (user.roleTitle && user.roleTitle.includes('مخزن'))
  );
}

function canUserSeeFinancialsSw(user) {
  if (!user || isWarehouseKeeperOnlySw(user)) return false;
  if (isFullAdminSw(user)) return true;
  if (['accounts_manager', 'accounting_manager', 'accountant', 'reserve_user'].includes(user.roleKey)) return true;
  return Boolean(user.permissions && user.permissions.salesAccounting);
}

function sanitizeForUserSw(str, user) {
  if (!str || canUserSeeFinancialsSw(user)) return str || '';
  return String(str)
    .replace(/\s*[×xX]\s*[0-9.,]+\s*ج(?:\.م)?\s*=\s*[0-9.,]+\s*(?:ج\.م|ج)?/g, '')
    .replace(/\s*(?:بصافي|بقيمة|بسعر|إجمالي|خصم|إلى|بمبلغ|مدين|دائن)\s*[0-9.,]+\s*(?:ج\.م|جنيه|ج)/g, '')
    .replace(/[0-9.,]+\s*(?:ج\.م|جنيه)/g, '');
}

function isModificationOrSilentActionSw(actionText = '') {
  const txt = String(actionText || '').trim();
  if (!txt) return true;
  return (
    txt.includes('تعديل') ||
    txt.includes('تحديث سعر') ||
    txt.includes('تحديث القيمة الافتراضية') ||
    txt.includes('تحديث الباسورد') ||
    txt.includes('حذف') ||
    txt.includes('إلغاء التخانة') ||
    txt.includes('إلغاء درجة الجودة') ||
    txt.includes('تراجع (Undo)') ||
    txt.includes('إعادة تطبيق العملية') ||
    txt.includes('تسجيل دخول') ||
    txt.includes('لوجو الشركة') ||
    txt.includes('ختم الشركة')
  );
}

function canUserSeeChatMessageSw(user, msg) {
  if (!user || !msg) return false;
  if (isFullAdminSw(user)) return true;
  if (
    msg.senderId === user.id ||
    msg.assignedToUserId === user.id ||
    msg.recipientUserId === user.id ||
    msg.channel === `dm_${user.id}`
  ) {
    return true;
  }
  if (msg.channel && msg.channel.startsWith('dm_')) {
    const targetId = msg.channel.replace('dm_', '');
    return targetId === user.id || msg.recipientUserId === user.id || msg.assignedToUserId === user.id || msg.senderId === user.id;
  }
  if (msg.channel === 'warehouses') return Boolean(user.permissions?.warehouses);
  if (msg.channel === 'production') return Boolean(user.permissions?.production);
  if (msg.channel === 'accounting') return Boolean(user.permissions?.salesAccounting || user.permissions?.approvals);
  return true;
}

function canUserReceiveLogSw(user, logItem) {
  if (!user || !logItem) return false;
  if (logItem.isSilentEdit || isModificationOrSilentActionSw(logItem.action)) return false;
  if (Array.isArray(logItem.hiddenFromRoles) && logItem.hiddenFromRoles.includes(user.roleKey)) return false;
  if (!canUserSeeFinancialsSw(user)) {
    const act = String(logItem.action || '');
    if (act.includes('سعر القطعة') || act.includes('معاملة مالية') || act.includes('تحصيل دفعة') || act.includes('سند مالي') || act.includes('مديونية') || act.includes('شيك تحت التحصيل') || act.includes('تأمين البالتات')) {
      return false;
    }
  }
  if (isFullAdminSw(user)) return true;
  if (logItem.targetUserId && logItem.targetUserId !== 'all') {
    return logItem.targetUserId === user.id;
  }
  const perms = Array.isArray(logItem.permKeys) ? logItem.permKeys : [];
  if (perms.includes('all') || perms.includes('dashboard') || perms.includes('chat')) return true;
  return perms.some((pk) => Boolean(user.permissions && user.permissions[pk]));
}

async function readSwUserContext() {
  try {
    const cache = await caches.open(META_CACHE_NAME);
    const res = await cache.match('https://al-asimah-local/user-context.json');
    if (!res) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function writeSwUserContext(ctx) {
  try {
    const cache = await caches.open(META_CACHE_NAME);
    await cache.put(
      'https://al-asimah-local/user-context.json',
      new Response(JSON.stringify(ctx), { headers: { 'Content-Type': 'application/json' } })
    );
  } catch (_) {}
}

function mergeSwStateLists(cloudArr, localArr, delSet) {
  const map = new Map();
  const addItem = (item) => {
    if (!item || !item.id || delSet.has(item.id)) return;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      return;
    }
    const prevTs = String(prev.updatedAt || prev.timestamp || prev.createdAt || '');
    const curTs = String(item.updatedAt || item.timestamp || item.createdAt || '');
    if (curTs >= prevTs) map.set(item.id, item);
  };
  (Array.isArray(cloudArr) ? cloudArr : []).forEach(addItem);
  (Array.isArray(localArr) ? localArr : []).forEach(addItem);
  return Array.from(map.values());
}

function smartMergeInServiceWorker(cloudState, localState) {
  if (!cloudState || !cloudState.users) return localState;
  if (!localState || !localState.users) return cloudState;
  const cSnap = Number(cloudState.forceSnapshotAt || 0);
  const lSnap = Number(localState.forceSnapshotAt || 0);
  if (cSnap > lSnap) return cloudState;
  if (lSnap > cSnap) return localState;

  const restoredIds = { ...(cloudState.restoredIds || {}), ...(localState.restoredIds || {}) };
  const deletedIds = Array.from(new Set([...(cloudState.deletedIds || []), ...(localState.deletedIds || [])])).filter(id => !restoredIds[id]);
  const delSet = new Set(deletedIds);

  const listKeys = [
    'users', 'pallets', 'rawMaterials', 'logContainers', 'logItems', 'scrapItems', 'spareParts',
    'productionOrders', 'approvalRequests', 'warehouseMovements', 'salesReturns', 'clientCompensations',
    'partners', 'palletMovements', 'financialTransactions', 'checksUnderCollection', 'clientCashHandovers',
    'adminCustodyTransactions', 'adminCustodySettlements', 'accountsManagerExpenses',
    'accountsTreasuryTransactions', 'accountsTreasurySettlements', 'accountsTreasuryPendingAdvances',
    'partnerCustodyTransactions', 'partnerCustodySettlements', 'deletedSettlementsArchive',
    'customExpenseCategories', 'companyBankAccounts', 'companyBankDirectTransactions',
    'fxVaultTransactions', 'customsAgencies', 'customsClearanceInvoices', 'priceQuotations',
    'workerRoster', 'managementStaffRoster', 'workerTimesheetEntries',
    'auditLogs', 'chatMessages', 'undoHistory'
  ];

  const pickNewerSeq = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    return String(b.updatedAt || '') >= String(a.updatedAt || '') ? b : a;
  };
  const mergedFactoryInfo = { ...(cloudState.factoryInfo || {}) };
  if (cloudState.factoryInfo?.warehouseReceiptSeq || localState.factoryInfo?.warehouseReceiptSeq) {
    mergedFactoryInfo.warehouseReceiptSeq = pickNewerSeq(cloudState.factoryInfo?.warehouseReceiptSeq, localState.factoryInfo?.warehouseReceiptSeq);
  }
  if (cloudState.factoryInfo?.warehouseIssueSeq || localState.factoryInfo?.warehouseIssueSeq) {
    mergedFactoryInfo.warehouseIssueSeq = pickNewerSeq(cloudState.factoryInfo?.warehouseIssueSeq, localState.factoryInfo?.warehouseIssueSeq);
  }

  const merged = {
    ...cloudState,
    factoryInfo: mergedFactoryInfo,
    forceSnapshotAt: Math.max(cSnap, lSnap),
    lastResetAt: Math.max(Number(cloudState.lastResetAt || 0), Number(localState.lastResetAt || 0)),
    restoredIds,
    deletedIds,
    _lastSavedAt: new Date().toISOString(),
    lastModified: new Date().toISOString()
  };
  for (const k of listKeys) {
    merged[k] = mergeSwStateLists(cloudState[k], localState[k], k === 'users' ? new Set() : delSet);
  }
  if (Array.isArray(merged.auditLogs)) {
    merged.auditLogs = [...merged.auditLogs].sort((a, b) => {
      const ta = String(a?.timestamp || a?.createdAt || a?.date || '');
      const tb = String(b?.timestamp || b?.createdAt || b?.date || '');
      if (ta !== tb) return tb.localeCompare(ta);
      return String(b?.id || '').localeCompare(String(a?.id || ''));
    }).slice(0, 500);
  }
  if (Array.isArray(merged.undoHistory)) {
    merged.undoHistory = merged.undoHistory.slice(0, 2);
  }
  return merged;
}

async function flushPendingOfflineStateFromSw() {
  try {
    const cache = await caches.open(META_CACHE_NAME);
    const res = await cache.match('https://al-asimah-local/pending-offline-state.json');
    if (!res) return;
    const payload = await res.json();
    if (!payload || !payload.state) return;
    const fbUrl = payload.firebaseUrl || FIREBASE_DEFAULT_URL;

    // CRITICAL SAFETY RULE: NEVER blind-PUT an offline snapshot over Firebase!
    // Always fetch latest live Firebase state first; if GET fails, abort and retry later.
    const curFbRes = await fetch(fbUrl, { cache: 'no-store' });
    if (!curFbRes || !curFbRes.ok) return;
    const curFb = await curFbRes.json();
    const mergedState = (curFb && curFb.users)
      ? smartMergeInServiceWorker(curFb, payload.state)
      : payload.state;

    const putRes = await fetch(fbUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(mergedState)
    });
    if (putRes && putRes.ok) {
      fetch(FIREBASE_SYNC_STAMP_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ v: Date.now() })
      }).catch(() => {});
      await cache.delete('https://al-asimah-local/pending-offline-state.json');
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of clients) {
        try {
          c.postMessage({ type: 'OFFLINE_SYNC_COMPLETED' });
        } catch (_) {}
      }
    }
  } catch (_) {}
}

async function checkCloudForBackgroundNotifications() {
  try {
    await flushPendingOfflineStateFromSw();
    // Only skip if a window client is currently actively focused in the foreground
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const hasActivelyFocusedClient = clientList.some((c) => Boolean(c.focused));
    if (hasActivelyFocusedClient) return;

    const ctx = await readSwUserContext();
    if (!ctx || !ctx.user) return;
    const user = ctx.user;
    const seenSet = new Set([
      ...(Array.isArray(ctx.seenIds) ? ctx.seenIds : []),
      ...(Array.isArray(ctx.seenChatIds) ? ctx.seenChatIds : [])
    ]);
    const seenChatSet = new Set(Array.isArray(ctx.seenChatIds) ? ctx.seenChatIds : []);
    let lastChatSeenTs = Number(ctx.lastChatSeenTs || 0);
    const fbUrl = ctx.firebaseUrl || FIREBASE_DEFAULT_URL;

    // Bandwidth Saver: check tiny 25-byte sync stamp first before downloading the 2.34 MB root JSON!
    let remoteStampV = 0;
    try {
      const stRes = await fetch(FIREBASE_SYNC_STAMP_URL, { cache: 'no-store' });
      if (stRes.ok) {
        const stObj = await stRes.json();
        remoteStampV = Number(stObj?.v || 0);
        if (remoteStampV > 0 && remoteStampV === Number(ctx.lastSeenSyncStamp || 0)) {
          return;
        }
      }
    } catch (_) {}

    const fbRes = await fetch(fbUrl, { cache: 'no-store' });
    if (!fbRes.ok) return;
    const remote = await fbRes.json();
    if (!remote || !remote.users) return;
    if (remoteStampV > 0) ctx.lastSeenSyncStamp = remoteStampV;

    let notified = false;
    const isWarehouseOrAdmin = isFullAdminSw(user) || Boolean(user.permissions?.approveWarehouse) || ['admin_manager', 'warehouse_keeper'].includes(user.roleKey);
    const isAccountantRole = isFullAdminSw(user) || Boolean(user.permissions?.approveFinancial);

    for (const ord of (remote.productionOrders || [])) {
      if (!ord || !ord.id) continue;
      const curStage = ord.stage || ord.status;
      const stageKey = `ord_stage_${ord.id}_${curStage}`;
      if (seenSet.has(stageKey)) continue;

      if (curStage === 'pending_warehouse_prep' && isWarehouseOrAdmin) {
        await self.registration.showNotification(`📦 أمر تجهيز طلبية جديد (${ord.orderNumber})`, {
          body: `أمر تجهيز للعميل (${ord.clientName}) — الكمية: ${ord.totalSheetsCount || 0} قطعة جاهز للتجهيز بالمخزن!`,
          icon: './icons/logo.svg',
          badge: './icons/logo.svg',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [300, 120, 300, 120, 400],
          requireInteraction: true,
          renotify: true,
          tag: stageKey,
          data: { targetTab: 'production' }
        });
        seenSet.add(stageKey);
        notified = true;
        break;
      }
      if (curStage === 'ready_for_car_dispatch' && isWarehouseOrAdmin) {
        await self.registration.showNotification(`🚚 أمر صرف وتحميل سيارة (${ord.orderNumber})`, {
          body: `تم اعتماد حسابات الطلبية (${ord.orderNumber}) للعميل (${ord.clientName}) وجاهزة لتحميل السيارة وإصدار إذن الصرف!`,
          icon: './icons/logo.svg',
          badge: './icons/logo.svg',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [300, 120, 300, 120, 400],
          requireInteraction: true,
          renotify: true,
          tag: stageKey,
          data: { targetTab: 'approvals' }
        });
        seenSet.add(stageKey);
        notified = true;
        break;
      }
      if (curStage === 'pending_executive' && (isFullAdminSw(user) || Boolean(user.permissions?.approveExecutive))) {
        await self.registration.showNotification(`📋 طلب موافقة على طلبية (${ord.orderNumber})`, {
          body: `بيان وأمر تجهيز طلبية جديد للعميل (${ord.clientName}) بانتظار موافقة الإدارة التنفيذية`,
          icon: './icons/logo.svg',
          badge: './icons/logo.svg',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [300, 120, 300, 120, 400],
          requireInteraction: true,
          renotify: true,
          tag: stageKey,
          data: { targetTab: 'production' }
        });
        seenSet.add(stageKey);
        notified = true;
        break;
      }
      if (curStage === 'pending_accountant_release' && isAccountantRole) {
        await self.registration.showNotification(`💳 طلبية جاهزة لاعتماد الحسابات (${ord.orderNumber})`, {
          body: `تم تجهيز الطلبية (${ord.orderNumber}) للعميل (${ord.clientName}) بالمخزن وبانتظار موافقة الحسابات وإفراج الصرف`,
          icon: './icons/logo.svg',
          badge: './icons/logo.svg',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [300, 120, 300, 120, 400],
          requireInteraction: true,
          renotify: true,
          tag: stageKey,
          data: { targetTab: 'approvals' }
        });
        seenSet.add(stageKey);
        notified = true;
        break;
      }
    }

    if (!notified) {
      const chatList = Array.isArray(remote.chatMessages) ? remote.chatMessages.slice(-20) : [];
      for (let i = chatList.length - 1; i >= 0; i--) {
        const c = chatList[i];
        if (!c || !c.id || seenSet.has(c.id) || seenChatSet.has(c.id)) continue;
        if (Array.isArray(c.readBy) && c.readBy.includes(user.id)) {
          seenSet.add(c.id);
          seenChatSet.add(c.id);
          continue;
        }
        const msgTs = new Date(c.createdAt || c.updatedAt || 0).getTime() || 0;
        if (lastChatSeenTs > 0 && msgTs > 0 && msgTs <= lastChatSeenTs) {
          seenSet.add(c.id);
          seenChatSet.add(c.id);
          continue;
        }
        if (c.senderId === user.id) {
          seenSet.add(c.id);
          seenChatSet.add(c.id);
          if (msgTs > lastChatSeenTs) lastChatSeenTs = msgTs;
          continue;
        }
        if (canUserSeeChatMessageSw(user, c)) {
          const isDirectToMe =
            (c.channel && c.channel.startsWith('dm_')) ||
            c.recipientUserId === user.id ||
            c.assignedToUserId === user.id;
          const targetChatChannel = isDirectToMe ? `dm_${c.senderId}` : (c.channel || 'general');
          const chatTitle = `${c.msgType === 'task' ? '📌 مهمة عمل جديدة' : c.msgType === 'urgent' ? '🚨 تنبيه عاجل' : '💬 رسالة شات جديدة'} من ${c.senderName || 'مستخدم'}`;
          await self.registration.showNotification(chatTitle, {
            body: sanitizeForUserSw(c.text || '', user),
            icon: './icons/logo.svg',
            badge: './icons/logo.svg',
            dir: 'rtl',
            lang: 'ar',
            vibrate: [300, 120, 300, 120, 400],
            requireInteraction: true,
            renotify: true,
            tag: c.id,
            data: { targetTab: 'chat', targetChatChannel }
          });
          seenSet.add(c.id);
          seenChatSet.add(c.id);
          if (msgTs > lastChatSeenTs) lastChatSeenTs = msgTs;
          notified = true;
          break;
        }
      }
    }

    if (!notified) {
      for (const l of (remote.auditLogs || []).slice(0, 15)) {
        if (!l || !l.id || seenSet.has(l.id)) continue;
        if (l.actorId === user.id) {
          seenSet.add(l.id);
          continue;
        }
        if (l.isSilentEdit || isModificationOrSilentActionSw(l.action)) {
          seenSet.add(l.id);
          continue;
        }
        if (canUserReceiveLogSw(user, l)) {
          await self.registration.showNotification(`🔔 إشعار عمل جديد (${l.userName || 'النظام'})`, {
            body: sanitizeForUserSw(l.action, user),
            icon: './icons/logo.svg',
            badge: './icons/logo.svg',
            dir: 'rtl',
            lang: 'ar',
            vibrate: [300, 120, 300, 120, 400],
            requireInteraction: true,
            renotify: true,
            tag: l.id,
            data: { targetTab: l.targetTab || 'dashboard' }
          });
          seenSet.add(l.id);
          notified = true;
          break;
        }
      }
    }

    ctx.seenIds = Array.from(seenSet).slice(-2500);
    ctx.seenChatIds = Array.from(seenChatSet).slice(-1500);
    ctx.lastChatSeenTs = lastChatSeenTs;
    await writeSwUserContext(ctx);
  } catch (_) {}
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SET_USER_CONTEXT') {
    event.waitUntil(writeSwUserContext(data));
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'al-asimah-cloud-sync') {
    event.waitUntil(
      (async () => {
        await flushPendingOfflineStateFromSw();
        await checkCloudForBackgroundNotifications();
      })()
    );
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'al-asimah-bg-check') {
    event.waitUntil(checkCloudForBackgroundNotifications());
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = null;
    try {
      if (event.data) {
        const parsed = event.data.json();
        if (parsed && typeof parsed === 'object' && (parsed.title || parsed.body)) {
          payload = parsed;
        }
      }
    } catch (_) {
      try {
        const txt = event.data ? event.data.text() : '';
        if (txt) payload = { title: '🏭 نظام مصنع العاصمة', body: txt };
      } catch (__) {}
    }

    if (payload) {
      await self.registration.showNotification(payload.title || '🏭 نظام مصنع العاصمة', {
        body: payload.body || 'يوجد إجراء جديد بانتظارك في نظام مصنع العاصمة',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        dir: 'rtl',
        lang: 'ar',
        vibrate: [300, 120, 300, 120, 450],
        requireInteraction: true,
        renotify: true,
        tag: payload.tag || ('al-asimah-staff-' + Date.now()),
        data: {
          targetTab: payload.targetTab || 'dashboard',
          targetChatChannel: payload.targetChatChannel || ''
        }
      });
      return;
    }

    await checkCloudForBackgroundNotifications();
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetTab = event.notification?.data?.targetTab || 'dashboard';
  const targetChatChannel = event.notification?.data?.targetChatChannel || '';
  const notifTitle = event.notification?.title || '';
  const notifBody = event.notification?.body || '';

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        try {
          await client.focus();
          client.postMessage({
            type: 'OPEN_TARGET_TAB',
            targetTab,
            targetChatChannel,
            title: notifTitle,
            action: `${notifTitle} ${notifBody}`.trim()
          });
          return;
        } catch (_) {}
      }
      if (self.clients.openWindow) {
        const hashSuffix = targetChatChannel ? `${targetTab}|${targetChatChannel}` : targetTab;
        await self.clients.openWindow(`./index.html#${hashSuffix}`);
      }
    })()
  );
});

setInterval(() => {
  checkCloudForBackgroundNotifications();
}, 120000);
