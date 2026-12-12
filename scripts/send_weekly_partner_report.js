#!/usr/bin/env node
// ============================================================================
// AL-ASIMAH FACTORY — AUTOMATED WEEKLY PARTNER EMAIL + OFFICIAL A4 PDF (v227)
// Runs on GitHub Actions every Thursday at 4:00 PM Africa/Cairo time
// EVEN WHEN ALL COMPUTERS AND PHONES ARE COMPLETELY OFF!
// - Reads live data & live recipient list directly from Firebase Realtime DB.
// - Generates a crisp vector A4 Arabic PDF report (via headless Chrome/Edge)
//   and attaches it to the executive summary email!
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

function resolveLogoDataUrl(d) {
  if (d?.factoryInfo?.logoDataUrl && String(d.factoryInfo.logoDataUrl).startsWith('data:image/')) {
    return d.factoryInfo.logoDataUrl;
  }
  try {
    const svgPath = path.join(__dirname, '..', 'icons', 'logo.svg');
    if (fs.existsSync(svgPath)) {
      const b64 = fs.readFileSync(svgPath).toString('base64');
      return `data:image/svg+xml;base64,${b64}`;
    }
    const pngPath = path.join(__dirname, '..', 'icons', 'icon-192.png');
    if (fs.existsSync(pngPath)) {
      const b64 = fs.readFileSync(pngPath).toString('base64');
      return `data:image/png;base64,${b64}`;
    }
  } catch (_) {}
  return '';
}

function computeWeeklyReportData(d, endYmd) {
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

  // Always resolve authoritative approved unitCost from shipmentCostMeta first
  const shpMetaMap = d.factoryInfo?.shipmentCostMeta || {};
  const resolvedRawMats = rawMats.map(rm => {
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
    let uc = 0;
    const matchedRm = resolvedRawMats.find(rm =>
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

  const pdOpening = Number(d.factoryInfo?.palletDepositVaultOpeningBalance || 0);
  const pdIn = finTxs.filter(t => t.type === 'pallet_deposit_payment').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0);
  const pdOut = finTxs.filter(t => t.type === 'pallet_deposit_refund').reduce((s, t) => s + Number(t.paidAmount || t.totalAmount || 0), 0);
  const palletVaultLiveEgp = +(pdOpening + pdIn - pdOut).toFixed(2);

  // 6) Scrap Sales (4 categories) in Week
  const admTxs = (d.adminCustodyTransactions || []).filter(Boolean);
  const weekScrapTxs = admTxs.filter(t => t.categoryKey === 'scrap_sale' && inRange(t.date));
  const scrapMap = {
    qorm: { label: 'هوالك قُرم', kg: 0, egp: 0, count: 0 },
    peeler: { label: 'هوالك بلّر', kg: 0, egp: 0, count: 0 },
    filler: { label: 'هوالك حشو', kg: 0, egp: 0, count: 0 },
    peeler_strips: { label: 'هوالك شرائط بلّر', kg: 0, egp: 0, count: 0 }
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

  // 8) Live Financial Balances
  const acctSets = (d.accountsTreasurySettlements || []).filter(Boolean);
  const lastAcctSet = acctSets[acctSets.length - 1];
  const openAcctTxs = acctTxs.filter(t => !t.isSettled && !t.settlementId);
  const acctOpenBase = lastAcctSet ? Number(lastAcctSet.closingBalance || 0) : Number(d.factoryInfo?.accountsTreasuryInitialOpeningBalance || 0);
  const acctLiveEgp = +(acctOpenBase + openAcctTxs.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0)).toFixed(2);

  const openAdmTxs = admTxs.filter(t => !t.isSettled && !t.settlementId);
  const adminCustLiveEgp = +openAdmTxs.reduce((s, t) => s + (t.direction === 'in' ? Number(t.amount || 0) : -Number(t.amount || 0)), 0).toFixed(2);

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

  const bankAccounts = (d.companyBankAccounts || []).filter(Boolean);
  const totalBanksEgp = +Number(d.treasuryBalances?.bankAccount || bankAccounts.reduce((s, b) => s + Number(b.openingBalance || 0), 0)).toFixed(2);

  // Month-to-date logs operated
  const mtdLogsM3 = +logs.filter(l => l.status === 'processed' && String(l.processedAt || l.updatedAt || '').slice(0, 7) === monthStr)
    .reduce((s, l) => s + Number(l.volumeM3 || 0), 0).toFixed(2);
  const targetMonthlyLogsM3 = Number(d.factoryInfo?.breakEvenConfig?.targetMonthlyRawLogsM3 || 120);
  const mtdBreakEvenPct = targetMonthlyLogsM3 > 0 ? +Math.min(100, (mtdLogsM3 / targetMonthlyLogsM3) * 100).toFixed(1) : 0;

  const partners = (d.partners || []).filter(p => p && p.type !== 'supplier');
  const clientsCount = partners.length;
  const totalPalletsAtClients = partners.reduce((s, p) => s + Number(p.finalNetPallets || 0), 0);

  return {
    factoryName: d.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة',
    logoDataUrl: resolveLogoDataUrl(d),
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
    rawMats: resolvedRawMats,
    mtdLogsM3,
    targetMonthlyLogsM3,
    mtdBreakEvenPct,
    clientsCount,
    totalPalletsAtClients
  };
}

function buildWeeklyPdfHtml(r) {
  const fxStr = r.fxBalances.length > 0
    ? r.fxBalances.map(x => `<span dir="ltr" style="display:inline-block;">${fmtNum(x.balance, 2)} ${x.currency}</span>`).join(' &nbsp;|&nbsp; ')
    : '0';
  const totalEgpLiquidity = +(r.totalBanksEgp + r.acctLiveEgp + r.adminCustLiveEgp + r.abdelmonemCustEgp + r.wahdanCustEgp).toFixed(2);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>التقرير الأسبوعي التنفيذي — ${r.factoryName}</title>
  <style>
    @page { size: A4 portrait; margin: 9mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      direction: rtl;
      text-align: right;
      font-family: 'Noto Sans Arabic', 'Tahoma', 'DejaVu Sans', Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page-frame {
      border: 2px solid #0f172a;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 10px;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2.5px solid #0f766e;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .header-title { font-size: 17px; font-weight: 900; color: #0f172a; }
    .header-sub { font-size: 12.5px; font-weight: 800; color: #0369a1; margin-top: 2px; }
    .header-meta { font-size: 10px; font-weight: 700; color: #334155; margin-top: 2px; }
    .meta-box {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 5px 9px;
      background: #f8fafc;
      font-size: 10px;
      font-weight: 800;
      color: #334155;
      text-align: left;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 12px;
    }
    .kpi {
      border-radius: 8px;
      padding: 8px 10px;
      border: 1.5px solid #cbd5e1;
    }
    .kpi-lbl { font-size: 10px; font-weight: 800; }
    .kpi-val { font-size: 14px; font-weight: 900; margin-top: 2px; }
    .kpi-sub { font-size: 9.5px; color: #475569; margin-top: 2px; }
    h3 {
      font-size: 12.5px;
      font-weight: 900;
      color: #0f766e;
      margin: 10px 0 6px 0;
      padding-bottom: 3px;
      border-bottom: 1.5px solid #e2e8f0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      margin-bottom: 8px;
    }
    th, td {
      border: 1px solid #475569;
      padding: 4.5px 6px;
      text-align: center;
      vertical-align: middle;
    }
    th { background: #e2e8f0; font-weight: 900; color: #0f172a; }
    tfoot td { background: #f1f5f9; font-weight: 900; }
    .right { text-align: right; }
    .footer {
      display: flex;
      justify-content: space-between;
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px dashed #64748b;
      font-size: 9.5px;
      font-weight: 800;
      color: #475569;
    }
  </style>
</head>
<body>
  <!-- PAGE 1: WEEKLY EXECUTIVE SUMMARY & FINANCIAL POSITION -->
  <div class="page-frame">
    <div class="header">
      <div>
        <div class="header-title">${r.factoryName}</div>
        <div class="header-sub">التقرير الأسبوعي التنفيذي التلقائي للشركاء (كل خميس 4:00 عصراً)</div>
        <div class="header-meta">الفترة الأسبوعية: من <strong>${r.startYmd}</strong> إلى <strong>${r.endYmd}</strong></div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <div class="meta-box">
          <div>تاريخ الإصدار: ${r.endYmd}</div>
          <div>التوقيت: الخميس 4:00 عصراً</div>
          <div>المصدر: النظام السحابي المباشر</div>
        </div>
        ${r.logoDataUrl ? `<img src="${r.logoDataUrl}" alt="Logo" style="height:48px;width:auto;object-fit:contain;" />` : ''}
      </div>
    </div>

    <h3>1) ملخص مؤشرات النشاط الأسبوعي (${r.startYmd} إلى ${r.endYmd})</h3>
    <div class="kpi-grid">
      <div class="kpi" style="background:#fefce8;border-color:#ca8a04;">
        <div class="kpi-lbl" style="color:#854d0e;">تشغيل الجذوع بالأسبوع</div>
        <div class="kpi-val" style="color:#854d0e;">${r.weekLogsCount} جذع (${fmtNum(r.weekLogsVolM3, 2)} م³)</div>
        <div class="kpi-sub">التكلفة: ${fmtMoney(r.weekLogsCostEgp)}</div>
      </div>
      <div class="kpi" style="background:#f0fdf4;border-color:#16a34a;">
        <div class="kpi-lbl" style="color:#166534;">صافي إنتاج القشرة بالأسبوع</div>
        <div class="kpi-val" style="color:#15803d;">${fmtNum(r.weekProdSheets, 0)} قطعة</div>
        <div class="kpi-sub">الحجم: ${fmtNum(r.weekProdVolM3, 3)} م³</div>
      </div>
      <div class="kpi" style="background:#eff6ff;border-color:#2563eb;">
        <div class="kpi-lbl" style="color:#1e40af;">مبيعات وطلبيات الأسبوع</div>
        <div class="kpi-val" style="color:#1d4ed8;">${fmtMoney(r.weekSalesEgp)}</div>
        <div class="kpi-sub">${r.weekOrdersCount} طلبية | ${fmtNum(r.weekSalesSheets, 0)} قطعة (${fmtNum(r.weekSalesVolM3, 2)} م³)</div>
      </div>
      <div class="kpi" style="background:#ecfdf5;border-color:#059669;">
        <div class="kpi-lbl" style="color:#065f46;">تحصيلات العملاء بالأسبوع</div>
        <div class="kpi-val" style="color:#047857;">${fmtMoney(r.weekCollectionsEgp)}</div>
        <div class="kpi-sub">${r.weekCollectionsCount} دفعة تحصيل</div>
      </div>
      <div class="kpi" style="background:#f0fdfa;border-color:#0d9488;">
        <div class="kpi-lbl" style="color:#115e59;">مبيعات الهوالك بالأسبوع</div>
        <div class="kpi-val" style="color:#0f766e;">${fmtMoney(r.weekScrapEgp)}</div>
        <div class="kpi-sub">الوزن: ${fmtNum(r.weekScrapTon, 3)} طن</div>
      </div>
      <div class="kpi" style="background:#fef2f2;border-color:#dc2626;">
        <div class="kpi-lbl" style="color:#991b1b;">إجمالي مصروفات الأسبوع</div>
        <div class="kpi-val" style="color:#dc2626;">${fmtMoney(r.weekTotalExpensesEgp)}</div>
        <div class="kpi-sub">خزينة: ${fmtMoney(r.weekAcctExpEgp)} | إداري: ${fmtMoney(r.weekAdminExpEgp)}</div>
      </div>
    </div>

    <h3>2) الموقف المالي وأرصدة الخزن والبنوك بنهاية الأسبوع (${r.endYmd})</h3>
    <table>
      <thead>
        <tr>
          <th style="width:55%;">الحساب / الخزنة</th>
          <th>الرصيد الفعلي الحالي</th>
        </tr>
      </thead>
      <tbody>
        <tr><td class="right"><strong>إجمالي أرصدة البنوك المعتمدة (${r.bankAccountsCount} حساب)</strong></td><td style="font-weight:900;color:#0f766e;">${fmtMoney(r.totalBanksEgp)}</td></tr>
        <tr><td class="right">خزينة مدير الحسابات</td><td style="font-weight:900;color:#b45309;">${fmtMoney(r.acctLiveEgp)}</td></tr>
        <tr><td class="right">عهدة المدير الإداري</td><td style="font-weight:900;color:#6d28d9;">${fmtMoney(r.adminCustLiveEgp)}</td></tr>
        <tr><td class="right">عهدة م. عبد المنعم</td><td style="font-weight:900;">${fmtMoney(r.abdelmonemCustEgp)}</td></tr>
        <tr><td class="right">عهدة م. محمد وهدان</td><td style="font-weight:900;">${fmtMoney(r.wahdanCustEgp)}</td></tr>
        <tr style="background:#dcfce7;"><td class="right"><strong>إجمالي السيولة النقدية والبنكية (ج.م)</strong></td><td style="font-weight:900;color:#047857;font-size:12px;">${fmtMoney(totalEgpLiquidity)}</td></tr>
        <tr><td class="right">خزنة تأمين الطبالي المستقلة</td><td style="font-weight:900;color:#0369a1;">${fmtMoney(r.palletVaultLiveEgp)}</td></tr>
        <tr><td class="right">خزنة العملات الأجنبية (EUR / USD)</td><td style="font-weight:900;color:#0369a1;">${fxStr}</td></tr>
      </tbody>
    </table>

    <h3>3) موقف المخازن ونقطة التعادل لشهر ${r.monthStr}</h3>
    <table>
      <tbody>
        <tr><td class="right" style="width:45%;"><strong>مخزن القشرة التامة المتاح (غير مباع)</strong></td><td><strong>${fmtNum(r.stockSheets, 0)} قطعة</strong> | <strong>${fmtNum(r.stockVolM3, 3)} م³</strong> | القيمة: <strong>${fmtMoney(r.stockValueEgp)}</strong></td></tr>
        <tr><td class="right"><strong>مخزن الجذوع الخام المتاح</strong></td><td><strong>${r.containersCount} حاوية</strong> | <strong>${r.inStockLogsCount} جذع متاح</strong> (<strong>${fmtNum(r.inStockLogsVolM3, 2)} م³</strong>)</td></tr>
        <tr><td class="right"><strong>العملاء والطبالي الخشبية</strong></td><td><strong>${r.clientsCount} عميل</strong> | إجمالي الطبالي طرف العملاء: <strong>${fmtNum(r.totalPalletsAtClients, 0)} طبلية</strong></td></tr>
        <tr style="background:#fffbeb;"><td class="right"><strong>تقدم تشغيل الجذوع نحو تعادل شهر ${r.monthStr}</strong></td><td style="font-weight:900;color:#b45309;">${fmtNum(r.mtdLogsM3, 2)} م³ من أصل ${r.targetMonthlyLogsM3} م³ (${r.mtdBreakEvenPct}%)</td></tr>
      </tbody>
    </table>

    <div class="footer">
      <span>${r.factoryName} — تقرير أسبوعي رسمي للشركاء</span>
      <span>صفحة 1 — الملخص التنفيذي والموقف المالي</span>
      <span>تاريخ الإصدار: ${r.endYmd}</span>
    </div>
  </div>

  <!-- PAGE 2: WEEKLY ORDERS, SCRAP BREAKDOWN & RAW SHIPMENTS -->
  <div class="page-frame page-break">
    <div class="header">
      <div>
        <div class="header-title">${r.factoryName}</div>
        <div class="header-sub">تفاصيل طلبيات الأسبوع والهوالك ورسائل الخام</div>
        <div class="header-meta">الفترة الأسبوعية: من <strong>${r.startYmd}</strong> إلى <strong>${r.endYmd}</strong></div>
      </div>
      ${r.logoDataUrl ? `<img src="${r.logoDataUrl}" alt="Logo" style="height:44px;width:auto;object-fit:contain;" />` : ''}
    </div>

    <h3>4) كشف طلبيات ومبيعات الأسبوع (${r.weekOrdersRows.length} طلبية)</h3>
    <table>
      <thead>
        <tr><th>#</th><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الحجم (م³)</th><th>القيمة</th></tr>
      </thead>
      <tbody>
        ${r.weekOrdersRows.map((o, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${o.orderNumber}</strong></td>
            <td>${o.date}</td>
            <td class="right"><strong>${o.clientName}</strong></td>
            <td>${fmtNum(o.sheets, 0)}</td>
            <td>${fmtNum(o.volM3, 3)}</td>
            <td><strong>${fmtMoney(o.amount)}</strong></td>
          </tr>
        `).join('') || '<tr><td colspan="7">لا توجد طلبيات مسجلة خلال هذه الفترة</td></tr>'}
      </tbody>
      ${r.weekOrdersRows.length > 0 ? `
        <tfoot>
          <tr>
            <td colspan="4">الإجمالي (${r.weekOrdersRows.length} طلبية)</td>
            <td>${fmtNum(r.weekSalesSheets, 0)}</td>
            <td>${fmtNum(r.weekSalesVolM3, 3)} م³</td>
            <td>${fmtMoney(r.weekSalesEgp)}</td>
          </tr>
        </tfoot>
      ` : ''}
    </table>

    <h3>5) تفصيل مبيعات الهوالك الـ 4 أصناف خلال الأسبوع</h3>
    <table>
      <thead>
        <tr><th>صنف الهالك</th><th>عدد العمليات</th><th>الكمية (كجم)</th><th>الكمية (طن)</th><th>إجمالي الإيراد</th></tr>
      </thead>
      <tbody>
        ${r.scrapCategories.map(c => `
          <tr>
            <td class="right"><strong>${c.label}</strong></td>
            <td>${c.count}</td>
            <td>${fmtNum(c.kg, 0)} كجم</td>
            <td>${fmtNum(c.kg / 1000, 3)} طن</td>
            <td style="color:#047857;"><strong>${fmtMoney(c.egp)}</strong></td>
          </tr>
        `).join('')}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="2">الإجمالي الأسبوعي</td>
          <td>${fmtNum(r.weekScrapTon * 1000, 0)} كجم</td>
          <td>${fmtNum(r.weekScrapTon, 3)} طن</td>
          <td style="color:#047857;">${fmtMoney(r.weekScrapEgp)}</td>
        </tr>
      </tfoot>
    </table>

    <h3>6) رصيد وتكلفة رسائل الجذوع الخام بالمخزن (${r.rawMats.length} رسالة)</h3>
    <table>
      <thead>
        <tr><th>الكود</th><th>الرسالة / الصنف</th><th>المتاح (م³)</th><th>تكلفة 1 م³ المعتمدة</th><th>إجمالي القيمة</th></tr>
      </thead>
      <tbody>
        ${r.rawMats.map(rm => {
          const uc = Number(rm.unitCost ?? rm.costPerUnit ?? 0);
          const pending = !rm.isEntryCostApprovedEgp && uc <= 0;
          return `
            <tr>
              <td><strong>${rm.code}</strong></td>
              <td class="right">${rm.name}</td>
              <td><strong>${fmtNum(rm.quantity || 0, 3)} م³</strong></td>
              <td>${pending ? '0 ج.م (بانتظار الاعتماد)' : fmtMoney(uc)}</td>
              <td><strong>${pending ? '0 ج.م' : fmtMoney(Number(rm.quantity || 0) * uc)}</strong></td>
            </tr>
          `;
        }).join('') || '<tr><td colspan="5">لا توجد رسائل مسجلة</td></tr>'}
      </tbody>
    </table>

    <div class="footer">
      <span>${r.factoryName} — تقرير أسبوعي رسمي للشركاء</span>
      <span>صفحة 2 — تفاصيل الطلبيات والهوالك ورسائل الخام</span>
      <span>تاريخ الإصدار: ${r.endYmd}</span>
    </div>
  </div>
</body>
</html>`;
}

function buildWeeklyEmailBodyHtml(r, hasPdfAttached) {
  const totalEgpLiquidity = +(r.totalBanksEgp + r.acctLiveEgp + r.adminCustLiveEgp + r.abdelmonemCustEgp + r.wahdanCustEgp).toFixed(2);
  const fxStr = r.fxBalances.length > 0
    ? r.fxBalances.map(x => `<span dir="ltr" style="display:inline-block;">${fmtNum(x.balance, 2)} ${x.currency}</span>`).join(' &nbsp;|&nbsp; ')
    : '0';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:14px;background:#f1f5f9;font-family:Tahoma,Arial,'Segoe UI',sans-serif;direction:rtl;text-align:right;color:#0f172a;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border:2px solid #0f766e;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0f766e,#0369a1);color:#fff;padding:16px 20px;">
      <div style="font-size:18px;font-weight:900;">🏭 ${r.factoryName}</div>
      <div style="font-size:14px;font-weight:800;margin-top:3px;color:#e0f2fe;">📊 الملخص الأسبوعي التنفيذي للشركاء (${r.startYmd} إلى ${r.endYmd})</div>
    </div>
    <div style="padding:16px 18px;">
      ${hasPdfAttached ? `
        <div style="background:#ecfdf5;border:1.5px solid #059669;border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:13px;font-weight:800;color:#065f46;">
          📎 <strong>مرفق مع هذه الرسالة ملف الـ PDF الرسمي الكامل</strong> (صفحتان A4 جاهزتان للطباعة والحفظ والمشاركة).
        </div>
      ` : ''}
      <table width="100%" cellpadding="7" cellspacing="0" style="border-collapse:collapse;font-size:12.5px;margin-bottom:10px;">
        <tbody>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">🌲 تشغيل الجذوع بالأسبوع</td><td style="border:1px solid #cbd5e1;font-weight:900;">${r.weekLogsCount} جذع (${fmtNum(r.weekLogsVolM3, 2)} م³)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">🪵 صافي الإنتاج بالأسبوع</td><td style="border:1px solid #cbd5e1;font-weight:900;color:#15803d;">${fmtNum(r.weekProdSheets, 0)} قطعة (${fmtNum(r.weekProdVolM3, 3)} م³)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">🚚 مبيعات وطلبيات الأسبوع</td><td style="border:1px solid #cbd5e1;font-weight:900;color:#1d4ed8;">${fmtMoney(r.weekSalesEgp)} (${r.weekOrdersCount} طلبية)</td></tr>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">💵 التحصيلات + الهوالك</td><td style="border:1px solid #cbd5e1;font-weight:900;color:#047857;">تحصيلات: ${fmtMoney(r.weekCollectionsEgp)} | هوالك: ${fmtMoney(r.weekScrapEgp)}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">💸 مصروفات الأسبوع الكلية</td><td style="border:1px solid #cbd5e1;font-weight:900;color:#dc2626;">${fmtMoney(r.weekTotalExpensesEgp)}</td></tr>
          <tr style="background:#f0fdfa;"><td style="border:1px solid #cbd5e1;font-weight:900;">💎 إجمالي السيولة الآن</td><td style="border:1px solid #cbd5e1;font-weight:900;color:#0f766e;">${fmtMoney(totalEgpLiquidity)} | طبالي: ${fmtMoney(r.palletVaultLiveEgp)} | عملات: ${fxStr}</td></tr>
          <tr><td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:800;">🪵 مخزن القشرة التامة الآن</td><td style="border:1px solid #cbd5e1;font-weight:900;">${fmtNum(r.stockSheets, 0)} قطعة (${fmtNum(r.stockVolM3, 3)} م³) — القيمة: ${fmtMoney(r.stockValueEgp)}</td></tr>
        </tbody>
      </table>
      <div style="font-size:11px;color:#64748b;text-align:center;margin-top:10px;">
        🤖 رسالة تلقائية كل يوم خميس الساعة 4:00 عصراً بتوقيت القاهرة من نظام <strong>${r.factoryName}</strong>.<br/>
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
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return '';
}

function renderHtmlToPdfFile(htmlStr, outPdfPath) {
  const browserPath = findHeadlessBrowserExecutable();
  if (!browserPath) {
    console.warn('[WEEKLY_EMAIL] No headless Chrome/Edge binary found; skipping PDF attachment.');
    return false;
  }
  const tmpHtml = path.join(os.tmpdir(), `al_asimah_weekly_${Date.now()}.html`);
  fs.writeFileSync(tmpHtml, htmlStr, 'utf8');
  const fileUrl = 'file:///' + tmpHtml.replace(/\\/g, '/').replace(/^\/+/, '');
  try {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--no-pdf-header-footer',
      `--print-to-pdf=${outPdfPath}`,
      fileUrl
    ];
    execFileSync(browserPath, args, { stdio: 'pipe', timeout: 45000 });
    return fs.existsSync(outPdfPath) && fs.statSync(outPdfPath).size > 5000;
  } catch (err) {
    console.warn('[WEEKLY_EMAIL] PDF generation failed, falling back to HTML only:', err?.message || err);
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

  console.log('[WEEKLY_EMAIL] Fetching live factory data from Firebase...');
  const data = await fetchJsonUtf8(FIREBASE_URL);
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

  const report = computeWeeklyReportData(data, cairo.ymd);
  const pdfFileName = `Al-Asimah_Weekly_Report_${report.endYmd}.pdf`;
  const pdfOutPath = IS_DRY_RUN
    ? path.join(os.tmpdir(), pdfFileName)
    : path.join(os.tmpdir(), pdfFileName);

  const pdfHtml = buildWeeklyPdfHtml(report);
  const pdfCreated = renderHtmlToPdfFile(pdfHtml, pdfOutPath);
  const pdfSizeKb = pdfCreated ? +(fs.statSync(pdfOutPath).size / 1024).toFixed(1) : 0;

  const emailBodyHtml = buildWeeklyEmailBodyHtml(report, pdfCreated);
  const subject = `📊 التقرير الأسبوعي التنفيذي (PDF) — ${report.factoryName} (${report.startYmd} إلى ${report.endYmd})`;

  console.log('[WEEKLY_EMAIL] Report ready:', {
    period: `${report.startYmd} -> ${report.endYmd}`,
    recipients: recipientEmails,
    pdfCreated,
    pdfPath: pdfCreated ? pdfOutPath : 'none',
    pdfSizeKb,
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
    auth: {
      user: senderEmail,
      pass: appPassword
    }
  });

  const mailOptions = {
    from: `"${report.factoryName} — التقارير التلقائية" <${senderEmail}>`,
    to: recipientEmails.join(', '),
    subject,
    html: emailBodyHtml,
    attachments: pdfCreated ? [{
      filename: pdfFileName,
      path: pdfOutPath,
      contentType: 'application/pdf'
    }] : []
  };

  const info = await transporter.sendMail(mailOptions);
  console.log('[WEEKLY_EMAIL] Email + PDF sent successfully! MessageId:', info.messageId, 'To:', recipientEmails.join(', '), 'PDF:', pdfCreated ? `${pdfFileName} (${pdfSizeKb} KB)` : 'HTML-only');
  if (pdfCreated) {
    try { fs.unlinkSync(pdfOutPath); } catch (_) {}
  }
}

main().catch((err) => {
  console.error('[WEEKLY_EMAIL] FATAL ERROR:', err?.message || err);
  process.exit(1);
});
