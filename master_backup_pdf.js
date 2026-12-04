// ============================================================================
// MASTER FACTORY BACKUP ARCHIVE PDF & JSON ENGINE (الأرشيف الاحتياطي الشامل — v167)
// Permissions: Partners (عبد المنعم & وهدان) + Accounts Manager (مدير الحسابات) + Accountant (المحاسب) ONLY
// Zero duplicate reports: pulls once from unified central state across all 8 users.
// ============================================================================

const MASTER_BACKUP_SECTIONS = [
  { key: 'cover', title: '1) الغلاف والملخص التنفيذي الشامل للمصنع', icon: '🏛️', desc: 'الأرصدة الكلية للمخازن، البنوك، الخزينة، العهد، ومديونيات العملاء في صفحة واحدة' },
  { key: 'banks', title: '2) أرصدة البنوك الـ 6 وآخر حركات البنوك وأرقام الشيكات', icon: '🏦', desc: 'الرصيد الافتتاحي والإيداعات والسحوبات والرصيد الفعلي لكل حساب بنكي' },
  { key: 'treasury', title: '3) تسوية خزينة مدير الحسابات (المفتوحة + أرشيف المقفول)', icon: '💰', desc: 'تفاصيل التسوية الجارية بالمرحل + ملخص كل التسويات السابقة المعتمدة' },
  { key: 'partners_custody', title: '4) عهد الشركاء (عبد المنعم ووهدان) — الافتتاحي والحركات', icon: '👑', desc: 'العهدة الافتتاحية، الحركات المفتوحة، صافي العهدة الحالية، والأرشيف' },
  { key: 'admin_custody', title: '5) عهدة المدير الإداري + مستحقات العمال من أول الشهر + قروض العمال', icon: '💼', desc: 'عهدة الإداري، الهوالك، كشف مستحقات كل عامل من أول الشهر حتى تاريخ اليوم، وقروض العمال' },
  { key: 'clients', title: '6) حسابات ومديونيات جميع العملاء والموردين والشيكات', icon: '👤', desc: 'كشف أرصدة كل العملاء (مدين/دائن)، رصيد البالتات الخشبية، والشيكات تحت التحصيل' },
  { key: 'warehouses', title: '7) أرصدة المخازن الكاملة (قشرة تامة + جذوع + قطع غيار)', icon: '🪵', desc: 'مصفوفة مخزن القشرة التامة، حاويات وجذوع الخشب الخام المتبقية، وقطع الغيار' },
  { key: 'orders_quotes', title: '8) الطلبيات الجارية والمنفذة + سجل عروض الأسعار', icon: '📋', desc: 'الطلبيات المفتوحة، أحدث الطلبيات المنفذة، وسجل عروض الأسعار للعملاء' },
  { key: 'breakeven_ledgers', title: '9) نقطة التعادل الشهرية + العملة الأجنبية والأصول والشركات الشقيقة', icon: '⚖️', desc: 'ملخص نقطة التعادل للشهر الحالي + كشوف خزينة العملة والأصول والشركات الشقيقة' }
];

function canDownloadMasterBackupArchive(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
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
      <div class="modal-box" style="max-width:860px;">
        <div class="card-header" style="border-bottom:2.5px solid #0f766e;padding-bottom:10px;margin-bottom:12px;">
          <div>
            <div class="card-title" style="color:#0f766e;font-size:1.12rem;">
              🛡️📥 الأرشيف الاحتياطي الشامل — كتاب بيانات المصنع الكامل (PDF + JSON)
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              حفظ نسخة شاملة موحّدة لكل بيانات المصنع من جميع المستخدمين الـ 8 (بدون أي تكرار) على جهازك للرجوع إليها في أي وقت
            </small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>

        <div style="background:rgba(15,118,110,0.08);border:1.5px solid #0f766e;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:0.84rem;font-weight:800;color:#115e59;">
          ✅ <strong>شامل وموحّد بدون تكرار:</strong> يجمع آخر أرصدة البنوك، التسويات، عهد الشركاء والإداري، مديونيات كل العملاء والشيكات، أرصدة كل المخازن، الطلبيات وعروض الأسعار، ونقطة التعادل في <strong>ملف PDF واحد مرتّب ومفهرس</strong> بتاريخ اليوم (${nowDate}).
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
          <button type="button" class="btn btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="downloadMasterBackupJsonSafe()" title="ملف بيانات كامل يتيح استرجاع النظام بالكامل أوتوماتيكياً لو حصل طارئ في السحابة">
            💾 تحميل نسخة استرجاع كاملة (JSON)
          </button>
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
// UNIFIED SNAPSHOT DATA BUILDER (SINGLE SOURCE OF TRUTH — ZERO DUPLICATION)
// ============================================================================
function buildMasterBackupSectionHtml(sectionKey, ctx) {
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const nowStr = `${todayStr()} — ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`;
  const issuer = currentUser ? `${currentUser.name} (${currentUser.roleTitle || ''})` : 'إدارة المصنع';
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : '';

  const wrapSection = (secTitle, secSub, innerHtml) => `
    <div class="pdf-report-wrap" dir="rtl" style="direction:rtl;text-align:right;font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif;background:#fff;color:#000;border:2px solid #0f172a;border-radius:8px;padding:10px 12px;">
      <style>
        .pdf-report-wrap h3 { margin: 8px 0 4px 0; font-size: 12px; font-weight: 900; color: #0f172a; }
        .pdf-report-table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 6px; }
        .pdf-report-table th, .pdf-report-table td { border: 1px solid #334155; padding: 3px 5px; text-align: center; vertical-align: middle; line-height: 1.25; color: #000; font-weight: 700; }
        .pdf-report-table th { background: #e2e8f0; font-weight: 900; color: #000; }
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
  `;

  if (sectionKey === 'cover') {
    const f = ctx.followup;
    const atM = ctx.acctTreasury;
    const abM = ctx.abCustody;
    const whM = ctx.whCustody;
    const admM = ctx.adminCustody;
    const whStock = ctx.veneerSummary;
    const clSum = ctx.clientsSummary;

    return wrapSection(
      '🛡️ الأرشيف الاحتياطي الشامل — الملخص التنفيذي العام للمصنع',
      'ملخص موحّد لآخر أرصدة النظام من كافة المستخدمين الـ 8 بدون أي تكرار',
      `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
          <div style="border:2px solid #0f766e;border-radius:8px;padding:8px;background:#f0fdfa;">
            <div style="font-size:10px;font-weight:800;color:#115e59;">🏦 إجمالي أرصدة البنوك (${f.bankAccountsSummary.length} حساب)</div>
            <div style="font-size:15px;font-weight:900;color:#0f766e;margin-top:2px;">${fmtMoney(f.totalBankNetBalance)}</div>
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
            <div style="font-size:14px;font-weight:900;color:#3f6212;margin-top:2px;">${fmtNum(ctx.rawLogsM3, 2)} م³ (${ctx.inStockLogItemsCount} جذع متاح)</div>
          </div>
          <div style="border:2px solid #ea580c;border-radius:8px;padding:8px;background:#fff7ed;">
            <div style="font-size:10px;font-weight:800;color:#9a3412;">📝 شيكات تحت التحصيل + قروض العمال</div>
            <div style="font-size:12px;font-weight:900;color:#c2410c;margin-top:2px;">شيكات: ${fmtMoney(clSum.pendingChecksTotal)} | قروض: ${fmtMoney(f.totalLoansRemaining)}</div>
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
            <tr><td style="text-align:right;">حسابات البنوك المسجلة</td><td>${f.bankAccountsSummary.length} بنك</td><td><strong>${fmtMoney(f.totalBankNetBalance)}</strong></td></tr>
            <tr><td style="text-align:right;">تسوية خزينة مدير الحسابات المفتوحة (ومقفول: ${atM.allSettlements.length})</td><td>${atM.rows.length} حركة مفتوحة</td><td><strong>${fmtMoney(atM.closingBalance)}</strong></td></tr>
            <tr><td style="text-align:right;">إجمالي عهد الشركاء (عبد المنعم + وهدان)</td><td>2 شريك</td><td><strong>${fmtMoney(+(abM.liveBalance + whM.liveBalance).toFixed(2))}</strong></td></tr>
            <tr><td style="text-align:right;">عهدة المدير الإداري المفتوحة</td><td>${(admM.unsettledTxs || []).length} حركة</td><td><strong>${fmtMoney(admM.currentCustodyBalance || 0)}</strong></td></tr>
            <tr><td style="text-align:right;">العملاء المسجلين (إجمالي المديونيات لهم/عليهم)</td><td>${clSum.clientCount} عميل | ${fmtNum(clSum.totalPalletsAtClients, 0)} بالتة</td><td><strong>${fmtMoney(clSum.totalNetDebt)}</strong></td></tr>
            <tr><td style="text-align:right;">مخزن القشرة التامة</td><td>${fmtNum(whStock.totalSheets, 0)} فرخ (${fmtNum(whStock.totalVolumeM3, 3)} م³)</td><td><strong>${fmtMoney(whStock.totalValue)}</strong></td></tr>
            <tr><td style="text-align:right;">الطلبيات (جارية / مكتملة) + عروض الأسعار</td><td>${ctx.activeOrdersCount} جارية / ${ctx.completedOrdersCount} مكتملة / ${(state?.priceQuotations || []).length} عرض سعر</td><td>—</td></tr>
          </tbody>
        </table>
      `
    );
  }

  if (sectionKey === 'banks') {
    const f = ctx.followup;
    const recentBankRows = (f.bankRows || []).slice(-45);
    return wrapSection(
      '🏦 القسم 2: أرصدة البنوك الـ 6 وآخر حركات البنوك وأرقام الشيكات',
      `إجمالي أرصدة البنوك الحالية: ${fmtMoney(f.totalBankNetBalance)} | إجمالي الحركات البنكية المسجلة: ${(f.bankRows || []).length}`,
      `
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>#</th><th>اسم البنك</th><th>رقم الحساب</th><th>العملة</th><th>الرصيد الافتتاحي</th><th>الإيداعات (+)</th><th>السحوبات والشيكات (−)</th><th>الرصيد الفعلي الحالي</th>
            </tr>
          </thead>
          <tbody>
            ${(f.bankAccountsSummary || []).map((a, idx) => `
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
        </table>

        <h3>📋 آخر الحركات البنكية وأرقام الشيكات (${recentBankRows.length} من أصل ${(f.bankRows || []).length}):</h3>
        <table class="pdf-report-table">
          <thead>
            <tr><th>التاريخ</th><th>البنك / الحساب</th><th>رقم الشيك</th><th>المصدر</th><th>البيان</th><th>إيداع (+)</th><th>سحب (−)</th></tr>
          </thead>
          <tbody>
            ${recentBankRows.map(r => `
              <tr>
                <td>${r.date || '—'}</td>
                <td><strong>${r.bankName || '—'}</strong>${r.bankAccountNumber ? `<br/><small>${r.bankAccountNumber}</small>` : ''}</td>
                <td>${r.checkNumber || '—'}</td>
                <td>${r.source || '—'}</td>
                <td style="text-align:right;">${r.description || '—'}</td>
                <td style="color:#047857;">${r.depositAmt > 0 ? fmtMoney(r.depositAmt) : '—'}</td>
                <td style="color:#dc2626;">${r.withdrawAmt > 0 ? fmtMoney(r.withdrawAmt) : '—'}</td>
              </tr>
            `).join('') || '<tr><td colspan="7">لا توجد حركات بنكية</td></tr>'}
          </tbody>
        </table>
      `
    );
  }

  if (sectionKey === 'treasury') {
    const m = ctx.acctTreasury;
    return wrapSection(
      '💰 القسم 3: تسوية خزينة مدير الحسابات (المفتوحة + أرشيف المقفول)',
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

        ${(m.allSettlements || []).length > 0 ? `
          <h3>📚 أرشيف تسويات خزينة مدير الحسابات المقفلة (${m.allSettlements.length}):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>الكود</th><th>العنوان والفترة</th><th>الافتتاحي</th><th>الوارد</th><th>المنصرف</th><th>المرحل</th><th>الحالة</th></tr></thead>
            <tbody>
              ${m.allSettlements.map(st => `
                <tr>
                  <td><strong>${st.code}</strong></td>
                  <td style="text-align:right;">${st.title} (${st.fromDate || '—'} ⬅ ${st.toDate || '—'})</td>
                  <td>${fmtMoney(st.openingBalance)}</td>
                  <td>${fmtMoney(st.totalIn)}</td>
                  <td>${fmtMoney(st.totalOut)}</td>
                  <td><strong>${fmtMoney(st.closingBalance)}</strong></td>
                  <td>${st.isPartnerApproved ? `معتمدة (${st.approvedBy || 'الشركاء'})` : 'بانتظار الاعتماد'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : ''}
      `
    );
  }

  if (sectionKey === 'partners_custody') {
    const renderOnePartner = (label, m) => `
      <h3>👑 عهدة ${label} — الافتتاحي: ${fmtMoney(m.initialOpeningBalance)} | الصافي الحالي: ${fmtMoney(m.liveBalance)}</h3>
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
    `;
    return wrapSection(
      '👑 القسم 4: تسويات وأرصدة عهد الشركاء (عبد المنعم ووهدان)',
      `صافي عهدة عبد المنعم: ${fmtMoney(ctx.abCustody.liveBalance)} | صافي عهدة وهدان: ${fmtMoney(ctx.whCustody.liveBalance)}`,
      renderOnePartner('عبد المنعم', ctx.abCustody) + renderOnePartner('وهدان', ctx.whCustody)
    );
  }

  if (sectionKey === 'admin_custody') {
    const adm = ctx.adminCustody;
    const txs = (adm.unsettledTxs || []).slice(-45);
    const loans = ctx.followup.workerLoans || [];
    const curMonth = todayStr().slice(0, 7);
    const monthStart = `${curMonth}-01`;
    const workerEntRows = (Array.isArray(adm.workerSummaries) ? adm.workerSummaries : [])
      .filter(w => w && (w.active || Number(w.daysWorked || 0) > 0 || Number(w.totalOvertimeAmount || 0) > 0 || Number(w.totalBonus || 0) > 0 || Number(w.totalDeductions || 0) > 0))
      .map(w => {
        const earnedBase = +Number(w.totalDailyWages || 0).toFixed(2);
        const otAmt = +Number(w.totalOvertimeAmount || 0).toFixed(2);
        const bonusAmt = +Number(w.totalBonus || 0).toFixed(2);
        // earnedBase (totalDailyWages) already reflects actual worked hours (shortage deducted inside daily wage),
        // so deductions shown here must match netPayableFromTimesheetOnly exactly (absence/penalties + manual advances + paidFromCustody)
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

    return wrapSection(
      '💼 القسم 5: عهدة المدير الإداري + مستحقات العمال من أول الشهر حتى اليوم + قروض العمال',
      `صافي عهدة الإداري: ${fmtMoney(adm.currentCustodyBalance || 0)} | إجمالي مستحقات العمال (${monthStart} ⬅ ${todayStr()}): ${fmtMoney(totNetToDate)} | قروض العمال: ${fmtMoney(ctx.followup.totalLoansRemaining)}`,
      `
        <h3>👷 كشف مستحقات العمال التراكمية من أول الشهر (${monthStart}) حتى تاريخ النسخة (${todayStr()}) — (${workerEntRows.length} عامل):</h3>
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>#</th>
              <th>اسم العامل</th>
              <th>الوظيفة</th>
              <th>أيام الحضور</th>
              <th>أجر الأيام (+)</th>
              <th>الإضافي (س / ج.م)</th>
              <th>حوافز (+)</th>
              <th>خصومات / منصرف (−)</th>
              <th>صافي المستحق حتى اليوم</th>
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
                <td colspan="3" style="text-align:center;">الإجمالي (${workerEntRows.length} عامل)</td>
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

        <h3>💼 حركات عهدة المدير الإداري والهوالك المفتوحة (${txs.length} حركة — الصافي الآن: ${fmtMoney(adm.currentCustodyBalance || 0)}):</h3>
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
        </table>

        ${loans.length > 0 ? `
          <h3>💳 قروض العمال المتبقية (${loans.length} عامل — الإجمالي: ${fmtMoney(ctx.followup.totalLoansRemaining)}):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>العامل</th><th>إجمالي القرض</th><th>المسدد</th><th>المتبقي عليه</th></tr></thead>
            <tbody>
              ${loans.map(l => `<tr><td style="text-align:right;"><strong>${l.workerName}</strong></td><td>${fmtMoney(l.totalLoaned)}</td><td>${fmtMoney(l.totalRepaid)}</td><td><strong>${fmtMoney(l.remaining)}</strong></td></tr>`).join('')}
            </tbody>
          </table>
        ` : ''}
      `
    );
  }

  if (sectionKey === 'clients') {
    const rows = ctx.clientRows;
    const pendingChecks = (Array.isArray(state?.checksUnderCollection) ? state.checksUnderCollection : [])
      .filter(c => c && c.status !== 'collected' && c.status !== 'bounced' && c.status !== 'cancelled');
    return wrapSection(
      '👤 القسم 6: حسابات ومديونيات جميع العملاء والموردين + الشيكات تحت التحصيل',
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
        </table>

        ${pendingChecks.length > 0 ? `
          <h3>📝 الشيكات تحت التحصيل (${pendingChecks.length} شيك — الإجمالي: ${fmtMoney(ctx.clientsSummary.pendingChecksTotal)}):</h3>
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
          </table>
        ` : ''}
      `
    );
  }

  if (sectionKey === 'warehouses') {
    const thks = typeof getSortedThicknesses === 'function' ? getSortedThicknesses() : (state?.catalog?.thicknesses || []);
    const grades = Array.isArray(state?.catalog?.grades) ? state.catalog.grades : [];
    const containers = (Array.isArray(state?.logContainers) ? state.logContainers : []).filter(Boolean);
    const spareParts = (Array.isArray(state?.spareParts) ? state.spareParts : []).filter(Boolean);

    return wrapSection(
      '🪵 القسم 7: أرصدة المخازن الكاملة (القشرة التامة + الجذوع الخام + قطع الغيار)',
      `القشرة التامة: ${fmtNum(ctx.veneerSummary.totalSheets, 0)} فرخ (${fmtNum(ctx.veneerSummary.totalVolumeM3, 3)} م³) — القيمة: ${fmtMoney(ctx.veneerSummary.totalValue)} | الجذوع الخام: ${fmtNum(ctx.rawLogsM3, 2)} م³`,
      `
        <h3>🪵 مصفوفة رصيد مخزن القشرة التامة (عدد الأفرخ حسب التخانة × الجودة):</h3>
        <table class="pdf-report-table">
          <thead>
            <tr>
              <th>التخانة والاتجاه</th>
              ${grades.map(g => `<th>${g.code || g.name}</th>`).join('')}
              <th>إجمالي الأفرخ</th>
            </tr>
          </thead>
          <tbody>
            ${thks.map(t => {
              let rowSum = 0;
              const cells = grades.map(g => {
                const cnt = typeof getAvailableSheetsInCell === 'function'
                  ? Number(getAvailableSheetsInCell(t.id, t.mm, t.direction, g.id) || 0)
                  : 0;
                rowSum += cnt;
                return `<td>${cnt > 0 ? `<strong>${fmtNum(cnt, 0)}</strong>` : '—'}</td>`;
              }).join('');
              if (rowSum === 0) return '';
              return `<tr><td style="text-align:right;"><strong>${t.mm} مم (${t.direction === 'sada' ? 'سدا' : 'قص'})</strong></td>${cells}<td style="background:#f0fdf4;"><strong>${fmtNum(rowSum, 0)}</strong></td></tr>`;
            }).join('') || '<tr><td colspan="8">لا يوجد رصيد قشرة حالياً</td></tr>'}
          </tbody>
        </table>

        ${containers.length > 0 ? `
          <h3>🌲 حاويات ورسائل الخشب الخام (${containers.length} حاوية):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>رقم الحاوية / الرسالة</th><th>المورد / المنشأ</th><th>التاريخ</th><th>الكمية (م³)</th><th>الحالة</th></tr></thead>
            <tbody>
              ${containers.slice(0, 35).map(c => `
                <tr>
                  <td><strong>${c.containerNumber || c.code || '—'}</strong></td>
                  <td style="text-align:right;">${c.supplierName || c.origin || '—'}</td>
                  <td>${c.arrivalDate || c.date || '—'}</td>
                  <td><strong>${fmtNum(c.remainingVolumeM3 ?? c.volumeM3 ?? c.totalVolumeM3 ?? 0, 2)} م³</strong></td>
                  <td>${c.status || 'بالمخزن'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : ''}

        ${spareParts.length > 0 ? `
          <h3>⚙️ مخزن قطع الغيار والمستلزمات (${spareParts.length} صنف):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>الصنف</th><th>الكمية المتاحة</th><th>الوحدة</th><th>حد إعادة الطلب</th></tr></thead>
            <tbody>
              ${spareParts.slice(0, 30).map(sp => `<tr><td style="text-align:right;"><strong>${sp.name}</strong></td><td><strong>${fmtNum(sp.quantity || 0, 2)}</strong></td><td>${sp.unit || 'قطعة'}</td><td>${fmtNum(sp.minThreshold || 0, 0)}</td></tr>`).join('')}
            </tbody>
          </table>
        ` : ''}
      `
    );
  }

  if (sectionKey === 'orders_quotes') {
    const allOrds = (Array.isArray(state?.productionOrders) ? state.productionOrders : []).filter(Boolean);
    const activeOrds = allOrds.filter(o => (o.stage || o.status) !== 'completed');
    const recentDone = allOrds.filter(o => (o.stage || o.status) === 'completed').slice(0, 25);
    const quotes = (Array.isArray(state?.priceQuotations) ? state.priceQuotations : []).filter(Boolean).slice(0, 25);

    return wrapSection(
      '📋 القسم 8: الطلبيات الجارية والمنفذة + سجل عروض الأسعار للعملاء',
      `طلبيات جارية: ${activeOrds.length} | أحدث المنفذة: ${recentDone.length} | عروض الأسعار: ${quotes.length}`,
      `
        <h3>⏳ الطلبيات وأوامر التجهيز الجارية (${activeOrds.length}):</h3>
        <table class="pdf-report-table">
          <thead><tr><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th><th>المرحلة</th></tr></thead>
          <tbody>
            ${activeOrds.map(o => `
              <tr>
                <td><strong>${o.orderNumber || '—'}</strong></td>
                <td>${o.date || o.createdAt || '—'}</td>
                <td style="text-align:right;"><strong>${o.clientName || '—'}</strong></td>
                <td>${fmtNum(o.totalSheets || 0, 0)}</td>
                <td><strong>${fmtMoney(o.finalAmount ?? o.totalAmount ?? 0)}</strong></td>
                <td>${o.stage || o.status || '—'}</td>
              </tr>
            `).join('') || '<tr><td colspan="6">لا توجد طلبيات مفتوحة حالياً</td></tr>'}
          </tbody>
        </table>

        <h3>✅ أحدث الطلبيات المنفذة (${recentDone.length}):</h3>
        <table class="pdf-report-table">
          <thead><tr><th>رقم الطلبية</th><th>التاريخ</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th></tr></thead>
          <tbody>
            ${recentDone.map(o => `
              <tr>
                <td><strong>${o.orderNumber || '—'}</strong></td>
                <td>${o.date || o.createdAt || '—'}</td>
                <td style="text-align:right;">${o.clientName || '—'}</td>
                <td>${fmtNum(o.totalSheets || 0, 0)}</td>
                <td><strong>${fmtMoney(o.finalAmount ?? o.totalAmount ?? 0)}</strong></td>
              </tr>
            `).join('') || '<tr><td colspan="5">لا توجد طلبيات منفذة</td></tr>'}
          </tbody>
        </table>

        ${quotes.length > 0 ? `
          <h3>📄 سجل عروض الأسعار للعملاء (${quotes.length}):</h3>
          <table class="pdf-report-table">
            <thead><tr><th>رقم العرض</th><th>التاريخ / الصلاحية</th><th>العميل</th><th>الأفرخ</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
            <tbody>
              ${quotes.map(q => `
                <tr>
                  <td><strong>${q.quoteNumber}</strong></td>
                  <td>${q.quoteDate} ⬅ ${q.validUntil}</td>
                  <td style="text-align:right;">${q.clientName}</td>
                  <td>${fmtNum(q.totalSheets || 0, 0)}</td>
                  <td><strong>${fmtMoney(q.grandTotal || 0)}</strong></td>
                  <td>${q.convertedOrderNumber ? `محوّل (${q.convertedOrderNumber})` : (q.status || 'معلق')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : ''}
      `
    );
  }

  // Section 9: Break-Even + Independent Follow-Up Ledgers (FX Vault, Sister Companies, Assets)
  const be = ctx.breakEven;
  const f = ctx.followup;
  return wrapSection(
    '⚖️ القسم 9: نقطة التعادل الشهرية + العملة الأجنبية والأصول والشركات الشقيقة',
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

      <h3>💶 كشف خزينة العملة الأجنبية:</h3>
      <table class="pdf-report-table">
        <thead><tr><th>العملة</th><th>صافي الرصيد بالعملة</th></tr></thead>
        <tbody>
          ${(f.fxSummaryList || []).map(x => `<tr><td><strong>${x.currency}</strong></td><td><strong>${fmtNum(x.netFx || 0, 2)} ${x.currency}</strong></td></tr>`).join('') || '<tr><td colspan="2">لا توجد أرصدة عملة أجنبية مسجلة</td></tr>'}
        </tbody>
      </table>

      <h3>🪵 الأصول والمشتريات الرأسمالية (${(f.assetTxs || []).length} بند — الإجمالي: ${fmtMoney(f.assetTotalOut || 0)}):</h3>
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>المستند</th></tr></thead>
        <tbody>
          ${(f.assetTxs || []).map(a => `<tr><td>${a.date || '—'}</td><td style="text-align:right;">${a.description || '—'}</td><td><strong>${fmtMoney(a.amount || 0)}</strong></td><td>${a.voucherNo || 'بدون'}</td></tr>`).join('') || '<tr><td colspan="4">لا توجد أصول مسجلة</td></tr>'}
        </tbody>
      </table>

      <h3>🏢 كشف الشركات الشقيقة (الصافي: ${fmtMoney(f.sisterNet || 0)}):</h3>
      <table class="pdf-report-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>منصرف (−)</th><th>وارد (+)</th></tr></thead>
        <tbody>
          ${(f.sisterTxs || []).map(t => `<tr><td>${t.date || '—'}</td><td style="text-align:right;">${t.description || '—'}</td><td>${t.direction === 'out' ? fmtMoney(t.amount) : '—'}</td><td>${t.direction === 'in' ? fmtMoney(t.amount) : '—'}</td></tr>`).join('') || '<tr><td colspan="4">لا توجد حركات شركات شقيقة</td></tr>'}
        </tbody>
      </table>
    `
  );
}

function collectUnifiedMasterBackupContext() {
  const followup = typeof computeIndependentFollowUpLedgers === 'function'
    ? computeIndependentFollowUpLedgers()
    : { bankAccountsSummary: [], totalBankNetBalance: 0, bankRows: [], workerLoans: [], totalLoansRemaining: 0, fxSummaryList: [], assetTxs: [], assetTotalOut: 0, sisterTxs: [], sisterNet: 0 };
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

  const inStockPallets = (Array.isArray(state?.pallets) ? state.pallets : []).filter(p => p && p.status === 'in_stock' && Number(p.sheetsCount || 0) > 0);
  const veneerSummary = {
    totalSheets: inStockPallets.reduce((s, p) => s + Number(p.sheetsCount || 0), 0),
    totalVolumeM3: +inStockPallets.reduce((s, p) => s + Number(p.volumeM3 || 0), 0).toFixed(3),
    totalValue: +inStockPallets.reduce((s, p) => s + Math.max(0, Number(p.totalValue || 0)), 0).toFixed(2)
  };
  const rawLogsM3 = +(Array.isArray(state?.rawMaterials) ? state.rawMaterials : [])
    .filter(r => r && r.unit === 'م³')
    .reduce((s, r) => s + Number(r.quantity || 0), 0).toFixed(2);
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
    acctTreasury,
    abCustody,
    whCustody,
    adminCustody,
    breakEven,
    veneerSummary,
    rawLogsM3,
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
  const combinedHtml = selectedKeys.map((k, idx) => `
    <div style="${idx > 0 ? 'margin-top:16px;page-break-before:always;break-before:page;' : ''}">
      ${buildMasterBackupSectionHtml(k, ctx)}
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
  if (progText) progText.textContent = '⏳ جاري تجهيز محرك الـ PDF وتجميع البيانات...';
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

    const pageW = 210;
    const pageH = 297;
    const marginMm = 4.5;
    const availW = pageW - marginMm * 2;
    const availH = pageH - marginMm * 2;
    let totalPdfPagesAdded = 0;

    for (let sIdx = 0; sIdx < selectedKeys.length; sIdx++) {
      const sKey = selectedKeys[sIdx];
      const secMeta = MASTER_BACKUP_SECTIONS.find(s => s.key === sKey) || { title: sKey };
      const pct = Math.max(10, Math.round(((sIdx + 0.35) / selectedKeys.length) * 92));
      if (progText) progText.textContent = `⏳ جاري تجهيز القسم (${sIdx + 1} من ${selectedKeys.length}): ${secMeta.title}...`;
      if (progBar) progBar.style.width = `${pct}%`;
      await new Promise(r => setTimeout(r, 30));

      const holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:780px;background:#fff;direction:rtl;color:#000;';
      holder.innerHTML = buildMasterBackupSectionHtml(sKey, ctx);
      document.body.appendChild(holder);

      let canvas = null;
      try {
        canvas = await captureReportElementToCenteredCanvas(holder, false);
      } catch (secErr) {
        console.warn('Section capture warning:', sKey, secErr);
      } finally {
        try { holder.remove(); } catch (_) {}
      }
      if (!canvas || !canvas.width || !canvas.height) continue;

      const imgW = canvas.width;
      const imgH = canvas.height;
      const pageMaxSourceH = Math.max(100, Math.floor(imgW * (availH / availW)));

      if (imgH <= pageMaxSourceH * 1.08) {
        if (totalPdfPagesAdded > 0) pdfObj.addPage();
        let drawW = availW;
        let drawH = +(drawW * (imgH / imgW)).toFixed(2);
        if (drawH > availH) {
          drawH = availH;
          drawW = +(drawH * (imgW / imgH)).toFixed(2);
        }
        const offsetX = +((pageW - drawW) / 2).toFixed(2);
        pdfObj.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', offsetX, marginMm, drawW, drawH, undefined, 'FAST');
        totalPdfPagesAdded++;
      } else {
        let curY = 0;
        const c2d = canvas.getContext('2d');
        let safetyLoops = 0;
        while (curY < imgH - 8 && safetyLoops < 40) {
          safetyLoops++;
          let sliceH = Math.min(pageMaxSourceH, imgH - curY);
          if (curY + sliceH < imgH && c2d) {
            try {
              const searchRange = Math.min(80, Math.floor(sliceH * 0.15));
              const scanStart = Math.max(curY + 40, curY + sliceH - searchRange);
              const scanLen = Math.max(1, (curY + sliceH) - scanStart);
              const strip = c2d.getImageData(0, scanStart, imgW, scanLen).data;
              for (let r = scanLen - 1; r >= 0; r--) {
                let isWhite = true;
                const rOff = r * imgW * 4;
                for (let x = 32; x < imgW - 32; x += 4) {
                  const i = rOff + x * 4;
                  if (strip[i] < 245 || strip[i + 1] < 245 || strip[i + 2] < 245) {
                    isWhite = false;
                    break;
                  }
                }
                if (isWhite) {
                  const candidateH = (scanStart + r) - curY;
                  if (candidateH >= 60) sliceH = candidateH;
                  break;
                }
              }
            } catch (_) {}
          }
          sliceH = Math.max(20, Math.min(imgH - curY, sliceH));
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = imgW;
          sliceCanvas.height = sliceH;
          const sCtx = sliceCanvas.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#ffffff';
            sCtx.fillRect(0, 0, imgW, sliceH);
            sCtx.drawImage(canvas, 0, curY, imgW, sliceH, 0, 0, imgW, sliceH);
          }
          if (totalPdfPagesAdded > 0) pdfObj.addPage();
          const drawW = availW;
          const drawH = Math.min(availH, +(drawW * (sliceH / imgW)).toFixed(2));
          pdfObj.addImage(sliceCanvas.toDataURL('image/jpeg', 0.88), 'JPEG', marginMm, marginMm, drawW, drawH, undefined, 'FAST');
          totalPdfPagesAdded++;
          curY += sliceH;
        }
      }
    }

    if (totalPdfPagesAdded === 0) {
      throw new Error('لم يتم توليد أي صفحات من الأقسام المحددة');
    }

    if (progBar) progBar.style.width = '100%';
    if (progText) progText.textContent = `✅ تم تجهيز ملف الـ PDF الشامل (${totalPdfPagesAdded} صفحة) — جاري التنزيل على جهازك الآن...`;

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
