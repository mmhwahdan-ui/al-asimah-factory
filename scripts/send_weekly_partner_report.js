#!/usr/bin/env node
// ============================================================================
// AL-ASIMAH FACTORY — AUTOMATED WEEKLY + MONTH-TO-DATE FULL PDF & JSON BACKUP (v228)
// Runs on GitHub Actions every Thursday at 4:00 PM Africa/Cairo time
// EVEN WHEN ALL COMPUTERS AND PHONES ARE COMPLETELY OFF!
//
// Delivers TWO official attachments to all active Partner emails:
//  1) Al-Asimah_Weekly_Full_Report_YYYY-MM-DD.pdf (9 standalone A4 pages):
//     Page 1: Weekly Summary (Sat -> Thu) + Weekly Orders + Weekly 4-Cat Scrap
//     Page 2: Month-to-Date Summary (1st of Month -> Thu) + Weekly vs MTD Comparison + Break-Even + Accrual Profit
//     Page 3: Financial Position (All 6 Banks + All Vaults/Custodies + FX + Finished Stock + Raw Shipments)
//     Page 4: All Clients Accounts & Net Debts (with Totals Row)
//     Page 5: Wooden Pallets Debt & Independent Pallet Deposit Vault (with Totals Row)
//     Page 6: Accounts Manager Treasury Settlement (Open + Closed Archive)
//     Page 7: Eng. Abdelmonem Custody Settlement (Standalone Page)
//     Page 8: Eng. Mohamed Wahdan Custody Settlement (Standalone Page)
//     Page 9: Admin Manager Custody (Open + Closed Archive) + Workers Attendance/Earnings MTD
//  2) Al-Asimah_Full_Backup_YYYY-MM-DD.json:
//     Complete 100% restorable snapshot of the live Firebase database!
// ============================================================================

const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const FIREBASE_URL = process.env.FIREBASE_URL || 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean.json';
const DEFAULT_SENDER = process.env.GMAIL_SENDER || 'm.m.h.wahdan@gmail.com';
const DEFAULT_RECIPIENTS = [
  { name: 'م. عبد المنعم', email: 'abdulmoneim.sobeh@gmail.com', active: true },
  { name: 'م. محمد وهدان', email: 'm.m.h.wahdan@gmail.com', active: true }
];

const IS_DRY_RUN = process.argv.includes('--dry-run');
const IS_FORCE_RUN = process.argv.includes('--force') || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';

function getCairoParts(dateObj = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false
  });
  const parts = {};
  for (const p of fmt.formatToParts(dateObj)) parts[p.type] = p.value;
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday
  };
}

function shiftYmd(ymd, deltaDays) {
  const dt = new Date(`${ymd}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function fmtNum(n, dec = 2) {
  const v = Number(n || 0);
  if (!Number.isFinite(v)) return '0';
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });
}

function fmtMoney(n) {
  return `${fmtNum(n, 2)} ج.م`;
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fetchRawUtf8(urlStr) {
  return new Promise((resolve, reject) => {
    https.get(urlStr, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} fetching Firebase`));
        return;
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject);
  });
}

function getOrderMetrics(o) {
  const items = Array.isArray(o?.items) ? o.items : [];
  const sheets = Number(o?.totalSheetsCount ?? o?.totalSheets ?? items.reduce((s, it) => s + Number(it?.sheetsCount || 0), 0)) || 0;
  const volM3 = +(Number(o?.totalVolumeM3 ?? items.reduce((s, it) => s + Number(it?.volumeM3 || 0), 0)) || 0).toFixed(4);
  const gross = items.reduce((s, it) => s + Number(it?.totalItemAmount ?? (Number(it?.sheetsCount || 0) * Number(it?.unitPrice || 0))), 0);
  let amt = Number(o?.netTotalAmount ?? o?.finalAmount ?? o?.totalAmount);
  if (!Number.isFinite(amt) || amt <= 0) {
    amt = Math.max(0, gross - Number(o?.discountAmount || 0) + Number(o?.deliveryCost || 0));
  }
  return { sheets: Math.round(sheets), volM3, amount: +amt.toFixed(2) };
}

function isPalletDepositTx(tx) {
  if (!tx) return false;
  return tx.type === 'pallet_deposit_payment' || tx.type === 'pallet_deposit_refund' || tx.type === 'pallet_deposit_charge' || Boolean(tx.isPalletDeposit);
}

function detectExplicitPriorMonth(text = '', txDateStr = '', currentMonthStr = '') {
  const norm = String(text || '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
  if (!/(?:عن\s*شهر|لشهر|راتب\s*شهر|مرتبات.*شهر|مرتب\s*شهر)/.test(norm)) return false;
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
  let found = 0;
  for (const [mNum, re] of monthMap) {
    if (re.test(norm)) { found = mNum; break; }
  }
  if (!found) return false;
  const curMo = Number(String(currentMonthStr || txDateStr).slice(5, 7));
  return found !== curMo;
}

function resolveLogoDataUrl(d) {
  if (d?.factoryInfo?.logoDataUrl && String(d.factoryInfo.logoDataUrl).startsWith('data:image/')) {
    return d.factoryInfo.logoDataUrl;
  }
  try {
    const svgPath = path.join(__dirname, '..', 'icons', 'logo.svg');
    if (fs.existsSync(svgPath)) return `data:image/svg+xml;base64,${fs.readFileSync(svgPath).toString('base64')}`;
    const pngPath = path.join(__dirname, '..', 'icons', 'icon-192.png');
    if (fs.existsSync(pngPath)) return `data:image/png;base64,${fs.readFileSync(pngPath).toString('base64')}`;
  } catch (_) {}
  return '';
}

function computePeriodActivity(d, startYmd, endYmd, contUnitCost, excludePriorMonthPayroll = false) {
  const monthStr = endYmd.slice(0, 7);
  const inRange = (raw) => {
    const y = String(raw || '').slice(0, 10);
    return y >= startYmd && y <= endYmd;
  };

  // Logs operated
  const logs = (d.logItems || []).filter(Boolean);
  const pLogs = logs.filter(l => l.status === 'processed' && inRange(l.processedAt || l.updatedAt));
  const logsVolM3 = +pLogs.reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(3);
  const logsCostEgp = +pLogs.reduce((s, l) => s + (Number(l.volumeM3 || 0) * (contUnitCost.get(l.containerId) || 0)), 0).toFixed(2);
  const pricedLogsM3 = pLogs.reduce((s, l) => s + ((contUnitCost.get(l.containerId) || 0) > 0 ? Number(l.volumeM3 || 0) : 0), 0);
  const avgLogCostPerM3 = pricedLogsM3 > 0 ? +(logsCostEgp / pricedLogsM3).toFixed(2) : 10926.56;

  // Finished veneer production (net of rework pulls)
  const wms = (d.warehouseMovements || []).filter(Boolean);
  const prodMovs = wms.filter(m =>
    m.warehouseType === 'finished_veneers' &&
    ((m.direction === 'in' && m.movementCategory !== 'sales_return_in') || m.movementCategory === 'rework') &&
    inRange(m.operationDate || m.date || m.updatedAt)
  );
  let prodSheets = 0;
  let prodVolM3 = 0;
  for (const m of prodMovs) {
    const sh = Number(m.sheetsCount || 0);
    const lM = Number(m.lengthCm || 250) / 100;
    const wM = Number(m.widthCm || 125) / 100;
    const thkMatch = String(m.itemSummary || '').match(/تخانة\s*(\d+(?:\.\d+)?)/);
    const thkMm = Number(m.thicknessMm || (thkMatch ? thkMatch[1] : 1.5));
    const vol = Number(m.volumeM3 || ((thkMm / 1000) * lM * wM * sh));
    if (m.movementCategory === 'rework') {
      const good = Number(m.reworkGoodSheets || 0);
      const netDelta = -(sh - good);
      prodSheets += netDelta;
      prodVolM3 += (thkMm / 1000) * lM * wM * netDelta;
    } else {
      prodSheets += sh;
      prodVolM3 += vol;
    }
  }
  prodSheets = Math.round(prodSheets);
  prodVolM3 = +prodVolM3.toFixed(3);

  // Orders & Sales
  const orders = (d.productionOrders || []).filter(o => o && inRange(o.date || o.carDispatchVoucher?.dispatchDate));
  const orderRows = orders.map(o => ({
    orderNumber: o.orderNumber || '—',
    date: String(o.date || '').slice(0, 10),
    clientName: o.clientName || '—',
    ...getOrderMetrics(o)
  }));
  const salesSheets = orderRows.reduce((s, o) => s + o.sheets, 0);
  const salesVolM3 = +orderRows.reduce((s, o) => s + o.volM3, 0).toFixed(3);
  const salesEgp = +orderRows.reduce((s, o) => s + o.amount, 0).toFixed(2);

  // Collections
  const finTxs = (d.financialTransactions || []).filter(Boolean);
  const collections = finTxs.filter(t => inRange(t.date) && Number(t.paidAmount || 0) > 0 && !isPalletDepositTx(t));
  const collectionsEgp = +collections.reduce((s, t) => s + Number(t.paidAmount || 0), 0).toFixed(2);

  // 4-Category Scrap Sales
  const admTxs = (d.adminCustodyTransactions || []).filter(Boolean);
  const scrapTxs = admTxs.filter(t => t.categoryKey === 'scrap_sale' && inRange(t.date));
  const scrapMap = {
    qorm: { label: 'هوالك قُرم', kg: 0, egp: 0, count: 0 },
    peeler: { label: 'هوالك بلّر', kg: 0, egp: 0, count: 0 },
    filler: { label: 'هوالك حشو', kg: 0, egp: 0, count: 0 },
    peeler_strips: { label: 'هوالك شرائط بلّر', kg: 0, egp: 0, count: 0 }
  };
  for (const t of scrapTxs) {
    const key = scrapMap[t.scrapCategoryKey] ? t.scrapCategoryKey : 'peeler';
    scrapMap[key].count++;
    scrapMap[key].kg += Number(t.quantityKg || (Number(t.quantityTon || 0) * 1000) || 0);
    scrapMap[key].egp += Number(t.amount || 0);
  }
  const scrapEgp = +scrapTxs.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const scrapTon = +(Object.values(scrapMap).reduce((s, x) => s + x.kg, 0) / 1000).toFixed(3);

  // Operating Expenses (with optional prior-month payroll exclusion for accurate MTD!)
  const acctTxs = (d.accountsTreasuryTransactions || []).filter(Boolean);
  const partTxs = (d.partnerCustodyTransactions || []).filter(Boolean);
  const bankDirectTxs = (d.companyBankDirectTransactions || []).filter(Boolean);

  let excludedPriorEgp = 0;
  const acctExpEgp = +acctTxs.filter(t => t.direction === 'out' && t.analysisKey === 'expenses' && inRange(t.date)).reduce((s, t) => {
    const amt = Number(t.amount || 0);
    if (excludePriorMonthPayroll && detectExplicitPriorMonth(t.description || '', t.date, monthStr)) {
      excludedPriorEgp += amt;
      return s;
    }
    return s + amt;
  }, 0).toFixed(2);

  const adminExpEgp = +admTxs.filter(t => t.direction === 'out' && !t.isCarryover && inRange(t.date)).reduce((s, t) => {
    const amt = Number(t.amount || 0);
    if (excludePriorMonthPayroll && detectExplicitPriorMonth(`${t.categoryLabel || ''} ${t.notes || ''} ${t.description || ''}`, t.date, monthStr)) {
      excludedPriorEgp += amt;
      return s;
    }
    return s + amt;
  }, 0).toFixed(2);

  const partnerExpEgp = +partTxs.filter(t => t.direction === 'out' && t.txType === 'expense_out' && inRange(t.date)).reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const bankVisaExpEgp = +bankDirectTxs.filter(t => t.direction === 'out' && inRange(t.date) && !t.customsAgencyId && t.targetType !== 'customs_agency').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const totalExpensesEgp = +(acctExpEgp + adminExpEgp + partnerExpEgp + bankVisaExpEgp).toFixed(2);

  // Accrual Matched Profit estimate (at 60% standard yield)
  const stdYieldRatio = (Number(d.factoryInfo?.breakEvenConfig?.standardConversionYieldPct || 60)) / 100;
  const cogsSoldRawEgp = salesVolM3 > 0 ? +(salesVolM3 * (avgLogCostPerM3 / stdYieldRatio)).toFixed(2) : 0;
  const estOperatingProfitEgp = +(salesEgp + scrapEgp - cogsSoldRawEgp - totalExpensesEgp).toFixed(2);

  return {
    startYmd,
    endYmd,
    logsCount: pLogs.length,
    logsVolM3,
    logsCostEgp,
    avgLogCostPerM3,
    prodSheets,
    prodVolM3,
    ordersCount: orderRows.length,
    orderRows,
    salesSheets,
    salesVolM3,
    salesEgp,
    collectionsCount: collections.length,
    collectionsEgp,
    scrapEgp,
    scrapTon,
    scrapCategories: Object.values(scrapMap),
    acctExpEgp,
    adminExpEgp,
    partnerExpEgp,
    bankVisaExpEgp,
    totalExpensesEgp,
    excludedPriorEgp: +excludedPriorEgp.toFixed(2),
    cogsSoldRawEgp,
    estOperatingProfitEgp
  };
}

function computeAllBankAccountsSummary(d) {
  const accounts = (d.companyBankAccounts || []).filter(Boolean);
  const accMap = new Map(accounts.map(a => [a.id, {
    id: a.id,
    bankName: a.bankName || a.name || 'بنك',
    accountNumber: a.accountNumber || '—',
    currency: a.currency || 'EGP',
    openingBalance: +Number(a.openingBalance || 0).toFixed(2),
    totalDeposits: 0,
    totalWithdrawals: 0,
    currentBalance: +Number(a.openingBalance || 0).toFixed(2)
  }]));

  const findAcc = (id, accNum) => {
    if (id && accMap.has(id)) return accMap.get(id);
    if (accNum) {
      for (const a of accMap.values()) {
        if (a.accountNumber && String(a.accountNumber).trim() === String(accNum).trim()) return a;
      }
    }
    return null;
  };

  for (const tx of (d.accountsTreasuryTransactions || []).filter(Boolean)) {
    if (tx.analysisKey !== 'bank') continue;
    const acc = findAcc(tx.bankAccountId, tx.bankAccountNumber);
    if (!acc) continue;
    const effAmt = (acc.currency !== 'EGP' && Number(tx.bankFxAmount || 0) > 0) ? Number(tx.bankFxAmount || 0) : Number(tx.amount || 0);
    if (tx.direction === 'out') acc.totalDeposits += effAmt;
    else acc.totalWithdrawals += effAmt;
  }
  for (const pc of (d.partnerCustodyTransactions || []).filter(Boolean)) {
    const isDep = pc.txType === 'to_company_bank';
    const isWdr = pc.direction === 'in' && (pc.receiptMethod === 'bank_transfer' || pc.txType === 'bank_transfer_in' || pc.receiptMethod === 'bank_check' || pc.txType === 'bank_check_in');
    if (!isDep && !isWdr) continue;
    const acc = findAcc(pc.bankAccountId, pc.bankAccountNumber);
    if (!acc) continue;
    if (isDep) acc.totalDeposits += Number(pc.amount || 0);
    else acc.totalWithdrawals += Number(pc.amount || 0);
  }
  for (const adm of (d.adminCustodyTransactions || []).filter(Boolean)) {
    if (adm.direction !== 'in' || adm.receiptMethod !== 'bank_check') continue;
    const acc = findAcc(adm.bankAccountId, adm.bankAccountNumber);
    if (acc) acc.totalWithdrawals += Number(adm.amount || 0);
  }
  for (const ft of (d.financialTransactions || []).filter(Boolean)) {
    const paid = Number(ft.paidAmount || 0);
    if (paid <= 0) continue;
    const pm = String(ft.paymentMethod || '');
    if (!ft.bankAccountId && !ft.bankAccountNumber && !pm.includes('تحويل بنكي') && !pm.includes('شيك بنكي محصل')) continue;
    const acc = findAcc(ft.bankAccountId, ft.bankAccountNumber);
    if (!acc) continue;
    if (ft.type === 'pallet_deposit_refund') acc.totalWithdrawals += paid;
    else acc.totalDeposits += paid;
  }
  for (const bt of (d.companyBankDirectTransactions || []).filter(Boolean)) {
    if (bt.affectsBankBalanceImmediately === false) continue;
    const acc = findAcc(bt.bankAccountId, bt.bankAccountNumber);
    if (!acc) continue;
    if (bt.direction === 'in') acc.totalDeposits += Number(bt.amount || 0);
    else acc.totalWithdrawals += Number(bt.amount || 0);
  }

  const list = Array.from(accMap.values()).map(a => {
    a.totalDeposits = +a.totalDeposits.toFixed(2);
    a.totalWithdrawals = +a.totalWithdrawals.toFixed(2);
    a.currentBalance = +(a.openingBalance + a.totalDeposits - a.totalWithdrawals).toFixed(2);
    return a;
  });
  const totalEgp = +list.filter(a => a.currency === 'EGP').reduce((s, a) => s + a.currentBalance, 0).toFixed(2);
  const totalUsd = +list.filter(a => a.currency === 'USD').reduce((s, a) => s + a.currentBalance, 0).toFixed(2);
  const totalEur = +list.filter(a => a.currency === 'EUR').reduce((s, a) => s + a.currentBalance, 0).toFixed(2);
  return { list, totalEgp, totalUsd, totalEur };
}

function computeAllClientsAndPallets(d) {
  const defaultPalletPrice = Number(d.catalog?.woodenPalletUnitPrice || 500);
  const finTxs = (d.financialTransactions || []).filter(Boolean);
  const pMovs = (d.palletMovements || []).filter(Boolean);
  const clients = (d.partners || []).filter(p => p && p.type !== 'supplier')
    .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));

  const clientRows = [];
  for (const pt of clients) {
    const txs = finTxs.filter(tx => (tx.partnerId && tx.partnerId === pt.id) || (!tx.partnerId && tx.partnerName && pt.name && tx.partnerName.trim() === pt.name.trim()));
    const pmList = pMovs.filter(pm => (pm.clientId && pm.clientId === pt.id) || (!pm.clientId && pm.clientName && pt.name && pm.clientName.trim() === pt.name.trim()));

    const openingDebit = Number(pt.openingDebit ?? (Number(pt.balance || 0) > 0 ? Number(pt.balance) : 0));
    const openingCredit = Number(pt.openingCredit ?? (Number(pt.balance || 0) < 0 ? Math.abs(Number(pt.balance)) : 0));

    let invTot = 0;
    let payTot = 0;
    let palDepPaid = Number(pt.openingPalletDepositPaid || 0);
    let palDepRef = 0;
    const depDates = [];

    for (const tx of txs) {
      if (isPalletDepositTx(tx)) {
        const amt = Number(tx.paidAmount || tx.totalAmount || 0);
        if (tx.type === 'pallet_deposit_refund') palDepRef += amt;
        else if (tx.type === 'pallet_deposit_charge') palDepPaid += Number(tx.paidAmount || 0);
        else palDepPaid += amt;
        if (tx.date) depDates.push(String(tx.date).slice(0, 10));
        continue;
      }
      if (tx.type === 'sales_invoice') {
        invTot += Number(tx.totalAmount || 0);
        payTot += Number(tx.paidAmount || 0);
      } else if (tx.type === 'client_payment' || tx.type === 'receipt') {
        payTot += Number(tx.paidAmount || tx.totalAmount || 0);
      } else if (tx.type === 'client_credit') {
        payTot += Number(tx.totalAmount || 0);
      }
    }

    const totalInvoiced = +invTot.toFixed(2);
    const totalPaid = +payTot.toFixed(2);
    const netDebt = +((openingDebit + invTot) - (openingCredit + payTot)).toFixed(2);

    const unitPrice = Number(pt.palletUnitPrice || defaultPalletPrice || 500);
    const palDel = Number(pt.openingPalletsDelivered || 0) + pmList.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
    const palRec = Number(pt.openingPalletsReceived || 0) + pmList.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
    const netPallets = Math.max(0, palDel - palRec);
    const netPalletsVal = +(netPallets * unitPrice).toFixed(2);

    palDepPaid = +palDepPaid.toFixed(2);
    palDepRef = +palDepRef.toFixed(2);
    const netPalletDep = +(palDepPaid - palDepRef).toFixed(2);
    const unpaidPalletDebt = Math.max(0, +(netPalletsVal - netPalletDep).toFixed(2));

    clientRows.push({
      code: pt.code || 'CL',
      name: pt.name || '—',
      phone: pt.phone || '—',
      totalInvoiced,
      totalPaid,
      netDebt,
      netPallets,
      netPalletsVal,
      palDepPaid,
      palDepRef,
      netPalletDep,
      unpaidPalletDebt,
      lastDepDate: depDates.sort().slice(-1)[0] || '—'
    });
  }

  const palletVaultOpening = +Number(d.factoryInfo?.palletDepositVaultOpeningBalance || 0).toFixed(2);
  const palletVaultIn = +finTxs.filter(t => t.type === 'pallet_deposit_payment').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0).toFixed(2);
  const palletVaultOut = +finTxs.filter(t => t.type === 'pallet_deposit_refund').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0).toFixed(2);
  const palletVaultLive = +(palletVaultOpening + palletVaultIn - palletVaultOut).toFixed(2);

  return {
    clientRows,
    totalInvoiced: +clientRows.reduce((s, r) => s + r.totalInvoiced, 0).toFixed(2),
    totalPaid: +clientRows.reduce((s, r) => s + r.totalPaid, 0).toFixed(2),
    totalNetDebt: +clientRows.reduce((s, r) => s + r.netDebt, 0).toFixed(2),
    totalPallets: clientRows.reduce((s, r) => s + r.netPallets, 0),
    totalPalletsVal: +clientRows.reduce((s, r) => s + r.netPalletsVal, 0).toFixed(2),
    totalUnpaidPalletDebt: +clientRows.reduce((s, r) => s + r.unpaidPalletDebt, 0).toFixed(2),
    palletVaultOpening,
    palletVaultIn,
    palletVaultOut,
    palletVaultLive
  };
}

function computeAllSettlementsData(d, monthStartYmd, endYmd) {
  // 1) Accounts Manager Treasury
  const acctSets = (d.accountsTreasurySettlements || []).filter(Boolean).map(st => ({
    code: st.code || '—',
    title: st.title || 'تسوية',
    fromDate: st.fromDate || '—',
    toDate: st.toDate || '—',
    opening: +Number(st.openingBalance || 0).toFixed(2),
    totalIn: +Number(st.totalIn ?? st.totalReceipts ?? 0).toFixed(2),
    totalOut: +Number(st.totalOut ?? st.totalDisbursements ?? 0).toFixed(2),
    closing: +Number(st.closingBalance || 0).toFixed(2),
    approved: st.isPartnerApproved ? `معتمدة (${st.approvedBy || 'الشركاء'})` : 'بانتظار الاعتماد'
  }));
  const acctOpenBase = acctSets.length > 0 ? acctSets[acctSets.length - 1].closing : +Number(d.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0).toFixed(2);
  const acctOpenRowsRaw = (d.accountsTreasuryTransactions || []).filter(t => t && !t.isSettled && !t.settlementId)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  let runAcct = acctOpenBase;
  const acctOpenRows = acctOpenRowsRaw.map((t, i) => {
    const inA = t.direction === 'in' ? Number(t.amount || 0) : 0;
    const outA = t.direction === 'out' ? Number(t.amount || 0) : 0;
    runAcct = +(runAcct + inA - outA).toFixed(2);
    return { idx: i + 1, date: String(t.date || '').slice(0, 10), cat: t.analysisLabel || t.analysisKey || '—', desc: t.description || '—', inA, outA, run: runAcct, vch: t.voucherNo || 'بدون' };
  });
  const acctOpenIn = +acctOpenRows.reduce((s, r) => s + r.inA, 0).toFixed(2);
  const acctOpenOut = +acctOpenRows.reduce((s, r) => s + r.outA, 0).toFixed(2);

  // 2) Partner Custodies (Abdelmonem & Wahdan)
  const buildPartnerCustody = (pk, displayName) => {
    const initOpen = +Number(d.factoryInfo?.partnerCustodyInitialOpeningBalances?.[pk] || 0).toFixed(2);
    const allTxs = (d.partnerCustodyTransactions || []).filter(t => t && t.partnerKey === pk)
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const settledTxs = allTxs.filter(t => t.isSettled || t.settlementId);
    const openTxs = allTxs.filter(t => !t.isSettled && !t.settlementId);
    const openBase = +(initOpen + settledTxs.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0)).toFixed(2);
    let run = openBase;
    const rows = openTxs.map((t, i) => {
      const inA = t.direction === 'in' ? Number(t.amount || 0) : 0;
      const outA = t.direction === 'out' ? Number(t.amount || 0) : 0;
      run = +(run + inA - outA).toFixed(2);
      return { idx: i + 1, date: String(t.date || '').slice(0, 10), type: t.txTypeLabel || '—', desc: t.description || '—', inA, outA, run, vch: t.voucherNo || 'بدون' };
    });
    const totIn = +rows.reduce((s, r) => s + r.inA, 0).toFixed(2);
    const totOut = +rows.reduce((s, r) => s + r.outA, 0).toFixed(2);
    const closedSets = (d.partnerCustodySettlements || []).filter(s => s && s.partnerKey === pk).map(s => ({
      code: s.code || '—',
      title: s.title || 'تسوية عهدة',
      fromDate: s.fromDate || '—',
      toDate: s.toDate || '—',
      opening: +Number(s.openingBalance || 0).toFixed(2),
      totalIn: +Number(s.totalIn ?? s.totalReceipts ?? 0).toFixed(2),
      totalOut: +Number(s.totalOut ?? s.totalDisbursements ?? 0).toFixed(2),
      closing: +Number(s.closingBalance || 0).toFixed(2),
      approved: s.isPartnerApproved ? `معتمدة (${s.approvedBy || 'الشركاء'})` : 'بانتظار الاعتماد'
    }));
    return { pk, displayName, initOpen, openBase, rows, totIn, totOut, liveBalance: run, closedSets };
  };

  // 3) Admin Custody (Open + Closed Archive) + MTD Workers Timesheet Summary
  const admOpenRaw = (d.adminCustodyTransactions || []).filter(t => t && !t.isSettled && !t.settlementId)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const admOpenIn = +admOpenRaw.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const admOpenOut = +admOpenRaw.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const admLive = +(admOpenIn - admOpenOut).toFixed(2);
  const admSets = (d.adminCustodySettlements || []).filter(Boolean).map(s => ({
    code: s.code || '—',
    title: s.title || 'تسوية عهدة الإداري',
    fromDate: s.fromDate || '—',
    toDate: s.toDate || '—',
    totalIn: +Number(s.totalInflowsEgp || 0).toFixed(2),
    totalOut: +Number(s.totalExpensesEgp || 0).toFixed(2),
    net: +Number(s.netBalanceEgp || 0).toFixed(2),
    approved: s.isPartnerApproved ? `معتمدة (${s.approvedBy || 'الشركاء'})` : 'بانتظار الاعتماد'
  }));

  // Workers MTD attendance & exact entitlements from 1st of month -> endYmd (matches app's computeAdminCustodyAndTimesheetMetrics to the piaster!)
  const roster = (d.workerRoster || []).filter(Boolean);
  const tsEntries = (d.workerTimesheetEntries || []).filter(e => {
    if (!e) return false;
    const dt = String(e.date || '').slice(0, 10);
    return dt >= monthStartYmd && dt <= endYmd;
  });
  const workerSummaryRows = [];
  for (const w of roster) {
    const entries = tsEntries.filter(e => (e.workerId && e.workerId === w.id) || (e.workerName && w.name && e.workerName.trim() === w.name.trim()));
    if (entries.length === 0) continue;
    const presentDays = entries.filter(e => (e.attendanceStatus || e.status) === 'present' || Number(e.daysCount || 0) > 0 || Number(e.totalWorkedHours || 0) > 0).length;
    const absentDays = entries.filter(e => (e.attendanceStatus || e.status) === 'absent').length;
    const otHours = +entries.reduce((s, e) => s + Number(e.overtimeHours || 0), 0).toFixed(1);
    const earnedBase = +entries.reduce((s, e) => s + Number(e.dailyWageAmount || 0), 0).toFixed(2);
    const otAmt = +entries.reduce((s, e) => s + Number(e.overtimeAmount || 0), 0).toFixed(2);
    const bonus = +entries.reduce((s, e) => s + Number(e.bonusAmount || 0), 0).toFixed(2);
    const ded = +entries.reduce((s, e) => s + Number(e.absenceAndPenaltyDeductionAmount || 0) + Number(e.manualCashDeduction || 0) + Number(e.paidCustodyAmount || 0), 0).toFixed(2);
    const estNet = +Math.max(0, earnedBase + otAmt + bonus - ded).toFixed(2);
    workerSummaryRows.push({
      name: w.name,
      job: w.jobTitle || 'عامل',
      presentDays,
      absentDays,
      otHours,
      ded,
      estNet
    });
  }

  return {
    acctTreasury: { openBase: acctOpenBase, rows: acctOpenRows, totIn: acctOpenIn, totOut: acctOpenOut, liveBalance: runAcct, closedSets: acctSets },
    abdelmonem: buildPartnerCustody('abdelmonem', 'م. عبد المنعم'),
    wahdan: buildPartnerCustody('wahdan', 'م. محمد وهدان'),
    adminCustody: { rows: admOpenRaw, totIn: admOpenIn, totOut: admOpenOut, liveBalance: admLive, closedSets: admSets },
    workerSummaryRows
  };
}

function computeFullExecutivePackage(d, endYmd) {
  const weekStartYmd = shiftYmd(endYmd, -5);
  const monthStartYmd = `${endYmd.slice(0, 7)}-01`;
  const monthStr = endYmd.slice(0, 7);

  // Authoritative shipment costs
  const conts = (d.logContainers || []).filter(Boolean);
  const logs = (d.logItems || []).filter(Boolean);
  const shpMetaMap = d.factoryInfo?.shipmentCostMeta || {};
  const resolvedRawMats = (d.rawMaterials || []).filter(Boolean).map(rm => {
    const m = rm.shipmentKey ? shpMetaMap[rm.shipmentKey] : null;
    if (m && Number(m.rawWoodUnitCost || 0) > 0) {
      const uc = Number(m.rawWoodUnitCost);
      return { ...rm, unitCost: uc, costPerUnit: uc, isEntryCostApprovedEgp: true, totalValue: +(Number(rm.quantity || 0) * uc).toFixed(2) };
    }
    return rm;
  });

  const contUnitCost = new Map();
  for (const c of conts) {
    const sup = String(c.supplierName || '');
    const matchedRm = resolvedRawMats.find(rm =>
      rm && rm.isEntryCostApprovedEgp && Number(rm.unitCost || rm.costPerUnit || 0) > 0 && (
        (sup.includes('5559') && rm.code === 'RAW-LOG-5559') ||
        (sup.includes('21/10') && rm.code === 'RAW-LOG-2110') ||
        (rm.entryDate && c.arrivalDate && rm.entryDate === c.arrivalDate)
      )
    );
    contUnitCost.set(c.id, matchedRm ? Number(matchedRm.unitCost || matchedRm.costPerUnit || 0) : 0);
  }

  const week = computePeriodActivity(d, weekStartYmd, endYmd, contUnitCost, false);
  const mtd = computePeriodActivity(d, monthStartYmd, endYmd, contUnitCost, true);
  const banks = computeAllBankAccountsSummary(d);
  const clientsData = computeAllClientsAndPallets(d);
  const settlements = computeAllSettlementsData(d, monthStartYmd, endYmd);

  // FX Vault live balances
  const fxTxs = (d.fxVaultTransactions || []).filter(Boolean);
  const fxOpen = d.factoryInfo?.fxVaultOpeningBalances || {};
  const fxSet = new Set(['USD', 'EUR', ...Object.keys(fxOpen), ...fxTxs.map(t => String(t.currency || '').toUpperCase()).filter(Boolean)]);
  const fxBalances = [];
  for (const cur of fxSet) {
    let bal = Number(fxOpen[cur] || 0);
    for (const t of fxTxs) {
      if (String(t.currency || '').toUpperCase() !== cur) continue;
      const isIn = t.opMode === 'buy_fx_from_egp' || t.opMode === 'direct_in' || t.opMode === 'opening_in';
      bal += isIn ? Number(t.fxAmount || 0) : -Number(t.fxAmount || 0);
    }
    if (Math.abs(bal) > 0.001) fxBalances.push({ currency: cur, balance: +bal.toFixed(2) });
  }

  // Warehouses snapshot
  const activePallets = (d.pallets || []).filter(p => p && p.status === 'in_stock' && Number(p.sheetsCount || 0) > 0);
  const stockSheets = activePallets.reduce((s, p) => s + Number(p.sheetsCount || 0), 0);
  const stockVolM3 = +activePallets.reduce((s, p) => s + Number(p.volumeM3 || 0), 0).toFixed(3);
  const stockValueEgp = +activePallets.reduce((s, p) => s + Math.max(0, Number(p.totalValue || 0)), 0).toFixed(2);
  const inStockLogs = logs.filter(l => l.status !== 'processed' && l.status !== 'sold');
  const inStockLogsVolM3 = +inStockLogs.reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(2);

  const targetMonthlyLogsM3 = Number(d.factoryInfo?.breakEvenConfig?.targetMonthlyRawLogsM3 || 120);
  const mtdBreakEvenPct = targetMonthlyLogsM3 > 0 ? +Math.min(100, (mtd.logsVolM3 / targetMonthlyLogsM3) * 100).toFixed(1) : 0;

  const totalEgpLiquidity = +(
    banks.totalEgp +
    settlements.acctTreasury.liveBalance +
    settlements.adminCustody.liveBalance +
    settlements.abdelmonem.liveBalance +
    settlements.wahdan.liveBalance
  ).toFixed(2);

  return {
    factoryName: d.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة',
    logoDataUrl: resolveLogoDataUrl(d),
    weekStartYmd,
    monthStartYmd,
    endYmd,
    monthStr,
    week,
    mtd,
    banks,
    clientsData,
    settlements,
    fxBalances,
    stockSheets,
    stockVolM3,
    stockValueEgp,
    inStockLogsCount: inStockLogs.length,
    inStockLogsVolM3,
    containersCount: conts.length,
    rawMats: resolvedRawMats,
    targetMonthlyLogsM3,
    mtdBreakEvenPct,
    totalEgpLiquidity
  };
}

function buildFull9PagePdfHtml(r) {
  const fxHtml = r.fxBalances.length > 0
    ? r.fxBalances.map(x => `<span dir="ltr" style="display:inline-block;">${fmtNum(x.balance, 2)} ${x.currency}</span>`).join(' &nbsp;|&nbsp; ')
    : '0';

  const pageShell = (pageNum, pageTitle, pageSub, bodyHtml, isFirst = false) => `
    <div class="page-frame ${isFirst ? '' : 'page-break'}">
      <div class="header">
        <div>
          <div class="header-title">${esc(r.factoryName)}</div>
          <div class="header-sub">${pageTitle}</div>
          <div class="header-meta">${pageSub}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <div class="meta-box">
            <div>تاريخ الإصدار: ${r.endYmd}</div>
            <div>الخميس 4:00 عصراً (تلقائي)</div>
            <div>صفحة ${pageNum} من 9</div>
          </div>
          ${r.logoDataUrl ? `<img src="${r.logoDataUrl}" alt="Logo" style="height:44px;width:auto;object-fit:contain;" />` : ''}
        </div>
      </div>
      ${bodyHtml}
      <div class="footer">
        <span>${esc(r.factoryName)} — الأرشيف الأسبوعي الرسمي للشركاء</span>
        <span>${pageTitle}</span>
        <span>صفحة ${pageNum} / 9 — ${r.endYmd}</span>
      </div>
    </div>
  `;

  // PAGE 1: Weekly Summary
  const p1 = pageShell(
    1,
    `1) التقرير الأسبوعي التنفيذي (${r.weekStartYmd} إلى ${r.endYmd})`,
    `ملخص حركة التشغيل والإنتاج والمبيعات والتحصيلات والهوالك والمصروفات خلال الأسبوع فقط`,
    `
      <div class="kpi-grid">
        <div class="kpi" style="background:#fefce8;border-color:#ca8a04;">
          <div class="kpi-lbl" style="color:#854d0e;">تشغيل الجذوع بالأسبوع</div>
          <div class="kpi-val" style="color:#854d0e;">${r.week.logsCount} جذع (${fmtNum(r.week.logsVolM3, 2)} م³)</div>
          <div class="kpi-sub">التكلفة: ${fmtMoney(r.week.logsCostEgp)}</div>
        </div>
        <div class="kpi" style="background:#f0fdf4;border-color:#16a34a;">
          <div class="kpi-lbl" style="color:#166534;">صافي إنتاج القشرة بالأسبوع</div>
          <div class="kpi-val" style="color:#15803d;">${fmtNum(r.week.prodSheets, 0)} قطعة</div>
          <div class="kpi-sub">الحجم: ${fmtNum(r.week.prodVolM3, 3)} م³</div>
        </div>
        <div class="kpi" style="background:#eff6ff;border-color:#2563eb;">
          <div class="kpi-lbl" style="color:#1e40af;">مبيعات وطلبيات الأسبوع</div>
          <div class="kpi-val" style="color:#1d4ed8;">${fmtMoney(r.week.salesEgp)}</div>
          <div class="kpi-sub">${r.week.ordersCount} طلبية | ${fmtNum(r.week.salesSheets, 0)} قطعة (${fmtNum(r.week.salesVolM3, 2)} م³)</div>
        </div>
        <div class="kpi" style="background:#ecfdf5;border-color:#059669;">
          <div class="kpi-lbl" style="color:#065f46;">تحصيلات العملاء بالأسبوع</div>
          <div class="kpi-val" style="color:#047857;">${fmtMoney(r.week.collectionsEgp)}</div>
          <div class="kpi-sub">${r.week.collectionsCount} دفعة تحصيل</div>
        </div>
        <div class="kpi" style="background:#f0fdfa;border-color:#0d9488;">
          <div class="kpi-lbl" style="color:#115e59;">مبيعات الهوالك بالأسبوع</div>
          <div class="kpi-val" style="color:#0f766e;">${fmtMoney(r.week.scrapEgp)}</div>
          <div class="kpi-sub">الوزن: ${fmtNum(r.week.scrapTon, 3)} طن</div>
        </div>
        <div class="kpi" style="background:#fef2f2;border-color:#dc2626;">
          <div class="kpi-lbl" style="color:#991b1b;">مصروفات الأسبوع الكلية</div>
          <div class="kpi-val" style="color:#dc2626;">${fmtMoney(r.week.totalExpensesEgp)}</div>
          <div class="kpi-sub">خزينة: ${fmtMoney(r.week.acctExpEgp)} | إداري: ${fmtMoney(r.week.adminExpEgp)}</div>
        </div>
      </div>

      <h3>كشف طلبيات ومبيعات الأسبوع (${r.week.ordersCount} طلبية)</h3>
      <table>
        <thead><tr><th>#</th><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الحجم (م³)</th><th>القيمة</th></tr></thead>
        <tbody>
          ${r.week.orderRows.map((o, i) => `
            <tr>
              <td>${i + 1}</td>
              <td><strong>${esc(o.orderNumber)}</strong></td>
              <td>${o.date}</td>
              <td class="right"><strong>${esc(o.clientName)}</strong></td>
              <td>${fmtNum(o.sheets, 0)}</td>
              <td>${fmtNum(o.volM3, 3)}</td>
              <td><strong>${fmtMoney(o.amount)}</strong></td>
            </tr>
          `).join('') || '<tr><td colspan="7">لا توجد طلبيات مسجلة خلال الأسبوع</td></tr>'}
        </tbody>
        ${r.week.orderRows.length > 0 ? `
          <tfoot><tr><td colspan="4">إجمالي الأسبوع (${r.week.ordersCount} طلبية)</td><td>${fmtNum(r.week.salesSheets, 0)}</td><td>${fmtNum(r.week.salesVolM3, 3)} م³</td><td>${fmtMoney(r.week.salesEgp)}</td></tr></tfoot>
        ` : ''}
      </table>

      <h3>تفصيل مبيعات الهوالك الـ 4 أصناف خلال الأسبوع</h3>
      <table>
        <thead><tr><th>صنف الهالك</th><th>العمليات</th><th>الكمية (كجم)</th><th>الكمية (طن)</th><th>الإيراد</th></tr></thead>
        <tbody>
          ${r.week.scrapCategories.map(c => `
            <tr><td class="right"><strong>${c.label}</strong></td><td>${c.count}</td><td>${fmtNum(c.kg, 0)} كجم</td><td>${fmtNum(c.kg / 1000, 3)} طن</td><td style="color:#047857;"><strong>${fmtMoney(c.egp)}</strong></td></tr>
          `).join('')}
        </tbody>
        <tfoot><tr><td colspan="2">الإجمالي الأسبوعي</td><td>${fmtNum(r.week.scrapTon * 1000, 0)} كجم</td><td>${fmtNum(r.week.scrapTon, 3)} طن</td><td style="color:#047857;">${fmtMoney(r.week.scrapEgp)}</td></tr></tfoot>
      </table>
    `,
    true
  );

  // PAGE 2: Month-to-Date Summary (1st of month -> endYmd) + Comparison
  const p2 = pageShell(
    2,
    `2) التقرير التراكمي للشهر (من ${r.monthStartYmd} حتى ${r.endYmd})`,
    `كل ما تم من يوم 1 في شهر ${r.monthStr} حتى تاريخ التقرير + مقارنة الأسبوع بالتراكمي الشهري + نقطة التعادل`,
    `
      <div class="kpi-grid">
        <div class="kpi" style="background:#fefce8;border-color:#ca8a04;">
          <div class="kpi-lbl" style="color:#854d0e;">جذوع مشغّلة من 1 في الشهر</div>
          <div class="kpi-val" style="color:#854d0e;">${r.mtd.logsCount} جذع (${fmtNum(r.mtd.logsVolM3, 2)} م³)</div>
          <div class="kpi-sub">هدف التعادل: ${r.targetMonthlyLogsM3} م³ (${r.mtdBreakEvenPct}%)</div>
        </div>
        <div class="kpi" style="background:#f0fdf4;border-color:#16a34a;">
          <div class="kpi-lbl" style="color:#166534;">إنتاج القشرة من 1 في الشهر</div>
          <div class="kpi-val" style="color:#15803d;">${fmtNum(r.mtd.prodSheets, 0)} قطعة</div>
          <div class="kpi-sub">الحجم: ${fmtNum(r.mtd.prodVolM3, 3)} م³</div>
        </div>
        <div class="kpi" style="background:#eff6ff;border-color:#2563eb;">
          <div class="kpi-lbl" style="color:#1e40af;">مبيعات الشهر حتى تاريخه</div>
          <div class="kpi-val" style="color:#1d4ed8;">${fmtMoney(r.mtd.salesEgp)}</div>
          <div class="kpi-sub">${r.mtd.ordersCount} طلبية | ${fmtNum(r.mtd.salesSheets, 0)} قطعة (${fmtNum(r.mtd.salesVolM3, 2)} م³)</div>
        </div>
        <div class="kpi" style="background:#ecfdf5;border-color:#059669;">
          <div class="kpi-lbl" style="color:#065f46;">تحصيلات العملاء من 1 في الشهر</div>
          <div class="kpi-val" style="color:#047857;">${fmtMoney(r.mtd.collectionsEgp)}</div>
          <div class="kpi-sub">${r.mtd.collectionsCount} دفعة تحصيل</div>
        </div>
        <div class="kpi" style="background:#f0fdfa;border-color:#0d9488;">
          <div class="kpi-lbl" style="color:#115e59;">هوالك الشهر حتى تاريخه</div>
          <div class="kpi-val" style="color:#0f766e;">${fmtMoney(r.mtd.scrapEgp)}</div>
          <div class="kpi-sub">الوزن: ${fmtNum(r.mtd.scrapTon, 3)} طن</div>
        </div>
        <div class="kpi" style="background:#fef2f2;border-color:#dc2626;">
          <div class="kpi-lbl" style="color:#991b1b;">مصروفات الشهر الفعلية (منقاة)</div>
          <div class="kpi-val" style="color:#dc2626;">${fmtMoney(r.mtd.totalExpensesEgp)}</div>
          <div class="kpi-sub">${r.mtd.excludedPriorEgp > 0 ? `تم استبعاد ${fmtMoney(r.mtd.excludedPriorEgp)} مرتبات شهر سابق` : 'خزينة + إداري + شركاء + فيزا'}</div>
        </div>
      </div>

      <h3>جدول المقارنة: الأسبوع الحالي مقابل التراكمي من يوم 1 في الشهر</h3>
      <table>
        <thead><tr><th style="width:42%;">البند التشغيلي والمالي</th><th>الأسبوع (${r.weekStartYmd} ⬅ ${r.endYmd})</th><th>التراكمي (${r.monthStartYmd} ⬅ ${r.endYmd})</th></tr></thead>
        <tbody>
          <tr><td class="right"><strong>الجذوع المشغّلة</strong></td><td>${r.week.logsCount} جذع (${fmtNum(r.week.logsVolM3, 2)} م³)</td><td><strong>${r.mtd.logsCount} جذع (${fmtNum(r.mtd.logsVolM3, 2)} م³)</strong></td></tr>
          <tr><td class="right"><strong>صافي إنتاج القشرة التامة</strong></td><td>${fmtNum(r.week.prodSheets, 0)} قطعة (${fmtNum(r.week.prodVolM3, 3)} م³)</td><td><strong>${fmtNum(r.mtd.prodSheets, 0)} قطعة (${fmtNum(r.mtd.prodVolM3, 3)} م³)</strong></td></tr>
          <tr><td class="right"><strong>إجمالي المبيعات والطلبيات</strong></td><td>${fmtMoney(r.week.salesEgp)} (${r.week.ordersCount} طلبية)</td><td><strong style="color:#1d4ed8;">${fmtMoney(r.mtd.salesEgp)} (${r.mtd.ordersCount} طلبية)</strong></td></tr>
          <tr><td class="right"><strong>التحصيلات النقدية والبنكية من العملاء</strong></td><td>${fmtMoney(r.week.collectionsEgp)}</td><td><strong style="color:#047857;">${fmtMoney(r.mtd.collectionsEgp)}</strong></td></tr>
          <tr><td class="right"><strong>إيراد مبيعات الهوالك الـ 4 أصناف</strong></td><td>${fmtMoney(r.week.scrapEgp)} (${fmtNum(r.week.scrapTon, 3)} طن)</td><td><strong style="color:#0f766e;">${fmtMoney(r.mtd.scrapEgp)} (${fmtNum(r.mtd.scrapTon, 3)} طن)</strong></td></tr>
          <tr><td class="right"><strong>مصروفات التشغيل الفعلية (خزينة + إداري + شركاء + بنك)</strong></td><td>${fmtMoney(r.week.totalExpensesEgp)}</td><td><strong style="color:#dc2626;">${fmtMoney(r.mtd.totalExpensesEgp)}</strong></td></tr>
          <tr style="background:#f0fdf4;"><td class="right"><strong>صافي الربح التشغيلي التقديري (بمبدأ المقابلة COGS)</strong></td><td>${fmtMoney(r.week.estOperatingProfitEgp)}</td><td><strong style="color:${r.mtd.estOperatingProfitEgp >= 0 ? '#047857' : '#dc2626'};">${fmtMoney(r.mtd.estOperatingProfitEgp)}</strong></td></tr>
        </tbody>
      </table>

      <h3>تفصيل مبيعات الهوالك الـ 4 أصناف من أول الشهر حتى ${r.endYmd}</h3>
      <table>
        <thead><tr><th>صنف الهالك</th><th>عدد العمليات</th><th>الكمية (كجم)</th><th>الكمية (طن)</th><th>إجمالي الإيراد</th></tr></thead>
        <tbody>
          ${r.mtd.scrapCategories.map(c => `
            <tr><td class="right"><strong>${c.label}</strong></td><td>${c.count}</td><td>${fmtNum(c.kg, 0)} كجم</td><td>${fmtNum(c.kg / 1000, 3)} طن</td><td style="color:#047857;"><strong>${fmtMoney(c.egp)}</strong></td></tr>
          `).join('')}
        </tbody>
        <tfoot><tr><td colspan="2">إجمالي الشهر حتى تاريخه</td><td>${fmtNum(r.mtd.scrapTon * 1000, 0)} كجم</td><td>${fmtNum(r.mtd.scrapTon, 3)} طن</td><td style="color:#047857;">${fmtMoney(r.mtd.scrapEgp)}</td></tr></tfoot>
      </table>
    `
  );

  // PAGE 3: Financial Position, All 6 Banks, Vaults, FX & Warehouses
  const sumBankOpen = +r.banks.list.filter(b => b.currency === 'EGP').reduce((s, b) => s + b.openingBalance, 0).toFixed(2);
  const sumBankDep = +r.banks.list.filter(b => b.currency === 'EGP').reduce((s, b) => s + b.totalDeposits, 0).toFixed(2);
  const sumBankWdr = +r.banks.list.filter(b => b.currency === 'EGP').reduce((s, b) => s + b.totalWithdrawals, 0).toFixed(2);

  const p3 = pageShell(
    3,
    `3) الموقف المالي وأرصدة البنوك الـ 6 والخزن والعملات والمخازن`,
    `لقطة كاملة للأرصدة الفعلية بنهاية يوم ${r.endYmd} — إجمالي السيولة: ${fmtMoney(r.totalEgpLiquidity)}`,
    `
      <h3>أرصدة البنوك المعتمدة للشركة (${r.banks.list.length} حساب)</h3>
      <table>
        <thead><tr><th>#</th><th>اسم البنك</th><th>رقم الحساب</th><th>الافتتاحي</th><th>الإيداعات (+)</th><th>السحوبات (−)</th><th>الرصيد الفعلي</th></tr></thead>
        <tbody>
          ${r.banks.list.map((b, i) => `
            <tr>
              <td>${i + 1}</td>
              <td class="right"><strong>${esc(b.bankName)}</strong></td>
              <td dir="ltr">${esc(b.accountNumber)}</td>
              <td>${fmtNum(b.openingBalance, 2)}</td>
              <td style="color:#047857;">${fmtNum(b.totalDeposits, 2)}</td>
              <td style="color:#dc2626;">${fmtNum(b.totalWithdrawals, 2)}</td>
              <td style="font-weight:900;color:#0f766e;">${fmtNum(b.currentBalance, 2)} ${b.currency}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#ccfbf1;">
            <td colspan="3">الإجمالي (حسابات الجنيه المصري)</td>
            <td>${fmtMoney(sumBankOpen)}</td>
            <td style="color:#047857;">${fmtMoney(sumBankDep)}</td>
            <td style="color:#dc2626;">${fmtMoney(sumBankWdr)}</td>
            <td style="color:#0f766e;">${fmtMoney(r.banks.totalEgp)}</td>
          </tr>
        </tfoot>
      </table>

      <h3>أرصدة الخزن والعهد والعملات الأجنبية</h3>
      <table>
        <tbody>
          <tr><td class="right" style="width:55%;">خزينة مدير الحسابات</td><td style="font-weight:900;color:#b45309;">${fmtMoney(r.settlements.acctTreasury.liveBalance)}</td></tr>
          <tr><td class="right">عهدة المدير الإداري</td><td style="font-weight:900;color:#6d28d9;">${fmtMoney(r.settlements.adminCustody.liveBalance)}</td></tr>
          <tr><td class="right">عهدة م. عبد المنعم</td><td style="font-weight:900;">${fmtMoney(r.settlements.abdelmonem.liveBalance)}</td></tr>
          <tr><td class="right">عهدة م. محمد وهدان</td><td style="font-weight:900;">${fmtMoney(r.settlements.wahdan.liveBalance)}</td></tr>
          <tr style="background:#dcfce7;"><td class="right"><strong>إجمالي السيولة النقدية والبنكية (ج.م)</strong></td><td style="font-weight:900;color:#047857;font-size:12px;">${fmtMoney(r.totalEgpLiquidity)}</td></tr>
          <tr><td class="right">خزنة تأمين الطبالي المستقلة</td><td style="font-weight:900;color:#0369a1;">${fmtMoney(r.clientsData.palletVaultLive)}</td></tr>
          <tr><td class="right">خزنة العملات الأجنبية (EUR / USD)</td><td style="font-weight:900;color:#0369a1;">${fxHtml}</td></tr>
        </tbody>
      </table>

      <h3>أرصدة مخزن القشرة التامة ورسائل الجذوع الخام</h3>
      <table>
        <thead><tr><th>المخزن / الرسالة</th><th>المتاح الفعلي</th><th>تكلفة 1 م³ المعتمدة</th><th>القيمة الإجمالية</th></tr></thead>
        <tbody>
          <tr style="background:#f0fdf4;">
            <td class="right"><strong>مخزن القشرة التامة (غير مباع)</strong></td>
            <td><strong>${fmtNum(r.stockSheets, 0)} قطعة | ${fmtNum(r.stockVolM3, 3)} م³</strong></td>
            <td>—</td>
            <td><strong style="color:#047857;">${fmtMoney(r.stockValueEgp)}</strong></td>
          </tr>
          ${r.rawMats.map(rm => {
            const uc = Number(rm.unitCost ?? rm.costPerUnit ?? 0);
            const pend = !rm.isEntryCostApprovedEgp && uc <= 0;
            return `
              <tr>
                <td class="right"><strong>${esc(rm.code)}</strong> — ${esc(rm.name)}</td>
                <td><strong>${fmtNum(rm.quantity || 0, 3)} م³</strong></td>
                <td>${pend ? '0 ج.م (بانتظار الاعتماد)' : fmtMoney(uc)}</td>
                <td><strong>${pend ? '0 ج.م' : fmtMoney(Number(rm.quantity || 0) * uc)}</strong></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `
  );

  // PAGE 4: All Clients Accounts & Net Debts
  const cd = r.clientsData;
  const p4 = pageShell(
    4,
    `4) كشف حسابات ومديونيات جميع العملاء (${cd.clientRows.length} عميل)`,
    `إجمالي الفواتير: ${fmtMoney(cd.totalInvoiced)} | إجمالي التحصيلات: ${fmtMoney(cd.totalPaid)} | صافي المديونيات: ${fmtMoney(cd.totalNetDebt)}`,
    `
      <table class="compact-table">
        <thead>
          <tr><th>الكود</th><th>اسم العميل / المصنع</th><th>التليفون</th><th>إجمالي الفواتير</th><th>إجمالي التحصيلات</th><th>صافي المديونية (عليه / له)</th><th>بالتات طرفه</th></tr>
        </thead>
        <tbody>
          ${cd.clientRows.map(c => `
            <tr>
              <td><strong>${esc(c.code)}</strong></td>
              <td class="right"><strong>${esc(c.name)}</strong></td>
              <td dir="ltr">${esc(c.phone)}</td>
              <td>${fmtMoney(c.totalInvoiced)}</td>
              <td style="color:#047857;">${fmtMoney(c.totalPaid)}</td>
              <td style="font-weight:900;color:${c.netDebt > 0 ? '#dc2626' : c.netDebt < 0 ? '#047857' : '#475569'};">
                ${c.netDebt > 0 ? `عليه ${fmtMoney(c.netDebt)}` : c.netDebt < 0 ? `له ${fmtMoney(Math.abs(c.netDebt))}` : 'خالص (0)'}
              </td>
              <td><strong>${fmtNum(c.netPallets, 0)}</strong></td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#fee2e2;">
            <td colspan="3">الإجمالي الكلي (${cd.clientRows.length} عميل)</td>
            <td>${fmtMoney(cd.totalInvoiced)}</td>
            <td style="color:#047857;">${fmtMoney(cd.totalPaid)}</td>
            <td style="color:#dc2626;">${fmtMoney(cd.totalNetDebt)}</td>
            <td>${fmtNum(cd.totalPallets, 0)} بالتة</td>
          </tr>
        </tfoot>
      </table>
    `
  );

  // PAGE 5: Wooden Pallets Debt & Independent Pallet Deposit Vault
  const palletActiveClients = cd.clientRows.filter(c => c.netPallets > 0 || c.palDepPaid > 0 || c.netPalletDep !== 0);
  const sumPalPaid = +palletActiveClients.reduce((s, c) => s + c.palDepPaid, 0).toFixed(2);
  const sumPalRef = +palletActiveClients.reduce((s, c) => s + c.palDepRef, 0).toFixed(2);
  const sumPalNetDep = +palletActiveClients.reduce((s, c) => s + c.netPalletDep, 0).toFixed(2);
  const p5 = pageShell(
    5,
    `5) حسابات ومديونيات الطبالي + خزنة تأمين الطبالي المستقلة`,
    `رصيد خزنة التأمين الفعلي: ${fmtMoney(cd.palletVaultLive)} | إجمالي الطبالي طرف العملاء: ${fmtNum(cd.totalPallets, 0)} طبلية (${fmtMoney(cd.totalPalletsVal)}) | غير مغطى بتأمين: ${fmtMoney(cd.totalUnpaidPalletDebt)}`,
    `
      <div class="kpi-grid">
        <div class="kpi" style="background:#eff6ff;border-color:#0284c7;">
          <div class="kpi-lbl" style="color:#0369a1;">رصيد خزنة تأمين الطبالي الفعلي</div>
          <div class="kpi-val" style="color:#0369a1;">${fmtMoney(cd.palletVaultLive)}</div>
          <div class="kpi-sub">محصّل: ${fmtMoney(cd.palletVaultIn)} | مردود: ${fmtMoney(cd.palletVaultOut)}</div>
        </div>
        <div class="kpi" style="background:#fefce8;border-color:#ca8a04;">
          <div class="kpi-lbl" style="color:#854d0e;">إجمالي الطبالي طرف العملاء</div>
          <div class="kpi-val" style="color:#854d0e;">${fmtNum(cd.totalPallets, 0)} طبلية</div>
          <div class="kpi-sub">إجمالي القيمة: ${fmtMoney(cd.totalPalletsVal)}</div>
        </div>
        <div class="kpi" style="background:#fef2f2;border-color:#dc2626;">
          <div class="kpi-lbl" style="color:#991b1b;">مديونية طبالي بدون تأمين</div>
          <div class="kpi-val" style="color:#dc2626;">${fmtMoney(cd.totalUnpaidPalletDebt)}</div>
          <div class="kpi-sub">عدد العملاء النشطين: ${palletActiveClients.length} عميل</div>
        </div>
      </div>

      <table>
        <thead>
          <tr><th>الكود</th><th>اسم العميل</th><th>طبالي طرفه</th><th>قيمة الطبالي</th><th>تأمين محصّل (+)</th><th>تأمين مردود (−)</th><th>صافي التأمين بالخزنة</th><th>مديونية طبالي عليه</th></tr>
        </thead>
        <tbody>
          ${palletActiveClients.map(c => `
            <tr>
              <td><strong>${esc(c.code)}</strong></td>
              <td class="right"><strong>${esc(c.name)}</strong></td>
              <td><strong>${fmtNum(c.netPallets, 0)}</strong></td>
              <td>${fmtMoney(c.netPalletsVal)}</td>
              <td style="color:#047857;">${fmtMoney(c.palDepPaid)}</td>
              <td style="color:#dc2626;">${fmtMoney(c.palDepRef)}</td>
              <td style="font-weight:900;color:#0369a1;">${fmtMoney(c.netPalletDep)}</td>
              <td style="font-weight:900;color:${c.unpaidPalletDebt > 0 ? '#dc2626' : '#047857'};">${c.unpaidPalletDebt > 0 ? fmtMoney(c.unpaidPalletDebt) : 'مغطى (0)'}</td>
            </tr>
          `).join('') || '<tr><td colspan="8">لا توجد أرصدة طبالي أو تأمينات حالياً</td></tr>'}
        </tbody>
        <tfoot>
          <tr style="background:#e0f2fe;">
            <td colspan="2">الإجمالي (${palletActiveClients.length} عميل)</td>
            <td>${fmtNum(cd.totalPallets, 0)}</td>
            <td>${fmtMoney(cd.totalPalletsVal)}</td>
            <td style="color:#047857;">${fmtMoney(sumPalPaid)}</td>
            <td style="color:#dc2626;">${fmtMoney(sumPalRef)}</td>
            <td style="color:#0369a1;">${fmtMoney(sumPalNetDep)}</td>
            <td style="color:#dc2626;">${fmtMoney(cd.totalUnpaidPalletDebt)}</td>
          </tr>
        </tfoot>
      </table>
    `
  );

  // PAGE 6: Accounts Manager Treasury Settlement (Open + Closed Archive)
  const at = r.settlements.acctTreasury;
  const archIn = +at.closedSets.reduce((s, x) => s + x.totalIn, 0).toFixed(2);
  const archOut = +at.closedSets.reduce((s, x) => s + x.totalOut, 0).toFixed(2);
  const p6 = pageShell(
    6,
    `6) تسوية خزينة مدير الحسابات (المفتوحة + أرشيف المقفول)`,
    `المرحل السابق: ${fmtMoney(at.openBase)} | الوارد: ${fmtMoney(at.totIn)} | المنصرف: ${fmtMoney(at.totOut)} | الصافي الآن: ${fmtMoney(at.liveBalance)}`,
    `
      <h3>حركات التسوية الجارية المفتوحة (${at.rows.length} حركة)</h3>
      <table>
        <thead><tr><th>#</th><th>التاريخ</th><th>البند</th><th>البيان</th><th>وارد (+)</th><th>منصرف (−)</th><th>الرصيد</th><th>المستند</th></tr></thead>
        <tbody>
          <tr style="background:#f1f5f9;font-weight:900;"><td colspan="6" class="right">الرصيد المرحّل من آخر تسوية مقفلة</td><td>${fmtMoney(at.openBase)}</td><td>—</td></tr>
          ${at.rows.map(x => `
            <tr><td>${x.idx}</td><td>${x.date}</td><td>${esc(x.cat)}</td><td class="right">${esc(x.desc)}</td><td style="color:#047857;">${x.inA > 0 ? fmtMoney(x.inA) : ''}</td><td style="color:#dc2626;">${x.outA > 0 ? fmtMoney(x.outA) : ''}</td><td><strong>${fmtMoney(x.run)}</strong></td><td>${esc(x.vch)}</td></tr>
          `).join('') || '<tr><td colspan="8">لا توجد حركات مفتوحة حالياً</td></tr>'}
        </tbody>
        <tfoot><tr style="background:#fef3c7;"><td colspan="4">الإجمالي (${at.rows.length} حركة)</td><td style="color:#047857;">${fmtMoney(at.totIn)}</td><td style="color:#dc2626;">${fmtMoney(at.totOut)}</td><td>${fmtMoney(at.liveBalance)}</td><td>المرحل</td></tr></tfoot>
      </table>

      <h3>أرشيف تسويات خزينة مدير الحسابات المقفلة (${at.closedSets.length})</h3>
      <table>
        <thead><tr><th>الكود</th><th>العنوان والفترة</th><th>الافتتاحي</th><th>الوارد (+)</th><th>المنصرف (−)</th><th>المرحل</th><th>الحالة</th></tr></thead>
        <tbody>
          ${at.closedSets.map(s => `
            <tr><td><strong>${esc(s.code)}</strong></td><td class="right">${esc(s.title)} (${s.fromDate} ⬅ ${s.toDate})</td><td>${fmtMoney(s.opening)}</td><td style="color:#047857;">${fmtMoney(s.totalIn)}</td><td style="color:#dc2626;">${fmtMoney(s.totalOut)}</td><td><strong>${fmtMoney(s.closing)}</strong></td><td>${esc(s.approved)}</td></tr>
          `).join('') || '<tr><td colspan="7">لا توجد تسويات مقفلة</td></tr>'}
        </tbody>
        ${at.closedSets.length > 0 ? `<tfoot><tr><td colspan="3">الإجمالي (${at.closedSets.length} تسوية)</td><td style="color:#047857;">${fmtMoney(archIn)}</td><td style="color:#dc2626;">${fmtMoney(archOut)}</td><td>${fmtMoney(at.closedSets[at.closedSets.length - 1].closing)}</td><td>آخر مرحل</td></tr></tfoot>` : ''}
      </table>
    `
  );

  // PAGES 7 & 8: Partner Custodies (Abdelmonem & Wahdan — Each Standalone!)
  const renderPartnerPage = (pageNum, pm) => pageShell(
    pageNum,
    `${pageNum}) تسوية عهدة ${pm.displayName} (مستقلة)`,
    `الافتتاحي: ${fmtMoney(pm.initOpen)} | المرحل لبداية الفترة: ${fmtMoney(pm.openBase)} | الصافي الحالي: ${fmtMoney(pm.liveBalance)}`,
    `
      <h3>حركات العهدة المفتوحة الجارية (${pm.rows.length} حركة)</h3>
      <table class="compact-table">
        <thead><tr><th>#</th><th>التاريخ</th><th>النوع</th><th>البيان</th><th>وارد (+)</th><th>تسوية (−)</th><th>الرصيد</th><th>المستند</th></tr></thead>
        <tbody>
          <tr style="background:#f5f3ff;font-weight:900;"><td colspan="6" class="right">العهدة الافتتاحية / المرحّل السابق</td><td>${fmtMoney(pm.openBase)}</td><td>—</td></tr>
          ${pm.rows.map(x => `
            <tr><td>${x.idx}</td><td>${x.date}</td><td>${esc(x.type)}</td><td class="right">${esc(x.desc)}</td><td style="color:#0284c7;">${x.inA > 0 ? fmtMoney(x.inA) : ''}</td><td style="color:#15803d;">${x.outA > 0 ? fmtMoney(x.outA) : ''}</td><td><strong>${fmtMoney(x.run)}</strong></td><td>${esc(x.vch)}</td></tr>
          `).join('') || '<tr><td colspan="8">لا توجد حركات مفتوحة حالياً</td></tr>'}
        </tbody>
        <tfoot><tr style="background:#ede9fe;"><td colspan="4">الإجمالي (${pm.rows.length} حركة)</td><td style="color:#0284c7;">${fmtMoney(pm.totIn)}</td><td style="color:#15803d;">${fmtMoney(pm.totOut)}</td><td>${fmtMoney(pm.liveBalance)}</td><td>المتبقي</td></tr></tfoot>
      </table>

      ${pm.closedSets.length > 0 ? `
        <h3>أرشيف التسويات المقفلة لـ ${pm.displayName} (${pm.closedSets.length})</h3>
        <table>
          <thead><tr><th>الكود</th><th>الفترة</th><th>الافتتاحي</th><th>الوارد</th><th>المنصرف</th><th>المرحل</th><th>الحالة</th></tr></thead>
          <tbody>
            ${pm.closedSets.map(s => `<tr><td><strong>${esc(s.code)}</strong></td><td>${s.fromDate} ⬅ ${s.toDate}</td><td>${fmtMoney(s.opening)}</td><td>${fmtMoney(s.totalIn)}</td><td>${fmtMoney(s.totalOut)}</td><td><strong>${fmtMoney(s.closing)}</strong></td><td>${esc(s.approved)}</td></tr>`).join('')}
          </tbody>
        </table>
      ` : ''}
    `
  );
  const p7 = renderPartnerPage(7, r.settlements.abdelmonem);
  const p8 = renderPartnerPage(8, r.settlements.wahdan);

  // PAGE 9: Admin Custody (Open + Closed Archive) + Workers Attendance/Earnings MTD
  const adm = r.settlements.adminCustody;
  const wrks = r.settlements.workerSummaryRows;
  const wrkTotDays = wrks.reduce((s, w) => s + w.presentDays, 0);
  const wrkTotOt = +wrks.reduce((s, w) => s + w.otHours, 0).toFixed(1);
  const wrkTotNet = +wrks.reduce((s, w) => s + w.estNet, 0).toFixed(2);
  const p9 = pageShell(
    9,
    `9) تسوية عهدة المدير الإداري + أرشيف التسويات + مستحقات العمال من ${r.monthStartYmd}`,
    `صافي عهدة الإداري الآن: ${fmtMoney(adm.liveBalance)} | العمال النشطون بالتشغيل: ${wrks.length} عامل`,
    `
      <h3>حركات عهدة المدير الإداري المفتوحة (${adm.rows.length} حركة)</h3>
      <table>
        <thead><tr><th>التاريخ</th><th>البند</th><th>البيان</th><th>وارد (+)</th><th>منصرف (−)</th><th>بواسطة</th></tr></thead>
        <tbody>
          ${adm.rows.slice(-20).map(t => `
            <tr><td>${String(t.date || '').slice(0, 10)}</td><td>${esc(t.categoryLabel || '—')}</td><td class="right">${esc(t.notes || t.description || '—')}</td><td style="color:#047857;">${t.direction === 'in' ? fmtMoney(t.amount) : ''}</td><td style="color:#dc2626;">${t.direction === 'out' ? fmtMoney(t.amount) : ''}</td><td>${esc(t.createdBy || 'المدير الإداري')}</td></tr>
          `).join('') || '<tr><td colspan="6">لا توجد حركات مفتوحة</td></tr>'}
        </tbody>
        <tfoot><tr style="background:#f5f3ff;"><td colspan="3">الإجمالي المفتوح (${adm.rows.length} حركة)</td><td style="color:#047857;">${fmtMoney(adm.totIn)}</td><td style="color:#dc2626;">${fmtMoney(adm.totOut)}</td><td>الصافي: ${fmtMoney(adm.liveBalance)}</td></tr></tfoot>
      </table>

      <h3>أرشيف تسويات عهدة المدير الإداري المقفلة (${adm.closedSets.length})</h3>
      <table>
        <thead><tr><th>الكود</th><th>الفترة</th><th>إجمالي الوارد (+)</th><th>إجمالي المصروفات (−)</th><th>الصافي المرحل</th><th>الحالة</th></tr></thead>
        <tbody>
          ${adm.closedSets.map(s => `
            <tr><td><strong>${esc(s.code)}</strong></td><td>${s.fromDate} ⬅ ${s.toDate}</td><td style="color:#047857;">${fmtMoney(s.totalIn)}</td><td style="color:#dc2626;">${fmtMoney(s.totalOut)}</td><td><strong>${fmtMoney(s.net)}</strong></td><td>${esc(s.approved)}</td></tr>
          `).join('') || '<tr><td colspan="6">لا توجد تسويات مقفلة</td></tr>'}
        </tbody>
      </table>

      <h3>ملخص حضور ومستحقات العمال من ${r.monthStartYmd} حتى ${r.endYmd} (${wrks.length} عامل)</h3>
      <table class="compact-table">
        <thead><tr><th>#</th><th>اسم العامل</th><th>الوظيفة</th><th>أيام حضور</th><th>غياب</th><th>ساعات إضافي</th><th>خصومات</th><th>المستحق التقديري</th></tr></thead>
        <tbody>
          ${wrks.map((w, i) => `
            <tr><td>${i + 1}</td><td class="right"><strong>${esc(w.name)}</strong></td><td>${esc(w.job)}</td><td><strong>${w.presentDays}</strong></td><td style="color:${w.absentDays > 0 ? '#dc2626' : '#475569'};">${w.absentDays}</td><td>${w.otHours} س</td><td style="color:#dc2626;">${w.ded > 0 ? fmtMoney(w.ded) : '—'}</td><td style="color:#047857;"><strong>${fmtMoney(w.estNet)}</strong></td></tr>
          `).join('') || '<tr><td colspan="8">لا توجد قيود تايم شيت خلال الشهر حتى الآن</td></tr>'}
        </tbody>
        ${wrks.length > 0 ? `<tfoot><tr style="background:#dcfce7;"><td colspan="3">الإجمالي (${wrks.length} عامل)</td><td>${wrkTotDays} يوم</td><td>—</td><td>${wrkTotOt} س</td><td>—</td><td style="color:#047857;">${fmtMoney(wrkTotNet)}</td></tr></tfoot>` : ''}
      </table>
    `
  );

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>التقرير الأسبوعي والشهري الشامل — ${esc(r.factoryName)}</title>
  <style>
    @page { size: A4 portrait; margin: 7.5mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 0; direction: rtl; text-align: right;
      font-family: 'Noto Sans Arabic', 'Tahoma', 'DejaVu Sans', Arial, sans-serif;
      color: #0f172a; background: #ffffff; font-size: 10.5px; line-height: 1.38;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .page-frame { border: 2px solid #0f172a; border-radius: 9px; padding: 10px 12px; }
    .page-break { page-break-before: always; break-before: page; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2.5px solid #0f766e; padding-bottom: 6px; margin-bottom: 9px; }
    .header-title { font-size: 15.5px; font-weight: 900; color: #0f172a; }
    .header-sub { font-size: 12px; font-weight: 800; color: #0369a1; margin-top: 2px; }
    .header-meta { font-size: 9.5px; font-weight: 700; color: #334155; margin-top: 1px; }
    .meta-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 8px; background: #f8fafc; font-size: 9.5px; font-weight: 800; color: #334155; text-align: left; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 9px; }
    .kpi { border-radius: 7px; padding: 7px 9px; border: 1.5px solid #cbd5e1; }
    .kpi-lbl { font-size: 9.5px; font-weight: 800; }
    .kpi-val { font-size: 13px; font-weight: 900; margin-top: 2px; }
    .kpi-sub { font-size: 9px; color: #475569; margin-top: 2px; }
    h3 { font-size: 11.5px; font-weight: 900; color: #0f766e; margin: 8px 0 4px 0; padding-bottom: 2px; border-bottom: 1.5px solid #e2e8f0; }
    table { width: 100%; border-collapse: collapse; font-size: 9.8px; margin-bottom: 7px; }
    table.compact-table { font-size: 8.9px; }
    table.compact-table th, table.compact-table td { padding: 2.8px 4px; }
    th, td { border: 1px solid #475569; padding: 3.8px 5px; text-align: center; vertical-align: middle; }
    th { background: #e2e8f0; font-weight: 900; color: #0f172a; }
    tfoot td { background: #f1f5f9; font-weight: 900; }
    .right { text-align: right; }
    .footer { display: flex; justify-content: space-between; margin-top: 8px; padding-top: 5px; border-top: 1px dashed #64748b; font-size: 9px; font-weight: 800; color: #475569; }
  </style>
</head>
<body>
  ${p1}
  ${p2}
  ${p3}
  ${p4}
  ${p5}
  ${p6}
  ${p7}
  ${p8}
  ${p9}
</body>
</html>`;
}

function buildWeeklyEmailBodyHtml(r, hasPdf, hasJson, jsonSizeKb) {
  const fxHtml = r.fxBalances.length > 0
    ? r.fxBalances.map(x => `<span dir="ltr" style="display:inline-block;">${fmtNum(x.balance, 2)} ${x.currency}</span>`).join(' &nbsp;|&nbsp; ')
    : '0';
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:14px;background:#f1f5f9;font-family:Tahoma,Arial,'Segoe UI',sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <div style="max-width:720px;margin:0 auto;background:#ffffff;border:2px solid #0f766e;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0f766e,#0369a1);color:#fff;padding:16px 20px;">
      <div style="font-size:18px;font-weight:900;">🏭 ${esc(r.factoryName)}</div>
      <div style="font-size:14px;font-weight:800;margin-top:3px;color:#e0f2fe;">📊 التقرير الأسبوعي + التراكمي من أول الشهر + النسخة الاحتياطية الكاملة</div>
      <div style="font-size:12px;margin-top:2px;color:#bae6fd;">الأسبوع: ${r.weekStartYmd} إلى ${r.endYmd} | التراكمي: ${r.monthStartYmd} إلى ${r.endYmd}</div>
    </div>
    <div style="padding:16px 18px;">
      <div style="background:#ecfdf5;border:1.5px solid #059669;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;font-weight:800;color:#065f46;line-height:1.6;">
        ${hasPdf ? '📎 <strong>المرفق 1 (PDF رسمي — 9 صفحات مستقلة):</strong> ملخص الأسبوع + التراكمي من 1 في الشهر + البنوك والخزن + مديونيات الـ 35 عميل + مديونيات وتأمين الطبالي + تسويات الخزينة والشركاء والإداري والعمال.<br/>' : ''}
        ${hasJson ? `💾 <strong>المرفق 2 (نسخة احتياطية كاملة JSON — ${jsonSizeKb} KB):</strong> نسخة كاملة لقاعدة بيانات المصنع للاسترجاع الفوري في أي طارئ — محفوظة أوتوماتيكياً في إيميل الشركاء كل أسبوع.` : ''}
      </div>

      <table width="100%" cellpadding="7" cellspacing="0" style="border-collapse:collapse;font-size:12px;margin-bottom:10px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #cbd5e1;text-align:right;">المؤشر</th>
            <th style="border:1px solid #cbd5e1;">الأسبوع الحالي</th>
            <th style="border:1px solid #cbd5e1;">التراكمي من 1 في الشهر</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="border:1px solid #cbd5e1;font-weight:800;">🌲 الجذوع المشغّلة</td><td style="border:1px solid #cbd5e1;text-align:center;">${r.week.logsCount} جذع (${fmtNum(r.week.logsVolM3, 2)} م³)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${r.mtd.logsCount} جذع (${fmtNum(r.mtd.logsVolM3, 2)} م³)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;font-weight:800;">🪵 صافي إنتاج القشرة</td><td style="border:1px solid #cbd5e1;text-align:center;">${fmtNum(r.week.prodSheets, 0)} ق (${fmtNum(r.week.prodVolM3, 2)} م³)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#15803d;">${fmtNum(r.mtd.prodSheets, 0)} ق (${fmtNum(r.mtd.prodVolM3, 2)} م³)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;font-weight:800;">🚚 المبيعات والطلبيات</td><td style="border:1px solid #cbd5e1;text-align:center;">${fmtMoney(r.week.salesEgp)}</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#1d4ed8;">${fmtMoney(r.mtd.salesEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;font-weight:800;">💵 التحصيلات + الهوالك</td><td style="border:1px solid #cbd5e1;text-align:center;">${fmtMoney(+(r.week.collectionsEgp + r.week.scrapEgp).toFixed(2))}</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#047857;">${fmtMoney(+(r.mtd.collectionsEgp + r.mtd.scrapEgp).toFixed(2))}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;font-weight:800;">💸 المصروفات الفعلية</td><td style="border:1px solid #cbd5e1;text-align:center;">${fmtMoney(r.week.totalExpensesEgp)}</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#dc2626;">${fmtMoney(r.mtd.totalExpensesEgp)}</td></tr>
          <tr style="background:#f0fdfa;"><td style="border:1px solid #cbd5e1;font-weight:900;">💎 السيولة الآن</td><td colspan="2" style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#0f766e;">${fmtMoney(r.totalEgpLiquidity)} | طبالي: ${fmtMoney(r.clientsData.palletVaultLive)} | عملات: ${fxHtml}</td></tr>
          <tr style="background:#fef2f2;"><td style="border:1px solid #cbd5e1;font-weight:900;">👤 صافي مديونيات العملاء</td><td colspan="2" style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#dc2626;">${fmtMoney(r.clientsData.totalNetDebt)} (${r.clientsData.clientRows.length} عميل | ${fmtNum(r.clientsData.totalPallets, 0)} طبلية طرفهم)</td></tr>
        </tbody>
      </table>

      <div style="font-size:11px;color:#64748b;text-align:center;margin-top:10px;">
        🤖 رسالة تلقائية كل يوم خميس الساعة 4:00 عصراً بتوقيت القاهرة من نظام <strong>${esc(r.factoryName)}</strong>.<br/>
        لتعديل قائمة الإيميلات المستلمة: من داخل البرنامج ⬅ الإعدادات ⬅ إدارة إيميلات التقرير الأسبوعي.
      </div>
    </div>
  </div>
</body>
</html>`;
}

function findHeadlessBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  return '';
}

function renderHtmlToPdfFile(htmlStr, outPdfPath) {
  const browserPath = findHeadlessBrowserExecutable();
  if (!browserPath) {
    console.warn('[WEEKLY_EMAIL] No headless Chrome/Edge binary found; skipping PDF attachment.');
    return false;
  }
  const tmpHtml = path.join(os.tmpdir(), `al_asimah_weekly_full_${Date.now()}.html`);
  fs.writeFileSync(tmpHtml, htmlStr, 'utf8');
  const fileUrl = 'file:///' + tmpHtml.replace(/\\/g, '/').replace(/^\/+/, '');
  try {
    execFileSync(browserPath, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--no-pdf-header-footer',
      `--print-to-pdf=${outPdfPath}`,
      fileUrl
    ], { stdio: 'pipe', timeout: 60000 });
    return fs.existsSync(outPdfPath) && fs.statSync(outPdfPath).size > 5000;
  } catch (err) {
    console.warn('[WEEKLY_EMAIL] PDF generation failed:', err?.message || err);
    return false;
  } finally {
    try { fs.unlinkSync(tmpHtml); } catch (_) {}
  }
}

async function main() {
  const cairo = getCairoParts();
  console.log(`[WEEKLY_EMAIL] Cairo now: ${cairo.ymd} (${cairo.weekday}) ${String(cairo.hour).padStart(2, '0')}:${String(cairo.minute).padStart(2, '0')} | force=${IS_FORCE_RUN} | dryRun=${IS_DRY_RUN}`);

  if (!IS_DRY_RUN && !IS_FORCE_RUN) {
    if (cairo.weekday !== 'Thu' || cairo.hour !== 16) {
      console.log(`[WEEKLY_EMAIL] Skipping scheduled run because Cairo time is ${cairo.weekday} ${cairo.hour}:xx (not Thu 16:xx).`);
      return;
    }
  }

  console.log('[WEEKLY_EMAIL] Fetching live factory database from Firebase...');
  const rawJsonStr = await fetchRawUtf8(FIREBASE_URL);
  const data = JSON.parse(rawJsonStr);
  const cfg = data?.factoryInfo?.weeklyEmailReportConfig || {};

  if (!IS_DRY_RUN && !IS_FORCE_RUN && cfg.enabled === false) {
    console.log('[WEEKLY_EMAIL] Weekly email report is paused in factoryInfo.weeklyEmailReportConfig. Skipping.');
    return;
  }

  const configuredRecipients = Array.isArray(cfg.recipients) && cfg.recipients.length > 0
    ? cfg.recipients.filter(r => r && r.active !== false && String(r.email || '').includes('@'))
    : DEFAULT_RECIPIENTS;

  const recipientEmails = Array.from(new Set(configuredRecipients.map(r => String(r.email).trim())));
  if (recipientEmails.length === 0) {
    console.log('[WEEKLY_EMAIL] No active recipient emails configured. Exiting.');
    return;
  }

  const pkg = computeFullExecutivePackage(data, cairo.ymd);
  const pdfFileName = `Al-Asimah_Weekly_Full_Report_${pkg.endYmd}.pdf`;
  const jsonFileName = `Al-Asimah_Full_Backup_${pkg.endYmd}.json`;
  const pdfOutPath = path.join(os.tmpdir(), pdfFileName);
  const jsonOutPath = path.join(os.tmpdir(), jsonFileName);

  // Write full restorable JSON backup attachment
  fs.writeFileSync(jsonOutPath, rawJsonStr, 'utf8');
  const jsonSizeKb = +(fs.statSync(jsonOutPath).size / 1024).toFixed(1);

  // Build & render 9-page PDF
  const pdfHtml = buildFull9PagePdfHtml(pkg);
  const pdfCreated = renderHtmlToPdfFile(pdfHtml, pdfOutPath);
  const pdfSizeKb = pdfCreated ? +(fs.statSync(pdfOutPath).size / 1024).toFixed(1) : 0;

  const emailBodyHtml = buildWeeklyEmailBodyHtml(pkg, pdfCreated, true, jsonSizeKb);
  const subject = `📊 التقرير الأسبوعي والشهري الشامل (PDF) + النسخة الاحتياطية (JSON) — ${pkg.factoryName} (${pkg.endYmd})`;

  console.log('[WEEKLY_EMAIL] Full Package Ready:', {
    weekPeriod: `${pkg.weekStartYmd} -> ${pkg.endYmd}`,
    mtdPeriod: `${pkg.monthStartYmd} -> ${pkg.endYmd}`,
    recipients: recipientEmails,
    banksTotalEgp: pkg.banks.totalEgp,
    clientsTotalNetDebt: pkg.clientsData.totalNetDebt,
    palletVaultLive: pkg.clientsData.palletVaultLive,
    pdfCreated,
    pdfPath: pdfCreated ? pdfOutPath : 'none',
    pdfSizeKb,
    jsonSizeKb,
    containsNaN: pdfHtml.includes('NaN')
  });

  if (IS_DRY_RUN) {
    console.log('[WEEKLY_EMAIL] Dry run complete.');
    return;
  }

  const senderEmail = process.env.GMAIL_SENDER || cfg.senderEmail || DEFAULT_SENDER;
  const appPassword = process.env.GMAIL_APP_PASSWORD || '';
  if (!appPassword) {
    throw new Error('GMAIL_APP_PASSWORD secret is missing! Please add GMAIL_APP_PASSWORD in GitHub repository Secrets.');
  }

  const nodemailer = require('nodemailer');
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: senderEmail, pass: appPassword }
  });

  const attachments = [];
  if (pdfCreated) {
    attachments.push({ filename: pdfFileName, path: pdfOutPath, contentType: 'application/pdf' });
  }
  attachments.push({ filename: jsonFileName, path: jsonOutPath, contentType: 'application/json' });

  const info = await transporter.sendMail({
    from: `"${pkg.factoryName} — التقارير والنسخ الاحتياطي التلقائي" <${senderEmail}>`,
    to: recipientEmails.join(', '),
    subject,
    html: emailBodyHtml,
    attachments
  });

  console.log('[WEEKLY_EMAIL] Sent Email + PDF + Full JSON Backup! MessageId:', info.messageId, 'To:', recipientEmails.join(', '));
  try { if (pdfCreated) fs.unlinkSync(pdfOutPath); } catch (_) {}
  try { fs.unlinkSync(jsonOutPath); } catch (_) {}
}

main().catch((err) => {
  console.error('[WEEKLY_EMAIL] FATAL ERROR:', err?.message || err);
  process.exit(1);
});
