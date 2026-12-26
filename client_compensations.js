/* ============================================================================
   CLIENT COMPENSATION MODULE (v339) — نظام تعويض العملاء (مالي / منتج تام)
   ----------------------------------------------------------------------------
   - Creation Permissions: Partners (وهدان / عبد المنعم) + Accountant (u-4) ONLY!
   - Partner Approval Gate:
       * Created by Partner -> Approved immediately:
           - Financial: deducts immediately from chosen funding source.
           - Finished Product: immediately status='ready_for_dispatch' (visible
             to Admin Manager & Warehouse Keeper as a dispatch voucher).
       * Created by Accountant -> status='pending_partner_approval':
           - ZERO deduction from warehouse or any financial source!
           - COMPLETELY HIDDEN from Admin Manager & Warehouse Keeper until a
             Partner clicks "👑✅ اعتماد التعويض"!
   - Finished Product Compensation:
       * Deducts ONLY from Finished Goods Warehouse (pallets + warehouseMovements)
       * NEVER affects client financial balance (0 EGP) or treasury/bank/custody!
   - Financial Compensation:
       * Deducts ONLY from its selected funding source:
           1) خزينة مدير الحسابات (accounts_treasury)
           2) بنك الشركة (company_bank)
           3) عهدة المدير الإداري (admin_custody)
           4) عهدة الشريك م. عبد المنعم (partner_abdelmonem)
           5) عهدة الشريك م. محمد وهدان (partner_wahdan)
           6) خصم مباشر من مديونية العميل (client_debt_deduction — بدون خروج كاش)
   ============================================================================ */

const CLIENT_COMP_FUNDING_SOURCES = [
  { key: 'accounts_treasury', label: '🏦 خزينة مدير الحسابات (صرف نقدي)', hint: 'يُخصم فوراً من رصيد خزينة مدير الحسابات كمصروف تعويض عميل (ولا يؤثر على مديونية العميل).' },
  { key: 'company_bank', label: '🏛️ بنك الشركة (تحويل بنكي صادر)', hint: 'يُخصم فوراً من رصيد حساب بنك الشركة المختار (ولا يؤثر على مديونية العميل).' },
  { key: 'admin_custody', label: '💼 عهدة المدير الإداري', hint: 'يُخصم فوراً من رصيد عهدة المدير الإداري (ولا يؤثر على مديونية العميل).' },
  { key: 'partner_abdelmonem', label: '👑 عهدة الشريك — م. عبد المنعم', hint: 'يُخصم فوراً من رصيد عهدة الشريك م. عبد المنعم (ولا يؤثر على مديونية العميل).' },
  { key: 'partner_wahdan', label: '👑 عهدة الشريك — م. محمد وهدان', hint: 'يُخصم فوراً من رصيد عهدة الشريك م. محمد وهدان (ولا يؤثر على مديونية العميل).' },
  { key: 'client_debt_deduction', label: '📉 خصم مباشر من مديونية العميل (بدون خروج كاش)', hint: 'يُضاف كإشعار دائن يخفض مديونية العميل مباشرةً دون سحب نقدي من الخزينة أو البنك أو العهد.' }
];

function canCreateClientCompensation(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (user.roleKey === 'accountant' || user.id === 'u-4') return true;
  return false;
}

function canApproveClientCompensation(user = currentUser) {
  return Boolean(user && typeof isFullAdmin === 'function' && isFullAdmin(user));
}

function canDispatchClientCompensationProduct(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof canApproveWarehouseStage === 'function' && canApproveWarehouseStage(user)) return true;
  return false;
}

function getClientCompFundingMeta(sourceKey) {
  return CLIENT_COMP_FUNDING_SOURCES.find(s => s.key === sourceKey) || CLIENT_COMP_FUNDING_SOURCES[0];
}

function getNextClientCompCode() {
  const list = Array.isArray(state?.clientCompensations) ? state.clientCompensations : [];
  let maxNum = 0;
  for (const c of list) {
    const m = String(c?.code || '').match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10) || 0);
  }
  const year = new Date().getFullYear();
  return `CMP-${year}-${String(maxNum + 1).padStart(3, '0')}`;
}

function getAvailableSheetsForCompCell(thkId, gradeId) {
  if (!state || !thkId || !gradeId) return 0;
  const thkObj = typeof resolveCanonicalThicknessObj === 'function'
    ? resolveCanonicalThicknessObj(thkId)
    : (state.catalog?.thicknesses || []).find(t => t && t.id === thkId);
  if (!thkObj) return 0;
  return (state.pallets || [])
    .filter(p => p && p.status === 'in_stock' && typeof matchPalletToThicknessRow === 'function' && matchPalletToThicknessRow(p, thkObj) && typeof matchPalletToGrade === 'function' && matchPalletToGrade(p, gradeId))
    .reduce((sum, p) => sum + Number(p.sheetsCount || 0), 0);
}

function getClientCompStatusBadgeHtml(comp) {
  const st = comp?.status || 'pending_partner_approval';
  if (st === 'pending_partner_approval') {
    return `<span class="badge badge-warning" style="background:#f59e0b;color:#fff;">⏳ بانتظار موافقة أحد الشركاء</span>`;
  }
  if (st === 'ready_for_dispatch') {
    return `<span class="badge" style="background:#dc2626;color:#fff;">📦 معتمد من الشريك — جاهز لإذن الصرف من المخزن</span>`;
  }
  if (st === 'completed') {
    return comp.compensationType === 'product'
      ? `<span class="badge badge-success">✅ تم الصرف من المخزن (0 ج.م على العميل)</span>`
      : `<span class="badge badge-success">✅ تم التنفيذ والخصم من المصدر</span>`;
  }
  if (st === 'rejected') {
    return `<span class="badge badge-danger">❌ مرفوض من الشريك</span>`;
  }
  return `<span class="badge">${st}</span>`;
}

function isFinancialOrTaxCompType(compType) {
  return compType === 'financial' || compType === 'withholding_tax_1pct';
}

function getClientLiveDebtForCompModal(pt) {
  if (!pt) return { veneerNetDebt: 0, totalDebtWithPallets: 0 };
  if (typeof computeClientMetrics === 'function') {
    const m = computeClientMetrics(pt);
    const veneerNetDebt = +Number(m?.veneerNetDebt ?? m?.netDebt ?? 0).toFixed(2);
    const unpaidPalletDeposit = +Number(m?.unpaidPalletDeposit || 0).toFixed(2);
    return { veneerNetDebt, totalDebtWithPallets: +(veneerNetDebt + unpaidPalletDeposit).toFixed(2) };
  }
  const bal = +Number(pt.balance || 0).toFixed(2);
  return { veneerNetDebt: bal, totalDebtWithPallets: bal };
}

function getClientCompSummaryLine(comp) {
  if (!comp) return '';
  if (comp.compensationType === 'product') {
    const dirLabel = comp.direction === 'sada' ? 'سدا' : 'قص';
    const dimText = `${Number(comp.lengthCm || 250)}×${Number(comp.widthCm || 125)} سم`;
    return `📦 منتج تام: ${fmtNum(comp.sheetsCount || 0, 0)} وش — تخانة ${comp.thicknessMm} مم (${dirLabel}) × ${comp.gradeName || comp.gradeCode || ''} — مقاس (${dimText}) [بدون مقابل مالي 0 ج.م]`;
  }
  const fMeta = getClientCompFundingMeta(comp.fundingSource);
  const bankSuffix = comp.fundingSource === 'company_bank' && comp.bankName ? ` (${comp.bankName})` : '';
  const prefix = comp.compensationType === 'withholding_tax_1pct' ? '🧾 ضريبة خصم وإضافة 1%' : '💵 تعويض مالي';
  return `${prefix}: ${fmtMoney(comp.amount || 0)} — المصدر: ${comp.fundingSourceLabel || fMeta.label}${bankSuffix}`;
}

/* ============================================================================
   1. CREATE CLIENT COMPENSATION MODAL (PARTNERS + ACCOUNTANT ONLY)
   ============================================================================ */
function openClientCompensationModal(clientId) {
  if (!canCreateClientCompensation(currentUser)) {
    alert('⛔ إجراء تعويض العميل متاح للشركاء والمحاسب فقط!');
    return;
  }
  const pt = (state.partners || []).find(p => p && p.id === clientId);
  if (!pt) {
    alert('⚠️ لم يتم العثور على العميل المطلوب.');
    return;
  }
  const isPartner = canApproveClientCompensation(currentUser);
  const thicknesses = (state.catalog?.thicknesses || []).filter(Boolean);
  const grades = (state.catalog?.grades || []).filter(Boolean);
  const banks = typeof getCompanyBankAccountsList === 'function' ? getCompanyBankAccountsList() : [];
  const nextCode = getNextClientCompCode();
  const debtInfo = getClientLiveDebtForCompModal(pt);
  const hasDebt = debtInfo.veneerNetDebt > 0.01;

  const thkOpts = thicknesses.map(t => {
    const dirLabel = t.direction === 'sada' ? 'سدا' : 'قص';
    return `<option value="${t.id}" data-mm="${t.mm}" data-dir="${t.direction || 'qas'}">${t.mm} مم (${dirLabel}) ${t.label ? '— ' + t.label : ''}</option>`;
  }).join('');

  const gradeOpts = grades.map(g =>
    `<option value="${g.id}" data-code="${g.code || ''}" data-name="${g.name || g.code || ''}">${g.code || ''} ${g.name && g.name !== g.code ? '— ' + g.name : ''}</option>`
  ).join('');

  const fundingOpts = hasDebt
    ? [
        `<option value="client_debt_deduction" selected>📉 خصم مباشر من مديونية العميل (تلقائي — بدون خروج كاش)</option>`,
        ...CLIENT_COMP_FUNDING_SOURCES.filter(s => s.key !== 'client_debt_deduction').map(s => `<option value="${s.key}">${s.label}</option>`)
      ].join('')
    : [
        `<option value="" selected>-- العميل ليس عليه مديونية: اختر الحساب الذي سيُخصم منه المبلغ --</option>`,
        ...CLIENT_COMP_FUNDING_SOURCES.filter(s => s.key !== 'client_debt_deduction').map(s => `<option value="${s.key}">${s.label}</option>`),
        `<option value="client_debt_deduction">💳 إضافة كرصيد دائن للعميل للطلبيات القادمة (بدون خروج كاش)</option>`
      ].join('');

  const bankOpts = banks.length > 0
    ? banks.map(b => `<option value="${b.id}">🏛️ ${b.bankName}${b.accountNumber ? ' — ' + b.accountNumber : ''} (${b.currency || 'EGP'})</option>`).join('')
    : `<option value="__default_bank__">🏛️ الحساب البنكي الرئيسي للشركة</option>`;

  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `
    <div class="modal-overlay" onclick="if(event.target===this) closeModal()">
      <div class="modal-box" style="max-width:780px;">
        <div class="modal-header" style="background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;border-radius:12px 12px 0 0;padding:14px 18px;">
          <div>
            <div class="modal-title" style="color:#fff;">🤝 تعويض أو تسوية حساب عميل: [${pt.code || 'CL'}] ${pt.name}</div>
            <small style="color:#ede9fe;font-weight:700;">رقم السند: ${nextCode} — ${isPartner ? '👑 صلاحية شريك (يُعتمد تلقائياً فور الحفظ + إشعار لجروب المبيعات)' : '📝 صلاحية محاسب (يتطلب موافقة أحد الشركاء قبل التنفيذ أو الظهور للمخزن وجروب المبيعات)'}</small>
          </div>
          <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:none;" onclick="closeModal()">✕</button>
        </div>

        <form onsubmit="submitClientCompensationForm(event, '${pt.id}')" style="padding:16px 18px;">
          <input type="hidden" id="ccomp-client-live-debt" value="${debtInfo.veneerNetDebt}" />

          <!-- Live Client Debt Status Banner -->
          <div style="background:${hasDebt ? '#eff6ff' : '#fefce8'};border:2px solid ${hasDebt ? '#2563eb' : '#d97706'};color:${hasDebt ? '#1e3a8a' : '#854d0e'};border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:0.85rem;font-weight:800;line-height:1.55;">
            ${hasDebt
              ? `💰 <strong>مديونية القشرة الحالية على العميل: ${fmtMoney(debtInfo.veneerNetDebt)}</strong> — عند اختيار «تسوية ضريبة 1%» أو «تعويض مالي» سيتم تلقائياً <strong>خصم المبلغ من مديونية العميل</strong> لتظبيط الحساب (مع إشعار تلقائي لجروب المبيعات).`
              : `✅ <strong>العميل ليس عليه مديونية قشرة حالياً</strong> (${debtInfo.veneerNetDebt < 0 ? 'رصيد دائن لصالحه: ' + fmtMoney(Math.abs(debtInfo.veneerNetDebt)) : 'الرصيد: 0 ج.م'}) — في حالة التسوية أو التعويض المالي سيطلب منك النظام تحديد الحساب اللي هيتخصم منه المبلغ (خزينة / بنك / عهدة) أو ترحيله كرصيد دائن للعميل.`}
          </div>

          ${!isPartner ? `
            <div style="background:#fffbeb;border:2px solid #f59e0b;color:#92400e;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:0.84rem;font-weight:800;">
              ⏳ تنبيه هام: بما أن التسجيل يتم بواسطة المحاسب، سيُحفظ الإجراء بحالة <strong>«بانتظار موافقة أحد الشركاء»</strong> ولن يُخصم أي رصيد ولن يظهر إذن الصرف للمخزن أو جروب المبيعات إلا بعد موافقة أحد الشريكين.
            </div>
          ` : `
            <div style="background:#ecfdf5;border:1.5px solid #10b981;color:#065f46;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:0.84rem;font-weight:800;">
              👑 اعتماد فوري: بصفتك شريكاً، سيتم الاعتماد والتنفيذ تلقائياً فور الحفظ مع إرسال إشعار فوري لجروب واتساب المبيعات.
            </div>
          `}

          <!-- Type Switcher (3 Clear Modes) -->
          <div style="margin-bottom:14px;">
            <label style="font-weight:900;display:block;margin-bottom:6px;">نوع الإجراء:</label>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
              <label id="ccomp-tab-tax1" style="cursor:pointer;display:flex;align-items:center;gap:8px;padding:11px;border-radius:10px;border:2px solid var(--border);background:var(--bg-elevated);font-weight:900;">
                <input type="radio" name="ccomp-type" value="withholding_tax_1pct" ${hasDebt ? 'checked' : ''} onchange="toggleClientCompModalFields()" />
                <div>
                  <div>🧾 تسوية ضريبة 1% (خصم وإضافة)</div>
                  <small style="color:var(--text-muted);font-weight:700;">خصم قيمة الـ 1% من مديونية العميل لفاتورة ضريبية</small>
                </div>
              </label>
              <label id="ccomp-tab-financial" style="cursor:pointer;display:flex;align-items:center;gap:8px;padding:11px;border-radius:10px;border:2px solid var(--border);background:var(--bg-elevated);font-weight:900;">
                <input type="radio" name="ccomp-type" value="financial" onchange="toggleClientCompModalFields()" />
                <div>
                  <div>💵 تعويض بمبلغ مالي</div>
                  <small style="color:var(--text-muted);font-weight:700;">${hasDebt ? 'يُخصم من المديونية تلقائياً أو من مصدر نقدي' : 'يُخصم من الخزينة / البنك / العهدة'}</small>
                </div>
              </label>
              <label id="ccomp-tab-product" style="cursor:pointer;display:flex;align-items:center;gap:8px;padding:11px;border-radius:10px;border:2px solid #7c3aed;background:rgba(124,58,237,0.08);font-weight:900;">
                <input type="radio" name="ccomp-type" value="product" ${!hasDebt ? 'checked' : ''} onchange="toggleClientCompModalFields()" />
                <div>
                  <div>📦 تعويض بمنتج تام (قشرة)</div>
                  <small style="color:var(--text-muted);font-weight:700;">يُخصم من المخزن فقط — 0 ج.م بالحسابات</small>
                </div>
              </label>
            </div>
          </div>

          <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:12px;">
            <div class="form-group">
              <label>التاريخ</label>
              <input id="ccomp-date" type="date" class="form-control" value="${todayStr()}" required />
            </div>
            <div class="form-group">
              <label>السبب / البيان التفصيلي *</label>
              <input id="ccomp-reason" type="text" class="form-control" value="${hasDebt ? 'تسوية خصم ضريبة 1% (خصم وإضافة) فاتورة ضريبية' : ''}" placeholder="مثال: تسوية 1% فاتورة رقم ... أو تعويض فرز/كسر" required />
            </div>
          </div>

          <!-- PRODUCT COMPENSATION FIELDS -->
          <div id="ccomp-product-box" style="background:rgba(124,58,237,0.05);border:1.5px solid rgba(124,58,237,0.3);border-radius:12px;padding:14px;margin-bottom:14px;">
            <div style="font-weight:900;color:#5b21b6;margin-bottom:10px;">📦 بيانات المنتج التام (القشرة) المطلوب صرفه كتعويض:</div>
            <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
              <div class="form-group">
                <label>التخانة والاتجاه *</label>
                <select id="ccomp-thk" class="form-control" onchange="refreshClientCompStockHint()">
                  ${thkOpts || '<option value="">لا توجد تخانات مسجلة</option>'}
                </select>
              </div>
              <div class="form-group">
                <label>درجة الجودة *</label>
                <select id="ccomp-grade" class="form-control" onchange="refreshClientCompStockHint()">
                  ${gradeOpts || '<option value="">لا توجد درجات جودة</option>'}
                </select>
              </div>
              <div class="form-group">
                <label>عدد الأوشاش (القطع) *</label>
                <input id="ccomp-sheets" type="number" min="1" step="1" class="form-control" placeholder="مثال: 50" oninput="refreshClientCompStockHint()" />
              </div>
              <div class="form-group">
                <label>الطول (سم)</label>
                <input id="ccomp-len" type="number" min="30" step="1" class="form-control" value="250" />
              </div>
              <div class="form-group">
                <label>العرض (سم)</label>
                <input id="ccomp-wid" type="number" min="20" step="1" class="form-control" value="125" />
              </div>
            </div>
            <div id="ccomp-stock-hint" style="margin-top:8px;font-size:0.84rem;font-weight:800;padding:8px 12px;border-radius:8px;background:var(--bg-surface);border:1px dashed #7c3aed;">
              جاري فحص الرصيد المتاح بالمخزن...
            </div>
            <div style="margin-top:8px;font-size:0.78rem;color:#065f46;font-weight:800;">
              ✅ سياسة النظام: هذا الإذن يخصم الأوشاش من مخزن المنتج التام فقط عند الصرف الفعلي، وقيمته المالية في كشف حساب العميل = <strong>0 ج.م</strong> (لا يدخل في الحسابات أو المبيعات).
            </div>
          </div>

          <!-- FINANCIAL / 1% TAX SETTLEMENT FIELDS -->
          <div id="ccomp-financial-box" style="display:none;background:rgba(16,185,129,0.06);border:1.5px solid rgba(16,185,129,0.35);border-radius:12px;padding:14px;margin-bottom:14px;">
            <div id="ccomp-financial-box-title" style="font-weight:900;color:#065f46;margin-bottom:10px;">💵 بيانات التسوية / التعويض المالي ومصدر الخصم:</div>

            <!-- Optional 1% Tax Quick Calculator -->
            <div id="ccomp-tax1-calc-wrap" style="display:none;background:#eff6ff;border:1.5px dashed #2563eb;border-radius:10px;padding:10px 12px;margin-bottom:10px;">
              <div style="font-size:0.8rem;font-weight:900;color:#1d4ed8;margin-bottom:6px;">🧮 حاسبة سريعة للـ 1% (اختياري — اكتب قيمة الفاتورة قبل الضريبة ليحسب الـ 1% تلقائياً):</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <input id="ccomp-tax1-base" type="number" min="0" step="0.01" class="form-control" style="max-width:240px;font-weight:800;" placeholder="صافي قيمة الفاتورة الضريبية..." oninput="autoCalcWithholding1Pct()" />
                <span style="font-size:0.8rem;font-weight:800;color:#334155;">× 1% = يُعبّئ خانة المبلغ بالأسفل تلقائياً (أو اكتب المبلغ يدوياً مباشرة)</span>
              </div>
            </div>

            <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
              <div class="form-group">
                <label id="ccomp-amount-lbl">المبلغ (ج.م) *</label>
                <input id="ccomp-amount" type="number" min="0.01" step="0.01" class="form-control" placeholder="مثال: 2500" oninput="toggleClientCompFundingSourceHint()" />
              </div>
              <div class="form-group">
                <label>مصدر خصم / تسوية المبلغ *</label>
                <select id="ccomp-funding-source" class="form-control" onchange="toggleClientCompFundingSourceHint()">
                  ${fundingOpts}
                </select>
              </div>
              <div class="form-group" id="ccomp-bank-wrap" style="display:none;">
                <label>اختر حساب بنك الشركة *</label>
                <select id="ccomp-bank-id" class="form-control">
                  ${bankOpts}
                </select>
              </div>
              <div class="form-group" id="ccomp-ref-wrap">
                <label>رقم الفاتورة الضريبية / المرجع (اختياري)</label>
                <input id="ccomp-ref-no" type="text" class="form-control" placeholder="رقم الفاتورة أو الإيصال" />
              </div>
            </div>
            <div id="ccomp-debt-impact-preview" style="display:none;margin-top:8px;font-size:0.84rem;font-weight:900;padding:8px 12px;border-radius:8px;background:#ecfdf5;border:1.5px solid #059669;color:#065f46;"></div>
            <div id="ccomp-funding-hint" style="margin-top:8px;font-size:0.82rem;font-weight:800;padding:8px 12px;border-radius:8px;background:var(--bg-surface);border:1px dashed #10b981;color:#065f46;"></div>
          </div>

          <div class="form-group" style="margin-bottom:14px;">
            <label>ملاحظات إضافية (اختياري)</label>
            <input id="ccomp-notes" type="text" class="form-control" placeholder="أي تفاصيل إضافية..." />
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
            <button type="submit" class="btn" style="background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;font-weight:900;">
              ${isPartner ? '👑💾 اعتماد وتسجيل التعويض الآن' : '📤 حفظ وإرسال لاعتماد أحد الشركاء'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  toggleClientCompModalFields();
  toggleClientCompFundingSourceHint();
  refreshClientCompStockHint();
}

function autoCalcWithholding1Pct() {
  const baseVal = Math.max(0, Number(document.getElementById('ccomp-tax1-base')?.value || 0));
  const amtEl = document.getElementById('ccomp-amount');
  if (amtEl && baseVal > 0) {
    amtEl.value = +(baseVal * 0.01).toFixed(2);
    toggleClientCompFundingSourceHint();
  }
}

function toggleClientCompModalFields() {
  const checked = document.querySelector('input[name="ccomp-type"]:checked');
  const mode = checked ? checked.value : 'product';
  const isFinLike = isFinancialOrTaxCompType(mode);
  const prodBox = document.getElementById('ccomp-product-box');
  const finBox = document.getElementById('ccomp-financial-box');
  const taxCalcWrap = document.getElementById('ccomp-tax1-calc-wrap');
  const finTitle = document.getElementById('ccomp-financial-box-title');
  const amtLbl = document.getElementById('ccomp-amount-lbl');
  const reasonEl = document.getElementById('ccomp-reason');
  const tabProd = document.getElementById('ccomp-tab-product');
  const tabFin = document.getElementById('ccomp-tab-financial');
  const tabTax = document.getElementById('ccomp-tab-tax1');
  if (prodBox) prodBox.style.display = mode === 'product' ? 'block' : 'none';
  if (finBox) finBox.style.display = isFinLike ? 'block' : 'none';
  if (taxCalcWrap) taxCalcWrap.style.display = mode === 'withholding_tax_1pct' ? 'block' : 'none';
  if (finTitle) {
    finTitle.textContent = mode === 'withholding_tax_1pct'
      ? '🧾 بيانات تسوية ضريبة الخصم والإضافة (1%) وطريقة الخصم:'
      : '💵 بيانات التعويض المالي ومصدر الصرف:';
  }
  if (amtLbl) {
    amtLbl.textContent = mode === 'withholding_tax_1pct' ? 'قيمة ضريبة الـ 1% المخصومة (ج.م) *' : 'مبلغ التعويض (ج.م) *';
  }
  if (reasonEl) {
    const curVal = String(reasonEl.value || '').trim();
    if (mode === 'withholding_tax_1pct' && (!curVal || curVal === 'تعويض عميل')) {
      reasonEl.value = 'تسوية خصم ضريبة 1% (خصم وإضافة) فاتورة ضريبية';
    } else if (mode !== 'withholding_tax_1pct' && curVal === 'تسوية خصم ضريبة 1% (خصم وإضافة) فاتورة ضريبية') {
      reasonEl.value = '';
    }
  }
  if (tabTax) {
    tabTax.style.borderColor = mode === 'withholding_tax_1pct' ? '#2563eb' : 'var(--border)';
    tabTax.style.background = mode === 'withholding_tax_1pct' ? 'rgba(37,99,235,0.08)' : 'var(--bg-elevated)';
  }
  if (tabProd) {
    tabProd.style.borderColor = mode === 'product' ? '#7c3aed' : 'var(--border)';
    tabProd.style.background = mode === 'product' ? 'rgba(124,58,237,0.08)' : 'var(--bg-elevated)';
  }
  if (tabFin) {
    tabFin.style.borderColor = mode === 'financial' ? '#10b981' : 'var(--border)';
    tabFin.style.background = mode === 'financial' ? 'rgba(16,185,129,0.08)' : 'var(--bg-elevated)';
  }
  toggleClientCompFundingSourceHint();
}

function toggleClientCompFundingSourceHint() {
  const srcKey = document.getElementById('ccomp-funding-source')?.value || '';
  const liveDebt = Number(document.getElementById('ccomp-client-live-debt')?.value || 0);
  const amount = Math.max(0, Number(document.getElementById('ccomp-amount')?.value || 0));
  const hintEl = document.getElementById('ccomp-funding-hint');
  const bankWrap = document.getElementById('ccomp-bank-wrap');
  const impactEl = document.getElementById('ccomp-debt-impact-preview');
  if (bankWrap) bankWrap.style.display = srcKey === 'company_bank' ? 'block' : 'none';
  if (!srcKey) {
    if (hintEl) hintEl.textContent = '⚠️ العميل ليس عليه مديونية — يرجى اختيار الحساب الذي سيُصرف منه المبلغ (خزينة / بنك / عهدة) أو اختيار إضافته كرصيد دائن للعميل.';
    if (impactEl) impactEl.style.display = 'none';
    return;
  }
  const meta = getClientCompFundingMeta(srcKey);
  if (hintEl) hintEl.textContent = `ℹ️ ${meta.hint}`;
  if (impactEl) {
    if (srcKey === 'client_debt_deduction' && amount > 0) {
      const afterDebt = +(liveDebt - amount).toFixed(2);
      impactEl.style.display = 'block';
      impactEl.innerHTML =
        `📉 أثر الخصم على حساب العميل: المديونية قبل = <strong>${fmtMoney(liveDebt)}</strong> − الخصم (<strong>${fmtMoney(amount)}</strong>) = ` +
        (afterDebt < 0
          ? `<strong style="color:#0369a1;">رصيد دائن لصالح العميل ${fmtMoney(Math.abs(afterDebt))}</strong>`
          : `<strong style="color:#065f46;">المديونية بعد التسوية ${fmtMoney(afterDebt)}</strong>`);
    } else {
      impactEl.style.display = 'none';
    }
  }
}

function refreshClientCompStockHint() {
  const thkId = document.getElementById('ccomp-thk')?.value || '';
  const gradeId = document.getElementById('ccomp-grade')?.value || '';
  const reqSheets = Math.max(0, Math.round(Number(document.getElementById('ccomp-sheets')?.value || 0)));
  const hintEl = document.getElementById('ccomp-stock-hint');
  if (!hintEl) return;
  const avail = getAvailableSheetsForCompCell(thkId, gradeId);
  if (reqSheets > 0 && reqSheets > avail) {
    hintEl.style.borderColor = '#dc2626';
    hintEl.style.color = '#b91c1c';
    hintEl.innerHTML = `⚠️ الرصيد المتاح حالياً بهذا الصنف: <strong>${fmtNum(avail, 0)} وش</strong> — المطلوب (${fmtNum(reqSheets, 0)} وش) أكبر من الرصيد المتاح (يمكن الصرف بالسالب إذا وافق أمين المخزن عند التنفيذ).`;
  } else {
    hintEl.style.borderColor = '#7c3aed';
    hintEl.style.color = '#1e293b';
    hintEl.innerHTML = `📦 الرصيد المتاح حالياً في مخزن المنتج التام لهذا الصنف: <strong style="color:#059669;">${fmtNum(avail, 0)} وش</strong>${reqSheets > 0 ? ` — سيتبقى بعد الصرف: <strong>${fmtNum(avail - reqSheets, 0)} وش</strong>` : ''}`;
  }
}

/* ============================================================================
   2. SUBMIT CREATION & FINANCIAL EXECUTION ENGINE
   ============================================================================ */
function executeFinancialClientCompensation(comp, actorName = '') {
  if (!comp || !isFinancialOrTaxCompType(comp.compensationType) || comp.fundingExecuted) return false;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const amount = +Math.max(0, Number(comp.amount || 0)).toFixed(2);
  if (amount <= 0) return false;
  const date = comp.date || todayStr();
  const byName = actorName || currentUser?.name || 'النظام';
  const isTax1 = comp.compensationType === 'withholding_tax_1pct';
  const refSuffix = comp.referenceNo ? ` — فاتورة/مرجع: ${comp.referenceNo}` : '';
  const desc = isTax1
    ? `🧾 تسوية ضريبة خصم وإضافة 1% للعميل (${comp.clientName}) [${comp.code}]${refSuffix} — ${comp.reason}${comp.notes ? ' — ' + comp.notes : ''}`
    : `🤝 تعويض مالي للعميل (${comp.clientName}) [${comp.code}]${refSuffix} — ${comp.reason}${comp.notes ? ' — ' + comp.notes : ''}`;
  const src = comp.fundingSource || 'accounts_treasury';

  if (src === 'accounts_treasury') {
    state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
    const txId = uid('attx');
    const vNo = comp.referenceNo || (typeof getNextAccountsTreasuryVoucherNo === 'function' ? getNextAccountsTreasuryVoucherNo() : comp.code);
    state.accountsTreasuryTransactions.push({
      id: txId,
      date,
      direction: 'out',
      analysisKey: 'expenses',
      sourceTag: 'client_compensation',
      voucherNo: vNo,
      amount,
      description: desc,
      isSettled: false,
      settlementId: '',
      linkedClientCompId: comp.id,
      createdBy: byName,
      createdAt: now,
      updatedAt: now
    });
    if (typeof recalculateAccountsTreasurySettlementChain === 'function') {
      recalculateAccountsTreasurySettlementChain();
    }
    comp.linkedLedgerArray = 'accountsTreasuryTransactions';
    comp.linkedLedgerTxId = txId;
  } else if (src === 'company_bank') {
    state.companyBankDirectTransactions = Array.isArray(state.companyBankDirectTransactions) ? state.companyBankDirectTransactions : [];
    const txId = uid('cbdt');
    const bankAccObj = (comp.bankAccountId && comp.bankAccountId !== '__default_bank__' && typeof getCompanyBankAccountById === 'function')
      ? getCompanyBankAccountById(comp.bankAccountId)
      : null;
    const bankName = bankAccObj ? bankAccObj.bankName : (comp.bankName || 'الحساب البنكي للشركة');
    const bankAccountNumber = bankAccObj ? (bankAccObj.accountNumber || '') : (comp.bankAccountNumber || '');
    const currency = bankAccObj ? (bankAccObj.currency || 'EGP') : 'EGP';
    state.companyBankDirectTransactions.unshift({
      id: txId,
      date,
      bankAccountId: bankAccObj ? bankAccObj.id : '',
      bankName,
      bankAccountNumber,
      currency,
      paymentMethod: 'online_transfer_out',
      paymentMethodLabel: '🌐 تحويل بنكي أونلاين صادر (− يخصم فوراً من البنك)',
      direction: 'out',
      affectsBankBalanceImmediately: true,
      visaDueDayOfMonth: null,
      targetType: 'other',
      targetTypeLabel: '🤝 تعويض مالي لعميل',
      targetName: comp.clientName,
      amount,
      referenceNo: comp.referenceNo || comp.code,
      description: desc,
      linkedClientCompId: comp.id,
      createdBy: byName,
      createdAt: now,
      updatedAt: now
    });
    comp.linkedLedgerArray = 'companyBankDirectTransactions';
    comp.linkedLedgerTxId = txId;
  } else if (src === 'admin_custody') {
    state.adminCustodyTransactions = Array.isArray(state.adminCustodyTransactions) ? state.adminCustodyTransactions : [];
    const txId = uid('admcust');
    state.adminCustodyTransactions.unshift({
      id: txId,
      date,
      direction: 'out',
      categoryKey: 'other_admin',
      categoryLabel: '🤝 تعويض مالي لعميل',
      amount,
      notes: desc,
      isSettled: false,
      settlementId: '',
      linkedClientCompId: comp.id,
      createdBy: byName,
      createdAt: now,
      updatedAt: now
    });
    if (typeof recalculateAdminCustodySettlementChain === 'function') {
      recalculateAdminCustodySettlementChain();
    }
    comp.linkedLedgerArray = 'adminCustodyTransactions';
    comp.linkedLedgerTxId = txId;
  } else if (src === 'partner_abdelmonem' || src === 'partner_wahdan') {
    const pKey = src === 'partner_wahdan' ? 'wahdan' : 'abdelmonem';
    const pName = pKey === 'wahdan' ? 'م. محمد وهدان' : 'م. عبدالمنعم';
    state.partnerCustodyTransactions = Array.isArray(state.partnerCustodyTransactions) ? state.partnerCustodyTransactions : [];
    const txId = uid('pcust');
    state.partnerCustodyTransactions.push({
      id: txId,
      date,
      partnerKey: pKey,
      partnerName: pName,
      direction: 'out',
      txType: 'expense_out',
      sourceTag: 'client_compensation',
      voucherNo: comp.referenceNo || comp.code,
      amount,
      description: desc,
      isSettled: false,
      settlementId: '',
      linkedClientCompId: comp.id,
      createdBy: byName,
      createdAt: now,
      updatedAt: now
    });
    if (typeof recalculatePartnerCustodySettlementChain === 'function') {
      recalculatePartnerCustodySettlementChain(pKey);
    }
    comp.linkedLedgerArray = 'partnerCustodyTransactions';
    comp.linkedLedgerTxId = txId;
    comp.linkedPartnerKey = pKey;
  } else if (src === 'client_debt_deduction') {
    state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
    const txId = uid('fin');
    state.financialTransactions.unshift({
      id: txId,
      voucherNo: comp.code,
      date,
      type: 'client_credit',
      typeLabel: isTax1 ? '🧾 تسوية ضريبة خصم وإضافة (1%)' : '🤝 تعويض عميل (خصم من المديونية)',
      sourceTag: isTax1 ? 'withholding_tax_1pct' : 'client_compensation',
      partnerId: comp.clientId,
      partnerName: comp.clientName,
      referenceNo: comp.referenceNo || '',
      description: desc,
      totalAmount: amount,
      paidAmount: amount,
      remainingAmount: 0,
      paymentMethod: isTax1 ? 'ضريبة خصم وإضافة 1% (خصم من المديونية)' : 'تعويض مالي (خصم من المديونية)',
      linkedClientCompId: comp.id,
      createdBy: byName,
      approvedBy: comp.partnerApprovedBy || byName,
      updatedAt: now
    });
    comp.linkedLedgerArray = 'financialTransactions';
    comp.linkedLedgerTxId = txId;
  }

  comp.fundingExecuted = true;
  comp.fundingExecutedAt = now;
  comp.status = 'completed';
  comp.updatedAt = now;
  return true;
}

function submitClientCompensationForm(e, clientId) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canCreateClientCompensation(currentUser)) {
    alert('⛔ إجراء تعويض العميل متاح للشركاء والمحاسب فقط!');
    return;
  }
  const pt = (state.partners || []).find(p => p && p.id === clientId);
  if (!pt) return;

  const checked = document.querySelector('input[name="ccomp-type"]:checked');
  const compType = checked ? checked.value : 'product';
  const date = document.getElementById('ccomp-date')?.value || todayStr();
  const reason = (document.getElementById('ccomp-reason')?.value || '').trim();
  const notes = (document.getElementById('ccomp-notes')?.value || '').trim();

  if (!reason) {
    alert('⚠️ يرجى كتابة سبب التعويض.');
    return;
  }

  const isPartner = canApproveClientCompensation(currentUser);
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const compId = uid('ccomp');
  const code = getNextClientCompCode();

  const rec = {
    id: compId,
    code,
    date,
    clientId: pt.id,
    clientCode: pt.code || 'CL',
    clientName: pt.name,
    compensationType: compType, // 'product' | 'financial'
    reason,
    notes,
    status: isPartner ? (compType === 'product' ? 'ready_for_dispatch' : 'completed') : 'pending_partner_approval',
    createdBy: currentUser?.name || 'النظام',
    createdById: currentUser?.id || '',
    createdByRole: currentUser?.roleKey || '',
    createdAt: now,
    updatedAt: now,
    partnerApprovedBy: isPartner ? (currentUser?.name || 'الشريك') : '',
    partnerApprovedAt: isPartner ? now : '',
    rejectedBy: '',
    rejectedAt: '',
    rejectionNote: '',
    stockDeducted: false,
    fundingExecuted: false
  };

  if (compType === 'product') {
    const thkSel = document.getElementById('ccomp-thk');
    const gradeSel = document.getElementById('ccomp-grade');
    const thkId = thkSel?.value || '';
    const gradeId = gradeSel?.value || '';
    const sheetsCount = Math.max(0, Math.round(Number(document.getElementById('ccomp-sheets')?.value || 0)));
    const lengthCm = Math.max(20, Number(document.getElementById('ccomp-len')?.value || 250));
    const widthCm = Math.max(20, Number(document.getElementById('ccomp-wid')?.value || 125));

    if (!thkId || !gradeId || sheetsCount <= 0) {
      alert('⚠️ يرجى اختيار التخانة والجودة وإدخال عدد أوشاش صحيح أكبر من صفر.');
      return;
    }

    const thkObj = (state.catalog?.thicknesses || []).find(t => t && t.id === thkId) || {};
    const gradeObj = (state.catalog?.grades || []).find(g => g && g.id === gradeId) || {};
    const metrics = typeof calculateVeneerMetrics === 'function'
      ? calculateVeneerMetrics(lengthCm, widthCm, Number(thkObj.mm || 0), sheetsCount)
      : { totalAreaM2: 0, totalVolumeM3: 0 };

    rec.thicknessId = thkId;
    rec.thicknessMm = Number(thkObj.mm || 0);
    rec.direction = thkObj.direction || 'qas';
    rec.gradeId = gradeId;
    rec.gradeCode = gradeObj.code || '';
    rec.gradeName = gradeObj.name || gradeObj.code || '';
    rec.sheetsCount = sheetsCount;
    rec.lengthCm = lengthCm;
    rec.widthCm = widthCm;
    rec.areaM2 = metrics.totalAreaM2 || 0;
    rec.volumeM3 = metrics.totalVolumeM3 || 0;
    rec.amount = 0; // Product compensation NEVER enters financial accounts!
  } else {
    const amount = +Math.max(0, Number(document.getElementById('ccomp-amount')?.value || 0)).toFixed(2);
    const fundingSource = (document.getElementById('ccomp-funding-source')?.value || '').trim();
    const refNo = (document.getElementById('ccomp-ref-no')?.value || '').trim();
    if (amount <= 0) {
      alert('⚠️ يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (!fundingSource) {
      alert('⚠️ العميل ليس عليه مديونية — يرجى تحديد الحساب الذي سيُخصم منه المبلغ (خزينة / بنك / عهدة) أو اختيار ترحيله كرصيد دائن للعميل.');
      document.getElementById('ccomp-funding-source')?.focus();
      return;
    }
    const fMeta = getClientCompFundingMeta(fundingSource);
    rec.amount = amount;
    rec.fundingSource = fundingSource;
    rec.fundingSourceLabel = fMeta.label;
    rec.referenceNo = refNo;

    if (fundingSource === 'company_bank') {
      const bankId = document.getElementById('ccomp-bank-id')?.value || '__default_bank__';
      const bankObj = (bankId !== '__default_bank__' && typeof getCompanyBankAccountById === 'function')
        ? getCompanyBankAccountById(bankId)
        : null;
      rec.bankAccountId = bankObj ? bankObj.id : '__default_bank__';
      rec.bankName = bankObj ? bankObj.bankName : 'الحساب البنكي للشركة';
      rec.bankAccountNumber = bankObj ? (bankObj.accountNumber || '') : '';
    }
  }

  state.clientCompensations = Array.isArray(state.clientCompensations) ? state.clientCompensations : [];
  state.clientCompensations.unshift(rec);

  if (isPartner && isFinancialOrTaxCompType(compType)) {
    executeFinancialClientCompensation(rec, currentUser?.name || 'الشريك');
  }

  closeModal();
  const auditMsg = isPartner
    ? `👑🤝 تسجيل واعتماد تعويض عميل (${rec.code}) للعميل (${pt.name}) — ${getClientCompSummaryLine(rec)}`
    : `📝⏳ تسجيل طلب تعويض عميل (${rec.code}) بواسطة المحاسب للعميل (${pt.name}) — بانتظار موافقة أحد الشركاء`;
  saveState(auditMsg);

  if (typeof showToast === 'function') {
    if (!isPartner) {
      showToast(`⏳ تم حفظ التعويض (${rec.code}) وإرساله لاعتماد أحد الشركاء أولاً`, 'warning');
    } else if (compType === 'product') {
      showToast(`✅ تم اعتماد تعويض المنتج التام (${rec.code}) وظهوره كإذن صرف للمخزن والمدير الإداري`, 'success');
    } else {
      showToast(`✅ تم تنفيذ التعويض المالي (${rec.code}) وخصمه من (${rec.fundingSourceLabel})`, 'success');
    }
  }
}

/* ============================================================================
   3. PARTNER APPROVAL & REJECTION (STRICTLY PARTNERS ONLY)
   ============================================================================ */
function approveClientCompensationByPartner(compId) {
  if (!canApproveClientCompensation(currentUser)) {
    alert('⛔ اعتماد تعويضات العملاء متاح للشركاء فقط (م. عبد المنعم أو م. محمد وهدان)!');
    return;
  }
  const comp = (state.clientCompensations || []).find(c => c && c.id === compId);
  if (!comp) return;
  if (comp.status !== 'pending_partner_approval') {
    alert('ℹ️ هذا التعويض تم البت فيه بالفعل.');
    return;
  }

  const ok = confirm(
    `👑 هل تؤكد اعتماد تعويض العميل (${comp.code}) للعميل: ${comp.clientName}؟\n\n` +
    `${getClientCompSummaryLine(comp)}\n` +
    `السبب: ${comp.reason}\n\n` +
    (comp.compensationType === 'product'
      ? `✅ بمجرد الموافقة سيظهر إذن الصرف فوراً للمدير الإداري وأمين المخزن لخصمه من المخزن فقط (0 ج.م على حساب العميل).`
      : `✅ بمجرد الموافقة سيتم خصم المبلغ فوراً من (${comp.fundingSourceLabel}).`)
  );
  if (!ok) return;

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  comp.partnerApprovedBy = currentUser?.name || 'الشريك';
  comp.partnerApprovedAt = now;
  comp.updatedAt = now;

  if (isFinancialOrTaxCompType(comp.compensationType)) {
    executeFinancialClientCompensation(comp, currentUser?.name || 'الشريك');
  } else {
    comp.status = 'ready_for_dispatch';
  }

  saveState(`👑✅ موافقة الشريك (${currentUser?.name}) على تعويض العميل (${comp.code}) للعميل (${comp.clientName}) — ${getClientCompSummaryLine(comp)}`);
  if (typeof showToast === 'function') {
    showToast(
      comp.compensationType === 'product'
        ? `👑✅ تم الاعتماد! ظهر إذن صرف التعويض (${comp.code}) الآن للمدير الإداري وأمين المخزن`
        : `👑✅ تم الاعتماد وخصم ${fmtMoney(comp.amount)} من (${comp.fundingSourceLabel})`,
      'success'
    );
  }
}

function rejectClientCompensationByPartner(compId) {
  if (!canApproveClientCompensation(currentUser)) {
    alert('⛔ رفض تعويضات العملاء متاح للشركاء فقط!');
    return;
  }
  const comp = (state.clientCompensations || []).find(c => c && c.id === compId);
  if (!comp) return;
  if (comp.status !== 'pending_partner_approval') return;

  const reason = prompt(`❌ اكتب سبب رفض تعويض العميل (${comp.code} — ${comp.clientName}):`, '');
  if (reason === null) return;

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  comp.status = 'rejected';
  comp.rejectedBy = currentUser?.name || 'الشريك';
  comp.rejectedAt = now;
  comp.rejectionNote = String(reason || '').trim() || 'مرفوض من الشريك';
  comp.updatedAt = now;

  saveState(`👑❌ رفض تعويض العميل (${comp.code}) للعميل (${comp.clientName}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`❌ تم رفض التعويض (${comp.code})`, 'warning');
}

/* ============================================================================
   4. WAREHOUSE / ADMIN DISPATCH VOUCHER FOR APPROVED PRODUCT COMPENSATION
   ============================================================================ */
function openClientCompensationDispatchModal(compId) {
  if (!canDispatchClientCompensationProduct(currentUser)) {
    alert('⛔ صرف تعويض المنتج التام من المخزن متاح لأمين المخزن والمدير الإداري والشركاء فقط!');
    return;
  }
  const comp = (state.clientCompensations || []).find(c => c && c.id === compId);
  if (!comp) return;
  if (comp.compensationType !== 'product') return;
  if (comp.status !== 'ready_for_dispatch') {
    alert('⚠️ لا يمكن صرف هذا التعويض إلا بعد موافقة أحد الشركاء عليه أولاً.');
    return;
  }

  const avail = getAvailableSheetsForCompCell(comp.thicknessId, comp.gradeId);
  const nextIssueNo = typeof getNextWarehouseIssueNo === 'function' ? getNextWarehouseIssueNo() : '';
  const dirLabel = comp.direction === 'sada' ? 'سدا' : 'قص';

  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `
    <div class="modal-overlay" onclick="if(event.target===this) closeModal()">
      <div class="modal-box" style="max-width:620px;">
        <div class="modal-header" style="background:linear-gradient(135deg,#b91c1c,#dc2626);color:#fff;border-radius:12px 12px 0 0;padding:14px 18px;">
          <div>
            <div class="modal-title" style="color:#fff;">📦🚚 تنفيذ إذن صرف تعويض عميل (منتج تام — 0 ج.م)</div>
            <small style="color:#fee2e2;font-weight:700;">سند تعويض: ${comp.code} | العميل: ${comp.clientName} | معتمد من: ${comp.partnerApprovedBy || 'الشريك'}</small>
          </div>
          <button type="button" class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;border:none;" onclick="closeModal()">✕</button>
        </div>

        <form onsubmit="submitClientCompensationDispatchForm(event, '${comp.id}')" style="padding:16px 18px;">
          <div style="background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;border-radius:10px;padding:12px;margin-bottom:14px;font-size:0.88rem;">
            <div><strong>الصنف المطلوب صرفه:</strong> تخانة ${comp.thicknessMm} مم (${dirLabel}) × جودة ${comp.gradeName || comp.gradeCode} — مقاس (${comp.lengthCm || 250}×${comp.widthCm || 125} سم)</div>
            <div style="margin-top:4px;"><strong>الكمية المعتمدة:</strong> <span style="font-size:1.05rem;color:#5b21b6;font-weight:900;">${fmtNum(comp.sheetsCount, 0)} وش</span> | <strong>الرصيد المتاح بالمخزن:</strong> <strong style="color:${avail >= comp.sheetsCount ? '#059669' : '#dc2626'};">${fmtNum(avail, 0)} وش</strong></div>
            <div style="margin-top:4px;"><strong>السبب:</strong> ${comp.reason}</div>
            <div style="margin-top:6px;color:#065f46;font-weight:800;">✅ ملاحظة محاسبية: هذا الصرف يخصم الكمية من مخزن المنتج التام فقط ولا يُقيّد أي مبلغ على حساب العميل (0 ج.م).</div>
          </div>

          <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px;">
            <div class="form-group">
              <label>رقم إذن الصرف الدفتري (المخزن)</label>
              <input id="ccomp-disp-vno" type="text" class="form-control" value="${nextIssueNo}" placeholder="رقم الإذن الدفتري" required />
            </div>
            <div class="form-group">
              <label>تاريخ الصرف الفعلي</label>
              <input id="ccomp-disp-date" type="date" class="form-control" value="${todayStr()}" required />
            </div>
            <div class="form-group">
              <label>رقم السيارة / وسيلة التسليم</label>
              <input id="ccomp-disp-car" type="text" class="form-control" placeholder="مثال: رقم اللوحة أو تسليم يدوي" />
            </div>
            <div class="form-group">
              <label>اسم السائق / المستلم</label>
              <input id="ccomp-disp-driver" type="text" class="form-control" placeholder="اسم المستلم" />
            </div>
          </div>

          <div class="form-group" style="margin-bottom:14px;">
            <label>ملاحظات أمين المخزن / المدير الإداري</label>
            <input id="ccomp-disp-notes" type="text" class="form-control" placeholder="اختياري..." />
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn-outline" onclick="closeModal()">إلغاء</button>
            <button type="submit" class="btn btn-danger" style="font-weight:900;">✅ تأكيد الصرف وخصم (${fmtNum(comp.sheetsCount, 0)} وش) من المخزن</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function submitClientCompensationDispatchForm(e, compId) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canDispatchClientCompensationProduct(currentUser)) {
    alert('⛔ غير مصرح لك بتنفيذ إذن صرف المخزن!');
    return;
  }
  const comp = (state.clientCompensations || []).find(c => c && c.id === compId);
  if (!comp || comp.compensationType !== 'product' || comp.status !== 'ready_for_dispatch') return;

  const manualVno = (document.getElementById('ccomp-disp-vno')?.value || '').trim();
  const dispatchDate = document.getElementById('ccomp-disp-date')?.value || todayStr();
  const carPlate = (document.getElementById('ccomp-disp-car')?.value || '').trim() || 'تسليم مباشر';
  const driverName = (document.getElementById('ccomp-disp-driver')?.value || '').trim() || comp.clientName;
  const dispNotes = (document.getElementById('ccomp-disp-notes')?.value || '').trim();

  const avail = getAvailableSheetsForCompCell(comp.thicknessId, comp.gradeId);
  if (avail < comp.sheetsCount) {
    const proceedNeg = confirm(`⚠️ الرصيد المتاح (${fmtNum(avail, 0)} وش) أقل من الكمية المطلوبة (${fmtNum(comp.sheetsCount, 0)} وش).\nهل تريد إتمام الصرف وتسجيل الفرق كعجز بالسالب لحين الإضافة؟`);
    if (!proceedNeg) return;
  }

  const issueVoucherNo = typeof consumeWarehouseIssueNo === 'function' ? consumeWarehouseIssueNo(manualVno) : (manualVno || comp.code);
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const woodId = (state.catalog?.woodTypes?.[0]?.id) || 'wt-general';
  const dirLabel = comp.direction === 'sada' ? 'سدا' : 'قص';

  // 1) Deduct ONLY from Finished Goods Warehouse (unitPrice = 0, allowNegative = true after user confirmation)
  if (typeof deductSheetsFromCellPallets === 'function') {
    deductSheetsFromCellPallets(
      comp.thicknessId,
      comp.gradeId,
      woodId,
      Number(comp.sheetsCount || 0),
      0,
      Number(comp.lengthCm || 250),
      Number(comp.widthCm || 125),
      true,
      `تعويض عميل (${comp.code}) — ${comp.clientName}`
    );
  }

  // 2) Record documentary warehouse exit movement (totalSaleAmount = 0 — ZERO financial effect!)
  const movId = uid('mov');
  state.warehouseMovements = Array.isArray(state.warehouseMovements) ? state.warehouseMovements : [];
  state.warehouseMovements.unshift({
    id: movId,
    voucherNumber: `CMP-ISS-${issueVoucherNo}`,
    issueVoucherNo,
    internalVoucherNo: issueVoucherNo,
    date: dispatchDate,
    warehouseType: 'finished_veneers',
    warehouseLabel: '🤝 إذن صرف تعويض عميل (منتج تام — 0 ج.م)',
    direction: 'out',
    directionLabel: 'صرف تعويض عميل (بدون مقابل مالي)',
    movementCategory: 'client_compensation',
    cellKey: typeof getCellPriceKey === 'function' ? getCellPriceKey(comp.thicknessId, comp.gradeId) : `${comp.thicknessId}__${comp.gradeId}`,
    thicknessId: comp.thicknessId,
    thicknessMm: comp.thicknessMm,
    thkDirection: comp.direction,
    gradeId: comp.gradeId,
    lengthCm: Number(comp.lengthCm || 250),
    widthCm: Number(comp.widthCm || 125),
    sheetsCount: Number(comp.sheetsCount || 0),
    unitSheetPrice: 0,
    totalSaleAmount: 0,
    linkedClientCompId: comp.id,
    itemSummary: `🤝 إذن صرف تعويض عميل (${comp.code} / دفتري #${issueVoucherNo}) للعميل ${comp.clientName} — تخانة ${comp.thicknessMm} مم (${dirLabel}) × ${comp.gradeName || comp.gradeCode} — مقاس (${comp.lengthCm || 250}×${comp.widthCm || 125} سم) — [بدون مقابل مالي 0 ج.م] — السبب: ${comp.reason}`,
    referenceCode: carPlate,
    quantitySummary: `${comp.sheetsCount} وش (${comp.lengthCm || 250}×${comp.widthCm || 125} سم) | ${comp.volumeM3 || 0} م³`,
    performedBy: currentUser?.name || 'أمين المخزن',
    approvedBy: comp.partnerApprovedBy || currentUser?.name || 'الشريك',
    updatedAt: now
  });

  comp.status = 'completed';
  comp.stockDeducted = true;
  comp.linkedMovementId = movId;
  comp.dispatchVoucher = {
    issueVoucherNo,
    dispatchDate,
    carPlate,
    driverName,
    notes: dispNotes,
    dispatchedBy: currentUser?.name || 'أمين المخزن',
    dispatchedAt: now
  };
  comp.updatedAt = now;

  closeModal();
  saveState(`📦✅ تنفيذ إذن صرف تعويض عميل (${comp.code} / إذن مخزن #${issueVoucherNo}) للعميل (${comp.clientName}) — خصم (${comp.sheetsCount} وش) من المخزن فقط (0 ج.م على الحسابات)`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم صرف (${fmtNum(comp.sheetsCount, 0)} وش) تعويضاً للعميل (${comp.clientName}) وخصمها من المخزن فقط`, 'success');
  }
}

/* ============================================================================
   5. PARTNER-ONLY DELETE / ROLLBACK
   ============================================================================ */
function deleteClientCompensationByPartner(compId) {
  if (!canApproveClientCompensation(currentUser)) {
    alert('⛔ حذف تعويضات العملاء متاح للشركاء فقط!');
    return;
  }
  const list = Array.isArray(state.clientCompensations) ? state.clientCompensations : [];
  const idx = list.findIndex(c => c && c.id === compId);
  if (idx === -1) return;
  const comp = list[idx];

  const warnExtra = comp.status === 'completed'
    ? (comp.compensationType === 'financial'
        ? '\n⚠️ سيتم أيضاً حذف القيد المرتبط في مصدر الصرف (الخزينة/البنك/العهدة/المديونية) إذا لم يكن مقفلاً في تسوية.'
        : '\n⚠️ ملاحظة: تم صرف الكمية بالفعل من المخزن — سيتم حذف سجل التعويض وحركة الصرف، وإذا أردت رد الأوشاش للمخزن يُرجى إضافتها يدوياً أو التأكد من الرصيد.')
    : '';
  if (!confirm(`👑🗑️ هل أنت متأكد من حذف تعويض العميل (${comp.code} — ${comp.clientName})؟${warnExtra}`)) return;

  state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];

  if (comp.compensationType === 'financial' && comp.linkedLedgerArray && comp.linkedLedgerTxId && Array.isArray(state[comp.linkedLedgerArray])) {
    const targetTx = state[comp.linkedLedgerArray].find(t => t && t.id === comp.linkedLedgerTxId);
    if (targetTx && (targetTx.isSettled || targetTx.settlementId)) {
      alert('⛔ لا يمكن حذف هذا التعويض تلقائياً لأن الحركة المرتبطة به مقفلة داخل تسوية معتمدة! افتح التسوية أولاً.');
      return;
    }
    state[comp.linkedLedgerArray] = state[comp.linkedLedgerArray].filter(t => t && t.id !== comp.linkedLedgerTxId);
    state.deletedIds.push(comp.linkedLedgerTxId);
    if (comp.linkedLedgerArray === 'accountsTreasuryTransactions' && typeof recalculateAccountsTreasurySettlementChain === 'function') {
      recalculateAccountsTreasurySettlementChain();
    } else if (comp.linkedLedgerArray === 'adminCustodyTransactions' && typeof recalculateAdminCustodySettlementChain === 'function') {
      recalculateAdminCustodySettlementChain();
    } else if (comp.linkedLedgerArray === 'partnerCustodyTransactions' && typeof recalculatePartnerCustodySettlementChain === 'function') {
      recalculatePartnerCustodySettlementChain(comp.linkedPartnerKey || 'abdelmonem');
    }
  } else if (comp.compensationType === 'product' && comp.linkedMovementId && Array.isArray(state.warehouseMovements)) {
    state.warehouseMovements = state.warehouseMovements.filter(m => m && m.id !== comp.linkedMovementId);
    state.deletedIds.push(comp.linkedMovementId);
  }

  state.clientCompensations = list.filter(c => c && c.id !== compId);
  state.deletedIds.push(compId);
  saveState(`👑🗑️ حذف تعويض العميل (${comp.code} — ${comp.clientName}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`🗑️ تم حذف التعويض (${comp.code})`, 'warning');
}

/* ============================================================================
   6. APPROVALS TAB SECTION + CLIENT FULL HISTORY SECTION + PRINT VOUCHER
   ============================================================================ */
function renderClientCompensationsApprovalsSection() {
  const all = (Array.isArray(state?.clientCompensations) ? state.clientCompensations : []).filter(Boolean);
  if (all.length === 0) return '';

  const isPartner = canApproveClientCompensation(currentUser);
  const isAccountant = Boolean(currentUser && (currentUser.roleKey === 'accountant' || currentUser.id === 'u-4'));
  const isWarehouseOrAdmin = typeof canApproveWarehouseStage === 'function' && canApproveWarehouseStage(currentUser);

  // STRICT VISIBILITY RULE:
  // - pending_partner_approval: visible ONLY to Partners & Accountant (NEVER Admin Manager or Warehouse Keeper!)
  // - ready_for_dispatch (product): visible to Warehouse Keeper, Admin Manager, Partners, Accountant!
  const visible = all.filter(c => {
    if (c.status === 'pending_partner_approval') return isPartner || isAccountant;
    if (c.status === 'ready_for_dispatch') return isWarehouseOrAdmin || isPartner || isAccountant;
    if (c.status === 'completed') return c.compensationType === 'product' ? (isWarehouseOrAdmin || isPartner || isAccountant) : (isPartner || isAccountant);
    if (c.status === 'rejected') return isPartner || isAccountant;
    return isPartner;
  });

  if (visible.length === 0) return '';

  const pendingApproval = visible.filter(c => c.status === 'pending_partner_approval');
  const readyDispatch = visible.filter(c => c.status === 'ready_for_dispatch');
  const recentDone = visible.filter(c => c.status === 'completed' || c.status === 'rejected').slice(0, 12);

  return `
    ${pendingApproval.length > 0 && isPartner ? `
      <div class="card flash-approval-banner" style="background:rgba(245,158,11,0.12);border:2px solid #d97706;padding:16px 20px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="font-weight:900;font-size:1.02rem;color:#b45309;">
              👑⏳ بانتظار موافقة أحد الشركاء: يوجد (${pendingApproval.length}) طلب تعويض عميل مسجّل بواسطة المحاسب!
            </div>
            <small style="color:var(--text-main);">
              لن يتم خصم أي رصيد مالي أو إظهار إذن الصرف لأمين المخزن والمدير الإداري إلا بعد اعتمادك.
            </small>
          </div>
          <button type="button" class="btn btn-success flash-approval-btn" onclick="approveClientCompensationByPartner('${pendingApproval[0].id}')">
            👑✅ اعتماد التعويض (${pendingApproval[0].code})
          </button>
        </div>
      </div>
    ` : ''}

    ${readyDispatch.length > 0 && isWarehouseOrAdmin ? `
      <div class="card flash-approval-banner" style="background:rgba(124,58,237,0.10);border:2px solid #7c3aed;padding:16px 20px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="font-weight:900;font-size:1.02rem;color:#5b21b6;">
              📦🤝 إذن صرف تعويض عميل (معتمد من الشريك): يوجد (${readyDispatch.length}) تعويض منتج تام جاهز للصرف من المخزن!
            </div>
            <small style="color:var(--text-main);">
              يُخصم من مخزن المنتج التام فقط ولا يدخل في حسابات العميل المالية (0 ج.م).
            </small>
          </div>
          <button type="button" class="btn btn-danger flash-approval-btn" onclick="openClientCompensationDispatchModal('${readyDispatch[0].id}')">
            📦🚚 صرف تعويض من المخزن الآن (${readyDispatch[0].code})
          </button>
        </div>
      </div>
    ` : ''}

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">🤝 سجل وأذون تعويضات العملاء (${visible.length})</div>
          <small style="color:var(--text-muted);">
            تعويض المنتج التام يُخصم من المخزن فقط (0 ج.م على الحسابات)، والتعويض المالي يُخصم من مصدره بعد اعتماد الشريك.
          </small>
        </div>
      </div>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>السند</th>
              <th>التاريخ</th>
              <th>العميل</th>
              <th>النوع والتفاصيل</th>
              <th>السبب</th>
              <th>سُجّل بواسطة / الاعتماد</th>
              <th>الحالة</th>
              <th>الإجراء</th>
            </tr>
          </thead>
          <tbody>
            ${[...pendingApproval, ...readyDispatch, ...recentDone].map(c => `
              <tr>
                <td><strong>${c.code || '-'}</strong>${c.dispatchVoucher?.issueVoucherNo ? `<br/><small style="color:#64748b;">إذن #${c.dispatchVoucher.issueVoucherNo}</small>` : ''}</td>
                <td style="white-space:nowrap;">${c.date || '-'}</td>
                <td><strong>${c.clientName || '-'}</strong></td>
                <td style="font-size:0.83rem;font-weight:700;">${getClientCompSummaryLine(c)}</td>
                <td style="font-size:0.82rem;">${c.reason || '-'}${c.rejectionNote ? `<br/><span style="color:#dc2626;font-weight:800;">سبب الرفض: ${c.rejectionNote}</span>` : ''}</td>
                <td style="font-size:0.78rem;">
                  بواسطة: <strong>${c.createdBy || '-'}</strong>
                  ${c.partnerApprovedBy ? `<br/><span style="color:#059669;font-weight:800;">👑 اعتمد: ${c.partnerApprovedBy}</span>` : ''}
                  ${c.dispatchVoucher?.dispatchedBy ? `<br/><span style="color:#5b21b6;font-weight:800;">📦 صرف: ${c.dispatchVoucher.dispatchedBy}</span>` : ''}
                </td>
                <td>${getClientCompStatusBadgeHtml(c)}</td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    ${c.status === 'pending_partner_approval' && isPartner ? `
                      <button type="button" class="btn btn-sm btn-success" style="font-weight:800;" onclick="approveClientCompensationByPartner('${c.id}')">👑✅ اعتماد</button>
                      <button type="button" class="btn btn-sm btn-danger" onclick="rejectClientCompensationByPartner('${c.id}')">❌ رفض</button>
                    ` : ''}
                    ${c.status === 'ready_for_dispatch' && isWarehouseOrAdmin ? `
                      <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="openClientCompensationDispatchModal('${c.id}')">📦🚚 صرف من المخزن</button>
                    ` : ''}
                    <button type="button" class="btn btn-sm btn-outline" onclick="printClientCompensationVoucherPdf('${c.id}')">🖨️ سند</button>
                    ${isPartner ? `<button type="button" class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger);" onclick="deleteClientCompensationByPartner('${c.id}')">🗑️</button>` : ''}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderClientCompensationsInClientHistory(clientId) {
  const list = (Array.isArray(state?.clientCompensations) ? state.clientCompensations : [])
    .filter(c => c && c.clientId === clientId);
  const canCreate = canCreateClientCompensation(currentUser);
  const isPartner = canApproveClientCompensation(currentUser);
  const isWarehouseOrAdmin = typeof canApproveWarehouseStage === 'function' && canApproveWarehouseStage(currentUser);

  // Filter out pending_partner_approval for Warehouse/Admin inside client history too!
  const visible = list.filter(c => {
    if (c.status === 'pending_partner_approval') return canCreate;
    return true;
  });

  if (visible.length === 0 && !canCreate) return '';

  return `
    <div style="margin-bottom:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <h4 style="margin:0;color:#6d28d9;">🤝 سجل تعويضات العميل — مالية / منتج تام (${visible.length}):</h4>
        ${canCreate ? `<button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;font-weight:900;" onclick="closeModal(); openClientCompensationModal('${clientId}');">🤝 تسجيل تعويض جديد للعميل</button>` : ''}
      </div>
      ${visible.length === 0 ? `<p style="color:var(--text-muted);font-size:0.86rem;">لا توجد تعويضات مسجلة لهذا العميل حتى الآن.</p>` : `
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>السند</th>
                <th>التاريخ</th>
                <th>التفاصيل (منتج تام / مالي ومصدره)</th>
                <th>السبب</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              ${visible.map(c => `
                <tr>
                  <td><strong>${c.code || '-'}</strong></td>
                  <td style="white-space:nowrap;">${c.date || '-'}</td>
                  <td style="font-size:0.83rem;font-weight:700;">${getClientCompSummaryLine(c)}</td>
                  <td style="font-size:0.82rem;">${c.reason || '-'}</td>
                  <td>${getClientCompStatusBadgeHtml(c)}</td>
                  <td>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;">
                      ${c.status === 'pending_partner_approval' && isPartner ? `
                        <button type="button" class="btn btn-sm btn-success" onclick="closeModal(); approveClientCompensationByPartner('${c.id}');">👑✅ اعتماد</button>
                        <button type="button" class="btn btn-sm btn-danger" onclick="closeModal(); rejectClientCompensationByPartner('${c.id}');">❌ رفض</button>
                      ` : ''}
                      ${c.status === 'ready_for_dispatch' && isWarehouseOrAdmin ? `
                        <button type="button" class="btn btn-sm btn-danger" onclick="closeModal(); openClientCompensationDispatchModal('${c.id}');">📦🚚 صرف من المخزن</button>
                      ` : ''}
                      <button type="button" class="btn btn-sm btn-outline" onclick="printClientCompensationVoucherPdf('${c.id}')">🖨️</button>
                      ${isPartner ? `<button type="button" class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger);" onclick="closeModal(); deleteClientCompensationByPartner('${c.id}');">🗑️</button>` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function appendClientCompensationsToDelayedApprovals(list) {
  if (!Array.isArray(list) || !state || !currentUser) return list;
  const all = Array.isArray(state.clientCompensations) ? state.clientCompensations : [];
  const isPartner = canApproveClientCompensation(currentUser);
  const isWarehouseOrAdmin = typeof canApproveWarehouseStage === 'function' && canApproveWarehouseStage(currentUser);

  // 1) Partners see Accountant-created compensations waiting for Partner Approval
  if (isPartner) {
    for (const c of all) {
      if (!c || c.status !== 'pending_partner_approval') continue;
      list.push({
        id: `del_ccomp_appr_${c.id}`,
        compId: c.id,
        type: 'client_compensation_approval',
        badgeText: '👑🤝 اعتماد تعويض عميل (من المحاسب)',
        badgeColor: '#7c3aed',
        title: `طلب تعويض عميل (${c.code}) — العميل: ${c.clientName}`,
        subtitle: `${getClientCompSummaryLine(c)} | السبب: ${c.reason} | سُجّل بواسطة: ${c.createdBy || 'المحاسب'} — بانتظار موافقة أحد الشركاء`,
        actionLabel: '👑✅ اعتماد التعويض',
        onClickJs: `closeModal(); approveClientCompensationByPartner('${c.id}');`,
        dangerLabel: '❌ رفض',
        dangerJs: `closeModal(); rejectClientCompensationByPartner('${c.id}');`
      });
    }
  }

  // 2) Admin Manager & Warehouse Keeper (and Partners) see ONLY partner-approved Product Compensations ready for warehouse dispatch!
  //    (NEVER pending_partner_approval!)
  if (isWarehouseOrAdmin) {
    for (const c of all) {
      if (!c || c.compensationType !== 'product' || c.status !== 'ready_for_dispatch') continue;
      list.push({
        id: `del_ccomp_disp_${c.id}`,
        compId: c.id,
        type: 'client_compensation_dispatch',
        badgeText: '📦🤝 إذن صرف تعويض عميل (معتمد)',
        badgeColor: '#dc2626',
        title: `إذن صرف تعويض عميل (${c.code}) — العميل: ${c.clientName}`,
        subtitle: `${getClientCompSummaryLine(c)} | معتمد من الشريك (${c.partnerApprovedBy || 'الإدارة'}) — يُخصم من المخزن فقط (0 ج.م)`,
        actionLabel: '📦🚚 فتح إذن صرف المخزن',
        onClickJs: `closeModal(); openClientCompensationDispatchModal('${c.id}');`
      });
    }
  }

  return list;
}

function printClientCompensationVoucherPdf(compId) {
  const comp = (state.clientCompensations || []).find(c => c && c.id === compId);
  if (!comp) return;
  const dirLabel = comp.direction === 'sada' ? 'سدا' : 'قص';
  const html = `
    <div style="font-family:Tahoma,Arial,sans-serif;direction:rtl;padding:24px;color:#0f172a;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #5b21b6;padding-bottom:12px;margin-bottom:18px;">
        <div>
          <h2 style="margin:0;color:#5b21b6;">${state.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة'}</h2>
          <div style="font-size:13px;color:#475569;margin-top:4px;">سند ${comp.compensationType === 'product' ? 'إذن صرف تعويض عميل (منتج تام — 0 ج.م)' : 'تعويض مالي لعميل'}</div>
        </div>
        <div style="text-align:left;font-size:13px;">
          <div><strong>رقم السند:</strong> ${comp.code}</div>
          <div><strong>التاريخ:</strong> ${comp.date}</div>
          ${comp.dispatchVoucher?.issueVoucherNo ? `<div><strong>إذن مخزن #:</strong> ${comp.dispatchVoucher.issueVoucherNo}</div>` : ''}
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
        <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;width:28%;text-align:right;">اسم العميل</th><td style="border:1px solid #cbd5e1;padding:8px;"><strong>[${comp.clientCode || 'CL'}] ${comp.clientName}</strong></td></tr>
        <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">نوع التعويض</th><td style="border:1px solid #cbd5e1;padding:8px;">${comp.compensationType === 'product' ? '📦 منتج تام (قشرة خشبية — يُخصم من المخزن فقط ولا يدخل في الحسابات)' : '💵 تعويض مالي'}</td></tr>
        ${comp.compensationType === 'product' ? `
          <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">تفاصيل الصنف والكمية</th><td style="border:1px solid #cbd5e1;padding:8px;"><strong>${fmtNum(comp.sheetsCount, 0)} وش</strong> — تخانة ${comp.thicknessMm} مم (${dirLabel}) × جودة ${comp.gradeName || comp.gradeCode} — مقاس (${comp.lengthCm || 250}×${comp.widthCm || 125} سم)</td></tr>
          <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">الأثر المالي على العميل</th><td style="border:1px solid #cbd5e1;padding:8px;color:#059669;font-weight:bold;">0 ج.م (تعويض مخزني بدون مقابل مالي)</td></tr>
        ` : `
          <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">مبلغ التعويض</th><td style="border:1px solid #cbd5e1;padding:8px;font-size:15px;font-weight:bold;color:#059669;">${fmtMoney(comp.amount || 0)}</td></tr>
          <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">مصدر الخصم</th><td style="border:1px solid #cbd5e1;padding:8px;">${comp.fundingSourceLabel || ''}${comp.fundingSource === 'company_bank' && comp.bankName ? ' (' + comp.bankName + ')' : ''}</td></tr>
        `}
        <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">سبب التعويض</th><td style="border:1px solid #cbd5e1;padding:8px;">${comp.reason || '-'}${comp.notes ? ' — ' + comp.notes : ''}</td></tr>
        <tr><th style="border:1px solid #cbd5e1;padding:8px;background:#f8fafc;text-align:right;">سُجّل بواسطة / الاعتماد</th><td style="border:1px solid #cbd5e1;padding:8px;">المُنشئ: ${comp.createdBy || '-'} | اعتماد الشريك: ${comp.partnerApprovedBy || 'بانتظار الاعتماد'}${comp.dispatchVoucher?.dispatchedBy ? ' | أمين المخزن: ' + comp.dispatchVoucher.dispatchedBy : ''}</td></tr>
      </table>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:20px;margin-top:34px;text-align:center;font-size:13px;font-weight:bold;">
        <div>توقيع المحاسب<br/><br/>___________________</div>
        <div>اعتماد الشريك<br/><br/>___________________</div>
        <div>${comp.compensationType === 'product' ? 'توقيع أمين المخزن / المستلم' : 'توقيع المستلم'}<br/><br/>___________________</div>
      </div>
    </div>
  `;
  if (typeof openDedicatedPrintWindow === 'function') {
    openDedicatedPrintWindow(`سند تعويض عميل - ${comp.code}`, html, { hideFooterSignatures: true });
  } else {
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); w.print(); }
  }
}
