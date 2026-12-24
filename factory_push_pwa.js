// ============================================================================
// FACTORY STAFF PWA INSTALL GATE & TRUE BACKGROUND WEB PUSH (v262)
// - Brings the same Windows Taskbar / Mobile Home Screen PWA install experience
//   + True OS Background Web Push (via Cloudflare Worker al-asimah-push) to the
//   8 internal company users (Partners, Accounts Manager, Accountant, Admin, Warehouse).
// - Staff push subscriptions stored strictly inside private factory Firebase node:
//   al_asimah_factory_clean/factoryInfo/staffPushSubs/<userId>/<subId>
// ============================================================================

const FACTORY_VAPID_PUBLIC_KEY = 'BFIYZRUVm37oVv19hviKwFppzgpaxw-9RSqbPxsNhGiLsKr-s8UkXeHzP5EEWPFASqHrNibByEEBlRKs1y3psPU';
const FACTORY_FIREBASE_STAFF_SUBS_BASE = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/factoryInfo/staffPushSubs';
const FACTORY_PWA_TEMP_SKIP_KEY = 'al_asimah_factory_pwa_temp_skip_v1';

let _factoryJustInstalledInBrowser = false;
let _factoryStaffPushSubscribedForUserId = '';
let _factoryPrevPushSnapshot = null;

function isFactoryIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

function isFactoryInAppBrowser() {
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|WebView|; wv\)/i.test(ua);
}

function getFactoryNotificationPermission() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission || 'default';
}

function isInsideAndroidUnifiedApp() {
  try {
    if (typeof window === 'undefined') return false;
    if (window.AndroidUnifiedApp) return true;
    const h = String(window.location?.hostname || '').toLowerCase();
    return window.location?.protocol === 'http:' && (h === '127.0.0.1' || h === 'localhost') && String(window.location?.port) === '18095';
  } catch (_) {
    return false;
  }
}

function isFactoryPwaInstalledNow() {
  if (isInsideAndroidUnifiedApp()) return true;
  if (typeof isRunningStandaloneApp === 'function' && isRunningStandaloneApp()) return true;
  try {
    if (window.matchMedia && (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches
    )) return true;
    if (window.navigator && window.navigator.standalone === true) return true;
  } catch (_) {}
  return false;
}

function isFactoryPwaTempSkipped() {
  try { return sessionStorage.getItem(FACTORY_PWA_TEMP_SKIP_KEY) === '1'; } catch (_) { return false; }
}

function skipFactoryPwaGateTemporarily() {
  try { sessionStorage.setItem(FACTORY_PWA_TEMP_SKIP_KEY, '1'); } catch (_) {}
  if (typeof render === 'function') render();
}

function shouldShowFactoryPwaOnboardingGate() {
  // Never show browser PWA install gate inside the installed Android Unified App (APK)!
  if (isInsideAndroidUnifiedApp()) return false;
  // Only show on real web origins (skip file:// or print preview)
  if (typeof window === 'undefined' || !window.location || !window.location.protocol.startsWith('http')) return false;
  if (isFactoryPwaTempSkipped()) return false;
  const installed = isFactoryPwaInstalledNow();
  const notifState = getFactoryNotificationPermission();
  const notifOk = notifState === 'granted' || notifState === 'unsupported';
  return !(installed && notifOk);
}

function factoryUrlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function getFactoryDeviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return '📱 آيفون';
  if (/android/i.test(ua)) return '📱 أندرويد';
  if (/windows/i.test(ua)) return '💻 ويندوز';
  if (/macintosh|mac os/i.test(ua)) return '💻 ماك';
  return '💻 جهاز عمل';
}

async function triggerFactoryPwaInstallFromGate() {
  if (typeof deferredInstallPrompt !== 'undefined' && deferredInstallPrompt) {
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') {
        _factoryJustInstalledInBrowser = true;
        if (typeof showToast === 'function') {
          showToast('✅ تم تثبيت برنامج «مصنع العاصمة»! افتحه الآن من شريط المهام بالأسفل أو سطح المكتب.', 'success');
        }
      }
      deferredInstallPrompt = null;
      if (typeof render === 'function') render();
    } catch (_) {}
  } else if (isFactoryIosDevice()) {
    alert('📱 لتثبيت برنامج «مصنع العاصمة» على الآيفون (Safari):\n1) اضغط زر المشاركة (⬆️) أسفل الشاشة.\n2) اختر «إضافة إلى الشاشة الرئيسية / Add to Home Screen».\n3) افتح أيقونة «مصنع العاصمة» من الشاشة الرئيسية.');
  } else {
    alert('💻📲 لتثبيت برنامج «مصنع العاصمة» في شريط المهام (Taskbar) أو الموبايل:\n• على الكمبيوتر (Chrome / Edge): اضغط أيقونة التثبيت (🖥️⬇️) في يمين شريط العنوان بالأعلى، أو من قائمة النقاط الثلاث (⋮) اختر «تثبيت مصنع العاصمة / Install App».\n• إذا كان البرنامج مثبّتاً لديك بالفعل: أغلِق المتصفح وافتح أيقونة «مصنع العاصمة» من شريط المهام بالأسفل أو سطح المكتب.');
  }
}

async function triggerFactoryNotificationAllowFromGate() {
  const st = getFactoryNotificationPermission();
  if (st === 'unsupported') {
    if (typeof showToast === 'function') showToast('ℹ️ هذا المتصفح لا يدعم إشعارات النظام.', 'info');
    if (typeof render === 'function') render();
    return;
  }
  if (st === 'denied') {
    alert('🔕 الإشعارات محظورة في إعدادات المتصفح حالياً:\n1) اضغط علامة القفل (🔒) بجانب عنوان الموقع بالأعلى.\n2) فعّل «الإشعارات / Notifications ⬅ سماح Allow».\n3) اضغط «🔄 إعادة الفحص».');
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      await syncCurrentStaffPushSubscription(true);
      if (typeof showToast === 'function') showToast('✅ تم تفعيل إشعارات الخلفية لبرنامج «مصنع العاصمة» بنجاح!', 'success');
      try {
        const reg = await getFactorySwRegistrationSafe();
        if (reg && typeof reg.showNotification === 'function') {
          reg.showNotification('🔔 تم تفعيل إشعارات مصنع العاصمة!', {
            body: 'ستصلك إشعارات الأوامر والموافقات وبوابة العملاء حتى عند إغلاق البرنامج.',
            icon: './icons/icon-192.png',
            dir: 'rtl',
            lang: 'ar'
          });
        }
      } catch (_) {}
    } else if (typeof showToast === 'function') {
      showToast('⚠️ يرجى الضغط على «سماح / Allow» لتصلك إشعارات العمل الفورية.', 'warning');
    }
    if (typeof render === 'function') render();
  } catch (_) {
    if (typeof render === 'function') render();
  }
}

async function getFactorySwRegistrationSafe() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    // Pick the factory SW (NOT portal-sw.js!)
    const factoryReg = regs.find(r => r && r.scope && !r.scope.includes('portal.html'));
    if (factoryReg) return factoryReg;
    return await navigator.serviceWorker.register('./sw.js?v=262');
  } catch (_) {
    return null;
  }
}

async function syncCurrentStaffPushSubscription(force = false) {
  if (typeof currentUser === 'undefined' || !currentUser || !currentUser.id) return false;
  if (getFactoryNotificationPermission() !== 'granted') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  if (!force && _factoryStaffPushSubscribedForUserId === currentUser.id) return true;

  try {
    const reg = await getFactorySwRegistrationSafe();
    if (!reg || !reg.pushManager) return false;
    if (!reg.active && (reg.installing || reg.waiting)) {
      await new Promise((resolve) => {
        const sw = reg.installing || reg.waiting;
        const t = setTimeout(resolve, 3500);
        sw.addEventListener('statechange', () => {
          if (sw.state === 'activated') { clearTimeout(t); resolve(); }
        });
      });
    }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: factoryUrlBase64ToUint8Array(FACTORY_VAPID_PUBLIC_KEY)
      });
    }
    if (!sub) return false;
    const json = typeof sub.toJSON === 'function' ? sub.toJSON() : null;
    if (!json || !json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;

    const subId = typeof portalSha256Hex === 'function'
      ? portalSha256Hex(json.endpoint).slice(0, 24)
      : btoa(json.endpoint).replace(/[^a-zA-Z0-9]/g, '').slice(-24);

    const record = {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      userId: currentUser.id,
      userName: currentUser.name || '',
      roleKey: currentUser.roleKey || '',
      device: getFactoryDeviceLabel(),
      updatedAt: new Date().toISOString()
    };

    const putRes = await fetch(`${FACTORY_FIREBASE_STAFF_SUBS_BASE}/${encodeURIComponent(currentUser.id)}/${subId}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    if (putRes.ok) {
      _factoryStaffPushSubscribedForUserId = currentUser.id;
      return true;
    }
  } catch (err) {
    console.warn('syncCurrentStaffPushSubscription error:', err?.message || err);
  }
  return false;
}

async function sendStaffBackgroundPushToUsers(targetUserIds, payload, excludeCurrentUser = true) {
  const cfg = typeof getClientPortalPushConfig === 'function' ? getClientPortalPushConfig() : (state?.factoryInfo?.portalPushConfig || null);
  if (!cfg || !cfg.workerUrl || !cfg.secret) return { ok: false, sent: 0 };

  const curUid = (typeof currentUser !== 'undefined' && currentUser) ? currentUser.id : '';
  const ids = Array.from(new Set((targetUserIds || []).filter(id => id && (!excludeCurrentUser || id !== curUid))));
  if (ids.length === 0) return { ok: true, sent: 0 };

  try {
    const r = await fetch(`${FACTORY_FIREBASE_STAFF_SUBS_BASE}.json`, { cache: 'no-store' });
    if (!r.ok) return { ok: false, sent: 0 };
    const allStaffSubs = await r.json();
    if (!allStaffSubs || typeof allStaffSubs !== 'object') return { ok: true, sent: 0 };

    const targetSubs = [];
    const endpointToPath = new Map();
    for (const uid of ids) {
      const userMap = allStaffSubs[uid];
      if (!userMap || typeof userMap !== 'object') continue;
      for (const [subId, sub] of Object.entries(userMap)) {
        if (sub && sub.endpoint && sub.keys?.p256dh && sub.keys?.auth) {
          targetSubs.push(sub);
          endpointToPath.set(sub.endpoint, `${uid}/${subId}`);
        }
      }
    }
    if (targetSubs.length === 0) return { ok: true, sent: 0 };

    const sendRes = await fetch(`${cfg.workerUrl.replace(/\/$/, '')}/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Push-Secret': cfg.secret
      },
      body: JSON.stringify({ subscriptions: targetSubs, payload })
    });
    if (!sendRes.ok) return { ok: false, sent: 0 };
    const data = await sendRes.json();

    // Auto-prune dead 404/410 subscriptions
    if (Array.isArray(data.goneEndpoints)) {
      for (const ep of data.goneEndpoints) {
        const p = endpointToPath.get(ep);
        if (p) fetch(`${FACTORY_FIREBASE_STAFF_SUBS_BASE}/${p}.json`, { method: 'DELETE' }).catch(() => {});
      }
    }
    return data;
  } catch (err) {
    console.warn('sendStaffBackgroundPushToUsers error:', err);
    return { ok: false, sent: 0 };
  }
}

function getFactoryStaffUserIdsByRoleFilter(predicate) {
  const users = Array.isArray(state?.users) ? state.users : [];
  return users.filter(u => u && u.id && predicate(u)).map(u => u.id);
}

async function testMyStaffBackgroundPush() {
  if (!currentUser?.id) return;
  if (getFactoryNotificationPermission() !== 'granted') {
    await triggerFactoryNotificationAllowFromGate();
    return;
  }
  if (typeof showToast === 'function') showToast('⏳ جاري إرسال إشعار اختبار لجهازك عبر سيرفر Cloudflare...', 'info');
  await syncCurrentStaffPushSubscription(true);
  const res = await sendStaffBackgroundPushToUsers(
    [currentUser.id],
    {
      title: '🔔✅ إشعارات الخلفية لـ «مصنع العاصمة» تعمل بنجاح!',
      body: `مرحباً ${currentUser.name} — جهازك (${getFactoryDeviceLabel()}) يستقبل الآن إشعارات أوامر الشغل وبوابة العملاء حتى عند إغلاق البرنامج.`,
      targetTab: 'dashboard',
      tag: 'staff-test-' + Date.now()
    },
    false
  );
  if (typeof showToast === 'function') {
    showToast(
      res?.sent > 0
        ? `🔔✅ تم إرسال إشعار الخلفية بنجاح (${res.sent} جهاز)!`
        : '⚠️ لم يتم استلام اشتراك Push بعد — أعد فتح التطبيق المثبّت وجرّب مجدداً.',
      res?.sent > 0 ? 'success' : 'warning'
    );
  }
}

// Snapshot & Diff watcher: automatically dispatches targeted role-based background push
// whenever production orders advance stages, cash handovers are dispatched, or chat tasks are sent!
function captureFactoryPushBaselineSnapshot() {
  if (!state) return;
  const orderStages = {};
  for (const o of (state.productionOrders || [])) {
    if (o && o.id) orderStages[o.id] = o.stage || o.status || '';
  }
  const handoverStatuses = {};
  for (const h of (state.clientCashHandovers || [])) {
    if (h && h.id) handoverStatuses[h.id] = h.status || 'with_admin';
  }
  const chatIds = new Set((state.chatMessages || []).slice(0, 25).map(c => c && c.id).filter(Boolean));
  _factoryPrevPushSnapshot = { orderStages, handoverStatuses, chatIds };
}

function dispatchStaffWorkflowPushesFromStateDiff() {
  if (!state || !_factoryPrevPushSnapshot) {
    captureFactoryPushBaselineSnapshot();
    return;
  }
  const prev = _factoryPrevPushSnapshot;
  const actorName = (typeof currentUser !== 'undefined' && currentUser?.name) ? currentUser.name : 'مستخدم';

  const partnerIds = getFactoryStaffUserIdsByRoleFilter(u => typeof isFullAdmin === 'function' && isFullAdmin(u));
  const accountsIds = getFactoryStaffUserIdsByRoleFilter(u => (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(u)) || u.roleKey === 'accountant' || u.id === 'u-4');
  const warehouseAdminIds = getFactoryStaffUserIdsByRoleFilter(u => (typeof isWarehouseKeeperOnly === 'function' && isWarehouseKeeperOnly(u)) || (typeof isAdminManagerRole === 'function' && isAdminManagerRole(u)));

  // 1) Order stage transitions
  for (const o of (state.productionOrders || []).slice(0, 30)) {
    if (!o || !o.id) continue;
    const curSt = o.stage || o.status || '';
    const oldSt = prev.orderStages[o.id];
    if (oldSt === curSt) continue;

    if (curSt === 'pending_executive') {
      sendStaffBackgroundPushToUsers(partnerIds, {
        title: '📋 أمر تجهيز طلبية جديد بانتظار اعتمادك',
        body: `طلبية (${o.orderNumber}) للعميل ${o.clientName || ''} — ${o.totalSheetsCount || 0} قطعة — بواسطة ${actorName}`,
        targetTab: 'production',
        tag: `ord-exec-${o.id}`
      }).catch(() => {});
    } else if (curSt === 'pending_warehouse_prep') {
      sendStaffBackgroundPushToUsers(warehouseAdminIds, {
        title: '📦 أمر تجهيز معتمد للمخزن',
        body: `طلبية (${o.orderNumber}) للعميل ${o.clientName || ''} — عدد ${o.totalSheetsCount || 0} قطعة — جاهزة للتجهيز`,
        targetTab: 'production',
        tag: `ord-wh-${o.id}`
      }).catch(() => {});
    } else if (curSt === 'pending_accountant_release') {
      sendStaffBackgroundPushToUsers([...accountsIds, ...partnerIds], {
        title: '💳 طلبية بانتظار إذن الصرف المالي',
        body: `طلبية (${o.orderNumber}) للعميل ${o.clientName || ''} جاهزة لمراجعة الحسابات وإصدار إذن التحميل`,
        targetTab: 'approvals',
        tag: `ord-acc-${o.id}`
      }).catch(() => {});
    } else if (curSt === 'ready_for_car_dispatch') {
      sendStaffBackgroundPushToUsers(warehouseAdminIds, {
        title: '🚛 إذن تحميل وصرف سيارة جاهز الآن!',
        body: `صدر الإذن المالي لطلبية (${o.orderNumber}) للعميل ${o.clientName || ''} — جاهزة للتحميل على السيارة`,
        targetTab: 'approvals',
        tag: `ord-car-${o.id}`
      }).catch(() => {});
    } else if (curSt === 'completed' && oldSt) {
      const plate = o.carDispatchVoucher?.carPlateNumber || '';
      sendStaffBackgroundPushToUsers([...partnerIds, ...accountsIds], {
        title: '🚚✅ تم تحميل وصرف طلبية عميل',
        body: `خرجت طلبية (${o.orderNumber}) للعميل ${o.clientName || ''}${plate ? ` على سيارة (${plate})` : ''}`,
        targetTab: 'approvals',
        tag: `ord-done-${o.id}`
      }).catch(() => {});
    }
  }

  // 2) Client Cash Handovers (new or dispatched to treasury)
  for (const h of (state.clientCashHandovers || []).slice(0, 15)) {
    if (!h || !h.id) continue;
    const curSt = h.status || 'with_admin';
    const oldSt = prev.handoverStatuses[h.id];
    if (oldSt === curSt) continue;
    if (!oldSt || curSt === 'in_transit') {
      sendStaffBackgroundPushToUsers([...accountsIds, ...partnerIds], {
        title: curSt === 'in_transit' ? '💵 حافظة كاش في الطريق للخزينة' : '💵 استلام كاش من سائق عميل',
        body: `العميل: ${h.clientName || ''} — المبلغ: ${Number(h.amount || 0).toLocaleString('en-US')} ج.م (${h.voucherNo || ''})`,
        targetTab: 'accounting',
        tag: `chnd-${h.id}-${curSt}`
      }).catch(() => {});
    }
  }

  // 3) New Chat / Task Messages
  for (const c of (state.chatMessages || []).slice(0, 5)) {
    if (!c || !c.id || prev.chatIds.has(c.id)) continue;
    const targets = (c.assignedToUserId && c.assignedToUserId !== 'all')
      ? [c.assignedToUserId]
      : getFactoryStaffUserIdsByRoleFilter(() => true);
    sendStaffBackgroundPushToUsers(targets, {
      title: c.msgType === 'task' ? `📌 مهمة جديدة من ${actorName}` : `💬 رسالة جديدة من ${actorName}`,
      body: String(c.text || '').slice(0, 140),
      targetTab: 'chat',
      tag: `chat-${c.id}`
    }).catch(() => {});
  }

  captureFactoryPushBaselineSnapshot();
}

function renderFactoryPwaOnboardingGateHtml() {
  const installed = isFactoryPwaInstalledNow();
  const notifState = getFactoryNotificationPermission();
  const notifOk = notifState === 'granted' || notifState === 'unsupported';
  const ios = isFactoryIosDevice();
  const inApp = isFactoryInAppBrowser();
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : './icons/icon-192.png';

  return `
    <div style="min-height:100vh;background:linear-gradient(135deg,#0f172a,#1e293b);padding:20px 14px;display:flex;align-items:center;justify-content:center;direction:rtl;">
      <div style="background:#ffffff;color:#0f172a;border-radius:18px;max-width:600px;width:100%;padding:22px 20px;box-shadow:0 20px 50px rgba(0,0,0,0.4);border:2.5px solid #b45309;">
        <div style="text-align:center;margin-bottom:16px;">
          <img src="${logoSrc}" alt="مصنع العاصمة" style="height:56px;border-radius:12px;margin-bottom:8px;background:#fff;padding:3px;border:1.5px solid #e2e8f0;" />
          <h2 style="margin:2px 0 4px;color:#b45309;font-size:1.2rem;font-weight:900;">🏭 تثبيت برنامج «مصنع العاصمة» لمستخدمي الشركة</h2>
          <p style="margin:0;font-size:0.85rem;font-weight:800;color:#475569;line-height:1.6;">
            لفتح البرنامج من <strong>شريط المهام (Taskbar)</strong> بالأسفل أو شاشة الموبايل مباشرة، ووصول إشعارات أوامر الشغل وبوابة العملاء حتى عند إغلاق البرنامج:
          </p>
        </div>

        <!-- STEP 1: INSTALL APP -->
        <div style="border:2px solid ${installed ? '#16a34a' : '#0284c7'};background:${installed ? '#f0fdf4' : '#f0f9ff'};border-radius:13px;padding:13px 14px;margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="font-size:0.95rem;color:${installed ? '#166534' : '#0369a1'};">1️⃣ تثبيت برنامج «مصنع العاصمة» في شريط المهام / الموبايل</strong>
            <span style="padding:2px 10px;border-radius:999px;font-size:0.75rem;font-weight:900;background:${installed ? '#dcfce7' : '#fef3c7'};color:${installed ? '#166534' : '#92400e'};">
              ${installed ? 'مكتمل ✅ (تعمل من البرنامج المثبّت)' : 'مطلوب ⏳'}
            </span>
          </div>
          ${installed ? `
            <div style="font-size:0.82rem;font-weight:800;color:#15803d;">ممتاز! أنت تعمل الآن من تطبيق «مصنع العاصمة» المستقل بنجاح.</div>
          ` : _factoryJustInstalledInBrowser ? `
            <div style="background:#dcfce7;border:1.5px solid #16a34a;border-radius:10px;padding:10px;font-size:0.84rem;font-weight:900;color:#166534;line-height:1.65;">
              ✅ تم تثبيت البرنامج بنجاح!<br/>
              أغلق المتصفح الآن، وافتح أيقونة <strong>«مصنع العاصمة»</strong> من شريط المهام (Taskbar) بالأسفل أو سطح المكتب لإكمال الخطوة الثانية.
            </div>
          ` : `
            ${inApp ? `<div style="background:#fef3c7;border:1.5px solid #d97706;border-radius:9px;padding:8px 10px;margin-bottom:8px;font-size:0.8rem;font-weight:900;color:#92400e;">⚠️ افتح الرابط في Chrome أو Safari أولاً ليظهر زر التثبيت.</div>` : ''}
            ${ios ? `
              <div style="font-size:0.82rem;font-weight:800;color:#0c4a6e;line-height:1.7;">
                1- اضغط زر المشاركة <strong>(⬆️)</strong> أسفل Safari.<br/>
                2- اختر <strong>«إضافة إلى الشاشة الرئيسية / Add to Home Screen»</strong>.<br/>
                3- افتح أيقونة <strong>«مصنع العاصمة»</strong> من الشاشة الرئيسية.
              </div>
            ` : `
              <button type="button" class="btn" style="width:100%;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;font-size:0.95rem;padding:11px;" onclick="triggerFactoryPwaInstallFromGate()">
                📲 تثبيت برنامج «مصنع العاصمة» الآن (في شريط المهام)
              </button>
              <div style="font-size:0.75rem;font-weight:800;color:#475569;margin-top:6px;">
                💡 إذا كان البرنامج مثبّتاً لديك بالفعل: أغلِق المتصفح وافتح أيقونة <strong>«مصنع العاصمة»</strong> من شريط المهام بالأسفل.
              </div>
            `}
          `}
        </div>

        <!-- STEP 2: BACKGROUND NOTIFICATIONS -->
        <div style="border:2px solid ${notifOk ? '#16a34a' : '#d97706'};background:${notifOk ? '#f0fdf4' : '#fffbeb'};border-radius:13px;padding:13px 14px;margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="font-size:0.95rem;color:${notifOk ? '#166534' : '#92400e'};">2️⃣ تفعيل إشعارات الخلفية الفورية (حتى عند إغلاق البرنامج)</strong>
            <span style="padding:2px 10px;border-radius:999px;font-size:0.75rem;font-weight:900;background:${notifOk ? '#dcfce7' : '#fef3c7'};color:${notifOk ? '#166534' : '#92400e'};">
              ${notifOk ? 'مفعّلة ✅' : (notifState === 'denied' ? 'محظورة 🔕' : 'مطلوب ⏳')}
            </span>
          </div>
          ${notifOk ? `
            <div style="font-size:0.82rem;font-weight:800;color:#15803d;">ممتاز! إشعارات الأوامر والموافقات وطلبات العملاء مفعّلة في الخلفية.</div>
          ` : `
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn" style="flex:1;background:linear-gradient(135deg,#d97706,#b45309);color:#fff;font-weight:900;font-size:0.95rem;padding:11px;" onclick="triggerFactoryNotificationAllowFromGate()">
                🔔 السماح بالإشعارات الفورية في الخلفية الآن
              </button>
              <button type="button" class="btn btn-outline btn-sm" style="font-weight:900;" onclick="render()">🔄 إعادة الفحص</button>
            </div>
          `}
        </div>

        <div style="text-align:center;border-top:1px dashed #cbd5e1;padding-top:10px;">
          <button type="button" style="background:none;border:none;color:#64748b;font-weight:800;font-size:0.78rem;cursor:pointer;text-decoration:underline;font-family:inherit;" onclick="skipFactoryPwaGateTemporarily()">
            ⚡ فتح مؤقت من المتصفح لهذه الجلسة فقط (بدون تثبيت الآن)
          </button>
        </div>
      </div>
    </div>
  `;
}

if (typeof window !== 'undefined') {
  window.addEventListener('appinstalled', () => {
    _factoryJustInstalledInBrowser = true;
    if (typeof render === 'function') render();
  });
  window.addEventListener('load', () => {
    setTimeout(() => {
      captureFactoryPushBaselineSnapshot();
      syncCurrentStaffPushSubscription(false);
    }, 3000);
  });
}
