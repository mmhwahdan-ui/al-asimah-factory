// ============================================================================
// ACCOUNTS MANAGER TREASURY SETTLEMENTS, PARTNER CUSTODY SETTLEMENTS
// & INDEPENDENT FOLLOW-UP LEDGERS (v140)
// ============================================================================

const TREASURY_ANALYSIS_CATEGORIES = [
  { key: 'expenses', label: 'مصروفات', icon: '🧾', color: '#dc2626', hitsBreakEven: true },
  { key: 'custody', label: 'عهد', icon: '💼', color: '#7c3aed', hitsBreakEven: false },
  { key: 'clients', label: 'عملاء', icon: '👤', color: '#0284c7', hitsBreakEven: false },
  { key: 'bank', label: 'بنك', icon: '🏦', color: '#0f766e', hitsBreakEven: false },
  { key: 'fx_vault', label: 'الخزينة عملة', icon: '💶', color: '#059669', hitsBreakEven: false },
  { key: 'partners_current', label: 'جاري', icon: '🤝', color: '#b45309', hitsBreakEven: false },
  { key: 'worker_loans', label: 'قروض', icon: '💳', color: '#ea580c', hitsBreakEven: false },
  { key: 'assets', label: 'أصول', icon: '🪵', color: '#4f46e5', hitsBreakEven: false },
  { key: 'sister_companies', label: 'شركات شقيقة', icon: '🏢', color: '#475569', hitsBreakEven: false }
];

const OFFICIAL_PARTNERS_MAP = {
  abdelmonem: { key: 'abdelmonem', roleKey: 'ceo', name: 'م. عبدالمنعم', title: 'المدير التنفيذي (م. عبدالمنعم)' },
  wahdan: { key: 'wahdan', roleKey: 'projects_manager', name: 'م. محمد وهدان', title: 'مدير المشروعات (م. محمد وهدان)' }
};

const PARTNER_CUSTODY_OUT_TYPES = [
  { key: 'expense_out', label: '🧾 مصروفات دفعها الشريك (تليفون / إنترنت / إدارية / أخرى ⬅ نقطة التعادل)', hitsBreakEven: true },
  { key: 'to_admin_manager', label: '💼 تحويل عهدة إلى المدير الإداري (يدخل دفتر الإداري تلقائياً)', hitsBreakEven: false },
  { key: 'to_accounts_manager', label: '🏦 رد / تحويل عهدة إلى خزينة مدير الحسابات (يدخل تسوية الخزينة تلقائياً)', hitsBreakEven: false },
  { key: 'to_company_bank', label: '🏛️ تحويل من العهدة إلى الحساب البنكي للشركة (لا يدخل عهدة مدير الحسابات)', hitsBreakEven: false },
  { key: 'to_partners_current', label: '🤝 تحويل من العهدة إلى جاري الشركاء (يدخل جاري الشريك تلقائياً)', hitsBreakEven: false },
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
  return user.roleKey === 'accountant';
}

function canEditOpenPartnerCustody(user = currentUser) {
  if (!user) return false;
  if (isFullAdmin(user)) return true;
  if (isAccountsManagerRole(user)) return true;
  return user.roleKey === 'accountant';
}

function canEditAccountsTreasurySettlement(user = currentUser) {
  if (!user) return false;
  return isFullAdmin(user) || isAccountsManagerRole(user);
}

function canApproveSettlementAsPartner(user = currentUser) {
  return Boolean(user && isFullAdmin(user));
}

function getTreasuryAnalysisMeta(key) {
  return TREASURY_ANALYSIS_CATEGORIES.find(c => c.key === key) || TREASURY_ANALYSIS_CATEGORIES[0];
}

function getPartnerProfileByKey(key) {
  return OFFICIAL_PARTNERS_MAP[key] || OFFICIAL_PARTNERS_MAP.abdelmonem;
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

  if (scopeFilter === 'unsettled') {
    openingBalance = latestClosed
      ? Number(latestClosed.closingBalance || 0)
      : Number(state?.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
    scopedTxs = allTxs.filter(t => !t.settlementId && !t.isSettled);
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
  const openTxsCount = allTxs.filter(t => !t.settlementId && !t.isSettled).length;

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
    analysisBreakdown,
    openTxsCount
  };
}

function recalculatePartnerCustodySettlementChain(partnerKey) {
  const settlements = (Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])
    .filter(s => s && s.partnerKey === partnerKey)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));
  const allTxs = (Array.isArray(state?.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [])
    .filter(t => t && t.partnerKey === partnerKey);
  const now = getMonotonicIso();

  let runningCarry = 0;
  for (let i = 0; i < settlements.length; i++) {
    const st = settlements[i];
    if (i === 0) runningCarry = Number(st.openingBalance || 0);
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
  const allTxs = (Array.isArray(state?.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [])
    .filter(t => t && t.partnerKey === profile.key);
  const allSettlements = (Array.isArray(state?.partnerCustodySettlements) ? state.partnerCustodySettlements : [])
    .filter(s => s && s.partnerKey === profile.key)
    .sort((a, b) => String(a.fromDate || a.closedAt || '').localeCompare(String(b.fromDate || b.closedAt || '')));

  const latestClosed = allSettlements.length > 0 ? allSettlements[allSettlements.length - 1] : null;
  let openingBalance = 0;
  let selectedSettlement = null;
  let scopedTxs = [];

  if (scopeFilter === 'unsettled') {
    openingBalance = latestClosed ? Number(latestClosed.closingBalance || 0) : 0;
    scopedTxs = allTxs.filter(t => !t.settlementId && !t.isSettled);
  } else if (scopeFilter === 'all') {
    openingBalance = allSettlements.length > 0 ? Number(allSettlements[0].openingBalance || 0) : 0;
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
  const liveOpenStart = latestClosed ? Number(latestClosed.closingBalance || 0) : 0;
  const liveOpenTxs = allTxs.filter(t => !t.settlementId && !t.isSettled);
  const liveBalance = +(liveOpenStart
    + liveOpenTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0)
    - liveOpenTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0)).toFixed(2);

  return {
    profile,
    scopeFilter,
    selectedSettlement,
    allSettlements,
    latestClosed,
    openingBalance: +Number(openingBalance || 0).toFixed(2),
    totalIn,
    totalOut,
    closingBalance: runBal,
    liveBalance,
    openTxsCount: liveOpenTxs.length,
    outTypeTotals,
    rows
  };
}

function computeIndependentFollowUpLedgers() {
  ensureNov1To15TreasurySettlementSeeded(state);
  const allTreasuryTxs = sortTreasuryTxsChronological((state?.accountsTreasuryTransactions || []).filter(Boolean));
  const allPartnerTxs = sortTreasuryTxsChronological((state?.partnerCustodyTransactions || []).filter(Boolean));

  const abdelmonemCustody = computePartnerCustodyMetrics('abdelmonem', 'all');
  const wahdanCustody = computePartnerCustodyMetrics('wahdan', 'all');

  // 1) Bank Ledger: Bank withdrawals/deposits from Accounts Treasury + Direct Partner Custody -> Company Bank transfers!
  const bankRows = [];
  for (const tx of allTreasuryTxs) {
    if (tx.analysisKey !== 'bank') continue;
    // In Cash Vault: direction='in' means cash WITHDRAWN from Bank into Vault (-Bank); direction='out' means cash DEPOSITED into Bank (+Bank)
    const isDepositToBank = tx.direction === 'out';
    bankRows.push({
      date: tx.date,
      source: 'خزينة مدير الحسابات',
      bankName: tx.bankName || 'البنك',
      voucherNo: tx.voucherNo || '—',
      description: tx.description,
      depositAmt: isDepositToBank ? Number(tx.amount || 0) : 0,
      withdrawAmt: isDepositToBank ? 0 : Number(tx.amount || 0)
    });
  }
  for (const pc of allPartnerTxs) {
    if (pc.txType !== 'to_company_bank') continue;
    bankRows.push({
      date: pc.date,
      source: `تحويل من عهدة ${pc.partnerName}`,
      bankName: pc.bankName || 'الحساب البنكي للشركة',
      voucherNo: pc.voucherNo || 'بدون',
      description: pc.description,
      depositAmt: Number(pc.amount || 0),
      withdrawAmt: 0
    });
  }
  bankRows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const bankTotalDeposits = +bankRows.reduce((s, r) => s + r.depositAmt, 0).toFixed(2);
  const bankTotalWithdrawals = +bankRows.reduce((s, r) => s + r.withdrawAmt, 0).toFixed(2);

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
  const fxTxs = allTreasuryTxs.filter(t => t.analysisKey === 'fx_vault');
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

  // 4) Sister Companies Ledger
  const sisterTxs = allTreasuryTxs.filter(t => t.analysisKey === 'sister_companies');
  const sisterTotalOut = +sisterTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const sisterTotalIn = +sisterTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // 5) Assets Ledger
  const assetTxs = allTreasuryTxs.filter(t => t.analysisKey === 'assets');
  const assetTotalOut = +assetTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  return {
    abdelmonemCustody,
    wahdanCustody,
    bankRows,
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
  const method = String(finTx.paymentMethod || '').trim();
  const dateStr = String(finTx.date || todayStr()).slice(0, 10);
  const orderTag = orderObj?.orderNumber ? ` — طلبية (${orderObj.orderNumber})` : (finTx.orderNumber ? ` — طلبية (${finTx.orderNumber})` : '');
  const now = getMonotonicIso();

  state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];

  // Duplicate guard: same linkedFinancialTxId OR same date + amount + client + order
  const alreadyLinked = state.accountsTreasuryTransactions.some(t =>
    t && (
      (finTx.id && t.linkedFinancialTxId === finTx.id) ||
      (t.linkedClientId === clientObj.id && t.date === dateStr && Number(t.amount) === amt && (!orderObj || t.linkedOrderId === orderObj.id))
    )
  );
  if (alreadyLinked) return;

  const isAbdelmonem = method.includes('عبدالمنعم') || method.includes('عبد المنعم') || method === 'partner_abdelmonem';
  const isWahdan = method.includes('وهدان') || method === 'partner_wahdan';
  const isCashVault = method === 'نقدي بالخزينة';

  if (isCashVault) {
    state.accountsTreasuryTransactions.push({
      id: uid('attx'),
      date: dateStr,
      direction: 'in',
      amount: amt,
      voucherNo: getNextAccountsTreasuryVoucherNo(),
      analysisKey: 'clients',
      analysisLabel: 'عملاء',
      description: `استلام - دفعة العميل ${clientObj.name}${orderTag} (نقدي بالخزينة)${finTx.description ? ' — ' + finTx.description : ''}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id,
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
    const pKey = isAbdelmonem ? 'abdelmonem' : 'wahdan';
    const pName = getPartnerProfileByKey(pKey).name;
    const inId = uid('attx');
    const outId = uid('attx');
    const pcId = uid('pcust');

    // Paired pass-through rows in Accounts Manager Treasury (voucher: بدون — net cash effect = 0, full audit trail!)
    state.accountsTreasuryTransactions.push({
      id: inId,
      date: dateStr,
      direction: 'in',
      amount: amt,
      voucherNo: 'بدون',
      analysisKey: 'custody',
      analysisLabel: 'عهد',
      partnerKey: pKey,
      partnerName: pName,
      description: `استلام - دفعة العميل ${clientObj.name}${orderTag} محولة لحساب ${pName}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id,
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      linkedPartnerCustodyTxId: pcId,
      isAutoLinkedClientPayment: true,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });

    state.accountsTreasuryTransactions.push({
      id: outId,
      date: dateStr,
      direction: 'out',
      amount: amt,
      voucherNo: 'بدون',
      analysisKey: 'clients',
      analysisLabel: 'عملاء',
      partnerKey: pKey,
      partnerName: pName,
      description: `صرف - عهدة ${pName} (دفعة العميل ${clientObj.name}${orderTag} محولة لحسابه)`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id,
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      linkedPartnerCustodyTxId: pcId,
      isAutoLinkedClientPayment: true,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });

    // Add directly to the Partner's Custody Ledger!
    state.partnerCustodyTransactions.push({
      id: pcId,
      partnerKey: pKey,
      partnerName: pName,
      date: dateStr,
      direction: 'in',
      txType: 'client_transfer_in',
      txTypeLabel: '👤 تحويل عميل لحساب الشريك',
      amount: amt,
      voucherNo: 'بدون',
      description: `دفعة العميل ${clientObj.name}${orderTag} محولة لحساب ${pName}${finTx.description ? ' — ' + finTx.description : ''}`,
      linkedFinancialTxId: finTx.id || '',
      linkedClientId: clientObj.id,
      linkedOrderId: orderObj?.id || finTx.orderId || '',
      linkedOrderNumber: orderObj?.orderNumber || finTx.orderNumber || '',
      linkedAccountsTreasuryTxId: outId,
      isAutoLinkedClientPayment: true,
      isSettled: false,
      isPartnerApproved: false,
      createdBy: currentUser?.name || 'المحاسب',
      createdAt: now,
      updatedAt: now
    });
  }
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

  if (expBox) expBox.style.display = aKey === 'expenses' ? 'block' : 'none';
  if (custBox) custBox.style.display = aKey === 'custody' ? 'block' : 'none';
  if (bankBox) bankBox.style.display = aKey === 'bank' ? 'block' : 'none';
  if (fxBox) fxBox.style.display = aKey === 'fx_vault' ? 'block' : 'none';
  if (loanBox) loanBox.style.display = aKey === 'worker_loans' ? 'block' : 'none';
  if (partnerCurBox) partnerCurBox.style.display = aKey === 'partners_current' ? 'block' : 'none';

  const bankLbl = document.getElementById('at-bank-dir-hint');
  if (bankLbl) {
    bankLbl.textContent = dir === 'out'
      ? '🏦 إيداع بنكي من الخزينة إلى حساب البنك (يُنقص الخزينة ويزيد البنك)'
      : '🏦 سحب شيك / نقدية من البنك إلى الخزينة (يزيد الخزينة ويُنقص البنك)';
  }
}

function recalcTreasuryFxEgpLive() {
  const fxAmt = Math.max(0, Number(document.getElementById('at-fx-amount')?.value || 0));
  const fxRate = Math.max(0, Number(document.getElementById('at-fx-rate')?.value || 0));
  const amtEl = document.getElementById('at-amount');
  if (amtEl && fxAmt > 0 && fxRate > 0) {
    amtEl.value = +(fxAmt * fxRate).toFixed(2);
  }
}

function submitAccountsTreasuryTxForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditAccountsTreasurySettlement(currentUser)) return;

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
  const bankName = analysisKey === 'bank' ? (document.getElementById('at-bank-name')?.value || 'بنك CIB').trim() : '';
  const fxCurrency = analysisKey === 'fx_vault' ? (document.getElementById('at-fx-curr')?.value || 'EUR') : '';
  const fxAmount = analysisKey === 'fx_vault' ? +Math.max(0, Number(document.getElementById('at-fx-amount')?.value || 0)).toFixed(2) : 0;
  const fxRate = analysisKey === 'fx_vault' ? +Math.max(0, Number(document.getElementById('at-fx-rate')?.value || 0)).toFixed(2) : 0;
  const workerName = analysisKey === 'worker_loans' ? (document.getElementById('at-loan-worker')?.value || '').trim() : '';
  const loanMonths = analysisKey === 'worker_loans' ? Math.max(1, Math.round(Number(document.getElementById('at-loan-months')?.value || 3))) : 0;

  const now = getMonotonicIso();
  const txId = uid('attx');
  let linkedAdminCustodyTxId = '';
  let linkedPartnerCustodyTxId = '';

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

  // Auto-link 3: Bank Deposit or Withdrawal updates treasuryBalances.bankAccount
  if (analysisKey === 'bank') {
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
    bankName,
    fxCurrency,
    fxAmount,
    fxRate,
    workerName,
    loanMonths,
    description,
    linkedAdminCustodyTxId,
    linkedPartnerCustodyTxId,
    isSettled: false,
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'مدير الحسابات',
    createdAt: now,
    updatedAt: now
  });

  saveState(`🏦📒 تسجيل ${direction === 'in' ? 'استلام' : 'صرف'} في تسوية خزينة مدير الحسابات بمبلغ ${fmtMoney(amount)} (${analysisMeta.label} — مستند ${voucherNo}): ${description}`);
  _acctTreasurySettlementFilter = 'unsettled';
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function closeAccountsTreasurySettlementNow() {
  if (!canEditAccountsTreasurySettlement(currentUser)) return;
  const m = computeAccountsTreasurySettlementMetrics('unsettled');
  if (m.rows.length === 0) {
    alert('⚠️ لا توجد حركات مفتوحة في التسوية الحالية لتقفيلها.');
    return;
  }
  const fromDate = m.rows[0].date || todayStr();
  const toDate = m.rows[m.rows.length - 1].date || todayStr();
  const titleDefault = `تسوية حركة الخزنة الفترة من ${fromDate} إلى ${toDate}`;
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
    approvedBy: '',
    approvedAt: '',
    updatedAt: now
  });

  const openIds = new Set(m.rows.map(r => r.id));
  for (const tx of (state.accountsTreasuryTransactions || [])) {
    if (tx && openIds.has(tx.id)) {
      tx.settlementId = setId;
      tx.settlementCode = setCode;
      tx.isSettled = true;
      tx.updatedAt = now;
    }
  }

  saveState(`🔒 تقفيل تسوية خزينة مدير الحسابات (${setCode}: ${customTitle.trim() || titleDefault}) — الرصيد المرحّل للتسوية الجديدة: ${fmtMoney(m.closingBalance)}`);
  showToast(`✅ تم تقفيل التسوية (${setCode}) وترحيل الرصيد ${fmtMoney(m.closingBalance)} للتسوية الجديدة — بانتظار اعتماد أحد الشريكين`, 'success');
  _acctTreasurySettlementFilter = setId;
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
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

  // Remove all transactions inside this settlement & mark deletedIds so cloud sync deletes them permanently
  const removedTxIds = new Set();
  state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(tx => {
    if (tx && tx.settlementId === st.id) {
      removedTxIds.add(tx.id);
      state.deletedIds.push(tx.id);
      return false;
    }
    return true;
  });

  // Also remove any historical partner custody rows specifically seeded from this settlement
  state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(pc => {
    if (pc && (pc.fromHistoricalSeedId === st.id || removedTxIds.has(pc.linkedAccountsTreasuryTxId))) {
      state.deletedIds.push(pc.id);
      return false;
    }
    return true;
  });

  state.accountsTreasurySettlements = (state.accountsTreasurySettlements || []).filter(s => s && s.id !== st.id);
  recalculateAccountsTreasurySettlementChain();
  recalculatePartnerCustodySettlementChain('abdelmonem');
  recalculatePartnerCustodySettlementChain('wahdan');

  _acctTreasurySettlementFilter = 'unsettled';
  saveState(`👑🗑️ حذف تسوية خزينة مدير الحسابات (${st.code} — ${st.title}) بواسطة ${currentUser?.name} بعد التأكيد اليدوي`);
  showToast(`🗑️ تم حذف التسوية (${st.code}) وإعادة احتساب الأرصدة المرحّلة بنجاح`, 'warning');
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
}

function deleteAccountsTreasuryTx(txId) {
  const tx = (state?.accountsTreasuryTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.accountsTreasurySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);

  if (isApprovedLocked && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية معتمدة نهائياً من أحد الشريكين — لا يمكن للمحاسب أو مدير الحسابات حذف أو تعديل أي بند فيها.');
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
    state.deletedIds.push(tx.linkedAdminCustodyTxId);
    state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(a => a && a.id !== tx.linkedAdminCustodyTxId);
  }
  if (tx.linkedPartnerCustodyTxId) {
    state.deletedIds.push(tx.linkedPartnerCustodyTxId);
    state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(p => p && p.id !== tx.linkedPartnerCustodyTxId);
  }

  recalculateAccountsTreasurySettlementChain();
  saveState(`🗑️ حذف بند من تسوية خزينة مدير الحسابات: ${tx.description} (${fmtMoney(tx.amount)})`);
  openAccountsManagerBreakEvenWindowModal('treasury_settlement');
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
  const outTypeBox = document.getElementById('pc-out-type-box');
  const expSubBox = document.getElementById('pc-exp-sub-box');
  const bankBox = document.getElementById('pc-bank-box');

  if (outTypeBox) outTypeBox.style.display = dir === 'out' ? 'block' : 'none';
  if (expSubBox) expSubBox.style.display = (dir === 'out' && outType === 'expense_out') ? 'block' : 'none';
  if (bankBox) bankBox.style.display = (dir === 'out' && outType === 'to_company_bank') ? 'block' : 'none';
}

function submitPartnerCustodyTxForm(e, partnerKey) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canEditOpenPartnerCustody(currentUser)) return;
  const profile = getPartnerProfileByKey(partnerKey);

  const date = document.getElementById('pc-date')?.value || todayStr();
  const direction = document.getElementById('pc-direction')?.value === 'in' ? 'in' : 'out';
  const amount = +Math.max(0, Number(document.getElementById('pc-amount')?.value || 0)).toFixed(2);
  const voucherNo = (document.getElementById('pc-voucher')?.value || 'بدون').trim() || 'بدون';
  const description = (document.getElementById('pc-desc')?.value || '').trim();
  if (amount <= 0 || !description) {
    alert('⚠️ يرجى إدخال المبلغ والبيان بشكل صحيح.');
    return;
  }

  const outType = direction === 'in' ? 'manual_in' : (document.getElementById('pc-out-type')?.value || 'expense_out');
  const outMeta = PARTNER_CUSTODY_OUT_TYPES.find(x => x.key === outType);
  const txTypeLabel = direction === 'in' ? '💵 وارد إضافي لعهدة الشريك' : (outMeta ? outMeta.label : 'تسوية عهدة');
  const expenseSubCategoryKey = (direction === 'out' && outType === 'expense_out')
    ? (document.getElementById('pc-exp-subcat')?.value || 'telecom_internet')
    : '';
  const bankName = (direction === 'out' && outType === 'to_company_bank')
    ? (document.getElementById('pc-bank-name')?.value || 'الحساب البنكي للشركة').trim()
    : '';

  const now = getMonotonicIso();
  const pcId = uid('pcust');
  let linkedAdminCustodyTxId = '';
  let linkedAccountsTreasuryTxId = '';
  let linkedAccountsExpenseId = '';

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
    } else if (outType === 'to_partners_current') {
      // Deduct from partner custody & post withdrawal in Partners Current Account!
      linkedAccountsExpenseId = uid('acctexp');
      state.accountsManagerExpenses = state.accountsManagerExpenses || [];
      state.accountsManagerExpenses.unshift({
        id: linkedAccountsExpenseId,
        date,
        categoryKey: 'partners_current',
        categoryLabel: '3️⃣ جاري الشركاء (المدير التنفيذي / مدير المشروعات)',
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

  state.partnerCustodyTransactions = state.partnerCustodyTransactions || [];
  state.partnerCustodyTransactions.push({
    id: pcId,
    partnerKey: profile.key,
    partnerName: profile.name,
    date,
    direction,
    txType: outType,
    txTypeLabel,
    expenseSubCategoryKey,
    bankName,
    amount,
    voucherNo,
    description,
    linkedAdminCustodyTxId,
    linkedAccountsTreasuryTxId,
    linkedAccountsExpenseId,
    isSettled: false,
    isPartnerApproved: false,
    createdBy: currentUser?.name || 'المحاسب',
    createdAt: now,
    updatedAt: now
  });

  saveState(`👤🤝 تسوية عهدة ${profile.name} (${direction === 'in' ? 'وارد +' : txTypeLabel}): ${fmtMoney(amount)} — ${description}`);
  _partnerCustodySettlementFilter = 'unsettled';
  refreshActivePartnerCustodyView();
}

function closePartnerCustodySettlementNow(partnerKey) {
  if (!canEditOpenPartnerCustody(currentUser)) return;
  const profile = getPartnerProfileByKey(partnerKey);
  const m = computePartnerCustodyMetrics(profile.key, 'unsettled');
  if (m.rows.length === 0) {
    alert(`⚠️ لا توجد حركات مفتوحة في عهدة ${profile.name} لتقفيلها.`);
    return;
  }
  const fromDate = m.rows[0].date || todayStr();
  const toDate = m.rows[m.rows.length - 1].date || todayStr();
  const defaultTitle = `تسوية عهدة ${profile.name} (${fromDate} إلى ${toDate})`;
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
    approvedBy: '',
    approvedAt: '',
    updatedAt: now
  });

  const openIds = new Set(m.rows.map(r => r.id));
  for (const tx of (state.partnerCustodyTransactions || [])) {
    if (tx && openIds.has(tx.id)) {
      tx.settlementId = setId;
      tx.settlementCode = setCode;
      tx.isSettled = true;
      tx.updatedAt = now;
    }
  }

  saveState(`🔒 تقفيل تسوية عهدة ${profile.name} (${setCode}) بواسطة ${currentUser?.name} — المتبقي المرحّل: ${fmtMoney(m.closingBalance)} (بانتظار اعتماد أحد الشريكين)`);
  showToast(`✅ تم تقفيل تسوية عهدة ${profile.name} (${setCode}) — جاهزة للطباعة والاعتماد من أحد الشريكين`, 'success');
  _partnerCustodySettlementFilter = setId;
  refreshActivePartnerCustodyView();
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
    `لمنع الحذف بالخطأ اكتب كلمة  حذف  للتأكيد:`
  );
  if (typed === null || typed.trim() !== 'حذف') {
    if (typed !== null) alert('❌ تم إلغاء الحذف — يجب كتابة كلمة "حذف" بالضبط.');
    return;
  }

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  state.deletedIds.push(st.id);
  state.partnerCustodyTransactions = (state.partnerCustodyTransactions || []).filter(tx => {
    if (tx && tx.settlementId === st.id) {
      state.deletedIds.push(tx.id);
      return false;
    }
    return true;
  });
  state.partnerCustodySettlements = (state.partnerCustodySettlements || []).filter(s => s && s.id !== st.id);
  recalculatePartnerCustodySettlementChain(st.partnerKey);

  _partnerCustodySettlementFilter = 'unsettled';
  saveState(`👑🗑️ حذف تسوية عهدة ${st.partnerName} (${st.code}) بواسطة ${currentUser?.name}`);
  showToast(`🗑️ تم حذف التسوية (${st.code}) وإعادة حساب الأرصدة`, 'warning');
  refreshActivePartnerCustodyView();
}

function deletePartnerCustodyTx(txId) {
  const tx = (state?.partnerCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const stObj = tx.settlementId ? (state?.partnerCustodySettlements || []).find(s => s && s.id === tx.settlementId) : null;
  const isApprovedLocked = Boolean(tx.isPartnerApproved || stObj?.isPartnerApproved);

  if (isApprovedLocked && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية معتمدة نهائياً من أحد الشريكين — لا يمكن للمحاسب أو مدير الحسابات التعديل أو الحذف فيها.');
    return;
  }
  if (!canEditOpenPartnerCustody(currentUser)) return;
  if (stObj && !canApproveSettlementAsPartner(currentUser)) {
    alert('⛔ هذه التسوية مقفلة — التعديل فيها بعد التقفيل يتطلب الشركاء.');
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
    state.deletedIds.push(tx.linkedAdminCustodyTxId);
    state.adminCustodyTransactions = (state.adminCustodyTransactions || []).filter(a => a && a.id !== tx.linkedAdminCustodyTxId);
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
  if (tx.txType === 'to_company_bank') {
    state.treasuryBalances = state.treasuryBalances || { cashVault: 0, bankAccount: 0, checksUnderCollection: 0 };
    state.treasuryBalances.bankAccount = +Math.max(0, Number(state.treasuryBalances.bankAccount || 0) - Number(tx.amount || 0)).toFixed(2);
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
// UI RENDERER 1: ACCOUNTS MANAGER CASH TREASURY SETTLEMENT TAB
// ============================================================================
function renderAccountsTreasurySettlementTabHtml() {
  const m = computeAccountsTreasurySettlementMetrics(_acctTreasurySettlementFilter);
  const canEdit = canEditAccountsTreasurySettlement(currentUser);
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const isViewingClosed = Boolean(m.selectedSettlement);
  const isApprovedClosed = Boolean(m.selectedSettlement?.isPartnerApproved);
  const nextVoucher = getNextAccountsTreasuryVoucherNo();
  const activeWorkers = (state?.workerRoster || []).filter(w => w && w.active !== false);

  return `
    <div style="background:rgba(15,118,110,0.05);border:2px solid #0f766e;border-radius:14px;padding:12px 14px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#0f766e;font-size:1.02rem;">
            🏦📒 تسوية حركة الخزينة — مدير الحسابات (${m.selectedSettlement ? `${m.selectedSettlement.code}: ${m.selectedSettlement.title}` : _acctTreasurySettlementFilter === 'all' ? 'شامل كل التسويات' : 'التسوية الجارية المفتوحة'})
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            مطابقة للشيت الورقي (الرصيد بعد آخر تسوية + استلام + صرف + الرصيد التراكمي + رقم المستند + التحليل الـ 9) — المصروفات تدخل نقطة التعادل 540,000 ج تلقائياً!
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          ${isPartner ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:800;" onclick="editAccountsTreasuryOpeningBalanceByPartner()">
              👑✏️ تعديل رصيد أول المدة
            </button>
          ` : ''}
          ${canEdit && _acctTreasurySettlementFilter === 'unsettled' && m.rows.length > 0 ? `
            <button type="button" class="btn btn-sm" style="background:#b45309;color:#fff;font-weight:900;" onclick="closeAccountsTreasurySettlementNow()">
              🔒 تقفيل التسوية وترحيل الرصيد (${fmtMoney(m.closingBalance)})
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approveAccountsTreasurySettlementByPartner('${m.selectedSettlement.id}')">
              👑✅ اعتماد التسوية نهائياً (منع التعديل)
            </button>
          ` : ''}
          ${isViewingClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="openDeleteTreasurySettlementConfirmModal('${m.selectedSettlement.id}')">
              👑🗑️ حذف هذه التسوية (يتطلب كتابة حذف)
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}')">
            🖨️ طباعة كشف التسوية PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="sendReportViaWhatsAppImage(() => printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}'))">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;" onclick="sendReportViaWhatsApp(() => printAccountsTreasurySettlementPdf('${_acctTreasurySettlementFilter}'))">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- Settlement Scope Switcher -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;background:var(--bg-card);padding:8px 10px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:10px;">
        <strong style="font-size:0.8rem;">📂 عرض التسوية:</strong>
        <button type="button" class="btn btn-sm ${_acctTreasurySettlementFilter === 'unsettled' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_acctTreasurySettlementFilter='unsettled';openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
          ⏳ التسوية الجارية المفتوحة (${m.openTxsCount} حركة)
        </button>
        ${m.allSettlements.map(st => `
          <button type="button" class="btn btn-sm ${_acctTreasurySettlementFilter === st.id ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;${st.isPartnerApproved ? 'border-color:#16a34a;' : 'border-color:#d97706;'}" onclick="_acctTreasurySettlementFilter='${st.id}';openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
            ${st.isPartnerApproved ? '👑🔒' : '⏳🔒'} ${st.code} (${st.fromDate} ⬅ ${st.toDate})
          </button>
        `).join('')}
        <button type="button" class="btn btn-sm ${_acctTreasurySettlementFilter === 'all' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_acctTreasurySettlementFilter='all';openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
          📚 كل الحركات
        </button>
      </div>

      <!-- KPI Summary Bar matching the Paper Sheet Header -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px;margin-bottom:12px;">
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
          <small style="color:#065f46;font-weight:900;">💰 صافي الرصيد المرحّل بالخزينة</small>
          <div style="font-weight:900;font-size:1.2rem;color:#047857;">${fmtMoney(m.closingBalance)}</div>
          ${m.selectedSettlement ? `<small style="font-weight:800;color:${m.selectedSettlement.isPartnerApproved ? '#15803d' : '#b45309'};">${m.selectedSettlement.isPartnerApproved ? `👑 معتمدة نهائياً (${m.selectedSettlement.approvedBy})` : '⏳ مقفلة بانتظار اعتماد أحد الشريكين'}</small>` : ''}
        </div>
      </div>

      <!-- Quick Entry Form (Visible ONLY on Open Settlement for Accounts Manager & Partners) -->
      ${canEdit && _acctTreasurySettlementFilter === 'unsettled' ? `
        <form onsubmit="submitAccountsTreasuryTxForm(event)" style="background:var(--bg-card);padding:12px;border-radius:12px;border:1.5px solid #0f766e;margin-bottom:12px;">
          <div style="font-weight:900;color:#0f766e;font-size:0.9rem;margin-bottom:8px;">
            ➕ تسجيل حركة جديدة في تسوية خزينة مدير الحسابات الجارية (إيداعات بنكية / عهد للمدير الإداري / مصروفات / عملة / قروض / أصول):
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px;align-items:end;">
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
              <div style="display:flex;gap:4px;">
                <input id="at-voucher-no" type="text" class="form-control" value="${nextVoucher}" style="font-weight:900;" />
                <button type="button" class="btn btn-sm btn-outline" style="padding:4px 7px;font-weight:800;" onclick="document.getElementById('at-voucher-no').value='بدون'" title="تعيين بدون مستند">بدون</button>
              </div>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:900;font-size:0.76rem;color:#0f766e;">💰 المبلغ (ج.م) *</label>
              <input id="at-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="المبلغ..." required style="font-weight:900;border:2px solid #0f766e;" />
            </div>

            <!-- Conditional Sub-Fields -->
            <div id="at-exp-sub-box" class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#dc2626;">📋 البند الفرعي (يدخل أوتوماتيك في نقطة التعادل 540,000 ج):</label>
              <select id="at-exp-subcat" class="form-control" style="font-weight:800;border-color:#dc2626;">
                ${ACCOUNTS_MANAGER_EXPENSE_CATEGORIES.filter(c => c.key !== 'partners_current').map(c => `<option value="${c.key}">${c.label}</option>`).join('')}
              </select>
            </div>

            <div id="at-custody-target-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#7c3aed;">💼 جهة العهدة (صرف عهدة للمدير الإداري / الشريك أو استلام منها):</label>
              <select id="at-custody-target" class="form-control" style="font-weight:900;border-color:#7c3aed;">
                <option value="admin_manager">💼 المدير الإداري (تغذية عهدة المدير الإداري تلقائياً)</option>
                <option value="abdelmonem">👑 م. عبدالمنعم (المدير التنفيذي — عهدة الشريك)</option>
                <option value="wahdan">👑 م. محمد وهدان (مدير المشروعات — عهدة الشريك)</option>
                <option value="accountant">📋 المحاسب (إسلام / عهدة المحاسب)</option>
                <option value="other">أخرى</option>
              </select>
            </div>

            <div id="at-bank-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#0f766e;">🏦 اسم البنك ورقم الشيك / الإيصال:</label>
              <input id="at-bank-name" type="text" class="form-control" value="بنك CIB" placeholder="مثال: بنك CIB / الأهلي / مصر..." style="font-weight:800;" />
              <small id="at-bank-dir-hint" style="color:#0f766e;font-weight:700;">🏦 إيداع بنكي من الخزينة إلى حساب البنك (يُنقص الخزينة ويزيد البنك)</small>
            </div>

            <div id="at-fx-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#059669;">💶 بيانات العملة الأجنبية (لحساب رصيد خزينة العملة):</label>
              <div style="display:flex;gap:5px;">
                <select id="at-fx-curr" class="form-control" style="width:90px;font-weight:900;">
                  <option value="EUR">€ يورو</option>
                  <option value="USD">$ دولار</option>
                </select>
                <input id="at-fx-amount" type="number" step="0.01" min="0" class="form-control" placeholder="المبلغ بالعملة (مثال: 365)" oninput="recalcTreasuryFxEgpLive()" />
                <input id="at-fx-rate" type="number" step="0.01" min="0" class="form-control" placeholder="السعر (مثال: 62)" oninput="recalcTreasuryFxEgpLive()" />
              </div>
            </div>

            <div id="at-loan-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#ea580c;">💳 اسم العامل وعدد شهور الخصم:</label>
              <div style="display:flex;gap:5px;">
                <input id="at-loan-worker" list="at-loan-workers-list" class="form-control" placeholder="اسم العامل..." style="flex:1;font-weight:800;" />
                <datalist id="at-loan-workers-list">
                  ${activeWorkers.map(w => `<option value="${w.name}"></option>`).join('')}
                </datalist>
                <input id="at-loan-months" type="number" min="1" max="36" value="3" class="form-control" style="width:95px;font-weight:800;" title="عدد شهور التقسيط" placeholder="شهور" />
              </div>
            </div>

            <div id="at-partner-cur-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#b45309;">🤝 جاري الشريك:</label>
              <select id="at-partner-cur-key" class="form-control" style="font-weight:900;">
                <option value="abdelmonem">👑 م. عبدالمنعم (المدير التنفيذي)</option>
                <option value="wahdan">👑 م. محمد وهدان (مدير المشروعات)</option>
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
              const canDelRow = isPartner || (canEdit && !r.isSettled && !r.isPartnerApproved);
              return `
                <tr>
                  <td><strong>${r.rowIndex}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date || '—'}</strong></td>
                  <td>
                    <strong>${r.description}</strong>
                    ${r.isAutoLinkedClientPayment ? ` <span class="badge badge-info" style="font-size:0.66rem;">🔗 مربوط تلقائياً بالعميل</span>` : ''}
                    ${r.linkedAdminCustodyTxId ? ` <span class="badge" style="background:#7c3aed;color:#fff;font-size:0.66rem;">💼 رُحّل لعهدة الإداري</span>` : ''}
                    ${r.fxAmount > 0 ? ` <span class="badge badge-success" style="font-size:0.66rem;">${fmtNum(r.fxAmount, 2)} ${r.fxCurrency} × ${r.fxRate}</span>` : ''}
                  </td>
                  <td style="color:#16a34a;font-weight:900;white-space:nowrap;">${r.receiptAmt > 0 ? fmtMoney(r.receiptAmt) : ''}</td>
                  <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.disbursementAmt > 0 ? fmtMoney(r.disbursementAmt) : ''}</td>
                  <td style="font-weight:900;color:#0f172a;white-space:nowrap;">${fmtMoney(r.runningBalance)}</td>
                  <td><span class="badge" style="background:#e2e8f0;color:#0f172a;font-weight:900;">${r.voucherNo || 'بدون'}</span></td>
                  <td><span class="badge" style="background:${aMeta.color};color:#fff;font-weight:800;">${aMeta.label}</span></td>
                  ${(canEdit || isPartner) ? `
                    <td>
                      ${canDelRow ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deleteAccountsTreasuryTx('${r.id}')" title="حذف السطر">🗑️</button>` : `<span style="font-size:0.7rem;color:var(--text-muted);">🔒 معتمد</span>`}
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
    </div>
  `;
}

function printAccountsTreasurySettlementPdf(scopeFilter = 'unsettled') {
  const m = computeAccountsTreasurySettlementMetrics(scopeFilter);
  _lastActiveReportGeneratorFn = () => printAccountsTreasurySettlementPdf(scopeFilter);
  const titleText = m.selectedSettlement
    ? m.selectedSettlement.title
    : (scopeFilter === 'all' ? 'كشف حركة الخزنة الشامل — مدير الحسابات' : 'تسوية حركة الخزنة الجارية — مدير الحسابات');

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

      <div style="display:flex;justify-content:space-between;margin-top:24px;font-weight:900;font-size:13px;padding:0 24px;">
        <div>محاسب / ...............................</div>
        <div>مدير الحسابات / ...............................</div>
        <div>يعتمد / ...............................</div>
      </div>
    `,
    true
  );
}

// ============================================================================
// UI RENDERER 2: PARTNER CUSTODY SETTLEMENTS (م. عبدالمنعم & م. محمد وهدان)
// ============================================================================
function renderPartnerCustodyTabHtml() {
  const abM = computePartnerCustodyMetrics('abdelmonem', 'unsettled');
  const whM = computePartnerCustodyMetrics('wahdan', 'unsettled');
  const m = computePartnerCustodyMetrics(_partnerCustodySelectedKey, _partnerCustodySettlementFilter);
  const canEdit = canEditOpenPartnerCustody(currentUser);
  const isPartner = canApproveSettlementAsPartner(currentUser);
  const isViewingClosed = Boolean(m.selectedSettlement);
  const isApprovedClosed = Boolean(m.selectedSettlement?.isPartnerApproved);

  return `
    <div style="background:rgba(124,58,237,0.05);border:2px solid #7c3aed;border-radius:14px;padding:12px 14px;margin-bottom:14px;">
      <!-- Partner Switcher Cards (م. عبدالمنعم vs م. محمد وهدان) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:12px;">
        <div onclick="_partnerCustodySelectedKey='abdelmonem';_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView();"
             style="cursor:pointer;padding:11px 14px;border-radius:12px;border:${_partnerCustodySelectedKey === 'abdelmonem' ? '2.5px solid #7c3aed' : '1.5px solid var(--border-color)'};background:${_partnerCustodySelectedKey === 'abdelmonem' ? 'rgba(124,58,237,0.12)' : 'var(--bg-card)'};">
          <div style="font-weight:900;color:#5b21b6;font-size:0.95rem;">👑 عهدة م. عبدالمنعم (المدير التنفيذي)</div>
          <div style="font-weight:900;font-size:1.18rem;color:${abM.liveBalance > 0 ? '#dc2626' : '#16a34a'};margin-top:3px;">
            صافي العهدة الحالية: ${fmtMoney(abM.liveBalance)}
          </div>
          <small style="color:var(--text-muted);font-weight:700;">حركات مفتوحة: ${abM.openTxsCount} | تسويات مقفلة: ${abM.allSettlements.length}</small>
        </div>

        <div onclick="_partnerCustodySelectedKey='wahdan';_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView();"
             style="cursor:pointer;padding:11px 14px;border-radius:12px;border:${_partnerCustodySelectedKey === 'wahdan' ? '2.5px solid #0284c7' : '1.5px solid var(--border-color)'};background:${_partnerCustodySelectedKey === 'wahdan' ? 'rgba(2,132,199,0.12)' : 'var(--bg-card)'};">
          <div style="font-weight:900;color:#0369a1;font-size:0.95rem;">👑 عهدة م. محمد وهدان (مدير المشروعات)</div>
          <div style="font-weight:900;font-size:1.18rem;color:${whM.liveBalance > 0 ? '#dc2626' : '#16a34a'};margin-top:3px;">
            صافي العهدة الحالية: ${fmtMoney(whM.liveBalance)}
          </div>
          <small style="color:var(--text-muted);font-weight:700;">حركات مفتوحة: ${whM.openTxsCount} | تسويات مقفلة: ${whM.allSettlements.length}</small>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#5b21b6;font-size:1rem;">
            🤝📋 كشف وتسوية عهدة ${m.profile.title} (${m.selectedSettlement ? `${m.selectedSettlement.code}: ${m.selectedSettlement.title}` : _partnerCustodySettlementFilter === 'all' ? 'شامل كل الفترات' : 'التسوية المفتوحة'})
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            يُدخلها المحاسب (تليفون، إنترنت، مصاريف، تحويل للمدير الإداري، رد لمدير الحسابات، تحويل لجاري الشركاء، أو تحويل مباشر للحساب البنكي للشركة) — وبعد اعتماد أحد الشريكين تُقفل نهائياً ضد التعديل!
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${canEdit && _partnerCustodySettlementFilter === 'unsettled' && m.rows.length > 0 ? `
            <button type="button" class="btn btn-sm" style="background:#b45309;color:#fff;font-weight:900;" onclick="closePartnerCustodySettlementNow('${m.profile.key}')">
              🔒 تقفيل التسوية وعرضها للاعتماد
            </button>
          ` : ''}
          ${isViewingClosed && !isApprovedClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="approvePartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
              👑✅ اعتماد التسوية نهائياً (قفل التعديل)
            </button>
          ` : ''}
          ${isViewingClosed && isPartner ? `
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="deletePartnerCustodySettlementByPartner('${m.selectedSettlement.id}')">
              👑🗑️ حذف التسوية (يتطلب كتابة حذف)
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}')">
            🖨️ طباعة كشف عهدة الشريك PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="sendReportViaWhatsAppImage(() => printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}'))">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;" onclick="sendReportViaWhatsApp(() => printPartnerCustodySettlementPdf('${m.profile.key}', '${_partnerCustodySettlementFilter}'))">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- Scope Filter Bar -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;background:var(--bg-card);padding:7px 10px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:10px;">
        <strong style="font-size:0.78rem;">📂 التسويات:</strong>
        <button type="button" class="btn btn-sm ${_partnerCustodySettlementFilter === 'unsettled' ? 'btn-primary' : 'btn-outline'}" onclick="_partnerCustodySettlementFilter='unsettled';refreshActivePartnerCustodyView()">
          ⏳ المفتوحة (${m.openTxsCount})
        </button>
        ${m.allSettlements.map(st => `
          <button type="button" class="btn btn-sm ${_partnerCustodySettlementFilter === st.id ? 'btn-primary' : 'btn-outline'}" style="${st.isPartnerApproved ? 'border-color:#16a34a;' : 'border-color:#d97706;'}" onclick="_partnerCustodySettlementFilter='${st.id}';refreshActivePartnerCustodyView()">
            ${st.isPartnerApproved ? '👑🔒 معتمدة' : '⏳🔒 بانتظار الاعتماد'} — ${st.code}
          </button>
        `).join('')}
        <button type="button" class="btn btn-sm ${_partnerCustodySettlementFilter === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="_partnerCustodySettlementFilter='all';refreshActivePartnerCustodyView()">
          📚 الكل
        </button>
      </div>

      <!-- Partner Custody Entry Form (Accountant + Accounts Manager + Partners on Open Settlement) -->
      ${canEdit && _partnerCustodySettlementFilter === 'unsettled' ? `
        <form onsubmit="submitPartnerCustodyTxForm(event, '${m.profile.key}')" style="background:var(--bg-card);padding:12px;border-radius:12px;border:1.5px solid #7c3aed;margin-bottom:12px;">
          <div style="font-weight:900;color:#5b21b6;font-size:0.88rem;margin-bottom:8px;">
            ➕ تسجيل بند تسوية على عهدة ${m.profile.name} (يدخلها المحاسب أو الإدارة):
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:8px;align-items:end;">
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">📅 التاريخ</label>
              <input id="pc-date" type="date" class="form-control" value="${todayStr()}" required style="font-weight:800;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">اتجاه الحركة</label>
              <select id="pc-direction" class="form-control" style="font-weight:900;" onchange="onPartnerCustodyOutTypeChanged()">
                <option value="out">➖ تسوية / منصرف من عهدة الشريك</option>
                <option value="in">➕ وارد إضافي إلى عهدة الشريك</option>
              </select>
            </div>
            <div id="pc-out-type-box" class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#5b21b6;">📂 نوع التسوية / التحويل</label>
              <select id="pc-out-type" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="onPartnerCustodyOutTypeChanged()">
                ${PARTNER_CUSTODY_OUT_TYPES.map(t => `<option value="${t.key}">${t.label}</option>`).join('')}
              </select>
            </div>
            <div id="pc-exp-sub-box" class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-weight:800;font-size:0.76rem;color:#dc2626;">📋 بند المصروف (يدخل نقطة التعادل تلقائياً):</label>
              <select id="pc-exp-subcat" class="form-control" style="font-weight:800;">
                ${ACCOUNTS_MANAGER_EXPENSE_CATEGORIES.filter(c => c.key !== 'partners_current').map(c => `<option value="${c.key}" ${c.key === 'telecom_internet' ? 'selected' : ''}>${c.label}</option>`).join('')}
              </select>
            </div>
            <div id="pc-bank-box" class="form-group" style="margin:0;grid-column:span 2;display:none;">
              <label style="font-weight:800;font-size:0.76rem;color:#0f766e;">🏛️ اسم البنك الحساب المحول إليه (لا يدخل عهدة مدير الحسابات):</label>
              <input id="pc-bank-name" type="text" class="form-control" value="بنك CIB — حساب الشركة" placeholder="اسم البنك / رقم التحويل..." style="font-weight:800;border-color:#0f766e;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:900;font-size:0.76rem;color:#5b21b6;">💰 المبلغ (ج.م) *</label>
              <input id="pc-amount" type="number" step="0.01" min="0.01" class="form-control" placeholder="المبلغ..." required style="font-weight:900;border:2px solid #7c3aed;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-weight:800;font-size:0.76rem;">🔢 رقم الإيصال / المستند</label>
              <input id="pc-voucher" type="text" class="form-control" value="بدون" />
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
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
              <td colspan="6" style="text-align:center;">🏁 رصيد عهدة ${m.profile.name} المرحّل من التسوية السابقة</td>
              <td>${fmtMoney(m.openingBalance)}</td>
              <td colspan="${(canEdit || isPartner) ? 3 : 2}">—</td>
            </tr>
            ${m.rows.length === 0 ? `
              <tr><td colspan="${(canEdit || isPartner) ? 10 : 9}" style="text-align:center;padding:18px;color:var(--text-muted);font-weight:700;">لا توجد حركات مسجلة في هذه الفترة لعهدة ${m.profile.name}.</td></tr>
            ` : m.rows.map(r => {
              const canDel = isPartner || (canEdit && !r.isSettled && !r.isPartnerApproved);
              return `
                <tr>
                  <td><strong>${r.rowIndex}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date || '—'}</strong></td>
                  <td>
                    <span class="badge ${r.direction === 'in' ? 'badge-info' : r.txType === 'to_company_bank' ? 'badge-success' : 'badge-warning'}" style="font-weight:800;">
                      ${r.txTypeLabel || (r.direction === 'in' ? 'وارد عهدة' : 'منصرف عهدة')}
                    </span>
                    ${r.bankName ? `<br/><small style="color:#0f766e;font-weight:800;">🏛️ ${r.bankName}</small>` : ''}
                  </td>
                  <td><strong>${r.description}</strong></td>
                  <td style="color:#0284c7;font-weight:900;">${r.inAmt > 0 ? fmtMoney(r.inAmt) : ''}</td>
                  <td style="color:#16a34a;font-weight:900;">${r.outAmt > 0 ? fmtMoney(r.outAmt) : ''}</td>
                  <td style="font-weight:900;color:${r.runningBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(r.runningBalance)}</td>
                  <td>${r.voucherNo || 'بدون'}</td>
                  <td><small>${r.createdBy || 'المحاسب'}</small></td>
                  ${(canEdit || isPartner) ? `
                    <td>
                      ${canDel ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deletePartnerCustodyTx('${r.id}')">🗑️</button>` : `<span style="font-size:0.7rem;color:var(--text-muted);">🔒 معتمد</span>`}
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
  const m = computePartnerCustodyMetrics(partnerKey, scopeFilter);
  _lastActiveReportGeneratorFn = () => printPartnerCustodySettlementPdf(partnerKey, scopeFilter);
  const titleText = m.selectedSettlement
    ? `${m.selectedSettlement.title} (${m.selectedSettlement.code})`
    : `كشف تسوية عهدة ${m.profile.title}`;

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
            <td colspan="6">الرصيد المرحّل من التسوية السابقة</td>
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

      <div style="display:flex;justify-content:space-between;margin-top:24px;font-weight:900;font-size:13px;padding:0 24px;">
        <div>إعداد المحاسب / ...............................</div>
        <div>مراجعة مدير الحسابات / ...............................</div>
        <div>اعتماد ${m.profile.name} / ...............................</div>
      </div>
    `,
    true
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
          🏦 كشف البنوك (${f.bankRows.length} حركة)
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'worker_loans' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='worker_loans';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          💳 قروض العمال (متبقي: ${fmtMoney(f.totalLoansRemaining)})
        </button>
        <button type="button" class="btn btn-sm ${_followUpLedgerSubTab === 'fx_vault' ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_followUpLedgerSubTab='fx_vault';openAccountsManagerBreakEvenWindowModal('followup_ledgers')">
          💶 خزينة العملة (${f.fxSummaryList.map(x => `${fmtNum(x.netFx, 2)} ${x.currency}`).join(' | ') || '0'})
        </button>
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
            <thead><tr><th>الشريك</th><th>إجمالي الوارد للعهدة</th><th>إجمالي المسوّى / المردود</th><th>صافي العهدة المتبقية طرفه</th><th>فتح التسوية</th></tr></thead>
            <tbody>
              <tr>
                <td><strong>👑 م. عبدالمنعم (المدير التنفيذي)</strong></td>
                <td style="color:#0284c7;font-weight:800;">${fmtMoney(f.abdelmonemCustody.totalIn)}</td>
                <td style="color:#16a34a;font-weight:800;">${fmtMoney(f.abdelmonemCustody.totalOut)}</td>
                <td style="font-weight:900;color:${f.abdelmonemCustody.liveBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(f.abdelmonemCustody.liveBalance)}</td>
                <td><button type="button" class="btn btn-sm btn-primary" onclick="_partnerCustodySelectedKey='abdelmonem';_partnerCustodySettlementFilter='unsettled';openAccountsManagerBreakEvenWindowModal('partner_custody')">📂 فتح تسوية م. عبدالمنعم</button></td>
              </tr>
              <tr>
                <td><strong>👑 م. محمد وهدان (مدير المشروعات)</strong></td>
                <td style="color:#0284c7;font-weight:800;">${fmtMoney(f.wahdanCustody.totalIn)}</td>
                <td style="color:#16a34a;font-weight:800;">${fmtMoney(f.wahdanCustody.totalOut)}</td>
                <td style="font-weight:900;color:${f.wahdanCustody.liveBalance > 0 ? '#dc2626' : '#15803d'};">${fmtMoney(f.wahdanCustody.liveBalance)}</td>
                <td><button type="button" class="btn btn-sm btn-primary" onclick="_partnerCustodySelectedKey='wahdan';_partnerCustodySettlementFilter='unsettled';openAccountsManagerBreakEvenWindowModal('partner_custody')">📂 فتح تسوية م. وهدان</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      ` : _followUpLedgerSubTab === 'bank' ? `
        <div class="table-responsive">
          <table>
            <thead><tr><th>التاريخ</th><th>المصدر</th><th>البنك</th><th>البيان</th><th>إيداع بالبنك (+)</th><th>سحب من البنك (−)</th><th>المستند</th></tr></thead>
            <tbody>
              ${f.bankRows.map(r => `
                <tr>
                  <td><strong>${r.date}</strong></td>
                  <td><span class="badge badge-info">${r.source}</span></td>
                  <td><strong>${r.bankName}</strong></td>
                  <td>${r.description}</td>
                  <td style="color:#16a34a;font-weight:900;">${r.depositAmt > 0 ? fmtMoney(r.depositAmt) : '—'}</td>
                  <td style="color:#dc2626;font-weight:900;">${r.withdrawAmt > 0 ? fmtMoney(r.withdrawAmt) : '—'}</td>
                  <td>${r.voucherNo}</td>
                </tr>
              `).join('') || '<tr><td colspan="7" style="text-align:center;padding:14px;">لا توجد حركات بنكية مسجلة بعد.</td></tr>'}
            </tbody>
            <tfoot>
              <tr style="background:rgba(15,118,110,0.12);font-weight:900;">
                <td colspan="4">الإجمالي (${f.bankRows.length} حركة)</td>
                <td style="color:#15803d;">${fmtMoney(f.bankTotalDeposits)}</td>
                <td style="color:#b91c1c;">${fmtMoney(f.bankTotalWithdrawals)}</td>
                <td>صافي: ${fmtMoney(f.bankNetMovement)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : _followUpLedgerSubTab === 'worker_loans' ? `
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
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:10px;">
          ${f.fxSummaryList.map(x => `
            <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border-right:4px solid #059669;">
              <small style="font-weight:800;color:var(--text-muted);">💶 صافي رصيد خزينة (${x.currency})</small>
              <div style="font-weight:900;font-size:1.18rem;color:#047857;">${fmtNum(x.netFx, 2)} ${x.currency}</div>
              <small style="font-weight:700;">إجمالي مدفوع شراء: ${fmtMoney(x.totalEgpSpent)}${x.boughtFx > 0 ? ` (متوسط ${fmtNum(x.totalEgpSpent / x.boughtFx, 2)} ج)` : ''}</small>
            </div>
          `).join('')}
        </div>
        <div class="table-responsive">
          <table>
            <thead><tr><th>التاريخ</th><th>البيان</th><th>العملة</th><th>الكمية</th><th>سعر الصرف</th><th>المقابل (ج.م)</th><th>المستند</th></tr></thead>
            <tbody>
              ${f.fxTxs.map(tx => `
                <tr>
                  <td><strong>${tx.date}</strong></td>
                  <td>${tx.description}</td>
                  <td><strong>${tx.fxCurrency || 'EUR'}</strong></td>
                  <td style="font-weight:900;color:#047857;">${fmtNum(tx.fxAmount || 0, 2)}</td>
                  <td>${tx.fxRate ? fmtNum(tx.fxRate, 2) + ' ج' : '—'}</td>
                  <td><strong>${fmtMoney(tx.amount)}</strong></td>
                  <td>${tx.voucherNo || 'بدون'}</td>
                </tr>
              `).join('') || '<tr><td colspan="7" style="text-align:center;padding:14px;">لا توجد حركات عملة أجنبية بعد.</td></tr>'}
            </tbody>
          </table>
        </div>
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
  const f = computeIndependentFollowUpLedgers();
  _lastActiveReportGeneratorFn = () => printFollowUpLedgerPdf(ledgerKey);
  if (ledgerKey === 'partners_custody') {
    triggerOfficialReportPdf('👤 كشف متابعة أرصدة عهد الشركاء', `م. عبدالمنعم: ${fmtMoney(f.abdelmonemCustody.liveBalance)} | م. محمد وهدان: ${fmtMoney(f.wahdanCustody.liveBalance)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>الشريك</th><th>إجمالي الوارد</th><th>إجمالي المسوّى / المردود</th><th>صافي العهدة المتبقية</th></tr></thead>
        <tbody>
          <tr><td><strong>م. عبدالمنعم (المدير التنفيذي)</strong></td><td>${fmtMoney(f.abdelmonemCustody.totalIn)}</td><td>${fmtMoney(f.abdelmonemCustody.totalOut)}</td><td><strong>${fmtMoney(f.abdelmonemCustody.liveBalance)}</strong></td></tr>
          <tr><td><strong>م. محمد وهدان (مدير المشروعات)</strong></td><td>${fmtMoney(f.wahdanCustody.totalIn)}</td><td>${fmtMoney(f.wahdanCustody.totalOut)}</td><td><strong>${fmtMoney(f.wahdanCustody.liveBalance)}</strong></td></tr>
        </tbody>
      </table>
    `, false);
  } else if (ledgerKey === 'bank') {
    triggerOfficialReportPdf('🏦 كشف متابعة حركات البنوك (إيداعات وسحوبات)', `إيداعات: ${fmtMoney(f.bankTotalDeposits)} | سحوبات: ${fmtMoney(f.bankTotalWithdrawals)}`, `
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>المصدر</th><th>البنك</th><th>البيان</th><th>إيداع (+)</th><th>سحب (−)</th><th>المستند</th></tr></thead>
        <tbody>${f.bankRows.map(r => `<tr><td>${r.date}</td><td>${r.source}</td><td>${r.bankName}</td><td>${r.description}</td><td>${r.depositAmt > 0 ? fmtMoney(r.depositAmt) : '—'}</td><td>${r.withdrawAmt > 0 ? fmtMoney(r.withdrawAmt) : '—'}</td><td>${r.voucherNo}</td></tr>`).join('')}</tbody>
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
