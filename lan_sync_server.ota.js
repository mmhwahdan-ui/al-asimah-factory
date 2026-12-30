/**
 * نظام مصنع العاصمة — سيرفر المزامنة المحلية عبر الواي فاي الداخلي (Factory LAN Sync Relay)
 * -----------------------------------------------------------------------------------------
 * - مستقل تماماً بدون أي مكتبات خارجية (Zero npm dependencies) وبدون أي كود واتساب
 *   (جسر الواتساب يعمل 24/7 على السيرفر السحابي فقط لمنع أي تعارض).
 * - يعمل على كمبيوتر المصنع المتصل براوتر المصنع المحلي (حتى بدون إنترنت).
 * - يزامن البيانات فوراً عبر شبكة الواي فاي المحلية مع موبايل المدير الإداري / مدير التشغيل.
 * - بمجرد أن يتحرك الموبايل ويلتقط إنترنت (4G أو واي فاي آخر)، يرفع الموبايل البيانات
 *   أوتوماتيكياً للسحابة (Firebase) بدمج ذكي آمن، وعند عودة الموبايل للمصنع يحدّث الكمبيوتر.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const dgram = require('dgram');
const vm = require('vm');
const { spawn } = require('child_process');

const PORT = Number(process.env.LAN_SYNC_PORT || process.env.PORT || 8095);
const UDP_DISCOVERY_PORT = Number(process.env.LAN_UDP_DISCOVERY_PORT || 41895);
const WEB_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'lan_data.json');
const META_FILE = path.join(__dirname, 'lan_sync_meta.json');
const FIREBASE_URL = process.env.FIREBASE_URL || 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean.json';
const FIREBASE_NODE_BASE = FIREBASE_URL.replace(/\.json(\?.*)?$/i, '');
const FIREBASE_SYNC_STAMP_URL = `${FIREBASE_NODE_BASE}/syncStamp.json`;
const FIREBASE_LAST_LOG_ID_URL = `${FIREBASE_NODE_BASE}/auditLogs/0/id.json`;
const CLOUD_OTA_BASE_URL = process.env.CLOUD_OTA_BASE_URL || 'https://mmhwahdan-ui.github.io/al-asimah-factory/';
const OTA_MANIFEST_FILE = path.join(WEB_DIR, 'version_manifest.json');
const OTA_ALLOWED_EXTS = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);

let _lastFirebaseEtag = '';
let _lastRemoteHash = '';
let _lastSeenCloudStampV = 0;
let _lastSeenAuditLogId = '';
let _lastFullCloudSyncAt = 0;
let _directCloudSyncInFlight = false;
let _directCloudOtaInFlight = false;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.mp4': 'video/mp4',
  '.apk': 'application/vnd.android.package-archive',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function getAllLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net && net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        // Prefer standard router LAN ranges first (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
        const priority = net.address.startsWith('192.168.') ? 1
          : net.address.startsWith('10.') ? 2
          : 3;
        ips.push({ address: net.address, iface: name, priority });
      }
    }
  }
  ips.sort((a, b) => a.priority - b.priority);
  return ips.map(i => i.address);
}

function getPrimaryLanIp() {
  const all = getAllLanIps();
  return all[0] || '127.0.0.1';
}

function getDefaultMeta() {
  return {
    lanVersion: 0,
    hasUnsyncedCloudChanges: false,
    unsyncedChangesCount: 0,
    lastLanSaveAt: null,
    lastCloudSyncAt: null,
    lastCarrierPickupAt: null,
    lastCarrierPickupVersion: 0,
    lastCarrierAckAt: null,
    lastCarrierName: '',
    pcDirectCloudOnline: false,
    recentUnsyncedLogs: [],
    otaVersion: 0,
    lastOtaUpdateAt: null,
    lastOtaSource: ''
  };
}

function readMeta() {
  try {
    if (fs.existsSync(META_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
      return { ...getDefaultMeta(), ...(parsed || {}) };
    }
  } catch (_) {}
  return getDefaultMeta();
}

function writeMeta(meta) {
  try {
    const tmp = META_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(meta, null, 2), 'utf8');
    fs.renameSync(tmp, META_FILE);
  } catch (err) {
    try { fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2), 'utf8'); } catch (_) {}
  }
}

let syncMeta = readMeta();

function getInitialData() {
  const now = new Date().toISOString();
  return {
    factoryInfo: {
      name: 'مصنع العاصمة للصناعات المتخصصة',
      subtitle: 'نظام إدارة المخازن والإنتاج والحسابات المتكامل - إنتاج القشرة الخشبية',
      standardDimensions: '250 × 125 سم',
      defaultLengthCm: 250,
      defaultWidthCm: 125,
      currency: 'ج.م',
      updatedAt: now
    },
    catalog: {
      woodTypes: [],
      thicknesses: [],
      grades: [],
      cellPrices: {},
      dimensions: [
        { id: 'dim-std', label: '250 × 125 سم (مقاس طبيعي قياسي)', lengthCm: 250, widthCm: 125, areaM2: 3.125, isDefault: true }
      ]
    },
    users: [],
    pallets: [],
    rawMaterials: [],
    logContainers: [],
    logItems: [],
    scrapItems: [],
    spareParts: [],
    productionOrders: [],
    approvalRequests: [],
    warehouseMovements: [],
    salesReturns: [],
    clientCompensations: [],
    partners: [],
    palletMovements: [],
    financialTransactions: [],
    checksUnderCollection: [],
    clientCashHandovers: [],
    adminCustodyTransactions: [],
    adminCustodySettlements: [],
    accountsManagerExpenses: [],
    accountsTreasuryTransactions: [],
    accountsTreasurySettlements: [],
    accountsTreasuryPendingAdvances: [],
    partnerCustodyTransactions: [],
    partnerCustodySettlements: [],
    deletedSettlementsArchive: [],
    customExpenseCategories: [],
    companyBankAccounts: [],
    companyBankDirectTransactions: [],
    fxVaultTransactions: [],
    customsAgencies: [],
    customsClearanceInvoices: [],
    priceQuotations: [],
    workerRoster: [],
    managementStaffRoster: [],
    workerTimesheetEntries: [],
    treasuryBalances: { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 },
    auditLogs: [],
    chatMessages: [],
    deletedIds: [],
    syncStamp: { v: Date.now() }
  };
}

function readDataFile() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (_) {}
  // Seed from legacy data.json if it exists in the same folder
  const legacyFile = path.join(__dirname, 'data.json');
  try {
    if (fs.existsSync(legacyFile)) {
      const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
      if (legacy && Array.isArray(legacy.users) && legacy.users.length > 0) {
        writeDataFile(legacy);
        return legacy;
      }
    }
  } catch (_) {}
  const initial = getInitialData();
  writeDataFile(initial);
  return initial;
}

function writeDataFile(dataObj) {
  const jsonStr = JSON.stringify(dataObj);
  const tmp = DATA_FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, jsonStr, 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch (_) {
    fs.writeFileSync(DATA_FILE, jsonStr, 'utf8');
  }
}

function canonicalizeForHash(val) {
  if (val === null || val === undefined) return undefined;
  if (Array.isArray(val)) {
    if (val.length === 0) return undefined;
    return val.map(canonicalizeForHash);
  }
  if (typeof val === 'object') {
    const out = {};
    const keys = Object.keys(val).sort();
    for (const k of keys) {
      if (k === 'syncStamp' || k === 'bridgeHeartbeatAt' || k === 'commands' || k === 'readBy' || k === 'lastCloudSyncAt') continue;
      const cv = canonicalizeForHash(val[k]);
      if (cv !== undefined) out[k] = cv;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  return val;
}

function computeStableContentHash(obj) {
  try {
    const canon = canonicalizeForHash(obj || {}) || {};
    return crypto.createHash('sha1').update(JSON.stringify(canon)).digest('hex');
  } catch (_) {
    return '';
  }
}

// ============================================================================
// TOMBSTONE-AWARE SMART MERGE (Exact parity with server.js & app.js!)
// ============================================================================
function mergeCleanStrings(existingObj, incomingObj) {
  if (!existingObj || typeof existingObj !== 'object') return incomingObj;
  if (!incomingObj || typeof incomingObj !== 'object') return existingObj;
  const result = { ...existingObj, ...incomingObj };
  for (const key of Object.keys(result)) {
    const exVal = existingObj[key];
    const inVal = incomingObj[key];
    if (typeof inVal === 'string' && inVal.includes('\uFFFD') && typeof exVal === 'string' && !exVal.includes('\uFFFD')) {
      result[key] = exVal;
    } else if (Array.isArray(inVal) && Array.isArray(exVal) && inVal.length === exVal.length) {
      result[key] = inVal.map((item, idx) =>
        (item && typeof item === 'object' && exVal[idx] && typeof exVal[idx] === 'object')
          ? mergeCleanStrings(exVal[idx], item)
          : item
      );
    } else if (inVal && typeof inVal === 'object' && !Array.isArray(inVal) && exVal && typeof exVal === 'object' && !Array.isArray(exVal)) {
      result[key] = mergeCleanStrings(exVal, inVal);
    }
  }
  return result;
}

function getRecordTimeMs(item) {
  if (!item || typeof item !== 'object') return 0;
  const raw = item.updatedAt || item.createdAt || item.timestamp || item.dispatchedAt || item.approvedAt || 0;
  if (raw) {
    const ms = new Date(raw).getTime();
    if (!isNaN(ms) && ms > 0) return ms;
  }
  if (item.date && typeof item.date === 'string') {
    const dMs = new Date(item.date + 'T23:59:59Z').getTime();
    if (!isNaN(dMs) && dMs > 0) return dMs;
  }
  return 0;
}

function smartMergeList(serverList, incomingList, deletedSet, minResetTs = 0) {
  const map = new Map();
  for (const item of (Array.isArray(serverList) ? serverList : [])) {
    if (!item || !item.id || (deletedSet && deletedSet.has(item.id))) continue;
    const ts = getRecordTimeMs(item);
    if (minResetTs > 0 && ts > 0 && ts < minResetTs) {
      if (deletedSet) deletedSet.add(item.id);
      continue;
    }
    map.set(item.id, item);
  }
  for (const item of (Array.isArray(incomingList) ? incomingList : [])) {
    if (!item || !item.id || (deletedSet && deletedSet.has(item.id))) continue;
    const ts = getRecordTimeMs(item);
    if (minResetTs > 0 && ts > 0 && ts < minResetTs) {
      if (deletedSet) deletedSet.add(item.id);
      continue;
    }
    if (!map.has(item.id)) {
      map.set(item.id, item);
    } else {
      const existing = map.get(item.id);
      const tEx = getRecordTimeMs(existing);
      if (ts >= tEx) {
        map.set(item.id, mergeCleanStrings(existing, item));
      } else {
        map.set(item.id, mergeCleanStrings(item, existing));
      }
    }
  }
  return Array.from(map.values());
}

function sanitizeCellPrices(raw = {}) {
  const clean = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [k, v] of Object.entries(raw)) {
    const safeKey = String(k).replace(/[.#$/\[\]]/g, '_dot_');
    const num = (v && typeof v === 'object') ? Number(v.price || 0) : Number(v || 0);
    if (num > 0 || !(safeKey in clean)) clean[safeKey] = num;
  }
  return clean;
}

function mergeWhatsAppBridgeState(cur, inc) {
  const c = (cur && typeof cur === 'object') ? cur : {};
  const i = (inc && typeof inc === 'object') ? inc : {};
  const cHb = Number(c.bridgeHeartbeatAt || 0);
  const iHb = Number(i.bridgeHeartbeatAt || 0);
  const newer = iHb >= cHb ? i : c;
  const cutoff = Date.now() - 10 * 60 * 1000;
  const cmdMap = new Map();
  const normArr = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
  for (const list of [normArr(c.commands), normArr(i.commands)]) {
    for (const cmd of list) {
      if (!cmd || !cmd.id) continue;
      if (Number(cmd.createdAtMs || 0) < cutoff) continue;
      const ex = cmdMap.get(cmd.id);
      if (!ex || Number(cmd.handledAtMs || 0) >= Number(ex.handledAtMs || 0)) cmdMap.set(cmd.id, cmd);
    }
  }
  const cGrTs = Number(c.groupRoomsUpdatedAt || 0);
  const iGrTs = Number(i.groupRoomsUpdatedAt || 0);
  const pickGroupRooms = iGrTs >= cGrTs
    ? (normArr(i.groupRooms).length > 0 || iGrTs > cGrTs ? normArr(i.groupRooms) : normArr(c.groupRooms))
    : normArr(c.groupRooms);
  const curRoomsById = new Map(normArr(c.groupRooms).filter(r => r && r.id).map(r => [r.id, r]));
  const cleanGroupRooms = pickGroupRooms
    .filter(r => r && r.id && r.groupJid)
    .map(r => curRoomsById.has(r.id) ? mergeCleanStrings(curRoomsById.get(r.id), r) : r);
  const availMap = new Map();
  for (const list of [normArr(c.availableGroups), normArr(i.availableGroups)]) {
    for (const g of list) {
      if (!g || !g.jid) continue;
      const prev = availMap.get(g.jid);
      availMap.set(g.jid, prev ? mergeCleanStrings(prev, g) : g);
    }
  }
  return {
    bridgeHeartbeatAt: Math.max(cHb, iHb),
    bridgeUrl: newer.bridgeUrl || c.bridgeUrl || i.bridgeUrl || '',
    bridgeLanUrl: newer.bridgeLanUrl || c.bridgeLanUrl || i.bridgeLanUrl || '',
    whitelistOnly: newer.whitelistOnly !== undefined ? Boolean(newer.whitelistOnly) : true,
    sessions: newer.sessions || {},
    groupRooms: cleanGroupRooms,
    groupRoomsUpdatedAt: Math.max(cGrTs, iGrTs),
    availableGroups: Array.from(availMap.values()),
    commands: Array.from(cmdMap.values()).slice(-30)
  };
}

function mergeState(current, incoming) {
  if (!current || !Array.isArray(current.users) || current.users.length === 0) {
    return incoming && typeof incoming === 'object' ? incoming : current;
  }
  if (!incoming || typeof incoming !== 'object') return current;

  const curReset = Number(current?.lastResetAt || 0);
  const incReset = Number(incoming?.lastResetAt || 0);
  const minResetTs = Math.max(curReset, incReset);

  const restoredIds = {
    ...(current?.restoredIds || {}),
    ...(incoming?.restoredIds || {})
  };

  const deletedIds = Array.from(new Set([
    ...(Array.isArray(current?.deletedIds) ? current.deletedIds : []),
    ...(Array.isArray(incoming?.deletedIds) ? incoming.deletedIds : [])
  ])).filter(id => !restoredIds[id]);
  const delSet = new Set(deletedIds);

  const listKeys = [
    'users', 'pallets', 'rawMaterials', 'logContainers', 'logItems', 'scrapItems', 'spareParts',
    'productionOrders', 'approvalRequests', 'warehouseMovements', 'salesReturns', 'clientCompensations', 'partners',
    'palletMovements', 'financialTransactions', 'checksUnderCollection', 'clientCashHandovers',
    'adminCustodyTransactions', 'adminCustodySettlements', 'accountsManagerExpenses',
    'accountsTreasuryTransactions', 'accountsTreasurySettlements', 'accountsTreasuryPendingAdvances',
    'partnerCustodyTransactions', 'partnerCustodySettlements', 'deletedSettlementsArchive',
    'customExpenseCategories', 'companyBankAccounts', 'companyBankDirectTransactions',
    'fxVaultTransactions', 'customsAgencies', 'customsClearanceInvoices', 'priceQuotations',
    'workerRoster', 'managementStaffRoster', 'workerTimesheetEntries', 'auditLogs',
    'chatMessages', 'undoHistory'
  ];

  const merged = {
    ...current,
    ...incoming,
    forceSnapshotAt: Number(incoming?.forceSnapshotAt || 0),
    restoredIds,
    lastResetAt: minResetTs,
    factoryInfo: (() => {
      const f = mergeCleanStrings(current?.factoryInfo || {}, incoming?.factoryInfo || {});
      const pickNewerSeq = (a, b) => {
        if (!a) return b;
        if (!b) return a;
        return String(b.updatedAt || '') >= String(a.updatedAt || '') ? b : a;
      };
      if (current?.factoryInfo?.warehouseReceiptSeq || incoming?.factoryInfo?.warehouseReceiptSeq) {
        f.warehouseReceiptSeq = pickNewerSeq(current?.factoryInfo?.warehouseReceiptSeq, incoming?.factoryInfo?.warehouseReceiptSeq);
      }
      if (current?.factoryInfo?.warehouseIssueSeq || incoming?.factoryInfo?.warehouseIssueSeq) {
        f.warehouseIssueSeq = pickNewerSeq(current?.factoryInfo?.warehouseIssueSeq, incoming?.factoryInfo?.warehouseIssueSeq);
      }
      return f;
    })(),
    treasuryBalances: { ...(current?.treasuryBalances || {}), ...(incoming?.treasuryBalances || {}) },
    catalog: {
      ...(current?.catalog || {}),
      ...(incoming?.catalog || {}),
      woodenPalletUnitPrice: Number(incoming?.catalog?.woodenPalletUnitPriceUpdatedAt || 0) >= Number(current?.catalog?.woodenPalletUnitPriceUpdatedAt || 0)
        ? Number(incoming?.catalog?.woodenPalletUnitPrice ?? current?.catalog?.woodenPalletUnitPrice ?? 0)
        : Number(current?.catalog?.woodenPalletUnitPrice ?? incoming?.catalog?.woodenPalletUnitPrice ?? 0),
      woodenPalletUnitPriceUpdatedAt: Math.max(Number(current?.catalog?.woodenPalletUnitPriceUpdatedAt || 0), Number(incoming?.catalog?.woodenPalletUnitPriceUpdatedAt || 0)),
      woodTypes: smartMergeList(current?.catalog?.woodTypes, incoming?.catalog?.woodTypes, delSet, 0),
      thicknesses: smartMergeList(current?.catalog?.thicknesses, incoming?.catalog?.thicknesses, delSet, 0),
      grades: smartMergeList(current?.catalog?.grades, incoming?.catalog?.grades, delSet, 0),
      dimensions: smartMergeList(current?.catalog?.dimensions, incoming?.catalog?.dimensions, delSet, 0),
      customDimensions: smartMergeList(current?.catalog?.customDimensions, incoming?.catalog?.customDimensions, delSet, 0),
      cellPrices: sanitizeCellPrices({ ...(current?.catalog?.cellPrices || {}), ...(incoming?.catalog?.cellPrices || {}) })
    }
  };

  for (const key of listKeys) {
    merged[key] = smartMergeList(current?.[key], incoming?.[key], delSet, key === 'users' ? 0 : minResetTs);
  }
  if (Array.isArray(merged.auditLogs)) {
    merged.auditLogs = [...merged.auditLogs].sort((a, b) => {
      const ta = String(a?.timestamp || a?.createdAt || a?.date || '');
      const tb = String(b?.timestamp || b?.createdAt || b?.date || '');
      if (ta !== tb) return tb.localeCompare(ta);
      return String(b?.id || '').localeCompare(String(a?.id || ''));
    });
  }
  if (Array.isArray(merged.undoHistory)) {
    merged.undoHistory = merged.undoHistory
      .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0))
      .slice(0, 12);
  }
  merged.deletedIds = Array.from(delSet).slice(-4000);
  merged.whatsappBridge = mergeWhatsAppBridgeState(current?.whatsappBridge, incoming?.whatsappBridge);
  const curStampV = Number(current?.syncStamp?.v || 0);
  const incStampV = Number(incoming?.syncStamp?.v || 0);
  merged.syncStamp = { v: Math.max(curStampV, incStampV, Date.now()) };
  return merged;
}

// ============================================================================
// OPPORTUNISTIC PC-DIRECT CLOUD SYNC (Uses ETag = 0 bytes when idle; never blocks LAN!)
// ============================================================================
function httpsJsonRequest(targetUrl, method = 'GET', bodyObj = null, extraHeaders = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    try {
      const payload = bodyObj !== null ? (typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj)) : null;
      const headers = { ...extraHeaders };
      if (payload !== null) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(payload);
      }
      const req = https.request(targetUrl, { method, headers, timeout: timeoutMs }, (res) => {
        const chunks = [];
        res.on('data', chunk => { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); });
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 0, headers: res.headers || {}, body });
        });
      });
      req.on('timeout', () => { req.destroy(new Error('timeout')); });
      req.on('error', reject);
      if (payload !== null) req.write(payload);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function tryOpportunisticDirectCloudSync() {
  if (_directCloudSyncInFlight) return false;
  _directCloudSyncInFlight = true;
  try {
    // v342 BANDWIDTH SAVER (99.99% savings!):
    // NEVER poll the 3.08 MB root JSON via X-Firebase-ETag because WhatsApp bridgeHeartbeatAt changes the root ETag every 30s!
    // Check ONLY tiny 19-byte syncStamp.json + 28-byte auditLogs/0/id.json first!
    let remoteStampV = 0;
    let remoteLastLogId = '';
    if (!syncMeta.hasUnsyncedCloudChanges) {
      const [stRes, logRes] = await Promise.all([
        httpsJsonRequest(FIREBASE_SYNC_STAMP_URL, 'GET', null, {}, 5000).catch(() => null),
        httpsJsonRequest(FIREBASE_LAST_LOG_ID_URL, 'GET', null, {}, 5000).catch(() => null)
      ]);
      if (!stRes || stRes.status !== 200) {
        if (syncMeta.pcDirectCloudOnline) {
          syncMeta.pcDirectCloudOnline = false;
          writeMeta(syncMeta);
        }
        return false;
      }
      syncMeta.pcDirectCloudOnline = true;
      try { remoteStampV = Number(JSON.parse(stRes.body || '{}')?.v || 0); } catch (_) {}
      if (logRes && logRes.status === 200) {
        try { remoteLastLogId = String(JSON.parse(logRes.body || '""') || ''); } catch (_) {}
      }
      const stampUnchanged = remoteStampV > 0 && remoteStampV === _lastSeenCloudStampV;
      const logUnchanged = !remoteLastLogId || remoteLastLogId === _lastSeenAuditLogId;
      if (stampUnchanged && logUnchanged && (Date.now() - _lastFullCloudSyncAt) < 3600000) {
        // Nothing real changed in Firebase -> 47 bytes used instead of 3.08 MB!
        return true;
      }
    }

    const reqHeaders = { 'X-Firebase-ETag': 'true' };
    if (_lastFirebaseEtag && !syncMeta.hasUnsyncedCloudChanges) {
      reqHeaders['If-None-Match'] = _lastFirebaseEtag;
    }
    const res = await httpsJsonRequest(FIREBASE_URL, 'GET', null, reqHeaders, 45000);
    if (res.status === 304) {
      syncMeta.pcDirectCloudOnline = true;
      if (remoteStampV > 0) _lastSeenCloudStampV = remoteStampV;
      if (remoteLastLogId) _lastSeenAuditLogId = remoteLastLogId;
      _lastFullCloudSyncAt = Date.now();
      writeMeta(syncMeta);
      return true;
    }
    if (res.status !== 200) {
      syncMeta.pcDirectCloudOnline = false;
      writeMeta(syncMeta);
      return false;
    }
    syncMeta.pcDirectCloudOnline = true;
    if (res.headers.etag) _lastFirebaseEtag = String(res.headers.etag);
    const fbData = JSON.parse(res.body || 'null');
    if (!fbData || !Array.isArray(fbData.users) || fbData.users.length === 0) return false;
    _lastFullCloudSyncAt = Date.now();
    const fbStampV = Number(fbData?.syncStamp?.v || remoteStampV || 0);
    if (fbStampV > 0) _lastSeenCloudStampV = fbStampV;
    const fbTopLogId = Array.isArray(fbData.auditLogs) && fbData.auditLogs[0]?.id ? String(fbData.auditLogs[0].id) : remoteLastLogId;
    if (fbTopLogId) _lastSeenAuditLogId = fbTopLogId;

    const current = readDataFile();
    const curHash = computeStableContentHash(current);
    const fbHash = computeStableContentHash(fbData);
    const merged = mergeState(current, fbData);
    const mergedHash = computeStableContentHash(merged);

    if (mergedHash !== curHash) {
      writeDataFile(merged);
      syncMeta.lanVersion = Number(syncMeta.lanVersion || 0) + 1;
    }

    if (syncMeta.hasUnsyncedCloudChanges || mergedHash !== fbHash) {
      const slimForCloud = {
        ...merged,
        undoHistory: Array.isArray(merged.undoHistory) ? merged.undoHistory.slice(0, 2) : [],
        auditLogs: Array.isArray(merged.auditLogs)
          ? [...merged.auditLogs].sort((a, b) => {
              const ta = String(a?.timestamp || a?.createdAt || a?.date || '');
              const tb = String(b?.timestamp || b?.createdAt || b?.date || '');
              if (ta !== tb) return tb.localeCompare(ta);
              return String(b?.id || '').localeCompare(String(a?.id || ''));
            }).slice(0, 500)
          : []
      };
      const putRes = await httpsJsonRequest(FIREBASE_URL, 'PUT', slimForCloud, {}, 60000);
      if (putRes.status >= 200 && putRes.status < 300) {
        const newStamp = Date.now();
        await httpsJsonRequest(FIREBASE_SYNC_STAMP_URL, 'PUT', { v: newStamp }, {}, 5000).catch(() => {});
        _lastSeenCloudStampV = newStamp;
        syncMeta.hasUnsyncedCloudChanges = false;
        syncMeta.unsyncedChangesCount = 0;
        syncMeta.lastCloudSyncAt = new Date().toISOString();
        _lastRemoteHash = mergedHash;
        _lastFirebaseEtag = '';
        console.log(`[LAN-Sync] ☁️✅ الكمبيوتر رفع ودامج البيانات مع السحابة مباشرة (${syncMeta.lastCloudSyncAt})`);
      }
    } else {
      syncMeta.lastCloudSyncAt = new Date().toISOString();
      _lastRemoteHash = fbHash;
    }
    writeMeta(syncMeta);
    return true;
  } catch (_) {
    if (syncMeta.pcDirectCloudOnline) {
      syncMeta.pcDirectCloudOnline = false;
      writeMeta(syncMeta);
    }
    return false;
  } finally {
    _directCloudSyncInFlight = false;
  }
}

let _immediateCloudSyncTimer = null;
function scheduleImmediateCloudSync(delayMs = 250) {
  if (_immediateCloudSyncTimer) clearTimeout(_immediateCloudSyncTimer);
  _immediateCloudSyncTimer = setTimeout(() => {
    _immediateCloudSyncTimer = null;
    tryOpportunisticDirectCloudSync().catch(() => {});
  }, delayMs);
}

function buildStatusPayload() {
  const allLanIps = getAllLanIps();
  const lanIp = allLanIps[0] || '127.0.0.1';
  return {
    ok: true,
    mode: 'factory_lan_relay',
    lanIp,
    allLanIps,
    port: PORT,
    lanUrl: `http://${lanIp}:${PORT}`,
    lanVersion: Number(syncMeta.lanVersion || 0),
    hasUnsyncedCloudChanges: Boolean(syncMeta.hasUnsyncedCloudChanges),
    unsyncedChangesCount: Number(syncMeta.unsyncedChangesCount || 0),
    lastLanSaveAt: syncMeta.lastLanSaveAt,
    lastCloudSyncAt: syncMeta.lastCloudSyncAt,
    lastCarrierPickupAt: syncMeta.lastCarrierPickupAt,
    lastCarrierPickupVersion: Number(syncMeta.lastCarrierPickupVersion || 0),
    lastCarrierAckAt: syncMeta.lastCarrierAckAt,
    lastCarrierName: syncMeta.lastCarrierName || '',
    pcDirectCloudOnline: Boolean(syncMeta.pcDirectCloudOnline),
    recentUnsyncedLogs: Array.isArray(syncMeta.recentUnsyncedLogs) ? syncMeta.recentUnsyncedLogs.slice(0, 40) : [],
    otaVersion: Number(getLocalOtaManifestInfo().version || syncMeta.otaVersion || 0),
    otaTag: `v${Number(getLocalOtaManifestInfo().version || syncMeta.otaVersion || 0)}`,
    lastOtaUpdateAt: syncMeta.lastOtaUpdateAt || null,
    lastOtaSource: syncMeta.lastOtaSource || '',
    serverTime: new Date().toISOString()
  };
}

// ============================================================================
// AUTOMATIC SYSTEM FILES OTA ENGINE (Cloud Direct + Offline Mobile Carrier!)
// ============================================================================
function isSafeOtaRelPath(relPath) {
  if (typeof relPath !== 'string') return false;
  const clean = relPath.trim().replace(/\\/g, '/');
  if (!clean || clean.startsWith('/') || clean.includes('..') || clean.includes('\0')) return false;
  if (!/^[a-zA-Z0-9_\-\.\/]+$/.test(clean)) return false;
  if (clean.includes('/')) return false; // only root files inside public/
  const ext = path.extname(clean).toLowerCase();
  if (!OTA_ALLOWED_EXTS.has(ext)) return false;
  if (clean === 'version_manifest.json') return false; // written atomically last
  return true;
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function detectVersionFromSwOnDisk() {
  try {
    const swPath = path.join(WEB_DIR, 'sw.js');
    if (!fs.existsSync(swPath)) return 0;
    const txt = fs.readFileSync(swPath, 'utf8');
    const m = txt.match(/al-asimah-factory-v(\d+)/);
    return m ? Number(m[1]) : 0;
  } catch (_) {
    return 0;
  }
}

function getLocalOtaManifestInfo() {
  const swVer = detectVersionFromSwOnDisk();
  let manifestObj = null;
  try {
    if (fs.existsSync(OTA_MANIFEST_FILE)) {
      manifestObj = JSON.parse(fs.readFileSync(OTA_MANIFEST_FILE, 'utf8'));
    }
  } catch (_) {}

  const version = Math.max(Number(manifestObj?.version || 0), swVer);
  const listedFiles = Array.isArray(manifestObj?.files) ? manifestObj.files : [];
  const verifiedFiles = [];

  for (const f of listedFiles) {
    if (!f || !isSafeOtaRelPath(f.path)) continue;
    const abs = path.join(WEB_DIR, f.path);
    if (!fs.existsSync(abs)) continue;
    try {
      const buf = fs.readFileSync(abs);
      verifiedFiles.push({
        path: f.path,
        size: buf.length,
        sha256: sha256Buffer(buf)
      });
    } catch (_) {}
  }

  return {
    version,
    tag: `v${version}`,
    generatedAt: manifestObj?.generatedAt || null,
    files: verifiedFiles,
    lastOtaUpdateAt: syncMeta.lastOtaUpdateAt || null,
    lastOtaSource: syncMeta.lastOtaSource || ''
  };
}

function fetchUrlBuffer(urlStr, timeoutMs = 15000, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(urlStr);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request({
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'AlAsimah-LAN-OTA/1.0' }
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          return resolve(fetchUrlBuffer(new URL(res.headers.location, urlStr).toString(), timeoutMs, redirectsLeft - 1));
        }
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(buf);
          } else {
            reject(new Error(`HTTP ${res.statusCode} for ${urlStr}`));
          }
        });
      });
      req.setTimeout(timeoutMs, () => { req.destroy(new Error('OTA fetch timeout')); });
      req.on('error', reject);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

function applyOtaUpdateAtomically(remoteManifest, fileBuffersMap, sourceLabel = 'ota') {
  if (!remoteManifest || typeof remoteManifest !== 'object') {
    throw new Error('Invalid OTA manifest');
  }
  const targetVer = Number(remoteManifest.version || 0);
  if (!Number.isFinite(targetVer) || targetVer <= 0) {
    throw new Error('Invalid OTA version');
  }
  const localInfo = getLocalOtaManifestInfo();
  if (targetVer < localInfo.version) {
    return { ok: true, skipped: true, reason: 'already_newer', currentVersion: localInfo.version };
  }

  const manifestFiles = Array.isArray(remoteManifest.files) ? remoteManifest.files : [];
  if (manifestFiles.length === 0) {
    throw new Error('Empty manifest files list');
  }

  const localHashMap = new Map(localInfo.files.map(f => [f.path, f.sha256]));
  const stagedWrites = [];

  for (const entry of manifestFiles) {
    if (!entry || !isSafeOtaRelPath(entry.path)) continue;
    const expectedHash = String(entry.sha256 || '').toLowerCase();
    const curLocalHash = localHashMap.get(entry.path) || '';
    const hasIncoming = Object.prototype.hasOwnProperty.call(fileBuffersMap, entry.path);

    if (curLocalHash && expectedHash && curLocalHash === expectedHash && !hasIncoming) {
      continue; // Already identical on disk!
    }
    if (!hasIncoming) {
      // Required changed file missing -> abort before modifying ANYTHING on disk!
      throw new Error(`Missing required changed OTA file: ${entry.path}`);
    }
    const buf = fileBuffersMap[entry.path];
    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      throw new Error(`Empty buffer for OTA file: ${entry.path}`);
    }
    if (expectedHash) {
      const actualHash = sha256Buffer(buf);
      if (actualHash !== expectedHash) {
        throw new Error(`SHA-256 mismatch for ${entry.path} (expected ${expectedHash.slice(0, 12)}, got ${actualHash.slice(0, 12)})`);
      }
    }
    if (entry.path === 'index.html' && !buf.toString('utf8').includes('id="app"')) {
      throw new Error('Corrupt index.html rejected');
    }
    if (entry.path === 'app.js' && buf.length < 100000) {
      throw new Error('Truncated app.js rejected');
    }
    if (entry.path === 'lan_sync_server.ota.js') {
      const srvCode = buf.toString('utf8');
      if (buf.length < 10000 || !srvCode.includes('applyOtaUpdateAtomically') || !srvCode.includes('http.createServer')) {
        throw new Error('Invalid or truncated lan_sync_server.ota.js rejected');
      }
      // Verify 100% valid JS syntax before touching disk!
      new vm.Script(srvCode, { filename: 'lan_sync_server.ota.js' });
    }
    stagedWrites.push({ relPath: entry.path, buf });
  }

  // Write all verified files atomically (.ota.tmp -> renameSync)
  const updatedFiles = [];
  let serverSelfUpdated = false;
  for (const item of stagedWrites) {
    const dst = path.join(WEB_DIR, item.relPath);
    const tmp = `${dst}.ota.tmp`;
    fs.writeFileSync(tmp, item.buf);
    fs.renameSync(tmp, dst);
    updatedFiles.push(item.relPath);

    // Self-update running lan_sync_server.js safely when lan_sync_server.ota.js changes!
    if (item.relPath === 'lan_sync_server.ota.js') {
      const serverSelfPath = path.join(__dirname, 'lan_sync_server.js');
      const curSelfBuf = fs.existsSync(serverSelfPath) ? fs.readFileSync(serverSelfPath) : null;
      if (!curSelfBuf || sha256Buffer(curSelfBuf) !== sha256Buffer(item.buf)) {
        try {
          if (curSelfBuf) fs.writeFileSync(`${serverSelfPath}.bak`, curSelfBuf);
        } catch (_) {}
        const srvTmp = `${serverSelfPath}.ota.tmp`;
        fs.writeFileSync(srvTmp, item.buf);
        fs.renameSync(srvTmp, serverSelfPath);
        serverSelfUpdated = true;
      }
    }
  }

  // Write version_manifest.json LAST so power loss mid-write never leaves mismatched state
  const manifestTmp = `${OTA_MANIFEST_FILE}.ota.tmp`;
  fs.writeFileSync(manifestTmp, JSON.stringify(remoteManifest, null, 2), 'utf8');
  fs.renameSync(manifestTmp, OTA_MANIFEST_FILE);

  syncMeta.otaVersion = targetVer;
  syncMeta.lastOtaUpdateAt = new Date().toISOString();
  syncMeta.lastOtaSource = String(sourceLabel || 'ota').slice(0, 80);
  writeMeta(syncMeta);

  console.log(`[LAN-OTA] 🚀✅ تم تحديث ملفات السيستم على كمبيوتر المصنع تلقائياً إلى الإصدار v${targetVer} (${updatedFiles.length} ملف محدّث${serverSelfUpdated ? ' + تحديث السيرفر نفسه' : ''} — المصدر: ${sourceLabel})`);
  if (serverSelfUpdated && process.env.LAN_OTA_DISABLE_RESTART !== '1') {
    scheduleGracefulServerRestart();
  }
  return { ok: true, skipped: false, newVersion: targetVer, updatedFiles, serverSelfUpdated, source: sourceLabel };
}

let _restartScheduled = false;
function scheduleGracefulServerRestart() {
  if (_restartScheduled) return;
  _restartScheduled = true;
  console.log('[LAN-OTA] 🔄 جاري إعادة تشغيل سيرفر المصنع تلقائياً لتفعيل نسخة السيرفر الجديدة...');
  setTimeout(() => {
    let spawned = false;
    const spawnAndExit = () => {
      if (spawned) return;
      spawned = true;
      try {
        const child = spawn(process.execPath, [path.join(__dirname, 'lan_sync_server.js')], {
          cwd: __dirname,
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref();
      } catch (err) {
        console.error('[LAN-OTA] Failed to respawn server:', err.message);
      }
      setTimeout(() => process.exit(0), 250);
    };
    try {
      server.close(spawnAndExit);
      setTimeout(spawnAndExit, 2500);
    } catch (_) {
      spawnAndExit();
    }
  }, 1200);
}

async function tryDirectCloudOtaUpdate() {
  if (_directCloudOtaInFlight) return { ok: false, reason: 'in_flight' };
  _directCloudOtaInFlight = true;
  try {
    const manifestUrl = `${CLOUD_OTA_BASE_URL}version_manifest.json?t=${Date.now()}`;
    const rawBuf = await fetchUrlBuffer(manifestUrl, 8000);
    const remoteManifest = JSON.parse(rawBuf.toString('utf8'));
    if (!remoteManifest || !Number(remoteManifest.version) || !Array.isArray(remoteManifest.files)) {
      return { ok: false, reason: 'invalid_manifest' };
    }
    const localInfo = getLocalOtaManifestInfo();
    const localHashMap = new Map(localInfo.files.map(f => [f.path, f.sha256]));
    const changedEntries = remoteManifest.files.filter(f =>
      f && isSafeOtaRelPath(f.path) && localHashMap.get(f.path) !== String(f.sha256 || '').toLowerCase()
    );
    if (Number(remoteManifest.version) <= localInfo.version && changedEntries.length === 0) {
      return { ok: true, skipped: true, currentVersion: localInfo.version };
    }
    if (Number(remoteManifest.version) < localInfo.version) {
      return { ok: true, skipped: true, currentVersion: localInfo.version };
    }

    const fileBuffersMap = {};
    for (const f of changedEntries) {
      const fUrl = `${CLOUD_OTA_BASE_URL}${f.path}?v=${remoteManifest.version}&t=${Date.now()}`;
      fileBuffersMap[f.path] = await fetchUrlBuffer(fUrl, 20000);
    }
    return applyOtaUpdateAtomically(remoteManifest, fileBuffersMap, 'cloud_direct');
  } catch (_) {
    return { ok: false, reason: 'offline_or_unreachable' };
  } finally {
    _directCloudOtaInFlight = false;
  }
}

function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const str = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, X-Cloud-Already-Synced, X-Carrier-Name, X-Action-Label',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    ...extraHeaders
  });
  res.end(str);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, X-Cloud-Already-Synced, X-Carrier-Name, X-Action-Label',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS'
    });
    res.end();
    return;
  }

  // 1) Lightweight LAN Relay Status (250 bytes, 0 internet!)
  if (pathname === '/api/lan-status' && req.method === 'GET') {
    return sendJson(res, 200, buildStatusPayload());
  }

  // 2) Legacy compatibility /api/server-info
  if (pathname === '/api/server-info' && req.method === 'GET') {
    const status = buildStatusPayload();
    return sendJson(res, 200, {
      lanUrl: status.lanUrl,
      tunnelUrl: '',
      mode: 'factory_lan_relay',
      ...status
    });
  }

  // 3) Read local factory state (Mobile Carrier polls this over Wi-Fi!)
  if (pathname === '/api/data' && req.method === 'GET') {
    const data = readDataFile();
    if (reqUrl.searchParams.get('carrier') === '1') {
      syncMeta.lastCarrierPickupAt = new Date().toISOString();
      syncMeta.lastCarrierPickupVersion = Number(syncMeta.lanVersion || 0);
      const cName = reqUrl.searchParams.get('carrierName') || req.headers['x-carrier-name'] || '';
      if (cName) syncMeta.lastCarrierName = String(cName).slice(0, 80);
      writeMeta(syncMeta);
    }
    return sendJson(res, 200, data, {
      'X-Lan-Version': String(syncMeta.lanVersion || 0),
      'X-Lan-Has-Unsynced': syncMeta.hasUnsyncedCloudChanges ? '1' : '0'
    });
  }

  // 4) Save / Merge into local factory state (from PC or Mobile over Wi-Fi!)
  if ((pathname === '/api/data' || pathname === '/api/sync') && (req.method === 'POST' || req.method === 'PUT')) {
    try {
      const incoming = await readJsonBody(req);
      const current = readDataFile();
      const forceReplace = Boolean(incoming && incoming._forceReplace);
      if (incoming && typeof incoming === 'object') delete incoming._forceReplace;

      const curHash = computeStableContentHash(current);
      const merged = forceReplace ? incoming : mergeState(current, incoming);
      const mergedHash = computeStableContentHash(merged);

      const alreadyCloudSynced = req.headers['x-cloud-already-synced'] === '1';
      if (mergedHash !== curHash || forceReplace) {
        writeDataFile(merged);
        syncMeta.lanVersion = Number(syncMeta.lanVersion || 0) + 1;
        syncMeta.lastLanSaveAt = new Date().toISOString();
        if (alreadyCloudSynced) {
          syncMeta.hasUnsyncedCloudChanges = false;
          syncMeta.unsyncedChangesCount = 0;
          syncMeta.recentUnsyncedLogs = [];
          syncMeta.lastCloudSyncAt = new Date().toISOString();
        } else {
          syncMeta.hasUnsyncedCloudChanges = true;
          syncMeta.unsyncedChangesCount = Number(syncMeta.unsyncedChangesCount || 0) + 1;
          try {
            let hdrLbl = '';
            if (req.headers['x-action-label']) {
              try { hdrLbl = decodeURIComponent(String(req.headers['x-action-label'])).trim(); } catch (_) { hdrLbl = String(req.headers['x-action-label']).trim(); }
            }
            const topLog = Array.isArray(merged?.auditLogs) && merged.auditLogs[0] ? merged.auditLogs[0] : null;
            const entryLabel = hdrLbl || (topLog?.action ? `${topLog.userName || 'المستخدم'}: ${topLog.action}` : 'تحديث بيانات على كمبيوتر المصنع');
            const prevList = Array.isArray(syncMeta.recentUnsyncedLogs) ? syncMeta.recentUnsyncedLogs : [];
            if (!prevList.some(x => x && x.label === entryLabel && x.at && (Date.now() - Date.parse(x.at) < 15000))) {
              prevList.unshift({ at: new Date().toISOString(), label: String(entryLabel).slice(0, 180) });
            }
            syncMeta.recentUnsyncedLogs = prevList.slice(0, 40);
          } catch (_) {}
          // Online-First Priority: if this PC has internet right now, push immediately to Firebase (<1s)!
          scheduleImmediateCloudSync(250);
        }
        writeMeta(syncMeta);
      }

      return sendJson(res, 200, merged, {
        'X-Lan-Version': String(syncMeta.lanVersion || 0),
        'X-Lan-Has-Unsynced': syncMeta.hasUnsyncedCloudChanges ? '1' : '0'
      });
    } catch (err) {
      return sendJson(res, 400, { error: 'Invalid JSON payload', details: err.message });
    }
  }

  // 5) Cloud Sync ACK from Mobile Carrier (or PC) after confirmed Firebase upload!
  if (pathname === '/api/lan-cloud-ack' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const ackedVersion = Number(body?.ackedLanVersion || 0);
      const carrierName = String(body?.carrierName || req.headers['x-carrier-name'] || 'الموبايل الناقل').slice(0, 80);
      const versionBeforeAckMerge = Number(syncMeta.lanVersion || 0);
      let merged = readDataFile();

      if (body?.state && typeof body.state === 'object' && Array.isArray(body.state.users) && body.state.users.length > 0) {
        const curHash = computeStableContentHash(merged);
        merged = mergeState(merged, body.state);
        const nextHash = computeStableContentHash(merged);
        if (nextHash !== curHash) {
          writeDataFile(merged);
          syncMeta.lanVersion = versionBeforeAckMerge + 1;
        }
      }

      const nowIso = new Date().toISOString();
      syncMeta.lastCloudSyncAt = nowIso;
      syncMeta.lastCarrierAckAt = nowIso;
      syncMeta.lastCarrierName = carrierName;
      // Only clear pending flag if no brand-new PC edits happened AFTER the version the mobile uploaded!
      if (ackedVersion === 0 || ackedVersion >= versionBeforeAckMerge) {
        syncMeta.hasUnsyncedCloudChanges = false;
        syncMeta.unsyncedChangesCount = 0;
        syncMeta.recentUnsyncedLogs = [];
      }
      writeMeta(syncMeta);
      console.log(`[LAN-Sync] 📲☁️✅ تم تأكيد رفع البيانات للسحابة عبر (${carrierName}) وتحديث كمبيوتر المصنع.`);
      return sendJson(res, 200, { ok: true, status: buildStatusPayload(), state: merged });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 5B) OTA System Files Manifest (PC reports its current version + per-file SHA-256 hashes)
  if (pathname === '/api/lan-ota-manifest' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, ...getLocalOtaManifestInfo() });
  }

  // 5C) OTA System Files Push from Updated Mobile Phone over Offline Factory Wi-Fi!
  if (pathname === '/api/lan-ota-push' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 45 * 1024 * 1024);
      const manifest = body?.manifest;
      const incomingFiles = body?.files || {};
      const carrierName = String(body?.carrierName || req.headers['x-carrier-name'] || 'موبايل ناقل').slice(0, 80);
      const fileBuffersMap = {};
      for (const [relPath, val] of Object.entries(incomingFiles)) {
        if (!isSafeOtaRelPath(relPath)) continue;
        if (typeof val === 'string') {
          fileBuffersMap[relPath] = Buffer.from(val, 'utf8');
        } else if (val && typeof val === 'object' && val.encoding === 'base64' && typeof val.data === 'string') {
          fileBuffersMap[relPath] = Buffer.from(val.data, 'base64');
        }
      }
      const result = applyOtaUpdateAtomically(manifest, fileBuffersMap, `mobile_carrier:${carrierName}`);
      return sendJson(res, 200, { ...result, status: buildStatusPayload() });
    } catch (err) {
      console.warn(`[LAN-OTA] ⚠️ رفض حزمة تحديث غير صالحة: ${err.message}`);
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 6) Static files from public/ (100% offline over factory Wi-Fi!)
  let relPath = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  relPath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(WEB_DIR, relPath);
  if (!filePath.startsWith(WEB_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(WEB_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': (ext === '.html' || ext === '.js' || ext === '.css') ? 'no-cache, must-revalidate' : 'public, max-age=86400'
    });
    res.end(content);
  } catch (err) {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getAllLanIps();
  const primaryIp = ips[0] || '127.0.0.1';
  console.log('');
  console.log('========================================================================');
  console.log('🏭 نظام مصنع العاصمة — سيرفر المزامنة المحلية (واي فاي المصنع)');
  console.log('========================================================================');
  console.log(`💻 رابط فتح النظام على كمبيوتر المصنع : http://localhost:${PORT}`);
  console.log(`📱 رابط فتح النظام على موبايل المدير  : http://${primaryIp}:${PORT}`);
  if (ips.length > 1) {
    console.log(`📶 عناوين شبكة إضافية على هذا الجهاز  : ${ips.map(ip => `http://${ip}:${PORT}`).join('  |  ')}`);
  }
  console.log('------------------------------------------------------------------------');
  console.log('✅ يعمل بدون إنترنت تماماً على راوتر المصنع المحلي.');
  console.log('📲 بمجرد فتح الرابط على الموبايل وهو على نفس الواي فاي، يسحب البيانات فوراً.');
  console.log('☁️ بمجرد انتقال الموبايل والتقاطه للإنترنت (4G)، يرفع البيانات للسحابة تلقائياً.');
  console.log('🔒 جسر الواتساب غير مفعّل هنا (يعمل 24/7 على السيرفر السحابي بدون تعارض).');
  console.log('========================================================================');
  console.log('');

  // Try once immediately on startup so local cache syncs with Firebase right away
  setTimeout(() => { tryOpportunisticDirectCloudSync().catch(() => {}); }, 1200);
  // Check opportunistically every 25 seconds (uses ETag so 0 bytes when idle; uploads immediately when internet returns!)
  setInterval(() => { tryOpportunisticDirectCloudSync().catch(() => {}); }, 25000);
  // Automatic System Files OTA update when Factory PC has internet (startup +15s, then every 30 minutes)
  setTimeout(() => { tryDirectCloudOtaUpdate().catch(() => {}); }, 15000);
  setInterval(() => { tryDirectCloudOtaUpdate().catch(() => {}); }, 30 * 60 * 1000);

  // v347 INSTANT ZERO-TOUCH UDP DISCOVERY BEACON (port 41895):
  // Any mobile entering Factory Wi-Fi discovers this PC IP in < 1 second without scanning 254 IPs!
  startUdpDiscoveryBeacon();
});

function buildUdpBeaconPayload() {
  const allIps = getAllLanIps();
  const primaryIp = allIps[0] || '127.0.0.1';
  const otaVer = Number(getLocalOtaManifestInfo().version || syncMeta.otaVersion || 0);
  return Buffer.from(JSON.stringify({
    mode: 'factory_lan_relay',
    port: PORT,
    lanIp: primaryIp,
    allLanIps: allIps,
    lanUrl: `http://${primaryIp}:${PORT}`,
    lanVersion: Number(syncMeta.lanVersion || 0),
    otaVersion: otaVer
  }), 'utf8');
}

function getSubnetBroadcastAddresses() {
  const bcasts = new Set(['255.255.255.255']);
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net && net.family === 'IPv4' && !net.internal && net.address && !net.address.startsWith('169.254.')) {
          const parts = net.address.split('.');
          if (parts.length === 4) {
            bcasts.add(`${parts[0]}.${parts[1]}.${parts[2]}.255`);
          }
        }
      }
    }
  } catch (_) {}
  return Array.from(bcasts);
}

function startUdpDiscoveryBeacon() {
  try {
    const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    udp.on('error', () => {});
    udp.on('message', (msg, rinfo) => {
      try {
        const text = msg.toString('utf8').trim();
        if (text.includes('AL_ASIMAH_DISCOVER')) {
          const reply = buildUdpBeaconPayload();
          udp.send(reply, 0, reply.length, rinfo.port, rinfo.address, () => {});
        }
      } catch (_) {}
    });
    udp.bind(UDP_DISCOVERY_PORT, '0.0.0.0', () => {
      try { udp.setBroadcast(true); } catch (_) {}
      const sendBroadcast = () => {
        try {
          const payload = buildUdpBeaconPayload();
          for (const addr of getSubnetBroadcastAddresses()) {
            udp.send(payload, 0, payload.length, UDP_DISCOVERY_PORT, addr, () => {});
          }
        } catch (_) {}
      };
      sendBroadcast();
      setInterval(sendBroadcast, 2500);
    });
  } catch (_) {}
}
