// ============================================================================
// PRICE QUOTATIONS MODULE (منظومة عروض الأسعار للعملاء — v159)
// Permissions: Partners (عبد المنعم & وهدان) + Accountant (المحاسب) ONLY
// ============================================================================

let _pqActiveSubTab = 'list'; // 'list' | 'form'
let _pqStatusFilter = 'all';  // 'all' | 'pending' | 'converted' | 'expired' | 'rejected'
let _pqSearchQuery = '';
let _pqEditingId = '';
let _pqDraftItems = [];
let _pqPendingConvertId = '';

const DEFAULT_QUOTATION_TERMS = [
  'الأسعار الموضحة بالعرض بالجنيه المصري (سعر الفرخ).',
  'التسليم: أرض المصنع (ك 44 طريق بلبيس - القاهرة الصحراوي) ما لم يُذكر خلاف ذلك.',
  'الأسعار سارية خلال مدة صلاحية عرض السعر الموضحة أعلاه فقط.',
  'التوريد خلال 2 إلى 4 أيام عمل من تاريخ تأكيد الطلبية وسداد الدفعة المتفق عليها.'
].join('\n');

function canManagePriceQuotations(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function getNextPriceQuotationNumber() {
  const year = new Date().getFullYear();
  const prefix = `QT-${year}-`;
  const list = Array.isArray(state?.priceQuotations) ? state.priceQuotations : [];
  let maxNum = 0;
  for (const q of list) {
    if (!q || !q.quoteNumber) continue;
    const m = String(q.quoteNumber).match(/QT-\d{4}-(\d+)/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

function computeQuotationExpiryDate(quoteDateStr, validDays = 7) {
  const base = (quoteDateStr && /^\d{4}-\d{2}-\d{2}$/.test(quoteDateStr)) ? quoteDateStr : todayStr();
  const days = Math.max(1, Math.min(365, parseInt(validDays, 10) || 7));
  const dt = new Date(`${base}T00:00:00`);
  if (isNaN(dt.getTime())) return base;
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getEffectiveQuotationStatus(q) {
  if (!q) return 'pending';
  if (q.status === 'converted' || q.convertedOrderId) return 'converted';
  if (q.status === 'rejected') return 'rejected';
  const today = todayStr();
  if (q.validUntil && q.validUntil < today) return 'expired';
  return 'pending';
}

function getQuotationStatusBadgeHtml(q) {
  const st = getEffectiveQuotationStatus(q);
  if (st === 'converted') {
    return `<span class="badge badge-success" style="font-weight:900;">✅ محوّل لطلبية (${q.convertedOrderNumber || 'ORD'})</span>`;
  }
  if (st === 'rejected') {
    return `<span class="badge badge-danger" style="font-weight:900;">❌ مرفوض / ملغي</span>`;
  }
  if (st === 'expired') {
    return `<span class="badge" style="background:#64748b;color:#fff;font-weight:900;">⏳ منتهي الصلاحية</span>`;
  }
  return `<span class="badge badge-warning" style="font-weight:900;">🟡 بانتظار رد العميل</span>`;
}

function createDefaultQuotationItem() {
  const firstWood = state?.catalog?.woodTypes?.[0] || { id: 'wt-general', name: 'قشرة خشبية (250×125)' };
  const sortedThk = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : [];
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  let chosenThk = sortedThk[0] || { id: 'th-1.5-qas', mm: 1.5, direction: 'qas', directionLabel: 'اتجاه قص' };
  let chosenGrade = grades[0] || { id: 'gr-general', code: 'A', name: 'جودة A' };

  const usedKeys = new Set((_pqDraftItems || []).map(i => typeof getCellPriceKey === 'function' ? getCellPriceKey(i.thicknessId, i.gradeId) : `${i.thicknessId}__${i.gradeId}`));
  let found = false;
  for (const t of sortedThk) {
    for (const g of grades) {
      const p = typeof getCellUnitPrice === 'function' ? getCellUnitPrice(t.id, g.id, t.mm, t.direction) : 0;
      const k = typeof getCellPriceKey === 'function' ? getCellPriceKey(t.id, g.id) : `${t.id}__${g.id}`;
      if (p > 0 && !usedKeys.has(k)) {
        chosenThk = t;
        chosenGrade = g;
        found = true;
        break;
      }
    }
    if (found) break;
  }

  const autoPrice = typeof getCellUnitPrice === 'function'
    ? Number(getCellUnitPrice(chosenThk.id, chosenGrade.id, chosenThk.mm, chosenThk.direction) || 0)
    : 0;

  return {
    id: uid('qitm'),
    woodTypeId: firstWood.id,
    woodTypeName: firstWood.name,
    itemDescription: 'قشرة حور بلجيكي',
    lengthCm: 250,
    widthCm: 125,
    customThkMode: false,
    thicknessId: chosenThk.id,
    thicknessMm: Number(chosenThk.mm || 1.5),
    direction: chosenThk.direction || 'qas',
    directionLabel: chosenThk.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص',
    gradeId: chosenGrade.id,
    gradeCode: chosenGrade.code || 'A',
    gradeName: chosenGrade.name || 'جودة A',
    sheetsCount: 0,
    unitPrice: autoPrice
  };
}

function calculateQuotationDefaultPallets(items = []) {
  const list = Array.isArray(items) ? items : [];
  if (typeof calculateDefaultWoodenPalletsForItems === 'function') {
    return calculateDefaultWoodenPalletsForItems(list);
  }
  let total = 0;
  for (const it of list) {
    if (!it) continue;
    const sh = Math.max(0, Number(it.sheetsCount || 0));
    if (sh <= 0) continue;
    const thk = Number(it.thicknessMm || 0);
    const perBundle = (thk > 0 && thk < 1) ? 600 : 500;
    total += Math.ceil(sh / perBundle) * 2;
  }
  return total;
}

function syncQuotationAutoPalletsCount(forceAuto = false) {
  const cntEl = document.getElementById('pq-pallets-count');
  const hintEl = document.getElementById('pq-pallets-auto-hint');
  const autoCount = calculateQuotationDefaultPallets(_pqDraftItems || []);
  if (hintEl) {
    hintEl.innerHTML = `تلقائي: <strong>${autoCount}</strong> بالتة <button type="button" class="btn btn-sm btn-outline" style="padding:0 5px;font-size:0.68rem;font-weight:900;margin-right:3px;" onclick="window._pqPalletsManualOverride=false;syncQuotationAutoPalletsCount(true);recalcQuotationFormPreview();">🔄 ضبط تلقائي</button>`;
  }
  if (cntEl && (forceAuto || !window._pqPalletsManualOverride)) {
    cntEl.value = autoCount;
  }
}

function computePriceQuotationTotals(opts = {}) {
  const items = Array.isArray(opts.items) ? opts.items : [];
  let totalSheets = 0;
  let subtotalIncl = 0;
  for (const it of items) {
    const sh = Math.max(0, Number(it.sheetsCount || 0));
    const pr = Math.max(0, Number(it.unitPrice || 0));
    totalSheets += sh;
    subtotalIncl += +(sh * pr).toFixed(2);
  }
  subtotalIncl = +subtotalIncl.toFixed(2);

  const discountType = opts.discountType === 'percent' ? 'percent' : 'amount';
  const discountValue = Math.max(0, Number(opts.discountValue || 0));
  const discountIncl = discountType === 'percent'
    ? +Math.min(subtotalIncl, (subtotalIncl * Math.min(100, discountValue)) / 100).toFixed(2)
    : +Math.min(subtotalIncl, discountValue).toFixed(2);

  const netInclAfterDiscount = +Math.max(0, subtotalIncl - discountIncl).toFixed(2);
  const includeVat = Boolean(opts.includeVat);
  const vatRate = includeVat ? Math.max(0, Number(opts.vatRate ?? 14)) : 0;
  const vatDivisor = (includeVat && vatRate > 0) ? (1 + (vatRate / 100)) : 1;

  // v270 VAT-INCLUSIVE EXTRACTION:
  // Veneer prices are already VAT-inclusive! When VAT is enabled on a quotation,
  // extract VAT out of each piece price (/ 1.14) and display it aggregated at the bottom
  // so the final veneer total stays 100% equal to the inclusive price!
  const subtotal = (includeVat && vatRate > 0) ? +(subtotalIncl / vatDivisor).toFixed(2) : subtotalIncl;
  const discountAmount = (includeVat && vatRate > 0) ? +(discountIncl / vatDivisor).toFixed(2) : discountIncl;
  const netAfterDiscount = (includeVat && vatRate > 0) ? +(netInclAfterDiscount / vatDivisor).toFixed(2) : netInclAfterDiscount;
  const vatAmount = (includeVat && vatRate > 0) ? +(netInclAfterDiscount - netAfterDiscount).toFixed(2) : 0;

  const deliveryCost = opts.deliveryMode === 'paid_delivery' ? Math.max(0, Number(opts.deliveryCost || 0)) : 0;

  const includePalletDeposit = Boolean(opts.includePalletDeposit);
  const palletsCount = includePalletDeposit ? Math.max(0, Number(opts.palletsCount || 0)) : 0;
  const palletUnitPrice = includePalletDeposit ? Math.max(0, Number(opts.palletUnitPrice || 500)) : 0;
  const palletDepositTotal = includePalletDeposit ? +(palletsCount * palletUnitPrice).toFixed(2) : 0;

  // Final total = VAT-inclusive net veneer (= netAfterDiscount + vatAmount) + delivery + pallet deposit
  const grandTotal = +(netInclAfterDiscount + deliveryCost + palletDepositTotal).toFixed(2);

  return {
    totalSheets,
    subtotal,
    subtotalIncl,
    discountType,
    discountValue,
    discountAmount,
    discountIncl,
    netAfterDiscount,
    netInclAfterDiscount,
    includeVat,
    vatRate,
    vatDivisor,
    vatAmount,
    deliveryCost,
    includePalletDeposit,
    palletsCount,
    palletUnitPrice,
    palletDepositTotal,
    grandTotal
  };
}

// ============================================================================
// MAIN WINDOW: PRICE QUOTATIONS HUB (سجل العروض + إنشاء/تعديل عرض سعر)
// ============================================================================
function openPriceQuotationsWindowModal(subTab = 'list', editingQuoteId = '', preselectedClientId = '') {
  if (!canManagePriceQuotations(currentUser)) {
    alert('⛔ منظومة عروض الأسعار متاحة لعبد المنعم ووهدان والمحاسب فقط.');
    return;
  }
  _pqActiveSubTab = subTab === 'form' ? 'form' : 'list';
  _pqEditingId = editingQuoteId || '';

  if (_pqActiveSubTab === 'form') {
    const existing = _pqEditingId
      ? (state?.priceQuotations || []).find(q => q && q.id === _pqEditingId)
      : null;
    if (existing && Array.isArray(existing.items) && existing.items.length > 0) {
      _pqDraftItems = existing.items.map(it => ({ ...it }));
    } else if (!_pqDraftItems || _pqDraftItems.length === 0 || !_pqEditingId) {
      _pqDraftItems = [createDefaultQuotationItem()];
    }
  }

  renderPriceQuotationsWindowDOM(preselectedClientId);
}

function renderPriceQuotationsWindowDOM(preselectedClientId = '') {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const allQuotes = (Array.isArray(state?.priceQuotations) ? state.priceQuotations : []).filter(Boolean);
  const pendingCnt = allQuotes.filter(q => getEffectiveQuotationStatus(q) === 'pending').length;
  const convertedCnt = allQuotes.filter(q => getEffectiveQuotationStatus(q) === 'converted').length;

  modalRoot.innerHTML = `
    <div id="price-quotations-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1160px;">
        <div class="card-header" style="border-bottom:2.5px solid #0284c7;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0369a1;font-size:1.12rem;">
              📄💼 منظومة عروض الأسعار للعملاء (إصدار + واتساب + تحويل لأمر تجهيز)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              متاحة للشركاء (عبد المنعم / وهدان) والمحاسب — إصدار عرض سعر رسمي بسعر الفرخ فقط مع تحديد مدة الصلاحية والشروط، ثم تحويله لأمر تجهيز بضغطة واحدة
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn ${_pqActiveSubTab === 'list' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="_pqEditingId='';_pqActiveSubTab='list';renderPriceQuotationsWindowDOM()">
            📋 سجل عروض الأسعار (${allQuotes.length}) ${pendingCnt > 0 ? `• 🟡 ${pendingCnt} معلق` : ''} ${convertedCnt > 0 ? `• ✅ ${convertedCnt} محوّل` : ''}
          </button>
          <button type="button" class="btn ${_pqActiveSubTab === 'form' ? 'btn-success' : 'btn-outline'}" style="font-weight:900;" onclick="_pqEditingId='';_pqDraftItems=[createDefaultQuotationItem()];_pqActiveSubTab='form';renderPriceQuotationsWindowDOM('${preselectedClientId || ''}')">
            ➕ إنشاء عرض سعر جديد لعميل
          </button>
        </div>

        ${_pqActiveSubTab === 'list'
          ? renderPriceQuotationsListHtml(allQuotes)
          : renderPriceQuotationFormHtml(preselectedClientId)}
      </div>
    </div>
  `;

  if (_pqActiveSubTab === 'form') {
    renderQuotationDraftItemsTable();
    recalcQuotationFormPreview();
  }
}

function filterPriceQuotationsListItems(allQuotes) {
  const qRaw = String(_pqSearchQuery || '').trim();
  return (allQuotes || []).filter(q => {
    const st = getEffectiveQuotationStatus(q);
    if (_pqStatusFilter !== 'all' && st !== _pqStatusFilter) return false;
    if (qRaw) {
      const hay = `${q.quoteNumber || ''} ${q.clientName || ''} ${q.clientCode || ''} ${q.clientPhone || ''} ${q.convertedOrderNumber || ''} ${q.quoteDate || ''}`;
      if (typeof matchesSmartSearchTokens === 'function') {
        if (!matchesSmartSearchTokens(hay, qRaw)) return false;
      } else if (!hay.toLowerCase().includes(qRaw.toLowerCase())) {
        return false;
      }
    }
    return true;
  });
}

function buildPriceQuotationsTableBodyHtml(filtered) {
  if (!filtered || filtered.length === 0) {
    return `
      <div style="text-align:center;padding:34px 16px;background:var(--bg-card);border:1.5px dashed var(--border-color);border-radius:12px;">
        <div style="font-size:2rem;margin-bottom:6px;">📄</div>
        <div style="font-weight:900;font-size:1rem;margin-bottom:6px;">لا توجد عروض أسعار مطابقة في هذا الفلتر حالياً</div>
        <button type="button" class="btn btn-success" style="font-weight:900;margin-top:6px;" onclick="_pqEditingId='';_pqDraftItems=[createDefaultQuotationItem()];_pqActiveSubTab='form';renderPriceQuotationsWindowDOM()">
          ➕ إنشاء أول عرض سعر الآن
        </button>
      </div>
    `;
  }
  return `
      <div class="table-responsive">
        <table style="font-size:0.82rem;">
          <thead>
            <tr>
              <th>رقم العرض</th>
              <th>التاريخ والصلاحية</th>
              <th>العميل</th>
              <th>البنود والكمية</th>
              <th>الإجمالي</th>
              <th>الحالة</th>
              <th>إجراءات (واتساب / تحويل / تعديل)</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(q => {
              const effStatus = getEffectiveQuotationStatus(q);
              const t = computePriceQuotationTotals(q);
              const isConverted = effStatus === 'converted';
              return `
                <tr>
                  <td>
                    <strong style="color:#0369a1;">${q.quoteNumber}</strong><br/>
                    <small style="color:var(--text-muted);font-weight:700;">بواسطة: ${q.createdBy || '—'}</small>
                  </td>
                  <td style="white-space:nowrap;">
                    <strong>📅 ${q.quoteDate || '—'}</strong><br/>
                    <small style="color:${effStatus === 'expired' ? '#dc2626' : '#047857'};font-weight:800;">
                      ⏳ مدة: ${q.validDays || 7} يوم (حتى ${q.validUntil || '—'})
                    </small>
                  </td>
                  <td>
                    <strong>${q.clientName || '—'}</strong>
                    ${q.clientCode ? ` <span class="badge badge-info">${q.clientCode}</span>` : ' <span class="badge" style="background:#7c3aed;color:#fff;">عميل جديد</span>'}
                    ${q.clientPhone ? `<br/><small style="color:var(--text-muted);font-weight:700;">📞 ${q.clientPhone}</small>` : ''}
                  </td>
                  <td>
                    <strong>${(q.items || []).length} بند</strong> — ${fmtNum(t.totalSheets, 0)} فرخ
                    ${t.includeVat ? `<br/><small style="color:#0369a1;font-weight:800;">+ ضريبة ${t.vatRate}%</small>` : ''}
                    ${t.includePalletDeposit && t.palletsCount > 0 ? `<br/><small style="color:#b45309;font-weight:800;">+ تأمين ${t.palletsCount} بالتة</small>` : ''}
                  </td>
                  <td style="font-weight:900;color:#0f766e;font-size:0.9rem;">${fmtMoney(t.grandTotal)}</td>
                  <td>${getQuotationStatusBadgeHtml(q)}</td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      ${!isConverted ? `
                        <button type="button" class="btn btn-sm btn-success" style="font-weight:900;padding:4px 8px;" onclick="convertPriceQuotationToPrepOrder('${q.id}')" title="تحويل العرض إلى أمر تجهيز طلبية مع إمكانية الإضافة والتعديل">
                          🚀 تحويل لأمر تجهيز
                        </button>
                      ` : ''}
                      <button type="button" class="btn btn-sm btn-primary" style="font-weight:800;padding:4px 8px;" onclick="printPriceQuotationPdf('${q.id}')">
                        🖨️ PDF
                      </button>
                      <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;padding:4px 8px;" onclick="sendPriceQuotationViaWhatsApp('${q.id}', 'pdf')">
                        📄 واتساب PDF
                      </button>
                      <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;padding:4px 8px;" onclick="sendPriceQuotationViaWhatsApp('${q.id}', 'image')">
                        🖼️ واتساب صورة
                      </button>
                      ${!isConverted ? `
                        <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;padding:4px 8px;" onclick="openPriceQuotationsWindowModal('form', '${q.id}')">
                          ✏️ تعديل
                        </button>
                      ` : ''}
                      <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;padding:4px 8px;" onclick="duplicatePriceQuotation('${q.id}')" title="نسخ كعرض سعر جديد">
                        📋 نسخ
                      </button>
                      ${!isConverted && effStatus !== 'rejected' ? `
                        <button type="button" class="btn btn-sm btn-outline" style="color:#dc2626;border-color:#dc2626;font-weight:800;padding:4px 7px;" onclick="markPriceQuotationRejected('${q.id}')" title="تحديد العرض كمرفوض">
                          ❌
                        </button>
                      ` : ''}
                      ${isFullAdmin(currentUser) ? `
                        <button type="button" class="btn btn-sm btn-danger" style="padding:4px 7px;" onclick="deletePriceQuotation('${q.id}')" title="حذف عرض السعر">
                          🗑️
                        </button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
  `;
}

function handlePriceQuotationsSearchInput(val) {
  _pqSearchQuery = String(val || '');
  const box = document.getElementById('pq-quotes-list-results');
  if (!box) return;
  const allQuotes = [...(state?.priceQuotations || [])].sort((a, b) =>
    String(b.updatedAt || b.createdAt || b.quoteDate || '').localeCompare(String(a.updatedAt || a.createdAt || a.quoteDate || ''))
  );
  const filtered = filterPriceQuotationsListItems(allQuotes);
  box.innerHTML = buildPriceQuotationsTableBodyHtml(filtered);
}

function renderPriceQuotationsListHtml(allQuotes) {
  const filtered = filterPriceQuotationsListItems(allQuotes);

  return `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;background:var(--bg-elevated);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);">
      <input id="pq-search-input" type="text" class="form-control" style="flex:1;min-width:220px;font-weight:800;" value="${String(_pqSearchQuery || '').replace(/"/g, '&quot;')}" placeholder="🔍 ابحث برقم العرض أو اسم العميل أو رقم التليفون..." oninput="handlePriceQuotationsSearchInput(this.value)" autocomplete="off" />
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        ${[
          ['all', 'الكل'],
          ['pending', '🟡 بانتظار الرد'],
          ['converted', '✅ محوّل لطلبية'],
          ['expired', '⏳ منتهي'],
          ['rejected', '❌ مرفوض']
        ].map(([k, lbl]) => `
          <button type="button" class="btn btn-sm ${_pqStatusFilter === k ? 'btn-primary' : 'btn-outline'}" style="font-weight:800;" onclick="_pqStatusFilter='${k}';renderPriceQuotationsWindowDOM()">${lbl}</button>
        `).join('')}
      </div>
    </div>

    <div id="pq-quotes-list-results">
      ${buildPriceQuotationsTableBodyHtml(filtered)}
    </div>
  `;
}

function renderPriceQuotationFormHtml(preselectedClientId = '') {
  const existing = _pqEditingId
    ? (state?.priceQuotations || []).find(q => q && q.id === _pqEditingId)
    : null;
  const clients = (state?.partners || []).filter(pt => pt && pt.type !== 'supplier');
  const isNewClientMode = existing ? !existing.clientId : false;
  const selectedClientId = existing
    ? (existing.clientId || '__new__')
    : (preselectedClientId && clients.some(c => c.id === preselectedClientId) ? preselectedClientId : '');
  const selClientObj = clients.find(c => c.id === selectedClientId) || null;

  const quoteNo = existing?.quoteNumber || getNextPriceQuotationNumber();
  const quoteDate = existing?.quoteDate || todayStr();
  const validDays = Number(existing?.validDays || 7);
  const validUntil = existing?.validUntil || computeQuotationExpiryDate(quoteDate, validDays);
  const clientName = existing?.clientName || selClientObj?.name || '';
  const clientPhone = existing?.clientPhone || selClientObj?.phone || '';
  const discountType = existing?.discountType || 'amount';
  const discountValue = Number(existing?.discountValue || 0);
  const includeVat = Boolean(existing?.includeVat);
  const vatRate = Number(existing?.vatRate || 14);
  const includePalletDeposit = Boolean(existing?.includePalletDeposit);
  const autoPalletsDefault = calculateQuotationDefaultPallets(_pqDraftItems || []);
  const palletsCount = existing ? Number(existing.palletsCount || 0) : autoPalletsDefault;
  window._pqPalletsManualOverride = Boolean(existing && Number(existing.palletsCount || 0) > 0);
  const palletUnitPrice = Number(existing?.palletUnitPrice || (typeof getWoodenPalletUnitPrice === 'function' ? getWoodenPalletUnitPrice() : 500));
  const deliveryMode = existing?.deliveryMode || 'ex_factory';
  const deliveryCost = Number(existing?.deliveryCost || 0);
  const deliveryPlace = existing?.deliveryPlace || 'بالمصنع ك 44 بطريق بلبيس القاهرة الصحراوي';
  const termsText = existing?.termsText !== undefined ? existing.termsText : DEFAULT_QUOTATION_TERMS;
  const showBankAccounts = existing ? existing.showBankAccounts !== false : true;
  const bankAccountsText = existing?.bankAccountsText || (typeof getDefaultBankAccountsText === 'function' ? getDefaultBankAccountsText() : '');
  const notes = existing?.notes || '';

  return `
    <form id="price-quotation-form" onsubmit="submitPriceQuotationForm(event, 'save')" onkeydown="if(event.key==='Enter'&&event.target&&event.target.tagName!=='TEXTAREA'){event.preventDefault();}">
      <div style="background:rgba(2,132,199,0.06);border:2px solid #0284c7;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
        <div style="font-weight:900;color:#0369a1;font-size:0.95rem;margin-bottom:10px;">
          ${existing ? `✏️ تعديل عرض السعر (${existing.quoteNumber})` : '➕ بيانات عرض السعر الجديد (سعر الفرخ فقط في الـ PDF)'}
        </div>
        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;">
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">🔢 رقم عرض السعر *</label>
            <input id="pq-number" type="text" class="form-control" value="${quoteNo}" required style="font-weight:900;color:#0369a1;" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">📅 تاريخ عرض السعر *</label>
            <input id="pq-date" type="date" class="form-control" value="${quoteDate}" required style="font-weight:800;" onchange="updateQuotationValidityPreview()" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:900;color:#b45309;">⏳ مدة صلاحية العرض (بالأيام) *</label>
            <div style="display:flex;gap:5px;align-items:center;">
              <input id="pq-valid-days" type="number" min="1" max="365" class="form-control" value="${validDays}" required style="font-weight:900;border-color:#d97706;" oninput="updateQuotationValidityPreview()" />
              <span style="font-weight:800;font-size:0.82rem;white-space:nowrap;">يوم</span>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">
              ${[3, 5, 7, 14, 30].map(d => `<button type="button" class="btn btn-sm btn-outline" style="padding:1px 6px;font-size:0.7rem;font-weight:800;" onclick="document.getElementById('pq-valid-days').value=${d};updateQuotationValidityPreview();">${d} يوم</button>`).join('')}
            </div>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;color:#047857;">📆 صالح حتى تاريخ:</label>
            <input id="pq-valid-until" type="date" class="form-control" value="${validUntil}" readonly style="font-weight:900;background:var(--bg-elevated);color:#047857;" />
          </div>
        </div>

        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:10px;">
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:4px;">
              <label style="font-weight:900;margin:0;">👤 العميل *</label>
              <button type="button" class="btn btn-sm btn-success" style="padding:3px 10px;font-size:0.76rem;font-weight:900;" onclick="openQuickCodeClientFromQuotationModal()">
                ➕ تكويد عميل جديد بالكود الآن
              </button>
            </div>
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:5px;flex-wrap:wrap;">
              <input id="pq-client-search" type="text" class="form-control" style="flex:1;min-width:210px;padding:6px 10px;font-weight:800;border-color:#0284c7;" placeholder="🔍 ابحث باسم العميل أو الكود أو الموبايل أو الاسم البديل..." oninput="if(typeof filterClientSelectDropdownLive==='function'){filterClientSelectDropdownLive('pq-client-select', this.value, { statusId: 'pq-client-search-badge', keepSpecialValues: ['', '__new__'], autoSelectFirst: false, triggerChange: false });}" autocomplete="off" />
              <span id="pq-client-search-badge" style="font-size:0.74rem;font-weight:800;"></span>
            </div>
            <select id="pq-client-select" class="form-control" required style="font-weight:900;border-color:#0284c7;" onchange="onQuotationClientSelectionChanged(this.value)">
              <option value="" ${!selectedClientId ? 'selected' : ''}>— اختر اسم العميل أولاً (إجباري — بدون عميل افتراضي) —</option>
              <option value="__new__" ${isNewClientMode ? 'selected' : ''}>🟡 عميل محتمل (بدون تكويد الآن — يتكوّد تلقائياً عند الموافقة والتحويل لطلبية)</option>
              ${clients.map(c => `<option value="${c.id}" ${selectedClientId === c.id ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}${c.phone ? ` — ${c.phone}` : ''}</option>`).join('')}
            </select>
          </div>
          <div id="pq-new-client-name-wrap" class="form-group" style="margin:0;${isNewClientMode ? '' : 'display:none;'}">
            <label style="font-weight:800;">✍️ اسم العميل الجديد *</label>
            <input id="pq-client-name" type="text" class="form-control" value="${clientName.replace(/"/g, '&quot;')}" placeholder="اكتب اسم العميل أو المصنع..." style="font-weight:800;" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;">📲 رقم واتساب العميل (للإرسال المباشر)</label>
            <input id="pq-client-phone" type="text" dir="ltr" class="form-control" value="${clientPhone.replace(/"/g, '&quot;')}" placeholder="01xxxxxxxxx" style="font-weight:800;" />
          </div>
        </div>
      </div>

      <!-- Items Builder (Sheet Price Only!) -->
      <div style="background:var(--bg-elevated);padding:12px 14px;border-radius:12px;border:1.5px solid var(--border-color);margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <strong style="color:var(--primary);font-size:0.92rem;">🪵 بنود عرض السعر (سعر الفرخ فقط — يُحسب الإجمالي تلقائياً):</strong>
          <button type="button" class="btn btn-sm btn-primary" style="font-weight:900;" onclick="addQuotationDraftItemRow()">
            ➕ إضافة بند آخر
          </button>
        </div>
        <div id="pq-items-container" class="table-responsive"></div>
      </div>

      <!-- Optional VAT 14%, Optional Pallet Deposit, Discount & Delivery -->
      <div style="background:rgba(217,119,6,0.06);border:1.5px solid rgba(217,119,6,0.35);border-radius:12px;padding:12px 14px;margin-bottom:12px;">
        <div style="font-weight:900;color:#92400e;font-size:0.9rem;margin-bottom:10px;">
          ⚙️ خيارات إضافية اختيارية (الضريبة / تأمين البالتات / الخصم / التوصيل):
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:10px;">
          <!-- Optional VAT -->
          <div style="background:var(--bg-card);border:1.5px solid #0284c7;border-radius:10px;padding:10px 12px;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:900;color:#0369a1;margin:0;">
              <input id="pq-include-vat" type="checkbox" ${includeVat ? 'checked' : ''} style="transform:scale(1.25);" onchange="document.getElementById('pq-vat-box').style.display=this.checked?'block':'none';renderQuotationDraftItemsTable();recalcQuotationFormPreview();" />
              <span>🧾 إظهار ضريبة القيمة المضافة مجمّعة (تُخصم تلقائياً من سعر القطعة الشامل)</span>
            </label>
            <div id="pq-vat-box" style="display:${includeVat ? 'block' : 'none'};margin-top:8px;">
              <div style="display:flex;gap:8px;align-items:center;">
                <label style="margin:0;font-weight:800;font-size:0.8rem;">نسبة الضريبة (%):</label>
                <input id="pq-vat-rate" type="number" step="0.5" min="0" max="50" class="form-control" style="max-width:95px;font-weight:900;" value="${vatRate}" oninput="renderQuotationDraftItemsTable();recalcQuotationFormPreview();" />
              </div>
              <small style="display:block;color:#0369a1;font-weight:800;font-size:0.72rem;margin-top:4px;">💡 أسعار القشرة شاملة الضريبة — يتم قسمة سعر القطعة على (1 + النسبة) وإظهار الضريبة مجمّعة بالأسفل بدون زيادة الإجمالي.</small>
            </div>
          </div>

          <!-- Optional Pallet Deposit -->
          <div style="background:var(--bg-card);border:1.5px solid #b45309;border-radius:10px;padding:10px 12px;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:900;color:#92400e;margin:0;">
              <input id="pq-include-pallets" type="checkbox" ${includePalletDeposit ? 'checked' : ''} style="transform:scale(1.25);" onchange="document.getElementById('pq-pallets-box').style.display=this.checked?'grid':'none';if(this.checked){syncQuotationAutoPalletsCount(false);}recalcQuotationFormPreview();" />
              <span>🪵 إضافة تأمين البالتات الخشبية (تلقائي: 2 بالتة/500 فرخ و 2 بالتة/600 لـ 0.7 مم)</span>
            </label>
            <div id="pq-pallets-box" style="display:${includePalletDeposit ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
              <div>
                <label style="margin:0;font-weight:800;font-size:0.76rem;">عدد البالتات (قابل للتعديل)</label>
                <input id="pq-pallets-count" type="number" min="0" step="1" class="form-control" value="${palletsCount}" style="font-weight:900;border-color:#d97706;" oninput="window._pqPalletsManualOverride=true;recalcQuotationFormPreview()" />
                <div id="pq-pallets-auto-hint" style="font-size:0.71rem;color:#92400e;font-weight:800;margin-top:3px;">تلقائي: <strong>${autoPalletsDefault}</strong> بالتة</div>
              </div>
              <div>
                <label style="margin:0;font-weight:800;font-size:0.76rem;">تأمين البالتة (ج.م)</label>
                <input id="pq-pallet-price" type="number" min="0" step="10" class="form-control" value="${palletUnitPrice}" style="font-weight:900;" oninput="recalcQuotationFormPreview()" />
              </div>
            </div>
          </div>
        </div>

        <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.8rem;">نوع الخصم (اختياري)</label>
            <select id="pq-discount-type" class="form-control" style="font-weight:800;" onchange="recalcQuotationFormPreview()">
              <option value="amount" ${discountType === 'amount' ? 'selected' : ''}>💵 مبلغ مباشر (ج.م)</option>
              <option value="percent" ${discountType === 'percent' ? 'selected' : ''}>📉 نسبة مئوية (%)</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.8rem;">قيمة / نسبة الخصم</label>
            <input id="pq-discount-val" type="number" min="0" step="0.5" class="form-control" value="${discountValue}" style="font-weight:800;" oninput="recalcQuotationFormPreview()" />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.8rem;">🚚 التسليم والنقل</label>
            <select id="pq-delivery-mode" class="form-control" style="font-weight:800;" onchange="if(this.value!=='paid_delivery'){const c=document.getElementById('pq-delivery-cost');if(c)c.value=0;}recalcQuotationFormPreview();">
              <option value="ex_factory" ${deliveryMode === 'ex_factory' ? 'selected' : ''}>🏭 تسليم أرض المصنع (بدون نقل)</option>
              <option value="included" ${deliveryMode === 'included' ? 'selected' : ''}>🚛 شامل التوصيل لمقر العميل</option>
              <option value="paid_delivery" ${deliveryMode === 'paid_delivery' ? 'selected' : ''}>🚚 توصيل بتكلفة نولون إضافية</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-weight:800;font-size:0.8rem;">💰 تكلفة النولون (إن وجد)</label>
            <input id="pq-delivery-cost" type="number" min="0" step="10" class="form-control" value="${deliveryCost}" style="font-weight:800;" oninput="if(Number(this.value)>0){const dm=document.getElementById('pq-delivery-mode');if(dm)dm.value='paid_delivery';}recalcQuotationFormPreview();" />
          </div>
          <div class="form-group" style="margin:0;grid-column:span 2;">
            <label style="font-weight:800;font-size:0.8rem;">📍 مكان التسليم</label>
            <input id="pq-delivery-place" type="text" class="form-control" value="${deliveryPlace.replace(/"/g, '&quot;')}" style="font-weight:700;" />
          </div>
        </div>
      </div>

      <!-- Custom Terms & Conditions + Bank Accounts -->
      <div style="background:var(--bg-card);border:1.5px solid #7c3aed;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
          <label style="font-weight:900;color:#5b21b6;margin:0;">📜 شروط عرض السعر (تظهر للعميل في الـ PDF — اكتب أو عدّل بحرية):</label>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;font-weight:800;" onclick="appendQuotationTermLine('السداد: 50% دفعة مقدمة عند التأكيد و50% قبل التحميل.')">+ شرط دفعة 50%</button>
            <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;font-weight:800;" onclick="appendQuotationTermLine('الأسعار لا تشمل النقل والتحميل خارج المصنع.')">+ غير شامل النقل</button>
            <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;font-weight:800;" onclick="appendQuotationTermLine('تأمين البالتات الخشبية يُرد بالكامل فور إرجاع البالتات سليمة.')">+ رد تأمين البالتات</button>
          </div>
        </div>
        <textarea id="pq-terms" rows="6" class="form-control" style="width:100%;display:block;box-sizing:border-box;min-height:150px;padding:10px 12px;font-size:0.9rem;font-weight:700;line-height:1.75;resize:vertical;" placeholder="اكتب شروط عرض السعر هنا (كل شرط في سطر)...">${termsText}</textarea>

        <div style="margin-top:12px;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:800;font-size:0.86rem;color:#0f766e;">
            <input id="pq-show-banks" type="checkbox" ${showBankAccounts ? 'checked' : ''} onchange="document.getElementById('pq-banks-wrap').style.display=this.checked?'block':'none';" />
            <span>🏦 إظهار أرقام حسابات البنوك للشركة في عرض السعر</span>
          </label>
          <div id="pq-banks-wrap" style="margin-top:6px;display:${showBankAccounts ? 'block' : 'none'};">
            <textarea id="pq-bank-accounts" rows="3" class="form-control" style="width:100%;display:block;box-sizing:border-box;min-height:88px;padding:10px 12px;font-size:0.88rem;font-weight:700;line-height:1.7;resize:vertical;">${bankAccountsText}</textarea>
          </div>
        </div>

        <div class="form-group" style="margin:10px 0 0 0;">
          <label style="font-weight:800;font-size:0.8rem;">📝 ملاحظات إضافية (اختياري)</label>
          <input id="pq-notes" type="text" class="form-control" value="${notes.replace(/"/g, '&quot;')}" placeholder="أي ملاحظة إضافية للعرض..." />
        </div>
      </div>

      <!-- Live Totals Preview -->
      <div id="pq-totals-preview" class="calc-preview-box" style="margin-bottom:14px;"></div>

      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn btn-outline" onclick="_pqEditingId='';_pqActiveSubTab='list';renderPriceQuotationsWindowDOM()">إلغاء / رجوع للسجل</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary" style="font-weight:900;">💾 حفظ عرض السعر</button>
          <button type="button" class="btn btn-success" style="font-weight:900;" onclick="submitPriceQuotationForm(null, 'pdf')">💾🖨️ حفظ وطباعة PDF</button>
          <button type="button" class="btn" style="background:#25D366;color:#fff;font-weight:900;" onclick="submitPriceQuotationForm(null, 'whatsapp_pdf')">💾📄 حفظ وإرسال واتساب PDF</button>
          <button type="button" class="btn" style="background:#0284c7;color:#fff;font-weight:900;" onclick="submitPriceQuotationForm(null, 'whatsapp_image')">💾🖼️ حفظ وإرسال واتساب صورة</button>
        </div>
      </div>
    </form>
  `;
}

function updateQuotationValidityPreview() {
  const dEl = document.getElementById('pq-date');
  const daysEl = document.getElementById('pq-valid-days');
  const untilEl = document.getElementById('pq-valid-until');
  if (untilEl) {
    untilEl.value = computeQuotationExpiryDate(dEl?.value || todayStr(), daysEl?.value || 7);
  }
}

function onQuotationClientSelectionChanged(val) {
  const nameWrap = document.getElementById('pq-new-client-name-wrap');
  const nameInput = document.getElementById('pq-client-name');
  const phoneInput = document.getElementById('pq-client-phone');
  if (val === '__new__') {
    if (nameWrap) nameWrap.style.display = 'block';
    if (nameInput) nameInput.value = '';
    if (phoneInput) phoneInput.value = '';
  } else {
    if (nameWrap) nameWrap.style.display = 'none';
    const c = (state?.partners || []).find(p => p && p.id === val);
    if (c) {
      if (nameInput) nameInput.value = c.name || '';
      if (phoneInput) phoneInput.value = c.phone || '';
    }
  }
}

function openQuickCodeClientFromQuotationModal() {
  if (!canManagePriceQuotations(currentUser)) {
    alert('⛔ تكويد عميل جديد من عرض السعر متاح للشركاء والمحاسب فقط.');
    return;
  }
  const nextCode = typeof getNextUniquePartnerCode === 'function'
    ? getNextUniquePartnerCode('CL')
    : `CL-${101 + (state?.partners || []).length}`;
  const preName = (document.getElementById('pq-client-name')?.value || '').trim().replace(/"/g, '&quot;');
  const prePhone = (document.getElementById('pq-client-phone')?.value || '').trim().replace(/"/g, '&quot;');

  showSettlementSubModal(`
    <div class="card-header" style="border-bottom:2.5px solid #059669;padding-bottom:10px;margin-bottom:12px;">
      <div>
        <div class="card-title" style="color:#047857;font-size:1.05rem;">
          ➕ تكويد عميل جديد بالكود الرسمي (بدون مسح بيانات عرض السعر)
        </div>
        <small style="color:var(--text-muted);font-weight:700;">
          سيتم حفظ العميل فوراً في دليل العملاء بالكود الرسمي واختياره تلقائياً داخل عرض السعر الحالي
        </small>
      </div>
      <button type="button" class="btn btn-sm btn-outline" onclick="closeSettlementSubModal()">✕</button>
    </div>

    <form onsubmit="submitQuickCodeClientFromQuotationForm(event)">
      <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;">
        <div class="form-group" style="margin:0;">
          <label style="font-weight:900;color:#047857;">🔢 كود العميل *</label>
          <input id="pqc-code" type="text" class="form-control" value="${nextCode}" required style="font-weight:900;border-color:#059669;" />
        </div>
        <div class="form-group" style="margin:0;grid-column:span 2;">
          <label style="font-weight:900;">👤 اسم العميل / المصنع *</label>
          <input id="pqc-name" type="text" class="form-control" value="${preName}" placeholder="اكتب اسم العميل بالكامل..." required style="font-weight:900;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📲 رقم الموبايل / واتساب</label>
          <input id="pqc-phone" type="text" dir="ltr" class="form-control" value="${prePhone}" placeholder="01xxxxxxxxx" style="font-weight:800;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">📍 المدينة / العنوان (اختياري)</label>
          <input id="pqc-city" type="text" class="form-control" placeholder="مثال: دمياط / بدر / العاشر..." style="font-weight:700;" />
        </div>
        <div class="form-group" style="margin:0;">
          <label style="font-weight:800;">👤 الشخص المسؤول (اختياري)</label>
          <input id="pqc-contact" type="text" class="form-control" placeholder="اسم المسؤول..." style="font-weight:700;" />
        </div>
      </div>

      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" class="btn btn-outline" onclick="closeSettlementSubModal()">إلغاء</button>
        <button type="submit" class="btn btn-success" style="font-weight:900;">✅ حفظ وتكويد العميل واختياره بالعرض</button>
      </div>
    </form>
  `, 640);
}

function submitQuickCodeClientFromQuotationForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canManagePriceQuotations(currentUser)) return;
  const code = (document.getElementById('pqc-code')?.value || '').trim()
    || (typeof getNextUniquePartnerCode === 'function' ? getNextUniquePartnerCode('CL') : `CL-${101 + (state?.partners || []).length}`);
  const name = (document.getElementById('pqc-name')?.value || '').trim();
  const phone = (document.getElementById('pqc-phone')?.value || '').trim();
  const city = (document.getElementById('pqc-city')?.value || '').trim();
  const contactPerson = (document.getElementById('pqc-contact')?.value || '').trim();

  if (!name) {
    alert('⚠️ يرجى كتابة اسم العميل.');
    return;
  }

  state.partners = Array.isArray(state.partners) ? state.partners : [];
  const dup = state.partners.find(p => p && p.type !== 'supplier' && String(p.name || '').trim() === name);
  let clientObj = dup || null;
  if (dup) {
    if (!confirm(`العميل "${dup.name}" مسجّل بالفعل بكود (${dup.code}). هل تريد اختياره في عرض السعر؟`)) return;
  } else {
    const now = getMonotonicIso();
    clientObj = {
      id: uid('pt'),
      code,
      name,
      type: 'client',
      phone,
      city,
      address: city,
      contactPerson,
      openingDebit: 0,
      openingCredit: 0,
      balance: 0,
      openingPalletsDelivered: 0,
      openingPalletsReceived: 0,
      createdBy: currentUser?.name || 'الإدارة',
      createdAt: now,
      updatedAt: now
    };
    state.partners.push(clientObj);
    saveState(`👤 تكويد عميل جديد بالكود [${clientObj.code}] ${clientObj.name} من شاشة عروض الأسعار بواسطة ${currentUser?.name}`);
    if (typeof showToast === 'function') {
      showToast(`✅ تم تكويد العميل الجديد [${clientObj.code}] ${clientObj.name} واختياره في عرض السعر`, 'success');
    }
  }

  closeSettlementSubModal();

  // Inject into the live dropdown and select immediately — preserving all typed quotation items & terms!
  const sel = document.getElementById('pq-client-select');
  if (sel && clientObj) {
    let opt = Array.from(sel.options || []).find(o => o.value === clientObj.id);
    if (!opt && typeof document.createElement === 'function') {
      opt = document.createElement('option');
      opt.value = clientObj.id;
      opt.textContent = `[${clientObj.code || 'CL'}] ${clientObj.name}${clientObj.phone ? ` — ${clientObj.phone}` : ''}`;
      sel.appendChild(opt);
    }
    sel.value = clientObj.id;
    onQuotationClientSelectionChanged(clientObj.id);
  }
}

function appendQuotationTermLine(line) {
  const ta = document.getElementById('pq-terms');
  if (!ta) return;
  const cur = ta.value.trim();
  if (cur.includes(line)) return;
  ta.value = cur ? `${cur}\n${line}` : line;
}

function addQuotationDraftItemRow() {
  _pqDraftItems = Array.isArray(_pqDraftItems) ? _pqDraftItems : [];
  _pqDraftItems.push(createDefaultQuotationItem());
  renderQuotationDraftItemsTable();
  recalcQuotationFormPreview();
}

function removeQuotationDraftItemRow(idx) {
  if ((_pqDraftItems || []).length <= 1) return;
  _pqDraftItems.splice(idx, 1);
  renderQuotationDraftItemsTable();
  recalcQuotationFormPreview();
}

function onQuotationDraftItemChanged(idx, field, val) {
  const it = _pqDraftItems[idx];
  if (!it) return;
  if (field === 'itemDescription') {
    it.itemDescription = String(val || '');
  } else if (field === 'dims') {
    const parts = String(val || '').split('x');
    if (parts.length === 2) {
      it.lengthCm = Number(parts[0]) || 250;
      it.widthCm = Number(parts[1]) || 125;
    }
  } else if (field === 'thicknessId') {
    if (val === '__custom__') {
      it.customThkMode = true;
      it.thicknessId = `th-custom-${it.thicknessMm || 1.5}-${it.direction || 'qas'}`;
      renderQuotationDraftItemsTable();
      recalcQuotationFormPreview();
      return;
    }
    it.customThkMode = false;
    const tObj = (typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : []).find(t => t.id === val);
    if (tObj) {
      it.thicknessId = tObj.id;
      it.thicknessMm = Number(tObj.mm || 1.5);
      it.direction = tObj.direction || 'qas';
      it.directionLabel = tObj.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص';
      if (typeof getCellUnitPrice === 'function') {
        const autoP = Number(getCellUnitPrice(it.thicknessId, it.gradeId, it.thicknessMm, it.direction) || 0);
        if (autoP > 0) it.unitPrice = autoP;
      }
      renderQuotationDraftItemsTable();
    }
  } else if (field === 'customThicknessMm') {
    it.customThkMode = true;
    const mm = Math.max(0.1, Number(val || 0));
    it.thicknessMm = mm;
    it.thicknessId = `th-custom-${mm}-${it.direction || 'qas'}`;
  } else if (field === 'customDirection') {
    it.direction = val === 'sada' ? 'sada' : 'qas';
    it.directionLabel = it.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص';
    if (it.customThkMode) {
      it.thicknessId = `th-custom-${it.thicknessMm || 1.5}-${it.direction}`;
    }
  } else if (field === 'toggleCustomThk') {
    it.customThkMode = !it.customThkMode;
    if (!it.customThkMode) {
      const sorted = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : [];
      if (sorted[0]) {
        it.thicknessId = sorted[0].id;
        it.thicknessMm = Number(sorted[0].mm || 1.5);
        it.direction = sorted[0].direction || 'qas';
        it.directionLabel = it.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص';
      }
    }
    renderQuotationDraftItemsTable();
  } else if (field === 'gradeId') {
    const gObj = (state?.catalog?.grades || []).find(g => g.id === val);
    if (gObj) {
      it.gradeId = gObj.id;
      it.gradeCode = gObj.code || 'A';
      it.gradeName = gObj.name || '';
      if (typeof getCellUnitPrice === 'function') {
        const autoP = Number(getCellUnitPrice(it.thicknessId, it.gradeId, it.thicknessMm, it.direction) || 0);
        if (autoP > 0) it.unitPrice = autoP;
      }
      renderQuotationDraftItemsTable();
    }
  } else if (field === 'sheetsCount') {
    it.sheetsCount = Math.max(0, Number(val || 0));
    const includeVat = Boolean(document.getElementById('pq-include-vat')?.checked);
    const vatRate = includeVat ? Math.max(0, Number(document.getElementById('pq-vat-rate')?.value || 14)) : 0;
    const div = (includeVat && vatRate > 0) ? (1 + vatRate / 100) : 1;
    const totCell = document.getElementById(`pq-row-total-${idx}`);
    if (totCell) totCell.textContent = fmtMoney(+((it.sheetsCount * Number(it.unitPrice || 0)) / div).toFixed(2));
  } else if (field === 'unitPrice') {
    it.unitPrice = Math.max(0, Number(val || 0));
    const includeVat = Boolean(document.getElementById('pq-include-vat')?.checked);
    const vatRate = includeVat ? Math.max(0, Number(document.getElementById('pq-vat-rate')?.value || 14)) : 0;
    const div = (includeVat && vatRate > 0) ? (1 + vatRate / 100) : 1;
    const totCell = document.getElementById(`pq-row-total-${idx}`);
    if (totCell) totCell.textContent = fmtMoney(+((Number(it.sheetsCount || 0) * it.unitPrice) / div).toFixed(2));
    const exVatHint = document.getElementById(`pq-row-exvat-${idx}`);
    if (exVatHint && includeVat && vatRate > 0) exVatHint.textContent = `قبل الضريبة: ${fmtMoney(+(it.unitPrice / div).toFixed(2))}`;
  }
  syncQuotationAutoPalletsCount(false);
  recalcQuotationFormPreview();
}

function renderQuotationDraftItemsTable() {
  const box = document.getElementById('pq-items-container');
  if (!box) return;
  const sortedThk = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : [];
  const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
  const dims = typeof getPresetVeneerDimensions === 'function'
    ? getPresetVeneerDimensions()
    : [{ lengthCm: 250, widthCm: 125, isStandard: true }];
  const includeVat = Boolean(document.getElementById('pq-include-vat')?.checked);
  const vatRate = includeVat ? Math.max(0, Number(document.getElementById('pq-vat-rate')?.value || 14)) : 0;
  const vatDiv = (includeVat && vatRate > 0) ? (1 + vatRate / 100) : 1;

  box.innerHTML = `
    <table style="font-size:0.8rem;">
      <thead>
        <tr>
          <th>#</th>
          <th>البيان</th>
          <th>المقاس (سم)</th>
          <th>التخانة والاتجاه (قابل للتغيير)</th>
          <th>الجودة</th>
          <th>الكمية (فرخ)</th>
          <th>${includeVat ? 'سعر الفرخ الشامل (ج.م)' : 'سعر الفرخ (ج.م)'}</th>
          <th>${includeVat ? 'الإجمالي (قبل الضريبة)' : 'الإجمالي'}</th>
          <th>حذف</th>
        </tr>
      </thead>
      <tbody>
        ${(_pqDraftItems || []).map((it, idx) => {
          const dimVal = `${it.lengthCm || 250}x${it.widthCm || 125}`;
          const inclTot = +(Number(it.sheetsCount || 0) * Number(it.unitPrice || 0)).toFixed(2);
          const rowTot = (includeVat && vatRate > 0) ? +(inclTot / vatDiv).toFixed(2) : inclTot;
          const exVatUnit = (includeVat && vatRate > 0) ? +(Number(it.unitPrice || 0) / vatDiv).toFixed(2) : Number(it.unitPrice || 0);
          return `
            <tr>
              <td><strong>${idx + 1}</strong></td>
              <td>
                <input type="text" class="form-control" style="min-width:130px;font-weight:800;" value="${String(it.itemDescription || 'قشرة حور بلجيكي').replace(/"/g, '&quot;')}" oninput="onQuotationDraftItemChanged(${idx}, 'itemDescription', this.value)" />
              </td>
              <td>
                <select class="form-control" style="min-width:105px;font-weight:800;" onchange="onQuotationDraftItemChanged(${idx}, 'dims', this.value)">
                  ${dims.map(d => {
                    const k = `${d.lengthCm}x${d.widthCm}`;
                    return `<option value="${k}" ${dimVal === k ? 'selected' : ''}>${d.widthCm}×${d.lengthCm}</option>`;
                  }).join('')}
                </select>
              </td>
              <td>
                ${sortedThk.length > 0 && !it.customThkMode ? `
                  <div style="display:flex;gap:4px;align-items:center;">
                    <select class="form-control" style="min-width:130px;font-weight:800;" onchange="onQuotationDraftItemChanged(${idx}, 'thicknessId', this.value)">
                      ${sortedThk.map(t => `<option value="${t.id}" ${it.thicknessId === t.id ? 'selected' : ''}>${t.mm} مم (${t.direction === 'sada' ? 'سدا' : 'قص'})</option>`).join('')}
                      <option value="__custom__">➕ تخانة أخرى غير مسجلة (مم)...</option>
                    </select>
                    <button type="button" class="btn btn-sm btn-outline" style="padding:3px 6px;font-size:0.72rem;border-color:#7c3aed;color:#6d28d9;font-weight:900;" onclick="onQuotationDraftItemChanged(${idx}, 'toggleCustomThk')" title="تعديل التخانة يدوياً بالمليمتر">✏️</button>
                  </div>
                ` : `
                  <div style="display:flex;flex-direction:column;gap:3px;">
                    <div style="display:flex;gap:4px;align-items:center;">
                      <input type="number" step="0.05" min="0.1" class="form-control" style="width:68px;padding:4px 6px;font-weight:900;text-align:center;border-color:#7c3aed;color:#5b21b6;" value="${it.thicknessMm}" placeholder="مم" oninput="onQuotationDraftItemChanged(${idx}, 'customThicknessMm', this.value)" title="اكتب أي تخانة بالمليمتر (مثال: 1.35 أو 2.8)" />
                      <select class="form-control" style="width:62px;padding:4px 4px;font-weight:800;font-size:0.75rem;" onchange="onQuotationDraftItemChanged(${idx}, 'customDirection', this.value)">
                        <option value="qas" ${it.direction !== 'sada' ? 'selected' : ''}>قص</option>
                        <option value="sada" ${it.direction === 'sada' ? 'selected' : ''}>سدا</option>
                      </select>
                      ${sortedThk.length > 0 ? `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;font-size:0.7rem;" onclick="onQuotationDraftItemChanged(${idx}, 'toggleCustomThk')" title="العودة لقائمة التخانات المسجلة">📋</button>` : ''}
                    </div>
                    <small style="color:#7c3aed;font-weight:800;font-size:0.68rem;">تخانة مخصصة (مم)</small>
                  </div>
                `}
              </td>
              <td>
                <select class="form-control" style="min-width:95px;font-weight:800;" onchange="onQuotationDraftItemChanged(${idx}, 'gradeId', this.value)">
                  ${grades.map(g => `<option value="${g.id}" ${it.gradeId === g.id ? 'selected' : ''}>${g.code || g.name}</option>`).join('')}
                </select>
              </td>
              <td>
                <input type="number" min="1" step="1" class="form-control" style="width:92px;font-weight:900;text-align:center;" value="${Number(it.sheetsCount) > 0 ? it.sheetsCount : ''}" placeholder="الكمية" oninput="onQuotationDraftItemChanged(${idx}, 'sheetsCount', this.value)" />
              </td>
              <td>
                <input type="number" min="0" step="0.5" class="form-control" style="width:102px;font-weight:900;text-align:center;border-color:#0284c7;color:#0369a1;" value="${it.unitPrice}" oninput="onQuotationDraftItemChanged(${idx}, 'unitPrice', this.value)" />
                ${includeVat && vatRate > 0 ? `<small id="pq-row-exvat-${idx}" style="display:block;color:#0369a1;font-weight:800;font-size:0.69rem;margin-top:2px;text-align:center;">قبل الضريبة: ${fmtMoney(exVatUnit)}</small>` : ''}
              </td>
              <td id="pq-row-total-${idx}" style="font-weight:900;color:#047857;white-space:nowrap;">${fmtMoney(rowTot)}</td>
              <td>
                ${_pqDraftItems.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;" onclick="removeQuotationDraftItemRow(${idx})">✕</button>` : '—'}
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
  syncQuotationAutoPalletsCount(false);
}

function readQuotationFormPayload() {
  const selVal = (document.getElementById('pq-client-select')?.value || '').trim();
  const clientObj = (selVal && selVal !== '__new__') ? (state?.partners || []).find(p => p && p.id === selVal) : null;
  const quoteNumber = (document.getElementById('pq-number')?.value || '').trim() || getNextPriceQuotationNumber();
  const quoteDate = document.getElementById('pq-date')?.value || todayStr();
  const validDays = Math.max(1, parseInt(document.getElementById('pq-valid-days')?.value || '7', 10) || 7);
  const validUntil = computeQuotationExpiryDate(quoteDate, validDays);
  const clientName = clientObj ? clientObj.name : (selVal === '__new__' ? (document.getElementById('pq-client-name')?.value || '').trim() : '');
  const clientCode = clientObj ? (clientObj.code || '') : '';
  const clientPhone = (document.getElementById('pq-client-phone')?.value || '').trim();
  const discountType = document.getElementById('pq-discount-type')?.value || 'amount';
  const discountValue = Math.max(0, Number(document.getElementById('pq-discount-val')?.value || 0));
  const includeVat = Boolean(document.getElementById('pq-include-vat')?.checked);
  const vatRate = includeVat ? Math.max(0, Number(document.getElementById('pq-vat-rate')?.value || 14)) : 0;
  const includePalletDeposit = Boolean(document.getElementById('pq-include-pallets')?.checked);
  const palletsCount = includePalletDeposit ? Math.max(0, parseInt(document.getElementById('pq-pallets-count')?.value || '0', 10) || 0) : 0;
  const palletUnitPrice = includePalletDeposit ? Math.max(0, Number(document.getElementById('pq-pallet-price')?.value || 500)) : 0;
  const deliveryMode = document.getElementById('pq-delivery-mode')?.value || 'ex_factory';
  const deliveryCost = deliveryMode === 'paid_delivery' ? Math.max(0, Number(document.getElementById('pq-delivery-cost')?.value || 0)) : 0;
  const deliveryPlace = (document.getElementById('pq-delivery-place')?.value || '').trim();
  const termsText = (document.getElementById('pq-terms')?.value || '').trim();
  const showBankAccounts = Boolean(document.getElementById('pq-show-banks')?.checked);
  const bankAccountsText = (document.getElementById('pq-bank-accounts')?.value || '').trim();
  const notes = (document.getElementById('pq-notes')?.value || '').trim();

  const items = (_pqDraftItems || []).map(it => ({
    ...it,
    sheetsCount: Math.max(0, Number(it.sheetsCount || 0)),
    unitPrice: Math.max(0, Number(it.unitPrice || 0)),
    lineTotal: +(Math.max(0, Number(it.sheetsCount || 0)) * Math.max(0, Number(it.unitPrice || 0))).toFixed(2)
  })).filter(it => it.sheetsCount > 0);

  return {
    quoteNumber,
    quoteDate,
    validDays,
    validUntil,
    clientId: clientObj ? clientObj.id : '',
    clientCode,
    clientName,
    clientPhone,
    items,
    discountType,
    discountValue,
    includeVat,
    vatRate,
    includePalletDeposit,
    palletsCount,
    palletUnitPrice,
    deliveryMode,
    deliveryCost,
    deliveryPlace,
    termsText,
    showBankAccounts,
    bankAccountsText,
    notes
  };
}

function recalcQuotationFormPreview() {
  const box = document.getElementById('pq-totals-preview');
  if (!box) return;
  const payload = readQuotationFormPayload();
  const t = computePriceQuotationTotals(payload);
  const words = typeof numberToArabicTafqeet === 'function' ? numberToArabicTafqeet(t.grandTotal) : '';
  box.innerHTML = `
    <div class="calc-preview-item"><span>إجمالي الأفرخ</span><strong>${fmtNum(t.totalSheets, 0)} فرخ</strong></div>
    <div class="calc-preview-item"><span>${t.includeVat ? 'إجمالي القشرة (قبل الضريبة)' : 'إجمالي القشرة'}</span><strong>${fmtMoney(t.subtotal)}</strong></div>
    ${t.discountAmount > 0 ? `<div class="calc-preview-item"><span>${t.includeVat ? 'الخصم (قبل الضريبة)' : 'الخصم'}</span><strong style="color:#dc2626;">− ${fmtMoney(t.discountAmount)}</strong></div>` : ''}
    ${t.includeVat ? `<div class="calc-preview-item"><span>ضريبة القيمة المضافة (${t.vatRate}% — مجمّعة)</span><strong style="color:#0369a1;">+ ${fmtMoney(t.vatAmount)}</strong></div>` : ''}
    ${t.deliveryCost > 0 ? `<div class="calc-preview-item"><span>النولون / التوصيل</span><strong>+ ${fmtMoney(t.deliveryCost)}</strong></div>` : ''}
    ${t.includePalletDeposit && t.palletDepositTotal > 0 ? `<div class="calc-preview-item"><span>تأمين البالتات (${t.palletsCount} بالتة × ${fmtNum(t.palletUnitPrice, 0)})</span><strong style="color:#b45309;">+ ${fmtMoney(t.palletDepositTotal)}</strong></div>` : ''}
    <div class="calc-preview-item" style="border:2px solid #047857;background:rgba(5,150,105,0.08);border-radius:10px;padding:8px 12px;">
      <span style="color:#047857;font-weight:900;">💎 الإجمالي النهائي لعرض السعر${t.includeVat ? ' (شامل الضريبة)' : ''}</span>
      <strong style="color:#047857;font-size:1.18rem;">${fmtMoney(t.grandTotal)}</strong>
    </div>
    ${words ? `<div style="grid-column:1 / -1;font-size:0.8rem;font-weight:800;color:#0369a1;">✍️ فقط: ${words}</div>` : ''}
  `;
}

function submitPriceQuotationForm(e, postAction = 'save') {
  if (e && e.preventDefault) e.preventDefault();
  if (!canManagePriceQuotations(currentUser)) {
    alert('⛔ غير مصرح.');
    return;
  }
  const payload = readQuotationFormPayload();
  if (!payload.clientName) {
    alert('⛔ لا يمكن إتمام العملية — يرجى تحديد اسم العميل أولاً (أو اختيار عميل محتمل وكتابة اسمه)!');
    document.getElementById('pq-client-select')?.focus();
    return;
  }
  if (!payload.items || payload.items.length === 0) {
    alert('⚠️ يرجى إضافة بند واحد على الأقل بكمية أكبر من صفر.');
    return;
  }

  const t = computePriceQuotationTotals(payload);
  const now = getMonotonicIso();
  state.priceQuotations = Array.isArray(state.priceQuotations) ? state.priceQuotations : [];

  let savedObj = null;
  if (_pqEditingId) {
    const existing = state.priceQuotations.find(q => q && q.id === _pqEditingId);
    if (existing) {
      Object.assign(existing, payload, {
        totalSheets: t.totalSheets,
        subtotal: t.subtotal,
        discountAmount: t.discountAmount,
        vatAmount: t.vatAmount,
        palletDepositTotal: t.palletDepositTotal,
        grandTotal: t.grandTotal,
        updatedBy: currentUser?.name || 'الإدارة',
        updatedAt: now
      });
      savedObj = existing;
    }
  }

  if (!savedObj) {
    savedObj = {
      id: uid('pquote'),
      ...payload,
      totalSheets: t.totalSheets,
      subtotal: t.subtotal,
      discountAmount: t.discountAmount,
      vatAmount: t.vatAmount,
      palletDepositTotal: t.palletDepositTotal,
      grandTotal: t.grandTotal,
      status: 'pending',
      convertedOrderId: '',
      convertedOrderNumber: '',
      convertedAt: '',
      convertedBy: '',
      createdBy: currentUser?.name || 'الإدارة',
      createdAt: now,
      updatedAt: now
    };
    state.priceQuotations.unshift(savedObj);
  }

  saveState(`📄 ${_pqEditingId ? 'تعديل' : 'إصدار'} عرض سعر (${savedObj.quoteNumber}) للعميل ${savedObj.clientName} بقيمة ${fmtMoney(savedObj.grandTotal)} (صالح حتى ${savedObj.validUntil})`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم حفظ عرض السعر (${savedObj.quoteNumber}) للعميل ${savedObj.clientName} — الإجمالي: ${fmtMoney(savedObj.grandTotal)}`, 'success');
  }

  _pqEditingId = '';
  _pqActiveSubTab = 'list';

  if (postAction === 'pdf') {
    renderPriceQuotationsWindowDOM();
    printPriceQuotationPdf(savedObj.id);
  } else if (postAction === 'whatsapp_pdf') {
    renderPriceQuotationsWindowDOM();
    sendPriceQuotationViaWhatsApp(savedObj.id, 'pdf');
  } else if (postAction === 'whatsapp_image') {
    renderPriceQuotationsWindowDOM();
    sendPriceQuotationViaWhatsApp(savedObj.id, 'image');
  } else {
    renderPriceQuotationsWindowDOM();
  }
}

function duplicatePriceQuotation(quoteId) {
  const src = (state?.priceQuotations || []).find(q => q && q.id === quoteId);
  if (!src) return;
  _pqEditingId = '';
  _pqDraftItems = (src.items || []).map(it => ({ ...it, id: uid('qitm') }));
  _pqActiveSubTab = 'form';
  renderPriceQuotationsWindowDOM(src.clientId || '');
  setTimeout(() => {
    const termsEl = document.getElementById('pq-terms');
    if (termsEl && src.termsText !== undefined) termsEl.value = src.termsText;
    const daysEl = document.getElementById('pq-valid-days');
    if (daysEl && src.validDays) { daysEl.value = src.validDays; updateQuotationValidityPreview(); }
    const vatEl = document.getElementById('pq-include-vat');
    if (vatEl) { vatEl.checked = Boolean(src.includeVat); const vb = document.getElementById('pq-vat-box'); if (vb) vb.style.display = vatEl.checked ? 'flex' : 'none'; }
    const palEl = document.getElementById('pq-include-pallets');
    if (palEl) {
      palEl.checked = Boolean(src.includePalletDeposit);
      const pb = document.getElementById('pq-pallets-box'); if (pb) pb.style.display = palEl.checked ? 'grid' : 'none';
      const pc = document.getElementById('pq-pallets-count'); if (pc && src.palletsCount) pc.value = src.palletsCount;
      const pp = document.getElementById('pq-pallet-price'); if (pp && src.palletUnitPrice) pp.value = src.palletUnitPrice;
    }
    if (!src.clientId) {
      const sel = document.getElementById('pq-client-select');
      if (sel) sel.value = '__new__';
      onQuotationClientSelectionChanged('__new__');
      const cn = document.getElementById('pq-client-name'); if (cn) cn.value = src.clientName || '';
      const cp = document.getElementById('pq-client-phone'); if (cp) cp.value = src.clientPhone || '';
    }
    recalcQuotationFormPreview();
  }, 40);
}

function markPriceQuotationRejected(quoteId) {
  const q = (state?.priceQuotations || []).find(x => x && x.id === quoteId);
  if (!q) return;
  if (!confirm(`هل تريد تحديد عرض السعر (${q.quoteNumber}) للعميل ${q.clientName} كمرفوض / ملغي؟`)) return;
  q.status = 'rejected';
  q.updatedAt = getMonotonicIso();
  saveState(`❌ تحديد عرض السعر (${q.quoteNumber}) للعميل ${q.clientName} كمرفوض`);
  renderPriceQuotationsWindowDOM();
}

function deletePriceQuotation(quoteId) {
  if (!isFullAdmin(currentUser)) {
    alert('⛔ حذف عروض الأسعار متاح لعبد المنعم ووهدان فقط.');
    return;
  }
  const q = (state?.priceQuotations || []).find(x => x && x.id === quoteId);
  if (!q) return;
  if (!confirm(`🗑️ هل تريد حذف عرض السعر (${q.quoteNumber}) نهائياً؟`)) return;
  state.priceQuotations = (state.priceQuotations || []).filter(x => x && x.id !== quoteId);
  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
  if (!state.deletedIds.includes(quoteId)) state.deletedIds.push(quoteId);
  saveState(`🗑️ حذف عرض السعر (${q.quoteNumber}) للعميل ${q.clientName}`);
  renderPriceQuotationsWindowDOM();
}

// ============================================================================
// OFFICIAL QUOTATION PDF (سعر الفرخ فقط + مدة الصلاحية + الشروط + اللوجو والختم)
// ============================================================================
function printPriceQuotationPdf(quoteId) {
  const q = (state?.priceQuotations || []).find(x => x && x.id === quoteId);
  if (!q) return;
  _lastActiveReportGeneratorFn = () => printPriceQuotationPdf(quoteId);

  const t = computePriceQuotationTotals(q);
  const rawWords = typeof numberToArabicTafqeet === 'function' ? String(numberToArabicTafqeet(t.grandTotal) || '').trim() : '';
  const words = rawWords
    ? (rawWords.includes('فقط') ? rawWords : `فقط ${rawWords} لا غير`)
    : '';
  const stampSrc = typeof getFactoryStampSrc === 'function' ? getFactoryStampSrc() : '';
  const deliveryLabel = q.deliveryMode === 'included'
    ? 'شامل التوصيل لمقر العميل'
    : q.deliveryMode === 'paid_delivery'
      ? `توصيل لمقر العميل (نولون: ${fmtMoney(t.deliveryCost)})`
      : 'تسليم أرض المصنع (بدون نقل)';

  const termsLines = String(q.termsText || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  const bankLinesHtml = String(q.bankAccountsText || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(ln => `<div style="margin-top:2px;">${ln}</div>`)
    .join('');

  const vatDiv = (t.includeVat && t.vatRate > 0) ? (1 + t.vatRate / 100) : 1;
  const itemsRowsHtml = (q.items || []).map((it, idx) => {
    const sh = Number(it.sheetsCount || 0);
    const prIncl = Number(it.unitPrice || 0);
    const prShown = (t.includeVat && t.vatRate > 0) ? +(prIncl / vatDiv).toFixed(2) : prIncl;
    const lineTot = (t.includeVat && t.vatRate > 0) ? +((sh * prIncl) / vatDiv).toFixed(2) : +(sh * prIncl).toFixed(2);
    return `
      <tr>
        <td><strong>${idx + 1}</strong></td>
        <td style="text-align:right;"><strong>${it.itemDescription || 'قشرة حور بلجيكي'}</strong></td>
        <td>${it.widthCm || 125} × ${it.lengthCm || 250} سم</td>
        <td><strong>${it.thicknessMm || 1.5} مم</strong> (${it.direction === 'sada' ? 'سدا' : 'قص'})</td>
        <td><strong>${it.gradeCode || it.gradeName || '—'}</strong></td>
        <td><strong>${fmtNum(sh, 0)}</strong></td>
        <td style="color:#0369a1;font-weight:900;">${fmtMoney(prShown)}</td>
        <td style="color:#047857;font-weight:900;">${fmtMoney(lineTot)}</td>
      </tr>
    `;
  }).join('');

  const bodyHtml = `
    <style>
      .pq-a4-body {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 12px;
      }
      .pq-official-table {
        width: 100% !important;
        border-collapse: collapse !important;
        margin-top: 6px !important;
        margin-bottom: 10px !important;
      }
      .pq-official-table thead th {
        font-size: 14.5px !important;
        font-weight: 900 !important;
        padding: 12px 8px !important;
        background: #e2e8f0 !important;
        color: #0f172a !important;
        border: 1.5px solid #475569 !important;
        text-align: center !important;
        line-height: 1.35 !important;
      }
      .pq-official-table tbody td {
        font-size: 15px !important;
        font-weight: 800 !important;
        padding: 13px 8px !important;
        border: 1.5px solid #64748b !important;
        text-align: center !important;
        line-height: 1.45 !important;
      }
      .pq-official-table tfoot td {
        font-size: 14.5px !important;
        font-weight: 900 !important;
        padding: 11px 9px !important;
        border: 1.5px solid #475569 !important;
        line-height: 1.4 !important;
      }
      .pq-official-table tfoot tr.pq-grand-row td {
        font-size: 17px !important;
        padding: 14px 10px !important;
        background: #dcfce7 !important;
        color: #065f46 !important;
      }
    </style>

    <div class="pq-a4-body" dir="rtl">
      <div>
        <div dir="rtl" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:12px 16px;font-size:13.5px;line-height:1.65;direction:rtl;">
          <div style="text-align:right;">
            <div><strong>السادة / العميل:</strong> <span style="font-size:16px;color:#0f172a;font-weight:900;">${q.clientName}</span></div>
            ${q.clientPhone ? `<div><strong>رقم التليفون:</strong> <span dir="ltr" style="font-weight:900;">${q.clientPhone}</span></div>` : ''}
            <div><strong>مكان التسليم:</strong> ${q.deliveryPlace || 'أرض المصنع'} (${deliveryLabel})</div>
          </div>
          <div style="text-align:left;">
            <div><strong>رقم العرض:</strong> <span style="color:#0369a1;font-size:15px;font-weight:900;">${q.quoteNumber}</span></div>
            <div><strong>تاريخ العرض:</strong> <span style="font-weight:900;">${q.quoteDate || '—'}</span></div>
            <div style="color:#b45309;font-weight:900;"><strong>مدة الصلاحية:</strong> ${q.validDays || 7} أيام (صالح حتى: ${q.validUntil || '—'})</div>
          </div>
        </div>

        <table class="pdf-report-table pq-official-table">
          <thead>
            <tr>
              <th>#</th>
              <th>البيان</th>
              <th>المقاس</th>
              <th>التخانة والاتجاه</th>
              <th>الجودة</th>
              <th>الكمية (فرخ)</th>
              <th>${t.includeVat ? 'سعر الفرخ (قبل الضريبة)' : 'سعر الفرخ (ج.م)'}</th>
              <th>${t.includeVat ? 'الإجمالي (قبل الضريبة)' : 'الإجمالي (ج.م)'}</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRowsHtml}
          </tbody>
          <tfoot>
            <tr style="background:#f1f5f9;font-weight:900;">
              <td colspan="5" style="text-align:center;">${t.includeVat ? `إجمالي قيمة الأصناف قبل الضريبة (${fmtNum(t.totalSheets, 0)} فرخ)` : `إجمالي قيمة الأصناف (${fmtNum(t.totalSheets, 0)} فرخ)`}</td>
              <td>${fmtNum(t.totalSheets, 0)}</td>
              <td>—</td>
              <td>${fmtMoney(t.subtotal)}</td>
            </tr>
            ${t.discountAmount > 0 ? `
              <tr style="font-weight:900;color:#dc2626;">
                <td colspan="7" style="text-align:right;">خصم خاص ${t.discountType === 'percent' ? `(${t.discountValue}%)` : ''}</td>
                <td>− ${fmtMoney(t.discountAmount)}</td>
              </tr>
            ` : ''}
            ${t.includeVat ? `
              <tr style="font-weight:900;color:#0369a1;">
                <td colspan="7" style="text-align:right;">ضريبة القيمة المضافة (${t.vatRate}%)</td>
                <td>+ ${fmtMoney(t.vatAmount)}</td>
              </tr>
            ` : ''}
            ${t.deliveryCost > 0 ? `
              <tr style="font-weight:900;">
                <td colspan="7" style="text-align:right;">تكلفة النقل / النولون</td>
                <td>+ ${fmtMoney(t.deliveryCost)}</td>
              </tr>
            ` : ''}
            ${t.includePalletDeposit && t.palletDepositTotal > 0 ? `
              <tr style="font-weight:900;color:#b45309;">
                <td colspan="7" style="text-align:right;">تأمين البالتات الخشبية (${t.palletsCount} بالتة × ${fmtMoney(t.palletUnitPrice)} — يُرد عند الإرجاع)</td>
                <td>+ ${fmtMoney(t.palletDepositTotal)}</td>
              </tr>
            ` : ''}
            <tr class="pq-grand-row">
              <td colspan="7" style="text-align:center;">الإجمالي النهائي لعرض السعر${t.includeVat ? ' (شامل الضريبة)' : ''}</td>
              <td>${fmtMoney(t.grandTotal)}</td>
            </tr>
          </tfoot>
        </table>

        ${words ? `
          <div dir="rtl" style="margin-top:10px;padding:9px 14px;background:#eff6ff;border:1.5px solid #93c5fd;border-radius:8px;font-weight:900;font-size:13.5px;color:#1e3a8a;text-align:right;direction:rtl;">
            ✍️ الإجمالي بالحروف: ${words}
          </div>
        ` : ''}
      </div>

      <div>
        ${termsLines.length > 0 ? `
          <div dir="rtl" style="margin-top:8px;padding:7px 11px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;text-align:right;direction:rtl;">
            <div style="font-weight:900;color:#0f172a;font-size:10.5px;margin-bottom:4px;border-bottom:1px solid #e2e8f0;padding-bottom:3px;text-align:right;">
              📜 شروط وأحكام عرض السعر:
            </div>
            <div style="display:flex;flex-direction:column;gap:2px;font-size:9.5px;line-height:1.45;font-weight:800;color:#334155;text-align:right;direction:rtl;">
              ${termsLines.map((ln, idx) => `
                <div style="text-align:right;direction:rtl;">
                  <span style="display:inline-block;min-width:16px;font-weight:900;color:#0369a1;">${idx + 1}-</span>
                  <span>${ln}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${q.notes ? `
          <div dir="rtl" style="margin-top:6px;padding:6px 10px;border:1px solid #e2e8f0;border-radius:8px;font-size:10.5px;font-weight:800;text-align:right;direction:rtl;">
            <strong>ملاحظات:</strong> ${q.notes}
          </div>
        ` : ''}

        <div dir="rtl" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-top:14px;direction:rtl;">
          <div style="flex:1;text-align:right;">
            ${q.showBankAccounts && bankLinesHtml ? `
              <div style="padding:10px 14px;border:1.5px solid #0f766e;border-radius:10px;background:#f0fdfa;font-size:12.5px;font-weight:800;color:#115e59;text-align:right;direction:rtl;line-height:1.65;">
                <div style="font-weight:900;margin-bottom:4px;">🏦 حسابات التحويل البنكي للشركة:</div>
                ${bankLinesHtml}
              </div>
            ` : ''}
          </div>
          <div style="text-align:center;min-width:230px;">
            ${stampSrc ? `<img src="${stampSrc}" alt="ختم المصنع" style="max-height:150px;max-width:240px;width:auto;height:auto;object-fit:contain;margin-bottom:6px;" />` : ''}
            <div style="font-weight:900;font-size:13px;color:#0f172a;">إدارة المبيعات — ${state?.factoryInfo?.name || 'مصنع العاصمة'}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  triggerOfficialReportPdf(
    `📄 عرض سعر رسمي — ${q.quoteNumber}`,
    `السادة: ${q.clientName} | تاريخ العرض: ${q.quoteDate} | صالح لمدة ${q.validDays || 7} أيام (حتى ${q.validUntil})`,
    bodyHtml,
    false,
    { hidePrintMeta: true, hideInternalFooter: true, fullA4Page: true }
  );
}

function sendPriceQuotationViaWhatsApp(quoteId, mode = 'pdf') {
  const q = (state?.priceQuotations || []).find(x => x && x.id === quoteId);
  if (!q) return;
  const phone = q.clientPhone || ((state?.partners || []).find(p => p && p.id === q.clientId)?.phone || '');
  if (mode === 'image' && typeof sendReportViaWhatsAppImage === 'function') {
    sendReportViaWhatsAppImage(() => printPriceQuotationPdf(quoteId), phone, q.clientName || '');
  } else if (typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(() => printPriceQuotationPdf(quoteId), phone, q.clientName || '', 'pdf');
  } else {
    printPriceQuotationPdf(quoteId);
  }
}

// ============================================================================
// CONVERT APPROVED QUOTATION -> CLIENT PREP ORDER (WITH FULL ADD/EDIT FREEDOM!)
// ============================================================================
function convertPriceQuotationToPrepOrder(quoteId) {
  if (!canManagePriceQuotations(currentUser)) {
    alert('⛔ تحويل عرض السعر لأمر تجهيز متاح لعبد المنعم ووهدان والمحاسب فقط.');
    return;
  }
  const q = (state?.priceQuotations || []).find(x => x && x.id === quoteId);
  if (!q) return;

  // If the quotation was for a new/prospect client, automatically create & code the client first!
  let targetClientId = q.clientId;
  let clientObj = targetClientId ? (state?.partners || []).find(p => p && p.id === targetClientId) : null;
  if (!clientObj) {
    const existingByName = (state?.partners || []).find(p => p && p.type !== 'supplier' && String(p.name || '').trim() === String(q.clientName || '').trim());
    if (existingByName) {
      clientObj = existingByName;
      targetClientId = existingByName.id;
    } else {
      const nextCode = typeof getNextUniquePartnerCode === 'function'
        ? getNextUniquePartnerCode('CL')
        : `CL-${101 + (state?.partners || []).length}`;
      const now = getMonotonicIso();
      clientObj = {
        id: uid('pt'),
        code: nextCode,
        name: q.clientName || 'عميل جديد',
        type: 'client',
        phone: q.clientPhone || '',
        address: q.deliveryPlace || '',
        openingDebit: 0,
        openingCredit: 0,
        balance: 0,
        openingPalletsDelivered: 0,
        openingPalletsReceived: 0,
        createdAt: now,
        updatedAt: now
      };
      state.partners = Array.isArray(state.partners) ? state.partners : [];
      state.partners.push(clientObj);
      targetClientId = clientObj.id;
      saveState(`👤 تكويد عميل جديد تلقائياً من عرض السعر (${q.quoteNumber}): [${clientObj.code}] ${clientObj.name}`);
    }
    q.clientId = targetClientId;
    q.clientCode = clientObj.code || '';
  }

  openNewClientOrderPrepModal(targetClientId, false);
  _pqPendingConvertId = q.id;

  // Pre-fill all items & terms from the quotation — leaving full freedom to add/edit before saving!
  if (Array.isArray(q.items) && q.items.length > 0) {
    draftOrderItems = q.items.map(it => ({
      id: uid('itm'),
      woodTypeId: it.woodTypeId || state?.catalog?.woodTypes?.[0]?.id || 'wt-general',
      woodTypeName: it.woodTypeName || state?.catalog?.woodTypes?.[0]?.name || 'قشرة خشبية (250×125)',
      itemDescription: it.itemDescription || 'قشرة حور بلجيكي',
      lengthCm: Number(it.lengthCm || 250),
      widthCm: Number(it.widthCm || 125),
      customThkMode: Boolean(it.customThkMode),
      thicknessId: it.thicknessId,
      thicknessMm: Number(it.thicknessMm || 1.5),
      direction: it.direction || 'qas',
      directionLabel: it.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص',
      gradeId: it.gradeId,
      gradeCode: it.gradeCode || 'A',
      gradeName: it.gradeName || '',
      sheetsCount: Number(it.sheetsCount || 0),
      unitPrice: Number(it.unitPrice || 0)
    }));
  }
  draftOrderDiscountType = q.discountType || 'amount';
  draftOrderDiscountValue = Number(q.discountValue || 0);

  const discTypeEl = document.getElementById('ord-discount-type');
  if (discTypeEl) discTypeEl.value = draftOrderDiscountType;
  const discValEl = document.getElementById('ord-discount-val');
  if (discValEl) discValEl.value = draftOrderDiscountValue;
  const delModeEl = document.getElementById('ord-delivery-mode');
  if (delModeEl && q.deliveryMode) delModeEl.value = q.deliveryMode;
  const delCostEl = document.getElementById('ord-delivery-cost');
  if (delCostEl) delCostEl.value = Number(q.deliveryCost || 0);
  const delPlaceEl = document.getElementById('ord-delivery-place');
  if (delPlaceEl && q.deliveryPlace) delPlaceEl.value = q.deliveryPlace;
  const banksEl = document.getElementById('ord-bank-accounts');
  if (banksEl && q.bankAccountsText) banksEl.value = q.bankAccountsText;

  const extraTags = [];
  if (q.includeVat) extraTags.push(`شامل ضريبة ${q.vatRate || 14}%`);
  if (q.includePalletDeposit && q.palletsCount > 0) extraTags.push(`تأمين ${q.palletsCount} بالتة × ${q.palletUnitPrice} ج.م`);
  if (q.notes) extraTags.push(q.notes);
  const notesEl = document.getElementById('ord-notes');
  if (notesEl) {
    notesEl.value = `محوّل من عرض السعر (${q.quoteNumber})${extraTags.length ? ' — ' + extraTags.join(' | ') : ''}`;
  }

  // Inject clear visual banner at top of order modal confirming conversion mode
  const formEl = document.querySelector('#modal-root form');
  if (formEl) {
    const banner = document.createElement('div');
    banner.style.cssText = 'background:rgba(124,58,237,0.1);border:2px solid #7c3aed;border-radius:10px;padding:9px 12px;margin-bottom:12px;font-weight:900;color:#5b21b6;font-size:0.86rem;';
    banner.innerHTML = `🚀 محوّل من عرض السعر <strong>(${q.quoteNumber})</strong> للعميل <strong>${q.clientName}</strong> — تم تعبئة كافة الأصناف والأسعار، ويمكنك الإضافة أو التعديل عليها بحرية قبل حفظ الطلبية!`;
    formEl.insertBefore(banner, formEl.firstChild);
  }

  if (typeof renderDraftOrderItemsTable === 'function') renderDraftOrderItemsTable();
  if (typeof recalcDraftOrderTotals === 'function') recalcDraftOrderTotals();
  if (typeof showToast === 'function') {
    showToast(`🚀 تم نقل بنود عرض السعر (${q.quoteNumber}) لنموذج أمر التجهيز — يمكنك التعديل ثم الحفظ`, 'info');
  }
}

function finalizeConvertedQuotationOnOrderCreated(newOrder) {
  if (!_pqPendingConvertId || !newOrder) return;
  const q = (state?.priceQuotations || []).find(x => x && x.id === _pqPendingConvertId);
  const now = getMonotonicIso();
  if (q) {
    q.status = 'converted';
    q.convertedOrderId = newOrder.id;
    q.convertedOrderNumber = newOrder.orderNumber || '';
    q.convertedAt = now;
    q.convertedBy = currentUser?.name || 'الإدارة';
    q.updatedAt = now;
    newOrder.fromQuotationId = q.id;
    newOrder.fromQuotationNumber = q.quoteNumber || '';
  }
  _pqPendingConvertId = '';
}
