// ============================================================================
// CLIENT PORTAL ADMIN ENGINE — إدارة بوابة عملاء مصنع العاصمة (Phase 1 — v248)
// - Permissions:
//     * Partners (م. عبد المنعم وم. وهدان): FULL management (Client accounts,
//       custom % discount per client, 6-digit PINs, approve/code new registrations
//       with taxCardNumber, manage Special Offers, approve/convert incoming orders)
//     * Accountant (المحاسب): View & review Incoming Portal Orders tab + convert
//       to pending_executive prep order for Partner approval
// - Security Isolation:
//     * Syncs ONLY isolated, public-safe per-client data to Firebase namespace:
//       https://elite-grand-8a6c3-default-rtdb.firebaseio.com/client_portal_v1
//     * Portal app (portal.html) NEVER reads or knows about al_asimah_factory_clean.json
//     * Login lookup uses SHA-256(normalizedLogin + '|' + pin) -> { token }
// ============================================================================

const CLIENT_PORTAL_FIREBASE_BASE = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/client_portal_v1';

let _portalAdminActiveTab = 'accounts'; // 'accounts' | 'registrations' | 'offers' | 'orders'
let _portalAdminClientSearch = '';
let _portalPendingRegistrations = [];
let _portalPendingOrders = [];
let _portalLastQueueFetchAt = 0;
let _portalQueuePollTimer = null;

// ----------------------------------------------------------------------------
// 1) PURE-JS SHA-256 (Works everywhere: HTTPS, HTTP localhost, WebViews, Node)
// ----------------------------------------------------------------------------
function portalSha256Hex(ascii) {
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
    for (let j = 0; j < 16; j++) {
      w[j] = (bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3];
    }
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

function portalNormalizePhone(raw) {
  let d = String(raw || '').replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)]).replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  if (d.length === 10 && d.startsWith('1')) d = '0' + d;
  return d;
}

function portalNormalizeCode(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s_]+/g, '').replace(/^cl-?/, 'cl-');
}

function portalBuildAuthHashKeysForClient(pt, pin) {
  const cleanPin = String(pin || '').replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)]).replace(/\D/g, '');
  if (!cleanPin) return [];
  const keys = new Set();
  const normPhone = portalNormalizePhone(pt?.phone);
  if (normPhone && normPhone.length >= 8) {
    keys.add(portalSha256Hex(`phone:${normPhone}|${cleanPin}`));
  }
  const code = String(pt?.code || '').trim().toLowerCase();
  if (code) {
    keys.add(portalSha256Hex(`code:${code.replace(/[\s\-_]/g, '')}|${cleanPin}`));
  }
  return Array.from(keys);
}

function portalGenerateSecureToken() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = 'cpt_';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(28);
    crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
  } else {
    for (let i = 0; i < 28; i++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function portalGenerate6DigitPin() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function getClientPortalPublicUrl() {
  try {
    if (typeof window !== 'undefined' && window.location && window.location.href && window.location.protocol.startsWith('http')) {
      return new URL('./portal.html', window.location.href).href;
    }
  } catch (_) {}
  return 'https://mmhwahdan-ui.github.io/al-asimah-factory/portal.html';
}

// ----------------------------------------------------------------------------
// 2) PERMISSIONS & CONFIG ACCESSORS
// ----------------------------------------------------------------------------
function canManageClientPortalFull(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  return Boolean(user && typeof isFullAdmin === 'function' && isFullAdmin(user));
}

function canViewClientPortalOrders(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  if (!user) return false;
  if (canManageClientPortalFull(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function ensureClientPortalConfig() {
  if (!state) return { accounts: {}, offers: [], processedRegIds: {}, processedOrderIds: {} };
  state.factoryInfo = state.factoryInfo || {};
  if (!state.factoryInfo.clientPortal || typeof state.factoryInfo.clientPortal !== 'object') {
    state.factoryInfo.clientPortal = {
      accounts: {},
      offers: [],
      processedRegIds: {},
      processedOrderIds: {},
      updatedAt: ''
    };
  }
  const cp = state.factoryInfo.clientPortal;
  if (!cp.accounts || typeof cp.accounts !== 'object') cp.accounts = {};
  if (!Array.isArray(cp.offers)) cp.offers = [];
  if (!cp.processedRegIds || typeof cp.processedRegIds !== 'object') cp.processedRegIds = {};
  if (!cp.processedOrderIds || typeof cp.processedOrderIds !== 'object') cp.processedOrderIds = {};
  return cp;
}

function getPortalPendingBadgeCount() {
  if (!canViewClientPortalOrders()) return 0;
  const regCnt = canManageClientPortalFull() ? _portalPendingRegistrations.length : 0;
  const ordCnt = _portalPendingOrders.length;
  return regCnt + ordCnt;
}

// ----------------------------------------------------------------------------
// 3) BUILD PUBLIC-SAFE PER-CLIENT PAYLOAD (ZERO INTERNAL FACTORY SECRETS!)
// ----------------------------------------------------------------------------
function buildClientPortalPriceListForDiscount(discountPct = 0) {
  const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  const disc = Math.min(50, Math.max(0, Number(discountPct || 0)));
  const rows = [];

  for (const t of thks) {
    if (!t) continue;
    const dirAr = t.direction === 'sada' ? 'سدا' : 'قص';
    for (const g of grades) {
      if (!g) continue;
      const baseP = typeof getCellUnitPrice === 'function'
        ? Number(getCellUnitPrice(t.id, g.id, t.mm, t.direction) || 0)
        : 0;
      if (baseP <= 0) continue;

      const availSheets = typeof getAvailableSheetsInCell === 'function'
        ? Number(getAvailableSheetsInCell(t.id, t.mm, t.direction, g.id) || 0)
        : 0;
      const finalP = +(baseP * (1 - disc / 100)).toFixed(2);

      // SECURITY: NEVER expose exact sheet counts, m³, pallets, or total stock value!
      rows.push({
        key: `${t.id}__${g.id}`,
        thkId: t.id,
        mm: Number(t.mm || 0),
        direction: t.direction || 'qas',
        dirAr,
        gradeId: g.id,
        gradeCode: String(g.code || g.name || ''),
        basePrice: +baseP.toFixed(2),
        unitPrice: finalP,
        availability: availSheets > 0 ? 'available' : 'on_order'
      });
    }
  }
  return rows;
}

function getActivePortalOffersPublic() {
  const cp = ensureClientPortalConfig();
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  return (cp.offers || [])
    .filter(o => o && o.active !== false && (!o.validUntil || String(o.validUntil) >= today))
    .map(o => ({
      id: o.id,
      title: o.title || 'عرض خاص من مصنع العاصمة',
      thkId: o.thkId || '',
      mm: Number(o.mm || 0),
      direction: o.direction || 'qas',
      dirAr: o.dirAr || (o.direction === 'sada' ? 'سدا' : 'قص'),
      gradeId: o.gradeId || '',
      gradeCode: o.gradeCode || '',
      basePrice: Number(o.basePrice || 0),
      offerPrice: Number(o.offerPrice || 0),
      discountPct: Number(o.discountPct || 0),
      validUntil: o.validUntil || '',
      notes: o.notes || ''
    }));
}

async function syncSingleClientToPortalCloud(clientId, oldHashKeysToDelete = []) {
  const cp = ensureClientPortalConfig();
  const acc = cp.accounts[clientId];
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  if (!acc || !acc.token) return false;

  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  // Remove stale auth hash keys first
  const newHashKeys = (acc.enabled && pt) ? portalBuildAuthHashKeysForClient(pt, acc.pin) : [];
  const newSet = new Set(newHashKeys);
  const allOld = Array.from(new Set([...(oldHashKeysToDelete || []), ...(acc.pinHashKeys || [])]));
  for (const hk of allOld) {
    if (hk && !newSet.has(hk)) {
      await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/auth_index/${hk}.json`, { method: 'DELETE' }).catch(() => {});
    }
  }

  if (!acc.enabled || !pt) {
    // Suspend client node cleanly
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: acc.token,
        clientId,
        active: false,
        suspendedAt: nowIso
      })
    });
    acc.pinHashKeys = [];
    return true;
  }

  // Preserve client's own portal order history stored inside their node if any
  let existingOrdersStatus = [];
  try {
    const prevRes = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/ordersStatus.json`);
    if (prevRes.ok) {
      const prevData = await prevRes.json();
      if (Array.isArray(prevData)) existingOrdersStatus = prevData;
      else if (prevData && typeof prevData === 'object') existingOrdersStatus = Object.values(prevData).filter(Boolean);
    }
  } catch (_) {}

  const payload = {
    token: acc.token,
    clientId: pt.id,
    clientCode: pt.code || 'CL',
    clientName: pt.name || 'عميل مصنع العاصمة',
    phone: pt.phone || '',
    city: pt.city || '',
    taxCardNumber: pt.taxCardNumber || '',
    discountPct: Number(acc.discountPct || 0),
    active: true,
    factoryName: state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة',
    standardDimensions: state?.factoryInfo?.standardDimensions || '250×125 سم',
    updatedAt: nowIso,
    prices: buildClientPortalPriceListForDiscount(acc.discountPct || 0),
    offers: getActivePortalOffersPublic(),
    ordersStatus: existingOrdersStatus
  };

  const putClient = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!putClient.ok) throw new Error('فشل مزامنة ملف العميل على البوابة: ' + putClient.status);

  // Write SHA-256 auth index entries (phone + PIN and code + PIN)
  for (const hk of newHashKeys) {
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/auth_index/${hk}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: acc.token, clientId: pt.id, updatedAt: nowIso })
    });
  }
  acc.pinHashKeys = newHashKeys;
  acc.lastSyncedAt = nowIso;
  return true;
}

async function syncAllEnabledClientsToPortalCloud(silent = false) {
  const cp = ensureClientPortalConfig();
  const ids = Object.keys(cp.accounts || {}).filter(id => cp.accounts[id] && cp.accounts[id].enabled);
  let synced = 0;
  for (const id of ids) {
    try {
      await syncSingleClientToPortalCloud(id);
      synced++;
    } catch (e) {
      console.warn('Portal sync error for', id, e);
    }
  }
  if (!silent && typeof showToast === 'function') {
    showToast(`✅ تمت مزامنة الأسعار والعروض لعدد (${synced}) حساب عميل مفعّل على البوابة`, 'success');
  }
  return synced;
}

// ----------------------------------------------------------------------------
// 4) POLL INCOMING REGISTRATIONS & INCOMING ORDERS FROM PORTAL
// ----------------------------------------------------------------------------
async function fetchPortalPendingQueues(forceRenderBadge = true) {
  if (!canViewClientPortalOrders()) return { regs: [], orders: [] };
  const cp = ensureClientPortalConfig();
  try {
    const [rRes, oRes] = await Promise.all([
      fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registrations.json`),
      fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/incoming_orders.json`)
    ]);
    const regsRaw = rRes.ok ? await rRes.json() : null;
    const ordsRaw = oRes.ok ? await oRes.json() : null;

    const regsList = regsRaw && typeof regsRaw === 'object'
      ? Object.entries(regsRaw).map(([k, v]) => ({ ...(v || {}), reqId: v?.reqId || k }))
      : [];
    const ordsList = ordsRaw && typeof ordsRaw === 'object'
      ? Object.entries(ordsRaw).map(([k, v]) => ({ ...(v || {}), reqId: v?.reqId || k }))
      : [];

    _portalPendingRegistrations = regsList
      .filter(r => r && r.reqId && (r.status || 'pending') === 'pending' && !cp.processedRegIds[r.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalPendingOrders = ordsList
      .filter(o => o && o.reqId && (o.status || 'pending') === 'pending' && !cp.processedOrderIds[o.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalLastQueueFetchAt = Date.now();

    if (forceRenderBadge) {
      const cnt = getPortalPendingBadgeCount();
      const topBadge = document.getElementById('topbar-portal-badge-cnt');
      const navBadge = document.getElementById('sidebar-portal-badge-cnt');
      if (topBadge) {
        topBadge.textContent = cnt > 0 ? `(${cnt})` : '';
        topBadge.style.display = cnt > 0 ? 'inline' : 'none';
      }
      if (navBadge) {
        navBadge.textContent = String(cnt);
        navBadge.style.display = cnt > 0 ? 'inline-flex' : 'none';
      }
    }
    return { regs: _portalPendingRegistrations, orders: _portalPendingOrders };
  } catch (err) {
    console.warn('fetchPortalPendingQueues error:', err);
    return { regs: _portalPendingRegistrations, orders: _portalPendingOrders };
  }
}

function startClientPortalQueuePolling() {
  if (_portalQueuePollTimer) return;
  _portalQueuePollTimer = setInterval(() => {
    if (typeof currentUser !== 'undefined' && currentUser && canViewClientPortalOrders(currentUser)) {
      fetchPortalPendingQueues(true);
    }
  }, 45000);
  setTimeout(() => {
    if (typeof currentUser !== 'undefined' && currentUser && canViewClientPortalOrders(currentUser)) {
      fetchPortalPendingQueues(true);
    }
  }, 3500);
}

// ----------------------------------------------------------------------------
// 5) ADMIN ACTIONS: ENABLE/EDIT CLIENT ACCOUNT, APPROVE REG, OFFERS, ORDERS
// ----------------------------------------------------------------------------
async function portalAdminSaveClientAccount(clientId, forceEnable = null) {
  if (!canManageClientPortalFull()) {
    alert('⛔ إدارة حسابات بوابة العملاء متاحة للشركاء (م. عبد المنعم وم. وهدان) فقط.');
    return;
  }
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  if (!pt) return;

  const cp = ensureClientPortalConfig();
  const prevAcc = cp.accounts[clientId] || {};
  const oldKeys = Array.isArray(prevAcc.pinHashKeys) ? prevAcc.pinHashKeys.slice() : [];

  const pinEl = document.getElementById(`cpa-pin-${clientId}`);
  const discEl = document.getElementById(`cpa-disc-${clientId}`);
  const rawPin = pinEl ? String(pinEl.value || '').replace(/\D/g, '') : (prevAcc.pin || '');
  const pin = rawPin.length >= 4 ? rawPin.slice(0, 6) : (prevAcc.pin || portalGenerate6DigitPin());
  const discountPct = discEl ? Math.min(50, Math.max(0, Number(discEl.value || 0))) : Number(prevAcc.discountPct || 0);
  const enabled = forceEnable !== null ? Boolean(forceEnable) : (prevAcc.enabled !== undefined ? Boolean(prevAcc.enabled) : true);
  const token = prevAcc.token || portalGenerateSecureToken();
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  cp.accounts[clientId] = {
    enabled,
    token,
    pin,
    pinHashKeys: oldKeys,
    discountPct: +discountPct.toFixed(2),
    activatedAt: prevAcc.activatedAt || (enabled ? nowIso : ''),
    updatedAt: nowIso,
    updatedBy: currentUser?.name || 'الشريك'
  };
  cp.updatedAt = nowIso;

  try {
    if (typeof showToast === 'function') showToast('⏳ جاري مزامنة حساب العميل على بوابة العملاء...', 'info');
    await syncSingleClientToPortalCloud(clientId, oldKeys);
    await saveState(`🌐 ${enabled ? 'تفعيل/تحديث' : 'إيقاف'} حساب بوابة العملاء للعميل (${pt.code} - ${pt.name}) — خصم ${discountPct}%`);
    if (typeof showToast === 'function') {
      showToast(enabled ? `✅ تم تفعيل ومزامنة حساب (${pt.name}) على بوابة العملاء` : `🔒 تم إيقاف حساب (${pt.name}) على البوابة`, 'success');
    }
    renderClientPortalAdminModalBody();
  } catch (err) {
    alert('❌ تعذر المزامنة مع البوابة: ' + (err?.message || err));
  }
}

function portalAdminSendCredentialsWhatsApp(clientId) {
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  const cp = ensureClientPortalConfig();
  const acc = cp.accounts[clientId];
  if (!pt || !acc || !acc.enabled) {
    alert('⚠️ يجب تفعيل حساب العميل أولاً قبل إرسال بيانات الدخول.');
    return;
  }
  const portalUrl = getClientPortalPublicUrl();
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const msgLines = [
    `🏭 *${factoryName}*`,
    `مرحباً بالسادة / *${pt.name}* المحترمين 🌹`,
    `تم تفعيل حسابكم الخاص على *بوابة عملاء مصنع العاصمة* لمتابعة أحدث الأسعار والعروض وإرسال طلبياتكم مباشرة:`,
    ``,
    `🌐 *رابط الدخول:*`,
    portalUrl,
    ``,
    `🔑 *بيانات الدخول الخاصة بكم:*`,
    pt.phone ? `• رقم الموبايل: ${pt.phone}` : '',
    `• كود العميل: *${pt.code || 'CL'}*`,
    `• الرقم السري (PIN): *${acc.pin}*`,
    acc.discountPct > 0 ? `• 🎁 يشمل حسابكم خصم خاص بنسبة *${acc.discountPct}%* مطبّق تلقائياً على الأسعار.` : '',
    ``,
    `💡 يمكنك تثبيت البوابة كتطبيق على موبايلك وتغيير الرقم السري من داخل حسابك في أي وقت.`,
    `مع خالص التحية — إدارة المبيعات`
  ].filter(Boolean).join('\n');

  const phone = typeof formatEgyptianWhatsAppPhone === 'function'
    ? formatEgyptianWhatsAppPhone(pt.phone || '')
    : String(pt.phone || '').replace(/\D/g, '');
  const waUrl = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(msgLines)}`
    : `https://wa.me/?text=${encodeURIComponent(msgLines)}`;
  window.open(waUrl, '_blank');
}

async function portalAdminApproveRegistration(reqId) {
  if (!canManageClientPortalFull()) {
    alert('⛔ اعتماد تسجيل العملاء الجدد متاح للشركاء (م. عبد المنعم وم. وهدان) فقط.');
    return;
  }
  const reg = _portalPendingRegistrations.find(r => r.reqId === reqId);
  if (!reg) return;

  const discEl = document.getElementById(`cpa-reg-disc-${reqId}`);
  const discountPct = discEl ? Math.min(50, Math.max(0, Number(discEl.value || 0))) : 0;
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  // Check if a client with the same phone already exists, or create a brand-new coded client
  const normRegPhone = portalNormalizePhone(reg.phone);
  state.partners = Array.isArray(state.partners) ? state.partners : [];
  let clientObj = normRegPhone
    ? state.partners.find(p => p && p.type !== 'supplier' && portalNormalizePhone(p.phone) === normRegPhone)
    : null;

  const displayName = String(reg.companyName || reg.contactName || 'عميل جديد').trim();
  if (!clientObj) {
    const nextCode = typeof getNextUniquePartnerCode === 'function'
      ? getNextUniquePartnerCode('CL')
      : `CL-${101 + state.partners.length}`;
    clientObj = {
      id: typeof uid === 'function' ? uid('pt') : ('pt-' + Date.now()),
      code: nextCode,
      type: 'client',
      name: displayName,
      contactPerson: String(reg.contactName || displayName).trim(),
      phone: String(reg.phone || '').trim(),
      city: String(reg.city || '').trim(),
      taxCardNumber: String(reg.taxCardNumber || '').trim(),
      openingDebit: 0,
      openingCredit: 0,
      openingPalletsDelivered: 0,
      openingPalletsReceived: 0,
      balance: 0,
      creditLimit: 500000,
      entryDate: typeof todayStr === 'function' ? todayStr() : nowIso.slice(0, 10),
      notes: `تم التسجيل والتكويد عبر بوابة العملاء${reg.notes ? ' — ' + reg.notes : ''}`,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    state.partners.push(clientObj);
  } else {
    if (reg.taxCardNumber && !clientObj.taxCardNumber) clientObj.taxCardNumber = String(reg.taxCardNumber).trim();
    if (reg.city && !clientObj.city) clientObj.city = String(reg.city).trim();
    clientObj.updatedAt = nowIso;
  }

  const cp = ensureClientPortalConfig();
  const prevAcc = cp.accounts[clientObj.id] || {};
  const pin = prevAcc.pin || portalGenerate6DigitPin();
  const token = prevAcc.token || portalGenerateSecureToken();

  cp.accounts[clientObj.id] = {
    enabled: true,
    token,
    pin,
    pinHashKeys: prevAcc.pinHashKeys || [],
    discountPct: +discountPct.toFixed(2),
    activatedAt: nowIso,
    updatedAt: nowIso,
    updatedBy: currentUser?.name || 'الشريك'
  };
  cp.processedRegIds[reqId] = {
    status: 'approved',
    clientId: clientObj.id,
    clientCode: clientObj.code,
    processedAt: nowIso,
    processedBy: currentUser?.name || 'الشريك'
  };
  cp.updatedAt = nowIso;

  try {
    if (typeof showToast === 'function') showToast('⏳ جاري تكويد العميل وتفعيل حسابه وإرسال إشعار الموافقة الفوري...', 'info');
    // 1) Sync activated client node + auth_index to portal cloud
    await syncSingleClientToPortalCloud(clientObj.id, prevAcc.pinHashKeys || []);

    // 2) Write approved status to registration_status/<reqId> -> TRIGGERS LOUD SOUND ALERT ON CLIENT'S WAITING SCREEN!
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registration_status/${reqId}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reqId,
        status: 'approved',
        clientCode: clientObj.code,
        clientName: clientObj.name,
        phone: clientObj.phone,
        pin,
        token,
        approvedBy: currentUser?.name || 'إدارة مصنع العاصمة',
        approvedAt: nowIso
      })
    });

    // 3) Mark original registration record approved
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registrations/${reqId}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved', clientId: clientObj.id, clientCode: clientObj.code, processedAt: nowIso })
    });

    // 4) Persist to factory cloud state
    await saveState(`🌐✅ موافقة وتكويد عميل جديد من بوابة العملاء: [${clientObj.code}] ${clientObj.name} (بطاقة ضريبية: ${clientObj.taxCardNumber || '—'})`);
    _portalPendingRegistrations = _portalPendingRegistrations.filter(r => r.reqId !== reqId);

    if (typeof showToast === 'function') {
      showToast(`✅ تم تكويد (${clientObj.name}) بكود [${clientObj.code}] وإطلاق إشعار صوتي فوري على جهازه!`, 'success');
    }

    if (confirm(`✅ تم اعتماد وتكويد العميل [${clientObj.code}] ${clientObj.name} بنجاح!\n• الرقم السري (PIN): ${pin}\n• انطلق إشعار صوتي فوري عند العميل الآن.\n\nهل تريد أيضاً إرسال بيانات الدخول له عبر واتساب الآن؟`)) {
      portalAdminSendCredentialsWhatsApp(clientObj.id);
    }
    renderClientPortalAdminModalBody();
  } catch (err) {
    alert('❌ حدث خطأ أثناء اعتماد العميل: ' + (err?.message || err));
  }
}

async function portalAdminRejectRegistration(reqId) {
  if (!canManageClientPortalFull()) return;
  const reg = _portalPendingRegistrations.find(r => r.reqId === reqId);
  if (!reg) return;
  const reason = prompt(`❌ اكتب سبب رفض طلب تسجيل (${reg.companyName || reg.contactName}) (اختياري):`, 'نعتذر، يرجى التواصل مع إدارة المبيعات مباشرة');
  if (reason === null) return;

  const cp = ensureClientPortalConfig();
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  cp.processedRegIds[reqId] = { status: 'rejected', reason, processedAt: nowIso, processedBy: currentUser?.name || 'الشريك' };
  cp.updatedAt = nowIso;

  await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registration_status/${reqId}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reqId, status: 'rejected', reason, rejectedAt: nowIso })
  }).catch(() => {});
  await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registrations/${reqId}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'rejected', reason, processedAt: nowIso })
  }).catch(() => {});

  _portalPendingRegistrations = _portalPendingRegistrations.filter(r => r.reqId !== reqId);
  await saveState(`🌐❌ رفض طلب تسجيل عميل عبر البوابة: ${reg.companyName || reg.contactName}`);
  renderClientPortalAdminModalBody();
}

async function portalAdminAddOffer(e) {
  if (e) e.preventDefault();
  if (!canManageClientPortalFull()) {
    alert('⛔ إضافة العروض الخاصة متاحة للشركاء فقط.');
    return;
  }
  const title = String(document.getElementById('cpa-off-title')?.value || '').trim();
  const thkId = document.getElementById('cpa-off-thk')?.value || '';
  const gradeId = document.getElementById('cpa-off-grade')?.value || '';
  const offerPrice = Math.max(0, Number(document.getElementById('cpa-off-price')?.value || 0));
  const validUntil = document.getElementById('cpa-off-valid')?.value || '';
  const notes = String(document.getElementById('cpa-off-notes')?.value || '').trim();

  if (!thkId || !gradeId || offerPrice <= 0) {
    alert('⚠️ يرجى اختيار التخانة والجودة وإدخال سعر العرض أكبر من صفر.');
    return;
  }
  const thk = (state?.catalog?.thicknesses || []).find(t => t && t.id === thkId);
  const grd = (state?.catalog?.grades || []).find(g => g && g.id === gradeId);
  if (!thk || !grd) return;

  const basePrice = typeof getCellUnitPrice === 'function' ? Number(getCellUnitPrice(thk.id, grd.id, thk.mm, thk.direction) || 0) : 0;
  const discountPct = basePrice > offerPrice ? +(((basePrice - offerPrice) / basePrice) * 100).toFixed(1) : 0;
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  const cp = ensureClientPortalConfig();
  cp.offers.unshift({
    id: 'poff-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    title: title || `عرض خاص: ${thk.mm} مم (${thk.direction === 'sada' ? 'سدا' : 'قص'}) — ${grd.code}`,
    thkId: thk.id,
    mm: Number(thk.mm),
    direction: thk.direction || 'qas',
    dirAr: thk.direction === 'sada' ? 'سدا' : 'قص',
    gradeId: grd.id,
    gradeCode: grd.code || grd.name,
    basePrice,
    offerPrice: +offerPrice.toFixed(2),
    discountPct,
    validUntil,
    notes,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: currentUser?.name || 'الشريك'
  });
  cp.updatedAt = nowIso;

  await saveState(`🔥 إضافة عرض خاص جديد على بوابة العملاء: ${thk.mm} مم ${grd.code} بسعر ${offerPrice} ج.م`);
  await syncAllEnabledClientsToPortalCloud(true);
  if (typeof showToast === 'function') showToast('✅ تم نشر العرض الخاص ومزامنته لجميع العملاء المفعّلين فوراً!', 'success');
  renderClientPortalAdminModalBody();
}

async function portalAdminToggleOrDeleteOffer(offerId, isDelete = false) {
  if (!canManageClientPortalFull()) return;
  const cp = ensureClientPortalConfig();
  if (isDelete) {
    if (!confirm('🗑️ هل تريد حذف هذا العرض من بوابة العملاء نهائياً؟')) return;
    cp.offers = cp.offers.filter(o => o && o.id !== offerId);
  } else {
    const o = cp.offers.find(x => x && x.id === offerId);
    if (o) {
      o.active = !(o.active !== false);
      o.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
    }
  }
  cp.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  await saveState(`🔥 ${isDelete ? 'حذف' : 'تحديث حالة'} عرض خاص على بوابة العملاء`);
  await syncAllEnabledClientsToPortalCloud(true);
  renderClientPortalAdminModalBody();
}

async function portalAdminConvertOrderToPrep(reqId) {
  if (!canViewClientPortalOrders()) {
    alert('⛔ اعتماد وتحويل طلبات البوابة متاح للشركاء والمحاسب فقط.');
    return;
  }
  const req = _portalPendingOrders.find(o => o.reqId === reqId);
  if (!req) return;

  const clientObj = (state?.partners || []).find(p => p && p.id === req.clientId);
  if (!clientObj) {
    alert('⚠️ تعذر العثور على ملف العميل في النظام.');
    return;
  }

  const reqItems = Array.isArray(req.items) ? req.items : [];
  if (reqItems.length === 0) {
    alert('⚠️ لا توجد أصناف في هذا الطلب.');
    return;
  }

  // Read any inline price/qty adjustments made by Partner/Accountant before converting
  const builtItems = [];
  let subtotalAmount = 0;
  let totalSheetsCount = 0;
  let totalVolumeM3 = 0;
  let totalAreaM2 = 0;

  for (let idx = 0; idx < reqItems.length; idx++) {
    const it = reqItems[idx];
    const qtyEl = document.getElementById(`cpa-ord-qty-${reqId}-${idx}`);
    const prcEl = document.getElementById(`cpa-ord-prc-${reqId}-${idx}`);
    const qty = Math.max(0, Math.round(Number(qtyEl ? qtyEl.value : it.sheetsCount || 0)));
    const unitPrice = Math.max(0, Number(prcEl ? prcEl.value : it.unitPrice || 0));
    if (qty <= 0) continue;

    const lenCm = Number(it.lengthCm || 250);
    const widCm = Number(it.widthCm || 125);
    const mm = Number(it.mm || it.thicknessMm || 1.5);
    const areaM2 = +((lenCm / 100) * (widCm / 100) * qty).toFixed(4);
    const volumeM3 = +((lenCm / 100) * (widCm / 100) * (mm / 1000) * qty).toFixed(4);
    const totalItemAmount = +(qty * unitPrice).toFixed(2);

    subtotalAmount = +(subtotalAmount + totalItemAmount).toFixed(2);
    totalSheetsCount += qty;
    totalVolumeM3 = +(totalVolumeM3 + volumeM3).toFixed(4);
    totalAreaM2 = +(totalAreaM2 + areaM2).toFixed(4);

    builtItems.push({
      id: typeof uid === 'function' ? uid('itm') : ('itm-' + Date.now() + '-' + idx),
      woodTypeId: 'wt-general',
      woodTypeName: `قشرة خشبية (${lenCm}×${widCm})`,
      itemDescription: it.offerTitle ? `قشرة حور بلجيكي (${it.offerTitle})` : 'قشرة حور بلجيكي',
      lengthCm: lenCm,
      widthCm: widCm,
      customThkMode: false,
      thicknessId: it.thkId || `th-${mm}-${it.direction || 'qas'}`,
      thicknessMm: mm,
      direction: it.direction || 'qas',
      directionLabel: it.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص',
      gradeId: it.gradeId || '',
      gradeCode: it.gradeCode || '',
      gradeName: `جودة (${it.gradeCode || ''})`,
      sheetsCount: qty,
      unitPrice,
      areaM2,
      volumeM3,
      totalItemAmount
    });
  }

  if (builtItems.length === 0 || totalSheetsCount <= 0) {
    alert('⚠️ يجب أن يحتوي الطلب على كمية أكبر من صفر للتحويل إلى أمر تجهيز.');
    return;
  }

  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const today = typeof todayStr === 'function' ? todayStr() : nowIso.slice(0, 10);
  const createdByExec = canManageClientPortalFull();

  // Generate next unique order number (ORD-2026-xxx)
  const yr = today.slice(0, 4);
  const maxOrdSeq = (state?.productionOrders || []).reduce((mx, o) => {
    const m = String(o?.orderNumber || '').match(/(\d+)$/);
    return Math.max(mx, m ? Number(m[1]) : 0);
  }, 100);
  const nextOrderNo = `ORD-${yr}-${String(maxOrdSeq + 1).padStart(3, '0')}`;

  const prevDebt = typeof computeClientLivePreviousBalance === 'function'
    ? Number(computeClientLivePreviousBalance(clientObj) || 0)
    : 0;
  const totalRequiredAmount = +(subtotalAmount + prevDebt).toFixed(2);
  const words = typeof numberToArabicWords === 'function' ? numberToArabicWords(totalRequiredAmount) : '';

  const newOrder = {
    id: typeof uid === 'function' ? uid('ord') : ('ord-' + Date.now()),
    orderNumber: nextOrderNo,
    date: today,
    createdAt: today,
    updatedAt: nowIso,
    clientId: clientObj.id,
    clientCode: clientObj.code || 'CL',
    clientName: clientObj.name,
    clientPhone: clientObj.phone || '',
    items: builtItems,
    totalSheetsCount,
    totalVolumeM3,
    totalAreaM2,
    subtotalAmount,
    discountType: 'amount',
    discountValue: 0,
    discountPercent: 0,
    discountAmount: 0,
    deliveryMode: req.deliveryMode || 'ex_factory',
    deliveryCost: 0,
    deliveryPlace: 'بالمصنع ك 44 بطريق بلبيس القاهرة الصحراوي',
    netTotalAmount: subtotalAmount,
    oldVeneerDebt: prevDebt,
    previousDebtAmount: prevDebt,
    previousDebtLabel: prevDebt > 0 ? 'قيمة مديونية سابقة على العميل' : (prevDebt < 0 ? 'رصيد دائن سابق لصالح العميل' : 'لا توجد مديونية سابقة'),
    oldPalletsCount: 0,
    oldPalletsDepositAmount: 0,
    returnedPalletsCount: 0,
    returnedPalletsDeduction: 0,
    returnedPalletsLabel: '',
    totalRequiredAmount,
    totalRequiredInWords: words,
    bankAccountsText: typeof getDefaultBankAccountsText === 'function' ? getDefaultBankAccountsText() : '',
    notes: `🌐 طلب وارد من بوابة العملاء (${req.reqId})${req.notes ? ' — ملاحظة العميل: ' + req.notes : ''}`,
    requestedBy: `${currentUser?.name || 'الإدارة'} (عن طلب بوابة العميل)`,
    requestedByRole: currentUser?.roleKey || 'projects_manager',
    executiveApprovedBy: createdByExec ? (currentUser?.name || 'الشريك') : '',
    executiveApprovedAt: createdByExec ? nowIso : '',
    warehousePrepApprovedBy: '',
    warehousePrepApprovedAt: '',
    accountantReleaseBy: '',
    accountantReleaseAt: '',
    stage: createdByExec ? 'pending_warehouse_prep' : 'pending_executive',
    status: 'in_progress',
    stockDeducted: false,
    skipWarehouseDeduction: false,
    isOldExecutedOrder: false,
    portalRequestId: reqId
  };

  state.productionOrders = Array.isArray(state.productionOrders) ? state.productionOrders : [];
  state.productionOrders.unshift(newOrder);

  const cp = ensureClientPortalConfig();
  cp.processedOrderIds[reqId] = {
    status: 'approved_to_prep',
    convertedOrderId: newOrder.id,
    convertedOrderNumber: nextOrderNo,
    processedAt: nowIso,
    processedBy: currentUser?.name || 'الإدارة'
  };
  cp.updatedAt = nowIso;

  try {
    // Update incoming order record in portal cloud
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/incoming_orders/${reqId}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'approved_to_prep',
        convertedOrderNumber: nextOrderNo,
        approvedBy: currentUser?.name || 'الإدارة',
        processedAt: nowIso
      })
    }).catch(() => {});

    // Update this client's personal ordersStatus inside their isolated portal node!
    const acc = cp.accounts[clientObj.id];
    if (acc && acc.token) {
      let ordList = [];
      try {
        const resPrev = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/ordersStatus.json`);
        if (resPrev.ok) {
          const d = await resPrev.json();
          if (Array.isArray(d)) ordList = d;
          else if (d && typeof d === 'object') ordList = Object.values(d).filter(Boolean);
        }
      } catch (_) {}
      const idxExist = ordList.findIndex(x => x && x.reqId === reqId);
      const updatedSummary = {
        reqId,
        date: today,
        status: 'approved_to_prep',
        statusLabel: createdByExec ? `✅ معتمدة وجاري التجهيز (${nextOrderNo})` : `⏳ قيد الاعتماد النهائي (${nextOrderNo})`,
        orderNumber: nextOrderNo,
        totalSheets: totalSheetsCount,
        totalAmount: subtotalAmount,
        itemsCount: builtItems.length,
        updatedAt: nowIso
      };
      if (idxExist >= 0) ordList[idxExist] = { ...ordList[idxExist], ...updatedSummary };
      else ordList.unshift(updatedSummary);
      await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/ordersStatus.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ordList.slice(0, 40))
      }).catch(() => {});
    }

    _portalPendingOrders = _portalPendingOrders.filter(o => o.reqId !== reqId);
    await saveState(`🌐📦 اعتماد وتحويل طلب بوابة العميل (${clientObj.name}) إلى أمر تجهيز رقم (${nextOrderNo}) — ${totalSheetsCount} قطعة بإجمالي ${fmtMoney(subtotalAmount)}`);
    if (typeof showToast === 'function') {
      showToast(`✅ تم تحويل طلب (${clientObj.name}) إلى أمر تجهيز طلبية رقم (${nextOrderNo}) بنجاح!`, 'success');
    }
    renderClientPortalAdminModalBody();
  } catch (err) {
    alert('❌ خطأ أثناء تحويل الطلب: ' + (err?.message || err));
  }
}

async function portalAdminRejectIncomingOrder(reqId) {
  if (!canViewClientPortalOrders()) return;
  const req = _portalPendingOrders.find(o => o.reqId === reqId);
  if (!req) return;
  const reason = prompt(`❌ اكتب سبب رفض/إلغاء طلب العميل (${req.clientName}) (اختياري):`, 'يرجى التواصل مع إدارة المبيعات لتأكيد الكمية والأسعار');
  if (reason === null) return;

  const cp = ensureClientPortalConfig();
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  cp.processedOrderIds[reqId] = { status: 'rejected', reason, processedAt: nowIso, processedBy: currentUser?.name || '' };
  cp.updatedAt = nowIso;

  await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/incoming_orders/${reqId}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'rejected', reason, processedAt: nowIso })
  }).catch(() => {});

  const acc = cp.accounts[req.clientId];
  if (acc && acc.token) {
    let ordList = [];
    try {
      const resPrev = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/ordersStatus.json`);
      if (resPrev.ok) {
        const d = await resPrev.json();
        if (Array.isArray(d)) ordList = d;
        else if (d && typeof d === 'object') ordList = Object.values(d).filter(Boolean);
      }
    } catch (_) {}
    const idxExist = ordList.findIndex(x => x && x.reqId === reqId);
    const upd = { reqId, status: 'rejected', statusLabel: `❌ مرفوض${reason ? ' — ' + reason : ''}`, updatedAt: nowIso };
    if (idxExist >= 0) ordList[idxExist] = { ...ordList[idxExist], ...upd };
    else ordList.unshift(upd);
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/ordersStatus.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ordList.slice(0, 40))
    }).catch(() => {});
  }

  _portalPendingOrders = _portalPendingOrders.filter(o => o.reqId !== reqId);
  await saveState(`🌐❌ رفض طلب بوابة العميل (${req.clientName})`);
  renderClientPortalAdminModalBody();
}

function portalAdminCopyLink() {
  const url = getClientPortalPublicUrl();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => {
      if (typeof showToast === 'function') showToast('✅ تم نسخ رابط بوابة العملاء: ' + url, 'success');
    }).catch(() => prompt('انسخ رابط بوابة العملاء:', url));
  } else {
    prompt('انسخ رابط بوابة العملاء:', url);
  }
}

// ----------------------------------------------------------------------------
// 6) ADMIN MODAL UI (4 TABS: ACCOUNTS / REGISTRATIONS / OFFERS / INCOMING ORDERS)
// ----------------------------------------------------------------------------
function openClientPortalAdminModal(initialTab = '') {
  if (!canViewClientPortalOrders()) {
    alert('⛔ إدارة بوابة العملاء متاحة للشركاء (م. عبد المنعم وم. وهدان) والمحاسب (للطلبات الواردة) فقط.');
    return;
  }
  const isPartner = canManageClientPortalFull();
  if (!isPartner) {
    _portalAdminActiveTab = 'orders';
  } else if (initialTab) {
    _portalAdminActiveTab = initialTab;
  } else if (_portalPendingOrders.length > 0) {
    _portalAdminActiveTab = 'orders';
  } else if (_portalPendingRegistrations.length > 0) {
    _portalAdminActiveTab = 'registrations';
  }

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div id="client-portal-admin-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1100px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #0f766e;padding-bottom:10px;margin-bottom:10px;">
          <div>
            <div class="card-title" style="color:#0f766e;font-size:1.14rem;">
              🌐 إدارة بوابة عملاء مصنع العاصمة (B2B Portal — معزولة أمنياً)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              تفعيل حسابات العملاء، تحديد خصم لكل عميل، اعتماد التكويد الجديد (مع البطاقة الضريبية)، نشر العروض، وتحويل طلبات العملاء لأوامر تجهيز
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#0284c7;color:#0369a1;font-weight:900;" onclick="portalAdminCopyLink()">🔗 نسخ رابط البوابة</button>
            <a href="./portal.html" target="_blank" class="btn btn-sm" style="background:#0f766e;color:#fff;font-weight:900;text-decoration:none;">📱 فتح البوابة للمعاينة</a>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>

        <div id="cpa-modal-body">
          <div style="text-align:center;padding:24px;font-weight:800;color:#0f766e;">⏳ جاري تحديث طلبات البوابة من السحابة...</div>
        </div>
      </div>
    </div>
  `;

  fetchPortalPendingQueues(true).finally(() => {
    renderClientPortalAdminModalBody();
  });
}

function renderClientPortalAdminModalBody() {
  const body = document.getElementById('cpa-modal-body');
  if (!body) return;

  const isPartner = canManageClientPortalFull();
  const cp = ensureClientPortalConfig();
  const clients = (Array.isArray(state?.partners) ? state.partners : [])
    .filter(p => p && p.type !== 'supplier')
    .slice()
    .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));
  const enabledCnt = clients.filter(c => cp.accounts[c.id]?.enabled).length;
  const activeOffersCnt = (cp.offers || []).filter(o => o && o.active !== false).length;

  const tabsHtml = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;align-items:center;justify-content:space-between;">
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${isPartner ? `
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'accounts' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="_portalAdminActiveTab='accounts';renderClientPortalAdminModalBody();">
            👥 حسابات العملاء (${enabledCnt}/${clients.length} مفعّل)
          </button>
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'registrations' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingRegistrations.length > 0 ? 'border-color:#dc2626;color:' + (_portalAdminActiveTab === 'registrations' ? '#fff' : '#dc2626') + ';' : ''}" onclick="_portalAdminActiveTab='registrations';renderClientPortalAdminModalBody();">
            🆕 طلبات تسجيل جدد (${_portalPendingRegistrations.length})
          </button>
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'offers' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="_portalAdminActiveTab='offers';renderClientPortalAdminModalBody();">
            🔥 العروض الخاصة (${activeOffersCnt})
          </button>
        ` : ''}
        <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'orders' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingOrders.length > 0 ? 'border-color:#d97706;color:' + (_portalAdminActiveTab === 'orders' ? '#fff' : '#b45309') + ';' : ''}" onclick="_portalAdminActiveTab='orders';renderClientPortalAdminModalBody();">
          📦 طلبات الطلبيات الواردة (${_portalPendingOrders.length})
        </button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="fetchPortalPendingQueues(true).then(renderClientPortalAdminModalBody)">🔄 تحديث الطلبات</button>
        ${isPartner ? `
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#047857,#0f766e);color:#fff;font-weight:900;" onclick="syncAllEnabledClientsToPortalCloud(false)">
            ☁️ مزامنة الأسعار والعروض الآن
          </button>
        ` : ''}
      </div>
    </div>
  `;

  let contentHtml = '';

  // TAB 1: CLIENT ACCOUNTS
  if (_portalAdminActiveTab === 'accounts' && isPartner) {
    const q = String(_portalAdminClientSearch || '').trim().toLowerCase();
    const filtered = q
      ? clients.filter(c => `${c.code || ''} ${c.name || ''} ${c.phone || ''} ${c.taxCardNumber || ''}`.toLowerCase().includes(q))
      : clients;

    contentHtml = `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap;">
        <input type="text" class="form-control" style="max-width:340px;font-weight:800;" placeholder="🔍 ابحث باسم العميل أو الكود أو الموبايل..." value="${String(_portalAdminClientSearch || '').replace(/"/g, '&quot;')}" oninput="_portalAdminClientSearch=this.value;renderClientPortalAdminModalBody();" />
        <small style="color:var(--text-muted);font-weight:800;">💡 فعّل حساب أي عميل، حدّد نسبة الخصم الخاصة به، واضغط «واتساب» لإرسال الرابط والكود والرقم السري.</small>
      </div>
      <div class="table-responsive" style="max-height:54vh;overflow-y:auto;border:1.5px solid var(--border-color);border-radius:10px;">
        <table style="font-size:0.82rem;margin:0;" data-no-auto-total="1">
          <thead>
            <tr>
              <th>الكود</th>
              <th>العميل / الموبايل</th>
              <th>البطاقة الضريبية</th>
              <th>الحالة</th>
              <th style="width:110px;">الرقم السري (PIN)</th>
              <th style="width:90px;">خصم خاص %</th>
              <th style="width:245px;">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(c => {
              const acc = cp.accounts[c.id] || {};
              const isEn = Boolean(acc.enabled);
              const pinVal = acc.pin || '';
              const discVal = Number(acc.discountPct || 0);
              return `
                <tr style="${isEn ? 'background:rgba(16,185,129,0.06);' : ''}">
                  <td><strong>${c.code || 'CL'}</strong></td>
                  <td style="text-align:right;">
                    <strong>${c.name}</strong>
                    <div style="font-size:0.74rem;color:var(--text-muted);" dir="ltr">${c.phone || 'بدون رقم موبايل'}</div>
                  </td>
                  <td dir="ltr" style="font-size:0.76rem;font-weight:800;">${c.taxCardNumber || '—'}</td>
                  <td>${isEn ? '<span class="badge badge-success">مفعّل ✅</span>' : '<span class="badge badge-warning">غير مفعّل</span>'}</td>
                  <td>
                    <input id="cpa-pin-${c.id}" type="text" dir="ltr" maxlength="6" class="form-control" style="padding:3px 6px;text-align:center;font-weight:900;font-size:0.82rem;" placeholder="تلقائي 6 أرقام" value="${pinVal}" />
                  </td>
                  <td>
                    <input id="cpa-disc-${c.id}" type="number" step="0.5" min="0" max="50" class="form-control" style="padding:3px 6px;text-align:center;font-weight:900;font-size:0.82rem;border-color:#d97706;" value="${discVal}" />
                  </td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center;">
                      <button type="button" class="btn btn-sm" style="background:${isEn ? '#0284c7' : '#16a34a'};color:#fff;font-weight:900;padding:3px 8px;" onclick="portalAdminSaveClientAccount('${c.id}', true)">
                        ${isEn ? '💾 تحديث' : '✅ تفعيل'}
                      </button>
                      ${isEn ? `
                        <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;padding:3px 8px;" onclick="portalAdminSendCredentialsWhatsApp('${c.id}')" title="إرسال رابط الدخول والرقم السري عبر واتساب">
                          💬 واتساب
                        </button>
                        <button type="button" class="btn btn-sm btn-outline" style="border-color:#dc2626;color:#dc2626;font-weight:800;padding:3px 7px;" onclick="portalAdminSaveClientAccount('${c.id}', false)" title="إيقاف الحساب">
                          🔒
                        </button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // TAB 2: PENDING NEW CLIENT REGISTRATIONS (WITH TAX CARD NUMBER!)
  else if (_portalAdminActiveTab === 'registrations' && isPartner) {
    contentHtml = _portalPendingRegistrations.length === 0
      ? `<div style="text-align:center;padding:30px;background:var(--bg-elevated);border-radius:10px;font-weight:800;color:var(--text-muted);">✅ لا توجد طلبات تسجيل عملاء جدد بانتظار المراجعة حالياً.</div>`
      : `
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${_portalPendingRegistrations.map(reg => `
            <div style="background:rgba(2,132,199,0.06);border:2px solid #0284c7;border-radius:12px;padding:12px 14px;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;">
                <div>
                  <div style="font-size:1rem;font-weight:900;color:#0369a1;">🏭 ${reg.companyName || reg.contactName || 'عميل جديد'}</div>
                  <div style="font-size:0.84rem;font-weight:800;margin-top:4px;">
                    👤 المسؤول: <strong>${reg.contactName || '—'}</strong> | 📱 الموبايل: <strong dir="ltr">${reg.phone || '—'}</strong> | 📍 المحافظة: <strong>${reg.city || '—'}</strong>
                  </div>
                  <div style="font-size:0.84rem;font-weight:900;color:#0f766e;margin-top:3px;">
                    🧾 رقم البطاقة الضريبية: <span dir="ltr" style="background:#ccfbf1;padding:1px 8px;border-radius:6px;">${reg.taxCardNumber || 'غير مدخل'}</span>
                  </div>
                  ${reg.notes ? `<div style="font-size:0.8rem;color:var(--text-muted);margin-top:3px;">📝 ملاحظات: ${reg.notes}</div>` : ''}
                  <small style="color:var(--text-muted);">🕒 وقت الطلب: ${String(reg.createdAt || '').replace('T', ' ').slice(0, 16)}</small>
                </div>
                <div style="display:flex;flex-direction:column;gap:6px;min-width:220px;">
                  <label style="font-size:0.76rem;font-weight:900;color:#b45309;margin:0;">خصم خاص مبدئي للعميل (%):</label>
                  <input id="cpa-reg-disc-${reg.reqId}" type="number" step="0.5" min="0" max="50" value="0" class="form-control" style="font-weight:900;text-align:center;" />
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-success" style="flex:1;font-weight:900;" onclick="portalAdminApproveRegistration('${reg.reqId}')">✅ موافقة وتكويد + إشعار صوتي</button>
                    <button type="button" class="btn btn-danger" style="font-weight:900;" onclick="portalAdminRejectRegistration('${reg.reqId}')">❌ رفض</button>
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
  }

  // TAB 3: SPECIAL OFFERS MANAGER
  else if (_portalAdminActiveTab === 'offers' && isPartner) {
    const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
    const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
    const defaultValid = (() => {
      const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10);
    })();
    contentHtml = `
      <form onsubmit="portalAdminAddOffer(event)" style="background:rgba(245,158,11,0.08);border:2px solid #d97706;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
        <div style="font-weight:900;color:#92400e;margin-bottom:8px;">🔥 إضافة عرض خاص جديد (يظهر فوراً لكل العملاء المفعّلين على البوابة)</div>
        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">التخانة والاتجاه</label>
            <select id="cpa-off-thk" class="form-control" style="font-weight:800;" onchange="const t=this.value,g=document.getElementById('cpa-off-grade')?.value;if(typeof getCellUnitPrice==='function'){const p=getCellUnitPrice(t,g);const el=document.getElementById('cpa-off-base-hint');if(el)el.textContent='سعر الجدول: '+p+' ج.م';}">
              ${thks.map(t => `<option value="${t.id}">${t.mm} مم (${t.direction === 'sada' ? 'سدا' : 'قص'})</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">الجودة</label>
            <select id="cpa-off-grade" class="form-control" style="font-weight:800;" onchange="const g=this.value,t=document.getElementById('cpa-off-thk')?.value;if(typeof getCellUnitPrice==='function'){const p=getCellUnitPrice(t,g);const el=document.getElementById('cpa-off-base-hint');if(el)el.textContent='سعر الجدول: '+p+' ج.م';}">
              ${grades.map(g => `<option value="${g.id}">${g.code || g.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:900;color:#047857;">سعر العرض للقطعة (ج.م)</label>
            <input id="cpa-off-price" type="number" step="0.5" min="1" class="form-control" style="font-weight:900;border-color:#059669;" placeholder="مثال: 95" required />
            <small id="cpa-off-base-hint" style="font-size:0.7rem;color:#92400e;font-weight:800;"></small>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">ساري حتى تاريخ</label>
            <input id="cpa-off-valid" type="date" class="form-control" value="${defaultValid}" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">عنوان العرض (اختياري)</label>
            <input id="cpa-off-title" type="text" class="form-control" placeholder="مثال: عرض الأسبوع للكاش" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">ملاحظة / شرط (اختياري)</label>
            <input id="cpa-off-notes" type="text" class="form-control" placeholder="ساري في حالة الكاش فقط" />
          </div>
        </div>
        <div style="margin-top:8px;text-align:left;">
          <button type="submit" class="btn" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;font-weight:900;">🔥 نشر العرض على البوابة الآن</button>
        </div>
      </form>

      ${(cp.offers || []).length === 0
        ? `<div style="text-align:center;padding:20px;color:var(--text-muted);font-weight:800;">لا توجد عروض منشورة حالياً.</div>`
        : `
          <div class="table-responsive">
            <table style="font-size:0.83rem;" data-no-auto-total="1">
              <thead><tr><th>العنوان</th><th>الصنف</th><th>الأساسي</th><th>سعر العرض</th><th>ساري حتى</th><th>الحالة</th><th>إجراء</th></tr></thead>
              <tbody>
                ${cp.offers.map(o => `
                  <tr style="${o.active === false ? 'opacity:0.5;' : ''}">
                    <td><strong>${o.title}</strong>${o.notes ? `<div style="font-size:0.73rem;color:var(--text-muted);">${o.notes}</div>` : ''}</td>
                    <td><strong>${o.mm} مم (${o.dirAr}) — ${o.gradeCode}</strong></td>
                    <td>${o.basePrice > 0 ? fmtMoney(o.basePrice) : '—'}</td>
                    <td style="font-weight:900;color:#047857;">${fmtMoney(o.offerPrice)}${o.discountPct > 0 ? ` <small>(-${o.discountPct}%)</small>` : ''}</td>
                    <td>${o.validUntil || 'مفتوح'}</td>
                    <td>${o.active !== false ? '<span class="badge badge-success">ساري ✅</span>' : '<span class="badge badge-warning">متوقف</span>'}</td>
                    <td>
                      <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminToggleOrDeleteOffer('${o.id}', false)">${o.active !== false ? '⏸️ إيقاف' : '▶️ تفعيل'}</button>
                      <button type="button" class="btn btn-sm btn-danger" onclick="portalAdminToggleOrDeleteOffer('${o.id}', true)">🗑️</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
    `;
  }

  // TAB 4: INCOMING PORTAL ORDERS (PARTNERS + ACCOUNTANT!)
  else {
    contentHtml = _portalPendingOrders.length === 0
      ? `<div style="text-align:center;padding:30px;background:var(--bg-elevated);border-radius:10px;font-weight:800;color:var(--text-muted);">✅ لا توجد طلبيات جديدة واردة من بوابة العملاء حالياً.</div>`
      : `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${_portalPendingOrders.map(ord => {
            const items = Array.isArray(ord.items) ? ord.items : [];
            const totEst = items.reduce((s, it) => s + Number(it.sheetsCount || 0) * Number(it.unitPrice || 0), 0);
            return `
              <div style="background:rgba(16,185,129,0.06);border:2px solid #059669;border-radius:12px;padding:12px 14px;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                  <div>
                    <strong style="font-size:1rem;color:#047857;">📦 طلب وارد من العميل: [${ord.clientCode || 'CL'}] ${ord.clientName || '—'}</strong>
                    <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;">🕒 ${String(ord.createdAt || '').replace('T', ' ').slice(0, 16)} | 📱 ${ord.clientPhone || '—'} | تقديري: <strong>${fmtMoney(totEst)}</strong></div>
                    ${ord.notes ? `<div style="font-size:0.8rem;color:#92400e;font-weight:800;margin-top:2px;">📝 ملاحظة العميل: ${ord.notes}</div>` : ''}
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-success" style="font-weight:900;" onclick="portalAdminConvertOrderToPrep('${ord.reqId}')">
                      ✅ اعتماد وتحويل لأمر تجهيز طلبية
                    </button>
                    <button type="button" class="btn btn-danger" style="font-weight:900;" onclick="portalAdminRejectIncomingOrder('${ord.reqId}')">
                      ❌ رفض
                    </button>
                  </div>
                </div>
                <div class="table-responsive">
                  <table style="font-size:0.82rem;margin:0;background:var(--bg-surface);" data-no-auto-total="1">
                    <thead><tr><th>#</th><th>التخانة والاتجاه</th><th>الجودة</th><th>المقاس</th><th style="width:95px;">الكمية (قابل للتعديل)</th><th style="width:105px;">سعر القطعة (قابل للتعديل)</th><th>الإجمالي</th></tr></thead>
                    <tbody>
                      ${items.map((it, idx) => `
                        <tr>
                          <td>${idx + 1}</td>
                          <td><strong>${it.mm} مم (${it.dirAr || (it.direction === 'sada' ? 'سدا' : 'قص')})</strong></td>
                          <td><span class="badge badge-info">${it.gradeCode}</span></td>
                          <td>${it.widthCm || 125}×${it.lengthCm || 250} سم</td>
                          <td><input id="cpa-ord-qty-${ord.reqId}-${idx}" type="number" min="0" class="form-control" style="padding:2px 6px;font-weight:900;text-align:center;" value="${it.sheetsCount || 0}" /></td>
                          <td><input id="cpa-ord-prc-${ord.reqId}-${idx}" type="number" step="0.5" min="0" class="form-control" style="padding:2px 6px;font-weight:900;text-align:center;" value="${it.unitPrice || 0}" /></td>
                          <td><strong>${fmtMoney(Number(it.sheetsCount || 0) * Number(it.unitPrice || 0))}</strong></td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
  }

  body.innerHTML = tabsHtml + contentHtml;
}

// Start background queue polling for Partners & Accountant when loaded in browser
if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    setTimeout(startClientPortalQueuePolling, 2500);
  });
}
