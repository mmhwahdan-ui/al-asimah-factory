#!/usr/bin/env node
// ============================================================================
// AL-ASIMAH FACTORY — AUTOMATED WEEKLY PARTNER EMAIL REPORT (v226)
// Runs on GitHub Actions every Thursday at 4:00 PM Africa/Cairo time
// EVEN WHEN ALL COMPUTERS AND PHONES ARE COMPLETELY OFF!
// Reads live data & live recipient list directly from Firebase Realtime DB.
// ============================================================================

const https = require('https');
const fs = require('fs');
const path = require('path');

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
    weekday: parts.weekday // 'Thu', 'Sat', etc.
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

function fetchJsonUtf8(urlStr) {
  return new Promise((resolve, reject) => {
    https.get(urlStr, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} fetching Firebase`));
        return;
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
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

function computeWeeklyReportData(d, endYmd) {
  // Factory week: Saturday -> Thursday (6 days ending on Thursday, or last 6 days ending on endYmd)
  const startYmd = shiftYmd(endYmd, -5);
  const inRange = (rawDate) => {
    const y = String(rawDate || '').slice(0, 10);
    return y >= startYmd && y <= endYmd;
  };
  const monthStr = endYmd.slice(0, 7);

  // 1) Operated Logs in Week
  const conts = (d.logContainers || []).filter(Boolean);
  const logs = (d.logItems || []).filter(Boolean);
  const rawMats = (d.rawMaterials || []).filter(Boolean);
  const shpMeta = d.factoryInfo?.shipmentCostMeta || {};

  // Map containerId -> unitCostPerM3
  const contUnitCost = new Map();
  for (const c of conts) {
    const sup = String(c.supplierName || '');
    let uc = 0;
    const matchedRm = rawMats.find(rm =>
      rm && rm.isEntryCostApprovedEgp && Number(rm.unitCost || rm.costPerUnit || 0) > 0 && (
        (sup.includes('5559') && rm.code === 'RAW-LOG-5559') ||
        (sup.includes('21/10') && rm.code === 'RAW-LOG-2110') ||
        (rm.entryDate && c.arrivalDate && rm.entryDate === c.arrivalDate)
      )
    );
    if (matchedRm) uc = Number(matchedRm.unitCost || matchedRm.costPerUnit || 0);
    contUnitCost.set(c.id, uc);
  }

  const weekLogs = logs.filter(l => l.status === 'processed' && inRange(l.processedAt || l.updatedAt));
  const weekLogsVolM3 = +weekLogs.reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(3);
  const weekLogsCostEgp = +weekLogs.reduce((s, l) => s + (Number(l.volumeM3 || 0) * (contUnitCost.get(l.containerId) || 0)), 0).toFixed(2);
  const inStockLogs = logs.filter(l => l.status !== 'processed' && l.status !== 'sold');
  const inStockLogsVolM3 = +inStockLogs.reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(2);

  // 2) Finished Veneer Production in Week (net of rework pulls)
  const wms = (d.warehouseMovements || []).filter(Boolean);
  const weekProdMovs = wms.filter(m =>
    m.warehouseType === 'finished_veneers' &&
    ((m.direction === 'in' && m.movementCategory !== 'sales_return_in') || m.movementCategory === 'rework') &&
    inRange(m.operationDate || m.date || m.updatedAt)
  );
  let weekProdSheets = 0;
  let weekProdVolM3 = 0;
  for (const m of weekProdMovs) {
    const sh = Number(m.sheetsCount || 0);
    const lM = Number(m.lengthCm || 250) / 100;
    const wM = Number(m.widthCm || 125) / 100;
    const thkMatch = String(m.itemSummary || '').match(/تخانة\s*(\d+(?:\.\d+)?)/);
    const thkMm = Number(m.thicknessMm || (thkMatch ? thkMatch[1] : 1.5));
    const vol = Number(m.volumeM3 || ((thkMm / 1000) * lM * wM * sh));
    if (m.movementCategory === 'rework') {
      const good = Number(m.reworkGoodSheets || 0);
      const netDelta = -(sh - good);
      weekProdSheets += netDelta;
      weekProdVolM3 += (thkMm / 1000) * lM * wM * netDelta;
    } else {
      weekProdSheets += sh;
      weekProdVolM3 += vol;
    }
  }
  weekProdSheets = Math.round(weekProdSheets);
  weekProdVolM3 = +weekProdVolM3.toFixed(3);

  // 3) Finished Veneer Current Stock
  const activePallets = (d.pallets || []).filter(p => p && p.status === 'in_stock' && Number(p.sheetsCount || 0) > 0);
  const stockSheets = activePallets.reduce((s, p) => s + Number(p.sheetsCount || 0), 0);
  const stockVolM3 = +activePallets.reduce((s, p) => s + Number(p.volumeM3 || 0), 0).toFixed(3);
  const stockValueEgp = +activePallets.reduce((s, p) => s + Math.max(0, Number(p.totalValue || 0)), 0).toFixed(2);

  // 4) Orders & Sales in Week
  const allOrders = (d.productionOrders || []).filter(Boolean);
  const weekOrders = allOrders.filter(o => inRange(o.date || o.carDispatchVoucher?.dispatchDate));
  const weekOrdersRows = weekOrders.map(o => ({ orderNumber: o.orderNumber, date: String(o.date || '').slice(0, 10), clientName: o.clientName || '—', ...getOrderMetrics(o) }));
  const weekSalesSheets = weekOrdersRows.reduce((s, o) => s + o.sheets, 0);
  const weekSalesVolM3 = +weekOrdersRows.reduce((s, o) => s + o.volM3, 0).toFixed(3);
  const weekSalesEgp = +weekOrdersRows.reduce((s, o) => s + o.amount, 0).toFixed(2);

  // 5) Collections & Pallet Deposits in Week
  const finTxs = (d.financialTransactions || []).filter(Boolean);
  const weekCollections = finTxs.filter(t => inRange(t.date) && Number(t.paidAmount || 0) > 0 && t.type !== 'pallet_deposit_payment' && t.type !== 'pallet_deposit_refund');
  const weekCollectionsEgp = +weekCollections.reduce((s, t) => s + Number(t.paidAmount || 0), 0).toFixed(2);

  // Pallet Deposit Vault Live Balance
  const pdOpening = Number(d.factoryInfo?.palletDepositVaultOpeningBalance || 0);
  const pdIn = finTxs.filter(t => t.type === 'pallet_deposit_payment').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0);
  const pdOut = finTxs.filter(t => t.type === 'pallet_deposit_refund').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0);
  const palletVaultLiveEgp = +(pdOpening + pdIn - pdOut).toFixed(2);

  // 6) Scrap Sales (4 categories) in Week
  const admTxs = (d.adminCustodyTransactions || []).filter(Boolean);
  const weekScrapTxs = admTxs.filter(t => t.categoryKey === 'scrap_sale' && inRange(t.date));
  const scrapMap = {
    qorm: { label: '🪵 هوالك قُرم', kg: 0, egp: 0, count: 0 },
    peeler: { label: '⚙️ هوالك بلّر', kg: 0, egp: 0, count: 0 },
    filler: { label: '📦 هوالك حشو', kg: 0, egp: 0, count: 0 },
    peeler_strips: { label: '🎗️ هوالك شرائط بلّر', kg: 0, egp: 0, count: 0 }
  };
  for (const t of weekScrapTxs) {
    const key = scrapMap[t.scrapCategoryKey] ? t.scrapCategoryKey : 'peeler';
    scrapMap[key].count++;
    scrapMap[key].kg += Number(t.quantityKg || (Number(t.quantityTon || 0) * 1000) || 0);
    scrapMap[key].egp += Number(t.amount || 0);
  }
  const weekScrapEgp = +weekScrapTxs.reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const weekScrapTon = +(Object.values(scrapMap).reduce((s, x) => s + x.kg, 0) / 1000).toFixed(3);

  // 7) Weekly Expenses across ALL Vaults
  const acctTxs = (d.accountsTreasuryTransactions || []).filter(Boolean);
  const partTxs = (d.partnerCustodyTransactions || []).filter(Boolean);
  const bankDirectTxs = (d.companyBankDirectTransactions || []).filter(Boolean);

  const weekAcctExpEgp = +acctTxs.filter(t => t.direction === 'out' && t.analysisKey === 'expenses' && inRange(t.date)).reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const weekAdminExpEgp = +admTxs.filter(t => t.direction === 'out' && !t.isCarryover && inRange(t.date)).reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const weekPartnerExpEgp = +partTxs.filter(t => t.direction === 'out' && t.txType === 'expense_out' && inRange(t.date)).reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const weekBankVisaExpEgp = +bankDirectTxs.filter(t => t.direction === 'out' && inRange(t.date) && !t.customsAgencyId && t.targetType !== 'customs_agency').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
  const weekTotalExpensesEgp = +(weekAcctExpEgp + weekAdminExpEgp + weekPartnerExpEgp + weekBankVisaExpEgp).toFixed(2);

  // 8) Live Financial Balances (End of Week Snapshot)
  // Accounts Manager Treasury live balance
  const acctSets = (d.accountsTreasurySettlements || []).filter(Boolean);
  const lastAcctSet = acctSets[acctSets.length - 1];
  const openAcctTxs = acctTxs.filter(t => !t.isSettled && !t.settlementId);
  const acctOpenBase = lastAcctSet ? Number(lastAcctSet.closingBalance || 0) : Number(d.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
  const acctLiveEgp = +(acctOpenBase + openAcctTxs.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0)).toFixed(2);

  // Admin Custody live balance
  const openAdmTxs = admTxs.filter(t => !t.isSettled && !t.settlementId);
  const adminCustLiveEgp = +openAdmTxs.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0).toFixed(2);

  // Partners Custody live balances
  const calcPartnerLive = (pk) => {
    const openBal = Number(d.factoryInfo?.partnerCustodyInitialOpeningBalances?.[pk] || 0);
    const pAll = partTxs.filter(t => t.partnerKey === pk);
    const net = pAll.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0);
    return +(openBal + net).toFixed(2);
  };
  const abdelmonemCustEgp = calcPartnerLive('abdelmonem');
  const wahdanCustEgp = calcPartnerLive('wahdan');

  // FX Currency Vault live balances
  const fxTxs = (d.fxVaultTransactions || []).filter(Boolean);
  const fxOpeningMap = d.factoryInfo?.fxVaultOpeningBalances || {};
  const fxCurrSet = new Set(['USD', 'EUR', ...Object.keys(fxOpeningMap), ...fxTxs.map(t => String(t.currency || '').toUpperCase()).filter(Boolean)]);
  const fxBalances = [];
  for (const cur of fxCurrSet) {
    let bal = Number(fxOpeningMap[cur] || 0);
    for (const t of fxTxs) {
      if (String(t.currency || '').toUpperCase() !== cur) continue;
      const isIn = t.opMode === 'buy_fx_from_egp' || t.opMode === 'direct_in' || t.opMode === 'opening_in';
      bal += isIn ? Number(t.fxAmount || 0) : -Number(t.fxAmount || 0);
    }
    if (Math.abs(bal) > 0.001) fxBalances.push({ currency: cur, balance: +bal.toFixed(2) });
  }

  // Banks summary (using treasuryBalances.bankAccount + per-bank opening balances)
  const bankAccounts = (d.companyBankAccounts || []).filter(Boolean);
  const totalBanksEgp = +Number(d.treasuryBalances?.bankAccount || bankAccounts.reduce((s, b) => s + Number(b.openingBalance || 0), 0)).toFixed(2);

  // Month-to-date logs operated
  const mtdLogsM3 = +logs.filter(l => l.status === 'processed' && String(l.processedAt || l.updatedAt || '').slice(0, 7) === monthStr)
    .reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(2);
  const targetMonthlyLogsM3 = Number(d.factoryInfo?.breakEvenConfig?.targetMonthlyRawLogsM3 || 120);
  const mtdBreakEvenPct = targetMonthlyLogsM3 > 0 ? +Math.min(100, (mtdLogsM3 / targetMonthlyLogsM3) * 100).toFixed(1) : 0;

  // Clients total debt snapshot
  const partners = (d.partners || []).filter(p => p && p.type !== 'supplier');
  const clientsCount = partners.length;
  const totalPalletsAtClients = partners.reduce((s, p) => s + Number(p.finalNetPallets || 0), 0);

  return {
    factoryName: d.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة',
    startYmd,
    endYmd,
    monthStr,
    weekLogsCount: weekLogs.length,
    weekLogsVolM3,
    weekLogsCostEgp,
    weekProdSheets,
    weekProdVolM3,
    weekOrdersCount: weekOrdersRows.length,
    weekSalesSheets,
    weekSalesVolM3,
    weekSalesEgp,
    weekOrdersRows,
    weekCollectionsCount: weekCollections.length,
    weekCollectionsEgp,
    weekScrapEgp,
    weekScrapTon,
    scrapCategories: Object.values(scrapMap),
    weekAcctExpEgp,
    weekAdminExpEgp,
    weekPartnerExpEgp,
    weekBankVisaExpEgp,
    weekTotalExpensesEgp,
    totalBanksEgp,
    bankAccountsCount: bankAccounts.length,
    acctLiveEgp,
    adminCustLiveEgp,
    abdelmonemCustEgp,
    wahdanCustEgp,
    palletVaultLiveEgp,
    fxBalances,
    stockSheets,
    stockVolM3,
    stockValueEgp,
    inStockLogsCount: inStockLogs.length,
    inStockLogsVolM3,
    containersCount: conts.length,
    rawMats,
    mtdLogsM3,
    targetMonthlyLogsM3,
    mtdBreakEvenPct,
    clientsCount,
    totalPalletsAtClients
  };
}

function buildWeeklyEmailHtml(r) {
  const fxStr = r.fxBalances.length > 0
    ? r.fxBalances.map(x => `${fmtNum(x.balance, 2)} ${x.currency}`).join(' | ')
    : '0';
  const totalEgpLiquidity = +(r.totalBanksEgp + r.acctLiveEgp + r.adminCustLiveEgp + r.abdelmonemCustEgp + r.wahdanCustEgp).toFixed(2);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>التقرير الأسبوعي التنفيذي — ${r.factoryName}</title>
</head>
<body style="margin:0;padding:16px;background:#f1f5f9;font-family:Tahoma,Arial,'Segoe UI',sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <div style="max-width:760px;margin:0 auto;background:#ffffff;border:2px solid #0f766e;border-radius:14px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.08);">
    <!-- Header -->
    <div style="background:linear-gradient(135deg,#0f766e,#0369a1);color:#ffffff;padding:18px 22px;">
      <div style="font-size:20px;font-weight:900;">🏭 ${r.factoryName}</div>
      <div style="font-size:15px;font-weight:800;margin-top:4px;color:#e0f2fe;">
        📊 الملخص الأسبوعي التنفيذي للشركاء (تقرير الخميس التلقائي — 4:00 عصراً)
      </div>
      <div style="font-size:12px;margin-top:4px;color:#bae6fd;">
        الفترة المغطاة: من <strong>${r.startYmd}</strong> حتى <strong>${r.endYmd}</strong> | تحديث لحظي مباشر من السحابة
      </div>
    </div>

    <div style="padding:18px 20px;">
      <!-- 1. Weekly Activity KPIs -->
      <h2 style="font-size:14px;color:#0f766e;margin:0 0 10px 0;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">
        1️⃣ ملخص نشاط الأسبوع (${r.startYmd} ⬅ ${r.endYmd})
      </h2>
      <table width="100%" cellpadding="6" cellspacing="6" style="border-collapse:separate;margin-bottom:12px;">
        <tr>
          <td width="33%" style="background:#fefce8;border:1.5px solid #ca8a04;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#854d0e;">🌲 تشغيل الجذوع بالأسبوع</div>
            <div style="font-size:16px;font-weight:900;color:#854d0e;margin-top:3px;">${r.weekLogsCount} جذع (${fmtNum(r.weekLogsVolM3, 2)} م³)</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">التكلفة: ${fmtMoney(r.weekLogsCostEgp)}</div>
          </td>
          <td width="33%" style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#166534;">🪵 صافي إنتاج القشرة بالأسبوع</div>
            <div style="font-size:16px;font-weight:900;color:#15803d;margin-top:3px;">${fmtNum(r.weekProdSheets, 0)} قطعة</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">الحجم: ${fmtNum(r.weekProdVolM3, 3)} م³</div>
          </td>
          <td width="33%" style="background:#eff6ff;border:1.5px solid #2563eb;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#1e40af;">🚚 مبيعات وطلبيات الأسبوع</div>
            <div style="font-size:16px;font-weight:900;color:#1d4ed8;margin-top:3px;">${fmtMoney(r.weekSalesEgp)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">${r.weekOrdersCount} طلبية | ${fmtNum(r.weekSalesSheets, 0)} قطعة (${fmtNum(r.weekSalesVolM3, 2)} م³)</div>
          </td>
        </tr>
        <tr>
          <td style="background:#ecfdf5;border:1.5px solid #059669;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#065f46;">💵 تحصيلات العملاء بالأسبوع</div>
            <div style="font-size:16px;font-weight:900;color:#047857;margin-top:3px;">${fmtMoney(r.weekCollectionsEgp)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">${r.weekCollectionsCount} دفعة تحصيل</div>
          </td>
          <td style="background:#f0fdfa;border:1.5px solid #0d9488;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#115e59;">♻️ مبيعات الهوالك بالأسبوع</div>
            <div style="font-size:16px;font-weight:900;color:#0f766e;margin-top:3px;">${fmtMoney(r.weekScrapEgp)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">الوزن: ${fmtNum(r.weekScrapTon, 3)} طن</div>
          </td>
          <td style="background:#fef2f2;border:1.5px solid #dc2626;border-radius:8px;padding:10px;vertical-align:top;">
            <div style="font-size:11px;font-weight:700;color:#991b1b;">💸 مصروفات الأسبوع الكلية</div>
            <div style="font-size:16px;font-weight:900;color:#dc2626;margin-top:3px;">${fmtMoney(r.weekTotalExpensesEgp)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:2px;">خزينة: ${fmtMoney(r.weekAcctExpEgp)} | إداري: ${fmtMoney(r.weekAdminExpEgp)}</div>
          </td>
        </tr>
      </table>

      <!-- 2. Live Financial Balances -->
      <h2 style="font-size:14px;color:#0369a1;margin:14px 0 8px 0;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">
        2️⃣ الموقف المالي وأرصدة الخزن والبنوك (حتى ${r.endYmd})
      </h2>
      <table width="100%" cellpadding="7" cellspacing="0" style="border-collapse:collapse;font-size:12px;margin-bottom:12px;">
        <thead>
          <tr style="background:#e2e8f0;color:#0f172a;">
            <th style="border:1px solid #cbd5e1;text-align:right;">الحساب / الخزنة</th>
            <th style="border:1px solid #cbd5e1;text-align:center;">الرصيد الحالي</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="border:1px solid #cbd5e1;">🏦 إجمالي أرصدة البنوك (${r.bankAccountsCount} حساب)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#0f766e;">${fmtMoney(r.totalBanksEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">💰 خزينة مدير الحسابات</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#b45309;">${fmtMoney(r.acctLiveEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">💼 عهدة المدير الإداري</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#6d28d9;">${fmtMoney(r.adminCustLiveEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">👑 عهدة م. عبد المنعم</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${fmtMoney(r.abdelmonemCustEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">👑 عهدة م. محمد وهدان</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${fmtMoney(r.wahdanCustEgp)}</td></tr>
          <tr style="background:#ecfdf5;"><td style="border:1px solid #cbd5e1;font-weight:900;">💎 إجمالي السيولة النقدية والبنكية (ج.م)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#047857;font-size:13px;">${fmtMoney(totalEgpLiquidity)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">🛡️ خزنة تأمين الطبالي المستقلة</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#0369a1;">${fmtMoney(r.palletVaultLiveEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">💶 خزنة العملات الأجنبية (EUR / USD)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#0369a1;">${fxStr}</td></tr>
        </tbody>
      </table>

      <!-- 3. Warehouses & Break-Even Progress -->
      <h2 style="font-size:14px;color:#047857;margin:14px 0 8px 0;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">
        3️⃣ موقف المخازن ونقطة التعادل الشهرية (شهر ${r.monthStr})
      </h2>
      <table width="100%" cellpadding="7" cellspacing="0" style="border-collapse:collapse;font-size:12px;margin-bottom:12px;">
        <tbody>
          <tr><td style="border:1px solid #cbd5e1;">🪵 مخزن القشرة التامة المتاح (غير مباع)</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${fmtNum(r.stockSheets, 0)} قطعة | ${fmtNum(r.stockVolM3, 3)} م³ | القيمة: ${fmtMoney(r.stockValueEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">🌲 مخزن الجذوع الخام المتاح</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${r.containersCount} حاوية | ${r.inStockLogsCount} جذع متاح (${fmtNum(r.inStockLogsVolM3, 2)} م³)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;">👤 العملاء والطبالي</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;">${r.clientsCount} عميل | ${fmtNum(r.totalPalletsAtClients, 0)} طبلية طرف العملاء</td></tr>
          <tr style="background:#fffbeb;"><td style="border:1px solid #cbd5e1;font-weight:900;">⚖️ تقدم تشغيل الجذوع نحو تعادل شهر ${r.monthStr}</td><td style="border:1px solid #cbd5e1;text-align:center;font-weight:900;color:#b45309;">${fmtNum(r.mtdLogsM3, 2)} م³ من أصل ${r.targetMonthlyLogsM3} م³ (${r.mtdBreakEvenPct}%)</td></tr>
        </tbody>
      </table>

      ${r.weekOrdersRows.length > 0 ? `
        <h2 style="font-size:14px;color:#b45309;margin:14px 0 8px 0;border-bottom:2px solid #e2e8f0;padding-bottom:5px;">
          4️⃣ طلبيات ومبيعات الأسبوع (${r.weekOrdersRows.length} طلبية)
        </h2>
        <table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:11.5px;margin-bottom:12px;">
          <thead>
            <tr style="background:#fef3c7;">
              <th style="border:1px solid #cbd5e1;">رقم الطلبية</th>
              <th style="border:1px solid #cbd5e1;">التاريخ</th>
              <th style="border:1px solid #cbd5e1;text-align:right;">العميل</th>
              <th style="border:1px solid #cbd5e1;">الأفرخ</th>
              <th style="border:1px solid #cbd5e1;">القيمة</th>
            </tr>
          </thead>
          <tbody>
            ${r.weekOrdersRows.map(o => `
              <tr>
                <td style="border:1px solid #cbd5e1;text-align:center;font-weight:800;">${o.orderNumber}</td>
                <td style="border:1px solid #cbd5e1;text-align:center;">${o.date}</td>
                <td style="border:1px solid #cbd5e1;">${o.clientName}</td>
                <td style="border:1px solid #cbd5e1;text-align:center;">${fmtNum(o.sheets, 0)}</td>
                <td style="border:1px solid #cbd5e1;text-align:center;font-weight:800;">${fmtMoney(o.amount)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}

      <div style="margin-top:16px;padding:10px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:11px;color:#475569;text-align:center;">
        🤖 رسالة تلقائية من <strong>نظام إدارة ${r.factoryName}</strong> — تُرسل أوتوماتيكياً كل يوم خميس الساعة 4:00 عصراً بتوقيت القاهرة.<br/>
        لإضافة أو تعديل الإيميلات المستلمة: من داخل البرنامج ⬅ الإعدادات ⬅ <strong>📧 إعدادات التقرير الأسبوعي بالإيميل</strong>.
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const cairo = getCairoParts();
  console.log(`[WEEKLY_EMAIL] Cairo now: ${cairo.ymd} (${cairo.weekday}) ${String(cairo.hour).padStart(2, '0')}:${String(cairo.minute).padStart(2, '0')} | force=${IS_FORCE_RUN} | dryRun=${IS_DRY_RUN}`);

  // Dual-cron DST guard (handles both Cairo Winter UTC+2 and Summer DST UTC+3 cleanly!)
  // Scheduled runs trigger at 13:00 UTC and 14:00 UTC on Thursdays; ONLY proceed when Cairo hour === 16 (4 PM)!
  if (!IS_DRY_RUN && !IS_FORCE_RUN) {
    if (cairo.weekday !== 'Thu' || cairo.hour !== 16) {
      console.log(`[WEEKLY_EMAIL] Skipping scheduled run because Cairo time is ${cairo.weekday} ${cairo.hour}:xx (not Thu 16:xx).`);
      return;
    }
  }

  console.log('[WEEKLY_EMAIL] Fetching live factory data from Firebase...');
  const data = await fetchJsonUtf8(FIREBASE_URL);
  const cfg = data?.factoryInfo?.weeklyEmailReportConfig || {};

  if (!IS_DRY_RUN && !IS_FORCE_RUN && cfg.enabled === false) {
    console.log('[WEEKLY_EMAIL] Weekly email report is paused/disabled in factoryInfo.weeklyEmailReportConfig. Skipping.');
    return;
  }

  // Resolve active recipients from live Firebase config (so Partners can add/edit/remove emails inside the app anytime!)
  const configuredRecipients = Array.isArray(cfg.recipients) && cfg.recipients.length > 0
    ? cfg.recipients.filter(r => r && r.active !== false && String(r.email || '').includes('@'))
    : DEFAULT_RECIPIENTS;

  const recipientEmails = Array.from(new Set(configuredRecipients.map(r => String(r.email).trim())));
  if (recipientEmails.length === 0) {
    console.log('[WEEKLY_EMAIL] No active recipient emails configured. Exiting.');
    return;
  }

  const report = computeWeeklyReportData(data, cairo.ymd);
  const html = buildWeeklyEmailHtml(report);
  const subject = `📊 التقرير الأسبوعي التنفيذي — ${report.factoryName} (${report.startYmd} إلى ${report.endYmd})`;

  console.log('[WEEKLY_EMAIL] Report built successfully:', {
    period: `${report.startYmd} -> ${report.endYmd}`,
    recipients: recipientEmails,
    weekLogs: `${report.weekLogsCount} (${report.weekLogsVolM3} m3)`,
    weekProd: `${report.weekProdSheets} sheets (${report.weekProdVolM3} m3)`,
    weekSales: report.weekSalesEgp,
    weekCollections: report.weekCollectionsEgp,
    weekScrap: report.weekScrapEgp,
    weekExpenses: report.weekTotalExpensesEgp,
    htmlLength: html.length,
    containsNaN: html.includes('NaN')
  });

  if (IS_DRY_RUN) {
    const outPath = path.join(__dirname, '..', 'weekly_report_preview.tmp.html');
    fs.writeFileSync(outPath, html, 'utf8');
    console.log('[WEEKLY_EMAIL] Dry run complete — preview saved to', outPath);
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
    auth: {
      user: senderEmail,
      pass: appPassword
    }
  });

  const info = await transporter.sendMail({
    from: `"${report.factoryName} — التقارير التلقائية" <${senderEmail}>`,
    to: recipientEmails.join(', '),
    subject,
    html
  });

  console.log('[WEEKLY_EMAIL] Email sent successfully! MessageId:', info.messageId, 'To:', recipientEmails.join(', '));
}

main().catch((err) => {
  console.error('[WEEKLY_EMAIL] FATAL ERROR:', err?.message || err);
  process.exit(1);
});
