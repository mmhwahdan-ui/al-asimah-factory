// ============================================================================
// STANDALONE B2B CLIENT PORTAL — بوابة عملاء مصنع العاصمة (Phase 1 + 2 — v252)
// SECURITY ISOLATION:
// - ZERO references to internal factory database.
// - Communicates ONLY with isolated namespace: client_portal_v1
// - Login via SHA-256(phone/code + PIN) -> secret client token -> client's own node ONLY
// - Unapproved new registrations see ZERO prices until Partner approves & codes them
// - LOUD Web Audio API celebratory chime + vibration + Notification on Partner approval!
// ============================================================================

(function () {
  'use strict';

  const PORTAL_FB = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/client_portal_v1';
  const PORTAL_VAPID_PUBLIC_KEY = 'BFIYZRUVm37oVv19hviKwFppzgpaxw-9RSqbPxsNhGiLsKr-s8UkXeHzP5EEWPFASqHrNibByEEBlRKs1y3psPU';
  const LS_SESSION_KEY = 'al_asimah_client_portal_session_v1';
  const LS_PENDING_REG_KEY = 'al_asimah_client_portal_pending_reg_v1';

  let authScreenTab = 'login'; // 'login' | 'register'
  let activeTab = 'prices';    // 'prices' | 'offers' | 'orders' | 'statement' | 'transfer'
  let clientSession = null;    // { token, loginKey }
  let clientData = null;       // isolated node from client_portal_v1/clients/<token>
  let pendingReg = null;       // { reqId, companyName, contactName, phone, status, approvedInfo? }
  let regPollTimer = null;
  let approvalSoundPlayedForReq = '';
  let sharedAudioCtx = null;

  let priceFilterThk = '';
  let priceFilterGrade = '';
  let priceSearchText = '';
  let cart = [];               // [{ key, thkId, mm, direction, dirAr, gradeId, gradeCode, unitPrice, sheetsCount, lengthCm, widthCm, offerTitle }]
  let showPinModal = false;

  // Phase 2 Client State (Bank Transfer Receipt & Pallet Return Notice)
  let transferReceiptDataUrl = '';
  let transferReceiptInfo = '';
  let showPalletReturnForm = false;
  let editingPriceKey = '';
  let isPartnerPreviewMode = false;
  let activityHeartbeatTimer = null;
  let lastActivityPingMs = 0;
  let lastAutoRefreshMs = 0;
  let autoRefreshTimer = null;

  function isUserActivelyTypingInPortal() {
    const el = document.activeElement;
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  async function silentAutoRefreshClientData(force = false) {
    if (!clientSession?.token || !clientData) return;
    if (navigator.onLine === false) return;
    const nowMs = Date.now();
    if (!force && (nowMs - lastAutoRefreshMs) < 15000) return;
    if (isUserActivelyTypingInPortal()) return;
    lastAutoRefreshMs = nowMs;

    const prevUpdatedAt = String(clientData.updatedAt || '');
    const prevOrdersSig = JSON.stringify((clientData.ordersStatus || []).map(o => `${o.reqId}:${o.stageKey || o.status}`));
    const prevTrfSig = JSON.stringify((clientData.bankTransferHistory || []).map(t => `${t.reqId}:${t.status}`));
    try {
      await loadClientNodeByToken(clientSession.token);
      const nextUpdatedAt = String(clientData.updatedAt || '');
      const nextOrdersSig = JSON.stringify((clientData.ordersStatus || []).map(o => `${o.reqId}:${o.stageKey || o.status}`));
      const nextTrfSig = JSON.stringify((clientData.bankTransferHistory || []).map(t => `${t.reqId}:${t.status}`));
      const changed = (nextUpdatedAt && nextUpdatedAt !== prevUpdatedAt) || nextOrdersSig !== prevOrdersSig || nextTrfSig !== prevTrfSig;
      if (changed && !isUserActivelyTypingInPortal()) {
        render();
        showToast('🔄 تم تحديث الأسعار وكشف الحساب تلقائياً');
      }
    } catch (_) {}
  }

  function getClientDeviceLabel() {
    const ua = navigator.userAgent || '';
    if (/iphone|ipad|ipod/i.test(ua)) return '📱 آيفون';
    if (/android/i.test(ua)) return '📱 أندرويد';
    if (/windows/i.test(ua)) return '💻 كمبيوتر';
    if (/macintosh|mac os/i.test(ua)) return '💻 ماك';
    return '📱 جهاز ذكي';
  }

  function getPortalTabLabelAr(t) {
    if (t === 'prices') return 'جدول الأسعار';
    if (t === 'offers') return 'العروض الخاصة';
    if (t === 'orders') return 'طلباتي والتتبع';
    if (t === 'statement') return 'كشف الحساب والبالتات';
    if (t === 'transfer') return 'إبلاغ تحويل بنكي';
    return 'الرئيسية';
  }

  async function pingClientActivity(isNewSession = false, force = false) {
    if (isPartnerPreviewMode) return;
    if (!clientSession?.token || !clientData) return;
    const nowMs = Date.now();
    if (!isNewSession && !force && (nowMs - lastActivityPingMs) < 12000) return;
    lastActivityPingMs = nowMs;

    const nowIso = new Date(nowMs).toISOString();
    const prev = (clientData.activity && typeof clientData.activity === 'object') ? clientData.activity : {};
    const nextActivity = {
      firstSeenAt: prev.firstSeenAt || nowIso,
      lastSeenAt: nowIso,
      lastSeenMs: nowMs,
      lastLoginAt: isNewSession ? nowIso : (prev.lastLoginAt || nowIso),
      loginCount: isNewSession ? (Number(prev.loginCount || 0) + 1) : Math.max(1, Number(prev.loginCount || 1)),
      lastTab: activeTab,
      lastTabLabel: getPortalTabLabelAr(activeTab),
      device: getClientDeviceLabel()
    };
    clientData.activity = nextActivity;
    try {
      await fetch(`${PORTAL_FB}/clients/${clientSession.token}/activity.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextActivity)
      });
    } catch (_) {}
  }

  function startClientActivityHeartbeat() {
    if (!autoRefreshTimer) {
      autoRefreshTimer = setInterval(() => {
        if (!document.hidden && clientSession?.token && clientData) {
          silentAutoRefreshClientData(false);
        }
      }, 90000);
    }
    if (isPartnerPreviewMode || activityHeartbeatTimer) return;
    activityHeartbeatTimer = setInterval(() => {
      if (!document.hidden && clientSession?.token && clientData && !isPartnerPreviewMode) {
        pingClientActivity(false, true);
      }
    }, 60000);
  }

  // Mandatory PWA Install + Notifications Gate State (v249)
  let deferredInstallPrompt = null;
  let portalSwReg = null;
  let justInstalledInBrowser = false;
  let audioOnlyFallbackEnabled = false;
  let cachedPushSubscription = null;

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function obtainBrowserPushSubscription() {
    if (isPartnerPreviewMode) return null;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
    try {
      let reg = portalSwReg;
      if (!reg) {
        reg = await navigator.serviceWorker.getRegistration('./portal.html');
        if (!reg) reg = await navigator.serviceWorker.register('./portal-sw.js?v=260', { scope: './portal.html' });
        portalSwReg = reg;
      }
      if (!reg || !reg.pushManager) return null;
      // Wait briefly for SW to be active if installing
      if (!reg.active && (reg.installing || reg.waiting)) {
        await new Promise((resolve) => {
          const sw = reg.installing || reg.waiting;
          const timer = setTimeout(resolve, 3500);
          sw.addEventListener('statechange', () => {
            if (sw.state === 'activated') { clearTimeout(timer); resolve(); }
          });
        });
      }
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(PORTAL_VAPID_PUBLIC_KEY)
        });
      }
      if (!sub) return null;
      const json = typeof sub.toJSON === 'function' ? sub.toJSON() : null;
      if (!json || !json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
      cachedPushSubscription = {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        device: getClientDeviceLabel(),
        updatedAt: new Date().toISOString()
      };
      return cachedPushSubscription;
    } catch (err) {
      console.warn('WebPush subscribe skipped/failed:', err?.message || err);
      return null;
    }
  }

  async function syncClientPushSubscriptionToCloud() {
    if (isPartnerPreviewMode) return;
    if (!clientSession?.token) return;
    const sub = await obtainBrowserPushSubscription();
    if (!sub || !sub.endpoint) return;
    try {
      const subId = sha256Hex(sub.endpoint).slice(0, 24);
      await fetch(`${PORTAL_FB}/clients/${clientSession.token}/pushSubs/${subId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub)
      });
    } catch (_) {}
  }

  function isPortalInstalledStandalone() {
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

  function getPortalNotificationState() {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission || 'default'; // 'granted' | 'denied' | 'default'
  }

  function isPortalNotificationAllowed() {
    const st = getPortalNotificationState();
    if (st === 'granted') return true;
    if (st === 'unsupported') return Boolean(audioOnlyFallbackEnabled);
    return false;
  }

  function isPortalRequirementsMet() {
    if (isPartnerPreviewMode) return true;
    return isPortalInstalledStandalone() && isPortalNotificationAllowed();
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  }

  function isInAppBrowser() {
    const ua = navigator.userAgent || '';
    return /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|WebView|; wv\)/i.test(ua);
  }

  async function triggerPortalAppInstall() {
    unlockPortalAudio();
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          justInstalledInBrowser = true;
          showToast('✅ تم التثبيت! أغلق المتصفح وافتح تطبيق «عملاء العاصمة» من الشاشة الرئيسية الآن.');
        } else {
          showToast('⚠️ التثبيت شرط أساسي للدخول — يرجى الضغط على «تثبيت / Install».');
        }
        deferredInstallPrompt = null;
        render();
      } catch (_) {}
    } else if (isIosDevice()) {
      alert('📱 لتثبيت التطبيق على الآيفون (Safari):\n1) اضغط زر المشاركة (⬆️) أسفل الشاشة.\n2) اختر «إضافة إلى الشاشة الرئيسية / Add to Home Screen».\n3) افتح أيقونة «عملاء العاصمة» من الشاشة الرئيسية لإكمال تفعيل الإشعارات والدخول.');
    } else {
      alert('📲 لتثبيت التطبيق:\n• إذا كنت داخل واتساب: اضغط النقاط الثلاث (⋮) بالأعلى واختر «الفتح في Chrome».\n• ثم من قائمة Chrome (⋮) اختر «تثبيت التطبيق / Install App» أو «إضافة إلى الشاشة الرئيسية».\n• بعدها افتح التطبيق من أيقونته على الشاشة الرئيسية.');
    }
  }

  async function triggerPortalNotificationAllow() {
    unlockPortalAudio();
    const st = getPortalNotificationState();
    if (st === 'unsupported') {
      audioOnlyFallbackEnabled = true;
      playLoudApprovalAlertSound(true);
      showToast('✅ تم تفعيل الإشعار الصوتي داخل التطبيق بنجاح!');
      render();
      return;
    }
    if (st === 'denied') {
      alert('🔕 الإشعارات محظورة حالياً في إعدادات المتصفح/الهاتف:\n1) اضغط على أيقونة القفل (🔒) أو إعدادات التطبيق.\n2) اختر «الأذونات / الإشعارات» ثم فعّل «السماح / Allow».\n3) اضغط زر «🔄 إعادة الفحص الآن».');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        playLoudApprovalAlertSound(true);
        await obtainBrowserPushSubscription().catch(() => null);
        if (clientSession?.token) syncClientPushSubscriptionToCloud();
        showOsNotification('🔔 تم تفعيل إشعارات الخلفية لمصنع العاصمة بنجاح!', 'ستصلك الإشعارات الفورية بالعروض والطلبيات حتى عند إغلاق التطبيق.');
        showToast('✅ ممتاز! تم تفعيل إشعارات الخلفية الفورية بنجاح.');
      } else {
        showToast('⚠️ السماح بالإشعارات شرط أساسي للدخول والتسجيل.');
      }
      render();
    } catch (_) {
      render();
    }
  }

  function showOsNotification(title, body) {
    try {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      if (portalSwReg && typeof portalSwReg.showNotification === 'function') {
        portalSwReg.showNotification(title, {
          body,
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          dir: 'rtl',
          lang: 'ar',
          vibrate: [300, 120, 300, 120, 500],
          requireInteraction: true
        }).catch(() => {});
        return;
      }
      new Notification(title, { body, icon: './icons/icon-192.png' });
    } catch (_) {}
  }

  // --------------------------------------------------------------------------
  // 1) PURE-JS SHA-256 (IDENTICAL TO client_portal_admin.js)
  // --------------------------------------------------------------------------
  function sha256Hex(ascii) {
    const bytes = typeof TextEncoder !== 'undefined'
      ? Array.from(new TextEncoder().encode(String(ascii ?? '')))
      : Array.from(unescape(encodeURIComponent(String(ascii ?? '')))).map(c => c.charCodeAt(0));
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    const hiLen = Math.floor(bitLen / 0x100000000);
    const loLen = bitLen >>> 0;
    bytes.push((hiLen >>> 24) & 0xff, (hiLen >>> 16) & 0xff, (hiLen >>> 8) & 0xff, hiLen & 0xff);
    bytes.push((loLen >>> 24) & 0xff, (loLen >>> 16) & 0xff, (loLen >>> 8) & 0xff, loLen & 0xff);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    const w = new Int32Array(64);
    for (let i = 0; i < bytes.length; i += 64) {
      for (let j = 0; j < 16; j++) w[j] = (bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3];
      for (let j = 16; j < 64; j++) {
        const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let j = 0; j < 64; j++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ ((~e) & g);
        const t1 = (h + S1 + ch + K[j] + w[j]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function normDigits(s) {
    return String(s || '').replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)]);
  }

  function normPhone(raw) {
    let d = normDigits(raw).replace(/\D/g, '');
    if (d.startsWith('0020')) d = d.slice(4);
    else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
    if (d.length === 10 && d.startsWith('1')) d = '0' + d;
    return d;
  }

  function esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtPrice(v) {
    const n = +Number(v || 0).toFixed(2);
    if (!Number.isFinite(n)) return '0';
    return n % 1 === 0 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  }

  function showToast(msg, ms = 3200) {
    const el = document.getElementById('portal-toast');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.display = 'none'; }, ms);
  }

  // --------------------------------------------------------------------------
  // 2) LOUD APPROVAL NOTIFICATION SOUND (Web Audio API + Vibration + Notification)
  // --------------------------------------------------------------------------
  function unlockPortalAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!sharedAudioCtx) sharedAudioCtx = new AC();
      if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
      return sharedAudioCtx;
    } catch (_) { return null; }
  }

  function playLoudApprovalAlertSound(isTest = false) {
    try {
      const ctx = unlockPortalAudio();
      if (!ctx) return;
      const now = ctx.currentTime;
      // 3 loud, clear ascending celebratory bell bursts!
      const bursts = isTest ? [0] : [0, 0.72, 1.44];
      const freqs = [880, 1174.66, 1567.98, 1760]; // A5 -> D6 -> G6 -> A6 loud chime
      for (const offset of bursts) {
        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, now + offset + idx * 0.11);
          gain.gain.setValueAtTime(0.001, now + offset + idx * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.95, now + offset + idx * 0.11 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + idx * 0.11 + 0.34);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset + idx * 0.11);
          osc.stop(now + offset + idx * 0.11 + 0.36);
        });
      }
      if (navigator.vibrate) {
        navigator.vibrate(isTest ? [180] : [300, 120, 300, 120, 500]);
      }
    } catch (_) {}
  }

  function requestBrowserNotificationPermission() {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    } catch (_) {}
  }

  function fireApprovedClientNotification(info) {
    playLoudApprovalAlertSound(false);
    showOsNotification(
      '🎉 تمت الموافقة وتفعيل حسابك في مصنع العاصمة!',
      `مبروك ${info.clientName || ''} — كود العميل الخاص بك: ${info.clientCode || ''} — اضغط للدخول الآن!`
    );
  }

  // --------------------------------------------------------------------------
  // 3) REGISTRATION APPROVAL POLLING (ZERO PRICES UNTIL APPROVED!)
  // --------------------------------------------------------------------------
  function stopRegPolling() {
    if (regPollTimer) { clearInterval(regPollTimer); regPollTimer = null; }
  }

  async function checkPendingRegistrationStatus() {
    if (!pendingReg || !pendingReg.reqId) return;
    try {
      const res = await fetch(`${PORTAL_FB}/registration_status/${pendingReg.reqId}.json`);
      if (!res.ok) return;
      const st = await res.json();
      if (!st) return;

      if (st.status === 'approved' && st.token) {
        const wasPending = pendingReg.status !== 'approved';
        pendingReg.status = 'approved';
        pendingReg.approvedInfo = st;
        localStorage.setItem(LS_PENDING_REG_KEY, JSON.stringify(pendingReg));
        stopRegPolling();
        if (wasPending || approvalSoundPlayedForReq !== pendingReg.reqId) {
          approvalSoundPlayedForReq = pendingReg.reqId;
          fireApprovedClientNotification(st);
        }
        render();
      } else if (st.status === 'rejected') {
        pendingReg.status = 'rejected';
        pendingReg.rejectReason = st.reason || '';
        localStorage.setItem(LS_PENDING_REG_KEY, JSON.stringify(pendingReg));
        stopRegPolling();
        render();
      }
    } catch (_) {}
  }

  function startRegPolling() {
    stopRegPolling();
    if (!pendingReg || pendingReg.status !== 'pending') return;
    checkPendingRegistrationStatus();
    regPollTimer = setInterval(checkPendingRegistrationStatus, 4500);
  }

  // --------------------------------------------------------------------------
  // 4) AUTHENTICATION & DATA LOADING
  // --------------------------------------------------------------------------
  async function loadClientNodeByToken(token) {
    const res = await fetch(`${PORTAL_FB}/clients/${token}.json`);
    if (!res.ok) throw new Error('تعذر الاتصال بالخادم');
    const data = await res.json();
    if (!data || data.active === false) {
      throw new Error('الحساب غير مفعّل أو تم إيقافه مؤقتاً — يرجى التواصل مع إدارة مصنع العاصمة.');
    }
    clientData = data;
    return data;
  }

  async function handleLoginSubmit(e) {
    if (e) e.preventDefault();
    if (!isPortalRequirementsMet()) {
      showToast('⛔ يجب تثبيت التطبيق والسماح بالإشعارات أولاً قبل الدخول.');
      render();
      return;
    }
    unlockPortalAudio();
    const rawId = String(document.getElementById('p-login-id')?.value || '').trim();
    const rawPin = normDigits(document.getElementById('p-login-pin')?.value || '').replace(/\D/g, '');
    const errEl = document.getElementById('p-login-err');
    if (errEl) errEl.textContent = '';

    if (!rawId || rawPin.length < 4) {
      if (errEl) errEl.textContent = '⚠️ يرجى إدخال رقم الموبايل (أو كود العميل) والرقم السري الصحيح.';
      return;
    }

    const candidates = [];
    const np = normPhone(rawId);
    if (np.length >= 8) candidates.push(sha256Hex(`phone:${np}|${rawPin}`));
    const nc = rawId.toLowerCase().replace(/[\s\-_]/g, '');
    if (nc) {
      candidates.push(sha256Hex(`code:${nc}|${rawPin}`));
      if (!nc.startsWith('cl')) candidates.push(sha256Hex(`code:cl${nc}|${rawPin}`));
    }

    try {
      showToast('⏳ جاري التحقق من بيانات الدخول...');
      let foundAuth = null;
      for (const hk of candidates) {
        const res = await fetch(`${PORTAL_FB}/auth_index/${hk}.json`);
        if (res.ok) {
          const d = await res.json();
          if (d && d.token) { foundAuth = d; break; }
        }
      }
      if (!foundAuth) {
        if (errEl) errEl.textContent = '❌ بيانات الدخول غير صحيحة أو الحساب غير مفعّل بعد.';
        showToast('❌ بيانات الدخول غير صحيحة');
        return;
      }

      await loadClientNodeByToken(foundAuth.token);
      clientSession = { token: foundAuth.token, loginKey: rawId };
      localStorage.setItem(LS_SESSION_KEY, JSON.stringify(clientSession));
      localStorage.removeItem(LS_PENDING_REG_KEY);
      pendingReg = null;
      stopRegPolling();
      activeTab = 'prices';
      pingClientActivity(true, true);
      startClientActivityHeartbeat();
      syncClientPushSubscriptionToCloud();
      showToast(`✅ مرحباً بك يا ${clientData.clientName}!`);
      render();
    } catch (err) {
      if (errEl) errEl.textContent = '❌ ' + (err?.message || err);
    }
  }

  async function handleNewClientRegisterSubmit(e) {
    if (e) e.preventDefault();
    if (!isPortalRequirementsMet()) {
      showToast('⛔ يجب تثبيت التطبيق والسماح بالإشعارات أولاً قبل التسجيل.');
      render();
      return;
    }
    unlockPortalAudio();
    requestBrowserNotificationPermission();

    const companyName = String(document.getElementById('p-reg-company')?.value || '').trim();
    const contactName = String(document.getElementById('p-reg-contact')?.value || '').trim();
    const phone = String(document.getElementById('p-reg-phone')?.value || '').trim();
    const city = String(document.getElementById('p-reg-city')?.value || '').trim();
    const taxCardNumber = String(document.getElementById('p-reg-tax')?.value || '').trim();
    const notes = String(document.getElementById('p-reg-notes')?.value || '').trim();
    const errEl = document.getElementById('p-reg-err');
    if (errEl) errEl.textContent = '';

    if (!companyName || !phone) {
      if (errEl) errEl.textContent = '⚠️ يرجى إدخال اسم المصنع/الشركة ورقم الموبايل.';
      return;
    }

    const reqId = 'reg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const nowIso = new Date().toISOString();
    const regPushSub = await obtainBrowserPushSubscription().catch(() => null);
    const regPayload = {
      reqId,
      companyName,
      contactName: contactName || companyName,
      phone,
      city,
      taxCardNumber,
      notes,
      ...(regPushSub ? { pushSubscription: regPushSub } : {}),
      status: 'pending',
      createdAt: nowIso
    };

    try {
      showToast('⏳ جاري إرسال طلب التكويد لإدارة مصنع العاصمة...');
      const r1 = await fetch(`${PORTAL_FB}/registrations/${reqId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regPayload)
      });
      if (!r1.ok) throw new Error('تعذر إرسال الطلب للسحابة');
      await fetch(`${PORTAL_FB}/registration_status/${reqId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reqId, status: 'pending', createdAt: nowIso })
      });

      pendingReg = { reqId, companyName, contactName: contactName || companyName, phone, taxCardNumber, status: 'pending' };
      localStorage.setItem(LS_PENDING_REG_KEY, JSON.stringify(pendingReg));
      startRegPolling();
      showToast('✅ تم إرسال طلبك بنجاح — سيصلك إشعار صوتي فور الموافقة!');
      render();
    } catch (err) {
      if (errEl) errEl.textContent = '❌ ' + (err?.message || err);
    }
  }

  async function enterApprovedAccountNow() {
    if (!pendingReg || !pendingReg.approvedInfo || !pendingReg.approvedInfo.token) return;
    try {
      const info = pendingReg.approvedInfo;
      await loadClientNodeByToken(info.token);
      clientSession = { token: info.token, loginKey: info.phone || info.clientCode };
      localStorage.setItem(LS_SESSION_KEY, JSON.stringify(clientSession));
      localStorage.removeItem(LS_PENDING_REG_KEY);
      pendingReg = null;
      activeTab = 'prices';
      pingClientActivity(true, true);
      startClientActivityHeartbeat();
      syncClientPushSubscriptionToCloud();
      showToast(`🎉 مرحباً بك في حسابك المفعّل (${clientData.clientCode})!`);
      render();
    } catch (err) {
      alert('❌ تعذر الدخول التلقائي: ' + (err?.message || err));
    }
  }

  function logoutClient() {
    if (activityHeartbeatTimer) { clearInterval(activityHeartbeatTimer); activityHeartbeatTimer = null; }
    if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
    localStorage.removeItem(LS_SESSION_KEY);
    clientSession = null;
    clientData = null;
    cart = [];
    showPinModal = false;
    render();
  }

  // --------------------------------------------------------------------------
  // 5) CLIENT CART, ORDER SUBMISSION & PIN CHANGE
  // --------------------------------------------------------------------------
  function getDefaultOrderSheetsForMm(mm) {
    const v = Number(mm || 0);
    return (v > 0 && v < 1) ? 600 : 500;
  }

  function addToCartFromPriceKey(key) {
    const item = (clientData?.prices || []).find(p => p.key === key);
    if (!item) return;
    const defQty = getDefaultOrderSheetsForMm(item.mm);
    const ex = cart.find(c => c.key === key && !c.offerTitle);
    if (ex) {
      ex.sheetsCount = Number(ex.sheetsCount || 0) + defQty;
    } else {
      cart.push({
        key: item.key,
        thkId: item.thkId,
        mm: item.mm,
        direction: item.direction,
        dirAr: item.dirAr,
        gradeId: item.gradeId,
        gradeCode: item.gradeCode,
        unitPrice: item.unitPrice,
        sheetsCount: defQty,
        lengthCm: 250,
        widthCm: 125,
        offerTitle: ''
      });
    }
    editingPriceKey = key;
    showToast(`✅ تمت إضافة ${defQty} قطعة من ${item.mm} مم (${item.dirAr}) — ${item.gradeCode} إلى سلة الطلبية`);
    render();
  }

  function handleMatrixCellClick(key) {
    const item = (clientData?.prices || []).find(p => p.key === key);
    if (!item) return;
    const ex = cart.find(c => c.key === key && !c.offerTitle);
    if (!ex) {
      addToCartFromPriceKey(key);
      return;
    }
    editingPriceKey = key;
    render();
    const inp = document.getElementById('p-matrix-edit-qty');
    if (inp) { inp.focus(); inp.select(); }
  }

  function setMatrixItemQty(key, rawVal) {
    const idx = cart.findIndex(c => c.key === key && !c.offerTitle);
    if (idx < 0) return;
    const parsed = Math.round(Number(normDigits(rawVal)));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    cart[idx].sheetsCount = parsed;
    const cellQty = document.getElementById(`p-m-qty-${key}`);
    if (cellQty) cellQty.textContent = `✓ ${fmtPrice(parsed)} ق`;
    const subEl = document.getElementById('p-matrix-edit-sub');
    if (subEl) subEl.textContent = fmtPrice(parsed * Number(cart[idx].unitPrice || 0)) + ' ج.م';
    const barSum = document.getElementById('p-matrix-cart-summary');
    if (barSum) {
      const totSh = cart.reduce((s, it) => s + getCartItemSheets(it), 0);
      const totAmt = cart.reduce((s, it) => s + getCartItemTotal(it), 0);
      barSum.textContent = `${cart.length} صنف — ${fmtPrice(totSh)} قطعة — الإجمالي التقديري: ${fmtPrice(totAmt)} ج.م`;
    }
  }

  function stepMatrixItemQty(key, delta) {
    const idx = cart.findIndex(c => c.key === key && !c.offerTitle);
    if (idx < 0) return;
    const nextQty = Math.max(1, Number(cart[idx].sheetsCount || 0) + Number(delta || 0));
    cart[idx].sheetsCount = nextQty;
    render();
  }

  function removeMatrixItem(key) {
    const idx = cart.findIndex(c => c.key === key && !c.offerTitle);
    if (idx >= 0) {
      const removed = cart[idx];
      cart.splice(idx, 1);
      if (editingPriceKey === key) editingPriceKey = '';
      showToast(`🗑️ تم حذف ${removed.mm} مم (${removed.dirAr}) — ${removed.gradeCode} من سلة الطلبية`);
      render();
    }
  }

  function getCartItemSheets(it) {
    if (!it) return 0;
    if (it.isBundle) return Math.max(1, Number(it.bundleQty || 1)) * Number(it.bundleUnitSheets || 0);
    return Number(it.sheetsCount || 0);
  }

  function getCartItemTotal(it) {
    if (!it) return 0;
    if (it.isBundle) return +(Math.max(1, Number(it.bundleQty || 1)) * Number(it.bundleUnitTotal || 0)).toFixed(2);
    return +(Number(it.sheetsCount || 0) * Number(it.unitPrice || 0)).toFixed(2);
  }

  function addOfferToCart(offerId) {
    const off = (clientData?.offers || []).find(o => o.id === offerId);
    if (!off) return;
    const k = `offer_${off.id}`;
    const hasBundleItems = Array.isArray(off.items) && off.items.length > 0 && (off.isBundle || off.items.length > 1 || Number(off.bundleTotalPrice || 0) > 0);

    if (hasBundleItems) {
      const unitSheets = Number(off.totalSheets || off.items.reduce((s, x) => s + Number(x.sheetsCount || 0), 0));
      const unitTotal = +Number(off.bundleTotalPrice || off.items.reduce((s, x) => s + Number(x.sheetsCount || 0) * Number(x.offerUnitPrice || 0), 0)).toFixed(2);
      const ex = cart.find(c => c.key === k && c.isBundle);
      if (ex) {
        ex.bundleQty = Number(ex.bundleQty || 1) + 1;
        ex.sheetsCount = ex.bundleQty * unitSheets;
      } else {
        cart.push({
          key: k,
          isBundle: true,
          bundleQty: 1,
          bundleUnitSheets: unitSheets,
          bundleUnitTotal: unitTotal,
          unifiedUnitPrice: Number(off.unifiedUnitPrice || off.offerPrice || (unitSheets > 0 ? +(unitTotal / unitSheets).toFixed(2) : 0)),
          sheetsCount: unitSheets,
          unitPrice: unitSheets > 0 ? +(unitTotal / unitSheets).toFixed(2) : 0,
          offerTitle: off.title || 'باقة عرض مجمّع',
          bundleItems: off.items.map(sub => ({
            thkId: sub.thkId || '',
            mm: Number(sub.mm || 0),
            direction: sub.direction || 'qas',
            dirAr: sub.dirAr || (sub.direction === 'sada' ? 'سدا' : 'قص'),
            gradeId: sub.gradeId || '',
            gradeCode: String(sub.gradeCode || ''),
            sheetsCount: Math.max(1, Math.round(Number(sub.sheetsCount || 0))),
            offerUnitPrice: +Number(sub.offerUnitPrice || off.unifiedUnitPrice || off.offerPrice || 0).toFixed(2),
            lengthCm: 250,
            widthCm: 125
          }))
        });
      }
      activeTab = 'orders';
      showToast(`🔥 تمت إضافة باقة العرض (${unitSheets} قطعة بإجمالي ${fmtPrice(unitTotal)} ج.م) إلى سلة الطلبية!`);
      render();
      return;
    }

    const defQty = getDefaultOrderSheetsForMm(off.mm);
    const ex = cart.find(c => c.key === k);
    if (ex) {
      ex.sheetsCount = Number(ex.sheetsCount || 0) + defQty;
    } else {
      cart.push({
        key: k,
        thkId: off.thkId,
        mm: off.mm,
        direction: off.direction,
        dirAr: off.dirAr,
        gradeId: off.gradeId,
        gradeCode: off.gradeCode,
        unitPrice: off.offerPrice,
        sheetsCount: defQty,
        lengthCm: 250,
        widthCm: 125,
        offerTitle: off.title || 'عرض خاص'
      });
    }
    activeTab = 'orders';
    showToast(`🔥 تمت إضافة العرض (${defQty} قطعة — ${off.mm} مم ${off.gradeCode}) إلى سلة الطلبية!`);
    render();
  }

  function stepBundleCartQty(idx, delta) {
    const it = cart[idx];
    if (!it || !it.isBundle) return;
    const nextQty = Math.max(1, Number(it.bundleQty || 1) + Number(delta || 0));
    it.bundleQty = nextQty;
    it.sheetsCount = nextQty * Number(it.bundleUnitSheets || 0);
    render();
  }

  function updateCartField(idx, field, val) {
    if (!cart[idx] || cart[idx].isBundle) return;
    if (field === 'sheetsCount') cart[idx].sheetsCount = Math.max(1, Math.round(Number(val || 0)));
    else if (field === 'widthCm') cart[idx].widthCm = Math.max(10, Number(val || 125));
    else if (field === 'lengthCm') cart[idx].lengthCm = Math.max(10, Number(val || 250));
    const totEl = document.getElementById('p-cart-grand-total');
    if (totEl) {
      const sum = cart.reduce((s, it) => s + getCartItemTotal(it), 0);
      totEl.textContent = fmtPrice(sum) + ' ج.م';
    }
    const rowEl = document.getElementById(`p-cart-row-tot-${idx}`);
    if (rowEl) {
      rowEl.textContent = fmtPrice(getCartItemTotal(cart[idx])) + ' ج.م';
    }
  }

  function removeCartItem(idx) {
    cart.splice(idx, 1);
    render();
  }

  async function submitClientPortalOrder(e) {
    if (e) e.preventDefault();
    if (isPartnerPreviewMode) {
      showToast('👁️ وضع معاينة الشريك فقط — لا يتم إرسال طلبيات حقيقية من المعاينة');
      return;
    }
    if (!clientData || !clientSession) return;

    // Expand any locked bundle items into exact detailed per-thickness/per-grade rows for factory warehouse & accounting!
    const validItems = [];
    for (const it of cart) {
      if (!it) continue;
      if (it.isBundle && Array.isArray(it.bundleItems) && it.bundleItems.length > 0) {
        const mult = Math.max(1, Math.round(Number(it.bundleQty || 1)));
        for (const sub of it.bundleItems) {
          const qty = Math.max(1, Math.round(Number(sub.sheetsCount || 0) * mult));
          validItems.push({
            key: `${sub.thkId}__${sub.gradeId}`,
            thkId: sub.thkId,
            mm: sub.mm,
            direction: sub.direction || 'qas',
            dirAr: sub.dirAr || (sub.direction === 'sada' ? 'سدا' : 'قص'),
            gradeId: sub.gradeId,
            gradeCode: sub.gradeCode,
            unitPrice: +Number(sub.offerUnitPrice || it.unifiedUnitPrice || 0).toFixed(2),
            sheetsCount: qty,
            lengthCm: sub.lengthCm || 250,
            widthCm: sub.widthCm || 125,
            offerTitle: `${it.offerTitle || 'باقة عرض'}${mult > 1 ? ` (×${mult})` : ''}`
          });
        }
      } else if (Number(it.sheetsCount || 0) > 0) {
        validItems.push(it);
      }
    }

    if (validItems.length === 0) {
      alert('⚠️ سلة الطلبية فارغة — أضف صنفاً واحداً على الأقل من الأسعار أو العروض أولاً.');
      return;
    }

    const deliveryMode = document.getElementById('p-ord-delivery')?.value || 'ex_factory';
    const notes = String(document.getElementById('p-ord-notes')?.value || '').trim();
    const reqId = 'pord_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const nowIso = new Date().toISOString();
    const totalSheets = validItems.reduce((s, it) => s + Number(it.sheetsCount || 0), 0);
    const totalAmount = +validItems.reduce((s, it) => s + Number(it.sheetsCount || 0) * Number(it.unitPrice || 0), 0).toFixed(2);

    const payload = {
      reqId,
      clientId: clientData.clientId,
      clientCode: clientData.clientCode,
      clientName: clientData.clientName,
      clientPhone: clientData.phone || '',
      deliveryMode,
      notes,
      items: validItems,
      totalSheets,
      totalAmount,
      status: 'pending',
      createdAt: nowIso
    };

    try {
      showToast('⏳ جاري إرسال الطلبية لإدارة مصنع العاصمة...');
      const r1 = await fetch(`${PORTAL_FB}/incoming_orders/${reqId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!r1.ok) throw new Error('تعذر إرسال الطلبية للسحابة');

      // Append to client's own ordersStatus list so they can track it immediately
      const existing = Array.isArray(clientData.ordersStatus) ? clientData.ordersStatus.slice() : [];
      existing.unshift({
        reqId,
        date: nowIso.slice(0, 10),
        status: 'pending',
        stageKey: 'portal_pending',
        stepIndex: 1,
        statusLabel: '⏳ قيد مراجعة واعتماد إدارة المصنع',
        orderNumber: '',
        totalSheets,
        totalAmount,
        itemsCount: validItems.length,
        deliveryMode,
        items: validItems.map(it => ({
          mm: it.mm,
          dirAr: it.dirAr,
          gradeCode: it.gradeCode,
          lengthCm: it.lengthCm || 250,
          widthCm: it.widthCm || 125,
          sheetsCount: it.sheetsCount,
          unitPrice: it.unitPrice,
          totalItemAmount: +(Number(it.sheetsCount || 0) * Number(it.unitPrice || 0)).toFixed(2)
        })),
        dispatches: [],
        updatedAt: nowIso
      });
      clientData.ordersStatus = existing.slice(0, 40);
      await fetch(`${PORTAL_FB}/clients/${clientSession.token}/ordersStatus.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clientData.ordersStatus)
      }).catch(() => {});

      cart = [];
      showToast('✅ تم إرسال طلبيتك بنجاح لإدارة المصنع! سيتم مراجعتها وتحويلها للتجهيز قريباً.');
      render();
    } catch (err) {
      alert('❌ تعذر إرسال الطلبية: ' + (err?.message || err));
    }
  }

  // --------------------------------------------------------------------------
  // 5B) PHASE 2: BANK TRANSFER RECEIPT UPLOAD, PALLET RETURN NOTICE & PDF PRINTS
  // --------------------------------------------------------------------------
  function compressReceiptImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('لم يتم اختيار صورة'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة'));
        img.onload = () => {
          const maxDim = 960;
          let w = img.width || 800;
          let h = img.height || 800;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let quality = 0.74;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          while (dataUrl.length > 180000 && quality > 0.35) {
            quality -= 0.12;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleReceiptFileSelected(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    try {
      showToast('⏳ جاري ضغط وتجهيز صورة الإيصال...');
      const dataUrl = await compressReceiptImageFile(file);
      transferReceiptDataUrl = dataUrl;
      const kb = Math.round((dataUrl.length * 0.75) / 1024);
      transferReceiptInfo = `✅ تم تجهيز صورة الإيصال (${kb} كيلوبايت)`;
      const prevImg = document.getElementById('p-trf-receipt-preview');
      const prevTxt = document.getElementById('p-trf-receipt-info');
      if (prevImg) { prevImg.src = dataUrl; prevImg.style.display = 'block'; }
      if (prevTxt) prevTxt.textContent = transferReceiptInfo;
      showToast('✅ تم إرفاق صورة الإيصال بنجاح');
    } catch (err) {
      alert('❌ ' + (err?.message || 'تعذر تجهيز الصورة'));
    }
  }

  async function submitBankTransferNotice(e) {
    if (e) e.preventDefault();
    if (isPartnerPreviewMode) {
      showToast('👁️ وضع معاينة الشريك فقط — لا يتم إرسال تحويلات حقيقية من المعاينة');
      return;
    }
    if (!clientData || !clientSession) return;

    const amount = +Math.max(0, Number(normDigits(document.getElementById('p-trf-amount')?.value || '0'))).toFixed(2);
    const bankSelVal = String(document.getElementById('p-trf-bank')?.value || '').trim();
    const customBank = String(document.getElementById('p-trf-bank-custom')?.value || '').trim();
    const transferDate = String(document.getElementById('p-trf-date')?.value || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const accountType = document.getElementById('p-trf-acctype')?.value === 'pallet_deposit' ? 'pallet_deposit' : 'veneer';
    const referenceNo = normDigits(document.getElementById('p-trf-ref')?.value || '').trim();
    const notes = String(document.getElementById('p-trf-notes')?.value || '').trim();

    if (amount <= 0) {
      alert('⚠️ يرجى إدخال مبلغ التحويل الصحيح أكبر من صفر.');
      return;
    }

    const banks = Array.isArray(clientData.bankAccounts) ? clientData.bankAccounts : [];
    const matchedBank = banks.find(b => b && b.id === bankSelVal) || null;
    const bankName = matchedBank ? matchedBank.bankName : (customBank || bankSelVal || 'تحويل بنكي');
    const bankAccountId = matchedBank ? matchedBank.id : '';
    const bankAccountNumber = matchedBank ? (matchedBank.accountNumber || '') : '';

    if (!bankName) {
      alert('⚠️ يرجى اختيار أو كتابة اسم البنك المحوَّل إليه.');
      return;
    }

    const reqId = 'ptrf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const nowIso = new Date().toISOString();

    const payload = {
      reqId,
      clientId: clientData.clientId,
      clientCode: clientData.clientCode,
      clientName: clientData.clientName,
      clientPhone: clientData.phone || '',
      token: clientSession.token,
      amount,
      transferDate,
      bankAccountId,
      bankName,
      bankAccountNumber,
      accountType,
      referenceNo,
      notes,
      receiptImageDataUrl: transferReceiptDataUrl || '',
      status: 'pending',
      createdAt: nowIso
    };

    try {
      showToast('⏳ جاري إرسال إبلاغ التحويل البنكي للشركاء وإدارة الحسابات...');
      const r = await fetch(`${PORTAL_FB}/bank_transfers/${reqId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error('تعذر إرسال الإبلاغ للسحابة (تأكد من تحديث قواعد Firebase)');

      const hist = Array.isArray(clientData.bankTransferHistory) ? clientData.bankTransferHistory.slice() : [];
      hist.unshift({
        reqId,
        date: transferDate,
        amount,
        bankName,
        referenceNo,
        accountType,
        status: 'pending',
        statusLabel: '⏳ قيد المراجعة لدى الشركاء والحسابات',
        voucherNo: '',
        createdAt: nowIso
      });
      clientData.bankTransferHistory = hist.slice(0, 25);
      await fetch(`${PORTAL_FB}/clients/${clientSession.token}/bankTransferHistory.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clientData.bankTransferHistory)
      }).catch(() => {});

      transferReceiptDataUrl = '';
      transferReceiptInfo = '';
      showToast('✅ تم إرسال إبلاغ التحويل البنكي بنجاح للشركاء ومدير الحسابات والمحاسب!');
      render();
    } catch (err) {
      alert('❌ تعذر إرسال إبلاغ التحويل: ' + (err?.message || err));
    }
  }

  async function submitPalletReturnNotice(e) {
    if (e) e.preventDefault();
    if (isPartnerPreviewMode) {
      showToast('👁️ وضع معاينة الشريك فقط — لا يتم إرسال إشعارات حقيقية من المعاينة');
      return;
    }
    if (!clientData || !clientSession) return;

    const palletsCount = Math.max(0, Math.round(Number(normDigits(document.getElementById('p-pal-cnt')?.value || '0'))));
    const expectedDate = String(document.getElementById('p-pal-date')?.value || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const carPlateNumber = String(document.getElementById('p-pal-car')?.value || '').trim();
    const driverName = String(document.getElementById('p-pal-driver')?.value || '').trim();
    const notes = String(document.getElementById('p-pal-notes')?.value || '').trim();

    if (palletsCount <= 0) {
      alert('⚠️ يرجى إدخال عدد البالتات المراد إرجاعها.');
      return;
    }

    const reqId = 'ppal_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const nowIso = new Date().toISOString();

    const payload = {
      reqId,
      clientId: clientData.clientId,
      clientCode: clientData.clientCode,
      clientName: clientData.clientName,
      clientPhone: clientData.phone || '',
      token: clientSession.token,
      palletsCount,
      expectedDate,
      carPlateNumber,
      driverName,
      notes,
      status: 'pending',
      createdAt: nowIso
    };

    try {
      showToast('⏳ جاري إرسال إشعار إرجاع البالتات للمخزن والإدارة...');
      const r = await fetch(`${PORTAL_FB}/pallet_returns/${reqId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error('تعذر إرسال إشعار البالتات للسحابة');

      clientData.pallets = clientData.pallets || {};
      const notices = Array.isArray(clientData.pallets.returnNotices) ? clientData.pallets.returnNotices.slice() : [];
      notices.unshift({
        reqId,
        palletsCount,
        expectedDate,
        carPlateNumber,
        driverName,
        status: 'pending',
        statusLabel: '⏳ تم الإرسال للمخزن وبانتظار وصول السيارة',
        createdAt: nowIso
      });
      clientData.pallets.returnNotices = notices.slice(0, 20);
      await fetch(`${PORTAL_FB}/clients/${clientSession.token}/pallets/returnNotices.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clientData.pallets.returnNotices)
      }).catch(() => {});

      showPalletReturnForm = false;
      showToast(`✅ تم إرسال إشعار إرجاع (${palletsCount}) طبلية للمخزن والإدارة بنجاح!`);
      render();
    } catch (err) {
      alert('❌ تعذر إرسال الإشعار: ' + (err?.message || err));
    }
  }

  function copyBankAccountNumber(num) {
    const clean = String(num || '').trim();
    if (!clean) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(clean).then(() => showToast('✅ تم نسخ رقم الحساب: ' + clean)).catch(() => prompt('رقم الحساب:', clean));
    } else {
      prompt('رقم الحساب:', clean);
    }
  }

  function openPrintableHtmlWindow(title, bodyHtml) {
    const win = window.open('', '_blank');
    if (!win) {
      alert('⚠️ يرجى السماح بفتح النوافذ المنبثقة (Popups) لطباعة/حفظ ملف PDF.');
      return;
    }
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: 'Tahoma', 'Segoe UI', Arial, sans-serif; direction: rtl; color: #0f172a; margin: 0; padding: 14px; font-size: 12px; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0f766e; padding-bottom: 10px; margin-bottom: 14px; }
    .hdr img { height: 52px; }
    .box-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
    .box { border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
    th, td { border: 1px solid #94a3b8; padding: 5px 7px; text-align: center; }
    th { background: #0f172a; color: #fff; }
    .no-print { text-align: center; margin-bottom: 12px; }
    .no-print button { background: #0f766e; color: #fff; border: none; border-radius: 8px; padding: 9px 18px; font-weight: 900; font-family: inherit; cursor: pointer; font-size: 13px; }
    @media print { .no-print { display: none !important; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="no-print"><button onclick="window.print()">🖨️ طباعة / حفظ كملف PDF</button></div>
  ${bodyHtml}
</body>
</html>`);
    win.document.close();
  }

  function printClientStatementPdf() {
    if (!clientData) return;
    const stmt = clientData.accountStatement || {};
    const pal = clientData.pallets || {};
    const txs = Array.isArray(stmt.transactions) ? stmt.transactions : [];
    const checks = Array.isArray(stmt.pendingChecks) ? stmt.pendingChecks : [];
    const handovers = Array.isArray(stmt.pendingCashHandovers) ? stmt.pendingCashHandovers : [];
    const bal = Number(stmt.veneerBalance || 0);
    const balText = bal > 0 ? `مديونية مستحقة: ${fmtPrice(bal)} ج.م` : (bal < 0 ? `رصيد دائن لصالحكم: ${fmtPrice(Math.abs(bal))} ج.م` : 'الحساب خالص (0 ج.م)');

    const html = `
      <div class="hdr">
        <div style="display:flex;align-items:center;gap:10px;">
          <img src="${new URL('./icons/icon-192.png', window.location.href).href}" alt="Logo" />
          <div>
            <div style="font-size:16px;font-weight:900;color:#0f766e;">${esc(clientData.factoryName || 'مصنع العاصمة للصناعات المتخصصة')}</div>
            <div style="font-size:13px;font-weight:800;">كشف حساب عميل وعهدة البالتات الخشبية</div>
          </div>
        </div>
        <div style="text-align:left;font-size:11px;font-weight:800;">
          <div>العميل: <strong>${esc(clientData.clientName)}</strong> (${esc(clientData.clientCode)})</div>
          <div>آخر تحديث: ${esc(String(stmt.updatedAt || clientData.updatedAt || '').replace('T', ' ').slice(0, 16))}</div>
        </div>
      </div>

      <div class="box-grid">
        <div class="box">
          <div style="color:#475569;font-weight:800;">رصيد حساب القشرة</div>
          <div style="font-size:15px;font-weight:900;color:${bal > 0 ? '#dc2626' : '#15803d'};margin-top:3px;">${balText}</div>
        </div>
        <div class="box">
          <div style="color:#475569;font-weight:800;">عهدة البالتات الخشبية</div>
          <div style="font-size:15px;font-weight:900;color:#0f766e;margin-top:3px;">${fmtPrice(pal.netAtClient || 0)} طبلية</div>
          <div style="font-size:10px;color:#475569;">تأمين مدفوع: ${fmtPrice(pal.depositHeldAmount || 0)} ج.م</div>
        </div>
        <div class="box">
          <div style="color:#475569;font-weight:800;">شيكات وحافظات معلّقة</div>
          <div style="font-size:14px;font-weight:900;color:#b45309;margin-top:3px;">${fmtPrice((stmt.pendingChecksTotal || 0) + (stmt.pendingCashHandoversTotal || 0))} ج.م</div>
        </div>
      </div>

      ${checks.length > 0 ? `
        <h3 style="margin:10px 0 4px;color:#b45309;">🧾 شيكات تحت التحصيل (${checks.length})</h3>
        <table>
          <thead><tr><th>رقم الشيك</th><th>البنك</th><th>تاريخ الاستحقاق</th><th>القيمة (ج.م)</th></tr></thead>
          <tbody>${checks.map(c => `<tr><td>${esc(c.checkNumber)}</td><td>${esc(c.bankName)}</td><td>${esc(c.dueDate)}</td><td><strong>${fmtPrice(c.amount)}</strong></td></tr>`).join('')}</tbody>
        </table>
      ` : ''}

      ${handovers.length > 0 ? `
        <h3 style="margin:10px 0 4px;color:#0369a1;">💵 مبالغ مسلّمة مع السائق قيد الاستلام (${handovers.length})</h3>
        <table>
          <thead><tr><th>رقم الإيصال</th><th>التاريخ</th><th>الحالة</th><th>المبلغ (ج.م)</th></tr></thead>
          <tbody>${handovers.map(h => `<tr><td>${esc(h.voucherNo)}</td><td>${esc(h.date)}</td><td>${esc(h.statusLabel)}</td><td><strong>${fmtPrice(h.amount)}</strong></td></tr>`).join('')}</tbody>
        </table>
      ` : ''}

      <h3 style="margin:12px 0 4px;color:#0f172a;">📑 سجل حركات حساب القشرة</h3>
      <table>
        <thead><tr><th>التاريخ</th><th>السند</th><th>النوع</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr></thead>
        <tbody>
          ${txs.map(r => `
            <tr>
              <td>${esc(r.date || '—')}</td>
              <td>${esc(r.voucherNo || '—')}</td>
              <td>${esc(r.typeLabel || '')}</td>
              <td style="text-align:right;">${esc(r.description || '')}</td>
              <td>${r.debit > 0 ? fmtPrice(r.debit) : '—'}</td>
              <td>${r.credit > 0 ? fmtPrice(r.credit) : '—'}</td>
              <td><strong>${fmtPrice(r.runningBalance || 0)}</strong></td>
            </tr>
          `).join('') || '<tr><td colspan="7">لا توجد حركات مسجلة</td></tr>'}
        </tbody>
      </table>
    `;
    openPrintableHtmlWindow(`كشف حساب — ${clientData.clientName}`, html);
  }

  function printOrderStatementPdf(orderIdx) {
    if (!clientData) return;
    const list = Array.isArray(clientData.ordersStatus) ? clientData.ordersStatus : [];
    const ord = list[orderIdx];
    if (!ord) return;
    const items = Array.isArray(ord.items) ? ord.items : [];
    const dispatches = Array.isArray(ord.dispatches) ? ord.dispatches : [];

    const html = `
      <div class="hdr">
        <div style="display:flex;align-items:center;gap:10px;">
          <img src="${new URL('./icons/icon-192.png', window.location.href).href}" alt="Logo" />
          <div>
            <div style="font-size:16px;font-weight:900;color:#0f766e;">${esc(clientData.factoryName || 'مصنع العاصمة للصناعات المتخصصة')}</div>
            <div style="font-size:13px;font-weight:800;">بيان طلبية قشرة خشبية ${ord.orderNumber ? '— ' + esc(ord.orderNumber) : ''}</div>
          </div>
        </div>
        <div style="text-align:left;font-size:11px;font-weight:800;">
          <div>العميل: <strong>${esc(clientData.clientName)}</strong> (${esc(clientData.clientCode)})</div>
          <div>التاريخ: ${esc(ord.date || '')} | الحالة: ${esc(ord.statusLabel || '')}</div>
        </div>
      </div>

      ${dispatches.length > 0 ? `
        <div style="border:1.5px solid #16a34a;background:#f0fdf4;border-radius:8px;padding:8px 10px;margin-bottom:10px;font-weight:800;">
          🚚 بيانات التحميل والسيارة:
          ${dispatches.map(d => `<div style="margin-top:3px;">• سيارة رقم <strong>${esc(d.carPlateNumber || '—')}</strong> — السائق: <strong>${esc(d.driverName || '—')}</strong> — بتاريخ ${esc(d.date || '')} (بالتات مسلّمة: ${d.palletsDeliveredCount || 0} | مستلمة: ${d.palletsReceivedCount || 0})</div>`).join('')}
        </div>
      ` : ''}

      <table>
        <thead><tr><th>#</th><th>التخانة والاتجاه</th><th>الجودة</th><th>المقاس</th><th>الكمية (قطعة)</th><th>سعر القطعة</th><th>الإجمالي (ج.م)</th></tr></thead>
        <tbody>
          ${items.map((it, i) => `
            <tr>
              <td>${i + 1}</td>
              <td><strong>${it.mm} مم (${esc(it.dirAr || 'قص')})</strong></td>
              <td>${esc(it.gradeCode || '')}</td>
              <td>${it.widthCm || 125}×${it.lengthCm || 250} سم</td>
              <td><strong>${fmtPrice(it.sheetsCount || 0)}</strong></td>
              <td>${fmtPrice(it.unitPrice || 0)}</td>
              <td><strong>${fmtPrice(it.totalItemAmount || (Number(it.sheetsCount || 0) * Number(it.unitPrice || 0)))}</strong></td>
            </tr>
          `).join('') || '<tr><td colspan="7">تفاصيل الأصناف غير متاحة</td></tr>'}
        </tbody>
        <tfoot>
          <tr style="background:#f0fdf4;font-weight:900;">
            <td colspan="4" style="text-align:right;">الإجمالي</td>
            <td>${fmtPrice(ord.totalSheets || 0)} قطعة</td>
            <td>—</td>
            <td>${fmtPrice(ord.totalAmount || 0)} ج.م</td>
          </tr>
        </tfoot>
      </table>
    `;
    openPrintableHtmlWindow(`بيان طلبية ${ord.orderNumber || ord.date || ''}`, html);
  }

  async function handleChangeClientPin(e) {
    if (e) e.preventDefault();
    if (isPartnerPreviewMode) {
      showToast('👁️ وضع معاينة الشريك فقط — لا يمكن تغيير الرقم السري من المعاينة');
      return;
    }
    if (!clientData || !clientSession) return;
    const oldPin = normDigits(document.getElementById('p-old-pin')?.value || '').replace(/\D/g, '');
    const newPin = normDigits(document.getElementById('p-new-pin')?.value || '').replace(/\D/g, '');
    if (newPin.length < 4 || newPin.length > 6) {
      alert('⚠️ يجب أن يتكون الرقم السري الجديد من 4 إلى 6 أرقام.');
      return;
    }

    const nowIso = new Date().toISOString();
    const np = normPhone(clientData.phone);
    const nc = String(clientData.clientCode || '').toLowerCase().replace(/[\s\-_]/g, '');

    // Verify old PIN matches
    const oldCandidates = [];
    if (np.length >= 8) oldCandidates.push(sha256Hex(`phone:${np}|${oldPin}`));
    if (nc) oldCandidates.push(sha256Hex(`code:${nc}|${oldPin}`));
    let verifiedOld = false;
    for (const hk of oldCandidates) {
      const r = await fetch(`${PORTAL_FB}/auth_index/${hk}.json`);
      if (r.ok) {
        const d = await r.json();
        if (d && d.token === clientSession.token) { verifiedOld = true; break; }
      }
    }
    if (!verifiedOld) {
      alert('❌ الرقم السري الحالي غير صحيح.');
      return;
    }

    // Write new hash keys & remove old ones
    const newKeys = [];
    if (np.length >= 8) newKeys.push(sha256Hex(`phone:${np}|${newPin}`));
    if (nc) newKeys.push(sha256Hex(`code:${nc}|${newPin}`));
    for (const nk of newKeys) {
      await fetch(`${PORTAL_FB}/auth_index/${nk}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: clientSession.token, clientId: clientData.clientId, updatedAt: nowIso })
      });
    }
    for (const ok of oldCandidates) {
      if (!newKeys.includes(ok)) {
        await fetch(`${PORTAL_FB}/auth_index/${ok}.json`, { method: 'DELETE' }).catch(() => {});
      }
    }
    // Persist customAuthMeta (hashes only, zero plaintext PIN) so future factory auto-syncs preserve client's new PIN!
    await fetch(`${PORTAL_FB}/clients/${clientSession.token}/customAuthMeta.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keys: newKeys, changedAt: nowIso })
    }).catch(() => {});
    showPinModal = false;
    showToast('✅ تم تغيير الرقم السري (PIN) بنجاح!');
    render();
  }

  // --------------------------------------------------------------------------
  // 6) RENDER UI
  // --------------------------------------------------------------------------
  function renderAuthOrWaitingScreen() {
    const root = document.getElementById('portal-app');
    if (!root) return;

    // WAITING OR APPROVED SCREEN (AFTER NEW CLIENT REGISTRATION — ZERO PRICES SHOWN!)
    if (pendingReg) {
      const isApproved = pendingReg.status === 'approved' && pendingReg.approvedInfo;
      const isRejected = pendingReg.status === 'rejected';
      const info = pendingReg.approvedInfo || {};
      root.innerHTML = `
        <div class="p-header">
          <div class="p-brand">
            <img src="./icons/icon-192.png" alt="Logo" />
            <div>
              <div style="font-size:1.1rem;font-weight:900;">مصنع العاصمة للصناعات المتخصصة</div>
              <div style="font-size:0.78rem;opacity:0.9;">بوابة العملاء الإلكترونية (B2B)</div>
            </div>
          </div>
        </div>

        <div class="p-card ${isApproved ? 'approval-celebrate' : ''}" style="max-width:600px;margin:24px auto;text-align:center;padding:26px 20px;">
          ${isApproved ? `
            <div style="font-size:3.2rem;margin-bottom:8px;">🎉🔔</div>
            <h2 style="margin:0 0 8px;color:#166534;">مبروك! تمت الموافقة وتفعيل حسابك بنجاح</h2>
            <p style="font-weight:800;color:#14532d;margin:0 0 14px;">
              أهلاً بالسادة / <strong>${esc(info.clientName || pendingReg.companyName)}</strong> في بوابة عملاء مصنع العاصمة
            </p>
            <div style="background:#fff;border:2px solid #16a34a;border-radius:12px;padding:12px 16px;margin-bottom:16px;text-align:right;font-weight:900;">
              <div>🏷️ كود العميل الخاص بك: <span style="color:#0f766e;font-size:1.1rem;" dir="ltr">${esc(info.clientCode || 'CL')}</span></div>
              <div style="margin-top:6px;">🔑 الرقم السري (PIN): <span style="color:#b45309;font-size:1.15rem;letter-spacing:2px;" dir="ltr">${esc(info.pin || '—')}</span></div>
              <div style="margin-top:6px;font-size:0.78rem;color:#64748b;">احتفظ بهذه البيانات للدخول من أي جهاز مستقبلاً.</div>
            </div>
            <button type="button" class="p-btn p-btn-primary" style="width:100%;font-size:1.05rem;padding:13px;" onclick="window._portalApi.enterApproved()">
              🚀 ادخل حسابك وتصفح أحدث الأسعار والعروض الآن
            </button>
          ` : isRejected ? `
            <div style="font-size:2.8rem;margin-bottom:8px;">⚠️</div>
            <h2 style="margin:0 0 8px;color:#b91c1c;">نعتذر، لم يتم تفعيل الطلب حالياً</h2>
            <p style="font-weight:800;color:#475569;">${esc(pendingReg.rejectReason || 'يرجى التواصل مع إدارة المبيعات بمصنع العاصمة.')}</p>
            <button type="button" class="p-btn p-btn-outline" onclick="window._portalApi.clearPendingReg()">↩️ العودة لشاشة الدخول</button>
          ` : `
            <div style="font-size:3rem;margin-bottom:8px;">⏳🏭</div>
            <h2 style="margin:0 0 8px;color:#0f766e;">تم استلام طلب تسجيلك بنجاح!</h2>
            <p style="font-weight:800;color:#334155;line-height:1.7;">
              مرحباً بالسادة / <strong>${esc(pendingReg.companyName)}</strong><br/>
              طلب التكويد الخاص بك قيد المراجعة الآن من إدارة مصنع العاصمة${pendingReg.taxCardNumber ? ` (رقم البطاقة الضريبية: <strong dir="ltr">${esc(pendingReg.taxCardNumber)}</strong>)` : ''}.
            </p>
            <div style="background:#f0fdfa;border:1.5px solid #0f766e;border-radius:12px;padding:12px;margin:14px 0;font-size:0.86rem;font-weight:800;color:#115e59;">
              🔔 <strong>اترك هذه الصفحة مفتوحة:</strong> فور موافقة الإدارة على تكويد حسابك سينطلق <strong>إشعار صوتي عالٍ وواضح</strong> هنا مباشرة مع كودك الجديد!
            </div>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px;">
              <button type="button" class="p-btn p-btn-blue p-btn-sm" onclick="window._portalApi.testSound()">🔊 اختبر وفعّل صوت الإشعار العالي</button>
              <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.checkRegNow()">🔄 تحقق من الحالة الآن</button>
              <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.clearPendingReg()">↩️ العودة للدخول</button>
            </div>
          `}
        </div>
      `;
      return;
    }

    // STANDARD LOGIN / NEW CLIENT REGISTRATION SCREEN (ZERO PRICES SHOWN!)
    root.innerHTML = `
      <div class="p-header">
        <div class="p-brand">
          <img src="./icons/icon-192.png" alt="Logo" />
          <div>
            <div style="font-size:1.12rem;font-weight:900;">مصنع العاصمة للصناعات المتخصصة</div>
            <div style="font-size:0.78rem;opacity:0.92;">بوابة العملاء الإلكترونية — أحدث الأسعار والعروض والطلبيات المباشرة</div>
          </div>
        </div>
      </div>

      <div class="p-card" style="max-width:520px;margin:18px auto;">
        <div class="p-tabs" style="justify-content:center;">
          <button type="button" class="p-tab ${authScreenTab === 'login' ? 'active' : ''}" style="flex:1;" onclick="window._portalApi.setAuthTab('login')">🔐 دخول عميل مسجل</button>
          <button type="button" class="p-tab ${authScreenTab === 'register' ? 'active' : ''}" style="flex:1;" onclick="window._portalApi.setAuthTab('register')">📝 عميل جديد — تكويد</button>
        </div>

        ${authScreenTab === 'login' ? `
          <form onsubmit="window._portalApi.login(event)">
            <div style="margin-bottom:12px;">
              <label class="p-label">📱 رقم الموبايل أو كود العميل (مثل CL-105)</label>
              <input id="p-login-id" type="text" dir="ltr" class="p-input" placeholder="010xxxxxxxx  أو  CL-105" required autocomplete="username" />
            </div>
            <div style="margin-bottom:14px;">
              <label class="p-label">🔑 الرقم السري (PIN — 6 أرقام)</label>
              <input id="p-login-pin" type="password" inputmode="numeric" dir="ltr" maxlength="6" class="p-input" placeholder="••••••" required autocomplete="current-password" />
            </div>
            <div id="p-login-err" style="color:#dc2626;font-weight:900;font-size:0.84rem;margin-bottom:10px;"></div>
            <button type="submit" class="p-btn p-btn-primary" style="width:100%;font-size:1rem;padding:12px;">🚀 دخول لحسابي</button>
          </form>
        ` : `
          <form onsubmit="window._portalApi.register(event)">
            <div style="background:#f0f9ff;border:1.5px solid #0284c7;border-radius:10px;padding:9px 12px;margin-bottom:12px;font-size:0.8rem;font-weight:800;color:#0c4a6e;">
              🔒 سجّل بياناتك لتكويد حسابك لدى مصنع العاصمة. ستظهر لك الأسعار والعروض فوراً بعد اعتماد الإدارة مع إشعار صوتي مباشر.
            </div>
            <div style="margin-bottom:10px;">
              <label class="p-label">🏭 اسم المصنع / الشركة *</label>
              <input id="p-reg-company" type="text" class="p-input" placeholder="مثال: مصنع النور للأخشاب" required />
            </div>
            <div style="margin-bottom:10px;">
              <label class="p-label">👤 اسم الشخص المسؤول</label>
              <input id="p-reg-contact" type="text" class="p-input" placeholder="الاسم بالكامل" />
            </div>
            <div class="p-grid" style="margin-bottom:10px;">
              <div>
                <label class="p-label">📱 رقم الموبايل (واتساب) *</label>
                <input id="p-reg-phone" type="tel" dir="ltr" class="p-input" placeholder="010xxxxxxxx" required />
              </div>
              <div>
                <label class="p-label">📍 المحافظة / المدينة</label>
                <input id="p-reg-city" type="text" class="p-input" placeholder="دمياط / القاهرة / العبور..." />
              </div>
            </div>
            <div style="margin-bottom:10px;">
              <label class="p-label" style="color:#0f766e;">🧾 رقم البطاقة الضريبية (اختياري)</label>
              <input id="p-reg-tax" type="text" dir="ltr" class="p-input" style="border-color:#0f766e;" placeholder="مثال: 123-456-789 (اختياري)" />
            </div>
            <div style="margin-bottom:12px;">
              <label class="p-label">📝 ملاحظات إضافية (اختياري)</label>
              <input id="p-reg-notes" type="text" class="p-input" placeholder="التخانات المطلوبة غالباً أو أي ملاحظة" />
            </div>
            <div id="p-reg-err" style="color:#dc2626;font-weight:900;font-size:0.84rem;margin-bottom:10px;"></div>
            <button type="submit" class="p-btn p-btn-blue" style="width:100%;font-size:1rem;padding:12px;">📤 إرسال طلب التكويد لإدارة المصنع</button>
          </form>
        `}
      </div>
    `;
  }

  function renderAuthenticatedPortal() {
    const root = document.getElementById('portal-app');
    if (!root || !clientData) return;

    const prices = Array.isArray(clientData.prices) ? clientData.prices : [];
    const offers = Array.isArray(clientData.offers) ? clientData.offers : [];
    const myOrders = Array.isArray(clientData.ordersStatus) ? clientData.ordersStatus : [];
    const uniqThks = Array.from(new Set(prices.map(p => String(p.mm))));

    // Preserve exact factory grade column order (ABC+, C+/PS/K-B, C, P- C قطع, R, قطع B)
    const DEFAULT_FACTORY_GRADE_ORDER = ['ABC+', 'C+/PS/K-B', 'C', 'P- C قطع', 'R', 'قطع B'];
    const syncedGradeOrder = Array.isArray(clientData.gradeOrder) && clientData.gradeOrder.length > 0
      ? clientData.gradeOrder
      : DEFAULT_FACTORY_GRADE_ORDER;
    const gradeIdxMap = new Map();
    syncedGradeOrder.forEach((g, idx) => gradeIdxMap.set(String(g).trim(), idx));
    for (const p of prices) {
      if (p && p.gradeCode && Number.isFinite(Number(p.gradeIndex))) {
        gradeIdxMap.set(String(p.gradeCode).trim(), Number(p.gradeIndex));
      }
    }
    const sortGradesByFactoryOrder = (list) => list.slice().sort((a, b) => {
      const ia = gradeIdxMap.has(String(a).trim()) ? gradeIdxMap.get(String(a).trim()) : 999;
      const ib = gradeIdxMap.has(String(b).trim()) ? gradeIdxMap.get(String(b).trim()) : 999;
      if (ia !== ib) return ia - ib;
      return String(a).localeCompare(String(b), 'ar');
    });

    const uniqGrades = sortGradesByFactoryOrder(Array.from(new Set(prices.map(p => p.gradeCode))));

    const filteredPrices = prices.filter(p => {
      if (priceFilterThk && String(p.mm) !== priceFilterThk) return false;
      if (priceFilterGrade && p.gradeCode !== priceFilterGrade) return false;
      if (priceSearchText.trim()) {
        const q = priceSearchText.trim().toLowerCase();
        const hay = `${p.mm} ${p.dirAr} ${p.gradeCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const cartTotal = cart.reduce((s, it) => s + getCartItemTotal(it), 0);

    let tabBody = '';

    // TAB 1: PERSONALIZED PRICE MATRIX (TOP ROW = GRADES, RIGHTMOST COL = THICKNESSES — ZERO STOCK COUNTS!)
    if (activeTab === 'prices') {
      // Build ordered unique thickness rows (preserving factory sort order) & ordered unique grade columns
      const thkRowMap = new Map();
      for (const p of filteredPrices) {
        const rk = p.thkId || `${p.mm}__${p.direction || 'qas'}`;
        if (!thkRowMap.has(rk)) {
          thkRowMap.set(rk, {
            id: rk,
            mm: p.mm,
            direction: p.direction || 'qas',
            dirAr: p.dirAr || (p.direction === 'sada' ? 'سدا' : 'قص')
          });
        }
      }
      const matrixRows = Array.from(thkRowMap.values());
      const matrixGrades = sortGradesByFactoryOrder(Array.from(new Set(filteredPrices.map(p => p.gradeCode))));
      const cellMap = new Map();
      for (const p of filteredPrices) {
        const rk = p.thkId || `${p.mm}__${p.direction || 'qas'}`;
        cellMap.set(`${rk}__${p.gradeCode}`, p);
      }

      const cartByKey = new Map();
      for (const c of cart) {
        if (c && !c.offerTitle && c.key) cartByKey.set(c.key, c);
      }
      const editingCartItem = editingPriceKey ? cartByKey.get(editingPriceKey) : null;
      const cartSheetsSum = cart.reduce((s, it) => s + getCartItemSheets(it), 0);

      tabBody = `
        <div class="p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <strong style="font-size:1rem;color:#0f766e;">💲 قائمة أسعار القشرة الخشبية (${esc(clientData.standardDimensions || '250×125 سم')})</strong>
              <div style="font-size:0.78rem;color:var(--muted);font-weight:700;">
                اضغط على أي خلية سعر لإضافتها فوراً لسلة الطلبية أو لتعديل كميتها — آخر تحديث: ${esc(String(clientData.updatedAt || '').replace('T', ' ').slice(0, 16))}
                ${Number(clientData.discountPct || 0) > 0 ? ` | <span style="color:#047857;font-weight:900;">🎁 تشمل خصمك الخاص (${clientData.discountPct}%)</span>` : ''}
              </div>
            </div>
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الأسعار</button>
          </div>

          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">
            <small style="font-weight:900;color:#475569;">التخانة:</small>
            <button type="button" class="p-chip ${!priceFilterThk ? 'active' : ''}" onclick="window._portalApi.setFilter('thk','')">الكل</button>
            ${uniqThks.map(t => `<button type="button" class="p-chip ${priceFilterThk === t ? 'active' : ''}" onclick="window._portalApi.setFilter('thk','${esc(t)}')">${esc(t)} مم</button>`).join('')}
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <small style="font-weight:900;color:#475569;">الجودة:</small>
            <button type="button" class="p-chip ${!priceFilterGrade ? 'active' : ''}" onclick="window._portalApi.setFilter('grade','')">الكل</button>
            ${uniqGrades.map(g => `<button type="button" class="p-chip ${priceFilterGrade === g ? 'active' : ''}" onclick="window._portalApi.setFilter('grade','${esc(g)}')">${esc(g)}</button>`).join('')}
          </div>

          ${editingCartItem ? (() => {
            const defStep = getDefaultOrderSheetsForMm(editingCartItem.mm);
            const itemSub = Number(editingCartItem.sheetsCount || 0) * Number(editingCartItem.unitPrice || 0);
            return `
              <div style="background:#f0fdf4;border:2px solid #16a34a;border-radius:12px;padding:10px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div>
                  <div style="font-weight:900;color:#166534;font-size:0.92rem;">
                    ✏️ تعديل صنف في السلة: <strong>${editingCartItem.mm} مم (${esc(editingCartItem.dirAr)}) — جودة ${esc(editingCartItem.gradeCode)}</strong>
                  </div>
                  <div style="font-size:0.78rem;font-weight:800;color:#0f766e;">
                    السعر: ${fmtPrice(editingCartItem.unitPrice)} ج.م | الإجمالي: <strong id="p-matrix-edit-sub">${fmtPrice(itemSub)} ج.م</strong>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.stepMatrixQty('${esc(editingCartItem.key)}', -100)">-100</button>
                  <input id="p-matrix-edit-qty" type="number" min="1" class="p-input" style="width:92px;padding:5px 7px;text-align:center;font-weight:900;border-color:#16a34a;" value="${editingCartItem.sheetsCount}" oninput="window._portalApi.setMatrixQty('${esc(editingCartItem.key)}', this.value)" />
                  <button type="button" class="p-btn p-btn-primary p-btn-sm" onclick="window._portalApi.stepMatrixQty('${esc(editingCartItem.key)}', ${defStep})">+${defStep}</button>
                  <button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.remMatrixItem('${esc(editingCartItem.key)}')">🗑️ حذف</button>
                  <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.closeMatrixEditor()">✓ تم</button>
                </div>
              </div>
            `;
          })() : ''}

          ${matrixRows.length === 0 || matrixGrades.length === 0
            ? `<div style="text-align:center;padding:24px;font-weight:800;color:#64748b;background:#f8fafc;border-radius:10px;">لا توجد أصناف مطابقة للفلتر المختار</div>`
            : `
              <div class="p-matrix-wrap">
                <table class="p-matrix-tbl">
                  <thead>
                    <tr>
                      <th class="p-m-thk">التخانة ⬇ \ الجودة ⬅</th>
                      ${matrixGrades.map(g => `<th>${esc(g)}</th>`).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${matrixRows.map(row => `
                      <tr>
                        <td class="p-m-thk">
                          <div>${row.mm} مم</div>
                          <div style="font-size:0.72rem;color:#0f766e;font-weight:800;">${esc(row.dirAr)}</div>
                        </td>
                        ${matrixGrades.map(g => {
                          const cell = cellMap.get(`${row.id}__${g}`);
                          if (!cell) return `<td class="p-m-empty">—</td>`;
                          const inCart = cartByKey.get(cell.key);
                          const isEd = editingPriceKey === cell.key;
                          return `
                            <td class="p-m-cell ${inCart ? 'in-cart' : ''} ${isEd ? 'editing' : ''}" onclick="window._portalApi.clickMatrixCell('${esc(cell.key)}')" title="${inCart ? 'اضغط لتعديل الكمية أو حذف الصنف من السلة' : 'اضغط لإضافة الصنف إلى سلة الطلبية'}">
                              <div class="p-m-price">${fmtPrice(cell.unitPrice)}</div>
                              ${inCart
                                ? `<span id="p-m-qty-${esc(cell.key)}" class="p-m-qty-pill">✓ ${fmtPrice(inCart.sheetsCount)} ق</span>`
                                : `<span class="p-m-avail" style="color:${cell.availability === 'available' ? '#15803d' : '#b45309'};">${cell.availability === 'available' ? '● متاح' : '⏳ تجهيز'}</span>`}
                            </td>
                          `;
                        }).join('')}
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}

          ${cart.length > 0 ? `
            <div style="margin-top:12px;background:linear-gradient(135deg,#0f766e,#047857);color:#fff;border-radius:12px;padding:11px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;box-shadow:0 4px 14px rgba(15,118,110,0.25);">
              <div>
                <div style="font-size:0.78rem;opacity:0.92;font-weight:800;">🛒 سلة الطلبية الجاهزة للإرسال:</div>
                <strong id="p-matrix-cart-summary" style="font-size:0.95rem;">
                  ${cart.length} صنف — ${fmtPrice(cartSheetsSum)} قطعة — الإجمالي التقديري: ${fmtPrice(cartTotal)} ج.م
                </strong>
              </div>
              <button type="button" class="p-btn" style="background:#fff;color:#0f766e;font-weight:900;" onclick="window._portalApi.setTab('orders')">
                🛒 مراجعة السلة وإرسال الطلبية ⬅
              </button>
            </div>
          ` : `
            <div style="margin-top:8px;font-size:0.78rem;color:#475569;font-weight:800;text-align:center;">
              💡 اضغط على أي سعر داخل الجدول لإضافته فوراً للسلة (500 قطعة افتراضياً، و 600 قطعة للتخانة الأقل من 1 مم) مع إمكانية تعديل الكمية بحرية.
            </div>
          `}
        </div>
      `;
    }

    // TAB 2: SPECIAL & BUNDLE OFFERS
    else if (activeTab === 'offers') {
      tabBody = `
        <div class="p-card">
          <div style="font-weight:900;font-size:1.02rem;color:#b45309;margin-bottom:10px;">🔥 عروض وباقات مصنع العاصمة الخاصة</div>
          ${offers.length === 0
            ? `<div style="text-align:center;padding:28px;color:#64748b;font-weight:800;">لا توجد عروض خاصة منشورة حالياً — تصفح أحدث الأسعار المخصصة لك في تبويب «الأسعار».</div>`
            : `
              <div class="p-grid">
                ${offers.map(o => {
                  const hasItems = Array.isArray(o.items) && o.items.length > 0 && (o.isBundle || o.items.length > 1 || Number(o.bundleTotalPrice || 0) > 0);
                  const unitP = Number(o.unifiedUnitPrice || o.offerPrice || 0);
                  return `
                    <div style="border:2px solid #d97706;background:linear-gradient(135deg,#fffbeb,#fef3c7);border-radius:14px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                      <div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                          <span class="p-badge b-amber">${hasItems ? '📦 باقة عرض مجمّعة' : '🔥 عرض خاص'}</span>
                          ${o.validUntil ? `<small style="font-weight:800;color:#92400e;">ساري حتى: ${esc(o.validUntil)}</small>` : ''}
                        </div>
                        <h3 style="margin:8px 0 6px;color:#0f172a;font-size:1rem;">${esc(o.title)}</h3>
                        ${hasItems ? `
                          <div style="background:rgba(255,255,255,0.85);border:1px solid #fcd34d;border-radius:9px;padding:7px 9px;margin-bottom:8px;display:flex;flex-direction:column;gap:4px;">
                            ${o.items.map(sub => `
                              <div style="font-size:0.84rem;font-weight:900;color:#0f172a;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                                <span>🪵 <strong>${fmtPrice(sub.sheetsCount)} قطعة</strong> — ${sub.mm} مم (${esc(sub.dirAr)})</span>
                                <span class="p-badge b-blue">${esc(sub.gradeCode)}</span>
                              </div>
                            `).join('')}
                            <div style="border-top:1px dashed #d97706;padding-top:4px;margin-top:2px;font-size:0.82rem;font-weight:900;color:#0369a1;">
                              الإجمالي: ${fmtPrice(o.totalSheets || 0)} قطعة
                            </div>
                          </div>
                          <div style="display:flex;flex-direction:column;gap:3px;">
                            <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
                              <span style="font-size:1.22rem;font-weight:900;color:#15803d;">${fmtPrice(o.bundleTotalPrice || 0)} ج.م <small style="font-size:0.78rem;">للبـاقة كاملة</small></span>
                              ${Number(o.baseTotalAmount || 0) > Number(o.bundleTotalPrice || 0) ? `<span style="text-decoration:line-through;color:#64748b;font-weight:800;font-size:0.84rem;">${fmtPrice(o.baseTotalAmount)} ج.م</span>` : ''}
                            </div>
                            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                              <span style="font-size:0.84rem;font-weight:900;color:#0f766e;">سعر القطعة: ${fmtPrice(unitP)} ج.م</span>
                              ${o.savingsAmount > 0 ? `<span class="p-badge b-green">وفر ${fmtPrice(o.savingsAmount)} ج.م (${o.discountPct}%)</span>` : (o.discountPct > 0 ? `<span class="p-badge b-green">وفر ${o.discountPct}%</span>` : '')}
                            </div>
                          </div>
                        ` : `
                          <div style="font-weight:900;color:#0369a1;font-size:0.92rem;">🪵 ${o.mm} مم (${esc(o.dirAr)}) — جودة ${esc(o.gradeCode)}</div>
                          <div style="margin-top:8px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;">
                            <span style="font-size:1.25rem;font-weight:900;color:#15803d;">${fmtPrice(o.offerPrice)} ج.م</span>
                            ${o.basePrice > o.offerPrice ? `<span style="text-decoration:line-through;color:#64748b;font-weight:800;">${fmtPrice(o.basePrice)} ج.م</span>` : ''}
                            ${o.discountPct > 0 ? `<span class="p-badge b-green">وفر ${o.discountPct}%</span>` : ''}
                          </div>
                        `}
                        ${o.notes ? `<div style="font-size:0.8rem;color:#78350f;font-weight:800;margin-top:6px;">📌 ${esc(o.notes)}</div>` : ''}
                      </div>
                      <button type="button" class="p-btn p-btn-amber" style="width:100%;" onclick="window._portalApi.addOffer('${esc(o.id)}')">🛒 اطلب هذا العرض الآن</button>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
        </div>
      `;
    }

    // TAB 3: CART & LIVE ORDER / TRUCK TRACKING
    else if (activeTab === 'orders') {
      const renderStepBar = (ord) => {
        if (ord.status === 'rejected' || ord.stageKey === 'rejected') {
          return `<div style="margin-top:6px;padding:7px 10px;border-radius:8px;background:#fee2e2;color:#991b1b;font-weight:900;font-size:0.82rem;">${esc(ord.statusLabel || '❌ الطلب مرفوض')}</div>`;
        }
        const curStep = Number(ord.stepIndex || (ord.status === 'completed' ? 5 : ord.status === 'approved_to_prep' ? 2 : 1));
        const steps = [
          { n: 1, lbl: '1. تم الاستلام' },
          { n: 2, lbl: '2. تمت الموافقة' },
          { n: 3, lbl: '3. جاري التجهيز' },
          { n: 4, lbl: '4. جاهزة للتحميل' },
          { n: 5, lbl: '5. تم الصرف' }
        ];
        return `
          <div class="p-steps">
            ${steps.map(s => {
              const cls = curStep > s.n ? 'done' : (curStep === s.n ? 'curr' : '');
              return `<div class="p-step ${cls}">${curStep > s.n ? '✓ ' : ''}${s.lbl}</div>`;
            }).join('')}
          </div>
        `;
      };

      tabBody = `
        <div class="p-card">
          <div style="font-weight:900;font-size:1rem;color:#0f766e;margin-bottom:10px;">🛒 سلة الطلبية الجديدة (${cart.length} صنف)</div>
          ${cart.length === 0
            ? `<div style="text-align:center;padding:20px;background:#f8fafc;border-radius:10px;font-weight:800;color:#64748b;">
                سلة الطلبية فارغة — اذهب إلى <strong>«أحدث أسعار القشرة»</strong> أو <strong>«العروض»</strong> واضغط (➕ أضف للطلبية).
              </div>`
            : `
              <form onsubmit="window._portalApi.submitOrder(event)">
                <div class="p-table-wrap" style="margin-bottom:10px;">
                  <table>
                    <thead><tr><th>الصنف</th><th>الجودة</th><th>الكمية (قطعة)</th><th>السعر</th><th>الإجمالي</th><th>حذف</th></tr></thead>
                    <tbody>
                      ${cart.map((it, idx) => {
                        if (it.isBundle) {
                          const bQty = Math.max(1, Number(it.bundleQty || 1));
                          const bTotal = getCartItemTotal(it);
                          const bSheets = getCartItemSheets(it);
                          return `
                            <tr style="background:#fffbeb;">
                              <td colspan="2" style="text-align:right;">
                                <div style="font-weight:900;color:#92400e;">📦 ${esc(it.offerTitle || 'باقة عرض مجمّعة')}</div>
                                <div style="font-size:0.76rem;color:#0f172a;margin-top:3px;">
                                  ${(it.bundleItems || []).map(sub => `<div>• <strong>${fmtPrice(sub.sheetsCount * bQty)} قطعة</strong> — ${sub.mm} مم (${esc(sub.dirAr)}) — <span class="p-badge b-blue">${esc(sub.gradeCode)}</span></div>`).join('')}
                                </div>
                              </td>
                              <td>
                                <div style="display:flex;align-items:center;justify-content:center;gap:4px;">
                                  <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.stepBundleQty(${idx},-1)">-</button>
                                  <strong style="min-width:52px;">${bQty} باقة</strong>
                                  <button type="button" class="p-btn p-btn-primary p-btn-sm" onclick="window._portalApi.stepBundleQty(${idx},1)">+</button>
                                </div>
                                <div style="font-size:0.7rem;color:#0369a1;font-weight:800;margin-top:2px;">(${fmtPrice(bSheets)} قطعة)</div>
                              </td>
                              <td><strong>${fmtPrice(it.unifiedUnitPrice || it.unitPrice)} ج.م</strong><div style="font-size:0.68rem;color:#64748b;">للقطعة</div></td>
                              <td id="p-cart-row-tot-${idx}" style="font-weight:900;color:#047857;">${fmtPrice(bTotal)} ج.م</td>
                              <td><button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.remCart(${idx})" title="حذف الباقة كاملة">✕</button></td>
                            </tr>
                          `;
                        }
                        return `
                          <tr>
                            <td><strong>${it.mm} مم (${esc(it.dirAr)})</strong>${it.offerTitle ? `<div style="font-size:0.72rem;color:#b45309;">🔥 ${esc(it.offerTitle)}</div>` : ''}</td>
                            <td><span class="p-badge b-blue">${esc(it.gradeCode)}</span></td>
                            <td><input type="number" min="1" class="p-input" style="width:92px;padding:4px 6px;text-align:center;margin:0 auto;" value="${it.sheetsCount}" oninput="window._portalApi.updCart(${idx},'sheetsCount',this.value)" required /></td>
                            <td><strong>${fmtPrice(it.unitPrice)} ج.م</strong></td>
                            <td id="p-cart-row-tot-${idx}" style="font-weight:900;color:#047857;">${fmtPrice(it.sheetsCount * it.unitPrice)} ج.م</td>
                            <td><button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.remCart(${idx})">✕</button></td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                    <tfoot>
                      <tr style="background:#f0fdf4;font-weight:900;">
                        <td colspan="4" style="text-align:right;">الإجمالي التقديري للطلبية</td>
                        <td id="p-cart-grand-total" colspan="2" style="color:#166534;font-size:1.02rem;">${fmtPrice(cartTotal)} ج.م</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div class="p-grid" style="margin-bottom:10px;">
                  <div>
                    <label class="p-label">🚚 طريقة التسليم</label>
                    <select id="p-ord-delivery" class="p-input">
                      <option value="ex_factory">🏭 تسليم أرض المصنع</option>
                      <option value="paid_delivery">🚚 طلب توصيل لمقر العميل</option>
                    </select>
                  </div>
                  <div>
                    <label class="p-label">📝 ملاحظات على الطلبية (اختياري)</label>
                    <input id="p-ord-notes" type="text" class="p-input" placeholder="ميعاد التحميل المفضل أو أي مقاس خاص..." />
                  </div>
                </div>

                <button type="submit" class="p-btn p-btn-primary" style="width:100%;font-size:1rem;padding:12px;">
                  📤 إرسال الطلبية لإدارة مصنع العاصمة للمراجعة والتجهيز
                </button>
              </form>
            `}
        </div>

        <div class="p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <strong style="color:#0369a1;font-size:1rem;">🚚 تتبع حي لطلبياتي والسيارات (${myOrders.length})</strong>
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الحالة</button>
          </div>
          ${myOrders.length === 0
            ? `<div style="text-align:center;padding:18px;color:#64748b;font-weight:800;">لا توجد طلبيات مسجلة بعد.</div>`
            : `
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${myOrders.map((o, idx) => {
                  const disps = Array.isArray(o.dispatches) ? o.dispatches : [];
                  const hasItems = Array.isArray(o.items) && o.items.length > 0;
                  return `
                    <div style="border:1.5px solid ${o.status === 'completed' ? '#16a34a' : o.status === 'rejected' ? '#dc2626' : '#0284c7'};border-radius:12px;padding:12px;background:#fff;">
                      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
                        <div>
                          <strong style="font-size:0.96rem;color:#0f172a;">
                            ${o.orderNumber ? `📦 طلبية رقم <span dir="ltr">${esc(o.orderNumber)}</span>` : '📦 طلبية مرسلة من البوابة'}
                          </strong>
                          <span style="font-size:0.8rem;color:#64748b;font-weight:800;margin-right:8px;">📅 ${esc(o.date || '')}</span>
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                          <span class="p-badge ${o.status === 'completed' ? 'b-green' : o.status === 'rejected' ? 'b-red' : 'b-blue'}">
                            ${esc(o.statusLabel || '⏳ قيد المراجعة')}
                          </span>
                          ${hasItems ? `<button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.printOrder(${idx})">🖨️ بيان الطلبية PDF</button>` : ''}
                        </div>
                      </div>

                      <div style="font-size:0.83rem;font-weight:800;color:#334155;margin-top:5px;">
                        الكمية: <strong>${fmtPrice(o.totalSheets || 0)} قطعة</strong> |
                        القيمة: <strong style="color:#0f766e;">${fmtPrice(o.totalAmount || 0)} ج.م</strong>
                      </div>

                      ${renderStepBar(o)}

                      ${disps.length > 0 ? `
                        <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:9px;padding:8px 10px;margin-top:6px;font-size:0.82rem;font-weight:800;color:#166534;">
                          ${disps.map(d => `
                            <div>
                              🚚 سيارة رقم <strong dir="ltr">${esc(d.carPlateNumber || '—')}</strong>
                              ${d.driverName ? ` — السائق: <strong>${esc(d.driverName)}</strong>` : ''}
                              ${d.date ? ` (${esc(d.date)})` : ''}
                              ${(d.palletsDeliveredCount || d.palletsReceivedCount) ? ` | 🪵 بالتات مسلّمة: ${d.palletsDeliveredCount || 0} / مرتجعة: ${d.palletsReceivedCount || 0}` : ''}
                            </div>
                          `).join('')}
                        </div>
                      ` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            `}
        </div>
      `;
    }

    // TAB 4: ACCOUNT STATEMENT, PENDING CHECKS/CASH & WOODEN PALLETS (PHASE 2!)
    else if (activeTab === 'statement') {
      const stmt = clientData.accountStatement || {};
      const pal = clientData.pallets || {};
      const txs = Array.isArray(stmt.transactions) ? stmt.transactions : [];
      const checks = Array.isArray(stmt.pendingChecks) ? stmt.pendingChecks : [];
      const handovers = Array.isArray(stmt.pendingCashHandovers) ? stmt.pendingCashHandovers : [];
      const palMvs = Array.isArray(pal.recentMovements) ? pal.recentMovements : [];
      const palNotices = Array.isArray(pal.returnNotices) ? pal.returnNotices : [];
      const bal = Number(stmt.veneerBalance || 0);
      const pendingTot = Number(stmt.pendingChecksTotal || 0) + Number(stmt.pendingCashHandoversTotal || 0);

      tabBody = `
        <div class="p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
            <div>
              <strong style="font-size:1.02rem;color:#0f766e;">📒 كشف حسابي وعهدة البالتات الخشبية</strong>
              <div style="font-size:0.78rem;color:var(--muted);font-weight:800;">
                🕒 آخر تحديث للحساب: ${esc(String(stmt.updatedAt || clientData.updatedAt || '').replace('T', ' ').slice(0, 16))}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الحساب</button>
              <button type="button" class="p-btn p-btn-blue p-btn-sm" onclick="window._portalApi.printStatement()">🖨️ تحميل كشف الحساب PDF</button>
            </div>
          </div>

          <div class="p-kpi-grid">
            <div class="p-kpi" style="border-color:${bal > 0 ? '#fca5a5' : '#86efac'};background:${bal > 0 ? '#fef2f2' : '#f0fdf4'};">
              <div class="p-kpi-lbl">💵 صافي حساب القشرة</div>
              <div class="p-kpi-val" style="color:${bal > 0 ? '#dc2626' : '#15803d'};">
                ${bal > 0 ? `${fmtPrice(bal)} ج.م` : bal < 0 ? `${fmtPrice(Math.abs(bal))} ج.م` : '0 ج.م'}
              </div>
              <div style="font-size:0.75rem;font-weight:800;color:${bal > 0 ? '#991b1b' : '#166534'};">
                ${bal > 0 ? 'مديونية مستحقة على الحساب' : bal < 0 ? 'رصيد دائن لصالحكم (مقدم)' : 'الحساب خالص بالكامل ✅'}
              </div>
            </div>

            <div class="p-kpi" style="border-color:#99f6e4;background:#f0fdfa;">
              <div class="p-kpi-lbl">🪵 البالتات الخشبية في العهدة</div>
              <div class="p-kpi-val" style="color:#0f766e;">${fmtPrice(pal.netAtClient || 0)} طبلية</div>
              <div style="font-size:0.75rem;font-weight:800;color:#115e59;">
                قيمة العهدة: ${fmtPrice(pal.palletsDebtValue || 0)} ج.م | تأمين مدفوع: ${fmtPrice(pal.depositHeldAmount || 0)} ج.م
              </div>
            </div>

            <div class="p-kpi" style="border-color:#fcd34d;background:#fffbeb;">
              <div class="p-kpi-lbl">⏳ شيكات وحافظات قيد التحصيل</div>
              <div class="p-kpi-val" style="color:#b45309;">${fmtPrice(pendingTot)} ج.م</div>
              <div style="font-size:0.75rem;font-weight:800;color:#92400e;">
                ${checks.length} شيك تحت التحصيل | ${handovers.length} مبلغ مع السائق قيد التوريد
              </div>
            </div>
          </div>

          ${checks.length > 0 ? `
            <div style="border:1.5px solid #d97706;background:#fffbeb;border-radius:11px;padding:10px 12px;margin-bottom:10px;">
              <strong style="color:#92400e;font-size:0.9rem;">🧾 شيكات تحت التحصيل (${checks.length} شيك — إجمالي ${fmtPrice(stmt.pendingChecksTotal || 0)} ج.م)</strong>
              <div class="p-table-wrap" style="margin-top:6px;">
                <table>
                  <thead><tr><th>رقم الشيك</th><th>البنك</th><th>تاريخ الاستحقاق</th><th>القيمة (ج.م)</th></tr></thead>
                  <tbody>
                    ${checks.map(c => `<tr><td dir="ltr"><strong>${esc(c.checkNumber)}</strong></td><td>${esc(c.bankName)}</td><td>${esc(c.dueDate)}</td><td style="font-weight:900;color:#b45309;">${fmtPrice(c.amount)} ج.م</td></tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          ${handovers.length > 0 ? `
            <div style="border:1.5px solid #0284c7;background:#f0f9ff;border-radius:11px;padding:10px 12px;margin-bottom:10px;">
              <strong style="color:#0369a1;font-size:0.9rem;">💵 مبالغ مسلّمة مع السائق / إدارة المصنع قيد الاستلام في الخزينة (${fmtPrice(stmt.pendingCashHandoversTotal || 0)} ج.م)</strong>
              <div class="p-table-wrap" style="margin-top:6px;">
                <table>
                  <thead><tr><th>رقم الإيصال</th><th>التاريخ</th><th>المبلغ (ج.م)</th><th>الحالة</th></tr></thead>
                  <tbody>
                    ${handovers.map(h => `<tr><td dir="ltr"><strong>${esc(h.voucherNo)}</strong></td><td>${esc(h.date)}</td><td style="font-weight:900;color:#0369a1;">${fmtPrice(h.amount)} ج.م</td><td><span class="p-badge b-blue">${esc(h.statusLabel)}</span></td></tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          <!-- WOODEN PALLETS CUSTODY & RETURN NOTICE -->
          <div style="border:1.5px solid #0f766e;background:#f8fafc;border-radius:12px;padding:12px;margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <div>
                <strong style="color:#0f766e;font-size:0.95rem;">🪵 تفاصيل عهدة البالتات الخشبية (سعر الطبلية: ${fmtPrice(pal.unitPrice || 500)} ج.م)</strong>
                <div style="font-size:0.8rem;font-weight:800;color:#475569;">
                  إجمالي المسلّم: <strong>${pal.deliveredTotal || 0}</strong> | إجمالي المرتجع: <strong>${pal.returnedTotal || 0}</strong> | المتبقي في العهدة: <strong style="color:#0f766e;">${pal.netAtClient || 0} طبلية</strong>
                </div>
              </div>
              <button type="button" class="p-btn p-btn-primary p-btn-sm" onclick="window._portalApi.togglePalletReturnForm()">
                ${showPalletReturnForm ? '✕ إلغاء الإشعار' : '🪵 إبلاغ عن إرجاع بالتات مع السيارة القادمة'}
              </button>
            </div>

            ${showPalletReturnForm ? `
              <form onsubmit="window._portalApi.submitPalletReturn(event)" style="background:#fff;border:1.5px solid #0f766e;border-radius:10px;padding:11px;margin-bottom:10px;">
                <div style="font-weight:900;color:#0f766e;margin-bottom:8px;">📤 إرسال إشعار إرجاع بالتات للمخزن</div>
                <div class="p-grid" style="margin-bottom:8px;">
                  <div>
                    <label class="p-label">عدد البالتات المراد إرجاعها *</label>
                    <input id="p-pal-cnt" type="number" min="1" class="p-input" value="${Math.max(1, Number(pal.netAtClient || 1))}" required />
                  </div>
                  <div>
                    <label class="p-label">التاريخ المتوقع لوصول السيارة</label>
                    <input id="p-pal-date" type="date" class="p-input" value="${new Date().toISOString().slice(0, 10)}" />
                  </div>
                  <div>
                    <label class="p-label">رقم السيارة (اختياري)</label>
                    <input id="p-pal-car" type="text" class="p-input" placeholder="مثال: س ي أ 1234" />
                  </div>
                  <div>
                    <label class="p-label">اسم السائق (اختياري)</label>
                    <input id="p-pal-driver" type="text" class="p-input" placeholder="اسم السائق" />
                  </div>
                </div>
                <div style="margin-bottom:8px;">
                  <label class="p-label">ملاحظات (اختياري)</label>
                  <input id="p-pal-notes" type="text" class="p-input" placeholder="مع السيارة القادمة لتحميل الطلبية..." />
                </div>
                <button type="submit" class="p-btn p-btn-primary" style="width:100%;">📤 إرسال إشعار إرجاع البالتات للمصنع</button>
              </form>
            ` : ''}

            ${palNotices.length > 0 ? `
              <div style="margin-bottom:8px;">
                <small style="font-weight:900;color:#0369a1;">إشعارات الإرجاع المرسلة منك:</small>
                <div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">
                  ${palNotices.slice(0, 6).map(n => `
                    <div style="font-size:0.8rem;font-weight:800;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                      <span>🪵 عدد <strong>${n.palletsCount}</strong> طبلية (${esc(n.expectedDate || '')}${n.carPlateNumber ? ' — سيارة ' + esc(n.carPlateNumber) : ''})</span>
                      <span class="p-badge ${n.status === 'completed' ? 'b-green' : n.status === 'acknowledged' ? 'b-blue' : 'b-amber'}">${esc(n.statusLabel || '⏳ قيد الانتظار')}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            ${palMvs.length > 0 ? `
              <div class="p-table-wrap">
                <table>
                  <thead><tr><th>التاريخ</th><th>مسلّم للعميل</th><th>مرتجع للمصنع</th><th>ملاحظات</th></tr></thead>
                  <tbody>
                    ${palMvs.slice(0, 10).map(m => `
                      <tr>
                        <td>${esc(m.date || '—')}</td>
                        <td style="font-weight:900;color:#dc2626;">${m.delivered > 0 ? '+' + m.delivered : '—'}</td>
                        <td style="font-weight:900;color:#15803d;">${m.returned > 0 ? '-' + m.returned : '—'}</td>
                        <td style="text-align:right;">${esc(m.notes || '—')}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>

          <!-- CHRONOLOGICAL VENEER STATEMENT TABLE -->
          <strong style="display:block;margin-bottom:6px;color:#0f172a;font-size:0.96rem;">📑 سجل حركات حساب القشرة (آخر ${txs.length} حركة)</strong>
          <div class="p-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>السند</th>
                  <th>البيان</th>
                  <th>مدين (عليه)</th>
                  <th>دائن (سداد)</th>
                  <th>الرصيد</th>
                </tr>
              </thead>
              <tbody>
                ${txs.slice().reverse().map(r => `
                  <tr>
                    <td>${esc(r.date || '—')}</td>
                    <td dir="ltr" style="font-size:0.78rem;font-weight:800;">${esc(r.voucherNo || '—')}</td>
                    <td style="text-align:right;font-size:0.82rem;"><strong>${esc(r.typeLabel || '')}</strong>${r.description ? `<div style="font-size:0.75rem;color:#475569;">${esc(r.description)}</div>` : ''}</td>
                    <td style="font-weight:900;color:#dc2626;">${r.debit > 0 ? fmtPrice(r.debit) : '—'}</td>
                    <td style="font-weight:900;color:#15803d;">${r.credit > 0 ? fmtPrice(r.credit) : '—'}</td>
                    <td style="font-weight:900;color:${r.runningBalance > 0 ? '#991b1b' : '#166534'};">${fmtPrice(r.runningBalance || 0)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="6" style="padding:18px;font-weight:800;color:#64748b;">لا توجد حركات مسجلة في كشف الحساب بعد.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // TAB 5: BANK TRANSFER NOTIFICATION + RECEIPT PHOTO UPLOAD (PHASE 2!)
    else {
      const banks = Array.isArray(clientData.bankAccounts) ? clientData.bankAccounts : [];
      const trfHist = Array.isArray(clientData.bankTransferHistory) ? clientData.bankTransferHistory : [];
      tabBody = `
        <div class="p-card" style="border:2px solid #7c3aed;">
          <strong style="font-size:1.04rem;color:#5b21b6;display:block;margin-bottom:4px;">💳 إبلاغ إدارة مصنع العاصمة عن تحويل بنكي</strong>
          <div style="font-size:0.82rem;color:#475569;font-weight:800;margin-bottom:12px;">
            ارفع صورة إيصال التحويل وسيصل إشعار فوري إلى <strong>الشركاء + مدير الحسابات + المحاسب</strong> لمراجعته وترحيله في كشف حسابك مباشرة.
          </div>

          ${banks.length > 0 ? `
            <div style="background:#f5f3ff;border:1.5px solid #c4b5fd;border-radius:11px;padding:10px 12px;margin-bottom:12px;">
              <div style="font-size:0.82rem;font-weight:900;color:#5b21b6;margin-bottom:6px;">🏦 حسابات مصنع العاصمة البنكية المعتمدة (اضغط لنسخ الرقم):</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${banks.map(b => `
                  <button type="button" class="p-btn p-btn-outline p-btn-sm" style="border-color:#7c3aed;color:#4c1d95;" onclick="window._portalApi.copyBankAcc('${esc(b.accountNumber || '')}')">
                    🏦 ${esc(b.bankName)}${b.accountNumber ? ` — <span dir="ltr">${esc(b.accountNumber)}</span> 📋` : ''}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <form onsubmit="window._portalApi.submitBankTransfer(event)">
            <div class="p-grid" style="margin-bottom:10px;">
              <div>
                <label class="p-label">💰 مبلغ التحويل (ج.م) *</label>
                <input id="p-trf-amount" type="number" step="0.01" min="1" class="p-input" placeholder="مثال: 50000" required />
              </div>
              <div>
                <label class="p-label">🏦 البنك المحوَّل إليه *</label>
                ${banks.length > 0 ? `
                  <select id="p-trf-bank" class="p-input" required>
                    <option value="">— اختر البنك —</option>
                    ${banks.map(b => `<option value="${esc(b.id)}">${esc(b.bankName)}${b.accountNumber ? ' (' + esc(b.accountNumber) + ')' : ''}</option>`).join('')}
                    <option value="other">بنك آخر / إنستاباي</option>
                  </select>
                ` : `<input id="p-trf-bank-custom" type="text" class="p-input" placeholder="مثال: CIB / البنك الأهلي / بنك مصر / إنستاباي" required />`}
              </div>
              <div>
                <label class="p-label">📅 تاريخ التحويل *</label>
                <input id="p-trf-date" type="date" class="p-input" value="${new Date().toISOString().slice(0, 10)}" required />
              </div>
              <div>
                <label class="p-label">📌 الغرض من التحويل</label>
                <select id="p-trf-acctype" class="p-input">
                  <option value="veneer">💵 سداد حساب قشرة / دفعة تحت الحساب</option>
                  <option value="pallet_deposit">🛡️ تأمين بالتات خشبية</option>
                </select>
              </div>
              <div>
                <label class="p-label">🔢 رقم مرجع التحويل / إنستاباي (اختياري)</label>
                <input id="p-trf-ref" type="text" dir="ltr" class="p-input" placeholder="مثال: FT2612..." />
              </div>
              <div>
                <label class="p-label">📝 ملاحظات (اختياري)</label>
                <input id="p-trf-notes" type="text" class="p-input" placeholder="مثال: دفعة عن طلبية رقم..." />
              </div>
            </div>

            <div style="border:2px dashed #7c3aed;background:#faf5ff;border-radius:12px;padding:12px;margin-bottom:12px;text-align:center;">
              <label class="p-label" style="color:#5b21b6;font-size:0.9rem;">📷 إرفاق صورة إيصال التحويل / لقطة شاشة إنستاباي</label>
              <input id="p-trf-receipt-file" type="file" accept="image/*" style="margin:6px auto;display:block;max-width:100%;" onchange="window._portalApi.onReceiptPicked(this)" />
              <div id="p-trf-receipt-info" style="font-size:0.78rem;font-weight:900;color:#047857;margin-top:4px;">${esc(transferReceiptInfo || 'تُضغط الصورة تلقائياً لتصل بسرعة ووضوح')}</div>
              <img id="p-trf-receipt-preview" src="${transferReceiptDataUrl || ''}" alt="معاينة الإيصال" style="display:${transferReceiptDataUrl ? 'block' : 'none'};max-width:240px;max-height:200px;margin:8px auto 0;border-radius:10px;border:2px solid #7c3aed;" />
            </div>

            <button type="submit" class="p-btn p-btn-purple" style="width:100%;font-size:1rem;padding:12px;">
              📤 إرسال إبلاغ التحويل البنكي للشركاء وإدارة الحسابات
            </button>
          </form>
        </div>

        <div class="p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="color:#5b21b6;">📜 سجل إبلاغات التحويلات البنكية المرسلة (${trfHist.length})</strong>
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الحالة</button>
          </div>
          ${trfHist.length === 0
            ? `<div style="text-align:center;padding:16px;color:#64748b;font-weight:800;">لم ترسل أي إبلاغات تحويل بنكي من البوابة بعد.</div>`
            : `
              <div class="p-table-wrap">
                <table>
                  <thead><tr><th>التاريخ</th><th>البنك</th><th>المبلغ (ج.م)</th><th>الحالة</th></tr></thead>
                  <tbody>
                    ${trfHist.map(t => `
                      <tr>
                        <td>${esc(t.date || '')}</td>
                        <td><strong>${esc(t.bankName || '—')}</strong>${t.referenceNo ? `<div style="font-size:0.72rem;color:#64748b;" dir="ltr">${esc(t.referenceNo)}</div>` : ''}</td>
                        <td style="font-weight:900;color:#0f766e;">${fmtPrice(t.amount || 0)} ج.م</td>
                        <td>
                          <span class="p-badge ${t.status === 'approved' ? 'b-green' : t.status === 'rejected' ? 'b-red' : 'b-purple'}">
                            ${esc(t.statusLabel || (t.status === 'approved' ? '✅ معتمد ومُرحّل' : t.status === 'rejected' ? '❌ مرفوض' : '⏳ قيد المراجعة'))}
                          </span>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
        </div>
      `;
    }

    root.innerHTML = `
      ${isPartnerPreviewMode ? `
        <div style="background:linear-gradient(135deg,#4c1d95,#7c3aed);color:#fff;border-radius:12px;padding:9px 14px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-weight:900;font-size:0.84rem;box-shadow:0 4px 14px rgba(124,58,237,0.28);">
          <span>👁️ وضع معاينة الشريك (قراءة فقط) — هذه بالضبط الشاشة وكشف الحساب التي يراها العميل (${esc(clientData.clientName)})</span>
          <button type="button" class="p-btn p-btn-sm" style="background:#fff;color:#4c1d95;" onclick="window._portalApi.refreshData()">🔄 تحديث البيانات الآن</button>
        </div>
      ` : ''}
      <div class="p-header">
        <div class="p-brand">
          <img src="./icons/icon-192.png" alt="Logo" />
          <div>
            <div style="font-size:1.05rem;font-weight:900;">${esc(clientData.factoryName || 'مصنع العاصمة للصناعات المتخصصة')}</div>
            <div style="font-size:0.8rem;opacity:0.95;">
              👤 مرحباً: <strong>${esc(clientData.clientName)}</strong> <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:999px;font-weight:900;" dir="ltr">${esc(clientData.clientCode)}</span>
            </div>
          </div>
        </div>
        ${isPartnerPreviewMode ? '' : `
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.togglePinModal()">🔑 تغيير PIN</button>
            <button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.logout()">🚪 خروج</button>
          </div>
        `}
      </div>

      ${showPinModal ? `
        <div class="p-card" style="border:2px solid #0284c7;background:#f0f9ff;">
          <form onsubmit="window._portalApi.changePin(event)">
            <div style="font-weight:900;color:#0369a1;margin-bottom:8px;">🔑 تغيير الرقم السري (PIN) الخاص بك</div>
            <div class="p-grid" style="margin-bottom:10px;">
              <div>
                <label class="p-label">الرقم السري الحالي</label>
                <input id="p-old-pin" type="password" inputmode="numeric" dir="ltr" maxlength="6" class="p-input" required />
              </div>
              <div>
                <label class="p-label">الرقم السري الجديد (4–6 أرقام)</label>
                <input id="p-new-pin" type="password" inputmode="numeric" dir="ltr" maxlength="6" class="p-input" required />
              </div>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="submit" class="p-btn p-btn-blue p-btn-sm">💾 حفظ الرقم السري</button>
              <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.togglePinModal()">إلغاء</button>
            </div>
          </form>
        </div>
      ` : ''}

      <div class="p-tabs">
        <button type="button" class="p-tab ${activeTab === 'prices' ? 'active' : ''}" onclick="window._portalApi.setTab('prices')">💲 الأسعار (${prices.length})</button>
        <button type="button" class="p-tab ${activeTab === 'offers' ? 'active' : ''}" onclick="window._portalApi.setTab('offers')">🔥 العروض (${offers.length})</button>
        <button type="button" class="p-tab ${activeTab === 'orders' ? 'active' : ''}" onclick="window._portalApi.setTab('orders')">🛒 طلباتي والتتبع ${cart.length > 0 ? `(${cart.length})` : ''}</button>
        <button type="button" class="p-tab ${activeTab === 'statement' ? 'active' : ''}" onclick="window._portalApi.setTab('statement')">📒 كشف حسابي والبالتات</button>
        <button type="button" class="p-tab ${activeTab === 'transfer' ? 'active' : ''}" onclick="window._portalApi.setTab('transfer')">💳 إبلاغ تحويل بنكي</button>
      </div>

      ${tabBody}
    `;
  }

  function renderMandatoryOnboardingGate() {
    const root = document.getElementById('portal-app');
    if (!root) return;

    const installed = isPortalInstalledStandalone();
    const notifState = getPortalNotificationState();
    const notifOk = isPortalNotificationAllowed();
    const ios = isIosDevice();
    const inApp = isInAppBrowser();

    root.innerHTML = `
      <div class="p-header">
        <div class="p-brand">
          <img src="./icons/icon-192.png" alt="Logo" />
          <div>
            <div style="font-size:1.12rem;font-weight:900;">مصنع العاصمة للصناعات المتخصصة</div>
            <div style="font-size:0.78rem;opacity:0.94;">تطبيق عملاء مصنع العاصمة الرسمي</div>
          </div>
        </div>
      </div>

      <div class="p-card" style="max-width:600px;margin:14px auto;border:2px solid #0f766e;">
        <div style="text-align:center;margin-bottom:14px;">
          <div style="font-size:2.4rem;">📲🔔</div>
          <h2 style="margin:4px 0 6px;color:#0f766e;font-size:1.18rem;">خطوتان أساسيتان قبل التسجيل أو الدخول</h2>
          <p style="margin:0;font-size:0.86rem;font-weight:800;color:#475569;line-height:1.6;">
            لضمان سرعة الاستخدام ووصول إشعارات الموافقة والأسعار والعروض فوراً، يُشترط إتمام الخطوتين التاليتين أولاً:
          </p>
        </div>

        <!-- STEP 1: MANDATORY APP INSTALLATION -->
        <div style="border:2px solid ${installed ? '#16a34a' : '#0284c7'};background:${installed ? '#f0fdf4' : '#f0f9ff'};border-radius:12px;padding:13px 14px;margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="font-size:0.96rem;color:${installed ? '#166534' : '#0369a1'};">1️⃣ تثبيت تطبيق «عملاء العاصمة» على جهازك</strong>
            <span class="p-badge ${installed ? 'b-green' : 'b-amber'}">${installed ? 'مكتمل ✅ (تعمل من التطبيق)' : 'مطلوب أولاً ⏳'}</span>
          </div>

          ${installed ? `
            <div style="font-size:0.82rem;font-weight:800;color:#15803d;">
              ممتاز! أنت الآن داخل تطبيق عملاء مصنع العاصمة المثبّت بنجاح.
            </div>
          ` : justInstalledInBrowser ? `
            <div style="background:#dcfce7;border:1.5px solid #16a34a;border-radius:10px;padding:10px;font-size:0.85rem;font-weight:900;color:#166534;line-height:1.65;">
              ✅ تم تثبيت التطبيق بنجاح!<br/>
              أغلق المتصفح الآن، وافتح أيقونة <strong>«عملاء العاصمة»</strong> من الشاشة الرئيسية لجهازك (أو سطح المكتب) لإكمال الخطوة الثانية والدخول.
            </div>
          ` : `
            ${inApp ? `
              <div style="background:#fef3c7;border:1.5px solid #d97706;border-radius:10px;padding:9px 11px;margin-bottom:8px;font-size:0.82rem;font-weight:900;color:#92400e;line-height:1.6;">
                ⚠️ أنت فاتح الرابط من داخل متصفح واتساب/فيسبوك.<br/>
                اضغط النقاط الثلاث <strong>(⋮)</strong> بالأعلى واختر <strong>«الفتح في Chrome»</strong> (أو Safari للآيفون) حتى يظهر زر التثبيت فوراً.
              </div>
            ` : ''}

            ${ios ? `
              <div style="font-size:0.84rem;font-weight:800;color:#0c4a6e;line-height:1.7;margin-bottom:8px;">
                <strong>📱 طريقة التثبيت على الآيفون (Safari):</strong><br/>
                1- اضغط زر المشاركة <strong>(⬆️)</strong> أسفل الشاشة.<br/>
                2- اختر <strong>«إضافة إلى الشاشة الرئيسية / Add to Home Screen»</strong> ثم «إضافة».<br/>
                3- افتح أيقونة <strong>«عملاء العاصمة»</strong> من الشاشة الرئيسية لإكمال الخطوة الثانية.
              </div>
            ` : `
              <div style="font-size:0.83rem;font-weight:800;color:#0c4a6e;line-height:1.6;margin-bottom:10px;">
                اضغط الزر بالأسفل لتثبيت التطبيق في ثانية واحدة، وبعد التثبيت افتحه من أيقونته على الشاشة الرئيسية أو سطح المكتب:
              </div>
              <button type="button" class="p-btn p-btn-blue" style="width:100%;font-size:0.96rem;padding:11px;" onclick="window._portalApi.installApp()">
                📲 تثبيت تطبيق «عملاء العاصمة» الآن
              </button>
              ${!deferredInstallPrompt ? `
                <div style="font-size:0.76rem;font-weight:800;color:#475569;margin-top:7px;">
                  💡 إذا كان التطبيق مثبّتاً لديك بالفعل: أغلِق هذه الصفحة وافتحه مباشرة من أيقونة <strong>«عملاء العاصمة»</strong> على جهازك، أو من قائمة المتصفح (⋮) اختر «تثبيت التطبيق».
                </div>
              ` : ''}
            `}
          `}
        </div>

        <!-- STEP 2: MANDATORY NOTIFICATIONS PERMISSION -->
        <div style="border:2px solid ${notifOk ? '#16a34a' : (installed ? '#d97706' : '#cbd5e1')};background:${notifOk ? '#f0fdf4' : (installed ? '#fffbeb' : '#f8fafc')};border-radius:12px;padding:13px 14px;${!installed ? 'opacity:0.65;' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="font-size:0.96rem;color:${notifOk ? '#166534' : '#92400e'};">2️⃣ السماح بالإشعارات الفورية والتنبيه الصوتي</strong>
            <span class="p-badge ${notifOk ? 'b-green' : (notifState === 'denied' ? 'b-red' : 'b-amber')}">
              ${notifOk ? 'مفعّل ✅' : (notifState === 'denied' ? 'محظور ❌ — يجب السماح' : 'مطلوب ⏳')}
            </span>
          </div>

          ${!installed ? `
            <div style="font-size:0.82rem;font-weight:800;color:#64748b;">
              🔒 تُفتح هذه الخطوة تلقائياً فور فتح التطبيق المثبّت من الشاشة الرئيسية.
            </div>
          ` : notifOk ? `
            <div style="font-size:0.82rem;font-weight:800;color:#15803d;">
              ✅ الإشعارات الفورية مفعّلة بنجاح!
            </div>
          ` : `
            <div style="font-size:0.83rem;font-weight:800;color:#78350f;line-height:1.6;margin-bottom:10px;">
              ${notifState === 'denied'
                ? '🔕 قمت برفض الإشعارات سابقاً. لتفعيلها: افتح إعدادات التطبيق/المتصفح (علامة القفل 🔒 بالأعلى أو إعدادات التطبيق على الهاتف) ← الإشعارات ← السماح، ثم اضغط «إعادة الفحص».'
                : 'اضغط الزر بالأسفل ثم اختر «سماح / Allow» لتصلك إشعارات الموافقة والأسعار والطلبيات فوراً:'}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="p-btn p-btn-amber" style="flex:1;font-size:0.96rem;padding:11px;" onclick="window._portalApi.allowNotifications()">
                🔔 السماح بالإشعارات الفورية الآن
              </button>
              <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.recheckGate()">🔄 إعادة الفحص</button>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function render() {
    if (!isPortalRequirementsMet()) {
      renderMandatoryOnboardingGate();
      return;
    }
    if (clientSession && clientData) renderAuthenticatedPortal();
    else renderAuthOrWaitingScreen();
  }

  // Expose safe API for inline buttons
  window._portalApi = {
    installApp: triggerPortalAppInstall,
    allowNotifications: triggerPortalNotificationAllow,
    recheckGate() { render(); showToast('🔄 تم تحديث حالة التثبيت والإشعارات'); },
    setAuthTab(t) { authScreenTab = t; render(); },
    setTab(t) { activeTab = t; render(); pingClientActivity(false, false); },
    setFilter(kind, val) {
      if (kind === 'thk') priceFilterThk = val;
      if (kind === 'grade') priceFilterGrade = val;
      render();
    },
    login: handleLoginSubmit,
    register: handleNewClientRegisterSubmit,
    logout: logoutClient,
    enterApproved: enterApprovedAccountNow,
    testSound() { unlockPortalAudio(); playLoudApprovalAlertSound(true); showToast('🔊 صوت التنبيه العالي جاهز ومفعّل!'); },
    checkRegNow() { checkPendingRegistrationStatus(); showToast('🔄 تم التحقق من حالة الطلب...'); },
    clearPendingReg() { stopRegPolling(); pendingReg = null; localStorage.removeItem(LS_PENDING_REG_KEY); render(); },
    addCart: addToCartFromPriceKey,
    clickMatrixCell: handleMatrixCellClick,
    setMatrixQty: setMatrixItemQty,
    stepMatrixQty: stepMatrixItemQty,
    remMatrixItem: removeMatrixItem,
    closeMatrixEditor() { editingPriceKey = ''; render(); },
    addOffer: addOfferToCart,
    stepBundleQty: stepBundleCartQty,
    updCart: updateCartField,
    remCart: removeCartItem,
    submitOrder: submitClientPortalOrder,
    onReceiptPicked: handleReceiptFileSelected,
    submitBankTransfer: submitBankTransferNotice,
    togglePalletReturnForm() { showPalletReturnForm = !showPalletReturnForm; render(); },
    submitPalletReturn: submitPalletReturnNotice,
    copyBankAcc: copyBankAccountNumber,
    printStatement: printClientStatementPdf,
    printOrder: printOrderStatementPdf,
    togglePinModal() { showPinModal = !showPinModal; render(); },
    changePin: handleChangeClientPin,
    async refreshData() {
      if (!clientSession) return;
      try {
        await loadClientNodeByToken(clientSession.token);
        showToast('✅ تم تحديث الأسعار وكشف الحساب وحالة الطلبيات');
        render();
      } catch (e) {
        showToast('❌ ' + (e?.message || e));
      }
    }
  };

  // Boot portal
  async function bootPortal() {
    try {
      // Check if opened by Partner from Factory Admin Panel for Live Read-Only Client Screen Preview
      const urlParams = new URLSearchParams(window.location.search || '');
      const previewToken = String(urlParams.get('preview_token') || '').trim();
      const previewTab = String(urlParams.get('preview_tab') || '').trim();
      if (previewToken && previewToken.startsWith('cpt_')) {
        isPartnerPreviewMode = true;
        clientSession = { token: previewToken, loginKey: 'partner_preview' };
        if (['prices', 'offers', 'orders', 'statement', 'transfer'].includes(previewTab)) {
          activeTab = previewTab;
        } else {
          activeTab = 'statement';
        }
        try {
          await loadClientNodeByToken(previewToken);
          render();
          return;
        } catch (err) {
          const root = document.getElementById('portal-app');
          if (root) {
            root.innerHTML = `<div class="p-card" style="text-align:center;color:#dc2626;font-weight:900;padding:26px;">❌ تعذر فتح معاينة حساب العميل: ${esc(err?.message || 'الحساب غير مفعّل')}</div>`;
          }
          return;
        }
      }

      const savedSess = JSON.parse(localStorage.getItem(LS_SESSION_KEY) || 'null');
      if (savedSess && savedSess.token) {
        clientSession = savedSess;
        try {
          await loadClientNodeByToken(savedSess.token);
          pingClientActivity(true, true);
          startClientActivityHeartbeat();
          syncClientPushSubscriptionToCloud();
          render();
          return;
        } catch (_) {
          localStorage.removeItem(LS_SESSION_KEY);
          clientSession = null;
          clientData = null;
        }
      }
      const savedReg = JSON.parse(localStorage.getItem(LS_PENDING_REG_KEY) || 'null');
      if (savedReg && savedReg.reqId) {
        pendingReg = savedReg;
        startRegPolling();
      }
    } catch (_) {}
    render();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingReg && pendingReg.status === 'pending') {
      checkPendingRegistrationStatus();
    }
    if (!document.hidden && clientSession?.token && clientData) {
      silentAutoRefreshClientData(false);
      if (!isPartnerPreviewMode) pingClientActivity(false, true);
    }
  });

  window.addEventListener('focus', () => {
    if (clientSession?.token && clientData) {
      silentAutoRefreshClientData(false);
    }
  });

  // PWA install prompt & installed events
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    render();
  });

  window.addEventListener('appinstalled', () => {
    justInstalledInBrowser = true;
    deferredInstallPrompt = null;
    showToast('✅ تم تثبيت تطبيق «عملاء العاصمة»! افتحه من الشاشة الرئيسية الآن.');
    render();
  });

  // Register isolated Client Portal Service Worker scoped STRICTLY to ./portal.html
  // (never conflicts with internal factory app's sw.js even when Partners test on their own devices!)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./portal-sw.js?v=261', { scope: './portal.html' })
        .then((reg) => {
          portalSwReg = reg;
          if (clientSession?.token && !isPartnerPreviewMode) syncClientPushSubscriptionToCloud();
        })
        .catch(() => {});
    });
  }

  window.addEventListener('load', bootPortal);
})();
