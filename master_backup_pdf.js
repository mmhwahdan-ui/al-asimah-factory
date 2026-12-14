// ============================================================================
// MASTER FACTORY BACKUP ARCHIVE PDF & JSON ENGINE (الأرشيف الاحتياطي الشامل — v222)
// Permissions: Partners (عبد المنعم & وهدان) + Accounts Manager (مدير الحسابات) + Accountant (المحاسب) ONLY
// - Every individual sub-report starts cleanly on its OWN fresh A4 page (never chained under a previous report).
// - Zero duplicate reports: pulls once from unified central state across all 8 users.
// - Crisp Tahoma Arabic typography (zero Cairo variable font overlap).
// ============================================================================

const MASTER_BACKUP_SECTIONS = [
  { key: 'cover', title: '1) الغلاف والملخص التنفيذي الشامل للمصنع', icon: '🏛️', desc: 'الأرصدة الكلية للمخازن، البنوك، الخزينة، العهد، الطبالي، العملات، ومديونيات العملاء في صفحة مستقلة' },
  { key: 'banks', title: '2) حسابات البنوك المعتمدة + الحركات البنكية والشيكات + شركات التخليص', icon: '🏦', desc: 'كل تقرير في صفحة مستقلة: أرصدة البنوك بكل العملات، آخر الحركات والشيكات، وكشف شركات التخليص الجمركي' },
  { key: 'treasury', title: '3) خزينة مدير الحسابات (المفتوحة + أرشيف التسويات المقفلة)', icon: '💰', desc: 'صفحة مستقلة للتسوية الجارية المفتوحة + صفحة مستقلة لأرشيف التسويات المقفلة' },
  { key: 'partners_custody', title: '4) عهد الشركاء (عهدة عبد المنعم في صفحة + عهدة وهدان في صفحة)', icon: '👑', desc: 'كل شريك يبدأ من أول صفحة مستقلة بالكامل بدون تداخل بين التقريرين' },
  { key: 'admin_custody', title: '5) مستحقات العمال + عهدة الإداري + قروض العمال + الهوالك الـ 4 أصناف', icon: '💼', desc: 'كل كشف في صفحة مستقلة: مستحقات العمال من أول الشهر، عهدة الإداري، قروض العمال، وتحليل الهوالك' },
  { key: 'pallet_vault', title: '6) خزنة تأمين الطبالي المستقلة وأرصدة العملاء', icon: '🛡️', desc: 'صفحة مستقلة لصافي خزنة تأمين الطبالي وتفصيل رصيد التأمين لكل عميل' },
  { key: 'clients', title: '7) حسابات ومديونيات جميع العملاء والموردين + الشيكات', icon: '👤', desc: 'صفحة مستقلة لكشف العملاء والمديونيات والبالتات + صفحة مستقلة للشيكات تحت التحصيل' },
  { key: 'warehouses', title: '8) المخازن (مصفوفة القشرة + حاويات الجذوع + قطع الغيار)', icon: '🪵', desc: 'كل مخزن في صفحة مستقلة: مصفوفة القشرة التامة، الـ 28 حاوية ورسائل الجذوع، وقطع الغيار' },
  { key: 'orders_quotes', title: '9) الطلبيات الجارية + الطلبيات المنفذة + عروض الأسعار', icon: '📋', desc: 'كل كشف في صفحة مستقلة بالأفرخ والمبالغ الفعلية والمراحل بالعربية' },
  { key: 'breakeven_ledgers', title: '10) نقطة التعادل + خزنة العملات الأجنبية + الأصول + الشركات الشقيقة', icon: '⚖️', desc: 'كل تقرير في صفحة مستقلة: نقطة التعادل، خزنة EUR/USD، الأصول الرأسمالية، والشركات الشقيقة' }
];

function canDownloadMasterBackupArchive(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function getMasterBackupOrderStageLabelAr(stage) {
  const s = String(stage || '').trim();
  const map = {
    pending_executive_approval: 'بانتظار موافقة الشركاء',
    pending_warehouse_prep: 'بانتظار تجهيز المخزن',
    warehouse_prep: 'جاري التجهيز بالمخزن',
    in_progress: 'قيد التنفيذ والتجهيز',
    pending_accountant_release: 'بانتظار اعتماد المحاسب',
    ready_for_car_dispatch: 'جاهز لصرف وتحميل السيارة',
    partially_dispatched: 'منصرف جزئياً للسيارة',
    completed: 'مكتملة ومنصرفة',
    cancelled: 'ملغاة',
    rejected: 'مرفوضة'
  };
  return map[s] || s || '—';
}

function getMasterBackupOrderMetrics(o) {
  if (!o) return { sheets: 0, amount: 0 };
  const items = Array.isArray(o.items) ? o.items : [];
  const itemsSheets = items.reduce((s, it) => s + Number(it?.sheetsCount || 0), 0);
  const itemsGross = items.reduce((s, it) => s + Number(it?.totalItemAmount ?? (Number(it?.sheetsCount || 0) * Number(it?.unitPrice || 0))), 0);
  const sheets = Number(o.totalSheetsCount ?? o.totalSheets ?? itemsSheets) || itemsSheets;
  const rawAmt = o.netTotalAmount ?? o.finalAmount ?? o.totalAmount ?? o.subtotalAmount;
  let amount = Number(rawAmt);
  if (!Number.isFinite(amount) || amount <= 0) {
    const disc = Number(o.discountAmount || 0);
    const deliv = Number(o.deliveryCost || 0);
    amount = Math.max(0, itemsGross - disc + deliv);
  }
  return { sheets: +sheets.toFixed(0), amount: +amount.toFixed(2) };
}

function formatMasterBackupIssuerLabel() {
  if (!currentUser) return 'إدارة المصنع';
  const name = String(currentUser.name || '').trim();
  const role = String(currentUser.roleTitle || '').trim();
  if (!role) return name || 'إدارة المصنع';
  if (!name) return role;
  // Avoid duplicated name like "وهدان (وهدان - كامل الصلاحيات)"
  if (role.startsWith(name) || role.includes(name)) return role;
  return `${name} — ${role}`;
}

function openMasterBackupArchiveModal() {
  if (!canDownloadMasterBackupArchive(currentUser)) {
    alert('⛔ الأرشيف الاحتياطي الشامل (PDF) متاح للشركاء (عبد المنعم ووهدان) ومدير الحسابات والمحاسب فقط.');
    return;
  }
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const nowDate = todayStr();

  modalRoot.innerHTML = `
    <div id="master-backup-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:880px;">
        <div class="card-header" style="border-bottom:2.5px solid #0f766e;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0f766e;font-size:1.12rem;">
              🛡️📥 الأرشيف الاحتياطي الشامل — كتاب بيانات المصنع الكامل (PDF + JSON)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              حفظ نسخة شاملة موحّدة لكل بيانات المصنع من جميع المستخدمين الـ 8 (كل تقرير في صفحة مستقلة من أولها)
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>

        <div style="background:rgba(15,118,110,0.08);border:1.5px solid #0f766e;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:0.84rem;font-weight:800;color:#115e59;">
          ✅ <strong>شامل ومفهرس — كل تقرير في صفحة مستقلة:</strong> كل تقرير فرعي يبدأ دايماً من <strong>بداية صفحة A4 جديدة</strong> بترويسته الكاملة، ويشمل البنوك، التخليص الجمركي، الخزينة، عهدة كل شريك على حدة، مستحقات العمال، عهدة الإداري، الهوالك الـ 4 أصناف، خزنة تأمين الطبالي، العملاء، المخازن، الطلبيات، نقطة التعادل، وخزنة العملات الأجنبية بتاريخ اليوم (${nowDate}).
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <strong style="font-size:0.88rem;color:var(--text-main);">📂 الأقسام المضمّنة في ملف الـ PDF الشامل (الكل محدد افتراضياً):</strong>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="document.querySelectorAll('.mb-sec-chk').forEach(c=>c.checked=true);">☑️ تحديد الكل</button>
            <button type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="document.querySelectorAll('.mb-sec-chk').forEach(c=>c.checked=false);">⬜ إلغاء الكل</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:8px;margin-bottom:14px;">
          ${MASTER_BACKUP_SECTIONS.map(sec => `
            <label style="display:flex;align-items:flex-start;gap:9px;background:var(--bg-card);border:1.5px solid var(--border-color);border-radius:10px;padding:9px 11px;cursor:pointer;margin:0;">
              <input type="checkbox" class="mb-sec-chk" value="${sec.key}" checked style="margin-top:3px;transform:scale(1.22);" />
              <div style="flex:1;min-width:0;">
                <div style="font-weight:900;font-size:0.84rem;color:var(--text-main);">${sec.icon} ${sec.title}</div>
                <small style="color:var(--text-muted);font-weight:700;font-size:0.74rem;display:block;margin-top:2px;">${sec.desc}</small>
              </div>
            </label>
          `).join('')}
        </div>

        <div id="mb-progress-wrap" style="display:none;background:rgba(2,132,199,0.08);border:2px solid #0284c7;border-radius:10px;padding:12px 14px;margin-bottom:12px;">
          <div id="mb-progress-text" style="font-weight:900;color:#0369a1;font-size:0.9rem;margin-bottom:6px;">⏳ جاري تجميع ملف الـ PDF الشامل...</div>
          <div style="width:100%;height:12px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
            <div id="mb-progress-bar" style="width:5%;height:100%;background:linear-gradient(90deg,#0284c7,#059669);transition:width 0.2s ease;"></div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-top:1.5px solid var(--border-color);padding-top:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="downloadMasterBackupJsonSafe()" title="ملف بيانات كامل يتيح استرجاع النظام بالكامل أوتوماتيكياً لو حصل طارئ في السحابة">
              💾 تحميل نسخة استرجاع (JSON)
            </button>
            ${typeof exportInteractiveFactoryExcelWorkbook === 'function' ? `
              <button type="button" class="btn btn-outline" style="border-color:#15803d;color:#166534;background:rgba(21,128,61,0.08);font-weight:900;" onclick="exportInteractiveFactoryExcelWorkbook()" title="توليد ملف إكسيل تفاعلي شامل 16 شيت بالمعادلات الحية والقوائم المنسدلة">
                📊 تصدير إكسيل تفاعلي شامل (.xlsx)
              </button>
            ` : ''}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="mb-btn-preview" class="btn btn-outline" style="font-weight:900;border-color:#0284c7;color:#0369a1;" onclick="previewMasterBackupFullReport()">
              👁️ معاينة / طباعة على الشاشة
            </button>
            <button type="button" id="mb-btn-download-pdf" class="btn btn-success" style="background:linear-gradient(135deg,#047857,#0f766e);border:none;font-weight:900;padding:10px 18px;font-size:0.92rem;" onclick="generateAndDownloadMasterBackupPdf(this)">
              📥 تحميل ملف PDF الشامل على الكمبيوتر الآن
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function getSelectedMasterBackupSectionKeys() {
  const chks = Array.from(document.querySelectorAll('.mb-sec-chk:checked')).map(c => c.value);
  return chks.length > 0 ? chks : MASTER_BACKUP_SECTIONS.map(s => s.key);
}

function downloadMasterBackupJsonSafe() {
  if (!canDownloadMasterBackupArchive(currentUser)) return;
  if (typeof downloadBackupJson === 'function') {
    downloadBackupJson();
  } else {
    const blob = new Blob([JSON.stringify(state || {}, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Al-Asimah_Full_Restore_Backup_${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); URL.revokeObjectURL(a.href); } catch (_) {} }, 1000);
  }
  if (typeof showToast === 'function') {
    showToast('✅ تم تنزيل ملف الاسترجاع الكامل (JSON) بنجاح — احتفظ به في مكان آمن', 'success');
  }
}

// ============================================================================
// STANDALONE REPORT PAGE BUILDER — EACH SUB-REPORT STARTS ON ITS OWN NEW PAGE
// ============================================================================
function buildMasterBackupSectionPages(sectionKey, ctx) {
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const nowStr = `${todayStr()} — ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`;
  const issuer = formatMasterBackupIssuerLabel();
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : '';

  const makePage = (secTitle, secSub, innerHtml) => ({
    title: secTitle,
    html: `
      <div class="pdf-report-wrap" dir="rtl" style="direction:rtl;text-align:right;font-family:'Tahoma',Arial,'Segoe UI',sans-serif;font-variant-ligatures:none;letter-spacing:0;background:#fff;color:#000;border:2px solid #0f172a;border-radius:8px;padding:10px 12px;">
        <style>
          .pdf-report-wrap h3 { margin: 8px 0 4px 0; font-size: 12px; font-weight: 900; color: #0f172a; }
          .pdf-report-table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 6px; }
          .pdf-report-table th, .pdf-report-table td { border: 1px solid #334155; padding: 3.5px 5px; text-align: center; vertical-align: middle; line-height: 1.3; color: #000; font-weight: 700; }
          .pdf-report-table th { background: #e2e8f0; font-weight: 900; color: #000; }
          .pdf-report-table tfoot td { background: #f1f5f9; font-weight: 900; }
        </style>
        <div class="pdf-report-header" style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:8px;">
          <div style="text-align:right;">
            <div style="font-size:15px;font-weight:900;color:#0f172a;">🏭 ${factoryName}</div>
            <div style="font-size:13px;font-weight:900;color:#0369a1;margin-top:2px;">${secTitle}</div>
            ${secSub ? `<div style="font-size:10px;font-weight:700;color:#334155;margin-top:1px;">${secSub}</div>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="text-align:left;font-size:9.5px;font-weight:800;color:#334155;border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;background:#f8fafc;">
              <div>تاريخ النسخة: ${nowStr}</div>
              <div>المُصدِر: ${issuer}</div>
            </div>
            ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="height:44px;width:auto;object-fit:contain;" />` : ''}
          </div>
        </div>
        ${innerHtml}
        <div class="pdf-report-footer" style="display:flex;justify-content:space-between;margin-top:8px;padding-top:5px;border-top:1px dashed #64748b;font-size:9.5px;font-weight:800;">
          <span>🛡️ نسخة أرشيف احتياطي رسمي — ${factoryName}</span>
          <span>${secTitle}</span>
          <span>تاريخ التصدير: ${todayStr()}</span>
        </div>
      </div>
    `
  });

  // --------------------------------------------------------------------------
  // 1) COVER / EXECUTIVE SUMMARY (Standalone Page)
  // --------------------------------------------------------------------------
  if (sectionKey === 'cover') {
    const f = ctx.followup;
    const atM = ctx.acctTreasury;
    const abM = ctx.abCustody;
    const whM = ctx.whCustody;
    const admM = ctx.adminCustody;
    const whStock = ctx.veneerSummary;
    const clSum = ctx.clientsSummary;
    const pdv = ctx.palletVault;
    const fxSummaries = ctx.fxVault?.summaries || [];
    const fxLine = fxSummaries.filter(c => Number(c.liveBalance || 0) !== 0)
      .map(c => `${fmtNum(c.liveBalance, 2)} ${c.code}`).join(' | ') || '0';

    return [makePage(
      '🛡️ الأرشيف الاحتياطي الشامل — الملخص التنفيذي العام للمصنع',
      'ملخص موحّد لآخر أرصدة النظام من كافة المستخدمين الـ 8 بدون أي تكرار',
      `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
          <div style="border:2px solid #0f766e;border-radius:8px;padding:8px;background:#f0fdfa;">
            <div style="font-size:10px;font-weight:800;color:#115e59;">🏦 إجمالي أرصدة البنوك (${(f.bankAccountsSummary || []).length} حساب)</div>
            <div style="font-size:15px;font-weight:900;color:#0f766e;margin-top:2px;">${fmtMoney(ctx.totalBankNetBalanceEgp)}</div>
          </div>
          <div style="border:2px solid #b45309;border-radius:8px;padding:8px;background:#fffbeb;">
            <div style="font-size:10px;font-weight:800;color:#92400e;">💰 صافي عهدة خزينة مدير الحسابات</div>
            <div style="font-size:15px;font-weight:900;color:#b45309;margin-top:2px;">${fmtMoney(atM.closingBalance)}</div>
          </div>
          <div style="border:2px solid #6d28d9;border-radius:8px;padding:8px;background:#f5f3ff;">
            <div style="font-size:10px;font-weight:800;color:#5b21b6;">💼 صافي عهدة المدير الإداري</div>
            <div style="font-size:15px;font-weight:900;color:#6d28d9;margin-top:2px;">${fmtMoney(admM.currentCustodyBalance || 0)}</div>
          </div>
          <div style="border:2px solid #7c3aed;border-radius:8px;padding:8px;background:#faf5ff;">
            <div style="font-size:10px;font-weight:800;color:#5b21b6;">👑 صافي عهدة عبد المنعم</div>
            <div style="font-size:15px;font-weight:900;color:#5b21b6;margin-top:2px;">${fmtMoney(abM.liveBalance)}</div>
          </div>
          <div style="border:2px solid #0284c7;border-radius:8px;padding:8px;background:#f0f9ff;">
            <div style="font-size:10px;font-weight:800;color:#0369a1;">👑 صافي عهدة وهدان</div>
            <div style="font-size:15px;font-weight:900;color:#0369a1;margin-top:2px;">${fmtMoney(whM.liveBalance)}</div>
          </div>
          <div style="border:2px solid #dc2626;border-radius:8px;padding:8px;background:#fef2f2;">
            <div style="font-size:10px;font-weight:800;color:#991b1b;">👤 إجمالي صافي مديونيات العملاء (${clSum.clientCount})</div>
            <div style="font-size:15px;font-weight:900;color:#dc2626;margin-top:2px;">${fmtMoney(clSum.totalNetDebt)}</div>
          </div>
          <div style="border:2px solid #15803d;border-radius:8px;padding:8px;background:#f0fdf4;">
            <div style="font-size:10px;font-weight:800;color:#166534;">🪵 رصيد مخزن القشرة التامة</div>
            <div style="font-size:13px;font-weight:900;color:#15803d;margin-top:2px;">${fmtNum(whStock.totalSheets, 0)} فرخ | ${fmtNum(whStock.totalVolumeM3, 2)} م³</div>
            <div style="font-size:10px;font-weight:800;color:#166534;">القيمة: ${fmtMoney(whStock.totalValue)}</div>
          </div>
          <div style="border:2px solid #3f6212;border-radius:8px;padding:8px;background:#f7fee7;">
            <div style="font-size:10px;font-weight:800;color:#3f6212;">🌲 رصيد الجذوع الخام بالمخزن</div>
            <div style="font-size:13.5px;font-weight:900;color:#3f6212;margin-top:2px;">${fmtNum(ctx.rawLogsM3, 2)} م³ (${ctx.inStockLogItemsCount} جذع متاح)</div>
          </div>
          <div style="border:2px solid #0369a1;border-radius:8px;padding:8px;background:#ecfeff;">
            <div style="font-size:10px;font-weight:800;color:#0e7490;">🛡️ خزنة تأمين الطبالي + 💶 العملات</div>
            <div style="font-size:12px;font-weight:900;color:#0369a1;margin-top:2px;">طبالي: ${fmtMoney(pdv?.liveVaultBalance || 0)}</div>
            <div style="font-size:10px;font-weight:800;color:#0e7490;">عملات: ${fxLine}</div>
          </div>
        </div>

        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>البند العام</th>
              <th>العدد / الكمية</th>
              <th>الرصيد / الإجمالي المالي</th>
            </tr>
          </thead>
          <tbody>
            <tr><td style="text-align:right;">حسابات البنوك المسجلة (بالجنيه المصري)</td><td>${(f.bankAccountsSummary || []).length} بنك</td><td><strong>${fmtMoney(ctx.totalBankNetBalanceEgp)}</strong></td></tr>
            <tr><td style="text-align:right;">تسوية خزينة مدير الحسابات المفتوحة (ومقفول: ${(atM.allSettlements || []).length})</td><td>${(atM.rows || []).length} حركة مفتوحة</td><td><strong>${fmtMoney(atM.closingBalance)}</strong></td></tr>
            <tr><td style="text-align:right;">إجمالي عهد الشركاء (عبد المنعم + وهدان)</td><td>2 شريك</td><td><strong>${fmtMoney(+(Number(abM.liveBalance || 0) + Number(whM.liveBalance || 0)).toFixed(2))}</strong></td></tr>
            <tr><td style="text-align:right;">عهدة المدير الإداري المفتوحة</td><td>${(admM.unsettledTxs || []).length} حركة</td><td><strong>${fmtMoney(admM.currentCustodyBalance || 0)}</strong></td></tr>
            <tr><td style="text-align:right;">خزنة تأمين الطبالي المستقلة</td><td>${pdv?.activeDepositClientsCount || 0} عميل له تأمين</td><td><strong>${fmtMoney(pdv?.liveVaultBalance || 0)}</strong></td></tr>
            <tr><td style="text-align:right;">خزنة العملات الأجنبية (EUR / USD)</td><td>${(ctx.fxVault?.rows || []).length} حركة</td><td><strong>${fxLine}</strong></td></tr>
            <tr><td style="text-align:right;">العملاء المسجلين (إجمالي المديونيات لهم/عليهم)</td><td>${clSum.clientCount} عميل | ${fmtNum(clSum.totalPalletsAtClients, 0)} بالتة</td><td><strong>${fmtMoney(clSum.totalNetDebt)}</strong></td></tr>
            <tr><td style="text-align:right;">مخزن القشرة التامة</td><td>${fmtNum(whStock.totalSheets, 0)} فرخ (${fmtNum(whStock.totalVolumeM3, 3)} م³)</td><td><strong>${fmtMoney(whStock.totalValue)}</strong></td></tr>
            <tr><td style="text-align:right;">مخزن الجذوع الخام بالسيريال</td><td>${(state?.logContainers || []).length} حاوية | ${ctx.inStockLogItemsCount} جذع متاح (${fmtNum(ctx.rawLogsM3, 2)} م³)</td><td><strong>${fmtMoney(ctx.rawLogsTotalValueEgp)}</strong></td></tr>
            <tr><td style="text-align:right;">شيكات تحت التحصيل + قروض العمال المتبقية</td><td>شيكات: ${fmtMoney(clSum.pendingChecksTotal)}</td><td>قروض: <strong>${fmtMoney(f.totalLoansRemaining || 0)}</strong></td></tr>
            <tr><td style="text-align:right;">الطلبيات (جارية / مكتملة) + عروض الأسعار</td><td>${ctx.activeOrdersCount} جارية / ${ctx.completedOrdersCount} مكتملة / ${(state?.priceQuotations || []).length} عرض سعر</td><td>—</td></tr>
          </tbody>
        </table>
      `
    )];
  }

  // --------------------------------------------------------------------------
  // 2) BANKS & BANK MOVEMENTS & CUSTOMS AGENCIES (3 Separate Standalone Pages)
  // --------------------------------------------------------------------------
  if (sectionKey === 'banks') {
    const f = ctx.followup;
    const accounts = f.bankAccountsSummary || [];
    const bankRows = f.bankRows || [];
    const recentBankRows = bankRows.slice(-60);
    const sumOpen = +accounts.filter(a => (a.currency || 'EGP') === 'EGP').reduce((s, a) => s + Number(a.openingBalance || 0), 0).toFixed(2);
    const sumDep = +accounts.filter(a => (a.currency || 'EGP') === 'EGP').reduce((s, a) => s + Number(a.totalDeposits || 0), 0).toFixed(2);
    const sumWdr = +accounts.filter(a => (a.currency || 'EGP') === 'EGP').reduce((s, a) => s + Number(a.totalWithdrawals || 0), 0).toFixed(2);

    const pages = [];

    // Page 2A: Bank Accounts Balances ONLY
    pages.push(makePage(
      `🏦 أرصدة البنوك المعتمدة للشركة (${accounts.length} حساب بنكي)`,
      `إجمالي أرصدة البنوك بالجنيه المصري: ${fmtMoney(ctx.totalBankNetBalanceEgp)} | عدد الحسابات المسجلة: ${accounts.length}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>#</th><th>اسم البنك</th><th>رقم الحساب</th><th>العملة</th><th>الرصيد الافتتاحي</th><th>الإيداعات (+)</th><th>السحوبات والشيكات (−)</th><th>الرصيد الفعلي الحالي</th>
            </tr>
          </thead>
          <tbody>
            ${accounts.map((a, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td style="text-align:right;"><strong>${a.bankName}</strong></td>
                <td dir="ltr"><strong>${a.accountNumber || '—'}</strong></td>
                <td>${a.currency || 'EGP'}</td>
                <td>${fmtNum(a.openingBalance || 0, 2)}</td>
                <td style="color:#047857;">${fmtNum(a.totalDeposits || 0, 2)}</td>
                <td style="color:#dc2626;">${fmtNum(a.totalWithdrawals || 0, 2)}</td>
                <td style="font-weight:900;color:#0f766e;">${fmtNum(a.currentBalance || 0, 2)} ${a.currency || 'EGP'}</td>
              </tr>
            `).join('') || '<tr><td colspan="8">لا توجد حسابات بنكية مسجلة</td></tr>'}
          </tbody>
          ${accounts.length > 0 ? `
            <tfoot>
              <tr style="background:#ccfbf1;font-weight:900;">
                <td colspan="4">الإجمالي (حسابات الجنيه المصري)</td>
                <td>${fmtMoney(sumOpen)}</td>
                <td style="color:#047857;">${fmtMoney(sumDep)}</td>
                <td style="color:#dc2626;">${fmtMoney(sumWdr)}</td>
                <td style="color:#0f766e;font-size:11px;">${fmtMoney(ctx.totalBankNetBalanceEgp)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 2B: Bank Transactions & Checks (Fresh Page — Strictly separated by currency: EGP vs USD/EUR!)
    const fmtBankRowAmt = (amt, cur) => {
      const n = Number(amt || 0);
      if (n <= 0) return '—';
      const c = String(cur || 'EGP').toUpperCase();
      return c === 'EGP' ? fmtMoney(n) : `${fmtNum(n, 2)} ${c}`;
    };
    const depByCur = {};
    const wdrByCur = {};
    for (const r of recentBankRows) {
      const c = String(r.currency || 'EGP').toUpperCase();
      depByCur[c] = +(Number(depByCur[c] || 0) + Number(r.depositAmt || 0)).toFixed(2);
      wdrByCur[c] = +(Number(wdrByCur[c] || 0) + Number(r.withdrawAmt || 0)).toFixed(2);
    }
    const fmtCurTotals = (map) => {
      const parts = Object.entries(map)
        .filter(([, v]) => Number(v) > 0)
        .map(([c, v]) => (c === 'EGP' ? fmtMoney(v) : `${fmtNum(v, 2)} ${c}`));
      return parts.length > 0 ? parts.join(' + ') : fmtMoney(0);
    };
    const totRowsDepStr = fmtCurTotals(depByCur);
    const totRowsWdrStr = fmtCurTotals(wdrByCur);
    pages.push(makePage(
      '📋 كشف الحركات البنكية وأرقام الشيكات',
      `عدد الحركات المعروضة: ${recentBankRows.length} من أصل ${bankRows.length} | إجمالي الإيداعات: ${totRowsDepStr} | إجمالي السحوبات: ${totRowsWdrStr}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr><th>التاريخ</th><th>البنك / الحساب</th><th>رقم الشيك</th><th>المصدر</th><th>البيان</th><th>إيداع (+)</th><th>سحب (−)</th></tr>
          </thead>
          <tbody>
            ${recentBankRows.map(r => `
              <tr>
                <td>${r.date || '—'}</td>
                <td><strong>${r.bankName || '—'}</strong>${r.bankAccountNumber ? `<br/><small>${r.bankAccountNumber}</small>` : ''}${r.currency && r.currency !== 'EGP' ? ` <small style="color:#0369a1;font-weight:900;">[${r.currency}]</small>` : ''}</td>
                <td>${r.checkNumber || '—'}</td>
                <td>${r.source || '—'}</td>
                <td style="text-align:right;">${r.description || '—'}</td>
                <td style="color:#047857;">${fmtBankRowAmt(r.depositAmt, r.currency)}</td>
                <td style="color:#dc2626;">${fmtBankRowAmt(r.withdrawAmt, r.currency)}</td>
              </tr>
            `).join('') || '<tr><td colspan="7">لا توجد حركات بنكية</td></tr>'}
          </tbody>
          ${recentBankRows.length > 0 ? `
            <tfoot>
              <tr style="background:#f1f5f9;font-weight:900;">
                <td colspan="5">الإجمالي المفصول بالعملة (${recentBankRows.length} حركة)</td>
                <td style="color:#047857;">${totRowsDepStr}</td>
                <td style="color:#dc2626;">${totRowsWdrStr}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 2C: Customs Agencies Ledger (Fresh Page if agencies exist)
    const customs = ctx.customsLedger;
    const agsList = customs ? (Array.isArray(customs.agencies) ? customs.agencies : (Array.isArray(customs.agencySummaries) ? customs.agencySummaries : [])) : [];
    if (agsList.length > 0) {
      const ags = agsList;
      const totAgPaid = +ags.reduce((s, a) => s + Number(a.totalPaid || 0), 0).toFixed(2);
      const totAgInv = +ags.reduce((s, a) => s + Number(a.totalInvoices || 0), 0).toFixed(2);
      const totAgNet = +ags.reduce((s, a) => s + Number(a.netBalance || 0), 0).toFixed(2);
      pages.push(makePage(
        '🚢 كشف حساب شركات التخليص الجمركي',
        `عدد الشركات: ${ags.length} | إجمالي المدفوعات والدفعات: ${fmtMoney(totAgPaid)} | إجمالي المستخلصات: ${fmtMoney(totAgInv)}`,
        `
          <table class="pdf-report-table">
            <thead>
              <tr><th>#</th><th>اسم شركة التخليص</th><th>الرصيد الافتتاحي</th><th>إجمالي الدفعات (+)</th><th>إجمالي المستخلصات (−)</th><th>الصافي الحالي</th><th>الحركات</th></tr>
            </thead>
            <tbody>
              ${ags.map((ag, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td style="text-align:right;"><strong>${ag.name}</strong></td>
                  <td>${fmtMoney(ag.openingBalance || 0)}</td>
                  <td style="color:#047857;">${fmtMoney(ag.totalPaid || 0)}</td>
                  <td style="color:#dc2626;">${fmtMoney(ag.totalInvoices || 0)}</td>
                  <td style="font-weight:900;color:${ag.netBalance >= 0 ? '#0369a1' : '#dc2626'};">${fmtMoney(ag.netBalance || 0)}</td>
                  <td>${ag.txCount || 0}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">الإجمالي (${ags.length} شركة)</td>
                <td style="color:#047857;">${fmtMoney(totAgPaid)}</td>
                <td style="color:#dc2626;">${fmtMoney(totAgInv)}</td>
                <td>${fmtMoney(totAgNet)}</td>
                <td>${(customs.rows || []).length}</td>
              </tr>
            </tfoot>
          </table>

          ${(customs.rows || []).length > 0 ? `
            <h3>📋 تفاصيل حركات شركات التخليص (${customs.rows.length} حركة):</h3>
            <table class="pdf-report-table">
              <thead><tr><th>التاريخ</th><th>شركة التخليص</th><th>المصدر</th><th>البيان</th><th>دفعة محولة (+)</th><th>مستخلص (−)</th></tr></thead>
              <tbody>
                ${customs.rows.map(r => `
                  <tr>
                    <td>${r.date || '—'}</td>
                    <td style="text-align:right;"><strong>${r.customsAgencyName || '—'}</strong></td>
                    <td>${r.sourceLabel || '—'}</td>
                    <td style="text-align:right;">${r.description || '—'}</td>
                    <td style="color:#047857;">${r.paidAdvanceAmt > 0 ? fmtMoney(r.paidAdvanceAmt) : '—'}</td>
                    <td style="color:#dc2626;">${r.invoiceDueAmt > 0 ? fmtMoney(r.invoiceDueAmt) : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : ''}
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 3) ACCOUNTS MANAGER TREASURY (Open Settlement Page + Closed Archive Page)
  // --------------------------------------------------------------------------
  if (sectionKey === 'treasury') {
    const m = ctx.acctTreasury;
    const pages = [];

    // Page 3A: Current Open Settlement
    pages.push(makePage(
      '💰 تسوية خزينة مدير الحسابات الجارية (المفتوحة)',
      `المرحل السابق: ${fmtMoney(m.openingBalance)} | الوارد: ${fmtMoney(m.totalIn)} | المنصرف: ${fmtMoney(m.totalOut)} | الصافي المرحل الآن: ${fmtMoney(m.closingBalance)}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr><th>#</th><th>التاريخ</th><th>البند / التصنيف</th><th>البيان</th><th>وارد (+)</th><th>منصرف (−)</th><th>الرصيد</th><th>المستند</th></tr>
          </thead>
          <tbody>
            <tr style="background:#f1f5f9;font-weight:900;">
              <td colspan="6">🏁 الرصيد المرحّل من آخر تسوية مقفلة</td>
              <td>${fmtMoney(m.openingBalance)}</td>
              <td>—</td>
            </tr>
            ${(m.rows || []).map(r => `
              <tr>
                <td>${r.rowIndex}</td>
                <td>${r.date || '—'}</td>
                <td>${r.categoryLabel || r.categoryKey || '—'}</td>
                <td style="text-align:right;">${r.description || '—'}</td>
                <td style="color:#047857;">${r.inAmt > 0 ? fmtMoney(r.inAmt) : ''}</td>
                <td style="color:#dc2626;">${r.outAmt > 0 ? fmtMoney(r.outAmt) : ''}</td>
                <td><strong>${fmtMoney(r.runningBalance)}</strong></td>
                <td>${r.voucherNo || 'بدون'}</td>
              </tr>
            `).join('') || '<tr><td colspan="8">لا توجد حركات مفتوحة حالياً</td></tr>'}
          </tbody>
          <tfoot>
            <tr style="background:#fef3c7;font-weight:900;">
              <td colspan="4">الإجمالي (${(m.rows || []).length} حركة مفتوحة)</td>
              <td>${fmtMoney(m.totalIn)}</td>
              <td>${fmtMoney(m.totalOut)}</td>
              <td>${fmtMoney(m.closingBalance)}</td>
              <td>المرحل</td>
            </tr>
          </tfoot>
        </table>
      `
    ));

    // Page 3B: Closed Settlements Archive (Separate Fresh Page — Fixes AT-SET-003 totalReceipts/totalDisbursements!)
    const closedList = m.allSettlements || [];
    if (closedList.length > 0) {
      const normalized = closedList.map(st => {
        const sIn = Number(st.totalIn ?? st.totalReceipts ?? 0);
        const sOut = Number(st.totalOut ?? st.totalDisbursements ?? 0);
        return { ...st, _in: sIn, _out: sOut };
      });
      const totArchIn = +normalized.reduce((s, x) => s + x._in, 0).toFixed(2);
      const totArchOut = +normalized.reduce((s, x) => s + x._out, 0).toFixed(2);
      pages.push(makePage(
        '📚 أرشيف تسويات خزينة مدير الحسابات المقفلة',
        `عدد التسويات المقفلة: ${normalized.length} | إجمالي الوارد: ${fmtMoney(totArchIn)} | إجمالي المنصرف: ${fmtMoney(totArchOut)}`,
        `
          <table class="pdf-report-table">
            <thead><tr><th>الكود</th><th>العنوان والفترة</th><th>الافتتاحي</th><th>الوارد (+)</th><th>المنصرف (−)</th><th>المرحل</th><th>الحالة</th></tr></thead>
            <tbody>
              ${normalized.map(st => `
                <tr>
                  <td><strong>${st.code}</strong></td>
                  <td style="text-align:right;">${st.title} (${st.fromDate || '—'} ⬅ ${st.toDate || '—'})</td>
                  <td>${fmtMoney(st.openingBalance)}</td>
                  <td style="color:#047857;">${fmtMoney(st._in)}</td>
                  <td style="color:#dc2626;">${fmtMoney(st._out)}</td>
                  <td><strong>${fmtMoney(st.closingBalance)}</strong></td>
                  <td>${st.isPartnerApproved ? `معتمدة (${st.approvedBy || 'الشركاء'})` : 'بانتظار الاعتماد'}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr style="background:#fef3c7;font-weight:900;">
                <td colspan="3">الإجمالي (${normalized.length} تسوية مقفلة)</td>
                <td style="color:#047857;">${fmtMoney(totArchIn)}</td>
                <td style="color:#dc2626;">${fmtMoney(totArchOut)}</td>
                <td>${fmtMoney(normalized[normalized.length - 1]?.closingBalance || 0)}</td>
                <td>آخر مرحل</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 4) PARTNERS CUSTODY (Eng. Abdelmonem Page + Eng. Wahdan Page — SEPARATE!)
  // --------------------------------------------------------------------------
  if (sectionKey === 'partners_custody') {
    const buildPartnerPage = (label, m) => makePage(
      `👑 كشف وتسوية عهدة م. ${label}`,
      `الافتتاحي: ${fmtMoney(m.initialOpeningBalance)} | المرحل لبداية الفترة: ${fmtMoney(m.openingBalance)} | الصافي الحالي: ${fmtMoney(m.liveBalance)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>#</th><th>التاريخ</th><th>النوع</th><th>البيان</th><th>وارد (+)</th><th>تسوية (−)</th><th>الرصيد</th><th>المستند</th></tr></thead>
          <tbody>
            <tr style="background:#f5f3ff;font-weight:900;">
              <td colspan="6">🏁 العهدة الافتتاحية / المرحّل السابق</td>
              <td>${fmtMoney(m.openingBalance)}</td>
              <td>—</td>
            </tr>
            ${(m.rows || []).map(r => `
              <tr>
                <td>${r.rowIndex}</td>
                <td>${r.date || '—'}</td>
                <td>${r.txTypeLabel || '—'}</td>
                <td style="text-align:right;">${r.description || '—'}</td>
                <td style="color:#0284c7;">${r.inAmt > 0 ? fmtMoney(r.inAmt) : ''}</td>
                <td style="color:#15803d;">${r.outAmt > 0 ? fmtMoney(r.outAmt) : ''}</td>
                <td><strong>${fmtMoney(r.runningBalance)}</strong></td>
                <td>${r.voucherNo || 'بدون'}</td>
              </tr>
            `).join('') || '<tr><td colspan="8">لا توجد حركات مفتوحة</td></tr>'}
          </tbody>
          <tfoot>
            <tr style="background:#ede9fe;font-weight:900;">
              <td colspan="4">الإجمالي (${(m.rows || []).length} حركة)</td>
              <td>${fmtMoney(m.totalIn)}</td>
              <td>${fmtMoney(m.totalOut)}</td>
              <td>${fmtMoney(m.closingBalance)}</td>
              <td>المتبقي</td>
            </tr>
          </tfoot>
        </table>
      `
    );

    return [
      buildPartnerPage('عبد المنعم', ctx.abCustody),
      buildPartnerPage('وهدان', ctx.whCustody)
    ];
  }

  // --------------------------------------------------------------------------
  // 5) ADMIN CUSTODY, WORKER ENTITLEMENTS, LOANS & 4-CAT SCRAP (SEPARATE PAGES!)
  // --------------------------------------------------------------------------
  if (sectionKey === 'admin_custody') {
    const adm = ctx.adminCustody;
    const txs = (adm.unsettledTxs || []).slice(-60);
    const loans = ctx.followup.workerLoans || [];
    const curMonth = todayStr().slice(0, 7);
    const monthStart = `${curMonth}-01`;
    const workerEntRows = (Array.isArray(adm.workerSummaries) ? adm.workerSummaries : [])
      .filter(w => w && (w.active || Number(w.daysWorked || 0) > 0 || Number(w.totalOvertimeAmount || 0) > 0 || Number(w.totalBonus || 0) > 0 || Number(w.totalDeductions || 0) > 0))
      .map(w => {
        const earnedBase = +Number(w.totalDailyWages || 0).toFixed(2);
        const otAmt = +Number(w.totalOvertimeAmount || 0).toFixed(2);
        const bonusAmt = +Number(w.totalBonus || 0).toFixed(2);
        const dedAmt = +(Number(w.totalAbsencePenaltyDeduction || 0) + Number(w.totalManualDeductions || 0) + Number(w.paidFromAdminCustody || 0)).toFixed(2);
        const netToDate = +Number(w.netPayableFromTimesheetOnly ?? Math.max(0, earnedBase + otAmt + bonusAmt - dedAmt)).toFixed(2);
        return {
          name: w.workerName || '—',
          jobTitle: w.jobTitle || 'عامل',
          daysWorked: Number(w.daysWorked || 0),
          absentDays: Number(w.absentDays || 0),
          earnedBase,
          otHours: +Number(w.totalOvertimeHours || 0).toFixed(2),
          otAmt,
          bonusAmt,
          dedAmt,
          netToDate
        };
      });
    const totDays = workerEntRows.reduce((s, w) => s + w.daysWorked, 0);
    const totBase = +workerEntRows.reduce((s, w) => s + w.earnedBase, 0).toFixed(2);
    const totOtHours = +workerEntRows.reduce((s, w) => s + w.otHours, 0).toFixed(2);
    const totOtAmt = +workerEntRows.reduce((s, w) => s + w.otAmt, 0).toFixed(2);
    const totBonus = +workerEntRows.reduce((s, w) => s + w.bonusAmt, 0).toFixed(2);
    const totDed = +workerEntRows.reduce((s, w) => s + w.dedAmt, 0).toFixed(2);
    const totNetToDate = +workerEntRows.reduce((s, w) => s + w.netToDate, 0).toFixed(2);

    const pages = [];

    // Page 5A: Worker Cumulative Entitlements
    pages.push(makePage(
      '👷 كشف مستحقات العمال التراكمية من أول الشهر حتى اليوم',
      `الفترة: ${monthStart} ⬅ ${todayStr()} | عدد العمال: ${workerEntRows.length} | إجمالي المستحق حتى اليوم: ${fmtMoney(totNetToDate)}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>#</th><th>اسم العامل</th><th>الوظيفة</th><th>أيام الحضور</th><th>أجر الأيام (+)</th><th>الإضافي (س / ج.م)</th><th>حوافز (+)</th><th>خصومات / منصرف (−)</th><th>صافي المستحق حتى اليوم</th>
            </tr>
          </thead>
          <tbody>
            ${workerEntRows.map((w, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td style="text-align:right;"><strong>${w.name}</strong></td>
                <td>${w.jobTitle}</td>
                <td><strong>${fmtNum(w.daysWorked, 0)}</strong>${w.absentDays > 0 ? ` <small style="color:#dc2626;">(غياب ${w.absentDays})</small>` : ''}</td>
                <td>${fmtMoney(w.earnedBase)}</td>
                <td>${w.otHours > 0 || w.otAmt > 0 ? `${fmtNum(w.otHours, 1)} س / ${fmtMoney(w.otAmt)}` : '—'}</td>
                <td>${w.bonusAmt > 0 ? fmtMoney(w.bonusAmt) : '—'}</td>
                <td style="color:#dc2626;">${w.dedAmt > 0 ? `− ${fmtMoney(w.dedAmt)}` : '—'}</td>
                <td style="font-weight:900;color:#047857;background:#f0fdf4;">${fmtMoney(w.netToDate)}</td>
              </tr>
            `).join('') || '<tr><td colspan="9">لا توجد مستحقات عمال مسجلة من أول هذا الشهر حتى الآن</td></tr>'}
          </tbody>
          ${workerEntRows.length > 0 ? `
            <tfoot>
              <tr style="background:#dcfce7;font-weight:900;">
                <td colspan="3">الإجمالي (${workerEntRows.length} عامل)</td>
                <td>${fmtNum(totDays, 0)} يوم</td>
                <td>${fmtMoney(totBase)}</td>
                <td>${fmtNum(totOtHours, 1)} س / ${fmtMoney(totOtAmt)}</td>
                <td>${fmtMoney(totBonus)}</td>
                <td style="color:#dc2626;">− ${fmtMoney(totDed)}</td>
                <td style="color:#065f46;font-size:11px;">${fmtMoney(totNetToDate)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 5B: Admin Custody Open Transactions
    const admInSum = +txs.filter(t => t.type === 'custody_in' || t.type === 'scrap_sale' || t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    const admOutSum = +txs.filter(t => !(t.type === 'custody_in' || t.type === 'scrap_sale' || t.direction === 'in')).reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    pages.push(makePage(
      '💼 كشف عهدة المدير الإداري المفتوحة',
      `عدد الحركات المفتوحة: ${txs.length} | الوارد: ${fmtMoney(admInSum)} | المنصرف: ${fmtMoney(admOutSum)} | الصافي الحالي: ${fmtMoney(adm.currentCustodyBalance || 0)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>التاريخ</th><th>النوع / البند</th><th>البيان</th><th>وارد / هوالك (+)</th><th>منصرف (−)</th><th>بواسطة</th></tr></thead>
          <tbody>
            ${txs.map(t => {
              const isIn = t.type === 'custody_in' || t.type === 'scrap_sale' || t.direction === 'in';
              return `
                <tr>
                  <td>${t.date || '—'}</td>
                  <td>${t.categoryLabel || t.type || '—'}</td>
                  <td style="text-align:right;">${t.description || t.notes || '—'}</td>
                  <td style="color:#047857;">${isIn ? fmtMoney(t.amount || 0) : ''}</td>
                  <td style="color:#dc2626;">${!isIn ? fmtMoney(t.amount || 0) : ''}</td>
                  <td>${t.createdBy || '—'}</td>
                </tr>
              `;
            }).join('') || '<tr><td colspan="6">لا توجد حركات مفتوحة في عهدة الإداري</td></tr>'}
          </tbody>
          <tfoot>
            <tr style="background:#f5f3ff;font-weight:900;">
              <td colspan="3">الإجمالي (${txs.length} حركة)</td>
              <td style="color:#047857;">${fmtMoney(admInSum)}</td>
              <td style="color:#dc2626;">${fmtMoney(admOutSum)}</td>
              <td>الصافي: ${fmtMoney(adm.currentCustodyBalance || 0)}</td>
            </tr>
          </tfoot>
        </table>
      `
    ));

    // Page 5C: Worker Loans (Standalone Page if loans exist)
    if (loans.length > 0) {
      const totLoaned = +loans.reduce((s, l) => s + Number(l.totalLoaned || 0), 0).toFixed(2);
      const totRepaid = +loans.reduce((s, l) => s + Number(l.totalRepaid || 0), 0).toFixed(2);
      pages.push(makePage(
        '💳 كشف قروض العمال المتبقية',
        `عدد العمال عليهم قروض: ${loans.length} | إجمالي القروض: ${fmtMoney(totLoaned)} | المتبقي: ${fmtMoney(ctx.followup.totalLoansRemaining || 0)}`,
        `
          <table class="pdf-report-table">
            <thead><tr><th>#</th><th>العامل</th><th>إجمالي القرض</th><th>المسدد</th><th>المتبقي عليه</th></tr></thead>
            <tbody>
              ${loans.map((l, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td style="text-align:right;"><strong>${l.workerName}</strong></td>
                  <td>${fmtMoney(l.totalLoaned)}</td>
                  <td style="color:#047857;">${fmtMoney(l.totalRepaid)}</td>
                  <td style="color:#dc2626;"><strong>${fmtMoney(l.remaining)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2">الإجمالي (${loans.length} عامل)</td>
                <td>${fmtMoney(totLoaned)}</td>
                <td style="color:#047857;">${fmtMoney(totRepaid)}</td>
                <td style="color:#dc2626;">${fmtMoney(ctx.followup.totalLoansRemaining || 0)}</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    // Page 5D: 4-Category Scrap Sales Analytics (Standalone Page)
    const scrap = ctx.scrapAnalytics;
    if (scrap && Array.isArray(scrap.byCategory)) {
      pages.push(makePage(
        '♻️ تحليل مبيعات الهوالك والقصاقيص (الـ 4 أصناف المعتمدة)',
        `إجمالي عمليات البيع: ${scrap.grandCount} | إجمالي الوزن: ${fmtNum(scrap.grandTon, 3)} طن (${fmtNum(scrap.grandKg, 0)} كجم) | إجمالي الإيراد: ${fmtMoney(scrap.grandAmount)}`,
        `
          <table class="pdf-report-table">
            <thead>
              <tr><th>الصنف</th><th>السعر الافتراضي / طن</th><th>عدد العمليات</th><th>الكمية (كجم)</th><th>الكمية (طن)</th><th>متوسط سعر البيع / طن</th><th>نسبة الكمية</th><th>إجمالي الإيراد</th></tr>
            </thead>
            <tbody>
              ${scrap.byCategory.map(c => `
                <tr>
                  <td style="text-align:right;"><strong>${c.icon || '♻️'} ${c.label}</strong></td>
                  <td>${fmtMoney(c.defaultPricePerTon || 0)}</td>
                  <td>${c.count || 0}</td>
                  <td>${fmtNum(c.totalKg || 0, 0)} كجم</td>
                  <td><strong>${fmtNum(c.totalTon || 0, 3)} طن</strong></td>
                  <td>${c.avgPricePerTon > 0 ? fmtMoney(c.avgPricePerTon) : '—'}</td>
                  <td>${fmtNum(c.qtySharePct || 0, 1)}%</td>
                  <td style="color:#047857;"><strong>${fmtMoney(c.totalAmount || 0)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr style="background:#dcfce7;font-weight:900;">
                <td colspan="2">الإجمالي العام (الـ 4 أصناف)</td>
                <td>${scrap.grandCount}</td>
                <td>${fmtNum(scrap.grandKg, 0)} كجم</td>
                <td>${fmtNum(scrap.grandTon, 3)} طن</td>
                <td>${fmtMoney(scrap.grandAvgPricePerTon || 0)}</td>
                <td>100%</td>
                <td style="color:#047857;font-size:11px;">${fmtMoney(scrap.grandAmount)}</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 6) INDEPENDENT PALLET DEPOSIT VAULT (Standalone Page)
  // --------------------------------------------------------------------------
  if (sectionKey === 'pallet_vault') {
    const pdv = ctx.palletVault || { openingBalance: 0, totalCollected: 0, totalRefunded: 0, liveVaultBalance: 0, activeDepositClientsCount: 0, totalPalletsAtAllClients: 0, clientSummaries: [] };
    const activeClients = (pdv.clientSummaries || []).filter(c => Number(c.netBalance || 0) > 0 || Number(c.netPalletsAtClient || 0) > 0 || Number(c.totalCollected || 0) > 0);
    const sumCol = +activeClients.reduce((s, c) => s + Number(c.totalCollected || 0), 0).toFixed(2);
    const sumRef = +activeClients.reduce((s, c) => s + Number(c.totalRefunded || 0), 0).toFixed(2);
    const sumNet = +activeClients.reduce((s, c) => s + Number(c.netBalance || 0), 0).toFixed(2);
    const sumPlt = activeClients.reduce((s, c) => s + Number(c.netPalletsAtClient || 0), 0);

    return [makePage(
      '🛡️ كشف خزنة تأمين الطبالي المستقلة وأرصدة العملاء',
      `الرصيد الافتتاحي: ${fmtMoney(pdv.openingBalance)} | إجمالي المحصّل: ${fmtMoney(pdv.totalCollected)} | إجمالي المردود: ${fmtMoney(pdv.totalRefunded)} | الرصيد الفعلي بالخزنة: ${fmtMoney(pdv.liveVaultBalance)}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr><th>الكود</th><th>اسم العميل / المصنع</th><th>تأمين محصّل (+)</th><th>تأمين مردود (−)</th><th>صافي التأمين بالخزنة</th><th>طبالي طرف العميل</th><th>تاريخ الدفع / آخر حركة</th></tr>
          </thead>
          <tbody>
            ${activeClients.map(c => `
              <tr>
                <td><strong>${c.clientCode || 'CL'}</strong></td>
                <td style="text-align:right;"><strong>${c.clientName}</strong></td>
                <td style="color:#047857;">${fmtMoney(c.totalCollected || 0)}</td>
                <td style="color:#dc2626;">${fmtMoney(c.totalRefunded || 0)}</td>
                <td style="font-weight:900;color:${c.netBalance > 0 ? '#0369a1' : '#334155'};">${fmtMoney(c.netBalance || 0)}</td>
                <td><strong>${fmtNum(c.netPalletsAtClient || 0, 0)}</strong></td>
                <td>${(c.depositDates || []).slice(-2).join(' ، ') || '—'}</td>
              </tr>
            `).join('') || '<tr><td colspan="7">لا توجد أرصدة تأمين طبالي مسجلة حالياً</td></tr>'}
          </tbody>
          ${activeClients.length > 0 ? `
            <tfoot>
              <tr style="background:#e0f2fe;font-weight:900;">
                <td colspan="2">الإجمالي (${activeClients.length} عميل)</td>
                <td style="color:#047857;">${fmtMoney(sumCol)}</td>
                <td style="color:#dc2626;">${fmtMoney(sumRef)}</td>
                <td style="color:#0369a1;font-size:11px;">${fmtMoney(sumNet)}</td>
                <td>${fmtNum(sumPlt, 0)} طبلية</td>
                <td>بالخزنة: ${fmtMoney(pdv.liveVaultBalance)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    )];
  }

  // --------------------------------------------------------------------------
  // 7) CLIENTS & PENDING CHECKS (Separate Standalone Pages)
  // --------------------------------------------------------------------------
  if (sectionKey === 'clients') {
    const rows = ctx.clientRows;
    const sumInv = +rows.reduce((s, r) => s + Number(r.totalInvoiced || 0), 0).toFixed(2);
    const sumPaid = +rows.reduce((s, r) => s + Number(r.totalPaid || 0), 0).toFixed(2);
    const pendingChecks = (Array.isArray(state?.checksUnderCollection) ? state.checksUnderCollection : [])
      .filter(c => c && c.status !== 'collected' && c.status !== 'bounced' && c.status !== 'cancelled');

    const pages = [];

    // Page 7A: Clients Ledger
    pages.push(makePage(
      '👤 كشف حسابات ومديونيات جميع العملاء والموردين',
      `عدد العملاء: ${rows.length} | إجمالي صافي المديونيات: ${fmtMoney(ctx.clientsSummary.totalNetDebt)} | إجمالي البالتات طرف العملاء: ${fmtNum(ctx.clientsSummary.totalPalletsAtClients, 0)} بالتة`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr><th>الكود</th><th>اسم العميل</th><th>التليفون</th><th>إجمالي الفواتير</th><th>إجمالي التحصيلات</th><th>صافي المديونية (عليه / له)</th><th>بالتات طرفه</th></tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td><strong>${r.code}</strong></td>
                <td style="text-align:right;"><strong>${r.name}</strong></td>
                <td dir="ltr">${r.phone || '—'}</td>
                <td>${fmtMoney(r.totalInvoiced)}</td>
                <td style="color:#047857;">${fmtMoney(r.totalPaid)}</td>
                <td style="font-weight:900;color:${r.netDebt > 0 ? '#dc2626' : r.netDebt < 0 ? '#047857' : '#334155'};">
                  ${r.netDebt > 0 ? `عليه ${fmtMoney(r.netDebt)}` : r.netDebt < 0 ? `له ${fmtMoney(Math.abs(r.netDebt))}` : 'خالص (0)'}
                </td>
                <td><strong>${fmtNum(r.netPallets, 0)}</strong></td>
              </tr>
            `).join('') || '<tr><td colspan="7">لا يوجد عملاء مسجلون</td></tr>'}
          </tbody>
          ${rows.length > 0 ? `
            <tfoot>
              <tr style="background:#fee2e2;font-weight:900;">
                <td colspan="3">الإجمالي (${rows.length} عميل)</td>
                <td>${fmtMoney(sumInv)}</td>
                <td style="color:#047857;">${fmtMoney(sumPaid)}</td>
                <td style="color:#dc2626;font-size:11px;">${fmtMoney(ctx.clientsSummary.totalNetDebt)}</td>
                <td>${fmtNum(ctx.clientsSummary.totalPalletsAtClients, 0)} بالتة</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 7B: Pending Checks (Standalone Page if any)
    if (pendingChecks.length > 0) {
      pages.push(makePage(
        '📝 كشف الشيكات تحت التحصيل',
        `عدد الشيكات: ${pendingChecks.length} | إجمالي المبالغ تحت التحصيل: ${fmtMoney(ctx.clientsSummary.pendingChecksTotal)}`,
        `
          <table class="pdf-report-table">
            <thead><tr><th>رقم الشيك</th><th>العميل</th><th>البنك</th><th>تاريخ الاستحقاق</th><th>المبلغ</th></tr></thead>
            <tbody>
              ${pendingChecks.map(c => `
                <tr>
                  <td><strong>${c.checkNumber || '—'}</strong></td>
                  <td style="text-align:right;">${c.partnerName || c.clientName || '—'}</td>
                  <td>${c.bankName || '—'}</td>
                  <td>${c.dueDate || '—'}</td>
                  <td><strong>${fmtMoney(c.amount || 0)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4">الإجمالي (${pendingChecks.length} شيك)</td>
                <td>${fmtMoney(ctx.clientsSummary.pendingChecksTotal)}</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 8) WAREHOUSES (Finished Veneer Page + Raw Logs Containers Page + Spare Parts Page)
  // --------------------------------------------------------------------------
  if (sectionKey === 'warehouses') {
    const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
    const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
    const containers = (Array.isArray(state?.logContainers) ? state.logContainers : []).filter(Boolean);
    const spareParts = (Array.isArray(state?.spareParts) ? state.spareParts : []).filter(Boolean);
    const rawMats = (Array.isArray(state?.rawMaterials) ? state.rawMaterials : []).filter(r => r && Number(r.quantity || 0) > 0);

    const pages = [];

    // Page 8A: Finished Veneer Matrix ONLY (with column totals!)
    const colTotals = grades.map(() => 0);
    let grandMatrixSheets = 0;
    const matrixRowsHtml = thks.map(t => {
      let rowSum = 0;
      const cells = grades.map((g, gIdx) => {
        const cnt = typeof getAvailableSheetsInCell === 'function'
          ? Number(getAvailableSheetsInCell(t.id, t.mm, t.direction, g.id) || 0)
          : 0;
        rowSum += cnt;
        colTotals[gIdx] += cnt;
        return `<td>${cnt > 0 ? `<strong>${fmtNum(cnt, 0)}</strong>` : '—'}</td>`;
      }).join('');
      if (rowSum === 0) return '';
      grandMatrixSheets += rowSum;
      return `<tr><td style="text-align:right;"><strong>${t.mm} مم (${t.direction === 'sada' ? 'سدا' : 'قص'})</strong></td>${cells}<td style="background:#f0fdf4;"><strong>${fmtNum(rowSum, 0)}</strong></td></tr>`;
    }).join('');

    pages.push(makePage(
      '🪵 مصفوفة رصيد مخزن القشرة التامة (التخانة × الجودة)',
      `إجمالي الأفرخ: ${fmtNum(ctx.veneerSummary.totalSheets, 0)} فرخ | إجمالي التكعيب: ${fmtNum(ctx.veneerSummary.totalVolumeM3, 3)} م³ | القيمة الإجمالية: ${fmtMoney(ctx.veneerSummary.totalValue)}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>التخانة والاتجاه</th>
              ${grades.map(g => `<th>${g.code || g.name}</th>`).join('')}
              <th>إجمالي الأفرخ</th>
            </tr>
          </thead>
          <tbody>
            ${matrixRowsHtml || `<tr><td colspan="${grades.length + 2}">لا يوجد رصيد قشرة حالياً</td></tr>`}
          </tbody>
          ${grandMatrixSheets > 0 ? `
            <tfoot>
              <tr style="background:#dcfce7;font-weight:900;">
                <td>الإجمالي الكلي</td>
                ${colTotals.map(ct => `<td>${ct > 0 ? fmtNum(ct, 0) : '—'}</td>`).join('')}
                <td style="color:#065f46;font-size:11px;">${fmtNum(grandMatrixSheets, 0)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 8B: Raw Logs Containers & Shipments Summary (Fresh Page)
    if (containers.length > 0 || rawMats.length > 0) {
      const sumContVol = +containers.reduce((s, c) => s + Number(c.remainingVolumeM3 ?? c.volumeM3 ?? c.totalVolumeM3 ?? 0), 0).toFixed(3);
      pages.push(makePage(
        '🌲 حاويات ورسائل الخشب الخام (الجذوع بالسيريال)',
        `عدد الحاويات: ${containers.length} حاوية | الرصيد المتاح بالمخزن: ${fmtNum(ctx.rawLogsM3, 2)} م³ (${ctx.inStockLogItemsCount} جذع متاح)`,
        `
          ${rawMats.length > 0 ? `
            <h3>📦 ملخص رسائل الخام بالمخزن (${rawMats.length} رسالة):</h3>
            <table class="pdf-report-table">
              <thead><tr><th>الكود</th><th>الرسالة / الصنف</th><th>المتاح (م³)</th><th>تكلفة 1 م³ المعتمدة</th><th>إجمالي القيمة</th></tr></thead>
              <tbody>
                ${rawMats.map(rm => {
                  const uc = Number(rm.unitCost ?? rm.costPerUnit ?? 0);
                  const pending = !rm.isEntryCostApprovedEgp && uc <= 0;
                  return `
                    <tr>
                      <td><strong>${rm.code}</strong></td>
                      <td style="text-align:right;">${rm.name}</td>
                      <td><strong>${fmtNum(rm.quantity || 0, 3)} م³</strong></td>
                      <td>${pending ? '0 ج.م (بانتظار الاعتماد)' : fmtMoney(uc)}</td>
                      <td><strong>${pending ? '0 ج.م' : fmtMoney(Number(rm.quantity || 0) * uc)}</strong></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          ` : ''}

          <h3>🚢 تفاصيل الحاويات (${containers.length} حاوية):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>#</th><th>رقم الحاوية</th><th>المورد / الرسالة</th><th>تاريخ الدخول</th><th>التكعيب (م³)</th><th>الوزن الصافي (كجم)</th></tr></thead>
            <tbody>
              ${containers.map((c, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td dir="ltr"><strong>${c.containerNumber || c.code || '—'}</strong></td>
                  <td style="text-align:right;">${c.supplierName || c.origin || '—'}</td>
                  <td>${c.arrivalDate || c.date || '—'}</td>
                  <td><strong>${fmtNum(c.remainingVolumeM3 ?? c.volumeM3 ?? c.totalVolumeM3 ?? 0, 3)} م³</strong></td>
                  <td>${c.netWeightKg ? fmtNum(c.netWeightKg, 0) : '—'}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="4">الإجمالي (${containers.length} حاوية)</td>
                <td>${fmtNum(sumContVol, 3)} م³</td>
                <td>${fmtNum(containers.reduce((s, c) => s + Number(c.netWeightKg || 0), 0), 0)} كجم</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    // Page 8C: Spare Parts (Standalone Page if any)
    if (spareParts.length > 0) {
      pages.push(makePage(
        '⚙️ مخزن قطع الغيار والمستلزمات',
        `عدد الأصناف: ${spareParts.length} صنف`,
        `
          <table class="pdf-report-table">
            <thead><tr><th>#</th><th>الصنف</th><th>الكمية المتاحة</th><th>الوحدة</th><th>حد إعادة الطلب</th></tr></thead>
            <tbody>
              ${spareParts.map((sp, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td style="text-align:right;"><strong>${sp.name}</strong></td>
                  <td><strong>${fmtNum(sp.quantity || 0, 2)}</strong></td>
                  <td>${sp.unit || 'قطعة'}</td>
                  <td>${fmtNum(sp.minThreshold || 0, 0)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 9) ORDERS & QUOTATIONS (Active Orders Page + Completed Orders Page + Quotes Page)
  // --------------------------------------------------------------------------
  if (sectionKey === 'orders_quotes') {
    const allOrds = (Array.isArray(state?.productionOrders) ? state.productionOrders : []).filter(Boolean);
    const activeOrds = allOrds.filter(o => (o.stage || o.status) !== 'completed');
    const recentDone = allOrds.filter(o => (o.stage || o.status) === 'completed').slice(0, 40);
    const quotes = (Array.isArray(state?.priceQuotations) ? state.priceQuotations : []).filter(Boolean).slice(0, 30);

    const pages = [];

    // Page 9A: Active Orders (Fixed sheets, amounts, and Arabic stages!)
    const actMetrics = activeOrds.map(o => ({ o, m: getMasterBackupOrderMetrics(o) }));
    const actTotSheets = actMetrics.reduce((s, x) => s + x.m.sheets, 0);
    const actTotAmt = +actMetrics.reduce((s, x) => s + x.m.amount, 0).toFixed(2);
    pages.push(makePage(
      '⏳ كشف الطلبيات وأوامر التجهيز الجارية',
      `عدد الطلبيات الجارية: ${activeOrds.length} | إجمالي الأفرخ: ${fmtNum(actTotSheets, 0)} فرخ | الإجمالي المالي: ${fmtMoney(actTotAmt)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th><th>المرحلة الحالية</th></tr></thead>
          <tbody>
            ${actMetrics.map(({ o, m }) => `
              <tr>
                <td><strong>${o.orderNumber || '—'}</strong></td>
                <td>${String(o.date || o.createdAt || '—').slice(0, 10)}</td>
                <td style="text-align:right;"><strong>${o.clientName || '—'}</strong></td>
                <td><strong>${fmtNum(m.sheets, 0)}</strong></td>
                <td><strong>${fmtMoney(m.amount)}</strong></td>
                <td>${getMasterBackupOrderStageLabelAr(o.stage || o.status)}</td>
              </tr>
            `).join('') || '<tr><td colspan="6">لا توجد طلبيات مفتوحة حالياً</td></tr>'}
          </tbody>
          ${actMetrics.length > 0 ? `
            <tfoot>
              <tr style="background:#fef3c7;font-weight:900;">
                <td colspan="3">الإجمالي (${actMetrics.length} طلبية جارية)</td>
                <td>${fmtNum(actTotSheets, 0)} فرخ</td>
                <td>${fmtMoney(actTotAmt)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 9B: Completed Orders (Fresh Page — Fixed sheets & amounts!)
    const doneMetrics = recentDone.map(o => ({ o, m: getMasterBackupOrderMetrics(o) }));
    const doneTotSheets = doneMetrics.reduce((s, x) => s + x.m.sheets, 0);
    const doneTotAmt = +doneMetrics.reduce((s, x) => s + x.m.amount, 0).toFixed(2);
    pages.push(makePage(
      '✅ كشف الطلبيات المنفذة والمنصرفة',
      `عدد الطلبيات المنفذة: ${doneMetrics.length} | إجمالي الأفرخ: ${fmtNum(doneTotSheets, 0)} فرخ | الإجمالي المالي: ${fmtMoney(doneTotAmt)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>#</th><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th></tr></thead>
          <tbody>
            ${doneMetrics.map(({ o, m }, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><strong>${o.orderNumber || '—'}</strong></td>
                <td>${String(o.date || o.createdAt || '—').slice(0, 10)}</td>
                <td style="text-align:right;"><strong>${o.clientName || '—'}</strong></td>
                <td><strong>${fmtNum(m.sheets, 0)}</strong></td>
                <td><strong>${fmtMoney(m.amount)}</strong></td>
              </tr>
            `).join('') || '<tr><td colspan="6">لا توجد طلبيات منفذة</td></tr>'}
          </tbody>
          ${doneMetrics.length > 0 ? `
            <tfoot>
              <tr style="background:#dcfce7;font-weight:900;">
                <td colspan="4">الإجمالي (${doneMetrics.length} طلبية منفذة)</td>
                <td>${fmtNum(doneTotSheets, 0)} فرخ</td>
                <td>${fmtMoney(doneTotAmt)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      `
    ));

    // Page 9C: Price Quotations (Standalone Page if any)
    if (quotes.length > 0) {
      const qTotSheets = quotes.reduce((s, q) => s + Number(q.totalSheets || 0), 0);
      const qTotAmt = +quotes.reduce((s, q) => s + Number(q.grandTotal || 0), 0).toFixed(2);
      pages.push(makePage(
        '📄 سجل عروض الأسعار للعملاء',
        `عدد العروض: ${quotes.length} | إجمالي الأفرخ: ${fmtNum(qTotSheets, 0)} | الإجمالي: ${fmtMoney(qTotAmt)}`,
        `
          <table class="pdf-report-table">
            <thead><tr><th>رقم العرض</th><th>التاريخ / الصلاحية</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
            <tbody>
              ${quotes.map(q => `
                <tr>
                  <td><strong>${q.quoteNumber}</strong></td>
                  <td>${q.quoteDate} ⬅ ${q.validUntil}</td>
                  <td style="text-align:right;"><strong>${q.clientName}</strong></td>
                  <td>${fmtNum(q.totalSheets || 0, 0)}</td>
                  <td><strong>${fmtMoney(q.grandTotal || 0)}</strong></td>
                  <td>${q.convertedOrderNumber ? `محوّل (${q.convertedOrderNumber})` : (q.status || 'معلق')}</td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">الإجمالي (${quotes.length} عرض سعر)</td>
                <td>${fmtNum(qTotSheets, 0)} فرخ</td>
                <td>${fmtMoney(qTotAmt)}</td>
                <td>—</td>
              </tr>
            </tfoot>
          </table>
        `
      ));
    }

    return pages;
  }

  // --------------------------------------------------------------------------
  // 10) BREAK-EVEN + FX CURRENCY VAULT + ASSETS + SISTER COMPANIES (SEPARATE PAGES!)
  // --------------------------------------------------------------------------
  const be = ctx.breakEven;
  const f = ctx.followup;
  const fx = ctx.fxVault || { summaries: [], rows: [] };
  const pages = [];

  // Page 10A: Monthly Break-Even ONLY
  pages.push(makePage(
    '⚖️ تقرير نقطة التعادل الشهرية للمصنع',
    `شهر ${be.monthStr || todayStr().slice(0, 7)} | صافي مصروفات الشهر بعد خصم الهوالك: ${fmtMoney(be.netMonthlyExpensesAfterScrap || 0)}`,
    `
      <table class="pdf-report-table">
        <thead><tr><th>مؤشر نقطة التعادل للشهر الحالي</th><th>القيمة الفعلية</th><th>الهدف الشهري المعتمد</th></tr></thead>
        <tbody>
          <tr><td style="text-align:right;">إجمالي المصروفات الشهرية (قبل الهوالك)</td><td><strong>${fmtMoney(be.grossMonthlyExpenses || 0)}</strong></td><td>${fmtMoney(be.cfg?.targetMonthlyExpenseEgp || 540000)}</td></tr>
          <tr><td style="text-align:right;">مبيعات الهوالك والحطب المخصومة</td><td style="color:#047857;"><strong>− ${fmtMoney(be.scrapAndFirewoodDeducted || 0)}</strong></td><td>—</td></tr>
          <tr><td style="text-align:right;">صافي المصروفات الشهرية (نقطة التعادل)</td><td><strong>${fmtMoney(be.netMonthlyExpensesAfterScrap || 0)}</strong></td><td>${fmtMoney(be.cfg?.targetMonthlyExpenseEgp || 540000)}</td></tr>
          <tr><td style="text-align:right;">حجم الجذوع المشغّلة خلال الشهر</td><td><strong>${fmtNum(be.operatedLogsM3 || 0, 2)} م³</strong></td><td>${fmtNum(be.cfg?.targetMonthlyRawLogsM3 || 120, 0)} م³</td></tr>
        </tbody>
      </table>
    `
  ));

  // Page 10B: Foreign Currency Vault (Real FX Vault EUR / USD / Custom)
  const fxSums = (fx.summaries || []).filter(c => Number(c.liveBalance || 0) !== 0 || Number(c.txCount || 0) > 0 || Number(c.opening || 0) !== 0);
  const fxRows = fx.rows || [];
  pages.push(makePage(
    '💶 كشف خزنة العملات الأجنبية (اليورو / الدولار)',
    `عدد العملات النشطة: ${fxSums.length} | عدد الحركات المسجلة: ${fxRows.length}`,
    `
      <table class="pdf-report-table">
        <thead><tr><th>العملة</th><th>الرصيد الافتتاحي</th><th>إجمالي الوارد (+)</th><th>إجمالي المنصرف (−)</th><th>الرصيد الفعلي الحالي</th><th>عدد الحركات</th></tr></thead>
        <tbody>
          ${fxSums.map(c => `
            <tr>
              <td><strong>${c.label || c.code} (${c.code})</strong></td>
              <td>${fmtNum(c.opening || 0, 2)}</td>
              <td style="color:#047857;">${fmtNum(c.totalIn || 0, 2)}</td>
              <td style="color:#dc2626;">${fmtNum(c.totalOut || 0, 2)}</td>
              <td style="font-weight:900;color:#0369a1;">${fmtNum(c.liveBalance || 0, 2)} ${c.code}</td>
              <td>${c.txCount || 0}</td>
            </tr>
          `).join('') || '<tr><td colspan="6">لا توجد أرصدة في خزنة العملات الأجنبية حالياً</td></tr>'}
        </tbody>
      </table>

      ${fxRows.length > 0 ? `
        <h3>📋 سجل حركات خزنة العملات الأجنبية (${fxRows.length} حركة):</h3>
        <table class="pdf-report-table">
          <thead><tr><th>التاريخ</th><th>العملة</th><th>البيان</th><th>وارد (+)</th><th>منصرف (−)</th><th>سعر الصرف</th><th>المقابل (ج.م)</th><th>الرصيد</th></tr></thead>
          <tbody>
            ${fxRows.map(r => `
              <tr>
                <td>${r.date || '—'}</td>
                <td><strong>${r.currency}</strong></td>
                <td style="text-align:right;">${r.description || '—'}</td>
                <td style="color:#047857;">${r.fxIn > 0 ? fmtNum(r.fxIn, 2) : '—'}</td>
                <td style="color:#dc2626;">${r.fxOut > 0 ? fmtNum(r.fxOut, 2) : '—'}</td>
                <td>${r.rate > 0 ? fmtNum(r.rate, 2) : '—'}</td>
                <td>${r.egpAmount > 0 ? fmtMoney(r.egpAmount) : '—'}</td>
                <td><strong>${fmtNum(r.runningFxBalance || 0, 2)} ${r.currency}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}
    `
  ));

  // Page 10C: Capital Assets (Standalone Page if any)
  const assetTxs = f.assetTxs || [];
  if (assetTxs.length > 0) {
    pages.push(makePage(
      '🏗️ كشف الأصول والمشتريات الرأسمالية',
      `عدد البنود: ${assetTxs.length} | الإجمالي: ${fmtMoney(f.assetTotalOut || 0)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>#</th><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>المستند</th></tr></thead>
          <tbody>
            ${assetTxs.map((a, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${a.date || '—'}</td>
                <td style="text-align:right;">${a.description || '—'}</td>
                <td><strong>${fmtMoney(a.amount || 0)}</strong></td>
                <td>${a.voucherNo || 'بدون'}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3">الإجمالي (${assetTxs.length} بند)</td>
              <td>${fmtMoney(f.assetTotalOut || 0)}</td>
              <td>—</td>
            </tr>
          </tfoot>
        </table>
      `
    ));
  }

  // Page 10D: Sister Companies (Standalone Page if any)
  const sisterTxs = f.sisterTxs || [];
  if (sisterTxs.length > 0) {
    const sisOut = +sisterTxs.filter(t => t.direction === 'out').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    const sisIn = +sisterTxs.filter(t => t.direction === 'in').reduce((s, t) => s + Number(t.amount || 0), 0).toFixed(2);
    pages.push(makePage(
      '🏢 كشف حساب الشركات الشقيقة',
      `عدد الحركات: ${sisterTxs.length} | منصرف: ${fmtMoney(sisOut)} | وارد: ${fmtMoney(sisIn)} | الصافي: ${fmtMoney(f.sisterNet || 0)}`,
      `
        <table class="pdf-report-table">
          <thead><tr><th>#</th><th>التاريخ</th><th>البيان</th><th>منصرف (−)</th><th>وارد (+)</th></tr></thead>
          <tbody>
            ${sisterTxs.map((t, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${t.date || '—'}</td>
                <td style="text-align:right;">${t.description || '—'}</td>
                <td style="color:#dc2626;">${t.direction === 'out' ? fmtMoney(t.amount) : '—'}</td>
                <td style="color:#047857;">${t.direction === 'in' ? fmtMoney(t.amount) : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3">الإجمالي (${sisterTxs.length} حركة)</td>
              <td style="color:#dc2626;">${fmtMoney(sisOut)}</td>
              <td style="color:#047857;">${fmtMoney(sisIn)}</td>
            </tr>
          </tfoot>
        </table>
      `
    ));
  }

  return pages;
}

// Backward-compatible wrapper
function buildMasterBackupSectionHtml(sectionKey, ctx) {
  return buildMasterBackupSectionPages(sectionKey, ctx)
    .map((p, idx) => `<div style="${idx > 0 ? 'page-break-before:always;break-before:page;margin-top:12px;' : ''}">${p.html}</div>`)
    .join('');
}

function collectUnifiedMasterBackupContext() {
  const followup = typeof computeIndependentFollowUpLedgers === 'function'
    ? computeIndependentFollowUpLedgers()
    : { bankAccountsSummary: [], totalBankNetBalance: 0, bankRows: [], workerLoans: [], totalLoansRemaining: 0, fxSummaryList: [], assetTxs: [], assetTotalOut: 0, sisterTxs: [], sisterNet: 0 };

  // Compute exact total EGP bank balance directly from bankAccountsSummary (fixes 0 EGP display bug!)
  const egpAccounts = (followup.bankAccountsSummary || []).filter(a => (a.currency || 'EGP') === 'EGP');
  const computedBanksEgp = +egpAccounts.reduce((s, a) => s + Number(a.currentBalance || 0), 0).toFixed(2);
  const totalBankNetBalanceEgp = computedBanksEgp !== 0 ? computedBanksEgp : Number(followup.totalBankNetBalance || 0);

  const acctTreasury = typeof computeAccountsTreasurySettlementMetrics === 'function'
    ? computeAccountsTreasurySettlementMetrics('unsettled')
    : { openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, rows: [], allSettlements: [] };
  const abCustody = typeof computePartnerCustodyMetrics === 'function'
    ? computePartnerCustodyMetrics('abdelmonem', 'unsettled')
    : { initialOpeningBalance: 0, openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, liveBalance: 0, rows: [], allSettlements: [] };
  const whCustody = typeof computePartnerCustodyMetrics === 'function'
    ? computePartnerCustodyMetrics('wahdan', 'unsettled')
    : { initialOpeningBalance: 0, openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, liveBalance: 0, rows: [], allSettlements: [] };
  const adminCustody = typeof computeAdminCustodyAndTimesheetMetrics === 'function'
    ? computeAdminCustodyAndTimesheetMetrics(todayStr().slice(0, 7), 'unsettled')
    : { currentCustodyBalance: 0, unsettledScrapSalesEgp: 0, unsettledTxs: [], workerSummaries: [] };
  const breakEven = typeof computeAccountsManagerAndBreakEvenMetrics === 'function'
    ? computeAccountsManagerAndBreakEvenMetrics(todayStr().slice(0, 7))
    : { monthStr: todayStr().slice(0, 7), grossMonthlyExpenses: 0, scrapAndFirewoodDeducted: 0, netMonthlyExpensesAfterScrap: 0, operatedLogsM3: 0, cfg: {} };

  const fxVault = typeof computeFxCurrencyVaultMetrics === 'function'
    ? computeFxCurrencyVaultMetrics()
    : { currencies: [], summaries: [], rows: [] };
  const palletVault = typeof computePalletDepositVaultMetrics === 'function'
    ? computePalletDepositVaultMetrics()
    : { openingBalance: 0, totalCollected: 0, totalRefunded: 0, liveVaultBalance: 0, activeDepositClientsCount: 0, totalPalletsAtAllClients: 0, clientSummaries: [], rows: [] };
  const scrapAnalytics = typeof computeScrapSalesAnalytics === 'function'
    ? computeScrapSalesAnalytics('all', 'all')
    : null;
  const customsLedger = typeof computeCustomsAgenciesLedger === 'function'
    ? computeCustomsAgenciesLedger()
    : null;

  const inStockPallets = (Array.isArray(state?.pallets) ? state.pallets : []).filter(p => p && p.status === 'in_stock' && Number(p.sheetsCount || 0) > 0);
  const veneerSummary = {
    totalSheets: inStockPallets.reduce((s, p) => s + Number(p.sheetsCount || 0), 0),
    totalVolumeM3: +inStockPallets.reduce((s, p) => s + Number(p.volumeM3 || 0), 0).toFixed(3),
    totalValue: +inStockPallets.reduce((s, p) => s + Math.max(0, Number(p.totalValue || 0)), 0).toFixed(2)
  };
  const rawMatsM3 = (Array.isArray(state?.rawMaterials) ? state.rawMaterials : []).filter(r => r && r.unit === 'م³');
  const rawLogsM3 = +rawMatsM3.reduce((s, r) => s + Number(r.quantity || 0), 0).toFixed(2);
  const rawLogsTotalValueEgp = +rawMatsM3.reduce((s, r) => s + (Number(r.quantity || 0) * Number(r.unitCost ?? r.costPerUnit ?? 0)), 0).toFixed(2);
  const inStockLogItemsCount = (Array.isArray(state?.logItems) ? state.logItems : [])
    .filter(l => l && l.status !== 'processed' && l.status !== 'sold').length;

  const clientPartners = (Array.isArray(state?.partners) ? state.partners : [])
    .filter(p => p && p.type !== 'supplier')
    .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));
  let totalNetDebt = 0;
  let totalPalletsAtClients = 0;
  const clientRows = clientPartners.map(pt => {
    const cm = typeof computeClientMetrics === 'function' ? computeClientMetrics(pt) : { totalInvoiced: 0, totalPaid: 0, netDebt: 0, netPalletsAtClient: 0 };
    totalNetDebt = +(totalNetDebt + Number(cm.netDebt || 0)).toFixed(2);
    totalPalletsAtClients += Number(cm.netPalletsAtClient || 0);
    return {
      code: pt.code || 'CL',
      name: pt.name || '—',
      phone: pt.phone || '',
      totalInvoiced: Number(cm.totalInvoiced || 0),
      totalPaid: Number(cm.totalPaid || 0),
      netDebt: Number(cm.netDebt || 0),
      netPallets: Number(cm.netPalletsAtClient || 0)
    };
  });
  const pendingChecksTotal = +(Array.isArray(state?.checksUnderCollection) ? state.checksUnderCollection : [])
    .filter(c => c && c.status !== 'collected' && c.status !== 'bounced' && c.status !== 'cancelled')
    .reduce((s, c) => s + Number(c.amount || 0), 0).toFixed(2);

  const allOrders = (Array.isArray(state?.productionOrders) ? state.productionOrders : []).filter(Boolean);
  const activeOrdersCount = allOrders.filter(o => (o.stage || o.status) !== 'completed').length;
  const completedOrdersCount = allOrders.length - activeOrdersCount;

  return {
    followup,
    totalBankNetBalanceEgp,
    acctTreasury,
    abCustody,
    whCustody,
    adminCustody,
    breakEven,
    fxVault,
    palletVault,
    scrapAnalytics,
    customsLedger,
    veneerSummary,
    rawLogsM3,
    rawLogsTotalValueEgp,
    inStockLogItemsCount,
    clientRows,
    clientsSummary: {
      clientCount: clientRows.length,
      totalNetDebt,
      totalPalletsAtClients,
      pendingChecksTotal
    },
    activeOrdersCount,
    completedOrdersCount
  };
}

function previewMasterBackupFullReport() {
  if (!canDownloadMasterBackupArchive(currentUser)) return;
  const selectedKeys = getSelectedMasterBackupSectionKeys();
  const ctx = collectUnifiedMasterBackupContext();
  const allPages = [];
  for (const k of selectedKeys) {
    allPages.push(...buildMasterBackupSectionPages(k, ctx));
  }
  const combinedHtml = allPages.map((p, idx) => `
    <div style="${idx > 0 ? 'margin-top:16px;page-break-before:always;break-before:page;' : ''}">
      ${p.html}
    </div>
  `).join('');
  closeModal();
  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(combinedHtml, `الأرشيف الاحتياطي الشامل — مصنع العاصمة (${todayStr()})`, false);
  }
}

async function ensureMasterBackupPdfLibsLoaded() {
  if (typeof ensureHtml2CanvasLoaded === 'function') {
    await ensureHtml2CanvasLoaded();
  }
  const hasRealJsPdf = () => Boolean(
    (window.jspdf && typeof window.jspdf.jsPDF === 'function') ||
    typeof window.jsPDF === 'function'
  );
  if (hasRealJsPdf()) return true;

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-jspdf-master="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(hasRealJsPdf()), { once: true });
      existing.addEventListener('error', () => resolve(hasRealJsPdf()), { once: true });
      setTimeout(() => resolve(hasRealJsPdf()), 3500);
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.async = true;
    s.setAttribute('data-jspdf-master', '1');
    s.onload = () => resolve(hasRealJsPdf());
    s.onerror = () => resolve(hasRealJsPdf());
    document.head.appendChild(s);
    setTimeout(() => resolve(hasRealJsPdf()), 4500);
  });
}

async function createCleanMasterJsPdfInstance() {
  const isValidJsPdf = (obj) => Boolean(obj && typeof obj.addImage === 'function' && typeof obj.addPage === 'function');

  const JsPdfCtor = (window.jspdf && typeof window.jspdf.jsPDF === 'function' && window.jspdf.jsPDF)
    || (typeof window.jsPDF === 'function' && window.jsPDF)
    || null;
  if (JsPdfCtor) {
    try {
      const inst = new JsPdfCtor({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      if (isValidJsPdf(inst)) return inst;
    } catch (_) {}
  }

  if (typeof window.html2pdf === 'function') {
    const dummy = document.createElement('div');
    dummy.style.cssText = 'width:4px;height:4px;background:#ffffff;';
    try {
      const worker = window.html2pdf()
        .set({ jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true } })
        .from(dummy)
        .toPdf();
      const protoPdf = await worker.get('pdf');
      if (protoPdf) {
        try {
          if (typeof protoPdf.constructor === 'function' && protoPdf.constructor !== Object) {
            const fresh = new protoPdf.constructor({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
            if (isValidJsPdf(fresh)) return fresh;
          }
        } catch (_) {}
        if (isValidJsPdf(protoPdf)) {
          try {
            if (typeof protoPdf.deletePage === 'function') {
              protoPdf.addPage();
              protoPdf.deletePage(1);
            }
          } catch (_) {}
          return protoPdf;
        }
      }
    } catch (_) {}
  }
  return null;
}

async function generateAndDownloadMasterBackupPdf(btnEl = null) {
  if (!canDownloadMasterBackupArchive(currentUser)) return;
  const selectedKeys = getSelectedMasterBackupSectionKeys();
  if (selectedKeys.length === 0) {
    alert('⚠️ يرجى تحديد قسم واحد على الأقل.');
    return;
  }

  const progWrap = document.getElementById('mb-progress-wrap');
  const progText = document.getElementById('mb-progress-text');
  const progBar = document.getElementById('mb-progress-bar');
  const oldBtnHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '⏳ جاري تجميع ملف الـ PDF الشامل...';
  }
  if (progWrap) progWrap.style.display = 'block';
  if (progText) progText.textContent = '⏳ جاري تجهيز محرك الـ PDF وتجميع التقارير المستقلة...';
  if (progBar) progBar.style.width = '5%';

  try {
    await ensureMasterBackupPdfLibsLoaded();
    const ctx = collectUnifiedMasterBackupContext();
    const pdfObj = await createCleanMasterJsPdfInstance();

    if (!pdfObj || typeof captureReportElementToCenteredCanvas !== 'function') {
      alert('⚠️ محرك تجهيز الـ PDF غير متاح حالياً (تأكد من الإنترنت) — سيتم فتح المعاينة الشاملة للحفظ كـ PDF.');
      previewMasterBackupFullReport();
      return;
    }

    // Flatten into individual standalone sub-reports — EVERY sub-report starts cleanly at the top of a NEW PDF page!
    const allReportPages = [];
    for (const sKey of selectedKeys) {
      allReportPages.push(...buildMasterBackupSectionPages(sKey, ctx));
    }

    const pageW = 210;
    const pageH = 297;
    const marginMm = 4.5;
    const availW = pageW - marginMm * 2;
    const availH = pageH - marginMm * 2;
    let totalPdfPagesAdded = 0;

    for (let rIdx = 0; rIdx < allReportPages.length; rIdx++) {
      const rep = allReportPages[rIdx];
      const pct = Math.max(8, Math.round(((rIdx + 0.35) / allReportPages.length) * 92));
      if (progText) progText.textContent = `⏳ جاري تجهيز التقرير (${rIdx + 1} من ${allReportPages.length}): ${rep.title}...`;
      if (progBar) progBar.style.width = `${pct}%`;
      await new Promise(r => setTimeout(r, 25));

      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:780px;background:#fff;direction:rtl;color:#000;';
      holder.innerHTML = rep.html;
      document.body.appendChild(holder);

      let canvas = null;
      try {
        canvas = await captureReportElementToCenteredCanvas(holder, false);
      } catch (secErr) {
        console.warn('Report capture warning:', rep.title, secErr);
      } finally {
        try { holder.remove(); } catch (_) {}
      }
      if (!canvas || !canvas.width || !canvas.height) continue;

      const imgW = canvas.width;
      const imgH = canvas.height;
      const pageRanges = typeof computeSmartCanvasPageRanges === 'function'
        ? computeSmartCanvasPageRanges(canvas, null, false, marginMm)
        : [{ startY: 0, endY: imgH, isSinglePage: true }];

      for (const { startY, endY, isSinglePage } of pageRanges) {
        if (totalPdfPagesAdded > 0) pdfObj.addPage();
        const sliceH = Math.max(20, endY - startY);
        let srcUrl = '';
        if (isSinglePage && startY === 0 && endY === imgH) {
          srcUrl = canvas.toDataURL('image/jpeg', 0.88);
        } else {
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = imgW;
          sliceCanvas.height = sliceH;
          const sCtx = sliceCanvas.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#ffffff';
            sCtx.fillRect(0, 0, imgW, sliceH);
            sCtx.drawImage(canvas, 0, startY, imgW, sliceH, 0, 0, imgW, sliceH);
          }
          srcUrl = sliceCanvas.toDataURL('image/jpeg', 0.88);
        }
        let drawW = availW;
        let drawH = +(drawW * (sliceH / imgW)).toFixed(2);
        if (drawH > availH) {
          drawH = availH;
          drawW = +(drawH * (imgW / sliceH)).toFixed(2);
        }
        const offsetX = +((pageW - drawW) / 2).toFixed(2);
        pdfObj.addImage(srcUrl, 'JPEG', offsetX, marginMm, drawW, drawH, undefined, 'FAST');
        totalPdfPagesAdded++;
      }
    }

    if (totalPdfPagesAdded === 0) {
      throw new Error('لم يتم توليد أي صفحات من الأقسام المحددة');
    }

    if (progBar) progBar.style.width = '100%';
    if (progText) progText.textContent = `✅ تم تجهيز ملف الـ PDF الشامل (${totalPdfPagesAdded} صفحة مستقلة) — جاري التنزيل على جهازك الآن...`;

    const fileName = `Al-Asimah_Master_Backup_${todayStr()}.pdf`;
    try {
      const pdfBlob = pdfObj.output('blob');
      if (pdfBlob && typeof triggerBlobDownload === 'function') {
        triggerBlobDownload(pdfBlob, fileName);
      } else {
        pdfObj.save(fileName);
      }
    } catch (_) {
      pdfObj.save(fileName);
    }

    if (typeof showToast === 'function') {
      showToast(`✅ تم تنزيل الأرشيف الاحتياطي الشامل (${fileName} — ${totalPdfPagesAdded} صفحة) بنجاح!`, 'success');
    }
  } catch (err) {
    console.error('Master backup PDF error:', err);
    if (progText) progText.textContent = `⚠️ تعذر التنزيل المباشر (${err?.message || 'خطأ غير متوقع'}) — يمكنك الضغط على "معاينة / طباعة على الشاشة" ثم Save as PDF.`;
    alert(`⚠️ حدث خطأ أثناء تجهيز الـ PDF (${err?.message || 'خطأ في الذاكرة أو الاتصال'}).\n\nيمكنك الضغط على زر "👁️ معاينة / طباعة على الشاشة" أو "💾 نسخة الاسترجاع JSON".`);
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = oldBtnHtml;
    }
  }
}
