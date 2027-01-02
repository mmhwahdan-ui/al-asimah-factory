// ============================================================================
// ACCOUNTS MANAGER TREASURY SETTLEMENTS, PARTNER CUSTODY SETTLEMENTS
// & INDEPENDENT FOLLOW-UP LEDGERS (v157)
// ============================================================================

// Global safe toast helper (guaranteed defined for both treasury_settlements.js & app.js!)
if (typeof window !== 'undefined' && typeof window.showToast !== 'function') {
  window.showToast = function showToast(message, type = 'success', durationMs = 3800) {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      let container = document.getElementById('al-asimah-toast-container');
      if (!container) {
        container = document.createElement('div');
        container.id = 'al-asimah-toast-container';
        container.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:20050;display:flex;flex-direction:column;gap:8px;max-width:92vw;width:460px;pointer-events:none;';
        document.body.appendChild(container);
      }
      const colors = {
        success: { bg: '#065f46', border: '#10b981', text: '#ffffff' },
        warning: { bg: '#92400e', border: '#f59e0b', text: '#ffffff' },
        error: { bg: '#991b1b', border: '#ef4444', text: '#ffffff' },
        danger: { bg: '#991b1b', border: '#ef4444', text: '#ffffff' },
        info: { bg: '#1e3a8a', border: '#3b82f6', text: '#ffffff' }
      };
      const pal = colors[type] || colors.success;
      const el = document.createElement('div');
      el.style.cssText = `background:${pal.bg};color:${pal.text};border:2px solid ${pal.border};border-radius:12px;padding:11px 16px;font-weight:900;font-size:0.9rem;text-align:center;box-shadow:0 10px 26px rgba(0,0,0,0.32);pointer-events:auto;direction:rtl;transition:opacity 0.25s ease;`;
      el.textContent = String(message || '');
      container.appendChild(el);
      setTimeout(() => {
        try {
          el.style.opacity = '0';
          setTimeout(() => { try { el.remove(); } catch (_) {} }, 260);
        } catch (_) {}
      }, Math.max(1500, Number(durationMs || 3800)));
    } catch (_) {}
  };
}
if (typeof showToast === 'undefined' && typeof window !== 'undefined' && typeof window.showToast === 'function') {
  var showToast = window.showToast;
}

const TREASURY_ANALYSIS_CATEGORIES = [
  { key: 'expenses', label: 'مصروفات', icon: '🧾', color: '#dc2626', hitsBreakEven: true },
  { key: 'custody', label: 'عهد', icon: '💼', color: '#7c3aed', hitsBreakEven: false },
  { key: 'clients', label: 'عملاء', icon: '👤', color: '#0284c7', hitsBreakEven: false },
  { key: 'bank', label: 'بنك', icon: '🏦', color: '#0f766e', hitsBreakEven: false },
  { key: 'fx_vault', label: 'الخزينة عملة', icon: '💶', color: '#059669', hitsBreakEven: false },
  { key: 'fx_buy', label: 'شراء عملة', icon: '💱', color: '#dc2626', hitsBreakEven: false },
  { key: 'fx_sell', label: 'بيع عملة', icon: '💱', color: '#16a34a', hitsBreakEven: false },
  { key: 'partners_current', label: 'جاري', icon: '🤝', color: '#b45309', hitsBreakEven: false },
  { key: 'worker_loans', label: 'قروض', icon: '💳', color: '#ea580c', hitsBreakEven: false },
  { key: 'assets', label: 'أصول', icon: '🪵', color: '#4f46e5', hitsBreakEven: false },
  { key: 'sister_companies', label: 'شركات شقيقة', icon: '🏢', color: '#475569', hitsBreakEven: false }
];

const OFFICIAL_PARTNERS_MAP = {
  abdelmonem: { key: 'abdelmonem', roleKey: 'ceo', name: 'م. عبدالمنعم', title: 'عبد المنعم' },
  wahdan: { key: 'wahdan', roleKey: 'projects_manager', name: 'م. محمد وهدان', title: 'وهدان' }
};

const PARTNER_CUSTODY_OUT_TYPES = [
  { key: 'expense_out', label: '🧾 مصروفات دفعها الشريك (⬅ نقطة التعادل)', hitsBreakEven: true },
  { key: 'to_admin_manager', label: '💼 تحويل عهدة إلى المدير الإداري', hitsBreakEven: false },
  { key: 'to_accounts_manager', label: '🏦 رد / تحويل إلى خزينة مدير الحسابات', hitsBreakEven: false },
  { key: 'to_company_bank', label: '🏛️ تحويل من العهدة إلى بنك الشركة', hitsBreakEven: false },
  { key: 'to_other_partner', label: '🤝 تحويل من العهدة إلى عهدة الشريك الثاني', hitsBreakEven: false },
  { key: 'bank_to_other_partner', label: '🏛️➡️🤝 تحويل من بنك الشركة إلى الشريك الثاني', hitsBreakEven: false },
  { key: 'to_partners_current', label: '🤝 تحويل من العهدة إلى جاري الشركاء', hitsBreakEven: false },
  { key: 'to_customs_agency', label: '🚢 دفعة لشركة تخليص جمركي (تظهر أوتوماتيك في كشف التخليص)', hitsBreakEven: false },
  { key: 'other_out', label: '📋 تسوية / مصروف خاص آخر', hitsBreakEven: false }
];

let _acctTreasurySettlementFilter = 'unsettled'; // 'unsettled' | 'all' | settlementId
let _acctTreasurySearchQuery = '';
let _partnerCustodySelectedKey = 'abdelmonem'; // 'abdelmonem' | 'wahdan'
let _partnerCustodySettlementFilter = 'unsettled'; // 'unsettled' | 'all' | settlementId
let _partnerCustodyStandaloneOpen = false;
let _followUpLedgerSubTab = 'partners_custody'; // 'partners_custody' | 'bank' | 'worker_loans' | 'fx_vault' | 'sister_companies' | 'assets'

function canAccessPartnerCustodyWindow(user = currentUser) {
  if (!user) return false;
  if (isFullAdmin(user)) return true;
  if (isAccountsManagerRole(user)) return true;
  return user.roleKey === 'accountant' || user.id === 'u-4';
}

function canEditOpenPartnerCustody(user = currentUser) {
  if (!user) return false;
  if (isFullAdmin(user)) return true;
  if (isAccountsManagerRole(user)) return true;
  return user.roleKey === 'accountant' || user.id === 'u-4';
}

function canSetPartnerCustodyOpening(partnerKey = '', user = currentUser) {
  if (!user) return false;
  if (canApproveSettlementAsPartner(user)) return true;
  if (!canEditOpenPartnerCustody(user)) return false;
  const profile = partnerKey ? getPartnerProfileByKey(partnerKey) : null;
  if (!profile) return true;
  const hasApprovedSettlement = (Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])
    .some(s => s && s.partnerKey === profile.key && s.isPartnerApproved);
  return !hasApprovedSettlement;
}

function openPartnerCustodyForCurrentUser(partnerKey = '', scopeFilter = '') {
  if (!canAccessPartnerCustodyWindow(currentUser)) {
    alert('⛔ تسويات عهد الشركاء متاحة لعبد المنعم ووهدان ومدير الحسابات والمحاسب فقط.');
    return;
  }
  if (partnerKey) _partnerCustodySelectedKey = partnerKey;
  if (scopeFilter) _partnerCustodySettlementFilter = scopeFilter;
  if (typeof canAccessAccountsManagerConfidentialWindow === 'function' && canAccessAccountsManagerConfidentialWindow(currentUser) && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('partner_custody');
  } else {
    openPartnerCustodyStandaloneModal(_partnerCustodySelectedKey, _partnerCustodySettlementFilter);
  }
}

function canEditAccountsTreasurySettlement(user = currentUser) {
  if (!user) return false;
  return isFullAdmin(user)
    || isAccountsManagerRole(user)
    || (typeof isAccountantTempDelegatedAccountsManager === 'function' && isAccountantTempDelegatedAccountsManager(user));
}

function canApproveSettlementAsPartner(user = currentUser) {
  return Boolean(user && isFullAdmin(user));
}

// صلاحية الاطلاع والتسجيل والتسوية للمبالغ المعلّقة تحت التسوية بالخزينة:
// مخصصة حصرياً للشركاء (عبد المنعم / وهدان) ومدير الحسابات فقط!
function canAccessPendingTreasuryAdvances(user = currentUser) {
  if (!user) return false;
  return Boolean(isFullAdmin(user) || isAccountsManagerRole(user));
}

let _showSettledPendingAdvancesArchive = false;

function getOpenPendingTreasuryAdvances() {
  return (Array.isArray(state?.accountsTreasuryPendingAdvances) ? state.accountsTreasuryPendingAdvances : [])
    .filter(a => a && a.status !== 'settled' && Number(a.amount || 0) > 0)
    .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')));
}

function getSettledPendingTreasuryAdvances() {
  return (Array.isArray(state?.accountsTreasuryPendingAdvances) ? state.accountsTreasuryPendingAdvances : [])
    .filter(a => a && a.status === 'settled' && Number(a.amount || 0) > 0)
    .sort((a, b) => String(b.settledAt || b.updatedAt || '').localeCompare(String(a.settledAt || a.updatedAt || '')));
}

function getTotalPendingTreasuryAdvancesAmount() {
  return +getOpenPendingTreasuryAdvances().reduce((s, a) => s + Number(a.amount || 0), 0).toFixed(2);
}

function submitAddPendingTreasuryAdvanceForm(e) {
  e.preventDefault();
  if (!canAccessPendingTreasuryAdvances(currentUser)) {
    alert('⛔ هذه الميزة مخصصة للشركاء ومدير الحسابات فقط.');
    return;
  }
  const date = String(document.getElementById('pa-date')?.value || todayStr()).trim();
  const recipientName = String(document.getElementById('pa-recipient')?.value || '').trim();
  const amount = +Number(document.getElementById('pa-amount')?.value || 0).toFixed(2);
  const notes = String(document.getElementById('pa-notes')?.value || '').trim();
  if (!recipientName) {
    alert('⚠️ يرجى إدخال اسم المستلم.');
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    alert('⚠️ يرجى إدخال مبلغ صحيح أكبر من صفر.');
    return;
  }
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.accountsTreasuryPendingAdvances = Array.isArray(state.accountsTreasuryPendingAdvances)
    ? state.accountsTreasuryPendingAdvances
    : [];
  state.accountsTreasuryPendingAdvances.unshift({
    id: uid('pendadv'),
    date,
    recipientName,
    amount,
    notes,
    status: 'pending',
    createdBy: currentUser?.name || 'مدير الحسابات',
    createdById: currentUser?.id || '',
    createdAt: now,
    settledAt: '',
    settledBy: '',
    updatedAt: now
  });
  saveState(
    `⏳ تسجيل مبلغ تحت التسوية (${fmtMoney(amount)} — ${recipientName}${notes ? ': ' + notes : ''}) [خارج حركة الخزينة]`,
    ['accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user']
  );
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function markPendingTreasuryAdvanceSettled(advId) {
  if (!canAccessPendingTreasuryAdvances(currentUser)) {
    alert('⛔ هذه الميزة مخصصة للشركاء ومدير الحسابات فقط.');
    return;
  }
  const list = Array.isArray(state?.accountsTreasuryPendingAdvances) ? state.accountsTreasuryPendingAdvances : [];
  const item = list.find(a => a && a.id === advId);
  if (!item || item.status === 'settled') return;
  if (!confirm(`تأكيد: تمت التسوية للمبلغ المعلّق (${fmtMoney(item.amount)} — ${item.recipientName})؟\nسيتم رد المبلغ تلقائياً من الرصيد المعلّق إلى الرصيد الفعلي للخزنة كرقم فقط (بدون إضافته كحركة في دفتر الخزنة).`)) {
    return;
  }
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  item.status = 'settled';
  item.settledAt = now;
  item.settledBy = currentUser?.name || 'مدير الحسابات';
  item.updatedAt = now;
  saveState(
    `✅ تمت التسوية وفك تعليق مبلغ (${fmtMoney(item.amount)} — ${item.recipientName}) وعودته لرصيد الخزينة الفعلي`,
    ['accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user']
  );
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function reopenPendingTreasuryAdvance(advId) {
  if (!canAccessPendingTreasuryAdvances(currentUser)) return;
  const list = Array.isArray(state?.accountsTreasuryPendingAdvances) ? state.accountsTreasuryPendingAdvances : [];
  const item = list.find(a => a && a.id === advId);
  if (!item) return;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  item.status = 'pending';
  item.settledAt = '';
  item.settledBy = '';
  item.updatedAt = now;
  saveState(
    `↩️ إعادة تعليق مبلغ تحت التسوية (${fmtMoney(item.amount)} — ${item.recipientName})`,
    ['accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user']
  );
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function deletePendingTreasuryAdvance(advId) {
  if (!canAccessPendingTreasuryAdvances(currentUser)) return;
  const list = Array.isArray(state?.accountsTreasuryPendingAdvances) ? state.accountsTreasuryPendingAdvances : [];
  const item = list.find(a => a && a.id === advId);
  if (!item) return;
  if (!confirm(`هل تريد حذف السجل المعلّق (${fmtMoney(item.amount)} — ${item.recipientName}) نهائياً؟`)) return;
  state.accountsTreasuryPendingAdvances = list.filter(a => a && a.id !== advId);
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  if (!state.deletedIds.includes(advId)) state.deletedIds.push(advId);
  saveState(
    `🗑️ حذف سجل مبلغ تحت التسوية (${fmtMoney(item.amount)} — ${item.recipientName})`,
    ['accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user']
  );
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function renderPendingTreasuryAdvancesPanelHtml(bookBalance) {
  if (!canAccessPendingTreasuryAdvances(currentUser)) return '';
  const openItems = getOpenPendingTreasuryAdvances();
  const settledItems = getSettledPendingTreasuryAdvances();
  const pendingTotal = getTotalPendingTreasuryAdvancesAmount();
  const actualCashInDrawer = +(Number(bookBalance || 0) - pendingTotal).toFixed(2);

  return `
    <div style="background:linear-gradient(135deg,rgba(245,158,11,0.08),rgba(234,88,12,0.04));border:2px solid #d97706;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <strong style="color:#92400e;font-size:0.94rem;">
            ⏳ مبالغ معلّقة تحت التسوية (خارج حركة الخزينة — للشركاء ومدير الحسابات فقط 🔒)
          </strong>
          <div style="font-size:0.75rem;color:#78350f;font-weight:700;margin-top:2px;">
            المبالغ هنا لا تظهر في دفتر حركات الخزنة ولا في التسويات؛ عند الضغط على «✅ تمت التسوية» يعود المبلغ للرصيد الفعلي تلقائياً كرقم فقط، وتُسجّل الفاتورة/الإيصال الفعلي في حركة الخزنة بشكل منفصل تماماً.
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="badge" style="background:#d97706;color:#fff;font-weight:900;padding:4px 10px;">
            المعلّق: ${fmtMoney(pendingTotal)} (${openItems.length})
          </span>
          <span class="badge" style="background:#047857;color:#fff;font-weight:900;padding:4px 10px;">
            الفعلي بالدرج: ${fmtMoney(actualCashInDrawer)}
          </span>
          ${settledItems.length > 0 ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#92400e;color:#92400e;font-weight:800;font-size:0.74rem;padding:3px 8px;" onclick="_showSettledPendingAdvancesArchive=!_showSettledPendingAdvancesArchive; openAccountsManagerBreakEvenWindowModal('treasury_settlement');">
              📜 ${_showSettledPendingAdvancesArchive ? 'إخفاء الأرشيف' : `المسوّاة سابقاً (${settledItems.length})`}
            </button>
          ` : ''}
        </div>
      </div>

      <form onsubmit="submitAddPendingTreasuryAdvanceForm(event)" style="display:grid;grid-template-columns:135px minmax(150px,1.2fr) 130px minmax(170px,1.5fr) auto;gap:8px;align-items:end;background:var(--bg-card);padding:10px;border-radius:10px;border:1px solid #fcd34d;margin-bottom:${openItems.length > 0 || _showSettledPendingAdvancesArchive ? '10px' : '0'};">
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;font-size:0.74rem;">📅 التاريخ</label>
          <input id="pa-date" type="date" class="form-control" value="${todayStr()}" required style="padding:5px 7px;font-weight:800;font-size:0.8rem;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;font-size:0.74rem;">👤 اسم المستلم</label>
          <input id="pa-recipient" type="text" class="form-control" placeholder="مثال: م. وهدان" required style="padding:5px 8px;font-weight:800;font-size:0.82rem;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;font-size:0.74rem;">💰 المبلغ (ج.م)</label>
          <input id="pa-amount" type="number" step="0.01" min="1" class="form-control" placeholder="5000" required style="padding:5px 8px;font-weight:900;font-size:0.86rem;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;font-size:0.74rem;">📝 البيان / الغرض</label>
          <input id="pa-notes" type="text" class="form-control" placeholder="مثال: سفر دمياط / مشتريات تحت التسوية" style="padding:5px 8px;font-size:0.82rem;" />
        </div>
        <button type="submit" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;padding:7px 14px;white-space:nowrap;">
          ➕ إضافة معلّق
        </button>
      </form>

      ${openItems.length > 0 ? `
        <div style="overflow-x:auto;border:1px solid #fcd34d;border-radius:10px;background:var(--bg-card);">
          <table class="data-table" style="width:100%;margin:0;font-size:0.82rem;">
            <thead>
              <tr style="background:#fef3c7;color:#78350f;">
                <th style="padding:7px 8px;">التاريخ</th>
                <th style="padding:7px 8px;">المستلم</th>
                <th style="padding:7px 8px;">المبلغ المعلّق</th>
                <th style="padding:7px 8px;">البيان / الغرض</th>
                <th style="padding:7px 8px;">سُجّل بواسطة</th>
                <th style="padding:7px 8px;text-align:center;">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              ${openItems.map(item => `
                <tr>
                  <td style="padding:7px 8px;font-weight:800;white-space:nowrap;">${item.date || '—'}</td>
                  <td style="padding:7px 8px;font-weight:900;color:#0f172a;">${item.recipientName || '—'}</td>
                  <td style="padding:7px 8px;font-weight:900;color:#b45309;font-size:0.9rem;white-space:nowrap;">${fmtMoney(item.amount)}</td>
                  <td style="padding:7px 8px;color:var(--text-muted);font-weight:700;">${item.notes || '—'}</td>
                  <td style="padding:7px 8px;font-size:0.76rem;color:var(--text-muted);">${item.createdBy || '—'}</td>
                  <td style="padding:7px 8px;text-align:center;white-space:nowrap;">
                    <button type="button" class="btn btn-sm btn-success" style="font-weight:900;padding:4px 12px;" onclick="markPendingTreasuryAdvanceSettled('${item.id}')">
                      ✅ تمت التسوية
                    </button>
                    <button type="button" class="btn btn-sm btn-outline" style="border-color:#fca5a5;color:#dc2626;padding:4px 7px;margin-right:4px;" onclick="deletePendingTreasuryAdvance('${item.id}')" title="حذف">
                      🗑️
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}

      ${_showSettledPendingAdvancesArchive && settledItems.length > 0 ? `
        <div style="margin-top:10px;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-card);padding:8px 10px;">
          <div style="font-weight:900;font-size:0.8rem;color:#475569;margin-bottom:6px;">📜 أرشيف المبالغ المعلّقة التي تمت تسويتها (${settledItems.length}):</div>
          <div style="overflow-x:auto;">
            <table class="data-table" style="width:100%;margin:0;font-size:0.78rem;">
              <thead>
                <tr style="background:var(--bg-elevated);">
                  <th>التاريخ</th>
                  <th>المستلم</th>
                  <th>المبلغ</th>
                  <th>البيان</th>
                  <th>تمت التسوية بواسطة</th>
                  <th style="text-align:center;">إجراء</th>
                </tr>
              </thead>
              <tbody>
                ${settledItems.slice(0, 25).map(item => `
                  <tr style="opacity:0.85;">
                    <td>${item.date || '—'}</td>
                    <td style="font-weight:800;">${item.recipientName || '—'}</td>
                    <td style="font-weight:800;color:#15803d;">${fmtMoney(item.amount)}</td>
                    <td>${item.notes || '—'}</td>
                    <td>✅ ${item.settledBy || '—'} (${String(item.settledAt || '').slice(0, 10)})</td>
                    <td style="text-align:center;white-space:nowrap;">
                      <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;" onclick="reopenPendingTreasuryAdvance('${item.id}')" title="إرجاع كمعلّق">↩️ إرجاع</button>
                      <button type="button" class="btn btn-sm btn-outline" style="border-color:#fca5a5;color:#dc2626;padding:2px 7px;font-size:0.72rem;" onclick="deletePendingTreasuryAdvance('${item.id}')" title="حذف">🗑️</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

// ============================================================================
// v150: COMPANY BANK ACCOUNTS DIRECTORY (دليل حسابات البنوك للشركة + أرقام الشيكات)
// ============================================================================
let _followUpBankAccountFilter = 'all';

function canManageCompanyBankAccounts(user = currentUser) {
  if (!user || isWarehouseKeeperOnly(user) || isReadOnlyObserverRole(user) || isAdminManagerRole(user)) return false;
  if (isFullAdmin(user)) return true;
  return Boolean(isAccountsManagerRole(user) || user.roleKey === 'accountant' || user.id === 'u-4');
}

function openEditClientBankTransferDateModal(finTxId) {
  const canEdit = (typeof isFullAdmin === 'function' && isFullAdmin(currentUser)) ||
    (typeof canEditFinancialAndClientRecords === 'function' && canEditFinancialAndClientRecords(currentUser));
  if (!canEdit) {
    alert('⛔ تعديل تاريخ التحويل البنكي متاح للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const tx = (state?.financialTransactions || []).find(t => t && t.id === finTxId);
  if (!tx) return;
  const curDate = String(tx.bankValueDate || tx.date || todayStr()).slice(0, 10);
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:500px;">
        <div class="card-header" style="border-bottom:2px solid #0284c7;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0369a1;">📅 تعديل تاريخ التسميع البنكي لتحويل العميل</div>
            <small style="color:var(--text-muted);font-weight:700;">
              العميل: <strong>${tx.partnerName || '-'}</strong> • المستند: <strong>${tx.voucherNo || '-'}</strong> • المبلغ: <strong>${fmtMoney(tx.paidAmount || tx.totalAmount || 0)}</strong>
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕</button>
        </div>
        <form onsubmit="submitEditClientBankTransferDateModal(event, '${tx.id}')">
          <div class="form-group">
            <label style="font-weight:900;color:#0369a1;">📅 تاريخ التسميع الفعلي في كشف البنك (يسمّع في كشف البنك وكشف العميل والسنة المالية):</label>
            <input id="ebtd-date" type="date" class="form-control" value="${curDate}" required style="font-weight:900;font-size:1rem;border:2px solid #0284c7;" />
          </div>
          <div class="form-group">
            <label style="font-weight:800;">📝 ملاحظة / بيان السند (اختياري):</label>
            <input id="ebtd-desc" type="text" class="form-control" value="${String(tx.description || '').replace(/"/g, '&quot;')}" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
            <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-primary" style="font-weight:900;">💾 حفظ تاريخ التسميع الجديد</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function submitEditClientBankTransferDateModal(e, finTxId) {
  if (e) e.preventDefault();
  const tx = (state?.financialTransactions || []).find(t => t && t.id === finTxId);
  if (!tx) return;
  const newDate = (document.getElementById('ebtd-date')?.value || '').trim();
  const newDesc = (document.getElementById('ebtd-desc')?.value || '').trim();
  if (!newDate) return;
  const oldDate = String(tx.bankValueDate || tx.date || '');
  tx.date = newDate;
  tx.bankValueDate = newDate;
  if (newDesc) tx.description = newDesc;
  tx.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso(tx.updatedAt) : new Date().toISOString();
  closeModal();
  saveState(`📅 تعديل تاريخ التسميع البنكي لتحويل العميل (${tx.partnerName || ''} — ${tx.voucherNo || ''} — ${fmtMoney(tx.paidAmount || tx.totalAmount || 0)}) من ${oldDate} إلى ${newDate} بواسطة ${currentUser?.name || ''}`);
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    setTimeout(() => openAccountsManagerBreakEvenWindowModal('followup_ledgers'), 120);
  }
}

function getCompanyBankAccountsList() {
  return (Array.isArray(state?.companyBankAccounts) ? state.companyBankAccounts : [])
    .filter(a => a && a.id && (a.bankName || a.accountNumber));
}

function getCompanyBankAccountById(accId) {
  if (!accId) return null;
  return getCompanyBankAccountsList().find(a => a.id === accId) || null;
}

function formatCompanyBankAccountLabel(acc) {
  if (!acc) return '';
  const curTag = acc.currency && acc.currency !== 'EGP' ? ` (${acc.currency})` : '';
  const brTag = acc.branch ? ` — ${acc.branch}` : '';
  return `${acc.bankName || 'بنك'} — حساب: ${acc.accountNumber || '—'}${curTag}${brTag}`;
}

// v235: Official Egyptian Bank Brand Identity (Crisp inline SVG logos + Signature brand colors — 100% offline & print ready)
function getCompanyBankBrandTheme(bankName = '') {
  const n = String(bankName || '').trim().toLowerCase();
  const makeSvg = (bg, accent, textMain, textSub = '', shapeSvg = '', size = 38) => `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 44 44" style="flex-shrink:0;border-radius:10px;box-shadow:0 2px 6px rgba(0,0,0,0.18);display:inline-block;vertical-align:middle;">
      <rect width="44" height="44" rx="10" fill="${bg}"/>
      <rect x="0" y="36" width="44" height="8" rx="0" fill="${accent}"/>
      ${shapeSvg}
      <text x="22" y="${textSub ? '21' : '25'}" text-anchor="middle" fill="#ffffff" font-family="Arial,Tahoma,sans-serif" font-weight="900" font-size="${textMain.length >= 4 ? '11' : '13.5'}">${textMain}</text>
      ${textSub ? `<text x="22" y="32" text-anchor="middle" fill="#fef3c7" font-family="Tahoma,Arial,sans-serif" font-weight="800" font-size="7.5">${textSub}</text>` : ''}
    </svg>
  `.trim();

  if (n.includes('cib') || n.includes('التجاري الدولي') || n.includes('التجارى الدولى')) {
    return {
      key: 'cib',
      primary: '#004B87',
      accent: '#F37021',
      bgGrad: 'linear-gradient(135deg, rgba(0,75,135,0.15) 0%, rgba(0,102,179,0.06) 65%, rgba(243,112,33,0.10) 100%)',
      logoHtml: (sz = 40) => makeSvg('#004B87', '#F37021', 'CIB', 'التجاري', `<path d="M5 10 Q22 3 39 10" stroke="#F37021" stroke-width="2.6" fill="none" stroke-linecap="round"/>`, sz)
    };
  }
  if (n.includes('بنك مصر') || n.includes('banque misr') || n === 'مصر') {
    return {
      key: 'banque_misr',
      primary: '#8B1538',
      accent: '#C99700',
      bgGrad: 'linear-gradient(135deg, rgba(139,21,56,0.16) 0%, rgba(158,27,50,0.06) 65%, rgba(201,151,0,0.11) 100%)',
      logoHtml: (sz = 40) => makeSvg('#8B1538', '#C99700', 'BM', 'بنك مصر', `<polygon points="22,4 27,9 22,13 17,9" fill="#C99700"/>`, sz)
    };
  }
  if (n.includes('qnb') || n.includes('قطر الوطني') || n.includes('قطر الوطنى')) {
    return {
      key: 'qnb',
      primary: '#5C0F3B',
      accent: '#C59B27',
      bgGrad: 'linear-gradient(135deg, rgba(92,15,59,0.16) 0%, rgba(123,22,79,0.07) 65%, rgba(197,155,39,0.10) 100%)',
      logoHtml: (sz = 40) => makeSvg('#5C0F3B', '#C59B27', 'QNB', 'قطر الوطني', `<polygon points="22,3 26,7 22,11 18,7" fill="#00AEEF"/><polygon points="28,7 31,10 28,13 25,10" fill="#F37021"/><polygon points="16,7 19,10 16,13 13,10" fill="#16A34A"/>`, sz)
    };
  }
  if (n.includes('التعمير') || n.includes('الاسكان') || n.includes('الإسكان') || n.includes('hdb')) {
    return {
      key: 'hdb',
      primary: '#003876',
      accent: '#F26522',
      bgGrad: 'linear-gradient(135deg, rgba(0,56,118,0.15) 0%, rgba(0,56,118,0.06) 60%, rgba(242,101,34,0.14) 100%)',
      logoHtml: (sz = 40) => makeSvg('#003876', '#F26522', 'HDB', 'التعمير', `<polygon points="22,3 35,11 9,11" fill="#F26522"/>`, sz)
    };
  }
  if (n.includes('eg') || n.includes('المصري الخليجي') || n.includes('المصرى الخليجى') || n.includes('خليجي')) {
    return {
      key: 'egbank',
      primary: '#00529B',
      accent: '#00AEEF',
      bgGrad: 'linear-gradient(135deg, rgba(0,82,155,0.15) 0%, rgba(0,174,239,0.13) 100%)',
      logoHtml: (sz = 40) => makeSvg('#00529B', '#00AEEF', 'EG', 'EGBANK', `<path d="M6 10 C15 5, 29 14, 38 7" stroke="#00AEEF" stroke-width="2.5" fill="none" stroke-linecap="round"/>`, sz)
    };
  }
  if (n.includes('الاهلي') || n.includes('الأهلي') || n.includes('الاهلى') || n.includes('الأهلى') || n.includes('nbe')) {
    return {
      key: 'nbe',
      primary: '#006B3F',
      accent: '#D4AF37',
      bgGrad: 'linear-gradient(135deg, rgba(0,107,63,0.16) 0%, rgba(0,122,61,0.07) 65%, rgba(212,175,55,0.12) 100%)',
      logoHtml: (sz = 40) => makeSvg('#006B3F', '#D4AF37', 'NBE', 'الأهلي', `<polygon points="14,11 22,4 30,11" fill="#D4AF37"/>`, sz)
    };
  }
  if (n.includes('القاهرة') || n.includes('القاهره') || n.includes('bdc')) {
    return {
      key: 'bdc',
      primary: '#E86100',
      accent: '#003366',
      bgGrad: 'linear-gradient(135deg, rgba(232,97,0,0.15) 0%, rgba(0,51,102,0.09) 100%)',
      logoHtml: (sz = 40) => makeSvg('#E86100', '#003366', 'BDC', 'القاهرة', '', sz)
    };
  }
  if (n.includes('الاسكندرية') || n.includes('الإسكندرية') || n.includes('alex')) {
    return {
      key: 'alexbank',
      primary: '#007C92',
      accent: '#D9272E',
      bgGrad: 'linear-gradient(135deg, rgba(0,124,146,0.15) 0%, rgba(217,39,46,0.09) 100%)',
      logoHtml: (sz = 40) => makeSvg('#007C92', '#D9272E', 'ALEX', 'الإسكندرية', '', sz)
    };
  }
  if (n.includes('ابوظبي') || n.includes('أبوظبي') || n.includes('fab')) {
    return {
      key: 'fab',
      primary: '#00205B',
      accent: '#00A3E0',
      bgGrad: 'linear-gradient(135deg, rgba(0,32,91,0.16) 0%, rgba(0,163,224,0.10) 100%)',
      logoHtml: (sz = 40) => makeSvg('#00205B', '#00A3E0', 'FAB', 'أبوظبي', '', sz)
    };
  }
  if (n.includes('فيصل') || n.includes('faisal')) {
    return {
      key: 'faisal',
      primary: '#0A5C36',
      accent: '#B8860B',
      bgGrad: 'linear-gradient(135deg, rgba(10,92,54,0.15) 0%, rgba(184,134,11,0.10) 100%)',
      logoHtml: (sz = 40) => makeSvg('#0A5C36', '#B8860B', 'FIB', 'فيصل', '', sz)
    };
  }
  if (n.includes('العربي الافريقي') || n.includes('العربى الافريقى') || n.includes('aaib')) {
    return {
      key: 'aaib',
      primary: '#1F3A5F',
      accent: '#C5A059',
      bgGrad: 'linear-gradient(135deg, rgba(31,58,95,0.15) 0%, rgba(197,160,89,0.11) 100%)',
      logoHtml: (sz = 40) => makeSvg('#1F3A5F', '#C5A059', 'AAIB', 'العربي', '', sz)
    };
  }
  return {
    key: 'default',
    primary: '#0f766e',
    accent: '#0284c7',
    bgGrad: 'linear-gradient(135deg, rgba(15,118,110,0.12) 0%, rgba(2,132,199,0.07) 100%)',
    logoHtml: (sz = 40) => makeSvg('#0f766e', '#0284c7', 'BANK', 'بنك', '', sz)
  };
}

function renderCompanyBankAccountOptionsHtml(selectedId = '', includeManualOption = true, currencyFilter = '') {
  const curF = String(currencyFilter || '').trim().toUpperCase();
  const list = getCompanyBankAccountsList().filter(a => !curF || String(a.currency || 'EGP').toUpperCase() === curF);
  const opts = [];
  if (list.length === 0) {
    opts.push(`<option value="">${curF ? `-- لا توجد حسابات بنوك بعملة (${curF}) بعد — اضغط ➕ إضافة حساب بنكي --` : '-- لم تُضَف حسابات بنوك بعد (اضغط ➕ حساب بنكي أو اكتب يدوياً) --'}</option>`);
  } else {
    opts.push(`<option value="">-- اختر حساب البنك المسحوب منه / المحول إليه --</option>`);
    for (const a of list) {
      opts.push(`<option value="${a.id}" ${a.id === selectedId ? 'selected' : ''}>🏦 ${formatCompanyBankAccountLabel(a)}</option>`);
    }
  }
  if (includeManualOption) {
    opts.push(`<option value="__manual__" ${selectedId === '__manual__' ? 'selected' : ''}>✍️ أخرى / إدخال اسم البنك يدوياً</option>`);
  }
  return opts.join('');
}

function closeCompanyBankAccountsModalOverlay() {
  const el = document.getElementById('company-bank-accounts-overlay');
  if (el) el.remove();
}

function openCompanyBankAccountsModal(targetSelectId = '') {
  if (!canManageCompanyBankAccounts(currentUser)) {
    alert('⛔ إضافة وإدارة حسابات البنوك متاحة لعبد المنعم ووهدان ومدير الحسابات والمحاسب فقط.');
    return;
  }
  closeCompanyBankAccountsModalOverlay();
  const list = getCompanyBankAccountsList();
  const isPartner = isFullAdmin(currentUser);

  const overlay = document.createElement('div');
  overlay.id = 'company-bank-accounts-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10075';
  overlay.onclick = (ev) => {
    if (ev.target === overlay) closeCompanyBankAccountsModalOverlay();
  };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:720px;">
      <div class="card-header" style="border-bottom:2.5px solid #0f766e;padding-bottom:8px;margin-bottom:12px;">
        <div>
          <div class="card-title" style="color:#0f766e;font-size:1.06rem;">🏦🔢 دليل حسابات البنوك الرسمية للشركة (${list.length} حساب)</div>
          <small style="color:var(--text-muted);font-weight:700;">
            أضف أسماء البنوك وأرقام الحسابات لتظهر تلقائياً عند صرف عهدة بشيك أو إيداع أو تحويل بنكي وفي كشف البنوك
          </small>
        </div>
        <button type="button" class="btn btn-sm btn-outline" onclick="closeCompanyBankAccountsModalOverlay()">✕</button>
      </div>

      <form onsubmit="submitAddCompanyBankAccountForm(event, '${targetSelectId}')" style="background:rgba(15,118,110,0.06);border:1.5px solid #0f766e;border-radius:12px;padding:12px;margin-bottom:14px;">
        <div style="font-weight:900;color:#0f766e;font-size:0.88rem;margin-bottom:8px;">➕ إضافة حساب بنكي جديد للشركة:</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;align-items:end;">
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">🏦 اسم البنك *</label>
            <input id="cb-bank-name" type="text" class="form-control" placeholder="مثال: بنك CIB / البنك الأهلي / بنك مصر" required autofocus style="font-weight:800;" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:900;color:#0f766e;">🔢 رقم الحساب البنكي *</label>
            <input id="cb-account-no" type="text" class="form-control" placeholder="مثال: 100045678901" required style="font-weight:900;border-color:#0f766e;" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">💱 العملة</label>
            <select id="cb-currency" class="form-control" style="font-weight:900;">
              <option value="EGP">ج.م (EGP)</option>
              <option value="USD">دولار (USD)</option>
              <option value="EUR">يورو (EUR)</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">📍 الفرع / وصف (اختياري)</label>
            <input id="cb-branch" type="text" class="form-control" placeholder="مثال: فرع دمياط / حساب جاري..." />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">🏁 رصيد افتتاحي (اختياري)</label>
            <input id="cb-opening" type="number" step="0.01" value="0" class="form-control" style="font-weight:800;" />
          </div>
          <div>
            <button type="submit" class="btn btn-success" style="width:100%;font-weight:900;padding:8px;">💾 حفظ الحساب البنكي</button>
          </div>
        </div>
      </form>

      <div class="table-responsive" style="max-height:38vh;overflow-y:auto;">
        <table style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>#</th>
              <th>اسم البنك</th>
              <th>رقم الحساب البنكي</th>
              <th>العملة</th>
              <th>الفرع / الملاحظة</th>
              <th>الرصيد الافتتاحي</th>
              ${isPartner ? '<th>إدارة الشركاء</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${list.length === 0 ? `
              <tr><td colspan="${isPartner ? 7 : 6}" style="text-align:center;padding:16px;color:var(--text-muted);font-weight:700;">لم يتم تسجيل حسابات بنكية بعد — أضف أول حساب بنكي من النموذج أعلاه.</td></tr>
            ` : list.map((a, idx) => {
              const br = getCompanyBankBrandTheme(a.bankName);
              return `
              <tr style="border-right:4px solid ${br.primary};">
                <td><strong>${idx + 1}</strong></td>
                <td><div style="display:flex;align-items:center;gap:7px;">${br.logoHtml(28)}<strong style="color:${br.primary};">${a.bankName}</strong></div></td>
                <td><span class="badge badge-info" style="font-size:0.82rem;letter-spacing:0.5px;">${a.accountNumber}</span></td>
                <td><span class="badge" style="background:${a.currency === 'USD' ? '#1d4ed8' : a.currency === 'EUR' ? '#7c3aed' : '#0f766e'};color:#fff;font-weight:900;">${a.currency || 'EGP'}</span></td>
                <td>${a.branch || '—'}</td>
                <td><strong>${fmtNum(a.openingBalance || 0, 2)} ${a.currency || 'EGP'}</strong></td>
                ${isPartner ? `
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm btn-success" style="padding:2px 8px;font-weight:900;" onclick="openPartnerSetBankActualBalanceModal('${a.id}', true)" title="ضبط الرصيد الفعلي الحالي في هذا البنك">👑💰 ضبط الرصيد</button>
                      <button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;" onclick="deleteCompanyBankAccountByPartner('${a.id}', '${targetSelectId}')">👑🗑️</button>
                    </div>
                  </td>
                ` : ''}
              </tr>
            `; }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  setTimeout(() => document.getElementById('cb-bank-name')?.focus(), 50);
}

function refreshAllBankAccountSelectDropdowns(autoSelectId = '', prioritySelectId = '') {
  const selectIds = ['at-bank-account-id', 'pc-bank-account-id', 'adm-cust-bank-account-id', 'cpay-bank-account-id', 'rel-bank-account-id', 'pdep-bank-account-id', 'fxv-bank-account-id'];
  if (prioritySelectId && !selectIds.includes(prioritySelectId)) selectIds.push(prioritySelectId);
  for (const sid of selectIds) {
    const sel = document.getElementById(sid);
    if (!sel) continue;
    const prev = sel.value;
    const targetVal = (autoSelectId && (sid === prioritySelectId || !prev)) ? autoSelectId : prev;
    const includeManual = !['cpay-bank-account-id', 'rel-bank-account-id', 'pdep-bank-account-id', 'fxv-bank-account-id'].includes(sid);
    const curFilter = sid === 'fxv-bank-account-id' ? (document.getElementById('fxv-currency')?.value || 'USD') : '';
    sel.innerHTML = renderCompanyBankAccountOptionsHtml(targetVal, includeManual, curFilter);
    if (targetVal) sel.value = targetVal;
  }
  if (typeof onAtBankAccountChanged === 'function') onAtBankAccountChanged();
}

function onAtBankAccountChanged() {
  const selVal = document.getElementById('at-bank-account-id')?.value || '';
  const m = document.getElementById('at-bank-name');
  if (m) m.style.display = (selVal === '__manual__' || !selVal) ? 'block' : 'none';
  const accObj = (selVal && selVal !== '__manual__') ? getCompanyBankAccountById(selVal) : null;
  const cur = String(accObj?.currency || 'EGP').toUpperCase();
  const fxBox = document.getElementById('at-bank-fx-box');
  const fxLbl = document.getElementById('at-bank-fx-label');
  const fxAmtInp = document.getElementById('at-bank-fx-amount');
  const isFxAcc = Boolean(accObj && cur !== 'EGP');
  if (fxBox) fxBox.style.display = isFxAcc ? 'block' : 'none';
  if (fxAmtInp) fxAmtInp.required = isFxAcc;
  if (fxLbl && isFxAcc) {
    const sym = cur === 'USD' ? '$' : cur === 'EUR' ? '€' : cur;
    fxLbl.textContent = `💱 هذا حساب (${cur} ${sym}) — أدخل المبلغ الفعلي بالعملة الأجنبية (${sym}) وسعر الصرف لتغذية البنك بـ ${cur} وخصم المقابل بالجنيه من خزنة المصري:`;
  }
}

function recalcAtBankFxLive(changedField = 'fx') {
  const egpInp = document.getElementById('at-amount');
  const fxAmtInp = document.getElementById('at-bank-fx-amount');
  const rateInp = document.getElementById('at-bank-fx-rate');
  if (!egpInp || !fxAmtInp || !rateInp) return;
  const fxAmt = Number(fxAmtInp.value || 0);
  const rate = Number(rateInp.value || 0);
  const egpAmt = Number(egpInp.value || 0);
  if (changedField === 'fx' && fxAmt > 0 && rate > 0) {
    egpInp.value = +(fxAmt * rate).toFixed(2);
  } else if (changedField === 'egp' && egpAmt > 0 && rate > 0) {
    fxAmtInp.value = +(egpAmt / rate).toFixed(2);
  }
}

function submitAddCompanyBankAccountForm(e, targetSelectId = '') {
  if (e && e.preventDefault) e.preventDefault();
  if (!canManageCompanyBankAccounts(currentUser)) return;

  const bankName = (document.getElementById('cb-bank-name')?.value || '').trim();
  const accountNumber = (document.getElementById('cb-account-no')?.value || '').trim();
  const currency = document.getElementById('cb-currency')?.value || 'EGP';
  const branch = (document.getElementById('cb-branch')?.value || '').trim();
  const openingBalance = +Number(document.getElementById('cb-opening')?.value || 0).toFixed(2);
  if (!bankName || !accountNumber) {
    alert('⚠️ يرجى إدخال اسم البنك ورقم الحساب البنكي.');
    return;
  }

  const dup = getCompanyBankAccountsList().some(a =>
    String(a.accountNumber || '').replace(/\s+/g, '') === accountNumber.replace(/\s+/g, '') &&
    String(a.bankName || '').trim() === bankName
  );
  if (dup) {
    alert(`⚠️ رقم الحساب (${accountNumber}) في (${bankName}) مسجّل بالفعل!`);
    return;
  }

  const now = getMonotonicIso();
  const accId = uid('bankacc');
  state.companyBankAccounts = Array.isArray(state.companyBankAccounts) ? state.companyBankAccounts : [];
  state.companyBankAccounts.push({
    id: accId,
    bankName,
    accountNumber,
    currency,
    branch,
    openingBalance,
    createdBy: currentUser?.name || 'الإدارة',
    createdById: currentUser?.id || '',
    createdAt: now,
    updatedAt: now
  });

  saveState(`🏦➕ إضافة حساب بنكي للشركة: ${bankName} — رقم الحساب (${accountNumber}) [${currency}] بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم حفظ الحساب البنكي: ${bankName} (${accountNumber})`, 'success');
  }

  if (targetSelectId) {
    closeCompanyBankAccountsModalOverlay();
    refreshAllBankAccountSelectDropdowns(accId, targetSelectId);
  } else {
    openCompanyBankAccountsModal('');
    refreshAllBankAccountSelectDropdowns(accId, '');
    if (document.getElementById('modal-root') && _followUpLedgerSubTab === 'bank' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
      // Keep bank accounts modal open while user adds multiple accounts; ledger refreshes when closed or reopened
    }
  }
}

function deleteCompanyBankAccountByPartner(accId, targetSelectId = '') {
  if (!isFullAdmin(currentUser)) {
    alert('⛔ حذف الحسابات البنكية متاح لعبد المنعم ووهدان فقط.');
    return;
  }
  const acc = getCompanyBankAccountById(accId);
  if (!acc) return;
  if (!confirm(`👑 هل تريد حذف الحساب البنكي (${acc.bankName} — ${acc.accountNumber})؟\n(الحركات السابقة المسجلة به ستظل محفوظة.)`)) return;

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(acc.id);
  state.companyBankAccounts = (state.companyBankAccounts || []).filter(a => a && a.id !== acc.id);
  saveState(`👑🗑️ حذف حساب بنكي من الدليل: ${acc.bankName} (${acc.accountNumber}) بواسطة ${currentUser?.name}`);
  openCompanyBankAccountsModal(targetSelectId);
  refreshAllBankAccountSelectDropdowns('', targetSelectId);
}

function closePartnerBankBalanceOverlay() {
  const el = document.getElementById('partner-bank-balance-overlay');
  if (el) el.remove();
}

function openPartnerSetBankActualBalanceModal(accId, returnToDirectory = false) {
  if (!isFullAdmin(currentUser)) {
    alert('⛔ صلاحية إدخال وضبط الرصيد الفعلي في البنوك حصرية لعبد المنعم ووهدان فقط.');
    return;
  }
  const acc = getCompanyBankAccountById(accId);
  if (!acc) return;
  const led = computeIndependentFollowUpLedgers();
  const sumObj = led.bankAccountsSummary.find(a => a.id === acc.id) || {
    totalDeposits: 0, totalWithdrawals: 0, currentBalance: Number(acc.openingBalance || 0), txCount: 0
  };
  const netMovements = +(sumObj.totalDeposits - sumObj.totalWithdrawals).toFixed(2);
  const curSymbol = acc.currency === 'USD' ? '$' : acc.currency === 'EUR' ? '€' : 'ج.م';

  closePartnerBankBalanceOverlay();
  const overlay = document.createElement('div');
  overlay.id = 'partner-bank-balance-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10085';
  overlay.onclick = (ev) => {
    if (ev.target === overlay) closePartnerBankBalanceOverlay();
  };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:560px;">
      <div class="card-header" style="border-bottom:2.5px solid #047857;padding-bottom:8px;margin-bottom:12px;">
        <div>
          <div class="card-title" style="color:#047857;font-size:1.05rem;">👑💰 ضبط الرصيد الفعلي — ${acc.bankName}</div>
          <small style="color:var(--text-muted);font-weight:800;">🔢 رقم الحساب: ${acc.accountNumber} (${acc.currency || 'EGP'})</small>
        </div>
        <button type="button" class="btn btn-sm btn-outline" onclick="closePartnerBankBalanceOverlay()">✕</button>
      </div>

      <div style="background:var(--bg-elevated);border:1.5px solid var(--border-color);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:0.84rem;">
        <div>📊 الحركات المسجلة على هذا الحساب بالنظام: <strong>${sumObj.txCount} حركة</strong> (إيداعات: <strong style="color:#15803d;">+${fmtNum(sumObj.totalDeposits, 2)}</strong> | سحوبات/شيكات: <strong style="color:#b91c1c;">−${fmtNum(sumObj.totalWithdrawals, 2)}</strong>)</div>
        <div style="margin-top:4px;">🏦 الرصيد الظاهر حالياً بالنظام: <strong style="color:#0f172a;font-size:0.98rem;">${fmtNum(sumObj.currentBalance, 2)} ${curSymbol}</strong></div>
        ${acc.lastActualBalanceSetAt ? `<small style="display:block;margin-top:3px;color:#0f766e;">آخر مطابقة فعلية: ${fmtNum(acc.lastActualBalanceAmount || 0, 2)} ${curSymbol} بواسطة ${acc.lastActualBalanceSetBy || ''} (${String(acc.lastActualBalanceSetAt).slice(0, 10)})</small>` : ''}
      </div>

      <form onsubmit="submitPartnerSetBankActualBalanceForm(event, '${acc.id}', ${Boolean(returnToDirectory)})">
        <div class="form-group" style="margin-bottom:10px;">
          <label style="font-weight:900;color:#047857;">🎯 طريقة الضبط:</label>
          <select id="pbb-mode" class="form-control" style="font-weight:900;border-color:#047857;" onchange="updatePartnerBankBalancePreview(${netMovements}, '${curSymbol}')">
            <option value="actual_now" selected>✅ إدخال الرصيد الفعلي الموجود في البنك الآن (الأسهل والأدق)</option>
            <option value="opening_only">🏁 إدخال الرصيد الافتتاحي فقط (قبل الحركات المسجلة بالنظام)</option>
          </select>
        </div>

        <div class="form-group" style="margin-bottom:10px;">
          <label style="font-weight:900;color:#047857;font-size:0.95rem;">💰 المبلغ (${curSymbol}) *</label>
          <input id="pbb-amount" type="number" step="0.01" class="form-control" value="${sumObj.currentBalance}" required autofocus style="font-weight:900;font-size:1.15rem;border:2px solid #047857;" oninput="updatePartnerBankBalancePreview(${netMovements}, '${curSymbol}')" />
        </div>

        <div id="pbb-preview" style="background:rgba(4,120,87,0.09);border:1.5px solid #047857;border-radius:10px;padding:9px 12px;margin-bottom:14px;font-size:0.84rem;font-weight:800;color:#065f46;"></div>

        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-outline" onclick="closePartnerBankBalanceOverlay()">إلغاء</button>
          <button type="submit" class="btn btn-success" style="font-weight:900;padding:8px 18px;">💾 اعتماد وحفظ الرصيد الفعلي</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
  updatePartnerBankBalancePreview(netMovements, curSymbol);
  setTimeout(() => {
    const inp = document.getElementById('pbb-amount');
    if (inp) { inp.focus(); inp.select(); }
  }, 50);
}

function updatePartnerBankBalancePreview(netMovements = 0, curSymbol = 'ج.م') {
  const box = document.getElementById('pbb-preview');
  if (!box) return;
  const mode = document.getElementById('pbb-mode')?.value || 'actual_now';
  const val = Number(document.getElementById('pbb-amount')?.value || 0);
  if (mode === 'actual_now') {
    const calcOpen = +(val - netMovements).toFixed(2);
    box.innerHTML = `✅ سيظهر رصيد البنك الفعلي الآن: <strong>${fmtNum(val, 2)} ${curSymbol}</strong> (وسيُحسب الرصيد الافتتاحي المرحّل تلقائياً: ${fmtNum(calcOpen, 2)} ${curSymbol} لتتطابق كل الحركات التالية بدقة).`;
  } else {
    const calcNow = +(val + netMovements).toFixed(2);
    box.innerHTML = `🏁 الرصيد الافتتاحي: <strong>${fmtNum(val, 2)} ${curSymbol}</strong> + صافي الحركات (${fmtNum(netMovements, 2)}) = الرصيد الحالي: <strong>${fmtNum(calcNow, 2)} ${curSymbol}</strong>.`;
  }
}

function submitPartnerSetBankActualBalanceForm(e, accId, returnToDirectory = false) {
  if (e && e.preventDefault) e.preventDefault();
  if (!isFullAdmin(currentUser)) {
    alert('⛔ هذه الصلاحية لعبد المنعم ووهدان فقط.');
    return;
  }
  const acc = (state?.companyBankAccounts || []).find(a => a && a.id === accId);
  if (!acc) return;

  const mode = document.getElementById('pbb-mode')?.value || 'actual_now';
  const inputVal = +Number(document.getElementById('pbb-amount')?.value || 0).toFixed(2);
  if (isNaN(inputVal)) return;

  const led = computeIndependentFollowUpLedgers();
  const sumObj = led.bankAccountsSummary.find(a => a.id === acc.id) || { totalDeposits: 0, totalWithdrawals: 0 };
  const netMovements = +(sumObj.totalDeposits - sumObj.totalWithdrawals).toFixed(2);
  const now = getMonotonicIso();

  let newOpening = inputVal;
  let newActual = +(inputVal + netMovements).toFixed(2);
  if (mode === 'actual_now') {
    newActual = inputVal;
    newOpening = +(inputVal - netMovements).toFixed(2);
  }

  acc.openingBalance = newOpening;
  acc.lastActualBalanceAmount = newActual;
  acc.lastActualBalanceSetBy = currentUser?.name || 'الشركاء';
  acc.lastActualBalanceSetAt = now;
  acc.updatedAt = now;

  // Sync overall EGP bankAccount summary in treasuryBalances
  const refreshed = computeIndependentFollowUpLedgers();
  const totalEgpBanks = +refreshed.bankAccountsSummary
    .filter(b => !b.currency || b.currency === 'EGP')
    .reduce((s, b) => s + Number(b.currentBalance || 0), 0)
    .toFixed(2);
  state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
  state.treasuryBalances.bankAccount = totalEgpBanks;

  closePartnerBankBalanceOverlay();
  saveState(`👑💰 ضبط الرصيد الفعلي لحساب (${acc.bankName} — ${acc.accountNumber}) إلى ${fmtNum(newActual, 2)} ${acc.currency || 'EGP'} بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم ضبط الرصيد الفعلي لبنك (${acc.bankName}) إلى ${fmtNum(newActual, 2)} ${acc.currency || 'EGP'}`, 'success');
  }
  if (returnToDirectory) {
    openCompanyBankAccountsModal('');
  }
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function' && _followUpLedgerSubTab === 'bank') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

function getTreasuryAnalysisMeta(key) {
  return TREASURY_ANALYSIS_CATEGORIES.find(c => c.key === key) || TREASURY_ANALYSIS_CATEGORIES[0];
}

function getPartnerProfileByKey(key) {
  return OFFICIAL_PARTNERS_MAP[key] || OFFICIAL_PARTNERS_MAP.abdelmonem;
}

// ============================================================================
// v155: PARTNER INITIAL OPENING CUSTODY BALANCE (العهدة الافتتاحية للشركاء — عبد المنعم / وهدان)
// ============================================================================
function getPartnerCustodyInitialOpeningBalance(partnerKey) {
  const profile = getPartnerProfileByKey(partnerKey);
  return +Number(state?.factoryInfo?.partnerCustodyInitialOpeningBalances?.[profile.key] || 0).toFixed(2);
}

function getPartnerCustodyOpeningMeta(partnerKey) {
  const profile = getPartnerProfileByKey(partnerKey);
  return state?.factoryInfo?.partnerCustodyOpeningMeta?.[profile.key] || null;
}

function openPartnerSetCustodyOpeningModal(partnerKey, returnToFollowUp = false) {
  if (!canSetPartnerCustodyOpening(partnerKey, currentUser)) {
    alert('⛔ تعديل العهدة الافتتاحية بعد اعتماد تسوية نهائياً متاح لعبد المنعم ووهدان فقط.');
    return;
  }
  const profile = getPartnerProfileByKey(partnerKey);
  const allM = computePartnerCustodyMetrics(profile.key, 'all');
  const currentOpening = getPartnerCustodyInitialOpeningBalance(profile.key);
  const netMovements = +(Number(allM.totalIn || 0) - Number(allM.totalOut || 0)).toFixed(2);
  const currentLive = +(currentOpening + netMovements).toFixed(2);
  const meta = getPartnerCustodyOpeningMeta(profile.key);
  const existingNote = (meta?.note || '').replace(/"/g, '&quot;');

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2.5px solid #7c3aed;padding-bottom:10px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#5b21b6;font-size:1.06rem;">
          🏁 العهدة الافتتاحية / الرصيد الفعلي — ${profile.title}
        </div>
        <small style="color:var(--text-muted);font-weight:700;">
          متاحة لعبد المنعم ووهدان ومدير الحسابات والمحاسب — يُضاف الرصيد تلقائياً كبداية لحساب عهدة ${profile.name} ويُرحَّل على كافة التسويات والكشوف
        </small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕ إغلاق</button>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:12px;">
      <div style="background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;border-radius:10px;padding:8px 10px;">
        <div style="font-size:0.74rem;color:#5b21b6;font-weight:800;">🏁 العهدة الافتتاحية المسجلة</div>
        <div style="font-size:1.04rem;font-weight:900;color:#5b21b6;">${fmtMoney(currentOpening)}</div>
      </div>
      <div style="background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;border-radius:10px;padding:8px 10px;">
        <div style="font-size:0.74rem;color:#0369a1;font-weight:800;">📊 صافي الحركات بالنظام (${allM.rows.length})</div>
        <div style="font-size:1.04rem;font-weight:900;color:${netMovements >= 0 ? '#0369a1' : '#15803d'};">${netMovements >= 0 ? '+' : ''}${fmtMoney(netMovements)}</div>
      </div>
      <div style="background:rgba(220,38,38,0.08);border:1.5px solid #dc2626;border-radius:10px;padding:8px 10px;">
        <div style="font-size:0.74rem;color:#991b1b;font-weight:800;">💼 صافي العهدة الحالية الآن</div>
        <div style="font-size:1.04rem;font-weight:900;color:${currentLive > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(currentLive)}</div>
      </div>
    </div>

    ${meta?.updatedAt ? `
      <div style="font-size:0.76rem;color:var(--text-muted);font-weight:700;margin-bottom:10px;">
        ℹ️ آخر ضبط: بواسطة <strong>${meta.updatedBy || 'الشركاء'}</strong> بتاريخ <strong>${String(meta.updatedAt).slice(0, 10)}</strong>${meta.note ? ` — (${meta.note})` : ''}
      </div>
    ` : ''}

    <form onsubmit="submitPartnerSetCustodyOpeningForm(event, '${profile.key}', ${returnToFollowUp ? 'true' : 'false'})">
      <div class="form-group" style="margin-bottom:10px;">
        <label style="font-weight:900;color:#5b21b6;">طريقة ضبط العهدة:</label>
        <select id="pco-mode" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="updatePartnerCustodyOpeningPreview(${netMovements})">
          <option value="opening_only" selected>🏁 إدخال العهدة الافتتاحية (الرصيد السابق قبل حركات النظام)</option>
          <option value="actual_now">💰 إدخال الرصيد الفعلي للعهدة اليوم (تعديل إجمالي العهدة الحالية مباشرة)</option>
        </select>
      </div>

      <div class="form-group" style="margin-bottom:10px;">
        <label id="pco-val-label" style="font-weight:900;color:#5b21b6;">💰 قيمة العهدة الافتتاحية (ج.م) *</label>
        <input id="pco-value" type="number" step="0.01" class="form-control" value="${currentOpening}" required style="font-weight:900;font-size:1.1rem;border:2px solid #7c3aed;" oninput="updatePartnerCustodyOpeningPreview(${netMovements})" />
        <small style="color:var(--text-muted);font-weight:700;">يمكن إدخال 0 لتصفير العهدة الافتتاحية، أو رقم سالب إذا كان للشريك رصيد دائن (له طرف الشركة) قبل بداية النظام.</small>
      </div>

      <div id="pco-preview-box" style="background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;border-radius:10px;padding:9px 12px;margin-bottom:10px;font-weight:800;font-size:0.84rem;color:#5b21b6;">
        🏁 العهدة الافتتاحية: <strong>${fmtMoney(currentOpening)}</strong> + صافي الحركات (${fmtMoney(netMovements)}) = صافي العهدة الآن: <strong>${fmtMoney(currentLive)}</strong>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label style="font-weight:800;">📝 ملاحظة / بيان العهدة الافتتاحية (اختياري)</label>
        <input id="pco-note" type="text" class="form-control" value="${existingNote}" placeholder="مثال: رصيد عهدة مرحّل قبل 1 نوفمبر 2026" style="font-weight:700;" />
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeSettlementSubModal()">إلغاء</button>
        <button type="submit" class="btn btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;">
          👑💾 حفظ واعتماد العهدة الافتتاحية
        </button>
      </div>
    </form>
  `, 620);
}

function updatePartnerCustodyOpeningPreview(netMovements = 0) {
  const mode = document.getElementById('pco-mode')?.value || 'opening_only';
  const raw = document.getElementById('pco-value')?.value;
  const val = Number(raw);
  const lbl = document.getElementById('pco-val-label');
  const box = document.getElementById('pco-preview-box');
  if (lbl) {
    lbl.textContent = mode === 'actual_now'
      ? '💰 الرصيد الفعلي الحالي للعهدة طرف الشريك اليوم (ج.م) *'
      : '💰 قيمة العهدة الافتتاحية (قبل حركات النظام) (ج.م) *';
  }
  if (!box || isNaN(val)) return;
  if (mode === 'actual_now') {
    const calcOpening = +(val - Number(netMovements || 0)).toFixed(2);
    box.innerHTML = `✅ سيظهر صافي العهدة الفعلية الآن: <strong>${fmtMoney(val)}</strong> (وستُحسب العهدة الافتتاحية المرحّلة تلقائياً: <strong>${fmtMoney(calcOpening)}</strong>)`;
  } else {
    const calcNow = +(val + Number(netMovements || 0)).toFixed(2);
    box.innerHTML = `🏁 العهدة الافتتاحية: <strong>${fmtMoney(val)}</strong> + صافي الحركات (${fmtMoney(netMovements)}) = صافي العهدة الآن: <strong>${fmtMoney(calcNow)}</strong>`;
  }
}

function submitPartnerSetCustodyOpeningForm(e, partnerKey, returnToFollowUp = false) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canSetPartnerCustodyOpening(partnerKey, currentUser)) {
    alert('⛔ تعديل العهدة الافتتاحية بعد اعتماد تسوية نهائياً متاح لعبد المنعم ووهدان فقط.');
    return;
  }
  const profile = getPartnerProfileByKey(partnerKey);
  const mode = document.getElementById('pco-mode')?.value || 'opening_only';
  const inputVal = Number(document.getElementById('pco-value')?.value);
  const note = (document.getElementById('pco-note')?.value || '').trim();
  if (isNaN(inputVal)) {
    alert('⚠️ يرجى إدخال مبلغ صحيح.');
    return;
  }

  const allM = computePartnerCustodyMetrics(profile.key, 'all');
  const netMovements = +(Number(allM.totalIn || 0) - Number(allM.totalOut || 0)).toFixed(2);
  const newOpening = mode === 'actual_now'
    ? +(inputVal - netMovements).toFixed(2)
    : +inputVal.toFixed(2);
  const finalBalance = +(newOpening + netMovements).toFixed(2);
  const now = getMonotonicIso();

  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.partnerCustodyInitialOpeningBalances = state.factoryInfo.partnerCustodyInitialOpeningBalances || {};
  state.factoryInfo.partnerCustodyInitialOpeningBalances[profile.key] = newOpening;
  state.factoryInfo.partnerCustodyOpeningMeta = state.factoryInfo.partnerCustodyOpeningMeta || {};
  state.factoryInfo.partnerCustodyOpeningMeta[profile.key] = {
    amount: newOpening,
    mode,
    note,
    updatedBy: currentUser?.name || 'الشركاء',
    updatedAt: now
  };
  state.factoryInfo.updatedAt = now;

  recalculatePartnerCustodySettlementChain(profile.key);
  saveState(`👑🏁 ضبط العهدة الافتتاحية لـ ${profile.name} = ${fmtMoney(newOpening)} (صافي العهدة الآن: ${fmtMoney(finalBalance)})${note ? ` — ${note}` : ''} بواسطة ${currentUser?.name}`);
  closeSettlementSubModal();
  if (typeof showToast === 'function') {
    showToast(`✅ تم حفظ العهدة الافتتاحية لـ ${profile.name}: ${fmtMoney(newOpening)} (الصافي الآن: ${fmtMoney(finalBalance)})`, 'success');
  }

  if (returnToFollowUp) {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  } else {
    _partnerCustodySelectedKey = profile.key;
    refreshActivePartnerCustodyView();
  }
}

function getNextAccountsTreasuryVoucherNo() {
  const txs = Array.isArray(state?.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  let maxNum = 2400;
  for (const tx of txs) {
    if (!tx || !tx.voucherNo) continue;
    const n = parseInt(String(tx.voucherNo).replace(/[^\d]/g, ''), 10);
    if (!isNaN(n) && n > maxNum && n < 999999) maxNum = n;
  }
  return String(maxNum + 1);
}

// One-time safe seed for the official Nov 1-15, 2026 Accounts Manager Treasury Settlement (deletable permanently by Partners!)
function ensureNov1To15TreasurySettlementSeeded(targetState = state) {
  if (!targetState || typeof targetState !== 'object') return;
  targetState.factoryInfo = targetState.factoryInfo || {};
  targetState.accountsTreasuryTransactions = Array.isArray(targetState.accountsTreasuryTransactions) ? targetState.accountsTreasuryTransactions : [];
  targetState.accountsTreasurySettlements = Array.isArray(targetState.accountsTreasurySettlements) ? targetState.accountsTreasurySettlements : [];
  targetState.partnerCustodyTransactions = Array.isArray(targetState.partnerCustodyTransactions) ? targetState.partnerCustodyTransactions : [];
  targetState.partnerCustodySettlements = Array.isArray(targetState.partnerCustodySettlements) ? targetState.partnerCustodySettlements : [];

  const delSet = new Set(Array.isArray(targetState.deletedIds) ? targetState.deletedIds : []);
  if (targetState.factoryInfo.nov1to15SettlementSeeded || delSet.has('at-set-nov-1-15-2026')) {
    return;
  }
  if (targetState.accountsTreasurySettlements.some(s => s && s.id === 'at-set-nov-1-15-2026')) {
    targetState.factoryInfo.nov1to15SettlementSeeded = true;
    return;
  }

  const seedTs = '2026-11-15T20:00:00.000Z';
  const setId = 'at-set-nov-1-15-2026';
  const setCode = 'AT-SET-001';

  const novRows = [
    { id: 'attx-nov-01', date: '2026-11-01', direction: 'in', amount: 45000, voucherNo: 'بدون', analysisKey: 'custody', partnerKey: 'abdelmonem', description: 'استلام - دفعة العميل سيد أبو زيد محولة للحساب الشخصي للمهندس عبدالمنعم' },
    { id: 'attx-nov-02', date: '2026-11-01', direction: 'out', amount: 45000, voucherNo: 'بدون', analysisKey: 'clients', partnerKey: 'abdelmonem', description: 'صرف - عهدة للمهندس عبدالمنعم دفعة سيد أبو زيد محولة للحساب الشخصي' },
    { id: 'attx-nov-03', date: '2026-11-03', direction: 'in', amount: 30000, voucherNo: '2401', analysisKey: 'custody', partnerKey: 'abdelmonem', description: 'استلام من عهدة م. عبدالمنعم' },
    { id: 'attx-nov-04', date: '2026-11-04', direction: 'in', amount: 200000, voucherNo: '2402', analysisKey: 'bank', bankName: 'بنك CIB', description: 'استلام - سحب شيك من بنك CIB رقم 519532387 - محمد عبدالعزيز' },
    { id: 'attx-nov-05', date: '2026-11-04', direction: 'out', amount: 22630, voucherNo: '2403', analysisKey: 'fx_vault', fxCurrency: 'EUR', fxAmount: 365, fxRate: 62, description: 'صرف - شراء 365 يورو بمعرفة م. محمد بسعر 62 ج' },
    { id: 'attx-nov-06', date: '2026-11-05', direction: 'out', amount: 700, voucherNo: '2404', analysisKey: 'expenses', expenseSubCategoryKey: 'guards_security', description: 'صرف - مصاريف شهرية للعمارة + راتب البواب' },
    { id: 'attx-nov-07', date: '2026-11-05', direction: 'in', amount: 23000, voucherNo: '2405', analysisKey: 'custody', partnerKey: 'accountant', description: 'استلام - من إسلام دفعة العميل سيد أبو زيد' },
    { id: 'attx-nov-08', date: '2026-11-05', direction: 'out', amount: 181718, voucherNo: '2406', analysisKey: 'expenses', expenseSubCategoryKey: 'basic_wages', description: 'صرف - مرتبات شهر أكتوبر 2026' },
    { id: 'attx-nov-09', date: '2026-11-05', direction: 'out', amount: 2200, voucherNo: '2407', analysisKey: 'expenses', expenseSubCategoryKey: 'agriculture_fees', description: 'صرف - مصاريف زراعة لمحضر معاينة مخزن رسالة نوفمبر 159 جذع + الانتقالات + 200 إكرامية' },
    { id: 'attx-nov-10', date: '2026-11-05', direction: 'out', amount: 40000, voucherNo: '2408', analysisKey: 'partners_current', partnerKey: 'wahdan', description: 'صرف - جاري شركاء م. محمد وهدان' },
    { id: 'attx-nov-11', date: '2026-11-12', direction: 'out', amount: 3000, voucherNo: '2409', analysisKey: 'worker_loans', workerName: 'وليد عصمت عشماوي عبدالعزيز', loanMonths: 3, description: 'صرف - قرض وليد عصمت يخصم على 3 شهور' },
    { id: 'attx-nov-12', date: '2026-11-12', direction: 'out', amount: 6500, voucherNo: '2410', analysisKey: 'expenses', expenseSubCategoryKey: 'basic_wages', description: 'صرف - راتب نصف شهر م. حسام شهر أكتوبر' },
    { id: 'attx-nov-13', date: '2026-11-12', direction: 'out', amount: 18160, voucherNo: '2411', analysisKey: 'assets', description: 'صرف - شراء خشب طبالي بيد إسلام' },
    { id: 'attx-nov-14', date: '2026-11-12', direction: 'in', amount: 18725, voucherNo: '2412', analysisKey: 'custody', partnerKey: 'accountant', description: 'استلام من إسلام دفعة العميل عبدالله صالح' },
    { id: 'attx-nov-15', date: '2026-11-12', direction: 'in', amount: 29800, voucherNo: '2412', analysisKey: 'custody', partnerKey: 'accountant', description: 'استلام من إسلام دفعة العميل أحمد صقر' },
    { id: 'attx-nov-16', date: '2026-11-12', direction: 'out', amount: 2250, voucherNo: '2413', analysisKey: 'expenses', expenseSubCategoryKey: 'agriculture_fees', description: 'صرف - مصاريف زراعة لمحضر فض الأختام + انتقالات المهندسة للمصنع' },
    { id: 'attx-nov-17', date: '2026-11-14', direction: 'in', amount: 30000, voucherNo: 'بدون', analysisKey: 'custody', partnerKey: 'abdelmonem', description: 'استلام - دفعة العميل محمد نفادي كونتر دمياط - فودافون كاش م. عبدالمنعم' },
    { id: 'attx-nov-18', date: '2026-11-14', direction: 'out', amount: 30000, voucherNo: 'بدون', analysisKey: 'clients', partnerKey: 'abdelmonem', description: 'صرف - عهدة م. عبدالمنعم دفعة العميل محمد نفادي فودافون كاش' },
    { id: 'attx-nov-19', date: '2026-11-15', direction: 'out', amount: 2800, voucherNo: '2414', analysisKey: 'expenses', expenseSubCategoryKey: 'agriculture_fees', description: 'صرف - إكراميات موظفي الزراعة 2 يوم عمل 3 محاضر معاينة مخزن + فض + تصنيع' },
    { id: 'attx-nov-20', date: '2026-11-15', direction: 'out', amount: 51000, voucherNo: '2415', analysisKey: 'sister_companies', description: 'صرف - الدفعة السادسة لتعويض قضية العامل عثمان + الإكرامية' },
    { id: 'attx-nov-21', date: '2026-11-15', direction: 'out', amount: 655, voucherNo: '2416', analysisKey: 'expenses', expenseSubCategoryKey: 'buffet_hospitality_cleaning', description: 'صرف - شراء بن للإدارة + شراء لمبات للإدارة والتركيب وإكرامية التركيب بيد إبراهيم حارس العقار' }
  ];

  novRows.forEach((r, idx) => {
    if (delSet.has(r.id)) return;
    if (targetState.accountsTreasuryTransactions.some(t => t && t.id === r.id)) return;
    const meta = getTreasuryAnalysisMeta(r.analysisKey);
    targetState.accountsTreasuryTransactions.push({
      ...r,
      seqOrder: idx + 1,
      analysisLabel: meta.label,
      settlementId: setId,
      settlementCode: setCode,
      isSettled: true,
      isPartnerApproved: true,
      createdBy: 'مدير الحسابات',
      createdAt: seedTs,
      updatedAt: seedTs
    });
  });

  targetState.accountsTreasurySettlements.push({
    id: setId,
    code: setCode,
    title: 'تسوية حركة الخزنة الفترة من 1 نوفمبر إلى 15 نوفمبر 2026',
    fromDate: '2026-11-01',
    toDate: '2026-11-15',
    openingBalance: 95941,
    totalReceipts: 376525,
    totalDisbursements: 406613,
    closingBalance: 65853,
    txCount: 21,
    closedAt: seedTs,
    closedBy: 'مدير الحسابات',
    isPartnerApproved: true,
    approvedBy: 'معتمدة (تسوية تاريخية)',
    approvedAt: seedTs,
    updatedAt: seedTs
  });

  // Seed corresponding open custody movements for م. عبدالمنعم from the Nov 1-15 sheet (+45,000, -30,000, +30,000 => 45,000 net)
  const partnerCustodySeed = [
    {
      id: 'pcust-nov-01',
      partnerKey: 'abdelmonem',
      partnerName: 'م. عبدالمنعم',
      date: '2026-11-01',
      direction: 'in',
      txType: 'client_transfer_in',
      txTypeLabel: '👤 تحويل عميل لحساب الشريك',
      amount: 45000,
      voucherNo: 'بدون',
      description: 'دفعة العميل سيد أبو زيد محولة للحساب الشخصي لم. عبدالمنعم (من تسوية 1-15 نوفمبر)',
      linkedAccountsTreasuryTxId: 'attx-nov-02',
      fromHistoricalSeedId: setId
    },
    {
      id: 'pcust-nov-02',
      partnerKey: 'abdelmonem',
      partnerName: 'م. عبدالمنعم',
      date: '2026-11-03',
      direction: 'out',
      txType: 'to_accounts_manager',
      txTypeLabel: '🏦 رد / تحويل عهدة لخزينة مدير الحسابات',
      amount: 30000,
      voucherNo: '2401',
      description: 'رد نقدي من عهدة م. عبدالمنعم لخزينة مدير الحسابات (مستند 2401)',
      linkedAccountsTreasuryTxId: 'attx-nov-03',
      fromHistoricalSeedId: setId
    },
    {
      id: 'pcust-nov-03',
      partnerKey: 'abdelmonem',
      partnerName: 'م. عبدالمنعم',
      date: '2026-11-14',
      direction: 'in',
      txType: 'client_transfer_in',
      txTypeLabel: '👤 تحويل عميل لحساب الشريك',
      amount: 30000,
      voucherNo: 'بدون',
      description: 'دفعة العميل محمد نفادي كونتر دمياط — فودافون كاش م. عبدالمنعم (من تسوية 1-15 نوفمبر)',
      linkedAccountsTreasuryTxId: 'attx-nov-18',
      fromHistoricalSeedId: setId
    }
  ];

  for (const pc of partnerCustodySeed) {
    if (delSet.has(pc.id)) continue;
    if (targetState.partnerCustodyTransactions.some(x => x && x.id === pc.id)) continue;
    targetState.partnerCustodyTransactions.push({
      ...pc,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: 'مدير الحسابات',
      createdAt: seedTs,
      updatedAt: seedTs
    });
  }

  targetState.factoryInfo.accountsTreasuryInitialOpeningBalance = 95941;
  targetState.factoryInfo.nov1to15SettlementSeeded = true;
}

function sortTreasuryTxsChronological(txs) {
  return [...txs].sort((a, b) => {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da !== db) return da.localeCompare(db);
    const sa = Number(a.seqOrder || 0);
    const sb = Number(b.seqOrder || 0);
    if (sa !== sb && sa > 0 && sb > 0) return sa - sb;
    return String(a.createdAt || a.id || '').localeCompare(String(b.createdAt || b.id || ''));
  });
}

function recalculateAccountsTreasurySettlementChain() {
  const settlements = Array.isArray(state?.accountsTreasurySettlements) ? state.accountsTreasurySettlements : [];
  const allTxs = Array.isArray(state?.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  const now = getMonotonicIso();

  const ordered = [...settlements].sort((a, b) =>
    String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || ''))
  );

  let runningCarry = Number(state?.factoryInfo?.accountsTreasuryInitialOpeningBalance ?? 0);
  if (ordered.length > 0 && state?.factoryInfo?.accountsTreasuryInitialOpeningBalance === undefined) {
    runningCarry = Number(ordered[0].openingBalance || 0);
  }

  for (let i = 0; i < ordered.length; i++) {
    const st = ordered[i];
    if (i === 0) {
      runningCarry = Number(st.openingBalance ?? runningCarry);
    } else {
      st.openingBalance = +runningCarry.toFixed(2);
    }
    const stTxs = allTxs.filter(tx => tx && tx.settlementId === st.id);
    const totIn = +stTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    const totOut = +stTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    st.totalReceipts = totIn;
    st.totalDisbursements = totOut;
    st.closingBalance = +(st.openingBalance + totIn - totOut).toFixed(2);
    st.txCount = stTxs.length;
    st.updatedAt = now;
    runningCarry = st.closingBalance;
  }
}

function computeAccountsTreasurySettlementMetrics(scopeFilter = 'unsettled') {
  ensureNov1To15TreasurySettlementSeeded(state);
  const allTxs = (Array.isArray(state?.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : []).filter(Boolean);
  const allSettlements = [...(Array.isArray(state?.accountsTreasurySettlements) ? state.accountsTreasurySettlements : [])]
    .filter(Boolean)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));

  const latestClosed = allSettlements.length > 0 ? allSettlements[allSettlements.length - 1] : null;
  let openingBalance = 0;
  let selectedSettlement = null;
  let scopedTxs = [];

  const deferredNextTxs = sortTreasuryTxsChronological(
    allTxs.filter(t => !t.settlementId && !t.isSettled && t.deferredToNextSettlement === true)
  );

  if (scopeFilter === 'unsettled') {
    openingBalance = latestClosed
      ? Number(latestClosed.closingBalance || 0)
      : Number(state?.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
    scopedTxs = allTxs.filter(t => !t.settlementId && !t.isSettled && !t.deferredToNextSettlement);
  } else if (scopeFilter === 'all') {
    openingBalance = allSettlements.length > 0
      ? Number(allSettlements[0].openingBalance || 0)
      : Number(state?.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
    scopedTxs = allTxs;
  } else {
    selectedSettlement = allSettlements.find(s => s.id === scopeFilter) || null;
    openingBalance = selectedSettlement ? Number(selectedSettlement.openingBalance || 0) : 0;
    scopedTxs = allTxs.filter(t => t.settlementId === scopeFilter);
  }

  const orderedTxs = sortTreasuryTxsChronological(scopedTxs);
  let runBal = +Number(openingBalance || 0).toFixed(2);
  let totalReceipts = 0;
  let totalDisbursements = 0;

  const analysisMap = new Map();
  for (const c of TREASURY_ANALYSIS_CATEGORIES) {
    analysisMap.set(c.key, { ...c, receipts: 0, disbursements: 0, net: 0, count: 0 });
  }

  const rowsWithRunning = orderedTxs.map((tx, idx) => {
    const amt = +Math.max(0, Number(tx.amount || 0)).toFixed(2);
    const isIn = tx.direction === 'in';
    if (isIn) {
      totalReceipts = +(totalReceipts + amt).toFixed(2);
      runBal = +(runBal + amt).toFixed(2);
    } else {
      totalDisbursements = +(totalDisbursements + amt).toFixed(2);
      runBal = +(runBal - amt).toFixed(2);
    }
    const aKey = tx.analysisKey || 'expenses';
    const aEntry = analysisMap.get(aKey) || analysisMap.get('expenses');
    if (aEntry) {
      if (isIn) aEntry.receipts = +(aEntry.receipts + amt).toFixed(2);
      else aEntry.disbursements = +(aEntry.disbursements + amt).toFixed(2);
      aEntry.net = +(aEntry.receipts - aEntry.disbursements).toFixed(2);
      aEntry.count += 1;
    }
    return {
      ...tx,
      rowIndex: idx + 1,
      receiptAmt: isIn ? amt : 0,
      disbursementAmt: isIn ? 0 : amt,
      runningBalance: runBal
    };
  });

  const analysisBreakdown = Array.from(analysisMap.values()).filter(a => a.count > 0);
  const openTxsCount = allTxs.filter(t => !t.settlementId && !t.isSettled && !t.deferredToNextSettlement).length;

  return {
    scopeFilter,
    selectedSettlement,
    allSettlements,
    latestClosed,
    openingBalance: +Number(openingBalance || 0).toFixed(2),
    totalReceipts,
    totalDisbursements,
    closingBalance: runBal,
    rows: rowsWithRunning,
    deferredNextTxs,
    analysisBreakdown,
    openTxsCount
  };
}

function recalculatePartnerCustodySettlementChain(partnerKey) {
  const profile = getPartnerProfileByKey(partnerKey);
  const settlements = (Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])
    .filter(s => s && s.partnerKey === profile.key)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));
  const allTxs = (Array.isArray(state?.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [])
    .filter(t => t && t.partnerKey === profile.key);
  const now = getMonotonicIso();

  const hasConfiguredInitial = state?.factoryInfo?.partnerCustodyInitialOpeningBalances?.[profile.key] !== undefined;
  let runningCarry = hasConfiguredInitial ? getPartnerCustodyInitialOpeningBalance(profile.key) : 0;
  for (let i = 0; i < settlements.length; i++) {
    const st = settlements[i];
    if (i === 0 && !hasConfiguredInitial) runningCarry = Number(st.openingBalance || 0);
    else st.openingBalance = +runningCarry.toFixed(2);

    const stTxs = allTxs.filter(t => t.settlementId === st.id);
    const totIn = +stTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    const totOut = +stTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    st.totalIn = totIn;
    st.totalOut = totOut;
    st.closingBalance = +(st.openingBalance + totIn - totOut).toFixed(2);
    st.txCount = stTxs.length;
    st.updatedAt = now;
    runningCarry = st.closingBalance;
  }
}

function computePartnerCustodyMetrics(partnerKey = 'abdelmonem', scopeFilter = 'unsettled') {
  ensureNov1To15TreasurySettlementSeeded(state);
  const profile = getPartnerProfileByKey(partnerKey);
  const initialOpening = getPartnerCustodyInitialOpeningBalance(profile.key);
  const allTxs = (Array.isArray(state?.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [])
    .filter(t => t && t.partnerKey === profile.key);
  const allSettlements = (Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])
    .filter(s => s && s.partnerKey === profile.key)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));

  const latestClosed = allSettlements.length > 0 ? allSettlements[allSettlements.length - 1] : null;
  let openingBalance = 0;
  let selectedSettlement = null;
  let scopedTxs = [];

  const deferredNextTxs = sortTreasuryTxsChronological(
    allTxs.filter(t => !t.settlementId && !t.isSettled && t.deferredToNextSettlement === true)
  );

  if (scopeFilter === 'unsettled') {
    openingBalance = latestClosed ? Number(latestClosed.closingBalance || 0) : initialOpening;
    scopedTxs = allTxs.filter(t => !t.settlementId && !t.isSettled && !t.deferredToNextSettlement);
  } else if (scopeFilter === 'all') {
    openingBalance = allSettlements.length > 0 ? Number(allSettlements[0].openingBalance || 0) : initialOpening;
    scopedTxs = allTxs;
  } else {
    selectedSettlement = allSettlements.find(s => s.id === scopeFilter) || null;
    openingBalance = selectedSettlement ? Number(selectedSettlement.openingBalance || 0) : 0;
    scopedTxs = allTxs.filter(t => t.settlementId === scopeFilter);
  }

  const ordered = sortTreasuryTxsChronological(scopedTxs);
  let runBal = +Number(openingBalance || 0).toFixed(2);
  let totalIn = 0;
  let totalOut = 0;
  const outTypeTotals = {
    expense_out: 0,
    to_admin_manager: 0,
    to_accounts_manager: 0,
    to_company_bank: 0,
    to_partners_current: 0,
    other_out: 0
  };

  const rows = ordered.map((tx, idx) => {
    const amt = +Math.max(0, Number(tx.amount || 0)).toFixed(2);
    const isIn = tx.direction === 'in';
    if (isIn) {
      totalIn = +(totalIn + amt).toFixed(2);
      runBal = +(runBal + amt).toFixed(2);
    } else {
      totalOut = +(totalOut + amt).toFixed(2);
      runBal = +(runBal - amt).toFixed(2);
      const tKey = tx.txType && outTypeTotals[tx.txType] !== undefined ? tx.txType : 'other_out';
      outTypeTotals[tKey] = +(outTypeTotals[tKey] + amt).toFixed(2);
    }
    return {
      ...tx,
      rowIndex: idx + 1,
      inAmt: isIn ? amt : 0,
      outAmt: isIn ? 0 : amt,
      runningBalance: runBal
    };
  });

  // Live current balance across all open txs for header badge
  const liveOpenStart = latestClosed ? Number(latestClosed.closingBalance || 0) : initialOpening;
  const liveOpenTxs = allTxs.filter(t => !t.settlementId && !t.isSettled && !t.deferredToNextSettlement);
  const liveBalance = +(liveOpenStart
    + liveOpenTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0)
    - liveOpenTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0)).toFixed(2);

  return {
    profile,
    scopeFilter,
    selectedSettlement,
    allSettlements,
    latestClosed,
    initialOpeningBalance: initialOpening,
    openingBalance: +Number(openingBalance || 0).toFixed(2),
    totalIn,
    totalOut,
    closingBalance: runBal,
    liveBalance,
    openTxsCount: liveOpenTxs.length,
    outTypeTotals,
    rows,
    deferredNextTxs
  };
}

function computeIndependentFollowUpLedgers() {
  ensureNov1To15TreasurySettlementSeeded(state);
  const allTreasuryTxs = sortTreasuryTxsChronological((state?.accountsTreasuryTransactions || []).filter(Boolean));
  const allPartnerTxs = sortTreasuryTxsChronological((state?.partnerCustodyTransactions || []).filter(Boolean));

  const abdelmonemCustody = computePartnerCustodyMetrics('abdelmonem', 'all');
  const wahdanCustody = computePartnerCustodyMetrics('wahdan', 'all');

  // 1) Bank Ledger: Accounts Treasury Bank Deposits/Checks + Partner Custody Bank Transfers/Checks + Admin Manager Custody Checks!
  const companyAccounts = getCompanyBankAccountsList();
  const bankRows = [];
  for (const tx of allTreasuryTxs) {
    if (tx.analysisKey !== 'bank') continue;
    const isDepositToBank = tx.direction === 'out';
    const matchedAcc = tx.bankAccountId ? getCompanyBankAccountById(tx.bankAccountId) : null;
    const accCurrency = matchedAcc ? String(matchedAcc.currency || 'EGP').toUpperCase() : String(tx.bankCurrency || 'EGP').toUpperCase();
    const isFxBankTx = accCurrency !== 'EGP' && Number(tx.bankFxAmount || 0) > 0;
    const bankEffectiveAmt = isFxBankTx ? Number(tx.bankFxAmount || 0) : Number(tx.amount || 0);
    const extractedCheckMatch = !tx.checkNumber ? String(tx.description || '').match(/شيك[^0-9]*([0-9]{4,})/) : null;
    bankRows.push({
      date: tx.date,
      source: isDepositToBank ? 'إيداع من خزينة مدير الحسابات' : 'سحب شيك لعهدة خزينة مدير الحسابات',
      recipient: tx.createdBy || 'مدير الحسابات',
      bankAccountId: matchedAcc ? matchedAcc.id : (tx.bankAccountId || ''),
      bankName: matchedAcc ? matchedAcc.bankName : (tx.bankName || 'البنك'),
      bankAccountNumber: matchedAcc ? matchedAcc.accountNumber : (tx.bankAccountNumber || ''),
      currency: accCurrency,
      checkNumber: tx.checkNumber || (extractedCheckMatch ? extractedCheckMatch[1] : ''),
      voucherNo: tx.voucherNo || '—',
      description: isFxBankTx ? `${tx.description} (مقابل ${fmtMoney(tx.amount)} بسعر ${tx.bankFxRate || '—'})` : tx.description,
      depositAmt: isDepositToBank ? bankEffectiveAmt : 0,
      withdrawAmt: isDepositToBank ? 0 : bankEffectiveAmt
    });
  }
  for (const pc of allPartnerTxs) {
    const isDepositToBank = pc.txType === 'to_company_bank';
    const isBankTransferOut = pc.direction === 'in' && (pc.receiptMethod === 'bank_transfer' || pc.txType === 'bank_transfer_in');
    const isCheckWithdrawal = pc.direction === 'in' && (pc.receiptMethod === 'bank_check' || pc.txType === 'bank_check_in');
    const isBankWithdrawal = isBankTransferOut || isCheckWithdrawal;
    if (!isDepositToBank && !isBankWithdrawal) continue;
    const matchedAcc = pc.bankAccountId ? getCompanyBankAccountById(pc.bankAccountId) : null;
    bankRows.push({
      date: pc.date,
      source: isDepositToBank
        ? `تحويل من عهدة ${pc.partnerName}`
        : (isBankTransferOut ? `تحويل بنكي لعهدة ${pc.partnerName}` : `شيك عهدة لـ ${pc.partnerName}`),
      recipient: pc.partnerName || 'شريك',
      bankAccountId: matchedAcc ? matchedAcc.id : (pc.bankAccountId || ''),
      bankName: matchedAcc ? matchedAcc.bankName : (pc.bankName || 'الحساب البنكي للشركة'),
      bankAccountNumber: matchedAcc ? matchedAcc.accountNumber : (pc.bankAccountNumber || ''),
      checkNumber: pc.checkNumber || '',
      voucherNo: pc.voucherNo || 'بدون',
      description: pc.description,
      depositAmt: isDepositToBank ? Number(pc.amount || 0) : 0,
      withdrawAmt: isBankWithdrawal ? Number(pc.amount || 0) : 0
    });
  }
  for (const adm of (Array.isArray(state?.adminCustodyTransactions) ? state.adminCustodyTransactions : [])) {
    if (!adm || adm.direction !== 'in' || adm.receiptMethod !== 'bank_check') continue;
    const matchedAcc = adm.bankAccountId ? getCompanyBankAccountById(adm.bankAccountId) : null;
    bankRows.push({
      date: adm.date,
      source: 'شيك تغذية عهدة المدير الإداري',
      recipient: 'المدير الإداري',
      bankAccountId: matchedAcc ? matchedAcc.id : (adm.bankAccountId || ''),
      bankName: matchedAcc ? matchedAcc.bankName : (adm.bankName || 'بنك الشركة'),
      bankAccountNumber: matchedAcc ? matchedAcc.accountNumber : (adm.bankAccountNumber || ''),
      checkNumber: adm.checkNumber || '',
      voucherNo: adm.checkNumber || 'شيك',
      description: adm.notes || adm.categoryLabel || 'تغذية عهدة بشيك بنكي',
      depositAmt: 0,
      withdrawAmt: Number(adm.amount || 0)
    });
  }
  // Client Bank Transfers & Bank-Collected Payments from financialTransactions (auto-reflects in Bank Ledger!)
  for (const ft of (Array.isArray(state?.financialTransactions) ? state.financialTransactions : [])) {
    if (!ft) continue;
    const paid = Number(ft.paidAmount || 0);
    if (paid <= 0) continue;
    const pm = String(ft.paymentMethod || '');
    const isBankTransfer = Boolean(ft.bankAccountId || ft.bankAccountNumber || pm.includes('تحويل بنكي') || pm.includes('شيك بنكي محصل'));
    if (!isBankTransfer) continue;
    const isRefundOut = ft.type === 'pallet_deposit_refund';
    const matchedAcc = ft.bankAccountId ? getCompanyBankAccountById(ft.bankAccountId) : null;
    bankRows.push({
      finTxId: ft.id,
      date: String(ft.bankValueDate || ft.date || '').slice(0, 10),
      source: isRefundOut ? `رد بنكي للعميل (${ft.partnerName || ''})` : `تحويل بنكي من العميل (${ft.partnerName || ''})`,
      recipient: ft.partnerName || 'عميل',
      bankAccountId: matchedAcc ? matchedAcc.id : (ft.bankAccountId || ''),
      bankName: matchedAcc ? matchedAcc.bankName : (ft.bankName || 'تحويل بنكي (غير محدد الحساب)'),
      bankAccountNumber: matchedAcc ? matchedAcc.accountNumber : (ft.bankAccountNumber || ''),
      checkNumber: ft.checkNumber || '',
      voucherNo: ft.voucherNo || '—',
      description: ft.description || ft.typeLabel || 'تحويل بنكي عميل',
      depositAmt: isRefundOut ? 0 : paid,
      withdrawAmt: isRefundOut ? paid : 0
    });
  }
  // Direct Company Bank Transfers, Debit Card, Checks, Direct Deposits & Monthly Visa Settlements (Credit Visa purchases are tracked separately until monthly debit!)
  for (const dt of (Array.isArray(state?.companyBankDirectTransactions) ? state.companyBankDirectTransactions : [])) {
    if (!dt || dt.affectsBankBalanceImmediately === false) continue;
    const matchedAcc = dt.bankAccountId ? getCompanyBankAccountById(dt.bankAccountId) : null;
    const isDep = dt.direction === 'in';
    bankRows.push({
      directTxId: dt.id,
      date: dt.date,
      source: dt.paymentMethodLabel || (isDep ? '📥 إيداع بنكي مباشر' : '🌐 تحويل بنكي / كارت الشركة'),
      recipient: dt.targetName || dt.customsAgencyName || dt.createdBy || '',
      bankAccountId: matchedAcc ? matchedAcc.id : (dt.bankAccountId || ''),
      bankName: matchedAcc ? matchedAcc.bankName : (dt.bankName || 'البنك'),
      bankAccountNumber: matchedAcc ? matchedAcc.accountNumber : (dt.bankAccountNumber || ''),
      currency: matchedAcc ? String(matchedAcc.currency || 'EGP').toUpperCase() : String(dt.currency || 'EGP').toUpperCase(),
      checkNumber: dt.referenceNo || '',
      voucherNo: dt.referenceNo || 'بنكي',
      description: (dt.customsAgencyName ? `[🚢 ${dt.customsAgencyName}] ` : '') + (dt.description || ''),
      depositAmt: isDep ? Number(dt.amount || 0) : 0,
      withdrawAmt: isDep ? 0 : Number(dt.amount || 0)
    });
  }
  bankRows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const bankTotalDeposits = +bankRows.reduce((s, r) => s + r.depositAmt, 0).toFixed(2);
  const bankTotalWithdrawals = +bankRows.reduce((s, r) => s + r.withdrawAmt, 0).toFixed(2);

  // Per-Bank-Account summary cards
  const bankAccountsSummary = companyAccounts.map(acc => {
    const accRows = bankRows.filter(r =>
      r.bankAccountId === acc.id ||
      (r.bankAccountNumber && acc.accountNumber && r.bankAccountNumber === acc.accountNumber)
    );
    const deps = +accRows.reduce((s, r) => s + r.depositAmt, 0).toFixed(2);
    const wds = +accRows.reduce((s, r) => s + r.withdrawAmt, 0).toFixed(2);
    const openBal = +Number(acc.openingBalance || 0).toFixed(2);
    return {
      ...acc,
      txCount: accRows.length,
      totalDeposits: deps,
      totalWithdrawals: wds,
      currentBalance: +(openBal + deps - wds).toFixed(2)
    };
  });

  // 2) Worker Loans Ledger
  const loanTxs = allTreasuryTxs.filter(t => t.analysisKey === 'worker_loans');
  const workerLoansMap = new Map();
  for (const tx of loanTxs) {
    const wKey = tx.workerId || tx.workerName || tx.description;
    if (!workerLoansMap.has(wKey)) {
      workerLoansMap.set(wKey, {
        workerKey: wKey,
        workerName: tx.workerName || tx.description,
        totalLoaned: 0,
        totalRepaid: 0,
        remaining: 0,
        loanMonths: Number(tx.loanMonths || 0),
        txs: []
      });
    }
    const entry = workerLoansMap.get(wKey);
    const amt = Number(tx.amount || 0);
    if (tx.direction === 'out') entry.totalLoaned = +(entry.totalLoaned + amt).toFixed(2);
    else entry.totalRepaid = +(entry.totalRepaid + amt).toFixed(2);
    entry.remaining = +Math.max(0, entry.totalLoaned - entry.totalRepaid).toFixed(2);
    if (Number(tx.loanMonths || 0) > 0) entry.loanMonths = Number(tx.loanMonths);
    entry.txs.push(tx);
  }
  const workerLoans = Array.from(workerLoansMap.values());
  const totalLoansRemaining = +workerLoans.reduce((s, l) => s + l.remaining, 0).toFixed(2);

  // 3) Foreign Currency Vault Ledger (EUR / USD)
  const fxTxs = allTreasuryTxs.filter(t => t.analysisKey === 'fx_vault' || t.analysisKey === 'fx_buy' || t.analysisKey === 'fx_sell');
  const fxByCurrency = {};
  for (const tx of fxTxs) {
    const curr = (tx.fxCurrency || 'EUR').toUpperCase();
    if (!fxByCurrency[curr]) fxByCurrency[curr] = { currency: curr, boughtFx: 0, soldFx: 0, netFx: 0, totalEgpSpent: 0, totalEgpReceived: 0 };
    const fxAmt = Number(tx.fxAmount || 0);
    const egpAmt = Number(tx.amount || 0);
    if (tx.direction === 'out') {
      // Spent EGP to BUY foreign currency into FX vault
      fxByCurrency[curr].boughtFx = +(fxByCurrency[curr].boughtFx + fxAmt).toFixed(2);
      fxByCurrency[curr].totalEgpSpent = +(fxByCurrency[curr].totalEgpSpent + egpAmt).toFixed(2);
    } else {
      // Sold FX from vault for EGP
      fxByCurrency[curr].soldFx = +(fxByCurrency[curr].soldFx + fxAmt).toFixed(2);
      fxByCurrency[curr].totalEgpReceived = +(fxByCurrency[curr].totalEgpReceived + egpAmt).toFixed(2);
    }
    fxByCurrency[curr].netFx = +(fxByCurrency[curr].boughtFx - fxByCurrency[curr].soldFx).toFixed(2);
  }

  // 4) Sister Companies Ledger (Cash Treasury + Direct Company Bank / Visa)
  const directBankAll = (Array.isArray(state?.companyBankDirectTransactions) ? state.companyBankDirectTransactions : []).filter(Boolean);
  const sisterTxs = [
    ...allTreasuryTxs.filter(t => t.analysisKey === 'sister_companies'),
    ...directBankAll.filter(dt => dt.targetType === 'sister_company').map(dt => ({
      date: dt.date, direction: dt.direction, amount: dt.amount,
      voucherNo: dt.referenceNo || 'بنكي',
      description: `🏦 ${dt.bankName} — ${dt.targetName ? dt.targetName + ': ' : ''}${dt.description}`
    }))
  ].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const sisterTotalOut = +sisterTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const sisterTotalIn = +sisterTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // 5) Assets Ledger (Cash Treasury + Direct Company Bank / Visa)
  const assetTxs = [
    ...allTreasuryTxs.filter(t => t.analysisKey === 'assets'),
    ...directBankAll.filter(dt => dt.targetType === 'asset').map(dt => ({
      date: dt.date, direction: dt.direction, amount: dt.amount,
      voucherNo: dt.referenceNo || 'بنكي',
      description: `🏦 ${dt.bankName} — ${dt.targetName ? dt.targetName + ': ' : ''}${dt.description}`
    }))
  ].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const assetTotalOut = +assetTxs.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  return {
    abdelmonemCustody,
    wahdanCustody,
    bankRows,
    bankAccountsSummary,
    bankTotalDeposits,
    bankTotalWithdrawals,
    bankNetMovement: +(bankTotalDeposits - bankTotalWithdrawals).toFixed(2),
    workerLoans,
    loanTxs,
    totalLoansRemaining,
    fxTxs,
    fxSummaryList: Object.values(fxByCurrency),
    sisterTxs,
    sisterTotalOut,
    sisterTotalIn,
    sisterNet: +(sisterTotalOut - sisterTotalIn).toFixed(2),
    assetTxs,
    assetTotalOut
  };
}

// Auto-Link Client Payment (Cash OR Transfer to Partner م. عبدالمنعم / م. محمد وهدان) into Treasury & Partner Custody with ZERO Duplication
function autoSyncClientPaymentToTreasuryAndPartnerCustody(finTx, clientObj, orderObj = null) {
  if (!finTx || !clientObj) return;
  const amt = +Math.max(0, Number(finTx.paidAmount || finTx.totalAmount || 0)).toFixed(2);
  if (amt <= 0) return;

  // Hard separation rule: Scrap / waste / firewood sales belong EXCLUSIVELY to Admin Manager Custody,
  // and supplier disbursements never route as finished-product client inflows into Accounts Manager Treasury.
  const txTypeStr = String(finTx.type || '').toLowerCase();
  const txDescStr = String(finTx.description || '');
  const isScrapOrWasteSale = txTypeStr.includes('scrap') || txTypeStr.includes('waste') || txTypeStr.includes('firewood') ||
    txDescStr.includes('هوالك') || txDescStr.includes('قصاقيص');
  const isSupplierTx = txTypeStr.includes('supplier') || txTypeStr.includes('purchase') || clientObj.type === 'supplier';
  // v201: Pallet Deposits (تأمين الطبالي / البالتات) belong EXCLUSIVELY to the independent Pallet Deposit Custody Vault (طرف المدير الإداري)
  // and must NEVER mix with Accounts Manager Cash Treasury or Admin Manager Expense/Scrap Custody!
  const isPalletDepositTx = finTx.accountType === 'pallet_deposit' || txTypeStr === 'pallet_deposit_payment' || txTypeStr === 'pallet_deposit_refund';
  const methodPre = String(finTx.paymentMethod || '').trim();
  // v231: Client cash handovers received from truck driver belong EXCLUSIVELY to the 3-step Cash Handover Custody
  // and only enter Accounts Manager Treasury when physically confirmed in Step 3!
  const isCashHandoverTx = Boolean(finTx.linkedCashHandoverId) || methodPre.includes('حافظة تسليم') || methodPre.includes('مع سائق');
  if (isScrapOrWasteSale || isSupplierTx || isPalletDepositTx || isCashHandoverTx) return;

  const method = String(finTx.paymentMethod || '').trim();
  const dateStr = String(finTx.date || todayStr()).slice(0, 10);
  const orderTag = orderObj?.orderNumber ? ` — طلبية (${orderObj.orderNumber})` : (finTx.orderNumber ? ` — طلبية (${finTx.orderNumber})` : '');
  const now = getMonotonicIso();

  state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];
  state.adminCustodyTransactions = Array.isArray(state.adminCustodyTransactions) ? state.adminCustodyTransactions : [];

  // Duplicate guard across Treasury, Partner Custody, and Admin Custody:
  // Primary: exact linkedFinancialTxId match.
  // Secondary: same client+amount+date (or within ±3 days with client name in description, e.g. settled via partner transfer!)
  const clientNameClean = String(clientObj.name || '').trim();
  const txDayMs = dateStr ? new Date(`${dateStr}T12:00:00Z`).getTime() : 0;
  const matchesDupTx = (t) => {
    if (!t) return false;
    if (finTx.id && t.linkedFinancialTxId === finTx.id) return true;
    if (!t.linkedFinancialTxId && Boolean(clientObj.id) && t.linkedClientId === clientObj.id && t.date === dateStr && Number(t.amount) === amt && (!orderObj || t.linkedOrderId === orderObj.id)) return true;
    // v338: Prevent duplicating a client payment already settled/recorded via Partner->Treasury transfer for same client & exact amount within ±3 days
    if (clientNameClean.length >= 4 && Number(t.amount) === amt && String(t.description || t.notes || '').includes(clientNameClean)) {
      const tMs = t.date ? new Date(`${String(t.date).slice(0, 10)}T12:00:00Z`).getTime() : 0;
      if (txDayMs && tMs && Math.abs(txDayMs - tMs) <= 3 * 86400000) return true;
    }
    return false;
  };
  const alreadyLinked = state.accountsTreasuryTransactions.some(matchesDupTx)
    || state.partnerCustodyTransactions.some(matchesDupTx)
    || state.adminCustodyTransactions.some(matchesDupTx);
  if (alreadyLinked) return;

  const isAbdelmonem = method.includes('عبدالمنعم') || method.includes('عبد المنعم') || method === 'partner_abdelmonem';
  const isWahdan = method.includes('وهدان') || method === 'partner_wahdan';
  const isAdminManager = method.includes('المدير الإداري') || method.includes('إسلام') || method.includes('اسلام') || method === 'admin_manager_vodafone';
  const isDeferredOrUnpaidCheck = method.includes('آجل') || (method.includes('شيك') && !method.includes('نقدي'));
  const isBankTransferMethod = method.includes('تحويل بنكي') || Boolean(finTx.bankAccountId);
  const isCashVault = !isAbdelmonem && !isWahdan && !isAdminManager && !isDeferredOrUnpaidCheck && !isBankTransferMethod &&
    (method === 'نقدي بالخزينة' || method.includes('نقدي') || method.includes('خزينة'));
  const isRefundOut = finTx.type === 'pallet_deposit_refund';

  if (isCashVault) {
    state.accountsTreasuryTransactions.push({
      id: uid('attx'),
      date: dateStr,
      direction: isRefundOut ? 'out' : 'in',
      amount: amt,
      voucherNo: getNextAccountsTreasuryVoucherNo(),
      analysisKey: 'clients',
      analysisLabel: 'عملاء',
      description: isRefundOut
        ? `صرف - رد تأمين بالتات للعميل ${clientObj.name} (نقدي من الخزينة)${finTx.description ? ' — ' + finTx.description : ''}`
        : `استلام - دفعة العميل ${clientObj.name}${orderTag} (نقدي بالخزينة)${finTx.description ? ' — ' + finTx.description : ''}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id || '',
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      isAutoLinkedClientPayment: true,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });
  } else if (isAbdelmonem || isWahdan) {
    // v174: Client transfers to a Partner go DIRECTLY to that Partner's Custody Ledger ONLY!
    // No pass-through rows are created in Accounts Manager Treasury — money enters Accounts Manager Treasury ONLY when the Partner actually transfers/delivers it there.
    const pKey = isAbdelmonem ? 'abdelmonem' : 'wahdan';
    const pName = getPartnerProfileByKey(pKey).name;
    const pcId = uid('pcust');

    const pTransferMethod = method.includes('فودافون')
      ? 'vodafone_cash'
      : (method.includes('بنك') || method.includes('إنستا') ? 'bank_transfer' : '');

    state.partnerCustodyTransactions.push({
      id: pcId,
      partnerKey: pKey,
      partnerName: pName,
      date: dateStr,
      direction: isRefundOut ? 'out' : 'in',
      txType: isRefundOut ? 'other_settlement' : 'client_transfer_in',
      txTypeLabel: isRefundOut ? '🛡️ رد تأمين بالتات للعميل من عهدة الشريك' : '👤 تحويل عميل لحساب الشريك',
      transferMethod: pTransferMethod,
      paymentMethod: method,
      amount: amt,
      voucherNo: 'بدون',
      description: isRefundOut
        ? `رد تأمين بالتات للعميل ${clientObj.name} من عهدة ${pName}${finTx.description ? ' — ' + finTx.description : ''}`
        : `دفعة العميل ${clientObj.name}${orderTag} محولة لحساب ${pName}${finTx.description ? ' — ' + finTx.description : ''}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id || '',
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      linkedAccountsTreasuryTxId: '',
      isAutoLinkedClientPayment: true,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });
  } else if (isAdminManager) {
    // v175: Client transfers / Vodafone Cash to Admin Manager (إسلام) go DIRECTLY to Admin Manager Custody ONLY!
    // Does NOT enter Accounts Manager Treasury until explicitly transferred/handed over.
    state.adminCustodyTransactions.unshift({
      id: uid('admcust'),
      date: dateStr,
      direction: isRefundOut ? 'out' : 'in',
      categoryKey: isRefundOut ? 'other' : 'custody_feed',
      categoryLabel: isRefundOut
        ? '🛡️ رد تأمين بالتات للعميل من عهدة المدير الإداري (إسلام)'
        : '📱 تحويل / فودافون كاش من عميل (عهدة المدير الإداري — إسلام)',
      receiptMethod: 'vodafone_cash',
      amount: amt,
      notes: isRefundOut
        ? `رد تأمين بالتات للعميل ${clientObj.name} من عهدة المدير الإداري (إسلام)${finTx.description ? ' — ' + finTx.description : ''}`
        : `دفعة العميل ${clientObj.name}${orderTag} محولة لفودافون كاش المدير الإداري (إسلام)${finTx.description ? ' — ' + finTx.description : ''}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id || '',
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      isAutoLinkedClientPayment: true,
      createdBy: currentUser?.name || 'المحاسب',
      createdById: currentUser?.id || '',
      createdAt: now,
      updatedAt: now
    });
  }
}

function removeLinkedAutoSyncTransactionsForFinTx(finTxId) {
  if (!finTxId || !state) return false;
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  let touchedTreas = false;
  let skippedLocked = false;
  let removedCount = 0;
  const touchedPartners = new Set();

  if (Array.isArray(state.accountsTreasuryTransactions)) {
    const beforeLen = state.accountsTreasuryTransactions.length;
    state.accountsTreasuryTransactions = state.accountsTreasuryTransactions.filter(t => {
      if (!(t && t.linkedFinancialTxId === finTxId)) return true;
      if (t.isSettled || t.isPartnerApproved) {
        skippedLocked = true;
        return true;
      }
      state.deletedIds.push(t.id);
      removedCount++;
      return false;
    });
    if (state.accountsTreasuryTransactions.length !== beforeLen) touchedTreas = true;
  }
  if (Array.isArray(state.partnerCustodyTransactions)) {
    state.partnerCustodyTransactions = state.partnerCustodyTransactions.filter(t => {
      if (!(t && t.linkedFinancialTxId === finTxId)) return true;
      if (t.isSettled || t.isPartnerApproved) {
        skippedLocked = true;
        return true;
      }
      state.deletedIds.push(t.id);
      removedCount++;
      if (t.partnerKey) touchedPartners.add(t.partnerKey);
      return false;
    });
  }
  if (Array.isArray(state.adminCustodyTransactions)) {
    state.adminCustodyTransactions = state.adminCustodyTransactions.filter(t => {
      if (!(t && t.linkedFinancialTxId === finTxId)) return true;
      if (t.isSettled || t.isPartnerApproved) {
        skippedLocked = true;
        return true;
      }
      state.deletedIds.push(t.id);
      removedCount++;
      return false;
    });
  }
  if (touchedTreas && typeof recalculateAccountsTreasurySettlementChain === 'function') {
    recalculateAccountsTreasurySettlementChain();
  }
  for (const pk of touchedPartners) {
    if (typeof recalculatePartnerCustodySettlementChain === 'function') recalculatePartnerCustodySettlementChain(pk);
  }
  // v338 CRITICAL FIX: Only allow edit-time re-sync when an actual unlocked auto-linked row existed and was replaced!
  // If removedCount === 0 (e.g. legacy/manual/partner-settled payment), NEVER inject a brand-new duplicate row into Treasury!
  return !skippedLocked && removedCount > 0;
}

// ============================================================================
// FORM HANDLERS: ACCOUNTS MANAGER TREASURY SETTLEMENT
// ============================================================================
function onTreasuryAnalysisKeyChanged() {
  const aKey = document.getElementById('at-analysis-key')?.value || 'expenses';
  const dir = document.getElementById('at-direction')?.value || 'out';
  const expBox = document.getElementById('at-exp-sub-box');
  const custBox = document.getElementById('at-custody-target-box');
  const bankBox = document.getElementById('at-bank-box');
  const fxBox = document.getElementById('at-fx-box');
  const loanBox = document.getElementById('at-loan-box');
  const partnerCurBox = document.getElementById('at-partner-cur-box');
  const clientLinkBox = document.getElementById('at-client-link-box');

  if (expBox) expBox.style.display = aKey === 'expenses' ? 'block' : 'none';
  if (custBox) custBox.style.display = aKey === 'custody' ? 'block' : 'none';
  if (bankBox) bankBox.style.display = aKey === 'bank' ? 'block' : 'none';
  const dirEl = document.getElementById('at-direction');
  if (dirEl && aKey === 'fx_buy') dirEl.value = 'out';
  if (dirEl && aKey === 'fx_sell') dirEl.value = 'in';
  const effectiveDir = dirEl ? dirEl.value : dir;
  if (fxBox) fxBox.style.display = (aKey === 'fx_vault' || aKey === 'fx_buy' || aKey === 'fx_sell') ? 'block' : 'none';
  if (loanBox) loanBox.style.display = aKey === 'worker_loans' ? 'block' : 'none';
  if (partnerCurBox) partnerCurBox.style.display = aKey === 'partners_current' ? 'block' : 'none';
  if (clientLinkBox) clientLinkBox.style.display = (aKey === 'clients' && effectiveDir === 'in') ? 'block' : 'none';

  const bankLbl = document.getElementById('at-bank-dir-hint');
  if (bankLbl) {
    bankLbl.textContent = dir === 'out'
      ? '🏦 إيداع بنكي من الخزينة إلى حساب البنك (يُنقص الخزينة ويزيد البنك)'
      : '🏦 سحب شيك / نقدية من البنك إلى الخزينة (يزيد الخزينة ويُنقص البنك)';
  }
}

function filterTreasuryClientLinkSelectLive(query) {
  const sel = document.getElementById('at-client-id');
  if (!sel) return;
  const q = String(query || '').trim();
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier')
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const matched = !q ? clients : clients.filter(c => {
    const extra = `${Array.isArray(c.aliases) ? c.aliases.join(' ') : ''} ${c.contactPerson || ''}`;
    if (typeof matchesClientSearchQuery === 'function') {
      return matchesClientSearchQuery(c.code, c.name, c.phone, c.city, extra, q);
    }
    return `${c.code || ''} ${c.name || ''} ${c.phone || ''} ${extra}`.toLowerCase().includes(q.toLowerCase());
  });
  const prev = sel.value;
  sel.innerHTML = `<option value="">-- اختر العميل لخصم الدفعة من مديونيته أوتوماتيكياً (${matched.length}) --</option>` +
    matched.map(c => `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}${c.phone ? ' — ' + c.phone : ''}</option>`).join('');
  if (matched.some(c => c.id === prev)) sel.value = prev;
  else if (q && matched.length > 0) sel.value = matched[0].id;
}

function recalcTreasuryFxEgpLive() {
  const fxAmt = Math.max(0, Number(document.getElementById('at-fx-amount')?.value || 0));
  const fxRate = Math.max(0, Number(document.getElementById('at-fx-rate')?.value || 0));
  const amtEl = document.getElementById('at-amount');
  if (amtEl && fxAmt > 0 && fxRate > 0) {
    amtEl.value = +(fxAmt * fxRate).toFixed(2);
  }
}

function closeSettlementSubModal() {
  const el = document.getElementById('settlement-sub-modal-overlay');
  if (el) el.remove();
}

function showSettlementSubModal(innerHtml, maxWidth = 680) {
  closeSettlementSubModal();
  const overlay = document.createElement('div');
  overlay.id = 'settlement-sub-modal-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10060';
  overlay.onclick = (ev) => {
    if (ev.target === overlay) closeSettlementSubModal();
  };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:${maxWidth}px;">
      ${innerHtml}
    </div>
  `;
  document.body.appendChild(overlay);
}

function getSuggestedNextSettlementPeriod(latestClosed) {
  let fromDate = todayStr();
  if (latestClosed && latestClosed.toDate && /^\d{4}-\d{2}-\d{2}$/.test(latestClosed.toDate)) {
    const dt = new Date(latestClosed.toDate + 'T00:00:00');
    if (!isNaN(dt.getTime())) {
      dt.setDate(dt.getDate() + 1);
      fromDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
  }
  const fDt = new Date(fromDate + 'T00:00:00');
  let toDate = fromDate;
  if (!isNaN(fDt.getTime())) {
    if (fDt.getDate() <= 15) {
      toDate = `${fDt.getFullYear()}-${String(fDt.getMonth() + 1).padStart(2, '0')}-15`;
    } else {
      const endOfMonth = new Date(fDt.getFullYear(), fDt.getMonth() + 1, 0);
      toDate = `${endOfMonth.getFullYear()}-${String(endOfMonth.getMonth() + 1).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`;
    }
  }
  return { fromDate, toDate };
}

function openStartNewTreasurySettlementModal() {
  if (!canEditAccountsTreasurySettlement(currentUser)) {
    alert('⛔ بدء تسوية خزينة جديدة متاح لمدير الحسابات والشركاء فقط.');
    return;
  }
  const m = computeAccountsTreasurySettlementMetrics('unsettled');
  const suggested = getSuggestedNextSettlementPeriod(m.latestClosed);
  const existingMeta = state?.factoryInfo?.activeOpenTreasurySettlementMeta || null;
  const fromDate = m.rows.length === 0 && existingMeta?.fromDate ? existingMeta.fromDate : suggested.fromDate;
  const toDate = m.rows.length === 0 && existingMeta?.toDate ? existingMeta.toDate : suggested.toDate;
  const nextTitle = `تسوية حركة الخزنة الفترة من ${fromDate} إلى ${toDate}`;
  const carryBal = m.rows.length > 0 ? m.closingBalance : m.openingBalance;

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2px solid #059669;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#047857;font-size:1.05rem;">➕ بدء تسوية خزينة جديدة — مدير الحسابات</div>
        <small style="color:var(--text-muted);font-weight:700;">تحديد عنوان وفترة التسوية الجديدة وترحيل الرصيد الختامي السابق تلقائياً</small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    <form onsubmit="submitStartNewTreasurySettlementForm(event)">
      <div style="background:rgba(5,150,105,0.08);border:1.5px solid #059669;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
        <div style="font-weight:900;color:#065f46;font-size:0.9rem;">
          🏁 الرصيد الافتتاحي المرحّل للتسوية الجديدة: <span style="font-size:1.08rem;">${fmtMoney(carryBal)}</span>
        </div>
        <small style="color:var(--text-muted);font-weight:700;">
          ${m.latestClosed ? `آخر تسوية مقفلة: ${m.latestClosed.code} (${m.latestClosed.title}) — الرصيد الختامي: ${fmtMoney(m.latestClosed.closingBalance)}` : 'لا توجد تسويات مقفلة سابقة — يبدأ برصيد أول المدة الافتتاحي.'}
        </small>
      </div>

      ${m.rows.length > 0 ? `
        <div style="background:rgba(217,119,6,0.1);border:1.5px solid #d97706;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-weight:800;color:#92400e;margin:0;">
            <input id="new-at-close-existing" type="checkbox" checked style="margin-top:3px;transform:scale(1.2);" />
            <span>
              🔒 تقفيل التسوية الجارية الحالية أولاً (${m.rows.length} حركة مفتوحة — رصيد ختامي ${fmtMoney(m.closingBalance)}) وحفظها في الأرشيف قبل فتح التسوية الجديدة
            </span>
          </label>
        </div>
      ` : ''}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📅 من تاريخ *</label>
          <input id="new-at-from" type="date" class="form-control" value="${fromDate}" required onchange="const f=this.value;const t=document.getElementById('new-at-to')?.value||f;const el=document.getElementById('new-at-title');if(el)el.value='تسوية حركة الخزنة الفترة من '+f+' إلى '+t;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📅 إلى تاريخ *</label>
          <input id="new-at-to" type="date" class="form-control" value="${toDate}" required onchange="const t=this.value;const f=document.getElementById('new-at-from')?.value||t;const el=document.getElementById('new-at-title');if(el)el.value='تسوية حركة الخزنة الفترة من '+f+' إلى '+t;" />
        </div>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label style="font-weight:800;">📝 عنوان التسوية الجديدة *</label>
        <input id="new-at-title" type="text" class="form-control" value="${nextTitle}" required style="font-weight:800;" />
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeSettlementSubModal()">إلغاء</button>
        <button type="submit" class="btn btn-success" style="font-weight:900;">✅ بدء التسوية الجديدة والانتقال للإدخال</button>
      </div>
    </form>
  `, 620);
}

function submitStartNewTreasurySettlementForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditAccountsTreasurySettlement(currentUser)) return;

  const fromDate = document.getElementById('new-at-from')?.value || todayStr();
  const toDate = document.getElementById('new-at-to')?.value || fromDate;
  const title = (document.getElementById('new-at-title')?.value || '').trim() || `تسوية حركة الخزنة الفترة من ${fromDate} إلى ${toDate}`;
  const closeExisting = Boolean(document.getElementById('new-at-close-existing')?.checked);
  const now = getMonotonicIso();

  let closedCodeMsg = '';
  const openM = computeAccountsTreasurySettlementMetrics('unsettled');
  if (closeExisting && openM.rows.length > 0) {
    const prevMeta = state?.factoryInfo?.activeOpenTreasurySettlementMeta || null;
    const prevFrom = prevMeta?.fromDate || openM.rows[0].date || todayStr();
    const prevTo = prevMeta?.toDate || openM.rows[openM.rows.length - 1].date || todayStr();
    const prevTitle = prevMeta?.title || `تسوية حركة الخزنة الفترة من ${prevFrom} إلى ${prevTo}`;
    const nextNum = (state.accountsTreasurySettlements || []).length + 1;
    const setId = uid('atset');
    const setCode = `AT-SET-${String(nextNum).padStart(3, '0')}`;

    state.accountsTreasurySettlements = state.accountsTreasurySettlements || [];
    state.accountsTreasurySettlements.push({
      id: setId,
      code: setCode,
      title: prevTitle,
      fromDate: prevFrom,
      toDate: prevTo,
      openingBalance: openM.openingBalance,
      totalReceipts: openM.totalReceipts,
      totalDisbursements: openM.totalDisbursements,
      closingBalance: openM.closingBalance,
      txCount: openM.rows.length,
      closedAt: now,
      closedBy: currentUser?.name || 'مدير الحسابات',
      isPartnerApproved: false,
      isUnlockedForEdit: false,
      approvedBy: '',
      approvedAt: '',
      updatedAt: now
    });

    const openIds = new Set(openM.rows.map(r => r.id));
    for (const tx of (state.accountsTreasuryTransactions || [])) {
      if (tx && openIds.has(tx.id)) {
        tx.settlementId = setId;
        tx.settlementCode = setCode;
        tx.isSettled = true;
        tx.updatedAt = now;
      }
    }
    closedCodeMsg = ` (بعد تقفيل ${setCode})`;
  }

  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.activeOpenTreasurySettlementMeta = {
    title,
    fromDate,
    toDate,
    startedBy: currentUser?.name || 'مدير الحسابات',
    startedAt: now
  };

  closeSettlementSubModal();
  _acctTreasurySettlementFilter = 'unsettled';
  saveState(`➕ بدء تسوية خزينة جديدة لمدير الحسابات: ${title}${closedCodeMsg}`);
  showToast(`✅ تم بدء التسوية الجديدة (${title}) — جاهزة لتسجيل الحركات`, 'success');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
  setTimeout(() => {
    const dateInput = document.getElementById('at-date');
    if (dateInput && fromDate) dateInput.value = fromDate;
    const amtInput = document.getElementById('at-amount');
    if (amtInput) {
      amtInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      amtInput.focus();
    }
  }, 80);
}

function submitAccountsTreasuryTxForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditAccountsTreasurySettlement(currentUser)) return;

  const targetSettlementId = (document.getElementById('at-target-settlement-id')?.value || '').trim();
  const targetSettlement = targetSettlementId
    ? (state?.accountsTreasurySettlements || []).find(s => s && s.id === targetSettlementId)
    : null;
  if (targetSettlement && (targetSettlement.isPartnerApproved || !targetSettlement.isUnlockedForEdit)) {
    if (!canApproveSettlementAsPartner(currentUser)) {
      alert('⛔ هذه التسوية معتمدة أو مقفلة — لا يمكن الإضافة فيها قبل فك الاعتماد من أحد الشريكين.');
      return;
    }
  }

  const date = document.getElementById('at-date')?.value || todayStr();
  const direction = document.getElementById('at-direction')?.value === 'in' ? 'in' : 'out';
  const amount = +Math.max(0, Number(document.getElementById('at-amount')?.value || 0)).toFixed(2);
  const voucherNo = (document.getElementById('at-voucher-no')?.value || 'بدون').trim() || 'بدون';
  const analysisKey = document.getElementById('at-analysis-key')?.value || 'expenses';
  const description = (document.getElementById('at-description')?.value || '').trim();
  if (amount <= 0 || !description) {
    alert('⚠️ يرجى إدخال المبلغ والبيان بشكل صحيح.');
    return;
  }

  const analysisMeta = getTreasuryAnalysisMeta(analysisKey);
  const expenseSubCategoryKey = analysisKey === 'expenses'
    ? (document.getElementById('at-exp-subcat')?.value || 'general_admin_exp')
    : '';
  const custodyTarget = analysisKey === 'custody' ? (document.getElementById('at-custody-target')?.value || 'admin_manager') : '';
  const partnerCurKey = analysisKey === 'partners_current' ? (document.getElementById('at-partner-cur-key')?.value || 'abdelmonem') : '';
  const partnerKey = custodyTarget || partnerCurKey || '';
  let bankAccountId = '';
  let bankName = '';
  let bankAccountNumber = '';
  let bankCurrency = 'EGP';
  let bankFxAmount = 0;
  let bankFxRate = 0;
  let checkNumber = '';
  if (analysisKey === 'bank') {
    const selAccId = (document.getElementById('at-bank-account-id')?.value || '').trim();
    const accObj = (selAccId && selAccId !== '__manual__') ? getCompanyBankAccountById(selAccId) : null;
    const hasRegisteredBanks = getCompanyBankAccountsList().length > 0;
    if (hasRegisteredBanks && !accObj && selAccId !== '__manual__') {
      alert('⚠️ يرجى اختيار حساب البنك المسحوب منه / المودع به من القائمة أولاً حتى يُسجّل بدقة في كشف البنوك.');
      return;
    }
    bankAccountId = accObj ? accObj.id : '';
    bankName = accObj ? accObj.bankName : ((document.getElementById('at-bank-name')?.value || '').trim());
    if (!bankName) {
      alert('⚠️ يرجى تحديد اسم البنك.');
      return;
    }
    bankAccountNumber = accObj ? accObj.accountNumber : '';
    bankCurrency = accObj ? String(accObj.currency || 'EGP').toUpperCase() : 'EGP';
    if (bankCurrency !== 'EGP') {
      bankFxAmount = +Math.max(0, Number(document.getElementById('at-bank-fx-amount')?.value || 0)).toFixed(2);
      bankFxRate = +Math.max(0, Number(document.getElementById('at-bank-fx-rate')?.value || 0)).toFixed(4);
      if (bankFxAmount <= 0) {
        alert(`⚠️ الحساب البنكي المختار بعملة (${bankCurrency}) — يرجى إدخال المبلغ الفعلي بعملة ${bankCurrency} ليُقيد في البنك بعملته الصحيحة.`);
        return;
      }
      if (bankFxRate <= 0 && amount > 0) bankFxRate = +(amount / bankFxAmount).toFixed(4);
    }
    checkNumber = (document.getElementById('at-check-no')?.value || '').trim();
    if (direction === 'in' && !checkNumber) {
      alert('⚠️ عند سحب شيك من البنك للخزينة، يرجى كتابة رقم الشيك في خانة (🔢 رقم الشيك / الإيصال) للتوثيق الدقيق في كشف البنوك.');
      return;
    }
  }
  const isFxKey = analysisKey === 'fx_vault' || analysisKey === 'fx_buy' || analysisKey === 'fx_sell';
  const fxCurrency = isFxKey ? (document.getElementById('at-fx-curr')?.value || 'EUR') : '';
  const fxAmount = isFxKey ? +Math.max(0, Number(document.getElementById('at-fx-amount')?.value || 0)).toFixed(2) : 0;
  const fxRate = isFxKey ? +Math.max(0, Number(document.getElementById('at-fx-rate')?.value || 0)).toFixed(2) : 0;
  const workerName = analysisKey === 'worker_loans' ? (document.getElementById('at-loan-worker')?.value || '').trim() : '';
  const loanMonths = analysisKey === 'worker_loans' ? Math.max(1, Math.round(Number(document.getElementById('at-loan-months')?.value || 3))) : 0;

  const now = getMonotonicIso();
  const txId = uid('attx');
  let linkedAdminCustodyTxId = '';
  let linkedPartnerCustodyTxId = '';
  let linkedClientTxId = '';
  let linkedClientId = '';
  let linkedClientName = '';

  // Auto-link 4 (v266): Client payment received directly in Accounts Treasury -> auto-deduct from Client Account!
  if (analysisKey === 'clients' && direction === 'in') {
    const chosenClientId = (document.getElementById('at-client-id')?.value || '').trim();
    const chosenClient = chosenClientId ? (state.partners || []).find(p => p && p.id === chosenClientId) : null;
    if (!chosenClient) {
      const okUnlinked = confirm('⚠️ تنبيه محاسبي هام:\n\nأنت تسجل «استلام دفعة عملاء» في خزينة مدير الحسابات بدون اختيار اسم العميل.\nإذا لم تختر العميل، لن يُخصم المبلغ من كشف حساب العميل!\n\nاضغط «إلغاء» لاختيار اسم العميل أولاً، أو «موافق» للمتابعة كقيد خزينة فقط.');
      if (!okUnlinked) return;
    } else {
      linkedClientId = chosenClient.id;
      linkedClientName = chosenClient.name;
      linkedClientTxId = uid('fin');
      state.financialTransactions = state.financialTransactions || [];
      state.financialTransactions.unshift({
        id: linkedClientTxId,
        accountType: 'veneer',
        type: 'client_payment',
        typeLabel: 'سند تحصيل دفعة من عميل',
        date,
        partnerId: chosenClient.id,
        partnerName: chosenClient.name,
        totalAmount: amount,
        paidAmount: amount,
        remainingAmount: 0,
        paymentMethod: 'نقدي / تحويل — خزينة الحسابات',
        voucherNo: (voucherNo && voucherNo !== 'بدون' && voucherNo !== '0') ? voucherNo : `RCV-AT-${String(Date.now()).slice(-5)}`,
        description: `${description} (مربوط أوتوماتيكياً بقيد خزينة مدير الحسابات)`,
        linkedTreasuryTxId: txId,
        createdBy: currentUser?.name || 'مدير الحسابات',
        approvedBy: currentUser?.name || 'مدير الحسابات',
        createdAt: now,
        updatedAt: now
      });
      if (typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
        recalculateClientAccountChainFromOpeningBalance(chosenClient.id, false);
      }
    }
  }

  // Auto-link 1: Disbursement of custody from Accounts Manager -> Admin Manager (adds custody feed directly into Admin Manager ledger!)
  if (analysisKey === 'custody' && direction === 'out' && custodyTarget === 'admin_manager') {
    linkedAdminCustodyTxId = uid('admcust');
    state.adminCustodyTransactions = state.adminCustodyTransactions || [];
    state.adminCustodyTransactions.unshift({
      id: linkedAdminCustodyTxId,
      date,
      direction: 'in',
      categoryKey: 'custody_feed',
      categoryLabel: '💵 تغذية عهدة من مدير الحسابات',
      amount,
      notes: `${description}${voucherNo && voucherNo !== 'بدون' ? ' (مستند ' + voucherNo + ')' : ''}`,
      linkedAccountsTreasuryTxId: txId,
      createdBy: currentUser?.name || 'مدير الحسابات',
      createdAt: now,
      updatedAt: now
    });
  }

  // Auto-link 1b (v269): Manual receipt in Accounts Treasury from Admin Manager custody -> auto-deduct from Admin Custody as received return!
  if (analysisKey === 'custody' && direction === 'in' && custodyTarget === 'admin_manager') {
    const pendingMatch = (state.adminCustodyTransactions || []).find(
      t => t && (t.categoryKey === 'return_to_company_treasury' || t.isTreasuryTransfer) &&
        t.treasuryTransferStatus !== 'received' && !t.linkedAccountsTreasuryTxId &&
        Math.abs(Number(t.amount || 0) - amount) < 0.01
    );
    if (pendingMatch) {
      linkedAdminCustodyTxId = pendingMatch.id;
      pendingMatch.treasuryTransferStatus = 'received';
      pendingMatch.linkedAccountsTreasuryTxId = txId;
      pendingMatch.treasuryReceivedBy = currentUser?.name || 'مدير الحسابات';
      pendingMatch.treasuryReceivedAt = now;
      pendingMatch.treasuryReceivedDate = date;
      pendingMatch.updatedAt = now;
    } else {
      linkedAdminCustodyTxId = uid('admcust');
      state.adminCustodyTransactions = state.adminCustodyTransactions || [];
      state.adminCustodyTransactions.unshift({
        id: linkedAdminCustodyTxId,
        date,
        direction: 'out',
        categoryKey: 'return_to_company_treasury',
        categoryLabel: '🏦↩️ رد / توريد عهدة إلى خزينة الشركة (عهدة مدير الحسابات)',
        isTreasuryTransfer: true,
        treasuryTransferStatus: 'received',
        linkedAccountsTreasuryTxId: txId,
        treasuryReceivedBy: currentUser?.name || 'مدير الحسابات',
        treasuryReceivedAt: now,
        treasuryReceivedDate: date,
        amount,
        notes: `${description}${voucherNo && voucherNo !== 'بدون' ? ' (مستند ' + voucherNo + ')' : ''}`,
        createdBy: currentUser?.name || 'مدير الحسابات',
        createdAt: now,
        updatedAt: now
      });
    }
  }

  // Auto-link 2: Custody disbursed to OR returned from Partner (م. عبدالمنعم / م. محمد وهدان)
  if (analysisKey === 'custody' && (custodyTarget === 'abdelmonem' || custodyTarget === 'wahdan')) {
    const pProf = getPartnerProfileByKey(custodyTarget);
    linkedPartnerCustodyTxId = uid('pcust');
    state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
    state.partnerCustodyTransactions.push({
      id: linkedPartnerCustodyTxId,
      partnerKey: pProf.key,
      partnerName: pProf.name,
      date,
      direction: direction === 'out' ? 'in' : 'out', // Out of cash vault -> IN to partner custody; IN to cash vault -> OUT (returned) from partner custody
      txType: direction === 'out' ? 'treasury_advance_in' : 'to_accounts_manager',
      txTypeLabel: direction === 'out' ? '💵 صرف عهدة من خزينة مدير الحسابات' : '🏦 رد / تحويل عهدة إلى خزينة مدير الحسابات',
      amount,
      voucherNo,
      description,
      linkedAccountsTreasuryTxId: txId,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'مدير الحسابات',
      createdAt: now,
      updatedAt: now
    });
  }

  // Auto-link 3: Bank Deposit or Withdrawal updates treasuryBalances.bankAccount (EGP accounts only)
  if (analysisKey === 'bank' && bankCurrency === 'EGP') {
    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    if (direction === 'out') {
      state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + amount).toFixed(2);
    } else {
      state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - amount).toFixed(2);
    }
  }

  state.accountsTreasuryTransactions = state.accountsTreasuryTransactions || [];
  state.accountsTreasuryTransactions.push({
    id: txId,
    date,
    direction,
    amount,
    voucherNo,
    analysisKey,
    analysisLabel: analysisMeta.label,
    expenseSubCategoryKey,
    partnerKey,
    partnerName: (partnerKey === 'abdelmonem' || partnerKey === 'wahdan') ? getPartnerProfileByKey(partnerKey).name : '',
    bankAccountId,
    bankName,
    bankAccountNumber,
    bankCurrency,
    bankFxAmount,
    bankFxRate,
    checkNumber,
    fxCurrency,
    fxAmount,
    fxRate,
    workerName,
    loanMonths,
    description,
    linkedAdminCustodyTxId,
    linkedPartnerCustodyTxId,
    linkedClientTxId,
    linkedClientId,
    linkedClientName,
    settlementId: targetSettlement ? targetSettlement.id : '',
    settlementCode: targetSettlement ? targetSettlement.code : '',
    isSettled: Boolean(targetSettlement),
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'مدير الحسابات',
    createdAt: now,
    updatedAt: now
  });

  if (targetSettlement) {
    recalculateAccountsTreasurySettlementChain();
    _acctTreasurySettlementFilter = targetSettlement.id;
  } else {
    _acctTreasurySettlementFilter = 'unsettled';
  }

  saveState(`🏦📒 تسجيل ${direction === 'in' ? 'استلام' : 'صرف'} في ${targetSettlement ? `التسوية (${targetSettlement.code})` : 'تسوية خزينة مدير الحسابات الجارية'} بمبلغ ${fmtMoney(amount)} (${analysisMeta.label} — مستند ${voucherNo}): ${description}`);
  if (analysisKey === 'partners_current' && direction === 'out' && typeof notifyPartnerSalaryParityAfterTxSave === 'function') {
    notifyPartnerSalaryParityAfterTxSave();
  }
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

async function closeAccountsTreasurySettlementNow() {
  if (!canEditAccountsTreasurySettlement(currentUser)) return;
  if (window._isClosingTreasurySettlement) return;
  window._isClosingTreasurySettlement = true;
  try {
    if (typeof syncLatestSettlementsFromCloudBeforeClose === 'function') {
      await syncLatestSettlementsFromCloudBeforeClose();
    }
    const m = computeAccountsTreasurySettlementMetrics('unsettled');
    if (m.rows.length === 0) {
      alert('ℹ️ لا توجد حركات مفتوحة لتقفيلها (قد تكون التسوية قد قُفلت بالفعل من جهاز آخر — تم تحديث الشاشة).');
      openAccountsManagerBreakEvenWindowModal('treasury_settlement');
      return;
    }
  const activeMeta = state?.factoryInfo?.activeOpenTreasurySettlementMeta || null;
  const fromDate = activeMeta?.fromDate || m.rows[0].date || todayStr();
  const toDate = activeMeta?.toDate || m.rows[m.rows.length - 1].date || todayStr();
  const titleDefault = activeMeta?.title || `تسوية حركة الخزنة الفترة من ${fromDate} إلى ${toDate}`;
  const customTitle = prompt('📝 أدخل عنوان التسوية المقفلة:', titleDefault);
  if (customTitle === null) return;

  const now = getMonotonicIso();
  const nextNum = (state.accountsTreasurySettlements || []).length + 1;
  const setId = uid('atset');
  const setCode = `AT-SET-${String(nextNum).padStart(3, '0')}`;

  state.accountsTreasurySettlements = state.accountsTreasurySettlements || [];
  state.accountsTreasurySettlements.push({
    id: setId,
    code: setCode,
    title: customTitle.trim() || titleDefault,
    fromDate,
    toDate,
    openingBalance: m.openingBalance,
    totalReceipts: m.totalReceipts,
    totalDisbursements: m.totalDisbursements,
    closingBalance: m.closingBalance,
    txCount: m.rows.length,
    closedAt: now,
    closedBy: currentUser?.name || 'مدير الحسابات',
    isPartnerApproved: false,
    isUnlockedForEdit: false,
    approvedBy: '',
    approvedAt: '',
    updatedAt: now
  });

  const openIds = new Set(m.rows.map(r => r.id));
  for (const tx of (state.accountsTreasuryTransactions || [])) {
    if (!tx) continue;
    if (openIds.has(tx.id)) {
      tx.settlementId = setId;
      tx.settlementCode = setCode;
      tx.isSettled = true;
      tx.deferredToNextSettlement = false;
      tx.updatedAt = now;
    } else if (!tx.settlementId && !tx.isSettled && tx.deferredToNextSettlement === true) {
      // Promote staged entries automatically into the brand-new open settlement!
      tx.deferredToNextSettlement = false;
      tx.updatedAt = now;
    }
  }
  if (state.factoryInfo && state.factoryInfo.activeOpenTreasurySettlementMeta) {
    state.factoryInfo.activeOpenTreasurySettlementMeta = null;
  }

  await saveState(`🔒 تقفيل تسوية خزينة مدير الحسابات (${setCode}: ${customTitle.trim() || titleDefault}) — الرصيد المرحّل للتسوية الجديدة: ${fmtMoney(m.closingBalance)}`);
  showToast(`✅ تم تقفيل التسوية (${setCode}) وترحيل الرصيد ${fmtMoney(m.closingBalance)} للتسوية الجديدة — بانتظار اعتماد أحد الشريكين`, 'success');
  _acctTreasurySettlementFilter = setId;
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
  } finally {
    window._isClosingTreasurySettlement = false;
  }
}

function approveAccountsTreasurySettlementByPartner(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ اعتماد التسويات نهائياً متاح لأحد الشريكين (م. عبدالمنعم أو م. محمد وهدان) فقط.');
    return;
  }
  const st = (state?.accountsTreasurySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  if (!confirm(`👑 هل تريد اعتماد التسوية (${st.code} — ${st.title}) نهائياً؟\n\nبعد الاعتماد لن يستطيع المحاسب أو مدير الحسابات التعديل أو الحذف فيها نهائياً.`)) return;

  const now = getMonotonicIso();
  st.isPartnerApproved = true;
  st.isRejectedForFix = false;
  st.isUnlockedForEdit = false;
  st.rejectionNote = '';
  st.approvedBy = currentUser?.name || 'الشركاء';
  st.approvedAt = now;
  st.updatedAt = now;

  for (const tx of (state.accountsTreasuryTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = true;
      tx.updatedAt = now;
    }
  }

  saveState(`👑✅ اعتماد تسوية خزينة مدير الحسابات (${st.code}) نهائياً بواسطة ${currentUser?.name}`);
  showToast(`✅ تم اعتماد التسوية (${st.code}) نهائياً وقفل التعديل عليها`, 'success');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function rejectAccountsTreasurySettlementByPartner(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ عدم اعتماد التسويات متاح لأحد الشريكين (م. عبدالمنعم أو م. محمد وهدان) فقط.');
    return;
  }
  const st = (state?.accountsTreasurySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const note = prompt(
    `❌ عدم اعتماد تسوية خزينة مدير الحسابات (${st.code} — ${st.title}) وإرجاعها للمستخدم لتصحيح الأخطاء:\n\nاكتب سبب عدم الاعتماد / الأخطاء المطلوب تصحيحها:`,
    st.rejectionNote || ''
  );
  if (note === null) return;
  const cleanNote = note.trim() || 'يوجد أخطاء بالتسوية — يرجى المراجعة والتصحيح ثم إعادة الإرسال للاعتماد';

  const now = getMonotonicIso();
  st.isPartnerApproved = false;
  st.isRejectedForFix = true;
  st.isUnlockedForEdit = true;
  st.rejectionNote = cleanNote;
  st.rejectedBy = currentUser?.name || 'الشركاء';
  st.rejectedAt = now;
  st.unlockedBy = currentUser?.name || 'الشركاء';
  st.unlockedAt = now;
  st.approvedBy = '';
  st.approvedAt = '';
  st.updatedAt = now;

  for (const tx of (state.accountsTreasuryTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = false;
      tx.updatedAt = now;
    }
  }

  saveState(`❌ عدم اعتماد تسوية خزينة مدير الحسابات (${st.code}) بواسطة ${st.rejectedBy} وإرجاعها للتصحيح — السبب: ${cleanNote}`);
  showToast(`❌ تم عدم اعتماد (${st.code}) وفتحها للمستخدم لتصحيح الأخطاء`, 'warning');
  _acctTreasurySettlementFilter = st.id;
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function resubmitAccountsTreasurySettlementForApproval(settlementId) {
  if (!canEditAccountsTreasurySettlement(currentUser) && !canApproveSettlementAsPartner(currentUser)) return;
  const st = (state?.accountsTreasurySettlements || []).find(s => s && s.id === settlementId);
  if (!st || st.isPartnerApproved) return;
  if (!confirm(`🔄 إعادة إرسال تسوية الخزينة (${st.code}) لاعتماد أحد الشريكين بعد التصحيح؟`)) return;

  const now = getMonotonicIso();
  st.isRejectedForFix = false;
  st.isUnlockedForEdit = false;
  st.resubmittedBy = currentUser?.name || 'مدير الحسابات';
  st.resubmittedAt = now;
  st.updatedAt = now;
  recalculateAccountsTreasurySettlementChain();

  saveState(`🔄 إعادة إرسال تسوية خزينة مدير الحسابات (${st.code}) لاعتماد الشركاء بعد التصحيح بواسطة ${st.resubmittedBy}`);
  showToast(`✅ تم إرسال التسوية (${st.code}) مجدداً في إشعارات الشركاء للاعتماد`, 'success');
  _acctTreasurySettlementFilter = st.id;
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function openReopenTreasurySettlementModal(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ صلاحية فك الاعتماد وإعادة فتح التسويات القديمة متاحة للشركاء (م. عبدالمنعم و م. محمد وهدان) فقط.');
    return;
  }
  const m = computeAccountsTreasurySettlementMetrics(settlementId);
  const st = m.selectedSettlement;
  if (!st) return;
  const isLatestClosed = Boolean(m.latestClosed && m.latestClosed.id === st.id);
  const canUncloseCompletely = isLatestClosed && m.openTxsCount === 0;

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2px solid #d97706;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#b45309;font-size:1.05rem;">👑🔓 فك الاعتماد وإعادة فتح التسوية (${st.code})</div>
        <small style="color:var(--text-muted);font-weight:700;">${st.title} — (${st.txCount || 0} حركة | الختامي: ${fmtMoney(st.closingBalance)})</small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="background:rgba(217,119,6,0.08);border:1.5px solid #d97706;border-radius:10px;padding:12px;">
        <div style="font-weight:900;color:#92400e;margin-bottom:4px;">🔓 الخيار 1: فك الاعتماد وفتح التسوية للتعديل في مكانها (متاح لأي تسوية قديمة)</div>
        <small style="color:var(--text-muted);display:block;margin-bottom:10px;font-weight:700;">
          يُلغي قفل الاعتماد مؤقتاً ويُتيح إضافة أو حذف بنود داخل هذه التسوية، مع إعادة حساب الأرصدة المرحّلة لكل التسويات التالية أوتوماتيكياً، ثم يمكنك إعادة اعتمادها وقفلها.
        </small>
        <button type="button" class="btn btn-warning" style="background:#d97706;color:#fff;font-weight:900;" onclick="executeReopenTreasurySettlement('${st.id}', 'unlock_in_place')">
          🔓 فك الاعتماد وفتح (${st.code}) للتعديل الآن
        </button>
      </div>

      <div style="background:${canUncloseCompletely ? 'rgba(2,132,199,0.08)' : 'rgba(148,163,184,0.12)'};border:1.5px solid ${canUncloseCompletely ? '#0284c7' : '#cbd5e1'};border-radius:10px;padding:12px;">
        <div style="font-weight:900;color:${canUncloseCompletely ? '#0369a1' : '#64748b'};margin-bottom:4px;">↩️ الخيار 2: إلغاء التقفيل تماماً وإرجاعها كـ "تسوية جارية مفتوحة"</div>
        <small style="color:var(--text-muted);display:block;margin-bottom:10px;font-weight:700;">
          ${canUncloseCompletely
            ? 'لأنها آخر تسوية مقفلة ولا توجد حركات مفتوحة بعدها، يمكنك إرجاع كل حركاتها للتسوية الجارية المفتوحة وكأنها لم تُقفل بعد.'
            : 'متاح فقط لآخر تسوية مقفلة عندما لا توجد حركات مفتوحة بعدها (استخدم الخيار 1 للتعديل في مكانها مع الحفاظ على ترتيب التسويات).'}
        </small>
        <button type="button" class="btn btn-primary" ${canUncloseCompletely ? '' : 'disabled'} style="font-weight:900;" onclick="executeReopenTreasurySettlement('${st.id}', 'unclose_to_open')">
          ↩️ إلغاء التقفيل وإرجاع (${st.code}) للتسوية الجارية
        </button>
      </div>
    </div>
  `, 620);
}

function executeReopenTreasurySettlement(settlementId, mode = 'unlock_in_place') {
  if (!canApproveSettlementAsPartner(currentUser)) return;
  const st = (state?.accountsTreasurySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const now = getMonotonicIso();

  if (mode === 'unclose_to_open') {
    for (const tx of (state.accountsTreasuryTransactions || [])) {
      if (tx && tx.settlementId === st.id) {
        tx.settlementId = '';
        tx.settlementCode = '';
        tx.isSettled = false;
        tx.isPartnerApproved = false;
        tx.updatedAt = now;
      }
    }
    state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
    state.deletedIds.push(st.id);
    state.accountsTreasurySettlements = (state.accountsTreasurySettlements || []).filter(s => s && s.id !== st.id);
    state.factoryInfo = state.factoryInfo || {};
    state.factoryInfo.activeOpenTreasurySettlementMeta = {
      title: st.title,
      fromDate: st.fromDate,
      toDate: st.toDate,
      startedBy: currentUser?.name || 'الشركاء',
      startedAt: now
    };
    recalculateAccountsTreasurySettlementChain();
    closeSettlementSubModal();
    _acctTreasurySettlementFilter = 'unsettled';
    saveState(`👑↩️ إلغاء تقفيل تسوية خزينة مدير الحسابات (${st.code}) وإرجاعها كـ تسوية جارية مفتوحة بواسطة ${currentUser?.name}`);
    showToast(`✅ تم إرجاع التسوية (${st.code}) بالكامل كـ تسوية جارية مفتوحة`, 'success');
    openAccountsManagerBreakEvenWindowModal('treasury_settlement');
    return;
  }

  // Default mode: unlock_in_place
  st.isPartnerApproved = false;
  st.isUnlockedForEdit = true;
  st.unlockedBy = currentUser?.name || 'الشركاء';
  st.unlockedAt = now;
  st.updatedAt = now;

  for (const tx of (state.accountsTreasuryTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = false;
      tx.updatedAt = now;
    }
  }

  closeSettlementSubModal();
  _acctTreasurySettlementFilter = st.id;
  saveState(`👑🔓 فك اعتماد وفتح تسوية خزينة مدير الحسابات (${st.code}) للتعديل بواسطة ${currentUser?.name}`);
  showToast(`🔓 تم فك اعتماد التسوية (${st.code}) — يمكنك التعديل فيها ثم إعادة اعتمادها`, 'warning');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function openDeleteTreasurySettlementConfirmModal(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ صلاحية حذف التسويات متاحة للشركاء (م. عبدالمنعم و م. محمد وهدان) فقط.');
    return;
  }
  const st = (state?.accountsTreasurySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const typed = prompt(
    `⚠️ تحذير حذف تسوية (${st.code} — ${st.title}):\n` +
    `• عدد الحركات: ${st.txCount || 0} حركة\n` +
    `• إجمالي الاستلام: ${fmtMoney(st.totalReceipts)} | إجمالي الصرف: ${fmtMoney(st.totalDisbursements)}\n` +
    `• الرصيد الختامي: ${fmtMoney(st.closingBalance)}\n\n` +
    `♻️ ملاحظة: ستُحفظ نسخة كاملة في "سلة استرجاع التسويات المحذوفة" للشركاء لإمكانية استرجاعها لاحقاً.\n` +
    `لمنع الحذف بالخطأ: اكتب كلمة  حذف  بالضبط للتأكيد النهائي:`
  );
  if (typed === null) return;
  if (typed.trim() !== 'حذف') {
    alert('❌ تم إلغاء الحذف — لم يتم كتابة كلمة "حذف" بشكل صحيح (حماية من الحذف بالخطأ).');
    return;
  }

  const now = getMonotonicIso();
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(st.id);

  // Collect all transactions inside this settlement & archive full bundle before deleting
  const removedTxs = [];
  const removedTxIds = new Set();
  state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(tx => {
    if (tx && tx.settlementId === st.id) {
      removedTxIds.add(tx.id);
      removedTxs.push(JSON.parse(JSON.stringify(tx)));
      state.deletedIds.push(tx.id);
      return false;
    }
    return true;
  });

  // Also collect & archive any historical partner custody rows linked to this settlement
  const removedPartnerCustodyTxs = [];
  state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(pc => {
    if (pc && (pc.fromHistoricalSeedId === st.id || removedTxIds.has(pc.linkedAccountsTreasuryTxId))) {
      removedPartnerCustodyTxs.push(JSON.parse(JSON.stringify(pc)));
      state.deletedIds.push(pc.id);
      return false;
    }
    return true;
  });

  // Save full recoverable bundle into Deleted Settlements Trash Archive (Partners only)
  state.deletedSettlementsArchive = Array.isArray(state.deletedSettlementsArchive) ? state.deletedSettlementsArchive : [];
  state.deletedSettlementsArchive.unshift({
    id: uid('delset'),
    archiveType: 'accounts_treasury',
    settlement: JSON.parse(JSON.stringify(st)),
    transactions: removedTxs,
    linkedPartnerCustodyTransactions: removedPartnerCustodyTxs,
    deletedAt: now,
    deletedBy: currentUser?.name || 'الشركاء',
    updatedAt: now
  });

  state.accountsTreasurySettlements = (state.accountsTreasurySettlements || []).filter(s => s && s.id !== st.id);
  recalculateAccountsTreasurySettlementChain();
  recalculatePartnerCustodySettlementChain('abdelmonem');
  recalculatePartnerCustodySettlementChain('wahdan');

  _acctTreasurySettlementFilter = 'unsettled';
  saveState(`👑🗑️ حذف تسوية خزينة مدير الحسابات (${st.code} — ${st.title}) ونقل نسخة لسلة الاسترجاع بواسطة ${currentUser?.name}`);
  showToast(`🗑️ تم حذف التسوية (${st.code}) وحفظ نسخة في ♻️ سلة استرجاع التسويات المحذوفة`, 'warning');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function deleteAccountsTreasuryTx(txId) {
  const tx = (state?.accountsTreasuryTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.accountsTreasurySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);
  const isUnlockedClosed = Boolean(stObj && stObj.isUnlockedForEdit && !stObj.isPartnerApproved);

  if (isApprovedLocked && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية معتمدة نهائياً من أحد الشريكين — لا يمكن للمحاسب أو مدير الحسابات حذف أو تعديل أي بند فيها.');
    return;
  }
  if (stObj && !isUnlockedClosed && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية مقفلة — يجب فك اعتمادها من أحد الشريكين أولاً قبل التعديل فيها.');
    return;
  }
  if (!canEditAccountsTreasurySettlement(currentUser)) return;

  if (isApprovedLocked) {
    const typed = prompt(`👑 هذا البند داخل تسوية معتمدة (${tx.settlementCode || ''}):\n"${tx.description}" (${fmtMoney(tx.amount)})\n\nلمنع الحذف بالخطأ اكتب كلمة  حذف  للتأكيد:`);
    if (typed === null || typed.trim() !== 'حذف') return;
  } else {
    if (!confirm(`🗑️ هل تريد حذف هذه الحركة:\n"${tx.description}" بمبلغ ${fmtMoney(tx.amount)}؟`)) return;
  }

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(tx.id);
  state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(t => t && t.id !== tx.id);

  if (tx.linkedAdminCustodyTxId) {
    const linkedAdm = (state.adminCustodyTransactions || []).find(a => a && a.id === tx.linkedAdminCustodyTxId);
    if (linkedAdm && (linkedAdm.categoryKey === 'return_to_company_treasury' || linkedAdm.isTreasuryTransfer)) {
      // Revert the Admin Manager's return back to 'in_transit' instead of silently erasing their dispatch record
      linkedAdm.treasuryTransferStatus = 'in_transit';
      linkedAdm.linkedAccountsTreasuryTxId = '';
      linkedAdm.treasuryReceivedBy = '';
      linkedAdm.treasuryReceivedAt = '';
      linkedAdm.treasuryReceivedDate = '';
      linkedAdm.updatedAt = getMonotonicIso(linkedAdm.updatedAt);
    } else {
      state.deletedIds.push(tx.linkedAdminCustodyTxId);
      state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(a => a && a.id !== tx.linkedAdminCustodyTxId);
    }
  }
  if (tx.linkedPartnerCustodyTxId) {
    state.deletedIds.push(tx.linkedPartnerCustodyTxId);
    state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(p => p && p.id !== tx.linkedPartnerCustodyTxId);
  }
  if (tx.linkedFxVaultTxId) {
    state.deletedIds.push(tx.linkedFxVaultTxId);
    state.fxVaultTransactions = (state.fxVaultTransactions || []).filter(fx => fx && fx.id !== tx.linkedFxVaultTxId);
  }
  if (tx.linkedClientTxId) {
    state.deletedIds.push(tx.linkedClientTxId);
    state.financialTransactions = (state.financialTransactions || []).filter(f => f && f.id !== tx.linkedClientTxId);
    if (tx.linkedClientId && typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
      recalculateClientAccountChainFromOpeningBalance(tx.linkedClientId, false);
    }
  }

  recalculateAccountsTreasurySettlementChain();
  saveState(`🗑️ حذف بند من تسوية خزينة مدير الحسابات: ${tx.description} (${fmtMoney(tx.amount)})`);
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

// v269: Step 2 of Admin Custody Return -> Accounts Manager / Accountant / Partners confirms receipt into Company Treasury
function getPendingAdminCustodyReturnsToTreasury() {
  return (state?.adminCustodyTransactions || []).filter(tx =>
    tx && tx.direction === 'out' &&
    (tx.categoryKey === 'return_to_company_treasury' || tx.isTreasuryTransfer) &&
    tx.treasuryTransferStatus !== 'received' &&
    !tx.linkedAccountsTreasuryTxId
  );
}

function confirmAdminCustodyReturnIntoTreasury(adminTxId) {
  if (!canEditAccountsTreasurySettlement(currentUser)) {
    alert('⛔ تأكيد استلام رد العهدة في خزينة الشركة متاح لمدير الحسابات والمحاسب والشركاء فقط.');
    return;
  }
  const admTx = (state?.adminCustodyTransactions || []).find(t => t && t.id === adminTxId);
  if (!admTx) return;
  if (admTx.treasuryTransferStatus === 'received' || admTx.linkedAccountsTreasuryTxId) {
    alert('ℹ️ تم تأكيد استلام هذا المبلغ في خزينة الشركة بالفعل.');
    return;
  }
  const amt = Math.max(0, Number(admTx.amount || 0));
  if (!confirm(`✅ تأكيد استلام رد عهدة المدير الإداري في خزينة الشركة:\n\n• المبلغ: ${fmtMoney(amt)}\n• تاريخ الإرسال: ${admTx.date}\n• المرسل: ${admTx.createdBy || 'المدير الإداري'}\n${admTx.notes ? '• ملاحظات: ' + admTx.notes + '\n' : ''}\nسيتم إضافة المبلغ فوراً كوارد في تسوية خزينة مدير الحسابات الجارية وإشعار المدير الإداري والشركاء.`)) {
    return;
  }
  const now = getMonotonicIso();
  const recDate = todayStr();
  const newAtTxId = uid('attx');
  const voucherNo = `RET-ADM-${String(Date.now()).slice(-5)}`;

  state.accountsTreasuryTransactions = state.accountsTreasuryTransactions || [];
  state.accountsTreasuryTransactions.push({
    id: newAtTxId,
    date: recDate,
    direction: 'in',
    amount: +amt.toFixed(2),
    voucherNo,
    analysisKey: 'custody',
    analysisLabel: 'عهد',
    expenseSubCategoryKey: '',
    partnerKey: 'admin_manager',
    partnerName: '',
    bankAccountId: '',
    bankName: '',
    bankAccountNumber: '',
    bankCurrency: 'EGP',
    bankFxAmount: 0,
    bankFxRate: 0,
    checkNumber: '',
    fxCurrency: '',
    fxAmount: 0,
    fxRate: 0,
    workerName: '',
    loanMonths: 0,
    description: `استلام رد عهدة من المدير الإداري (${admTx.createdBy || 'المدير الإداري'} — مرسل بتاريخ ${admTx.date})${admTx.notes ? ' — ' + admTx.notes : ''}`,
    linkedAdminCustodyTxId: admTx.id,
    linkedPartnerCustodyTxId: '',
    settlementId: '',
    settlementCode: '',
    isSettled: false,
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'مدير الحسابات',
    createdAt: now,
    updatedAt: now
  });

  admTx.treasuryTransferStatus = 'received';
  admTx.linkedAccountsTreasuryTxId = newAtTxId;
  admTx.treasuryReceivedBy = currentUser?.name || 'مدير الحسابات';
  admTx.treasuryReceivedAt = now;
  admTx.treasuryReceivedDate = recDate;
  admTx.updatedAt = now;

  if (typeof recalculateAccountsTreasurySettlementChain === 'function') {
    recalculateAccountsTreasurySettlementChain();
  }
  if (typeof sendStaffBackgroundPushToUsers === 'function' && typeof getFactoryStaffUserIdsByRoleFilter === 'function') {
    const notifyIds = getFactoryStaffUserIdsByRoleFilter(u => u && (u.roleKey === 'ceo' || u.roleKey === 'projects_manager' || u.roleKey === 'admin_manager'));
    sendStaffBackgroundPushToUsers(notifyIds, {
      title: '✅ تم استلام رد العهدة في خزينة الشركة',
      body: `أكّد ${currentUser?.name || 'مدير الحسابات'} استلام مبلغ ${fmtMoney(amt)} في خزينة الشركة (رد عهدة المدير الإداري)`,
      tag: `adm-ret-ok-${admTx.id}`
    }, true);
  }

  saveState(`🏦✅ تأكيد استلام رد عهدة من المدير الإداري بمبلغ ${fmtMoney(amt)} في خزينة مدير الحسابات (مستند ${voucherNo}) بواسطة ${currentUser?.name}`);
  if (document.getElementById('at-direction')) {
    openAccountsManagerBreakEvenWindowModal('treasury_settlement');
  } else {
    openAdminCustodyAndTimesheetWindowModal('custody');
  }
}

function editAccountsTreasuryOpeningBalanceByPartner() {
  if (!canApproveSettlementAsPartner(currentUser)) return;
  const cur = Number(state?.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
  const valStr = prompt('👑 تعديل رصيد أول المدة الافتتاحي لخزينة مدير الحسابات (ج.م):', String(cur));
  if (valStr === null) return;
  const num = Number(valStr);
  if (isNaN(num)) return;
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.accountsTreasuryInitialOpeningBalance = +num.toFixed(2);
  const ordered = [...(state.accountsTreasurySettlements || [])].sort((a, b) => String(a.fromDate || '').localeCompare(String(b.fromDate || '')));
  if (ordered.length > 0) ordered[0].openingBalance = +num.toFixed(2);
  recalculateAccountsTreasurySettlementChain();
  saveState(`👑✏️ تعديل رصيد أول المدة لخزينة مدير الحسابات إلى ${fmtMoney(num)}`);
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

// ============================================================================
// FORM HANDLERS: PARTNER CUSTODY SETTLEMENTS (م. عبدالمنعم & م. محمد وهدان)
// ============================================================================
function onPartnerCustodyOutTypeChanged() {
  const dir = document.getElementById('pc-direction')?.value || 'out';
  const outType = document.getElementById('pc-out-type')?.value || 'expense_out';
  const inMethod = document.getElementById('pc-in-method')?.value || 'cash';
  const outTypeBox = document.getElementById('pc-out-type-box');
  const inMethodBox = document.getElementById('pc-in-method-box');
  const inTargetPartnerBox = document.getElementById('pc-in-target-partner-box');
  const expSubBox = document.getElementById('pc-exp-sub-box');
  const customsBox = document.getElementById('pc-customs-agency-box');
  const bankBox = document.getElementById('pc-bank-box');
  const bankLbl = document.getElementById('pc-bank-box-label');
  const otherPartnerNote = document.getElementById('pc-other-partner-note');

  const isBankIn = dir === 'in' && (inMethod === 'bank_check' || inMethod === 'bank_transfer');
  const isBankToOther = dir === 'out' && outType === 'bank_to_other_partner';
  const isCustodyToOther = dir === 'out' && outType === 'to_other_partner';

  if (outTypeBox) outTypeBox.style.display = dir === 'out' ? 'block' : 'none';
  if (inMethodBox) inMethodBox.style.display = dir === 'in' ? 'block' : 'none';
  if (inTargetPartnerBox) inTargetPartnerBox.style.display = isBankIn ? 'block' : 'none';
  if (expSubBox) expSubBox.style.display = (dir === 'out' && outType === 'expense_out') ? 'block' : 'none';
  if (customsBox) customsBox.style.display = (dir === 'out' && outType === 'to_customs_agency') ? 'block' : 'none';
  const showBank = (dir === 'out' && (outType === 'to_company_bank' || isBankToOther)) || isBankIn;
  if (bankBox) bankBox.style.display = showBank ? 'block' : 'none';
  if (bankLbl) {
    if (dir === 'in' && inMethod === 'bank_transfer') {
      bankLbl.textContent = '🏛️ من أي بنك / حساب بنكي للشركة؟ (سيُخصم المبلغ من رصيد البنك إلى عهدة الشريك):';
    } else if (dir === 'in' && inMethod === 'bank_check') {
      bankLbl.textContent = '🏦 الحساب البنكي المسحوب منه شيك العهدة (سيُخصم من رصيد البنك) + رقم الشيك:';
    } else if (isBankToOther) {
      bankLbl.textContent = '🏛️ من أي بنك / حساب بنكي للشركة؟ (سيُخصم من البنك ويُضاف لعهدة الشريك الثاني):';
    } else {
      bankLbl.textContent = '🏛️ الحساب البنكي للشركة المحوّل إليه + رقم التحويل/الشيك (لا يدخل عهدة مدير الحسابات):';
    }
  }
  if (otherPartnerNote) {
    if (isCustodyToOther) {
      otherPartnerNote.style.display = 'block';
      otherPartnerNote.textContent = '🤝 سيتم خصم المبلغ (منصرف −) من عهدة الشريك صاحب التسوية وإضافته تلقائياً (وارد +) في تسوية عهدة الشريك الثاني — بدون خصم من بنك الشركة.';
    } else if (isBankToOther) {
      otherPartnerNote.style.display = 'block';
      otherPartnerNote.textContent = '🏛️➡️🤝 سيتم خصم المبلغ تلقائياً من رصيد البنك المختار وإضافته مباشرة (وارد +) في تسوية عهدة الشريك الثاني — بدون خصمه من عهدة الشريك الحالي.';
    } else {
      otherPartnerNote.style.display = 'none';
      otherPartnerNote.textContent = '';
    }
  }
}

function openStartNewPartnerCustodySettlementModal(partnerKey) {
  if (!canEditOpenPartnerCustody(currentUser)) {
    alert('⛔ بدء تسوية عهدة شريك جديدة متاح للمحاسب ومدير الحسابات والشركاء فقط.');
    return;
  }
  const profile = getPartnerProfileByKey(partnerKey);
  const m = computePartnerCustodyMetrics(profile.key, 'unsettled');
  const suggested = getSuggestedNextSettlementPeriod(m.latestClosed);
  const existingMeta = state?.factoryInfo?.activeOpenPartnerCustodyMeta?.[profile.key] || null;
  const fromDate = m.rows.length === 0 && existingMeta?.fromDate ? existingMeta.fromDate : suggested.fromDate;
  const toDate = m.rows.length === 0 && existingMeta?.toDate ? existingMeta.toDate : suggested.toDate;
  const nextTitle = `تسوية عهدة ${profile.name} (${fromDate} إلى ${toDate})`;
  const carryBal = m.rows.length > 0 ? m.closingBalance : m.openingBalance;

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2px solid #7c3aed;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#5b21b6;font-size:1.05rem;">➕ بدء تسوية عهدة جديدة — ${profile.title}</div>
        <small style="color:var(--text-muted);font-weight:700;">تحديد عنوان وفترة التسوية الجديدة وترحيل صافي العهدة السابق تلقائياً</small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    <form onsubmit="submitStartNewPartnerCustodySettlementForm(event, '${profile.key}')">
      <div style="background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
        <div style="font-weight:900;color:#5b21b6;font-size:0.9rem;">
          🏁 رصيد العهدة المرحّل للتسوية الجديدة: <span style="font-size:1.08rem;">${fmtMoney(carryBal)}</span>
        </div>
        <small style="color:var(--text-muted);font-weight:700;">
          ${m.latestClosed ? `آخر تسوية مقفلة: ${m.latestClosed.code} (${m.latestClosed.title}) — المتبقي: ${fmtMoney(m.latestClosed.closingBalance)}` : 'لا توجد تسويات عهدة مقفلة سابقة لهذا الشريك.'}
        </small>
      </div>

      ${m.rows.length > 0 ? `
        <div style="background:rgba(217,119,6,0.1);border:1.5px solid #d97706;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-weight:800;color:#92400e;margin:0;">
            <input id="new-pc-close-existing" type="checkbox" checked style="margin-top:3px;transform:scale(1.2);" />
            <span>
              🔒 تقفيل التسوية الجارية الحالية أولاً (${m.rows.length} حركة — المتبقي ${fmtMoney(m.closingBalance)}) قبل فتح التسوية الجديدة
            </span>
          </label>
        </div>
      ` : ''}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📅 من تاريخ *</label>
          <input id="new-pc-from" type="date" class="form-control" value="${fromDate}" required onchange="const f=this.value;const t=document.getElementById('new-pc-to')?.value||f;const el=document.getElementById('new-pc-title');if(el)el.value='تسوية عهدة ${profile.name} ('+f+' إلى '+t+')';" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📅 إلى تاريخ *</label>
          <input id="new-pc-to" type="date" class="form-control" value="${toDate}" required onchange="const t=this.value;const f=document.getElementById('new-pc-from')?.value||t;const el=document.getElementById('new-pc-title');if(el)el.value='تسوية عهدة ${profile.name} ('+f+' إلى '+t+')';" />
        </div>
      </div>

      <div class="form-group" style="margin-bottom:14px;">
        <label style="font-weight:800;">📝 عنوان التسوية الجديدة *</label>
        <input id="new-pc-title" type="text" class="form-control" value="${nextTitle}" required style="font-weight:800;" />
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeSettlementSubModal()">إلغاء</button>
        <button type="submit" class="btn btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;">✅ بدء التسوية الجديدة والانتقال للإدخال</button>
      </div>
    </form>
  `, 620);
}

function submitStartNewPartnerCustodySettlementForm(e, partnerKey) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditOpenPartnerCustody(currentUser)) return;
  const profile = getPartnerProfileByKey(partnerKey);

  const fromDate = document.getElementById('new-pc-from')?.value || todayStr();
  const toDate = document.getElementById('new-pc-to')?.value || fromDate;
  const title = (document.getElementById('new-pc-title')?.value || '').trim() || `تسوية عهدة ${profile.name} (${fromDate} إلى ${toDate})`;
  const closeExisting = Boolean(document.getElementById('new-pc-close-existing')?.checked);
  const now = getMonotonicIso();

  let closedCodeMsg = '';
  const openM = computePartnerCustodyMetrics(profile.key, 'unsettled');
  if (closeExisting && openM.rows.length > 0) {
    const prevMeta = state?.factoryInfo?.activeOpenPartnerCustodyMeta?.[profile.key] || null;
    const prevFrom = prevMeta?.fromDate || openM.rows[0].date || todayStr();
    const prevTo = prevMeta?.toDate || openM.rows[openM.rows.length - 1].date || todayStr();
    const prevTitle = prevMeta?.title || `تسوية عهدة ${profile.name} (${prevFrom} إلى ${prevTo})`;
    const countForPartner = (state.partnerCustodySettlements || []).filter(s => s && s.partnerKey === profile.key).length + 1;
    const setId = uid('pcset');
    const setCode = `PC-${profile.key === 'abdelmonem' ? 'AB' : 'WH'}-${String(countForPartner).padStart(3, '0')}`;

    state.partnerCustodySettlements = state.partnerCustodySettlements || [];
    state.partnerCustodySettlements.push({
      id: setId,
      code: setCode,
      partnerKey: profile.key,
      partnerName: profile.name,
      title: prevTitle,
      fromDate: prevFrom,
      toDate: prevTo,
      openingBalance: openM.openingBalance,
      totalIn: openM.totalIn,
      totalOut: openM.totalOut,
      closingBalance: openM.closingBalance,
      txCount: openM.rows.length,
      closedAt: now,
      closedBy: currentUser?.name || 'المحاسب',
      isPartnerApproved: false,
      isUnlockedForEdit: false,
      approvedBy: '',
      approvedAt: '',
      updatedAt: now
    });

    const openIds = new Set(openM.rows.map(r => r.id));
    for (const tx of (state.partnerCustodyTransactions || [])) {
      if (tx && openIds.has(tx.id)) {
        tx.settlementId = setId;
        tx.settlementCode = setCode;
        tx.isSettled = true;
        tx.updatedAt = now;
      }
    }
    closedCodeMsg = ` (بعد تقفيل ${setCode})`;
  }

  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.activeOpenPartnerCustodyMeta = state.factoryInfo.activeOpenPartnerCustodyMeta || {};
  state.factoryInfo.activeOpenPartnerCustodyMeta[profile.key] = {
    title,
    fromDate,
    toDate,
    startedBy: currentUser?.name || 'المحاسب',
    startedAt: now
  };

  closeSettlementSubModal();
  _partnerCustodySelectedKey = profile.key;
  _partnerCustodySettlementFilter = 'unsettled';
  saveState(`➕ بدء تسوية عهدة جديدة لـ ${profile.name}: ${title}${closedCodeMsg}`);
  showToast(`✅ تم بدء تسوية عهدة جديدة (${title})`, 'success');
  refreshActivePartnerCustodyView();
  setTimeout(() => {
    const dateInput = document.getElementById('pc-date');
    if (dateInput && fromDate) dateInput.value = fromDate;
    const amtInput = document.getElementById('pc-amount');
    if (amtInput) {
      amtInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      amtInput.focus();
    }
  }, 80);
}

function submitPartnerCustodyTxForm(e, partnerKey) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditOpenPartnerCustody(currentUser)) return;
  const profile = getPartnerProfileByKey(partnerKey);

  const targetSettlementId = (document.getElementById('pc-target-settlement-id')?.value || '').trim();
  const targetSettlement = targetSettlementId
    ? (state?.partnerCustodySettlements || []).find(s => s && s.id === targetSettlementId)
    : null;
  if (targetSettlement && (targetSettlement.isPartnerApproved || !targetSettlement.isUnlockedForEdit)) {
    if (!canApproveSettlementAsPartner(currentUser)) {
      alert('⛔ هذه التسوية معتمدة أو مقفلة — لا يمكن الإضافة فيها قبل فك الاعتماد من أحد الشريكين.');
      return;
    }
  }

  const date = document.getElementById('pc-date')?.value || todayStr();
  const direction = document.getElementById('pc-direction')?.value === 'in' ? 'in' : 'out';
  const amount = +Math.max(0, Number(document.getElementById('pc-amount')?.value || 0)).toFixed(2);
  const voucherNo = (document.getElementById('pc-voucher')?.value || 'بدون').trim() || 'بدون';
  const description = (document.getElementById('pc-desc')?.value || '').trim();
  if (amount <= 0 || !description) {
    alert('⚠️ يرجى إدخال المبلغ والبيان بشكل صحيح.');
    return;
  }

  const inMethod = direction === 'in' ? (document.getElementById('pc-in-method')?.value || 'cash') : 'cash';
  const isBankCheckIn = direction === 'in' && inMethod === 'bank_check';
  const isBankTransferIn = direction === 'in' && inMethod === 'bank_transfer';
  const isBankFundedIn = isBankCheckIn || isBankTransferIn;
  const outType = direction === 'in'
    ? (isBankTransferIn ? 'bank_transfer_in' : (isBankCheckIn ? 'bank_check_in' : 'manual_in'))
    : (document.getElementById('pc-out-type')?.value || 'expense_out');
  const otherProfile = profile.key === 'abdelmonem' ? OFFICIAL_PARTNERS_MAP.wahdan : OFFICIAL_PARTNERS_MAP.abdelmonem;
  const isBankToOtherPartner = direction === 'out' && outType === 'bank_to_other_partner';
  const isCustodyToOtherPartner = direction === 'out' && outType === 'to_other_partner';

  const outMeta = PARTNER_CUSTODY_OUT_TYPES.find(x => x.key === outType);
  const txTypeLabel = direction === 'in'
    ? (isBankTransferIn ? '🏛️ تحويل من حساب بنك الشركة لعهدة الشريك' : (isBankCheckIn ? '📝 استلام عهدة بشيك من البنك' : '💵 وارد إضافي لعهدة الشريك'))
    : (isCustodyToOtherPartner
      ? `🤝 تحويل من عهدة ${profile.name} إلى عهدة ${otherProfile.name}`
      : (outMeta ? outMeta.label : 'تسوية عهدة'));
  const expenseSubCategoryKey = (direction === 'out' && outType === 'expense_out')
    ? (document.getElementById('pc-exp-subcat')?.value || 'telecom_internet')
    : '';
  let bankAccountId = '';
  let bankName = '';
  let bankAccountNumber = '';
  let checkNumber = '';
  const needsBankSelection = (direction === 'out' && (outType === 'to_company_bank' || isBankToOtherPartner)) || isBankFundedIn;
  if (needsBankSelection) {
    const selAccId = (document.getElementById('pc-bank-account-id')?.value || '').trim();
    const accObj = (selAccId && selAccId !== '__manual__') ? getCompanyBankAccountById(selAccId) : null;
    bankAccountId = accObj ? accObj.id : '';
    bankName = accObj ? accObj.bankName : ((document.getElementById('pc-bank-name')?.value || '').trim());
    bankAccountNumber = accObj ? accObj.accountNumber : '';
    checkNumber = (document.getElementById('pc-check-no')?.value || '').trim();
    if (!bankAccountId && !bankName) {
      alert('⚠️ يرجى اختيار الحساب البنكي (من أي بنك) قبل الحفظ ليتم الخصم/الإضافة من رصيد البنك بدقة.');
      return;
    }
    if (!bankName) bankName = 'الحساب البنكي للشركة';
  }

  const now = getMonotonicIso();
  const pcId = uid('pcust');
  let linkedAdminCustodyTxId = '';
  let linkedAccountsTreasuryTxId = '';
  let linkedAccountsExpenseId = '';
  let linkedPeerPartnerCustodyTxId = '';
  let linkedPeerPartnerKey = '';

  // Special Case 1: Bank -> Other Partner from Outgoing menu (deducts from chosen Company Bank & credits Other Partner's custody directly!)
  if (isBankToOtherPartner) {
    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - amount).toFixed(2);
    state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
    state.partnerCustodyTransactions.push({
      id: pcId,
      partnerKey: otherProfile.key,
      partnerName: otherProfile.name,
      date,
      direction: 'in',
      txType: 'bank_transfer_in',
      txTypeLabel: '🏛️ تحويل من حساب بنك الشركة لعهدة الشريك',
      receiptMethod: 'bank_transfer',
      expenseSubCategoryKey: '',
      bankAccountId,
      bankName,
      bankAccountNumber,
      checkNumber,
      amount,
      voucherNo,
      description,
      initiatedFromPartnerKey: profile.key,
      settlementId: '',
      settlementCode: '',
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });
    recalculatePartnerCustodySettlementChain(otherProfile.key);
    saveState(`🏛️➡️🤝 تحويل من حساب البنك (${bankName}) إلى عهدة ${otherProfile.name}: ${fmtMoney(amount)} — ${description}`);
    showToast(`✅ تم خصم ${fmtMoney(amount)} من (${bankName}) وإضافتها إلى عهدة ${otherProfile.name}`, 'success');
    refreshActivePartnerCustodyView();
    return;
  }

  // Special Case 2: Incoming Bank Transfer / Bank Check -> can target either current partner OR the other partner!
  if (isBankFundedIn) {
    const chosenTargetKey = (document.getElementById('pc-in-target-partner')?.value || profile.key).trim();
    const targetProfile = getPartnerProfileByKey(chosenTargetKey || profile.key);
    const samePartnerAsOpen = targetProfile.key === profile.key;
    const effectiveSettlement = samePartnerAsOpen ? targetSettlement : null;

    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - amount).toFixed(2);
    state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
    state.partnerCustodyTransactions.push({
      id: pcId,
      partnerKey: targetProfile.key,
      partnerName: targetProfile.name,
      date,
      direction: 'in',
      txType: outType,
      txTypeLabel,
      receiptMethod: isBankTransferIn ? 'bank_transfer' : 'bank_check',
      expenseSubCategoryKey: '',
      bankAccountId,
      bankName,
      bankAccountNumber,
      checkNumber,
      amount,
      voucherNo,
      description,
      settlementId: effectiveSettlement ? effectiveSettlement.id : '',
      settlementCode: effectiveSettlement ? effectiveSettlement.code : '',
      isSettled: Boolean(effectiveSettlement),
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });

    if (effectiveSettlement) {
      recalculatePartnerCustodySettlementChain(targetProfile.key);
      _partnerCustodySettlementFilter = effectiveSettlement.id;
    } else if (samePartnerAsOpen) {
      _partnerCustodySettlementFilter = 'unsettled';
    } else {
      recalculatePartnerCustodySettlementChain(targetProfile.key);
    }

    saveState(`🏛️👤 ${txTypeLabel} (${targetProfile.name}) من (${bankName}): ${fmtMoney(amount)} — ${description}`);
    showToast(`✅ تم خصم ${fmtMoney(amount)} من (${bankName}) وإضافتها إلى عهدة ${targetProfile.name}`, 'success');
    refreshActivePartnerCustodyView();
    return;
  }

  if (direction === 'out') {
    if (outType === 'to_admin_manager') {
      // Deduct from partner custody & add custody feed to Admin Manager!
      linkedAdminCustodyTxId = uid('admcust');
      state.adminCustodyTransactions = state.adminCustodyTransactions || [];
      state.adminCustodyTransactions.unshift({
        id: linkedAdminCustodyTxId,
        date,
        direction: 'in',
        categoryKey: 'custody_feed',
        categoryLabel: `💵 تحويل عهدة من ${profile.name}`,
        amount,
        notes: description,
        linkedPartnerCustodyTxId: pcId,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (outType === 'to_accounts_manager') {
      // Deduct from partner custody & add RECEIPT to Accounts Manager Cash Treasury!
      linkedAccountsTreasuryTxId = uid('attx');
      state.accountsTreasuryTransactions = state.accountsTreasuryTransactions || [];
      state.accountsTreasuryTransactions.push({
        id: linkedAccountsTreasuryTxId,
        date,
        direction: 'in',
        amount,
        voucherNo: voucherNo !== 'بدون' ? voucherNo : getNextAccountsTreasuryVoucherNo(),
        analysisKey: 'custody',
        analysisLabel: 'عهد',
        partnerKey: profile.key,
        partnerName: profile.name,
        description: `استلام من عهدة ${profile.name} — ${description}`,
        linkedPartnerCustodyTxId: pcId,
        isSettled: false,
        isPartnerApproved: false,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (outType === 'to_other_partner') {
      // Deduct from current partner custody & add incoming custody to the OTHER partner!
      linkedPeerPartnerCustodyTxId = uid('pcust');
      linkedPeerPartnerKey = otherProfile.key;
      state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
      state.partnerCustodyTransactions.push({
        id: linkedPeerPartnerCustodyTxId,
        partnerKey: otherProfile.key,
        partnerName: otherProfile.name,
        date,
        direction: 'in',
        txType: 'from_other_partner',
        txTypeLabel: `🤝 تحويل عهدة وارد من ${profile.name}`,
        receiptMethod: 'partner_transfer',
        expenseSubCategoryKey: '',
        bankAccountId: '',
        bankName: '',
        bankAccountNumber: '',
        checkNumber: '',
        amount,
        voucherNo,
        description: `تحويل عهدة وارد من ${profile.name} — ${description}`,
        linkedPeerPartnerCustodyTxId: pcId,
        linkedPeerPartnerKey: profile.key,
        settlementId: '',
        settlementCode: '',
        isSettled: false,
        isPartnerApproved: false,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (outType === 'to_partners_current') {
      // Deduct from partner custody & post withdrawal in Partners Current Account!
      linkedAccountsExpenseId = uid('acctexp');
      state.accountsManagerExpenses = state.accountsManagerExpenses || [];
      state.accountsManagerExpenses.unshift({
        id: linkedAccountsExpenseId,
        date,
        categoryKey: 'partners_current',
        categoryLabel: '3️⃣ جاري الشركاء (عبد المنعم / وهدان)',
        partnerRoleKey: profile.roleKey,
        partnerTxType: 'withdrawal',
        amount,
        notes: `تحويل من عهدة ${profile.name} إلى جاري الشركاء — ${description}`,
        linkedPartnerCustodyTxId: pcId,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (outType === 'to_company_bank') {
      // Direct deposit from Partner Custody -> Company Bank Account (DOES NOT enter Accounts Manager cash vault!)
      state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
      state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + amount).toFixed(2);
    }
  }

  const pcCustomsAgencyId = (direction === 'out' && outType === 'to_customs_agency')
    ? (document.getElementById('pc-customs-agency-id')?.value || '')
    : '';
  const pcCustomsAgencyObj = (pcCustomsAgencyId && typeof getCustomsAgencyById === 'function')
    ? getCustomsAgencyById(pcCustomsAgencyId)
    : null;

  state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
  state.partnerCustodyTransactions.push({
    id: pcId,
    partnerKey: profile.key,
    partnerName: profile.name,
    date,
    direction,
    txType: outType,
    txTypeLabel,
    receiptMethod: 'cash',
    expenseSubCategoryKey,
    customsAgencyId: pcCustomsAgencyObj ? pcCustomsAgencyObj.id : '',
    customsAgencyName: pcCustomsAgencyObj ? pcCustomsAgencyObj.name : '',
    bankAccountId,
    bankName,
    bankAccountNumber,
    checkNumber,
    amount,
    voucherNo,
    description,
    linkedAdminCustodyTxId,
    linkedAccountsTreasuryTxId,
    linkedAccountsExpenseId,
    linkedPeerPartnerCustodyTxId,
    linkedPeerPartnerKey,
    settlementId: targetSettlement ? targetSettlement.id : '',
    settlementCode: targetSettlement ? targetSettlement.code : '',
    isSettled: Boolean(targetSettlement),
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'المحاسب',
    createdAt: now,
    updatedAt: now
  });

  if (linkedPeerPartnerKey) {
    recalculatePartnerCustodySettlementChain(linkedPeerPartnerKey);
  }

  if (targetSettlement) {
    recalculatePartnerCustodySettlementChain(profile.key);
    _partnerCustodySettlementFilter = targetSettlement.id;
  } else {
    _partnerCustodySettlementFilter = 'unsettled';
  }

  saveState(`👤🤝 تسوية عهدة ${profile.name} (${direction === 'in' ? 'وارد +' : txTypeLabel}): ${fmtMoney(amount)} — ${description}`);
  if (direction === 'out' && (outType === 'to_partners_current' || /جاري\s*شركاء|راتب\s*الشريك/.test(String(description || ''))) && typeof notifyPartnerSalaryParityAfterTxSave === 'function') {
    notifyPartnerSalaryParityAfterTxSave();
  }
  refreshActivePartnerCustodyView();
}

async function closePartnerCustodySettlementNow(partnerKey) {
  if (!canEditOpenPartnerCustody(currentUser)) return;
  if (window._isClosingPartnerSettlement) return;
  window._isClosingPartnerSettlement = true;
  try {
    if (typeof syncLatestSettlementsFromCloudBeforeClose === 'function') {
      await syncLatestSettlementsFromCloudBeforeClose();
    }
    const profile = getPartnerProfileByKey(partnerKey);
    const m = computePartnerCustodyMetrics(profile.key, 'unsettled');
    if (m.rows.length === 0) {
      alert(`ℹ️ لا توجد حركات مفتوحة في عهدة ${profile.name} لتقفيلها (قد تكون التسوية قد قُفلت بالفعل من جهاز آخر).`);
      refreshActivePartnerCustodyView();
      return;
    }
  const activeMeta = state?.factoryInfo?.activeOpenPartnerCustodyMeta?.[profile.key] || null;
  const fromDate = activeMeta?.fromDate || m.rows[0].date || todayStr();
  const toDate = activeMeta?.toDate || m.rows[m.rows.length - 1].date || todayStr();
  const defaultTitle = activeMeta?.title || `تسوية عهدة ${profile.name} (${fromDate} إلى ${toDate})`;
  const title = prompt(`📝 عنوان تسوية عهدة ${profile.name} (ستُعرض على الشريك للاعتماد):`, defaultTitle);
  if (title === null) return;

  const now = getMonotonicIso();
  const countForPartner = (state.partnerCustodySettlements || []).filter(s => s && s.partnerKey === profile.key).length + 1;
  const setId = uid('pcset');
  const setCode = `PC-${profile.key === 'abdelmonem' ? 'AB' : 'WH'}-${String(countForPartner).padStart(3, '0')}`;

  state.partnerCustodySettlements = state.partnerCustodySettlements || [];
  state.partnerCustodySettlements.push({
    id: setId,
    code: setCode,
    partnerKey: profile.key,
    partnerName: profile.name,
    title: title.trim() || defaultTitle,
    fromDate,
    toDate,
    openingBalance: m.openingBalance,
    totalIn: m.totalIn,
    totalOut: m.totalOut,
    closingBalance: m.closingBalance,
    txCount: m.rows.length,
    closedAt: now,
    closedBy: currentUser?.name || 'المحاسب',
    isPartnerApproved: false,
    isUnlockedForEdit: false,
    approvedBy: '',
    approvedAt: '',
    updatedAt: now
  });

  const openIds = new Set(m.rows.map(r => r.id));
  for (const tx of (state.partnerCustodyTransactions || [])) {
    if (!tx || tx.partnerKey !== profile.key) continue;
    if (openIds.has(tx.id)) {
      tx.settlementId = setId;
      tx.settlementCode = setCode;
      tx.isSettled = true;
      tx.deferredToNextSettlement = false;
      tx.updatedAt = now;
    } else if (!tx.settlementId && !tx.isSettled && tx.deferredToNextSettlement === true) {
      // Promote staged entries automatically into the brand-new open settlement!
      tx.deferredToNextSettlement = false;
      tx.updatedAt = now;
    }
  }
  if (state.factoryInfo?.activeOpenPartnerCustodyMeta?.[profile.key]) {
    state.factoryInfo.activeOpenPartnerCustodyMeta[profile.key] = null;
  }

  await saveState(`🔒 تقفيل تسوية عهدة ${profile.name} (${setCode}) بواسطة ${currentUser?.name} — المتبقي المرحّل: ${fmtMoney(m.closingBalance)} (بانتظار اعتماد أحد الشريكين)`);
  showToast(`✅ تم تقفيل تسوية عهدة ${profile.name} (${setCode}) — جاهزة للطباعة والاعتماد من أحد الشريكين`, 'success');
  _partnerCustodySettlementFilter = setId;
  refreshActivePartnerCustodyView();
  } finally {
    window._isClosingPartnerSettlement = false;
  }
}

function approvePartnerCustodySettlementByPartner(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ اعتماد تسويات عهد الشركاء نهائياً متاح لأحد الشريكين (م. عبدالمنعم أو م. محمد وهدان) فقط.');
    return;
  }
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  if (!confirm(`👑 هل تريد اعتماد تسوية عهدة ${st.partnerName} (${st.code}) نهائياً؟\n\nبعد الاعتماد لن يستطيع المحاسب أو مدير الحسابات التعديل أو الحذف فيها نهائياً.`)) return;

  const now = getMonotonicIso();
  st.isPartnerApproved = true;
  st.isRejectedForFix = false;
  st.isUnlockedForEdit = false;
  st.rejectionNote = '';
  st.approvedBy = currentUser?.name || 'الشركاء';
  st.approvedAt = now;
  st.updatedAt = now;

  for (const tx of (state.partnerCustodyTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = true;
      tx.updatedAt = now;
    }
  }

  saveState(`👑✅ اعتماد تسوية عهدة ${st.partnerName} (${st.code}) نهائياً بواسطة ${currentUser?.name}`);
  showToast(`✅ تم اعتماد التسوية (${st.code}) نهائياً — مُغلقة تماماً ضد التعديل`, 'success');
  refreshActivePartnerCustodyView();
}

function rejectPartnerCustodySettlementByPartner(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ عدم اعتماد تسويات عهد الشركاء متاح لأحد الشريكين (م. عبدالمنعم أو م. محمد وهدان) فقط.');
    return;
  }
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const note = prompt(
    `❌ عدم اعتماد تسوية عهدة ${st.partnerName} (${st.code}) وإرجاعها لتصحيح الأخطاء:\n\nاكتب سبب عدم الاعتماد / الأخطاء المطلوب تصحيحها:`,
    st.rejectionNote || ''
  );
  if (note === null) return;
  const cleanNote = note.trim() || 'يوجد أخطاء بالتسوية — يرجى المراجعة والتصحيح ثم إعادة الإرسال للاعتماد';

  const now = getMonotonicIso();
  st.isPartnerApproved = false;
  st.isRejectedForFix = true;
  st.isUnlockedForEdit = true;
  st.rejectionNote = cleanNote;
  st.rejectedBy = currentUser?.name || 'الشركاء';
  st.rejectedAt = now;
  st.unlockedBy = currentUser?.name || 'الشركاء';
  st.unlockedAt = now;
  st.approvedBy = '';
  st.approvedAt = '';
  st.updatedAt = now;

  for (const tx of (state.partnerCustodyTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = false;
      tx.updatedAt = now;
    }
  }

  saveState(`❌ عدم اعتماد تسوية عهدة ${st.partnerName} (${st.code}) بواسطة ${st.rejectedBy} وإرجاعها للتصحيح — السبب: ${cleanNote}`);
  showToast(`❌ تم عدم اعتماد (${st.code}) وفتحها للمستخدم لتصحيح الأخطاء`, 'warning');
  _partnerCustodySelectedKey = st.partnerKey || _partnerCustodySelectedKey;
  _partnerCustodySettlementFilter = st.id;
  refreshActivePartnerCustodyView();
}

function resubmitPartnerCustodySettlementForApproval(settlementId) {
  if (!canEditOpenPartnerCustody(currentUser) && !canApproveSettlementAsPartner(currentUser)) return;
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st || st.isPartnerApproved) return;
  if (!confirm(`🔄 إعادة إرسال تسوية عهدة ${st.partnerName} (${st.code}) لاعتماد أحد الشريكين بعد التصحيح؟`)) return;

  const now = getMonotonicIso();
  st.isRejectedForFix = false;
  st.isUnlockedForEdit = false;
  st.resubmittedBy = currentUser?.name || 'المحاسب';
  st.resubmittedAt = now;
  st.updatedAt = now;
  recalculatePartnerCustodySettlementChain(st.partnerKey);

  saveState(`🔄 إعادة إرسال تسوية عهدة ${st.partnerName} (${st.code}) لاعتماد الشركاء بعد التصحيح بواسطة ${st.resubmittedBy}`);
  showToast(`✅ تم إرسال التسوية (${st.code}) مجدداً في إشعارات الشركاء للاعتماد`, 'success');
  _partnerCustodySelectedKey = st.partnerKey || _partnerCustodySelectedKey;
  _partnerCustodySettlementFilter = st.id;
  refreshActivePartnerCustodyView();
}

function openReopenPartnerCustodySettlementModal(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ صلاحية فك الاعتماد وإعادة فتح التسويات متاحة للشركاء فقط.');
    return;
  }
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const m = computePartnerCustodyMetrics(st.partnerKey, settlementId);
  const isLatestClosed = Boolean(m.latestClosed && m.latestClosed.id === st.id);
  const canUncloseCompletely = isLatestClosed && m.openTxsCount === 0;

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2px solid #d97706;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#b45309;font-size:1.05rem;">👑🔓 فك الاعتماد وإعادة فتح تسوية عهدة ${st.partnerName} (${st.code})</div>
        <small style="color:var(--text-muted);font-weight:700;">${st.title} — (${st.txCount || 0} حركة | المتبقي: ${fmtMoney(st.closingBalance)})</small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="background:rgba(217,119,6,0.08);border:1.5px solid #d97706;border-radius:10px;padding:12px;">
        <div style="font-weight:900;color:#92400e;margin-bottom:4px;">🔓 الخيار 1: فك الاعتماد وفتح التسوية للتعديل في مكانها</div>
        <small style="color:var(--text-muted);display:block;margin-bottom:10px;font-weight:700;">
          يتيح إضافة أو حذف بنود داخل هذه التسوية مع إعادة احتساب سلسلة الأرصدة أوتوماتيكياً، ثم يمكنك إعادة اعتمادها وقفلها.
        </small>
        <button type="button" class="btn btn-warning" style="background:#d97706;color:#fff;font-weight:900;" onclick="executeReopenPartnerCustodySettlement('${st.id}', 'unlock_in_place')">
          🔓 فك الاعتماد وفتح (${st.code}) للتعديل الآن
        </button>
      </div>

      <div style="background:${canUncloseCompletely ? 'rgba(124,58,237,0.08)' : 'rgba(148,163,184,0.12)'};border:1.5px solid ${canUncloseCompletely ? '#7c3aed' : '#cbd5e1'};border-radius:10px;padding:12px;">
        <div style="font-weight:900;color:${canUncloseCompletely ? '#5b21b6' : '#64748b'};margin-bottom:4px;">↩️ الخيار 2: إلغاء التقفيل وإرجاعها كـ "تسوية مفتوحة جارية"</div>
        <small style="color:var(--text-muted);display:block;margin-bottom:10px;font-weight:700;">
          ${canUncloseCompletely
            ? 'لأنها آخر تسوية مقفلة ولا توجد حركات مفتوحة بعدها، يمكنك إرجاعها بالكامل للتسوية المفتوحة الجارية.'
            : 'متاح فقط لآخر تسوية مقفلة عندما لا توجد حركات مفتوحة بعدها.'}
        </small>
        <button type="button" class="btn btn-primary" ${canUncloseCompletely ? '' : 'disabled'} style="background:#7c3aed;border-color:#7c3aed;font-weight:900;" onclick="executeReopenPartnerCustodySettlement('${st.id}', 'unclose_to_open')">
          ↩️ إلغاء التقفيل وإرجاع (${st.code}) للمفتوحة
        </button>
      </div>
    </div>
  `, 620);
}

function executeReopenPartnerCustodySettlement(settlementId, mode = 'unlock_in_place') {
  if (!canApproveSettlementAsPartner(currentUser)) return;
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const now = getMonotonicIso();

  if (mode === 'unclose_to_open') {
    for (const tx of (state.partnerCustodyTransactions || [])) {
      if (tx && tx.settlementId === st.id) {
        tx.settlementId = '';
        tx.settlementCode = '';
        tx.isSettled = false;
        tx.isPartnerApproved = false;
        tx.updatedAt = now;
      }
    }
    state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
    state.deletedIds.push(st.id);
    state.partnerCustodySettlements = (state.partnerCustodySettlements || []).filter(s => s && s.id !== st.id);
    state.factoryInfo = state.factoryInfo || {};
    state.factoryInfo.activeOpenPartnerCustodyMeta = state.factoryInfo.activeOpenPartnerCustodyMeta || {};
    state.factoryInfo.activeOpenPartnerCustodyMeta[st.partnerKey] = {
      title: st.title,
      fromDate: st.fromDate,
      toDate: st.toDate,
      startedBy: currentUser?.name || 'الشركاء',
      startedAt: now
    };
    recalculatePartnerCustodySettlementChain(st.partnerKey);
    closeSettlementSubModal();
    _partnerCustodySelectedKey = st.partnerKey;
    _partnerCustodySettlementFilter = 'unsettled';
    saveState(`👑↩️ إلغاء تقفيل تسوية عهدة ${st.partnerName} (${st.code}) وإرجاعها للمفتوحة بواسطة ${currentUser?.name}`);
    showToast(`✅ تم إرجاع تسوية عهدة ${st.partnerName} (${st.code}) للمفتوحة`, 'success');
    refreshActivePartnerCustodyView();
    return;
  }

  st.isPartnerApproved = false;
  st.isUnlockedForEdit = true;
  st.unlockedBy = currentUser?.name || 'الشركاء';
  st.unlockedAt = now;
  st.updatedAt = now;

  for (const tx of (state.partnerCustodyTransactions || [])) {
    if (tx && tx.settlementId === st.id) {
      tx.isPartnerApproved = false;
      tx.updatedAt = now;
    }
  }

  closeSettlementSubModal();
  _partnerCustodySelectedKey = st.partnerKey;
  _partnerCustodySettlementFilter = st.id;
  saveState(`👑🔓 فك اعتماد وفتح تسوية عهدة ${st.partnerName} (${st.code}) للتعديل بواسطة ${currentUser?.name}`);
  showToast(`🔓 تم فك اعتماد تسوية عهدة ${st.partnerName} (${st.code}) — جاهزة للتعديل`, 'warning');
  refreshActivePartnerCustodyView();
}

function deletePartnerCustodySettlementByPartner(settlementId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ صلاحية حذف التسويات متاحة للشركاء فقط.');
    return;
  }
  const st = (state?.partnerCustodySettlements || []).find(s => s && s.id === settlementId);
  if (!st) return;
  const typed = prompt(
    `⚠️ تحذير حذف تسوية عهدة ${st.partnerName} (${st.code} — ${st.title}):\n` +
    `• الحركات: ${st.txCount || 0} | الوارد: ${fmtMoney(st.totalIn)} | المنصرف: ${fmtMoney(st.totalOut)}\n\n` +
    `♻️ ملاحظة: ستُحفظ نسخة كاملة في "سلة استرجاع التسويات المحذوفة" للشركاء.\n` +
    `لمنع الحذف بالخطأ اكتب كلمة  حذف  للتأكيد:`
  );
  if (typed === null || typed.trim() !== 'حذف') {
    if (typed !== null) alert('❌ تم إلغاء الحذف — يجب كتابة كلمة "حذف" بالضبط.');
    return;
  }

  const now = getMonotonicIso();
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(st.id);
  const removedTxs = [];
  state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(tx => {
    if (tx && tx.settlementId === st.id) {
      removedTxs.push(JSON.parse(JSON.stringify(tx)));
      state.deletedIds.push(tx.id);
      return false;
    }
    return true;
  });

  state.deletedSettlementsArchive = Array.isArray(state.deletedSettlementsArchive) ? state.deletedSettlementsArchive : [];
  state.deletedSettlementsArchive.unshift({
    id: uid('delset'),
    archiveType: 'partner_custody',
    partnerKey: st.partnerKey,
    settlement: JSON.parse(JSON.stringify(st)),
    transactions: removedTxs,
    linkedPartnerCustodyTransactions: [],
    deletedAt: now,
    deletedBy: currentUser?.name || 'الشركاء',
    updatedAt: now
  });

  state.partnerCustodySettlements = (state.partnerCustodySettlements || []).filter(s => s && s.id !== st.id);
  recalculatePartnerCustodySettlementChain(st.partnerKey);

  _partnerCustodySettlementFilter = 'unsettled';
  saveState(`👑🗑️ حذف تسوية عهدة ${st.partnerName} (${st.code}) ونقل نسخة لسلة الاسترجاع بواسطة ${currentUser?.name}`);
  showToast(`🗑️ تم حذف التسوية (${st.code}) وحفظ نسخة في ♻️ سلة الاسترجاع`, 'warning');
  refreshActivePartnerCustodyView();
}

// ============================================================================
// PARTNERS-ONLY DELETED SETTLEMENTS TRASH & 1-CLICK RESTORE (♻️ سلة الاسترجاع)
// ============================================================================
function openDeletedSettlementsRestoreModal(typeFilter = 'all') {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ سلة استرجاع التسويات المحذوفة متاحة للشركاء (م. عبدالمنعم و م. محمد وهدان) فقط.');
    return;
  }
  const allArchived = (Array.isArray(state?.deletedSettlementsArchive) ? state.deletedSettlementsArchive : []).filter(Boolean);
  const items = typeFilter === 'all' ? allArchived : allArchived.filter(a => a.archiveType === typeFilter);

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2.5px solid #059669;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#047857;font-size:1.05rem;">👑♻️ سلة استرجاع التسويات المحذوفة (${items.length})</div>
        <small style="color:var(--text-muted);font-weight:700;">
          أي تسوية يتم حذفها تُحفظ هنا بالكامل مع كل بنودها ويمكن للشركاء استرجاعها بضغطة واحدة وإعادة حساب الأرصدة أوتوماتيكياً على كل الأجهزة
        </small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    ${items.length === 0 ? `
      <div style="text-align:center;padding:24px;color:var(--text-muted);font-weight:800;">
        ✅ لا توجد تسويات محذوفة في سلة الاسترجاع حالياً.
      </div>
    ` : `
      <div style="display:flex;flex-direction:column;gap:10px;max-height:62vh;overflow-y:auto;">
        ${items.map(arch => {
          const st = arch.settlement || {};
          const isTreasury = arch.archiveType === 'accounts_treasury';
          const txCount = (arch.transactions || []).length;
          const delDateStr = String(arch.deletedAt || '').replace('T', ' ').slice(0, 16);
          return `
            <div style="border:1.5px solid ${isTreasury ? '#0f766e' : '#7c3aed'};border-radius:10px;padding:10px 12px;background:var(--bg-card);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
                <div>
                  <span class="badge" style="background:${isTreasury ? '#0f766e' : '#7c3aed'};color:#fff;font-weight:900;">
                    ${isTreasury ? '🏦 خزينة مدير الحسابات' : `🤝 عهدة ${st.partnerName || 'شريك'}`}
                  </span>
                  <strong style="margin-right:6px;font-size:0.95rem;">${st.code || '—'} — ${st.title || 'تسوية محذوفة'}</strong>
                  <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;margin-top:4px;">
                    📅 الفترة: ${st.fromDate || '—'} ⬅ ${st.toDate || '—'} | 📋 عدد الحركات المحفوظة: <strong>${txCount}</strong>
                    | 💰 الختامي: <strong>${fmtMoney(st.closingBalance || 0)}</strong>
                  </div>
                  <div style="font-size:0.74rem;color:#b45309;font-weight:800;margin-top:2px;">
                    🗑️ حُذفت بواسطة: ${arch.deletedBy || 'الشركاء'} بتاريخ ${delDateStr || '—'}
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="restoreDeletedSettlementById('${arch.id}')">
                    ↩️ استرجاع التسوية بالكامل
                  </button>
                  <button type="button" class="btn btn-sm btn-outline" style="color:#dc2626;border-color:#dc2626;font-weight:800;" onclick="permanentlyDeleteArchivedSettlementById('${arch.id}')">
                    🗑️ مسح نهائي
                  </button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}
  `, 760);
}

function restoreDeletedSettlementById(archiveId) {
  if (!canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ استرجاع التسويات المحذوفة متاح للشركاء فقط.');
    return;
  }
  const arch = (state?.deletedSettlementsArchive || []).find(a => a && a.id === archiveId);
  if (!arch || !arch.settlement) return;

  const st = JSON.parse(JSON.stringify(arch.settlement));
  const txs = JSON.parse(JSON.stringify(arch.transactions || []));
  const linkedPartnerTxs = JSON.parse(JSON.stringify(arch.linkedPartnerCustodyTransactions || []));
  const now = getMonotonicIso();

  // Collect every ID to resurrect & protect from cloud deletedIds tombstones
  const restoredIdsList = [st.id, ...txs.map(t => t.id), ...linkedPartnerTxs.map(p => p.id)].filter(Boolean);
  const restoredIdSet = new Set(restoredIdsList);
  state.deletedIds = (Array.isArray(state.deletedIds) ? state.deletedIds : []).filter(id => !restoredIdSet.has(id));
  state.restoredIds = (state.restoredIds && typeof state.restoredIds === 'object') ? state.restoredIds : {};
  for (const rid of restoredIdsList) {
    state.restoredIds[rid] = now;
  }

  st.updatedAt = now;
  for (const t of txs) t.updatedAt = now;
  for (const p of linkedPartnerTxs) p.updatedAt = now;

  if (arch.archiveType === 'accounts_treasury') {
    state.accountsTreasurySettlements = Array.isArray(state.accountsTreasurySettlements) ? state.accountsTreasurySettlements : [];
    if (!state.accountsTreasurySettlements.some(s => s && s.id === st.id)) {
      state.accountsTreasurySettlements.push(st);
    }
    state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
    const existingTxIds = new Set(state.accountsTreasuryTransactions.map(t => t && t.id));
    for (const t of txs) {
      if (t && !existingTxIds.has(t.id)) state.accountsTreasuryTransactions.push(t);
    }
    state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];
    const existingPcIds = new Set(state.partnerCustodyTransactions.map(p => p && p.id));
    for (const p of linkedPartnerTxs) {
      if (p && !existingPcIds.has(p.id)) state.partnerCustodyTransactions.push(p);
    }
  } else if (arch.archiveType === 'partner_custody') {
    state.partnerCustodySettlements = Array.isArray(state.partnerCustodySettlements) ? state.partnerCustodySettlements : [];
    if (!state.partnerCustodySettlements.some(s => s && s.id === st.id)) {
      state.partnerCustodySettlements.push(st);
    }
    state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];
    const existingPcIds = new Set(state.partnerCustodyTransactions.map(p => p && p.id));
    for (const t of txs) {
      if (t && !existingPcIds.has(t.id)) state.partnerCustodyTransactions.push(t);
    }
  }

  // Remove from trash archive & record archive tombstone so cloud sync removes it from trash
  state.deletedIds.push(arch.id);
  state.deletedSettlementsArchive = (state.deletedSettlementsArchive || []).filter(a => a && a.id !== arch.id);

  recalculateAccountsTreasurySettlementChain();
  recalculatePartnerCustodySettlementChain('abdelmonem');
  recalculatePartnerCustodySettlementChain('wahdan');

  closeSettlementSubModal();
  saveState(`👑♻️ استرجاع التسوية المحذوفة (${st.code} — ${st.title}) بكل بنودها (${txs.length} حركة) بواسطة ${currentUser?.name}`);
  showToast(`✅ تم استرجاع التسوية (${st.code}) بالكامل وإعادة احتساب الأرصدة المرحّلة`, 'success');

  if (arch.archiveType === 'accounts_treasury') {
    _acctTreasurySettlementFilter = st.id;
    openAccountsManagerBreakEvenWindowModal('treasury_settlement');
  } else {
    _partnerCustodySelectedKey = st.partnerKey || 'abdelmonem';
    _partnerCustodySettlementFilter = st.id;
    refreshActivePartnerCustodyView();
  }
}

function permanentlyDeleteArchivedSettlementById(archiveId) {
  if (!canApproveSettlementAsPartner(currentUser)) return;
  const arch = (state?.deletedSettlementsArchive || []).find(a => a && a.id === archiveId);
  if (!arch) return;
  const typed = prompt(`⚠️ مسح نهائي للتسوية (${arch.settlement?.code || ''}) من سلة الاسترجاع — لن يمكن استرجاعها بعد ذلك!\n\nاكتب كلمة  حذف  للتأكيد النهائي:`);
  if (typed === null || typed.trim() !== 'حذف') return;

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(arch.id);
  state.deletedSettlementsArchive = (state.deletedSettlementsArchive || []).filter(a => a && a.id !== arch.id);
  saveState(`👑🗑️ مسح نهائي للتسوية (${arch.settlement?.code || ''}) من سلة الاسترجاع بواسطة ${currentUser?.name}`);
  openDeletedSettlementsRestoreModal('all');
}

function canCurrentUserModifyPartnerCustodyTx(tx) {
  if (!tx) return false;
  if (canApproveSettlementAsPartner(currentUser)) return true;
  if (!canEditOpenPartnerCustody(currentUser)) return false;
  const stObj = tx.settlementId
    ? (state?.partnerCustodySettlements || []).find(s => s && s.id === tx.settlementId)
    : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);
  if (isApprovedLocked) return false;
  if (stObj) {
    return Boolean(stObj.isUnlockedForEdit && !stObj.isPartnerApproved);
  }
  if (tx.isSettled) return false;
  return true;
}

function onEditPartnerCustodyFieldsChanged() {
  const dir = document.getElementById('epc-direction')?.value || 'out';
  const outType = document.getElementById('epc-out-type')?.value || 'expense_out';
  const inMethod = document.getElementById('epc-in-method')?.value || 'cash';
  const outTypeBox = document.getElementById('epc-out-type-box');
  const inMethodBox = document.getElementById('epc-in-method-box');
  const expSubBox = document.getElementById('epc-exp-sub-box');
  const bankBox = document.getElementById('epc-bank-box');
  const bankLbl = document.getElementById('epc-bank-box-label');
  const partnerLbl = document.getElementById('epc-partner-label');

  const isBankIn = dir === 'in' && (inMethod === 'bank_transfer' || inMethod === 'bank_check');
  const showBank = (dir === 'out' && outType === 'to_company_bank') || isBankIn;

  if (outTypeBox) outTypeBox.style.display = dir === 'out' ? 'block' : 'none';
  if (inMethodBox) inMethodBox.style.display = dir === 'in' ? 'block' : 'none';
  if (expSubBox) expSubBox.style.display = (dir === 'out' && outType === 'expense_out') ? 'block' : 'none';
  if (bankBox) bankBox.style.display = showBank ? 'block' : 'none';
  if (partnerLbl) {
    partnerLbl.textContent = dir === 'in' ? '👤 الشريك المستلم للعهدة:' : '👤 الشريك صاحب العهدة:';
  }
  if (bankLbl) {
    if (dir === 'in' && inMethod === 'bank_transfer') {
      bankLbl.textContent = '🏛️ من أي بنك / حساب بنكي للشركة؟ (سيُخصم من رصيد هذا البنك):';
    } else if (dir === 'in' && inMethod === 'bank_check') {
      bankLbl.textContent = '🏦 الحساب البنكي المسحوب منه الشيك (سيُخصم من رصيد هذا البنك):';
    } else {
      bankLbl.textContent = '🏛️ الحساب البنكي للشركة المحوّل إليه (سيُضاف لرصيد هذا البنك):';
    }
  }
}

function openEditPartnerCustodyTxModal(txId) {
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.partnerCustodySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);
  if (!canCurrentUserModifyPartnerCustodyTx(tx)) {
    alert(isApprovedLocked
      ? '⛔ هذه التسوية معتمدة نهائياً من أحد الشريكين — لا يجوز للمحاسب أو مدير الحسابات التعديل أو الحذف فيها.'
      : '⛔ هذه التسوية مقفلة — لا يمكن التعديل فيها إلا بعد فك القفل من أحد الشريكين.');
    return;
  }

  const curDir = tx.direction === 'in' ? 'in' : 'out';
  const curInMethod = curDir === 'in'
    ? (tx.receiptMethod === 'bank_transfer' || tx.txType === 'bank_transfer_in'
      ? 'bank_transfer'
      : (tx.receiptMethod === 'bank_check' || tx.txType === 'bank_check_in' ? 'bank_check' : 'cash'))
    : 'cash';
  const curOutType = curDir === 'out'
    ? (PARTNER_CUSTODY_OUT_TYPES.some(x => x.key === tx.txType && x.key !== 'bank_to_other_partner') ? tx.txType : 'other_out')
    : 'expense_out';
  const curExpSub = tx.expenseSubCategoryKey || 'telecom_internet';
  const expCats = (typeof getAccountsManagerExpenseCategories === 'function' ? getAccountsManagerExpenseCategories() : ACCOUNTS_MANAGER_EXPENSE_CATEGORIES)
    .filter(c => c.key !== 'partners_current');
  const bankAccList = getCompanyBankAccountsList();
  const hasMatchedBankId = Boolean(tx.bankAccountId && bankAccList.some(b => b.id === tx.bankAccountId));
  const showManualBankInput = !hasMatchedBankId && (bankAccList.length === 0 || Boolean(tx.bankName));

  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2px solid #7c3aed;padding-bottom:8px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#5b21b6;font-size:1.05rem;">✏️ تعديل بند في عهدة ${tx.partnerName || 'الشريك'}</div>
        <small style="color:var(--text-muted);font-weight:700;">
          تعديل شامل (التاريخ، الاتجاه، النوع، البنك، الشريك، المبلغ، المستند، والبيان) — مع تحديث رصيد البنك وعهد الشركاء تلقائياً
        </small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    ${isApprovedLocked ? `
      <div style="background:rgba(217,119,6,0.12);border:1.5px solid #d97706;border-radius:10px;padding:8px 12px;margin-bottom:10px;font-size:0.8rem;font-weight:800;color:#92400e;">
        👑 تنبيه للشركاء: هذا البند داخل تسوية معتمدة (${tx.settlementCode || ''}) — سيتم إعادة احتساب سلسلة أرصدة التسويات والبنوك تلقائياً بعد الحفظ.
      </div>
    ` : ''}

    <form onsubmit="submitEditPartnerCustodyTxForm(event, '${tx.id}')">
      <div class="pc-entry-grid" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr));margin-bottom:12px;">
        <div class="form-group">
          <label style="font-weight:800;font-size:0.78rem;">📅 التاريخ *</label>
          <input id="epc-date" type="date" class="form-control" value="${esc(tx.date || todayStr())}" required style="font-weight:800;" />
        </div>
        <div class="form-group">
          <label id="epc-partner-label" style="font-weight:800;font-size:0.78rem;color:#0369a1;">👤 الشريك صاحب العهدة:</label>
          <select id="epc-partner-key" class="form-control" style="font-weight:900;border-color:#0284c7;">
            <option value="abdelmonem" ${tx.partnerKey === 'abdelmonem' ? 'selected' : ''}>👤 م. عبدالمنعم</option>
            <option value="wahdan" ${tx.partnerKey === 'wahdan' ? 'selected' : ''}>👤 م. محمد وهدان</option>
          </select>
        </div>
        <div class="form-group">
          <label style="font-weight:800;font-size:0.78rem;">اتجاه الحركة *</label>
          <select id="epc-direction" class="form-control" style="font-weight:900;" onchange="onEditPartnerCustodyFieldsChanged()">
            <option value="out" ${curDir === 'out' ? 'selected' : ''}>➖ تسوية / منصرف من عهدة الشريك</option>
            <option value="in" ${curDir === 'in' ? 'selected' : ''}>➕ وارد إضافي إلى عهدة الشريك</option>
          </select>
        </div>

        <div id="epc-out-type-box" class="form-group" style="grid-column:1 / -1;">
          <label style="font-weight:800;font-size:0.78rem;color:#5b21b6;">📂 نوع التسوية / المنصرف:</label>
          <select id="epc-out-type" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="onEditPartnerCustodyFieldsChanged()">
            ${PARTNER_CUSTODY_OUT_TYPES.filter(t => t.key !== 'bank_to_other_partner').map(t => `<option value="${t.key}" ${curOutType === t.key ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </div>

        <div id="epc-exp-sub-box" class="form-group" style="grid-column:1 / -1;">
          <label style="font-weight:800;font-size:0.78rem;color:#dc2626;">📋 بند المصروف (نقطة التعادل):</label>
          <select id="epc-exp-subcat" class="form-control" style="font-weight:800;">
            ${expCats.map(c => `<option value="${c.key}" ${c.key === curExpSub ? 'selected' : ''}>${c.label}</option>`).join('')}
          </select>
        </div>

        <div id="epc-in-method-box" class="form-group" style="grid-column:1 / -1;">
          <label style="font-weight:800;font-size:0.78rem;color:#0f766e;">💳 مصدر / طريقة استلام الوارد:</label>
          <select id="epc-in-method" class="form-control" style="font-weight:900;border-color:#0f766e;" onchange="onEditPartnerCustodyFieldsChanged()">
            <option value="cash" ${curInMethod === 'cash' ? 'selected' : ''}>💵 نقدي / تحويل عادي (لا يخصم من بنك الشركة)</option>
            <option value="bank_transfer" ${curInMethod === 'bank_transfer' ? 'selected' : ''}>🏛️ تحويل من حساب بنكي للشركة (يُخصم من رصيد البنك تلقائياً)</option>
            <option value="bank_check" ${curInMethod === 'bank_check' ? 'selected' : ''}>📝 شيك مسحوب من حساب بنكي للشركة (يُخصم من رصيد البنك تلقائياً)</option>
          </select>
        </div>

        <div id="epc-bank-box" class="form-group" style="grid-column:1 / -1;">
          <label id="epc-bank-box-label" style="font-weight:800;font-size:0.78rem;color:#0f766e;">🏛️ الحساب البنكي للشركة + رقم التحويل / الشيك:</label>
          <div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:8px;margin-top:4px;">
            <select id="epc-bank-account-id" class="form-control" style="font-weight:800;border-color:#0f766e;" onchange="const m=document.getElementById('epc-bank-name');if(m)m.style.display=(this.value==='__manual__'||!this.value)?'block':'none';">
              ${renderCompanyBankAccountOptionsHtml(hasMatchedBankId ? tx.bankAccountId : (tx.bankName ? '__manual__' : ''), true)}
            </select>
            <input id="epc-check-no" type="text" class="form-control" value="${esc(tx.checkNumber || '')}" placeholder="🔢 رقم الشيك / التحويل..." style="font-weight:900;border-color:#0f766e;" />
          </div>
          <input id="epc-bank-name" type="text" class="form-control" value="${esc(tx.bankName || 'بنك CIB — حساب الشركة')}" placeholder="اسم البنك (يدوي)..." style="margin-top:5px;font-weight:800;border-color:#0f766e;${showManualBankInput ? '' : 'display:none;'}" />
        </div>

        <div class="form-group">
          <label style="font-weight:900;font-size:0.78rem;color:#5b21b6;">💰 المبلغ (ج.م) *</label>
          <input id="epc-amount" type="number" step="0.01" min="0.01" class="form-control" value="${Number(tx.amount || 0)}" required style="font-weight:900;border:2px solid #7c3aed;" />
        </div>
        <div class="form-group">
          <label style="font-weight:800;font-size:0.78rem;">🔢 رقم الإيصال / المستند</label>
          <input id="epc-voucher" type="text" class="form-control" value="${esc(tx.voucherNo || 'بدون')}" />
        </div>
        <div class="form-group" style="grid-column:1 / -1;">
          <label style="font-weight:800;font-size:0.78rem;">📝 البيان التفصيلي *</label>
          <input id="epc-desc" type="text" class="form-control" value="${esc(tx.description || '')}" required style="font-weight:800;" />
        </div>
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeSettlementSubModal()">إلغاء</button>
        <button type="submit" class="btn btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;">💾 حفظ التعديل وتحديث العهدة والبنوك</button>
      </div>
    </form>
  `, 740);

  onEditPartnerCustodyFieldsChanged();
}

function submitEditPartnerCustodyTxForm(e, txId) {
  if (e && e.preventDefault) e.preventDefault();
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.partnerCustodySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);
  if (!canCurrentUserModifyPartnerCustodyTx(tx)) {
    alert('⛔ هذه التسوية معتمدة نهائياً — لا يجوز للمحاسب أو مدير الحسابات التعديل فيها.');
    return;
  }
  if (isApprovedLocked && !confirm(`👑 تأكيد تعديل بند داخل تسوية معتمدة (${tx.settlementCode || ''})؟\nسيتم إعادة احتساب الأرصدة والبنوك تلقائياً.`)) {
    return;
  }

  const newDate = document.getElementById('epc-date')?.value || tx.date || todayStr();
  const newPartnerKey = (document.getElementById('epc-partner-key')?.value || tx.partnerKey || 'abdelmonem').trim();
  const newProfile = getPartnerProfileByKey(newPartnerKey);
  const otherProfile = newProfile.key === 'abdelmonem' ? OFFICIAL_PARTNERS_MAP.wahdan : OFFICIAL_PARTNERS_MAP.abdelmonem;
  const newDirection = document.getElementById('epc-direction')?.value === 'in' ? 'in' : 'out';
  const newAmount = +Math.max(0, Number(document.getElementById('epc-amount')?.value || 0)).toFixed(2);
  const newVoucherNo = (document.getElementById('epc-voucher')?.value || 'بدون').trim() || 'بدون';
  const newDesc = (document.getElementById('epc-desc')?.value || '').trim();
  if (newAmount <= 0 || !newDesc) {
    alert('⚠️ يرجى إدخال المبلغ والبيان بشكل صحيح.');
    return;
  }

  const newInMethod = newDirection === 'in' ? (document.getElementById('epc-in-method')?.value || 'cash') : 'cash';
  const isBankTransferIn = newDirection === 'in' && newInMethod === 'bank_transfer';
  const isBankCheckIn = newDirection === 'in' && newInMethod === 'bank_check';
  const isBankFundedIn = isBankTransferIn || isBankCheckIn;
  const newOutType = newDirection === 'in'
    ? (isBankTransferIn ? 'bank_transfer_in' : (isBankCheckIn ? 'bank_check_in' : 'manual_in'))
    : (document.getElementById('epc-out-type')?.value || 'expense_out');
  const isCustodyToOther = newDirection === 'out' && newOutType === 'to_other_partner';
  const newExpenseSubCat = (newDirection === 'out' && newOutType === 'expense_out')
    ? (document.getElementById('epc-exp-subcat')?.value || 'telecom_internet')
    : '';

  let newBankAccountId = '';
  let newBankName = '';
  let newBankAccountNumber = '';
  let newCheckNumber = '';
  const needsBank = (newDirection === 'out' && newOutType === 'to_company_bank') || isBankFundedIn;
  if (needsBank) {
    const selAccId = (document.getElementById('epc-bank-account-id')?.value || '').trim();
    const accObj = (selAccId && selAccId !== '__manual__') ? getCompanyBankAccountById(selAccId) : null;
    newBankAccountId = accObj ? accObj.id : '';
    newBankName = accObj ? accObj.bankName : ((document.getElementById('epc-bank-name')?.value || '').trim());
    newBankAccountNumber = accObj ? accObj.accountNumber : '';
    newCheckNumber = (document.getElementById('epc-check-no')?.value || '').trim();
    if (!newBankAccountId && !newBankName) {
      alert('⚠️ يرجى اختيار الحساب البنكي (من أي بنك) قبل الحفظ.');
      return;
    }
    if (!newBankName) newBankName = 'الحساب البنكي للشركة';
  }

  // 1) Reverse ALL old side effects cleanly
  const oldPartnerKey = tx.partnerKey;
  const oldAmt = Number(tx.amount || 0);
  let touchedAccountsTreasury = false;
  let oldPeerKey = '';
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];

  if (tx.linkedAdminCustodyTxId) {
    const linkedAdm = (state.adminCustodyTransactions || []).find(a => a && a.id === tx.linkedAdminCustodyTxId);
    if (linkedAdm && (linkedAdm.categoryKey === 'return_to_company_treasury' || linkedAdm.isTreasuryTransfer)) {
      // Revert the Admin Manager's return back to 'in_transit' instead of silently erasing their dispatch record
      linkedAdm.treasuryTransferStatus = 'in_transit';
      linkedAdm.linkedAccountsTreasuryTxId = '';
      linkedAdm.treasuryReceivedBy = '';
      linkedAdm.treasuryReceivedAt = '';
      linkedAdm.treasuryReceivedDate = '';
      linkedAdm.updatedAt = getMonotonicIso(linkedAdm.updatedAt);
    } else {
      state.deletedIds.push(tx.linkedAdminCustodyTxId);
      state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(a => a && a.id !== tx.linkedAdminCustodyTxId);
    }
  }
  if (tx.linkedAccountsTreasuryTxId) {
    state.deletedIds.push(tx.linkedAccountsTreasuryTxId);
    state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(a => a && a.id !== tx.linkedAccountsTreasuryTxId);
    touchedAccountsTreasury = true;
  }
  if (tx.linkedAccountsExpenseId) {
    state.deletedIds.push(tx.linkedAccountsExpenseId);
    state.accountsManagerExpenses = (state.accountsManagerExpenses || []).filter(a => a && a.id !== tx.linkedAccountsExpenseId);
  }
  if (tx.linkedPeerPartnerCustodyTxId) {
    const oldPeerTx = (state.partnerCustodyTransactions || []).find(t => t && t.id === tx.linkedPeerPartnerCustodyTxId);
    oldPeerKey = tx.linkedPeerPartnerKey || oldPeerTx?.partnerKey || '';
    state.deletedIds.push(tx.linkedPeerPartnerCustodyTxId);
    state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(t => t && t.id !== tx.linkedPeerPartnerCustodyTxId);
  }
  state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
  if (tx.txType === 'to_company_bank') {
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - oldAmt).toFixed(2);
  }
  if (tx.direction === 'in' && (tx.receiptMethod === 'bank_check' || tx.receiptMethod === 'bank_transfer' || tx.txType === 'bank_check_in' || tx.txType === 'bank_transfer_in')) {
    state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + oldAmt).toFixed(2);
  }

  // 2) Apply NEW side effects cleanly
  const now = getMonotonicIso(tx.updatedAt);
  let newLinkedAdminId = '';
  let newLinkedTreasuryId = '';
  let newLinkedExpId = '';
  let newLinkedPeerId = '';
  let newLinkedPeerKey = '';

  if (newDirection === 'out') {
    if (newOutType === 'to_admin_manager') {
      newLinkedAdminId = uid('admcust');
      state.adminCustodyTransactions = state.adminCustodyTransactions || [];
      state.adminCustodyTransactions.unshift({
        id: newLinkedAdminId,
        date: newDate,
        direction: 'in',
        categoryKey: 'custody_feed',
        categoryLabel: `💵 تحويل عهدة من ${newProfile.name}`,
        amount: newAmount,
        notes: newDesc,
        linkedPartnerCustodyTxId: tx.id,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (newOutType === 'to_accounts_manager') {
      newLinkedTreasuryId = uid('attx');
      state.accountsTreasuryTransactions = state.accountsTreasuryTransactions || [];
      state.accountsTreasuryTransactions.push({
        id: newLinkedTreasuryId,
        date: newDate,
        direction: 'in',
        amount: newAmount,
        voucherNo: newVoucherNo !== 'بدون' ? newVoucherNo : getNextAccountsTreasuryVoucherNo(),
        analysisKey: 'custody',
        analysisLabel: 'عهد',
        partnerKey: newProfile.key,
        partnerName: newProfile.name,
        description: `استلام من عهدة ${newProfile.name} — ${newDesc}`,
        linkedPartnerCustodyTxId: tx.id,
        isSettled: false,
        isPartnerApproved: false,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
      touchedAccountsTreasury = true;
    } else if (newOutType === 'to_other_partner') {
      newLinkedPeerId = uid('pcust');
      newLinkedPeerKey = otherProfile.key;
      state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
      state.partnerCustodyTransactions.push({
        id: newLinkedPeerId,
        partnerKey: otherProfile.key,
        partnerName: otherProfile.name,
        date: newDate,
        direction: 'in',
        txType: 'from_other_partner',
        txTypeLabel: `🤝 تحويل عهدة وارد من ${newProfile.name}`,
        receiptMethod: 'partner_transfer',
        expenseSubCategoryKey: '',
        bankAccountId: '',
        bankName: '',
        bankAccountNumber: '',
        checkNumber: '',
        amount: newAmount,
        voucherNo: newVoucherNo,
        description: `تحويل عهدة وارد من ${newProfile.name} — ${newDesc}`,
        linkedPeerPartnerCustodyTxId: tx.id,
        linkedPeerPartnerKey: newProfile.key,
        settlementId: '',
        settlementCode: '',
        isSettled: false,
        isPartnerApproved: false,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (newOutType === 'to_partners_current') {
      newLinkedExpId = uid('acctexp');
      state.accountsManagerExpenses = state.accountsManagerExpenses || [];
      state.accountsManagerExpenses.unshift({
        id: newLinkedExpId,
        date: newDate,
        categoryKey: 'partners_current',
        categoryLabel: '3️⃣ جاري الشركاء (عبد المنعم / وهدان)',
        partnerRoleKey: newProfile.roleKey,
        partnerTxType: 'withdrawal',
        amount: newAmount,
        notes: `تحويل من عهدة ${newProfile.name} إلى جاري الشركاء — ${newDesc}`,
        linkedPartnerCustodyTxId: tx.id,
        createdBy: currentUser?.name || 'المحاسب',
        createdAt: now,
        updatedAt: now
      });
    } else if (newOutType === 'to_company_bank') {
      state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + newAmount).toFixed(2);
    }
  } else if (isBankFundedIn) {
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - newAmount).toFixed(2);
  }

  const outMeta = PARTNER_CUSTODY_OUT_TYPES.find(x => x.key === newOutType);
  const newTxTypeLabel = newDirection === 'in'
    ? (isBankTransferIn ? '🏛️ تحويل من حساب بنك الشركة لعهدة الشريك' : (isBankCheckIn ? '📝 استلام عهدة بشيك من البنك' : '💵 وارد إضافي لعهدة الشريك'))
    : (isCustodyToOther
      ? `🤝 تحويل من عهدة ${newProfile.name} إلى عهدة ${otherProfile.name}`
      : (outMeta ? outMeta.label : 'تسوية عهدة'));

  tx.partnerKey = newProfile.key;
  tx.partnerName = newProfile.name;
  tx.date = newDate;
  tx.direction = newDirection;
  tx.txType = newOutType;
  tx.txTypeLabel = newTxTypeLabel;
  tx.receiptMethod = newDirection === 'in' ? (isBankTransferIn ? 'bank_transfer' : (isBankCheckIn ? 'bank_check' : 'cash')) : 'cash';
  tx.expenseSubCategoryKey = newExpenseSubCat;
  tx.bankAccountId = newBankAccountId;
  tx.bankName = newBankName;
  tx.bankAccountNumber = newBankAccountNumber;
  tx.checkNumber = newCheckNumber;
  tx.amount = newAmount;
  tx.voucherNo = newVoucherNo;
  tx.description = newDesc;
  tx.linkedAdminCustodyTxId = newLinkedAdminId;
  tx.linkedAccountsTreasuryTxId = newLinkedTreasuryId;
  tx.linkedAccountsExpenseId = newLinkedExpId;
  tx.linkedPeerPartnerCustodyTxId = newLinkedPeerId;
  tx.linkedPeerPartnerKey = newLinkedPeerKey;
  if (oldPartnerKey !== newProfile.key) {
    tx.settlementId = '';
    tx.settlementCode = '';
    tx.isSettled = false;
    tx.isPartnerApproved = false;
  }
  tx.editedBy = currentUser?.name || 'المحاسب';
  tx.editedAt = now;
  tx.updatedAt = now;

  // 3) Recalculate affected chains
  const affectedPartners = new Set([oldPartnerKey, newProfile.key, oldPeerKey, newLinkedPeerKey].filter(Boolean));
  for (const pk of affectedPartners) recalculatePartnerCustodySettlementChain(pk);
  if (touchedAccountsTreasury) recalculateAccountsTreasurySettlementChain();

  closeSettlementSubModal();
  saveState(`✏️ تعديل بند عهدة ${newProfile.name} (${newTxTypeLabel}): ${fmtMoney(newAmount)} — ${newDesc}${newBankName ? ` [${newBankName}]` : ''}`);
  showToast(`✅ تم تعديل البند وتحديث عهدة ${newProfile.name}${newBankName ? ` و (${newBankName})` : ''} تلقائياً`, 'success');
  refreshActivePartnerCustodyView();
}

function deletePartnerCustodyTx(txId) {
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.partnerCustodySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);
  const isUnlockedClosed = Boolean(stObj && stObj.isUnlockedForEdit && !stObj.isPartnerApproved);

  if (isApprovedLocked && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية معتمدة نهائياً من أحد الشريكين — لا يمكن للمحاسب أو مدير الحسابات التعديل أو الحذف فيها.');
    return;
  }
  if (!canEditOpenPartnerCustody(currentUser)) return;
  if (stObj && !isUnlockedClosed && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية مقفلة — يجب فك اعتمادها من أحد الشريكين أولاً قبل التعديل فيها.');
    return;
  }

  if (isApprovedLocked) {
    const typed = prompt(`👑 هذا البند داخل تسوية معتمدة (${tx.settlementCode || ''}):\n"${tx.description}" (${fmtMoney(tx.amount)})\n\nلمنع الحذف بالخطأ اكتب كلمة  حذف  للتأكيد:`);
    if (typed === null || typed.trim() !== 'حذف') return;
  } else {
    if (!confirm(`🗑️ هل تريد حذف حركة عهدة ${tx.partnerName}:\n"${tx.description}" (${fmtMoney(tx.amount)})؟`)) return;
  }

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(tx.id);
  state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(t => t && t.id !== tx.id);

  if (tx.linkedAdminCustodyTxId) {
    const linkedAdm = (state.adminCustodyTransactions || []).find(a => a && a.id === tx.linkedAdminCustodyTxId);
    if (linkedAdm && (linkedAdm.categoryKey === 'return_to_company_treasury' || linkedAdm.isTreasuryTransfer)) {
      // Revert the Admin Manager's return back to 'in_transit' instead of silently erasing their dispatch record
      linkedAdm.treasuryTransferStatus = 'in_transit';
      linkedAdm.linkedAccountsTreasuryTxId = '';
      linkedAdm.treasuryReceivedBy = '';
      linkedAdm.treasuryReceivedAt = '';
      linkedAdm.treasuryReceivedDate = '';
      linkedAdm.updatedAt = getMonotonicIso(linkedAdm.updatedAt);
    } else {
      state.deletedIds.push(tx.linkedAdminCustodyTxId);
      state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(a => a && a.id !== tx.linkedAdminCustodyTxId);
    }
  }
  if (tx.linkedAccountsTreasuryTxId) {
    state.deletedIds.push(tx.linkedAccountsTreasuryTxId);
    state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(a => a && a.id !== tx.linkedAccountsTreasuryTxId);
    recalculateAccountsTreasurySettlementChain();
  }
  if (tx.linkedAccountsExpenseId) {
    state.deletedIds.push(tx.linkedAccountsExpenseId);
    state.accountsManagerExpenses = (state.accountsManagerExpenses || []).filter(a => a && a.id !== tx.linkedAccountsExpenseId);
  }
  if (tx.linkedPeerPartnerCustodyTxId) {
    const peerTx = (state.partnerCustodyTransactions || []).find(t => t && t.id === tx.linkedPeerPartnerCustodyTxId);
    state.deletedIds.push(tx.linkedPeerPartnerCustodyTxId);
    state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(t => t && t.id !== tx.linkedPeerPartnerCustodyTxId);
    const peerKey = tx.linkedPeerPartnerKey || peerTx?.partnerKey || '';
    if (peerKey) recalculatePartnerCustodySettlementChain(peerKey);
  }
  if (tx.txType === 'to_company_bank') {
    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - Number(tx.amount || 0)).toFixed(2);
  }
  if (tx.direction === 'in' && (tx.receiptMethod === 'bank_check' || tx.receiptMethod === 'bank_transfer' || tx.txType === 'bank_check_in' || tx.txType === 'bank_transfer_in')) {
    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    state.treasuryBalances.bankAccount = +(Number(state.treasuryBalances.bankAccount || 0) + Number(tx.amount || 0)).toFixed(2);
  }

  recalculatePartnerCustodySettlementChain(tx.partnerKey);
  saveState(`🗑️ حذف حركة من عهدة ${tx.partnerName}: ${tx.description} (${fmtMoney(tx.amount)})`);
  refreshActivePartnerCustodyView();
}

function recordWorkerLoanRepaymentQuick(workerName, maxRem) {
  if (!canEditAccountsTreasurySettlement(currentUser)) return;
  const amtStr = prompt(`💳 تسجيل تحصيل قسط قرض من العامل (${workerName})\nالمتبقي حالياً: ${fmtMoney(maxRem)}\n\nأدخل قيمة القسط المحصّل (ج.م):`, String(Math.min(1000, maxRem)));
  if (amtStr === null) return;
  const amt = +Math.max(0, Number(amtStr)).toFixed(2);
  if (amt <= 0) return;

  const now = getMonotonicIso();
  state.accountsTreasuryTransactions = state.accountsTreasuryTransactions || [];
  state.accountsTreasuryTransactions.push({
    id: uid('attx'),
    date: todayStr(),
    direction: 'in',
    amount: amt,
    voucherNo: getNextAccountsTreasuryVoucherNo(),
    analysisKey: 'worker_loans',
    analysisLabel: 'قروض',
    workerName,
    description: `استلام - تحصيل قسط قرض العامل ${workerName}`,
    isSettled: false,
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'مدير الحسابات',
    createdAt: now,
    updatedAt: now
  });
  saveState(`💳 تحصيل قسط قرض من العامل (${workerName}) بمبلغ ${fmtMoney(amt)}`);
  openAccountsManagerBreakEvenWindowModal('followup_ledgers');
}

function refreshActivePartnerCustodyView() {
  if (_partnerCustodyStandaloneOpen && !canAccessAccountsManagerConfidentialWindow(currentUser)) {
    openPartnerCustodyStandaloneModal(_partnerCustodySelectedKey, _partnerCustodySettlementFilter);
  } else if (_partnerCustodyStandaloneOpen && document.getElementById('partner-custody-standalone-modal')) {
    openPartnerCustodyStandaloneModal(_partnerCustodySelectedKey, _partnerCustodySettlementFilter);
  } else {
    openAccountsManagerBreakEvenWindowModal('partner_custody');
  }
}

// ============================================================================
// v191: UNIVERSAL PAST SETTLEMENTS ARCHIVE VIEWER & MOVE-TO-NEXT-SETTLEMENT
// Works across Admin Custody, Accounts Manager Treasury, and Partner Custody!
// ============================================================================
function openPastSettlementsArchiveModal(ledgerType = 'accounts_treasury', partnerKey = '') {
  const isPartner = canApproveSettlementAsPartner(currentUser);
  let title = '📚 سجل التسويات القديمة';
  let accentColor = '#0f766e';
  let rows = [];

  if (ledgerType === 'admin_custody') {
    title = '📚 التسويات القديمة — عهدة المدير الإداري';
    accentColor = '#d97706';
    const list = [...(Array.isArray(state?.adminCustodySettlements) ? state.adminCustodySettlements : [])]
      .filter(Boolean)
      .sort((a, b) => String(b.toDate || b.closedDate || b.closedAt || '').localeCompare(String(a.toDate || a.closedDate || a.closedAt || '')));
    rows = list.map(st => ({
      id: st.id,
      code: st.code || 'STL',
      title: st.title || st.code || 'تسوية عهدة',
      fromDate: st.fromDate || st.closedDate || '—',
      toDate: st.toDate || st.closedDate || '—',
      txCount: Number(st.txCount || 0),
      openingBalance: Number(st.carryoverInflowsEgp || 0) - Number(st.carryoverDeficitOutflowsEgp || 0),
      totalIn: Number(st.totalInflowsEgp || 0),
      totalOut: Number(st.totalExpensesEgp || 0),
      closingBalance: Number(st.netBalanceEgp || 0),
      isApproved: Boolean(st.isPartnerApproved),
      approvedBy: st.approvedBy || '',
      openJs: `closeSettlementSubModal(); openAdminCustodyAndTimesheetWindowModal('settlement', '', '${st.id}');`,
      pdfJs: `closeSettlementSubModal(); printAdminCustodySettlementVoucherPdf('all', '${st.id}');`,
      approveJs: `closeSettlementSubModal(); approveAdminCustodySettlementByPartner('${st.id}');`
    }));
  } else if (ledgerType === 'partner_custody') {
    const prof = getPartnerProfileByKey(partnerKey || _partnerCustodySelectedKey || 'abdelmonem');
    title = `📚 التسويات القديمة — عهدة ${prof.name}`;
    accentColor = '#7c3aed';
    const list = [...(Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])]
      .filter(s => s && s.partnerKey === prof.key)
      .sort((a, b) => String(b.toDate || b.closedAt || '').localeCompare(String(a.toDate || a.closedAt || '')));
    rows = list.map(st => ({
      id: st.id,
      code: st.code || 'PC',
      title: st.title || st.code || 'تسوية عهدة شريك',
      fromDate: st.fromDate || '—',
      toDate: st.toDate || '—',
      txCount: Number(st.txCount || 0),
      openingBalance: Number(st.openingBalance || 0),
      totalIn: Number(st.totalIn || 0),
      totalOut: Number(st.totalOut || 0),
      closingBalance: Number(st.closingBalance || 0),
      isApproved: Boolean(st.isPartnerApproved),
      approvedBy: st.approvedBy || '',
      openJs: `closeSettlementSubModal(); _partnerCustodySelectedKey='${prof.key}'; _partnerCustodySettlementFilter='${st.id}'; refreshActivePartnerCustodyView();`,
      pdfJs: `closeSettlementSubModal(); printPartnerCustodySettlementPdf('${prof.key}', '${st.id}');`,
      approveJs: `closeSettlementSubModal(); approvePartnerCustodySettlementByPartner('${st.id}');`
    }));
  } else {
    title = '📚 التسويات القديمة — خزينة مدير الحسابات';
    accentColor = '#0f766e';
    const list = [...(Array.isArray(state?.accountsTreasurySettlements) ? state.accountsTreasurySettlements : [])]
      .filter(Boolean)
      .sort((a, b) => String(b.toDate || b.closedAt || '').localeCompare(String(a.toDate || a.closedAt || '')));
    rows = list.map(st => ({
      id: st.id,
      code: st.code || 'AT-SET',
      title: st.title || st.code || 'تسوية خزينة',
      fromDate: st.fromDate || '—',
      toDate: st.toDate || '—',
      txCount: Number(st.txCount || 0),
      openingBalance: Number(st.openingBalance || 0),
      totalIn: Number(st.totalReceipts || 0),
      totalOut: Number(st.totalDisbursements || 0),
      closingBalance: Number(st.closingBalance || 0),
      isApproved: Boolean(st.isPartnerApproved),
      approvedBy: st.approvedBy || '',
      openJs: `closeSettlementSubModal(); _acctTreasurySettlementFilter='${st.id}'; openAccountsManagerBreakEvenWindowModal('treasury_settlement');`,
      pdfJs: `closeSettlementSubModal(); printAccountsTreasurySettlementPdf('${st.id}');`,
      approveJs: `closeSettlementSubModal(); approveAccountsTreasurySettlementByPartner('${st.id}');`
    }));
  }

  const html = `
    <div style="border-bottom:2px solid ${accentColor};padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div>
        <div style="font-weight:900;font-size:1.05rem;color:${accentColor};">${title} (${rows.length} تسوية)</div>
        <small style="color:var(--text-muted);font-weight:700;">يعرض رقم كل تسوية والفترة (من تاريخ ⬅ إلى تاريخ) والعهدة المرحّلة والرصيد الختامي مع إمكانية الفتح أو الطباعة مباشرةً</small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" style="font-weight:900;" onclick="closeSettlementSubModal()">✕ إغلاق</button>
    </div>
    ${rows.length === 0 ? `
      <div style="text-align:center;padding:24px;color:var(--text-muted);font-weight:800;">
        لا توجد تسويات قديمة مقفلة في هذا السجل حتى الآن.
      </div>
    ` : `
      <div class="table-responsive" style="max-height:62vh;overflow-y:auto;">
        <table style="font-size:0.82rem;">
          <thead>
            <tr>
              <th>رقم التسوية</th>
              <th>من تاريخ ⬅ إلى تاريخ</th>
              <th>الحركات</th>
              <th>العهدة المرحّلة</th>
              <th>الوارد (+)</th>
              <th>المنصرف (−)</th>
              <th>الصافي المرحّل</th>
              <th>الحالة</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><strong style="color:${accentColor};">${r.isApproved ? '👑🔒' : '🔒⏳'} ${r.code}</strong></td>
                <td style="white-space:nowrap;">
                  <strong>📅 ${r.fromDate} ⬅ ${r.toDate}</strong><br/>
                  <small style="color:var(--text-muted);">${r.title}</small>
                </td>
                <td><strong>${r.txCount}</strong></td>
                <td style="font-weight:800;color:#0369a1;">${fmtMoney(r.openingBalance)}</td>
                <td style="color:#16a34a;font-weight:800;">${fmtMoney(r.totalIn)}</td>
                <td style="color:#dc2626;font-weight:800;">${fmtMoney(r.totalOut)}</td>
                <td style="font-weight:900;color:#047857;">${fmtMoney(r.closingBalance)}</td>
                <td>${r.isApproved ? `<span class="badge badge-success">👑 معتمدة${r.approvedBy ? ` (${r.approvedBy})` : ''}</span>` : `<span class="badge" style="background:#f59e0b;color:#fff;font-weight:900;">⏳ بانتظار الاعتماد</span>`}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-sm btn-primary" style="padding:3px 8px;background:${accentColor};border-color:${accentColor};font-weight:900;" onclick="${r.openJs}">👁️ فتح</button>
                  <button type="button" class="btn btn-sm btn-outline" style="padding:3px 7px;font-weight:800;" onclick="${r.pdfJs}">🖨️ PDF</button>
                  ${isPartner && !r.isApproved ? `<button type="button" class="btn btn-sm btn-success" style="padding:3px 7px;font-weight:900;" onclick="${r.approveJs}">👑✅ اعتماد</button>` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
  `;
  showSettlementSubModal(html, 980);
}

function moveAccountsTreasuryTxToNextSettlement(txId) {
  const tx = (state?.accountsTreasuryTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const canEdit = canEditAccountsTreasurySettlement(currentUser);
  const parentSet = tx.settlementId ? (state?.accountsTreasurySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  if (parentSet?.isPartnerApproved && !isPartner) {
    alert('⛔ هذه التسوية معتمدة من الشركاء — لا يجوز نقل بنود منها إلا بواسطة أحد الشريكين بعد فك الاعتماد.');
    return;
  }
  if (!isPartner && !canEdit) return;

  const now = getMonotonicIso();
  if (!tx.settlementId && !tx.isSettled) {
    if (!confirm(`⏭️ نقل هذا البيان إلى العهدة/التسوية التالية؟\n\n• البيان: ${tx.description}\n• المبلغ: ${fmtMoney(tx.amount)}\n\nسيُستبعد من تقفيل التسوية الحالية وسيدخل تلقائياً في التسوية الجديدة فور التقفيل.`)) return;
    tx.deferredToNextSettlement = true;
    tx.updatedAt = now;
    saveState(`⏭️ نقل بيان خزينة مدير الحسابات (${tx.description} — ${fmtMoney(tx.amount)}) إلى العهدة/التسوية التالية`);
    if (typeof showToast === 'function') showToast('⏭️ تم نقل البيان للعهدة التالية بنجاح', 'success');
    openAccountsManagerBreakEvenWindowModal('treasury_settlement');
    return;
  }

  const orderedSets = [...(state.accountsTreasurySettlements || [])]
    .filter(Boolean)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));
  const curIdx = orderedSets.findIndex(s => s.id === tx.settlementId);
  const nextSet = curIdx >= 0 && curIdx + 1 < orderedSets.length ? orderedSets[curIdx + 1] : null;
  if (nextSet && nextSet.isPartnerApproved && !isPartner) {
    alert(`⛔ التسوية التالية (${nextSet.code}) معتمدة من الشركاء ولا يمكن النقل إليها إلا بواسطة الشريك.`);
    return;
  }
  const targetLabel = nextSet ? `${nextSet.code} (${nextSet.fromDate} ⬅ ${nextSet.toDate})` : 'التسوية المفتوحة الحالية (العهدة التالية)';
  if (!confirm(`⏭️ نقل هذا البيان من (${parentSet?.code || 'التسوية المقفلة'}) إلى (${targetLabel})؟\n\n• البيان: ${tx.description}\n• المبلغ: ${fmtMoney(tx.amount)}\n\nسيتم إعادة حساب الأرصدة المرحّلة تلقائياً بدقة 100%.`)) return;

  if (nextSet) {
    tx.settlementId = nextSet.id;
    tx.settlementCode = nextSet.code;
    tx.isSettled = true;
    tx.isPartnerApproved = Boolean(nextSet.isPartnerApproved);
  } else {
    tx.settlementId = '';
    tx.settlementCode = '';
    tx.isSettled = false;
    tx.isPartnerApproved = false;
  }
  tx.deferredToNextSettlement = false;
  tx.updatedAt = now;

  recalculateAccountsTreasurySettlementChain();
  saveState(`⏭️ نقل بيان خزينة مدير الحسابات (${tx.description} — ${fmtMoney(tx.amount)}) من (${parentSet?.code || 'مقفلة'}) إلى (${targetLabel}) وإعادة حساب الأرصدة المرحّلة`);
  if (typeof showToast === 'function') showToast(`⏭️ تم نقل البيان إلى (${targetLabel}) وتحديث الرصيد المرحّل`, 'success');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function restoreDeferredAccountsTreasuryTx(txId) {
  const tx = (state?.accountsTreasuryTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  if (!canEditAccountsTreasurySettlement(currentUser) && !canApproveSettlementAsPartner(currentUser)) return;
  tx.deferredToNextSettlement = false;
  tx.updatedAt = getMonotonicIso();
  saveState(`↩️ إرجاع البيان (${tx.description} — ${fmtMoney(tx.amount)}) إلى تسوية خزينة مدير الحسابات الحالية`);
  if (typeof showToast === 'function') showToast('↩️ تم إرجاع البيان للتسوية الحالية', 'success');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function movePartnerCustodyTxToNextSettlement(txId) {
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  if (!canCurrentUserModifyPartnerCustodyTx(tx)) {
    alert('⛔ لا يجوز نقل بند داخل تسوية معتمدة من الشركاء — يرجى فك الاعتماد أولاً بصلاحية أحد الشريكين.');
    return;
  }
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const now = getMonotonicIso();

  if (!tx.settlementId && !tx.isSettled) {
    if (!confirm(`⏭️ نقل هذا البيان إلى عهدة/تسوية الشريك التالية؟\n\n• البيان: ${tx.description}\n• المبلغ: ${fmtMoney(tx.amount)}\n\nسيُستبعد من تقفيل التسوية الحالية وسيدخل تلقائياً في التسوية الجديدة فور التقفيل.`)) return;
    tx.deferredToNextSettlement = true;
    tx.updatedAt = now;
    saveState(`⏭️ نقل بيان عهدة ${tx.partnerName || ''} (${tx.description} — ${fmtMoney(tx.amount)}) إلى العهدة/التسوية التالية`);
    if (typeof showToast === 'function') showToast('⏭️ تم نقل البيان للعهدة التالية بنجاح', 'success');
    refreshActivePartnerCustodyView();
    return;
  }

  const orderedSets = (state.partnerCustodySettlements || [])
    .filter(s => s && s.partnerKey === tx.partnerKey)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));
  const curIdx = orderedSets.findIndex(s => s.id === tx.settlementId);
  const parentSet = curIdx >= 0 ? orderedSets[curIdx] : null;
  const nextSet = curIdx >= 0 && curIdx + 1 < orderedSets.length ? orderedSets[curIdx + 1] : null;
  if (nextSet && nextSet.isPartnerApproved && !isPartner) {
    alert(`⛔ التسوية التالية (${nextSet.code}) معتمدة من الشركاء.`);
    return;
  }
  const targetLabel = nextSet ? `${nextSet.code} (${nextSet.fromDate} ⬅ ${nextSet.toDate})` : 'التسوية المفتوحة الحالية (العهدة التالية)';
  if (!confirm(`⏭️ نقل هذا البيان من (${parentSet?.code || 'التسوية المقفلة'}) إلى (${targetLabel})؟\n\n• البيان: ${tx.description}\n• المبلغ: ${fmtMoney(tx.amount)}\n\nسيتم إعادة حساب العهدة المرحّلة تلقائياً بدقة 100%.`)) return;

  if (nextSet) {
    tx.settlementId = nextSet.id;
    tx.settlementCode = nextSet.code;
    tx.isSettled = true;
    tx.isPartnerApproved = Boolean(nextSet.isPartnerApproved);
  } else {
    tx.settlementId = '';
    tx.settlementCode = '';
    tx.isSettled = false;
    tx.isPartnerApproved = false;
  }
  tx.deferredToNextSettlement = false;
  tx.updatedAt = now;

  recalculatePartnerCustodySettlementChain(tx.partnerKey);
  saveState(`⏭️ نقل بيان عهدة ${tx.partnerName || ''} (${tx.description} — ${fmtMoney(tx.amount)}) من (${parentSet?.code || 'مقفلة'}) إلى (${targetLabel}) وإعادة حساب الأرصدة المرحّلة`);
  if (typeof showToast === 'function') showToast(`⏭️ تم نقل البيان إلى (${targetLabel}) وتحديث العهدة المرحّلة`, 'success');
  refreshActivePartnerCustodyView();
}

function restoreDeferredPartnerCustodyTx(txId) {
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  if (!canEditOpenPartnerCustody(currentUser) && !canApproveSettlementAsPartner(currentUser)) return;
  tx.deferredToNextSettlement = false;
  tx.updatedAt = getMonotonicIso();
  saveState(`↩️ إرجاع بيان عهدة ${tx.partnerName || ''} (${tx.description} — ${fmtMoney(tx.amount)}) إلى التسوية الحالية`);
  if (typeof showToast === 'function') showToast('↩️ تم إرجاع البيان للتسوية الحالية', 'success');
  refreshActivePartnerCustodyView();
}

// ============================================================================
// UI RENDERER 1: ACCOUNTS MANAGER CASH TREASURY SETTLEMENT TAB
// ============================================================================
function renderAccountsTreasurySettlementTabHtml() {
  if (!_acctTreasurySettlementFilter || _acctTreasurySettlementFilter === 'all') {
    _acctTreasurySettlementFilter = 'unsettled';
  }
  const m = computeAccountsTreasurySettlementMetrics(_acctTreasurySettlementFilter);
  const canEdit = canEditAccountsTreasurySettlement(currentUser);
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const isViewingClosed = Boolean(m.selectedSettlement);
  const isApprovedClosed = Boolean(m.selectedSettlement?.isPartnerApproved);
  const isUnlockedClosed = Boolean(m.selectedSettlement && m.selectedSettlement.isUnlockedForEdit && !m.selectedSettlement.isPartnerApproved);
  const showEntryForm = canEdit && (_acctTreasurySettlementFilter === 'unsettled' || isUnlockedClosed);
  const activeOpenMeta = state?.factoryInfo?.activeOpenTreasurySettlementMeta || null;
  const deletedTreasuryCount = (Array.isArray(state?.deletedSettlementsArchive) ? state.deletedSettlementsArchive : [])
    .filter(a => a && a.archiveType === 'accounts_treasury').length;
  const totalDeletedCount = (Array.isArray(state?.deletedSettlementsArchive) ? state.deletedSettlementsArchive : []).filter(Boolean).length;
  const nextVoucher = getNextAccountsTreasuryVoucherNo();
  const activeWorkers = (state?.workerRoster || []).filter(w => w && w.active !== false);
  const headerSubtitle = m.selectedSettlement
    ? `${m.selectedSettlement.code}: ${m.selectedSettlement.title}`
    : _acctTreasurySettlementFilter === 'all'
      ? 'شامل كل التسويات'
      : (activeOpenMeta?.title ? `الجارية — ${activeOpenMeta.title}` : 'التسوية الجارية المفتوحة');

  return `
    <div style="background:rgba(15,118,110,0.05);border:2px solid #0f766e;border-radius:14px;padding:12px 14px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#0f766e;font-size:1.02rem;">
            🏦📒 تسوية حركة الخزينة — مدير الحسابات (${headerSubtitle})
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            مطابقة للشيت الورقي (الرصيد بعد آخر تسوية + استلام + صرف + الرصيد التراكمي + رقم المستند + التحليل الـ 9) — المصروفات تدخل نقطة التعادل 540,000 ج تلقائياً!
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-sm" style="background:#0369a1;color:#fff;font-weight:900;" onclick="openPastSettlementsArchiveModal('accounts_treasury')">
            📚 اطلاع على تسويات قديمة (${m.allSettlements.length})
          </button>
          ${canEdit ? `
            <button type="button" class="btn btn-sm btn-success" style="background:#059669;border-color:#059669;font-weight:900;" onclick="openStartNewTreasurySettlementModal()">
              ➕ بدء تسوية جديدة
            </button>
          ` : ''}
          ${isPartner ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:800;" onclick="editAccountsTreasuryOpeningBalanceByPartner()">
              👑✏️ رصيد أول المدة
            </button>
          ` : ''}
          ${canEdit && _acctTreasurySettlementFilter === 'unsettled' && m.rows.length > 0 ? `
            <button type="button" class="btn btn-sm" style="background:#b45309;color:#fff;font-weight:900;" onclick="closeAccountsTreasurySettlementNow()">
              🔒 تقفيل التسوية وترحيل الرصيد (${fmtMoney(m.closingBalance)})
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approveAccountsTreasurySettlementByPartner('${m.selectedSettlement.id}')">
              👑✅ ${isUnlockedClosed ? 'إعادة اعتماد وقفل التسوية' : 'اعتماد التسوية نهائياً (منع التعديل)'}
            </button>
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="rejectAccountsTreasurySettlementByPartner('${m.selectedSettlement.id}')">
              ❌ عدم الاعتماد (إرجاع للتصحيح)
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && (m.selectedSettlement?.isRejectedForFix || isUnlockedClosed) && canEdit ? `
            <button type="button" class="btn btn-sm btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;" onclick="resubmitAccountsTreasurySettlementForApproval('${m.selectedSettlement.id}')">
              🔄 إعادة إرسال للاعتماد
            </button>
          ` : ''}
          ${isViewingClosed && isPartner && !isUnlockedClosed ? `
            <button type="button" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;" onclick="openReopenTreasurySettlementModal('${m.selectedSettlement.id}')">
              👑🔓 فك الاعتماد / إعادة فتح
            </button>
          ` : ''}
          ${isViewingClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="openDeleteTreasurySettlementConfirmModal('${m.selectedSettlement.id}')">
              👑🗑️ حذف التسوية
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}')">
            🖨️ طباعة PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="sendReportViaWhatsAppImage(() => printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}'))">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;" onclick="sendReportViaWhatsApp(() => printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}'))">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- v269: Pending Incoming Admin Custody Returns Banner -->
      ${(() => {
        const pendingReturns = typeof getPendingAdminCustodyReturnsToTreasury === 'function' ? getPendingAdminCustodyReturnsToTreasury() : [];
        if (pendingReturns.length === 0) return '';
        const pendingTot = pendingReturns.reduce((s, r) => s + Number(r.amount || 0), 0);
        return `
          <div style="background:linear-gradient(135deg,rgba(245,158,11,0.14),rgba(15,118,110,0.08));border:2.5px solid #d97706;border-radius:12px;padding:11px 14px;margin-bottom:11px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <strong style="color:#92400e;font-size:0.92rem;">
                🚚 نقدية مُرسلة من عهدة المدير الإداري في الطريق إلى خزينة الشركة (${pendingReturns.length} حركة — إجمالي ${fmtMoney(pendingTot)}):
              </strong>
              <span class="badge" style="background:#d97706;color:#fff;font-weight:900;">بانتظار تأكيد الاستلام الفعلي</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${pendingReturns.map(r => `
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:var(--bg-card);padding:8px 11px;border-radius:9px;border:1.5px solid #fcd34d;">
                  <div style="font-size:0.84rem;">
                    <strong>📅 ${r.date}</strong> — <strong style="color:#0f766e;font-size:0.95rem;">${fmtMoney(r.amount)}</strong>
                    <span style="color:var(--text-muted);font-weight:700;"> (المرسل: ${r.createdBy || 'المدير الإداري'}${r.notes ? ' — ' + r.notes : ''})</span>
                  </div>
                  ${canEdit ? `
                    <button type="button" class="btn btn-sm btn-success" style="font-weight:900;padding:5px 12px;" onclick="confirmAdminCustodyReturnIntoTreasury('${r.id}')">
                      ✅ تأكيد استلام ${fmtMoney(r.amount)} في الخزينة الآن
                    </button>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          </div>
        `;
      })()}

      <!-- Organized Settlement Selector Bar (Dropdown + Quick Open + Trash Restore) -->
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:var(--bg-card);padding:8px 10px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:10px;">
        <strong style="font-size:0.8rem;white-space:nowrap;">📂 التنقل بين التسويات:</strong>
        <select class="form-control" style="flex:1;min-width:250px;font-weight:900;border-color:#0f766e;" onchange="_acctTreasurySettlementFilter=this.value;openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
          <option value="unsettled" ${_acctTreasurySettlementFilter === 'unsettled' ? 'selected' : ''}>
            ⏳ التسوية الجارية المفتوحة${activeOpenMeta?.title ? ` — ${activeOpenMeta.title}` : ''} (${m.openTxsCount} حركة)
          </option>
          ${m.allSettlements.map(st => `
            <option value="${st.id}" ${_acctTreasurySettlementFilter === st.id ? 'selected' : ''}>
              ${st.isPartnerApproved ? '👑🔒 معتمدة' : st.isUnlockedForEdit ? '🔓 مفتوحة للتعديل' : '⏳🔒 بانتظار الاعتماد'} — ${st.code}: ${st.title} (${st.fromDate} ⬅ ${st.toDate} | ${st.txCount || 0} حركة)
            </option>
          `).join('')}
        </select>
        ${_acctTreasurySettlementFilter !== 'unsettled' ? `
          <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;border-color:#0f766e;color:#0f766e;" onclick="_acctTreasurySettlementFilter='unsettled';openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
            ⏳ الرجوع للتسوية الجارية
          </button>
        ` : ''}
        ${isPartner ? `
          <button type="button" class="btn btn-sm ${deletedTreasuryCount > 0 ? 'btn-warning' : 'btn-outline'}" style="font-weight:900;${deletedTreasuryCount > 0 ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : ''}" onclick="openDeletedSettlementsRestoreModal('all')">
            ♻️ سلة استرجاع التسويات المحذوفة (${totalDeletedCount})
          </button>
        ` : ''}
      </div>

      ${isUnlockedClosed || m.selectedSettlement?.isRejectedForFix ? `
        <div style="background:${m.selectedSettlement?.isRejectedForFix ? 'rgba(220,38,38,0.12)' : 'rgba(217,119,6,0.12)'};border:2px solid ${m.selectedSettlement?.isRejectedForFix ? '#dc2626' : '#d97706'};border-radius:10px;padding:9px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div style="font-weight:900;color:${m.selectedSettlement?.isRejectedForFix ? '#991b1b' : '#92400e'};font-size:0.86rem;">
            ${m.selectedSettlement?.isRejectedForFix
              ? `❌ لم يتم اعتماد التسوية (${m.selectedSettlement.code}) بواسطة (${m.selectedSettlement.rejectedBy || 'أحد الشريكين'}) — السبب: «${m.selectedSettlement.rejectionNote || 'يوجد أخطاء للتصحيح'}» — يمكنك التعديل/الحذف الآن ثم الضغط على «🔄 إعادة إرسال للاعتماد».`
              : `🔓 هذه التسوية (${m.selectedSettlement.code}) مفتوحة للتعديل المؤقت بواسطة ${m.selectedSettlement.unlockedBy || 'الشركاء'} — أي إضافة أو حذف سيُعيد حساب الأرصدة المرحّلة لكل التسويات التالية تلقائياً!`}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;" onclick="resubmitAccountsTreasurySettlementForApproval('${m.selectedSettlement.id}')">🔄 إعادة إرسال للاعتماد</button>` : ''}
            ${isPartner ? `
              <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approveAccountsTreasurySettlementByPartner('${m.selectedSettlement.id}')">
                👑✅ إعادة اعتماد وقفل التسوية الآن
              </button>
            ` : ''}
          </div>
        </div>
      ` : ''}

      <!-- KPI Summary Bar matching the Paper Sheet Header -->
      ${(() => {
        const showPendingCards = !isViewingClosed && canAccessPendingTreasuryAdvances(currentUser);
        const pendingAdvTotal = showPendingCards ? getTotalPendingTreasuryAdvancesAmount() : 0;
        const pendingAdvCount = showPendingCards ? getOpenPendingTreasuryAdvances().length : 0;
        const actualCashBalance = +(Number(m.closingBalance || 0) - pendingAdvTotal).toFixed(2);
        return `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:12px;">
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border-right:4px solid #334155;">
          <small style="color:var(--text-muted);font-weight:800;">🏁 الرصيد بعد آخر تسوية (الافتتاحي)</small>
          <div style="font-weight:900;font-size:1.12rem;color:#0f172a;">${fmtMoney(m.openingBalance)}</div>
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border-right:4px solid #16a34a;">
          <small style="color:var(--text-muted);font-weight:800;">➕ إجمالي الاستلام</small>
          <div style="font-weight:900;font-size:1.12rem;color:#16a34a;">${fmtMoney(m.totalReceipts)}</div>
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border-right:4px solid #dc2626;">
          <small style="color:var(--text-muted);font-weight:800;">➖ إجمالي الصرف</small>
          <div style="font-weight:900;font-size:1.12rem;color:#dc2626;">${fmtMoney(m.totalDisbursements)}</div>
        </div>
        <div style="background:linear-gradient(135deg,rgba(15,118,110,0.12),rgba(5,150,105,0.08));padding:10px 12px;border-radius:10px;border:2px solid #0f766e;">
          <small style="color:#065f46;font-weight:900;">💰 ${showPendingCards ? 'الرصيد الدفتري بالخزينة (حسب الحركات)' : 'صافي الرصيد المرحّل بالخزينة'}</small>
          <div style="font-weight:900;font-size:1.2rem;color:#047857;">${fmtMoney(m.closingBalance)}</div>
          ${m.selectedSettlement ? `<small style="font-weight:800;color:${m.selectedSettlement.isPartnerApproved ? '#15803d' : isUnlockedClosed ? '#d97706' : '#b45309'};">${m.selectedSettlement.isPartnerApproved ? `👑 معتمدة نهائياً (${m.selectedSettlement.approvedBy})` : isUnlockedClosed ? '🔓 مفتوحة للتعديل المؤقت' : '⏳ مقفلة بانتظار اعتماد أحد الشريكين'}</small>` : (activeOpenMeta?.fromDate ? `<small style="font-weight:800;color:#0f766e;">📅 الفترة: ${activeOpenMeta.fromDate} ⬅ ${activeOpenMeta.toDate}</small>` : '')}
        </div>
        ${showPendingCards ? `
          <div style="background:linear-gradient(135deg,rgba(245,158,11,0.14),rgba(217,119,6,0.06));padding:10px 12px;border-radius:10px;border:2px solid #d97706;">
            <small style="color:#92400e;font-weight:900;">⏳ الرصيد المعلّق (تحت التسوية)</small>
            <div style="font-weight:900;font-size:1.18rem;color:#b45309;">${fmtMoney(pendingAdvTotal)}</div>
            <small style="font-weight:800;color:#78350f;">${pendingAdvCount > 0 ? `${pendingAdvCount} مبلغ معلّق خارج الدفتر` : 'لا توجد مبالغ معلّقة حالياً'}</small>
          </div>
          <div style="background:linear-gradient(135deg,rgba(2,132,199,0.14),rgba(15,118,110,0.08));padding:10px 12px;border-radius:10px;border:2px solid #0284c7;">
            <small style="color:#0c4a6e;font-weight:900;">💵 الرصيد الفعلي بالخزنة الآن (الدرج)</small>
            <div style="font-weight:900;font-size:1.22rem;color:${actualCashBalance < 0 ? '#dc2626' : '#0369a1'};">${fmtMoney(actualCashBalance)}</div>
            <small style="font-weight:800;color:#0369a1;">الرصيد الدفتري − الرصيد المعلّق</small>
          </div>
        ` : ''}
      </div>
      ${showPendingCards ? renderPendingTreasuryAdvancesPanelHtml(m.closingBalance) : ''}
        `;
      })()}

      ${typeof renderClientCashHandoverPendingBannerHtml === 'function' ? renderClientCashHandoverPendingBannerHtml() : ''}
      ${typeof renderPartnerSalaryParityAlertBannerHtml === 'function' ? renderPartnerSalaryParityAlertBannerHtml() : ''}

      <!-- Quick Entry Form (Visible on Open Settlement OR Unlocked Closed Settlement) -->
      ${showEntryForm ? `
        <form onsubmit="submitAccountsTreasuryTxForm(event)" style="background:var(--bg-card);padding:12px;border-radius:12px;border:1.5px solid ${isUnlockedClosed ? '#d97706' : '#0f766e'};margin-bottom:12px;">
          <input id="at-target-settlement-id" type="hidden" value="${isUnlockedClosed ? m.selectedSettlement.id : ''}" />
          <div style="font-weight:900;color:${isUnlockedClosed ? '#b45309' : '#0f766e'};font-size:0.9rem;margin-bottom:8px;">
            ${isUnlockedClosed
              ? `🔓➕ إضافة حركة جديدة داخل التسوية المفتوحة للتعديل (${m.selectedSettlement.code} — ${m.selectedSettlement.title}):`
              : '➕ تسجيل حركة جديدة في تسوية خزينة مدير الحسابات الجارية (إيداعات بنكية / عهد للمدير الإداري / مصروفات / عملة / قروض / أصول):'}
          </div>
          <div class="at-entry-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">📅 التاريخ</label>
              <input id="at-date" type="date" class="form-control" value="${todayStr()}" required style="font-weight:800;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">نوع الحركة</label>
              <select id="at-direction" class="form-control" style="font-weight:900;" onchange="onTreasuryAnalysisKeyChanged()">
                <option value="out">➖ صرف (خارج من الخزينة)</option>
                <option value="in">➕ استلام (داخل الخزينة)</option>
              </select>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">📂 تحليل المصروفات (التصنيف)</label>
              <select id="at-analysis-key" class="form-control" style="font-weight:900;border-color:#0f766e;" onchange="onTreasuryAnalysisKeyChanged()">
                ${TREASURY_ANALYSIS_CATEGORIES.map(c => `<option value="${c.key}">${c.icon} ${c.label}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">🔢 رقم المستند</label>
              <div class="at-flex-row">
                <input id="at-voucher-no" type="text" class="form-control" value="${nextVoucher}" style="font-weight:900;" />
                <button type="button" class="btn btn-sm btn-outline" style="padding:4px 9px;font-weight:800;" onclick="document.getElementById('at-voucher-no').value='بدون'" title="تعيين بدون مستند">بدون</button>
              </div>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:900;font-size:0.76rem;color:#0f766e;">💰 المبلغ (ج.م) *</label>
              <input id="at-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="المبلغ..." required style="font-weight:900;border:2px solid #0f766e;" />
            </div>

            <!-- Conditional Sub-Fields -->
            <div id="at-exp-sub-box" class="form-group" style="margin:0;grid-column:span 2;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <label style="font-weight:800;font-size:0.76rem;color:#dc2626;margin:0;">📋 البند الفرعي (يدخل أوتوماتيك في نقطة التعادل 540,000 ج):</label>
                ${(typeof canAddCustomExpenseCategory === 'function' && canAddCustomExpenseCategory('accounts_manager', currentUser)) ? `
                  <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#059669;color:#047857;font-weight:900;" onclick="openAddCustomExpenseCategoryModal('accounts_manager', 'at-exp-subcat')">
                    ➕ بند جديد
                  </button>
                ` : ''}
              </div>
              <input id="search-at-exp-subcat" type="text" class="form-control" placeholder="🔍 اكتب أول حرفين للبحث في البنود (مرتب، زراعة، اتصالات...)" oninput="filterExpenseCategorySelectLive('search-at-exp-subcat', 'at-exp-subcat', 'accounts_manager', true)" style="margin:3px 0;padding:4px 8px;font-size:0.76rem;border-color:#0284c7;" autocomplete="off" />
              <small id="search-at-exp-subcat-badge" style="display:block;font-size:0.7rem;"></small>
              <select id="at-exp-subcat" class="form-control" style="font-weight:800;border-color:#dc2626;">
                ${(typeof getAccountsManagerExpenseCategories === 'function' ? getAccountsManagerExpenseCategories() : ACCOUNTS_MANAGER_EXPENSE_CATEGORIES).filter(c => c.key !== 'partners_current').map(c => `<option value="${c.key}">${c.label}</option>`).join('')}
              </select>
            </div>

            <div id="at-custody-target-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#7c3aed;">💼 جهة العهدة (صرف عهدة للمدير الإداري / الشريك أو استلام منها):</label>
              <select id="at-custody-target" class="form-control" style="font-weight:900;border-color:#7c3aed;">
                <option value="admin_manager">💼 المدير الإداري (تغذية عهدة المدير الإداري تلقائياً)</option>
                <option value="abdelmonem">👑 عبد المنعم (عهدة الشريك)</option>
                <option value="wahdan">👑 وهدان (عهدة الشريك)</option>
                <option value="accountant">📋 المحاسب (إسلام / عهدة المحاسب)</option>
                <option value="other">أخرى</option>
              </select>
            </div>

            <div id="at-client-link-box" class="form-group" style="margin:0;grid-column:span 2;display:none;background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;border-radius:8px;padding:7px 9px;">
              <label style="font-weight:900;font-size:0.78rem;color:#0369a1;margin-bottom:4px;display:block;">
                👤 ربط الدفعة بحساب العميل (يُخصم أوتوماتيكياً من مديونية العميل فور الحفظ):
              </label>
              <input id="at-client-search" type="text" class="form-control" placeholder="🔍 ابحث باسم العميل أو الكود (مثل 103 أو محمود عاطف)..." oninput="filterTreasuryClientLinkSelectLive(this.value)" style="margin-bottom:4px;padding:4px 8px;font-size:0.76rem;border-color:#0284c7;" autocomplete="off" />
              <select id="at-client-id" class="form-control" style="font-weight:800;border-color:#0284c7;">
                <option value="">-- اختر العميل لخصم الدفعة من مديونيته أوتوماتيكياً --</option>
                ${(state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar')).map(c => `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}${c.phone ? ' — ' + c.phone : ''}</option>`).join('')}
              </select>
            </div>

            <div id="at-bank-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <label style="font-weight:800;font-size:0.76rem;color:#0f766e;margin:0;">🏦 حساب البنك المسحوب منه / المودع به + رقم الشيك:</label>
                ${canManageCompanyBankAccounts(currentUser) ? `
                  <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="openCompanyBankAccountsModal('at-bank-account-id')">
                    ➕ إدارة حسابات البنوك
                  </button>
                ` : ''}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:3px;">
                <select id="at-bank-account-id" class="form-control" style="flex:1;min-width:200px;font-weight:800;border-color:#0f766e;" onchange="onAtBankAccountChanged()">
                  ${renderCompanyBankAccountOptionsHtml('', true)}
                </select>
                <input id="at-check-no" type="text" class="form-control" style="width:160px;font-weight:900;border-color:#0f766e;" placeholder="🔢 رقم الشيك / الإيصال..." />
              </div>
              <div id="at-bank-fx-box" style="display:none;margin-top:6px;padding:7px 9px;background:rgba(29,78,216,0.08);border:1.5px solid #1d4ed8;border-radius:8px;">
                <label id="at-bank-fx-label" style="font-weight:900;font-size:0.74rem;color:#1d4ed8;display:block;margin-bottom:4px;">💱 أدخل المبلغ بالعملة الأجنبية وسعر الصرف:</label>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <input id="at-bank-fx-amount" type="number" step="0.01" min="0" class="form-control" style="flex:1;min-width:130px;font-weight:900;border-color:#1d4ed8;" placeholder="المبلغ بالعملة ($ / €)" oninput="recalcAtBankFxLive('fx')" />
                  <input id="at-bank-fx-rate" type="number" step="0.01" min="0" class="form-control" style="flex:1;min-width:130px;font-weight:900;border-color:#1d4ed8;" placeholder="سعر الصرف بالجنيه" oninput="recalcAtBankFxLive('fx')" />
                </div>
              </div>
              <input id="at-bank-name" type="text" class="form-control" value="بنك CIB" placeholder="اسم البنك (عند الإدخال اليدوي فقط)..." style="margin-top:4px;font-weight:800;${getCompanyBankAccountsList().length > 0 ? 'display:none;' : ''}" />
              <small id="at-bank-dir-hint" style="color:#0f766e;font-weight:700;display:block;margin-top:2px;">🏦 إيداع بنكي من الخزينة إلى حساب البنك (يُنقص الخزينة ويزيد البنك)</small>
            </div>

            <div id="at-fx-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#059669;">💶 بيانات العملة الأجنبية (لحساب رصيد خزينة العملة):</label>
              <div class="at-flex-row">
                <select id="at-fx-curr" class="form-control" style="flex:0 0 92px;font-weight:900;">
                  <option value="EUR">€ يورو</option>
                  <option value="USD">$ دولار</option>
                </select>
                <input id="at-fx-amount" type="number" step="0.01" min="0" class="form-control" placeholder="المبلغ بالعملة (مثال: 365)" oninput="recalcTreasuryFxEgpLive()" />
                <input id="at-fx-rate" type="number" step="0.01" min="0" class="form-control" placeholder="السعر (مثال: 62)" oninput="recalcTreasuryFxEgpLive()" />
              </div>
            </div>

            <div id="at-loan-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#ea580c;">💳 اسم العامل وعدد شهور الخصم:</label>
              <div class="at-flex-row">
                <input id="at-loan-worker" list="at-loan-workers-list" class="form-control" placeholder="اسم العامل..." style="flex:1 1 auto;font-weight:800;" />
                <datalist id="at-loan-workers-list">
                  ${activeWorkers.map(w => `<option value="${w.name}"></option>`).join('')}
                </datalist>
                <input id="at-loan-months" type="number" min="1" max="36" value="3" class="form-control" style="flex:0 0 95px;font-weight:800;" title="عدد شهور التقسيط" placeholder="شهور" />
              </div>
            </div>

            <div id="at-partner-cur-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#b45309;">🤝 جاري الشريك:</label>
              <select id="at-partner-cur-key" class="form-control" style="font-weight:900;">
                <option value="abdelmonem">👑 عبد المنعم</option>
                <option value="wahdan">👑 وهدان</option>
              </select>
            </div>

            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;">📝 البيان التفصيلي *</label>
              <input id="at-description" type="text" class="form-control" placeholder="مثال: صرف - إيداع بنكي بحساب CIB من المبيعات / أو صرف عهدة للمدير الإداري..." required style="font-weight:700;" />
            </div>
            <div>
              <button type="submit" class="btn btn-success" style="width:100%;font-weight:900;padding:8px;">
                💾 إضافة للتسوية
              </button>
            </div>
          </div>
        </form>
      ` : ''}

      <!-- Official 7-Column Treasury Settlement Table -->
      <div class="table-responsive">
        <table style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>#</th>
              <th>التاريخ</th>
              <th>البيان</th>
              <th>استلام (+)</th>
              <th>صرف (−)</th>
              <th>الرصيد</th>
              <th>رقم المستند</th>
              <th>تحليل المصروفات</th>
              ${(canEdit || isPartner) ? '<th>إجراء</th>' : ''}
            </tr>
          </thead>
          <tbody>
            <tr style="background:rgba(15,23,42,0.06);font-weight:900;">
              <td colspan="5" style="text-align:center;">🏁 الرصيد بعد آخر تسوية (الرصيد الافتتاحي المرحّل)</td>
              <td style="color:#0f172a;font-size:0.9rem;">${fmtMoney(m.openingBalance)}</td>
              <td colspan="${(canEdit || isPartner) ? 3 : 2}">—</td>
            </tr>
            ${m.rows.length === 0 ? `
              <tr><td colspan="${(canEdit || isPartner) ? 9 : 8}" style="text-align:center;padding:18px;color:var(--text-muted);font-weight:700;">لا توجد حركات مسجلة في هذه التسوية بعد.</td></tr>
            ` : m.rows.map(r => {
              const aMeta = getTreasuryAnalysisMeta(r.analysisKey);
              const canDelRow = isPartner || (canEdit && (!r.isSettled || isUnlockedClosed) && !r.isPartnerApproved);
              return `
                <tr>
                  <td><strong>${r.rowIndex}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date || '—'}</strong></td>
                  <td>
                    <strong>${r.description}</strong>
                    ${r.isAutoLinkedClientPayment ? ` <span class="badge badge-info" style="font-size:0.66rem;">🔗 مربوط تلقائياً بالعميل</span>` : ''}
                    ${r.linkedAdminCustodyTxId ? ` <span class="badge" style="background:#7c3aed;color:#fff;font-size:0.66rem;">💼 رُحّل لعهدة الإداري</span>` : ''}
                    ${(r.bankName || r.bankAccountNumber || r.checkNumber) ? `<br/><span class="badge" style="background:#0f766e;color:#fff;font-size:0.68rem;">🏦 ${r.bankName || 'بنك'}${r.bankAccountNumber ? ` | حساب: ${r.bankAccountNumber}` : ''}${r.checkNumber ? ` | شيك/إيصال: ${r.checkNumber}` : ''}</span>` : ''}
                    ${r.fxAmount > 0 ? ` <span class="badge badge-success" style="font-size:0.66rem;">${fmtNum(r.fxAmount, 2)} ${r.fxCurrency} × ${r.fxRate}</span>` : ''}
                  </td>
                  <td style="color:#16a34a;font-weight:900;white-space:nowrap;">${r.receiptAmt > 0 ? fmtMoney(r.receiptAmt) : ''}</td>
                  <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.disbursementAmt > 0 ? fmtMoney(r.disbursementAmt) : ''}</td>
                  <td style="font-weight:900;color:#0f172a;white-space:nowrap;">${fmtMoney(r.runningBalance)}</td>
                  <td><span class="badge" style="background:#e2e8f0;color:#0f172a;font-weight:900;">${r.voucherNo || 'بدون'}</span></td>
                  <td><span class="badge" style="background:${aMeta.color};color:#fff;font-weight:800;">${aMeta.label}</span></td>
                  ${(canEdit || isPartner) ? `
                    <td style="white-space:nowrap;">
                      ${canDelRow ? `
                        <div style="display:inline-flex;gap:4px;align-items:center;">
                          <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;border-color:#d97706;color:#b45309;font-weight:900;" onclick="moveAccountsTreasuryTxToNextSettlement('${r.id}')" title="نقل هذا البيان إلى العهدة/التسوية التالية">⏭️</button>
                          <button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteAccountsTreasuryTx('${r.id}')" title="حذف السطر">🗑️</button>
                        </div>
                      ` : `<span style="font-size:0.7rem;color:var(--text-muted);">🔒 معتمد</span>`}
                    </td>
                  ` : ''}
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr style="background:rgba(15,118,110,0.14);font-weight:900;border-top:2px solid #0f766e;">
              <td colspan="3" style="text-align:center;">الإجمالي (${m.rows.length} حركة)</td>
              <td style="color:#15803d;">${fmtMoney(m.totalReceipts)}</td>
              <td style="color:#b91c1c;">${fmtMoney(m.totalDisbursements)}</td>
              <td style="color:#047857;font-size:0.92rem;">${fmtMoney(m.closingBalance)}</td>
              <td colspan="${(canEdit || isPartner) ? 3 : 2}">صافي الرصيد المرحّل</td>
            </tr>
          </tfoot>
        </table>
      </div>

      ${_acctTreasurySettlementFilter === 'unsettled' && (m.deferredNextTxs || []).length > 0 ? `
        <div style="margin-top:10px;background:rgba(245,158,11,0.1);border:1.5px dashed #d97706;border-radius:10px;padding:10px 12px;">
          <div style="font-weight:900;color:#92400e;font-size:0.86rem;margin-bottom:6px;">
            ⏭️ بنود منقولة/مؤجّلة للعهدة التالية (${m.deferredNextTxs.length} بند) — لن تدخل في تقفيل التسوية الحالية وستنتقل تلقائياً للعهدة الجديدة فور التقفيل:
          </div>
          <div class="table-responsive">
            <table style="font-size:0.78rem;">
              <thead><tr><th>التاريخ</th><th>البيان</th><th>الاتجاه</th><th>المبلغ</th>${(canEdit || isPartner) ? '<th>إجراء</th>' : ''}</tr></thead>
              <tbody>
                ${m.deferredNextTxs.map(d => `
                  <tr>
                    <td><strong>${d.date || '—'}</strong></td>
                    <td><strong>${d.description}</strong></td>
                    <td><span class="badge ${d.direction === 'in' ? 'badge-success' : 'badge-danger'}">${d.direction === 'in' ? 'استلام (+)' : 'صرف (−)'}</span></td>
                    <td style="font-weight:900;">${fmtMoney(d.amount)}</td>
                    ${(canEdit || isPartner) ? `<td><button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;border-color:#0f766e;color:#0f766e;font-weight:800;" onclick="restoreDeferredAccountsTreasuryTx('${d.id}')">↩️ إرجاع للعهدة الحالية</button></td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- 9-Category Analysis Summary -->
      ${m.analysisBreakdown.length > 0 ? `
        <div style="margin-top:12px;background:var(--bg-card);border:1px solid var(--border-color);border-radius:10px;padding:10px 12px;">
          <div style="font-weight:900;color:var(--primary);font-size:0.86rem;margin-bottom:6px;">
            📊 ملخص التحليل المحاسبي لهذه التسوية (التصنيفات الـ 9):
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">
            ${m.analysisBreakdown.map(a => `
              <div style="padding:7px 9px;border-radius:8px;border-right:4px solid ${a.color};background:var(--bg-elevated);font-size:0.76rem;">
                <div style="font-weight:900;color:${a.color};">${a.icon} ${a.label} (${a.count})</div>
                ${a.receipts > 0 ? `<div style="color:#16a34a;font-weight:800;">استلام: +${fmtMoney(a.receipts)}</div>` : ''}
                ${a.disbursements > 0 ? `<div style="color:#dc2626;font-weight:800;">صرف: −${fmtMoney(a.disbursements)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Organized Archive Table of Closed Settlements -->
      ${m.allSettlements.length > 0 ? `
        <div style="margin-top:14px;background:var(--bg-card);border:1.5px solid #0f766e;border-radius:10px;padding:10px 12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <div style="font-weight:900;color:#0f766e;font-size:0.9rem;">
              📚 أرشيف تسويات خزينة مدير الحسابات (${m.allSettlements.length} تسوية مقفلة)
            </div>
            ${isPartner ? `
              <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;color:#7c3aed;border-color:#7c3aed;" onclick="openDeletedSettlementsRestoreModal('accounts_treasury')">
                ♻️ المحذوفات القابلة للاسترجاع (${deletedTreasuryCount})
              </button>
            ` : ''}
          </div>
          <div class="table-responsive">
            <table style="font-size:0.78rem;">
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>العنوان والفترة</th>
                  <th>الحركات</th>
                  <th>الافتتاحي</th>
                  <th>الاستلام (+)</th>
                  <th>الصرف (−)</th>
                  <th>الختامي المرحّل</th>
                  <th>الحالة</th>
                  <th>إجراءات سريعة</th>
                </tr>
              </thead>
              <tbody>
                ${[...m.allSettlements].reverse().map(st => {
                  const isActiveRow = _acctTreasurySettlementFilter === st.id;
                  const statusHtml = st.isPartnerApproved
                    ? `<span class="badge badge-success" style="font-weight:900;">👑🔒 معتمدة (${st.approvedBy || 'الشركاء'})</span>`
                    : st.isUnlockedForEdit
                      ? `<span class="badge" style="background:#d97706;color:#fff;font-weight:900;">🔓 مفتوحة للتعديل</span>`
                      : `<span class="badge badge-warning" style="font-weight:900;">⏳ بانتظار الاعتماد</span>`;
                  return `
                    <tr style="${isActiveRow ? 'background:rgba(15,118,110,0.1);' : ''}">
                      <td><strong>${st.code}</strong></td>
                      <td>
                        <strong>${st.title}</strong><br/>
                        <small style="color:var(--text-muted);font-weight:700;">📅 ${st.fromDate || '—'} ⬅ ${st.toDate || '—'}</small>
                      </td>
                      <td><strong>${st.txCount || 0}</strong></td>
                      <td>${fmtMoney(st.openingBalance)}</td>
                      <td style="color:#16a34a;font-weight:800;">${fmtMoney(st.totalReceipts)}</td>
                      <td style="color:#dc2626;font-weight:800;">${fmtMoney(st.totalDisbursements)}</td>
                      <td style="font-weight:900;color:#047857;">${fmtMoney(st.closingBalance)}</td>
                      <td>${statusHtml}</td>
                      <td>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;">
                          <button type="button" class="btn btn-sm ${isActiveRow ? 'btn-primary' : 'btn-outline'}" style="padding:3px 7px;font-weight:800;" onclick="_acctTreasurySettlementFilter='${st.id}';openAccountsManagerBreakEvenWindowModal('treasury_settlement')">👁️ عرض</button>
                          <button type="button" class="btn btn-sm btn-outline" style="padding:3px 7px;font-weight:800;" onclick="printAccountsTreasurySettlementPdf('${st.id}')">🖨️ PDF</button>
                          ${isPartner && !st.isPartnerApproved ? `<button type="button" class="btn btn-sm btn-success" style="padding:3px 7px;font-weight:800;" onclick="approveAccountsTreasurySettlementByPartner('${st.id}')">👑✅ اعتماد</button>` : ''}
                          ${isPartner ? `<button type="button" class="btn btn-sm" style="padding:3px 7px;background:#d97706;color:#fff;font-weight:800;" onclick="openReopenTreasurySettlementModal('${st.id}')">👑🔓 فك/فتح</button>` : ''}
                          ${isPartner ? `<button type="button" class="btn btn-sm btn-danger" style="padding:3px 7px;font-weight:800;" onclick="openDeleteTreasurySettlementConfirmModal('${st.id}')">🗑️</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function printAccountsTreasurySettlementPdf(scopeFilter = 'unsettled') {
  const safeScope = (!scopeFilter || scopeFilter === 'all') ? 'unsettled' : scopeFilter;
  const m = computeAccountsTreasurySettlementMetrics(safeScope);
  _lastActiveReportGeneratorFn = () => printAccountsTreasurySettlementPdf(safeScope);
  const titleText = m.selectedSettlement
    ? (() => {
        const rawT = String(m.selectedSettlement.title || '').trim();
        const fD = String(m.selectedSettlement.fromDate || '').trim();
        const tD = String(m.selectedSettlement.toDate || '').trim();
        const alreadyHasDates = Boolean(fD && rawT.includes(fD)) || Boolean(tD && rawT.includes(tD));
        return alreadyHasDates
          ? `${rawT} (${m.selectedSettlement.code})`
          : `${rawT} (${m.selectedSettlement.code} — ${fD} ⬅ ${tD})`;
      })()
    : 'تسوية حركة الخزنة الجارية المفتوحة — مدير الحسابات';

  const rowsHtml = m.rows.map(r => `
    <tr>
      <td><strong>${r.date || '—'}</strong></td>
      <td style="text-align:right;"><strong>${r.description}</strong></td>
      <td style="color:#15803d;font-weight:900;">${r.receiptAmt > 0 ? fmtNum(r.receiptAmt, 2) : ''}</td>
      <td style="color:#b91c1c;font-weight:900;">${r.disbursementAmt > 0 ? fmtNum(r.disbursementAmt, 2) : ''}</td>
      <td style="font-weight:900;">${fmtNum(r.runningBalance, 2)}</td>
      <td>${r.voucherNo || 'بدون'}</td>
      <td><strong>${getTreasuryAnalysisMeta(r.analysisKey).label}</strong></td>
    </tr>
  `).join('');

  const analysisRowsHtml = m.analysisBreakdown.map(a => `
    <tr>
      <td><strong>${a.label}</strong></td>
      <td>${a.count}</td>
      <td style="color:#15803d;">${a.receipts > 0 ? fmtMoney(a.receipts) : '—'}</td>
      <td style="color:#b91c1c;">${a.disbursements > 0 ? fmtMoney(a.disbursements) : '—'}</td>
      <td><strong>${fmtMoney(a.net)}</strong></td>
    </tr>
  `).join('');

  triggerOfficialReportPdf(
    `🏦 ${titleText}`,
    `الرصيد بعد آخر تسوية: ${fmtMoney(m.openingBalance)} | إجمالي الاستلام: ${fmtMoney(m.totalReceipts)} | إجمالي الصرف: ${fmtMoney(m.totalDisbursements)} | الرصيد المرحّل: ${fmtMoney(m.closingBalance)}`,
    `
      <div style="display:flex;justify-content:center;margin-bottom:10px;">
        <table class="pdf-report-table" style="width:auto;min-width:320px;margin:0;">
          <tr style="background:#f1f5f9;font-weight:900;">
            <td style="padding:6px 16px;">الرصيد بعد آخر تسوية</td>
            <td style="padding:6px 18px;font-size:15px;color:#0f172a;">${fmtNum(m.openingBalance, 2)} ج.م</td>
          </tr>
        </table>
      </div>
      <table class="pdf-report-table">
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>البيان</th>
            <th>استلام</th>
            <th>صرف</th>
            <th>الرصيد</th>
            <th>رقم المستند</th>
            <th>تحليل المصروفات</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || '<tr><td colspan="7">لا توجد حركات</td></tr>'}</tbody>
        <tfoot>
          <tr style="background:#e2e8f0;font-weight:900;font-size:13px;">
            <td colspan="2">الإجماليات (${m.rows.length} حركة)</td>
            <td style="color:#15803d;">${fmtNum(m.totalReceipts, 2)}</td>
            <td style="color:#b91c1c;">${fmtNum(m.totalDisbursements, 2)}</td>
            <td style="color:#0f172a;">${fmtNum(m.closingBalance, 2)}</td>
            <td colspan="2">الرصيد المرحّل</td>
          </tr>
        </tfoot>
      </table>

      ${analysisRowsHtml ? `
        <h3 style="margin:12px 0 6px 0;">📊 ملخص تحليل المصروفات والحركات:</h3>
        <table class="pdf-report-table">
          <thead><tr><th>التصنيف</th><th>عدد الحركات</th><th>إجمالي الاستلام</th><th>إجمالي الصرف</th><th>الصافي</th></tr></thead>
          <tbody>${analysisRowsHtml}</tbody>
        </table>
      ` : ''}

      <div style="display:flex;justify-content:space-between;gap:12px;margin-top:18px;padding:8px 10px 0 10px;border-top:1px dashed #64748b;font-weight:900;font-size:12px;page-break-inside:avoid;break-inside:avoid;">
        <div>محاسب / ........................</div>
        <div>مدير الحسابات / ........................</div>
        <div>يعتمد / ........................</div>
      </div>
    `,
    true,
    { hideFooterSignatures: true }
  );
}

// ============================================================================
// UI RENDERER 2: PARTNER CUSTODY SETTLEMENTS (م. عبدالمنعم & م. محمد وهدان)
// ============================================================================
function renderPartnerCustodyTabHtml() {
  if (!_partnerCustodySettlementFilter || _partnerCustodySettlementFilter === 'all') {
    _partnerCustodySettlementFilter = 'unsettled';
  }
  const abM = computePartnerCustodyMetrics('abdelmonem', 'unsettled');
  const whM = computePartnerCustodyMetrics('wahdan', 'unsettled');
  const m = computePartnerCustodyMetrics(_partnerCustodySelectedKey, _partnerCustodySettlementFilter);
  const canEdit = canEditOpenPartnerCustody(currentUser);
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const isViewingClosed = Boolean(m.selectedSettlement);
  const isApprovedClosed = Boolean(m.selectedSettlement?.isPartnerApproved);
  const isUnlockedClosed = Boolean(m.selectedSettlement && m.selectedSettlement.isUnlockedForEdit && !m.selectedSettlement.isPartnerApproved);
  const showEntryForm = canEdit && (_partnerCustodySettlementFilter === 'unsettled' || isUnlockedClosed);
  const activeOpenMeta = state?.factoryInfo?.activeOpenPartnerCustodyMeta?.[m.profile.key] || null;
  const deletedPartnerCount = (Array.isArray(state?.deletedSettlementsArchive) ? state.deletedSettlementsArchive : [])
    .filter(a => a && a.archiveType === 'partner_custody').length;
  const totalDeletedCount = (Array.isArray(state?.deletedSettlementsArchive) ? state.deletedSettlementsArchive : []).filter(Boolean).length;
  const headerSubtitle = m.selectedSettlement
    ? `${m.selectedSettlement.code}: ${m.selectedSettlement.title}`
    : _partnerCustodySettlementFilter === 'all'
      ? 'شامل كل الفترات'
      : (activeOpenMeta?.title ? `المفتوحة — ${activeOpenMeta.title}` : 'التسوية المفتوحة');

  return `
    <div style="background:rgba(124,58,237,0.05);border:2px solid #7c3aed;border-radius:14px;padding:12px 14px;margin-bottom:14px;">
      <!-- Partner Switcher Cards (م. عبدالمنعم vs م. محمد وهدان) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:12px;">
        <div onclick="_partnerCustodySelectedKey='abdelmonem';_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView();"
             style="cursor:pointer;padding:11px 14px;border-radius:12px;border:${_partnerCustodySelectedKey === 'abdelmonem' ? '2.5px solid #7c3aed' : '1.5px solid var(--border-color)'};background:${_partnerCustodySelectedKey === 'abdelmonem' ? 'rgba(124,58,237,0.12)' : 'var(--bg-card)'};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <div style="font-weight:900;color:#5b21b6;font-size:0.95rem;">👑 عهدة عبد المنعم</div>
            ${canSetPartnerCustodyOpening('abdelmonem', currentUser) ? `
              <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.72rem;font-weight:900;border-color:#7c3aed;color:#5b21b6;background:#fff;" onclick="event.stopPropagation();openPartnerSetCustodyOpeningModal('abdelmonem', false);">
                🏁 العهدة الافتتاحية
              </button>
            ` : ''}
          </div>
          <div style="font-weight:900;font-size:1.18rem;color:${abM.liveBalance > 0 ? '#dc2626' : '#16a34a'};margin-top:3px;">
            صافي العهدة الحالية: ${fmtMoney(abM.liveBalance)}
          </div>
          <small style="color:var(--text-muted);font-weight:700;">🏁 افتتاحي: ${fmtMoney(abM.initialOpeningBalance)} | حركات مفتوحة: ${abM.openTxsCount} | مقفلة: ${abM.allSettlements.length}</small>
        </div>

        <div onclick="_partnerCustodySelectedKey='wahdan';_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView();"
             style="cursor:pointer;padding:11px 14px;border-radius:12px;border:${_partnerCustodySelectedKey === 'wahdan' ? '2.5px solid #0284c7' : '1.5px solid var(--border-color)'};background:${_partnerCustodySelectedKey === 'wahdan' ? 'rgba(2,132,199,0.12)' : 'var(--bg-card)'};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <div style="font-weight:900;color:#0369a1;font-size:0.95rem;">👑 عهدة وهدان</div>
            ${canSetPartnerCustodyOpening('wahdan', currentUser) ? `
              <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.72rem;font-weight:900;border-color:#0284c7;color:#0369a1;background:#fff;" onclick="event.stopPropagation();openPartnerSetCustodyOpeningModal('wahdan', false);">
                🏁 العهدة الافتتاحية
              </button>
            ` : ''}
          </div>
          <div style="font-weight:900;font-size:1.18rem;color:${whM.liveBalance > 0 ? '#dc2626' : '#16a34a'};margin-top:3px;">
            صافي العهدة الحالية: ${fmtMoney(whM.liveBalance)}
          </div>
          <small style="color:var(--text-muted);font-weight:700;">🏁 افتتاحي: ${fmtMoney(whM.initialOpeningBalance)} | حركات مفتوحة: ${whM.openTxsCount} | مقفلة: ${whM.allSettlements.length}</small>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#5b21b6;font-size:1rem;">
            🤝📋 كشف وتسوية عهدة ${m.profile.title} (${headerSubtitle})
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            يُدخلها الشريك أو المحاسب (تليفون، إنترنت، مصاريف، تحويل للمدير الإداري، رد لمدير الحسابات، تحويل لجاري الشركاء، أو تحويل مباشر للحساب البنكي للشركة) — وبعد اعتماد أحد الشريكين تُقفل نهائياً ضد التعديل!
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" style="background:#0369a1;color:#fff;font-weight:900;" onclick="openPastSettlementsArchiveModal('partner_custody', '${m.profile.key}')">
            📚 اطلاع على تسويات قديمة (${m.allSettlements.length})
          </button>
          ${canSetPartnerCustodyOpening(m.profile.key, currentUser) ? `
            <button type="button" class="btn btn-sm" style="background:#5b21b6;color:#fff;font-weight:900;" onclick="openPartnerSetCustodyOpeningModal('${m.profile.key}', false)">
              🏁 ضبط العهدة الافتتاحية
            </button>
          ` : ''}
          ${canEdit ? `
            <button type="button" class="btn btn-sm btn-success" style="background:#059669;border-color:#059669;font-weight:900;" onclick="openStartNewPartnerCustodySettlementModal('${m.profile.key}')">
              ➕ بدء تسوية جديدة
            </button>
          ` : ''}
          ${canEdit && _partnerCustodySettlementFilter === 'unsettled' && m.rows.length > 0 ? `
            <button type="button" class="btn btn-sm" style="background:#b45309;color:#fff;font-weight:900;" onclick="closePartnerCustodySettlementNow('${m.profile.key}')">
              🔒 تقفيل التسوية وعرضها للاعتماد
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approvePartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
              👑✅ ${isUnlockedClosed ? 'إعادة اعتماد وقفل التسوية' : 'اعتماد التسوية نهائياً (قفل التعديل)'}
            </button>
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="rejectPartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
              ❌ عدم الاعتماد (إرجاع للتصحيح)
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && (m.selectedSettlement?.isRejectedForFix || isUnlockedClosed) && canEdit ? `
            <button type="button" class="btn btn-sm btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;" onclick="resubmitPartnerCustodySettlementForApproval('${m.selectedSettlement.id}')">
              🔄 إعادة إرسال للاعتماد
            </button>
          ` : ''}
          ${isViewingClosed && isPartner && !isUnlockedClosed ? `
            <button type="button" class="btn btn-sm" style="background:#d97706;color:#fff;font-weight:900;" onclick="openReopenPartnerCustodySettlementModal('${m.selectedSettlement.id}')">
              👑🔓 فك الاعتماد / إعادة فتح
            </button>
          ` : ''}
          ${isViewingClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="deletePartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
              👑🗑️ حذف التسوية
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}')">
            🖨️ طباعة PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="sendReportViaWhatsAppImage(() => printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}'))">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;" onclick="sendReportViaWhatsApp(() => printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}'))">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- Organized Scope Selector Bar -->
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:var(--bg-card);padding:7px 10px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:10px;">
        <strong style="font-size:0.78rem;white-space:nowrap;">📂 التنقل بين التسويات:</strong>
        <select class="form-control" style="flex:1;min-width:240px;font-weight:900;border-color:#7c3aed;" onchange="_partnerCustodySettlementFilter=this.value;refreshActivePartnerCustodyView()">
          <option value="unsettled" ${_partnerCustodySettlementFilter === 'unsettled' ? 'selected' : ''}>
            ⏳ التسوية المفتوحة${activeOpenMeta?.title ? ` — ${activeOpenMeta.title}` : ''} (${m.openTxsCount} حركة)
          </option>
          ${m.allSettlements.map(st => `
            <option value="${st.id}" ${_partnerCustodySettlementFilter === st.id ? 'selected' : ''}>
              ${st.isPartnerApproved ? '👑🔒 معتمدة' : st.isUnlockedForEdit ? '🔓 مفتوحة للتعديل' : '⏳🔒 بانتظار الاعتماد'} — ${st.code}: ${st.title} (${st.fromDate} ⬅ ${st.toDate} | ${st.txCount || 0} حركة)
            </option>
          `).join('')}
        </select>
        ${_partnerCustodySettlementFilter !== 'unsettled' ? `
          <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;border-color:#7c3aed;color:#5b21b6;" onclick="_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView()">
            ⏳ الرجوع للمفتوحة
          </button>
        ` : ''}
        ${isPartner ? `
          <button type="button" class="btn btn-sm ${deletedPartnerCount > 0 ? 'btn-warning' : 'btn-outline'}" style="font-weight:900;${deletedPartnerCount > 0 ? 'background:#7c3aed;color:#fff;border-color:#7c3aed;' : ''}" onclick="openDeletedSettlementsRestoreModal('all')">
            ♻️ سلة استرجاع المحذوفة (${totalDeletedCount})
          </button>
        ` : ''}
      </div>

      ${isUnlockedClosed || m.selectedSettlement?.isRejectedForFix ? `
        <div style="background:${m.selectedSettlement?.isRejectedForFix ? 'rgba(220,38,38,0.12)' : 'rgba(217,119,6,0.12)'};border:2px solid ${m.selectedSettlement?.isRejectedForFix ? '#dc2626' : '#d97706'};border-radius:10px;padding:9px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div style="font-weight:900;color:${m.selectedSettlement?.isRejectedForFix ? '#991b1b' : '#92400e'};font-size:0.86rem;">
            ${m.selectedSettlement?.isRejectedForFix
              ? `❌ لم يتم اعتماد تسوية عهدة ${m.profile.name} (${m.selectedSettlement.code}) بواسطة (${m.selectedSettlement.rejectedBy || 'أحد الشريكين'}) — السبب: «${m.selectedSettlement.rejectionNote || 'يوجد أخطاء للتصحيح'}» — يمكنك التعديل/الحذف الآن ثم الضغط على «🔄 إعادة إرسال للاعتماد».`
              : `🔓 تسوية عهدة ${m.profile.name} (${m.selectedSettlement.code}) مفتوحة للتعديل المؤقت بواسطة ${m.selectedSettlement.unlockedBy || 'الشركاء'}!`}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${canEdit ? `<button type="button" class="btn btn-sm btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;" onclick="resubmitPartnerCustodySettlementForApproval('${m.selectedSettlement.id}')">🔄 إعادة إرسال للاعتماد</button>` : ''}
            ${isPartner ? `
              <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approvePartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
                👑✅ إعادة اعتماد وقفل التسوية الآن
              </button>
            ` : ''}
          </div>
        </div>
      ` : ''}

      ${typeof renderClientCashHandoverPendingBannerHtml === 'function' ? renderClientCashHandoverPendingBannerHtml() : ''}
      ${typeof renderPartnerSalaryParityAlertBannerHtml === 'function' ? renderPartnerSalaryParityAlertBannerHtml() : ''}

      <!-- Partner Custody Entry Form (Open Settlement OR Unlocked Closed Settlement) -->
      ${showEntryForm ? `
        <form onsubmit="submitPartnerCustodyTxForm(event, '${m.profile.key}')" style="background:var(--bg-card);padding:12px;border-radius:12px;border:1.5px solid ${isUnlockedClosed ? '#d97706' : '#7c3aed'};margin-bottom:12px;">
          <input id="pc-target-settlement-id" type="hidden" value="${isUnlockedClosed ? m.selectedSettlement.id : ''}" />
          <div style="font-weight:900;color:${isUnlockedClosed ? '#b45309' : '#5b21b6'};font-size:0.88rem;margin-bottom:8px;">
            ${isUnlockedClosed
              ? `🔓➕ إضافة بند داخل التسوية المفتوحة للتعديل (${m.selectedSettlement.code} — ${m.selectedSettlement.title}):`
              : `➕ تسجيل بند تسوية على عهدة ${m.profile.name} (يدخلها المحاسب أو الإدارة):`}
          </div>
          <div class="pc-entry-grid">
            <div class="form-group">
              <label style="font-weight:800;font-size:0.76rem;">📅 التاريخ</label>
              <input id="pc-date" type="date" class="form-control" value="${todayStr()}" required style="font-weight:800;" />
            </div>
            <div class="form-group">
              <label style="font-weight:800;font-size:0.76rem;">اتجاه الحركة</label>
              <select id="pc-direction" class="form-control" style="font-weight:900;" onchange="onPartnerCustodyOutTypeChanged()">
                <option value="out">➖ تسوية / منصرف من عهدة الشريك</option>
                <option value="in">➕ وارد إضافي إلى عهدة الشريك</option>
              </select>
            </div>
            <div id="pc-out-type-box" class="form-group" style="grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#5b21b6;">📂 نوع التسوية / التحويل</label>
              <select id="pc-out-type" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="onPartnerCustodyOutTypeChanged()">
                ${PARTNER_CUSTODY_OUT_TYPES.map(t => {
                  const otherP = m.profile.key === 'abdelmonem' ? OFFICIAL_PARTNERS_MAP.wahdan : OFFICIAL_PARTNERS_MAP.abdelmonem;
                  let lbl = t.label;
                  if (t.key === 'to_other_partner') {
                    lbl = `🤝 تحويل من عهدة ${m.profile.title} ⬅ عهدة ${otherP.title}`;
                  } else if (t.key === 'bank_to_other_partner') {
                    lbl = `🏛️➡️🤝 تحويل من بنك الشركة ⬅ عهدة ${otherP.title}`;
                  }
                  return `<option value="${t.key}">${lbl}</option>`;
                }).join('')}
              </select>
              <small id="pc-other-partner-note" style="display:none;margin-top:4px;padding:5px 8px;border-radius:7px;background:rgba(2,132,199,0.09);border:1px solid #38bdf8;color:#0369a1;font-weight:800;line-height:1.45;"></small>
            </div>
            <div id="pc-exp-sub-box" class="form-group" style="grid-column:span 2;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <label style="font-weight:800;font-size:0.76rem;color:#dc2626;margin:0;">📋 بند المصروف (نقطة التعادل):</label>
                ${(typeof canAddCustomExpenseCategory === 'function' && canAddCustomExpenseCategory('accounts_manager', currentUser)) ? `
                  <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#7c3aed;color:#5b21b6;font-weight:900;flex-shrink:0;" onclick="openAddCustomExpenseCategoryModal('accounts_manager', 'pc-exp-subcat')">
                    ➕ بند جديد
                  </button>
                ` : ''}
              </div>
              <input id="search-pc-exp-subcat" type="text" class="form-control" placeholder="🔍 اكتب أول حرفين للبحث في البنود..." oninput="filterExpenseCategorySelectLive('search-pc-exp-subcat', 'pc-exp-subcat', 'accounts_manager', true)" style="margin:3px 0;padding:4px 8px;font-size:0.76rem;border-color:#0284c7;" autocomplete="off" />
              <small id="search-pc-exp-subcat-badge" style="display:block;font-size:0.7rem;"></small>
              <select id="pc-exp-subcat" class="form-control" style="font-weight:800;">
                ${(typeof getAccountsManagerExpenseCategories === 'function' ? getAccountsManagerExpenseCategories() : ACCOUNTS_MANAGER_EXPENSE_CATEGORIES).filter(c => c.key !== 'partners_current').map(c => `<option value="${c.key}" ${c.key === 'telecom_internet' ? 'selected' : ''}>${c.label}</option>`).join('')}
              </select>
            </div>
            <div id="pc-customs-agency-box" class="form-group" style="grid-column:span 2;display:none;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
                <label style="font-weight:800;font-size:0.76rem;color:#0369a1;margin:0;">🚢 اختر شركة التخليص الجمركي (تظهر أوتوماتيك في كشف حسابها):</label>
                ${typeof openAddCustomsAgencyModal === 'function' ? `<button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#0369a1;color:#0369a1;font-weight:900;flex-shrink:0;" onclick="openAddCustomsAgencyModal('pc-customs-agency-id')">➕ شركة تخليص</button>` : ''}
              </div>
              <select id="pc-customs-agency-id" class="form-control" style="font-weight:900;border-color:#0369a1;">
                ${typeof renderCustomsAgencyOptionsHtml === 'function' ? renderCustomsAgencyOptionsHtml('', false) : ''}
              </select>
            </div>
            <div id="pc-in-method-box" class="form-group" style="grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#0f766e;">💳 مصدر / طريقة استلام العهدة:</label>
              <select id="pc-in-method" class="form-control" style="font-weight:900;border-color:#0f766e;" onchange="onPartnerCustodyOutTypeChanged()">
                <option value="cash">💵 نقدي / تحويل عادي</option>
                <option value="bank_transfer">🏛️ تحويل من حساب بنكي للشركة (يُخصم من البنك)</option>
                <option value="bank_check">📝 شيك مسحوب من حساب بنكي للشركة (يُخصم من البنك)</option>
              </select>
            </div>
            <div id="pc-in-target-partner-box" class="form-group" style="grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#0369a1;">👤 إلى عهدة أي شريك (المستلم):</label>
              <select id="pc-in-target-partner" class="form-control" style="font-weight:900;border-color:#0284c7;">
                ${(() => {
                  const otherP = m.profile.key === 'abdelmonem' ? OFFICIAL_PARTNERS_MAP.wahdan : OFFICIAL_PARTNERS_MAP.abdelmonem;
                  return `
                    <option value="${m.profile.key}" selected>👤 ${m.profile.name} (صاحب التسوية الحالية)</option>
                    <option value="${otherP.key}">🤝 ${otherP.name} (الشريك الثاني)</option>
                  `;
                })()}
              </select>
            </div>
            <div id="pc-bank-box" class="form-group" style="grid-column:span 2;display:none;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <label id="pc-bank-box-label" style="font-weight:800;font-size:0.76rem;color:#0f766e;margin:0;">🏛️ الحساب البنكي للشركة + رقم الشيك / التحويل:</label>
                ${canManageCompanyBankAccounts(currentUser) ? `
                  <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#0f766e;color:#0f766e;font-weight:900;flex-shrink:0;" onclick="openCompanyBankAccountsModal('pc-bank-account-id')">
                    ➕ حساب بنكي
                  </button>
                ` : ''}
              </div>
              <div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:6px;margin-top:3px;">
                <select id="pc-bank-account-id" class="form-control" style="font-weight:800;border-color:#0f766e;" onchange="const m=document.getElementById('pc-bank-name');if(m)m.style.display=(this.value==='__manual__'||!this.value)?'block':'none';">
                  ${renderCompanyBankAccountOptionsHtml('', true)}
                </select>
                <input id="pc-check-no" type="text" class="form-control" style="font-weight:900;border-color:#0f766e;" placeholder="🔢 رقم الشيك / التحويل..." />
              </div>
              <input id="pc-bank-name" type="text" class="form-control" value="بنك CIB — حساب الشركة" placeholder="اسم البنك (يدوي)..." style="margin-top:4px;font-weight:800;border-color:#0f766e;${getCompanyBankAccountsList().length > 0 ? 'display:none;' : ''}" />
            </div>
            <div class="form-group">
              <label style="font-weight:900;font-size:0.76rem;color:#5b21b6;">💰 المبلغ (ج.م) *</label>
              <input id="pc-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="المبلغ..." required style="font-weight:900;border:2px solid #7c3aed;" />
            </div>
            <div class="form-group">
              <label style="font-weight:800;font-size:0.76rem;">🔢 رقم الإيصال / المستند</label>
              <input id="pc-voucher" type="text" class="form-control" value="بدون" />
            </div>
            <div class="form-group" style="grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;">📝 البيان التفصيلي *</label>
              <input id="pc-desc" type="text" class="form-control" placeholder="مثال: فاتورة تليفون وإنترنت المصنع / أو تحويل للحساب البنكي للشركة..." required />
            </div>
            <div>
              <button type="submit" class="btn btn-primary" style="width:100%;background:#7c3aed;border-color:#7c3aed;font-weight:900;padding:8px;">
                💾 تسجيل بالتسوية
              </button>
            </div>
          </div>
        </form>
      ` : ''}

      <!-- Partner Custody Ledger Table -->
      <div class="table-responsive">
        <table style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>#</th>
              <th>التاريخ</th>
              <th>نوع الحركة / التحويل</th>
              <th>البيان</th>
              <th>وارد للعهدة (+)</th>
              <th>تسوية / منصرف (−)</th>
              <th>صافي الرصيد</th>
              <th>المستند</th>
              <th>بواسطة</th>
              ${(canEdit || isPartner) ? '<th>إجراء</th>' : ''}
            </tr>
          </thead>
          <tbody>
            <tr style="background:rgba(124,58,237,0.08);font-weight:900;">
              <td colspan="6" style="text-align:center;">
                ${(!m.latestClosed || _partnerCustodySettlementFilter === 'all' || (m.selectedSettlement && m.allSettlements[0]?.id === m.selectedSettlement.id))
                  ? `🏁 العهدة الافتتاحية لـ ${m.profile.name}${getPartnerCustodyOpeningMeta(m.profile.key)?.note ? ` (${getPartnerCustodyOpeningMeta(m.profile.key).note})` : ''}`
                  : `🏁 رصيد عهدة ${m.profile.name} المرحّل من التسوية السابقة`}
              </td>
              <td>${fmtMoney(m.openingBalance)}</td>
              <td colspan="${(canEdit || isPartner) ? 3 : 2}">
                ${canSetPartnerCustodyOpening(m.profile.key, currentUser) ? `<button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;font-weight:900;border-color:#7c3aed;color:#5b21b6;" onclick="openPartnerSetCustodyOpeningModal('${m.profile.key}', false)">✏️ تعديل الافتتاحي</button>` : '—'}
              </td>
            </tr>
            ${m.rows.length === 0 ? `
              <tr><td colspan="${(canEdit || isPartner) ? 10 : 9}" style="text-align:center;padding:18px;color:var(--text-muted);font-weight:700;">لا توجد حركات مسجلة في هذه الفترة لعهدة ${m.profile.name}.</td></tr>
            ` : m.rows.map(r => {
              const canModifyRow = canCurrentUserModifyPartnerCustodyTx(r);
              return `
                <tr>
                  <td><strong>${r.rowIndex}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date || '—'}</strong></td>
                  <td>
                    <span class="badge ${r.direction === 'in' ? 'badge-info' : r.txType === 'to_company_bank' ? 'badge-success' : 'badge-warning'}" style="font-weight:800;">
                      ${r.txTypeLabel || (r.direction === 'in' ? 'وارد عهدة' : 'منصرف عهدة')}
                    </span>
                    ${(r.bankName || r.bankAccountNumber || r.checkNumber) ? `<br/><small style="color:#0f766e;font-weight:800;">🏛️ ${r.bankName || 'بنك'}${r.bankAccountNumber ? ` | حساب: ${r.bankAccountNumber}` : ''}${r.checkNumber ? ` | شيك/تحويل: ${r.checkNumber}` : ''}</small>` : ''}
                  </td>
                  <td><strong>${r.description}</strong></td>
                  <td style="color:#0284c7;font-weight:900;">${r.inAmt > 0 ? fmtMoney(r.inAmt) : ''}</td>
                  <td style="color:#16a34a;font-weight:900;">${r.outAmt > 0 ? fmtMoney(r.outAmt) : ''}</td>
                  <td style="font-weight:900;color:${r.runningBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(r.runningBalance)}</td>
                  <td>${r.voucherNo || 'بدون'}</td>
                  <td><small>${r.createdBy || 'المحاسب'}</small></td>
                  ${(canEdit || isPartner) ? `
                    <td style="white-space:nowrap;">
                      ${canModifyRow ? `
                        <div style="display:inline-flex;gap:4px;align-items:center;">
                          <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;border-color:#d97706;color:#b45309;font-weight:900;" title="نقل هذا البيان إلى العهدة/التسوية التالية" onclick="movePartnerCustodyTxToNextSettlement('${r.id}')">⏭️</button>
                          <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;border-color:#0284c7;color:#0369a1;font-weight:900;" title="تعديل البند بالكامل (التاريخ / الاتجاه / البنك / المبلغ / البيان)" onclick="openEditPartnerCustodyTxModal('${r.id}')">✏️</button>
                          <button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" title="حذف البند وعكس أثره" onclick="deletePartnerCustodyTx('${r.id}')">🗑️</button>
                        </div>
                      ` : `<span style="font-size:0.7rem;color:var(--text-muted);">🔒 معتمد</span>`}
                    </td>
                  ` : ''}
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr style="background:rgba(124,58,237,0.14);font-weight:900;border-top:2px solid #7c3aed;">
              <td colspan="4" style="text-align:center;">الإجمالي (${m.rows.length} حركة)</td>
              <td style="color:#0284c7;">${fmtMoney(m.totalIn)}</td>
              <td style="color:#15803d;">${fmtMoney(m.totalOut)}</td>
              <td style="color:${m.closingBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(m.closingBalance)}</td>
              <td colspan="${(canEdit || isPartner) ? 3 : 2}">صافي العهدة المتبقية طرف ${m.profile.name}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      ${_partnerCustodySettlementFilter === 'unsettled' && (m.deferredNextTxs || []).length > 0 ? `
        <div style="margin-top:10px;background:rgba(245,158,11,0.1);border:1.5px dashed #d97706;border-radius:10px;padding:10px 12px;">
          <div style="font-weight:900;color:#92400e;font-size:0.86rem;margin-bottom:6px;">
            ⏭️ بنود منقولة/مؤجّلة لعهدة ${m.profile.name} التالية (${m.deferredNextTxs.length} بند) — لن تدخل في تقفيل التسوية الحالية وستدخل تلقائياً في التسوية الجديدة فور التقفيل:
          </div>
          <div class="table-responsive">
            <table style="font-size:0.78rem;">
              <thead><tr><th>التاريخ</th><th>البيان</th><th>الاتجاه</th><th>المبلغ</th>${(canEdit || isPartner) ? '<th>إجراء</th>' : ''}</tr></thead>
              <tbody>
                ${m.deferredNextTxs.map(d => `
                  <tr>
                    <td><strong>${d.date || '—'}</strong></td>
                    <td><strong>${d.description}</strong></td>
                    <td><span class="badge ${d.direction === 'in' ? 'badge-info' : 'badge-warning'}">${d.direction === 'in' ? 'وارد (+)' : 'منصرف (−)'}</span></td>
                    <td style="font-weight:900;">${fmtMoney(d.amount)}</td>
                    ${(canEdit || isPartner) ? `<td><button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;border-color:#7c3aed;color:#5b21b6;font-weight:800;" onclick="restoreDeferredPartnerCustodyTx('${d.id}')">↩️ إرجاع للعهدة الحالية</button></td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <!-- Organized Archive Table for Partner Custody Closed Settlements -->
      ${m.allSettlements.length > 0 ? `
        <div style="margin-top:14px;background:var(--bg-card);border:1.5px solid #7c3aed;border-radius:10px;padding:10px 12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <div style="font-weight:900;color:#5b21b6;font-size:0.9rem;">
              📚 أرشيف تسويات عهدة ${m.profile.name} (${m.allSettlements.length} تسوية مقفلة)
            </div>
            ${isPartner ? `
              <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;color:#7c3aed;border-color:#7c3aed;" onclick="openDeletedSettlementsRestoreModal('partner_custody')">
                ♻️ المحذوفات القابلة للاسترجاع (${deletedPartnerCount})
              </button>
            ` : ''}
          </div>
          <div class="table-responsive">
            <table style="font-size:0.78rem;">
              <thead>
                <tr>
                  <th>الكود</th>
                  <th>العنوان والفترة</th>
                  <th>الحركات</th>
                  <th>الافتتاحي</th>
                  <th>الوارد (+)</th>
                  <th>التسويات (−)</th>
                  <th>المتبقي المرحّل</th>
                  <th>الحالة</th>
                  <th>إجراءات سريعة</th>
                </tr>
              </thead>
              <tbody>
                ${[...m.allSettlements].reverse().map(st => {
                  const isActiveRow = _partnerCustodySettlementFilter === st.id;
                  const statusHtml = st.isPartnerApproved
                    ? `<span class="badge badge-success" style="font-weight:900;">👑🔒 معتمدة (${st.approvedBy || 'الشركاء'})</span>`
                    : st.isUnlockedForEdit
                      ? `<span class="badge" style="background:#d97706;color:#fff;font-weight:900;">🔓 مفتوحة للتعديل</span>`
                      : `<span class="badge badge-warning" style="font-weight:900;">⏳ بانتظار الاعتماد</span>`;
                  return `
                    <tr style="${isActiveRow ? 'background:rgba(124,58,237,0.1);' : ''}">
                      <td><strong>${st.code}</strong></td>
                      <td>
                        <strong>${st.title}</strong><br/>
                        <small style="color:var(--text-muted);font-weight:700;">📅 ${st.fromDate || '—'} ⬅ ${st.toDate || '—'}</small>
                      </td>
                      <td><strong>${st.txCount || 0}</strong></td>
                      <td>${fmtMoney(st.openingBalance)}</td>
                      <td style="color:#0284c7;font-weight:800;">${fmtMoney(st.totalIn)}</td>
                      <td style="color:#15803d;font-weight:800;">${fmtMoney(st.totalOut)}</td>
                      <td style="font-weight:900;color:${st.closingBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(st.closingBalance)}</td>
                      <td>${statusHtml}</td>
                      <td>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;">
                          <button type="button" class="btn btn-sm ${isActiveRow ? 'btn-primary' : 'btn-outline'}" style="padding:3px 7px;font-weight:800;" onclick="_partnerCustodySettlementFilter='${st.id}';refreshActivePartnerCustodyView()">👁️ عرض</button>
                          <button type="button" class="btn btn-sm btn-outline" style="padding:3px 7px;font-weight:800;" onclick="printPartnerCustodySettlementPdf('${m.profile.key}', '${st.id}')">🖨️ PDF</button>
                          ${isPartner && !st.isPartnerApproved ? `<button type="button" class="btn btn-sm btn-success" style="padding:3px 7px;font-weight:800;" onclick="approvePartnerCustodySettlementByPartner('${st.id}')">👑✅ اعتماد</button>` : ''}
                          ${isPartner ? `<button type="button" class="btn btn-sm" style="padding:3px 7px;background:#d97706;color:#fff;font-weight:800;" onclick="openReopenPartnerCustodySettlementModal('${st.id}')">👑🔓 فك/فتح</button>` : ''}
                          ${isPartner ? `<button type="button" class="btn btn-sm btn-danger" style="padding:3px 7px;font-weight:800;" onclick="deletePartnerCustodySettlementByPartner('${st.id}')">🗑️</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function openPartnerCustodyStandaloneModal(partnerKey = '', scopeFilter = '') {
  if (!canAccessPartnerCustodyWindow(currentUser)) {
    alert('⛔ هذه الشاشة متاحة للمحاسب ومدير الحسابات والشركاء فقط.');
    return;
  }
  if (partnerKey) _partnerCustodySelectedKey = partnerKey;
  if (scopeFilter) _partnerCustodySettlementFilter = scopeFilter;
  _partnerCustodyStandaloneOpen = true;

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  modalRoot.innerHTML = `
    <div id="partner-custody-standalone-modal" class="modal-backdrop" onclick="if(event.target===this){_partnerCustodyStandaloneOpen=false;closeModal();}">
      <div class="modal-box" style="max-width:1180px;">
        <div class="card-header" style="border-bottom:2.5px solid #7c3aed;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#5b21b6;font-size:1.1rem;">
              👤🤝 منظومة تسويات عهد الشركاء (م. عبدالمنعم & م. محمد وهدان)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              تسجيل تسويات العهد (تليفون، إنترنت، مصاريف، تحويل للإداري، رد لمدير الحسابات، جاري شركاء، أو تحويل مباشر للحساب البنكي للشركة) وطباعتها لعرضها واعتمادها
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="_partnerCustodyStandaloneOpen=false;closeModal();">✕ إغلاق</button>
        </div>
        ${renderPartnerCustodyTabHtml()}
      </div>
    </div>
  `;
}

function printPartnerCustodySettlementPdf(partnerKey = 'abdelmonem', scopeFilter = 'unsettled') {
  const safeScope = (!scopeFilter || scopeFilter === 'all') ? 'unsettled' : scopeFilter;
  const m = computePartnerCustodyMetrics(partnerKey, safeScope);
  _lastActiveReportGeneratorFn = () => printPartnerCustodySettlementPdf(partnerKey, safeScope);
  const titleText = m.selectedSettlement
    ? (() => {
        const rawT = String(m.selectedSettlement.title || '').trim();
        const fD = String(m.selectedSettlement.fromDate || '').trim();
        const tD = String(m.selectedSettlement.toDate || '').trim();
        const alreadyHasDates = Boolean(fD && rawT.includes(fD)) || Boolean(tD && rawT.includes(tD));
        return alreadyHasDates
          ? `${rawT} (${m.selectedSettlement.code})`
          : `${rawT} (${m.selectedSettlement.code} — ${fD} ⬅ ${tD})`;
      })()
    : `كشف تسوية عهدة ${m.profile.title} (المفتوحة)`;

  const rowsHtml = m.rows.map(r => `
    <tr>
      <td>${r.rowIndex}</td>
      <td><strong>${r.date || '—'}</strong></td>
      <td>${r.txTypeLabel || ''}${r.bankName ? ` (${r.bankName})` : ''}</td>
      <td style="text-align:right;"><strong>${r.description}</strong></td>
      <td style="color:#0284c7;font-weight:900;">${r.inAmt > 0 ? fmtMoney(r.inAmt) : ''}</td>
      <td style="color:#15803d;font-weight:900;">${r.outAmt > 0 ? fmtMoney(r.outAmt) : ''}</td>
      <td style="font-weight:900;">${fmtMoney(r.runningBalance)}</td>
      <td>${r.voucherNo || 'بدون'}</td>
    </tr>
  `).join('');

  triggerOfficialReportPdf(
    `🤝 ${titleText}`,
    `الرصيد المرحّل السابق: ${fmtMoney(m.openingBalance)} | إجمالي الوارد: ${fmtMoney(m.totalIn)} | إجمالي التسويات والمنصرف: ${fmtMoney(m.totalOut)} | صافي العهدة المتبقية: ${fmtMoney(m.closingBalance)}`,
    `
      <table class="pdf-report-table">
        <thead>
          <tr>
            <th>#</th><th>التاريخ</th><th>التصنيف / الجهة</th><th>البيان</th><th>وارد (+)</th><th>منصرف / تسوية (−)</th><th>الرصيد</th><th>المستند</th>
          </tr>
        </thead>
        <tbody>
          <tr style="background:#f1f5f9;font-weight:900;">
            <td colspan="6">${(!m.latestClosed || scopeFilter === 'all' || (m.selectedSettlement && m.allSettlements[0]?.id === m.selectedSettlement.id)) ? 'العهدة الافتتاحية' : 'الرصيد المرحّل من التسوية السابقة'}</td>
            <td>${fmtMoney(m.openingBalance)}</td>
            <td>—</td>
          </tr>
          ${rowsHtml || '<tr><td colspan="8">لا توجد حركات</td></tr>'}
        </tbody>
        <tfoot>
          <tr style="background:#ede9fe;font-weight:900;">
            <td colspan="4">الإجمالي (${m.rows.length} حركة)</td>
            <td>${fmtMoney(m.totalIn)}</td>
            <td>${fmtMoney(m.totalOut)}</td>
            <td>${fmtMoney(m.closingBalance)}</td>
            <td>المتبقي</td>
          </tr>
        </tfoot>
      </table>

      <div style="display:flex;justify-content:space-between;gap:12px;margin-top:18px;padding:8px 10px 0 10px;border-top:1px dashed #64748b;font-weight:900;font-size:12px;page-break-inside:avoid;break-inside:avoid;">
        <div>إعداد المحاسب / ......................</div>
        <div>مراجعة مدير الحسابات / ......................</div>
        <div>اعتماد ${m.profile.name} / ......................</div>
      </div>
    `,
    false,
    { hideFooterSignatures: true }
  );
}

// ============================================================================
// UI RENDERER 3: INDEPENDENT FOLLOW-UP LEDGERS TAB (كشوف المتابعة المستقلة)
// ============================================================================
function renderFollowUpLedgersTabHtml() {
  const f = computeIndependentFollowUpLedgers();
  const canEdit = canEditAccountsTreasurySettlement(currentUser);

  return `
    <div style="background:rgba(2,132,199,0.05);border:2px solid #0284c7;border-radius:14px;padding:12px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#0369a1;font-size:1.02rem;">
            📊 كشوف المتابعة المستقلة (مربوطة أوتوماتيكياً بتسويات مدير الحسابات وعهد الشركاء بدون تكرار إدخال)
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            متابعة منفصلة لأرصدة عهد الشركاء، البنوك، قروض العمال، خزينة العملة الأجنبية، الشركات الشقيقة، والأصول
          </small>
        </div>
        <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printFollowUpLedgerPdf('${_followUpLedgerSubTab}')">
          🖨️ طباعة الكشف الحالي PDF
        </button>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'partners_custody' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='partners_custody';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          👤 عهد الشركاء (م. عبدالمنعم: ${fmtMoney(f.abdelmonemCustody.liveBalance)} | م. وهدان: ${fmtMoney(f.wahdanCustody.liveBalance)})
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'bank' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='bank';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          🏦 كشف البنوك والفيزا (${f.bankRows.length} حركة)
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'customs_agencies' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;${_followUpLedgerSubTab === 'customs_agencies' ? '' : 'border-color:#0369a1;color:#0369a1;'}" onclick="_followUpLedgerSubTab='customs_agencies';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          🚢 شركات التخليص الجمركي (${typeof computeCustomsAgenciesLedger === 'function' ? computeCustomsAgenciesLedger().agencies.length : 0})
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'pallet_deposit_vault' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;${_followUpLedgerSubTab === 'pallet_deposit_vault' ? 'background:#7c3aed;border-color:#7c3aed;' : 'border-color:#7c3aed;color:#5b21b6;'}" onclick="_followUpLedgerSubTab='pallet_deposit_vault';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          🛡️ خزنة تأمين الطبالي (${typeof computePalletDepositVaultMetrics === 'function' ? fmtMoney(computePalletDepositVaultMetrics().liveVaultBalance) : '0 ج.م'})
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'worker_loans' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='worker_loans';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          💳 قروض العمال (متبقي: ${fmtMoney(f.totalLoansRemaining)})
        </button>
        ${(typeof canAccessFxCurrencyVault === 'function' && canAccessFxCurrencyVault(currentUser)) ? (() => {
          const fxM = typeof computeFxCurrencyVaultMetrics === 'function' ? computeFxCurrencyVaultMetrics() : null;
          const fxBadgeTxt = fxM ? fxM.summaries.filter(x => x.code === 'USD' || x.code === 'EUR' || x.liveBalance !== 0).map(x => `${fmtNum(x.liveBalance, 2)} ${x.code}`).join(' | ') : (f.fxSummaryList.map(x => `${fmtNum(x.netFx, 2)} ${x.currency}`).join(' | ') || '0');
          return `
            <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'fx_vault' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;${_followUpLedgerSubTab === 'fx_vault' ? 'background:#059669;border-color:#059669;' : 'border-color:#059669;color:#047857;'}" onclick="_followUpLedgerSubTab='fx_vault';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
              💶 خزنة العملات (${fxBadgeTxt || '0'})
            </button>
          `;
        })() : ''}
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'sister_companies' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='sister_companies';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          🏢 الشركات الشقيقة (${fmtMoney(f.sisterNet)})
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'assets' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='assets';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          🪵 الأصول (${fmtMoney(f.assetTotalOut)})
        </button>
      </div>

      ${_followUpLedgerSubTab === 'partners_custody' ? `
        <div class="table-responsive">
          <table>
            <thead><tr><th>الشريك</th><th>العهدة الافتتاحية</th><th>إجمالي الوارد للعهدة</th><th>إجمالي المسوّى / المردود</th><th>صافي العهدة المتبقية طرفه</th><th>إجراء</th></tr></thead>
            <tbody>
              <tr>
                <td><strong>👑 عبد المنعم</strong></td>
                <td style="color:#5b21b6;font-weight:900;">${fmtMoney(f.abdelmonemCustody.initialOpeningBalance)}</td>
                <td style="color:#0284c7;font-weight:800;">${fmtMoney(f.abdelmonemCustody.totalIn)}</td>
                <td style="color:#16a34a;font-weight:800;">${fmtMoney(f.abdelmonemCustody.totalOut)}</td>
                <td style="font-weight:900;color:${f.abdelmonemCustody.liveBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(f.abdelmonemCustody.liveBalance)}</td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-primary" onclick="_partnerCustodySelectedKey='abdelmonem';_partnerCustodySettlementFilter='unsettled';openPartnerCustodyForCurrentUser('abdelmonem', 'unsettled')">📂 فتح تسوية عبد المنعم</button>
                    ${canSetPartnerCustodyOpening('abdelmonem', currentUser) ? `<button type="button" class="btn btn-sm btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="openPartnerSetCustodyOpeningModal('abdelmonem', true)">🏁 عهدة افتتاحية</button>` : ''}
                  </div>
                </td>
              </tr>
              <tr>
                <td><strong>👑 وهدان</strong></td>
                <td style="color:#5b21b6;font-weight:900;">${fmtMoney(f.wahdanCustody.initialOpeningBalance)}</td>
                <td style="color:#0284c7;font-weight:800;">${fmtMoney(f.wahdanCustody.totalIn)}</td>
                <td style="color:#16a34a;font-weight:800;">${fmtMoney(f.wahdanCustody.totalOut)}</td>
                <td style="font-weight:900;color:${f.wahdanCustody.liveBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(f.wahdanCustody.liveBalance)}</td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-primary" onclick="_partnerCustodySelectedKey='wahdan';_partnerCustodySettlementFilter='unsettled';openPartnerCustodyForCurrentUser('wahdan', 'unsettled')">📂 فتح تسوية وهدان</button>
                    ${canSetPartnerCustodyOpening('wahdan', currentUser) ? `<button type="button" class="btn btn-sm btn-outline" style="border-color:#0284c7;color:#0369a1;font-weight:900;" onclick="openPartnerSetCustodyOpeningModal('wahdan', true)">🏁 عهدة افتتاحية</button>` : ''}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ` : _followUpLedgerSubTab === 'bank' ? (() => {
        const filteredBankRows = _followUpBankAccountFilter === 'all'
          ? f.bankRows
          : f.bankRows.filter(r => {
              const accObj = getCompanyBankAccountById(_followUpBankAccountFilter);
              return r.bankAccountId === _followUpBankAccountFilter || (accObj && r.bankAccountNumber && r.bankAccountNumber === accObj.accountNumber);
            });
        const filtDeps = +filteredBankRows.reduce((s, r) => s + r.depositAmt, 0).toFixed(2);
        const filtWds = +filteredBankRows.reduce((s, r) => s + r.withdrawAmt, 0).toFixed(2);
        const isPartnerDel = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
        const canInputDirect = typeof canInputCompanyBankAndCustoms === 'function' && canInputCompanyBankAndCustoms(currentUser);
        const visaSummary = typeof computeCompanyCreditVisaSummary === 'function' ? computeCompanyCreditVisaSummary() : null;
        return `
        ${typeof renderCompanyBankDirectTransferFormHtml === 'function' ? renderCompanyBankDirectTransferFormHtml() : ''}

        ${visaSummary ? `
          <div style="background:linear-gradient(135deg,rgba(217,119,6,0.11),rgba(124,58,237,0.06));border:2px solid #d97706;border-radius:12px;padding:10px 14px;margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div>
                <div style="font-weight:900;color:#92400e;font-size:0.94rem;">
                  💳 حساب كارت فيزا الشركة الائتماني (مشتريات Credit — لا يُخصم من الحساب الجاري إلا يوم السداد الشهري)
                </div>
                <div style="font-size:0.82rem;margin-top:4px;display:flex;gap:14px;flex-wrap:wrap;font-weight:800;">
                  <span>إجمالي المشتريات بالفيزا (${visaSummary.purchaseCount}): <strong style="color:#b45309;">${fmtMoney(visaSummary.totalPurchases)}</strong></span>
                  <span>المسدد من الحساب الجاري (${visaSummary.settlementCount}): <strong style="color:#15803d;">${fmtMoney(visaSummary.totalSettled)}</strong></span>
                  <span>المستحق خصمه من البنك: <strong style="color:${visaSummary.outstanding > 0 ? '#dc2626' : '#047857'};font-size:0.96rem;">${fmtMoney(visaSummary.outstanding)}</strong></span>
                  <span>📅 يوم الخصم الشهري: <strong style="color:#1d4ed8;">يوم ${visaSummary.debitDay}</strong> (القادم: ${visaSummary.nextDebitDateStr} — ${visaSummary.daysUntilDebit === 0 ? 'اليوم!' : `باقي ${visaSummary.daysUntilDebit} يوم`})</span>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${canInputDirect ? `
                  <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="openSettleCompanyVisaModal()">
                    🏦 إثبات خصم سداد الفيزا من الحساب الجاري
                  </button>
                ` : ''}
                ${isPartnerDel ? `
                  <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#92400e;font-weight:900;" onclick="editCompanyVisaDebitDayByPartner()">
                    👑 تعديل يوم الخصم (${visaSummary.debitDay})
                  </button>
                ` : ''}
              </div>
            </div>
            ${visaSummary.visaPurchases.length > 0 ? `
              <details style="margin-top:8px;">
                <summary style="cursor:pointer;font-weight:800;font-size:0.8rem;color:#78350f;">📋 عرض تفاصيل حركات كارت الفيزا الائتماني (${visaSummary.visaPurchases.length} عملية)</summary>
                <div class="table-responsive" style="margin-top:6px;">
                  <table style="font-size:0.78rem;">
                    <thead><tr><th>التاريخ</th><th>الحساب / الكارت</th><th>الجهة / التوجيه</th><th>البيان</th><th>المبلغ</th><th>بواسطة</th>${isPartnerDel ? '<th>حذف</th>' : ''}</tr></thead>
                    <tbody>
                      ${visaSummary.visaPurchases.map(vp => `
                        <tr>
                          <td style="white-space:nowrap;">${vp.date}</td>
                          <td>${vp.bankName}</td>
                          <td><span class="badge badge-warning">${vp.targetName || vp.targetTypeLabel}</span></td>
                          <td>${vp.description}</td>
                          <td style="font-weight:900;color:#b45309;">${fmtMoney(vp.amount)}</td>
                          <td>${vp.createdBy || ''}</td>
                          ${isPartnerDel ? `<td><button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteCompanyBankDirectTxByPartner('${vp.id}')">🗑️</button></td>` : ''}
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </details>
            ` : ''}
          </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;background:var(--bg-card);padding:9px 12px;border-radius:10px;border:1.5px solid #0f766e;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;min-width:220px;">
            <strong style="font-size:0.84rem;color:#0f766e;">🏦 فلتر حساب البنك:</strong>
            <select class="form-control" style="flex:1;min-width:220px;max-width:420px;font-weight:900;border-color:#0f766e;" onchange="_followUpBankAccountFilter=this.value;openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
              <option value="all" ${_followUpBankAccountFilter === 'all' ? 'selected' : ''}>📚 كل البنوك والحسابات معاً (${f.bankRows.length} حركة)</option>
              ${f.bankAccountsSummary.map(a => `
                <option value="${a.id}" ${_followUpBankAccountFilter === a.id ? 'selected' : ''}>🏦 ${a.bankName} — حساب: ${a.accountNumber} (${a.txCount} حركة)</option>
              `).join('')}
            </select>
          </div>
          ${canManageCompanyBankAccounts(currentUser) ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="openCompanyBankAccountsModal('')">
              ➕ إدارة وإضافة أرقام حسابات البنوك (${f.bankAccountsSummary.length})
            </button>
          ` : ''}
        </div>

        ${f.bankAccountsSummary.length > 0 ? (() => {
          const egpTotal = +f.bankAccountsSummary.filter(b => !b.currency || b.currency === 'EGP').reduce((s, b) => s + Number(b.currentBalance || 0), 0).toFixed(2);
          const usdTotal = +f.bankAccountsSummary.filter(b => b.currency === 'USD').reduce((s, b) => s + Number(b.currentBalance || 0), 0).toFixed(2);
          const eurTotal = +f.bankAccountsSummary.filter(b => b.currency === 'EUR').reduce((s, b) => s + Number(b.currentBalance || 0), 0).toFixed(2);
          const isPartnerExec = isFullAdmin(currentUser);
          return `
          <div style="background:linear-gradient(135deg,rgba(4,120,87,0.12),rgba(15,118,110,0.06));border:2px solid #047857;border-radius:10px;padding:10px 14px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="font-weight:900;color:#065f46;font-size:0.95rem;">
              💰 إجمالي السيولة الفعلية في كل البنوك (${f.bankAccountsSummary.length} حساب):
              <span style="font-size:1.12rem;color:#047857;margin-right:6px;">${fmtMoney(egpTotal)}</span>
              ${usdTotal !== 0 ? ` | <span style="color:#1d4ed8;">${fmtNum(usdTotal, 2)} $</span>` : ''}
              ${eurTotal !== 0 ? ` | <span style="color:#7c3aed;">${fmtNum(eurTotal, 2)} €</span>` : ''}
            </div>
            ${isPartnerExec ? `<small style="color:#065f46;font-weight:800;">👑 اضغط «ضبط الرصيد الفعلي» على أي بطاقة بنك لإدخال رصيده الفعلي اليوم</small>` : ''}
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(275px,1fr));gap:11px;margin-bottom:12px;">
            ${f.bankAccountsSummary.map(a => {
              const cur = String(a.currency || 'EGP').toUpperCase();
              const cSym = cur === 'USD' ? '$' : cur === 'EUR' ? '€' : 'ج.م';
              const curPillBg = cur === 'USD' ? '#1d4ed8' : cur === 'EUR' ? '#7c3aed' : '#0f766e';
              const curPillLbl = cur === 'USD' ? '💵 USD' : cur === 'EUR' ? '💶 EUR' : '🇪🇬 EGP';
              const br = getCompanyBankBrandTheme(a.bankName);
              const isSelectedCard = _followUpBankAccountFilter === a.id;
              return `
              <div onclick="window._vpScrollModalToAnchorId='${isSelectedCard ? '' : 'followup-bank-statement-table-anchor'}';_followUpBankAccountFilter='${isSelectedCard ? 'all' : a.id}';openAccountsManagerBreakEvenWindowModal('followup_ledgers')" style="cursor:pointer;background:${br.bgGrad};padding:11px 13px;border-radius:12px;border:${isSelectedCard ? `3px solid ${br.primary}` : `1.5px solid ${br.primary}55`};border-right:6px solid ${br.primary};box-shadow:${isSelectedCard ? `0 4px 14px ${br.primary}33` : '0 2px 6px rgba(15,23,42,0.06)'};transition:transform 0.15s;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div style="display:flex;align-items:center;gap:9px;min-width:0;flex:1;">
                    ${br.logoHtml(42)}
                    <div style="min-width:0;">
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                        <span style="font-weight:900;color:${br.primary};font-size:0.95rem;line-height:1.2;">${a.bankName}</span>
                        <span class="badge" style="background:${curPillBg};color:#fff;font-size:0.68rem;padding:2px 6px;font-weight:900;">${curPillLbl}</span>
                      </div>
                      <div style="font-size:0.79rem;font-weight:900;color:#1e293b;margin-top:3px;direction:ltr;text-align:right;">🔢 ${a.accountNumber}</div>
                      ${a.branch ? `<div style="font-size:0.7rem;color:var(--text-muted);font-weight:700;">📍 ${a.branch}</div>` : ''}
                    </div>
                  </div>
                  ${isPartnerExec ? `
                    <button type="button" class="btn btn-sm" style="background:${br.primary};border-color:${br.primary};color:#fff;padding:3px 8px;font-size:0.72rem;font-weight:900;white-space:nowrap;" onclick="event.stopPropagation();openPartnerSetBankActualBalanceModal('${a.id}', false)" title="إدخال الرصيد الفعلي الحالي في هذا البنك">
                      👑💰 ضبط
                    </button>
                  ` : ''}
                </div>
                <div style="font-size:0.76rem;display:flex;gap:10px;flex-wrap:wrap;margin-top:7px;padding-top:6px;border-top:1px dashed ${br.primary}44;">
                  <span style="color:#15803d;font-weight:800;">إيداع: +${fmtNum(a.totalDeposits, 2)} ${cSym}</span>
                  <span style="color:#b91c1c;font-weight:800;">سحب/شيكات: −${fmtNum(a.totalWithdrawals, 2)} ${cSym}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:5px;">
                  <small style="color:${br.primary};font-weight:800;font-size:0.76rem;">الرصيد الفعلي:</small>
                  <div style="font-weight:900;font-size:1.12rem;color:${a.currentBalance < 0 ? '#b91c1c' : br.primary};">
                    ${fmtNum(a.currentBalance, 2)} ${cSym}
                  </div>
                </div>
              </div>
            `; }).join('')}
          </div>
        `; })() : ''}

        <div id="followup-bank-statement-table-anchor" class="table-responsive" style="scroll-margin-top:10px;">
          ${_followUpBankAccountFilter !== 'all' ? (() => {
            const selAccObj = f.bankAccountsSummary.find(x => x.id === _followUpBankAccountFilter);
            const selBr = selAccObj ? getCompanyBankBrandTheme(selAccObj.bankName) : null;
            return selAccObj ? `
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:7px 11px;margin-bottom:6px;border-radius:9px;background:${selBr.bgGrad};border:1.5px solid ${selBr.primary};">
                <div style="display:flex;align-items:center;gap:8px;">
                  ${selBr.logoHtml(26)}
                  <strong style="color:${selBr.primary};font-size:0.88rem;">📋 كشف حساب: ${selAccObj.bankName} — ${selAccObj.accountNumber} (${selAccObj.currency || 'EGP'}) — ${filteredBankRows.length} حركة</strong>
                </div>
                <button type="button" class="btn btn-sm btn-outline" style="border-color:${selBr.primary};color:${selBr.primary};font-weight:900;padding:2px 9px;font-size:0.74rem;" onclick="_followUpBankAccountFilter='all';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">↩️ عرض كل البنوك</button>
              </div>
            ` : '';
          })() : ''}
          <table data-no-auto-total="1">
            <thead><tr><th>التاريخ</th><th>المصدر / المستلم</th><th>البنك ورقم الحساب</th><th>رقم الشيك / المرجع</th><th>البيان</th><th>إيداع بالبنك (+)</th><th>سحب / تحويل (−)</th><th>المستند</th>${isPartnerDel ? '<th>حذف</th>' : ''}</tr></thead>
            <tbody>
              ${filteredBankRows.map(r => {
                const rCur = String(r.currency || 'EGP').toUpperCase();
                const rSym = rCur === 'USD' ? '$' : rCur === 'EUR' ? '€' : 'ج.م';
                const fmtRowAmt = (v) => rCur === 'EGP' ? fmtMoney(v) : `${fmtNum(v, 2)} ${rSym}`;
                const rBr = getCompanyBankBrandTheme(r.bankName);
                const canEditBankDate = Boolean(r.finTxId && (isPartnerDel || (typeof canEditFinancialAndClientRecords === 'function' && canEditFinancialAndClientRecords(currentUser))));
                return `
                <tr>
                  <td style="white-space:nowrap;">
                    <strong>${r.date}</strong>
                    ${canEditBankDate ? `<br/><button type="button" class="btn btn-sm btn-outline" style="padding:1px 6px;font-size:0.66rem;margin-top:2px;border-color:#0284c7;color:#0284c7;font-weight:800;" onclick="openEditClientBankTransferDateModal('${r.finTxId}')" title="تعديل تاريخ التسميع الفعلي للتحويل في البنك">📅 تغيير التاريخ</button>` : ''}
                  </td>
                  <td><span class="badge badge-info">${r.source}</span>${r.recipient ? `<br/><small>👤 ${r.recipient}</small>` : ''}</td>
                  <td><div style="display:flex;align-items:center;gap:6px;justify-content:center;">${rBr.logoHtml(24)}<div style="text-align:right;"><strong style="color:${rBr.primary};">${r.bankName}</strong>${r.bankAccountNumber ? `<br/><small style="color:#1e3a8a;">🔢 ${r.bankAccountNumber} (${rCur})</small>` : ''}</div></div></td>
                  <td>${r.checkNumber ? `<span class="badge badge-warning" style="font-size:0.78rem;">📝 ${r.checkNumber}</span>` : '—'}</td>
                  <td>${r.description}</td>
                  <td style="color:#16a34a;font-weight:900;white-space:nowrap;">${r.depositAmt > 0 ? fmtRowAmt(r.depositAmt) : '—'}</td>
                  <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.withdrawAmt > 0 ? fmtRowAmt(r.withdrawAmt) : '—'}</td>
                  <td>${r.voucherNo}</td>
                  ${isPartnerDel ? `<td>${r.directTxId ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteCompanyBankDirectTxByPartner('${r.directTxId}')" title="حذف الحركة البنكية وأثرها المرتبط">🗑️</button>` : '—'}</td>` : ''}
                </tr>
              `; }).join('') || `<tr><td colspan="${isPartnerDel ? 9 : 8}" style="text-align:center;padding:14px;">لا توجد حركات بنكية مسجلة لهذا الحساب بعد.</td></tr>`}
            </tbody>
            <tfoot>
              ${(() => {
                const curGroups = {};
                filteredBankRows.forEach(r => {
                  const c = String(r.currency || 'EGP').toUpperCase();
                  if (!curGroups[c]) curGroups[c] = { dep: 0, wd: 0 };
                  curGroups[c].dep = +(curGroups[c].dep + Number(r.depositAmt || 0)).toFixed(2);
                  curGroups[c].wd = +(curGroups[c].wd + Number(r.withdrawAmt || 0)).toFixed(2);
                });
                const curKeys = Object.keys(curGroups);
                if (curKeys.length === 0) curKeys.push('EGP');
                return curKeys.map(c => {
                  const sym = c === 'USD' ? '$' : c === 'EUR' ? '€' : 'ج.م';
                  const fmtC = (v) => c === 'EGP' ? fmtMoney(v) : `${fmtNum(v, 2)} ${sym}`;
                  const g = curGroups[c] || { dep: 0, wd: 0 };
                  return `
                    <tr style="background:rgba(15,118,110,0.12);font-weight:900;">
                      <td colspan="5">الإجمالي (${c}${curKeys.length === 1 ? ` — ${filteredBankRows.length} حركة` : ''})</td>
                      <td style="color:#15803d;">${fmtC(g.dep)}</td>
                      <td style="color:#b91c1c;">${fmtC(g.wd)}</td>
                      <td colspan="${isPartnerDel ? 2 : 1}">صافي: ${fmtC(+(g.dep - g.wd).toFixed(2))}</td>
                    </tr>
                  `;
                }).join('');
              })()}
            </tfoot>
          </table>
        </div>
      `; })() : _followUpLedgerSubTab === 'customs_agencies' ? (
        typeof renderCustomsAgenciesTabHtml === 'function' ? renderCustomsAgenciesTabHtml() : ''
      ) : _followUpLedgerSubTab === 'pallet_deposit_vault' ? (
        typeof renderPalletDepositVaultTabHtml === 'function' ? renderPalletDepositVaultTabHtml() : ''
      ) : _followUpLedgerSubTab === 'worker_loans' ? `
        <div class="table-responsive">
          <table>
            <thead><tr><th>اسم العامل</th><th>إجمالي القرض</th><th>المسدد / المخصوم</th><th>المتبقي</th><th>عدد الشهور</th>${canEdit ? '<th>تحصيل قسط</th>' : ''}</tr></thead>
            <tbody>
              ${f.workerLoans.map(l => `
                <tr>
                  <td><strong>${l.workerName}</strong></td>
                  <td style="color:#dc2626;font-weight:900;">${fmtMoney(l.totalLoaned)}</td>
                  <td style="color:#16a34a;font-weight:800;">${fmtMoney(l.totalRepaid)}</td>
                  <td style="font-weight:900;color:${l.remaining > 0 ? '#b45309' : '#15803d'};">${fmtMoney(l.remaining)}</td>
                  <td>${l.loanMonths ? `${l.loanMonths} شهور` : '—'}</td>
                  ${canEdit ? `<td>${l.remaining > 0 ? `<button type="button" class="btn btn-sm btn-success" onclick="recordWorkerLoanRepaymentQuick('${l.workerName.replace(/'/g, "\\'")}', ${l.remaining})">💵 تحصيل قسط</button>` : '✅ خالص'}</td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="${canEdit ? 6 : 5}" style="text-align:center;padding:14px;">لا توجد قروض عمال مسجلة بعد.</td></tr>`}
            </tbody>
          </table>
        </div>
      ` : _followUpLedgerSubTab === 'fx_vault' ? `
        ${typeof renderFxCurrencyVaultTabHtml === 'function' ? renderFxCurrencyVaultTabHtml() : '<div style="padding:14px;text-align:center;">خزنة العملات الأجنبية غير مفعلة.</div>'}
      ` : _followUpLedgerSubTab === 'sister_companies' ? `
        <div class="table-responsive">
          <table>
            <thead><tr><th>التاريخ</th><th>البيان</th><th>منصرف (−)</th><th>وارد (+)</th><th>المستند</th></tr></thead>
            <tbody>
              ${f.sisterTxs.map(tx => `
                <tr>
                  <td><strong>${tx.date}</strong></td>
                  <td><strong>${tx.description}</strong></td>
                  <td style="color:#dc2626;font-weight:900;">${tx.direction === 'out' ? fmtMoney(tx.amount) : '—'}</td>
                  <td style="color:#16a34a;font-weight:900;">${tx.direction === 'in' ? fmtMoney(tx.amount) : '—'}</td>
                  <td>${tx.voucherNo || 'بدون'}</td>
                </tr>
              `).join('') || '<tr><td colspan="5" style="text-align:center;padding:14px;">لا توجد حركات شركات شقيقة بعد.</td></tr>'}
            </tbody>
            <tfoot>
              <tr style="background:rgba(71,85,105,0.12);font-weight:900;">
                <td colspan="2">الإجمالي (${f.sisterTxs.length} حركة)</td>
                <td style="color:#dc2626;">${fmtMoney(f.sisterTotalOut)}</td>
                <td style="color:#16a34a;">${fmtMoney(f.sisterTotalIn)}</td>
                <td>صافي: ${fmtMoney(f.sisterNet)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : `
        <div class="table-responsive">
          <table>
            <thead><tr><th>التاريخ</th><th>بيان الأصل / الشراء الرأسمالي</th><th>المبلغ (ج.م)</th><th>المستند</th></tr></thead>
            <tbody>
              ${f.assetTxs.map(tx => `
                <tr>
                  <td><strong>${tx.date}</strong></td>
                  <td><strong>${tx.description}</strong></td>
                  <td style="color:#4f46e5;font-weight:900;">${fmtMoney(tx.amount)}</td>
                  <td>${tx.voucherNo || 'بدون'}</td>
                </tr>
              `).join('') || '<tr><td colspan="4" style="text-align:center;padding:14px;">لا توجد مشتريات أصول مسجلة بعد.</td></tr>'}
            </tbody>
            <tfoot>
              <tr style="background:rgba(79,70,229,0.12);font-weight:900;">
                <td colspan="2">إجمالي الأصول (${f.assetTxs.length} حركة)</td>
                <td style="color:#4f46e5;">${fmtMoney(f.assetTotalOut)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `}
    </div>
  `;
}

function printFollowUpLedgerPdf(ledgerKey = 'partners_custody') {
  if (ledgerKey === 'customs_agencies' && typeof printCustomsAgencyStatementPdf === 'function') {
    printCustomsAgencyStatementPdf(typeof _selectedCustomsAgencyFilterId !== 'undefined' ? _selectedCustomsAgencyFilterId : 'all');
    return;
  }
  if (ledgerKey === 'pallet_deposit_vault' && typeof printPalletDepositVaultPdf === 'function') {
    printPalletDepositVaultPdf(typeof _palletDepositVaultClientFilter !== 'undefined' ? _palletDepositVaultClientFilter : 'all');
    return;
  }
  const f = computeIndependentFollowUpLedgers();
  _lastActiveReportGeneratorFn = () => printFollowUpLedgerPdf(ledgerKey);
  if (ledgerKey === 'partners_custody') {
    triggerOfficialReportPdf('👤 كشف متابعة أرصدة عهد الشركاء', `عبد المنعم: ${fmtMoney(f.abdelmonemCustody.liveBalance)} | وهدان: ${fmtMoney(f.wahdanCustody.liveBalance)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>الشريك</th><th>العهدة الافتتاحية</th><th>إجمالي الوارد</th><th>إجمالي المسوّى / المردود</th><th>صافي العهدة المتبقية</th></tr></thead>
        <tbody>
          <tr><td><strong>عبد المنعم</strong></td><td>${fmtMoney(f.abdelmonemCustody.initialOpeningBalance)}</td><td>${fmtMoney(f.abdelmonemCustody.totalIn)}</td><td>${fmtMoney(f.abdelmonemCustody.totalOut)}</td><td><strong>${fmtMoney(f.abdelmonemCustody.liveBalance)}</strong></td></tr>
          <tr><td><strong>وهدان</strong></td><td>${fmtMoney(f.wahdanCustody.initialOpeningBalance)}</td><td>${fmtMoney(f.wahdanCustody.totalIn)}</td><td>${fmtMoney(f.wahdanCustody.totalOut)}</td><td><strong>${fmtMoney(f.wahdanCustody.liveBalance)}</strong></td></tr>
        </tbody>
      </table>
    `, false);
  } else if (ledgerKey === 'bank') {
    const selAcc = _followUpBankAccountFilter !== 'all' ? getCompanyBankAccountById(_followUpBankAccountFilter) : null;
    const rowsPdf = selAcc
      ? f.bankRows.filter(r => r.bankAccountId === selAcc.id || (r.bankAccountNumber && r.bankAccountNumber === selAcc.accountNumber))
      : f.bankRows;
    const depPdf = +rowsPdf.reduce((s, r) => s + r.depositAmt, 0).toFixed(2);
    const wdPdf = +rowsPdf.reduce((s, r) => s + r.withdrawAmt, 0).toFixed(2);
    const pdfTitle = selAcc
      ? `🏦 كشف حساب ${selAcc.bankName} — رقم الحساب (${selAcc.accountNumber})`
      : '🏦 كشف متابعة حركات البنوك وأرقام الشيكات (شامل كل الحسابات)';
    triggerOfficialReportPdf(pdfTitle, `إجمالي الإيداعات: ${fmtMoney(depPdf)} | إجمالي السحوبات والشيكات: ${fmtMoney(wdPdf)} | الصافي: ${fmtMoney(+(depPdf - wdPdf).toFixed(2))}`, `
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>المصدر / المستلم</th><th>البنك ورقم الحساب</th><th>رقم الشيك</th><th>البيان</th><th>إيداع (+)</th><th>سحب / شيك (−)</th><th>المستند</th></tr></thead>
        <tbody>${rowsPdf.map(r => `<tr><td>${r.date}</td><td>${r.source}${r.recipient ? ` (${r.recipient})` : ''}</td><td><strong>${r.bankName}</strong>${r.bankAccountNumber ? `<br/>حساب: ${r.bankAccountNumber}` : ''}</td><td><strong>${r.checkNumber || '—'}</strong></td><td style="text-align:right;">${r.description}</td><td>${r.depositAmt > 0 ? fmtMoney(r.depositAmt) : '—'}</td><td>${r.withdrawAmt > 0 ? fmtMoney(r.withdrawAmt) : '—'}</td><td>${r.voucherNo}</td></tr>`).join('') || '<tr><td colspan="8">لا توجد حركات بنكية</td></tr>'}</tbody>
      </table>
    `, true);
  } else if (ledgerKey === 'worker_loans') {
    triggerOfficialReportPdf('💳 كشف متابعة قروض العمال والأقساط', `إجمالي المتبقي على العمال: ${fmtMoney(f.totalLoansRemaining)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>العامل</th><th>إجمالي القرض</th><th>المسدد</th><th>المتبقي</th><th>الشهور</th></tr></thead>
        <tbody>${f.workerLoans.map(l => `<tr><td><strong>${l.workerName}</strong></td><td>${fmtMoney(l.totalLoaned)}</td><td>${fmtMoney(l.totalRepaid)}</td><td><strong>${fmtMoney(l.remaining)}</strong></td><td>${l.loanMonths || '—'}</td></tr>`).join('')}</tbody>
      </table>
    `, false);
  } else if (ledgerKey === 'fx_vault') {
    if (typeof canAccessFxCurrencyVault === 'function' && !canAccessFxCurrencyVault(currentUser)) {
      alert('⛔ خزنة العملات الأجنبية متاحة للشركاء ومدير الحسابات فقط!');
      return;
    }
    if (typeof printFxCurrencyVaultPdf === 'function') {
      printFxCurrencyVaultPdf(typeof _fxVaultCurrencyFilter !== 'undefined' ? _fxVaultCurrencyFilter : 'ALL');
      return;
    }
    triggerOfficialReportPdf('💶 كشف متابعة خزينة العملة الأجنبية', f.fxSummaryList.map(x => `${fmtNum(x.netFx, 2)} ${x.currency}`).join(' | '), `
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>العملة</th><th>الكمية</th><th>السعر</th><th>المقابل (ج.م)</th><th>المستند</th></tr></thead>
        <tbody>${f.fxTxs.map(t => `<tr><td>${t.date}</td><td>${t.description}</td><td>${t.fxCurrency || 'EUR'}</td><td>${fmtNum(t.fxAmount || 0, 2)}</td><td>${t.fxRate || '—'}</td><td>${fmtMoney(t.amount)}</td><td>${t.voucherNo || 'بدون'}</td></tr>`).join('')}</tbody>
      </table>
    `, false);
  } else if (ledgerKey === 'sister_companies') {
    triggerOfficialReportPdf('🏢 كشف متابعة الشركات الشقيقة', `الصافي: ${fmtMoney(f.sisterNet)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>منصرف (−)</th><th>وارد (+)</th><th>المستند</th></tr></thead>
        <tbody>${f.sisterTxs.map(t => `<tr><td>${t.date}</td><td>${t.description}</td><td>${t.direction === 'out' ? fmtMoney(t.amount) : '—'}</td><td>${t.direction === 'in' ? fmtMoney(t.amount) : '—'}</td><td>${t.voucherNo || 'بدون'}</td></tr>`).join('')}</tbody>
      </table>
    `, false);
  } else {
    triggerOfficialReportPdf('🪵 كشف متابعة الأصول والمشتريات الرأسمالية', `الإجمالي: ${fmtMoney(f.assetTotalOut)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ (ج.م)</th><th>المستند</th></tr></thead>
        <tbody>${f.assetTxs.map(t => `<tr><td>${t.date}</td><td>${t.description}</td><td>${fmtMoney(t.amount)}</td><td>${t.voucherNo || 'بدون'}</td></tr>`).join('')}</tbody>
      </table>
    `, false);
  }
}
