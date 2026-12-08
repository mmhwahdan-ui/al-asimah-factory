/* ============================================================================
   COMPANY BANK DIRECT TRANSFERS, CREDIT VISA CARD TRACKING &
   CUSTOMS CLEARANCE AGENCIES ACCOUNT STATEMENT (v200)
   - Partners (عبد المنعم / وهدان): Full permissions (Add, Edit, Delete, Visa Day)
   - Accountant & Accounts Manager: Full Input permissions (Add transfers, Visa, Invoices)
   - Credit Visa Card purchases record expenses/customs on purchase date WITHOUT
     deducting from Bank Checking Balance until monthly Bank Visa Settlement!
   ============================================================================ */

let _selectedCustomsAgencyFilterId = 'all';
let _bankDirectFormExpanded = false;

function canInputCompanyBankAndCustoms(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  if (user.roleKey === 'accountant' || user.id === 'u-4') return true;
  return false;
}

function canManageCompanyBankAndCustomsAdmin(user = currentUser) {
  return Boolean(user && typeof isFullAdmin === 'function' && isFullAdmin(user));
}

function getCompanyVisaDebitDay() {
  const raw = Number(state?.factoryInfo?.companyVisaDebitDay);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 28) return Math.round(raw);
  return 25; // Default CIB Egypt credit card monthly auto-debit day
}

function getNextVisaDebitDateInfo() {
  const day = getCompanyVisaDebitDay();
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  let target = new Date(y, m, day);
  const todayMidnight = new Date(y, m, now.getDate());
  if (target < todayMidnight) {
    target = new Date(y, m + 1, day);
  }
  const diffDays = Math.round((target - todayMidnight) / 86400000);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return {
    dayOfMonth: day,
    nextDateStr: `${yyyy}-${mm}-${dd}`,
    daysRemaining: diffDays
  };
}

function editCompanyVisaDebitDayByPartner() {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ تعديل يوم خصم كارت الفيزا الشهري متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const cur = getCompanyVisaDebitDay();
  const raw = prompt(`👑 حدد يوم الخصم الشهري لكارت فيزا الشركة من حساب البنك (من 1 إلى 28 — الافتراضي في CIB يوم 25):`, String(cur));
  if (raw === null) return;
  const num = parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(num) || num < 1 || num > 28) {
    alert('⚠️ يرجى إدخال رقم يوم صحيح بين 1 و 28.');
    return;
  }
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.companyVisaDebitDay = num;
  state.factoryInfo.companyVisaDebitDayUpdatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  saveState(`👑💳 تعديل يوم خصم سداد كارت فيزا الشركة إلى يوم (${num}) من كل شهر بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`✅ تم ضبط يوم خصم فيزا الشركة على يوم ${num} شهرياً`, 'success');
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

const BANK_DIRECT_PAYMENT_METHODS = [
  { key: 'online_transfer_out', label: '🌐 تحويل بنكي أونلاين صادر (− يخصم فوراً من البنك)', direction: 'out', affectsBankNow: true },
  { key: 'debit_card_out', label: '💳 دفع بكارت خصم مباشر Debit (− يخصم فوراً من البنك)', direction: 'out', affectsBankNow: true },
  { key: 'credit_visa_out', label: '💳 دفع بكارت فيزا ائتماني / مشتريات Credit (يتجمع لسداد يوم الخصم الشهري)', direction: 'out', affectsBankNow: false },
  { key: 'check_out', label: '📝 شيك / سحب مباشر من البنك (− يخصم فوراً من البنك)', direction: 'out', affectsBankNow: true },
  { key: 'direct_deposit_in', label: '📥 إيداع / تحويل وارد مباشر للبنك (+ يزود رصيد البنك)', direction: 'in', affectsBankNow: true }
];

const BANK_DIRECT_TARGET_TYPES = [
  { key: 'customs_agency', label: '🚢 شركة تخليص جمركي (يظهر أوتوماتيك في كشف حساب الشركة)' },
  { key: 'expense', label: '🧾 مصروف تشغيلي / ضرائب / كهرباء / صيانة / خدمات (يدخل نقطة التعادل)' },
  { key: 'supplier', label: '🌲 مورد خامات / جذوع / مشتريات' },
  { key: 'partner_custody', label: '🤝 تغذية عهدة شريك (م. عبدالمنعم / م. وهدان)' },
  { key: 'admin_custody', label: '💼 تغذية عهدة المدير الإداري' },
  { key: 'accounts_treasury', label: '💵 سحب نقدي لتغذية خزينة مدير الحسابات' },
  { key: 'partner_current', label: '👑 جاري شركاء (مسحوبات شخصية)' },
  { key: 'sister_company', label: '🏢 شركة شقيقة' },
  { key: 'asset', label: '🪵 أصل ثابت / ماكينة / معدة' },
  { key: 'other', label: '📋 جهة أخرى عامة (أدخل اسم المستلم والبيان)' }
];

function getBankDirectMethodMeta(key) {
  if (key === 'visa_settlement_from_bank') {
    return { key: 'visa_settlement_from_bank', label: '🏦 خصم سداد فاتورة كارت الفيزا من الحساب الجاري', direction: 'out', affectsBankNow: true };
  }
  return BANK_DIRECT_PAYMENT_METHODS.find(m => m.key === key) || BANK_DIRECT_PAYMENT_METHODS[0];
}

function getBankDirectTargetMeta(key) {
  return BANK_DIRECT_TARGET_TYPES.find(t => t.key === key) || BANK_DIRECT_TARGET_TYPES[BANK_DIRECT_TARGET_TYPES.length - 1];
}

/* ============================================================================
   CUSTOMS CLEARANCE AGENCIES DIRECTORY
   ============================================================================ */
function ensureDefaultCustomsAgencies(targetState = state) {
  if (!targetState) return [];
  targetState.customsAgencies = Array.isArray(targetState.customsAgencies) ? targetState.customsAgencies : [];
  const delSet = new Set(Array.isArray(targetState.deletedIds) ? targetState.deletedIds : []);
  if (targetState.customsAgencies.length === 0 && !delSet.has('ca-remarine')) {
    const hasRemarine = (targetState.partnerCustodyTransactions || []).some(t => t && String(t.description || '').includes('ريمارين'));
    if (hasRemarine) {
      targetState.customsAgencies.push({
        id: 'ca-remarine',
        code: 'CST-01',
        name: 'شركة ريمارين للتخليص الجمركي',
        matchKeywords: ['ريمارين'],
        phone: '',
        openingBalance: 0,
        notes: 'مضافة تلقائياً لربط حركات التخليص الجمركي المسجلة',
        createdBy: 'النظام',
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z'
      });
    }
  }
  return targetState.customsAgencies.filter(Boolean);
}

function getCustomsAgenciesList() {
  return ensureDefaultCustomsAgencies(state);
}

function getCustomsAgencyById(agencyId) {
  if (!agencyId) return null;
  return getCustomsAgenciesList().find(a => a && a.id === agencyId) || null;
}

function renderCustomsAgencyOptionsHtml(selectedId = '', includeEmpty = false) {
  const list = getCustomsAgenciesList();
  const emptyOpt = includeEmpty ? `<option value="">— اختر شركة التخليص الجمركي —</option>` : '';
  if (list.length === 0) {
    return `<option value="">(لا توجد شركات تخليص بعد — اضغط ➕ شركة تخليص)</option>`;
  }
  return emptyOpt + list.map(a => `<option value="${a.id}" ${a.id === selectedId ? 'selected' : ''}>🚢 ${a.name} (${a.code || 'CST'})</option>`).join('');
}

function openAddCustomsAgencyModal(returnSelectId = '') {
  if (!canInputCompanyBankAndCustoms(currentUser)) {
    alert('⛔ إضافة شركات التخليص الجمركي متاحة للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const existing = document.getElementById('customs-agency-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'customs-agency-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10050';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px;">
      <div class="card-header">
        <div class="card-title">🚢➕ إضافة شركة تخليص جمركي جديدة</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('customs-agency-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitAddCustomsAgencyForm(event, '${returnSelectId}')">
        <div class="form-group">
          <label>اسم شركة التخليص الجمركي *</label>
          <input id="ca-new-name" type="text" class="form-control" placeholder="مثال: شركة ريمارين للتخليص الجمركي..." required autofocus />
        </div>
        <div class="form-group">
          <label>رقم التليفون / مسؤول التواصل (اختياري)</label>
          <input id="ca-new-phone" type="text" class="form-control" placeholder="010xxxxxxxx — اسم المسؤول" />
        </div>
        <div class="form-group">
          <label>رصيد افتتاحي سابق بالجنيه (اختياري: موجب = لنا تحت الحساب | سالب = مستحق لهم)</label>
          <input id="ca-new-opening" type="number" step="0.01" class="form-control" value="0" />
        </div>
        <div class="form-group">
          <label>ملاحظات</label>
          <input id="ca-new-notes" type="text" class="form-control" placeholder="مثال: ميناء دمياط / الإسكندرية..." />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('customs-agency-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-success" style="font-weight:900;">💾 حفظ شركة التخليص</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitAddCustomsAgencyForm(e, returnSelectId = '') {
  if (e) e.preventDefault();
  if (!canInputCompanyBankAndCustoms(currentUser)) return;
  const name = (document.getElementById('ca-new-name')?.value || '').trim();
  const phone = (document.getElementById('ca-new-phone')?.value || '').trim();
  const openingBalance = Number(document.getElementById('ca-new-opening')?.value || 0);
  const notes = (document.getElementById('ca-new-notes')?.value || '').trim();
  if (!name) {
    alert('⚠️ يرجى كتابة اسم شركة التخليص الجمركي.');
    return;
  }
  state.customsAgencies = getCustomsAgenciesList();
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const nextNum = state.customsAgencies.length + 1;
  const newAgency = {
    id: typeof uid === 'function' ? uid('ca') : ('ca-' + Date.now()),
    code: `CST-${String(nextNum).padStart(2, '0')}`,
    name,
    phone,
    openingBalance: +openingBalance.toFixed(2),
    notes,
    createdBy: currentUser?.name || 'النظام',
    createdAt: now,
    updatedAt: now
  };
  state.customsAgencies.push(newAgency);
  saveState(`🚢➕ إضافة شركة تخليص جمركي جديدة (${name}) بواسطة ${currentUser?.name}`);
  document.getElementById('customs-agency-overlay')?.remove();

  if (returnSelectId) {
    const sel = document.getElementById(returnSelectId);
    if (sel) {
      sel.innerHTML = renderCustomsAgencyOptionsHtml(newAgency.id, false);
      sel.value = newAgency.id;
    }
  } else if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    _selectedCustomsAgencyFilterId = newAgency.id;
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
  if (typeof showToast === 'function') showToast(`✅ تم إضافة شركة التخليص: ${name}`, 'success');
}

function deleteCustomsAgencyByPartner(agencyId) {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ حذف شركات التخليص متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const ag = getCustomsAgencyById(agencyId);
  if (!ag) return;
  if (!confirm(`👑🗑️ هل تريد حذف شركة التخليص الجمركي (${ag.name}) من الدليل؟`)) return;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(ag.id);
  state.customsAgencies = (state.customsAgencies || []).filter(a => a && a.id !== agencyId);
  if (_selectedCustomsAgencyFilterId === agencyId) _selectedCustomsAgencyFilterId = 'all';
  saveState(`👑🗑️ حذف شركة تخليص جمركي (${ag.name}) بواسطة ${currentUser?.name}`);
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

/* ============================================================================
   DIRECT COMPANY BANK & CREDIT VISA TRANSACTIONS
   ============================================================================ */
function computeCompanyCreditVisaSummary() {
  const directTxs = (Array.isArray(state?.companyBankDirectTransactions) ? state.companyBankDirectTransactions : []).filter(Boolean);
  const visaPurchases = directTxs
    .filter(t => t.paymentMethod === 'credit_visa_out')
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const visaSettlements = directTxs
    .filter(t => t.paymentMethod === 'visa_settlement_from_bank')
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const totalPurchases = +visaPurchases.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const totalSettled = +visaSettlements.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const outstanding = +Math.max(0, totalPurchases - totalSettled).toFixed(2);
  const debitInfo = getNextVisaDebitDateInfo();

  return {
    totalPurchases,
    totalSettled,
    outstanding,
    purchaseCount: visaPurchases.length,
    settlementCount: visaSettlements.length,
    visaPurchases,
    visaSettlements,
    debitDay: debitInfo.dayOfMonth,
    nextDebitDateStr: debitInfo.nextDateStr,
    daysUntilDebit: debitInfo.daysRemaining
  };
}

function onCompanyBankDirectFormChanged() {
  const method = document.getElementById('cbdt-method')?.value || 'online_transfer_out';
  const target = document.getElementById('cbdt-target-type')?.value || 'customs_agency';
  const isDepositIn = method === 'direct_deposit_in';

  const targetWrap = document.getElementById('cbdt-target-wrap');
  const customsBox = document.getElementById('cbdt-customs-box');
  const expBox = document.getElementById('cbdt-exp-box');
  const partnerBox = document.getElementById('cbdt-partner-box');
  const shipmentBox = document.getElementById('cbdt-shipment-box');
  const visaHint = document.getElementById('cbdt-visa-hint');

  if (targetWrap) targetWrap.style.display = isDepositIn ? 'none' : 'block';
  if (visaHint) {
    if (method === 'credit_visa_out') {
      const info = getNextVisaDebitDateInfo();
      visaHint.style.display = 'block';
      visaHint.innerHTML = `💳 <strong>كارت فيزا ائتماني (مشتريات):</strong> سيثبت المصروف / دفعة التخليص في تاريخه اليوم، ولن يُخصم من رصيد حساب البنك الجاري إلا عند «إثبات سداد الفيزا» يوم الخصم الشهري (يوم <strong>${info.dayOfMonth}</strong> — القادم: <strong>${info.nextDateStr}</strong>).`;
    } else {
      visaHint.style.display = 'none';
    }
  }
  if (customsBox) customsBox.style.display = (!isDepositIn && target === 'customs_agency') ? 'block' : 'none';
  if (expBox) expBox.style.display = (!isDepositIn && target === 'expense') ? 'block' : 'none';
  if (partnerBox) partnerBox.style.display = (!isDepositIn && (target === 'partner_custody' || target === 'partner_current')) ? 'block' : 'none';
  if (shipmentBox) shipmentBox.style.display = (!isDepositIn && (target === 'customs_agency' || target === 'supplier')) ? 'block' : 'none';
}

function renderCompanyBankDirectTransferFormHtml() {
  if (!canInputCompanyBankAndCustoms(currentUser)) return '';
  const bankAccs = typeof getCompanyBankAccountsList === 'function' ? getCompanyBankAccountsList() : [];
  const expCats = (typeof getAccountsManagerExpenseCategories === 'function' ? getAccountsManagerExpenseCategories() : (typeof ACCOUNTS_MANAGER_EXPENSE_CATEGORIES !== 'undefined' ? ACCOUNTS_MANAGER_EXPENSE_CATEGORIES : [])).filter(c => c.key !== 'partners_current');
  const shipments = typeof getLogicalLogShipmentsList === 'function' ? getLogicalLogShipmentsList() : [];
  const visaDay = getCompanyVisaDebitDay();

  return `
    <div style="background:rgba(15,118,110,0.06);border:2px solid #0f766e;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:${_bankDirectFormExpanded ? '10px' : '0'};">
        <div>
          <div style="font-weight:900;color:#0f766e;font-size:0.94rem;">
            💳🌐 تسجيل تحويل بنكي أونلاين / دفع بكارت فيزا الشركة / إيداع بنكي مباشر
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            متاح للشركاء (عبد المنعم / وهدان) ومدير الحسابات والمحاسب — يوجّه أوتوماتيك لشركات التخليص أو نقطة التعادل أو العهد دون المساس بكاش الخزينة
          </small>
        </div>
        <button type="button" class="btn btn-sm ${_bankDirectFormExpanded ? 'btn-outline' : 'btn-success'}" style="font-weight:900;" onclick="_bankDirectFormExpanded=!_bankDirectFormExpanded;openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          ${_bankDirectFormExpanded ? '🔼 إخفاء نموذج الإدخال' : '➕ تسجيل تحويل بنكي / فيزا الآن'}
        </button>
      </div>

      ${_bankDirectFormExpanded ? `
        <form onsubmit="submitCompanyBankDirectTxForm(event)" style="margin-top:8px;">
          <div class="at-entry-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">📅 التاريخ *</label>
              <input id="cbdt-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required style="font-weight:800;" />
            </div>

            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#0f766e;">🏦 حساب بنك الشركة *</label>
              <select id="cbdt-bank-account" class="form-control" required style="font-weight:900;border-color:#0f766e;">
                ${bankAccs.length > 0
                  ? bankAccs.map(a => `<option value="${a.id}" ${_followUpBankAccountFilter === a.id ? 'selected' : ''}>🏦 ${a.bankName} — حساب: ${a.accountNumber} (${a.currency || 'EGP'})</option>`).join('')
                  : `<option value="__default_bank__">🏦 الحساب البنكي الرئيسي للشركة (CIB)</option>`}
              </select>
            </div>

            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#1d4ed8;">🔄 وسيلة ونوع الحركة *</label>
              <select id="cbdt-method" class="form-control" required style="font-weight:900;border-color:#1d4ed8;" onchange="onCompanyBankDirectFormChanged()">
                ${BANK_DIRECT_PAYMENT_METHODS.map(m => `<option value="${m.key}">${m.key === 'credit_visa_out' ? `💳 دفع بكارت فيزا ائتماني (يتجمع لسداد يوم ${visaDay} شهرياً)` : m.label}</option>`).join('')}
              </select>
            </div>

            <div id="cbdt-target-wrap" class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#7c3aed;">🎯 التحويل / الدفع ده لمين؟ (التوجيه التلقائي) *</label>
              <select id="cbdt-target-type" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="onCompanyBankDirectFormChanged()">
                ${BANK_DIRECT_TARGET_TYPES.map(t => `<option value="${t.key}">${t.label}</option>`).join('')}
              </select>
            </div>

            <div id="cbdt-customs-box" class="form-group" style="margin:0;grid-column:span 2;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
                <label style="font-weight:800;font-size:0.76rem;color:#0369a1;margin:0;">🚢 اختر شركة التخليص الجمركي *</label>
                <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.72rem;border-color:#0369a1;color:#0369a1;font-weight:900;" onclick="openAddCustomsAgencyModal('cbdt-customs-agency')">➕ شركة تخليص</button>
              </div>
              <select id="cbdt-customs-agency" class="form-control" style="font-weight:900;border-color:#0369a1;">
                ${renderCustomsAgencyOptionsHtml('', false)}
              </select>
            </div>

            <div id="cbdt-exp-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#dc2626;">📋 بند المصروف (يدخل أوتوماتيك في نقطة التعادل 540,000 ج):</label>
              <select id="cbdt-exp-cat" class="form-control" style="font-weight:800;border-color:#dc2626;">
                ${expCats.map(c => `<option value="${c.key}">${c.label}</option>`).join('')}
              </select>
            </div>

            <div id="cbdt-partner-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#b45309;">👑 الشريك المعني:</label>
              <select id="cbdt-partner-key" class="form-control" style="font-weight:900;border-color:#d97706;">
                <option value="abdelmonem">👑 م. عبد المنعم</option>
                <option value="wahdan">👑 م. محمد وهدان</option>
              </select>
            </div>

            <div id="cbdt-shipment-box" class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#047857;">🚢 ربط برسالة حاويات (اختياري):</label>
              <select id="cbdt-shipment-key" class="form-control" style="font-weight:800;">
                <option value="">— بدون ربط برسالة محددة (دفعة عامة تحت الحساب) —</option>
                ${shipments.map(s => `<option value="${s.shipmentKey}">🚢 ${s.title || s.shipmentKey} (${s.dateRangeLabel || ''})</option>`).join('')}
              </select>
            </div>

            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">👤 اسم المستلم / الجهة</label>
              <input id="cbdt-recipient" type="text" class="form-control" placeholder="اسم الشركة أو المستلم..." style="font-weight:800;" />
            </div>

            <div class="form-group" style="margin:0;">
              <label style="font-weight:900;font-size:0.76rem;color:#0f766e;">💰 المبلغ *</label>
              <input id="cbdt-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="0.00" required style="font-weight:900;border:2px solid #0f766e;" />
            </div>

            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">🔢 رقم المرجع / العملية (Ref)</label>
              <input id="cbdt-ref" type="text" class="form-control" placeholder="رقم التحويل / الشيك..." style="font-weight:800;" />
            </div>

            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;">📝 البيان التفصيلي *</label>
              <input id="cbdt-desc" type="text" class="form-control" placeholder="مثال: تحويل أونلاين تحت حساب تخليص جمركي / أو فاتورة كهرباء بفيزا الشركة..." required style="font-weight:700;" />
            </div>

            <div>
              <button type="submit" class="btn btn-success" style="width:100%;font-weight:900;padding:8px;">
                💾 حفظ الحركة البنكية
              </button>
            </div>
          </div>
          <div id="cbdt-visa-hint" style="display:none;margin-top:8px;padding:8px 12px;border-radius:8px;background:rgba(217,119,6,0.12);border:1.5px solid #d97706;color:#92400e;font-size:0.8rem;"></div>
        </form>
      ` : ''}
    </div>
  `;
}

function submitCompanyBankDirectTxForm(e) {
  if (e) e.preventDefault();
  if (!canInputCompanyBankAndCustoms(currentUser)) {
    alert('⛔ تسجيل الحركات البنكية متاح للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const date = document.getElementById('cbdt-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const bankAccId = document.getElementById('cbdt-bank-account')?.value || '';
  const methodKey = document.getElementById('cbdt-method')?.value || 'online_transfer_out';
  const methodMeta = getBankDirectMethodMeta(methodKey);
  const isDepositIn = methodMeta.direction === 'in';
  const targetType = isDepositIn ? 'other' : (document.getElementById('cbdt-target-type')?.value || 'other');
  const amount = Number(document.getElementById('cbdt-amount')?.value || 0);
  const referenceNo = (document.getElementById('cbdt-ref')?.value || '').trim();
  const desc = (document.getElementById('cbdt-desc')?.value || '').trim();
  let recipient = (document.getElementById('cbdt-recipient')?.value || '').trim();

  if (amount <= 0 || !desc) {
    alert('⚠️ يرجى إدخال مبلغ صحيح أكبر من صفر والبيان التفصيلي.');
    return;
  }

  let customsAgencyId = '';
  let customsAgencyName = '';
  if (!isDepositIn && targetType === 'customs_agency') {
    customsAgencyId = document.getElementById('cbdt-customs-agency')?.value || '';
    const ag = getCustomsAgencyById(customsAgencyId);
    if (!ag) {
      alert('⚠️ يرجى اختيار شركة التخليص الجمركي أولاً (أو إضافتها بزر ➕ شركة تخليص).');
      return;
    }
    customsAgencyName = ag.name;
    if (!recipient) recipient = ag.name;
  }

  const bankAccObj = (bankAccId && bankAccId !== '__default_bank__' && typeof getCompanyBankAccountById === 'function')
    ? getCompanyBankAccountById(bankAccId)
    : null;
  const bankName = bankAccObj ? bankAccObj.bankName : 'الحساب البنكي للشركة (CIB)';
  const bankAccountNumber = bankAccObj ? (bankAccObj.accountNumber || '') : '';
  const currency = bankAccObj ? (bankAccObj.currency || 'EGP') : 'EGP';

  const shipmentKey = (!isDepositIn && (targetType === 'customs_agency' || targetType === 'supplier'))
    ? (document.getElementById('cbdt-shipment-key')?.value || '')
    : '';
  let shipmentLabel = '';
  if (shipmentKey && typeof getLogicalLogShipmentsList === 'function') {
    const sh = getLogicalLogShipmentsList().find(x => x.shipmentKey === shipmentKey);
    if (sh) shipmentLabel = sh.title || shipmentKey;
  }

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const txId = typeof uid === 'function' ? uid('cbdt') : ('cbdt-' + Date.now());
  const txRec = {
    id: txId,
    date,
    bankAccountId: bankAccObj ? bankAccObj.id : '',
    bankName,
    bankAccountNumber,
    currency,
    paymentMethod: methodKey,
    paymentMethodLabel: methodMeta.label,
    direction: methodMeta.direction,
    affectsBankBalanceImmediately: methodMeta.affectsBankNow,
    visaDueDayOfMonth: methodKey === 'credit_visa_out' ? getCompanyVisaDebitDay() : null,
    targetType,
    targetTypeLabel: getBankDirectTargetMeta(targetType).label,
    targetName: recipient || customsAgencyName || getBankDirectTargetMeta(targetType).label,
    customsAgencyId,
    customsAgencyName,
    shipmentKey,
    shipmentLabel,
    amount: +amount.toFixed(2),
    referenceNo,
    description: desc,
    createdBy: currentUser?.name || 'النظام',
    createdAt: now,
    updatedAt: now
  };

  // Automatic linked accounting effects (ZERO double-entry for the user!)
  if (!isDepositIn && targetType === 'expense') {
    const expCatKey = document.getElementById('cbdt-exp-cat')?.value || 'other_admin';
    const expCats = typeof getAccountsManagerExpenseCategories === 'function' ? getAccountsManagerExpenseCategories() : [];
    const expCatObj = expCats.find(c => c.key === expCatKey);
    txRec.expenseCategoryKey = expCatKey;
    txRec.expenseCategoryLabel = expCatObj ? expCatObj.label : expCatKey;
    state.accountsManagerExpenses = Array.isArray(state.accountsManagerExpenses) ? state.accountsManagerExpenses : [];
    const expId = typeof uid === 'function' ? uid('amexp') : ('amexp-' + Date.now());
    state.accountsManagerExpenses.unshift({
      id: expId,
      date,
      categoryKey: expCatKey,
      categoryLabel: txRec.expenseCategoryLabel,
      amount: txRec.amount,
      description: `${methodKey === 'credit_visa_out' ? '💳 فيزا الشركة' : '🏦 بنك الشركة'} — ${desc}${recipient ? ' (' + recipient + ')' : ''}`,
      source: methodKey === 'credit_visa_out' ? 'company_visa_card' : 'company_bank_direct',
      linkedBankDirectTxId: txId,
      createdBy: currentUser?.name || 'النظام',
      updatedAt: now
    });
    txRec.linkedExpenseId = expId;
  } else if (!isDepositIn && targetType === 'partner_current') {
    const pKey = document.getElementById('cbdt-partner-key')?.value || 'abdelmonem';
    const pName = pKey === 'wahdan' ? 'وهدان' : 'عبد المنعم';
    txRec.partnerKey = pKey;
    if (!txRec.targetName) txRec.targetName = pName;
    state.accountsManagerExpenses = Array.isArray(state.accountsManagerExpenses) ? state.accountsManagerExpenses : [];
    const expId = typeof uid === 'function' ? uid('amexp') : ('amexp-' + Date.now());
    state.accountsManagerExpenses.unshift({
      id: expId,
      date,
      categoryKey: 'partners_current',
      categoryLabel: '👑 جاري الشركاء (مسحوبات شخصية)',
      partnerKey: pKey,
      partnerName: pName,
      amount: txRec.amount,
      description: `🏦 تحويل من بنك الشركة (${bankName}) — جاري ${pName}: ${desc}`,
      source: 'company_bank_direct',
      linkedBankDirectTxId: txId,
      createdBy: currentUser?.name || 'النظام',
      updatedAt: now
    });
    txRec.linkedExpenseId = expId;
  } else if (!isDepositIn && targetType === 'partner_custody') {
    const pKey = document.getElementById('cbdt-partner-key')?.value || 'abdelmonem';
    const pName = pKey === 'wahdan' ? 'م. محمد وهدان' : 'م. عبدالمنعم';
    txRec.partnerKey = pKey;
    txRec.targetName = pName;
    state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];
    const pcId = typeof uid === 'function' ? uid('pcust') : ('pcust-' + Date.now());
    state.partnerCustodyTransactions.unshift({
      id: pcId,
      date,
      partnerKey: pKey,
      partnerName: pName,
      direction: 'in',
      txType: 'from_company_bank_direct',
      receiptMethod: 'company_bank_direct',
      sourceTag: 'company_bank_direct',
      bankAccountId: txRec.bankAccountId,
      bankName,
      bankAccountNumber,
      voucherNo: referenceNo || 'تحويل بنكي',
      amount: txRec.amount,
      description: `🏦 تغذية عهدة من بنك الشركة (${bankName}) — ${desc}`,
      isSettled: false,
      settlementId: '',
      linkedBankDirectTxId: txId,
      createdBy: currentUser?.name || 'النظام',
      createdAt: now,
      updatedAt: now
    });
    txRec.linkedPartnerCustodyTxId = pcId;
  } else if (!isDepositIn && targetType === 'admin_custody') {
    txRec.targetName = 'المدير الإداري';
    state.adminCustodyTransactions = Array.isArray(state.adminCustodyTransactions) ? state.adminCustodyTransactions : [];
    const admId = typeof uid === 'function' ? uid('admc') : ('admc-' + Date.now());
    state.adminCustodyTransactions.unshift({
      id: admId,
      date,
      direction: 'in',
      receiptMethod: 'company_bank_direct',
      categoryKey: 'custody_feed',
      categoryLabel: '🏦 تغذية عهدة من بنك الشركة',
      amount: txRec.amount,
      bankAccountId: txRec.bankAccountId,
      bankName,
      bankAccountNumber,
      notes: `تحويل بنكي (${bankName})${referenceNo ? ' مرجع #' + referenceNo : ''} — ${desc}`,
      isSettled: false,
      settlementId: '',
      linkedBankDirectTxId: txId,
      createdBy: currentUser?.name || 'النظام',
      createdAt: now,
      updatedAt: now
    });
    txRec.linkedAdminCustodyTxId = admId;
  } else if (!isDepositIn && targetType === 'accounts_treasury') {
    txRec.targetName = 'خزينة مدير الحسابات';
    state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
    const atId = typeof uid === 'function' ? uid('attx') : ('attx-' + Date.now());
    const nextV = typeof getNextAccountsTreasuryVoucherNo === 'function' ? getNextAccountsTreasuryVoucherNo() : 'بدون';
    state.accountsTreasuryTransactions.unshift({
      id: atId,
      date,
      direction: 'in',
      analysisKey: 'custody',
      sourceTag: 'company_bank_direct',
      voucherNo: referenceNo || nextV,
      amount: txRec.amount,
      description: `🏦 سحب / تحويل من بنك الشركة (${bankName}) لتغذية خزينة مدير الحسابات — ${desc}`,
      isSettled: false,
      settlementId: '',
      linkedBankDirectTxId: txId,
      createdBy: currentUser?.name || 'النظام',
      createdAt: now,
      updatedAt: now
    });
    txRec.linkedAccountsTreasuryTxId = atId;
  }

  state.companyBankDirectTransactions = Array.isArray(state.companyBankDirectTransactions) ? state.companyBankDirectTransactions : [];
  state.companyBankDirectTransactions.unshift(txRec);

  saveState(`🏦💳 تسجيل حركة بنكية (${methodMeta.label}) بمبلغ ${fmtMoney(txRec.amount)} إلى (${txRec.targetName}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(
      methodKey === 'credit_visa_out'
        ? `💳 تم تسجيل مصروف/دفعة بفيزا الشركة (${fmtMoney(txRec.amount)}) في مديونية الفيزا دون المساس برصيد البنك اليوم`
        : `✅ تم تسجيل الحركة البنكية (${fmtMoney(txRec.amount)}) وتحديث كل الحسابات المرتبطة`,
      'success'
    );
  }
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

function openSettleCompanyVisaModal() {
  if (!canInputCompanyBankAndCustoms(currentUser)) {
    alert('⛔ إثبات سداد فاتورة كارت الفيزا متاح للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const visa = computeCompanyCreditVisaSummary();
  const bankAccs = typeof getCompanyBankAccountsList === 'function' ? getCompanyBankAccountsList() : [];
  const existing = document.getElementById('visa-settle-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'visa-settle-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10050';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:540px;">
      <div class="card-header">
        <div class="card-title">🏦💳 إثبات خصم سداد كارت فيزا الشركة من الحساب الجاري</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('visa-settle-overlay')?.remove()">✕</button>
      </div>
      <div style="background:rgba(217,119,6,0.1);border:1.5px solid #d97706;padding:10px 12px;border-radius:9px;margin-bottom:12px;font-size:0.84rem;">
        <div>💳 إجمالي مديونية كارت الفيزا القائمة حالياً: <strong style="color:#b45309;font-size:1rem;">${fmtMoney(visa.outstanding)}</strong></div>
        <small style="color:var(--text-muted);">
          ✅ عند الحفظ سيتم <strong>خصم المبلغ من رصيد حساب البنك الجاري</strong> وتخفيض مديونية كارت الفيزا بنفس القيمة، <strong>دون تكرار المصروفات في نقطة التعادل أو شركات التخليص</strong>.
        </small>
      </div>
      <form onsubmit="submitSettleCompanyVisaFromBank(event)">
        <div class="form-group">
          <label>📅 تاريخ الخصم الفعلي من حساب البنك (يوم ${visa.debitDay} من الشهر) *</label>
          <input id="vs-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required />
        </div>
        <div class="form-group">
          <label>🏦 حساب البنك المسحوب منه السداد *</label>
          <select id="vs-bank-account" class="form-control" required>
            ${bankAccs.length > 0
              ? bankAccs.map(a => `<option value="${a.id}">🏦 ${a.bankName} — حساب: ${a.accountNumber} (${a.currency || 'EGP'})</option>`).join('')
              : `<option value="__default_bank__">🏦 الحساب البنكي الرئيسي للشركة (CIB)</option>`}
          </select>
        </div>
        <div class="form-group">
          <label>💰 المبلغ المخصوم من البنك لسداد الفيزا *</label>
          <input id="vs-amount" type="number" step="0.01" min="0.01" class="form-control" value="${visa.outstanding > 0 ? visa.outstanding : ''}" required style="font-weight:900;border:2px solid #047857;" />
        </div>
        <div class="form-group">
          <label>🔢 رقم مرجع الخصم البنكي (اختياري)</label>
          <input id="vs-ref" type="text" class="form-control" placeholder="مثال: AUTO-DEBIT-25" />
        </div>
        <div class="form-group">
          <label>📝 البيان</label>
          <input id="vs-desc" type="text" class="form-control" value="خصم سداد كشف حساب كارت فيزا الشركة الشهري من الحساب الجاري" required />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('visa-settle-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-success" style="font-weight:900;">🏦 إثبات الخصم من البنك وتخفيض مديونية الفيزا</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitSettleCompanyVisaFromBank(e) {
  if (e) e.preventDefault();
  if (!canInputCompanyBankAndCustoms(currentUser)) return;
  const date = document.getElementById('vs-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const bankAccId = document.getElementById('vs-bank-account')?.value || '';
  const amount = Number(document.getElementById('vs-amount')?.value || 0);
  const referenceNo = (document.getElementById('vs-ref')?.value || '').trim();
  const description = (document.getElementById('vs-desc')?.value || '').trim() || 'خصم سداد كارت فيزا الشركة من الحساب الجاري';
  if (amount <= 0) {
    alert('⚠️ أدخل مبلغاً صحيحاً أكبر من صفر.');
    return;
  }
  const bankAccObj = (bankAccId && bankAccId !== '__default_bank__' && typeof getCompanyBankAccountById === 'function')
    ? getCompanyBankAccountById(bankAccId)
    : null;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.companyBankDirectTransactions = Array.isArray(state.companyBankDirectTransactions) ? state.companyBankDirectTransactions : [];
  state.companyBankDirectTransactions.unshift({
    id: typeof uid === 'function' ? uid('cbdt') : ('cbdt-' + Date.now()),
    date,
    bankAccountId: bankAccObj ? bankAccObj.id : '',
    bankName: bankAccObj ? bankAccObj.bankName : 'الحساب البنكي للشركة (CIB)',
    bankAccountNumber: bankAccObj ? (bankAccObj.accountNumber || '') : '',
    currency: bankAccObj ? (bankAccObj.currency || 'EGP') : 'EGP',
    paymentMethod: 'visa_settlement_from_bank',
    paymentMethodLabel: '🏦 خصم سداد كارت فيزا الشركة من الحساب الجاري',
    direction: 'out',
    affectsBankBalanceImmediately: true,
    targetType: 'visa_settlement',
    targetTypeLabel: 'سداد فاتورة كارت فيزا الشركة',
    targetName: 'كارت فيزا الشركة الائتماني',
    amount: +amount.toFixed(2),
    referenceNo,
    description,
    createdBy: currentUser?.name || 'النظام',
    createdAt: now,
    updatedAt: now
  });
  saveState(`🏦💳 إثبات خصم سداد كارت فيزا الشركة بمبلغ ${fmtMoney(amount)} من حساب البنك بواسطة ${currentUser?.name}`);
  document.getElementById('visa-settle-overlay')?.remove();
  if (typeof showToast === 'function') showToast(`✅ تم خصم سداد الفيزا (${fmtMoney(amount)}) من حساب البنك وتخفيض مديونية الكارت`, 'success');
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

function deleteCompanyBankDirectTxByPartner(txId) {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ حذف الحركات البنكية وحركات الفيزا متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const tx = (state.companyBankDirectTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  if (!confirm(`👑🗑️ هل تريد حذف هذه الحركة البنكية (${fmtMoney(tx.amount)} — ${tx.description}) وحذف أي أثر مرتبط بها في المصروفات أو العهد أو شركات التخليص؟`)) return;

  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.id);
  state.companyBankDirectTransactions = (state.companyBankDirectTransactions || []).filter(t => t && t.id !== txId);

  if (tx.linkedExpenseId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedExpenseId);
    state.accountsManagerExpenses = (state.accountsManagerExpenses || []).filter(x => x && x.id !== tx.linkedExpenseId);
  }
  if (tx.linkedPartnerCustodyTxId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedPartnerCustodyTxId);
    state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(x => x && x.id !== tx.linkedPartnerCustodyTxId);
  }
  if (tx.linkedAdminCustodyTxId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedAdminCustodyTxId);
    state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(x => x && x.id !== tx.linkedAdminCustodyTxId);
  }
  if (tx.linkedAccountsTreasuryTxId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedAccountsTreasuryTxId);
    state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(x => x && x.id !== tx.linkedAccountsTreasuryTxId);
  }

  saveState(`👑🗑️ حذف حركة بنكية مباشرة (${fmtMoney(tx.amount)} — ${tx.description}) بواسطة ${currentUser?.name}`);
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

/* ============================================================================
   CUSTOMS CLEARANCE INVOICES & UNIFIED AGENCY STATEMENT LEDGER
   ============================================================================ */
function submitCustomsClearanceInvoiceForm(e) {
  if (e) e.preventDefault();
  if (!canInputCompanyBankAndCustoms(currentUser)) {
    alert('⛔ تسجيل مستخلصات وفواتير التخليص متاح للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const date = document.getElementById('ci-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const agencyId = document.getElementById('ci-agency-id')?.value || '';
  const ag = getCustomsAgencyById(agencyId);
  if (!ag) {
    alert('⚠️ يرجى اختيار شركة التخليص الجمركي أولاً.');
    return;
  }
  const invoiceNo = (document.getElementById('ci-invoice-no')?.value || '').trim();
  const shipmentKey = document.getElementById('ci-shipment-key')?.value || '';
  let shipmentLabel = '';
  if (shipmentKey && typeof getLogicalLogShipmentsList === 'function') {
    const sh = getLogicalLogShipmentsList().find(x => x.shipmentKey === shipmentKey);
    if (sh) shipmentLabel = sh.title || shipmentKey;
  }
  const amount = Number(document.getElementById('ci-amount')?.value || 0);
  const notes = (document.getElementById('ci-notes')?.value || '').trim();
  if (amount <= 0) {
    alert('⚠️ أدخل قيمة مستخلص / فاتورة صحيحة أكبر من صفر.');
    return;
  }
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.customsClearanceInvoices = Array.isArray(state.customsClearanceInvoices) ? state.customsClearanceInvoices : [];
  state.customsClearanceInvoices.unshift({
    id: typeof uid === 'function' ? uid('cinv') : ('cinv-' + Date.now()),
    date,
    customsAgencyId: ag.id,
    customsAgencyName: ag.name,
    invoiceNo: invoiceNo || 'مستخلص',
    shipmentKey,
    shipmentLabel,
    amount: +amount.toFixed(2),
    notes: notes || `مستخلص تخليص جمركي — ${ag.name}`,
    createdBy: currentUser?.name || 'النظام',
    createdAt: now,
    updatedAt: now
  });
  saveState(`🚢📄 تسجيل مستخلص / فاتورة تخليص جمركي (${ag.name}) بمبلغ ${fmtMoney(amount)} بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`✅ تم تسجيل مستخلص ${ag.name} بمبلغ ${fmtMoney(amount)}`, 'success');
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

function deleteCustomsClearanceInvoiceByPartner(invId) {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ حذف مستخلصات التخليص متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const inv = (state.customsClearanceInvoices || []).find(i => i && i.id === invId);
  if (!inv) return;
  if (!confirm(`👑🗑️ هل تريد حذف مستخلص التخليص الجمركي (${inv.customsAgencyName} — ${fmtMoney(inv.amount)})؟`)) return;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(inv.id);
  state.customsClearanceInvoices = (state.customsClearanceInvoices || []).filter(i => i && i.id !== invId);
  saveState(`👑🗑️ حذف مستخلص تخليص جمركي (${inv.customsAgencyName} — ${fmtMoney(inv.amount)}) بواسطة ${currentUser?.name}`);
  if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
  }
}

function computeCustomsAgenciesLedger() {
  const agencies = getCustomsAgenciesList();
  const directTxs = (Array.isArray(state?.companyBankDirectTransactions) ? state.companyBankDirectTransactions : []).filter(Boolean);
  const partnerTxs = (Array.isArray(state?.partnerCustodyTransactions) ? state.partnerCustodyTransactions : []).filter(Boolean);
  const treasuryTxs = (Array.isArray(state?.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : []).filter(Boolean);
  const invoices = (Array.isArray(state?.customsClearanceInvoices) ? state.customsClearanceInvoices : []).filter(Boolean);

  const matchAgencyForText = (txt) => {
    const s = String(txt || '').trim();
    if (!s) return null;
    for (const ag of agencies) {
      const kws = Array.isArray(ag.matchKeywords) ? ag.matchKeywords : [];
      if (kws.some(kw => kw && s.includes(kw))) return ag;
      if (ag.name && s.includes(ag.name)) return ag;
    }
    return null;
  };

  const rows = [];

  // 1) Direct Bank / Online / Credit Visa payments to customs agencies
  for (const tx of directTxs) {
    if (tx.targetType !== 'customs_agency') continue;
    const ag = getCustomsAgencyById(tx.customsAgencyId) || matchAgencyForText(tx.customsAgencyName || tx.targetName || tx.description);
    if (!ag) continue;
    rows.push({
      id: tx.id,
      rowKind: 'bank_direct_payment',
      date: tx.date,
      customsAgencyId: ag.id,
      customsAgencyName: ag.name,
      sourceLabel: tx.paymentMethod === 'credit_visa_out'
        ? `💳 فيزا الشركة الائتمانية (${tx.bankName})`
        : `🏦 تحويل / بنك الشركة (${tx.bankName})`,
      shipmentLabel: tx.shipmentLabel || '',
      referenceNo: tx.referenceNo || '—',
      description: tx.description,
      paidAdvanceAmt: Number(tx.amount || 0),
      invoiceDueAmt: 0,
      createdBy: tx.createdBy || '',
      deletableType: 'bank_direct'
    });
  }

  // 2) Partner Custody payments to customs agencies (explicit txType/customsAgencyId OR keyword auto-link like ريمارين)
  for (const pc of partnerTxs) {
    if (pc.direction !== 'out') continue;
    if (pc.linkedBankDirectTxId) continue; // avoid duplicates
    let ag = pc.customsAgencyId ? getCustomsAgencyById(pc.customsAgencyId) : null;
    if (!ag && (pc.txType === 'to_customs_agency' || String(pc.description || '').includes('تخليص'))) {
      ag = matchAgencyForText(pc.description);
    }
    if (!ag) continue;
    rows.push({
      id: pc.id,
      rowKind: 'partner_custody_payment',
      date: pc.date,
      customsAgencyId: ag.id,
      customsAgencyName: ag.name,
      sourceLabel: `👑 عهدة / شخصي (${pc.partnerName || 'شريك'})`,
      shipmentLabel: pc.shipmentLabel || '',
      referenceNo: pc.voucherNo || '—',
      description: pc.description,
      paidAdvanceAmt: Number(pc.amount || 0),
      invoiceDueAmt: 0,
      createdBy: pc.createdBy || '',
      deletableType: ''
    });
  }

  // 3) Accounts Manager Treasury cash payments to customs agencies
  for (const at of treasuryTxs) {
    if (at.direction !== 'out') continue;
    if (at.linkedBankDirectTxId) continue;
    let ag = at.customsAgencyId ? getCustomsAgencyById(at.customsAgencyId) : null;
    if (!ag && String(at.description || '').includes('تخليص')) {
      ag = matchAgencyForText(at.description);
    }
    if (!ag) continue;
    rows.push({
      id: at.id,
      rowKind: 'treasury_payment',
      date: at.date,
      customsAgencyId: ag.id,
      customsAgencyName: ag.name,
      sourceLabel: '💵 خزينة مدير الحسابات',
      shipmentLabel: at.shipmentLabel || '',
      referenceNo: at.voucherNo || '—',
      description: at.description,
      paidAdvanceAmt: Number(at.amount || 0),
      invoiceDueAmt: 0,
      createdBy: at.createdBy || '',
      deletableType: ''
    });
  }

  // 4) Customs Clearance Invoices / Statements (المستخلصات الفعلية المطلوبة)
  for (const inv of invoices) {
    const ag = getCustomsAgencyById(inv.customsAgencyId);
    if (!ag) continue;
    rows.push({
      id: inv.id,
      rowKind: 'customs_invoice',
      date: inv.date,
      customsAgencyId: ag.id,
      customsAgencyName: ag.name,
      sourceLabel: '📄 مستخلص / فاتورة تخليص جمركي',
      shipmentLabel: inv.shipmentLabel || '',
      referenceNo: inv.invoiceNo || 'مستخلص',
      description: inv.notes || 'مستخلص تخليص جمركي',
      paidAdvanceAmt: 0,
      invoiceDueAmt: Number(inv.amount || 0),
      createdBy: inv.createdBy || '',
      deletableType: 'customs_invoice'
    });
  }

  rows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const agencySummaries = agencies.map(ag => {
    const agRows = rows.filter(r => r.customsAgencyId === ag.id);
    const openBal = +Number(ag.openingBalance || 0).toFixed(2);
    const totalPaid = +agRows.reduce((s, r) => s + r.paidAdvanceAmt, 0).toFixed(2);
    const totalInvoices = +agRows.reduce((s, r) => s + r.invoiceDueAmt, 0).toFixed(2);
    const netBalance = +(openBal + totalPaid - totalInvoices).toFixed(2); // > 0: advance remaining with agency; < 0: payable to agency
    return {
      ...ag,
      openingBalance: openBal,
      txCount: agRows.length,
      totalPaid,
      totalInvoices,
      netBalance
    };
  });

  const grandTotalPaid = +agencySummaries.reduce((s, a) => s + a.totalPaid, 0).toFixed(2);
  const grandTotalInvoices = +agencySummaries.reduce((s, a) => s + a.totalInvoices, 0).toFixed(2);
  const grandNetBalance = +agencySummaries.reduce((s, a) => s + a.netBalance, 0).toFixed(2);

  return {
    agencies: agencySummaries,
    rows,
    grandTotalPaid,
    grandTotalInvoices,
    grandNetBalance
  };
}

function renderCustomsAgenciesTabHtml() {
  const led = computeCustomsAgenciesLedger();
  const canInput = canInputCompanyBankAndCustoms(currentUser);
  const isPartner = canManageCompanyBankAndCustomsAdmin(currentUser);
  const shipments = typeof getLogicalLogShipmentsList === 'function' ? getLogicalLogShipmentsList() : [];

  const filteredRows = _selectedCustomsAgencyFilterId === 'all'
    ? led.rows
    : led.rows.filter(r => r.customsAgencyId === _selectedCustomsAgencyFilterId);
  const selectedAg = _selectedCustomsAgencyFilterId !== 'all'
    ? led.agencies.find(a => a.id === _selectedCustomsAgencyFilterId)
    : null;

  let running = selectedAg ? selectedAg.openingBalance : +led.agencies.reduce((s, a) => s + a.openingBalance, 0).toFixed(2);
  const rowsWithRunning = filteredRows.map(r => {
    running = +(running + r.paidAdvanceAmt - r.invoiceDueAmt).toFixed(2);
    return { ...r, runningBalance: running };
  });

  const filtPaid = +filteredRows.reduce((s, r) => s + r.paidAdvanceAmt, 0).toFixed(2);
  const filtInv = +filteredRows.reduce((s, r) => s + r.invoiceDueAmt, 0).toFixed(2);

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1.5px solid #0369a1;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:1;min-width:220px;">
        <strong style="font-size:0.84rem;color:#0369a1;">🚢 شركة التخليص الجمركي:</strong>
        <select class="form-control" style="flex:1;min-width:220px;max-width:400px;font-weight:900;border-color:#0369a1;" onchange="_selectedCustomsAgencyFilterId=this.value;openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          <option value="all" ${_selectedCustomsAgencyFilterId === 'all' ? 'selected' : ''}>📚 كل شركات التخليص معاً (${led.agencies.length} شركة — ${led.rows.length} حركة)</option>
          ${led.agencies.map(a => `<option value="${a.id}" ${_selectedCustomsAgencyFilterId === a.id ? 'selected' : ''}>🚢 ${a.name} (${a.txCount} حركة — صافي: ${fmtMoney(a.netBalance)})</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${canInput ? `
          <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="openAddCustomsAgencyModal('')">➕ إضافة شركة تخليص</button>
          <button type="button" class="btn btn-sm btn-outline" style="border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="_followUpLedgerSubTab='bank';_bankDirectFormExpanded=true;openAccountsManagerBreakEvenWindowModal('followup_ledgers')">💳🌐 تسجيل دفعة بنكية / فيزا لشركة تخليص</button>
        ` : ''}
        <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printCustomsAgencyStatementPdf('${_selectedCustomsAgencyFilterId}')">🖨️ طباعة كشف حساب التخليص PDF</button>
      </div>
    </div>

    ${led.agencies.length > 0 ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:10px;margin-bottom:12px;">
        ${led.agencies.map(a => `
          <div onclick="_selectedCustomsAgencyFilterId='${_selectedCustomsAgencyFilterId === a.id ? 'all' : a.id}';openAccountsManagerBreakEvenWindowModal('followup_ledgers')" style="cursor:pointer;background:var(--bg-card);padding:10px 12px;border-radius:10px;border:${_selectedCustomsAgencyFilterId === a.id ? '2.5px solid #0369a1' : '1.5px solid var(--border-color)'};border-right:5px solid #0369a1;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
              <div>
                <div style="font-weight:900;color:#0369a1;font-size:0.92rem;">🚢 ${a.name}</div>
                <small style="color:var(--text-muted);">${a.code}${a.phone ? ' | 📞 ' + a.phone : ''}</small>
              </div>
              ${isPartner ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;font-size:0.7rem;" onclick="event.stopPropagation();deleteCustomsAgencyByPartner('${a.id}')" title="حذف شركة التخليص">🗑️</button>` : ''}
            </div>
            <div style="font-size:0.78rem;display:flex;gap:10px;flex-wrap:wrap;margin-top:5px;">
              <span style="color:#15803d;">مدفوع تحت الحساب: <strong>+${fmtMoney(a.totalPaid)}</strong></span>
              <span style="color:#dc2626;">مستخلصات: <strong>−${fmtMoney(a.totalInvoices)}</strong></span>
            </div>
            <div style="font-weight:900;font-size:0.98rem;margin-top:4px;color:${a.netBalance >= 0 ? '#047857' : '#dc2626'};">
              ${a.netBalance > 0 ? `لنا رصيد تحت الحساب: ${fmtMoney(a.netBalance)}` : a.netBalance < 0 ? `مستحق لهم عندنا: ${fmtMoney(Math.abs(a.netBalance))}` : 'الحساب متزن (0 ج.م)'}
            </div>
          </div>
        `).join('')}
      </div>
    ` : `
      <div style="padding:14px;border-radius:10px;background:rgba(2,132,199,0.08);border:1.5px dashed #0284c7;margin-bottom:12px;text-align:center;">
        <strong>لا توجد شركات تخليص جمركي مضافة بعد.</strong> اضغط <strong>«➕ إضافة شركة تخليص»</strong> لإضافة أول شركة وبدء تتبع كشف حسابها أوتوماتيكياً.
      </div>
    `}

    ${canInput && led.agencies.length > 0 ? `
      <form onsubmit="submitCustomsClearanceInvoiceForm(event)" style="background:rgba(220,38,38,0.05);border:1.5px solid #dc2626;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
        <div style="font-weight:900;color:#b91c1c;font-size:0.86rem;margin-bottom:8px;">
          📄➕ تسجيل مستخلص / فاتورة تخليص جمركي فعلية (تُخصم من رصيد الدفعات تحت الحساب):
        </div>
        <div class="at-entry-grid">
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">📅 التاريخ *</label>
            <input id="ci-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-size:0.75rem;font-weight:800;">🚢 شركة التخليص الجمركي *</label>
            <select id="ci-agency-id" class="form-control" required style="font-weight:800;">
              ${renderCustomsAgencyOptionsHtml(_selectedCustomsAgencyFilterId !== 'all' ? _selectedCustomsAgencyFilterId : '', false)}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">🔢 رقم المستخلص / الفاتورة</label>
            <input id="ci-invoice-no" type="text" class="form-control" placeholder="مثال: INV-2026-01" />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-size:0.75rem;font-weight:800;">🚢 تابعة لرسالة حاويات (اختياري)</label>
            <select id="ci-shipment-key" class="form-control">
              <option value="">— بدون ربط برسالة محددة —</option>
              ${shipments.map(s => `<option value="${s.shipmentKey}">🚢 ${s.title || s.shipmentKey}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:900;color:#dc2626;">💰 قيمة المستخلص (ج.م) *</label>
            <input id="ci-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="0.00" required style="font-weight:900;border-color:#dc2626;" />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-size:0.75rem;font-weight:800;">📝 بيان المستخلص / الحاويات</label>
            <input id="ci-notes" type="text" class="form-control" placeholder="مثال: مستخلص تخليص جمركي ونولون وأرضيات رسالة نوفمبر..." required />
          </div>
          <div>
            <button type="submit" class="btn btn-danger" style="width:100%;font-weight:900;padding:8px;">💾 تسجيل المستخلص</button>
          </div>
        </div>
      </form>
    ` : ''}

    <div class="table-responsive">
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>التاريخ</th>
            <th>شركة التخليص</th>
            <th>مصدر الدفع / النوع</th>
            <th>الرسالة / البيان</th>
            <th>رقم المرجع</th>
            <th>مدفوع تحت الحساب (+)</th>
            <th>مستخلص / فاتورة (−)</th>
            <th>الرصيد التراكمي</th>
            ${isPartner ? '<th>حذف</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${selectedAg && selectedAg.openingBalance !== 0 ? `
            <tr style="background:rgba(2,132,199,0.08);font-weight:900;">
              <td>🏁</td>
              <td>—</td>
              <td>${selectedAg.name}</td>
              <td>رصيد افتتاحي سابق</td>
              <td>رصيد أول المدة المرحّل</td>
              <td>—</td>
              <td>${selectedAg.openingBalance > 0 ? fmtMoney(selectedAg.openingBalance) : '—'}</td>
              <td>${selectedAg.openingBalance < 0 ? fmtMoney(Math.abs(selectedAg.openingBalance)) : '—'}</td>
              <td style="color:${selectedAg.openingBalance >= 0 ? '#047857' : '#dc2626'};">${fmtMoney(selectedAg.openingBalance)}</td>
              ${isPartner ? '<td>—</td>' : ''}
            </tr>
          ` : ''}
          ${rowsWithRunning.map((r, idx) => `
            <tr>
              <td><strong>${idx + 1}</strong></td>
              <td style="white-space:nowrap;"><strong>${r.date}</strong></td>
              <td><strong>${r.customsAgencyName}</strong></td>
              <td><span class="badge ${r.rowKind === 'customs_invoice' ? 'badge-danger' : 'badge-info'}">${r.sourceLabel}</span></td>
              <td>${r.shipmentLabel ? `<div style="font-size:0.74rem;color:#047857;font-weight:800;">🚢 ${r.shipmentLabel}</div>` : ''}${r.description}</td>
              <td>${r.referenceNo || '—'}</td>
              <td style="color:#16a34a;font-weight:900;white-space:nowrap;">${r.paidAdvanceAmt > 0 ? '+' + fmtMoney(r.paidAdvanceAmt) : '—'}</td>
              <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.invoiceDueAmt > 0 ? '−' + fmtMoney(r.invoiceDueAmt) : '—'}</td>
              <td style="font-weight:900;white-space:nowrap;color:${r.runningBalance >= 0 ? '#047857' : '#dc2626'};">${fmtMoney(r.runningBalance)}</td>
              ${isPartner ? `
                <td>
                  ${r.deletableType === 'customs_invoice'
                    ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteCustomsClearanceInvoiceByPartner('${r.id}')">🗑️</button>`
                    : r.deletableType === 'bank_direct'
                      ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteCompanyBankDirectTxByPartner('${r.id}')">🗑️</button>`
                      : '<small style="color:var(--text-muted);">مربوط</small>'}
                </td>
              ` : ''}
            </tr>
          `).join('') || `<tr><td colspan="${isPartner ? 10 : 9}" style="text-align:center;padding:16px;color:var(--text-muted);">لا توجد حركات مسجلة لشركات التخليص الجمركي بعد.</td></tr>`}
        </tbody>
        <tfoot>
          <tr style="background:rgba(3,105,161,0.12);font-weight:900;">
            <td colspan="6">الإجمالي (${rowsWithRunning.length} حركة)</td>
            <td style="color:#15803d;">+${fmtMoney(filtPaid)}</td>
            <td style="color:#dc2626;">−${fmtMoney(filtInv)}</td>
            <td style="color:${running >= 0 ? '#047857' : '#dc2626'};">${fmtMoney(running)} (${running >= 0 ? 'لنا تحت الحساب' : 'مستحق لهم'})</td>
            ${isPartner ? '<td>—</td>' : ''}
          </tr>
        </tfoot>
      </table>
    </div>
  `;
}

function printCustomsAgencyStatementPdf(agencyId = 'all') {
  const led = computeCustomsAgenciesLedger();
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const ag = agencyId && agencyId !== 'all' ? led.agencies.find(a => a.id === agencyId) : null;
  const rows = ag ? led.rows.filter(r => r.customsAgencyId === ag.id) : led.rows;
  let running = ag ? ag.openingBalance : +led.agencies.reduce((s, a) => s + a.openingBalance, 0).toFixed(2);
  const totPaid = +rows.reduce((s, r) => s + r.paidAdvanceAmt, 0).toFixed(2);
  const totInv = +rows.reduce((s, r) => s + r.invoiceDueAmt, 0).toFixed(2);

  const bodyHtml = `
    <div style="border:2.5px solid #000;padding:18px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:#0369a1;">🚢 كشف حساب التخليص الجمركي — ${ag ? ag.name : 'جميع شركات التخليص'}</h2>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:12px;"><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:6px;">#</th>
            <th style="border:1px solid #000;padding:6px;">التاريخ</th>
            <th style="border:1px solid #000;padding:6px;">شركة التخليص</th>
            <th style="border:1px solid #000;padding:6px;">المصدر / النوع</th>
            <th style="border:1px solid #000;padding:6px;">البيان / الرسالة</th>
            <th style="border:1px solid #000;padding:6px;">مدفوع تحت الحساب (+)</th>
            <th style="border:1px solid #000;padding:6px;">مستخلص / فاتورة (−)</th>
            <th style="border:1px solid #000;padding:6px;">الرصيد التراكمي</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => {
            running = +(running + r.paidAdvanceAmt - r.invoiceDueAmt).toFixed(2);
            return `
              <tr>
                <td style="border:1px solid #000;padding:5px;text-align:center;">${i + 1}</td>
                <td style="border:1px solid #000;padding:5px;white-space:nowrap;">${r.date}</td>
                <td style="border:1px solid #000;padding:5px;font-weight:700;">${r.customsAgencyName}</td>
                <td style="border:1px solid #000;padding:5px;">${r.sourceLabel}</td>
                <td style="border:1px solid #000;padding:5px;">${r.shipmentLabel ? '[' + r.shipmentLabel + '] ' : ''}${r.description}</td>
                <td style="border:1px solid #000;padding:5px;text-align:center;color:#15803d;font-weight:800;">${r.paidAdvanceAmt > 0 ? fmtMoney(r.paidAdvanceAmt) : '—'}</td>
                <td style="border:1px solid #000;padding:5px;text-align:center;color:#b91c1c;font-weight:800;">${r.invoiceDueAmt > 0 ? fmtMoney(r.invoiceDueAmt) : '—'}</td>
                <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:900;">${fmtMoney(running)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9;font-weight:900;">
            <td colspan="5" style="border:1px solid #000;padding:7px;text-align:center;">الإجمالي (${rows.length} حركة)</td>
            <td style="border:1px solid #000;padding:7px;text-align:center;color:#15803d;">${fmtMoney(totPaid)}</td>
            <td style="border:1px solid #000;padding:7px;text-align:center;color:#b91c1c;">${fmtMoney(totInv)}</td>
            <td style="border:1px solid #000;padding:7px;text-align:center;">${fmtMoney(running)} (${running >= 0 ? 'لنا تحت الحساب' : 'مستحق لهم'})</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;

  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(bodyHtml, `كشف حساب التخليص الجمركي — ${ag ? ag.name : 'الكل'}`, true);
  }
}


/* ============================================================================
   INDEPENDENT PALLET DEPOSIT CUSTODY VAULT (عهدة وخزنة تأمين الطبالي — طرف المدير الإداري)
   - Completely isolated from Admin Manager Expense/Scrap Custody AND Accounts Manager Treasury!
   - Tracks: live vault balance, exact per-client balance ("لمِين الفلوس دي"),
     deposit date, refund date, quick 1-click refund, and PDF statement.
   ============================================================================ */
let _palletDepositVaultClientFilter = 'all';

function canInputPalletDepositVault(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  if (user.roleKey === 'accountant' || user.id === 'u-4') return true;
  return false;
}

function getPalletDepositVaultOpeningBalance() {
  return +Number(state?.factoryInfo?.palletDepositVaultOpeningBalance || 0).toFixed(2);
}

function setPalletDepositVaultOpeningBalanceByPartner() {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ ضبط الرصيد الافتتاحي لخزنة تأمين الطبالي متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const cur = getPalletDepositVaultOpeningBalance();
  const raw = prompt('👑 أدخل الرصيد الافتتاحي لخزنة تأمين الطبالي (ج.م) قبل العمل على البرنامج:', String(cur));
  if (raw === null) return;
  const val = Number(String(raw).trim());
  if (!Number.isFinite(val)) {
    alert('⚠️ يرجى إدخال رقم صحيح.');
    return;
  }
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.palletDepositVaultOpeningBalance = +val.toFixed(2);
  state.factoryInfo.palletDepositVaultOpeningUpdatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  saveState(`👑🛡️ ضبط الرصيد الافتتاحي لخزنة تأمين الطبالي إلى ${fmtMoney(val)} بواسطة ${currentUser?.name}`);
  refreshActivePalletDepositVaultViews();
}

function refreshActivePalletDepositVaultViews() {
  if (typeof _adminCustodyModalSubTab !== 'undefined' && _adminCustodyModalSubTab === 'pallet_deposit_vault' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot && modalRoot.innerHTML && modalRoot.innerHTML.includes('openAdminCustodyAndTimesheetWindowModal')) {
      openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault');
      return;
    }
  }
  if (typeof _followUpLedgerSubTab !== 'undefined' && _followUpLedgerSubTab === 'pallet_deposit_vault' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
    return;
  }
  if (typeof render === 'function') render();
}

function computePalletDepositVaultMetrics() {
  const allFin = (Array.isArray(state?.financialTransactions) ? state.financialTransactions : []).filter(Boolean);
  const openingBalance = getPalletDepositVaultOpeningBalance();

  const rawRows = allFin
    .filter(tx => tx.accountType === 'pallet_deposit' || tx.type === 'pallet_deposit_payment' || tx.type === 'pallet_deposit_refund')
    .filter(tx => Number(tx.paidAmount || tx.totalAmount || 0) > 0)
    .map(tx => {
      const isRefund = tx.type === 'pallet_deposit_refund';
      const amt = +Number(tx.paidAmount || tx.totalAmount || 0).toFixed(2);
      const pm = String(tx.paymentMethod || '');
      const isBankHeld = pm.includes('تحويل بنكي') || Boolean(tx.bankAccountId);
      const clientObj = (state?.partners || []).find(p => p && ((tx.partnerId && p.id === tx.partnerId) || (tx.partnerName && p.name && p.name.trim() === tx.partnerName.trim())));
      return {
        id: tx.id,
        date: String(tx.date || '').slice(0, 10),
        createdAt: tx.createdAt || tx.updatedAt || '',
        clientId: clientObj ? clientObj.id : (tx.partnerId || tx.partnerName || 'unknown'),
        clientCode: clientObj ? (clientObj.code || 'CL') : (tx.partnerCode || 'CL'),
        clientName: clientObj ? clientObj.name : (tx.partnerName || 'عميل'),
        isRefund,
        direction: isRefund ? 'out' : 'in',
        palletsCount: Math.max(0, Number(tx.palletsCount || 0)),
        amount: amt,
        collectAmt: isRefund ? 0 : amt,
        refundAmt: isRefund ? amt : 0,
        isBankHeld,
        paymentMethod: pm || 'خزنة تأمين الطبالي (المدير الإداري)',
        voucherNo: tx.voucherNo || '—',
        description: tx.description || (isRefund ? 'رد تأمين طبالي للعميل' : 'تحصيل تأمين طبالي من العميل'),
        createdBy: tx.createdBy || ''
      };
    })
    .sort((a, b) => {
      const dc = String(a.date || '').localeCompare(String(b.date || ''));
      if (dc !== 0) return dc;
      return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
    });

  let runningVault = openingBalance;
  const rows = rawRows.map(r => {
    if (!r.isBankHeld) {
      runningVault = +(runningVault + r.collectAmt - r.refundAmt).toFixed(2);
    }
    return { ...r, runningVaultBalance: runningVault };
  });

  const cashRows = rows.filter(r => !r.isBankHeld);
  const totalCollected = +cashRows.reduce((s, r) => s + r.collectAmt, 0).toFixed(2);
  const totalRefunded = +cashRows.reduce((s, r) => s + r.refundAmt, 0).toFixed(2);
  const liveVaultBalance = +(openingBalance + totalCollected - totalRefunded).toFixed(2);

  // Per-Client breakdown: who owns the money in the vault + deposit dates + refund dates!
  const clientMap = new Map();
  for (const r of rows) {
    const key = r.clientId || r.clientName;
    if (!clientMap.has(key)) {
      clientMap.set(key, {
        clientId: r.clientId,
        clientCode: r.clientCode,
        clientName: r.clientName,
        totalCollected: 0,
        totalRefunded: 0,
        palletsCollected: 0,
        palletsRefunded: 0,
        netBalance: 0,
        netPalletsHeld: 0,
        depositDates: [],
        refundDates: [],
        txCount: 0
      });
    }
    const c = clientMap.get(key);
    c.txCount += 1;
    if (r.isRefund) {
      c.totalRefunded = +(c.totalRefunded + r.refundAmt).toFixed(2);
      c.palletsRefunded += r.palletsCount;
      if (r.date && !c.refundDates.includes(r.date)) c.refundDates.push(r.date);
    } else {
      c.totalCollected = +(c.totalCollected + r.collectAmt).toFixed(2);
      c.palletsCollected += r.palletsCount;
      if (r.date && !c.depositDates.includes(r.date)) c.depositDates.push(r.date);
    }
    c.netBalance = +(c.totalCollected - c.totalRefunded).toFixed(2);
    c.netPalletsHeld = Math.max(0, c.palletsCollected - c.palletsRefunded);
  }

  const clientSummaries = Array.from(clientMap.values()).sort((a, b) => {
    if ((b.netBalance > 0 ? 1 : 0) !== (a.netBalance > 0 ? 1 : 0)) return (b.netBalance > 0 ? 1 : 0) - (a.netBalance > 0 ? 1 : 0);
    return b.netBalance - a.netBalance;
  });

  const activeClientsCount = clientSummaries.filter(c => c.netBalance > 0).length;

  return {
    openingBalance,
    totalCollected,
    totalRefunded,
    liveVaultBalance,
    activeClientsCount,
    clientSummaries,
    rows
  };
}

function prefillPalletDepositRefundForClient(clientId, maxBalance, netPallets) {
  const dirEl = document.getElementById('pdv-direction');
  const clEl = document.getElementById('pdv-client-id');
  const amtEl = document.getElementById('pdv-amount');
  const pltEl = document.getElementById('pdv-pallets-count');
  const descEl = document.getElementById('pdv-desc');
  if (dirEl) dirEl.value = 'refund';
  if (clEl && clientId) clEl.value = clientId;
  if (amtEl && Number(maxBalance) > 0) amtEl.value = Number(maxBalance);
  if (pltEl && Number(netPallets) > 0) pltEl.value = Number(netPallets);
  if (descEl) descEl.value = `رد تأمين طبالي للعميل من خزنة تأمين الطبالي (المدير الإداري)`;
  if (amtEl) amtEl.focus();
}

function submitPalletDepositVaultTxForm(e) {
  if (e) e.preventDefault();
  if (!canInputPalletDepositVault(currentUser)) {
    alert('⛔ تسجيل حركات خزنة تأمين الطبالي متاح للمدير الإداري والشركاء والمحاسب ومدير الحسابات فقط.');
    return;
  }
  const date = document.getElementById('pdv-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const dir = document.getElementById('pdv-direction')?.value || 'collect';
  const clientId = document.getElementById('pdv-client-id')?.value || '';
  const palletsCount = Math.max(0, Number(document.getElementById('pdv-pallets-count')?.value || 0));
  const amount = +Math.max(0, Number(document.getElementById('pdv-amount')?.value || 0)).toFixed(2);
  const desc = (document.getElementById('pdv-desc')?.value || '').trim();
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);

  if (!clientObj) {
    alert('⚠️ يرجى اختيار العميل أولاً.');
    return;
  }
  if (amount <= 0) {
    alert('⚠️ يرجى إدخال مبلغ تأمين صحيح أكبر من صفر.');
    return;
  }

  const isRefund = dir === 'refund';
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const voucherNo = 'PDEP-' + String(Date.now()).slice(-5);
  const txId = typeof uid === 'function' ? uid('fin') : ('fin-' + Date.now());

  state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
  state.financialTransactions.unshift({
    id: txId,
    voucherNo,
    date,
    type: isRefund ? 'pallet_deposit_refund' : 'pallet_deposit_payment',
    typeLabel: isRefund ? '🔄 رد تأمين طبالي للعميل (خزنة تأمين الطبالي)' : '🛡️ تحصيل تأمين طبالي (خزنة تأمين الطبالي)',
    accountType: 'pallet_deposit',
    custodyVault: 'pallet_deposit_vault',
    partnerId: clientObj.id,
    partnerCode: clientObj.code || 'CL',
    partnerName: clientObj.name,
    palletsCount,
    totalAmount: amount,
    paidAmount: amount,
    remainingAmount: 0,
    paymentMethod: 'خزنة تأمين الطبالي (المدير الإداري)',
    description: desc || (isRefund
      ? `رد تأمين عدد (${palletsCount || '—'}) طبالي/بالتة للعميل ${clientObj.name} من خزنة تأمين الطبالي`
      : `استلام تأمين عدد (${palletsCount || '—'}) طبالي/بالتة من العميل ${clientObj.name} في خزنة تأمين الطبالي`),
    createdBy: currentUser?.name || 'المدير الإداري',
    createdAt: now,
    updatedAt: now
  });

  saveState(`🛡️ ${isRefund ? 'رد' : 'استلام'} تأمين طبالي للعميل (${clientObj.name}) بمبلغ ${fmtMoney(amount)} (${palletsCount} طبلية) في خزنة تأمين الطبالي بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم ${isRefund ? 'رد' : 'استلام'} تأمين الطبالي (${fmtMoney(amount)}) للعميل ${clientObj.name} وتحديث الخزنة وكشف العميل`, 'success');
  }
  refreshActivePalletDepositVaultViews();
}

function deletePalletDepositVaultTxByPartner(txId) {
  if (!canManageCompanyBankAndCustomsAdmin(currentUser)) {
    alert('⛔ حذف حركات خزنة تأمين الطبالي متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const tx = (state?.financialTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  if (!confirm(`👑🗑️ هل تريد حذف حركة تأمين الطبالي (${tx.partnerName} — ${fmtMoney(tx.paidAmount || tx.totalAmount)}) نهائياً؟`)) return;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.id);
  state.financialTransactions = (state.financialTransactions || []).filter(t => t && t.id !== txId);
  if (typeof removeLinkedAutoSyncTransactionsForFinTx === 'function') {
    removeLinkedAutoSyncTransactionsForFinTx(tx.id);
  }
  saveState(`👑🗑️ حذف حركة تأمين طبالي (${tx.partnerName} — ${fmtMoney(tx.paidAmount || tx.totalAmount)}) بواسطة ${currentUser?.name}`);
  refreshActivePalletDepositVaultViews();
}

function renderPalletDepositVaultTabHtml() {
  const m = computePalletDepositVaultMetrics();
  const canInput = canInputPalletDepositVault(currentUser);
  const isPartner = canManageCompanyBankAndCustomsAdmin(currentUser);
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const defaultPalletPrice = Number(state?.catalog?.woodenPalletUnitPrice || 500);

  const filteredRows = _palletDepositVaultClientFilter === 'all'
    ? m.rows
    : m.rows.filter(r => r.clientId === _palletDepositVaultClientFilter);

  return `
    <div style="background:rgba(124,58,237,0.05);border:2px solid #7c3aed;border-radius:14px;padding:12px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#5b21b6;font-size:1.02rem;">
            🛡️ عهدة وخزنة تأمين الطبالي / البالتات المستقلة (طرف المدير الإداري)
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            عهدة منفصلة 100% عن مصروفات وهوالك المدير الإداري وعن خزينة مدير الحسابات — مربوطة أوتوماتيكياً بحساب تأمين البالتات لكل عميل
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${isPartner ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="setPalletDepositVaultOpeningBalanceByPartner()">
              👑🏁 رصيد افتتاحي (${fmtMoney(m.openingBalance)})
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;" onclick="printPalletDepositVaultPdf('${_palletDepositVaultClientFilter}')">
            🖨️ طباعة كشف خزنة تأمين الطبالي PDF
          </button>
        </div>
      </div>

      <!-- Vault Summary Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;">
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1.5px solid #7c3aed;border-right:5px solid #7c3aed;">
          <small style="color:var(--text-muted);font-weight:800;">💰 الفلوس الموجودة في خزنة تأمين الطبالي الآن</small>
          <div style="font-weight:900;font-size:1.2rem;color:#5b21b6;margin-top:2px;">${fmtMoney(m.liveVaultBalance)}</div>
          <small style="color:#6d28d9;font-weight:800;">أمانة لعدد (${m.activeClientsCount}) عميل حالياً</small>
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);border-right:4px solid #16a34a;">
          <small style="color:var(--text-muted);font-weight:800;">📥 إجمالي التأمينات المستلمة (+)</small>
          <div style="font-weight:900;font-size:1.08rem;color:#15803d;margin-top:2px;">+${fmtMoney(m.totalCollected)}</div>
          ${m.openingBalance !== 0 ? `<small style="color:var(--text-muted);">+ افتتاحي: ${fmtMoney(m.openingBalance)}</small>` : ''}
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);border-right:4px solid #dc2626;">
          <small style="color:var(--text-muted);font-weight:800;">📤 إجمالي التأمينات المردودة للعملاء (−)</small>
          <div style="font-weight:900;font-size:1.08rem;color:#dc2626;margin-top:2px;">−${fmtMoney(m.totalRefunded)}</div>
        </div>
      </div>

      <!-- Entry Form (Collect or Refund Pallet Deposit) -->
      ${canInput ? `
        <form onsubmit="submitPalletDepositVaultTxForm(event)" style="background:var(--bg-card);border:1.5px solid #7c3aed;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <div style="font-weight:900;color:#5b21b6;font-size:0.88rem;margin-bottom:8px;">
            ➕ تسجيل استلام أو رد تأمين طبالي في خزنة تأمين الطبالي:
          </div>
          <div class="at-entry-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">📅 التاريخ *</label>
              <input id="pdv-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">🔄 نوع الحركة *</label>
              <select id="pdv-direction" class="form-control" style="font-weight:900;border-color:#7c3aed;">
                <option value="collect">📥 استلام تأمين طبالي من العميل (+ للخزنة)</option>
                <option value="refund">📤 رد تأمين طبالي للعميل (− من الخزنة)</option>
              </select>
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-size:0.75rem;font-weight:800;">👤 العميل *</label>
              <select id="pdv-client-id" class="form-control" required style="font-weight:900;">
                <option value="">— اختر العميل —</option>
                ${clients.map(c => `<option value="${c.id}" ${_palletDepositVaultClientFilter === c.id ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">🪵 عدد الطبالي / البالتات</label>
              <input id="pdv-pallets-count" type="number" min="0" step="1" class="form-control" value="2" oninput="const a=document.getElementById('pdv-amount');if(a&&Number(this.value)>0)a.value=Number(this.value)*${defaultPalletPrice};" style="font-weight:900;text-align:center;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:900;color:#5b21b6;">💰 المبلغ (ج.م) *</label>
              <input id="pdv-amount" type="number" step="0.01" min="0.01" class="form-control" value="${2 * defaultPalletPrice}" required style="font-weight:900;border:2px solid #7c3aed;" />
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-size:0.75rem;font-weight:800;">📝 البيان / رقم السيارة / ملاحظات</label>
              <input id="pdv-desc" type="text" class="form-control" placeholder="مثال: استلام تأمين 2 طبلية مع سيارة رقم ... أو رد التأمين بعد رجوع الطبالي" />
            </div>
            <div>
              <button type="submit" class="btn btn-primary" style="width:100%;background:#7c3aed;border-color:#7c3aed;font-weight:900;padding:8px;">
                💾 حفظ في خزنة الطبالي
              </button>
            </div>
          </div>
        </form>
      ` : ''}

      <!-- Per-Client Breakdown: WHO owns the money + Deposit Date + Refund Date -->
      <div style="margin-bottom:14px;">
        <div style="font-weight:900;color:#0f172a;font-size:0.9rem;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <span>👤 توزيع رصيد خزنة تأمين الطبالي على العملاء (لمِين الفلوس وتواريخ الدفع والرد):</span>
          ${_palletDepositVaultClientFilter !== 'all' ? `<button type="button" class="btn btn-sm btn-outline" onclick="_palletDepositVaultClientFilter='all';refreshActivePalletDepositVaultViews()">عرض كل العملاء</button>` : ''}
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>العميل</th>
                <th>الطبالي المؤمّنة</th>
                <th>تاريخ دفع التأمين</th>
                <th>إجمالي المدفوع (+)</th>
                <th>تاريخ رد التأمين</th>
                <th>إجمالي المردود (−)</th>
                <th>المتبقي له بالخزنة الآن</th>
                ${canInput ? '<th>إجراء سريع</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${m.clientSummaries.map(c => `
                <tr style="${c.netBalance > 0 ? 'background:rgba(124,58,237,0.06);' : ''}">
                  <td>
                    <strong style="cursor:pointer;color:#5b21b6;" onclick="_palletDepositVaultClientFilter='${_palletDepositVaultClientFilter === c.clientId ? 'all' : c.clientId}';refreshActivePalletDepositVaultViews()">[${c.clientCode}] ${c.clientName}</strong>
                  </td>
                  <td><strong>${c.netPalletsHeld} طبلية</strong> <small style="color:var(--text-muted);">(دفع: ${c.palletsCollected} / رد: ${c.palletsRefunded})</small></td>
                  <td style="white-space:nowrap;color:#15803d;font-weight:800;">${c.depositDates.join(' ، ') || '—'}</td>
                  <td style="color:#15803d;font-weight:900;">${fmtMoney(c.totalCollected)}</td>
                  <td style="white-space:nowrap;color:#dc2626;font-weight:800;">${c.refundDates.join(' ، ') || 'لم يُرد بعد'}</td>
                  <td style="color:#dc2626;font-weight:900;">${fmtMoney(c.totalRefunded)}</td>
                  <td style="font-weight:900;font-size:0.95rem;color:${c.netBalance > 0 ? '#5b21b6' : '#15803d'};">
                    ${c.netBalance > 0 ? fmtMoney(c.netBalance) : '0 ج.م (مُسوّى ✅)'}
                  </td>
                  ${canInput ? `
                    <td>
                      ${c.netBalance > 0
                        ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 8px;font-size:0.74rem;font-weight:800;" onclick="prefillPalletDepositRefundForClient('${c.clientId}', ${c.netBalance}, ${c.netPalletsHeld})">🔄 رد التأمين</button>`
                        : '<span class="badge badge-success">خالص</span>'}
                    </td>
                  ` : ''}
                </tr>
              `).join('') || `<tr><td colspan="${canInput ? 8 : 7}" style="text-align:center;padding:14px;color:var(--text-muted);">لا توجد تأمينات طبالي مسجلة بعد.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Full Chronological Log -->
      <div>
        <div style="font-weight:900;color:#0f172a;font-size:0.9rem;margin-bottom:6px;">
          📋 سجل حركات خزنة تأمين الطبالي بالتفصيل (${filteredRows.length} حركة):
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>التاريخ</th>
                <th>العميل</th>
                <th>النوع</th>
                <th>عدد الطبالي</th>
                <th>استلام (+)</th>
                <th>رد (−)</th>
                <th>رصيد الخزنة</th>
                <th>البيان والسند</th>
                <th>بواسطة</th>
                ${isPartner ? '<th>حذف</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${filteredRows.map((r, idx) => `
                <tr>
                  <td><strong>${idx + 1}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date}</strong></td>
                  <td><strong>[${r.clientCode}] ${r.clientName}</strong></td>
                  <td><span class="badge ${r.isRefund ? 'badge-danger' : 'badge-success'}">${r.isRefund ? '📤 رد تأمين' : '📥 استلام تأمين'}</span></td>
                  <td><strong>${r.palletsCount || '—'}</strong></td>
                  <td style="color:#15803d;font-weight:900;white-space:nowrap;">${r.collectAmt > 0 ? '+' + fmtMoney(r.collectAmt) : '—'}</td>
                  <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.refundAmt > 0 ? '−' + fmtMoney(r.refundAmt) : '—'}</td>
                  <td style="font-weight:900;color:#5b21b6;white-space:nowrap;">${r.isBankHeld ? '<small>بنكي</small>' : fmtMoney(r.runningVaultBalance)}</td>
                  <td>${r.description} <small style="color:var(--text-muted);">(${r.voucherNo})</small></td>
                  <td>${r.createdBy || '—'}</td>
                  ${isPartner ? `<td><button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deletePalletDepositVaultTxByPartner('${r.id}')">🗑️</button></td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="${isPartner ? 11 : 10}" style="text-align:center;padding:14px;">لا توجد حركات مسجلة.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function printPalletDepositVaultPdf(clientFilter = 'all') {
  const m = computePalletDepositVaultMetrics();
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const rows = clientFilter && clientFilter !== 'all' ? m.rows.filter(r => r.clientId === clientFilter) : m.rows;
  const activeClients = m.clientSummaries.filter(c => c.netBalance > 0);

  const html = `
    <div style="border:2.5px solid #000;padding:18px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:#5b21b6;">🛡️ كشف عهدة وخزنة تأمين الطبالي / البالتات (طرف المدير الإداري)</h2>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:12px;"><strong>الرصيد الحالي بالخزنة:</strong> ${fmtMoney(m.liveVaultBalance)}<br/><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      <h3 style="margin:0 0 6px;font-size:14px;">👤 العملاء الذين لهم رصيد تأمين طبالي بالخزنة حالياً (${activeClients.length}):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
        <thead>
          <tr style="background:#ede9fe;">
            <th style="border:1px solid #000;padding:5px;">العميل</th>
            <th style="border:1px solid #000;padding:5px;">الطبالي</th>
            <th style="border:1px solid #000;padding:5px;">تاريخ الدفع</th>
            <th style="border:1px solid #000;padding:5px;">المدفوع (+)</th>
            <th style="border:1px solid #000;padding:5px;">تاريخ الرد</th>
            <th style="border:1px solid #000;padding:5px;">المردود (−)</th>
            <th style="border:1px solid #000;padding:5px;">المتبقي بالخزنة</th>
          </tr>
        </thead>
        <tbody>
          ${m.clientSummaries.map(c => `
            <tr>
              <td style="border:1px solid #000;padding:5px;font-weight:800;">[${c.clientCode}] ${c.clientName}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${c.netPalletsHeld}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${c.depositDates.join(' ، ') || '—'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#15803d;font-weight:800;">${fmtMoney(c.totalCollected)}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${c.refundDates.join(' ، ') || 'لم يُرد بعد'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#b91c1c;font-weight:800;">${fmtMoney(c.totalRefunded)}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:900;">${fmtMoney(c.netBalance)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <h3 style="margin:0 0 6px;font-size:14px;">📋 سجل الحركات الزمني الكامل (${rows.length} حركة):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:5px;">#</th>
            <th style="border:1px solid #000;padding:5px;">التاريخ</th>
            <th style="border:1px solid #000;padding:5px;">العميل</th>
            <th style="border:1px solid #000;padding:5px;">النوع</th>
            <th style="border:1px solid #000;padding:5px;">الطبالي</th>
            <th style="border:1px solid #000;padding:5px;">استلام (+)</th>
            <th style="border:1px solid #000;padding:5px;">رد (−)</th>
            <th style="border:1px solid #000;padding:5px;">رصيد الخزنة</th>
            <th style="border:1px solid #000;padding:5px;">البيان</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${i + 1}</td>
              <td style="border:1px solid #000;padding:4px;white-space:nowrap;">${r.date}</td>
              <td style="border:1px solid #000;padding:4px;font-weight:700;">${r.clientName}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.isRefund ? 'رد تأمين' : 'استلام تأمين'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.palletsCount || '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#15803d;font-weight:800;">${r.collectAmt > 0 ? fmtMoney(r.collectAmt) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#b91c1c;font-weight:800;">${r.refundAmt > 0 ? fmtMoney(r.refundAmt) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;font-weight:900;">${fmtMoney(r.runningVaultBalance)}</td>
              <td style="border:1px solid #000;padding:4px;">${r.description}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(html, 'كشف عهدة وخزنة تأمين الطبالي (المدير الإداري)', true);
  }
}
