/* ============================================================================
   CLOUD ANTI-WIPE SHIELD & 30-DAY AUTO DAILY SNAPSHOTS (v211)
   1) Bidirectional Anti-Wipe Hard Guard:
      - Cloud -> Device: Refuses to wipe or overwrite healthy local data if
        Firebase returns null, empty, or catastrophically shrunk data (>40% drop).
      - Device -> Cloud: Refuses to PUT a stale/empty/shrunk device state over
        healthy Firebase cloud data (unless explicit Partner forceReplaceMode).
   2) Auto Daily Cloud Snapshots (last 30 days):
      - Stored in isolated Firebase path:
        /al_asimah_factory_daily_backups/<YYYY-MM-DD>.json
      - Automatically captures 1 full snapshot per day + auto-prunes >30 days.
      - Partner-only UI modal in Settings -> Backup to view, take instant snapshot,
        download JSON, or restore any daily snapshot safely!
   ============================================================================ */

const DAILY_BACKUPS_FIREBASE_BASE = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_daily_backups';
const DAILY_BACKUP_RETENTION_DAYS = 30;
let _dailyBackupCheckedDateKey = '';

function computeStateIntegrityFootprint(s) {
  if (!s || typeof s !== 'object') {
    return { valid: false, users: 0, partners: 0, orders: 0, finTxs: 0, pallets: 0, palletMoves: 0, totalCritical: 0 };
  }
  const users = Array.isArray(s.users) ? s.users.filter(Boolean).length : 0;
  const partners = Array.isArray(s.partners) ? s.partners.filter(Boolean).length : 0;
  const orders = Array.isArray(s.productionOrders) ? s.productionOrders.filter(Boolean).length : 0;
  const finTxs = Array.isArray(s.financialTransactions) ? s.financialTransactions.filter(Boolean).length : 0;
  const pallets = Array.isArray(s.pallets) ? s.pallets.filter(Boolean).length : 0;
  const palletMoves = Array.isArray(s.palletMovements) ? s.palletMovements.filter(Boolean).length : 0;
  const totalCritical = partners + orders + finTxs + pallets + palletMoves;
  return { valid: users >= 2, users, partners, orders, finTxs, pallets, palletMoves, totalCritical };
}

function validateCloudTransitionAntiWipe(baseState, candidateState, direction = 'device_to_cloud', isExplicitForceReplace = false) {
  if (isExplicitForceReplace) {
    return { safe: true, reason: 'explicit_force_replace' };
  }
  const cand = computeStateIntegrityFootprint(candidateState);
  if (!cand.valid) {
    return { safe: false, reason: 'النسخة الواردة غير صالحة أو فارغة من حسابات المستخدمين.' };
  }
  const base = computeStateIntegrityFootprint(baseState);
  // If baseline is very small (fresh install), allow normal growth/changes
  if (!base.valid || base.totalCritical < 20) {
    return { safe: true, reason: 'small_baseline' };
  }

  // Block catastrophic disappearance across core tables (>40% sudden drop)
  if (cand.totalCritical < Math.floor(base.totalCritical * 0.6)) {
    return {
      safe: false,
      reason: `تم اكتشاف نقص حاد مفاجئ في إجمالي السجلات (${base.totalCritical} ← ${cand.totalCritical}) — تم إيقاف ${direction === 'cloud_to_device' ? 'استبدال الجهاز' : 'الرفع للسحابة'} لحماية البيانات!`
    };
  }
  if (base.partners >= 10 && cand.partners < Math.floor(base.partners * 0.6)) {
    return {
      safe: false,
      reason: `تم اكتشاف نقص حاد مفاجئ في عدد العملاء (${base.partners} ← ${cand.partners}) — تم حظر العملية لحماية البيانات!`
    };
  }
  if (base.orders >= 5 && cand.orders === 0) {
    return { safe: false, reason: `تم اكتشاف اختفاء كامل للطلبيات (${base.orders} ← 0) — تم حظر العملية!` };
  }
  if (base.finTxs >= 5 && cand.finTxs === 0) {
    return { safe: false, reason: `تم اكتشاف اختفاء كامل للسجلات المالية (${base.finTxs} ← 0) — تم حظر العملية!` };
  }

  return { safe: true, reason: 'ok' };
}

function notifyAntiWipeShieldTriggered(direction, reason) {
  try {
    console.warn('[CLOUD_SHIELD BLOCKED]', direction, reason);
    if (typeof showToast === 'function') {
      showToast(`🛡️ درع حماية البيانات أوقف عملية خطرة: ${reason}`, 'error');
    }
  } catch (_) {}
}

function _getTodayDateKeyLocal() {
  if (typeof todayStr === 'function') return todayStr();
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function saveDailyCloudBackupSnapshot(forceNow = false, customTag = '') {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, reason: 'offline' };
  if (typeof state === 'undefined' || !state) return { ok: false, reason: 'no_state' };
  const fp = computeStateIntegrityFootprint(state);
  if (!fp.valid || fp.totalCritical < 5) return { ok: false, reason: 'empty_state' };

  const todayKey = _getTodayDateKeyLocal();
  const snapKey = customTag ? `${todayKey}_${customTag}` : todayKey;

  if (!forceNow && !customTag) {
    if (_dailyBackupCheckedDateKey === todayKey) return { ok: true, skipped: true };
    try {
      const checkRes = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${todayKey}/meta.json`, { cache: 'no-store' });
      if (checkRes.ok) {
        const existingMeta = await checkRes.json();
        if (existingMeta && existingMeta.savedAt) {
          _dailyBackupCheckedDateKey = todayKey;
          return { ok: true, skipped: true };
        }
      }
    } catch (_) {
      return { ok: false, reason: 'network_check_failed' };
    }
  }

  const nowIso = new Date().toISOString();
  const snapshotObj = {
    meta: {
      key: snapKey,
      date: todayKey,
      savedAt: nowIso,
      savedBy: (typeof currentUser !== 'undefined' && currentUser?.name) ? currentUser.name : 'النظام التلقائي',
      partnersCount: fp.partners,
      ordersCount: fp.orders,
      finTxsCount: fp.finTxs,
      palletsCount: fp.pallets,
      palletMovesCount: fp.palletMoves,
      totalCritical: fp.totalCritical,
      isManual: Boolean(forceNow || customTag)
    },
    data: state
  };

  try {
    const putRes = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${snapKey}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshotObj)
    });
    if (!putRes.ok) return { ok: false, reason: `HTTP_${putRes.status}` };
    if (!customTag) _dailyBackupCheckedDateKey = todayKey;

    // Auto-prune daily snapshots older than 30 days (keep manual/emergency snapshots safe too if recent)
    pruneOldDailyCloudBackups().catch(() => {});
    return { ok: true, key: snapKey, meta: snapshotObj.meta };
  } catch (err) {
    return { ok: false, reason: err?.message || 'put_failed' };
  }
}

async function pruneOldDailyCloudBackups() {
  try {
    const res = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}.json?shallow=true`, { cache: 'no-store' });
    if (!res.ok) return;
    const keysObj = await res.json();
    if (!keysObj || typeof keysObj !== 'object') return;
    const keys = Object.keys(keysObj).sort();
    const cutoffMs = Date.now() - (DAILY_BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    for (const k of keys) {
      const m = k.match(/^(\d{4}-\d{2}-\d{2})/);
      if (!m) continue;
      const dtMs = Date.parse(m[1] + 'T00:00:00Z');
      if (Number.isFinite(dtMs) && dtMs < cutoffMs) {
        await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${encodeURIComponent(k)}.json`, { method: 'DELETE' }).catch(() => {});
      }
    }
  } catch (_) {}
}

function scheduleAutoDailyCloudBackup() {
  setTimeout(() => {
    saveDailyCloudBackupSnapshot(false).catch(() => {});
  }, 6500);
}

async function openDailyCloudBackupsModal() {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) {
    alert('⛔ استعراض واستعادة النسخ الاحتياطية اليومية السحابية متاح للشركاء فقط (م. عبدالمنعم و م. وهدان)!');
    return;
  }
  const existing = document.getElementById('cloud-backups-modal-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'cloud-backups-modal-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10085';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:760px;">
      <div class="card-header">
        <div>
          <div class="card-title" style="color:#0f766e;">🛡️📸 النسخ الاحتياطية اليومية التلقائية على السحابة (آخر 30 يوم)</div>
          <small style="color:var(--text-muted);font-weight:700;">مخزّنة في مجلد منفصل ومستقل عن قاعدة البيانات الحية — للاستعادة الآمنة في أي لحظة</small>
        </div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('cloud-backups-modal-overlay')?.remove()">✕</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="triggerManualCloudBackupFromModal()">
          📸 أخذ لقطة احتياطية سحابية الآن
        </button>
        <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="loadDailyCloudBackupsListIntoModal()">
          🔄 تحديث القائمة
        </button>
      </div>
      <div id="cloud-backups-list-body" style="padding:14px;text-align:center;color:var(--text-muted);font-weight:800;">
        ⏳ جاري تحميل قائمة النسخ اليومية من السحابة...
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  await loadDailyCloudBackupsListIntoModal();
}

async function triggerManualCloudBackupFromModal() {
  const tag = 'manual_' + String(Date.now()).slice(-4);
  const res = await saveDailyCloudBackupSnapshot(true, tag);
  if (res.ok) {
    if (typeof showToast === 'function') showToast('✅ تم حفظ لقطة احتياطية سحابية جديدة بنجاح!', 'success');
    await loadDailyCloudBackupsListIntoModal();
  } else {
    alert('⚠️ تعذر حفظ النسخة الاحتياطية الآن — تأكد من اتصال الإنترنت.');
  }
}

async function loadDailyCloudBackupsListIntoModal() {
  const container = document.getElementById('cloud-backups-list-body');
  if (!container) return;
  try {
    const res = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}.json?shallow=true`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const keysObj = await res.json();
    const keys = keysObj && typeof keysObj === 'object' ? Object.keys(keysObj).sort().reverse() : [];
    if (keys.length === 0) {
      container.innerHTML = `<div style="padding:16px;">لا توجد نسخ يومية محفوظة بعد — اضغط <strong>«📸 أخذ لقطة احتياطية سحابية الآن»</strong> لحفظ أول نسخة.</div>`;
      return;
    }
    const metas = [];
    for (const k of keys.slice(0, 35)) {
      try {
        const mr = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${encodeURIComponent(k)}/meta.json`, { cache: 'no-store' });
        const m = mr.ok ? await mr.json() : null;
        metas.push({ key: k, meta: m || { key: k, date: k.slice(0, 10) } });
      } catch (_) {
        metas.push({ key: k, meta: { key: k, date: k.slice(0, 10) } });
      }
    }

    container.innerHTML = `
      <div class="table-responsive" style="text-align:right;">
        <table data-no-auto-total="1">
          <thead>
            <tr>
              <th>التاريخ / النسخة</th>
              <th>العملاء</th>
              <th>الطلبيات</th>
              <th>السجلات المالية</th>
              <th>البالتات</th>
              <th>بواسطة</th>
              <th>استعادة / تنزيل</th>
            </tr>
          </thead>
          <tbody>
            ${metas.map(({ key, meta }) => `
              <tr>
                <td>
                  <strong style="color:#0f766e;">${meta.date || key}</strong>
                  ${key.includes('manual') ? '<span class="badge badge-info" style="font-size:0.65rem;margin-right:4px;">يدوي</span>' : key.includes('prerestore') ? '<span class="badge badge-warning" style="font-size:0.65rem;margin-right:4px;">أمان قبل استعادة</span>' : '<span class="badge badge-success" style="font-size:0.65rem;margin-right:4px;">يومي تلقائي</span>'}
                  ${meta.savedAt ? `<br/><small style="color:var(--text-muted);">${String(meta.savedAt).replace('T', ' ').slice(0, 16)}</small>` : ''}
                </td>
                <td><strong>${meta.partnersCount ?? '—'}</strong></td>
                <td><strong>${meta.ordersCount ?? '—'}</strong></td>
                <td><strong>${meta.finTxsCount ?? '—'}</strong></td>
                <td><strong>${meta.palletsCount ?? '—'}</strong></td>
                <td><small>${meta.savedBy || 'النظام'}</small></td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;" onclick="downloadSingleDailyCloudBackup('${key}')">⬇️ JSON</button>
                  <button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;font-size:0.72rem;font-weight:900;" onclick="restoreDailyCloudBackupSnapshot('${key}')">👑♻️ استعادة</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div style="color:var(--danger);font-weight:800;">⚠️ تعذر تحميل النسخ السحابية: ${err?.message || ''}</div>`;
  }
}

async function downloadSingleDailyCloudBackup(key) {
  try {
    const res = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${encodeURIComponent(key)}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const snap = await res.json();
    const payload = snap && snap.data ? snap.data : snap;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Al-Asimah-Backup-${key}.json`;
    a.click();
  } catch (err) {
    alert('⚠️ تعذر تنزيل النسخة: ' + (err?.message || ''));
  }
}

async function restoreDailyCloudBackupSnapshot(key) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  if (!confirm(`👑♻️ هل تريد استعادة بيانات المصنع بالكامل من نسخة (${key})؟\n\nسيتم أخذ نسخة أمان إضافية من الوضع الحالي أولاً قبل الاستعادة.`)) return;
  try {
    // 1. Emergency pre-restore snapshot of current live state
    await saveDailyCloudBackupSnapshot(true, 'prerestore_' + String(Date.now()).slice(-4));
    // 2. Fetch target snapshot
    const res = await fetch(`${DAILY_BACKUPS_FIREBASE_BASE}/${encodeURIComponent(key)}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const snap = await res.json();
    const restored = snap && snap.data ? snap.data : null;
    const fp = computeStateIntegrityFootprint(restored);
    if (!fp.valid) {
      alert('⛔ هذه النسخة تالفة أو غير مكتملة — تم إلغاء الاستعادة.');
      return;
    }
    state = typeof normalizeState === 'function' ? normalizeState(restored) : restored;
    state.forceSnapshotAt = new Date().toISOString();
    document.getElementById('cloud-backups-modal-overlay')?.remove();
    await saveState(`👑♻️ استعادة بيانات المصنع من النسخة السحابية (${key}) بواسطة ${currentUser?.name}`, [], true);
    if (typeof showToast === 'function') showToast(`✅ تمت استعادة نسخة (${key}) وتحديث جميع الأجهزة بنجاح!`, 'success');
    if (typeof render === 'function') render();
  } catch (err) {
    alert('⚠️ تعذرت الاستعادة: ' + (err?.message || ''));
  }
}

if (typeof window !== 'undefined') {
  window.computeStateIntegrityFootprint = computeStateIntegrityFootprint;
  window.validateCloudTransitionAntiWipe = validateCloudTransitionAntiWipe;
  window.saveDailyCloudBackupSnapshot = saveDailyCloudBackupSnapshot;
  window.openDailyCloudBackupsModal = openDailyCloudBackupsModal;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', scheduleAutoDailyCloudBackup);
    } else {
      scheduleAutoDailyCloudBackup();
    }
  }
}


/* ============================================================================
   ENG. WAHDAN EXCLUSIVE FACTORY RESET PASSWORD & RECOVERY SYSTEM (v212)
   - Strictly locked to Eng. Wahdan ONLY (u-2 / projects_manager).
   - Independent reset password (MUST differ from his login PIN!), stored ONLY
     as a salted SHA-256 hash — NEVER plaintext.
   - First-time setup by Wahdan:
     * Independent Reset Password + Confirm
     * Personal Security Question + Secret Answer (hashed, Arabic-normalized)
     * Auto-generated one-time Emergency Recovery Key (WAHDAN-XXXX-XXXX, hashed)
       with 1-click Copy + Send to self on WhatsApp!
   - Recovery if forgotten:
     * Either answer the Security Question OR enter the Emergency Recovery Key
       -> immediately allows setting a brand-new Reset Password!
   ============================================================================ */

let _wahdanResetGateUnlockedUntil = 0;

function isEngWahdanOnly(user = currentUser) {
  if (!user) return false;
  return user.id === 'u-2' || user.roleKey === 'projects_manager';
}

function _normalizeResetSecretAr(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

async function hashResetSecretAsync(raw, salt = 'alasimah-wahdan-v212') {
  const input = `${salt}::${String(raw || '')}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Pure-JS deterministic salted hash fallback (works even in non-secure file:// context)
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
  }
  return ('fb_' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}

function generateWahdanEmergencyRecoveryKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `WAHDAN-${seg()}-${seg()}`;
}

function getWahdanResetSecurityConfig() {
  const cfg = state?.factoryInfo?.wahdanResetSecurity;
  return (cfg && cfg.passwordHash) ? cfg : null;
}

function isWahdanResetGateUnlocked() {
  return isEngWahdanOnly(currentUser) && Date.now() < _wahdanResetGateUnlockedUntil;
}

function consumeWahdanResetGateUnlock() {
  _wahdanResetGateUnlockedUntil = 0;
}

function openWahdanResetSecurityGateModal(onSuccessCallbackName = 'openActualFactoryResetChoiceModal', forceSetupMode = false) {
  if (!isEngWahdanOnly(currentUser)) {
    alert('⛔ عذراً، تصفير بيانات المصنع وإدارة باسورد التصفير مقفول حصرياً على حساب المهندس وهدان فقط!');
    return;
  }
  const existing = document.getElementById('wahdan-reset-gate-overlay');
  if (existing) existing.remove();

  const cfg = getWahdanResetSecurityConfig();
  const isFirstSetup = !cfg || forceSetupMode;

  const overlay = document.createElement('div');
  overlay.id = 'wahdan-reset-gate-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10090';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };

  if (isFirstSetup) {
    const generatedKey = generateWahdanEmergencyRecoveryKey();
    overlay.innerHTML = `
      <div class="modal-box" style="max-width:560px;">
        <div class="card-header">
          <div>
            <div class="card-title" style="color:#b91c1c;">🔐 إعداد باسورد تصفير المصنع (خاص بالمهندس وهدان فقط)</div>
            <small style="color:var(--text-muted);font-weight:700;">أول مرة: اختر باسورد تصفير مستقل مختلف عن باسورد دخولك + سؤال أمان + كود طوارئ للاستعادة لو نسيته</small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">✕</button>
        </div>
        <form onsubmit="submitWahdanResetPasswordSetup(event, '${generatedKey}', '${onSuccessCallbackName}')">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div class="form-group">
              <label style="font-weight:900;color:#b91c1c;">🔒 باسورد التصفير المستقل *</label>
              <input id="wrs-pwd" type="password" class="form-control" minlength="4" placeholder="مختلف عن PIN الدخول..." required autofocus />
            </div>
            <div class="form-group">
              <label style="font-weight:900;color:#b91c1c;">🔒 تأكيد باسورد التصفير *</label>
              <input id="wrs-pwd2" type="password" class="form-control" minlength="4" placeholder="أعد كتابة الباسورد..." required />
            </div>
          </div>

          <div style="background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
            <div style="font-weight:900;color:#0369a1;font-size:0.84rem;margin-bottom:6px;">🔑 طريقة الاستعادة (1) — سؤال الأمان السري لو نسيت الباسورد:</div>
            <div class="form-group" style="margin-bottom:6px;">
              <label style="font-size:0.78rem;font-weight:800;">❓ اكتب سؤال أمان خاص بك *</label>
              <input id="wrs-question" type="text" class="form-control" placeholder="مثال: اسم أول مدرسة / تاريخ مميز / لقب خاص..." required />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.78rem;font-weight:800;">✍️ الإجابة السرية (تحفظ مشفّرة) *</label>
              <input id="wrs-answer" type="text" class="form-control" placeholder="اكتب الإجابة السرية..." required />
            </div>
          </div>

          <div style="background:rgba(245,158,11,0.12);border:1.5px solid #d97706;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
            <div style="font-weight:900;color:#b45309;font-size:0.84rem;margin-bottom:4px;">🆘 طريقة الاستعادة (2) — كود الطوارئ السري الخاص بك (احفظه الآن!):</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:var(--bg-card);padding:8px 10px;border-radius:8px;border:1.5px dashed #d97706;">
              <code id="wrs-rec-key" style="font-size:1.08rem;font-weight:900;color:#b91c1c;letter-spacing:1.2px;">${generatedKey}</code>
              <div style="display:flex;gap:5px;">
                <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="navigator.clipboard?.writeText('${generatedKey}'); if(typeof showToast==='function') showToast('✅ تم نسخ كود الطوارئ!', 'success');">📋 نسخ الكود</button>
                <button type="button" class="btn btn-sm btn-success" style="font-weight:800;" onclick="window.open('https://wa.me/?text='+encodeURIComponent('🔐 كود طوارئ استعادة باسورد تصفير مصنع العاصمة (خاص بم. وهدان فقط): ${generatedKey}'), '_blank')">💬 ابعته لنفسي واتساب</button>
              </div>
            </div>
            <small style="display:block;margin-top:4px;color:#92400e;font-weight:700;">⚠️ لن يظهر هذا الكود مرة أخرى بعد الحفظ لأنه يُخزّن مشفّراً — انسخه أو صوره أو ابعته لنفسك واتساب الآن.</small>
          </div>

          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">إلغاء</button>
            <button type="submit" class="btn btn-danger" style="font-weight:900;">🔐💾 حفظ باسورد التصفير وتفعيل الحماية</button>
          </div>
        </form>
      </div>
    `;
  } else {
    overlay.innerHTML = `
      <div class="modal-box" style="max-width:480px;">
        <div class="card-header">
          <div>
            <div class="card-title" style="color:#b91c1c;">🔐 إدخال باسورد تصفير المصنع (م. وهدان فقط)</div>
            <small style="color:var(--text-muted);font-weight:700;">هذه الخطوة محمية بباسورد التصفير المستقل الخاص بالمهندس وهدان فقط</small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">✕</button>
        </div>
        <form onsubmit="submitWahdanResetPasswordVerify(event, '${onSuccessCallbackName}')">
          <div class="form-group">
            <label style="font-weight:900;color:#b91c1c;">🔒 باسورد التصفير المستقل *</label>
            <input id="wrv-pwd" type="password" class="form-control" placeholder="أدخل باسورد التصفير الخاص بم. وهدان..." required autofocus style="font-weight:900;border:2px solid #dc2626;" />
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:900;" onclick="openWahdanResetPasswordRecoveryModal('${onSuccessCallbackName}')">
              🔑 نسيت باسورد التصفير؟ (استعادة)
            </button>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">إلغاء</button>
              <button type="submit" class="btn btn-danger" style="font-weight:900;">🔓 تأكيد ومتابعة</button>
            </div>
          </div>
        </form>
      </div>
    `;
  }
  document.body.appendChild(overlay);
}

async function submitWahdanResetPasswordSetup(e, generatedKey, onSuccessCallbackName) {
  if (e) e.preventDefault();
  if (!isEngWahdanOnly(currentUser)) return;
  const pwd = String(document.getElementById('wrs-pwd')?.value || '').trim();
  const pwd2 = String(document.getElementById('wrs-pwd2')?.value || '').trim();
  const question = String(document.getElementById('wrs-question')?.value || '').trim();
  const answer = String(document.getElementById('wrs-answer')?.value || '').trim();

  if (pwd.length < 4) {
    alert('⚠️ يجب أن يكون باسورد التصفير 4 أحرف أو أرقام على الأقل.');
    return;
  }
  if (pwd !== pwd2) {
    alert('⚠️ الباسورد وتأكيد الباسورد غير متطابقين.');
    return;
  }
  const wahdanUser = (state?.users || []).find(u => u && u.id === 'u-2') || currentUser;
  if (wahdanUser && wahdanUser.pin && pwd === String(wahdanUser.pin).trim()) {
    alert('⛔ ممنوع استخدام نفس باسورد دخول الشريك! اختر باسورد تصفير مختلف تماماً لمزيد من الأمان.');
    return;
  }
  if (!question || !answer) {
    alert('⚠️ يرجى كتابة سؤال الأمان والإجابة السرية لضمان إمكانية الاستعادة لو نسيت الباسورد.');
    return;
  }

  const pwdHash = await hashResetSecretAsync(pwd, 'alasimah-reset-pwd');
  const ansHash = await hashResetSecretAsync(_normalizeResetSecretAr(answer), 'alasimah-reset-ans');
  const keyHash = await hashResetSecretAsync(generatedKey.toUpperCase(), 'alasimah-reset-key');
  const nowIso = new Date().toISOString();

  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.wahdanResetSecurity = {
    ownerUserId: 'u-2',
    passwordHash: pwdHash,
    securityQuestion: question,
    securityAnswerHash: ansHash,
    recoveryKeyHash: keyHash,
    configuredAt: nowIso,
    updatedAt: nowIso
  };

  document.getElementById('wahdan-reset-gate-overlay')?.remove();
  await saveState('🔐 تعيين وتفعيل باسورد تصفير المصنع المستقل (خاص بم. وهدان فقط) مع سؤال الأمان وكود الطوارئ');
  if (typeof showToast === 'function') showToast('✅ تم تفعيل باسورد التصفير المستقل وحفظ طرق الاستعادة بأمان!', 'success');

  if (onSuccessCallbackName === 'openActualFactoryResetChoiceModal') {
    _wahdanResetGateUnlockedUntil = Date.now() + 120000;
    if (typeof openActualFactoryResetChoiceModal === 'function') openActualFactoryResetChoiceModal();
  }
}

async function submitWahdanResetPasswordVerify(e, onSuccessCallbackName) {
  if (e) e.preventDefault();
  if (!isEngWahdanOnly(currentUser)) return;
  const cfg = getWahdanResetSecurityConfig();
  if (!cfg) return;
  const pwd = String(document.getElementById('wrv-pwd')?.value || '').trim();
  const pwdHash = await hashResetSecretAsync(pwd, 'alasimah-reset-pwd');
  if (pwdHash !== cfg.passwordHash) {
    alert('⛔ باسورد التصفير غير صحيح! (لو نسيته اضغط على "🔑 نسيت باسورد التصفير؟").');
    return;
  }
  document.getElementById('wahdan-reset-gate-overlay')?.remove();
  _wahdanResetGateUnlockedUntil = Date.now() + 120000; // Valid for 2 minutes
  if (onSuccessCallbackName === 'change_password') {
    openWahdanResetSecurityGateModal('none', true);
  } else if (typeof openActualFactoryResetChoiceModal === 'function') {
    openActualFactoryResetChoiceModal();
  }
}

function openWahdanResetPasswordRecoveryModal(onSuccessCallbackName = 'openActualFactoryResetChoiceModal') {
  if (!isEngWahdanOnly(currentUser)) {
    alert('⛔ استعادة باسورد التصفير متاحة لحساب م. وهدان فقط!');
    return;
  }
  const cfg = getWahdanResetSecurityConfig();
  if (!cfg) {
    openWahdanResetSecurityGateModal(onSuccessCallbackName, true);
    return;
  }
  const existing = document.getElementById('wahdan-reset-gate-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'wahdan-reset-gate-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10095';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px;">
      <div class="card-header">
        <div>
          <div class="card-title" style="color:#b45309;">🔑 استعادة باسورد تصفير المصنع (م. وهدان فقط)</div>
          <small style="color:var(--text-muted);font-weight:700;">أجب على سؤال الأمان السري أو أدخل كود الطوارئ (WAHDAN-XXXX-XXXX) لتعيين باسورد جديد</small>
        </div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitWahdanResetPasswordRecovery(event, '${onSuccessCallbackName}')">
        <div style="background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;border-radius:9px;padding:9px 11px;margin-bottom:10px;">
          <div style="font-size:0.78rem;color:#0369a1;font-weight:900;">❓ سؤال الأمان الخاص بك:</div>
          <div style="font-weight:900;font-size:0.94rem;margin:4px 0 6px;">${cfg.securityQuestion || 'سؤال الأمان السري'}</div>
          <input id="wrrec-answer" type="text" class="form-control" placeholder="اكتب الإجابة السرية هنا..." />
        </div>

        <div style="text-align:center;font-weight:900;color:var(--text-muted);margin:6px 0;">— أو —</div>

        <div style="background:rgba(245,158,11,0.1);border:1.5px solid #d97706;border-radius:9px;padding:9px 11px;margin-bottom:12px;">
          <label style="font-size:0.78rem;color:#b45309;font-weight:900;display:block;margin-bottom:4px;">🆘 كود الطوارئ السري (Recovery Key):</label>
          <input id="wrrec-key" type="text" class="form-control" placeholder="WAHDAN-XXXX-XXXX" style="text-transform:uppercase;font-weight:900;letter-spacing:1px;" />
        </div>

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('wahdan-reset-gate-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-primary" style="background:#d97706;border-color:#d97706;font-weight:900;">✅ تحقق وتعيين باسورد تصفير جديد</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

async function submitWahdanResetPasswordRecovery(e, onSuccessCallbackName) {
  if (e) e.preventDefault();
  if (!isEngWahdanOnly(currentUser)) return;
  const cfg = getWahdanResetSecurityConfig();
  if (!cfg) return;

  const ansRaw = String(document.getElementById('wrrec-answer')?.value || '').trim();
  const keyRaw = String(document.getElementById('wrrec-key')?.value || '').trim().toUpperCase();
  if (!ansRaw && !keyRaw) {
    alert('⚠️ أدخل إجابة سؤال الأمان أو كود الطوارئ السري.');
    return;
  }

  let verified = false;
  if (ansRaw && cfg.securityAnswerHash) {
    const ansHash = await hashResetSecretAsync(_normalizeResetSecretAr(ansRaw), 'alasimah-reset-ans');
    if (ansHash === cfg.securityAnswerHash) verified = true;
  }
  if (!verified && keyRaw && cfg.recoveryKeyHash) {
    const keyHash = await hashResetSecretAsync(keyRaw, 'alasimah-reset-key');
    if (keyHash === cfg.recoveryKeyHash) verified = true;
  }

  if (!verified) {
    alert('⛔ الإجابة السرية أو كود الطوارئ غير صحيح!');
    return;
  }

  if (typeof showToast === 'function') showToast('✅ تم التحقق من هويتك بنجاح — عيّن باسورد التصفير الجديد الآن!', 'success');
  openWahdanResetSecurityGateModal(onSuccessCallbackName, true);
}

if (typeof window !== 'undefined') {
  window.isEngWahdanOnly = isEngWahdanOnly;
  window.hashResetSecretAsync = hashResetSecretAsync;
  window.openWahdanResetSecurityGateModal = openWahdanResetSecurityGateModal;
  window.openWahdanResetPasswordRecoveryModal = openWahdanResetPasswordRecoveryModal;
  window.isWahdanResetGateUnlocked = isWahdanResetGateUnlocked;
  window.consumeWahdanResetGateUnlock = consumeWahdanResetGateUnlock;
}
