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
