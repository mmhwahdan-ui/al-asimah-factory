// ============================================================================
// STANDALONE B2B CLIENT PORTAL — بوابة عملاء مصنع العاصمة (Phase 1 — v248)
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
  const LS_SESSION_KEY = 'al_asimah_client_portal_session_v1';
  const LS_PENDING_REG_KEY = 'al_asimah_client_portal_pending_reg_v1';

  let authScreenTab = 'login'; // 'login' | 'register'
  let activeTab = 'prices';    // 'prices' | 'offers' | 'orders'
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

  // Mandatory PWA Install + Notifications Gate State (v249)
  let deferredInstallPrompt = null;
  let portalSwReg = null;
  let justInstalledInBrowser = false;
  let audioOnlyFallbackEnabled = false;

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
        showOsNotification('🔔 تم تفعيل إشعارات مصنع العاصمة بنجاح!', 'ستصلك إشعارات فورية بموافقة الحساب والطلبيات والعروض.');
        showToast('✅ ممتاز! تم السماح بالإشعارات بنجاح.');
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
    const regPayload = {
      reqId,
      companyName,
      contactName: contactName || companyName,
      phone,
      city,
      taxCardNumber,
      notes,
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
      showToast(`🎉 مرحباً بك في حسابك المفعّل (${clientData.clientCode})!`);
      render();
    } catch (err) {
      alert('❌ تعذر الدخول التلقائي: ' + (err?.message || err));
    }
  }

  function logoutClient() {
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
    showToast(`✅ تمت إضافة ${defQty} قطعة من ${item.mm} مم (${item.dirAr}) — ${item.gradeCode} إلى سلة الطلبية`);
    render();
  }

  function addOfferToCart(offerId) {
    const off = (clientData?.offers || []).find(o => o.id === offerId);
    if (!off) return;
    const defQty = getDefaultOrderSheetsForMm(off.mm);
    const k = `offer_${off.id}`;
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

  function updateCartField(idx, field, val) {
    if (!cart[idx]) return;
    if (field === 'sheetsCount') cart[idx].sheetsCount = Math.max(1, Math.round(Number(val || 0)));
    else if (field === 'widthCm') cart[idx].widthCm = Math.max(10, Number(val || 125));
    else if (field === 'lengthCm') cart[idx].lengthCm = Math.max(10, Number(val || 250));
    const totEl = document.getElementById('p-cart-grand-total');
    if (totEl) {
      const sum = cart.reduce((s, it) => s + Number(it.sheetsCount || 0) * Number(it.unitPrice || 0), 0);
      totEl.textContent = fmtPrice(sum) + ' ج.م';
    }
    const rowEl = document.getElementById(`p-cart-row-tot-${idx}`);
    if (rowEl) {
      rowEl.textContent = fmtPrice(Number(cart[idx].sheetsCount || 0) * Number(cart[idx].unitPrice || 0)) + ' ج.م';
    }
  }

  function removeCartItem(idx) {
    cart.splice(idx, 1);
    render();
  }

  async function submitClientPortalOrder(e) {
    if (e) e.preventDefault();
    if (!clientData || !clientSession) return;
    const validItems = cart.filter(it => Number(it.sheetsCount || 0) > 0);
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
        statusLabel: '⏳ قيد مراجعة واعتماد إدارة المصنع',
        orderNumber: '',
        totalSheets,
        totalAmount,
        itemsCount: validItems.length,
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

  async function handleChangeClientPin(e) {
    if (e) e.preventDefault();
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
    const uniqGrades = Array.from(new Set(prices.map(p => p.gradeCode)));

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

    const cartTotal = cart.reduce((s, it) => s + Number(it.sheetsCount || 0) * Number(it.unitPrice || 0), 0);

    let tabBody = '';

    // TAB 1: PERSONALIZED PRICES (ZERO STOCK COUNTS!)
    if (activeTab === 'prices') {
      tabBody = `
        <div class="p-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <strong style="font-size:1rem;color:#0f766e;">💲 أحدث أسعار القشرة الخشبية (${esc(clientData.standardDimensions || '250×125 سم')})</strong>
              <div style="font-size:0.78rem;color:var(--muted);font-weight:700;">
                الأسعار بالجنيه المصري للقطعة — آخر تحديث: ${esc(String(clientData.updatedAt || '').replace('T', ' ').slice(0, 16))}
                ${Number(clientData.discountPct || 0) > 0 ? ` | <span style="color:#047857;font-weight:900;">🎁 تشمل خصمك الخاص (${clientData.discountPct}%)</span>` : ''}
              </div>
            </div>
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الأسعار</button>
          </div>

          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
            <small style="font-weight:900;color:#475569;">التخانة:</small>
            <button type="button" class="p-chip ${!priceFilterThk ? 'active' : ''}" onclick="window._portalApi.setFilter('thk','')">الكل</button>
            ${uniqThks.map(t => `<button type="button" class="p-chip ${priceFilterThk === t ? 'active' : ''}" onclick="window._portalApi.setFilter('thk','${esc(t)}')">${esc(t)} مم</button>`).join('')}
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <small style="font-weight:900;color:#475569;">الجودة:</small>
            <button type="button" class="p-chip ${!priceFilterGrade ? 'active' : ''}" onclick="window._portalApi.setFilter('grade','')">الكل</button>
            ${uniqGrades.map(g => `<button type="button" class="p-chip ${priceFilterGrade === g ? 'active' : ''}" onclick="window._portalApi.setFilter('grade','${esc(g)}')">${esc(g)}</button>`).join('')}
          </div>

          <div class="p-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>التخانة والاتجاه</th>
                  <th>الجودة</th>
                  <th>سعر القطعة (ج.م)</th>
                  <th>التوفر</th>
                  <th>طلب</th>
                </tr>
              </thead>
              <tbody>
                ${filteredPrices.map(p => `
                  <tr>
                    <td><strong>${p.mm} مم (${esc(p.dirAr)})</strong></td>
                    <td><span class="p-badge b-blue">${esc(p.gradeCode)}</span></td>
                    <td style="font-weight:900;font-size:0.98rem;color:#0f766e;">${fmtPrice(p.unitPrice)} ج.م</td>
                    <td>${p.availability === 'available' ? '<span class="p-badge b-green">متاح ✅</span>' : '<span class="p-badge b-amber">تحت التجهيز ⏳</span>'}</td>
                    <td>
                      <button type="button" class="p-btn p-btn-primary p-btn-sm" onclick="window._portalApi.addCart('${esc(p.key)}')">➕ أضف للطلبية</button>
                    </td>
                  </tr>
                `).join('') || '<tr><td colspan="5" style="padding:18px;font-weight:800;color:#64748b;">لا توجد أصناف مطابقة للفلتر المختار</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // TAB 2: SPECIAL OFFERS
    else if (activeTab === 'offers') {
      tabBody = `
        <div class="p-card">
          <div style="font-weight:900;font-size:1.02rem;color:#b45309;margin-bottom:10px;">🔥 عروض مصنع العاصمة الخاصة</div>
          ${offers.length === 0
            ? `<div style="text-align:center;padding:28px;color:#64748b;font-weight:800;">لا توجد عروض خاصة منشورة حالياً — تصفح أحدث الأسعار المخصصة لك في تبويب «أحدث أسعار القشرة».</div>`
            : `
              <div class="p-grid">
                ${offers.map(o => `
                  <div style="border:2px solid #d97706;background:linear-gradient(135deg,#fffbeb,#fef3c7);border-radius:14px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                    <div>
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <span class="p-badge b-amber">🔥 عرض خاص</span>
                        ${o.validUntil ? `<small style="font-weight:800;color:#92400e;">ساري حتى: ${esc(o.validUntil)}</small>` : ''}
                      </div>
                      <h3 style="margin:8px 0 4px;color:#0f172a;font-size:1rem;">${esc(o.title)}</h3>
                      <div style="font-weight:900;color:#0369a1;font-size:0.92rem;">🪵 ${o.mm} مم (${esc(o.dirAr)}) — جودة ${esc(o.gradeCode)}</div>
                      <div style="margin-top:8px;display:flex;align-items:baseline;gap:8px;">
                        <span style="font-size:1.25rem;font-weight:900;color:#15803d;">${fmtPrice(o.offerPrice)} ج.م</span>
                        ${o.basePrice > o.offerPrice ? `<span style="text-decoration:line-through;color:#64748b;font-weight:800;">${fmtPrice(o.basePrice)} ج.م</span>` : ''}
                        ${o.discountPct > 0 ? `<span class="p-badge b-green">وفر ${o.discountPct}%</span>` : ''}
                      </div>
                      ${o.notes ? `<div style="font-size:0.8rem;color:#78350f;font-weight:800;margin-top:6px;">📌 ${esc(o.notes)}</div>` : ''}
                    </div>
                    <button type="button" class="p-btn p-btn-amber" style="width:100%;" onclick="window._portalApi.addOffer('${esc(o.id)}')">🛒 اطلب هذا العرض الآن</button>
                  </div>
                `).join('')}
              </div>
            `}
        </div>
      `;
    }

    // TAB 3: CART & MY ORDERS
    else {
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
                      ${cart.map((it, idx) => `
                        <tr>
                          <td><strong>${it.mm} مم (${esc(it.dirAr)})</strong>${it.offerTitle ? `<div style="font-size:0.72rem;color:#b45309;">🔥 ${esc(it.offerTitle)}</div>` : ''}</td>
                          <td><span class="p-badge b-blue">${esc(it.gradeCode)}</span></td>
                          <td><input type="number" min="1" class="p-input" style="width:92px;padding:4px 6px;text-align:center;margin:0 auto;" value="${it.sheetsCount}" oninput="window._portalApi.updCart(${idx},'sheetsCount',this.value)" required /></td>
                          <td><strong>${fmtPrice(it.unitPrice)} ج.م</strong></td>
                          <td id="p-cart-row-tot-${idx}" style="font-weight:900;color:#047857;">${fmtPrice(it.sheetsCount * it.unitPrice)} ج.م</td>
                          <td><button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.remCart(${idx})">✕</button></td>
                        </tr>
                      `).join('')}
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
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="color:#0369a1;">📋 سجل طلبياتي المرسلة (${myOrders.length})</strong>
            <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.refreshData()">🔄 تحديث الحالة</button>
          </div>
          ${myOrders.length === 0
            ? `<div style="text-align:center;padding:16px;color:#64748b;font-weight:800;">لم ترسل أي طلبيات من البوابة بعد.</div>`
            : `
              <div class="p-table-wrap">
                <table>
                  <thead><tr><th>التاريخ</th><th>عدد القطع</th><th>القيمة التقديرية</th><th>حالة الطلب</th></tr></thead>
                  <tbody>
                    ${myOrders.map(o => `
                      <tr>
                        <td>${esc(o.date || '')}</td>
                        <td><strong>${fmtPrice(o.totalSheets || 0)} قطعة</strong></td>
                        <td><strong>${fmtPrice(o.totalAmount || 0)} ج.م</strong></td>
                        <td>
                          <span class="p-badge ${o.status === 'approved_to_prep' ? 'b-green' : o.status === 'rejected' ? 'b-red' : 'b-amber'}">
                            ${esc(o.statusLabel || (o.status === 'approved_to_prep' ? '✅ معتمدة للتجهيز' : o.status === 'rejected' ? '❌ مرفوضة' : '⏳ قيد المراجعة'))}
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
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="p-btn p-btn-outline p-btn-sm" onclick="window._portalApi.togglePinModal()">🔑 تغيير PIN</button>
          <button type="button" class="p-btn p-btn-danger p-btn-sm" onclick="window._portalApi.logout()">🚪 خروج</button>
        </div>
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
        <button type="button" class="p-tab ${activeTab === 'prices' ? 'active' : ''}" onclick="window._portalApi.setTab('prices')">💲 أحدث أسعار القشرة (${prices.length})</button>
        <button type="button" class="p-tab ${activeTab === 'offers' ? 'active' : ''}" onclick="window._portalApi.setTab('offers')">🔥 العروض الخاصة (${offers.length})</button>
        <button type="button" class="p-tab ${activeTab === 'orders' ? 'active' : ''}" onclick="window._portalApi.setTab('orders')">🛒 سلة الطلبية وطلباتي ${cart.length > 0 ? `(${cart.length})` : ''}</button>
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
    setTab(t) { activeTab = t; render(); },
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
    addOffer: addOfferToCart,
    updCart: updateCartField,
    remCart: removeCartItem,
    submitOrder: submitClientPortalOrder,
    togglePinModal() { showPinModal = !showPinModal; render(); },
    changePin: handleChangeClientPin,
    async refreshData() {
      if (!clientSession) return;
      try {
        await loadClientNodeByToken(clientSession.token);
        showToast('✅ تم تحديث الأسعار وحالة الطلبات');
        render();
      } catch (e) {
        showToast('❌ ' + (e?.message || e));
      }
    }
  };

  // Boot portal
  async function bootPortal() {
    try {
      const savedSess = JSON.parse(localStorage.getItem(LS_SESSION_KEY) || 'null');
      if (savedSess && savedSess.token) {
        clientSession = savedSess;
        try {
          await loadClientNodeByToken(savedSess.token);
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
      navigator.serviceWorker.register('./portal-sw.js?v=251', { scope: './portal.html' })
        .then((reg) => { portalSwReg = reg; })
        .catch(() => {});
    });
  }

  window.addEventListener('load', bootPortal);
})();
