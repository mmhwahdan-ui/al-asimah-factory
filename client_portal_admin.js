// ============================================================================
// CLIENT PORTAL ADMIN ENGINE — إدارة بوابة عملاء مصنع العاصمة (Phase 1 + 2 — v252)
// - Permissions:
//     * Partners (م. عبد المنعم وم. وهدان): FULL management (Client accounts,
//       custom % discount per client, 6-digit PINs, approve/code new registrations
//       with taxCardNumber, manage Special Offers, approve/convert incoming orders,
//       approve/reject Bank Transfer receipts, handle Pallet Return notices)
//     * Accounts Manager (مدير الحسابات) & Accountant (المحاسب):
//       Incoming Orders + Bank Transfer receipt approvals + Pallet Return notices
//     * Warehouse Keeper & Admin Manager: Pallet Return notices (إرجاع البالتات)
// - Security Isolation:
//     * Syncs ONLY isolated, public-safe per-client data to Firebase namespace:
//       https://elite-grand-8a6c3-default-rtdb.firebaseio.com/client_portal_v1
//     * Portal app (portal.html) NEVER reads or knows about al_asimah_factory_clean.json
//     * Login lookup uses SHA-256(normalizedLogin + '|' + pin) -> { token }
// ============================================================================

const CLIENT_PORTAL_FIREBASE_BASE = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/client_portal_v1';

let _portalAdminActiveTab = 'accounts'; // 'accounts' | 'registrations' | 'offers' | 'orders' | 'transfers' | 'pallet_returns'
let _portalAdminClientSearch = '';
let _portalAdminStatusFilter = 'all'; // 'all' | 'online' | 'today' | 'enabled' | 'never_logged'
let _portalClientActivityMap = {};    // { [clientId]: { lastSeenAt, lastSeenMs, loginCount, lastTab, lastTabLabel, device } }
let _portalClientPushSubsCountMap = {}; // { [clientId]: number }
let _portalDraftOfferPricingMode = 'unified_unit'; // 'unified_unit' | 'bundle_total' | 'per_item'
let _portalDraftOfferItems = [];       // [{ thkId, gradeId, sheetsCount, customPrice }]
let _portalPendingRegistrations = [];
let _portalPendingOrders = [];
let _portalPendingTransfers = [];
let _portalPendingPalletReturns = [];
let _portalLastQueueFetchAt = 0;
let _portalQueuePollTimer = null;
let _portalAutoSyncTimer = null;
let _portalLastAutoSyncAt = 0;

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

function canReviewClientPortalBankTransfers(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  if (!user) return false;
  if (canManageClientPortalFull(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function canViewClientPortalOrders(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  if (!user) return false;
  if (canManageClientPortalFull(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function canViewClientPortalPalletNotices(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  if (!user) return false;
  if (canViewClientPortalOrders(user)) return true;
  if (typeof isWarehouseKeeperOnly === 'function' && isWarehouseKeeperOnly(user)) return true;
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return true;
  return false;
}

function canAccessClientPortalAdminAny(user = (typeof currentUser !== 'undefined' ? currentUser : null)) {
  return Boolean(
    canManageClientPortalFull(user) ||
    canViewClientPortalOrders(user) ||
    canReviewClientPortalBankTransfers(user) ||
    canViewClientPortalPalletNotices(user)
  );
}

function ensureClientPortalConfig() {
  if (!state) return { accounts: {}, offers: [], processedRegIds: {}, processedOrderIds: {}, processedTransferIds: {}, processedPalletReturnIds: {} };
  state.factoryInfo = state.factoryInfo || {};
  if (!state.factoryInfo.clientPortal || typeof state.factoryInfo.clientPortal !== 'object') {
    state.factoryInfo.clientPortal = {
      accounts: {},
      offers: [],
      processedRegIds: {},
      processedOrderIds: {},
      processedTransferIds: {},
      processedPalletReturnIds: {},
      updatedAt: ''
    };
  }
  const cp = state.factoryInfo.clientPortal;
  if (!cp.accounts || typeof cp.accounts !== 'object') cp.accounts = {};
  if (!Array.isArray(cp.offers)) cp.offers = [];
  if (!cp.processedRegIds || typeof cp.processedRegIds !== 'object') cp.processedRegIds = {};
  if (!cp.processedOrderIds || typeof cp.processedOrderIds !== 'object') cp.processedOrderIds = {};
  if (!cp.processedTransferIds || typeof cp.processedTransferIds !== 'object') cp.processedTransferIds = {};
  if (!cp.processedPalletReturnIds || typeof cp.processedPalletReturnIds !== 'object') cp.processedPalletReturnIds = {};
  return cp;
}

function getPortalPendingBadgeCount() {
  if (!canAccessClientPortalAdminAny()) return 0;
  const regCnt = canManageClientPortalFull() ? _portalPendingRegistrations.length : 0;
  const ordCnt = canViewClientPortalOrders() ? _portalPendingOrders.length : 0;
  const trfCnt = canReviewClientPortalBankTransfers() ? _portalPendingTransfers.length : 0;
  const palCnt = canViewClientPortalPalletNotices() ? _portalPendingPalletReturns.length : 0;
  return regCnt + ordCnt + trfCnt + palCnt;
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
    for (let gIdx = 0; gIdx < grades.length; gIdx++) {
      const g = grades[gIdx];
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
        gradeIndex: gIdx,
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
    .map(o => {
      const items = Array.isArray(o.items) && o.items.length > 0
        ? o.items.map(it => ({
            thkId: it.thkId || '',
            mm: Number(it.mm || 0),
            direction: it.direction || 'qas',
            dirAr: it.dirAr || (it.direction === 'sada' ? 'سدا' : 'قص'),
            gradeId: it.gradeId || '',
            gradeCode: String(it.gradeCode || ''),
            sheetsCount: Math.max(1, Math.round(Number(it.sheetsCount || 500))),
            baseUnitPrice: +Number(it.baseUnitPrice || 0).toFixed(2),
            offerUnitPrice: +Number(it.offerUnitPrice || 0).toFixed(2),
            lineTotal: +Number(it.lineTotal || (Number(it.sheetsCount || 0) * Number(it.offerUnitPrice || 0))).toFixed(2)
          }))
        : [];
      const isBundle = Boolean(o.isBundle || items.length > 1 || (items.length === 1 && Number(items[0].sheetsCount || 0) > 0 && o.pricingMode));
      return {
        id: o.id,
        title: o.title || 'عرض خاص من مصنع العاصمة',
        isBundle,
        pricingMode: o.pricingMode || (isBundle ? 'unified_unit' : 'single'),
        items,
        totalSheets: Number(o.totalSheets || items.reduce((s, it) => s + Number(it.sheetsCount || 0), 0)),
        baseTotalAmount: +Number(o.baseTotalAmount || 0).toFixed(2),
        bundleTotalPrice: +Number(o.bundleTotalPrice || 0).toFixed(2),
        unifiedUnitPrice: +Number(o.unifiedUnitPrice || o.offerPrice || 0).toFixed(2),
        savingsAmount: +Number(o.savingsAmount || 0).toFixed(2),
        thkId: o.thkId || (items[0]?.thkId || ''),
        mm: Number(o.mm || items[0]?.mm || 0),
        direction: o.direction || (items[0]?.direction || 'qas'),
        dirAr: o.dirAr || (items[0]?.dirAr || (o.direction === 'sada' ? 'سدا' : 'قص')),
        gradeId: o.gradeId || (items[0]?.gradeId || ''),
        gradeCode: o.gradeCode || (items[0]?.gradeCode || ''),
        basePrice: Number(o.basePrice || 0),
        offerPrice: Number(o.offerPrice || o.unifiedUnitPrice || 0),
        discountPct: Number(o.discountPct || 0),
        validUntil: o.validUntil || '',
        notes: o.notes || ''
      };
    });
}

function buildClientPortalPublicBankAccounts() {
  const list = typeof getCompanyBankAccountsList === 'function'
    ? getCompanyBankAccountsList()
    : (Array.isArray(state?.companyBankAccounts) ? state.companyBankAccounts : []);
  // SECURITY: ONLY bank name, account number, branch, currency — NEVER balances or transactions!
  return list
    .filter(a => a && a.id && (!a.currency || a.currency === 'EGP'))
    .map(a => ({
      id: a.id,
      bankName: String(a.bankName || 'بنك'),
      accountNumber: String(a.accountNumber || ''),
      branch: String(a.branch || ''),
      currency: String(a.currency || 'EGP')
    }));
}

function buildClientPortalAccountStatement(pt) {
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  if (!pt || !state) {
    return {
      updatedAt: nowIso,
      veneerBalance: 0,
      openingDebit: 0,
      openingCredit: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      transactions: [],
      pendingChecks: [],
      pendingChecksTotal: 0,
      pendingCashHandovers: [],
      pendingCashHandoversTotal: 0
    };
  }

  const matchClient = (rec, idKey = 'partnerId', nameKey = 'partnerName') => {
    if (!rec) return false;
    if (rec[idKey] && rec[idKey] === pt.id) return true;
    return Boolean(!rec[idKey] && rec[nameKey] && pt.name && String(rec[nameKey]).trim() === String(pt.name).trim());
  };

  const openingDebit = Number(pt.openingDebit ?? (Number(pt.balance || 0) > 0 ? Number(pt.balance) : 0));
  const openingCredit = Number(pt.openingCredit ?? (Number(pt.balance || 0) < 0 ? Math.abs(Number(pt.balance)) : 0));

  const rawRows = [];
  let totalInvoiced = 0;
  let totalPaid = 0;

  const allFin = (Array.isArray(state.financialTransactions) ? state.financialTransactions : [])
    .filter(tx => matchClient(tx, 'partnerId', 'partnerName'))
    .filter(tx => !(typeof isPalletDepositTransaction === 'function' && isPalletDepositTransaction(tx)));

  for (const tx of allFin) {
    if (tx.type === 'sales_invoice') {
      const tot = +Number(tx.totalAmount || 0).toFixed(2);
      const paid = +Number(tx.paidAmount || 0).toFixed(2);
      if (tot > 0) {
        totalInvoiced = +(totalInvoiced + tot).toFixed(2);
        rawRows.push({
          date: String(tx.date || '').slice(0, 10),
          sortKey: String(tx.date || '') + '|' + String(tx.updatedAt || tx.id || '') + '|1',
          voucherNo: tx.voucherNo || (tx.orderNumber ? `INV-${tx.orderNumber}` : 'فاتورة'),
          type: 'invoice',
          typeLabel: 'فاتورة قشرة',
          description: String(tx.description || (tx.orderNumber ? `فاتورة طلبية ${tx.orderNumber}` : 'فاتورة مبيعات قشرة')).slice(0, 160),
          debit: tot,
          credit: 0
        });
      }
      if (paid > 0) {
        totalPaid = +(totalPaid + paid).toFixed(2);
        rawRows.push({
          date: String(tx.date || '').slice(0, 10),
          sortKey: String(tx.date || '') + '|' + String(tx.updatedAt || tx.id || '') + '|2',
          voucherNo: tx.voucherNo || 'سداد',
          type: 'payment',
          typeLabel: 'سداد مع الفاتورة',
          description: `سداد (${tx.paymentMethod || 'نقدي/تحويل'})${tx.orderNumber ? ' — طلبية ' + tx.orderNumber : ''}`,
          debit: 0,
          credit: paid
        });
      }
    } else if (tx.type === 'client_payment' || tx.type === 'receipt' || tx.type === 'client_credit') {
      const amt = +(tx.type === 'client_credit'
        ? Number(tx.totalAmount || 0)
        : Number(tx.paidAmount || tx.totalAmount || 0)).toFixed(2);
      if (amt > 0) {
        totalPaid = +(totalPaid + amt).toFixed(2);
        rawRows.push({
          date: String(tx.date || '').slice(0, 10),
          sortKey: String(tx.date || '') + '|' + String(tx.updatedAt || tx.id || '') + '|3',
          voucherNo: tx.voucherNo || 'سند',
          type: tx.type === 'client_credit' ? 'credit' : 'payment',
          typeLabel: tx.type === 'client_credit' ? 'إشعار خصم / مرتجع' : 'دفعة مسددة',
          description: String(tx.description || tx.paymentMethod || 'دفعة محصلة من العميل').slice(0, 160),
          debit: 0,
          credit: amt
        });
      }
    }
  }

  rawRows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  let running = +(openingDebit - openingCredit).toFixed(2);
  const fullLedger = [];
  if (openingDebit > 0 || openingCredit > 0) {
    fullLedger.push({
      date: pt.entryDate || '',
      voucherNo: 'رصيد أول',
      type: 'opening',
      typeLabel: 'رصيد افتتاحي',
      description: openingDebit > 0 ? 'رصيد مدين افتتاحي سابق' : 'رصيد دائن افتتاحي لصالح العميل',
      debit: +openingDebit.toFixed(2),
      credit: +openingCredit.toFixed(2),
      runningBalance: running
    });
  }
  for (const r of rawRows) {
    running = +(running + r.debit - r.credit).toFixed(2);
    fullLedger.push({
      date: r.date,
      voucherNo: r.voucherNo,
      type: r.type,
      typeLabel: r.typeLabel,
      description: r.description,
      debit: r.debit,
      credit: r.credit,
      runningBalance: running
    });
  }

  const veneerBalance = typeof computeClientLivePreviousBalance === 'function'
    ? +Number(computeClientLivePreviousBalance(pt) || 0).toFixed(2)
    : running;

  // Pending checks under collection for THIS client only
  const pendingChecks = (Array.isArray(state.checksUnderCollection) ? state.checksUnderCollection : [])
    .filter(c => c && matchClient(c, 'clientId', 'clientName') && c.status !== 'collected' && c.status !== 'returned')
    .map(c => ({
      checkNumber: String(c.checkNumber || '—'),
      bankName: String(c.bankName || '—'),
      amount: +Number(c.amount || 0).toFixed(2),
      issueDate: String(c.issueDate || '').slice(0, 10),
      dueDate: String(c.dueDate || '').slice(0, 10),
      status: String(c.status || 'under_collection')
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const pendingChecksTotal = +pendingChecks.reduce((s, c) => s + c.amount, 0).toFixed(2);

  // Pending cash handovers (with driver / admin manager, not yet received in company treasury)
  const pendingCashHandovers = (Array.isArray(state.clientCashHandovers) ? state.clientCashHandovers : [])
    .filter(h => h && matchClient(h, 'clientId', 'clientName') && (h.status || 'with_admin') !== 'received_treasury')
    .map(h => {
      const st = h.status || 'with_admin';
      return {
        voucherNo: String(h.voucherNo || '—'),
        date: String(h.date || h.createdAt || '').slice(0, 10),
        amount: +Number(h.amount || 0).toFixed(2),
        status: st,
        statusLabel: st === 'in_transit' ? 'في الطريق لخزينة الشركة' : 'مستلم مع إدارة المصنع (قيد التوريد للخزينة)',
        driverName: String(h.driverName || ''),
        carPlateNumber: String(h.carPlateNumber || '')
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const pendingCashHandoversTotal = +pendingCashHandovers.reduce((s, h) => s + h.amount, 0).toFixed(2);

  return {
    updatedAt: nowIso,
    veneerBalance,
    openingDebit: +openingDebit.toFixed(2),
    openingCredit: +openingCredit.toFixed(2),
    totalInvoiced,
    totalPaid,
    transactions: fullLedger.slice(-60),
    pendingChecks,
    pendingChecksTotal,
    pendingCashHandovers,
    pendingCashHandoversTotal
  };
}

function buildClientPortalPalletsSnapshot(pt, existingReturnNotices = []) {
  const defaultUnitP = Number(state?.catalog?.woodenPalletUnitPrice || 500) || 500;
  const unitPrice = Number(pt?.palletUnitPrice || defaultUnitP) || 500;
  const allPms = (Array.isArray(state?.palletMovements) ? state.palletMovements : [])
    .filter(pm => pm && ((pm.clientId && pm.clientId === pt.id) || (!pm.clientId && pm.clientName && pt.name && String(pm.clientName).trim() === String(pt.name).trim())));

  let deliveredTotal = Number(pt?.openingPalletsDelivered || 0) + allPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  let returnedTotal = Number(pt?.openingPalletsReceived || 0) + allPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  let netAtClient = Math.max(0, deliveredTotal - returnedTotal);
  let depositHeldAmount = 0;

  if (typeof computePalletDepositVaultMetrics === 'function') {
    try {
      const m = computePalletDepositVaultMetrics();
      const entry = (m?.clientSummaries || []).find(c => c && (c.clientId === pt.id || (c.clientName && pt.name && c.clientName.trim() === pt.name.trim())));
      if (entry) {
        deliveredTotal = Number(entry.palletsDeliveredTotal ?? deliveredTotal);
        returnedTotal = Number(entry.palletsReturnedTotal ?? returnedTotal);
        netAtClient = Math.max(0, Number(entry.netPalletsAtClient ?? netAtClient));
        depositHeldAmount = +Math.max(0, Number(entry.netBalance || (Number(entry.totalCollected || 0) - Number(entry.totalRefunded || 0)))).toFixed(2);
      }
    } catch (_) {}
  }

  const palletsDebtValue = +(netAtClient * unitPrice).toFixed(2);
  const uncoveredValue = +Math.max(0, palletsDebtValue - depositHeldAmount).toFixed(2);

  const recentMovements = allPms
    .slice()
    .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))
    .slice(0, 20)
    .map(pm => ({
      date: String(pm.date || pm.createdAt || '').slice(0, 10),
      delivered: Number(pm.deliveredCount || 0),
      returned: Number(pm.receivedCount || 0),
      carPlateNumber: String(pm.carPlateNumber || ''),
      notes: String(pm.notes || '').slice(0, 120)
    }));

  return {
    unitPrice,
    deliveredTotal,
    returnedTotal,
    netAtClient,
    depositHeldAmount,
    palletsDebtValue,
    uncoveredValue,
    recentMovements,
    returnNotices: Array.isArray(existingReturnNotices) ? existingReturnNotices.slice(0, 20) : []
  };
}

function getPortalOrderStageTrackingInfo(ord) {
  const st = ord?.stage || ord?.status || 'pending_executive';
  const car = ord?.carDispatchVoucher || null;
  const dispatchesRaw = Array.isArray(ord?.carDispatches) && ord.carDispatches.length > 0
    ? ord.carDispatches
    : (car && car.carPlateNumber ? [car] : []);

  const dispatches = dispatchesRaw.map((d, idx) => ({
    tripNumber: d.tripNumber || (idx + 1),
    date: String(d.date || d.dispatchedAt || ord.date || '').slice(0, 10),
    carPlateNumber: String(d.carPlateNumber || ''),
    driverName: String(d.driverName || ''),
    palletsDeliveredCount: Number(d.palletsDeliveredCount || 0),
    palletsReceivedCount: Number(d.palletsReceivedCount || 0)
  }));

  if (st === 'completed' || ord?.status === 'completed') {
    const lastCar = dispatches[dispatches.length - 1];
    return {
      stepIndex: 5,
      stageKey: 'completed',
      stageLabel: lastCar && lastCar.carPlateNumber
        ? `🚚 تم التحميل والصرف (سيارة ${lastCar.carPlateNumber})`
        : '✅ مكتملة وتم الصرف',
      dispatches
    };
  }
  if (st === 'ready_for_car_dispatch') {
    return {
      stepIndex: 4,
      stageKey: 'ready_for_car_dispatch',
      stageLabel: '🚛 جاهزة للتحميل على السيارة',
      dispatches
    };
  }
  if (st === 'pending_accountant_release') {
    return {
      stepIndex: 3,
      stageKey: 'pending_accountant_release',
      stageLabel: '📦 جاري التجهيز وإنهاء إذن الصرف',
      dispatches
    };
  }
  if (st === 'pending_warehouse_prep') {
    return {
      stepIndex: 2,
      stageKey: 'pending_warehouse_prep',
      stageLabel: '✅ تمت الموافقة وجاري التجهيز بالمخزن',
      dispatches
    };
  }
  return {
    stepIndex: 1,
    stageKey: 'pending_executive',
    stageLabel: '⏳ تم الاستلام — بانتظار اعتماد الإدارة',
    dispatches
  };
}

function buildClientPortalTrackedOrders(pt, existingOrdersStatus = []) {
  const clientOrders = (Array.isArray(state?.productionOrders) ? state.productionOrders : [])
    .filter(o => o && ((o.clientId && o.clientId === pt.id) || (!o.clientId && o.clientName && pt.name && String(o.clientName).trim() === String(pt.name).trim())))
    .slice()
    .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')) || String(b.orderNumber || '').localeCompare(String(a.orderNumber || '')))
    .slice(0, 25);

  const convertedReqIds = new Set();
  const mappedReal = clientOrders.map(ord => {
    if (ord.portalRequestId) convertedReqIds.add(ord.portalRequestId);
    const trk = getPortalOrderStageTrackingInfo(ord);
    return {
      id: ord.id,
      reqId: ord.portalRequestId || ord.id,
      orderNumber: ord.orderNumber || '—',
      date: String(ord.date || ord.createdAt || '').slice(0, 10),
      status: trk.stageKey === 'completed' ? 'completed' : 'approved_to_prep',
      stageKey: trk.stageKey,
      stepIndex: trk.stepIndex,
      statusLabel: trk.stageLabel,
      totalSheets: Number(ord.totalSheetsCount || 0),
      totalAmount: +Number(ord.netTotalAmount ?? ord.subtotalAmount ?? 0).toFixed(2),
      subtotalAmount: +Number(ord.subtotalAmount || 0).toFixed(2),
      discountAmount: +Number(ord.discountAmount || 0).toFixed(2),
      deliveryMode: ord.deliveryMode || 'ex_factory',
      dispatches: trk.dispatches,
      items: (Array.isArray(ord.items) ? ord.items : []).map(it => ({
        mm: Number(it.thicknessMm || it.mm || 0),
        dirAr: it.direction === 'sada' ? 'سدا' : 'قص',
        gradeCode: String(it.gradeCode || it.gradeName || ''),
        lengthCm: Number(it.lengthCm || 250),
        widthCm: Number(it.widthCm || 125),
        sheetsCount: Number(it.sheetsCount || 0),
        unitPrice: +Number(it.unitPrice || 0).toFixed(2),
        totalItemAmount: +Number(it.totalItemAmount || (Number(it.sheetsCount || 0) * Number(it.unitPrice || 0))).toFixed(2)
      })),
      updatedAt: ord.updatedAt || ord.date || ''
    };
  });

  // Preserve pending or rejected portal requests that are not yet in productionOrders
  const portalOnlyPending = (Array.isArray(existingOrdersStatus) ? existingOrdersStatus : [])
    .filter(x => x && x.reqId && !convertedReqIds.has(x.reqId) && !mappedReal.some(r => r.orderNumber && r.orderNumber === x.orderNumber))
    .filter(x => x.status === 'pending' || x.status === 'rejected')
    .map(x => ({
      ...x,
      stepIndex: x.status === 'rejected' ? 0 : 1,
      stageKey: x.status === 'rejected' ? 'rejected' : 'portal_pending',
      dispatches: []
    }));

  return [...portalOnlyPending, ...mappedReal]
    .sort((a, b) => String(b.date || b.updatedAt || '').localeCompare(String(a.date || a.updatedAt || '')))
    .slice(0, 35);
}

async function syncSingleClientToPortalCloud(clientId, oldHashKeysToDelete = [], forceResetPin = false) {
  const cp = ensureClientPortalConfig();
  const acc = cp.accounts[clientId];
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  if (!acc || !acc.token) return false;

  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  if (!acc.enabled || !pt) {
    // Remove all known auth hash keys when suspending
    let customKeys = [];
    try {
      const cmRes = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/customAuthMeta.json`);
      if (cmRes.ok) {
        const cm = await cmRes.json();
        if (Array.isArray(cm?.keys)) customKeys = cm.keys;
      }
    } catch (_) {}
    const allDel = Array.from(new Set([...(oldHashKeysToDelete || []), ...(acc.pinHashKeys || []), ...customKeys]));
    for (const hk of allDel) {
      if (hk) await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/auth_index/${hk}.json`, { method: 'DELETE' }).catch(() => {});
    }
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

  // Preserve client's own portal-submitted pending histories, live activity, Web Push subscriptions & custom PIN hashes
  let existingOrdersStatus = [];
  let existingBankTransferHistory = [];
  let existingPalletReturnNotices = [];
  let existingActivity = null;
  let existingPushSubs = null;
  let existingCustomAuthMeta = null;
  try {
    const prevRes = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}.json`);
    if (prevRes.ok) {
      const prevNode = await prevRes.json();
      if (prevNode && typeof prevNode === 'object') {
        const os = prevNode.ordersStatus;
        if (Array.isArray(os)) existingOrdersStatus = os;
        else if (os && typeof os === 'object') existingOrdersStatus = Object.values(os).filter(Boolean);

        const bt = prevNode.bankTransferHistory;
        if (Array.isArray(bt)) existingBankTransferHistory = bt;
        else if (bt && typeof bt === 'object') existingBankTransferHistory = Object.values(bt).filter(Boolean);

        const pr = prevNode.pallets?.returnNotices;
        if (Array.isArray(pr)) existingPalletReturnNotices = pr;
        else if (pr && typeof pr === 'object') existingPalletReturnNotices = Object.values(pr).filter(Boolean);

        if (prevNode.activity && typeof prevNode.activity === 'object') {
          existingActivity = prevNode.activity;
        }
        if (prevNode.pushSubs && typeof prevNode.pushSubs === 'object') {
          existingPushSubs = prevNode.pushSubs;
        }
        if (prevNode.customAuthMeta && Array.isArray(prevNode.customAuthMeta.keys) && prevNode.customAuthMeta.keys.length > 0) {
          existingCustomAuthMeta = prevNode.customAuthMeta;
        }
      }
    }
  } catch (_) {}

  // Respect client-changed PIN unless Partner explicitly reset PIN!
  const clientChangedPinNewer = Boolean(
    !forceResetPin &&
    existingCustomAuthMeta &&
    existingCustomAuthMeta.changedAt &&
    String(existingCustomAuthMeta.changedAt) > String(acc.pinResetAt || acc.activatedAt || '')
  );

  const newHashKeys = clientChangedPinNewer
    ? existingCustomAuthMeta.keys.slice()
    : portalBuildAuthHashKeysForClient(pt, acc.pin);
  const newSet = new Set(newHashKeys);
  const customOldKeys = forceResetPin && existingCustomAuthMeta ? existingCustomAuthMeta.keys : [];
  const allOld = Array.from(new Set([...(oldHashKeysToDelete || []), ...(acc.pinHashKeys || []), ...customOldKeys]));
  for (const hk of allOld) {
    if (hk && !newSet.has(hk)) {
      await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/auth_index/${hk}.json`, { method: 'DELETE' }).catch(() => {});
    }
  }

  const trackedOrders = buildClientPortalTrackedOrders(pt, existingOrdersStatus);

  // Detect newly reached key milestones (ready_for_car_dispatch / completed) to send instant lock-screen push!
  const prevStageByOrderNo = new Map();
  for (const oldO of existingOrdersStatus) {
    if (oldO && oldO.orderNumber) prevStageByOrderNo.set(oldO.orderNumber, oldO.stageKey || oldO.status || '');
  }
  const newlyAdvancedOrders = trackedOrders.filter(o => {
    if (!o || !o.orderNumber) return false;
    const prevSt = prevStageByOrderNo.get(o.orderNumber);
    if (!prevSt) return false; // skip historical backfill
    return prevSt !== o.stageKey && (o.stageKey === 'ready_for_car_dispatch' || o.stageKey === 'completed');
  });

  const payload = {
    token: acc.token,
    clientId: pt.id,
    clientCode: pt.code || 'CL',
    clientName: pt.name || 'عميل مصنع العاصمة',
    contactPerson: pt.contactPerson || '',
    phone: pt.phone || '',
    phone2: pt.phone2 || '',
    city: pt.city || '',
    address: pt.address || '',
    taxCardNumber: pt.taxCardNumber || '',
    discountPct: Number(acc.discountPct || 0),
    active: true,
    factoryName: state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة',
    standardDimensions: state?.factoryInfo?.standardDimensions || '250×125 سم',
    updatedAt: nowIso,
    bankAccounts: buildClientPortalPublicBankAccounts(),
    gradeOrder: (Array.isArray(state?.catalog?.grades) ? state.catalog.grades : []).map(g => String(g?.code || g?.name || '')).filter(Boolean),
    prices: buildClientPortalPriceListForDiscount(acc.discountPct || 0),
    offers: getActivePortalOffersPublic(),
    ordersStatus: trackedOrders,
    accountStatement: buildClientPortalAccountStatement(pt),
    pallets: buildClientPortalPalletsSnapshot(pt, existingPalletReturnNotices),
    bankTransferHistory: existingBankTransferHistory.slice(0, 25),
    ...(existingActivity ? { activity: existingActivity } : {}),
    ...(existingPushSubs ? { pushSubs: existingPushSubs } : {}),
    ...(clientChangedPinNewer && existingCustomAuthMeta ? { customAuthMeta: existingCustomAuthMeta } : {})
  };

  const putClient = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!putClient.ok) throw new Error('فشل مزامنة ملف العميل على البوابة: ' + putClient.status);

  // Fire automatic background push if an order just became ready for loading or dispatched on a truck!
  if (existingPushSubs && newlyAdvancedOrders.length > 0) {
    for (const adv of newlyAdvancedOrders) {
      const lastCar = (adv.dispatches || [])[adv.dispatches.length - 1];
      const pushBody = adv.stageKey === 'completed'
        ? `تم تحميل وصرف طلبيتك رقم (${adv.orderNumber})${lastCar?.carPlateNumber ? ` على سيارة رقم (${lastCar.carPlateNumber})` : ''}${lastCar?.driverName ? ` — السائق: ${lastCar.driverName}` : ''}`
        : `طلبيتك رقم (${adv.orderNumber}) جاهزة الآن للتحميل على السيارة بأرض المصنع!`;
      sendPortalBackgroundPushToSubs(
        Object.values(existingPushSubs),
        {
          title: adv.stageKey === 'completed' ? '🚚 تم صرف طلبيتك من مصنع العاصمة' : '🚛 طلبيتك جاهزة للتحميل الآن',
          body: pushBody,
          url: './portal.html',
          tag: `ord-${adv.orderNumber}-${adv.stageKey}`
        },
        acc.token
      ).catch(() => {});
    }
  }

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
    showToast(`✅ تمت مزامنة الأسعار والحسابات والطلبيات لعدد (${synced}) حساب عميل مفعّل على البوابة`, 'success');
  }
  return synced;
}

// Debounced background sync after saveState so clients' statements, pallets & live truck tracking stay fresh automatically
function scheduleAutoSyncPortalClients() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const cp = ensureClientPortalConfig();
  const enabledIds = Object.keys(cp.accounts || {}).filter(id => cp.accounts[id] && cp.accounts[id].enabled);
  if (enabledIds.length === 0) return;
  if (_portalAutoSyncTimer) clearTimeout(_portalAutoSyncTimer);
  const minGapMs = 15000;
  const elapsed = Date.now() - _portalLastAutoSyncAt;
  const delay = elapsed < minGapMs ? (minGapMs - elapsed) : 3500;
  _portalAutoSyncTimer = setTimeout(async () => {
    _portalAutoSyncTimer = null;
    _portalLastAutoSyncAt = Date.now();
    try {
      await syncAllEnabledClientsToPortalCloud(true);
    } catch (_) {}
  }, delay);
}

// ----------------------------------------------------------------------------
// 3B) TRUE BACKGROUND WEB PUSH ENGINE (Cloudflare Worker + VAPID RFC 8291)
// ----------------------------------------------------------------------------
function getClientPortalPushConfig() {
  const cp = ensureClientPortalConfig();
  const cfg = state?.factoryInfo?.portalPushConfig || cp?.pushConfig || null;
  if (!cfg || !cfg.workerUrl || !cfg.secret) return null;
  return cfg;
}

async function sendPortalBackgroundPushToSubs(subscriptions, payload, tokenForPrune = '') {
  const cfg = getClientPortalPushConfig();
  if (!cfg) return { ok: false, sent: 0, reason: 'push_not_configured' };
  const validSubs = (Array.isArray(subscriptions) ? subscriptions : [])
    .filter(s => s && s.endpoint && s.keys?.p256dh && s.keys?.auth);
  if (validSubs.length === 0) return { ok: true, sent: 0 };

  try {
    const res = await fetch(`${cfg.workerUrl.replace(/\/$/, '')}/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Push-Secret': cfg.secret
      },
      body: JSON.stringify({ subscriptions: validSubs, payload })
    });
    if (!res.ok) return { ok: false, sent: 0, status: res.status };
    const data = await res.json();
    // Auto-prune expired/uninstalled 404/410 subscriptions cleanly
    if (tokenForPrune && Array.isArray(data.goneEndpoints) && data.goneEndpoints.length > 0) {
      for (const ep of data.goneEndpoints) {
        const subId = portalSha256Hex(ep).slice(0, 24);
        fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${tokenForPrune}/pushSubs/${subId}.json`, { method: 'DELETE' }).catch(() => {});
      }
    }
    return data;
  } catch (err) {
    console.warn('sendPortalBackgroundPushToSubs error:', err);
    return { ok: false, sent: 0 };
  }
}

async function sendPortalBackgroundPushToClient(clientId, payload) {
  const cp = ensureClientPortalConfig();
  const acc = cp.accounts[clientId];
  if (!acc || !acc.enabled || !acc.token) return { ok: false, sent: 0 };
  try {
    const r = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/pushSubs.json`, { cache: 'no-store' });
    if (!r.ok) return { ok: false, sent: 0 };
    const subsObj = await r.json();
    if (!subsObj || typeof subsObj !== 'object') return { ok: true, sent: 0 };
    return await sendPortalBackgroundPushToSubs(Object.values(subsObj), payload, acc.token);
  } catch (_) {
    return { ok: false, sent: 0 };
  }
}

async function sendPortalBackgroundPushToAllEnabled(payload) {
  const cp = ensureClientPortalConfig();
  const enabledIds = Object.keys(cp.accounts || {}).filter(id => cp.accounts[id] && cp.accounts[id].enabled && cp.accounts[id].token);
  let totalSent = 0;
  await Promise.all(enabledIds.map(async (cid) => {
    const r = await sendPortalBackgroundPushToClient(cid, payload);
    totalSent += Number(r?.sent || 0);
  }));
  return { ok: true, totalSent, targetedClients: enabledIds.length };
}

async function portalAdminBroadcastCustomPush(singleClientId = '') {
  if (!canManageClientPortalFull()) {
    alert('⛔ إرسال إشعارات الخلفية متاح للشركاء فقط.');
    return;
  }
  const targetPt = singleClientId ? (state?.partners || []).find(p => p && p.id === singleClientId) : null;
  const title = prompt(
    targetPt ? `🔔 عنوان الإشعار الفوري للعميل (${targetPt.name}):` : '🔔 عنوان الإشعار الفوري لجميع العملاء المفعّلين:',
    '🏭 تنبيه هام من مصنع العاصمة'
  );
  if (!title) return;
  const body = prompt(
    '📝 نص الرسالة التي ستظهر على شاشة قفل موبايل العميل:',
    'تم تحديث أسعار القشرة والعروض الخاصة — افتح التطبيق الآن للاطلاع!'
  );
  if (!body) return;

  if (typeof showToast === 'function') showToast('⏳ جاري إرسال إشعار الخلفية لأجهزة العملاء...', 'info');
  const payload = { title: title.trim(), body: body.trim(), url: './portal.html', tag: 'manual-' + Date.now() };
  const res = singleClientId
    ? await sendPortalBackgroundPushToClient(singleClientId, payload)
    : await sendPortalBackgroundPushToAllEnabled(payload);
  const sentCnt = Number(res?.sent ?? res?.totalSent ?? 0);
  if (typeof showToast === 'function') {
    showToast(
      sentCnt > 0
        ? `🔔✅ تم إرسال الإشعار الفوري بنجاح إلى (${sentCnt}) جهاز عميل!`
        : '⚠️ لم يتم الإرسال لأي جهاز بعد (تأكد أن العميل فتح التطبيق على التحديث الجديد لتسجيل اشتراك الخلفية).',
      sentCnt > 0 ? 'success' : 'warning'
    );
  }
}

// ----------------------------------------------------------------------------
// 4) POLL INCOMING REGISTRATIONS, ORDERS, BANK TRANSFERS & PALLET RETURNS
// ----------------------------------------------------------------------------
async function fetchPortalPendingQueues(forceRenderBadge = true) {
  if (!canAccessClientPortalAdminAny()) return { regs: [], orders: [], transfers: [], palletReturns: [] };
  const cp = ensureClientPortalConfig();
  try {
    const canFull = canManageClientPortalFull();
    const canOrds = canViewClientPortalOrders();
    const canTrfs = canReviewClientPortalBankTransfers();
    const canPals = canViewClientPortalPalletNotices();

    const [rRes, oRes, tRes, pRes] = await Promise.all([
      canFull ? fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/registrations.json`) : Promise.resolve(null),
      canOrds ? fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/incoming_orders.json`) : Promise.resolve(null),
      canTrfs ? fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/bank_transfers.json`) : Promise.resolve(null),
      canPals ? fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/pallet_returns.json`) : Promise.resolve(null)
    ]);

    const parseQueue = async (res) => {
      if (!res || !res.ok) return [];
      const raw = await res.json();
      if (!raw || typeof raw !== 'object') return [];
      return Object.entries(raw).map(([k, v]) => ({ ...(v || {}), reqId: v?.reqId || k }));
    };

    const [regsList, ordsList, trfsList, palsList] = await Promise.all([
      parseQueue(rRes),
      parseQueue(oRes),
      parseQueue(tRes),
      parseQueue(pRes)
    ]);

    _portalPendingRegistrations = regsList
      .filter(r => r && r.reqId && (r.status || 'pending') === 'pending' && !cp.processedRegIds[r.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalPendingOrders = ordsList
      .filter(o => o && o.reqId && (o.status || 'pending') === 'pending' && !cp.processedOrderIds[o.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalPendingTransfers = trfsList
      .filter(t => t && t.reqId && (t.status || 'pending') === 'pending' && !cp.processedTransferIds[t.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalPendingPalletReturns = palsList
      .filter(p => p && p.reqId && (p.status || 'pending') === 'pending' && !cp.processedPalletReturnIds[p.reqId])
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    _portalLastQueueFetchAt = Date.now();

    // Notify staff via true background push for brand-new portal incoming events (deduped via localStorage)
    if (typeof sendStaffBackgroundPushToUsers === 'function' && typeof getFactoryStaffUserIdsByRoleFilter === 'function') {
      try {
        const seenKey = 'al_asimah_portal_pushed_ids_v1';
        const seenArr = JSON.parse(localStorage.getItem(seenKey) || '[]');
        const seenSet = new Set(Array.isArray(seenArr) ? seenArr : []);
        const isFirstSeed = seenSet.size === 0;
        let seenChanged = false;

        const partnerIds = getFactoryStaffUserIdsByRoleFilter(u => typeof isFullAdmin === 'function' && isFullAdmin(u));
        const accountsIds = getFactoryStaffUserIdsByRoleFilter(u => (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(u)) || u.roleKey === 'accountant' || u.id === 'u-4');
        const whAdminIds = getFactoryStaffUserIdsByRoleFilter(u => (typeof isWarehouseKeeperOnly === 'function' && isWarehouseKeeperOnly(u)) || (typeof isAdminManagerRole === 'function' && isAdminManagerRole(u)));

        for (const r of _portalPendingRegistrations) {
          if (!seenSet.has(r.reqId)) {
            seenSet.add(r.reqId); seenChanged = true;
            if (!isFirstSeed) {
              sendStaffBackgroundPushToUsers(partnerIds, {
                title: '🆕 طلب تسجيل عميل جديد على البوابة',
                body: `${r.companyName || r.contactName || 'عميل جديد'} (${r.phone || ''}) بانتظار التكويد`,
                targetTab: 'dashboard', tag: `preg-${r.reqId}`
              }, false).catch(() => {});
            }
          }
        }
        for (const o of _portalPendingOrders) {
          if (!seenSet.has(o.reqId)) {
            seenSet.add(o.reqId); seenChanged = true;
            if (!isFirstSeed) {
              sendStaffBackgroundPushToUsers([...partnerIds, ...accountsIds], {
                title: '📦 طلبية جديدة واردة من عميل عبر البوابة!',
                body: `العميل: ${o.clientName || ''} — ${o.totalSheets || 0} قطعة بإجمالي ${Number(o.totalAmount || 0).toLocaleString('en-US')} ج.م`,
                targetTab: 'dashboard', tag: `pord-${o.reqId}`
              }, false).catch(() => {});
            }
          }
        }
        for (const t of _portalPendingTransfers) {
          if (!seenSet.has(t.reqId)) {
            seenSet.add(t.reqId); seenChanged = true;
            if (!isFirstSeed) {
              sendStaffBackgroundPushToUsers([...partnerIds, ...accountsIds], {
                title: '💳 إبلاغ تحويل بنكي جديد من عميل (بصورة إيصال)',
                body: `${t.clientName || ''} — المبلغ: ${Number(t.amount || 0).toLocaleString('en-US')} ج.م (${t.bankName || ''})`,
                targetTab: 'dashboard', tag: `ptrf-${t.reqId}`
              }, false).catch(() => {});
            }
          }
        }
        for (const p of _portalPendingPalletReturns) {
          if (!seenSet.has(p.reqId)) {
            seenSet.add(p.reqId); seenChanged = true;
            if (!isFirstSeed) {
              sendStaffBackgroundPushToUsers([...partnerIds, ...whAdminIds, ...accountsIds], {
                title: '🪵 إشعار إرجاع بالتات خشبية من عميل',
                body: `${p.clientName || ''} — عدد (${p.palletsCount || 0}) طبلية متوقع وصولها ${p.expectedDate || 'مع السيارة القادمة'}`,
                targetTab: 'dashboard', tag: `ppal-${p.reqId}`
              }, false).catch(() => {});
            }
          }
        }
        if (seenChanged) {
          localStorage.setItem(seenKey, JSON.stringify(Array.from(seenSet).slice(-150)));
        }
      } catch (_) {}
    }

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
    return {
      regs: _portalPendingRegistrations,
      orders: _portalPendingOrders,
      transfers: _portalPendingTransfers,
      palletReturns: _portalPendingPalletReturns
    };
  } catch (err) {
    console.warn('fetchPortalPendingQueues error:', err);
    return {
      regs: _portalPendingRegistrations,
      orders: _portalPendingOrders,
      transfers: _portalPendingTransfers,
      palletReturns: _portalPendingPalletReturns
    };
  }
}

function startClientPortalQueuePolling() {
  if (_portalQueuePollTimer) return;
  _portalQueuePollTimer = setInterval(() => {
    if (typeof currentUser !== 'undefined' && currentUser && canAccessClientPortalAdminAny(currentUser)) {
      fetchPortalPendingQueues(true);
    }
  }, 45000);
  setTimeout(() => {
    if (typeof currentUser !== 'undefined' && currentUser && canAccessClientPortalAdminAny(currentUser)) {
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

  const pinChangedByPartner = Boolean(prevAcc.pin && pin !== prevAcc.pin);
  cp.accounts[clientId] = {
    enabled,
    token,
    pin,
    pinHashKeys: oldKeys,
    discountPct: +discountPct.toFixed(2),
    activatedAt: prevAcc.activatedAt || (enabled ? nowIso : ''),
    pinResetAt: pinChangedByPartner ? nowIso : (prevAcc.pinResetAt || ''),
    updatedAt: nowIso,
    updatedBy: currentUser?.name || 'الشريك'
  };
  cp.updatedAt = nowIso;

  try {
    if (typeof showToast === 'function') showToast('⏳ جاري مزامنة حساب العميل على بوابة العملاء...', 'info');
    await syncSingleClientToPortalCloud(clientId, oldKeys, pinChangedByPartner);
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

    // 3) Mark original registration record approved + send true background push if device subscribed!
    if (reg.pushSubscription) {
      sendPortalBackgroundPushToSubs([reg.pushSubscription], {
        title: '🎉 تمت الموافقة على حسابك في مصنع العاصمة!',
        body: `مرحباً ${clientObj.name} — كودك الجديد (${clientObj.code}) والرقم السري (${pin}). اضغط للدخول ومشاهدة الأسعار الآن!`,
        url: './portal.html',
        tag: `reg-approved-${reqId}`
      }).catch(() => {});
    }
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

function ensurePortalDraftOfferItems() {
  const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  if (!Array.isArray(_portalDraftOfferItems) || _portalDraftOfferItems.length === 0) {
    const defThk = thks.find(t => Number(t.mm) === 1.5) || thks[0] || { id: '', mm: 1.5 };
    const defGrd = grades[0] || { id: '' };
    const defSheets = (Number(defThk.mm) > 0 && Number(defThk.mm) < 1) ? 600 : 500;
    const baseP = (defThk.id && defGrd.id && typeof getCellUnitPrice === 'function')
      ? Number(getCellUnitPrice(defThk.id, defGrd.id, defThk.mm, defThk.direction) || 0) : 0;
    _portalDraftOfferItems = [{
      thkId: defThk.id || '',
      gradeId: defGrd.id || '',
      sheetsCount: defSheets,
      customPrice: baseP || ''
    }];
  }
  return _portalDraftOfferItems;
}

function portalAdminAddOfferDraftRow() {
  const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  const items = ensurePortalDraftOfferItems();
  const last = items[items.length - 1] || {};
  // Smartly pick next grade for the same thickness (so ABC+ -> C is 1 click!)
  const lastGrdIdx = grades.findIndex(g => g && g.id === last.gradeId);
  const nextGrd = grades[(lastGrdIdx + 1) % Math.max(1, grades.length)] || grades[0] || { id: '' };
  const thkObj = thks.find(t => t && t.id === last.thkId) || thks[0] || { id: '', mm: 1.5 };
  const baseP = (thkObj.id && nextGrd.id && typeof getCellUnitPrice === 'function')
    ? Number(getCellUnitPrice(thkObj.id, nextGrd.id, thkObj.mm, thkObj.direction) || 0) : 0;
  items.push({
    thkId: thkObj.id || '',
    gradeId: nextGrd.id || '',
    sheetsCount: Number(last.sheetsCount || ((Number(thkObj.mm) > 0 && Number(thkObj.mm) < 1) ? 600 : 500)),
    customPrice: baseP || ''
  });
  renderClientPortalAdminModalBody();
}

function portalAdminRemoveOfferDraftRow(idx) {
  const items = ensurePortalDraftOfferItems();
  if (items.length <= 1) return;
  items.splice(idx, 1);
  renderClientPortalAdminModalBody();
}

function portalAdminSetOfferPricingMode(mode) {
  _portalDraftOfferPricingMode = mode || 'unified_unit';
  renderClientPortalAdminModalBody();
}

function portalAdminUpdateOfferDraftRow(idx, field, val) {
  const items = ensurePortalDraftOfferItems();
  if (!items[idx]) return;
  if (field === 'sheetsCount') {
    items[idx].sheetsCount = Math.max(1, Math.round(Number(val || 0)));
  } else if (field === 'customPrice') {
    items[idx].customPrice = Math.max(0, Number(val || 0));
  } else {
    items[idx][field] = val;
    const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
    const t = thks.find(x => x && x.id === items[idx].thkId);
    const bp = (t && items[idx].gradeId && typeof getCellUnitPrice === 'function')
      ? Number(getCellUnitPrice(t.id, items[idx].gradeId, t.mm, t.direction) || 0) : 0;
    const hintEl = document.getElementById(`cpa-off-row-base-${idx}`);
    if (hintEl) hintEl.textContent = bp > 0 ? `${fmtMoney(bp)}` : 'غير مسعّر';
  }
  portalAdminRefreshOfferLivePreview();
}

function portalAdminComputeDraftOfferSummary() {
  const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  const items = ensurePortalDraftOfferItems();
  const mode = _portalDraftOfferPricingMode || 'unified_unit';

  const unifiedInput = Math.max(0, Number(document.getElementById('cpa-off-unified-price')?.value || 0));
  const bundleTotalInput = Math.max(0, Number(document.getElementById('cpa-off-bundle-total')?.value || 0));

  let totalSheets = 0;
  let baseTotalAmount = 0;
  const resolved = [];

  for (const row of items) {
    const thk = thks.find(t => t && t.id === row.thkId);
    const grd = grades.find(g => g && g.id === row.gradeId);
    if (!thk || !grd) continue;
    const qty = Math.max(1, Math.round(Number(row.sheetsCount || 500)));
    const baseUnitPrice = typeof getCellUnitPrice === 'function'
      ? Number(getCellUnitPrice(thk.id, grd.id, thk.mm, thk.direction) || 0) : 0;
    totalSheets += qty;
    baseTotalAmount = +(baseTotalAmount + qty * baseUnitPrice).toFixed(2);
    resolved.push({
      thkId: thk.id,
      mm: Number(thk.mm),
      direction: thk.direction || 'qas',
      dirAr: thk.direction === 'sada' ? 'سدا' : 'قص',
      gradeId: grd.id,
      gradeCode: grd.code || grd.name,
      sheetsCount: qty,
      baseUnitPrice: +baseUnitPrice.toFixed(2),
      customPrice: Math.max(0, Number(row.customPrice || 0))
    });
  }

  let bundleTotalPrice = 0;
  let unifiedUnitPrice = 0;
  if (totalSheets > 0) {
    if (mode === 'unified_unit') {
      unifiedUnitPrice = +unifiedInput.toFixed(2);
      bundleTotalPrice = +(unifiedUnitPrice * totalSheets).toFixed(2);
      resolved.forEach(r => {
        r.offerUnitPrice = unifiedUnitPrice;
        r.lineTotal = +(r.sheetsCount * unifiedUnitPrice).toFixed(2);
      });
    } else if (mode === 'bundle_total') {
      bundleTotalPrice = +bundleTotalInput.toFixed(2);
      unifiedUnitPrice = +(bundleTotalPrice / totalSheets).toFixed(2);
      let accLine = 0;
      resolved.forEach((r, i) => {
        r.offerUnitPrice = unifiedUnitPrice;
        if (i === resolved.length - 1) {
          r.lineTotal = +Math.max(0, bundleTotalPrice - accLine).toFixed(2);
        } else {
          r.lineTotal = +(r.sheetsCount * unifiedUnitPrice).toFixed(2);
          accLine = +(accLine + r.lineTotal).toFixed(2);
        }
      });
    } else {
      resolved.forEach(r => {
        r.offerUnitPrice = +r.customPrice.toFixed(2);
        r.lineTotal = +(r.sheetsCount * r.offerUnitPrice).toFixed(2);
        bundleTotalPrice = +(bundleTotalPrice + r.lineTotal).toFixed(2);
      });
      unifiedUnitPrice = +(bundleTotalPrice / totalSheets).toFixed(2);
    }
  }

  const weightedAvgBasePrice = totalSheets > 0 ? +(baseTotalAmount / totalSheets).toFixed(2) : 0;
  const savingsAmount = baseTotalAmount > bundleTotalPrice && bundleTotalPrice > 0
    ? +(baseTotalAmount - bundleTotalPrice).toFixed(2) : 0;
  const discountPct = baseTotalAmount > 0 && savingsAmount > 0
    ? +((savingsAmount / baseTotalAmount) * 100).toFixed(1) : 0;

  return { mode, resolved, totalSheets, baseTotalAmount, weightedAvgBasePrice, bundleTotalPrice, unifiedUnitPrice, savingsAmount, discountPct };
}

function portalAdminApplySuggestedOfferDiscount(pct) {
  const s = portalAdminComputeDraftOfferSummary();
  if (!s || s.baseTotalAmount <= 0 || s.totalSheets <= 0) return;
  const factor = 1 - (Number(pct || 0) / 100);
  if (s.mode === 'unified_unit') {
    const inp = document.getElementById('cpa-off-unified-price');
    if (inp) {
      inp.value = String(+(s.weightedAvgBasePrice * factor).toFixed(2));
      inp.focus();
    }
  } else if (s.mode === 'bundle_total') {
    const inp = document.getElementById('cpa-off-bundle-total');
    if (inp) {
      inp.value = String(Math.round(s.baseTotalAmount * factor));
      inp.focus();
    }
  } else {
    const items = ensurePortalDraftOfferItems();
    s.resolved.forEach((r, idx) => {
      if (items[idx]) items[idx].customPrice = +(r.baseUnitPrice * factor).toFixed(2);
    });
    renderClientPortalAdminModalBody();
    return;
  }
  portalAdminRefreshOfferLivePreview();
}

function portalAdminBuildOfferGuideHtml(s) {
  if (!s || s.resolved.length === 0 || s.totalSheets <= 0) {
    return 'اختر الأصناف وعدد القطع لعرض متوسط السعر الاسترشادي وملخص الباقة تلقائياً...';
  }
  const avgP = Number(s.weightedAvgBasePrice || 0);
  const suggestPcts = [3, 5, 7, 10];
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding-bottom:6px;border-bottom:1px dashed #cbd5e1;margin-bottom:6px;">
      <div>
        📊 <strong>السعر الاسترشادي الحالي (متوسط مرجّح بالكميات):</strong>
        <span style="background:#0f766e;color:#fff;padding:2px 9px;border-radius:999px;font-size:0.9rem;font-weight:900;margin-right:4px;">${fmtMoney(avgP)} / قطعة</span>
      </div>
      <div style="font-size:0.82rem;color:#334155;">
        إجمالي <strong>${s.totalSheets.toLocaleString('en-US')} قطعة</strong> بأسعار الجدول الحالية = <strong style="color:#0369a1;">${fmtMoney(s.baseTotalAmount)}</strong>
      </div>
    </div>
    ${avgP > 0 ? `
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin-bottom:6px;">
        <small style="font-weight:900;color:#475569;">💡 مقترحات خصم سريعة (اضغط لملء السعر):</small>
        ${suggestPcts.map(p => {
          const sp = +(avgP * (1 - p / 100)).toFixed(2);
          const st = Math.round(s.baseTotalAmount * (1 - p / 100));
          return `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.74rem;font-weight:900;border-color:#059669;color:#047857;" onclick="portalAdminApplySuggestedOfferDiscount(${p})">خصم ${p}% ⬅ ${fmtMoney(sp)} (${fmtMoney(st)})</button>`;
        }).join('')}
      </div>
    ` : ''}
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:0.86rem;">
      <div>
        🔥 <strong>سعر العرض المدخل:</strong>
        <strong style="color:#15803d;font-size:0.95rem;">${s.bundleTotalPrice > 0 ? fmtMoney(s.bundleTotalPrice) : 'بانتظار إدخال السعر'}</strong>
        ${s.unifiedUnitPrice > 0 ? ` (<strong style="color:#0f766e;">${fmtMoney(s.unifiedUnitPrice)} / قطعة</strong>)` : ''}
      </div>
      <div>
        ${s.savingsAmount > 0
          ? `<span class="badge badge-success" style="font-size:0.8rem;">توفير للعميل: ${fmtMoney(s.savingsAmount)} (-${s.discountPct}%)</span>`
          : (s.bundleTotalPrice > 0 && s.bundleTotalPrice >= s.baseTotalAmount
              ? `<span class="badge badge-warning" style="font-size:0.78rem;">⚠️ السعر المدخل أكبر من أو يساوي سعر الجدول (${fmtMoney(avgP)} / قطعة)</span>`
              : `<small style="color:#64748b;font-weight:800;">ضع سعراً أقل من ${fmtMoney(avgP)} لتحديد نسبة التوفير</small>`)}
      </div>
    </div>
  `;
}

function portalAdminRefreshOfferLivePreview() {
  const box = document.getElementById('cpa-off-live-preview');
  if (!box) return;
  const s = portalAdminComputeDraftOfferSummary();
  box.innerHTML = portalAdminBuildOfferGuideHtml(s);
}

async function portalAdminAddOffer(e) {
  if (e) e.preventDefault();
  if (!canManageClientPortalFull()) {
    alert('⛔ إضافة العروض الخاصة متاحة للشركاء فقط.');
    return;
  }

  const summary = portalAdminComputeDraftOfferSummary();
  if (summary.resolved.length === 0 || summary.totalSheets <= 0) {
    alert('⚠️ يرجى إضافة صنف واحد على الأقل مع عدد قطع أكبر من صفر.');
    return;
  }
  if (summary.bundleTotalPrice <= 0) {
    alert('⚠️ يرجى إدخال سعر العرض (سعر موحد للقطعة أو سعر إجمالي للباقة أو أسعار البنود) أكبر من صفر.');
    return;
  }
  if (summary.mode === 'per_item' && summary.resolved.some(r => r.offerUnitPrice <= 0)) {
    alert('⚠️ يرجى إدخال سعر عرض أكبر من صفر لكل صنف داخل العرض.');
    return;
  }

  const title = String(document.getElementById('cpa-off-title')?.value || '').trim();
  const validUntil = document.getElementById('cpa-off-valid')?.value || '';
  const notes = String(document.getElementById('cpa-off-notes')?.value || '').trim();
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  const isBundle = summary.resolved.length > 1 || summary.mode === 'bundle_total';
  const first = summary.resolved[0];
  const autoTitle = isBundle
    ? `باقة ${summary.totalSheets} قطعة (${summary.resolved.map(r => `${r.sheetsCount} ${r.mm}مم ${r.gradeCode}`).join(' + ')})`
    : `عرض خاص: ${first.mm} مم (${first.dirAr}) — ${first.gradeCode}`;

  const cp = ensureClientPortalConfig();
  cp.offers.unshift({
    id: 'poff-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    title: title || autoTitle,
    isBundle,
    pricingMode: summary.mode,
    items: summary.resolved.map(r => ({
      thkId: r.thkId,
      mm: r.mm,
      direction: r.direction,
      dirAr: r.dirAr,
      gradeId: r.gradeId,
      gradeCode: r.gradeCode,
      sheetsCount: r.sheetsCount,
      baseUnitPrice: r.baseUnitPrice,
      offerUnitPrice: r.offerUnitPrice,
      lineTotal: r.lineTotal
    })),
    totalSheets: summary.totalSheets,
    baseTotalAmount: summary.baseTotalAmount,
    bundleTotalPrice: summary.bundleTotalPrice,
    unifiedUnitPrice: summary.unifiedUnitPrice,
    savingsAmount: summary.savingsAmount,
    // Backwards-compatible fields for single-item display
    thkId: first.thkId,
    mm: first.mm,
    direction: first.direction,
    dirAr: first.dirAr,
    gradeId: first.gradeId,
    gradeCode: first.gradeCode,
    basePrice: summary.resolved.length === 1 ? first.baseUnitPrice : +(summary.baseTotalAmount / summary.totalSheets).toFixed(2),
    offerPrice: summary.unifiedUnitPrice,
    discountPct: summary.discountPct,
    validUntil,
    notes,
    active: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: currentUser?.name || 'الشريك'
  });
  cp.updatedAt = nowIso;
  _portalDraftOfferItems = [];

  await saveState(`🔥 إضافة عرض ${isBundle ? 'مجمّع (' + summary.totalSheets + ' قطعة بإجمالي ' + fmtMoney(summary.bundleTotalPrice) + ')' : 'خاص'} على بوابة العملاء: ${title || autoTitle}`);
  await syncAllEnabledClientsToPortalCloud(true);
  sendPortalBackgroundPushToAllEnabled({
    title: isBundle ? '🔥 باقة عرض جديدة من مصنع العاصمة!' : '🔥 عرض سعر خاص من مصنع العاصمة!',
    body: `${title || autoTitle} — بسعر ${fmtMoney(summary.unifiedUnitPrice)} للقطعة${summary.savingsAmount > 0 ? ` (وفر ${fmtMoney(summary.savingsAmount)})` : ''}`,
    url: './portal.html',
    tag: 'offer-' + Date.now()
  }).catch(() => {});
  if (typeof showToast === 'function') showToast('✅ تم نشر العرض ومزامنته وإرسال إشعار فوري لجميع العملاء المفعّلين!', 'success');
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
    sendPortalBackgroundPushToClient(clientObj.id, {
      title: '📦 تم اعتماد طلبيتك في مصنع العاصمة',
      body: `طلبيتك رقم (${nextOrderNo}) بعدد ${totalSheetsCount} قطعة بإجمالي ${fmtMoney(subtotalAmount)} ${createdByExec ? 'جاري تجهيزها بالمخزن الآن!' : 'تم تحويلها للاعتماد النهائي.'}`,
      url: './portal.html',
      tag: `ord-approved-${nextOrderNo}`
    }).catch(() => {});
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

async function fetchEnabledClientsActivitySnapshot() {
  if (!canManageClientPortalFull()) return _portalClientActivityMap;
  const cp = ensureClientPortalConfig();
  const enabledEntries = Object.entries(cp.accounts || {}).filter(([, a]) => a && a.enabled && a.token);
  if (enabledEntries.length === 0) {
    _portalClientActivityMap = {};
    _portalClientPushSubsCountMap = {};
    return _portalClientActivityMap;
  }
  const results = await Promise.all(enabledEntries.map(async ([cid, acc]) => {
    try {
      const [aRes, pRes] = await Promise.all([
        fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/activity.json`, { cache: 'no-store' }),
        fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/pushSubs.json`, { cache: 'no-store' })
      ]);
      const act = aRes.ok ? await aRes.json() : null;
      const pSubs = pRes.ok ? await pRes.json() : null;
      const pushCnt = pSubs && typeof pSubs === 'object' ? Object.keys(pSubs).length : 0;
      return [cid, (act && typeof act === 'object') ? act : null, pushCnt];
    } catch (_) {}
    return [cid, _portalClientActivityMap[cid] || null, _portalClientPushSubsCountMap[cid] || 0];
  }));
  const nextMap = {};
  const nextPushMap = {};
  for (const [cid, act, pCnt] of results) {
    if (act) nextMap[cid] = act;
    nextPushMap[cid] = pCnt;
  }
  _portalClientActivityMap = nextMap;
  _portalClientPushSubsCountMap = nextPushMap;
  return _portalClientActivityMap;
}

function formatPortalRelativeLastSeen(act) {
  if (!act || (!act.lastSeenMs && !act.lastSeenAt)) {
    return { isOnline: false, isActiveToday: false, hasEverLogged: false, label: 'لم يدخل بعد' };
  }
  const ms = Number(act.lastSeenMs || 0) || new Date(act.lastSeenAt).getTime() || 0;
  if (!ms) return { isOnline: false, isActiveToday: false, hasEverLogged: false, label: 'لم يدخل بعد' };
  const diffMs = Math.max(0, Date.now() - ms);
  const diffMin = Math.floor(diffMs / 60000);
  const isOnline = diffMs <= 3 * 60 * 1000;
  const seenDateObj = new Date(ms);
  const nowObj = new Date();
  const isActiveToday = seenDateObj.getFullYear() === nowObj.getFullYear() &&
    seenDateObj.getMonth() === nowObj.getMonth() &&
    seenDateObj.getDate() === nowObj.getDate();

  let label = '';
  if (isOnline) {
    label = 'متصل الآن';
  } else if (diffMin < 60) {
    label = `منذ ${diffMin} دقيقة`;
  } else if (isActiveToday) {
    const hh = seenDateObj.getHours();
    const mm = String(seenDateObj.getMinutes()).padStart(2, '0');
    const ampm = hh >= 12 ? 'م' : 'ص';
    const h12 = (hh % 12) || 12;
    label = `اليوم ${h12}:${mm} ${ampm}`;
  } else {
    const diffDays = Math.floor(diffMs / 86400000);
    label = diffDays === 1 ? 'أمس' : `${seenDateObj.toISOString().slice(0, 10)}`;
  }
  return { isOnline, isActiveToday, hasEverLogged: true, label };
}

function portalAdminNormalizeSearch(str) {
  return String(str || '')
    .replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)])
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

function portalAdminSetAccountsStatusFilter(nextFilter) {
  _portalAdminStatusFilter = nextFilter || 'all';
  const chips = document.querySelectorAll('[data-cpa-status-chip]');
  chips.forEach(btn => {
    const active = btn.getAttribute('data-cpa-status-chip') === _portalAdminStatusFilter;
    btn.classList.toggle('btn-primary', active);
    btn.classList.toggle('btn-outline', !active);
  });
  portalAdminFilterAccountsTable(_portalAdminClientSearch);
}

function portalAdminFilterAccountsTable(rawVal) {
  _portalAdminClientSearch = String(rawVal ?? '');
  const tbody = document.getElementById('cpa-accounts-tbody');
  if (!tbody) return;
  const q = portalAdminNormalizeSearch(_portalAdminClientSearch);
  const qCompact = q.replace(/[\s\-_]/g, '');
  const sf = _portalAdminStatusFilter || 'all';
  const rows = tbody.querySelectorAll('tr[data-cpa-search]');
  let visible = 0;
  rows.forEach(tr => {
    const hay = tr.getAttribute('data-cpa-search') || '';
    const hayCompact = hay.replace(/[\s\-_]/g, '');
    const textMatched = !q || hay.includes(q) || (qCompact.length > 0 && hayCompact.includes(qCompact));
    let statusMatched = true;
    if (sf === 'online') statusMatched = tr.getAttribute('data-cpa-online') === '1';
    else if (sf === 'today') statusMatched = tr.getAttribute('data-cpa-today') === '1';
    else if (sf === 'enabled') statusMatched = tr.getAttribute('data-cpa-enabled') === '1';
    else if (sf === 'never_logged') statusMatched = tr.getAttribute('data-cpa-enabled') === '1' && tr.getAttribute('data-cpa-ever') !== '1';
    const matched = textMatched && statusMatched;
    tr.style.display = matched ? '' : 'none';
    if (matched) visible++;
  });
  const emptyRow = document.getElementById('cpa-accounts-empty-row');
  if (emptyRow) emptyRow.style.display = visible === 0 ? '' : 'none';
  const cntEl = document.getElementById('cpa-accounts-match-cnt');
  if (cntEl) cntEl.textContent = (q || sf !== 'all') ? `نتائج العرض: ${visible} من ${rows.length}` : `إجمالي العملاء: ${rows.length}`;
  const clrBtn = document.getElementById('cpa-accounts-search-clear');
  if (clrBtn) clrBtn.style.display = q ? 'inline-flex' : 'none';
}

async function portalAdminPreviewClientScreen(clientId, initialTab = 'statement') {
  if (!canManageClientPortalFull() && !canReviewClientPortalBankTransfers()) {
    alert('⛔ معاينة شاشة العميل متاحة للشركاء وإدارة الحسابات فقط.');
    return;
  }
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  const cp = ensureClientPortalConfig();
  const acc = cp.accounts[clientId];
  if (!pt || !acc || !acc.enabled || !acc.token) {
    alert('⚠️ يجب تفعيل حساب العميل على البوابة أولاً قبل معاينة شاشته.');
    return;
  }

  try {
    if (typeof showToast === 'function') showToast(`⏳ جاري تحديث ومزامنة كشف حساب (${pt.name}) للمعاينة الحية...`, 'info');
    await syncSingleClientToPortalCloud(clientId);
  } catch (err) {
    console.warn('Preview sync warning:', err);
  }

  const buildPreviewUrl = (tab) => {
    const base = getClientPortalPublicUrl();
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}preview_token=${encodeURIComponent(acc.token)}&preview_tab=${encodeURIComponent(tab || 'statement')}&t=${Date.now()}`;
  };

  const existing = document.getElementById('cpa-client-preview-overlay');
  if (existing) existing.remove();

  const ov = document.createElement('div');
  ov.id = 'cpa-client-preview-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,0.82);display:flex;align-items:center;justify-content:center;padding:12px;';
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };

  const previewUrl = buildPreviewUrl(initialTab);
  ov.innerHTML = `
    <div style="background:#fff;border-radius:16px;width:min(1120px,97vw);height:min(92vh,880px);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.45);border:2.5px solid #0f766e;">
      <div style="background:linear-gradient(135deg,#0f172a,#0f766e);color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <strong style="font-size:1rem;">👁️ معاينة شاشة العميل الحية: [${pt.code || 'CL'}] ${pt.name}</strong>
          <div style="font-size:0.75rem;opacity:0.9;font-weight:700;">هذه بالضبط الشاشة وكشف الحساب والأسعار التي يراها العميل الآن على جهازه (وضع معاينة آمن)</div>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="document.getElementById('cpa-preview-iframe').src='${buildPreviewUrl('statement')}'">📒 كشف الحساب والبالتات</button>
          <button type="button" class="btn btn-sm" style="background:#059669;color:#fff;font-weight:900;" onclick="document.getElementById('cpa-preview-iframe').src='${buildPreviewUrl('prices')}'">💲 جدول الأسعار</button>
          <button type="button" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;" onclick="document.getElementById('cpa-preview-iframe').src='${buildPreviewUrl('orders')}'">🚚 الطلبيات والتتبع</button>
          <a href="${previewUrl}" target="_blank" class="btn btn-sm btn-outline" style="background:#fff;color:#0f172a;font-weight:900;text-decoration:none;">↗️ فتح بصفحة كاملة</a>
          <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="document.getElementById('cpa-client-preview-overlay')?.remove()">✕ إغلاق</button>
        </div>
      </div>
      <iframe id="cpa-preview-iframe" src="${previewUrl}" style="flex:1;width:100%;border:none;background:#f1f5f9;"></iframe>
    </div>
  `;
  document.body.appendChild(ov);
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
// 5B) PHASE 2 ADMIN ACTIONS: BANK TRANSFER APPROVALS & PALLET RETURN NOTICES
// ----------------------------------------------------------------------------
function portalAdminViewTransferReceipt(reqId) {
  const trf = _portalPendingTransfers.find(t => t.reqId === reqId);
  if (!trf || !trf.receiptImageDataUrl) {
    alert('⚠️ لا توجد صورة إيصال مرفقة لهذا الإبلاغ.');
    return;
  }
  const existing = document.getElementById('cpa-receipt-lightbox');
  if (existing) existing.remove();
  const ov = document.createElement('div');
  ov.id = 'cpa-receipt-lightbox';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.86);display:flex;align-items:center;justify-content:center;padding:16px;';
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
  ov.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:92vw;max-height:92vh;overflow:auto;padding:14px;text-align:center;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">
        <strong style="color:#0f766e;">🖼️ صورة إيصال التحويل البنكي — ${trf.clientName || ''} (${fmtMoney(trf.amount || 0)})</strong>
        <button type="button" class="btn btn-sm btn-danger" onclick="document.getElementById('cpa-receipt-lightbox')?.remove()">✕ إغلاق</button>
      </div>
      <img src="${trf.receiptImageDataUrl}" alt="إيصال التحويل البنكي" style="max-width:100%;max-height:76vh;border-radius:10px;border:1.5px solid #cbd5e1;" />
    </div>
  `;
  document.body.appendChild(ov);
}

async function portalAdminApproveBankTransfer(reqId) {
  if (!canReviewClientPortalBankTransfers()) {
    alert('⛔ اعتماد إبلاغات التحويلات البنكية متاح للشركاء (م. عبد المنعم وم. وهدان) ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const trf = _portalPendingTransfers.find(t => t.reqId === reqId);
  if (!trf) return;

  const clientObj = (state?.partners || []).find(p => p && (p.id === trf.clientId || (trf.clientName && p.name && p.name.trim() === String(trf.clientName).trim())));
  if (!clientObj) {
    alert('⚠️ تعذر العثور على ملف العميل في النظام.');
    return;
  }

  const amtEl = document.getElementById(`cpa-trf-amt-${reqId}`);
  const dateEl = document.getElementById(`cpa-trf-date-${reqId}`);
  const bankEl = document.getElementById(`cpa-trf-bank-${reqId}`);
  const accTypeEl = document.getElementById(`cpa-trf-acctype-${reqId}`);
  const refEl = document.getElementById(`cpa-trf-ref-${reqId}`);

  const amount = +Math.max(0, Number(amtEl ? amtEl.value : trf.amount || 0)).toFixed(2);
  const transferDate = (dateEl?.value || trf.transferDate || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10))).slice(0, 10);
  const bankAccountId = String(bankEl ? bankEl.value : (trf.bankAccountId || '')).trim();
  const accountType = (accTypeEl?.value || trf.accountType || 'veneer') === 'pallet_deposit' ? 'pallet_deposit' : 'veneer';
  const referenceNo = String(refEl ? refEl.value : (trf.referenceNo || '')).trim();

  if (amount <= 0) {
    alert('⚠️ يجب أن يكون مبلغ التحويل أكبر من صفر.');
    return;
  }

  const bankAccounts = typeof getCompanyBankAccountsList === 'function' ? getCompanyBankAccountsList() : [];
  const bankAccObj = bankAccountId && typeof getCompanyBankAccountById === 'function'
    ? getCompanyBankAccountById(bankAccountId)
    : bankAccounts.find(b => b && b.id === bankAccountId) || null;

  if (bankAccounts.length > 0 && !bankAccObj) {
    alert('⚠️ يرجى اختيار حساب البنك الذي وصل إليه التحويل من القائمة حتى يظهر في كشف حساب البنك بدقة.');
    return;
  }

  const finalBankName = bankAccObj ? bankAccObj.bankName : (trf.bankName || 'البنك');
  const finalBankAccNo = bankAccObj ? bankAccObj.accountNumber : (trf.bankAccountNumber || '');
  const finalMethod = bankAccObj
    ? `تحويل بنكي — ${bankAccObj.bankName} (${bankAccObj.accountNumber})`
    : `تحويل بنكي${finalBankName ? ' — ' + finalBankName : ''}`;

  const isPallet = accountType === 'pallet_deposit';
  const okConfirm = confirm(
    `✅ تأكيد اعتماد وترحيل التحويل البنكي؟\n` +
    `• العميل: [${clientObj.code || 'CL'}] ${clientObj.name}\n` +
    `• المبلغ: ${fmtMoney(amount)}\n` +
    `• البنك: ${finalBankName}${finalBankAccNo ? ' (' + finalBankAccNo + ')' : ''}\n` +
    `• الحساب: ${isPallet ? '🛡️ حساب تأمين البالتات' : '💵 حساب القشرة (خصم من مديونية العميل)'}\n` +
    `• التاريخ: ${transferDate}`
  );
  if (!okConfirm) return;

  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const yr = transferDate.slice(0, 4);
  const vchPrefix = isPallet ? 'PDEP' : 'BTRF';
  const vchNo = `${vchPrefix}-${yr}-${String((state?.financialTransactions?.length || 0) + 1).padStart(4, '0')}`;

  const newFinTx = {
    id: typeof uid === 'function' ? uid('fin') : ('fin-' + Date.now()),
    voucherNo: vchNo,
    date: transferDate,
    type: isPallet ? 'pallet_deposit_payment' : 'client_payment',
    accountType: isPallet ? 'pallet_deposit' : 'veneer',
    typeLabel: isPallet ? 'حساب تأمين البالتات (تحويل بنكي عبر بوابة العميل)' : 'سند تحصيل تحويل بنكي (بوابة العميل)',
    partnerId: clientObj.id,
    partnerName: clientObj.name,
    description: `${isPallet ? 'تأمين بالتات' : 'سداد دفعة'} بتحويل بنكي عبر بوابة العميل — ${finalBankName}${referenceNo ? ' (مرجع: ' + referenceNo + ')' : ''}${trf.notes ? ' — ' + trf.notes : ''}`,
    totalAmount: amount,
    paidAmount: amount,
    remainingAmount: 0,
    paymentMethod: finalMethod,
    bankAccountId: bankAccObj ? bankAccObj.id : '',
    bankName: finalBankName,
    bankAccountNumber: finalBankAccNo,
    checkNumber: referenceNo,
    portalTransferReqId: reqId,
    createdBy: currentUser?.name || 'الإدارة',
    approvedBy: currentUser?.name || 'الإدارة',
    updatedAt: nowIso
  };

  state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
  state.financialTransactions.unshift(newFinTx);
  state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
  state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + amount).toFixed(2);

  if (typeof autoSyncClientPaymentToTreasuryAndPartnerCustody === 'function') {
    autoSyncClientPaymentToTreasuryAndPartnerCustody(newFinTx, clientObj, null);
  }

  const cp = ensureClientPortalConfig();
  cp.processedTransferIds[reqId] = {
    status: 'approved',
    voucherNo: vchNo,
    finTxId: newFinTx.id,
    amount,
    processedAt: nowIso,
    processedBy: currentUser?.name || 'الإدارة'
  };
  cp.updatedAt = nowIso;

  try {
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/bank_transfers/${reqId}.json`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'approved',
        voucherNo: vchNo,
        approvedAmount: amount,
        approvedBankName: finalBankName,
        approvedBy: currentUser?.name || 'الإدارة',
        processedAt: nowIso
      })
    }).catch(() => {});

    // Update client's personal bankTransferHistory AND refresh their live Account Statement immediately!
    const acc = cp.accounts[clientObj.id];
    if (acc && acc.token) {
      let hist = [];
      try {
        const hRes = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/bankTransferHistory.json`);
        if (hRes.ok) {
          const hd = await hRes.json();
          if (Array.isArray(hd)) hist = hd;
          else if (hd && typeof hd === 'object') hist = Object.values(hd).filter(Boolean);
        }
      } catch (_) {}
      const idx = hist.findIndex(x => x && x.reqId === reqId);
      const upd = {
        reqId,
        date: transferDate,
        amount,
        bankName: finalBankName,
        referenceNo,
        accountType,
        status: 'approved',
        statusLabel: `✅ معتمد ومُرحّل في حسابك (سند ${vchNo})`,
        voucherNo: vchNo,
        processedAt: nowIso
      };
      if (idx >= 0) hist[idx] = { ...hist[idx], ...upd };
      else hist.unshift(upd);
      await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/bankTransferHistory.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(hist.slice(0, 25))
      }).catch(() => {});
      await syncSingleClientToPortalCloud(clientObj.id).catch(() => {});
    }

    _portalPendingTransfers = _portalPendingTransfers.filter(t => t.reqId !== reqId);
    sendPortalBackgroundPushToClient(clientObj.id, {
      title: '💳✅ تم اعتماد تحويلك البنكي وترحيله في حسابك',
      body: `تم اعتماد تحويلك بقيمة ${fmtMoney(amount)} إلى (${finalBankName}) برقم سند (${vchNo}) وتحديث كشف حسابك الآن.`,
      url: './portal.html',
      tag: `trf-ok-${reqId}`
    }).catch(() => {});
    await saveState(`🌐💳 اعتماد وترحيل تحويل بنكي من بوابة العميل (${clientObj.code} - ${clientObj.name}) بقيمة ${fmtMoney(amount)} إلى (${finalBankName}) — سند ${vchNo}`);
    if (typeof showToast === 'function') {
      showToast(`✅ تم اعتماد التحويل البنكي (${fmtMoney(amount)}) وترحيله لكشف حساب (${clientObj.name}) ولحساب (${finalBankName})!`, 'success');
    }
    fetchPortalPendingQueues(true).finally(renderClientPortalAdminModalBody);
  } catch (err) {
    alert('❌ حدث خطأ أثناء اعتماد التحويل: ' + (err?.message || err));
  }
}

async function portalAdminRejectBankTransfer(reqId) {
  if (!canReviewClientPortalBankTransfers()) return;
  const trf = _portalPendingTransfers.find(t => t.reqId === reqId);
  if (!trf) return;
  const reason = prompt(`❌ اكتب سبب رفض إبلاغ التحويل البنكي للعميل (${trf.clientName || ''}):`, 'لم يظهر المبلغ في كشف حساب البنك بعد، يرجى مراجعة الإيصال والتواصل مع الحسابات');
  if (reason === null) return;

  const cp = ensureClientPortalConfig();
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  cp.processedTransferIds[reqId] = {
    status: 'rejected',
    reason,
    processedAt: nowIso,
    processedBy: currentUser?.name || 'الإدارة'
  };
  cp.updatedAt = nowIso;

  await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/bank_transfers/${reqId}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'rejected', reason, rejectedBy: currentUser?.name || 'الإدارة', processedAt: nowIso })
  }).catch(() => {});

  const acc = cp.accounts[trf.clientId];
  if (acc && acc.token) {
    let hist = [];
    try {
      const hRes = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/bankTransferHistory.json`);
      if (hRes.ok) {
        const hd = await hRes.json();
        if (Array.isArray(hd)) hist = hd;
        else if (hd && typeof hd === 'object') hist = Object.values(hd).filter(Boolean);
      }
    } catch (_) {}
    const idx = hist.findIndex(x => x && x.reqId === reqId);
    const upd = {
      reqId,
      date: trf.transferDate || '',
      amount: Number(trf.amount || 0),
      bankName: trf.bankName || '',
      status: 'rejected',
      statusLabel: `❌ مرفوض${reason ? ' — ' + reason : ''}`,
      reason,
      processedAt: nowIso
    };
    if (idx >= 0) hist[idx] = { ...hist[idx], ...upd };
    else hist.unshift(upd);
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/bankTransferHistory.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(hist.slice(0, 25))
    }).catch(() => {});
  }

  _portalPendingTransfers = _portalPendingTransfers.filter(t => t.reqId !== reqId);
  sendPortalBackgroundPushToClient(trf.clientId, {
    title: '⚠️ بخصوص إبلاغ التحويل البنكي',
    body: `تعذر اعتماد التحويل المبلّغ عنه بقيمة ${fmtMoney(trf.amount || 0)}${reason ? ' — ' + reason : ''}`,
    url: './portal.html',
    tag: `trf-rej-${reqId}`
  }).catch(() => {});
  await saveState(`🌐❌ رفض إبلاغ تحويل بنكي من بوابة العميل (${trf.clientName || ''}) — السبب: ${reason || '—'}`);
  fetchPortalPendingQueues(true).finally(renderClientPortalAdminModalBody);
}

async function portalAdminHandlePalletReturn(reqId, recordReceivedNow = false) {
  if (!canViewClientPortalPalletNotices()) return;
  const notice = _portalPendingPalletReturns.find(p => p.reqId === reqId);
  if (!notice) return;

  const clientObj = (state?.partners || []).find(p => p && (p.id === notice.clientId || (notice.clientName && p.name && p.name.trim() === String(notice.clientName).trim())));
  const cntEl = document.getElementById(`cpa-pal-cnt-${reqId}`);
  const finalCount = Math.max(1, Math.round(Number(cntEl ? cntEl.value : notice.palletsCount || 0)));
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const today = typeof todayStr === 'function' ? todayStr() : nowIso.slice(0, 10);

  if (recordReceivedNow) {
    if (!clientObj) {
      alert('⚠️ تعذر العثور على ملف العميل لتسجيل استلام البالتات.');
      return;
    }
    if (!confirm(`🪵 تأكيد استلام عدد (${finalCount}) طبلية خشبية فعلياً من العميل (${clientObj.name}) وخصمها من عهدته فوراً؟`)) return;
    state.palletMovements = Array.isArray(state.palletMovements) ? state.palletMovements : [];
    state.palletMovements.unshift({
      id: typeof uid === 'function' ? uid('pm') : ('pm-' + Date.now()),
      date: today,
      clientId: clientObj.id,
      clientCode: clientObj.code || 'CL',
      clientName: clientObj.name,
      deliveredCount: 0,
      receivedCount: finalCount,
      carPlateNumber: notice.carPlateNumber || '',
      driverName: notice.driverName || '',
      notes: `🪵 استلام فعلي لعدد (${finalCount}) طبلية مرتجعة بناءً على إشعار بوابة العميل${notice.notes ? ' — ' + notice.notes : ''}`,
      createdBy: currentUser?.name || 'المخزن',
      createdAt: nowIso,
      updatedAt: nowIso
    });
  }

  const newStatus = recordReceivedNow ? 'completed' : 'acknowledged';
  const statusLabel = recordReceivedNow
    ? `✅ تم استلام (${finalCount}) طبلية بالمخزن وتحديث رصيدك`
    : `👍 تم استلام الإشعار وإبلاغ أمين المخزن بالانتظار`;

  const cp = ensureClientPortalConfig();
  cp.processedPalletReturnIds[reqId] = {
    status: newStatus,
    palletsCount: finalCount,
    processedAt: nowIso,
    processedBy: currentUser?.name || 'المصنع'
  };
  cp.updatedAt = nowIso;

  await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/pallet_returns/${reqId}.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus, palletsCount: finalCount, processedBy: currentUser?.name || 'المصنع', processedAt: nowIso })
  }).catch(() => {});

  const acc = clientObj ? cp.accounts[clientObj.id] : cp.accounts[notice.clientId];
  if (acc && acc.token) {
    let list = [];
    try {
      const r = await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/pallets/returnNotices.json`);
      if (r.ok) {
        const d = await r.json();
        if (Array.isArray(d)) list = d;
        else if (d && typeof d === 'object') list = Object.values(d).filter(Boolean);
      }
    } catch (_) {}
    const idx = list.findIndex(x => x && x.reqId === reqId);
    const upd = { reqId, palletsCount: finalCount, status: newStatus, statusLabel, processedAt: nowIso };
    if (idx >= 0) list[idx] = { ...list[idx], ...upd };
    else list.unshift(upd);
    await fetch(`${CLIENT_PORTAL_FIREBASE_BASE}/clients/${acc.token}/pallets/returnNotices.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(list.slice(0, 20))
    }).catch(() => {});
    if (clientObj) await syncSingleClientToPortalCloud(clientObj.id).catch(() => {});
  }

  _portalPendingPalletReturns = _portalPendingPalletReturns.filter(p => p.reqId !== reqId);
  if (clientObj) {
    sendPortalBackgroundPushToClient(clientObj.id, {
      title: recordReceivedNow ? '🪵✅ تم استلام البالتات المرتجعة بالمخزن' : '🪵👍 تم استلام إشعار إرجاع البالتات',
      body: statusLabel,
      url: './portal.html',
      tag: `pal-${reqId}`
    }).catch(() => {});
  }
  await saveState(recordReceivedNow
    ? `🪵✅ استلام فعلي لعدد (${finalCount}) طبلية مرتجعة من العميل (${notice.clientName}) عبر إشعار بوابة العملاء`
    : `🪵👍 تأكيد استلام إشعار إرجاع (${finalCount}) طبلية من العميل (${notice.clientName})`
  );
  if (typeof showToast === 'function') showToast(statusLabel, 'success');
  fetchPortalPendingQueues(true).finally(renderClientPortalAdminModalBody);
}

// ----------------------------------------------------------------------------
// 6) ADMIN MODAL UI (6 TABS: ACCOUNTS / REGISTRATIONS / OFFERS / ORDERS / BANK TRANSFERS / PALLET RETURNS)
// ----------------------------------------------------------------------------
function openClientPortalAdminModal(initialTab = '') {
  if (!canAccessClientPortalAdminAny()) {
    alert('⛔ ليس لديك صلاحية الدخول لإدارة بوابة العملاء.');
    return;
  }
  const isPartner = canManageClientPortalFull();
  const canOrds = canViewClientPortalOrders();
  const canTrfs = canReviewClientPortalBankTransfers();

  if (initialTab) {
    _portalAdminActiveTab = initialTab;
  } else if (!isPartner && !canOrds && !canTrfs) {
    _portalAdminActiveTab = 'pallet_returns';
  } else if (canTrfs && _portalPendingTransfers.length > 0) {
    _portalAdminActiveTab = 'transfers';
  } else if (canOrds && _portalPendingOrders.length > 0) {
    _portalAdminActiveTab = 'orders';
  } else if (isPartner && _portalPendingRegistrations.length > 0) {
    _portalAdminActiveTab = 'registrations';
  } else if (_portalPendingPalletReturns.length > 0) {
    _portalAdminActiveTab = 'pallet_returns';
  } else if (!isPartner) {
    _portalAdminActiveTab = canTrfs ? 'transfers' : 'orders';
  }

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div id="client-portal-admin-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1140px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #0f766e;padding-bottom:10px;margin-bottom:10px;">
          <div>
            <div class="card-title" style="color:#0f766e;font-size:1.14rem;">
              🌐 إدارة بوابة عملاء مصنع العاصمة (B2B Portal — معزولة أمنياً)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              حسابات العملاء، التكويد الجديد، العروض، الطلبيات الواردة، إبلاغات التحويلات البنكية (بصور الإيصالات)، وإشعارات إرجاع البالتات
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${isPartner ? `<button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;font-weight:900;" onclick="portalAdminBroadcastCustomPush()">🔔 إرسال إشعار فوري للعملاء</button>` : ''}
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

  Promise.all([
    fetchPortalPendingQueues(true),
    fetchEnabledClientsActivitySnapshot()
  ]).finally(() => {
    renderClientPortalAdminModalBody();
  });
}

function renderClientPortalAdminModalBody() {
  const body = document.getElementById('cpa-modal-body');
  if (!body) return;

  const isPartner = canManageClientPortalFull();
  const canOrds = canViewClientPortalOrders();
  const canTrfs = canReviewClientPortalBankTransfers();
  const canPals = canViewClientPortalPalletNotices();
  const cp = ensureClientPortalConfig();
  const clients = (Array.isArray(state?.partners) ? state.partners : [])
    .filter(p => p && p.type !== 'supplier')
    .slice()
    .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));
  const enabledCnt = clients.filter(c => cp.accounts[c.id]?.enabled).length;
  const activeOffersCnt = (cp.offers || []).filter(o => o && o.active !== false).length;

  // Enforce allowed active tab for current user's role
  if (_portalAdminActiveTab === 'accounts' && !isPartner) _portalAdminActiveTab = canTrfs ? 'transfers' : 'pallet_returns';
  if (_portalAdminActiveTab === 'registrations' && !isPartner) _portalAdminActiveTab = canTrfs ? 'transfers' : 'pallet_returns';
  if (_portalAdminActiveTab === 'offers' && !isPartner) _portalAdminActiveTab = canTrfs ? 'transfers' : 'pallet_returns';
  if (_portalAdminActiveTab === 'orders' && !canOrds) _portalAdminActiveTab = 'pallet_returns';
  if (_portalAdminActiveTab === 'transfers' && !canTrfs) _portalAdminActiveTab = canOrds ? 'orders' : 'pallet_returns';

  const tabsHtml = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;align-items:center;justify-content:space-between;">
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        ${isPartner ? `
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'accounts' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="_portalAdminActiveTab='accounts';renderClientPortalAdminModalBody();">
            👥 حسابات العملاء (${enabledCnt}/${clients.length})
          </button>
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'registrations' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingRegistrations.length > 0 ? 'border-color:#dc2626;color:' + (_portalAdminActiveTab === 'registrations' ? '#fff' : '#dc2626') + ';' : ''}" onclick="_portalAdminActiveTab='registrations';renderClientPortalAdminModalBody();">
            🆕 تسجيل جدد (${_portalPendingRegistrations.length})
          </button>
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'offers' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="_portalAdminActiveTab='offers';renderClientPortalAdminModalBody();">
            🔥 العروض (${activeOffersCnt})
          </button>
        ` : ''}
        ${canOrds ? `
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'orders' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingOrders.length > 0 ? 'border-color:#d97706;color:' + (_portalAdminActiveTab === 'orders' ? '#fff' : '#b45309') + ';' : ''}" onclick="_portalAdminActiveTab='orders';renderClientPortalAdminModalBody();">
            📦 طلبيات واردة (${_portalPendingOrders.length})
          </button>
        ` : ''}
        ${canTrfs ? `
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'transfers' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingTransfers.length > 0 ? 'border-color:#7c3aed;color:' + (_portalAdminActiveTab === 'transfers' ? '#fff' : '#6d28d9') + ';' : ''}" onclick="_portalAdminActiveTab='transfers';renderClientPortalAdminModalBody();">
            💳 تحويلات بنكية (${_portalPendingTransfers.length})
          </button>
        ` : ''}
        ${canPals ? `
          <button type="button" class="btn btn-sm ${_portalAdminActiveTab === 'pallet_returns' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;${_portalPendingPalletReturns.length > 0 ? 'border-color:#0f766e;color:' + (_portalAdminActiveTab === 'pallet_returns' ? '#fff' : '#0f766e') + ';' : ''}" onclick="_portalAdminActiveTab='pallet_returns';renderClientPortalAdminModalBody();">
            🪵 إرجاع بالتات (${_portalPendingPalletReturns.length})
          </button>
        ` : ''}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="Promise.all([fetchPortalPendingQueues(true), fetchEnabledClientsActivitySnapshot()]).finally(renderClientPortalAdminModalBody)">🔄 تحديث</button>
        ${(isPartner || canTrfs) ? `
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#047857,#0f766e);color:#fff;font-weight:900;" onclick="syncAllEnabledClientsToPortalCloud(false)">
            ☁️ مزامنة الحسابات والأسعار الآن
          </button>
        ` : ''}
      </div>
    </div>
  `;

  let contentHtml = '';

  // TAB 1: CLIENT ACCOUNTS + LIVE CLIENT ACTIVITY / ONLINE PRESENCE
  if (_portalAdminActiveTab === 'accounts' && isPartner) {
    const qNorm = portalAdminNormalizeSearch(_portalAdminClientSearch);
    const qCompact = qNorm.replace(/[\s\-_]/g, '');
    const sf = _portalAdminStatusFilter || 'all';
    let initVisibleCount = 0;

    // Live presence stats across all enabled clients
    const onlineClients = [];
    let activeTodayCount = 0;
    let everLoggedCount = 0;
    let neverLoggedEnabledCount = 0;

    const enrichedClients = clients.map(c => {
      const acc = cp.accounts[c.id] || {};
      const isEn = Boolean(acc.enabled);
      const act = _portalClientActivityMap[c.id] || null;
      const meta = formatPortalRelativeLastSeen(act);
      if (isEn) {
        if (meta.isOnline) onlineClients.push(c);
        if (meta.isActiveToday) activeTodayCount++;
        if (meta.hasEverLogged) everLoggedCount++;
        else neverLoggedEnabledCount++;
      }
      return { c, acc, isEn, act, meta };
    });

    // Sort online & active clients first when viewing default list so Partners see active clients right at the top
    enrichedClients.sort((a, b) => {
      const rank = (x) => x.meta.isOnline ? 0 : x.meta.isActiveToday ? 1 : x.isEn ? 2 : 3;
      const dr = rank(a) - rank(b);
      if (dr !== 0) return dr;
      return String(a.c.code || a.c.name || '').localeCompare(String(b.c.code || b.c.name || ''), 'ar');
    });

    const rowsHtml = enrichedClients.map(({ c, acc, isEn, act, meta }) => {
      const pinVal = acc.pin || '';
      const discVal = Number(acc.discountPct || 0);
      const hay = portalAdminNormalizeSearch(`${c.code || ''} ${c.name || ''} ${c.phone || ''} ${c.city || ''} ${c.taxCardNumber || ''}`);
      const hayCompact = hay.replace(/[\s\-_]/g, '');
      const textMatched = !qNorm || hay.includes(qNorm) || (qCompact.length > 0 && hayCompact.includes(qCompact));
      let statusMatched = true;
      if (sf === 'online') statusMatched = meta.isOnline;
      else if (sf === 'today') statusMatched = meta.isActiveToday;
      else if (sf === 'enabled') statusMatched = isEn;
      else if (sf === 'never_logged') statusMatched = isEn && !meta.hasEverLogged;
      const isMatched = textMatched && statusMatched;
      if (isMatched) initVisibleCount++;

      const pushSubCnt = Number(_portalClientPushSubsCountMap[c.id] || 0);
      const pushPillHtml = isEn
        ? (pushSubCnt > 0
            ? `<div style="font-size:0.67rem;color:#15803d;font-weight:900;margin-top:2px;">🔔 إشعارات خلفية (${pushSubCnt} جهاز)</div>`
            : `<div style="font-size:0.66rem;color:#94a3b8;font-weight:700;margin-top:2px;">🔕 بانتظار فتح التطبيق</div>`)
        : '';

      const activityCellHtml = !isEn
        ? `<span style="font-size:0.74rem;color:var(--text-muted);">—</span>`
        : meta.isOnline
          ? `
            <div><span class="badge" style="background:#16a34a;color:#fff;font-weight:900;">🟢 متصل الآن</span></div>
            <div style="font-size:0.71rem;color:#0f766e;font-weight:800;margin-top:2px;">${act?.lastTabLabel || 'البوابة'} | ${act?.device || '📱'}</div>
            <div style="font-size:0.69rem;color:var(--text-muted);font-weight:700;">دخول: ${act?.loginCount || 1} مرة</div>
            ${pushPillHtml}
          `
          : meta.hasEverLogged
            ? `
              <div style="font-size:0.75rem;font-weight:900;color:${meta.isActiveToday ? '#0369a1' : '#475569'};">🕒 ${meta.label}</div>
              <div style="font-size:0.7rem;color:var(--text-muted);font-weight:700;">${act?.lastTabLabel || '—'} | ${act?.device || ''}</div>
              <div style="font-size:0.69rem;color:#0f766e;font-weight:800;">دخول: ${act?.loginCount || 1} مرة</div>
              ${pushPillHtml}
            `
            : `<span style="font-size:0.74rem;color:#b45309;font-weight:800;">😴 لم يدخل بعد</span>${pushPillHtml}`;

      return `
        <tr data-cpa-search="${hay.replace(/"/g, '&quot;')}" data-cpa-enabled="${isEn ? '1' : '0'}" data-cpa-online="${meta.isOnline ? '1' : '0'}" data-cpa-today="${meta.isActiveToday ? '1' : '0'}" data-cpa-ever="${meta.hasEverLogged ? '1' : '0'}" style="${meta.isOnline ? 'background:rgba(22,163,74,0.12);' : isEn ? 'background:rgba(16,185,129,0.05);' : ''}${isMatched ? '' : 'display:none;'}">
          <td><strong>${c.code || 'CL'}</strong></td>
          <td style="text-align:right;">
            <strong>${c.name}</strong>
            <div style="font-size:0.74rem;color:var(--text-muted);" dir="ltr">${c.phone || 'بدون رقم موبايل'}</div>
          </td>
          <td>${activityCellHtml}</td>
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
                <button type="button" class="btn btn-sm" style="background:#7c3aed;color:#fff;font-weight:900;padding:3px 8px;" onclick="portalAdminPreviewClientScreen('${c.id}', 'statement')" title="معاينة شاشة العميل وكشف حسابه الحقيقي كما يراه العميل بالضبط">
                  👁️ معاينة
                </button>
                <button type="button" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;padding:3px 7px;" onclick="portalAdminBroadcastCustomPush('${c.id}')" title="إرسال إشعار فوري لشاشة قفل موبايل هذا العميل">
                  🔔
                </button>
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
    }).join('');

    contentHtml = `
      <!-- LIVE CLIENT ACTIVITY KPI STRIP -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:10px;">
        <div style="background:rgba(22,163,74,0.1);border:1.5px solid #16a34a;border-radius:10px;padding:8px 11px;">
          <div style="font-size:0.74rem;font-weight:800;color:#166534;">🟢 متصلون الآن (أونلاين)</div>
          <div style="font-size:1.25rem;font-weight:900;color:#15803d;">${onlineClients.length} عميل</div>
        </div>
        <div style="background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;border-radius:10px;padding:8px 11px;">
          <div style="font-size:0.74rem;font-weight:800;color:#0369a1;">📅 نشطون اليوم</div>
          <div style="font-size:1.25rem;font-weight:900;color:#0284c7;">${activeTodayCount} عميل</div>
        </div>
        <div style="background:rgba(15,118,110,0.08);border:1.5px solid #0f766e;border-radius:10px;padding:8px 11px;">
          <div style="font-size:0.74rem;font-weight:800;color:#0f766e;">✅ دخلوا البوابة فعلياً</div>
          <div style="font-size:1.25rem;font-weight:900;color:#0f766e;">${everLoggedCount} / ${enabledCnt} مفعّل</div>
        </div>
        <div style="background:rgba(217,119,6,0.08);border:1.5px solid #d97706;border-radius:10px;padding:8px 11px;">
          <div style="font-size:0.74rem;font-weight:800;color:#92400e;">😴 مفعّل ولم يدخل بعد</div>
          <div style="font-size:1.25rem;font-weight:900;color:#b45309;">${neverLoggedEnabledCount} عميل</div>
        </div>
      </div>

      ${onlineClients.length > 0 ? `
        <div style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:10px;padding:7px 11px;margin-bottom:10px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
          <strong style="font-size:0.8rem;color:#166534;">🟢 المتصلون حالياً على التطبيق:</strong>
          ${onlineClients.map(oc => `
            <button type="button" class="btn btn-sm" style="background:#16a34a;color:#fff;font-weight:900;padding:2px 9px;border-radius:999px;font-size:0.76rem;" onclick="portalAdminPreviewClientScreen('${oc.id}', 'statement')" title="اضغط لمعاينة شاشته">
              ${oc.name} (${_portalClientActivityMap[oc.id]?.lastTabLabel || 'متصل'})
            </button>
          `).join('')}
        </div>
      ` : ''}

      <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap;">
        <input id="cpa-accounts-search-input" type="text" class="form-control" style="max-width:290px;font-weight:800;" placeholder="🔍 ابحث باسم العميل أو الكود أو الموبايل..." value="${String(_portalAdminClientSearch || '').replace(/"/g, '&quot;')}" oninput="portalAdminFilterAccountsTable(this.value)" />
        <button id="cpa-accounts-search-clear" type="button" class="btn btn-sm btn-outline" style="display:${qNorm ? 'inline-flex' : 'none'};font-weight:900;" onclick="const i=document.getElementById('cpa-accounts-search-input');if(i){i.value='';i.focus();}portalAdminFilterAccountsTable('');">✕</button>
        <div style="display:flex;gap:4px;flex-wrap:wrap;">
          <button type="button" data-cpa-status-chip="all" class="btn btn-sm ${sf === 'all' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;font-size:0.74rem;" onclick="portalAdminSetAccountsStatusFilter('all')">الكل (${clients.length})</button>
          <button type="button" data-cpa-status-chip="online" class="btn btn-sm ${sf === 'online' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;font-size:0.74rem;" onclick="portalAdminSetAccountsStatusFilter('online')">🟢 متصل الآن (${onlineClients.length})</button>
          <button type="button" data-cpa-status-chip="today" class="btn btn-sm ${sf === 'today' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;font-size:0.74rem;" onclick="portalAdminSetAccountsStatusFilter('today')">📅 نشط اليوم (${activeTodayCount})</button>
          <button type="button" data-cpa-status-chip="enabled" class="btn btn-sm ${sf === 'enabled' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;font-size:0.74rem;" onclick="portalAdminSetAccountsStatusFilter('enabled')">✅ مفعّل (${enabledCnt})</button>
          <button type="button" data-cpa-status-chip="never_logged" class="btn btn-sm ${sf === 'never_logged' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;font-size:0.74rem;" onclick="portalAdminSetAccountsStatusFilter('never_logged')">😴 لم يدخل (${neverLoggedEnabledCount})</button>
        </div>
        <small id="cpa-accounts-match-cnt" style="color:#0f766e;font-weight:900;margin-right:auto;">${(qNorm || sf !== 'all') ? `نتائج العرض: ${initVisibleCount} من ${clients.length}` : `إجمالي العملاء: ${clients.length}`}</small>
      </div>
      <div class="table-responsive" style="max-height:50vh;overflow-y:auto;border:1.5px solid var(--border-color);border-radius:10px;">
        <table style="font-size:0.82rem;margin:0;" data-no-auto-total="1">
          <thead>
            <tr>
              <th>الكود</th>
              <th>العميل / الموبايل</th>
              <th style="min-width:140px;">النشاط وآخر ظهور</th>
              <th>الحالة</th>
              <th style="width:100px;">الرقم السري (PIN)</th>
              <th style="width:78px;">خصم %</th>
              <th style="width:285px;">إجراءات</th>
            </tr>
          </thead>
          <tbody id="cpa-accounts-tbody">
            ${rowsHtml}
            <tr id="cpa-accounts-empty-row" style="display:${initVisibleCount === 0 ? '' : 'none'};">
              <td colspan="7" style="padding:18px;font-weight:800;color:var(--text-muted);">لا يوجد عميل مطابق لبحثك أو الفلتر المختار</td>
            </tr>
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

  // TAB 3: SPECIAL & MULTI-ITEM BUNDLE OFFERS MANAGER
  else if (_portalAdminActiveTab === 'offers' && isPartner) {
    const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
    const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
    const draftItems = ensurePortalDraftOfferItems();
    const pMode = _portalDraftOfferPricingMode || 'unified_unit';
    const defaultValid = (() => {
      const d = new Date(); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10);
    })();

    contentHtml = `
      <form onsubmit="portalAdminAddOffer(event)" style="background:rgba(245,158,11,0.08);border:2px solid #d97706;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div style="font-weight:900;color:#92400e;">🔥 إنشاء عرض خاص أو باقة مجمّعة (صنف واحد أو أكثر من جودة وتخانة بعدد قطع محدد)</div>
          <button type="button" class="btn btn-sm" style="background:#0f766e;color:#fff;font-weight:900;" onclick="portalAdminAddOfferDraftRow()">➕ إضافة صنف آخر للعرض</button>
        </div>

        <div class="table-responsive" style="margin-bottom:10px;">
          <table style="font-size:0.82rem;margin:0;background:var(--bg-surface);" data-no-auto-total="1">
            <thead>
              <tr>
                <th style="width:36px;">#</th>
                <th>التخانة والاتجاه</th>
                <th>الجودة</th>
                <th style="width:110px;">عدد القطع</th>
                <th style="width:100px;">سعر الجدول</th>
                ${pMode === 'per_item' ? '<th style="width:115px;">سعر العرض للقطعة</th>' : ''}
                <th style="width:46px;">حذف</th>
              </tr>
            </thead>
            <tbody>
              ${draftItems.map((row, idx) => {
                const tObj = thks.find(t => t && t.id === row.thkId) || thks[0];
                const baseP = (tObj && row.gradeId && typeof getCellUnitPrice === 'function')
                  ? Number(getCellUnitPrice(tObj.id, row.gradeId, tObj.mm, tObj.direction) || 0) : 0;
                return `
                  <tr>
                    <td><strong>${idx + 1}</strong></td>
                    <td>
                      <select class="form-control" style="font-weight:800;padding:4px 6px;" onchange="portalAdminUpdateOfferDraftRow(${idx},'thkId',this.value)">
                        ${thks.map(t => `<option value="${t.id}" ${t.id === row.thkId ? 'selected' : ''}>${t.mm} مم (${t.direction === 'sada' ? 'سدا' : 'قص'})</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <select class="form-control" style="font-weight:800;padding:4px 6px;" onchange="portalAdminUpdateOfferDraftRow(${idx},'gradeId',this.value)">
                        ${grades.map(g => `<option value="${g.id}" ${g.id === row.gradeId ? 'selected' : ''}>${g.code || g.name}</option>`).join('')}
                      </select>
                    </td>
                    <td>
                      <input type="number" min="1" class="form-control" style="font-weight:900;text-align:center;padding:4px 6px;" value="${row.sheetsCount || 500}" oninput="portalAdminUpdateOfferDraftRow(${idx},'sheetsCount',this.value)" required />
                    </td>
                    <td id="cpa-off-row-base-${idx}" style="font-weight:800;color:#64748b;">${baseP > 0 ? fmtMoney(baseP) : 'غير مسعّر'}</td>
                    ${pMode === 'per_item' ? `
                      <td>
                        <input type="number" step="0.5" min="1" class="form-control" style="font-weight:900;text-align:center;padding:4px 6px;border-color:#059669;" value="${row.customPrice || ''}" placeholder="ج.م" oninput="portalAdminUpdateOfferDraftRow(${idx},'customPrice',this.value)" required />
                      </td>
                    ` : ''}
                    <td>
                      ${draftItems.length > 1
                        ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;" onclick="portalAdminRemoveOfferDraftRow(${idx})">✕</button>`
                        : '—'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
          <strong style="font-size:0.8rem;color:#92400e;">طريقة تسعير العرض:</strong>
          <button type="button" class="btn btn-sm ${pMode === 'unified_unit' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="portalAdminSetOfferPricingMode('unified_unit')">💰 سعر موحّد للقطعة (الوش)</button>
          <button type="button" class="btn btn-sm ${pMode === 'bundle_total' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="portalAdminSetOfferPricingMode('bundle_total')">📦 سعر إجمالي للباقة كلها</button>
          <button type="button" class="btn btn-sm ${pMode === 'per_item' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="portalAdminSetOfferPricingMode('per_item')">🎯 سعر مختلف لكل صنف</button>
        </div>

        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;margin-bottom:10px;">
          ${pMode === 'unified_unit' ? `
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.78rem;font-weight:900;color:#047857;">💰 السعر الموحّد للقطعة (ج.م) *</label>
              <input id="cpa-off-unified-price" type="number" step="0.5" min="1" class="form-control" style="font-weight:900;border-color:#059669;" placeholder="مثال: 120" oninput="portalAdminRefreshOfferLivePreview()" required />
            </div>
          ` : pMode === 'bundle_total' ? `
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.78rem;font-weight:900;color:#047857;">📦 السعر الإجمالي للباقة كلها (ج.م) *</label>
              <input id="cpa-off-bundle-total" type="number" step="1" min="1" class="form-control" style="font-weight:900;border-color:#059669;" placeholder="مثال: 120000" oninput="portalAdminRefreshOfferLivePreview()" required />
            </div>
          ` : ''}
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">ساري حتى تاريخ</label>
            <input id="cpa-off-valid" type="date" class="form-control" value="${defaultValid}" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">عنوان العرض (اختياري)</label>
            <input id="cpa-off-title" type="text" class="form-control" placeholder="مثال: عرض الـ 1000 وش مجمّع" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.76rem;font-weight:800;">ملاحظة / شرط (اختياري)</label>
            <input id="cpa-off-notes" type="text" class="form-control" placeholder="ساري في حالة الكاش فقط" />
          </div>
        </div>

        <div id="cpa-off-live-preview" style="background:#f0fdfa;border:2px solid #0f766e;border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:0.82rem;font-weight:800;color:#0f172a;">
          ${portalAdminBuildOfferGuideHtml(portalAdminComputeDraftOfferSummary())}
        </div>

        <div style="text-align:left;">
          <button type="submit" class="btn" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;font-weight:900;">🔥 نشر العرض على البوابة الآن</button>
        </div>
      </form>

      ${(cp.offers || []).length === 0
        ? `<div style="text-align:center;padding:20px;color:var(--text-muted);font-weight:800;">لا توجد عروض منشورة حالياً.</div>`
        : `
          <div class="table-responsive">
            <table style="font-size:0.83rem;" data-no-auto-total="1">
              <thead><tr><th>العنوان</th><th>الأصناف والكميات</th><th>سعر القطعة</th><th>إجمالي الباقة</th><th>ساري حتى</th><th>الحالة</th><th>إجراء</th></tr></thead>
              <tbody>
                ${cp.offers.map(o => {
                  const hasItems = Array.isArray(o.items) && o.items.length > 0;
                  const itemsHtml = hasItems
                    ? o.items.map(it => `<div style="font-size:0.78rem;">• <strong>${it.sheetsCount} قطعة</strong> — ${it.mm} مم (${it.dirAr}) — <span class="badge badge-info">${it.gradeCode}</span>${o.pricingMode === 'per_item' ? ` (${fmtMoney(it.offerUnitPrice)})` : ''}</div>`).join('')
                    : `<strong>${o.mm} مم (${o.dirAr}) — ${o.gradeCode}</strong>`;
                  return `
                    <tr style="${o.active === false ? 'opacity:0.5;' : ''}">
                      <td style="text-align:right;">
                        <strong>${o.title}</strong>
                        ${o.isBundle ? ' <span class="badge badge-warning">📦 باقة مجمّعة</span>' : ''}
                        ${o.notes ? `<div style="font-size:0.73rem;color:var(--text-muted);">${o.notes}</div>` : ''}
                      </td>
                      <td style="text-align:right;">${itemsHtml}</td>
                      <td style="font-weight:900;color:#047857;">
                        ${fmtMoney(o.unifiedUnitPrice || o.offerPrice)}
                        ${o.discountPct > 0 ? `<div style="font-size:0.72rem;color:#15803d;">وفر ${o.discountPct}%</div>` : ''}
                      </td>
                      <td style="font-weight:900;color:#0f766e;">
                        ${o.bundleTotalPrice > 0 ? `${fmtMoney(o.bundleTotalPrice)}<div style="font-size:0.72rem;color:var(--text-muted);">(${o.totalSheets} قطعة)</div>` : 'حسب الكمية'}
                      </td>
                      <td>${o.validUntil || 'مفتوح'}</td>
                      <td>${o.active !== false ? '<span class="badge badge-success">ساري ✅</span>' : '<span class="badge badge-warning">متوقف</span>'}</td>
                      <td>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center;">
                          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-weight:900;" onclick="portalAdminOpenOfferWhatsAppModal('${o.id}')" title="إرسال العرض واتساب لعملاء محددين">📲 إرسال واتساب</button>
                          <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminToggleOrDeleteOffer('${o.id}', false)">${o.active !== false ? '⏸️ إيقاف' : '▶️ تفعيل'}</button>
                          <button type="button" class="btn btn-sm btn-danger" onclick="portalAdminToggleOrDeleteOffer('${o.id}', true)">🗑️</button>
                        </div>
                        ${Number(o.lastWaSentCount || 0) > 0 ? `<div style="font-size:0.7rem;color:#15803d;font-weight:800;margin-top:3px;">✅ أُرسل لـ ${o.lastWaSentCount} عميل</div>` : ''}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
    `;
  }

  // TAB 4: INCOMING PORTAL ORDERS (PARTNERS + ACCOUNTS MANAGER + ACCOUNTANT)
  else if (_portalAdminActiveTab === 'orders' && canOrds) {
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

  // TAB 5: BANK TRANSFER NOTIFICATIONS WITH RECEIPT PHOTOS (PARTNERS + ACCOUNTS MANAGER + ACCOUNTANT!)
  else if (_portalAdminActiveTab === 'transfers' && canTrfs) {
    const bankAccs = typeof getCompanyBankAccountsList === 'function' ? getCompanyBankAccountsList() : [];
    contentHtml = _portalPendingTransfers.length === 0
      ? `<div style="text-align:center;padding:30px;background:var(--bg-elevated);border-radius:10px;font-weight:800;color:var(--text-muted);">✅ لا توجد إبلاغات تحويلات بنكية جديدة بانتظار المراجعة حالياً.</div>`
      : `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${_portalPendingTransfers.map(trf => {
            const matchedBankId = trf.bankAccountId || (bankAccs.find(b => b.bankName && trf.bankName && b.bankName.includes(trf.bankName))?.id || '');
            return `
              <div style="background:rgba(124,58,237,0.06);border:2px solid #7c3aed;border-radius:12px;padding:12px 14px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
                  <div style="flex:1;min-width:250px;">
                    <div style="font-size:1.02rem;font-weight:900;color:#5b21b6;">
                      💳 إبلاغ تحويل بنكي من: [${trf.clientCode || 'CL'}] ${trf.clientName || '—'}
                    </div>
                    <div style="font-size:0.84rem;font-weight:800;margin-top:4px;">
                      💰 المبلغ المبلّغ عنه: <strong style="color:#047857;font-size:0.96rem;">${fmtMoney(trf.amount || 0)}</strong> | 🏦 البنك: <strong>${trf.bankName || '—'}</strong>
                    </div>
                    <div style="font-size:0.8rem;color:var(--text-muted);font-weight:700;margin-top:3px;">
                      📅 تاريخ التحويل: <strong>${trf.transferDate || '—'}</strong> | 🔢 مرجع: <strong dir="ltr">${trf.referenceNo || '—'}</strong> | 📱 <span dir="ltr">${trf.clientPhone || '—'}</span>
                    </div>
                    ${trf.notes ? `<div style="font-size:0.8rem;color:#92400e;font-weight:800;margin-top:4px;">📝 ملاحظة العميل: ${trf.notes}</div>` : ''}
                    <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin-top:10px;">
                      <div>
                        <label style="font-size:0.72rem;font-weight:900;margin:0;">المبلغ المعتمد (ج.م)</label>
                        <input id="cpa-trf-amt-${trf.reqId}" type="number" step="0.01" min="1" class="form-control" style="font-weight:900;padding:4px 7px;" value="${Number(trf.amount || 0)}" />
                      </div>
                      <div>
                        <label style="font-size:0.72rem;font-weight:900;margin:0;">تاريخ التحصيل</label>
                        <input id="cpa-trf-date-${trf.reqId}" type="date" class="form-control" style="font-weight:800;padding:4px 7px;" value="${String(trf.transferDate || (typeof todayStr === 'function' ? todayStr() : '')).slice(0, 10)}" />
                      </div>
                      <div>
                        <label style="font-size:0.72rem;font-weight:900;margin:0;">حساب البنك المستلم</label>
                        <select id="cpa-trf-bank-${trf.reqId}" class="form-control" style="font-weight:800;padding:4px 7px;">
                          <option value="">— اختر حساب البنك —</option>
                          ${bankAccs.map(b => `<option value="${b.id}" ${b.id === matchedBankId ? 'selected' : ''}>${b.bankName} (${b.accountNumber || ''})</option>`).join('')}
                        </select>
                      </div>
                      <div>
                        <label style="font-size:0.72rem;font-weight:900;margin:0;">نوع الحساب</label>
                        <select id="cpa-trf-acctype-${trf.reqId}" class="form-control" style="font-weight:800;padding:4px 7px;">
                          <option value="veneer" ${(trf.accountType || 'veneer') === 'veneer' ? 'selected' : ''}>💵 سداد حساب قشرة</option>
                          <option value="pallet_deposit" ${trf.accountType === 'pallet_deposit' ? 'selected' : ''}>🛡️ تأمين بالتات</option>
                        </select>
                      </div>
                      <div>
                        <label style="font-size:0.72rem;font-weight:900;margin:0;">رقم مرجع / إيصال</label>
                        <input id="cpa-trf-ref-${trf.reqId}" type="text" dir="ltr" class="form-control" style="font-weight:800;padding:4px 7px;" value="${String(trf.referenceNo || '').replace(/"/g, '&quot;')}" />
                      </div>
                    </div>
                  </div>
                  <div style="display:flex;flex-direction:column;align-items:center;gap:6px;min-width:170px;">
                    ${trf.receiptImageDataUrl ? `
                      <img src="${trf.receiptImageDataUrl}" alt="صورة الإيصال" onclick="portalAdminViewTransferReceipt('${trf.reqId}')" style="width:155px;height:115px;object-fit:cover;border-radius:10px;border:2px solid #7c3aed;cursor:pointer;" title="اضغط لتكبير صورة الإيصال" />
                      <button type="button" class="btn btn-sm btn-outline" style="width:100%;font-weight:900;border-color:#7c3aed;color:#6d28d9;" onclick="portalAdminViewTransferReceipt('${trf.reqId}')">🔍 تكبير الإيصال</button>
                    ` : `<div style="padding:14px;border:1.5px dashed #94a3b8;border-radius:10px;font-size:0.76rem;color:#64748b;font-weight:800;">بدون صورة إيصال</div>`}
                    <button type="button" class="btn btn-success" style="width:100%;font-weight:900;" onclick="portalAdminApproveBankTransfer('${trf.reqId}')">✅ اعتماد وترحيل للبنك والعميل</button>
                    <button type="button" class="btn btn-danger btn-sm" style="width:100%;font-weight:900;" onclick="portalAdminRejectBankTransfer('${trf.reqId}')">❌ رفض الإبلاغ</button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
  }

  // TAB 6: PALLET RETURN NOTICES (PARTNERS + ACCOUNTS + WAREHOUSE + ADMIN MANAGER!)
  else {
    contentHtml = _portalPendingPalletReturns.length === 0
      ? `<div style="text-align:center;padding:30px;background:var(--bg-elevated);border-radius:10px;font-weight:800;color:var(--text-muted);">✅ لا توجد إشعارات إرجاع بالتات خشبية من العملاء حالياً.</div>`
      : `
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${_portalPendingPalletReturns.map(p => `
            <div style="background:rgba(15,118,110,0.06);border:2px solid #0f766e;border-radius:12px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div>
                <div style="font-size:1rem;font-weight:900;color:#0f766e;">🪵 إشعار إرجاع بالتات من: [${p.clientCode || 'CL'}] ${p.clientName || '—'}</div>
                <div style="font-size:0.84rem;font-weight:800;margin-top:4px;">
                  العدد المبلّغ عنه: <strong style="color:#b45309;">${p.palletsCount || 0} طبلية</strong> | 📅 التاريخ المتوقع: <strong>${p.expectedDate || 'السيارة القادمة'}</strong>
                </div>
                <div style="font-size:0.8rem;color:var(--text-muted);font-weight:700;margin-top:2px;">
                  🚚 السيارة: <strong>${p.carPlateNumber || 'غير محددة'}</strong> | 👤 السائق: <strong>${p.driverName || '—'}</strong> | 📱 <span dir="ltr">${p.clientPhone || '—'}</span>
                </div>
                ${p.notes ? `<div style="font-size:0.8rem;color:#92400e;font-weight:800;margin-top:3px;">📝 ملاحظة العميل: ${p.notes}</div>` : ''}
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;min-width:210px;">
                <div style="display:flex;align-items:center;gap:6px;">
                  <label style="font-size:0.74rem;font-weight:900;margin:0;white-space:nowrap;">العدد الفعلي:</label>
                  <input id="cpa-pal-cnt-${p.reqId}" type="number" min="1" class="form-control" style="font-weight:900;text-align:center;padding:3px 6px;" value="${Number(p.palletsCount || 1)}" />
                </div>
                <button type="button" class="btn btn-success btn-sm" style="font-weight:900;" onclick="portalAdminHandlePalletReturn('${p.reqId}', true)">🪵✅ تم الاستلام الفعلي وخصم من العهدة</button>
                <button type="button" class="btn btn-outline btn-sm" style="font-weight:900;border-color:#0284c7;color:#0369a1;" onclick="portalAdminHandlePalletReturn('${p.reqId}', false)">👍 تأكيد الإشعار (في انتظار السيارة)</button>
              </div>
            </div>
          `).join('')}
        </div>
      `;
  }

  body.innerHTML = tabsHtml + contentHtml;
}

// ----------------------------------------------------------------------------
// 7) TARGETED WHATSAPP OFFER SENDER (SEND OFFER TO SPECIFIC SELECTED CLIENTS)
// ----------------------------------------------------------------------------
let _cpaWaOfferModalState = {
  offerId: '',
  sourceTab: 'wa_contacts', // 'wa_contacts' | 'erp_clients' | 'manual_ext'
  selectedIds: new Set(),
  selectedWaKeys: new Set(),
  selectedExternalPhones: new Set(),
  waContacts: [],
  waContactsLoading: false,
  waContactsError: '',
  search: '',
  filter: 'with_phone', // 'with_phone' | 'portal_enabled' | 'all'
  includePortalLink: true,
  includePosterImage: true,
  posterMode: 'auto', // 'auto' | 'discount' | 'perk'
  perkHeadline: '',
  perkSubline: '',
  perkTag: '',
  sending: false,
  lastReportHtml: ''
};

function portalAdminDecodeVcfValue(val, isQp) {
  let s = String(val || '').trim();
  if (!isQp) return s;
  try {
    const clean = s.replace(/=\r?\n/g, '');
    const bytes = [];
    for (let i = 0; i < clean.length; i++) {
      if (clean[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(clean.slice(i + 1, i + 3))) {
        bytes.push(parseInt(clean.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(clean.charCodeAt(i));
      }
    }
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes)).trim();
  } catch (_) {
    return s;
  }
}

function portalAdminParseVcfContacts(vcfText) {
  const unfolded = String(vcfText || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const out = [];
  const seen = new Set();
  for (const card of cards) {
    const lines = card.split('\n');
    let fn = '';
    const phones = [];
    for (const rawLine of lines) {
      const idx = rawLine.indexOf(':');
      if (idx < 0) continue;
      const meta = rawLine.slice(0, idx).toUpperCase();
      const val = rawLine.slice(idx + 1);
      const isQp = meta.includes('QUOTED-PRINTABLE');
      if (/^(FN|N)(;|$)/.test(meta) && !fn) {
        const dec = portalAdminDecodeVcfValue(val, isQp).replace(/;+/g, ' ').trim();
        if (dec) fn = dec;
      } else if (/^TEL(;|$)/.test(meta)) {
        const norm = portalNormalizePhone(val);
        if (norm.length >= 10) phones.push(norm);
      }
    }
    for (const ph of phones) {
      if (seen.has(ph)) continue;
      seen.add(ph);
      out.push({ key: ph, phone: ph, jid: '', name: fn || '', notify: '', displayName: fn || ph, hasSavedName: Boolean(fn) });
    }
  }
  return out;
}

function portalAdminGetExternalWaContacts() {
  const cp = ensureClientPortalConfig();
  if (!Array.isArray(cp.externalWaContacts)) cp.externalWaContacts = [];
  return cp.externalWaContacts;
}

function portalAdminParseExternalPhoneLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) return null;
  const ascii = line.replace(/[٠-٩]/g, ch => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(ch)]);
  const phoneMatch = ascii.match(/(?:\+?20|0020)?\s*0?1[0125][\d\s\-]{8,12}|\+?\d[\d\s\-]{8,15}/);
  if (!phoneMatch) return null;
  const norm = portalNormalizePhone(phoneMatch[0]);
  if (norm.length < 10) return null;
  let name = line.replace(phoneMatch[0], '').replace(/[-–—:|،,/]+/g, ' ').trim();
  return { name, phone: norm };
}

function portalAdminFormatPlainNum(n) {
  const num = +Number(n || 0).toFixed(2);
  const hasDec = Math.abs(num - Math.round(num)) > 0.001;
  return num.toLocaleString('en-US', { minimumFractionDigits: hasDec ? 2 : 0, maximumFractionDigits: hasDec ? 2 : 0 });
}

function portalAdminBuildOfferWhatsAppText(offer, includePortalLink = true) {
  if (!offer) return '';
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const lines = [
    `السادة / {اسم_العميل}`,
    `تحية طيبة من ${factoryName}`,
    '',
    `عرض خاص: ${offer.title || 'عرض أسعار خاص'}`
  ];

  const hasItems = Array.isArray(offer.items) && offer.items.length > 0;
  if (hasItems) {
    lines.push('تفاصيل العرض:');
    for (const it of offer.items) {
      const qty = Number(it.sheetsCount || 0);
      const dirTxt = it.dirAr || (it.direction === 'sada' ? 'سدا' : 'قص');
      const unitP = Number(it.offerUnitPrice || offer.unifiedUnitPrice || offer.offerPrice || 0);
      const lineTot = Number(it.lineTotal || (qty * unitP));
      lines.push(
        `- ${portalAdminFormatPlainNum(qty)} وش   ${it.mm} مم (${dirTxt})   ${it.gradeCode}` +
        (unitP > 0 ? `   بسعر ${portalAdminFormatPlainNum(unitP)} جنيه   اجمالي ${portalAdminFormatPlainNum(lineTot)} جنيه` : '')
      );
    }
    if (Number(offer.bundleTotalPrice || 0) > 0) {
      lines.push(`اجمالي العرض (${portalAdminFormatPlainNum(offer.totalSheets || 0)} وش): ${portalAdminFormatPlainNum(offer.bundleTotalPrice)} جنيه`);
    } else if (Number(offer.unifiedUnitPrice || offer.offerPrice || 0) > 0) {
      lines.push(`السعر الموحد للوش: ${portalAdminFormatPlainNum(offer.unifiedUnitPrice || offer.offerPrice)} جنيه`);
    }
  } else {
    const dirTxt = offer.dirAr || (offer.direction === 'sada' ? 'سدا' : 'قص');
    lines.push(`الصنف: ${offer.mm} مم (${dirTxt}) — جودة ${offer.gradeCode}`);
    lines.push(`سعر العرض: ${portalAdminFormatPlainNum(offer.offerPrice || offer.unifiedUnitPrice || 0)} جنيه للوش`);
  }

  const isPerkTitle = /نقل|توصيل|شحن|مجان|هدي|تسهيل/i.test(`${offer.title || ''} ${offer.notes || ''}`);
  if (Number(offer.discountPct || 0) >= 2 && !isPerkTitle) {
    lines.push(`نسبة التوفير: ${portalAdminFormatPlainNum(offer.discountPct)}%`);
  }
  if (offer.validUntil) {
    const m = String(offer.validUntil).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const dStr = m ? `${m[3]}/${m[2]}/${m[1]}` : offer.validUntil;
    lines.push(`العرض ساري حتى تاريخ ${dStr}`);
  }
  if (offer.notes) {
    lines.push(`ملاحظات: ${offer.notes}`);
  }
  if (includePortalLink) {
    lines.push('');
    lines.push(`للطلب المباشر عبر بوابة العملاء: ${getClientPortalPublicUrl()}`);
  }
  return lines.join('\n');
}

function portalAdminGetWaOfferClientsList() {
  const cp = ensureClientPortalConfig();
  const partners = Array.isArray(state?.partners) ? state.partners : [];
  const q = String(_cpaWaOfferModalState.search || '').trim().toLowerCase();
  const flt = _cpaWaOfferModalState.filter || 'with_phone';

  return partners
    .filter(p => p && p.type === 'client')
    .map(p => {
      const acc = cp.accounts?.[p.id] || {};
      const normPhone = portalNormalizePhone(p.phone || '');
      const hasValidPhone = normPhone.length >= 10;
      const waDigits = normPhone.startsWith('0') ? `20${normPhone.slice(1)}` : normPhone;
      return {
        id: p.id,
        code: p.code || '',
        name: p.name || 'عميل بدون اسم',
        phone: p.phone || '',
        normPhone,
        waDigits,
        hasValidPhone,
        portalEnabled: Boolean(acc.enabled && acc.token)
      };
    })
    .filter(c => {
      if (flt === 'with_phone' && !c.hasValidPhone) return false;
      if (flt === 'portal_enabled' && !c.portalEnabled) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.normPhone.includes(q)
      );
    })
    .sort((a, b) => {
      if (a.portalEnabled !== b.portalEnabled) return a.portalEnabled ? -1 : 1;
      if (a.hasValidPhone !== b.hasValidPhone) return a.hasValidPhone ? -1 : 1;
      return a.name.localeCompare(b.name, 'ar');
    });
}

function portalAdminGetFilteredWaContacts() {
  const list = Array.isArray(_cpaWaOfferModalState.waContacts) ? _cpaWaOfferModalState.waContacts : [];
  const q = String(_cpaWaOfferModalState.search || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter(c =>
    String(c.displayName || '').toLowerCase().includes(q) ||
    String(c.name || '').toLowerCase().includes(q) ||
    String(c.notify || '').toLowerCase().includes(q) ||
    String(c.phone || '').toLowerCase().includes(q)
  );
}

function portalAdminRefreshWaOfferClientRows() {
  const listEl = document.getElementById('cpa-wa-client-list');
  const extListEl = document.getElementById('cpa-wa-ext-list');
  const countEl = document.getElementById('cpa-wa-selected-count');
  const sendBtn = document.getElementById('cpa-wa-send-btn');
  const waTabBadge = document.getElementById('cpa-wa-tab-contacts-cnt');
  if (!listEl) return;

  const selReg = _cpaWaOfferModalState.selectedIds.size;
  const selWa = _cpaWaOfferModalState.selectedWaKeys.size;
  const selExt = _cpaWaOfferModalState.selectedExternalPhones.size;
  const totalSel = selReg + selWa + selExt;
  if (waTabBadge) waTabBadge.textContent = `${(_cpaWaOfferModalState.waContacts || []).length}`;
  if (countEl) countEl.textContent = `${totalSel}`;
  if (sendBtn) {
    sendBtn.disabled = _cpaWaOfferModalState.sending || totalSel === 0;
    sendBtn.textContent = _cpaWaOfferModalState.sending
      ? '⏳ جاري الإرسال عبر السيرفر السحابي...'
      : `📲 إرسال العرض واتساب للمحددين الآن (${totalSel} عميل)`;
  }

  const tab = _cpaWaOfferModalState.sourceTab || 'wa_contacts';
  const erpFiltersRow = document.getElementById('cpa-wa-erp-filters');
  const waToolsRow = document.getElementById('cpa-wa-contacts-tools');
  const manualBox = document.getElementById('cpa-wa-manual-box');
  if (erpFiltersRow) erpFiltersRow.style.display = tab === 'erp_clients' ? 'flex' : 'none';
  if (waToolsRow) waToolsRow.style.display = tab === 'wa_contacts' ? 'flex' : 'none';
  if (manualBox) manualBox.style.display = tab === 'manual_ext' ? 'flex' : 'none';
  listEl.style.display = tab === 'manual_ext' ? 'none' : 'block';

  document.querySelectorAll('[data-cpa-wa-src]').forEach(btn => {
    const isAct = btn.getAttribute('data-cpa-wa-src') === tab;
    btn.className = `btn btn-sm ${isAct ? 'btn-primary' : 'btn-outline'}`;
  });

  if (tab === 'wa_contacts') {
    if (_cpaWaOfferModalState.waContactsLoading) {
      listEl.innerHTML = `<div style="padding:24px;text-align:center;color:#0369a1;font-weight:800;">⏳ جاري سحب جهات اتصال واتسابك من السيرفر السحابي...</div>`;
      return;
    }
    const visibleWa = portalAdminGetFilteredWaContacts();
    if (visibleWa.length === 0) {
      const totalLoaded = (_cpaWaOfferModalState.waContacts || []).length;
      listEl.innerHTML = totalLoaded === 0
        ? `<div style="padding:18px;text-align:center;color:var(--text-muted);font-weight:800;line-height:1.7;">
            ${_cpaWaOfferModalState.waContactsError ? `<div style="color:#dc2626;margin-bottom:6px;">⚠️ ${_cpaWaOfferModalState.waContactsError}</div>` : ''}
            لم يتم سحب أسماء من واتسابك بعد.<br/>
            اضغط <strong>🔄 مزامنة الأسماء من واتسابي</strong> بالأعلى، أو استورد ملف جهات الاتصال (<code>.vcf</code>) من موبايلك مرة واحدة.
          </div>`
        : `<div style="padding:18px;text-align:center;color:var(--text-muted);font-weight:800;">لا توجد جهة اتصال مطابقة للبحث.</div>`;
      return;
    }
    listEl.innerHTML = visibleWa.slice(0, 300).map(c => {
      const checked = _cpaWaOfferModalState.selectedWaKeys.has(c.key);
      const escName = String(c.displayName || c.phone || 'بدون اسم').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const escPhone = String(c.phone || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeKey = String(c.key || '').replace(/'/g, "\\'");
      return `
        <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-bottom:1px solid var(--border);cursor:pointer;background:${checked ? 'rgba(22,163,74,0.12)' : 'transparent'};">
          <span style="display:flex;align-items:center;gap:8px;min-width:0;">
            <input type="checkbox" ${checked ? 'checked' : ''} onchange="portalAdminToggleWaContactPick('${safeKey}', this.checked)" style="width:17px;height:17px;accent-color:#16a34a;cursor:pointer;" />
            <span style="min-width:0;">
              <strong style="font-size:0.86rem;color:var(--text);">${escName}</strong>
              ${c.hasSavedName ? `<span class="badge badge-success" style="font-size:0.64rem;padding:1px 5px;margin-right:4px;">واتسابي</span>` : ''}
              ${escPhone ? `<div style="font-size:0.74rem;color:#0f766e;font-weight:700;" dir="ltr">${escPhone}</div>` : ''}
            </span>
          </span>
          ${c.phone ? `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#16a34a;color:#15803d;" onclick="event.preventDefault();event.stopPropagation();portalAdminOpenExternalManualWa('${escPhone}')" title="فتح محادثة واتساب يدوي">💬</button>` : ''}
        </label>
      `;
    }).join('') + (visibleWa.length > 300 ? `<div style="padding:8px;text-align:center;font-size:0.74rem;color:var(--text-muted);font-weight:800;">يظهر أول 300 اسم — اكتب في البحث لتضييق النتائج فوراً (الإجمالي ${visibleWa.length}).</div>` : '');
    return;
  }

  if (tab === 'manual_ext') {
    const extAll = portalAdminGetExternalWaContacts();
    if (extListEl) {
      if (extAll.length === 0) {
        extListEl.innerHTML = `<div style="font-size:0.76rem;color:var(--text-muted);padding:12px;text-align:center;font-weight:700;">لا توجد أرقام يدوية مضافة بعد — أضف أي رقم بالأعلى.</div>`;
      } else {
        extListEl.innerHTML = extAll.map(ec => {
          const checked = _cpaWaOfferModalState.selectedExternalPhones.has(ec.phone);
          const escName = String(ec.name || 'عميل خارجي').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const escPhone = String(ec.phone || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return `
            <label style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-bottom:1px solid var(--border);cursor:pointer;background:${checked ? 'rgba(217,119,6,0.12)' : 'transparent'};">
              <span style="display:flex;align-items:center;gap:7px;min-width:0;">
                <input type="checkbox" ${checked ? 'checked' : ''} onchange="portalAdminToggleWaOfferExternal('${ec.phone}', this.checked)" style="width:16px;height:16px;accent-color:#d97706;cursor:pointer;" />
                <span style="min-width:0;">
                  <strong style="font-size:0.84rem;color:var(--text);">${escName}</strong>
                  <div style="font-size:0.74rem;color:#b45309;font-weight:700;" dir="ltr">${escPhone}</div>
                </span>
              </span>
              <span style="display:flex;gap:4px;">
                <button type="button" class="btn btn-sm btn-outline" style="padding:1px 6px;font-size:0.7rem;border-color:#16a34a;color:#15803d;" onclick="event.preventDefault();event.stopPropagation();portalAdminOpenExternalManualWa('${ec.phone}')" title="فتح محادثة واتساب يدوي">💬</button>
                <button type="button" class="btn btn-sm btn-outline" style="padding:1px 6px;font-size:0.7rem;color:#dc2626;border-color:#fca5a5;" onclick="event.preventDefault();event.stopPropagation();portalAdminDeleteExternalWaContact('${ec.phone}')" title="حذف الرقم">✕</button>
              </span>
            </label>
          `;
        }).join('');
      }
    }
    return;
  }

  const visible = portalAdminGetWaOfferClientsList();
  if (visible.length === 0) {
    listEl.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted);font-weight:800;">لا يوجد عملاء مطابقين للبحث الحالي.</div>`;
    return;
  }

  listEl.innerHTML = visible.map(c => {
    const checked = _cpaWaOfferModalState.selectedIds.has(c.id);
    const escName = String(c.name || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escPhone = String(c.phone || 'بدون رقم').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `
      <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-bottom:1px solid var(--border);cursor:${c.hasValidPhone ? 'pointer' : 'not-allowed'};background:${checked ? 'rgba(22,163,74,0.10)' : 'transparent'};opacity:${c.hasValidPhone ? '1' : '0.55'};">
        <span style="display:flex;align-items:center;gap:8px;min-width:0;">
          <input type="checkbox" ${checked ? 'checked' : ''} ${c.hasValidPhone ? '' : 'disabled'} onchange="portalAdminToggleWaOfferClient('${c.id}', this.checked)" style="width:17px;height:17px;accent-color:#16a34a;cursor:pointer;" />
          <span style="min-width:0;">
            <strong style="font-size:0.86rem;color:var(--text);">${escName}</strong>
            ${c.code ? `<span style="font-size:0.72rem;color:var(--text-muted);margin-right:4px;">[${c.code}]</span>` : ''}
            ${c.portalEnabled ? `<span class="badge badge-info" style="font-size:0.66rem;padding:1px 5px;margin-right:4px;">بوابة</span>` : ''}
            <div style="font-size:0.74rem;color:${c.hasValidPhone ? '#0f766e' : '#dc2626'};font-weight:700;" dir="ltr">${escPhone}</div>
          </span>
        </span>
        ${c.hasValidPhone ? `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#16a34a;color:#15803d;" onclick="event.preventDefault();event.stopPropagation();portalAdminOpenSingleManualWa('${c.id}')" title="فتح محادثة واتساب يدوي لهذا العميل فقط">💬 يدوي</button>` : ''}
      </label>
    `;
  }).join('');
}

window.portalAdminSwitchWaOfferSourceTab = function (tab) {
  _cpaWaOfferModalState.sourceTab = tab || 'wa_contacts';
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminToggleWaContactPick = function (key, isChecked) {
  if (isChecked) _cpaWaOfferModalState.selectedWaKeys.add(key);
  else _cpaWaOfferModalState.selectedWaKeys.delete(key);
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminLoadMyWaContacts = async function (forceSync = false) {
  _cpaWaOfferModalState.waContactsLoading = true;
  _cpaWaOfferModalState.waContactsError = '';
  portalAdminRefreshWaOfferClientRows();
  try {
    const fn = forceSync ? window.syncMyWhatsAppContactsFromBridge : window.fetchMyWhatsAppContactsFromBridge;
    if (typeof fn !== 'function') {
      throw new Error('موديول جسر الواتساب غير محمّل — اعمل تحديث للصفحة.');
    }
    let res = await fn();
    if (!forceSync && res && res.ok && (!res.contacts || res.contacts.length === 0) && typeof window.syncMyWhatsAppContactsFromBridge === 'function') {
      res = await window.syncMyWhatsAppContactsFromBridge();
    }
    const bridgeContacts = Array.isArray(res?.contacts) ? res.contacts : [];
    // Merge any locally cached VCF contacts if previously imported
    let localVcf = [];
    try {
      const raw = localStorage.getItem('cpa_wa_vcf_contacts_v1');
      if (raw) localVcf = JSON.parse(raw);
    } catch (_) {}
    const byKey = new Map();
    for (const c of [...localVcf, ...bridgeContacts]) {
      if (c && c.key) byKey.set(c.key, c);
    }
    _cpaWaOfferModalState.waContacts = Array.from(byKey.values()).sort((a, b) =>
      String(a.displayName || '').localeCompare(String(b.displayName || ''), 'ar')
    );
    if (!res?.ok && _cpaWaOfferModalState.waContacts.length === 0) {
      _cpaWaOfferModalState.waContactsError = res?.error || 'تعذر الاتصال بالسيرفر السحابي';
    } else if (forceSync) {
      showToast(`✅ تم تحديث جهات اتصال واتسابك (${_cpaWaOfferModalState.waContacts.length} اسم)`, 'success');
    }
  } catch (err) {
    _cpaWaOfferModalState.waContactsError = err.message || 'خطأ في سحب الأسماء';
  } finally {
    _cpaWaOfferModalState.waContactsLoading = false;
    portalAdminRefreshWaOfferClientRows();
  }
};

window.portalAdminImportVcfFile = function (inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = portalAdminParseVcfContacts(reader.result || '');
      if (parsed.length === 0) {
        showToast('⚠️ لم يتم العثور على أرقام صالحة داخل الملف.', 'warning');
        return;
      }
      try {
        localStorage.setItem('cpa_wa_vcf_contacts_v1', JSON.stringify(parsed));
      } catch (_) {}
      const byKey = new Map();
      for (const c of [...(_cpaWaOfferModalState.waContacts || []), ...parsed]) {
        if (c && c.key) byKey.set(c.key, c);
      }
      _cpaWaOfferModalState.waContacts = Array.from(byKey.values()).sort((a, b) =>
        String(a.displayName || '').localeCompare(String(b.displayName || ''), 'ar')
      );
      portalAdminRefreshWaOfferClientRows();
      showToast(`✅ تم استيراد ${parsed.length} جهة اتصال من الملف بنجاح!`, 'success');
    } catch (err) {
      showToast(`❌ خطأ قراءة الملف: ${err.message}`, 'warning');
    } finally {
      if (inputEl) inputEl.value = '';
    }
  };
  reader.readAsText(file, 'UTF-8');
};

window.portalAdminToggleWaOfferClient = function (clientId, isChecked) {
  if (isChecked) _cpaWaOfferModalState.selectedIds.add(clientId);
  else _cpaWaOfferModalState.selectedIds.delete(clientId);
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminToggleWaOfferExternal = function (phone, isChecked) {
  if (isChecked) _cpaWaOfferModalState.selectedExternalPhones.add(phone);
  else _cpaWaOfferModalState.selectedExternalPhones.delete(phone);
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminAddSingleExternalWaContact = function () {
  const nameInput = document.getElementById('cpa-wa-ext-name');
  const phoneInput = document.getElementById('cpa-wa-ext-phone');
  const rawPhone = String(phoneInput?.value || '').trim();
  const norm = portalNormalizePhone(rawPhone);
  if (norm.length < 10) {
    showToast('⚠️ أدخل رقم موبايل صحيح (مثال: 01012345678)', 'warning');
    return;
  }
  const cleanName = String(nameInput?.value || '').trim() || 'عميلنا العزيز';
  const list = portalAdminGetExternalWaContacts();
  const existing = list.find(x => x && x.phone === norm);
  if (existing) {
    if (nameInput?.value?.trim()) existing.name = cleanName;
  } else {
    list.unshift({ phone: norm, name: cleanName, addedAt: new Date().toISOString() });
  }
  _cpaWaOfferModalState.selectedExternalPhones.add(norm);
  if (typeof saveState === 'function') saveState();
  if (nameInput) nameInput.value = '';
  if (phoneInput) phoneInput.value = '';
  portalAdminRefreshWaOfferClientRows();
  showToast(`✅ تم إضافة وتحديد ${cleanName} (${norm})`, 'success');
};

window.portalAdminAddBulkExternalWaContacts = function () {
  const ta = document.getElementById('cpa-wa-ext-bulk');
  const raw = String(ta?.value || '').trim();
  if (!raw) {
    showToast('⚠️ الصق رقماً واحداً على الأقل.', 'warning');
    return;
  }
  const parts = raw.split(/[\n\r،,;]+/).map(s => s.trim()).filter(Boolean);
  const list = portalAdminGetExternalWaContacts();
  let added = 0;
  for (const part of parts) {
    const parsed = portalAdminParseExternalPhoneLine(part);
    if (!parsed) continue;
    const existing = list.find(x => x && x.phone === parsed.phone);
    if (existing) {
      if (parsed.name) existing.name = parsed.name;
    } else {
      list.unshift({ phone: parsed.phone, name: parsed.name || 'عميلنا العزيز', addedAt: new Date().toISOString() });
    }
    _cpaWaOfferModalState.selectedExternalPhones.add(parsed.phone);
    added++;
  }
  if (added === 0) {
    showToast('⚠️ لم يتم التعرف على أرقام موبايل صالحة في النص.', 'warning');
    return;
  }
  if (typeof saveState === 'function') saveState();
  if (ta) ta.value = '';
  portalAdminRefreshWaOfferClientRows();
  showToast(`✅ تم إضافة وتحديد ${added} رقم غير مكود بنجاح!`, 'success');
};

window.portalAdminDeleteExternalWaContact = function (phone) {
  const cp = ensureClientPortalConfig();
  cp.externalWaContacts = (cp.externalWaContacts || []).filter(x => x && x.phone !== phone);
  _cpaWaOfferModalState.selectedExternalPhones.delete(phone);
  if (typeof saveState === 'function') saveState();
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminOpenExternalManualWa = function (phone) {
  const list = portalAdminGetExternalWaContacts();
  const ec = list.find(x => x && x.phone === phone);
  const norm = portalNormalizePhone(phone);
  if (norm.length < 10) return;
  const waNum = norm.startsWith('0') ? `20${norm.slice(1)}` : norm;
  const rawTxt = document.getElementById('cpa-wa-msg-text')?.value || '';
  const finalTxt = rawTxt.replace(/\{اسم_العميل\}|\{clientName\}/g, ec?.name || 'عميلنا العزيز');
  window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(finalTxt)}`, '_blank', 'noopener');
};

window.portalAdminSetWaOfferSearch = function (val) {
  _cpaWaOfferModalState.search = String(val || '');
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminSetWaOfferFilter = function (flt) {
  _cpaWaOfferModalState.filter = flt || 'with_phone';
  document.querySelectorAll('[data-cpa-wa-flt]').forEach(btn => {
    const active = btn.getAttribute('data-cpa-wa-flt') === _cpaWaOfferModalState.filter;
    btn.className = `btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`;
  });
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminSelectVisibleWaOfferClients = function (selectAll) {
  if (!selectAll) {
    _cpaWaOfferModalState.selectedIds.clear();
    _cpaWaOfferModalState.selectedWaKeys.clear();
    _cpaWaOfferModalState.selectedExternalPhones.clear();
    portalAdminRefreshWaOfferClientRows();
    return;
  }
  const tab = _cpaWaOfferModalState.sourceTab || 'wa_contacts';
  if (tab === 'wa_contacts') {
    portalAdminGetFilteredWaContacts().slice(0, 300).forEach(c => {
      if (c && c.key) _cpaWaOfferModalState.selectedWaKeys.add(c.key);
    });
  } else if (tab === 'manual_ext') {
    portalAdminGetExternalWaContacts().forEach(ec => {
      if (ec && ec.phone) _cpaWaOfferModalState.selectedExternalPhones.add(ec.phone);
    });
  } else {
    portalAdminGetWaOfferClientsList().forEach(c => {
      if (c.hasValidPhone) _cpaWaOfferModalState.selectedIds.add(c.id);
    });
  }
  portalAdminRefreshWaOfferClientRows();
};

window.portalAdminToggleWaOfferPortalLink = function (checked) {
  _cpaWaOfferModalState.includePortalLink = Boolean(checked);
  const cp = ensureClientPortalConfig();
  const offer = (cp.offers || []).find(o => o && o.id === _cpaWaOfferModalState.offerId);
  const ta = document.getElementById('cpa-wa-msg-text');
  if (ta && offer) {
    ta.value = portalAdminBuildOfferWhatsAppText(offer, _cpaWaOfferModalState.includePortalLink);
  }
};

window.portalAdminOpenSingleManualWa = function (clientId) {
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  if (!pt) return;
  const norm = portalNormalizePhone(pt.phone || '');
  if (norm.length < 10) {
    showToast('⚠️ لا يوجد رقم موبايل صالح لهذا العميل', 'warning');
    return;
  }
  const waNum = norm.startsWith('0') ? `20${norm.slice(1)}` : norm;
  const rawTxt = document.getElementById('cpa-wa-msg-text')?.value || '';
  const finalTxt = rawTxt.replace(/\{اسم_العميل\}|\{clientName\}/g, pt.name || 'عميلنا العزيز');
  window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(finalTxt)}`, '_blank', 'noopener');
};

window.portalAdminCloseOfferWhatsAppModal = function () {
  const el = document.getElementById('cpa-wa-offer-overlay');
  if (el) el.remove();
};

window.portalAdminOpenOfferWhatsAppModal = function (offerId) {
  if (!canManageClientPortalFull()) {
    showToast('⚠️ هذه الصلاحية للشركاء فقط.', 'warning');
    return;
  }
  const cp = ensureClientPortalConfig();
  const offer = (cp.offers || []).find(o => o && o.id === offerId);
  if (!offer) {
    showToast('⚠️ لم يتم العثور على العرض.', 'warning');
    return;
  }

  const autoPerkHeadline = /نقل|توصيل|شحن/i.test(offer.title || '')
    ? `${offer.title} — التوصيل مجاناً بالكامل`
    : (offer.title || '');
  const autoPerkSubline = /نقل|توصيل|شحن/i.test(offer.title || '')
    ? 'وفّر تكلفة السيارة والنقل بالكامل على هذه الطلبية'
    : 'عرض حصري لفترة محدودة لعملاء مصنع العاصمة';
  const autoPerkTag = /نقل|توصيل|شحن/i.test(offer.title || '') ? 'مجاناً بالكامل' : 'عرض حصري';

  _cpaWaOfferModalState = {
    offerId: offer.id,
    sourceTab: 'wa_contacts',
    selectedIds: new Set(),
    selectedWaKeys: new Set(),
    selectedExternalPhones: new Set(),
    waContacts: [],
    waContactsLoading: true,
    waContactsError: '',
    search: '',
    filter: 'with_phone',
    includePortalLink: true,
    includePosterImage: true,
    posterMode: 'auto',
    perkHeadline: autoPerkHeadline,
    perkSubline: autoPerkSubline,
    perkTag: autoPerkTag,
    sending: false,
    lastReportHtml: ''
  };

  portalAdminCloseOfferWhatsAppModal();

  const initialMsg = portalAdminBuildOfferWhatsAppText(offer, true);
  const overlay = document.createElement('div');
  overlay.id = 'cpa-wa-offer-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.68);z-index:10050;display:flex;align-items:center;justify-content:center;padding:12px;';
  overlay.innerHTML = `
    <div style="background:var(--bg-card,#fff);color:var(--text,#0f172a);width:min(940px,98vw);max-height:92vh;overflow:auto;border-radius:16px;border:2px solid #16a34a;box-shadow:0 24px 60px rgba(0,0,0,0.35);padding:16px 18px;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:2px solid var(--border);padding-bottom:10px;margin-bottom:12px;">
        <div>
          <h3 style="margin:0;color:#15803d;font-size:1.08rem;font-weight:900;">📲 إرسال العرض واتساب لعملاء محددين</h3>
          <div style="font-size:0.8rem;color:var(--text-muted);font-weight:800;margin-top:2px;">العرض: <strong>${String(offer.title || '').replace(/</g, '&lt;')}</strong> — يرسل فقط للعملاء الذين تختارهم من القائمة</div>
        </div>
        <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminCloseOfferWhatsAppModal()" style="font-weight:900;">✕ إغلاق</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:14px;">
        <!-- Right column: Targeted client picker -->
        <div style="border:1.5px solid var(--border);border-radius:12px;padding:10px;background:var(--bg-elevated,#f8fafc);display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:0.88rem;color:#0f172a;">1️⃣ علّم على العملاء المستهدفين</strong>
            <span class="badge badge-success" style="font-size:0.78rem;">المحددين: <span id="cpa-wa-selected-count">0</span> عميل</span>
          </div>

          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button type="button" data-cpa-wa-src="wa_contacts" class="btn btn-sm btn-primary" onclick="portalAdminSwitchWaOfferSourceTab('wa_contacts')" style="font-size:0.74rem;font-weight:900;">📱 جهات اتصال واتسابي (<span id="cpa-wa-tab-contacts-cnt">0</span>)</button>
            <button type="button" data-cpa-wa-src="erp_clients" class="btn btn-sm btn-outline" onclick="portalAdminSwitchWaOfferSourceTab('erp_clients')" style="font-size:0.74rem;font-weight:900;">👥 عملاء النظام</button>
            <button type="button" data-cpa-wa-src="manual_ext" class="btn btn-sm btn-outline" onclick="portalAdminSwitchWaOfferSourceTab('manual_ext')" style="font-size:0.74rem;font-weight:900;">➕ رقم يدوي</button>
          </div>

          <input type="text" class="form-control" placeholder="🔍 ابحث بالاسم زي ما هو متسجل على واتسابك أو بالرقم..." oninput="portalAdminSetWaOfferSearch(this.value)" style="font-size:0.84rem;font-weight:700;" />

          <div id="cpa-wa-contacts-tools" style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminLoadMyWaContacts(true)" style="font-size:0.72rem;border-color:#0284c7;color:#0369a1;font-weight:800;">🔄 مزامنة الأسماء من واتسابي</button>
            <label class="btn btn-sm btn-outline" style="font-size:0.72rem;margin:0;cursor:pointer;border-color:#7c3aed;color:#6d28d9;font-weight:800;">
              📂 استيراد أسماء (.vcf)
              <input type="file" accept=".vcf,text/vcard" style="display:none;" onchange="portalAdminImportVcfFile(this)" />
            </label>
            <span style="flex:1;"></span>
            <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminSelectVisibleWaOfferClients(true)" style="font-size:0.72rem;border-color:#16a34a;color:#15803d;">☑️ تحديد الظاهر</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminSelectVisibleWaOfferClients(false)" style="font-size:0.72rem;color:#dc2626;border-color:#fca5a5;">✖️ مسح التحديد</button>
          </div>

          <div id="cpa-wa-erp-filters" style="display:none;gap:5px;flex-wrap:wrap;align-items:center;">
            <button type="button" data-cpa-wa-flt="with_phone" class="btn btn-sm btn-primary" onclick="portalAdminSetWaOfferFilter('with_phone')" style="font-size:0.72rem;">📱 لديهم رقم</button>
            <button type="button" data-cpa-wa-flt="portal_enabled" class="btn btn-sm btn-outline" onclick="portalAdminSetWaOfferFilter('portal_enabled')" style="font-size:0.72rem;">🌐 مفعلين بالبوابة</button>
            <button type="button" data-cpa-wa-flt="all" class="btn btn-sm btn-outline" onclick="portalAdminSetWaOfferFilter('all')" style="font-size:0.72rem;">الكل</button>
            <span style="flex:1;"></span>
            <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminSelectVisibleWaOfferClients(true)" style="font-size:0.72rem;border-color:#16a34a;color:#15803d;">☑️ تحديد الظاهر</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="portalAdminSelectVisibleWaOfferClients(false)" style="font-size:0.72rem;color:#dc2626;border-color:#fca5a5;">✖️ مسح التحديد</button>
          </div>

          <div id="cpa-wa-client-list" style="max-height:330px;overflow-y:auto;background:var(--bg-card,#fff);border:1px solid var(--border);border-radius:10px;"></div>

          <!-- External / Manual WhatsApp Contacts Tab -->
          <div id="cpa-wa-manual-box" style="display:none;border:1.5px dashed #d97706;border-radius:10px;padding:8px;background:rgba(245,158,11,0.07);flex-direction:column;gap:6px;">
            <strong style="font-size:0.8rem;color:#b45309;">➕ إضافة رقم جديد غير محفوظ على واتسابك</strong>
            <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:5px;">
              <input id="cpa-wa-ext-name" type="text" class="form-control" placeholder="الاسم (اختياري)" style="font-size:0.78rem;padding:4px 7px;" />
              <input id="cpa-wa-ext-phone" type="text" dir="ltr" class="form-control" placeholder="010xxxxxxxx" style="font-size:0.78rem;padding:4px 7px;" onkeydown="if(event.key==='Enter'){event.preventDefault();portalAdminAddSingleExternalWaContact();}" />
              <button type="button" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;font-size:0.74rem;padding:4px 9px;" onclick="portalAdminAddSingleExternalWaContact()">+ إضافة</button>
            </div>
            <details style="font-size:0.74rem;">
              <summary style="cursor:pointer;color:#92400e;font-weight:800;">📋 لصق عدة أرقام دفعة واحدة (اختياري)</summary>
              <div style="margin-top:5px;display:flex;flex-direction:column;gap:4px;">
                <textarea id="cpa-wa-ext-bulk" class="form-control" rows="2" placeholder="كل رقم في سطر — مثال:&#10;أحمد حسن - 01012345678&#10;01298765432" style="font-size:0.75rem;"></textarea>
                <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:800;font-size:0.73rem;align-self:flex-start;" onclick="portalAdminAddBulkExternalWaContacts()">➕ إضافة وتحديد الأرقام</button>
              </div>
            </details>
            <div id="cpa-wa-ext-list" style="max-height:210px;overflow-y:auto;background:var(--bg-card,#fff);border:1px solid var(--border);border-radius:8px;"></div>
          </div>
        </div>

        <!-- Left column: Message editor & send -->
        <div style="border:1.5px solid var(--border);border-radius:12px;padding:10px;background:var(--bg-elevated,#f8fafc);display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:0.88rem;color:#0f172a;">2️⃣ نص رسالة الواتساب (قابل للتعديل)</strong>
            <label style="display:flex;align-items:center;gap:5px;font-size:0.75rem;font-weight:800;margin:0;cursor:pointer;">
              <input type="checkbox" checked onchange="portalAdminToggleWaOfferPortalLink(this.checked)" />
              إرفاق رابط بوابة العملاء
            </label>
          </div>

          <div style="font-size:0.74rem;color:#0369a1;font-weight:800;background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:6px 8px;">
            💡 كلمة <code>{اسم_العميل}</code> تتبدل تلقائياً باسم كل عميل عند الإرسال. الإرسال يتم تلقائياً من واتساب الإدارة عبر السيرفر السحابي 24/7 بفاصل آمن بين كل عميل وآخر.
          </div>

          <textarea id="cpa-wa-msg-text" class="form-control" rows="9" style="font-size:0.84rem;font-weight:700;line-height:1.55;resize:vertical;">${initialMsg.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>

          <!-- Deep Dark Red Poster Image Options & Live Preview -->
          <div style="border:1.5px solid #991b1b;border-radius:10px;padding:8px 10px;background:rgba(127,29,29,0.06);display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;font-weight:900;color:#7f1d1d;margin:0;cursor:pointer;">
                <input id="cpa-wa-inc-poster" type="checkbox" checked onchange="portalAdminToggleWaOfferPoster(this.checked)" style="width:16px;height:16px;accent-color:#991b1b;" />
                🖼️ إرسال بوستر العرض (أحمر غامق HD) تحت الرسالة النصية
              </label>
              <div style="display:flex;gap:5px;">
                <button type="button" class="btn btn-sm btn-outline" style="font-size:0.72rem;border-color:#991b1b;color:#7f1d1d;font-weight:800;" onclick="portalAdminPreviewOrDownloadOfferPoster(false)">👁️ معاينة الصورة</button>
                <button type="button" class="btn btn-sm btn-outline" style="font-size:0.72rem;border-color:#0f766e;color:#0f766e;font-weight:800;" onclick="portalAdminPreviewOrDownloadOfferPoster(true)">⬇️ تحميل PNG</button>
              </div>
            </div>
            <div id="cpa-wa-poster-opts" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <div>
                <label style="font-size:0.72rem;font-weight:800;margin:0;">نوع إبراز قوة العرض على الصورة:</label>
                <select id="cpa-wa-poster-mode" class="form-control" style="font-size:0.76rem;padding:4px 6px;font-weight:800;" onchange="portalAdminUpdateWaPosterField('posterMode', this.value)">
                  <option value="auto" selected>تلقائي ذكي (خصم سعر أو ميزة)</option>
                  <option value="perk">ميزة بدون تغيير سعر (مثل النقل مجاناً)</option>
                  <option value="discount">خصم وتوفير سعري (سعر مشطوب + وفر %)</option>
                </select>
              </div>
              <div>
                <label style="font-size:0.72rem;font-weight:800;margin:0;">شارة الميزة (في حالة الميزة):</label>
                <input id="cpa-wa-perk-tag" type="text" class="form-control" value="${autoPerkTag.replace(/"/g, '&quot;')}" oninput="portalAdminUpdateWaPosterField('perkTag', this.value)" style="font-size:0.76rem;padding:4px 7px;font-weight:800;" placeholder="مجاناً بالكامل" />
              </div>
              <div style="grid-column:1 / -1;">
                <label style="font-size:0.72rem;font-weight:800;margin:0;">عنوان الميزة البارزة على الصورة (مثل: النقل والتوصيل مجاناً بالكامل):</label>
                <input id="cpa-wa-perk-head" type="text" class="form-control" value="${autoPerkHeadline.replace(/"/g, '&quot;')}" oninput="portalAdminUpdateWaPosterField('perkHeadline', this.value)" style="font-size:0.78rem;padding:4px 7px;font-weight:800;" />
              </div>
            </div>
            <div id="cpa-wa-poster-preview-slot" style="display:none;text-align:center;padding-top:4px;"></div>
          </div>

          <button id="cpa-wa-send-btn" type="button" disabled class="btn" style="background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-weight:900;font-size:0.95rem;padding:10px;" onclick="portalAdminExecuteSendOfferWhatsApp()">
            📲 إرسال العرض واتساب للمحددين الآن (0 عميل)
          </button>

          <div id="cpa-wa-send-report" style="font-size:0.8rem;font-weight:800;"></div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  portalAdminRefreshWaOfferClientRows();
  portalAdminLoadMyWaContacts(false);
};

window.portalAdminToggleWaOfferPoster = function (checked) {
  _cpaWaOfferModalState.includePosterImage = Boolean(checked);
  const optsEl = document.getElementById('cpa-wa-poster-opts');
  if (optsEl) optsEl.style.display = checked ? 'grid' : 'none';
};

window.portalAdminUpdateWaPosterField = function (field, val) {
  _cpaWaOfferModalState[field] = String(val || '');
};

async function portalAdminRenderOfferPosterCanvasDataUrl(offer, posterOptions = {}) {
  const o = offer || {};
  const opts = posterOptions || {};
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch (_) {}
  }

  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const factorySub = state?.factoryInfo?.subtitle || 'لإنتاج وتصنيع القشرة الخشبية لألواح الكونتر والأبلكاش';
  const logoUrl = state?.factoryInfo?.logoDataUrl || '';

  const rawItems = Array.isArray(o.items) && o.items.length > 0
    ? o.items.map(it => {
        const qty = Number(it.sheetsCount || 0);
        const unitP = Number(it.offerUnitPrice || o.unifiedUnitPrice || o.offerPrice || 0);
        const lineTot = Number(it.lineTotal || (qty * unitP));
        return {
          sheetsCount: qty,
          mm: it.mm || '',
          dirAr: it.dirAr || (it.direction === 'sada' ? 'سدا' : 'قص'),
          gradeCode: String(it.gradeCode || it.gradeName || '-').replace(/^جودة\s*\((.+)\)$/, '$1'),
          offerUnitPrice: unitP,
          lineTotal: lineTot
        };
      })
    : [{
        sheetsCount: Number(o.totalSheets || 500),
        mm: o.mm || '',
        dirAr: o.dirAr || (o.direction === 'sada' ? 'سدا' : 'قص'),
        gradeCode: String(o.gradeCode || '-').replace(/^جودة\s*\((.+)\)$/, '$1'),
        offerUnitPrice: Number(o.offerPrice || o.unifiedUnitPrice || 0),
        lineTotal: Number(o.bundleTotalPrice || (Number(o.totalSheets || 500) * Number(o.offerPrice || o.unifiedUnitPrice || 0)))
      }];

  const totalSheets = Number(o.totalSheets || rawItems.reduce((s, it) => s + Number(it.sheetsCount || 0), 0));
  const offerPrice = Number(o.unifiedUnitPrice || o.offerPrice || rawItems[0]?.offerUnitPrice || 0);
  const basePrice = Number(o.basePrice || 0);
  const bundleTotalPrice = Number(o.bundleTotalPrice || rawItems.reduce((s, it) => s + Number(it.lineTotal || 0), 0));
  const discountPct = Number(o.discountPct || 0);
  const savingsAmount = Number(o.savingsAmount || 0);
  const title = String(o.title || 'عرض خاص من مصنع العاصمة').trim();
  const notes = String(o.notes || '').trim();
  const validRaw = String(o.validUntil || '').trim();
  const vm = validRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const validUntil = vm ? `${vm[3]}/${vm[2]}/${vm[1]}` : (validRaw || 'حتى نفاد الكمية');

  const modePref = String(opts.posterMode || 'auto');
  const titleLooksLikePerk = /نقل|توصيل|شحن|مجان|هدي|تسهيل/i.test(`${title} ${notes} ${opts.perkHeadline || ''}`);
  const hasRealPriceDiscount = (discountPct >= 2) || (savingsAmount >= 2500 && basePrice > offerPrice);
  const isPriceDiscount = modePref === 'discount'
    ? true
    : modePref === 'perk'
      ? false
      : (hasRealPriceDiscount && !titleLooksLikePerk);

  const perkHeadline = String(opts.perkHeadline || '').trim() || (/نقل|توصيل|شحن/i.test(title) ? `${title} — التوصيل مجاناً بالكامل` : title);
  const perkSubline = String(opts.perkSubline || '').trim() || (/نقل|توصيل|شحن/i.test(`${title} ${perkHeadline}`) ? 'وفّر تكلفة السيارة والنقل بالكامل على هذه الطلبية' : 'عرض حصري لفترة محدودة لعملاء مصنع العاصمة');
  const perkTag = String(opts.perkTag || '').trim() || (/نقل|توصيل|شحن/i.test(`${title} ${perkHeadline}`) ? 'مجاناً بالكامل' : 'عرض حصري');
  const perkTagLabel = /نقل|توصيل|شحن/i.test(`${title} ${perkHeadline}`) ? 'التوصيل والنقل' : 'ميزة العرض';
  const ribbonText = isPriceDiscount
    ? 'عرض توفير قوي — لفترة محدودة'
    : (/نقل|توصيل|شحن/i.test(`${title} ${perkHeadline}`) ? 'عرض خاص — التوصيل مجاناً' : 'عرض خاص لفترة محدودة');

  const W = 1080;
  const heroH = isPriceDiscount ? 195 : 255;
  const rowH = 58;
  const tableH = 48 + 46 + rawItems.length * rowH;
  const H = Math.max(960, 290 + heroH + 26 + tableH + 24 + 64 + 86);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const rrect = (x, y, w, h, r) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  };

  // 1) Deep Dark Red Executive Background Gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#6e0d14');
  bgGrad.addColorStop(0.45, '#8b111b');
  bgGrad.addColorStop(1, '#43060c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle warm gold radial glow top-left & deep crimson glow bottom-right
  const g1 = ctx.createRadialGradient(180, 120, 20, 180, 120, 420);
  g1.addColorStop(0, 'rgba(250, 204, 21, 0.22)');
  g1.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  // Outer & Inner Gold Frames
  ctx.strokeStyle = '#e5b73b';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
  ctx.lineWidth = 2;
  rrect(18, 18, W - 36, H - 36, 16);
  ctx.stroke();

  // 2) Top Header Bar (Logo + Brand Name + Ribbon)
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  let logoImg = null;
  if (logoUrl) {
    logoImg = await new Promise(resolve => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = logoUrl;
    });
  }

  // Logo white box on top-right
  const logoX = W - 46 - 82;
  const logoY = 38;
  rrect(logoX, logoY, 82, 82, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#f5c451';
  ctx.lineWidth = 3;
  ctx.stroke();
  if (logoImg) {
    ctx.save();
    rrect(logoX + 4, logoY + 4, 74, 74, 12);
    ctx.clip();
    ctx.drawImage(logoImg, logoX + 6, logoY + 6, 70, 70);
    ctx.restore();
  }

  // Brand name & subtitle
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(factoryName, logoX - 18, logoY + 26);
  ctx.fillStyle = '#fecaca';
  ctx.font = '700 15px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(factorySub, logoX - 18, logoY + 58);

  // Golden Ribbon top-left
  ctx.font = '900 18px Cairo, Tahoma, Arial, sans-serif';
  const ribW = Math.min(340, Math.max(230, ctx.measureText(ribbonText).width + 44));
  const ribGrad = ctx.createLinearGradient(46, 54, 46 + ribW, 102);
  ribGrad.addColorStop(0, '#fde047');
  ribGrad.addColorStop(1, '#d99a18');
  rrect(46, 54, ribW, 48, 24);
  ctx.fillStyle = ribGrad;
  ctx.fill();
  ctx.fillStyle = '#3f070c';
  ctx.textAlign = 'center';
  ctx.fillText(ribbonText, 46 + ribW / 2, 79);

  // Header divider line
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.32)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, 138);
  ctx.lineTo(W - 46, 138);
  ctx.stroke();

  // 3) Offer Title Block
  const kicker = isPriceDiscount ? 'عرض حصري بسعر استثنائي لعملاء مصنع العاصمة' : 'عرض حصري لعملاء مصنع العاصمة';
  ctx.font = '900 16px Cairo, Tahoma, Arial, sans-serif';
  const kickW = Math.min(520, ctx.measureText(kicker).width + 38);
  rrect((W - kickW) / 2, 154, kickW, 32, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.textAlign = 'center';
  ctx.fillText(kicker, W / 2, 171);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(title, W / 2, 228, W - 120);

  // 4) Hero Card (Discount Mode OR Perk Mode)
  const heroY = 272;
  const heroGrad = ctx.createLinearGradient(46, heroY, W - 46, heroY + heroH);
  heroGrad.addColorStop(0, 'rgba(42, 4, 8, 0.78)');
  heroGrad.addColorStop(1, 'rgba(88, 10, 16, 0.78)');
  rrect(46, heroY, W - 92, heroH, 20);
  ctx.fillStyle = heroGrad;
  ctx.fill();
  ctx.strokeStyle = '#f5c451';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  if (isPriceDiscount) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde68a';
    ctx.font = '800 18px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(rawItems.length > 1 ? 'السعر الموحّد للوش داخل الباقة' : 'سعر العرض الخاص', W - 78, heroY + 40);

    const priceStr = portalAdminFormatPlainNum(offerPrice);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 66px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(priceStr, W - 78, heroY + 102);
    const pW = ctx.measureText(priceStr).width;

    ctx.fillStyle = '#fde047';
    ctx.font = '800 24px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText('جنيه / وش', W - 78 - pW - 14, heroY + 110);
    const uW = ctx.measureText('جنيه / وش').width;

    if (basePrice > offerPrice) {
      const oldTxt = `${portalAdminFormatPlainNum(basePrice)} ج.م`;
      ctx.font = '800 24px Cairo, Tahoma, Arial, sans-serif';
      const oW = ctx.measureText(oldTxt).width + 26;
      const oX = W - 78 - pW - 14 - uW - 18 - oW;
      rrect(oX, heroY + 90, oW, 38, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
      ctx.fillStyle = '#fca5a5';
      ctx.textAlign = 'center';
      ctx.fillText(oldTxt, oX + oW / 2, heroY + 110);
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(oX + 10, heroY + 110);
      ctx.lineTo(oX + oW - 10, heroY + 110);
      ctx.stroke();
    }

    if (bundleTotalPrice > 0) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 20px Cairo, Tahoma, Arial, sans-serif';
      ctx.fillText(`إجمالي العرض (${portalAdminFormatPlainNum(totalSheets)} وش): ${portalAdminFormatPlainNum(bundleTotalPrice)} جنيه`, W - 78, heroY + 162);
    }

    if (discountPct > 0 || savingsAmount > 0) {
      const sx = 76;
      const sy = heroY + 24;
      const sw = 230;
      const sh = heroH - 48;
      const sGrad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
      sGrad.addColorStop(0, '#fde047');
      sGrad.addColorStop(1, '#d99a18');
      rrect(sx, sy, sw, sh, 18);
      ctx.fillStyle = sGrad;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3f070c';
      ctx.font = '900 18px Cairo, Tahoma, Arial, sans-serif';
      ctx.fillText('وفّر الآن', sx + sw / 2, sy + 28);
      if (discountPct > 0) {
        ctx.font = '900 44px Cairo, Tahoma, Arial, sans-serif';
        ctx.fillText(`${portalAdminFormatPlainNum(discountPct)}%`, sx + sw / 2, sy + 76);
      }
      if (savingsAmount > 0) {
        rrect(sx + 16, sy + sh - 40, sw - 32, 30, 8);
        ctx.fillStyle = 'rgba(63,7,12,0.14)';
        ctx.fill();
        ctx.fillStyle = '#3f070c';
        ctx.font = '900 16px Cairo, Tahoma, Arial, sans-serif';
        ctx.fillText(`توفير ${portalAdminFormatPlainNum(savingsAmount)} ج.م`, sx + sw / 2, sy + sh - 24);
      }
    }
  } else {
    // Perk mode (e.g., Free Delivery — ZERO crossed-out price, ZERO 0% badge!)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.font = '800 16px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText('ميزة العرض الحصرية', W / 2, heroY + 34);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 40px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(perkHeadline, W / 2, heroY + 82, W - 140);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(perkSubline, W / 2, heroY + 124, W - 140);

    // Dashed horizontal divider
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(80, heroY + 150);
    ctx.lineTo(W - 80, heroY + 150);
    ctx.stroke();
    ctx.restore();

    // 3 summary columns
    const colY = heroY + 180;
    const c1 = W - 210;
    const c2 = W / 2;
    const c3 = 210;

    ctx.fillStyle = '#fecaca';
    ctx.font = '700 15px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText('سعر الوش', c1, colY);
    ctx.fillText(`إجمالي الطلبية (${portalAdminFormatPlainNum(totalSheets)} وش)`, c2, colY);
    ctx.fillText(perkTagLabel, c3, colY);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(`${portalAdminFormatPlainNum(offerPrice)} ج.م`, c1, colY + 40);
    ctx.fillText(`${portalAdminFormatPlainNum(bundleTotalPrice)} ج.م`, c2, colY + 40);

    const tagW = Math.min(250, Math.max(170, ctx.measureText(perkTag).width + 30));
    const tGrad = ctx.createLinearGradient(c3 - tagW / 2, colY + 18, c3 + tagW / 2, colY + 62);
    tGrad.addColorStop(0, '#fde047');
    tGrad.addColorStop(1, '#f59e0b');
    rrect(c3 - tagW / 2, colY + 18, tagW, 44, 12);
    ctx.fillStyle = tGrad;
    ctx.fill();
    ctx.fillStyle = '#3f070c';
    ctx.font = '900 22px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(perkTag, c3, colY + 41);

    // Vertical separators
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W * 0.67, heroY + 170); ctx.lineTo(W * 0.67, heroY + 232);
    ctx.moveTo(W * 0.33, heroY + 170); ctx.lineTo(W * 0.33, heroY + 232);
    ctx.stroke();
  }

  // 5) Crisp White Rounded Table
  const tblY = heroY + heroH + 26;
  const tblX = 46;
  const tblW = W - 92;
  ctx.save();
  rrect(tblX, tblY, tblW, tableH, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.clip();

  // Table title bar
  ctx.fillStyle = '#450a0a';
  ctx.fillRect(tblX, tblY, tblW, 48);
  ctx.fillStyle = '#fde047';
  ctx.font = '900 18px Cairo, Tahoma, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('تفاصيل أصناف وكميات العرض', tblX + tblW - 22, tblY + 25);
  ctx.textAlign = 'left';
  ctx.fillText(`الإجمالي: ${portalAdminFormatPlainNum(totalSheets)} وش`, tblX + 22, tblY + 25);

  // Table headers
  const hdrY = tblY + 48;
  ctx.fillStyle = '#fee2e2';
  ctx.fillRect(tblX, hdrY, tblW, 46);
  const cols = [
    { x: tblX + tblW * 0.96, label: 'م' },
    { x: tblX + tblW * 0.83, label: 'الكمية' },
    { x: tblX + tblW * 0.64, label: 'التخانة والاتجاه' },
    { x: tblX + tblW * 0.44, label: 'الجودة' },
    { x: tblX + tblW * 0.27, label: 'سعر الوش' },
    { x: tblX + tblW * 0.11, label: 'الإجمالي' }
  ];
  ctx.fillStyle = '#7f1d1d';
  ctx.font = '900 16px Cairo, Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const c of cols) ctx.fillText(c.label, c.x, hdrY + 24);

  // Table rows
  rawItems.forEach((it, idx) => {
    const ry = hdrY + 46 + idx * rowH;
    ctx.fillStyle = idx % 2 === 1 ? '#fff5f5' : '#ffffff';
    ctx.fillRect(tblX, ry, tblW, rowH);
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tblX, ry + rowH);
    ctx.lineTo(tblX + tblW, ry + rowH);
    ctx.stroke();

    const midY = ry + rowH / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7f1d1d';
    ctx.font = '900 18px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(String(idx + 1), cols[0].x, midY);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 20px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(`${portalAdminFormatPlainNum(it.sheetsCount)} وش`, cols[1].x, midY);

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 18px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(`${it.mm} مم (${it.dirAr})`, cols[2].x, midY);

    // Grade crimson badge
    const gTxt = String(it.gradeCode || '-');
    ctx.font = '900 16px Cairo, Tahoma, Arial, sans-serif';
    const gw = Math.max(66, Math.min(165, ctx.measureText(gTxt).width + 26));
    rrect(cols[3].x - gw / 2, midY - 17, gw, 34, 8);
    ctx.fillStyle = '#991b1b';
    ctx.fill();
    ctx.save();
    ctx.direction = /[\u0600-\u06FF]/.test(gTxt) ? 'rtl' : 'ltr';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(gTxt, cols[3].x, midY + 1, gw - 12);
    ctx.restore();

    ctx.fillStyle = '#991b1b';
    ctx.font = '900 19px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(`${portalAdminFormatPlainNum(it.offerUnitPrice)} ج.م`, cols[4].x, midY);

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 19px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(`${portalAdminFormatPlainNum(it.lineTotal)} ج.م`, cols[5].x, midY);
  });
  ctx.restore();

  // 6) Validity & Notes Strip
  const metaY = tblY + tableH + 20;
  rrect(46, metaY, W - 92, 58, 14);
  ctx.fillStyle = 'rgba(35, 3, 6, 0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '800 18px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.textAlign = 'right';
  ctx.fillText(`العرض ساري حتى تاريخ: ${validUntil}`, W - 70, metaY + 30);
  if (notes) {
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(`الشروط: ${notes}`, 70, metaY + 30, W * 0.52);
  }

  // 7) Footer Bar
  const footY = H - 72;
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(46, footY - 12);
  ctx.lineTo(W - 46, footY - 12);
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fecaca';
  ctx.font = '800 16px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText('مصنع العاصمة للصناعات المتخصصة — جودة وثقة تصنع الفرق', W - 46, footY + 20);

  const ctaTxt = 'للحجز والطلب المباشر: رد على الرسالة أو عبر بوابة العملاء';
  ctx.font = '900 16px Cairo, Tahoma, Arial, sans-serif';
  const ctaW = Math.min(470, ctx.measureText(ctaTxt).width + 38);
  const cGrad = ctx.createLinearGradient(46, footY, 46 + ctaW, footY + 40);
  cGrad.addColorStop(0, '#fde047');
  cGrad.addColorStop(1, '#f59e0b');
  rrect(46, footY, ctaW, 40, 20);
  ctx.fillStyle = cGrad;
  ctx.fill();
  ctx.fillStyle = '#3f070c';
  ctx.textAlign = 'center';
  ctx.fillText(ctaTxt, 46 + ctaW / 2, footY + 21);

  return canvas.toDataURL('image/jpeg', 0.94);
}

window.portalAdminPreviewOrDownloadOfferPoster = async function (downloadMode = false) {
  const cp = ensureClientPortalConfig();
  const offer = (cp.offers || []).find(o => o && o.id === _cpaWaOfferModalState.offerId);
  if (!offer) return;
  const slot = document.getElementById('cpa-wa-poster-preview-slot');
  try {
    const dataUrl = await portalAdminRenderOfferPosterCanvasDataUrl(offer, {
      posterMode: _cpaWaOfferModalState.posterMode || 'auto',
      perkHeadline: _cpaWaOfferModalState.perkHeadline || '',
      perkSubline: _cpaWaOfferModalState.perkSubline || '',
      perkTag: _cpaWaOfferModalState.perkTag || ''
    });
    if (slot) {
      slot.style.display = 'block';
      slot.innerHTML = `<img src="${dataUrl}" alt="بوستر العرض" style="max-width:100%;max-height:310px;border-radius:10px;border:2px solid #991b1b;box-shadow:0 6px 18px rgba(0,0,0,0.22);cursor:pointer;" onclick="window.open(this.src,'_blank')" title="اضغط للتكبير" />`;
    }
    if (downloadMode) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `Al_Asimah_Offer_${(offer.title || 'poster').replace(/[^A-Za-z0-9\u0600-\u06FF_-]+/g, '_')}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('✅ تم تحميل بوستر العرض بدقة HD!', 'success');
    }
  } catch (err) {
    if (slot) slot.innerHTML = `<div style="color:#dc2626;font-size:0.76rem;font-weight:800;">❌ تعذر رسم الصورة: ${err.message}</div>`;
  }
};

window.portalAdminExecuteSendOfferWhatsApp = async function () {
  if (_cpaWaOfferModalState.sending) return;
  const cp = ensureClientPortalConfig();
  const offer = (cp.offers || []).find(o => o && o.id === _cpaWaOfferModalState.offerId);
  if (!offer) return;

  const msgText = String(document.getElementById('cpa-wa-msg-text')?.value || '').trim();
  if (!msgText) {
    showToast('⚠️ يرجى كتابة نص الرسالة أولاً.', 'warning');
    return;
  }

  const allPartners = Array.isArray(state?.partners) ? state.partners : [];
  const recipients = [];
  const seenKeys = new Set();

  // 1) Selected WhatsApp contacts from user's own WhatsApp phonebook
  const waByKey = new Map((_cpaWaOfferModalState.waContacts || []).map(c => [c.key, c]));
  for (const wkey of _cpaWaOfferModalState.selectedWaKeys) {
    const wc = waByKey.get(wkey);
    if (!wc) continue;
    const norm = portalNormalizePhone(wc.phone || '');
    const dedup = norm || wc.jid || wkey;
    if (!dedup || seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    recipients.push({
      clientId: '',
      clientName: wc.displayName || wc.name || 'عميلنا العزيز',
      phone: norm || wc.phone || '',
      jid: wc.jid || ''
    });
  }

  // 2) Selected ERP registered clients
  for (const cid of _cpaWaOfferModalState.selectedIds) {
    const pt = allPartners.find(p => p && p.id === cid);
    if (!pt) continue;
    const norm = portalNormalizePhone(pt.phone || '');
    if (norm.length < 10 || seenKeys.has(norm)) continue;
    seenKeys.add(norm);
    recipients.push({ clientId: pt.id, clientName: pt.name || 'عميلنا العزيز', phone: norm, jid: '' });
  }

  // 3) Selected manual external phones
  const extAll = portalAdminGetExternalWaContacts();
  for (const extPhone of _cpaWaOfferModalState.selectedExternalPhones) {
    const norm = portalNormalizePhone(extPhone);
    if (norm.length < 10 || seenKeys.has(norm)) continue;
    seenKeys.add(norm);
    const ec = extAll.find(x => x && x.phone === extPhone);
    recipients.push({ clientId: '', clientName: (ec && ec.name) ? ec.name : 'عميلنا العزيز', phone: norm, jid: '' });
  }

  if (recipients.length === 0) {
    showToast('⚠️ علّم على عميل واحد على الأقل من واتسابك أو من عملاء النظام.', 'warning');
    return;
  }

  if (typeof window.sendPortalOfferToSelectedClientsWhatsApp !== 'function') {
    showToast('⚠️ موديول جسر الواتساب غير محمّل — قم بتحديث الصفحة.', 'warning');
    return;
  }

  _cpaWaOfferModalState.sending = true;
  portalAdminRefreshWaOfferClientRows();
  const reportEl = document.getElementById('cpa-wa-send-report');
  if (reportEl) {
    reportEl.innerHTML = `<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;border-radius:8px;padding:8px 10px;">⏳ جاري إرسال العرض تلقائياً إلى <strong>${recipients.length}</strong> عميل عبر واتساب الإدارة (يرجى الانتظار)...</div>`;
  }

  try {
    let posterImageBase64 = '';
    const pOpts = {
      posterMode: _cpaWaOfferModalState.posterMode || 'auto',
      perkHeadline: _cpaWaOfferModalState.perkHeadline || '',
      perkSubline: _cpaWaOfferModalState.perkSubline || '',
      perkTag: _cpaWaOfferModalState.perkTag || ''
    };
    if (_cpaWaOfferModalState.includePosterImage !== false) {
      try {
        posterImageBase64 = await portalAdminRenderOfferPosterCanvasDataUrl(offer, pOpts);
      } catch (_) {}
    }
    const res = await window.sendPortalOfferToSelectedClientsWhatsApp({
      offerId: offer.id,
      offerTitle: offer.title || '',
      offerData: offer,
      posterOptions: pOpts,
      posterImageBase64,
      includePosterImage: _cpaWaOfferModalState.includePosterImage !== false,
      recipients,
      messageText: msgText
    });

    if (res && res.ok) {
      offer.lastWaSentAt = new Date().toISOString();
      offer.lastWaSentCount = Number(res.sentCount || recipients.length);
      if (typeof saveState === 'function') saveState();
      if (typeof addAuditLog === 'function') {
        addAuditLog(`📲 إرسال عرض (${offer.title}) عبر واتساب إلى ${res.sentCount || recipients.length} عميل محدد`, 'clients');
      }

      if (res.queued) {
        if (reportEl) {
          reportEl.innerHTML = `<div style="background:#dcfce7;border:1.5px solid #16a34a;color:#166534;border-radius:8px;padding:8px 10px;">✅ تم تسليم أمر الإرسال للسيرفر السحابي 24/7 — سيصل العرض تلقائياً للعملاء المحددين (${recipients.length} عميل) خلال لحظات!</div>`;
        }
        showToast(`✅ جاري إرسال العرض لـ ${recipients.length} عميل عبر السيرفر السحابي!`, 'success');
      } else {
        const failedRows = (res.results || []).filter(r => !r.ok);
        const failHtml = failedRows.length > 0
          ? `<div style="margin-top:6px;color:#b91c1c;font-size:0.75rem;">⚠️ تعذر الإرسال لـ (${failedRows.length}): ${failedRows.map(f => `${f.clientName} (${f.error || 'خطأ'})`).join('، ')}</div>`
          : '';
        if (reportEl) {
          reportEl.innerHTML = `<div style="background:#dcfce7;border:1.5px solid #16a34a;color:#166534;border-radius:8px;padding:8px 10px;">✅ تم إرسال العرض بنجاح إلى <strong>${res.sentCount}</strong> من أصل <strong>${res.total}</strong> عميل!${failHtml}</div>`;
        }
        showToast(`✅ تم إرسال العرض واتساب لـ ${res.sentCount} عميل بنجاح!`, 'success');
      }
      renderClientPortalAdminModal();
    } else {
      const errMsg = res?.error || 'تعذر الإرسال عبر جسر الواتساب';
      if (reportEl) {
        reportEl.innerHTML = `<div style="background:#fee2e2;border:1px solid #ef4444;color:#991b1b;border-radius:8px;padding:8px 10px;">❌ ${errMsg}</div>`;
      }
      showToast(`❌ ${errMsg}`, 'warning');
    }
  } catch (err) {
    if (reportEl) {
      reportEl.innerHTML = `<div style="background:#fee2e2;border:1px solid #ef4444;color:#991b1b;border-radius:8px;padding:8px 10px;">❌ خطأ: ${err.message}</div>`;
    }
  } finally {
    _cpaWaOfferModalState.sending = false;
    portalAdminRefreshWaOfferClientRows();
  }
};

// Start background queue polling for all authorized roles when loaded in browser
if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    setTimeout(startClientPortalQueuePolling, 2500);
  });
}
