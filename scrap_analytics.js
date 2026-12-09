/* ============================================================================
   SCRAP & TRIMMINGS 4-CATEGORY ANALYTICS & PRICING ENGINE (v216)
   - Official 4 Factory Scrap Categories (with Partner-editable default prices):
     1) qorm          : هوالك قُرم       (Default: 7,000 EGP/ton  = 7.00 EGP/kg)
     2) peeler        : هوالك بلّر       (Default: 8,000 EGP/ton  = 8.00 EGP/kg)
     3) filler        : هوالك حشو        (Default: 13,500 EGP/ton = 13.50 EGP/kg)
     4) peeler_strips : هوالك شرائط بلّر (Default: 700 EGP/ton    = 0.70 EGP/kg)
   - Auto-fills default price when Admin Manager selects a scrap type or unit (kg/ton),
     while allowing full manual price override on any sale.
   - Analytics dashboard (Qty in kg/ton, % share, actual avg/min/max price per ton,
     total revenue, period & category filters, PDF Print, WhatsApp Image & PDF).
   ============================================================================ */

const SCRAP_OFFICIAL_CATEGORIES = [
  { key: 'qorm', label: 'هوالك قُرم', icon: '🪵', defaultPricePerTon: 7000, color: '#b45309' },
  { key: 'peeler', label: 'هوالك بلّر', icon: '⚙️', defaultPricePerTon: 8000, color: '#0284c7' },
  { key: 'filler', label: 'هوالك حشو', icon: '📦', defaultPricePerTon: 13500, color: '#7c3aed' },
  { key: 'peeler_strips', label: 'هوالك شرائط بلّر', icon: '🎗️', defaultPricePerTon: 700, color: '#059669' }
];

let _scrapAnalyticsMonthFilter = 'all'; // 'all' | 'YYYY-MM'
let _scrapAnalyticsCatFilter = 'all';   // 'all' | 'qorm' | 'peeler' | 'filler' | 'peeler_strips'

function getScrapCategoryDefaultPricePerTon(catKey) {
  const customMap = state?.factoryInfo?.scrapCategoryPricesPerTon || {};
  if (customMap[catKey] !== undefined && Number(customMap[catKey]) >= 0 && customMap[catKey] !== '') {
    return +Number(customMap[catKey]).toFixed(2);
  }
  const meta = SCRAP_OFFICIAL_CATEGORIES.find(c => c.key === catKey);
  return meta ? meta.defaultPricePerTon : 0;
}

function getScrapCategoryMeta(catKey) {
  const found = SCRAP_OFFICIAL_CATEGORIES.find(c => c.key === catKey);
  if (!found) {
    return { key: 'other', label: 'هوالك أخرى', icon: '♻️', defaultPricePerTon: 0, color: '#64748b' };
  }
  return { ...found, defaultPricePerTon: getScrapCategoryDefaultPricePerTon(found.key) };
}

function resolveScrapCategoryForTx(tx) {
  if (!tx) return getScrapCategoryMeta('peeler');
  if (tx.scrapCategoryKey && SCRAP_OFFICIAL_CATEGORIES.some(c => c.key === tx.scrapCategoryKey)) {
    return getScrapCategoryMeta(tx.scrapCategoryKey);
  }
  const notes = String(tx.notes || '') + ' ' + String(tx.scrapCategoryLabel || '');
  if (/شرائط|شرايط/.test(notes)) return getScrapCategoryMeta('peeler_strips');
  if (/حشو/.test(notes)) return getScrapCategoryMeta('filler');
  if (/قرم|قُرم/.test(notes)) return getScrapCategoryMeta('qorm');
  if (/بلر|بلّر/.test(notes)) return getScrapCategoryMeta('peeler');

  // Accurate historical classification by unit price per kg/ton
  let pricePerTon = 0;
  const w = typeof resolveScrapTxWeightKgAndTon === 'function'
    ? resolveScrapTxWeightKgAndTon(tx)
    : { kg: Number(tx.quantityKg || 0), ton: Number(tx.quantityTon || 0) };
  if (w.ton > 0 && Number(tx.amount || 0) > 0) {
    pricePerTon = Number(tx.amount) / w.ton;
  } else if (Number(tx.unitPrice || 0) > 0) {
    pricePerTon = tx.weightUnit === 'ton' ? Number(tx.unitPrice) : Number(tx.unitPrice) * 1000;
  }
  if (pricePerTon > 0) {
    if (pricePerTon <= 2000) return getScrapCategoryMeta('peeler_strips');
    if (pricePerTon >= 11000) return getScrapCategoryMeta('filler');
    if (Math.abs(pricePerTon - 7000) <= 500) return getScrapCategoryMeta('qorm');
    return getScrapCategoryMeta('peeler');
  }
  return getScrapCategoryMeta('peeler');
}

function renderScrapCategoryOptionsHtml(selectedKey = '', includeBlank = true) {
  const blank = includeBlank ? `<option value="">-- اختر نوع الهالك المباع (إجباري) --</option>` : '';
  return blank + SCRAP_OFFICIAL_CATEGORIES.map(c => {
    const pTon = getScrapCategoryDefaultPricePerTon(c.key);
    const pKg = +(pTon / 1000).toFixed(2);
    return `<option value="${c.key}" ${c.key === selectedKey ? 'selected' : ''}>${c.icon} ${c.label} (${fmtNum(pTon, 0)} ج/طن — ${fmtNum(pKg, 2)} ج/كجم)</option>`;
  }).join('');
}

function onAdminScrapOpTypeChanged() {
  const opType = document.getElementById('adm-scr-type')?.value || 'scrap_sale';
  const catWrap = document.getElementById('adm-scr-cat-wrap');
  const catSel = document.getElementById('adm-scr-cat');
  const isSale = opType === 'scrap_sale';
  if (catWrap) catWrap.style.display = isSale ? 'block' : 'none';
  if (catSel) catSel.required = isSale;
  if (isSale) {
    onAdminScrapCategoryOrUnitChanged(false);
  }
}

function onAdminScrapCategoryOrUnitChanged(forcePriceFill = true) {
  const opType = document.getElementById('adm-scr-type')?.value || 'scrap_sale';
  if (opType !== 'scrap_sale') {
    if (typeof recalcAdminScrapSaleTotalLive === 'function') recalcAdminScrapSaleTotalLive();
    return;
  }
  const catKey = document.getElementById('adm-scr-cat')?.value || '';
  const unit = document.getElementById('adm-scr-unit')?.value || 'kg';
  const priceInp = document.getElementById('adm-scr-price');
  const priceHint = document.getElementById('adm-scr-price-hint');

  if (catKey) {
    const pTon = getScrapCategoryDefaultPricePerTon(catKey);
    const pKg = +(pTon / 1000).toFixed(2);
    const defUnitPrice = unit === 'ton' ? pTon : pKg;
    if (priceInp && (forcePriceFill || !priceInp.value)) {
      priceInp.value = String(defUnitPrice);
    }
    if (priceHint) {
      priceHint.textContent = `السعر الافتراضي: ${fmtNum(pTon, 0)} ج/طن (${fmtNum(pKg, 2)} ج/كجم) — قابل للتعديل يدوياً`;
    }
  } else if (priceHint) {
    priceHint.textContent = 'اختر نوع الهالك لتنزيل السعر الافتراضي تلقائياً';
  }
  if (typeof recalcAdminScrapSaleTotalLive === 'function') recalcAdminScrapSaleTotalLive();
}

function onAdminCustodyScrapCategoryOrUnitChanged(forcePriceFill = true) {
  const catKey = document.getElementById('adm-cust-scrap-cat')?.value || '';
  const unit = document.getElementById('adm-cust-scrap-unit')?.value || 'kg';
  const priceInp = document.getElementById('adm-cust-scrap-price');
  const priceHint = document.getElementById('adm-cust-scrap-price-hint');

  if (catKey) {
    const pTon = getScrapCategoryDefaultPricePerTon(catKey);
    const pKg = +(pTon / 1000).toFixed(2);
    const defUnitPrice = unit === 'ton' ? pTon : pKg;
    if (priceInp && (forcePriceFill || !priceInp.value)) {
      priceInp.value = String(defUnitPrice);
    }
    if (priceHint) {
      priceHint.textContent = `السعر الافتراضي: ${fmtNum(pTon, 0)} ج/طن (${fmtNum(pKg, 2)} ج/كجم) — قابل للتعديل يدوياً`;
    }
  } else if (priceHint) {
    priceHint.textContent = 'اختر نوع الهالك لتنزيل السعر الافتراضي تلقائياً';
  }
  recalcAdminCustodyScrapTotalLive();
}

function recalcAdminCustodyScrapTotalLive() {
  const qty = Math.max(0, Number(document.getElementById('adm-cust-scrap-qty')?.value || 0));
  const price = Math.max(0, Number(document.getElementById('adm-cust-scrap-price')?.value || 0));
  const amtEl = document.getElementById('adm-cust-amt');
  if (amtEl && qty > 0 && price > 0) {
    amtEl.value = +(qty * price).toFixed(2);
  }
}

function openEditScrapDefaultPricesModal() {
  if (typeof isFullAdmin === 'function' && !isFullAdmin(currentUser)) {
    alert('⛔ تعديل الأسعار الافتراضية للهوالك متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  const old = document.getElementById('scrap-prices-modal-overlay');
  if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'scrap-prices-modal-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10095';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px;">
      <div class="card-header">
        <div class="card-title">⚙️ تعديل الأسعار الافتراضية لبيع الهوالك والقصاقيص (بالطن)</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('scrap-prices-modal-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitEditScrapDefaultPricesModal(event)">
        <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:10px;font-weight:700;">
          أي تعديل هنا يسمّع لحظياً كسعر افتراضي عند المدير الإداري عند تسجيل بيعة هوالك جديدة (مع بقاء إمكانية التعديل اليدوي لكل بيعة):
        </div>
        ${SCRAP_OFFICIAL_CATEGORIES.map(c => {
          const pTon = getScrapCategoryDefaultPricePerTon(c.key);
          return `
            <div class="form-group" style="margin-bottom:10px;">
              <label style="font-weight:900;color:${c.color};">${c.icon} ${c.label} — سعر الطن (ج.م) *</label>
              <div style="display:flex;align-items:center;gap:8px;">
                <input id="scr-def-price-${c.key}" type="number" step="1" min="0" class="form-control" value="${pTon}" required style="font-weight:900;border-color:${c.color};" oninput="const k=document.getElementById('scr-def-kg-${c.key}');if(k)k.textContent=(Number(this.value||0)/1000).toFixed(2)+' ج/كجم';" />
                <span id="scr-def-kg-${c.key}" style="white-space:nowrap;font-weight:800;font-size:0.82rem;color:var(--text-muted);">${(pTon / 1000).toFixed(2)} ج/كجم</span>
              </div>
            </div>
          `;
        }).join('')}
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('scrap-prices-modal-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-success" style="font-weight:900;">💾 حفظ الأسعار الافتراضية الجديدة</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitEditScrapDefaultPricesModal(e) {
  if (e) e.preventDefault();
  if (typeof isFullAdmin === 'function' && !isFullAdmin(currentUser)) return;
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.scrapCategoryPricesPerTon = state.factoryInfo.scrapCategoryPricesPerTon || {};
  const parts = [];
  for (const c of SCRAP_OFFICIAL_CATEGORIES) {
    const val = Math.max(0, Number(document.getElementById(`scr-def-price-${c.key}`)?.value || 0));
    state.factoryInfo.scrapCategoryPricesPerTon[c.key] = +val.toFixed(2);
    parts.push(`${c.label}: ${fmtNum(val, 0)} ج/طن`);
  }
  document.getElementById('scrap-prices-modal-overlay')?.remove();
  saveState(`⚙️ تحديث الأسعار الافتراضية للهوالك (${parts.join(' | ')}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast('✅ تم حفظ الأسعار الافتراضية الجديدة للهوالك بنجاح!', 'success');
  refreshScrapAnalyticsViews();
}

function changeScrapSaleCategoryPrompt(txId) {
  const canChange = (typeof isFullAdmin === 'function' && isFullAdmin(currentUser))
    || (typeof canEditAdminCustodyRecords === 'function' && canEditAdminCustodyRecords(currentUser));
  if (!canChange) {
    alert('⛔ تعديل تصنيف الهالك متاح للشركاء والمدير الإداري فقط.');
    return;
  }
  const tx = (state?.adminCustodyTransactions || []).find(t => t && t.id === txId);
  if (!tx) return;
  const curMeta = resolveScrapCategoryForTx(tx);
  const old = document.getElementById('scrap-reclass-overlay');
  if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'scrap-reclass-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10095';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:460px;">
      <div class="card-header">
        <div class="card-title">🏷️ تعديل تصنيف حركة بيع هوالك</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('scrap-reclass-overlay')?.remove()">✕</button>
      </div>
      <div style="font-size:0.84rem;margin-bottom:10px;font-weight:700;">
        التاريخ: <strong>${tx.date}</strong> | المبلغ: <strong>${fmtMoney(tx.amount)}</strong> | التصنيف الحالي: <strong>${curMeta.icon} ${curMeta.label}</strong>
      </div>
      <div class="form-group">
        <label style="font-weight:900;">اختر نوع الهالك الصحيح:</label>
        <select id="scrap-reclass-sel" class="form-control" style="font-weight:900;">
          ${renderScrapCategoryOptionsHtml(curMeta.key, false)}
        </select>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
        <button type="button" class="btn btn-outline" onclick="document.getElementById('scrap-reclass-overlay')?.remove()">إلغاء</button>
        <button type="button" class="btn btn-primary" style="font-weight:900;" onclick="applyScrapSaleCategoryChange('${tx.id}')">💾 حفظ التصنيف</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
}

function applyScrapSaleCategoryChange(txId) {
  const tx = (state?.adminCustodyTransactions || []).find(t => t && t.id === txId);
  const newKey = document.getElementById('scrap-reclass-sel')?.value || '';
  if (!tx || !newKey) return;
  const meta = getScrapCategoryMeta(newKey);
  tx.scrapCategoryKey = meta.key;
  tx.scrapCategoryLabel = `${meta.icon} ${meta.label}`;
  tx.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  document.getElementById('scrap-reclass-overlay')?.remove();
  saveState(`🏷️ تعديل تصنيف حركة بيع هوالك بتاريخ ${tx.date} (${fmtMoney(tx.amount)}) إلى (${meta.label}) بواسطة ${currentUser?.name}`);
  refreshScrapAnalyticsViews();
}

function refreshScrapAnalyticsViews() {
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot && modalRoot.innerHTML.trim()) {
    if (typeof _adminCustodyModalSubTab !== 'undefined' && _adminCustodyModalSubTab === 'scrap_sale' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
      openAdminCustodyAndTimesheetWindowModal('scrap_sale');
      return;
    }
    if (typeof _acctExpModalSubTab !== 'undefined' && _acctExpModalSubTab === 'admin_custody_view' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
      openAccountsManagerBreakEvenWindowModal('admin_custody_view');
      return;
    }
  }
  if (typeof render === 'function') render();
}

function computeScrapSalesAnalytics(monthFilter = _scrapAnalyticsMonthFilter, catFilter = _scrapAnalyticsCatFilter) {
  const allTxs = Array.isArray(state?.adminCustodyTransactions) ? state.adminCustodyTransactions : [];
  const allSalesRaw = allTxs
    .filter(tx => tx && (tx.categoryKey === 'scrap_sale' || tx.categoryKey === 'firewood_sale') && tx.direction === 'in')
    .map(tx => {
      const w = typeof resolveScrapTxWeightKgAndTon === 'function'
        ? resolveScrapTxWeightKgAndTon(tx)
        : { kg: Number(tx.quantityKg || 0), ton: Number(tx.quantityTon || 0) };
      const amount = +Math.max(0, Number(tx.amount || 0)).toFixed(2);
      const cat = resolveScrapCategoryForTx(tx);
      const pricePerKg = w.kg > 0 ? +(amount / w.kg).toFixed(2) : 0;
      const pricePerTon = w.ton > 0 ? +(amount / w.ton).toFixed(2) : 0;
      return {
        ...tx,
        scrapCategoryKey: cat.key,
        scrapCategoryLabel: `${cat.icon} ${cat.label}`,
        scrapCategoryName: cat.label,
        scrapCategoryIcon: cat.icon,
        scrapCategoryColor: cat.color,
        weightKg: +w.kg.toFixed(2),
        weightTon: +w.ton.toFixed(3),
        amount,
        pricePerKg,
        pricePerTon
      };
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const availableMonths = Array.from(new Set(allSalesRaw.map(r => String(r.date || '').slice(0, 7)).filter(m => /^\d{4}-\d{2}$/.test(m)))).sort((a, b) => b.localeCompare(a));

  const monthScoped = (monthFilter && monthFilter !== 'all')
    ? allSalesRaw.filter(r => String(r.date || '').slice(0, 7) === monthFilter)
    : allSalesRaw;

  const grandKg = +monthScoped.reduce((s, r) => s + r.weightKg, 0).toFixed(2);
  const grandTon = +monthScoped.reduce((s, r) => s + r.weightTon, 0).toFixed(3);
  const grandAmount = +monthScoped.reduce((s, r) => s + r.amount, 0).toFixed(2);

  const byCategory = SCRAP_OFFICIAL_CATEGORIES.map(c => {
    const defPriceTon = getScrapCategoryDefaultPricePerTon(c.key);
    const rows = monthScoped.filter(r => r.scrapCategoryKey === c.key);
    const totalKg = +rows.reduce((s, r) => s + r.weightKg, 0).toFixed(2);
    const totalTon = +rows.reduce((s, r) => s + r.weightTon, 0).toFixed(3);
    const totalAmount = +rows.reduce((s, r) => s + r.amount, 0).toFixed(2);
    const avgPricePerTon = totalTon > 0 ? +(totalAmount / totalTon).toFixed(2) : 0;
    const avgPricePerKg = totalKg > 0 ? +(totalAmount / totalKg).toFixed(2) : 0;
    const pricesTon = rows.map(r => r.pricePerTon).filter(p => p > 0);
    const minPricePerTon = pricesTon.length > 0 ? Math.min(...pricesTon) : 0;
    const maxPricePerTon = pricesTon.length > 0 ? Math.max(...pricesTon) : 0;
    const qtySharePct = grandTon > 0 ? +((totalTon / grandTon) * 100).toFixed(1) : 0;
    const revenueSharePct = grandAmount > 0 ? +((totalAmount / grandAmount) * 100).toFixed(1) : 0;
    return {
      ...c,
      defaultPricePerTon: defPriceTon,
      defaultPricePerKg: +(defPriceTon / 1000).toFixed(2),
      count: rows.length,
      totalKg,
      totalTon,
      totalAmount,
      avgPricePerTon,
      avgPricePerKg,
      minPricePerTon,
      maxPricePerTon,
      qtySharePct,
      revenueSharePct
    };
  });

  const filteredSales = (catFilter && catFilter !== 'all')
    ? monthScoped.filter(r => r.scrapCategoryKey === catFilter)
    : monthScoped;

  const filtKg = +filteredSales.reduce((s, r) => s + r.weightKg, 0).toFixed(2);
  const filtTon = +filteredSales.reduce((s, r) => s + r.weightTon, 0).toFixed(3);
  const filtAmount = +filteredSales.reduce((s, r) => s + r.amount, 0).toFixed(2);
  const filtAvgTon = filtTon > 0 ? +(filtAmount / filtTon).toFixed(2) : 0;

  return {
    availableMonths,
    monthFilter,
    catFilter,
    byCategory,
    grandCount: monthScoped.length,
    grandKg,
    grandTon,
    grandAmount,
    grandAvgPricePerTon: grandTon > 0 ? +(grandAmount / grandTon).toFixed(2) : 0,
    filteredSales,
    filtKg,
    filtTon,
    filtAmount,
    filtAvgTon
  };
}

function renderScrapSalesAnalyticsSectionHtml(compactMode = false) {
  const showMoney = (typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices())
    || (typeof canAccessAdminCustodyWindow === 'function' && canAccessAdminCustodyWindow(currentUser));
  const isPartner = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const canReclassify = isPartner || (typeof canEditAdminCustodyRecords === 'function' && canEditAdminCustodyRecords(currentUser));
  const a = computeScrapSalesAnalytics(_scrapAnalyticsMonthFilter, _scrapAnalyticsCatFilter);

  return `
    <div style="background:rgba(15,118,110,0.04);border:2px solid #0f766e;border-radius:14px;padding:12px 14px;margin-top:14px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#0f766e;font-size:0.98rem;">
            📊 تحليل مبيعات الهوالك والقصاقيص حسب الـ 4 أنواع (الكميات والأسعار والإيرادات)
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            قُرم (7,000 ج/طن) • بلّر (8,000 ج/طن) • حشو (13,500 ج/طن) • شرائط بلّر (700 ج/طن) — مربوط تلقائياً بعهدة المدير الإداري
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          ${isPartner ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:900;" onclick="openEditScrapDefaultPricesModal()">
              ⚙️ تعديل الأسعار الافتراضية
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="background:#0f766e;border-color:#0f766e;font-weight:900;" onclick="printScrapSalesAnalyticsPdf()">
            🖨️ طباعة التحليل PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;" onclick="sendReportViaWhatsAppImage(printScrapSalesAnalyticsPdf)">
            🖼️ واتساب صورة
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:900;" onclick="sendReportViaWhatsApp(printScrapSalesAnalyticsPdf)">
            📄 واتساب PDF
          </button>
        </div>
      </div>

      <!-- Period & Category Filters -->
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;background:var(--bg-card);padding:8px 10px;border-radius:10px;border:1px solid var(--border-color);">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
          <span style="font-weight:800;font-size:0.78rem;color:var(--text-muted);">🏷️ فلتر النوع:</span>
          <button type="button" class="btn btn-sm ${_scrapAnalyticsCatFilter === 'all' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-weight:800;font-size:0.76rem;" onclick="_scrapAnalyticsCatFilter='all';refreshScrapAnalyticsViews();">
            الكل (${a.grandCount})
          </button>
          ${a.byCategory.map(c => `
            <button type="button" class="btn btn-sm ${_scrapAnalyticsCatFilter === c.key ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-weight:800;font-size:0.76rem;${_scrapAnalyticsCatFilter === c.key ? `background:${c.color};border-color:${c.color};` : `border-color:${c.color};color:${c.color};`}" onclick="_scrapAnalyticsCatFilter='${c.key}';refreshScrapAnalyticsViews();">
              ${c.icon} ${c.label} (${c.count})
            </button>
          `).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <label style="font-weight:800;font-size:0.78rem;margin:0;">📅 الفترة:</label>
          <select class="form-control" style="width:auto;padding:3px 8px;font-weight:800;font-size:0.8rem;" onchange="_scrapAnalyticsMonthFilter=this.value;refreshScrapAnalyticsViews();">
            <option value="all" ${_scrapAnalyticsMonthFilter === 'all' ? 'selected' : ''}>كل الفترات (${a.grandCount} بيعة)</option>
            ${a.availableMonths.map(ym => `<option value="${ym}" ${_scrapAnalyticsMonthFilter === ym ? 'selected' : ''}>شهر ${ym}</option>`).join('')}
          </select>
        </div>
      </div>

      <!-- 4 Category Summary Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:12px;">
        ${a.byCategory.map(c => `
          <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border-right:4px solid ${c.color};cursor:pointer;${_scrapAnalyticsCatFilter === c.key ? `box-shadow:0 0 0 2px ${c.color};` : ''}" onclick="_scrapAnalyticsCatFilter='${_scrapAnalyticsCatFilter === c.key ? 'all' : c.key}';refreshScrapAnalyticsViews();">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
              <strong style="color:${c.color};font-size:0.9rem;">${c.icon} ${c.label}</strong>
              <span class="badge" style="background:${c.color};color:#fff;font-size:0.7rem;">${c.count} بيعة</span>
            </div>
            <div style="font-weight:900;font-size:1.12rem;margin-top:4px;color:var(--text-main);">
              ${fmtNum(c.totalTon, 3)} طن <small style="font-weight:700;color:var(--text-muted);">(${fmtNum(c.totalKg, 0)} كجم — ${c.qtySharePct}%)</small>
            </div>
            ${showMoney ? `
              <div style="font-weight:900;font-size:0.95rem;color:#15803d;margin-top:2px;">
                ${fmtMoney(c.totalAmount)} <small style="font-weight:700;color:var(--text-muted);">(${c.revenueSharePct}% من الإيراد)</small>
              </div>
              <small style="display:block;color:var(--text-muted);font-weight:700;margin-top:2px;">
                السعر الافتراضي: <strong>${fmtNum(c.defaultPricePerTon, 0)} ج/طن</strong>${c.avgPricePerTon > 0 ? ` | الفعلي: <strong>${fmtNum(c.avgPricePerTon, 0)} ج/طن</strong>` : ''}
              </small>
            ` : ''}
          </div>
        `).join('')}
      </div>

      <!-- Summary Analysis Table across the 4 Types -->
      <div class="table-responsive" style="margin-bottom:${compactMode ? '4px' : '12px'};">
        <table>
          <thead>
            <tr>
              <th>نوع الهالك</th>
              <th>عدد البيعات</th>
              <th>الكمية (كجم)</th>
              <th>الكمية (طن)</th>
              <th>% من الكميات</th>
              ${showMoney ? `
                <th>السعر الافتراضي (ج/طن)</th>
                <th>متوسط البيع الفعلي (ج/طن)</th>
                <th>أقل / أعلى سعر طن</th>
                <th>إجمالي الإيراد (ج.م)</th>
                <th>% من الإيرادات</th>
              ` : ''}
            </tr>
          </thead>
          <tbody>
            ${a.byCategory.map(c => `
              <tr>
                <td style="text-align:right;"><strong style="color:${c.color};">${c.icon} ${c.label}</strong></td>
                <td><strong>${c.count}</strong></td>
                <td><strong>${fmtNum(c.totalKg, 0)} كجم</strong></td>
                <td><strong style="color:${c.color};">${fmtNum(c.totalTon, 3)} طن</strong></td>
                <td><strong>${c.qtySharePct}%</strong></td>
                ${showMoney ? `
                  <td>${fmtNum(c.defaultPricePerTon, 0)} ج</td>
                  <td><strong style="color:#0f766e;">${c.avgPricePerTon > 0 ? fmtNum(c.avgPricePerTon, 0) + ' ج' : '—'}</strong></td>
                  <td style="font-size:0.8rem;">${c.minPricePerTon > 0 ? (c.minPricePerTon === c.maxPricePerTon ? fmtNum(c.minPricePerTon, 0) + ' ج' : `${fmtNum(c.minPricePerTon, 0)} — ${fmtNum(c.maxPricePerTon, 0)} ج`) : '—'}</td>
                  <td><strong style="color:#15803d;">${fmtMoney(c.totalAmount)}</strong></td>
                  <td><strong>${c.revenueSharePct}%</strong></td>
                ` : ''}
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr style="background:rgba(15,118,110,0.12);font-weight:900;">
              <td>الإجمالي الكلي (${a.grandCount} بيعة)</td>
              <td>${a.grandCount}</td>
              <td>${fmtNum(a.grandKg, 0)} كجم</td>
              <td style="color:#0f766e;">${fmtNum(a.grandTon, 3)} طن</td>
              <td>100%</td>
              ${showMoney ? `
                <td>—</td>
                <td style="color:#0f766e;">${a.grandAvgPricePerTon > 0 ? fmtNum(a.grandAvgPricePerTon, 0) + ' ج/طن' : '—'}</td>
                <td>—</td>
                <td style="color:#15803d;">${fmtMoney(a.grandAmount)}</td>
                <td>100%</td>
              ` : ''}
            </tr>
          </tfoot>
        </table>
      </div>

      ${!compactMode ? `
        <!-- Filtered Detailed Sales Table -->
        <div style="font-weight:900;font-size:0.86rem;color:var(--text-main);margin-bottom:6px;">
          📋 سجل مبيعات الهوالك التفصيلي (${_scrapAnalyticsCatFilter === 'all' ? 'جميع الأنواع' : getScrapCategoryMeta(_scrapAnalyticsCatFilter).label} — ${a.filteredSales.length} حركة):
        </div>
        <div class="table-responsive" style="max-height:320px;overflow-y:auto;">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>التاريخ</th>
                <th>نوع الهالك</th>
                <th>الوزن (كجم)</th>
                <th>الوزن (طن)</th>
                ${showMoney ? '<th>سعر الكيلو</th><th>سعر الطن الفعلي</th><th>إجمالي المبلغ (ج.م)</th>' : ''}
                <th>التسوية / الملاحظات</th>
                ${canReclassify ? '<th>تصنيف</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${a.filteredSales.map((r, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><strong>${r.date}</strong></td>
                  <td><span class="badge" style="background:${r.scrapCategoryColor};color:#fff;font-weight:800;">${r.scrapCategoryLabel}</span></td>
                  <td><strong>${fmtNum(r.weightKg, 0)} كجم</strong></td>
                  <td><strong>${fmtNum(r.weightTon, 3)} طن</strong></td>
                  ${showMoney ? `
                    <td>${r.pricePerKg > 0 ? fmtNum(r.pricePerKg, 2) + ' ج' : '—'}</td>
                    <td><strong style="color:#0f766e;">${r.pricePerTon > 0 ? fmtNum(r.pricePerTon, 0) + ' ج/طن' : '—'}</strong></td>
                    <td><strong style="color:#15803d;">${fmtMoney(r.amount)}</strong></td>
                  ` : ''}
                  <td style="font-size:0.8rem;">${r.settlementCode ? `[${r.settlementCode}] ` : ''}${r.notes || '—'}</td>
                  ${canReclassify ? `<td><button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;font-size:0.72rem;" onclick="changeScrapSaleCategoryPrompt('${r.id}')" title="تغيير نوع الهالك">🏷️</button></td>` : ''}
                </tr>
              `).join('') || `<tr><td colspan="${showMoney ? 10 : 7}" style="text-align:center;padding:14px;color:var(--text-muted);">لا توجد مبيعات هوالك مطابقة لهذا الفلتر.</td></tr>`}
            </tbody>
            <tfoot>
              <tr style="background:rgba(15,118,110,0.12);font-weight:900;">
                <td colspan="3">الإجمالي (${a.filteredSales.length} حركة)</td>
                <td>${fmtNum(a.filtKg, 0)} كجم</td>
                <td>${fmtNum(a.filtTon, 3)} طن</td>
                ${showMoney ? `
                  <td>—</td>
                  <td>متوسط ${fmtNum(a.filtAvgTon, 0)} ج/طن</td>
                  <td style="color:#15803d;">${fmtMoney(a.filtAmount)}</td>
                ` : ''}
                <td colspan="${canReclassify ? 2 : 1}">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ` : ''}
    </div>
  `;
}

function printScrapSalesAnalyticsPdf() {
  const showMoney = (typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices())
    || (typeof canAccessAdminCustodyWindow === 'function' && canAccessAdminCustodyWindow(currentUser));
  const a = computeScrapSalesAnalytics(_scrapAnalyticsMonthFilter, _scrapAnalyticsCatFilter);
  const periodTitle = a.monthFilter === 'all' ? 'جميع الفترات' : `شهر ${a.monthFilter}`;
  const catTitle = a.catFilter === 'all' ? 'الـ 4 أنواع' : getScrapCategoryMeta(a.catFilter).label;
  _lastActiveReportGeneratorFn = () => printScrapSalesAnalyticsPdf();

  triggerOfficialReportPdf(
    `📊 تقرير تحليل مبيعات الهوالك والقصاقيص (${catTitle} — ${periodTitle})`,
    `إجمالي الوزن المباع: ${fmtNum(a.grandTon, 3)} طن (${fmtNum(a.grandKg, 0)} كجم)${showMoney ? ` | إجمالي الإيراد: ${fmtMoney(a.grandAmount)} | متوسط سعر الطن: ${fmtNum(a.grandAvgPricePerTon, 0)} ج.م` : ''}`,
    `
      <h3>1️⃣ ملخص التحليل حسب أنواع الهوالك الـ 4 (${periodTitle}):</h3>
      <table class="pdf-report-table">
        <thead>
          <tr>
            <th>نوع الهالك</th>
            <th>عدد البيعات</th>
            <th>الوزن (كجم)</th>
            <th>الوزن (طن)</th>
            <th>% من الكمية</th>
            ${showMoney ? '<th>السعر الافتراضي / طن</th><th>متوسط البيع الفعلي / طن</th><th>إجمالي الإيراد (ج.م)</th><th>% من الإيراد</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${a.byCategory.map(c => `
            <tr>
              <td style="text-align:right;"><strong>${c.label}</strong></td>
              <td>${c.count}</td>
              <td>${fmtNum(c.totalKg, 0)} كجم</td>
              <td><strong>${fmtNum(c.totalTon, 3)} طن</strong></td>
              <td>${c.qtySharePct}%</td>
              ${showMoney ? `<td>${fmtNum(c.defaultPricePerTon, 0)} ج</td><td><strong>${c.avgPricePerTon > 0 ? fmtNum(c.avgPricePerTon, 0) + ' ج' : '—'}</strong></td><td><strong>${fmtMoney(c.totalAmount)}</strong></td><td>${c.revenueSharePct}%</td>` : ''}
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#e2e8f0;font-weight:900;">
            <td>الإجمالي الكلي</td>
            <td>${a.grandCount}</td>
            <td>${fmtNum(a.grandKg, 0)} كجم</td>
            <td>${fmtNum(a.grandTon, 3)} طن</td>
            <td>100%</td>
            ${showMoney ? `<td>—</td><td>${fmtNum(a.grandAvgPricePerTon, 0)} ج/طن</td><td>${fmtMoney(a.grandAmount)}</td><td>100%</td>` : ''}
          </tr>
        </tfoot>
      </table>

      <h3>2️⃣ سجل المبيعات التفصيلي (${catTitle} — ${a.filteredSales.length} حركة):</h3>
      <table class="pdf-report-table">
        <thead>
          <tr>
            <th>#</th>
            <th>التاريخ</th>
            <th>نوع الهالك</th>
            <th>الوزن (كجم)</th>
            <th>الوزن (طن)</th>
            ${showMoney ? '<th>سعر الكيلو</th><th>سعر الطن الفعلي</th><th>الإجمالي (ج.م)</th>' : ''}
            <th>البيان / التسوية</th>
          </tr>
        </thead>
        <tbody>
          ${a.filteredSales.map((r, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${r.date}</td>
              <td><strong>${r.scrapCategoryName}</strong></td>
              <td>${fmtNum(r.weightKg, 0)}</td>
              <td>${fmtNum(r.weightTon, 3)}</td>
              ${showMoney ? `<td>${fmtNum(r.pricePerKg, 2)} ج</td><td>${fmtNum(r.pricePerTon, 0)} ج</td><td><strong>${fmtMoney(r.amount)}</strong></td>` : ''}
              <td style="text-align:right;">${r.settlementCode ? `[${r.settlementCode}] ` : ''}${r.notes || '—'}</td>
            </tr>
          `).join('') || `<tr><td colspan="${showMoney ? 9 : 6}">لا توجد مبيعات هوالك</td></tr>`}
        </tbody>
        <tfoot>
          <tr style="background:#e2e8f0;font-weight:900;">
            <td colspan="3">الإجمالي (${a.filteredSales.length} حركة)</td>
            <td>${fmtNum(a.filtKg, 0)} كجم</td>
            <td>${fmtNum(a.filtTon, 3)} طن</td>
            ${showMoney ? `<td>—</td><td>متوسط ${fmtNum(a.filtAvgTon, 0)} ج/طن</td><td>${fmtMoney(a.filtAmount)}</td>` : ''}
            <td>—</td>
          </tr>
        </tfoot>
      </table>
    `,
    true
  );
}
