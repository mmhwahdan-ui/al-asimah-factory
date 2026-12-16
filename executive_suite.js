// ============================================================================
// EXECUTIVE INTELLIGENCE SUITE (v223)
// 1) Monthly Profit & Loss Statement (قائمة الدخل وصافي الربح الشهري الحقيقي — P&L)
// 2) Global Smart Search + Instant Unsold Finished Veneer Stock & Piece Price (البحث الشامل الذكي)
// 3) Executive 1-Minute Complete Daily Briefing (ملخص اليوم الشامل في دقيقة واحدة)
// ============================================================================

let _pnlSelectedMonth = '';
let _execDailyBriefingDate = '';
let _globalSearchQuery = '';
let _globalSearchIncludeZeroStock = false;

function canAccessExecutivePnlAndBriefing(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return false;
}

function _execShiftMonthStr(monthStr, deltaMonths) {
  const parts = String(monthStr || todayStr().slice(0, 7)).split('-');
  const y = Number(parts[0]) || new Date().getFullYear();
  const m = Number(parts[1]) || (new Date().getMonth() + 1);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function _execShiftDateStr(dateStr, deltaDays) {
  const base = String(dateStr || todayStr()).slice(0, 10);
  const dt = new Date(`${base}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return todayStr();
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function _execCollectAvailableMonths() {
  const set = new Set([todayStr().slice(0, 7)]);
  const pushDate = (d) => {
    const s = String(d || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(s)) set.add(s);
  };
  (state?.logItems || []).forEach(l => l && l.processedAt && pushDate(l.processedAt));
  (state?.productionOrders || []).forEach(o => o && pushDate(o.date || o.createdAt));
  (state?.accountsTreasuryTransactions || []).forEach(t => t && pushDate(t.date));
  (state?.adminCustodyTransactions || []).forEach(t => t && pushDate(t.date));
  (state?.financialTransactions || []).forEach(t => t && pushDate(t.date));
  (state?.warehouseMovements || []).forEach(m => m && pushDate(m.operationDate || m.date));
  return Array.from(set).sort().reverse();
}

function _execGetOrderSheetsAndAmount(o) {
  if (!o) return { sheets: 0, amount: 0, volumeM3: 0 };
  const items = Array.isArray(o.items) ? o.items : [];
  const itemsSheets = items.reduce((s, it) => s + Number(it?.sheetsCount || 0), 0);
  const itemsVol = items.reduce((s, it) => s + Number(it?.volumeM3 || 0), 0);
  const itemsGross = items.reduce((s, it) => s + Number(it?.totalItemAmount ?? (Number(it?.sheetsCount || 0) * Number(it?.unitPrice || 0))), 0);
  const sheets = Number(o.totalSheetsCount ?? o.totalSheets ?? itemsSheets) || itemsSheets;
  const volumeM3 = +(Number(o.totalVolumeM3 ?? itemsVol) || itemsVol).toFixed(4);
  const rawAmt = o.netTotalAmount ?? o.finalAmount ?? o.totalAmount ?? o.subtotalAmount;
  let amount = Number(rawAmt);
  if (!Number.isFinite(amount) || amount <= 0) {
    amount = Math.max(0, itemsGross - Number(o.discountAmount || 0) + Number(o.deliveryCost || 0));
  }
  return { sheets: Math.round(sheets), amount: +amount.toFixed(2), volumeM3 };
}

function _execOrderStageAr(stage) {
  if (typeof getMasterBackupOrderStageLabelAr === 'function') {
    return getMasterBackupOrderStageLabelAr(stage);
  }
  const map = {
    pending_executive_approval: 'بانتظار موافقة الشركاء',
    pending_warehouse_prep: 'بانتظار تجهيز المخزن',
    warehouse_prep: 'جاري التجهيز بالمخزن',
    in_progress: 'قيد التنفيذ والتجهيز',
    pending_accountant_release: 'بانتظار اعتماد المحاسب',
    ready_for_car_dispatch: 'جاهز لصرف وتحميل السيارة',
    partially_dispatched: 'منصرف جزئياً للسيارة',
    completed: 'مكتملة ومنصرفة'
  };
  return map[String(stage || '').trim()] || String(stage || '—');
}

function _execGetLiveLiquiditySnapshot() {
  const followup = typeof computeIndependentFollowUpLedgers === 'function'
    ? computeIndependentFollowUpLedgers()
    : { bankAccountsSummary: [], totalLoansRemaining: 0 };
  const egpBanks = (followup.bankAccountsSummary || []).filter(a => (a.currency || 'EGP') === 'EGP');
  const totalBanksEgp = +egpBanks.reduce((s, a) => s + Number(a.currentBalance || 0), 0).toFixed(2);
  const acctTreasury = typeof computeAccountsTreasurySettlementMetrics === 'function'
    ? computeAccountsTreasurySettlementMetrics('unsettled')
    : { closingBalance: 0 };
  const adminCust = typeof computeAdminCustodyAndTimesheetMetrics === 'function'
    ? computeAdminCustodyAndTimesheetMetrics(todayStr().slice(0, 7), 'unsettled')
    : { currentCustodyBalance: 0 };
  const abCust = typeof computePartnerCustodyMetrics === 'function'
    ? computePartnerCustodyMetrics('abdelmonem', 'unsettled')
    : { liveBalance: 0 };
  const whCust = typeof computePartnerCustodyMetrics === 'function'
    ? computePartnerCustodyMetrics('wahdan', 'unsettled')
    : { liveBalance: 0 };
  const pdv = typeof computePalletDepositVaultMetrics === 'function'
    ? computePalletDepositVaultMetrics()
    : { liveVaultBalance: 0, activeDepositClientsCount: 0 };
  const fx = typeof computeFxCurrencyVaultMetrics === 'function'
    ? computeFxCurrencyVaultMetrics()
    : { summaries: [] };

  const totalEgpLiquidity = +(
    totalBanksEgp +
    Number(acctTreasury.closingBalance || 0) +
    Number(adminCust.currentCustodyBalance || 0) +
    Number(abCust.liveBalance || 0) +
    Number(whCust.liveBalance || 0)
  ).toFixed(2);

  return {
    banksCount: egpBanks.length,
    totalBanksEgp,
    acctTreasuryEgp: +Number(acctTreasury.closingBalance || 0).toFixed(2),
    adminCustodyEgp: +Number(adminCust.currentCustodyBalance || 0).toFixed(2),
    abdelmonemCustodyEgp: +Number(abCust.liveBalance || 0).toFixed(2),
    wahdanCustodyEgp: +Number(whCust.liveBalance || 0).toFixed(2),
    palletVaultEgp: +Number(pdv.liveVaultBalance || 0).toFixed(2),
    palletVaultClients: Number(pdv.activeDepositClientsCount || 0),
    fxSummaries: (fx.summaries || []).filter(c => Number(c.liveBalance || 0) !== 0),
    totalEgpLiquidity
  };
}

// ============================================================================
// 1) MONTHLY PROFIT & LOSS STATEMENT (قائمة الدخل وصافي الربح الشهري الحقيقي)
// ============================================================================
function _detectExplicitAccrualMonthFromText(text = '', txDateStr = '') {
  const norm = String(text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase();
  if (!norm) return '';
  // Only apply to salary/payroll/rent/monthly-period labels explicitly referencing a month
  const isPeriodRef = /(?:عن\s*شهر|لشهر|راتب\s*شهر|مرتبات.*شهر|ايجار.*شهر|مرتب\s*شهر)/.test(norm);
  if (!isPeriodRef) return '';

  const monthMap = [
    [1, /يناير|(?:عن|ل|راتب)\s*شهر\s*0?1(?:\b|[^\d])/],
    [2, /فبراير|(?:عن|ل|راتب)\s*شهر\s*0?2(?:\b|[^\d])/],
    [3, /مارس|(?:عن|ل|راتب)\s*شهر\s*0?3(?:\b|[^\d])/],
    [4, /ابريل|(?:عن|ل|راتب)\s*شهر\s*0?4(?:\b|[^\d])/],
    [5, /مايو|(?:عن|ل|راتب)\s*شهر\s*0?5(?:\b|[^\d])/],
    [6, /يونيو|يونيه|(?:عن|ل|راتب)\s*شهر\s*0?6(?:\b|[^\d])/],
    [7, /يوليو|يوليه|(?:عن|ل|راتب)\s*شهر\s*0?7(?:\b|[^\d])/],
    [8, /اغسطس|(?:عن|ل|راتب)\s*شهر\s*0?8(?:\b|[^\d])/],
    [9, /سبتمبر|(?:عن|ل|راتب)\s*شهر\s*0?9(?:\b|[^\d])/],
    [10, /اكتوبر|(?:عن|ل|راتب)\s*شهر\s*10(?:\b|[^\d])/],
    [11, /نوفمبر|(?:عن|ل|راتب)\s*شهر\s*11(?:\b|[^\d])/],
    [12, /ديسمبر|(?:عن|ل|راتب)\s*شهر\s*12(?:\b|[^\d])/]
  ];

  let foundMonth = 0;
  for (const [mNum, re] of monthMap) {
    if (re.test(norm)) { foundMonth = mNum; break; }
  }
  if (!foundMonth) return '';

  const yearMatch = norm.match(/\b(20\d{2})\b/);
  const txYear = Number(String(txDateStr || todayStr()).slice(0, 4)) || new Date().getFullYear();
  const txMonth = Number(String(txDateStr || todayStr()).slice(5, 7)) || (new Date().getMonth() + 1);
  let targetYear = yearMatch ? Number(yearMatch[1]) : txYear;
  // Handle January payout for December of previous year
  if (!yearMatch && txMonth <= 2 && foundMonth >= 11) targetYear = txYear - 1;
  return `${targetYear}-${String(foundMonth).padStart(2, '0')}`;
}

function computeMonthlyPnlMetrics(monthStr = '') {
  const mStr = monthStr || todayStr().slice(0, 7);
  const be = typeof computeAccountsManagerAndBreakEvenMetrics === 'function'
    ? computeAccountsManagerAndBreakEvenMetrics(mStr)
    : {
        monthStr: mStr,
        cfg: { targetMonthlyExpenseEgp: 540000, targetMonthlyRawLogsM3: 120, targetMonthlyVeneerM3: 72, standardConversionYieldPct: 60 },
        grossMonthlyExpenses: 0,
        scrapAndFirewoodDeducted: 0,
        netMonthlyExpensesAfterScrap: 0,
        totalAcctOperatingExpenses: 0,
        unpostedMgmtSalariesForBreakEven: 0,
        unpostedLaborSalariesForBreakEven: 0,
        unpostedTotalPayrollForBreakEven: 0,
        operatedLogsM3: 0,
        operatedLogsCount: 0,
        actualProducedVeneerM3: 0,
        actualProducedSheets: 0,
        totalSoldVeneerM3: 0,
        totalSoldSheets: 0,
        totalSalesRevenueEgp: 0,
        logsBreakEvenPct: 0,
        veneerProdBreakEvenPct: 0,
        veneerSoldBreakEvenPct: 0
      };

  // Approved Sales Returns in monthStr (deducted from gross sales)
  const returnsInMonth = (state?.salesReturns || []).filter(r =>
    r && r.status === 'approved' && String(r.returnDate || r.date || r.approvedAt || '').slice(0, 7) === mStr
  );
  const salesReturnsEgp = +returnsInMonth.reduce((s, r) => s + Number(r.totalReturnAmount || 0), 0).toFixed(2);
  const grossSalesRevenueEgp = +Number(be.totalSalesRevenueEgp || 0).toFixed(2);
  const netSalesRevenueEgp = +Math.max(0, grossSalesRevenueEgp - salesReturnsEgp).toFixed(2);

  // Operated Raw Logs Cost (per shipment exact approved EGP/m3!)
  const shipments = typeof getLogicalLogShipmentsList === 'function' ? getLogicalLogShipmentsList() : [];
  const contToShp = new Map();
  for (const shp of shipments) {
    for (const c of (shp.containers || [])) {
      if (c && c.id) contToShp.set(c.id, shp);
      if (c && c.containerNumber) contToShp.set(`num:${c.containerNumber}`, shp);
    }
  }
  const processedLogsInMonth = (state?.logItems || []).filter(l =>
    l && l.status === 'processed' && String(l.processedAt || l.updatedAt || '').slice(0, 7) === mStr
  );
  const shipmentCogsMap = new Map();
  let totalOperatedLogsM3 = 0;
  let pricedOperatedLogsM3 = 0;
  let totalRawLogsCostEgp = 0;
  let unpricedLogsM3 = 0;
  for (const log of processedLogsInMonth) {
    const vol = Number(log.volumeM3 || 0);
    totalOperatedLogsM3 += vol;
    const shp = contToShp.get(log.containerId) || contToShp.get(`num:${log.containerNumber}`) || null;
    const shpKey = shp ? shp.shipmentKey : 'unknown';
    const shpLabel = shp ? shp.supplierName : (log.supplierName || 'رسالة غير محددة');
    const unitCost = shp ? Number(shp.rawPurchaseCostPerM3Egp || 0) : 0;
    const cost = +(vol * unitCost).toFixed(2);
    totalRawLogsCostEgp += cost;
    if (unitCost > 0 && vol > 0) pricedOperatedLogsM3 += vol;
    else if (vol > 0) unpricedLogsM3 += vol;

    if (!shipmentCogsMap.has(shpKey)) {
      shipmentCogsMap.set(shpKey, {
        shipmentKey: shpKey,
        label: shpLabel,
        logsCount: 0,
        volumeM3: 0,
        unitCostPerM3: unitCost,
        totalCostEgp: 0,
        isApproved: Boolean(shp && shp.isEntryCostApprovedEgp)
      });
    }
    const row = shipmentCogsMap.get(shpKey);
    row.logsCount++;
    row.volumeM3 = +(row.volumeM3 + vol).toFixed(4);
    row.totalCostEgp = +(row.totalCostEgp + cost).toFixed(2);
  }
  totalOperatedLogsM3 = +totalOperatedLogsM3.toFixed(4);
  totalRawLogsCostEgp = +totalRawLogsCostEgp.toFixed(2);
  unpricedLogsM3 = +unpricedLogsM3.toFixed(4);

  // Weighted average approved raw log cost per m3 (fallback to latest approved shipment if 0 operated logs)
  const latestApprovedShp = shipments.slice().reverse().find(s => s && s.isEntryCostApprovedEgp && Number(s.rawPurchaseCostPerM3Egp || 0) > 0);
  const avgRawLogCostPerM3 = pricedOperatedLogsM3 > 0
    ? +(totalRawLogsCostEgp / pricedOperatedLogsM3).toFixed(2)
    : Number(latestApprovedShp?.rawPurchaseCostPerM3Egp || 0);

  // Standard Factory Yield % (default 60% = 72m3 veneer / 120m3 logs)
  const standardYieldPct = Number(be.cfg?.standardConversionYieldPct || 60);
  const yieldRatio = standardYieldPct > 0 ? (standardYieldPct / 100) : 0.6;
  const soldM3 = Number(be.totalSoldVeneerM3 || 0);
  const producedM3 = Number(be.actualProducedVeneerM3 || 0);

  // Matching Principle (مبدأ المقابلة): COGS of Sold Veneer ONLY!
  // Unsold finished veneer + drying WIP remains as factory inventory asset (NOT expensed as a loss!)
  const rawWoodCostPerVeneerM3 = avgRawLogCostPerM3 > 0 ? +(avgRawLogCostPerM3 / yieldRatio).toFixed(2) : 0;
  const cogsSoldRawWoodEgp = soldM3 > 0 && rawWoodCostPerVeneerM3 > 0
    ? +(soldM3 * rawWoodCostPerVeneerM3).toFixed(2)
    : totalRawLogsCostEgp;
  const inventoryAndWipChangeEgp = +(totalRawLogsCostEgp - cogsSoldRawWoodEgp).toFixed(2);

  // Scrap Sales Revenue (4-category breakdown in monthStr)
  const scrapAn = typeof computeScrapSalesAnalytics === 'function'
    ? computeScrapSalesAnalytics(mStr, 'all')
    : null;
  const scrapRevenueEgp = scrapAn ? +Number(scrapAn.grandAmount || 0).toFixed(2) : +Number(be.scrapAndFirewoodDeducted || 0).toFixed(2);
  const scrapWeightTon = scrapAn ? +Number(scrapAn.grandTon || 0).toFixed(3) : 0;

  // Exclude Prior-Month Salaries/Payroll Paid in mStr (prevents November payroll paid Dec 3 from double-counting inside December!)
  const excludedPriorPeriodItems = [];
  const checkPriorPeriodOutflow = (sourceLabel, dateVal, amountVal, descText) => {
    const amt = Math.max(0, Number(amountVal || 0));
    if (amt <= 0) return;
    const targetMonth = _detectExplicitAccrualMonthFromText(descText, dateVal);
    if (targetMonth && targetMonth !== mStr) {
      excludedPriorPeriodItems.push({ source: sourceLabel, date: String(dateVal || '').slice(0, 10), targetMonth, amount: amt, desc: descText });
    }
  };
  (state?.accountsTreasuryTransactions || []).forEach(t => {
    if (t && t.direction === 'out' && t.analysisKey === 'expenses' && String(t.date || '').slice(0, 7) === mStr) {
      checkPriorPeriodOutflow('خزينة الحسابات', t.date, t.amount, t.description || '');
    }
  });
  (state?.adminCustodyTransactions || []).forEach(t => {
    if (t && t.direction === 'out' && !t.isCarryover && !t.isTreasuryTransfer && t.categoryKey !== 'return_to_company_treasury' && String(t.date || '').slice(0, 7) === mStr) {
      checkPriorPeriodOutflow('عهدة الإداري', t.date, t.amount, `${t.categoryLabel || ''} ${t.notes || ''} ${t.description || ''}`);
    }
  });
  const excludedPriorPeriodEgp = +excludedPriorPeriodItems.reduce((s, x) => s + x.amount, 0).toFixed(2);

  // For the current incomplete month (e.g. Dec 12), prorate unposted fixed monthly management salaries to elapsed days
  // (labor wages in timesheet are ALREADY cumulative up to today, whereas management salaries are a full 30-day figure!)
  const todayIso = todayStr();
  const isCurrentIncompleteMonth = mStr === todayIso.slice(0, 7);
  const yNum = Number(mStr.slice(0, 4)) || new Date().getFullYear();
  const moNum = Number(mStr.slice(5, 7)) || (new Date().getMonth() + 1);
  const daysInMonth = new Date(Date.UTC(yNum, moNum, 0)).getUTCDate() || 30;
  const elapsedDays = isCurrentIncompleteMonth ? Math.min(daysInMonth, Math.max(1, Number(todayIso.slice(8, 10)) || 1)) : daysInMonth;

  const unpostedMgmtFull = Number(be.unpostedMgmtSalariesForBreakEven || 0);
  const mgmtProrationSavingsEgp = (isCurrentIncompleteMonth && unpostedMgmtFull > 0 && elapsedDays < daysInMonth)
    ? +(unpostedMgmtFull * (1 - (elapsedDays / daysInMonth))).toFixed(2)
    : 0;

  // Direct Bank / Visa Operating Expenses in monthStr (excluding customs advances, partner transfers, internal transfers)
  const directBankExps = (state?.companyBankDirectTransactions || []).filter(t =>
    t && t.direction === 'out' &&
    String(t.date || '').slice(0, 7) === mStr &&
    !t.customsAgencyId &&
    t.targetType !== 'customs_agency' &&
    t.targetType !== 'partner_custody' &&
    t.targetType !== 'internal_transfer'
  );
  const directBankVisaExpEgp = +directBankExps.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // Clean Accrual Operating Expenses for mStr
  const rawGrossExpensesBeforeAdjust = +Number(be.grossMonthlyExpenses || 0).toFixed(2);
  const operatingAndPayrollExpEgp = +Math.max(0, rawGrossExpensesBeforeAdjust - excludedPriorPeriodEgp - mgmtProrationSavingsEgp).toFixed(2);
  const totalOperatingExpensesEgp = +(operatingAndPayrollExpEgp + directBankVisaExpEgp).toFixed(2);

  // Cash Collections in monthStr
  const collectionsInMonth = (state?.financialTransactions || []).filter(t =>
    t && String(t.date || '').slice(0, 7) === mStr &&
    Number(t.paidAmount || 0) > 0 &&
    t.type !== 'pallet_deposit_payment' && t.type !== 'pallet_deposit_refund'
  );
  const totalCashCollectionsEgp = +collectionsInMonth.reduce((s, t) => s + Number(t.paidAmount || 0), 0).toFixed(2);

  // Bottom Line Accrual P&L Calculations (Matched COGS!)
  const totalRevenuesEgp = +(netSalesRevenueEgp + scrapRevenueEgp).toFixed(2);
  const grossProfitBeforeOpexEgp = +(totalRevenuesEgp - cogsSoldRawWoodEgp).toFixed(2);
  const netProfitEgp = +(grossProfitBeforeOpexEgp - totalOperatingExpensesEgp).toFixed(2);
  const netProfitMarginPct = totalRevenuesEgp > 0 ? +((netProfitEgp / totalRevenuesEgp) * 100).toFixed(1) : 0;
  const totalAllCostsEgp = +(cogsSoldRawWoodEgp + totalOperatingExpensesEgp).toFixed(2);

  // Per-m3 Unit Economics (Accurate matching: Raw cost per m3 at 60% yield + Opex per m3 on effective volume!)
  const effectiveVolumeForOpexM3 = Math.max(soldM3, producedM3, +(totalOperatedLogsM3 * yieldRatio).toFixed(4));
  const avgSalePricePerM3 = soldM3 > 0 ? +(netSalesRevenueEgp / soldM3).toFixed(2) : 0;
  const avgRawCostPerProducedM3 = rawWoodCostPerVeneerM3;
  const avgOpexPerProducedM3 = effectiveVolumeForOpexM3 > 0
    ? +(Math.max(0, totalOperatingExpensesEgp - scrapRevenueEgp) / effectiveVolumeForOpexM3).toFixed(2)
    : 0;
  const fullCostPerProducedM3 = +(avgRawCostPerProducedM3 + avgOpexPerProducedM3).toFixed(2);
  const estMarginPerM3 = avgSalePricePerM3 > 0 && fullCostPerProducedM3 > 0 ? +(avgSalePricePerM3 - fullCostPerProducedM3).toFixed(2) : 0;
  const actualYieldPct = totalOperatedLogsM3 > 0 && producedM3 > 0 ? +((producedM3 / totalOperatedLogsM3) * 100).toFixed(1) : 0;

  return {
    monthStr: mStr,
    isCurrentIncompleteMonth,
    elapsedDays,
    daysInMonth,
    standardYieldPct,
    be,
    grossSalesRevenueEgp,
    salesReturnsEgp,
    returnsCount: returnsInMonth.length,
    netSalesRevenueEgp,
    scrapRevenueEgp,
    scrapWeightTon,
    scrapByCategory: scrapAn ? scrapAn.byCategory : [],
    totalRevenuesEgp,
    processedLogsCount: processedLogsInMonth.length,
    totalOperatedLogsM3,
    totalRawLogsCostEgp,
    avgRawLogCostPerM3,
    rawWoodCostPerVeneerM3,
    cogsSoldRawWoodEgp,
    inventoryAndWipChangeEgp,
    unpricedLogsM3,
    shipmentCogsRows: Array.from(shipmentCogsMap.values()),
    rawGrossExpensesBeforeAdjust,
    excludedPriorPeriodItems,
    excludedPriorPeriodEgp,
    mgmtProrationSavingsEgp,
    operatingAndPayrollExpEgp,
    directBankVisaExpEgp,
    directBankVisaCount: directBankExps.length,
    totalOperatingExpensesEgp,
    totalAllCostsEgp,
    grossProfitBeforeOpexEgp,
    netProfitEgp,
    netProfitMarginPct,
    totalCashCollectionsEgp,
    soldM3,
    soldSheets: Number(be.totalSoldSheets || 0),
    producedM3,
    producedSheets: Number(be.actualProducedSheets || 0),
    avgSalePricePerM3,
    avgRawCostPerProducedM3,
    avgOpexPerProducedM3,
    fullCostPerProducedM3,
    estMarginPerM3,
    actualYieldPct
  };
}

function buildMonthlyPnlReportBodyHtml(m, prevM) {
  const netColor = m.netProfitEgp >= 0 ? '#047857' : '#dc2626';
  const netLabel = m.netProfitEgp >= 0 ? 'صافي ربح تشغيلي للشهر' : 'صافي خسارة / عجز للشهر';
  const diffNet = +(m.netProfitEgp - prevM.netProfitEgp).toFixed(2);
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:10px;">
      <div style="border:2px solid #0284c7;border-radius:8px;padding:8px;background:#f0f9ff;">
        <div style="font-size:10px;font-weight:800;color:#0369a1;">📈 إجمالي الإيرادات (مبيعات + هوالك)</div>
        <div style="font-size:14px;font-weight:900;color:#0369a1;">${fmtMoney(m.totalRevenuesEgp)}</div>
        <div style="font-size:9.5px;color:#334155;">مبيعات صافية (${fmtNum(m.soldM3, 2)} م³): ${fmtMoney(m.netSalesRevenueEgp)} | هوالك: ${fmtMoney(m.scrapRevenueEgp)}</div>
      </div>
      <div style="border:2px solid #b45309;border-radius:8px;padding:8px;background:#fffbeb;">
        <div style="font-size:10px;font-weight:800;color:#92400e;">🌲 تكلفة خام البضاعة المباعة (${fmtNum(m.soldM3, 2)} م³)</div>
        <div style="font-size:14px;font-weight:900;color:#b45309;">${fmtMoney(m.cogsSoldRawWoodEgp)}</div>
        <div style="font-size:9.5px;color:#334155;">إجمالي جذوع مشغّلة: ${fmtMoney(m.totalRawLogsCostEgp)} (${m.inventoryAndWipChangeEgp >= 0 ? 'مخزون وتحت تشغيل +' : 'مسحوب من المخزون '}${fmtMoney(Math.abs(m.inventoryAndWipChangeEgp))})</div>
      </div>
      <div style="border:2px solid #7c3aed;border-radius:8px;padding:8px;background:#f5f3ff;">
        <div style="font-size:10px;font-weight:800;color:#5b21b6;">🧾 صافي مصروفات التشغيل والمرتبات والبنك</div>
        <div style="font-size:14px;font-weight:900;color:#6d28d9;">${fmtMoney(m.totalOperatingExpensesEgp)}</div>
        <div style="font-size:9.5px;color:#334155;">${m.isCurrentIncompleteMonth ? `عن ${m.elapsedDays} يوم من ${m.daysInMonth}` : 'عن الشهر بالكامل'} | فيزا/بنك: ${fmtMoney(m.directBankVisaExpEgp)}</div>
      </div>
      <div style="border:2px solid ${netColor};border-radius:8px;padding:8px;background:${m.netProfitEgp >= 0 ? '#f0fdf4' : '#fef2f2'};">
        <div style="font-size:10px;font-weight:800;color:${netColor};">💵 ${netLabel}</div>
        <div style="font-size:15px;font-weight:900;color:${netColor};">${fmtMoney(m.netProfitEgp)}</div>
        <div style="font-size:9.5px;color:#334155;">هامش الصافي: <strong>${m.netProfitMarginPct}%</strong> | تحصيلات الشهر: ${fmtMoney(m.totalCashCollectionsEgp)}</div>
      </div>
    </div>

    ${m.excludedPriorPeriodEgp > 0 ? `
      <div style="background:#ecfeff;border:1.5px solid #0891b2;border-radius:8px;padding:6px 10px;margin-bottom:7px;font-size:10.5px;font-weight:800;color:#155e75;">
        ✅ <strong>تنقية محاسبية تلقائية (منع ازدواجية المرتبات):</strong> تم استبعاد <strong>${fmtMoney(m.excludedPriorPeriodEgp)}</strong> مصروفات/مرتبات صُرفت نقداً في ${m.monthStr} لكنها تخص شهراً سابقاً (${m.excludedPriorPeriodItems.map(x => `${x.desc.slice(0, 38)}: ${fmtMoney(x.amount)}`).join(' | ')}).
      </div>
    ` : ''}

    ${m.inventoryAndWipChangeEgp > 100 ? `
      <div style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:8px;padding:6px 10px;margin-bottom:7px;font-size:10.5px;font-weight:800;color:#166534;">
        📦 <strong>مبدأ المقابلة المحاسبي:</strong> تم تشغيل <strong>${fmtNum(m.totalOperatedLogsM3, 2)} م³</strong> جذوع بتكلفة <strong>${fmtMoney(m.totalRawLogsCostEgp)}</strong>، قوبلت منها <strong>${fmtMoney(m.cogsSoldRawWoodEgp)}</strong> فقط مقابل الكمية المباعة (<strong>${fmtNum(m.soldM3, 2)} م³</strong> قشرة على تصافي ${m.standardYieldPct}%)، والباقي <strong>${fmtMoney(m.inventoryAndWipChangeEgp)}</strong> يُعد أصل مخزون قشرة وتحت التشغيل بالمصنع ولا يُخصم كخسارة.
      </div>
    ` : ''}

    ${m.unpricedLogsM3 > 0 ? `
      <div style="background:#fef3c7;border:1.5px solid #d97706;border-radius:8px;padding:6px 10px;margin-bottom:7px;font-size:10.5px;font-weight:800;color:#92400e;">
        ⚠️ تنبيه دقة محاسبية: يوجد <strong>${fmtNum(m.unpricedLogsM3, 3)} م³</strong> جذوع مشغّلة هذا الشهر من رسالة لم تُعتمد تكلفتها بالجنيه بعد — فور اعتماد تكلفة الرسالة ستُحدّث قائمة الدخل لحظياً.
      </div>
    ` : ''}

    <h3 style="margin:8px 0 4px 0;">1️⃣ قائمة الدخل المقارنة (بمبدأ المقابلة والاستحقاق) — شهر ${m.monthStr} مقابل الشهر السابق (${prevM.monthStr}):</h3>
    <table class="pdf-report-table">
      <thead>
        <tr>
          <th style="width:44%;">البند المحاسبي</th>
          <th>شهر ${m.monthStr} ${m.isCurrentIncompleteMonth ? `(حتى يوم ${m.elapsedDays})` : '(كامل)'}</th>
          <th>شهر ${prevM.monthStr} (السابق)</th>
          <th>الفرق</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align:right;">إجمالي مبيعات القشرة التامة (${fmtNum(m.soldSheets, 0)} فرخ / ${fmtNum(m.soldM3, 2)} م³)</td>
          <td style="color:#0369a1;"><strong>${fmtMoney(m.grossSalesRevenueEgp)}</strong></td>
          <td>${fmtMoney(prevM.grossSalesRevenueEgp)}</td>
          <td>${fmtMoney(+(m.grossSalesRevenueEgp - prevM.grossSalesRevenueEgp).toFixed(2))}</td>
        </tr>
        <tr>
          <td style="text-align:right;">(−) مرتجعات المبيعات المعتمدة (${m.returnsCount})</td>
          <td style="color:#dc2626;">− ${fmtMoney(m.salesReturnsEgp)}</td>
          <td>− ${fmtMoney(prevM.salesReturnsEgp)}</td>
          <td>${fmtMoney(+(m.salesReturnsEgp - prevM.salesReturnsEgp).toFixed(2))}</td>
        </tr>
        <tr style="background:#f0f9ff;font-weight:900;">
          <td style="text-align:right;">صافي إيرادات المبيعات</td>
          <td style="color:#0369a1;">${fmtMoney(m.netSalesRevenueEgp)}</td>
          <td>${fmtMoney(prevM.netSalesRevenueEgp)}</td>
          <td>${fmtMoney(+(m.netSalesRevenueEgp - prevM.netSalesRevenueEgp).toFixed(2))}</td>
        </tr>
        <tr>
          <td style="text-align:right;">(+) إيراد مبيعات الهوالك الـ 4 أصناف (${fmtNum(m.scrapWeightTon, 3)} طن)</td>
          <td style="color:#047857;">+ ${fmtMoney(m.scrapRevenueEgp)}</td>
          <td>+ ${fmtMoney(prevM.scrapRevenueEgp)}</td>
          <td>${fmtMoney(+(m.scrapRevenueEgp - prevM.scrapRevenueEgp).toFixed(2))}</td>
        </tr>
        <tr style="background:#e0f2fe;font-weight:900;">
          <td style="text-align:right;">إجمالي الإيرادات الشهرية</td>
          <td>${fmtMoney(m.totalRevenuesEgp)}</td>
          <td>${fmtMoney(prevM.totalRevenuesEgp)}</td>
          <td>${fmtMoney(+(m.totalRevenuesEgp - prevM.totalRevenuesEgp).toFixed(2))}</td>
        </tr>
        <tr>
          <td style="text-align:right;">(−) تكلفة خام البضاعة المباعة فقط (${fmtNum(m.soldM3, 2)} م³ على تصافي ${m.standardYieldPct}%)</td>
          <td style="color:#b45309;">− ${fmtMoney(m.cogsSoldRawWoodEgp)}</td>
          <td>− ${fmtMoney(prevM.cogsSoldRawWoodEgp)}</td>
          <td>${fmtMoney(+(m.cogsSoldRawWoodEgp - prevM.cogsSoldRawWoodEgp).toFixed(2))}</td>
        </tr>
        <tr style="background:#fef9c3;font-weight:900;">
          <td style="text-align:right;">مجمل الربح التجاري (قبل المصروفات والمرتبات)</td>
          <td>${fmtMoney(m.grossProfitBeforeOpexEgp)}</td>
          <td>${fmtMoney(prevM.grossProfitBeforeOpexEgp)}</td>
          <td>${fmtMoney(+(m.grossProfitBeforeOpexEgp - prevM.grossProfitBeforeOpexEgp).toFixed(2))}</td>
        </tr>
        <tr>
          <td style="text-align:right;">(−) صافي مصروفات التشغيل والمرتبات والعمالة والإداري (المنسوبة للشهر)</td>
          <td style="color:#7c3aed;">− ${fmtMoney(m.operatingAndPayrollExpEgp)}</td>
          <td>− ${fmtMoney(prevM.operatingAndPayrollExpEgp)}</td>
          <td>${fmtMoney(+(m.operatingAndPayrollExpEgp - prevM.operatingAndPayrollExpEgp).toFixed(2))}</td>
        </tr>
        <tr>
          <td style="text-align:right;">(−) مصروفات البنك المباشرة والفيزا (${m.directBankVisaCount} حركة)</td>
          <td style="color:#7c3aed;">− ${fmtMoney(m.directBankVisaExpEgp)}</td>
          <td>− ${fmtMoney(prevM.directBankVisaExpEgp)}</td>
          <td>${fmtMoney(+(m.directBankVisaExpEgp - prevM.directBankVisaExpEgp).toFixed(2))}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr style="background:${m.netProfitEgp >= 0 ? '#dcfce7' : '#fee2e2'};font-weight:900;font-size:11.5px;">
          <td style="text-align:right;color:${netColor};">🏆 ${netLabel} (هامش ${m.netProfitMarginPct}%)</td>
          <td style="color:${netColor};">${fmtMoney(m.netProfitEgp)}</td>
          <td>${fmtMoney(prevM.netProfitEgp)}</td>
          <td style="color:${diffNet >= 0 ? '#047857' : '#dc2626'};">${diffNet >= 0 ? '+' : ''}${fmtMoney(diffNet)}</td>
        </tr>
      </tfoot>
    </table>

    <h3 style="margin:10px 0 4px 0;">2️⃣ اقتصاديات المتر المكعب قشرة (لكل 1 م³ قشرة تامة):</h3>
    <table class="pdf-report-table">
      <thead>
        <tr>
          <th>متوسط سعر بيع 1 م³ قشرة</th>
          <th>تكلفة الخام في 1 م³ (تصافي ${m.standardYieldPct}%)</th>
          <th>صافي مصاريف التشغيل / 1 م³</th>
          <th>التكلفة الكلية لـ 1 م³ قشرة</th>
          <th>صافي ربح 1 م³ قشرة</th>
          <th>نسبة التصافي المسجّلة بالمخزن</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="color:#0369a1;"><strong>${fmtMoney(m.avgSalePricePerM3)}</strong></td>
          <td style="color:#b45309;">${fmtMoney(m.avgRawCostPerProducedM3)}</td>
          <td style="color:#7c3aed;">${fmtMoney(m.avgOpexPerProducedM3)}</td>
          <td><strong>${fmtMoney(m.fullCostPerProducedM3)}</strong></td>
          <td style="color:${m.estMarginPerM3 >= 0 ? '#047857' : '#dc2626'};"><strong>${fmtMoney(m.estMarginPerM3)}</strong></td>
          <td><strong>${m.actualYieldPct}%</strong>${m.isCurrentIncompleteMonth && m.actualYieldPct < 55 ? '<br/><small style="color:#64748b;">(جزء بالتجفيف)</small>' : ''}</td>
        </tr>
      </tbody>
    </table>

    ${m.shipmentCogsRows.length > 0 ? `
      <h3 style="margin:10px 0 4px 0;">3️⃣ تفصيل الجذوع المشغّلة حسب كل رسالة خلال شهر ${m.monthStr}:</h3>
      <table class="pdf-report-table">
        <thead><tr><th>الرسالة</th><th>عدد الجذوع</th><th>التكعيب المشغّل (م³)</th><th>سعر 1 م³ المعتمد</th><th>إجمالي تكلفة الجذوع المشغّلة</th><th>الحالة</th></tr></thead>
        <tbody>
          ${m.shipmentCogsRows.map(r => `
            <tr>
              <td style="text-align:right;"><strong>${r.label}</strong></td>
              <td>${r.logsCount}</td>
              <td><strong>${fmtNum(r.volumeM3, 3)} م³</strong></td>
              <td>${r.unitCostPerM3 > 0 ? fmtMoney(r.unitCostPerM3) : '0 ج.م'}</td>
              <td><strong>${fmtMoney(r.totalCostEgp)}</strong></td>
              <td>${r.isApproved ? '✅ معتمد' : '⏳ بانتظار الاعتماد'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    ` : ''}
  `;
}

function openMonthlyPnlStatementModal(monthOverride = '') {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) {
    alert('⛔ قائمة الدخل والأرباح والخسائر الشهرية (P&L) خاصة وسرية للشركاء ومدير الحسابات فقط.');
    return;
  }
  const months = _execCollectAvailableMonths();
  _pnlSelectedMonth = monthOverride || _pnlSelectedMonth || months[0] || todayStr().slice(0, 7);
  const prevMonth = _execShiftMonthStr(_pnlSelectedMonth, -1);
  const m = computeMonthlyPnlMetrics(_pnlSelectedMonth);
  const prevM = computeMonthlyPnlMetrics(prevMonth);

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1050px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #047857;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#047857;font-size:1.12rem;">
              📊💵 قائمة الدخل وصافي الربح الشهري الحقيقي (P&L Statement)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              تجميع لحظي موحّد للمبيعات + الهوالك − تكلفة الجذوع المشغّلة − مصروفات التشغيل والمرتبات والبنك (للشركاء ومدير الحسابات فقط)
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <select class="form-control" style="width:auto;font-weight:900;border-color:#047857;padding:5px 10px;" onchange="openMonthlyPnlStatementModal(this.value)">
              ${months.map(mo => `<option value="${mo}" ${mo === _pnlSelectedMonth ? 'selected' : ''}>شهر ${mo}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-primary" onclick="printMonthlyPnlReportPdf('${_pnlSelectedMonth}')">🖨️ طباعة PDF</button>
            <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:800;" onclick="sendReportViaWhatsAppImage(() => printMonthlyPnlReportPdf('${_pnlSelectedMonth}'))">🖼️ واتساب صورة</button>
            <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:800;" onclick="sendReportViaWhatsApp(() => printMonthlyPnlReportPdf('${_pnlSelectedMonth}'))">📄 واتساب PDF</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>
        <div style="font-size:0.86rem;">
          ${buildMonthlyPnlReportBodyHtml(m, prevM)}
        </div>
      </div>
    </div>
  `;
}

function printMonthlyPnlReportPdf(monthStr = '') {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) return;
  const targetM = monthStr || _pnlSelectedMonth || todayStr().slice(0, 7);
  const m = computeMonthlyPnlMetrics(targetM);
  const prevM = computeMonthlyPnlMetrics(_execShiftMonthStr(targetM, -1));
  if (typeof triggerOfficialReportPdf === 'function') {
    triggerOfficialReportPdf(
      `📊 قائمة الدخل وصافي الربح الشهري الحقيقي — شهر ${targetM}`,
      `إجمالي الإيرادات: ${fmtMoney(m.totalRevenuesEgp)} | تكلفة خام المباع: ${fmtMoney(m.cogsSoldRawWoodEgp)} | صافي المصروفات: ${fmtMoney(m.totalOperatingExpensesEgp)} | الصافي: ${fmtMoney(m.netProfitEgp)}`,
      buildMonthlyPnlReportBodyHtml(m, prevM),
      false
    );
  }
}

// ============================================================================
// 2) GLOBAL SMART SEARCH + INSTANT UNSOLD FINISHED VENEER STOCK & PIECE PRICE
// ============================================================================
function _normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/مم/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function queryUnsoldFinishedVeneerStock(rawQuery = '', includeZero = false) {
  const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  const inStockPallets = (state?.pallets || []).filter(p => p && p.status === 'in_stock' && Number(p.sheetsCount || 0) > 0);
  const qNorm = _normalizeSearchText(rawQuery);
  const tokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];

  const catalogMmSet = new Set(thks.filter(Boolean).map(t => String(t.mm)));
  const results = [];
  for (const t of thks) {
    if (!t) continue;
    const dirAr = t.direction === 'sada' ? 'سدا' : 'قص';
    for (const g of grades) {
      if (!g) continue;
      const availSheets = typeof getAvailableSheetsInCell === 'function'
        ? Number(getAvailableSheetsInCell(t.id, t.mm, t.direction, g.id) || 0)
        : 0;
      if (!includeZero && availSheets <= 0) continue;

      const cellPallets = inStockPallets.filter(p =>
        (typeof matchPalletToThicknessRow === 'function' ? matchPalletToThicknessRow(p, t) : (Number(p.thicknessMm) === Number(t.mm) && p.direction === t.direction)) &&
        (typeof matchPalletToGrade === 'function' ? matchPalletToGrade(p, g.id) : (p.gradeId === g.id))
      );
      const volM3 = +cellPallets.reduce((s, p) => s + Number(p.volumeM3 || 0), 0).toFixed(4);
      const unitSheetPrice = typeof getCellUnitPrice === 'function'
        ? Number(getCellUnitPrice(t.id, g.id, t.mm, t.direction) || 0)
        : 0;
      const totalVal = +(availSheets * unitSheetPrice).toFixed(2);

      const gCode = String(g.code || g.name || '');
      const gName = String(g.name || g.code || '');
      const gCodeNorm = _normalizeSearchText(gCode);
      const gCodeCompact = gCodeNorm.replace(/[\s\-_]/g, '');
      const haystack = _normalizeSearchText(`${t.mm} ${t.mm}مم ${dirAr} ${t.direction || ''} ${gCode} ${gName} قشره تام مخزن`);

      const matched = tokens.length === 0 || tokens.every(tok => {
        // Exact numeric thickness check when catalog has exact thickness (e.g. "1" -> 1mm ONLY, not 1.3/1.5),
        // fallback to prefix match only if no exact thickness exists (e.g. "2" -> 2.1mm).
        if (/^\d+(\.\d+)?$/.test(tok)) {
          if (catalogMmSet.has(tok)) return String(t.mm) === tok;
          return String(t.mm) === tok || String(t.mm).startsWith(tok + '.');
        }
        // Smart exact grade-code matching so searching "C" or "B" or "R" doesn't false-match "ABC+" or "C+/PS/K-B"
        const tokCompact = tok.replace(/[\s\-_]/g, '');
        if (tok === 'c' || tok === 'b' || tok === 'r') {
          const wordRe = new RegExp(`(^|\\s)${tok}($|\\s)`);
          return gCodeNorm === tok || gCodeCompact === tok || wordRe.test(gCodeNorm);
        }
        if (tok === 'c+' || tok === 'c+/ps/k-b') {
          return gCodeNorm.startsWith('c+') || gCodeCompact.includes('c+');
        }
        if (tokCompact === 'pc') {
          return gCodeCompact === 'pc' || gCodeCompact.includes('pc');
        }
        if (tok === 'abc+' || tok === 'abc') {
          return gCodeNorm.includes('abc');
        }
        return haystack.includes(tok);
      });

      if (matched) {
        results.push({
          thkId: t.id,
          mm: t.mm,
          direction: t.direction,
          dirAr,
          gradeId: g.id,
          gradeCode: gCode,
          gradeName: gName,
          sheets: availSheets,
          volumeM3: volM3 > 0 ? volM3 : +((Number(t.mm || 0) / 1000) * 3.125 * availSheets).toFixed(4),
          palletsCount: cellPallets.length,
          unitSheetPrice,
          totalVal
        });
      }
    }
  }
  return results;
}

function executeGlobalSmartSearch(rawQuery = '') {
  const q = String(rawQuery || '').trim();
  const qNorm = _normalizeSearchText(q);
  const tokens = qNorm ? qNorm.split(' ').filter(Boolean) : [];
  const matchesText = (txt) => {
    if (tokens.length === 0) return false;
    const h = _normalizeSearchText(txt);
    return tokens.every(tok => h.includes(tok));
  };

  // 1) Unsold Finished Veneer Stock (ALWAYS prioritized — works even with empty query when opened to show quick stock summary, or filtered live!)
  const stockRows = queryUnsoldFinishedVeneerStock(q, _globalSearchIncludeZeroStock);

  if (!qNorm) {
    return { q, stockRows, clients: [], orders: [], logs: [], containers: [], financial: [] };
  }

  const showFin = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();

  // 2) Clients / Partners (including city, contactPerson, and merged aliases)
  const clients = (state?.partners || []).filter(p => p && matchesText(`${p.code || ''} ${p.name || ''} ${p.phone || ''} ${p.city || ''} ${p.contactPerson || ''} ${Array.isArray(p.aliases) ? p.aliases.join(' ') : ''}`)).slice(0, 15).map(pt => {
    const cm = typeof computeClientMetrics === 'function' ? computeClientMetrics(pt) : { netDebt: 0, netPalletsAtClient: 0 };
    return { ...pt, netDebt: Number(cm.netDebt || 0), netPallets: Number(cm.netPalletsAtClient || 0) };
  });

  // 3) Production Orders & Quotes
  const orders = (state?.productionOrders || []).filter(o => {
    if (!o) return false;
    const itemsStr = (o.items || []).map(it => `${it.thicknessMm} ${it.gradeCode || it.gradeName || ''}`).join(' ');
    return matchesText(`${o.orderNumber || ''} ${o.clientName || ''} ${o.clientCode || ''} ${o.date || ''} ${o.carDispatchVoucher?.internalVoucherNo || ''} ${o.carDispatchVoucher?.carPlateNumber || ''} ${itemsStr}`);
  }).slice(0, 15).map(o => ({ ...o, _m: _execGetOrderSheetsAndAmount(o) }));

  // 4) Log Items (by serial) & Containers (by container number / seal / ACID / supplier)
  const containers = (state?.logContainers || []).filter(c =>
    c && matchesText(`${c.containerNumber || ''} ${c.sealNumber || ''} ${c.acidCode || ''} ${c.supplierName || ''} ${c.arrivalDate || ''}`)
  ).slice(0, 12);

  const logs = (state?.logItems || []).filter(l =>
    l && matchesText(`${l.serialNumber || ''} ${l.containerNumber || ''} ${l.supplierName || ''} ${l.processedAt || ''}`)
  ).slice(0, 20);

  // 5) Financial Records (Checks, Treasury, Admin Custody, Partner Custody, Bank Direct — only for financial users)
  const financial = [];
  if (showFin) {
    const pushFin = (src, date, amount, ref, desc) => {
      if (financial.length >= 25) return;
      financial.push({ src, date: String(date || '').slice(0, 10), amount: Number(amount || 0), ref: ref || '—', desc: desc || '—' });
    };
    (state?.financialTransactions || []).forEach(t => {
      if (t && matchesText(`${t.voucherNo || ''} ${t.checkNumber || ''} ${t.partnerName || ''} ${t.description || ''} ${t.paymentMethod || ''} ${t.paidAmount || ''} ${t.totalAmount || ''} ${t.date || ''}`)) {
        pushFin('💳 سجل عملاء', t.date, t.paidAmount || t.totalAmount, t.checkNumber || t.voucherNo, `${t.partnerName || ''} — ${t.description || t.typeLabel || ''}`);
      }
    });
    if (typeof canAccessAccountsManagerConfidentialWindow === 'function' && canAccessAccountsManagerConfidentialWindow(currentUser)) {
      (state?.accountsTreasuryTransactions || []).forEach(t => {
        if (t && matchesText(`${t.voucherNo || ''} ${t.description || ''} ${t.analysisLabel || ''} ${t.amount || ''} ${t.date || ''}`)) {
          pushFin('💰 خزينة الحسابات', t.date, t.amount, t.voucherNo, `${t.direction === 'in' ? 'وارد' : 'منصرف'}: ${t.description || ''}`);
        }
      });
      (state?.partnerCustodyTransactions || []).forEach(t => {
        if (t && matchesText(`${t.voucherNo || ''} ${t.partnerName || ''} ${t.description || ''} ${t.amount || ''} ${t.date || ''}`)) {
          pushFin(`👑 عهدة ${t.partnerName || 'شريك'}`, t.date, t.amount, t.voucherNo, t.description);
        }
      });
      (state?.companyBankDirectTransactions || []).forEach(t => {
        if (t && matchesText(`${t.referenceNo || ''} ${t.bankName || ''} ${t.targetName || ''} ${t.description || ''} ${t.amount || ''} ${t.date || ''}`)) {
          pushFin(`🏦 ${t.bankName || 'بنك'}`, t.date, t.amount, t.referenceNo, `${t.targetName || ''} — ${t.description || ''}`);
        }
      });
    }
    if (typeof canAccessAdminCustodyWindow === 'function' && canAccessAdminCustodyWindow(currentUser)) {
      (state?.adminCustodyTransactions || []).forEach(t => {
        if (t && matchesText(`${t.categoryLabel || ''} ${t.notes || ''} ${t.description || ''} ${t.amount || ''} ${t.date || ''} ${t.scrapCategoryLabel || ''}`)) {
          pushFin('💼 عهدة الإداري', t.date, t.amount, t.checkNumber || '—', `${t.categoryLabel || ''} — ${t.notes || t.description || ''}`);
        }
      });
    }
  }

  return { q, stockRows, clients, orders, logs, containers, financial };
}

function renderGlobalSmartSearchResultsHtml(q) {
  const res = executeGlobalSmartSearch(q);
  const showVeneerPrices = typeof canSeeVeneerSalePrices === 'function' ? canSeeVeneerSalePrices(currentUser) : canSeeFinancialPrices();
  const showFullFin = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();

  const totSheets = res.stockRows.reduce((s, r) => s + r.sheets, 0);
  const totVol = +res.stockRows.reduce((s, r) => s + r.volumeM3, 0).toFixed(4);
  const totVal = +res.stockRows.reduce((s, r) => s + r.totalVal, 0).toFixed(2);
  const totPallets = res.stockRows.reduce((s, r) => s + r.palletsCount, 0);

  return `
    <!-- 1) INSTANT UNSOLD FINISHED VENEER STOCK & PIECE PRICE -->
    <div style="background:rgba(16,185,129,0.06);border:2px solid #059669;border-radius:12px;padding:10px 12px;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
        <div style="font-weight:900;color:#047857;font-size:0.95rem;">
          🪵 رصيد المنتج التام غير المباع (مخزن القشرة التامة) + سعر القطعة ${res.q ? `— نتائج «${res.q}»` : '(كل الأرصدة المتاحة حالياً)'}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${showVeneerPrices ? `
            <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-weight:900;padding:5px 12px;border:none;box-shadow:0 2px 6px rgba(21,128,61,0.28);" onclick="openQuickClientPriceShareModal(_globalSearchQuery)" title="تجهيز وإرسال جدول الأسعار فقط (بدون كميات المخزن) للعميل عبر واتساب أو PDF مع إمكانية الخصم">
              📤 إرسال أسعار للعميل
            </button>
          ` : ''}
          <label style="font-size:0.76rem;font-weight:800;display:flex;align-items:center;gap:4px;cursor:pointer;margin:0;">
            <input type="checkbox" ${_globalSearchIncludeZeroStock ? 'checked' : ''} onchange="_globalSearchIncludeZeroStock=this.checked;updateGlobalSmartSearchLive();" />
            <span>إظهار الخلايا الصفرية</span>
          </label>
          <span class="badge" style="background:#059669;color:#fff;">${res.stockRows.length} صنف | ${fmtNum(totSheets, 0)} قطعة | ${fmtNum(totVol, 3)} م³</span>
        </div>
      </div>

      ${res.stockRows.length > 0 ? `
        <div class="table-responsive">
          <table style="font-size:0.84rem;" data-no-auto-total="1">
            <thead>
              <tr>
                <th>التخانة والاتجاه</th>
                <th>الجودة</th>
                <th>الكمية المتاحة (غير مباعة)</th>
                <th>الحجم (م³)</th>
                <th>البالتات</th>
                ${showVeneerPrices ? '<th>سعر القطعة (ج.م)</th>' : ''}
                ${showFullFin ? '<th>إجمالي القيمة</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${res.stockRows.map(r => `
                <tr>
                  <td><strong>${r.mm} مم (${r.dirAr})</strong></td>
                  <td><span class="badge badge-info" style="font-weight:900;">${r.gradeCode}</span></td>
                  <td style="font-weight:900;font-size:0.95rem;color:${r.sheets > 0 ? '#047857' : '#94a3b8'};">${fmtNum(r.sheets, 0)} قطعة</td>
                  <td><strong>${fmtNum(r.volumeM3, 3)} م³</strong></td>
                  <td>${r.palletsCount}</td>
                  ${showVeneerPrices ? `<td style="font-weight:900;color:#0369a1;font-size:0.92rem;">${r.unitSheetPrice > 0 ? fmtMoney(r.unitSheetPrice) : 'غير مسعّر'}</td>` : ''}
                  ${showFullFin ? `<td><strong>${fmtMoney(r.totalVal)}</strong></td>` : ''}
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr style="background:rgba(5,150,105,0.14);font-weight:900;">
                <td colspan="2">الإجمالي (${res.stockRows.length} صنف)</td>
                <td style="color:#047857;">${fmtNum(totSheets, 0)} قطعة</td>
                <td>${fmtNum(totVol, 3)} م³</td>
                <td>${totPallets}</td>
                ${showVeneerPrices ? '<td>—</td>' : ''}
                ${showFullFin ? `<td style="color:#047857;">${fmtMoney(totVal)}</td>` : ''}
              </tr>
            </tfoot>
          </table>
        </div>
      ` : `<div style="text-align:center;padding:10px;color:var(--text-muted);font-weight:800;">لا يوجد رصيد منتج تام غير مباع مطابق لـ «${res.q}» حالياً.</div>`}
    </div>

    ${res.q ? `
      ${res.clients.length > 0 ? `
        <div class="card" style="padding:10px 12px;margin-bottom:10px;">
          <div style="font-weight:900;color:#0369a1;margin-bottom:6px;">👤 العملاء والموردين (${res.clients.length}):</div>
          <div class="table-responsive">
            <table style="font-size:0.82rem;" data-no-auto-total="1">
              <thead><tr><th>الكود</th><th>الاسم</th><th>التليفون</th>${showFullFin ? '<th>صافي المديونية</th>' : ''}<th>بالتات طرفه</th><th>إجراء</th></tr></thead>
              <tbody>
                ${res.clients.map(c => `
                  <tr>
                    <td><strong>${c.code || 'CL'}</strong></td>
                    <td><strong>${c.name}</strong></td>
                    <td dir="ltr">${c.phone || '—'}</td>
                    ${showFullFin ? `<td style="font-weight:900;color:${c.netDebt > 0 ? '#dc2626' : '#047857'};">${c.netDebt > 0 ? 'عليه ' + fmtMoney(c.netDebt) : c.netDebt < 0 ? 'له ' + fmtMoney(Math.abs(c.netDebt)) : 'خالص (0)'}</td>` : ''}
                    <td><strong>${c.netPallets}</strong></td>
                    <td>${showFullFin && typeof printClientFullStatement === 'function' ? `<button class="btn btn-sm btn-outline" onclick="closeModal();printClientFullStatement('${c.id}')">📄 كشف حساب</button>` : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${res.orders.length > 0 ? `
        <div class="card" style="padding:10px 12px;margin-bottom:10px;">
          <div style="font-weight:900;color:#b45309;margin-bottom:6px;">📋 الطلبيات وأذون الصرف (${res.orders.length}):</div>
          <div class="table-responsive">
            <table style="font-size:0.82rem;" data-no-auto-total="1">
              <thead><tr><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th>${showFullFin ? '<th>الإجمالي</th>' : ''}<th>إذن داخلي</th><th>المرحلة</th></tr></thead>
              <tbody>
                ${res.orders.map(o => `
                  <tr>
                    <td><strong>${o.orderNumber}</strong></td>
                    <td>${String(o.date || '').slice(0, 10)}</td>
                    <td><strong>${o.clientName || '—'}</strong></td>
                    <td><strong>${fmtNum(o._m.sheets, 0)}</strong></td>
                    ${showFullFin ? `<td><strong>${fmtMoney(o._m.amount)}</strong></td>` : ''}
                    <td>${o.carDispatchVoucher?.internalVoucherNo || '—'}</td>
                    <td>${_execOrderStageAr(o.stage || o.status)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${(res.logs.length > 0 || res.containers.length > 0) ? `
        <div class="card" style="padding:10px 12px;margin-bottom:10px;">
          <div style="font-weight:900;color:#3f6212;margin-bottom:6px;">🌲 الجذوع بالسيريال (${res.logs.length}) والحاويات (${res.containers.length}):</div>
          ${res.containers.length > 0 ? `
            <div style="margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap;">
              ${res.containers.map(c => `<span class="badge badge-info" style="padding:4px 8px;">🚢 ${c.containerNumber} — ${c.supplierName || ''} (${fmtNum(c.totalVolumeM3 || 0, 2)} م³)</span>`).join('')}
            </div>
          ` : ''}
          ${res.logs.length > 0 ? `
            <div class="table-responsive">
              <table style="font-size:0.82rem;" data-no-auto-total="1">
                <thead><tr><th>السيريال</th><th>الحاوية</th><th>المقاس (طول×قطر)</th><th>التكعيب</th><th>الحالة</th><th>تاريخ التشغيل</th></tr></thead>
                <tbody>
                  ${res.logs.map(l => `
                    <tr>
                      <td><strong>${l.serialNumber}</strong></td>
                      <td dir="ltr">${l.containerNumber || '—'}</td>
                      <td>${l.lengthM || 0} م × ${l.diameterCm || 0} سم</td>
                      <td><strong>${fmtNum(l.volumeM3 || 0, 3)} م³</strong></td>
                      <td>${l.status === 'processed' ? '<span class="badge badge-warning">⚙️ تم تشغيله</span>' : '<span class="badge badge-success">✅ بالمخزن</span>'}</td>
                      <td>${l.processedAt ? String(l.processedAt).slice(0, 10) : '—'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : ''}
        </div>
      ` : ''}

      ${res.financial.length > 0 ? `
        <div class="card" style="padding:10px 12px;margin-bottom:6px;">
          <div style="font-weight:900;color:#6d28d9;margin-bottom:6px;">💰 السجلات المالية والشيكات والعهد (${res.financial.length}):</div>
          <div class="table-responsive">
            <table style="font-size:0.82rem;" data-no-auto-total="1">
              <thead><tr><th>المصدر</th><th>التاريخ</th><th>المستند / الشيك</th><th>البيان</th><th>المبلغ</th></tr></thead>
              <tbody>
                ${res.financial.map(f => `
                  <tr>
                    <td><strong>${f.src}</strong></td>
                    <td>${f.date}</td>
                    <td>${f.ref}</td>
                    <td style="text-align:right;">${f.desc}</td>
                    <td><strong>${fmtMoney(f.amount)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    ` : ''}
  `;
}

function updateGlobalSmartSearchLive() {
  const inp = document.getElementById('global-smart-search-input');
  const box = document.getElementById('global-smart-search-results');
  if (!box) return;
  _globalSearchQuery = inp ? inp.value : _globalSearchQuery;
  box.innerHTML = renderGlobalSmartSearchResultsHtml(_globalSearchQuery);
}

function setGlobalSmartSearchQuickChip(text) {
  const inp = document.getElementById('global-smart-search-input');
  if (inp) {
    inp.value = text;
    inp.focus();
  }
  _globalSearchQuery = text;
  updateGlobalSmartSearchLive();
}

function openGlobalSmartSearchModal(initialQuery = '') {
  if (typeof initialQuery === 'string' && initialQuery.trim()) {
    _globalSearchQuery = initialQuery.trim();
  }
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const quickThks = ['0.7', '1', '1.2', '1.3', '1.5', '1.6', '1.7'];
  const quickGrades = ['ABC+', 'C+', 'C', 'P-C', 'R', 'B'];

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1020px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #0284c7;padding-bottom:10px;margin-bottom:10px;">
          <div>
            <div class="card-title" style="color:#0369a1;font-size:1.1rem;">
              🔍 البحث الشامل الذكي + الاستعلام الفوري عن رصيد المنتج التام وسعر القطعة
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              اكتب أي تخانة (مثل 1.5 أو 1.3 قص) أو جودة (مثل ABC+ أو C) أو اسم عميل أو سيريال جذع أو رقم طلبية أو شيك أو مبلغ
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <input id="global-smart-search-input" type="text" class="form-control" style="font-size:1.02rem;font-weight:800;border:2px solid #0284c7;padding:9px 12px;" placeholder="🔍 ابحث هنا... مثال: 1.5 ABC+  أو  1.3  أو  الجيزة  أو  84820  أو  ORD-2026-129" value="${String(_globalSearchQuery || '').replace(/"/g, '&quot;')}" oninput="updateGlobalSmartSearchLive()" autofocus />
          <button type="button" class="btn btn-outline" style="font-weight:800;" onclick="setGlobalSmartSearchQuickChip('')">🧹 مسح</button>
        </div>

        <!-- Quick One-Tap Filter Chips for Thicknesses & Grades -->
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:10px;padding:6px 8px;background:var(--bg-elevated);border-radius:8px;border:1px solid var(--border-color);">
          <small style="font-weight:900;color:var(--text-muted);margin-left:4px;">⚡ تخانات:</small>
          ${quickThks.map(th => `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.74rem;font-weight:900;" onclick="setGlobalSmartSearchQuickChip('${th}')">${th} مم</button>`).join('')}
          <small style="font-weight:900;color:var(--text-muted);margin:0 4px;">| جودات:</small>
          ${quickGrades.map(gr => `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.74rem;font-weight:900;border-color:#059669;color:#047857;" onclick="setGlobalSmartSearchQuickChip('${gr}')">${gr}</button>`).join('')}
        </div>

        <div id="global-smart-search-results">
          ${renderGlobalSmartSearchResultsHtml(_globalSearchQuery)}
        </div>
      </div>
    </div>
  `;
  setTimeout(() => {
    const inp = document.getElementById('global-smart-search-input');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }, 40);
}

// ============================================================================
// 2B) QUICK CLIENT PRICE LIST SHARE — SMART MULTI-PICK BASKET + COMMA SEARCH (v244)
// - Persistent basket lets you combine ANY items from different searches (e.g. "1.5 r" + "1 سدا abc+")
// - Also supports instant comma-separated multi-search: "1.5 r ، 1 مم سدا abc+"
// - Sends ONLY Thickness / Direction / Quality / Unit Price as a branded WhatsApp IMAGE (ZERO stock qty!)
// - Supports optional % Discount + Freedom of Choice (Net Price Only vs Base + Discount + Net)
// ============================================================================
let _qcpsState = {
  query: '',
  inStockOnly: false,
  discountPct: 0,
  discountDisplayMode: 'net_only', // 'net_only' | 'show_breakdown'
  basket: [], // [{ key, thkId, mm, direction, dirAr, gradeId, gradeCode, unitSheetPrice }]
  pickedThkIds: new Set(),
  pickedGradeIds: new Set(),
  clientId: '',
  clientName: '',
  clientPhone: '',
  validityNote: 'هذا السعر ساري لمدة أسبوع في حالة الكاش',
  noteText: 'المقاس القياسي: 250×125 سم — الأسعار تسليم أرض المصنع (بالجنيه المصري للقطعة)'
};

function qcpsGetCatalogThicknesses() {
  return (typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []))
    .filter(Boolean);
}

function qcpsGetCatalogGrades() {
  return (Array.isArray(state?.catalog?.grades) ? state.catalog.grades : []).filter(Boolean);
}

function qcpsToggleChipThk(thkId) {
  if (_qcpsState.pickedThkIds.has(thkId)) _qcpsState.pickedThkIds.delete(thkId);
  else _qcpsState.pickedThkIds.add(thkId);
  renderQuickClientPriceShareBody();
}

function qcpsToggleChipGrade(gradeId) {
  if (_qcpsState.pickedGradeIds.has(gradeId)) _qcpsState.pickedGradeIds.delete(gradeId);
  else _qcpsState.pickedGradeIds.add(gradeId);
  renderQuickClientPriceShareBody();
}

function qcpsClearChipSelection() {
  _qcpsState.pickedThkIds.clear();
  _qcpsState.pickedGradeIds.clear();
  renderQuickClientPriceShareBody();
}

function qcpsGetChipMatchedPricedRows() {
  const hasThk = _qcpsState.pickedThkIds.size > 0;
  const hasGrd = _qcpsState.pickedGradeIds.size > 0;
  if (!hasThk && !hasGrd) return [];

  const allPriced = queryUnsoldFinishedVeneerStock('', true)
    .filter(r => Number(r.unitSheetPrice || 0) > 0 && (!_qcpsState.inStockOnly || Number(r.sheets || 0) > 0));

  return allPriced.filter(r => {
    const okThk = !hasThk || _qcpsState.pickedThkIds.has(r.thkId);
    const okGrd = !hasGrd || _qcpsState.pickedGradeIds.has(r.gradeId);
    return okThk && okGrd;
  });
}

function qcpsAddChipSelectionToBasket() {
  const matched = qcpsGetChipMatchedPricedRows();
  if (matched.length === 0) {
    alert('⚠️ اختر تخانة واحدة أو أكثر، أو جودة واحدة أو أكثر (مسعّرة في الجدول) ثم اضغط إضافة.');
    return;
  }
  let added = 0;
  for (const r of matched) {
    const k = _qcpsRowKey(r);
    if (!_qcpsIsInBasket(k)) {
      _qcpsState.basket.push(_qcpsMakeBasketItemFromRow(r));
      added++;
    }
  }
  // Reset chip selection right after adding so user can immediately tap the next combo!
  _qcpsState.pickedThkIds.clear();
  _qcpsState.pickedGradeIds.clear();
  if (typeof showToast === 'function') {
    showToast(added > 0
      ? `✅ تمت إضافة (${added}) صنف إلى كارت العميل (الإجمالي الآن: ${_qcpsState.basket.length})`
      : 'ℹ️ هذه الأصناف مضافة بالفعل في كارت العميل', added > 0 ? 'success' : 'info');
  }
  renderQuickClientPriceShareBody();
}

function _qcpsRowKey(r) {
  return `${r.thkId || r.mm}__${r.direction || 'qas'}__${r.gradeId || r.gradeCode}`;
}

function _qcpsFormatPriceClean(val) {
  const n = +Number(val || 0).toFixed(2);
  if (!Number.isFinite(n)) return '0';
  return n % 1 === 0 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

function _qcpsComputeFinalPrice(basePrice, discountPct) {
  const base = Math.max(0, Number(basePrice || 0));
  const disc = Math.min(100, Math.max(0, Number(discountPct || 0)));
  return +(base * (1 - disc / 100)).toFixed(2);
}

// Supports both single query ("1.3" or "ABC+") AND multi-item comma-separated queries ("1.5 r ، 1 مم سدا abc+")
function _qcpsGetMatchingPricedRows(customQuery = null) {
  const raw = String(customQuery !== null ? customQuery : _qcpsState.query || '').trim();
  const parts = raw ? raw.split(/[،,;\n]+/).map(p => p.trim()).filter(Boolean) : [''];
  const seen = new Set();
  const merged = [];

  for (const part of parts) {
    const subRows = queryUnsoldFinishedVeneerStock(part, true)
      .filter(r => Number(r.unitSheetPrice || 0) > 0);
    for (const r of subRows) {
      if (_qcpsState.inStockOnly && Number(r.sheets || 0) <= 0) continue;
      const k = _qcpsRowKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(r);
    }
  }
  return merged;
}

function _qcpsIsInBasket(rowKey) {
  return (_qcpsState.basket || []).some(it => it.key === rowKey);
}

function _qcpsMakeBasketItemFromRow(r) {
  return {
    key: _qcpsRowKey(r),
    thkId: r.thkId,
    mm: r.mm,
    direction: r.direction,
    dirAr: r.dirAr,
    gradeId: r.gradeId,
    gradeCode: r.gradeCode,
    unitSheetPrice: Number(r.unitSheetPrice || 0)
  };
}

function qcpsAddOrRemoveSingleRow(rowKey) {
  const idx = _qcpsState.basket.findIndex(it => it.key === rowKey);
  if (idx >= 0) {
    _qcpsState.basket.splice(idx, 1);
  } else {
    const match = _qcpsGetMatchingPricedRows().find(r => _qcpsRowKey(r) === rowKey);
    if (match) _qcpsState.basket.push(_qcpsMakeBasketItemFromRow(match));
  }
  renderQuickClientPriceShareBody();
}

function qcpsAddAllSearchResultsToBasket() {
  const searchRows = _qcpsGetMatchingPricedRows();
  let added = 0;
  for (const r of searchRows) {
    const k = _qcpsRowKey(r);
    if (!_qcpsIsInBasket(k)) {
      _qcpsState.basket.push(_qcpsMakeBasketItemFromRow(r));
      added++;
    }
  }
  if (typeof showToast === 'function' && added > 0) {
    showToast(`✅ تمت إضافة (${added}) صنف إلى كارت العميل (الإجمالي: ${_qcpsState.basket.length})`, 'success');
  }
  renderQuickClientPriceShareBody();
}

function qcpsRemoveFromBasket(rowKey) {
  _qcpsState.basket = _qcpsState.basket.filter(it => it.key !== rowKey);
  renderQuickClientPriceShareBody();
}

function qcpsClearBasket() {
  _qcpsState.basket = [];
  renderQuickClientPriceShareBody();
}

function qcpsUpdateBasketItemPrice(rowKey, newPrice) {
  const item = _qcpsState.basket.find(it => it.key === rowKey);
  if (!item) return;
  item.unitSheetPrice = Math.max(0, Number(newPrice || 0));
  renderQuickClientPriceSharePreviewOnly();
}

function qcpsQuickFilterChip(text) {
  _qcpsState.query = text;
  const inp = document.getElementById('qcps-query-input');
  if (inp) {
    inp.value = text;
    inp.focus();
  }
  renderQuickClientPriceShareBody();
}

function _qcpsDetermineSmartTitleAndLayout(selectedRows) {
  const uniqThks = Array.from(new Set(selectedRows.map(r => `${r.mm} مم`)));
  const uniqDirs = Array.from(new Set(selectedRows.map(r => r.dirAr)));
  const uniqGrades = Array.from(new Set(selectedRows.map(r => r.gradeCode)));

  if (selectedRows.length > 0 && uniqThks.length === 1 && uniqGrades.length > 1) {
    const dirSuffix = uniqDirs.length === 1 ? ` (${uniqDirs[0]})` : '';
    return {
      mode: 'by_thickness',
      title: `قائمة أسعار قشرة تخانة ${uniqThks[0]}${dirSuffix}`,
      showDirCol: uniqDirs.length > 1
    };
  }
  if (selectedRows.length > 0 && uniqGrades.length === 1 && uniqThks.length > 1) {
    return {
      mode: 'by_grade',
      title: `قائمة أسعار قشرة جودة (${uniqGrades[0]})`,
      showDirCol: true
    };
  }
  return {
    mode: 'mixed',
    title: 'قائمة أسعار القشرة الخشبية المعتمدة',
    showDirCol: true
  };
}

function _qcpsBuildOfficialCustomerPricesHtml() {
  const selRows = Array.isArray(_qcpsState.basket) ? _qcpsState.basket : [];
  const layout = _qcpsDetermineSmartTitleAndLayout(selRows);
  const disc = Math.min(100, Math.max(0, Number(_qcpsState.discountPct || 0)));
  const showBreakdown = disc > 0 && _qcpsState.discountDisplayMode === 'show_breakdown';
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const stampSrc = typeof getFactoryStampSrc === 'function' ? getFactoryStampSrc() : '';

  const theadCols = [];
  theadCols.push('<th style="width:42px;">#</th>');
  if (layout.mode === 'by_thickness') {
    theadCols.push('<th>الجودة</th>');
    if (layout.showDirCol) theadCols.push('<th>الاتجاه</th>');
  } else if (layout.mode === 'by_grade') {
    theadCols.push('<th>التخانة والاتجاه</th>');
  } else {
    theadCols.push('<th>التخانة والاتجاه</th>');
    theadCols.push('<th>الجودة</th>');
  }
  if (showBreakdown) {
    theadCols.push('<th>السعر الأساسي (ج.م)</th>');
    theadCols.push(`<th>الخصم (${disc}%)</th>`);
    theadCols.push('<th style="background:#047857;color:#fff;">السعر الصافي للقطعة (ج.م)</th>');
  } else {
    theadCols.push('<th style="background:#0369a1;color:#fff;">سعر القطعة (ج.م)</th>');
  }

  const tbodyRows = selRows.map((r, idx) => {
    const baseP = Number(r.unitSheetPrice || 0);
    const finalP = _qcpsComputeFinalPrice(baseP, disc);
    const discVal = +(baseP - finalP).toFixed(2);
    const cells = [`<td style="font-weight:900;">${idx + 1}</td>`];
    if (layout.mode === 'by_thickness') {
      cells.push(`<td style="font-weight:900;font-size:13px;color:#0f172a;">${r.gradeCode}</td>`);
      if (layout.showDirCol) cells.push(`<td style="font-weight:800;">${r.dirAr}</td>`);
    } else if (layout.mode === 'by_grade') {
      cells.push(`<td style="font-weight:900;font-size:13px;color:#0f172a;">${r.mm} مم (${r.dirAr})</td>`);
    } else {
      cells.push(`<td style="font-weight:900;color:#0f172a;">${r.mm} مم (${r.dirAr})</td>`);
      cells.push(`<td style="font-weight:900;color:#0369a1;">${r.gradeCode}</td>`);
    }
    if (showBreakdown) {
      cells.push(`<td style="color:#64748b;text-decoration:line-through;font-weight:800;">${_qcpsFormatPriceClean(baseP)} ج.م</td>`);
      cells.push(`<td style="color:#b45309;font-weight:800;">− ${_qcpsFormatPriceClean(discVal)} ج.م</td>`);
      cells.push(`<td style="font-weight:900;font-size:14px;color:#047857;background:#ecfdf5;">${_qcpsFormatPriceClean(finalP)} ج.م</td>`);
    } else {
      cells.push(`<td style="font-weight:900;font-size:14px;color:#0369a1;background:#f0f9ff;">${_qcpsFormatPriceClean(finalP)} ج.م</td>`);
    }
    return `<tr style="${idx % 2 === 1 ? 'background:#f8fafc;' : ''}">${cells.join('')}</tr>`;
  }).join('');

  return {
    title: layout.title,
    subtitle: `${_qcpsState.clientName.trim() ? `السادة / ${_qcpsState.clientName.trim()} | ` : ''}تاريخ الإصدار: ${todayStr()}${showBreakdown ? ` | يشمل خصم خاص ${disc}%` : ''}`,
    bodyHtml: `
      ${_qcpsState.clientName.trim() ? `
        <div style="background:#f0f9ff;border:1.5px solid #0284c7;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-weight:900;color:#0c4a6e;font-size:13px;text-align:right;">
          👤 السادة / ${_qcpsState.clientName.trim()} المحترمين
        </div>
      ` : ''}
      <table class="pdf-report-table" data-no-auto-total="1" style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead>
          <tr>${theadCols.join('')}</tr>
        </thead>
        <tbody>${tbodyRows}</tbody>
        ${_qcpsState.validityNote.trim() ? `
          <tfoot>
            <tr style="background:#f0fdf4;">
              <td colspan="${theadCols.length}" style="text-align:center;font-weight:900;font-size:13px;color:#166534;padding:8px 10px;border-top:2px solid #15803d;">
                ⏳ ${_qcpsState.validityNote.trim()}
              </td>
            </tr>
          </tfoot>
        ` : ''}
      </table>
      ${_qcpsState.noteText.trim() ? `
        <div style="margin-top:10px;padding:8px 12px;background:#fffbeb;border:1.5px solid #d97706;border-radius:8px;font-size:12px;font-weight:800;color:#92400e;text-align:right;">
          📌 ملاحظات: ${_qcpsState.noteText.trim()}
        </div>
      ` : ''}
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:14px;padding-top:8px;border-top:1px dashed #cbd5e1;">
        <div style="font-size:11.5px;font-weight:800;color:#334155;text-align:right;">
          <div>🏭 ${factoryName}</div>
          <div>📅 تاريخ التسعير: ${todayStr()}</div>
        </div>
        <div style="text-align:center;min-width:150px;">
          ${stampSrc ? `<img src="${stampSrc}" alt="ختم المصنع" style="max-height:68px;max-width:130px;object-fit:contain;margin-bottom:3px;" />` : ''}
          <div style="font-weight:900;font-size:11.5px;color:#0f172a;">إدارة المبيعات</div>
        </div>
      </div>
    `
  };
}

function qcpsPrintOrPdf(mode = 'wa_image') {
  const selRows = Array.isArray(_qcpsState.basket) ? _qcpsState.basket : [];
  if (selRows.length === 0) {
    alert('⚠️ كارت العميل فارغ حالياً — اضغط (➕ أضف للكارت) بجانب الأصناف المطلوبة أولاً.');
    return;
  }
  const doc = _qcpsBuildOfficialCustomerPricesHtml();
  const triggerFn = () => {
    if (typeof triggerOfficialReportPdf === 'function') {
      triggerOfficialReportPdf(`💲 ${doc.title}`, doc.subtitle, doc.bodyHtml, false);
    } else if (typeof openUniversalPrintDocument === 'function') {
      openUniversalPrintDocument(doc.bodyHtml, doc.title, false);
    }
  };
  if (mode === 'wa_image' && typeof sendReportViaWhatsAppImage === 'function') {
    sendReportViaWhatsAppImage(triggerFn, _qcpsState.clientPhone || '', _qcpsState.clientName || '');
  } else if (mode === 'wa_pdf' && typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(triggerFn, _qcpsState.clientPhone || '', _qcpsState.clientName || '', 'pdf');
  } else {
    triggerFn();
  }
}

function qcpsOnClientDropdownChange(clientId) {
  _qcpsState.clientId = clientId || '';
  const pt = (state?.partners || []).find(p => p && p.id === clientId);
  if (pt) {
    _qcpsState.clientName = pt.name || '';
    _qcpsState.clientPhone = pt.phone || '';
    const nEl = document.getElementById('qcps-client-name');
    const pEl = document.getElementById('qcps-client-phone');
    if (nEl) nEl.value = _qcpsState.clientName;
    if (pEl) pEl.value = _qcpsState.clientPhone;
  }
  renderQuickClientPriceSharePreviewOnly();
}

function renderQuickClientPriceSharePreviewOnly() {
  const prevBox = document.getElementById('qcps-card-preview-wrap');
  if (!prevBox) return;
  const basket = Array.isArray(_qcpsState.basket) ? _qcpsState.basket : [];
  const disc = Math.min(100, Math.max(0, Number(_qcpsState.discountPct || 0)));
  const showBreakdown = disc > 0 && _qcpsState.discountDisplayMode === 'show_breakdown';

  if (basket.length === 0) {
    prevBox.innerHTML = '';
    return;
  }
  const docPreview = _qcpsBuildOfficialCustomerPricesHtml();
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : '';
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';

  prevBox.innerHTML = `
    <div style="background:rgba(21,128,61,0.05);border:2px solid #16a34a;border-radius:12px;padding:10px 12px;margin-bottom:10px;">
      <div style="font-size:0.8rem;font-weight:900;color:#166534;margin-bottom:8px;">
        🖼️ معاينة صورة الأسعار التي ستُرسل للعميل على واتساب (${basket.length} صنف — ${showBreakdown ? 'يعرض السعر قبل وبعد الخصم' : (disc > 0 ? 'يعرض السعر النهائي الصافي فقط بدون ذكر الخصم' : 'الأسعار فقط — بدون أي كميات مخزن')}):
      </div>
      <div dir="rtl" style="background:#ffffff;color:#0f172a;border:2px solid #0f172a;border-radius:10px;padding:12px 14px;max-height:290px;overflow-y:auto;box-shadow:0 3px 10px rgba(15,23,42,0.08);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f766e;padding-bottom:6px;margin-bottom:8px;">
          <div style="text-align:right;">
            <div style="font-size:14px;font-weight:900;color:#0f172a;">🏭 ${factoryName}</div>
            <div style="font-size:13px;font-weight:900;color:#0369a1;margin-top:2px;">💲 ${docPreview.title}</div>
            <div style="font-size:10.5px;font-weight:700;color:#475569;">${docPreview.subtitle}</div>
          </div>
          ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="height:44px;width:auto;object-fit:contain;" />` : ''}
        </div>
        ${docPreview.bodyHtml}
      </div>
    </div>
  `;
}

function renderQuickClientPriceShareBody() {
  const container = document.getElementById('qcps-live-body');
  if (!container) return;

  const thks = qcpsGetCatalogThicknesses();
  const grades = qcpsGetCatalogGrades();
  const chipMatched = qcpsGetChipMatchedPricedRows();
  const chipNewCount = chipMatched.filter(r => !_qcpsIsInBasket(_qcpsRowKey(r))).length;
  const hasChipPick = _qcpsState.pickedThkIds.size > 0 || _qcpsState.pickedGradeIds.size > 0;
  const searchRows = _qcpsState.query.trim() ? _qcpsGetMatchingPricedRows() : [];
  const basket = Array.isArray(_qcpsState.basket) ? _qcpsState.basket : [];
  const disc = Math.min(100, Math.max(0, Number(_qcpsState.discountPct || 0)));
  const unaddedSearchCount = searchRows.filter(r => !_qcpsIsInBasket(_qcpsRowKey(r))).length;

  container.innerHTML = `
    <!-- PANEL A: ONE-TAP MULTI-SELECT THICKNESS & QUALITY PICKER (ZERO TYPING!) -->
    <div style="background:rgba(2,132,199,0.05);border:2px solid #0284c7;border-radius:12px;padding:11px 12px;margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
        <div style="font-weight:900;color:#0369a1;font-size:0.92rem;">
          ⚡ اختيار سريع باللمس (اختر تخانة أو أكثر + جودة أو أكثر — أو العكس — ثم اضغط إضافة)
        </div>
        <label style="display:flex;align-items:center;gap:4px;font-size:0.76rem;font-weight:800;cursor:pointer;margin:0;padding:2px 8px;background:var(--bg-surface);border:1px solid var(--border-color);border-radius:6px;">
          <input type="checkbox" ${_qcpsState.inStockOnly ? 'checked' : ''} onchange="_qcpsState.inStockOnly=this.checked;renderQuickClientPriceShareBody();" />
          <span>المتاح بالمخزن فقط</span>
        </label>
      </div>

      <!-- Thickness Chips (Multi-Select) -->
      <div style="margin-bottom:8px;">
        <div style="font-size:0.78rem;font-weight:900;color:#0f172a;margin-bottom:5px;">
          1️⃣ اختر التخانة (يمكن اختيار أكثر من تخانة — أو اتركها فارغة لكل التخانات):
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${thks.map(t => {
            const active = _qcpsState.pickedThkIds.has(t.id);
            const dirAr = t.direction === 'sada' ? 'سدا' : 'قص';
            const safeId = String(t.id).replace(/'/g, "\\'");
            return `
              <button type="button" class="btn btn-sm" style="padding:5px 10px;font-size:0.8rem;font-weight:900;border-radius:8px;transition:all 0.12s;${active ? 'background:#16a34a;color:#fff;border:2px solid #15803d;box-shadow:0 2px 6px rgba(22,163,74,0.3);' : 'background:var(--bg-surface);color:var(--text-main);border:1.5px solid #cbd5e1;'}" onclick="qcpsToggleChipThk('${safeId}')">
                ${active ? '✅ ' : ''}${t.mm} مم (${dirAr})
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Grade Chips (Multi-Select) -->
      <div style="margin-bottom:10px;">
        <div style="font-size:0.78rem;font-weight:900;color:#0f172a;margin-bottom:5px;">
          2️⃣ اختر الجودة (يمكن اختيار أكثر من جودة — أو اتركها فارغة لكل الجودات):
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${grades.map(g => {
            const active = _qcpsState.pickedGradeIds.has(g.id);
            const gLabel = g.code || g.name || '—';
            const safeId = String(g.id).replace(/'/g, "\\'");
            return `
              <button type="button" class="btn btn-sm" style="padding:5px 12px;font-size:0.82rem;font-weight:900;border-radius:8px;transition:all 0.12s;${active ? 'background:#0284c7;color:#fff;border:2px solid #0369a1;box-shadow:0 2px 6px rgba(2,132,199,0.3);' : 'background:var(--bg-surface);color:#0369a1;border:1.5px solid #93c5fd;'}" onclick="qcpsToggleChipGrade('${safeId}')">
                ${active ? '✅ ' : ''}${gLabel}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Add Selection Bar -->
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding-top:8px;border-top:1px dashed rgba(2,132,199,0.35);">
        <div style="font-size:0.8rem;font-weight:800;color:${hasChipPick && chipMatched.length > 0 ? '#166534' : 'var(--text-muted)'};flex:1;min-width:200px;">
          ${!hasChipPick
            ? '👆 اضغط على أي تخانة و/أو أي جودة أعلاه لتجهيزها للإضافة'
            : chipMatched.length > 0
              ? `🎯 جاهز للإضافة: ${chipMatched.slice(0, 6).map(r => `<strong>${r.mm} ${r.dirAr} ${r.gradeCode}</strong> (${_qcpsFormatPriceClean(r.unitSheetPrice)} ج)`).join(' • ')}${chipMatched.length > 6 ? ` ... (+${chipMatched.length - 6} آخرين)` : ''}`
              : '⚠️ لا توجد أسعار مسجلة للتشكيلة المختارة حالياً'}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${hasChipPick ? `
            <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="qcpsClearChipSelection()">🧹 مسح التحديد</button>
          ` : ''}
          <button type="button" class="btn" style="background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-weight:900;padding:7px 16px;font-size:0.88rem;${chipMatched.length === 0 ? 'opacity:0.5;' : 'box-shadow:0 2px 8px rgba(21,128,61,0.3);'}" onclick="qcpsAddChipSelectionToBasket()">
            ➕ إضافة المحدد للكارت (${chipNewCount > 0 ? chipNewCount : chipMatched.length} صنف)
          </button>
        </div>
      </div>
    </div>

    ${_qcpsState.query.trim() ? `
      <!-- OPTIONAL TEXT SEARCH RESULTS (WHEN USER TYPED IN SEARCH BOX) -->
      <div style="background:var(--bg-surface);border:1.5px solid #cbd5e1;border-radius:10px;padding:8px 10px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
          <div style="font-weight:900;color:#334155;font-size:0.84rem;">
            🔍 نتائج البحث النصي عن «${_qcpsState.query}» (${searchRows.length} صنف)
          </div>
          ${searchRows.length > 0 ? `
            <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;padding:2px 10px;" onclick="qcpsAddAllSearchResultsToBasket()">
              ➕ إضافة كل نتائج البحث (${unaddedSearchCount > 0 ? unaddedSearchCount : searchRows.length})
            </button>
          ` : ''}
        </div>
        ${searchRows.length > 0 ? `
          <div class="table-responsive" style="max-height:160px;overflow-y:auto;border:1px solid #cbd5e1;border-radius:8px;">
            <table style="font-size:0.82rem;margin:0;" data-no-auto-total="1">
              <thead><tr><th>التخانة والاتجاه</th><th>الجودة</th><th>سعر القطعة</th><th style="width:120px;">إجراء</th></tr></thead>
              <tbody>
                ${searchRows.map(r => {
                  const key = _qcpsRowKey(r);
                  const inBasket = _qcpsIsInBasket(key);
                  const safeKey = key.replace(/'/g, "\\'");
                  return `
                    <tr style="${inBasket ? 'background:rgba(16,185,129,0.09);' : ''}">
                      <td><strong>${r.mm} مم (${r.dirAr})</strong></td>
                      <td><span class="badge badge-info" style="font-weight:900;">${r.gradeCode}</span></td>
                      <td style="font-weight:900;color:#0369a1;">${_qcpsFormatPriceClean(r.unitSheetPrice)} ج.م</td>
                      <td style="text-align:center;">
                        <button type="button" class="btn btn-sm" style="padding:2px 9px;font-weight:900;${inBasket ? 'background:#0f766e;color:#fff;' : 'background:#16a34a;color:#fff;'}" onclick="qcpsAddOrRemoveSingleRow('${safeKey}')">
                          ${inBasket ? '✅ مضاف (إزالة)' : '➕ أضف'}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div style="text-align:center;padding:8px;color:#92400e;font-weight:800;font-size:0.8rem;">لا توجد نتائج مطابقة للبحث النصي.</div>`}
      </div>
    ` : ''}

    <!-- PANEL B: PERSISTENT CLIENT PRICE BASKET (MIX ANY THICKNESSES/GRADES!) -->
    <div style="background:rgba(15,118,110,0.06);border:2px solid #0f766e;border-radius:10px;padding:9px 11px;margin-bottom:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:7px;">
        <div style="font-weight:900;color:#0f766e;font-size:0.92rem;">
          🛒 كارت أسعار العميل (${basket.length} صنف مضاف) — يمكنك تعديل التخانة أو السعر مباشرةً أو إضافة بند مخصص
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;padding:2px 10px;" onclick="qcpsAddCustomPriceBasketItem()">
            ➕ إضافة تخانة وسعر مخصص
          </button>
          ${basket.length > 0 ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#dc2626;color:#dc2626;font-weight:900;padding:2px 9px;" onclick="qcpsClearBasket()">
              🗑️ تفريغ الكارت
            </button>
          ` : ''}
        </div>
      </div>

      ${basket.length > 0 ? `
        <div class="table-responsive" style="max-height:220px;overflow-y:auto;border:1px solid #99f6e4;border-radius:8px;background:var(--bg-surface);">
          <table style="font-size:0.84rem;margin:0;" data-no-auto-total="1">
            <thead>
              <tr>
                <th style="width:36px;">#</th>
                <th>التخانة والاتجاه (قابلة للتعديل)</th>
                <th>الجودة</th>
                <th>السعر الأساسي (قابل للتعديل)</th>
                ${disc > 0 ? `<th style="background:#047857;color:#fff;">بعد خصم ${disc}%</th>` : ''}
                <th style="width:52px;">حذف</th>
              </tr>
            </thead>
            <tbody>
              ${basket.map((it, idx) => {
                const safeKey = it.key.replace(/'/g, "\\'");
                const finalP = _qcpsComputeFinalPrice(it.unitSheetPrice, disc);
                return `
                  <tr>
                    <td><strong>${idx + 1}</strong></td>
                    <td>
                      <div style="display:inline-flex;gap:4px;align-items:center;justify-content:center;">
                        <input type="number" step="0.05" min="0.1" class="form-control" style="width:66px;padding:2px 5px;font-weight:900;text-align:center;border-color:#0f766e;" value="${it.mm}" oninput="qcpsUpdateBasketItemThickness('${safeKey}', this.value, null)" title="تعديل التخانة بالمليمتر" />
                        <span style="font-size:0.74rem;font-weight:800;">مم</span>
                        <select class="form-control" style="width:58px;padding:2px 4px;font-size:0.76rem;font-weight:800;" onchange="qcpsUpdateBasketItemThickness('${safeKey}', null, this.value)">
                          <option value="qas" ${it.direction !== 'sada' ? 'selected' : ''}>قص</option>
                          <option value="sada" ${it.direction === 'sada' ? 'selected' : ''}>سدا</option>
                        </select>
                      </div>
                    </td>
                    <td><span class="badge badge-info" style="font-weight:900;">${it.gradeCode}</span></td>
                    <td>
                      <input type="number" step="0.5" min="0" class="form-control" style="width:92px;padding:2px 6px;font-weight:900;text-align:center;margin:0 auto;border-color:#0284c7;" value="${it.unitSheetPrice}" oninput="qcpsUpdateBasketItemPrice('${safeKey}', this.value)" />
                    </td>
                    ${disc > 0 ? `<td style="font-weight:900;color:#047857;background:rgba(16,185,129,0.08);">${_qcpsFormatPriceClean(finalP)} ج.م</td>` : ''}
                    <td style="text-align:center;">
                      <button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;font-weight:900;" onclick="qcpsRemoveFromBasket('${safeKey}')" title="إزالة الصنف من الكارت">✕</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `
        <div style="text-align:center;padding:12px;color:var(--text-muted);font-weight:800;font-size:0.84rem;">
          الكارت فارغ حالياً — اضغط على التخانة والجودة أعلاه ثم اضغط <strong>(➕ إضافة المحدد للكارت)</strong>.
        </div>
      `}
    </div>

    <!-- PANEL C: LIVE VISUAL IMAGE CARD PREVIEW -->
    <div id="qcps-card-preview-wrap"></div>

    <!-- ACTION BAR: PRIMARY WHATSAPP IMAGE SEND -->
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center;border-top:1.5px solid var(--border-color);padding-top:10px;">
      <button type="button" class="btn" style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:900;padding:10px 20px;font-size:0.95rem;box-shadow:0 3px 10px rgba(18,140,126,0.32);" onclick="qcpsPrintOrPdf('wa_image')">
        💬🖼️ إرسال صورة الأسعار للعميل عبر واتساب (${basket.length} صنف)
      </button>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline" style="border-color:#0369a1;color:#0369a1;font-weight:900;" onclick="qcpsPrintOrPdf('print')">
          📄 طباعة / PDF رسمي
        </button>
      </div>
    </div>
  `;

  renderQuickClientPriceSharePreviewOnly();
}

function qcpsUpdateBasketItemThickness(key, newMm, newDir) {
  const it = (_qcpsState.basket || []).find(b => b.key === key);
  if (!it) return;
  if (newMm !== null && newMm !== undefined) {
    const mmNum = Math.max(0.1, Number(newMm || 0));
    if (mmNum > 0) it.mm = mmNum;
  }
  if (newDir !== null && newDir !== undefined) {
    it.direction = newDir === 'sada' ? 'sada' : 'qas';
    it.dirAr = it.direction === 'sada' ? 'سدا' : 'قص';
  }
  renderQuickClientPriceSharePreviewOnly();
}

function qcpsAddCustomPriceBasketItem() {
  const grades = qcpsGetCatalogGrades();
  const g0 = grades[0] || { id: 'gr-custom', code: 'ABC+', name: 'ABC+' };
  const customKey = `custom-${Date.now()}-${Math.floor(Math.random() * 999)}`;
  _qcpsState.basket = Array.isArray(_qcpsState.basket) ? _qcpsState.basket : [];
  _qcpsState.basket.push({
    key: customKey,
    thkId: customKey,
    mm: 1.5,
    direction: 'qas',
    dirAr: 'قص',
    gradeId: g0.id,
    gradeCode: g0.code || g0.name || 'ABC+',
    gradeName: g0.name || g0.code || 'ABC+',
    unitSheetPrice: 0,
    sheets: 0
  });
  renderQuickClientPriceShareBody();
}

function openQuickClientPriceShareModal(initialQuery = '') {
  const showVeneerPrices = typeof canSeeVeneerSalePrices === 'function' ? canSeeVeneerSalePrices(currentUser) : (typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices());
  if (!showVeneerPrices) {
    alert('⛔ إرسال أسعار البيع للعملاء متاح للشركاء ومدير الحسابات والمحاسب فقط.');
    return;
  }

  _qcpsState.query = String(initialQuery ?? _globalSearchQuery ?? '').trim();
  _qcpsState.inStockOnly = false;
  _qcpsState.discountPct = 0;
  _qcpsState.pickedThkIds.clear();
  _qcpsState.pickedGradeIds.clear();

  // Pre-fill basket with matching priced rows when user arrived from a specific search (e.g. "1.3")
  if (_qcpsState.query) {
    _qcpsState.basket = _qcpsGetMatchingPricedRows(_qcpsState.query).map(_qcpsMakeBasketItemFromRow);
    _qcpsState.query = ''; // Keep text search box clean since chips are primary picker!
  } else {
    _qcpsState.basket = [];
  }

  const clients = (Array.isArray(state?.partners) ? state.partners : [])
    .filter(p => p && p.type !== 'supplier')
    .slice()
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div id="qcps-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:960px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #15803d;padding-bottom:10px;margin-bottom:10px;">
          <div>
            <div class="card-title" style="color:#166534;font-size:1.12rem;">
              📤 إرسال كارت أسعار (صورة واتساب) للعميل — اختيار مباشر بالتخانة والجودة
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              المس أي تخانة أو أكثر + أي جودة أو أكثر (أو العكس) ثم اضغط «إضافة للكارت» بدون كتابة
            </small>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;border-color:#0284c7;color:#0369a1;" onclick="openGlobalSmartSearchModal(_globalSearchQuery)">↩️ رجوع للبحث الشامل</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>

        <!-- Discount % + Display Mode + Optional Quick Search -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:10px;background:rgba(21,128,61,0.06);border:1.5px solid #16a34a;border-radius:10px;padding:9px 12px;margin-bottom:10px;">
          <div class="form-group" style="margin:0;">
            <label style="font-weight:900;font-size:0.79rem;color:#b45309;">📉 خصم نسبة مئوية (%) — اختياري</label>
            <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
              <input id="qcps-discount-input" type="number" step="0.5" min="0" max="100" class="form-control" style="font-weight:900;border-color:#d97706;text-align:center;max-width:78px;" value="${_qcpsState.discountPct}" oninput="_qcpsState.discountPct=Math.min(100,Math.max(0,Number(this.value||0)));renderQuickClientPriceShareBody();" />
              ${[0, 2, 3, 5, 10].map(pct => `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;font-weight:900;" onclick="_qcpsState.discountPct=${pct};const el=document.getElementById('qcps-discount-input');if(el)el.value=${pct};renderQuickClientPriceShareBody();">${pct}%</button>`).join('')}
            </div>
          </div>

          <div class="form-group" style="margin:0;">
            <label style="font-weight:900;font-size:0.79rem;color:#0369a1;">🎛️ طريقة إظهار الخصم للعميل</label>
            <select id="qcps-discount-mode" class="form-control" style="font-weight:800;border-color:#0284c7;" onchange="_qcpsState.discountDisplayMode=this.value;renderQuickClientPriceSharePreviewOnly();">
              <option value="net_only" ${_qcpsState.discountDisplayMode === 'net_only' ? 'selected' : ''}>🎯 السعر النهائي الصافي فقط (بدون إظهار الخصم)</option>
              <option value="show_breakdown" ${_qcpsState.discountDisplayMode === 'show_breakdown' ? 'selected' : ''}>📊 إظهار السعر الأساسي + الخصم (%) + السعر بعد الخصم</option>
            </select>
          </div>

          <div class="form-group" style="margin:0;">
            <label style="font-weight:900;font-size:0.79rem;color:#166534;">🔍 بحث نصي إضافي (اختياري)</label>
            <div style="display:flex;gap:5px;">
              <input id="qcps-query-input" type="text" class="form-control" style="font-weight:800;border-color:#16a34a;" placeholder="مثال: 1.5 r ، 1 سدا abc+" value="" oninput="_qcpsState.query=this.value;renderQuickClientPriceShareBody();" />
              <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="qcpsQuickFilterChip('')">🧹</button>
            </div>
          </div>
        </div>

        <!-- Optional Client Picker & Note -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:9px;background:var(--bg-elevated);border:1px solid var(--border-color);border-radius:10px;padding:9px 12px;margin-bottom:10px;">
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.77rem;">👤 اختر عميل مسجل (يسحب الرقم تلقائياً)</label>
            <input id="qcps-client-search" type="text" class="form-control" style="padding:4px 8px;font-size:0.78rem;font-weight:800;margin-bottom:4px;border-color:#0284c7;" placeholder="🔍 ابحث باسم العميل أو الكود..." oninput="if(typeof filterClientSelectDropdownLive==='function'){filterClientSelectDropdownLive('qcps-client-select', this.value, { keepSpecialValues: [''], autoSelectFirst: true, triggerChange: true });}" autocomplete="off" />
            <select id="qcps-client-select" class="form-control" style="font-weight:800;" onchange="qcpsOnClientDropdownChange(this.value)">
              <option value="">— عميل غير مسجل / اختيار يدوي —</option>
              ${clients.map(c => `<option value="${c.id}" ${c.id === _qcpsState.clientId ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}${c.phone ? ' — ' + c.phone : ''}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.77rem;">✍️ اسم العميل في الكارت (اختياري)</label>
            <input id="qcps-client-name" type="text" class="form-control" style="font-weight:800;" placeholder="مثال: مصنع الفراعنة" value="${String(_qcpsState.clientName || '').replace(/"/g, '&quot;')}" oninput="_qcpsState.clientName=this.value;renderQuickClientPriceSharePreviewOnly();" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.77rem;">📱 رقم واتساب العميل (اختياري)</label>
            <input id="qcps-client-phone" type="text" dir="ltr" class="form-control" style="font-weight:800;" placeholder="010xxxxxxxx" value="${String(_qcpsState.clientPhone || '').replace(/"/g, '&quot;')}" oninput="_qcpsState.clientPhone=this.value;" />
          </div>
          <div class="form-group" style="margin:0;grid-column:1 / -1;">
            <label style="font-weight:900;font-size:0.78rem;color:#166534;">⏳ ملاحظة أسفل الجدول (بدلاً من صف الإجمالي — قابلة للتعديل)</label>
            <input id="qcps-validity-note-input" type="text" class="form-control" style="font-weight:800;border-color:#16a34a;" placeholder="مثال: هذا السعر ساري لمدة أسبوع في حالة الكاش" value="${String(_qcpsState.validityNote || '').replace(/"/g, '&quot;')}" oninput="_qcpsState.validityNote=this.value;renderQuickClientPriceSharePreviewOnly();" />
          </div>
          <div class="form-group" style="margin:0;grid-column:1 / -1;">
            <label style="font-weight:800;font-size:0.77rem;">📌 ملاحظة إضافية أسفل الأسعار (اختياري)</label>
            <input id="qcps-note-input" type="text" class="form-control" style="font-weight:700;" value="${String(_qcpsState.noteText || '').replace(/"/g, '&quot;')}" oninput="_qcpsState.noteText=this.value;renderQuickClientPriceSharePreviewOnly();" />
          </div>
        </div>

        <div id="qcps-live-body"></div>
      </div>
    </div>
  `;

  renderQuickClientPriceShareBody();
}

// Keyboard shortcut Ctrl+K to open Global Smart Search from anywhere
if (typeof window !== 'undefined' && !window._alAsimahGlobalSearchShortcutBound) {
  window._alAsimahGlobalSearchShortcutBound = true;
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k') {
      if (typeof currentUser !== 'undefined' && currentUser) {
        e.preventDefault();
        openGlobalSmartSearchModal();
      }
    }
  });
}

// ============================================================================
// 3) EXECUTIVE 1-MINUTE COMPLETE DAILY BRIEFING (ملخص اليوم الشامل للشركاء)
// ============================================================================
function computeExecutiveDailyBriefing(dateStr = '') {
  const d = dateStr || todayStr();
  const base = typeof computeDailyFactorySummaryMetrics === 'function'
    ? computeDailyFactorySummaryMetrics(d)
    : {
        date: d, processedLogs: [], processedLogsVolM3: 0, prodDetails: [], producedSheets: 0, producedVolM3: 0,
        ordersOnDate: [], dispatchedCars: [], totalOrderSheets: 0, totalOrdersAmount: 0,
        palletMovs: [], palletsDelivered: 0, palletsReceived: 0, finTxs: [], totalCollectedMoney: 0,
        adminCustodyTxs: [], adminCustodyInflowsTotal: 0, adminCustodyOutflowsTotal: 0
      };

  const liquidity = _execGetLiveLiquiditySnapshot();

  // Accounts Manager Treasury transactions on date d
  const acctTxs = (state?.accountsTreasuryTransactions || []).filter(t => t && String(t.date || '').slice(0, 10) === d);
  const acctIn = +acctTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const acctOut = +acctTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // Partner Custody transactions on date d
  const partnerTxs = (state?.partnerCustodyTransactions || []).filter(t => t && String(t.date || '').slice(0, 10) === d);
  const partnerIn = +partnerTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const partnerOut = +partnerTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // Direct Bank / Visa transactions on date d
  const bankDirectTxs = (state?.companyBankDirectTransactions || []).filter(t => t && String(t.date || '').slice(0, 10) === d);
  const bankDirectOut = +bankDirectTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // Admin custody scrap sales & firewood on date d (exclude internal treasury transfers from expenses)
  const adminTxs = (state?.adminCustodyTransactions || []).filter(t => t && String(t.date || '').slice(0, 10) === d && Number(t.amount || 0) > 0 && !t.isCarryover && !t.isTreasuryTransfer && t.categoryKey !== 'return_to_company_treasury');
  const adminIn = +adminTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const adminOut = +adminTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const scrapTodayTxs = adminTxs.filter(t => t.categoryKey === 'scrap_sale');
  const scrapTodayEgp = +scrapTodayTxs.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const firewoodTodayTxs = adminTxs.filter(t => t.categoryKey === 'firewood' || String(t.categoryLabel || '').includes('خشب حريق'));
  const firewoodTodayEgp = +firewoodTodayTxs.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);

  // Pallet Deposit Vault movements on date d
  const palletDepTxs = (state?.financialTransactions || []).filter(t =>
    t && String(t.date || '').slice(0, 10) === d && (t.type === 'pallet_deposit_payment' || t.type === 'pallet_deposit_refund')
  );
  // Client collections (excluding pallet deposits)
  const clientCollectionTxs = (state?.financialTransactions || []).filter(t =>
    t && String(t.date || '').slice(0, 10) === d && Number(t.paidAmount || 0) > 0 &&
    t.type !== 'pallet_deposit_payment' && t.type !== 'pallet_deposit_refund'
  );
  const clientCollectionsEgp = +clientCollectionTxs.reduce((s, t) => s + Number(t.paidAmount || 0), 0).toFixed(2);

  // FX Vault transactions on date d
  const fxTodayTxs = (state?.fxVaultTransactions || []).filter(t => t && String(t.date || '').slice(0, 10) === d);

  // Worker Attendance / Timesheet on date d
  const tsToday = (state?.workerTimesheetEntries || []).filter(e => e && String(e.date || '').slice(0, 10) === d);
  const presentWorkers = tsToday.filter(e => e.status === 'present' || Number(e.hoursWorked || e.normalHours || 0) > 0).length;
  const absentWorkers = tsToday.filter(e => e.status === 'absent').length;
  const totalOtHoursToday = +tsToday.reduce((s, e) => s + Number(e.overtimeHours || 0), 0).toFixed(1);

  // Orders on date d with real metrics
  const ordersEnriched = (base.ordersOnDate || []).map(o => ({ ...o, _m: _execGetOrderSheetsAndAmount(o) }));
  const totalOrdersSheetsToday = ordersEnriched.reduce((s, o) => s + o._m.sheets, 0);
  const totalOrdersAmountToday = +ordersEnriched.reduce((s, o) => s + o._m.amount, 0).toFixed(2);

  // Total expenses across all vaults on date d
  const totalAllExpensesToday = +(acctOut + adminOut + partnerOut + bankDirectOut).toFixed(2);

  // Month Break-Even progress
  const monthBe = typeof computeAccountsManagerAndBreakEvenMetrics === 'function'
    ? computeAccountsManagerAndBreakEvenMetrics(d.slice(0, 7))
    : null;

  // Top 5 debtors snapshot
  const topDebtors = (state?.partners || []).filter(p => p && p.type !== 'supplier').map(pt => {
    const cm = typeof computeClientMetrics === 'function' ? computeClientMetrics(pt) : { netDebt: 0 };
    return { name: pt.name, code: pt.code, netDebt: Number(cm.netDebt || 0) };
  }).filter(c => c.netDebt > 0).sort((a, b) => b.netDebt - a.netDebt).slice(0, 5);

  return {
    date: d,
    base,
    liquidity,
    ordersEnriched,
    totalOrdersSheetsToday,
    totalOrdersAmountToday,
    clientCollectionTxs,
    clientCollectionsEgp,
    acctTxs, acctIn, acctOut,
    adminTxs, adminIn, adminOut,
    scrapTodayTxs, scrapTodayEgp,
    firewoodTodayTxs, firewoodTodayEgp,
    partnerTxs, partnerIn, partnerOut,
    bankDirectTxs, bankDirectOut,
    palletDepTxs,
    fxTodayTxs,
    tsToday, presentWorkers, absentWorkers, totalOtHoursToday,
    totalAllExpensesToday,
    monthBe,
    topDebtors
  };
}

function buildExecutiveDailyBriefingBodyHtml(b) {
  const liq = b.liquidity;
  const fxStr = liq.fxSummaries.map(c => `${fmtNum(c.liveBalance, 2)} ${c.code}`).join(' | ') || '0';

  // Combine all daily expenses into one unified ledger table for ultra-fast executive scan
  const unifiedExpenses = [];
  b.acctTxs.filter(t => t.direction === 'out').forEach(t => unifiedExpenses.push({ src: '💰 خزينة الحسابات', cat: t.analysisLabel || 'مصروف', desc: t.description || '—', amt: Number(t.amount || 0), by: t.createdBy || '—' }));
  b.adminTxs.filter(t => t.direction === 'out').forEach(t => unifiedExpenses.push({ src: '💼 عهدة الإداري', cat: t.categoryLabel || 'مصروف', desc: t.notes || t.description || '—', amt: Number(t.amount || 0), by: t.createdBy || 'المدير الإداري' }));
  b.partnerTxs.filter(t => t.direction === 'out').forEach(t => unifiedExpenses.push({ src: `👑 عهدة ${t.partnerName || 'شريك'}`, cat: t.txTypeLabel || 'تسوية', desc: t.description || '—', amt: Number(t.amount || 0), by: t.createdBy || '—' }));
  b.bankDirectTxs.filter(t => t.direction === 'out').forEach(t => unifiedExpenses.push({ src: `🏦 ${t.bankName || 'بنك'}`, cat: t.paymentMethodLabel || 'تحويل/فيزا', desc: `${t.targetName || ''} — ${t.description || ''}`, amt: Number(t.amount || 0), by: t.createdBy || '—' }));

  return `
    <!-- 1. LIVE LIQUIDITY STRIP -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px;margin-bottom:10px;">
      <div style="border:2px solid #0f766e;border-radius:8px;padding:7px;background:#f0fdfa;">
        <div style="font-size:9.5px;font-weight:800;color:#115e59;">🏦 البنوك (${liq.banksCount})</div>
        <div style="font-size:13.5px;font-weight:900;color:#0f766e;">${fmtMoney(liq.totalBanksEgp)}</div>
      </div>
      <div style="border:2px solid #b45309;border-radius:8px;padding:7px;background:#fffbeb;">
        <div style="font-size:9.5px;font-weight:800;color:#92400e;">💰 خزينة الحسابات</div>
        <div style="font-size:13.5px;font-weight:900;color:#b45309;">${fmtMoney(liq.acctTreasuryEgp)}</div>
      </div>
      <div style="border:2px solid #6d28d9;border-radius:8px;padding:7px;background:#f5f3ff;">
        <div style="font-size:9.5px;font-weight:800;color:#5b21b6;">💼 عهدة الإداري</div>
        <div style="font-size:13.5px;font-weight:900;color:#6d28d9;">${fmtMoney(liq.adminCustodyEgp)}</div>
      </div>
      <div style="border:2px solid #0284c7;border-radius:8px;padding:7px;background:#f0f9ff;">
        <div style="font-size:9.5px;font-weight:800;color:#0369a1;">👑 عهد الشركاء</div>
        <div style="font-size:13.5px;font-weight:900;color:#0369a1;">${fmtMoney(+(liq.abdelmonemCustodyEgp + liq.wahdanCustodyEgp).toFixed(2))}</div>
      </div>
      <div style="border:2px solid #059669;border-radius:8px;padding:7px;background:#ecfdf5;">
        <div style="font-size:9.5px;font-weight:800;color:#065f46;">🛡️ الطبالي + 💶 العملات</div>
        <div style="font-size:11.5px;font-weight:900;color:#047857;">${fmtMoney(liq.palletVaultEgp)} | ${fxStr}</div>
      </div>
    </div>

    <!-- 2. TODAY'S 6 KEY ACTIVITY COUNTERS -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:7px;margin-bottom:10px;">
      <div style="background:#fefce8;border:1.5px solid #ca8a04;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#854d0e;">🌲 تشغيل الجذوع اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#854d0e;">${b.base.processedLogs.length} جذع (${fmtNum(b.base.processedLogsVolM3, 3)} م³)</div>
      </div>
      <div style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#166534;">🪵 صافي الإنتاج اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#15803d;">${fmtNum(b.base.producedSheets, 0)} قطعة (${fmtNum(b.base.producedVolM3, 3)} م³)</div>
      </div>
      <div style="background:#eff6ff;border:1.5px solid #2563eb;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#1e40af;">🚚 مبيعات وصرف اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#1d4ed8;">${b.ordersEnriched.length} طلبية (${fmtMoney(b.totalOrdersAmountToday)})</div>
      </div>
      <div style="background:#ecfdf5;border:1.5px solid #059669;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#065f46;">💵 التحصيلات + الهوالك اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#047857;">${fmtMoney(+(b.clientCollectionsEgp + b.scrapTodayEgp).toFixed(2))}</div>
      </div>
      <div style="background:#fef2f2;border:1.5px solid #dc2626;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#991b1b;">💸 كل المصروفات اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#dc2626;">${fmtMoney(b.totalAllExpensesToday)}</div>
      </div>
      <div style="background:#f8fafc;border:1.5px solid #64748b;border-radius:8px;padding:7px;">
        <div style="font-size:9.5px;font-weight:800;color:#334155;">👷 العمالة اليوم</div>
        <div style="font-size:13px;font-weight:900;color:#0f172a;">حضور: ${b.presentWorkers} | غياب: ${b.absentWorkers} | إضافي: ${b.totalOtHoursToday} س</div>
      </div>
    </div>

    <!-- 3. DETAILED TABLES FOR EVERYTHING THAT HAPPENED ON THIS DAY -->
    <h3 style="margin:8px 0 4px 0;">🌲 1) التشغيل اليوم — الجذوع المشغّلة (${b.base.processedLogs.length} جذع | ${fmtNum(b.base.processedLogsVolM3, 3)} م³)${b.firewoodTodayEgp > 0 ? ` | 🔥 خشب حريق: ${fmtMoney(b.firewoodTodayEgp)}` : ''}:</h3>
    <table class="pdf-report-table">
      <thead><tr><th>السيريال</th><th>الحاوية</th><th>الرسالة / المورد</th><th>المقاس (طول×قطر)</th><th>التكعيب (م³)</th><th>بواسطة</th></tr></thead>
      <tbody>
        ${b.base.processedLogs.map(l => `
          <tr>
            <td><strong>${l.serialNumber}</strong></td>
            <td dir="ltr">${l.containerNumber || '—'}</td>
            <td style="text-align:right;">${l.supplierName || '—'}</td>
            <td>${l.lengthM || 0} م × ${l.diameterCm || 0} سم</td>
            <td><strong>${fmtNum(l.volumeM3 || 0, 3)} م³</strong></td>
            <td>${l.processedBy || '—'}</td>
          </tr>
        `).join('') || '<tr><td colspan="6">لم يتم تشغيل جذوع في هذا اليوم</td></tr>'}
      </tbody>
    </table>

    <h3 style="margin:8px 0 4px 0;">🪵 2) الإنتاج اليوم — دخول مخزن القشرة التامة (${fmtNum(b.base.producedSheets, 0)} قطعة | ${fmtNum(b.base.producedVolM3, 3)} م³):</h3>
    <table class="pdf-report-table">
      <thead><tr><th>التخانة والاتجاه</th><th>الجودة</th><th>المقاس</th><th>الكمية (قطعة)</th><th>الحجم (م³)</th><th>البيان / بواسطة</th></tr></thead>
      <tbody>
        ${b.base.prodDetails.map(p => `
          <tr>
            <td><strong>${p.thicknessMm || '—'} مم (${p.direction === 'sada' ? 'سدا' : 'قص'})</strong></td>
            <td><strong>${p.gradeCode || p.gradeName || '—'}</strong></td>
            <td>${p.lengthCm || 250}×${p.widthCm || 125}</td>
            <td style="color:${Number(p.sheetsCount) < 0 ? '#dc2626' : '#047857'};"><strong>${fmtNum(p.sheetsCount || 0, 0)}</strong></td>
            <td><strong>${fmtNum(p.volumeM3 || 0, 4)} م³</strong></td>
            <td style="text-align:right;">${p.note || p.performedBy || 'إنتاج يومي'}</td>
          </tr>
        `).join('') || '<tr><td colspan="6">لم يُسجّل إنتاج قشرة في هذا اليوم</td></tr>'}
      </tbody>
    </table>

    <h3 style="margin:8px 0 4px 0;">🚚 3) المبيعات وأذون الصرف والطبالي اليوم (${b.ordersEnriched.length} طلبية | ${fmtNum(b.totalOrdersSheetsToday, 0)} قطعة | ${fmtMoney(b.totalOrdersAmountToday)}):</h3>
    <table class="pdf-report-table">
      <thead><tr><th>رقم الطلبية</th><th>العميل</th><th>الأفرخ</th><th>القيمة</th><th>إذن داخلي / سيارة</th><th>المرحلة</th></tr></thead>
      <tbody>
        ${b.ordersEnriched.map(o => `
          <tr>
            <td><strong>${o.orderNumber}</strong></td>
            <td style="text-align:right;"><strong>${o.clientName || '—'}</strong></td>
            <td><strong>${fmtNum(o._m.sheets, 0)}</strong></td>
            <td><strong>${fmtMoney(o._m.amount)}</strong></td>
            <td>${o.carDispatchVoucher ? `${o.carDispatchVoucher.internalVoucherNo || '—'} / سيارة ${o.carDispatchVoucher.carPlateNumber || '—'}` : '—'}</td>
            <td>${_execOrderStageAr(o.stage || o.status)}</td>
          </tr>
        `).join('') || '<tr><td colspan="6">لا توجد طلبيات أو أذون صرف في هذا اليوم</td></tr>'}
      </tbody>
    </table>

    <h3 style="margin:8px 0 4px 0;">💵 4) التحصيلات وإيرادات الهوالك اليوم (${fmtMoney(+(b.clientCollectionsEgp + b.scrapTodayEgp).toFixed(2))}):</h3>
    <table class="pdf-report-table">
      <thead><tr><th>المصدر</th><th>العميل / الصنف</th><th>الطريقة / المستند</th><th>البيان</th><th>المبلغ (+)</th></tr></thead>
      <tbody>
        ${[
          ...b.clientCollectionTxs.map(t => `
            <tr>
              <td>💳 تحصيل عميل</td>
              <td style="text-align:right;"><strong>${t.partnerName || '—'}</strong></td>
              <td>${t.paymentMethod || '—'} ${t.voucherNo ? `(${t.voucherNo})` : ''}</td>
              <td style="text-align:right;">${t.description || '—'}</td>
              <td style="color:#047857;"><strong>${fmtMoney(t.paidAmount || 0)}</strong></td>
            </tr>
          `),
          ...b.scrapTodayTxs.map(t => `
            <tr>
              <td>♻️ بيع هوالك</td>
              <td style="text-align:right;"><strong>${t.scrapCategoryLabel || 'هوالك'}</strong></td>
              <td>${t.quantityKg ? fmtNum(t.quantityKg, 0) + ' كجم' : '—'}</td>
              <td style="text-align:right;">${t.notes || t.description || '—'}</td>
              <td style="color:#047857;"><strong>${fmtMoney(t.amount || 0)}</strong></td>
            </tr>
          `),
          ...b.palletDepTxs.map(t => `
            <tr>
              <td>🛡️ تأمين طبالي</td>
              <td style="text-align:right;"><strong>${t.partnerName || '—'}</strong></td>
              <td>${t.type === 'pallet_deposit_refund' ? 'رد تأمين (−)' : 'استلام تأمين (+)'}</td>
              <td style="text-align:right;">${t.description || '—'}</td>
              <td style="color:${t.type === 'pallet_deposit_refund' ? '#dc2626' : '#0369a1'};"><strong>${fmtMoney(t.paidAmount || t.totalAmount || 0)}</strong></td>
            </tr>
          `)
        ].join('') || '<tr><td colspan="5">لا توجد تحصيلات أو مبيعات هوالك في هذا اليوم</td></tr>'}
      </tbody>
    </table>

    <h3 style="margin:8px 0 4px 0;">💸 5) جميع المصروفات اليوم (خزينة + إداري + شركاء + بنك/فيزا — الإجمالي: ${fmtMoney(b.totalAllExpensesToday)}):</h3>
    <table class="pdf-report-table">
      <thead><tr><th>المصدر</th><th>البند</th><th>البيان</th><th>بواسطة</th><th>المبلغ (−)</th></tr></thead>
      <tbody>
        ${unifiedExpenses.map(e => `
          <tr>
            <td><strong>${e.src}</strong></td>
            <td>${e.cat}</td>
            <td style="text-align:right;">${e.desc}</td>
            <td>${e.by}</td>
            <td style="color:#dc2626;"><strong>${fmtMoney(e.amt)}</strong></td>
          </tr>
        `).join('') || '<tr><td colspan="5">لا توجد مصروفات مسجلة في هذا اليوم</td></tr>'}
      </tbody>
      ${unifiedExpenses.length > 0 ? `
        <tfoot>
          <tr style="background:#fee2e2;font-weight:900;">
            <td colspan="4">إجمالي مصروفات يوم ${b.date} (${unifiedExpenses.length} حركة)</td>
            <td style="color:#dc2626;">${fmtMoney(b.totalAllExpensesToday)}</td>
          </tr>
        </tfoot>
      ` : ''}
    </table>

    ${b.monthBe ? `
      <div style="margin-top:8px;padding:8px 10px;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:8px;font-size:10.5px;font-weight:800;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <span>⚖️ تقدم شهر ${b.monthBe.monthStr} نحو التعادل: <strong>جذوع ${fmtNum(b.monthBe.operatedLogsM3, 1)} / ${b.monthBe.cfg?.targetMonthlyRawLogsM3 || 120} م³ (${b.monthBe.logsBreakEvenPct}%)</strong></span>
        <span>صافي مصاريف الشهر: <strong>${fmtMoney(b.monthBe.netMonthlyExpensesAfterScrap)} / ${fmtMoney(b.monthBe.cfg?.targetMonthlyExpenseEgp || 540000)}</strong></span>
        <span>أعلى مديونية: <strong>${b.topDebtors[0] ? `${b.topDebtors[0].name} (${fmtMoney(b.topDebtors[0].netDebt)})` : '—'}</strong></span>
      </div>
    ` : ''}
  `;
}

function openExecutiveDailyBriefingModal(dateOverride = '') {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) {
    alert('⛔ شاشة ملخص اليوم الشامل متاحة للشركاء ومدير الحسابات فقط.');
    return;
  }
  _execDailyBriefingDate = dateOverride || _execDailyBriefingDate || todayStr();
  const b = computeExecutiveDailyBriefing(_execDailyBriefingDate);
  const prevDay = _execShiftDateStr(_execDailyBriefingDate, -1);
  const nextDay = _execShiftDateStr(_execDailyBriefingDate, 1);

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1080px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #0284c7;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0369a1;font-size:1.12rem;">
              ⚡ ملخص اليوم الشامل في دقيقة واحدة — يوم ${_execDailyBriefingDate}
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              السيولة الآن + تشغيل الجذوع + الإنتاج + المبيعات والسيارات + التحصيلات والهوالك + كل المصروفات + العمالة
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm btn-outline" onclick="openExecutiveDailyBriefingModal('${prevDay}')">◀ أمس</button>
            <input type="date" class="form-control" style="width:auto;font-weight:900;padding:4px 8px;" value="${_execDailyBriefingDate}" onchange="handleSafeDateFilterChange(this, (v) => openExecutiveDailyBriefingModal(v))" />
            <button type="button" class="btn btn-sm btn-outline" onclick="openExecutiveDailyBriefingModal('${todayStr()}')">اليوم</button>
            ${nextDay <= todayStr() ? `<button type="button" class="btn btn-sm btn-outline" onclick="openExecutiveDailyBriefingModal('${nextDay}')">التالي ▶</button>` : ''}
            <button type="button" class="btn btn-sm btn-primary" onclick="printExecutiveDailyBriefingPdf('${_execDailyBriefingDate}')">🖨️ طباعة PDF</button>
            <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:800;" onclick="sendReportViaWhatsAppImage(() => printExecutiveDailyBriefingPdf('${_execDailyBriefingDate}'))">🖼️ واتساب صورة</button>
            <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:800;" onclick="sendReportViaWhatsApp(() => printExecutiveDailyBriefingPdf('${_execDailyBriefingDate}'))">📄 واتساب PDF</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>
        <div style="font-size:0.85rem;">
          ${buildExecutiveDailyBriefingBodyHtml(b)}
        </div>
      </div>
    </div>
  `;
}

function printExecutiveDailyBriefingPdf(dateStr = '') {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) return;
  const targetDate = dateStr || _execDailyBriefingDate || todayStr();
  const b = computeExecutiveDailyBriefing(targetDate);
  if (typeof triggerOfficialReportPdf === 'function') {
    triggerOfficialReportPdf(
      `⚡ ملخص اليوم الشامل للشركاء — يوم ${targetDate}`,
      `تشغيل: ${b.base.processedLogs.length} جذع (${fmtNum(b.base.processedLogsVolM3, 2)} م³) | إنتاج: ${fmtNum(b.base.producedSheets, 0)} قطعة | مبيعات: ${fmtMoney(b.totalOrdersAmountToday)} | تحصيلات: ${fmtMoney(b.clientCollectionsEgp)} | مصروفات: ${fmtMoney(b.totalAllExpensesToday)}`,
      buildExecutiveDailyBriefingBodyHtml(b),
      false
    );
  }
}


// ============================================================================
// 4) PARTNER SALARY / CURRENT ACCOUNT PARITY ALERT (تنبيه تعادل جاري الشركاء — v225)
// - Baseline = 2026-12-12T09:30:00.000Z (both partners are 100% equal up to this moment).
// - Tracks ONLY new partner current/salary withdrawals recorded from Accounts after baseline.
// - Zero manual reset button: alert clears AUTOMATICALLY only when the matching amount is
//   officially entered in Accounts for the other partner!
// - Visible exclusively to Partners & Accounts Manager ONLY.
// ============================================================================
const PARTNER_SALARY_PARITY_BASELINE_ISO = '2026-12-12T09:30:00.000Z';
const PARTNER_SALARY_PARITY_BASELINE_LABEL = '2026-12-12';

function _isRecordAfterPartnerParityBaseline(rec) {
  if (!rec) return false;
  const ts = String(rec.createdAt || '').trim();
  if (ts) return ts >= PARTNER_SALARY_PARITY_BASELINE_ISO;
  const d = String(rec.date || '').slice(0, 10);
  return d > PARTNER_SALARY_PARITY_BASELINE_LABEL;
}

function _detectPartnerKeyFromText(text = '') {
  const s = String(text || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  if (/وهدان/.test(s)) return 'wahdan';
  if (/عبد\s*المنعم|عبدالمنعم/.test(s)) return 'abdelmonem';
  return '';
}

function computePartnerSalaryParityAlert() {
  let abdelmonemTotal = 0;
  let wahdanTotal = 0;
  const abdelmonemRows = [];
  const wahdanRows = [];

  const pushEntry = (partnerKey, source, date, amount, desc) => {
    const amt = +Math.max(0, Number(amount || 0)).toFixed(2);
    if (!(amt > 0)) return;
    if (partnerKey === 'wahdan') {
      wahdanTotal = +(wahdanTotal + amt).toFixed(2);
      wahdanRows.push({ source, date: String(date || '').slice(0, 10), amount: amt, desc: desc || '' });
    } else if (partnerKey === 'abdelmonem') {
      abdelmonemTotal = +(abdelmonemTotal + amt).toFixed(2);
      abdelmonemRows.push({ source, date: String(date || '').slice(0, 10), amount: amt, desc: desc || '' });
    }
  };

  // 1) Accounts Manager Treasury outflows marked as جاري شركاء (partners_current)
  (state?.accountsTreasuryTransactions || []).forEach(tx => {
    if (!tx || tx.direction !== 'out' || tx.analysisKey !== 'partners_current') return;
    if (!_isRecordAfterPartnerParityBaseline(tx)) return;
    const pk = (tx.partnerKey === 'wahdan' || tx.partnerKey === 'abdelmonem')
      ? tx.partnerKey
      : _detectPartnerKeyFromText(`${tx.partnerName || ''} ${tx.description || ''}`);
    if (pk) pushEntry(pk, 'خزينة الحسابات', tx.date, tx.amount, tx.description || 'جاري شركاء');
  });

  // 2) Partner Custody outflows converted to جاري شركاء (to_partners_current or explicit جاري شركاء / راتب الشريك)
  const countedPcIds = new Set();
  (state?.partnerCustodyTransactions || []).forEach(tx => {
    if (!tx || tx.direction !== 'out') return;
    if (!_isRecordAfterPartnerParityBaseline(tx)) return;
    const isPartnerSalary = tx.txType === 'to_partners_current'
      || /جاري\s*شركاء|راتب\s*الشريك|راتب\s*شهر/.test(String(tx.description || ''));
    if (!isPartnerSalary) return;
    const pk = (tx.partnerKey === 'wahdan' || tx.partnerKey === 'abdelmonem')
      ? tx.partnerKey
      : _detectPartnerKeyFromText(`${tx.partnerName || ''} ${tx.description || ''}`);
    if (pk) {
      if (tx.id) countedPcIds.add(tx.id);
      pushEntry(pk, 'عهدة الشريك', tx.date, tx.amount, tx.description || tx.txTypeLabel || 'جاري شركاء');
    }
  });

  // 3) Accounts Manager direct expenses for partners_current (skip those already linked to partnerCustodyTransactions to prevent double-counting!)
  (state?.accountsManagerExpenses || []).forEach(e => {
    if (!e || e.categoryKey !== 'partners_current' || e.partnerTxType === 'deposit') return;
    if (e.linkedPartnerCustodyTxId && countedPcIds.has(e.linkedPartnerCustodyTxId)) return;
    if (!_isRecordAfterPartnerParityBaseline(e)) return;
    const pk = e.partnerRoleKey === 'projects_manager' ? 'wahdan' : (e.partnerRoleKey === 'ceo' ? 'abdelmonem' : _detectPartnerKeyFromText(e.notes || ''));
    if (pk) pushEntry(pk, 'حسابات الشركاء', e.date, e.amount, e.notes || 'جاري شركاء');
  });

  // 4) Direct Company Bank transactions explicitly marked as جاري شركاء
  (state?.companyBankDirectTransactions || []).forEach(tx => {
    if (!tx || tx.direction !== 'out') return;
    if (!_isRecordAfterPartnerParityBaseline(tx)) return;
    const isPartnerSalary = tx.targetType === 'partners_current' || /جاري\s*شركاء/.test(`${tx.description || ''} ${tx.targetName || ''}`);
    if (!isPartnerSalary) return;
    const pk = _detectPartnerKeyFromText(`${tx.targetName || ''} ${tx.description || ''}`);
    if (pk) pushEntry(pk, `بنك (${tx.bankName || 'الشركة'})`, tx.date, tx.amount, tx.description || 'جاري شركاء');
  });

  const diff = +(abdelmonemTotal - wahdanTotal).toFixed(2);
  const absDiff = +Math.abs(diff).toFixed(2);
  const isBalanced = absDiff < 0.01;

  const paidMorePartnerName = diff > 0 ? 'م. عبد المنعم' : (diff < 0 ? 'م. محمد وهدان' : '');
  const owedPartnerName = diff > 0 ? 'م. محمد وهدان' : (diff < 0 ? 'م. عبد المنعم' : '');
  const owedPartnerKey = diff > 0 ? 'wahdan' : (diff < 0 ? 'abdelmonem' : '');

  return {
    baselineIso: PARTNER_SALARY_PARITY_BASELINE_ISO,
    baselineDate: PARTNER_SALARY_PARITY_BASELINE_LABEL,
    abdelmonemTotal,
    wahdanTotal,
    abdelmonemRows,
    wahdanRows,
    diff,
    absDiff,
    isBalanced,
    paidMorePartnerName,
    owedPartnerName,
    owedPartnerKey
  };
}

function renderPartnerSalaryParityAlertBannerHtml() {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) return '';
  const p = computePartnerSalaryParityAlert();
  if (p.isBalanced) return '';

  return `
    <div class="card" style="padding:12px 16px;margin-bottom:12px;border:2px solid #dc2626;background:linear-gradient(135deg,rgba(220,38,38,0.10),rgba(245,158,11,0.10));">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="flex:1;min-width:260px;">
          <div style="font-weight:900;color:#991b1b;font-size:0.95rem;">
            👑⚖️ تنبيه تعادل جاري الشركاء (تذكير لحين صرف المستحق للشريك الآخر):
          </div>
          <div style="font-size:0.86rem;font-weight:800;color:var(--text-main);margin-top:4px;line-height:1.55;">
            تم تسجيل صرف <strong>جاري شركاء</strong> لـ <strong style="color:#0369a1;">${p.paidMorePartnerName}</strong> بمبلغ يزيد بـ <strong style="color:#dc2626;font-size:0.96rem;">${fmtMoney(p.absDiff)}</strong> عن <strong style="color:#047857;">${p.owedPartnerName}</strong> (اعتباراً من ${p.baselineDate}).
            <br/>
            🔔 <strong>يستحق ${p.owedPartnerName} صرف مبلغ ${fmtMoney(p.absDiff)} كـ «جاري شركاء» من الحسابات</strong> — وسيختفي هذا التنبيه تلقائياً فور تسجيل نفس المبلغ في الحسابات.
          </div>
          <div style="font-size:0.76rem;color:var(--text-muted);font-weight:800;margin-top:4px;">
            إجمالي المسجل منذ ${p.baselineDate}: م. عبد المنعم = <strong>${fmtMoney(p.abdelmonemTotal)}</strong> | م. محمد وهدان = <strong>${fmtMoney(p.wahdanTotal)}</strong> | الفرق المستحق = <strong style="color:#dc2626;">${fmtMoney(p.absDiff)}</strong>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-primary" style="background:#b45309;border-color:#b45309;font-weight:900;" onclick="openAccountsManagerBreakEvenWindowModal('treasury_settlement')">
            💰 فتح خزينة الحسابات
          </button>
          <button type="button" class="btn btn-sm btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="openAccountsManagerBreakEvenWindowModal('partner_custody')">
            👑 فتح عهد الشركاء
          </button>
        </div>
      </div>
    </div>
  `;
}

function notifyPartnerSalaryParityAfterTxSave() {
  if (!canAccessExecutivePnlAndBriefing(currentUser)) return;
  const p = computePartnerSalaryParityAlert();
  if (typeof showToast !== 'function') return;
  if (p.isBalanced) {
    showToast('✅⚖️ تم تحقيق تعادل جاري الشركاء (الفرق = 0 ج.م) — تم إيقاف التنبيه تلقائياً!', 'success');
  } else {
    showToast(`👑⚖️ تذكير تعادل جاري الشركاء: يستحق ${p.owedPartnerName} صرف مبلغ ${fmtMoney(p.absDiff)} لتحقيق التعادل!`, 'warning');
  }
}


// ============================================================================
// 5) WEEKLY AUTOMATED EMAIL REPORT CONFIG UI (إدارة إيميلات التقرير الأسبوعي — v226)
// - Exclusively editable by Partners (م. عبد المنعم و م. محمد وهدان) ONLY.
// - Reads/writes factoryInfo.weeklyEmailReportConfig directly to Firebase so
//   GitHub Actions Cloud Scheduler automatically picks up any added/edited/removed
//   emails every Thursday at 4:00 PM Cairo time (even when all devices are OFF!).
// ============================================================================
const DEFAULT_WEEKLY_EMAIL_CONFIG = {
  enabled: true,
  senderEmail: 'm.m.h.wahdan@gmail.com',
  scheduleLabel: 'كل يوم خميس الساعة 4:00 عصراً بتوقيت القاهرة (أوتوماتيك من السحابة حتى لو الأجهزة مغلقة)',
  recipients: [
    { id: 'wmail-abdelmonem', name: 'م. عبد المنعم', email: 'abdulmoneim.sobeh@gmail.com', active: true },
    { id: 'wmail-wahdan', name: 'م. محمد وهدان', email: 'm.m.h.wahdan@gmail.com', active: true }
  ]
};

function getWeeklyEmailReportConfigSafe() {
  const raw = state?.factoryInfo?.weeklyEmailReportConfig;
  if (!raw || typeof raw !== 'object') {
    return JSON.parse(JSON.stringify(DEFAULT_WEEKLY_EMAIL_CONFIG));
  }
  const recs = Array.isArray(raw.recipients) && raw.recipients.length > 0
    ? raw.recipients.filter(Boolean).map((r, i) => ({
        id: r.id || `wmail-${i + 1}`,
        name: String(r.name || '').trim() || 'مستلم',
        email: String(r.email || '').trim(),
        active: r.active !== false
      }))
    : JSON.parse(JSON.stringify(DEFAULT_WEEKLY_EMAIL_CONFIG.recipients));
  return {
    enabled: raw.enabled !== false,
    senderEmail: String(raw.senderEmail || DEFAULT_WEEKLY_EMAIL_CONFIG.senderEmail).trim(),
    scheduleLabel: raw.scheduleLabel || DEFAULT_WEEKLY_EMAIL_CONFIG.scheduleLabel,
    recipients: recs,
    updatedAt: raw.updatedAt || '',
    updatedBy: raw.updatedBy || ''
  };
}

function _saveWeeklyEmailConfig(cfg, auditMsg) {
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.weeklyEmailReportConfig = {
    ...cfg,
    updatedAt: now,
    updatedBy: currentUser?.name || 'الشركاء'
  };
  state.factoryInfo.updatedAt = now;
  saveState(auditMsg);
}

function openWeeklyEmailReportConfigModal() {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) {
    alert('⛔ إدارة إيميلات التقرير الأسبوعي التلقائي حصرية للشركاء (م. عبد المنعم و م. محمد وهدان) فقط.');
    return;
  }
  const cfg = getWeeklyEmailReportConfigSafe();
  const activeCount = cfg.recipients.filter(r => r.active).length;
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:780px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="border-bottom:2.5px solid #0284c7;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0369a1;font-size:1.1rem;">
              📧⏰ إعدادات التقرير الأسبوعي التلقائي بالإيميل (كل خميس 4:00 عصراً)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              يعمل أوتوماتيكياً من السحابة حتى لو جميع أجهزة الكمبيوتر والموبايلات مغلقة — يمكنك إضافة أو تعديل أو حذف أي إيميل في أي وقت
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>

        <div style="background:${cfg.enabled ? 'rgba(5,150,105,0.09)' : 'rgba(220,38,38,0.09)'};border:1.5px solid ${cfg.enabled ? '#059669' : '#dc2626'};border-radius:10px;padding:10px 12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-weight:900;color:${cfg.enabled ? '#047857' : '#991b1b'};font-size:0.9rem;">
              ${cfg.enabled ? '✅ الإرسال الأسبوعي التلقائي مفعّل — كل يوم خميس الساعة 4:00 عصراً بتوقيت القاهرة' : '⏸️ الإرسال الأسبوعي التلقائي متوقف مؤقتاً'}
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              إيميل الإرسال: <strong dir="ltr">${cfg.senderEmail}</strong> | عدد المستلمين المفعّلين: <strong>${activeCount}</strong>
            </small>
          </div>
          <button type="button" class="btn btn-sm ${cfg.enabled ? 'btn-danger' : 'btn-success'}" style="font-weight:900;" onclick="toggleWeeklyEmailReportEnabled()">
            ${cfg.enabled ? '⏸️ إيقاف مؤقت' : '▶️ تفعيل الإرسال'}
          </button>
        </div>

        <!-- Recipients List -->
        <div style="margin-bottom:14px;">
          <div style="font-weight:900;font-size:0.9rem;color:var(--text-main);margin-bottom:6px;">
            👥 قائمة الإيميلات المستلمة للتقرير الأسبوعي (${cfg.recipients.length}):
          </div>
          <div class="table-responsive">
            <table style="font-size:0.84rem;" data-no-auto-total="1">
              <thead>
                <tr><th>الاسم / الصفة</th><th>البريد الإلكتروني</th><th>الحالة</th><th>إجراءات</th></tr>
              </thead>
              <tbody>
                ${cfg.recipients.map(r => `
                  <tr>
                    <td><strong>${r.name}</strong></td>
                    <td dir="ltr" style="font-weight:800;color:#0369a1;">${r.email}</td>
                    <td>${r.active ? '<span class="badge badge-success">✅ مفعّل</span>' : '<span class="badge badge-warning">⏸️ موقوف</span>'}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-sm btn-outline" onclick="toggleWeeklyEmailRecipient('${r.id}')">${r.active ? 'إيقاف' : 'تفعيل'}</button>
                      <button type="button" class="btn btn-sm btn-accent" onclick="editWeeklyEmailRecipient('${r.id}')">✏️ تعديل</button>
                      <button type="button" class="btn btn-sm btn-danger" onclick="deleteWeeklyEmailRecipient('${r.id}')">🗑️ حذف</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Add New Recipient Form -->
        <form onsubmit="submitAddWeeklyEmailRecipient(event)" style="background:var(--bg-elevated);border:1.5px solid var(--border-color);border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <div style="font-weight:900;font-size:0.86rem;color:#0369a1;margin-bottom:8px;">➕ إضافة إيميل جديد لاستلام التقرير الأسبوعي:</div>
          <div style="display:grid;grid-template-columns:1fr 1.3fr auto;gap:8px;align-items:end;">
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">الاسم (مثال: مدير الحسابات)</label>
              <input id="wmail-new-name" type="text" class="form-control" placeholder="اسم المستلم..." required />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">البريد الإلكتروني (Email)</label>
              <input id="wmail-new-email" type="email" dir="ltr" class="form-control" placeholder="example@gmail.com" required />
            </div>
            <button type="submit" class="btn btn-primary" style="font-weight:900;">➕ إضافة</button>
          </div>
        </form>

        <!-- Sender Email Update -->
        <form onsubmit="submitUpdateWeeklyEmailSender(event)" style="background:var(--bg-card);border:1px dashed #64748b;border-radius:10px;padding:10px 12px;">
          <div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap;">
            <div class="form-group" style="margin:0;flex:1;min-width:240px;">
              <label style="font-size:0.75rem;font-weight:800;">📤 إيميل الإرسال الرئيسي (Gmail Sender):</label>
              <input id="wmail-sender-input" type="email" dir="ltr" class="form-control" value="${cfg.senderEmail}" required />
            </div>
            <button type="submit" class="btn btn-sm btn-outline" style="font-weight:900;">💾 تحديث إيميل الإرسال</button>
          </div>
          <small style="color:var(--text-muted);display:block;margin-top:5px;">
            ملاحظة: عند تغيير إيميل الإرسال نفسه، يجب تحديث كلمة مرور التطبيقات (GMAIL_APP_PASSWORD) في إعدادات GitHub Secrets. أما إضافة/تعديل المستلمين أعلاه فيعمل تلقائياً فوراً بدون أي إعداد إضافي!
          </small>
        </form>
      </div>
    </div>
  `;
}

function toggleWeeklyEmailReportEnabled() {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const cfg = getWeeklyEmailReportConfigSafe();
  cfg.enabled = !cfg.enabled;
  _saveWeeklyEmailConfig(cfg, `📧 ${cfg.enabled ? 'تفعيل' : 'إيقاف'} التقرير الأسبوعي التلقائي بالإيميل بواسطة ${currentUser?.name}`);
  openWeeklyEmailReportConfigModal();
}

function submitAddWeeklyEmailRecipient(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const name = (document.getElementById('wmail-new-name')?.value || '').trim();
  const email = (document.getElementById('wmail-new-email')?.value || '').trim().toLowerCase();
  if (!name || !email || !email.includes('@')) {
    alert('⚠️ يرجى إدخال اسم وبريد إلكتروني صحيح.');
    return;
  }
  const cfg = getWeeklyEmailReportConfigSafe();
  if (cfg.recipients.some(r => r.email.toLowerCase() === email)) {
    alert('⚠️ هذا البريد الإلكتروني مضاف بالفعل في القائمة.');
    return;
  }
  cfg.recipients.push({ id: typeof uid === 'function' ? uid('wmail') : `wmail-${Date.now()}`, name, email, active: true });
  _saveWeeklyEmailConfig(cfg, `📧➕ إضافة مستلم جديد للتقرير الأسبوعي (${name} — ${email}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`✅ تمت إضافة ${name} (${email}) لقائمة التقرير الأسبوعي!`, 'success');
  openWeeklyEmailReportConfigModal();
}

function toggleWeeklyEmailRecipient(recId) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const cfg = getWeeklyEmailReportConfigSafe();
  const r = cfg.recipients.find(x => x.id === recId);
  if (!r) return;
  r.active = !r.active;
  _saveWeeklyEmailConfig(cfg, `📧 ${r.active ? 'تفعيل' : 'إيقاف'} استلام التقرير الأسبوعي لـ (${r.name} — ${r.email})`);
  openWeeklyEmailReportConfigModal();
}

function editWeeklyEmailRecipient(recId) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const cfg = getWeeklyEmailReportConfigSafe();
  const r = cfg.recipients.find(x => x.id === recId);
  if (!r) return;
  const newName = prompt('✏️ تعديل اسم المستلم:', r.name);
  if (newName === null) return;
  const newEmail = prompt('📧 تعديل البريد الإلكتروني:', r.email);
  if (newEmail === null) return;
  const cleanEmail = String(newEmail).trim().toLowerCase();
  if (!cleanEmail.includes('@')) {
    alert('⚠️ بريد إلكتروني غير صالح.');
    return;
  }
  r.name = String(newName).trim() || r.name;
  r.email = cleanEmail;
  _saveWeeklyEmailConfig(cfg, `📧✏️ تعديل بيانات مستلم التقرير الأسبوعي (${r.name} — ${r.email})`);
  openWeeklyEmailReportConfigModal();
}

function deleteWeeklyEmailRecipient(recId) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const cfg = getWeeklyEmailReportConfigSafe();
  const r = cfg.recipients.find(x => x.id === recId);
  if (!r) return;
  if (!confirm(`🗑️ هل تريد حذف (${r.name} — ${r.email}) من قائمة التقرير الأسبوعي؟`)) return;
  cfg.recipients = cfg.recipients.filter(x => x.id !== recId);
  _saveWeeklyEmailConfig(cfg, `📧🗑️ حذف (${r.name} — ${r.email}) من قائمة التقرير الأسبوعي`);
  openWeeklyEmailReportConfigModal();
}

function submitUpdateWeeklyEmailSender(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const email = (document.getElementById('wmail-sender-input')?.value || '').trim().toLowerCase();
  if (!email.includes('@')) {
    alert('⚠️ يرجى إدخال بريد إلكتروني صحيح.');
    return;
  }
  const cfg = getWeeklyEmailReportConfigSafe();
  cfg.senderEmail = email;
  _saveWeeklyEmailConfig(cfg, `📧 تحديث إيميل الإرسال الرئيسي للتقرير الأسبوعي إلى (${email})`);
  if (typeof showToast === 'function') showToast(`✅ تم حفظ إيميل الإرسال (${email})`, 'success');
  openWeeklyEmailReportConfigModal();
}
