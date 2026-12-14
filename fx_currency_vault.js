/* ============================================================================
   FOREIGN CURRENCY VAULT (USD / EUR / CUSTOM) LINKED TO EGP TREASURY (v213)
   - Permissions: STRICTLY Partners (م. عبدالمنعم / م. وهدان) + Accounts Manager (u-3) ONLY!
   - Features:
     * Separate live vault balance + editable Opening Balance per currency (USD, EUR, ...)
     * 4 operation modes:
       1) sell_fx_to_egp: Sell foreign currency -> deducts from FX Vault & credits EGP Treasury under "💱 بيع عملة" (fx_sell)
       2) buy_fx_from_egp: Buy foreign currency -> debits EGP Treasury under "💱 شراء عملة" (fx_buy) & credits FX Vault
       3) direct_in: Direct foreign currency deposit (no EGP Treasury effect)
       4) direct_out: Direct foreign currency payout (no EGP Treasury effect)
     * Full Edit & Delete with automatic synchronized update/deletion of linked EGP Treasury record!
     * Currency filter pills, live totals footer, Print PDF, WhatsApp Image & WhatsApp PDF!
   ============================================================================ */

let _fxVaultCurrencyFilter = 'ALL'; // 'ALL' | 'USD' | 'EUR' | ...

const FX_DEFAULT_CURRENCIES = [
  { code: 'USD', name: 'دولار أمريكي', symbol: '$', color: '#15803d', icon: '💵' },
  { code: 'EUR', name: 'يورو أوروبي', symbol: '€', color: '#1d4ed8', icon: '💶' }
];

function canAccessFxCurrencyVault(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return false;
}

function getFxVaultCurrenciesList() {
  const map = new Map();
  FX_DEFAULT_CURRENCIES.forEach(c => map.set(c.code, { ...c }));
  const customList = Array.isArray(state?.factoryInfo?.fxVaultCustomCurrencies) ? state.factoryInfo.fxVaultCustomCurrencies : [];
  customList.forEach(c => {
    const code = String(c?.code || '').trim().toUpperCase();
    if (code && !map.has(code)) {
      map.set(code, { code, name: c.name || code, symbol: c.symbol || code, color: '#7c3aed', icon: '💱' });
    }
  });
  const openMap = state?.factoryInfo?.fxVaultOpeningBalances || {};
  Object.keys(openMap).forEach(k => {
    const code = String(k || '').trim().toUpperCase();
    if (code && !map.has(code)) map.set(code, { code, name: code, symbol: code, color: '#7c3aed', icon: '💱' });
  });
  (state?.fxVaultTransactions || []).forEach(t => {
    const code = String(t?.currency || '').trim().toUpperCase();
    if (code && !map.has(code)) map.set(code, { code, name: code, symbol: code, color: '#7c3aed', icon: '💱' });
  });
  (state?.accountsTreasuryTransactions || []).forEach(t => {
    if (t && (t.analysisKey === 'fx_vault' || t.analysisKey === 'fx_buy' || t.analysisKey === 'fx_sell') && t.fxCurrency) {
      const code = String(t.fxCurrency).trim().toUpperCase();
      if (code && !map.has(code)) map.set(code, { code, name: code, symbol: code, color: '#7c3aed', icon: '💱' });
    }
  });
  return Array.from(map.values());
}

function getFxCurrencyOpeningBalance(code) {
  const c = String(code || '').trim().toUpperCase();
  return +Number(state?.factoryInfo?.fxVaultOpeningBalances?.[c] || 0).toFixed(2);
}

function setFxCurrencyOpeningBalancePrompt(code) {
  if (!canAccessFxCurrencyVault(currentUser)) {
    alert('⛔ خزنة العملات الأجنبية متاحة للشركاء ومدير الحسابات فقط!');
    return;
  }
  const c = String(code || 'USD').trim().toUpperCase();
  const cur = getFxCurrencyOpeningBalance(c);
  const raw = prompt(`🏁 أدخل الرصيد الافتتاحي لخزنة (${c}) قبل العمل على النظام:`, String(cur));
  if (raw === null) return;
  const val = Number(String(raw).trim());
  if (!Number.isFinite(val)) {
    alert('⚠️ يرجى إدخال رقم صحيح.');
    return;
  }
  const nowIso = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.fxVaultOpeningBalances = state.factoryInfo.fxVaultOpeningBalances || {};
  state.factoryInfo.fxVaultOpeningBalances[c] = +val.toFixed(2);
  state.factoryInfo.fxVaultOpeningMeta = state.factoryInfo.fxVaultOpeningMeta || {};
  state.factoryInfo.fxVaultOpeningMeta[c] = { updatedAt: nowIso, updatedBy: currentUser?.name || '' };
  state.factoryInfo.fxVaultOpeningUpdatedAt = nowIso;
  saveState(`🏁 ضبط الرصيد الافتتاحي لخزنة العملة (${c}) إلى ${fmtNum(val, 2)} ${c} بواسطة ${currentUser?.name}`);
  refreshActiveFxVaultViews();
}

function addCustomCurrencyToFxVaultPrompt() {
  if (!canAccessFxCurrencyVault(currentUser)) return;
  const rawCode = prompt('💱 أدخل رمز العملة الجديدة بالإنجليزية (مثال: SAR أو GBP أو AED):', 'SAR');
  if (!rawCode) return;
  const code = String(rawCode).trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  if (code.length < 2) {
    alert('⚠️ يرجى إدخال رمز عملة صحيح (حرفين إلى 5 حروف إنجليزية).');
    return;
  }
  const name = prompt(`اسم العملة بالعربي لـ (${code}):`, code === 'SAR' ? 'ريال سعودي' : code === 'GBP' ? 'جنيه إسترليني' : code) || code;
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.fxVaultCustomCurrencies = Array.isArray(state.factoryInfo.fxVaultCustomCurrencies) ? state.factoryInfo.fxVaultCustomCurrencies : [];
  if (!state.factoryInfo.fxVaultCustomCurrencies.some(x => x.code === code) && !FX_DEFAULT_CURRENCIES.some(x => x.code === code)) {
    state.factoryInfo.fxVaultCustomCurrencies.push({ code, name: name.trim(), symbol: code });
  }
  saveState(`💱 إضافة عملة جديدة (${code} — ${name}) لخزنة العملات الأجنبية بواسطة ${currentUser?.name}`);
  _fxVaultCurrencyFilter = code;
  refreshActiveFxVaultViews();
}

function refreshActiveFxVaultViews() {
  if (typeof _acctExpModalSubTab !== 'undefined' && _acctExpModalSubTab === 'fx_vault' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('fx_vault');
    return;
  }
  if (typeof _followUpLedgerSubTab !== 'undefined' && _followUpLedgerSubTab === 'fx_vault' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
    return;
  }
  if (typeof render === 'function') render();
}

function computeFxCurrencyVaultMetrics() {
  const currencies = getFxVaultCurrenciesList();
  const fxDirect = (Array.isArray(state?.fxVaultTransactions) ? state.fxVaultTransactions : []).filter(Boolean);
  const linkedTreasuryIds = new Set(fxDirect.map(t => t.linkedTreasuryTxId).filter(Boolean));

  // Include legacy / direct EGP-treasury FX transactions (fx_vault / fx_buy / fx_sell) not already linked to fxVaultTransactions
  const legacyTreasuryFx = (Array.isArray(state?.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [])
    .filter(t => t && (t.analysisKey === 'fx_vault' || t.analysisKey === 'fx_buy' || t.analysisKey === 'fx_sell') && Number(t.fxAmount || 0) > 0 && !linkedTreasuryIds.has(t.id) && !t.linkedFxVaultTxId)
    .map(t => {
      const isSell = t.analysisKey === 'fx_sell' || t.direction === 'in';
      return {
        id: t.id,
        isLegacyTreasury: true,
        date: String(t.date || '').slice(0, 10),
        createdAt: t.createdAt || t.updatedAt || '',
        currency: String(t.fxCurrency || 'EUR').toUpperCase(),
        opMode: isSell ? 'sell_fx_to_egp' : 'buy_fx_from_egp',
        fxIn: isSell ? 0 : +Number(t.fxAmount || 0).toFixed(2),
        fxOut: isSell ? +Number(t.fxAmount || 0).toFixed(2) : 0,
        rate: +Number(t.fxRate || 0).toFixed(4),
        egpAmount: +Number(t.amount || 0).toFixed(2),
        egpDirection: isSell ? 'in' : 'out',
        linkedTreasuryTxId: t.id,
        voucherNo: t.voucherNo || '—',
        description: t.description || (isSell ? 'بيع عملة أجنبية' : 'شراء عملة أجنبية'),
        createdBy: t.createdBy || ''
      };
    });

  const normalizedDirect = fxDirect.map(t => {
    const isIn = t.opMode === 'buy_fx_from_egp' || t.opMode === 'direct_in' || t.opMode === 'withdraw_fx_from_bank';
    const fxAmt = +Number(t.fxAmount || 0).toFixed(2);
    return {
      id: t.id,
      isLegacyTreasury: false,
      date: String(t.date || '').slice(0, 10),
      createdAt: t.createdAt || t.updatedAt || '',
      currency: String(t.currency || 'USD').toUpperCase(),
      opMode: t.opMode || 'buy_fx_from_egp',
      fxIn: isIn ? fxAmt : 0,
      fxOut: isIn ? 0 : fxAmt,
      rate: +Number(t.rate || 0).toFixed(4),
      egpAmount: +Number(t.egpAmount || 0).toFixed(2),
      egpDirection: t.opMode === 'sell_fx_to_egp' ? 'in' : (t.opMode === 'buy_fx_from_egp' ? 'out' : ''),
      linkedTreasuryTxId: t.linkedTreasuryTxId || '',
      linkedBankDirectTxId: t.linkedBankDirectTxId || '',
      bankAccountId: t.bankAccountId || '',
      bankName: t.bankName || '',
      bankAccountNumber: t.bankAccountNumber || '',
      voucherNo: t.voucherNo || '—',
      description: t.description || '',
      createdBy: t.createdBy || ''
    };
  });

  const allChrono = [...normalizedDirect, ...legacyTreasuryFx].sort((a, b) => {
    const dc = String(a.date || '').localeCompare(String(b.date || ''));
    if (dc !== 0) return dc;
    return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
  });

  // Compute running balance per currency
  const runningMap = {};
  currencies.forEach(c => { runningMap[c.code] = getFxCurrencyOpeningBalance(c.code); });

  const rows = allChrono.map(r => {
    if (runningMap[r.currency] === undefined) runningMap[r.currency] = getFxCurrencyOpeningBalance(r.currency);
    runningMap[r.currency] = +(runningMap[r.currency] + r.fxIn - r.fxOut).toFixed(2);
    return { ...r, runningFxBalance: runningMap[r.currency] };
  });

  const summaries = currencies.map(c => {
    const opening = getFxCurrencyOpeningBalance(c.code);
    const cRows = rows.filter(r => r.currency === c.code);
    const totalIn = +cRows.reduce((s, r) => s + r.fxIn, 0).toFixed(2);
    const totalOut = +cRows.reduce((s, r) => s + r.fxOut, 0).toFixed(2);
    const liveBalance = +(opening + totalIn - totalOut).toFixed(2);
    const totalEgpBought = +cRows.filter(r => r.opMode === 'buy_fx_from_egp').reduce((s, r) => s + r.egpAmount, 0).toFixed(2);
    const totalEgpSold = +cRows.filter(r => r.opMode === 'sell_fx_to_egp').reduce((s, r) => s + r.egpAmount, 0).toFixed(2);
    const boughtFxQty = +cRows.filter(r => r.opMode === 'buy_fx_from_egp').reduce((s, r) => s + r.fxIn, 0).toFixed(2);
    const avgBuyRate = boughtFxQty > 0 ? +(totalEgpBought / boughtFxQty).toFixed(2) : 0;
    return { ...c, opening, totalIn, totalOut, liveBalance, totalEgpBought, totalEgpSold, avgBuyRate, txCount: cRows.length };
  });

  return { currencies, summaries, rows };
}

function selectFxVaultModeQuickBtn(mode) {
  const sel = document.getElementById('fxv-op-mode');
  if (sel) sel.value = mode;
  const colorMap = {
    sell_fx_to_egp: '#16a34a',
    buy_fx_from_egp: '#dc2626',
    deposit_fx_to_bank: '#1d4ed8',
    withdraw_fx_from_bank: '#7c3aed',
    direct_in: '#0284c7',
    direct_out: '#d97706'
  };
  document.querySelectorAll('.fxv-mode-pill').forEach(btn => {
    const isAct = btn.getAttribute('data-mode') === mode;
    btn.classList.toggle('btn-primary', isAct);
    btn.classList.toggle('btn-outline', !isAct);
    btn.style.background = isAct ? (colorMap[mode] || '#059669') : '';
    btn.style.color = isAct ? '#fff' : '';
  });
  onFxVaultOpModeChanged();
}

function refreshFxVaultBankAccountDropdown() {
  const sel = document.getElementById('fxv-bank-account-id');
  if (!sel || typeof renderCompanyBankAccountOptionsHtml !== 'function') return;
  const curr = String(document.getElementById('fxv-currency')?.value || 'USD').trim().toUpperCase();
  const prev = sel.value;
  sel.innerHTML = renderCompanyBankAccountOptionsHtml(prev, false, curr);
}

function onFxVaultOpModeChanged() {
  const mode = document.getElementById('fxv-op-mode')?.value || 'sell_fx_to_egp';
  const isConvert = mode === 'sell_fx_to_egp' || mode === 'buy_fx_from_egp';
  const isBankFx = mode === 'deposit_fx_to_bank' || mode === 'withdraw_fx_from_bank';
  const rateBox = document.getElementById('fxv-rate-box');
  const egpBox = document.getElementById('fxv-egp-box');
  const bankBox = document.getElementById('fxv-bank-box');
  const bankSel = document.getElementById('fxv-bank-account-id');
  const rateInp = document.getElementById('fxv-rate');
  const rateLbl = document.getElementById('fxv-rate-label');
  const hintBox = document.getElementById('fxv-sync-hint');
  const submitBtn = document.getElementById('fxv-submit-btn');

  if (rateBox) rateBox.style.display = isConvert ? 'block' : 'none';
  if (egpBox) egpBox.style.display = isConvert ? 'block' : 'none';
  if (bankBox) bankBox.style.display = isBankFx ? 'block' : 'none';
  if (bankSel) {
    bankSel.required = isBankFx;
    if (isBankFx) refreshFxVaultBankAccountDropdown();
  }
  if (rateInp) rateInp.required = isConvert;
  if (rateLbl) rateLbl.textContent = mode === 'sell_fx_to_egp' ? '💱 سعر البيع (ج.م لكل وحدة) *' : '💱 سعر الشراء (ج.م لكل وحدة) *';
  if (hintBox) {
    hintBox.innerHTML = mode === 'sell_fx_to_egp'
      ? '✅ عند الحفظ: <strong>تخرج العملة من خزنة العملة الأجنبية</strong> وتدخل قيمتها بالمصري <strong>مباشرة في خزنة المصري</strong> تحت بند تحصيل: <strong>«💱 بيع عملة»</strong>.'
      : mode === 'buy_fx_from_egp'
        ? '✅ عند الحفظ: <strong>تخرج القيمة بالمصري مباشرة من خزنة المصري</strong> تحت بند مصروف: <strong>«💱 شراء عملة»</strong> وتدخل العملة فوراً في <strong>خزنة العملة الأجنبية</strong>.'
        : mode === 'deposit_fx_to_bank'
          ? '✅ عند الحفظ: <strong>تخرج العملة من خزنة العملة الأجنبية (كاش)</strong> وتدخل فوراً كـ <strong>إيداع (+) في الحساب البنكي المختار بنفس العملة (دولار/يورو)</strong> في كشف البنوك.'
          : mode === 'withdraw_fx_from_bank'
            ? '✅ عند الحفظ: <strong>تُسحب العملة (−) من الحساب البنكي المختار (دولار/يورو)</strong> وتدخل فوراً كـ <strong>وارد (+) في خزنة العملة الأجنبية (كاش)</strong>.'
            : mode === 'direct_in'
              ? 'ℹ️ إيداع مباشر بالعملة الأجنبية في خزنة العملات فقط (بدون التأثير على خزنة المصري أو البنوك).'
              : 'ℹ️ صرف/تحويل مباشر بالعملة الأجنبية من خزنة العملات فقط (بدون التأثير على خزنة المصري أو البنوك).';
  }
  if (submitBtn) {
    submitBtn.textContent = mode === 'sell_fx_to_egp'
      ? '💱📤 حفظ بيع العملة وتحويلها لخزنة المصري فوراً'
      : mode === 'buy_fx_from_egp'
        ? '💱📥 حفظ شراء العملة وخصمها من خزنة المصري فوراً'
        : mode === 'deposit_fx_to_bank'
          ? '📤➡️🏦 حفظ إيداع العملة في الحساب البنكي فوراً'
          : mode === 'withdraw_fx_from_bank'
            ? '🏦➡️📥 حفظ سحب العملة من البنك لخزنة الشركة فوراً'
            : mode === 'direct_in'
              ? '➕ حفظ إيداع العملة الأجنبية'
              : '➖ حفظ صرف العملة الأجنبية';
  }
  recalcFxVaultFormEgpLive();
}

function recalcFxVaultFormEgpLive() {
  const amt = Math.max(0, Number(document.getElementById('fxv-amount')?.value || 0));
  const rate = Math.max(0, Number(document.getElementById('fxv-rate')?.value || 0));
  const egpInp = document.getElementById('fxv-egp-total');
  if (egpInp) egpInp.value = (amt > 0 && rate > 0) ? +(amt * rate).toFixed(2) : '';
}

function submitFxCurrencyVaultTxForm(e) {
  if (e) e.preventDefault();
  if (!canAccessFxCurrencyVault(currentUser)) {
    alert('⛔ خزنة العملات الأجنبية متاحة للشركاء ومدير الحسابات فقط!');
    return;
  }
  const date = document.getElementById('fxv-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const opMode = document.getElementById('fxv-op-mode')?.value || 'sell_fx_to_egp';
  const currency = String(document.getElementById('fxv-currency')?.value || 'USD').trim().toUpperCase();
  const fxAmount = +Math.max(0, Number(document.getElementById('fxv-amount')?.value || 0)).toFixed(2);
  const rate = +Math.max(0, Number(document.getElementById('fxv-rate')?.value || 0)).toFixed(4);
  const egpManual = +Math.max(0, Number(document.getElementById('fxv-egp-total')?.value || 0)).toFixed(2);
  const voucherNo = (document.getElementById('fxv-voucher')?.value || '').trim() || ('FX-' + String(Date.now()).slice(-5));
  const desc = (document.getElementById('fxv-desc')?.value || '').trim();

  if (fxAmount <= 0) {
    alert('⚠️ يرجى إدخال مبلغ صحيح بالعملة الأجنبية.');
    return;
  }
  const isConvert = opMode === 'sell_fx_to_egp' || opMode === 'buy_fx_from_egp';
  const isBankFx = opMode === 'deposit_fx_to_bank' || opMode === 'withdraw_fx_from_bank';
  const egpAmount = isConvert ? (egpManual > 0 ? egpManual : +(fxAmount * rate).toFixed(2)) : 0;
  if (isConvert && (rate <= 0 || egpAmount <= 0)) {
    alert('⚠️ يرجى إدخال سعر البيع أو الشراء لحساب المقابل بالجنيه المصري.');
    return;
  }

  let bankAccObj = null;
  if (isBankFx) {
    const bankAccId = (document.getElementById('fxv-bank-account-id')?.value || '').trim();
    bankAccObj = (bankAccId && typeof getCompanyBankAccountById === 'function') ? getCompanyBankAccountById(bankAccId) : null;
    if (!bankAccObj) {
      alert(`⚠️ يرجى اختيار حساب بنكي بعملة (${currency}) أولاً — أو اضغط زر «➕ إضافة حساب بنكي (${currency})» لتكويده.`);
      return;
    }
    const accCur = String(bankAccObj.currency || 'EGP').toUpperCase();
    if (accCur !== currency) {
      alert(`⚠️ عملة الحساب البنكي المختار (${accCur}) لا تطابق العملة المختارة (${currency})! يرجى اختيار حساب بنكي بعملة ${currency}.`);
      return;
    }
  }

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const fxTxId = typeof uid === 'function' ? uid('fxv') : ('fxv-' + Date.now());
  let linkedTreasuryTxId = '';
  let linkedBankDirectTxId = '';

  const autoDesc = desc || (
    opMode === 'sell_fx_to_egp'
      ? `بيع عملة (${fmtNum(fxAmount, 2)} ${currency} × ${fmtNum(rate, 2)} ج) وتحويلها لخزنة المصري`
      : opMode === 'buy_fx_from_egp'
        ? `شراء عملة (${fmtNum(fxAmount, 2)} ${currency} × ${fmtNum(rate, 2)} ج) من خزنة المصري`
        : opMode === 'deposit_fx_to_bank'
          ? `إيداع نقدي بالعملة (${fmtNum(fxAmount, 2)} ${currency}) من خزنة الشركة في ${bankAccObj.bankName} — حساب ${bankAccObj.accountNumber}`
          : opMode === 'withdraw_fx_from_bank'
            ? `سحب نقدي بالعملة (${fmtNum(fxAmount, 2)} ${currency}) من ${bankAccObj.bankName} — حساب ${bankAccObj.accountNumber} إلى خزنة الشركة`
            : opMode === 'direct_in'
              ? `وارد / إيداع مباشر بالعملة الأجنبية (${fmtNum(fxAmount, 2)} ${currency})`
              : `منصرف / تحويل مباشر بالعملة الأجنبية (${fmtNum(fxAmount, 2)} ${currency})`
  );

  // Automatic bi-directional link with USD/EUR Company Bank Accounts!
  if (isBankFx && bankAccObj) {
    state.companyBankDirectTransactions = Array.isArray(state.companyBankDirectTransactions) ? state.companyBankDirectTransactions : [];
    linkedBankDirectTxId = typeof uid === 'function' ? uid('btx') : ('btx-fx-' + Date.now());
    const isDepositToBank = opMode === 'deposit_fx_to_bank';
    state.companyBankDirectTransactions.push({
      id: linkedBankDirectTxId,
      date,
      direction: isDepositToBank ? 'in' : 'out',
      affectsBankBalanceImmediately: true,
      paymentMethodKey: isDepositToBank ? 'direct_deposit_in' : 'check_out',
      paymentMethodLabel: isDepositToBank ? `📥 إيداع ${currency} من خزنة الشركة` : `📤 سحب ${currency} لخزنة الشركة`,
      targetType: 'fx_vault',
      targetName: `خزنة العملة (${currency})`,
      bankAccountId: bankAccObj.id,
      bankName: bankAccObj.bankName,
      bankAccountNumber: bankAccObj.accountNumber,
      currency,
      amount: fxAmount,
      referenceNo: voucherNo,
      description: autoDesc,
      linkedFxVaultTxId: fxTxId,
      createdBy: currentUser?.name || 'مدير الحسابات',
      createdAt: now,
      updatedAt: now
    });
  }

  // Automatic bi-directional link with EGP Accounts Treasury!
  if (isConvert) {
    state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
    linkedTreasuryTxId = typeof uid === 'function' ? uid('attx') : ('attx-fx-' + Date.now());
    const isSell = opMode === 'sell_fx_to_egp';
    state.accountsTreasuryTransactions.push({
      id: linkedTreasuryTxId,
      date,
      direction: isSell ? 'in' : 'out',
      amount: egpAmount,
      voucherNo,
      analysisKey: isSell ? 'fx_sell' : 'fx_buy',
      analysisLabel: isSell ? 'بيع عملة' : 'شراء عملة',
      fxCurrency: currency,
      fxAmount,
      fxRate: rate,
      linkedFxVaultTxId: fxTxId,
      description: `${isSell ? '💱 بيع عملة: ' : '💱 شراء عملة: '}${autoDesc}`,
      settlementId: '',
      settlementCode: '',
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'الإدارة',
      createdAt: now,
      updatedAt: now
    });
  }

  state.fxVaultTransactions = Array.isArray(state.fxVaultTransactions) ? state.fxVaultTransactions : [];
  state.fxVaultTransactions.unshift({
    id: fxTxId,
    date,
    opMode,
    currency,
    fxAmount,
    rate: isConvert ? rate : 0,
    egpAmount,
    linkedTreasuryTxId,
    linkedBankDirectTxId,
    bankAccountId: bankAccObj ? bankAccObj.id : '',
    bankName: bankAccObj ? bankAccObj.bankName : '',
    bankAccountNumber: bankAccObj ? bankAccObj.accountNumber : '',
    voucherNo,
    description: autoDesc,
    createdBy: currentUser?.name || 'الإدارة',
    createdAt: now,
    updatedAt: now
  });

  saveState(`💱 ${autoDesc}${isConvert ? ` — المقابل بالمصري: ${fmtMoney(egpAmount)}` : ''} بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(isBankFx
      ? `✅ تم تحديث خزنة (${currency}) ورصيد ${bankAccObj.bankName} (${fmtNum(fxAmount, 2)} ${currency}) لحظياً!`
      : isConvert
        ? `✅ تم تحديث خزنة (${currency}) وخزنة المصري (${fmtMoney(egpAmount)}) لحظياً!`
        : `✅ تم حفظ حركة خزنة (${currency}) بنجاح!`, 'success');
  }
  refreshActiveFxVaultViews();
}

function openEditFxVaultTxModal(fxTxId) {
  if (!canAccessFxCurrencyVault(currentUser)) return;
  const tx = (state?.fxVaultTransactions || []).find(t => t && t.id === fxTxId);
  if (!tx) {
    alert('ℹ️ هذه الحركة مسجلة مباشرة من سجل خزنة الحسابات — يمكنك تعديلها من كشف خزنة الحسابات.');
    return;
  }
  const currencies = getFxVaultCurrenciesList();
  const existing = document.getElementById('fxv-edit-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'fxv-edit-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10085';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px;">
      <div class="card-header">
        <div class="card-title">✏️ تعديل حركة خزنة العملة الأجنبية (${tx.currency})</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('fxv-edit-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitEditFxVaultTxModal(event, '${tx.id}')">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="form-group">
            <label>📅 التاريخ *</label>
            <input id="fxve-date" type="date" class="form-control" value="${String(tx.date || '').slice(0, 10)}" required />
          </div>
          <div class="form-group">
            <label>💱 العملة *</label>
            <select id="fxve-currency" class="form-control">
              ${currencies.map(c => `<option value="${c.code}" ${c.code === tx.currency ? 'selected' : ''}>${c.icon} ${c.code} — ${c.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="form-group">
            <label>💰 الكمية بالعملة *</label>
            <input id="fxve-amount" type="number" step="0.01" min="0.01" class="form-control" value="${tx.fxAmount}" required oninput="const r=Number(document.getElementById('fxve-rate')?.value||0);const e=document.getElementById('fxve-egp');if(e&&r>0)e.value=+(Number(this.value||0)*r).toFixed(2);" />
          </div>
          ${(tx.opMode === 'sell_fx_to_egp' || tx.opMode === 'buy_fx_from_egp') ? `
            <div class="form-group">
              <label>💱 السعر (ج.م) *</label>
              <input id="fxve-rate" type="number" step="0.01" min="0.01" class="form-control" value="${tx.rate}" required oninput="const a=Number(document.getElementById('fxve-amount')?.value||0);const e=document.getElementById('fxve-egp');if(e&&a>0)e.value=+(a*Number(this.value||0)).toFixed(2);" />
            </div>
          ` : ''}
        </div>
        ${(tx.opMode === 'sell_fx_to_egp' || tx.opMode === 'buy_fx_from_egp') ? `
          <div class="form-group">
            <label>🇪🇬 المقابل بالجنيه المصري (يتعدل في خزنة المصري تلقائياً) *</label>
            <input id="fxve-egp" type="number" step="0.01" min="0.01" class="form-control" value="${tx.egpAmount}" required style="font-weight:900;border-color:#059669;" />
          </div>
        ` : ''}
        <div class="form-group">
          <label>📝 البيان</label>
          <input id="fxve-desc" type="text" class="form-control" value="${String(tx.description || '').replace(/"/g, '&quot;')}" />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('fxv-edit-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-primary" style="background:#059669;border-color:#059669;font-weight:900;">💾 حفظ التعديل وتحديث الخزنتين فوراً</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitEditFxVaultTxModal(e, fxTxId) {
  if (e) e.preventDefault();
  if (!canAccessFxCurrencyVault(currentUser)) return;
  const tx = (state?.fxVaultTransactions || []).find(t => t && t.id === fxTxId);
  if (!tx) return;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  tx.date = document.getElementById('fxve-date')?.value || tx.date;
  tx.currency = String(document.getElementById('fxve-currency')?.value || tx.currency).toUpperCase();
  tx.fxAmount = +Math.max(0.01, Number(document.getElementById('fxve-amount')?.value || tx.fxAmount)).toFixed(2);
  const isConvert = tx.opMode === 'sell_fx_to_egp' || tx.opMode === 'buy_fx_from_egp';
  if (isConvert) {
    tx.rate = +Math.max(0.01, Number(document.getElementById('fxve-rate')?.value || tx.rate)).toFixed(4);
    tx.egpAmount = +Math.max(0.01, Number(document.getElementById('fxve-egp')?.value || (tx.fxAmount * tx.rate))).toFixed(2);
  }
  tx.description = (document.getElementById('fxve-desc')?.value || '').trim() || tx.description;
  tx.updatedAt = now;

  if (tx.linkedTreasuryTxId) {
    const linked = (state?.accountsTreasuryTransactions || []).find(a => a && a.id === tx.linkedTreasuryTxId);
    if (linked) {
      linked.date = tx.date;
      linked.amount = tx.egpAmount;
      linked.fxCurrency = tx.currency;
      linked.fxAmount = tx.fxAmount;
      linked.fxRate = tx.rate;
      linked.description = `${tx.opMode === 'sell_fx_to_egp' ? '💱 بيع عملة: ' : '💱 شراء عملة: '}${tx.description}`;
      linked.updatedAt = now;
    }
  }
  if (tx.linkedBankDirectTxId) {
    const linkedBank = (state?.companyBankDirectTransactions || []).find(b => b && b.id === tx.linkedBankDirectTxId);
    if (linkedBank) {
      linkedBank.date = tx.date;
      linkedBank.amount = tx.fxAmount;
      linkedBank.currency = tx.currency;
      linkedBank.description = tx.description;
      linkedBank.updatedAt = now;
    }
  }
  document.getElementById('fxv-edit-overlay')?.remove();
  saveState(`✏️ تعديل حركة خزنة العملة (${tx.currency} — ${fmtNum(tx.fxAmount, 2)}) وتحديث الحسابات المرتبطة لحظياً بواسطة ${currentUser?.name}`);
  refreshActiveFxVaultViews();
}

function deleteFxVaultTxEntry(fxTxId) {
  if (!canAccessFxCurrencyVault(currentUser)) return;
  const tx = (state?.fxVaultTransactions || []).find(t => t && t.id === fxTxId);
  if (!tx) {
    alert('ℹ️ هذه الحركة مسجلة مباشرة في سجل خزنة الحسابات — يمكنك حذفها من هناك.');
    return;
  }
  if (!confirm(`🗑️ هل تريد حذف حركة العملة (${fmtNum(tx.fxAmount, 2)} ${tx.currency})${tx.linkedTreasuryTxId ? ' وحركتها المربوطة في خزنة المصري (' + fmtMoney(tx.egpAmount) + ')' : ''}${tx.linkedBankDirectTxId ? ' وحركتها المربوطة في البنك (' + (tx.bankName || 'البنك') + ')' : ''}؟`)) return;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.id);
  state.fxVaultTransactions = (state.fxVaultTransactions || []).filter(t => t && t.id !== fxTxId);
  if (tx.linkedTreasuryTxId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedTreasuryTxId);
    state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(a => a && a.id !== tx.linkedTreasuryTxId);
  }
  if (tx.linkedBankDirectTxId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedBankDirectTxId);
    state.companyBankDirectTransactions = (state.companyBankDirectTransactions || []).filter(b => b && b.id !== tx.linkedBankDirectTxId);
  }
  saveState(`🗑️ حذف حركة خزنة عملة (${fmtNum(tx.fxAmount, 2)} ${tx.currency}) بواسطة ${currentUser?.name}`);
  refreshActiveFxVaultViews();
}

function renderFxCurrencyVaultTabHtml() {
  if (!canAccessFxCurrencyVault(currentUser)) {
    return `<div style="padding:18px;text-align:center;color:var(--danger);font-weight:900;">⛔ خزنة العملات الأجنبية (الدولار واليورو) مخصصة للشركاء ومدير الحسابات فقط.</div>`;
  }
  const m = computeFxCurrencyVaultMetrics();
  const filteredRows = _fxVaultCurrencyFilter === 'ALL'
    ? m.rows
    : m.rows.filter(r => r.currency === _fxVaultCurrencyFilter);

  const sumInFx = +filteredRows.reduce((s, r) => s + r.fxIn, 0).toFixed(2);
  const sumOutFx = +filteredRows.reduce((s, r) => s + r.fxOut, 0).toFixed(2);
  const sumEgp = +filteredRows.reduce((s, r) => s + r.egpAmount, 0).toFixed(2);

  return `
    <div style="background:rgba(5,150,105,0.05);border:2px solid #059669;border-radius:14px;padding:12px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#047857;font-size:1.02rem;">
            💶💵 خزنة العملات الأجنبية (دولار / يورو) — مربوطة لحظياً بخزنة المصري
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            🔒 صلاحية حصرية للشركاء ومدير الحسابات فقط — بيع العملة يضيف تلقائياً في خزنة المصري تحت بند «💱 بيع عملة»، وشراء العملة يخصم تلقائياً تحت بند «💱 شراء عملة».
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-outline" style="border-color:#059669;color:#047857;font-weight:900;" onclick="addCustomCurrencyToFxVaultPrompt()">
            ➕ إضافة عملة أخرى
          </button>
          <button type="button" class="btn btn-sm btn-primary" style="background:#059669;border-color:#059669;font-weight:900;" onclick="printFxCurrencyVaultPdf('${_fxVaultCurrencyFilter}')">
            🖨️ طباعة الكشف PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;" onclick="sendFxCurrencyVaultReportViaWhatsApp('image', '${_fxVaultCurrencyFilter}')">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:900;" onclick="sendFxCurrencyVaultReportViaWhatsApp('pdf', '${_fxVaultCurrencyFilter}')">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- Per-Currency Live Vault Cards + Opening Balance Button -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-bottom:12px;">
        ${m.summaries.map(c => `
          <div style="background:var(--bg-card);padding:11px 13px;border-radius:11px;border:1.5px solid ${c.color};border-right:5px solid ${c.color};">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="color:${c.color};font-size:0.86rem;">${c.icon} خزنة ${c.name} (${c.code})</strong>
              <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.7rem;border-color:${c.color};color:${c.color};font-weight:900;" onclick="setFxCurrencyOpeningBalancePrompt('${c.code}')">
                🏁 افتتاحي (${fmtNum(c.opening, 2)})
              </button>
            </div>
            <div style="font-weight:900;font-size:1.3rem;color:${c.liveBalance >= 0 ? c.color : '#dc2626'};margin:4px 0;">
              ${fmtNum(c.liveBalance, 2)} ${c.code}
            </div>
            <div style="font-size:0.72rem;color:var(--text-muted);font-weight:700;line-height:1.45;">
              وارد: <strong style="color:#15803d;">+${fmtNum(c.totalIn, 2)}</strong> | منصرف/مباع: <strong style="color:#dc2626;">−${fmtNum(c.totalOut, 2)}</strong><br/>
              ${c.avgBuyRate > 0 ? `متوسط سعر الشراء: <strong>${fmtNum(c.avgBuyRate, 2)} ج.م</strong>` : 'رصيد جاهز للتحويل أو الصرف'}
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Unified FX Operation Form -->
      <form onsubmit="submitFxCurrencyVaultTxForm(event)" style="background:var(--bg-card);border:1.5px solid #059669;border-radius:10px;padding:11px 13px;margin-bottom:12px;">
        <div style="font-weight:900;color:#047857;font-size:0.88rem;margin-bottom:8px;">
          ➕ اختر نوع العملية (تحويل للمصري / شراء من المصري / إيداع أو صرف مباشر):
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          <button type="button" class="btn btn-sm btn-primary fxv-mode-pill" data-mode="sell_fx_to_egp" style="background:#16a34a;color:#fff;font-weight:900;" onclick="selectFxVaultModeQuickBtn('sell_fx_to_egp')">📤 بيع عملة ← دخول خزنة المصري</button>
          <button type="button" class="btn btn-sm btn-outline fxv-mode-pill" data-mode="buy_fx_from_egp" style="border-color:#dc2626;color:#dc2626;font-weight:900;" onclick="selectFxVaultModeQuickBtn('buy_fx_from_egp')">📥 شراء عملة ← خروج من خزنة المصري</button>
          <button type="button" class="btn btn-sm btn-outline fxv-mode-pill" data-mode="deposit_fx_to_bank" style="border-color:#1d4ed8;color:#1d4ed8;font-weight:900;" onclick="selectFxVaultModeQuickBtn('deposit_fx_to_bank')">📤➡️🏦 إيداع في حساب بنكي (دولار/يورو)</button>
          <button type="button" class="btn btn-sm btn-outline fxv-mode-pill" data-mode="withdraw_fx_from_bank" style="border-color:#7c3aed;color:#7c3aed;font-weight:900;" onclick="selectFxVaultModeQuickBtn('withdraw_fx_from_bank')">🏦➡️📥 سحب من حساب بنكي للخزنة</button>
          <button type="button" class="btn btn-sm btn-outline fxv-mode-pill" data-mode="direct_in" style="border-color:#0284c7;color:#0369a1;font-weight:900;" onclick="selectFxVaultModeQuickBtn('direct_in')">➕ وارد مباشر بالعملة</button>
          <button type="button" class="btn btn-sm btn-outline fxv-mode-pill" data-mode="direct_out" style="border-color:#d97706;color:#b45309;font-weight:900;" onclick="selectFxVaultModeQuickBtn('direct_out')">➖ صرف مباشر بالعملة</button>
        </div>

        <div class="at-entry-grid">
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">📅 التاريخ *</label>
            <input id="fxv-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-size:0.75rem;font-weight:800;">🔄 نوع الحركة *</label>
            <select id="fxv-op-mode" class="form-control" style="font-weight:900;border-color:#059669;" onchange="selectFxVaultModeQuickBtn(this.value)">
              <option value="sell_fx_to_egp">📤 بيع عملة أجنبية ← خروج من خزنة العملة ودخول خزنة المصري (بند: بيع عملة)</option>
              <option value="buy_fx_from_egp">📥 شراء عملة أجنبية ← خروج من خزنة المصري (بند: شراء عملة) ودخول خزنة العملة</option>
              <option value="deposit_fx_to_bank">📤➡️🏦 إيداع عملة أجنبية من خزنة الشركة في حساب بنكي (دولار / يورو)</option>
              <option value="withdraw_fx_from_bank">🏦➡️📥 سحب عملة أجنبية من حساب بنكي (دولار / يورو) إلى خزنة الشركة</option>
              <option value="direct_in">➕ إيداع / وارد مباشر بالعملة الأجنبية (خزنة العملة فقط)</option>
              <option value="direct_out">➖ صرف / تحويل مباشر بالعملة الأجنبية (خزنة العملة فقط)</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">💱 العملة *</label>
            <select id="fxv-currency" class="form-control" style="font-weight:900;" onchange="refreshFxVaultBankAccountDropdown()">
              ${m.currencies.map(c => `<option value="${c.code}" ${_fxVaultCurrencyFilter === c.code ? 'selected' : ''}>${c.icon} ${c.code} — ${c.name}</option>`).join('')}
            </select>
          </div>
          <div id="fxv-bank-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
              <label style="font-size:0.75rem;font-weight:900;color:#1d4ed8;margin:0;">🏦 الحساب البنكي (دولار / يورو) *</label>
              <button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.7rem;border-color:#1d4ed8;color:#1d4ed8;font-weight:900;" onclick="openCompanyBankAccountsModal('fxv-bank-account-id')">
                ➕ إضافة حساب بنكي (USD/EUR)
              </button>
            </div>
            <select id="fxv-bank-account-id" class="form-control" style="font-weight:900;border-color:#1d4ed8;margin-top:3px;">
              ${typeof renderCompanyBankAccountOptionsHtml === 'function' ? renderCompanyBankAccountOptionsHtml('', false, _fxVaultCurrencyFilter !== 'ALL' ? _fxVaultCurrencyFilter : 'USD') : ''}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:900;color:#047857;">💰 المبلغ بالعملة *</label>
            <input id="fxv-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="مثال: 1000" required oninput="recalcFxVaultFormEgpLive()" style="font-weight:900;border:2px solid #059669;" />
          </div>
          <div id="fxv-rate-box" class="form-group" style="margin:0;">
            <label id="fxv-rate-label" style="font-size:0.75rem;font-weight:800;">💱 سعر البيع (ج.م لكل وحدة) *</label>
            <input id="fxv-rate" type="number" step="0.01" min="0.01" class="form-control" placeholder="مثال: 50.50" required oninput="recalcFxVaultFormEgpLive()" style="font-weight:900;" />
          </div>
          <div id="fxv-egp-box" class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:900;color:#1d4ed8;">🇪🇬 المقابل بالجنيه المصري *</label>
            <input id="fxv-egp-total" type="number" step="0.01" min="0.01" class="form-control" placeholder="يُحسب تلقائياً..." style="font-weight:900;border:2px solid #2563eb;" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">📄 رقم المستند</label>
            <input id="fxv-voucher" type="text" class="form-control" placeholder="اختياري..." />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-size:0.75rem;font-weight:800;">📝 البيان / الجهة / ملاحظات</label>
            <input id="fxv-desc" type="text" class="form-control" placeholder="مثال: بيع 1000 دولار لصرافة / شراء يورو لتوريد جذوع..." />
          </div>
          <div>
            <button id="fxv-submit-btn" type="submit" class="btn btn-success" style="width:100%;font-weight:900;padding:8px;">
              💱📤 حفظ بيع العملة وتحويلها لخزنة المصري فوراً
            </button>
          </div>
        </div>
        <div id="fxv-sync-hint" style="margin-top:8px;font-size:0.78rem;color:#047857;background:rgba(5,150,105,0.09);padding:6px 10px;border-radius:7px;">
          ✅ عند الحفظ: <strong>تخرج العملة من خزنة العملة الأجنبية</strong> وتدخل قيمتها بالمصري <strong>مباشرة في خزنة المصري</strong> تحت بند تحصيل: <strong>«💱 بيع عملة»</strong>.
        </div>
      </form>

      <!-- Currency Filter Pills -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
        <span style="font-weight:900;font-size:0.84rem;">🔍 فلتر حسب العملة:</span>
        <button type="button" class="btn btn-sm ${_fxVaultCurrencyFilter === 'ALL' ? 'btn-primary' : 'btn-outline'}" style="${_fxVaultCurrencyFilter === 'ALL' ? 'background:#047857;border-color:#047857;color:#fff;' : ''}font-weight:900;" onclick="_fxVaultCurrencyFilter='ALL';refreshActiveFxVaultViews()">
          📋 كل العملات (${m.rows.length})
        </button>
        ${m.summaries.map(c => `
          <button type="button" class="btn btn-sm ${_fxVaultCurrencyFilter === c.code ? 'btn-primary' : 'btn-outline'}" style="${_fxVaultCurrencyFilter === c.code ? `background:${c.color};border-color:${c.color};color:#fff;` : `border-color:${c.color};color:${c.color};`}font-weight:900;" onclick="_fxVaultCurrencyFilter='${c.code}';refreshActiveFxVaultViews()">
            ${c.icon} ${c.code} (${fmtNum(c.liveBalance, 2)})
          </button>
        `).join('')}
      </div>

      <!-- Ledger Table with Totals Footer -->
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>التاريخ</th>
              <th>العملة</th>
              <th>النوع</th>
              <th>وارد عملة (+)</th>
              <th>منصرف/مباع (−)</th>
              <th>سعر الصرف</th>
              <th>المقابل (ج.م)</th>
              <th>رصيد العملة</th>
              <th>البيان والسند</th>
              <th>إجراء</th>
            </tr>
          </thead>
          <tbody>
            ${filteredRows.map((r, idx) => `
              <tr>
                <td><strong>${idx + 1}</strong></td>
                <td style="white-space:nowrap;"><strong>${r.date}</strong></td>
                <td><span class="badge badge-info" style="font-weight:900;">${r.currency}</span></td>
                <td>
                  <span class="badge ${r.opMode === 'sell_fx_to_egp' ? 'badge-success' : r.opMode === 'buy_fx_from_egp' ? 'badge-danger' : (r.opMode === 'deposit_fx_to_bank' || r.opMode === 'withdraw_fx_from_bank') ? 'badge-info' : 'badge-warning'}">
                    ${r.opMode === 'sell_fx_to_egp' ? '📤 بيع عملة ← مصري' : r.opMode === 'buy_fx_from_egp' ? '📥 شراء عملة ← من مصري' : r.opMode === 'deposit_fx_to_bank' ? '📤➡️🏦 إيداع بالبنك' : r.opMode === 'withdraw_fx_from_bank' ? '🏦➡️📥 سحب من البنك' : r.opMode === 'direct_in' ? '➕ وارد مباشر' : '➖ صرف مباشر'}
                  </span>
                </td>
                <td style="color:#15803d;font-weight:900;white-space:nowrap;">${r.fxIn > 0 ? '+' + fmtNum(r.fxIn, 2) + ' ' + r.currency : '—'}</td>
                <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.fxOut > 0 ? '−' + fmtNum(r.fxOut, 2) + ' ' + r.currency : '—'}</td>
                <td style="white-space:nowrap;">${r.rate > 0 ? fmtNum(r.rate, 2) + ' ج' : '—'}</td>
                <td style="font-weight:900;white-space:nowrap;color:${r.egpDirection === 'in' ? '#15803d' : r.egpDirection === 'out' ? '#dc2626' : 'var(--text-muted)'};">
                  ${r.egpAmount > 0 ? (r.egpDirection === 'in' ? '+' : '−') + fmtMoney(r.egpAmount) : '—'}
                </td>
                <td style="font-weight:900;color:#047857;white-space:nowrap;">${fmtNum(r.runningFxBalance, 2)} ${r.currency}</td>
                <td>${r.description} <small style="color:var(--text-muted);">(${r.voucherNo})</small></td>
                <td style="white-space:nowrap;">
                  ${!r.isLegacyTreasury ? `
                    <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;" onclick="openEditFxVaultTxModal('${r.id}')" title="تعديل">✏️</button>
                    <button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteFxVaultTxEntry('${r.id}')" title="حذف">🗑️</button>
                  ` : '<small style="color:var(--text-muted);">خزنة قديم</small>'}
                </td>
              </tr>
            `).join('') || '<tr><td colspan="11" style="text-align:center;padding:16px;color:var(--text-muted);">لا توجد حركات عملة أجنبية مسجلة بعد.</td></tr>'}
          </tbody>
          <tfoot>
            <tr class="table-total-row">
              <td colspan="4"><strong>📊 الإجمالي (${filteredRows.length} حركة)</strong></td>
              <td style="color:#15803d;"><strong>+${fmtNum(sumInFx, 2)}${_fxVaultCurrencyFilter !== 'ALL' ? ' ' + _fxVaultCurrencyFilter : ''}</strong></td>
              <td style="color:#dc2626;"><strong>−${fmtNum(sumOutFx, 2)}${_fxVaultCurrencyFilter !== 'ALL' ? ' ' + _fxVaultCurrencyFilter : ''}</strong></td>
              <td>—</td>
              <td style="color:#1d4ed8;"><strong>${fmtMoney(sumEgp)}</strong></td>
              <td style="color:#047857;"><strong>${_fxVaultCurrencyFilter !== 'ALL' ? fmtNum((m.summaries.find(x => x.code === _fxVaultCurrencyFilter)?.liveBalance || 0), 2) + ' ' + _fxVaultCurrencyFilter : '—'}</strong></td>
              <td colspan="2">—</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  `;
}

function printFxCurrencyVaultPdf(currFilter = 'ALL') {
  if (!canAccessFxCurrencyVault(currentUser)) return;
  const m = computeFxCurrencyVaultMetrics();
  const rows = currFilter && currFilter !== 'ALL' ? m.rows.filter(r => r.currency === currFilter) : m.rows;
  const summaries = currFilter && currFilter !== 'ALL' ? m.summaries.filter(c => c.code === currFilter) : m.summaries;
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';

  const html = `
    <div style="border:2.5px solid #000;padding:16px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:12px;">
        <div>
          <h1 style="margin:0;font-size:18px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:#047857;">💶💵 كشف خزنة العملات الأجنبية (${currFilter === 'ALL' ? 'جميع العملات' : currFilter})</h2>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:11.5px;">${summaries.map(c => `<strong>${c.code}:</strong> ${fmtNum(c.liveBalance, 2)}`).join('<br/>')}<br/><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:12px;">
        <thead>
          <tr style="background:#d1fae5;">
            <th style="border:1px solid #000;padding:5px;">العملة</th>
            <th style="border:1px solid #000;padding:5px;">الرصيد الافتتاحي</th>
            <th style="border:1px solid #000;padding:5px;">إجمالي الوارد (+)</th>
            <th style="border:1px solid #000;padding:5px;">إجمالي المنصرف/المباع (−)</th>
            <th style="border:1px solid #000;padding:5px;">الرصيد الحي الآن</th>
          </tr>
        </thead>
        <tbody>
          ${summaries.map(c => `
            <tr>
              <td style="border:1px solid #000;padding:5px;font-weight:900;">${c.name} (${c.code})</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${fmtNum(c.opening, 2)} ${c.code}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#15803d;font-weight:800;">+${fmtNum(c.totalIn, 2)}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#b91c1c;font-weight:800;">−${fmtNum(c.totalOut, 2)}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:900;color:#047857;">${fmtNum(c.liveBalance, 2)} ${c.code}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:4px;">#</th>
            <th style="border:1px solid #000;padding:4px;">التاريخ</th>
            <th style="border:1px solid #000;padding:4px;">العملة</th>
            <th style="border:1px solid #000;padding:4px;">النوع</th>
            <th style="border:1px solid #000;padding:4px;">وارد (+)</th>
            <th style="border:1px solid #000;padding:4px;">منصرف (−)</th>
            <th style="border:1px solid #000;padding:4px;">السعر</th>
            <th style="border:1px solid #000;padding:4px;">المقابل (ج.م)</th>
            <th style="border:1px solid #000;padding:4px;">الرصيد</th>
            <th style="border:1px solid #000;padding:4px;">البيان</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${i + 1}</td>
              <td style="border:1px solid #000;padding:4px;white-space:nowrap;">${r.date}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;font-weight:800;">${r.currency}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.opMode === 'sell_fx_to_egp' ? 'بيع عملة' : r.opMode === 'buy_fx_from_egp' ? 'شراء عملة' : r.opMode === 'deposit_fx_to_bank' ? 'إيداع بالبنك' : r.opMode === 'withdraw_fx_from_bank' ? 'سحب من البنك' : r.opMode === 'direct_in' ? 'وارد مباشر' : 'صرف مباشر'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#15803d;font-weight:800;">${r.fxIn > 0 ? '+' + fmtNum(r.fxIn, 2) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#b91c1c;font-weight:800;">${r.fxOut > 0 ? '−' + fmtNum(r.fxOut, 2) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.rate > 0 ? fmtNum(r.rate, 2) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;font-weight:800;">${r.egpAmount > 0 ? fmtMoney(r.egpAmount) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;font-weight:900;">${fmtNum(r.runningFxBalance, 2)} ${r.currency}</td>
              <td style="border:1px solid #000;padding:4px;">${r.description}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(html, `كشف خزنة العملات الأجنبية - ${currFilter}`, true);
  }
}

function sendFxCurrencyVaultReportViaWhatsApp(mode = 'pdf', currFilter = 'ALL') {
  const triggerFn = () => printFxCurrencyVaultPdf(currFilter);
  if (mode === 'image' && typeof sendReportViaWhatsAppImage === 'function') {
    sendReportViaWhatsAppImage(triggerFn, '', `كشف خزنة العملات الأجنبية (${currFilter})`);
  } else if (typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(triggerFn, '', `كشف خزنة العملات الأجنبية (${currFilter})`, mode === 'image' ? 'image' : 'pdf');
  } else {
    printFxCurrencyVaultPdf(currFilter);
  }
}
