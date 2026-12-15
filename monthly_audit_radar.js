// ============================================================================
// MONTHLY DATA ENTRY & COMPLETENESS AUDIT RADAR (رادار اكتمال البيانات ومتابعة المستخدمين الشهري — v232)
// Access: Partners (عبد المنعم ووهدان) + Accounts Manager (مدير الحسابات) ONLY
// Official Holidays Management: Partners ONLY (عبد المنعم ووهدان)
// Rule: NO weekly day-off exemptions (7 days/week required for Timesheet, including Fridays & Holidays for factory guards!).
//       Official holidays defined by Partners only exempt Veneer Production / Log Processing — NEVER Timesheet!
// ============================================================================

let _monthlyAuditSelectedYm = '';
let _monthlyAuditActiveSubTab = 'missing'; // 'missing' | 'users' | 'calendar' | 'holidays'

function canAccessMonthlyAuditRadar(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accounts_manager' || user.id === 'u-3');
}

function canManageOfficialHolidays(user = currentUser) {
  return Boolean(user && typeof isFullAdmin === 'function' && isFullAdmin(user));
}

function getOfficialHolidaysList() {
  const arr = Array.isArray(state?.factoryInfo?.officialHolidays) ? state.factoryInfo.officialHolidays : [];
  return arr
    .filter(h => h && h.id && h.fromDate && h.toDate)
    .slice()
    .sort((a, b) => String(b.fromDate).localeCompare(String(a.fromDate)));
}

function getOfficialHolidayForDate(ymd) {
  if (!ymd) return null;
  const d = String(ymd).slice(0, 10);
  return getOfficialHolidaysList().find(h => d >= String(h.fromDate).slice(0, 10) && d <= String(h.toDate).slice(0, 10)) || null;
}

function addOfficialHolidayByPartner(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canManageOfficialHolidays(currentUser)) {
    alert('⛔ تحديد أو تعديل العطلات الرسمية حصري للشركاء فقط (م. عبد المنعم وم. وهدان).');
    return;
  }
  const name = (document.getElementById('mar-hol-name')?.value || '').trim();
  const fromDate = (document.getElementById('mar-hol-from')?.value || '').trim();
  const toDate = (document.getElementById('mar-hol-to')?.value || '').trim();
  const notes = (document.getElementById('mar-hol-notes')?.value || '').trim();

  if (!name) { alert('⚠️ يرجى كتابة اسم العطلة الرسمية (مثال: إجازة عيد الفطر المبارك).'); return; }
  if (!fromDate || !toDate) { alert('⚠️ يرجى تحديد تاريخ بداية ونهاية العطلة.'); return; }
  if (toDate < fromDate) { alert('⚠️ تاريخ النهاية لا يمكن أن يكون قبل تاريخ البداية.'); return; }

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.officialHolidays = Array.isArray(state.factoryInfo.officialHolidays) ? state.factoryInfo.officialHolidays : [];
  state.factoryInfo.officialHolidays.push({
    id: typeof uid === 'function' ? uid('hol') : `hol-${Date.now()}`,
    name,
    fromDate,
    toDate,
    notes,
    createdBy: currentUser?.name || 'الشركاء',
    createdAt: now,
    updatedAt: now
  });
  state.factoryInfo.officialHolidaysUpdatedAt = now;

  saveState(`🌙👑 إضافة عطلة رسمية معتمدة (${name}: من ${fromDate} إلى ${toDate}) بواسطة ${currentUser?.name} — (يُعفى الإنتاج فقط وتظل الحراسة بالتايم شيت إلزامية)`);
  if (typeof showToast === 'function') showToast(`✅ تم حفظ العطلة الرسمية (${name}) بنجاح!`, 'success');
  openMonthlyAuditRadarModal(_monthlyAuditSelectedYm, 'holidays');
}

function deleteOfficialHolidayByPartner(holId) {
  if (!canManageOfficialHolidays(currentUser)) {
    alert('⛔ حذف العطلات الرسمية حصري للشركاء فقط (م. عبد المنعم وم. وهدان).');
    return;
  }
  const list = getOfficialHolidaysList();
  const target = list.find(h => h.id === holId);
  if (!target) return;
  if (!confirm(`👑🗑️ هل تريد حذف العطلة الرسمية «${target.name}» (${target.fromDate} ⬅ ${target.toDate})؟`)) return;

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.officialHolidays = list.filter(h => h.id !== holId);
  state.factoryInfo.officialHolidaysUpdatedAt = now;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(holId);

  saveState(`👑🗑️ حذف العطلة الرسمية (${target.name}: ${target.fromDate} ⬅ ${target.toDate}) بواسطة ${currentUser?.name}`);
  openMonthlyAuditRadarModal(_monthlyAuditSelectedYm, 'holidays');
}

function _marGetArabicDayName(ymd) {
  const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const dt = new Date(`${ymd}T12:00:00`);
  return isNaN(dt.getTime()) ? '' : days[dt.getDay()];
}

function _marGetDaysOfMonthUpToToday(ym) {
  const parts = String(ym || '').split('-');
  const y = Number(parts[0] || 2026);
  const m = Number(parts[1] || 1);
  const lastDay = new Date(y, m, 0).getDate();
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  const todayYm = today.slice(0, 7);
  const maxDay = (ym === todayYm) ? Math.min(lastDay, Number(today.slice(8, 10))) : (ym > todayYm ? 0 : lastDay);
  const days = [];
  for (let d = 1; d <= maxDay; d++) {
    const ymd = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({
      ymd,
      dayNum: d,
      dayName: _marGetArabicDayName(ymd),
      isToday: ymd === today,
      isCompletedDay: ymd < today,
      holiday: getOfficialHolidayForDate(ymd)
    });
  }
  return { days, lastDay, today, isCurrentMonth: ym === todayYm };
}

function _marNormalizeActorToUserId(rawName, usersList) {
  const s = String(rawName || '').trim();
  if (!s) return '';
  for (const u of usersList) {
    if (u && u.name && s === u.name) return u.id;
  }
  if (s.includes('عبد المنعم') || s.includes('عبدالمنعم') || s.includes('التنفيذي')) return 'u-1';
  if (s.includes('وهدان') || s.includes('المشروعات') || s.includes('وهدا')) return 'u-2';
  if (s.includes('مدير الحسابات')) return 'u-3';
  if (s.includes('المحاسب') || s.includes('محاسب')) return 'u-4';
  if (s.includes('الإداري') || s.includes('الاداري') || s.includes('إسلام') || s.includes('اسلام') || s.includes('الدير')) return 'u-5';
  if (s.includes('أمين المخزن') || s.includes('امين المخزن') || s.includes('المخازن')) return 'u-6';
  if (s.includes('التشغيل')) return 'u-7';
  if (s.includes('الاطلاع')) return 'u-8';
  return '';
}

function _marDaysAgo(isoOrYmd, todayYmd) {
  if (!isoOrYmd) return null;
  const d1 = new Date(`${String(isoOrYmd).slice(0, 10)}T12:00:00`);
  const d2 = new Date(`${String(todayYmd).slice(0, 10)}T12:00:00`);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

function computeMonthlyAuditRadarData(ymInput = '') {
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  const ym = /^\d{4}-\d{2}$/.test(String(ymInput || '').trim()) ? String(ymInput).trim() : today.slice(0, 7);
  const { days, lastDay, isCurrentMonth } = _marGetDaysOfMonthUpToToday(ym);
  const completedDays = days.filter(d => d.isCompletedDay);
  const nonHolidayCompletedDays = completedDays.filter(d => !d.holiday);
  const inMonth = (dt) => String(dt || '').slice(0, 7) === ym;

  // 1) Collect Day-by-Day coverage sets for the month
  const tsByDay = new Map();
  for (const e of (state?.workerTimesheetEntries || [])) {
    if (!e || !inMonth(e.date)) continue;
    const d = String(e.date).slice(0, 10);
    tsByDay.set(d, (tsByDay.get(d) || 0) + 1);
  }

  const prodByDay = new Map();
  const logRunByDay = new Map();
  for (const m of (state?.warehouseMovements || [])) {
    if (!m) continue;
    const d = String(m.date || m.updatedAt || '').slice(0, 10);
    if (!inMonth(d)) continue;
    const isProdIn = (m.warehouseType === 'finished_veneers' || m.warehouseType === 'finished') && m.direction === 'in' &&
      !String(m.movementCategory || '').includes('return');
    if (isProdIn) prodByDay.set(d, (prodByDay.get(d) || 0) + 1);
    const isLogOut = (m.warehouseType === 'raw_materials' || m.warehouseType === 'logs') && m.direction === 'out';
    if (isLogOut) logRunByDay.set(d, (logRunByDay.get(d) || 0) + 1);
  }
  for (const l of (state?.logItems || [])) {
    if (!l || l.status !== 'processed') continue;
    const d = String(l.processedDate || l.processedAt || l.updatedAt || '').slice(0, 10);
    if (inMonth(d)) logRunByDay.set(d, (logRunByDay.get(d) || 0) + 1);
  }

  const salesByDay = new Map();
  for (const f of (state?.financialTransactions || [])) {
    if (!f) continue;
    const d = String(f.date || f.updatedAt || '').slice(0, 10);
    if (inMonth(d)) salesByDay.set(d, (salesByDay.get(d) || 0) + 1);
  }
  for (const o of (state?.productionOrders || [])) {
    if (!o) continue;
    const d = String(o.date || o.createdAt || '').slice(0, 10);
    if (inMonth(d)) salesByDay.set(d, (salesByDay.get(d) || 0) + 1);
  }

  const adminCustByDay = new Map();
  for (const t of (state?.adminCustodyTransactions || [])) {
    if (!t) continue;
    const d = String(t.date || t.createdAt || '').slice(0, 10);
    if (inMonth(d)) adminCustByDay.set(d, (adminCustByDay.get(d) || 0) + 1);
  }

  const treasuryBankByDay = new Map();
  for (const t of (state?.accountsTreasuryTransactions || [])) {
    if (!t) continue;
    const d = String(t.date || t.createdAt || '').slice(0, 10);
    if (inMonth(d)) treasuryBankByDay.set(d, (treasuryBankByDay.get(d) || 0) + 1);
  }
  for (const t of (state?.companyBankDirectTransactions || [])) {
    if (!t) continue;
    const d = String(t.date || t.createdAt || '').slice(0, 10);
    if (inMonth(d)) treasuryBankByDay.set(d, (treasuryBankByDay.get(d) || 0) + 1);
  }
  for (const t of (state?.accountsManagerExpenses || [])) {
    if (!t) continue;
    const d = String(t.date || t.createdAt || '').slice(0, 10);
    if (inMonth(d)) treasuryBankByDay.set(d, (treasuryBankByDay.get(d) || 0) + 1);
  }

  const dailyRows = days.map(dayObj => {
    const d = dayObj.ymd;
    return {
      ...dayObj,
      tsCount: tsByDay.get(d) || 0,
      prodCount: prodByDay.get(d) || 0,
      logRunCount: logRunByDay.get(d) || 0,
      salesCount: salesByDay.get(d) || 0,
      adminCustCount: adminCustByDay.get(d) || 0,
      treasuryBankCount: treasuryBankByDay.get(d) || 0
    };
  });

  // 2) Core 10 Data Completeness Checks
  const checks = [];
  const pushCheck = (id, title, severity, statusLabel, ownerRole, detail, actionLabel = '', actionOnclick = '') => {
    checks.push({ id, title, severity, statusLabel, ownerRole, detail, actionLabel, actionOnclick });
  };

  // Check #1: Unpriced Log Shipments (0 EGP unitCost)
  const logRawMats = (state?.rawMaterials || []).filter(r => r && (r.shipmentKey || String(r.code || '').startsWith('RAW-LOG')));
  const unpricedShipments = logRawMats.filter(r => !(Number(r.unitCost || r.costPerUnit || 0) > 0));
  if (unpricedShipments.length > 0) {
    pushCheck(
      'unpriced_shipments',
      `تكلفة رسائل الجذوع المعتمدة (${unpricedShipments.length} رسالة بدون سعر)`,
      'critical',
      '🔴 ناقص حرج — يؤثر على تكلفة الإنتاج والمخزون',
      'مدير الحسابات / الشركاء',
      `الرسائل التي تكلفتها ما زالت 0 ج.م: ${unpricedShipments.map(r => `${r.code} (${r.name})`).join(' | ')}`,
      '💰 اعتماد التكلفة الآن',
      `closeModal(); openShipmentEntryCostEgpModal('${unpricedShipments[0].shipmentKey || ''}');`
    );
  } else {
    pushCheck(
      'unpriced_shipments',
      `تكلفة رسائل الجذوع المعتمدة (${logRawMats.length} رسائل)`,
      'ok',
      '🟢 مكتمل 100%',
      'مدير الحسابات / الشركاء',
      'جميع رسائل الجذوع الحالية معتمدة بتكلفتها الفعلية بالجنيه المصري.'
    );
  }

  // Check #2: Daily Worker Timesheet Coverage (ALL 7 days/week — ZERO exemptions, guards work on Fridays & Holidays!)
  const missingTsDays = completedDays.filter(d => (tsByDay.get(d.ymd) || 0) === 0);
  const coveredTsCompleted = completedDays.length - missingTsDays.length;
  if (missingTsDays.length > 0) {
    const missingStr = missingTsDays.map(d => `${d.ymd.slice(8)}/${d.ymd.slice(5, 7)} (${d.dayName}${d.holiday ? ' — ' + d.holiday.name : ''})`).join('، ');
    pushCheck(
      'missing_timesheet',
      `كشف التايم شيت اليومي (إلزامي 7 أيام/أسبوع شاملة الحراسة)`,
      'critical',
      `🔴 ناقص ${missingTsDays.length} يوم من ${completedDays.length}`,
      'المدير الإداري',
      `الأيام المكتملة بدون تايم شيت (تؤثر على تكلفة العمالة الشهرية): ${missingStr}`,
      '👷 فتح التايم شيت',
      `closeModal(); openAdminCustodyAndTimesheetWindowModal('timesheet');`
    );
  } else {
    pushCheck(
      'missing_timesheet',
      `كشف التايم شيت اليومي (${coveredTsCompleted}/${completedDays.length} يوم)`,
      'ok',
      '🟢 مكتمل 100%',
      'المدير الإداري',
      'تم تسجيل التايم شيت لكل الأيام المكتملة في الشهر بدون أي يوم ناقص (شامل الجمع والعطلات).'
    );
  }

  // Check #3: Pending Client Cash Handovers (Cash with Admin Manager or In Transit)
  const chM = typeof computeClientCashHandoverMetrics === 'function'
    ? computeClientCashHandoverMetrics()
    : { pendingCount: 0, pendingTotal: 0, withAdminCount: 0, inTransitCount: 0 };
  if (chM.pendingCount > 0) {
    pushCheck(
      'pending_cash_handovers',
      `حافظة تسليم تحصيلات العملاء للخزينة (${chM.pendingCount} حركة معلّقة)`,
      'critical',
      `🔴 نقدية لم تصل الخزينة بعد (${fmtMoney(chM.pendingTotal)})`,
      'المدير الإداري + مدير الحسابات',
      `يوجد ${chM.withAdminCount} حركة مع المدير الإداري و${chM.inTransitCount} حركة في الطريق بإجمالي ${fmtMoney(chM.pendingTotal)} بانتظار التسليم وتأكيد الاستلام في الخزينة.`,
      '💼➡️🏦 فتح حافظة التسليم',
      `closeModal(); openClientCashHandoverModal('pending');`
    );
  } else {
    pushCheck(
      'pending_cash_handovers',
      'حافظة تسليم تحصيلات العملاء للخزينة',
      'ok',
      '🟢 لا توجد نقدية معلّقة',
      'المدير الإداري + مدير الحسابات',
      'جميع تحصيلات السيارات المسجلة تم تسليمها وتأكيد استلامها بخزينة الشركة.'
    );
  }

  // Check #4: Monthly Core Fixed & Operating Expenses (P&L readiness)
  const monthOutflows = [
    ...(state?.accountsManagerExpenses || []).filter(x => x && inMonth(x.date)).map(x => `${x.categoryLabel || x.category || ''} ${x.description || x.notes || ''}`),
    ...(state?.accountsTreasuryTransactions || []).filter(x => x && x.direction === 'out' && inMonth(x.date)).map(x => `${x.analysisLabel || ''} ${x.description || ''}`),
    ...(state?.companyBankDirectTransactions || []).filter(x => x && x.direction === 'out' && inMonth(x.date)).map(x => `${x.categoryLabel || ''} ${x.description || x.notes || ''}`),
    ...(state?.adminCustodyTransactions || []).filter(x => x && x.direction === 'out' && inMonth(x.date)).map(x => `${x.categoryLabel || ''} ${x.notes || ''}`),
    ...(state?.partnerCustodyTransactions || []).filter(x => x && x.direction === 'out' && inMonth(x.date)).map(x => `${x.txTypeLabel || ''} ${x.description || ''}`)
  ];
  const hasRent = monthOutflows.some(txt => /إيجار|ايجار|rent/i.test(txt));
  const hasElec = monthOutflows.some(txt => /كهرباء|كهربا|مياه|مرافق|غاز|electricity/i.test(txt));
  const hasMgmtPayroll = monthOutflows.some(txt => /مرتب|رواتب|إدارة|اداره|ادارة|salary/i.test(txt));
  const trCountMonth = (state?.accountsTreasuryTransactions || []).filter(x => x && inMonth(x.date)).length;
  const bankCountMonth = (state?.companyBankDirectTransactions || []).filter(x => x && inMonth(x.date)).length;
  const missingFixed = [];
  if (!hasRent) missingFixed.push('إيجار المصنع');
  if (!hasElec) missingFixed.push('فواتير الكهرباء/المرافق');
  if (!hasMgmtPayroll) missingFixed.push('مرتبات الإدارة (للشهر)');
  if (bankCountMonth === 0) missingFixed.push('حركات البنوك المباشرة للشهر');

  if (trCountMonth === 0) {
    pushCheck(
      'monthly_treasury_expenses',
      `حركات خزينة مدير الحسابات والمصروفات الثابتة (${ym})`,
      'critical',
      '🔴 لم تُسجل أي حركة خزينة في هذا الشهر!',
      'مدير الحسابات / المحاسب',
      `عدد حركات خزينة مدير الحسابات في ${ym} = 0 حركة. النواقص المحتملة للـ P&L: ${missingFixed.join('، ') || 'لا يوجد'}.`,
      '🏦 فتح تسوية الخزينة',
      `closeModal(); openAccountsManagerBreakEvenWindowModal('treasury_settlement');`
    );
  } else if (missingFixed.length > 0) {
    pushCheck(
      'monthly_treasury_expenses',
      `اكتمال المصروفات الشهرية الأساسية لقائمة الأرباح (P&L)`,
      'warning',
      `🟡 مسجل ${trCountMonth} حركة خزينة + ${bankCountMonth} حركة بنك — راجع ${missingFixed.length} بنود`,
      'مدير الحسابات / المحاسب',
      `بنود شهرية لم يُرصد لها قيد صريح في ${ym} حتى الآن (طبيعي إذا لم يحن موعد صرفها بعد): ${missingFixed.join('، ')}.`,
      '📊 مراجعة P&L والخزينة',
      `closeModal(); openMonthlyPnlStatementModal('${ym}');`
    );
  } else {
    pushCheck(
      'monthly_treasury_expenses',
      `حركات الخزينة والمصروفات الثابتة (${trCountMonth} خزينة | ${bankCountMonth} بنك)`,
      'ok',
      '🟢 مكتمل',
      'مدير الحسابات / المحاسب',
      'تم تسجيل حركات الخزينة والبنوك وبنود الإيجار والمرافق ومرتبات الإدارة لهذا الشهر.'
    );
  }

  // Check #5: Daily Veneer Production & Log Serial Processing (7 days/week EXCEPT Partner-approved Official Holidays!)
  const missingProdAndLogDays = nonHolidayCompletedDays.filter(d =>
    (prodByDay.get(d.ymd) || 0) === 0 && (logRunByDay.get(d.ymd) || 0) === 0
  );
  if (missingProdAndLogDays.length > 0) {
    const mStr = missingProdAndLogDays.map(d => `${d.ymd.slice(8)}/${d.ymd.slice(5, 7)} (${d.dayName})`).join('، ');
    pushCheck(
      'missing_production_days',
      'إدخال الإنتاج اليومي وتشغيل سيريال الجذوع (باستثناء العطلات الرسمية المعتمدة)',
      'warning',
      `🟡 ${missingProdAndLogDays.length} يوم بدون حركة إنتاج أو تشغيل`,
      'أمين المخزن / مدير التشغيل / المدير الإداري',
      `أيام مكتملة ليست ضمن العطلات الرسمية ولم يُسجل فيها إنتاج قشرة ولا تشغيل جذوع: ${mStr} — (إذا كان المصنع متوقفاً لعطلة رسمية يمكن لأحد الشركاء إضافتها في تبويب العطلات الرسمية).`,
      '🏭 مراجعة المخازن والإنتاج',
      `closeModal(); setTab('warehouses');`
    );
  } else {
    pushCheck(
      'missing_production_days',
      'تغطية الإنتاج وتشغيل الجذوع اليومية',
      'ok',
      '🟢 مكتمل',
      'أمين المخزن / مدير التشغيل / المدير الإداري',
      'جميع أيام العمل المكتملة غير العطلات الرسمية مسجل بها حركات إنتاج أو تشغيل جذوع.'
    );
  }

  // Check #6: Overdue Checks Under Collection
  const overdueChecks = (state?.checksUnderCollection || []).filter(c =>
    c && c.status !== 'collected' && c.status !== 'bounced' && c.status !== 'returned' &&
    String(c.dueDate || '') <= today
  );
  if (overdueChecks.length > 0) {
    const ovSum = overdueChecks.reduce((s, c) => s + Number(c.amount || 0), 0);
    pushCheck(
      'overdue_checks',
      `الشيكات المستحقة تحت التحصيل (${overdueChecks.length} شيك)`,
      'critical',
      `🔴 متأخرة/مستحقة بإجمالي ${fmtMoney(ovSum)}`,
      'المحاسب / مدير الحسابات',
      overdueChecks.slice(0, 5).map(c => `شيك #${c.checkNumber} (${c.clientName}: ${fmtMoney(c.amount)} — استحقاق ${c.dueDate})`).join(' | '),
      '📝 فتح الشيكات',
      `closeModal(); setTab('accounting');`
    );
  } else {
    pushCheck(
      'overdue_checks',
      'الشيكات المستحقة تحت التحصيل',
      'ok',
      '🟢 لا توجد شيكات متأخرة',
      'المحاسب / مدير الحسابات',
      'لا توجد شيكات مستحقة التاريخ لم يتم تحصيلها.'
    );
  }

  // Check #7: Open / Undispatched Orders & Pending Approvals
  const openOrders = (state?.productionOrders || []).filter(o => o && o.stage !== 'completed' && o.status !== 'completed' && o.stage !== 'cancelled');
  if (openOrders.length > 0) {
    const waitExec = openOrders.filter(o => o.stage === 'pending_executive' || o.stage === 'draft').length;
    const waitAcct = openOrders.filter(o => o.stage === 'pending_accountant_release' || o.stage === 'warehouse_approved').length;
    const waitCar = openOrders.filter(o => o.stage === 'ready_for_car_dispatch').length;
    pushCheck(
      'open_orders',
      `الطلبيات المفتوحة وأذون التحميل المعلقة (${openOrders.length} طلبية)`,
      'warning',
      `🟡 ${waitExec} بانتظار الشركاء | ${waitAcct} بانتظار المحاسب | ${waitCar} بانتظار تحميل سيارة`,
      'الشركاء / المحاسب / أمين المخزن',
      `الطلبيات المفتوحة: ${openOrders.slice(0, 6).map(o => `${o.orderNumber} (${o.clientName})`).join('، ')}${openOrders.length > 6 ? '...' : ''}`,
      '✅ فتح أذون الصرف',
      `closeModal(); setTab('approvals');`
    );
  } else {
    pushCheck(
      'open_orders',
      'الطلبيات المفتوحة وأذون التحميل',
      'ok',
      '🟢 لا توجد طلبيات معلقة',
      'الشركاء / المحاسب / أمين المخزن',
      'جميع طلبيات العملاء مكتملة ومصروفة بالكامل.'
    );
  }

  // Check #8: Unapproved Closed Settlements & Aging Open Settlements (>15 days)
  const unapprovedTr = (state?.accountsTreasurySettlements || []).filter(s => s && !s.isPartnerApproved);
  const unapprovedAdm = (state?.adminCustodySettlements || []).filter(s => s && !s.isPartnerApproved);
  const unapprovedPrt = (state?.partnerCustodySettlements || []).filter(s => s && !s.isPartnerApproved);
  const totalUnapprovedSet = unapprovedTr.length + unapprovedAdm.length + unapprovedPrt.length;
  const oldestOpenTr = (state?.accountsTreasuryTransactions || []).filter(t => t && !t.isSettled && t.date).map(t => t.date).sort()[0] || '';
  const openTrAge = oldestOpenTr ? _marDaysAgo(oldestOpenTr, today) : 0;

  if (totalUnapprovedSet > 0 || openTrAge > 15) {
    const partsMsg = [];
    if (totalUnapprovedSet > 0) partsMsg.push(`${totalUnapprovedSet} تسوية مقفلة بانتظار اعتماد أحد الشريكين (${unapprovedTr.length} خزينة / ${unapprovedAdm.length} إداري / ${unapprovedPrt.length} شركاء)`);
    if (openTrAge > 15) partsMsg.push(`تسوية خزينة مدير الحسابات الجارية مفتوحة منذ ${openTrAge} يوماً (أقدم حركة ${oldestOpenTr}) — يُنصح بتقفيلها دورياً`);
    pushCheck(
      'settlements_status',
      'تقفيل واعتماد التسويات الدورية (الخزينة والعهد)',
      'warning',
      '🟡 يحتاج مراجعة / اعتماد',
      'مدير الحسابات / المدير الإداري / الشركاء',
      partsMsg.join(' — '),
      '⚖️ فتح التسويات',
      `closeModal(); openAccountsManagerBreakEvenWindowModal('treasury_settlement');`
    );
  } else {
    pushCheck(
      'settlements_status',
      'تقفيل واعتماد التسويات الدورية',
      'ok',
      '🟢 منتظمة ومعتمدة',
      'مدير الحسابات / المدير الإداري / الشركاء',
      'جميع التسويات المقفلة معتمدة من الشركاء والتسوية الجارية ضمن النطاق الدوري الطبيعي.'
    );
  }

  // Check #9: Partner Salary Parity
  const parityStatus = typeof computePartnerSalaryParityStatus === 'function' ? computePartnerSalaryParityStatus() : { hasAlert: false };
  if (parityStatus && parityStatus.hasAlert) {
    pushCheck(
      'partner_parity',
      'تعادل جاري الشركاء (رواتب الشركاء)',
      'warning',
      `🟡 يوجد فرق غير متعادل (${fmtMoney(parityStatus.diffAmount)})`,
      'مدير الحسابات / الشركاء',
      `${parityStatus.higherPartnerName} صرف زيادة قدرها ${fmtMoney(parityStatus.diffAmount)} مقارنة بـ ${parityStatus.lowerPartnerName} منذ تاريخ التفعيل — بانتظار إدخال المبلغ المقابل رسمياً.`,
      '⚖️ مراجعة الخزينة',
      `closeModal(); openAccountsManagerBreakEvenWindowModal('treasury_settlement');`
    );
  } else {
    pushCheck(
      'partner_parity',
      'تعادل جاري الشركاء (رواتب الشركاء)',
      'ok',
      '🟢 متعادل 100%',
      'مدير الحسابات / الشركاء',
      'مسحوبات جاري الشركاء متعادلة تماماً.'
    );
  }

  // 3) Per-User Monthly Activity & Accountability Breakdown (All 8 Users)
  const usersList = Array.isArray(state?.users) ? state.users : [];
  const userStatsMap = new Map();
  usersList.forEach(u => {
    if (!u) return;
    userStatsMap.set(u.id, {
      user: u,
      auditCount: 0,
      activeDays: new Set(),
      lastActionAt: '',
      lastActionText: '',
      duties: {
        treasuryEntries: 0,
        bankEntries: 0,
        shipmentCostsApproved: 0,
        ordersCreated: 0,
        ordersReleased: 0,
        clientFinTxs: 0,
        timesheetDays: 0,
        adminCustodyEntries: 0,
        carDispatches: 0,
        prodEntries: 0,
        logSerialsRun: 0,
        partnerApprovals: 0
      }
    });
  });

  const touchUser = (uidKey, isoOrDate, actionTxt = '') => {
    const rec = userStatsMap.get(uidKey);
    if (!rec) return;
    const dStr = String(isoOrDate || '');
    if (inMonth(dStr)) {
      rec.activeDays.add(dStr.slice(0, 10));
      if (!rec.lastActionAt || dStr > rec.lastActionAt) {
        rec.lastActionAt = dStr;
        if (actionTxt) rec.lastActionText = actionTxt;
      }
    }
  };

  for (const a of (state?.auditLogs || [])) {
    if (!a || !inMonth(a.timestamp || a.date)) continue;
    const uidKey = _marNormalizeActorToUserId(a.userName, usersList);
    const rec = userStatsMap.get(uidKey);
    if (!rec) continue;
    rec.auditCount++;
    touchUser(uidKey, a.timestamp || a.date, a.action || '');
  }

  // Attribute actual data records in month `ym` to each user
  for (const t of (state?.accountsTreasuryTransactions || [])) {
    if (!t || !inMonth(t.date)) continue;
    const k = _marNormalizeActorToUserId(t.createdBy, usersList);
    if (userStatsMap.has(k)) { userStatsMap.get(k).duties.treasuryEntries++; touchUser(k, t.updatedAt || t.date); }
  }
  for (const t of (state?.companyBankDirectTransactions || [])) {
    if (!t || !inMonth(t.date)) continue;
    const k = _marNormalizeActorToUserId(t.createdBy, usersList);
    if (userStatsMap.has(k)) { userStatsMap.get(k).duties.bankEntries++; touchUser(k, t.updatedAt || t.date); }
  }
  const shpMeta = state?.factoryInfo?.shipmentCostMeta || {};
  Object.values(shpMeta).forEach(m => {
    if (!m || !inMonth(m.entryCostUpdatedAt || m.updatedAt)) return;
    const k = _marNormalizeActorToUserId(m.entryCostUpdatedBy || m.updatedBy, usersList);
    if (userStatsMap.has(k)) { userStatsMap.get(k).duties.shipmentCostsApproved++; touchUser(k, m.entryCostUpdatedAt || m.updatedAt); }
  });
  for (const o of (state?.productionOrders || [])) {
    if (!o) continue;
    if (inMonth(o.date || o.createdAt)) {
      const kReq = _marNormalizeActorToUserId(o.requestedBy, usersList);
      if (userStatsMap.has(kReq)) { userStatsMap.get(kReq).duties.ordersCreated++; touchUser(kReq, o.createdAt || o.date); }
    }
    if (inMonth(o.accountantReleaseAt)) {
      const kRel = _marNormalizeActorToUserId(o.accountantReleaseBy, usersList);
      if (userStatsMap.has(kRel)) { userStatsMap.get(kRel).duties.ordersReleased++; touchUser(kRel, o.accountantReleaseAt); }
    }
    if (inMonth(o.executiveApprovedAt)) {
      const kEx = _marNormalizeActorToUserId(o.executiveApprovedBy, usersList);
      if (userStatsMap.has(kEx)) { userStatsMap.get(kEx).duties.partnerApprovals++; touchUser(kEx, o.executiveApprovedAt); }
    }
    for (const c of (o.carDispatches || [])) {
      if (c && inMonth(c.dispatchDate || c.dispatchedAt)) {
        const kCar = _marNormalizeActorToUserId(c.dispatchedBy, usersList);
        if (userStatsMap.has(kCar)) { userStatsMap.get(kCar).duties.carDispatches++; touchUser(kCar, c.dispatchedAt || c.dispatchDate); }
      }
    }
  }
  for (const f of (state?.financialTransactions || [])) {
    if (!f || !inMonth(f.date)) continue;
    const k = _marNormalizeActorToUserId(f.createdBy, usersList);
    if (userStatsMap.has(k)) { userStatsMap.get(k).duties.clientFinTxs++; touchUser(k, f.updatedAt || f.date); }
  }
  // Timesheet days attributed to Admin Manager (or whoever entered them)
  const tsDaysByUser = new Map();
  for (const e of (state?.workerTimesheetEntries || [])) {
    if (!e || !inMonth(e.date)) continue;
    const k = _marNormalizeActorToUserId(e.createdBy || e.updatedBy || 'المدير الإداري', usersList) || 'u-5';
    if (!tsDaysByUser.has(k)) tsDaysByUser.set(k, new Set());
    tsDaysByUser.get(k).add(String(e.date).slice(0, 10));
    touchUser(k, e.updatedAt || e.date);
  }
  tsDaysByUser.forEach((setObj, k) => {
    if (userStatsMap.has(k)) userStatsMap.get(k).duties.timesheetDays = setObj.size;
  });

  for (const t of (state?.adminCustodyTransactions || [])) {
    if (!t || !inMonth(t.date)) continue;
    const k = _marNormalizeActorToUserId(t.createdBy, usersList) || 'u-5';
    if (userStatsMap.has(k)) { userStatsMap.get(k).duties.adminCustodyEntries++; touchUser(k, t.updatedAt || t.date); }
  }
  for (const m of (state?.warehouseMovements || [])) {
    if (!m || !inMonth(m.date || m.updatedAt)) continue;
    const k = _marNormalizeActorToUserId(m.performedBy, usersList);
    if (userStatsMap.has(k)) {
      if ((m.warehouseType === 'finished_veneers' || m.warehouseType === 'finished') && m.direction === 'in') {
        userStatsMap.get(k).duties.prodEntries++;
      } else if ((m.warehouseType === 'raw_materials' || m.warehouseType === 'logs') && m.direction === 'out') {
        userStatsMap.get(k).duties.logSerialsRun++;
      }
      touchUser(k, m.updatedAt || m.date);
    }
  }

  const userRows = Array.from(userStatsMap.values()).map(rec => {
    const u = rec.user;
    const d = rec.duties;
    const daysSinceLast = isCurrentMonth ? _marDaysAgo(rec.lastActionAt, today) : null;
    const summaryParts = [];
    let statusKey = 'ok';
    let statusLabel = '🟢 منتظم';
    let missingNote = 'لا توجد نواقص ملحوظة';

    if (u.id === 'u-3' || u.roleKey === 'accounts_manager') {
      summaryParts.push(`خزينة: ${d.treasuryEntries}`, `بنوك: ${d.bankEntries}`, `اعتماد تكاليف رسائل: ${d.shipmentCostsApproved}`);
      if (unpricedShipments.length > 0 || chM.pendingCount > 0 || trCountMonth === 0) {
        statusKey = 'critical';
        statusLabel = '🔴 عليه نواقص مطلوبة';
        const miss = [];
        if (unpricedShipments.length > 0) miss.push(`اعتماد تكلفة ${unpricedShipments.length} رسالة جذوع`);
        if (chM.pendingCount > 0) miss.push(`استلام ${chM.pendingCount} حافظة نقدية عملاء`);
        if (trCountMonth === 0) miss.push('إدخال حركات الخزينة للشهر');
        missingNote = miss.join(' + ');
      } else if (missingFixed.length > 0 || (daysSinceLast !== null && daysSinceLast >= 3)) {
        statusKey = 'warning';
        statusLabel = '🟡 متابعة مطلوبة';
        missingNote = (daysSinceLast >= 3 ? `آخر إدخال منذ ${daysSinceLast} يوم — ` : '') + (missingFixed.length > 0 ? `راجع: ${missingFixed.join('، ')}` : '');
      }
    } else if (u.id === 'u-4' || u.roleKey === 'accountant') {
      summaryParts.push(`طلبيات: ${d.ordersCreated}`, `اعتماد صرف: ${d.ordersReleased}`, `فواتير/تحصيل: ${d.clientFinTxs}`, `خزينة: ${d.treasuryEntries}`);
      if (overdueChecks.length > 0) {
        statusKey = 'critical';
        statusLabel = '🔴 شيكات مستحقة';
        missingNote = `${overdueChecks.length} شيك مستحق لم يُحصّل`;
      } else if (daysSinceLast !== null && daysSinceLast >= 3) {
        statusKey = 'warning';
        statusLabel = '🟡 متأخر في الإدخال';
        missingNote = `لم يسجل حركة منذ ${daysSinceLast} أيام`;
      }
    } else if (u.id === 'u-5' || u.roleKey === 'admin_manager') {
      summaryParts.push(`تايم شيت: ${d.timesheetDays}/${completedDays.length} يوم`, `عهدة: ${d.adminCustodyEntries}`, `سيارات: ${d.carDispatches}`, `تشغيل جذوع: ${d.logSerialsRun}`);
      if (missingTsDays.length > 0 || chM.withAdminCount > 0) {
        statusKey = 'critical';
        statusLabel = '🔴 عليه نواقص مطلوبة';
        const miss = [];
        if (missingTsDays.length > 0) miss.push(`${missingTsDays.length} يوم تايم شيت ناقص`);
        if (chM.withAdminCount > 0) miss.push(`تسليم ${fmtMoney(chM.withAdminTotal)} للخزينة`);
        missingNote = miss.join(' + ');
      }
    } else if (u.id === 'u-6' || u.roleKey === 'warehouse_keeper') {
      summaryParts.push(`إنتاج قشرة: ${d.prodEntries}`, `سيارات: ${d.carDispatches}`, `حركات سجل: ${rec.auditCount}`);
      if (missingProdAndLogDays.length >= 3) {
        statusKey = 'warning';
        statusLabel = '🟡 أيام بدون إدخال إنتاج';
        missingNote = `${missingProdAndLogDays.length} يوم عمل بدون إدخال إنتاج/تشغيل`;
      } else if (daysSinceLast !== null && daysSinceLast >= 3) {
        statusKey = 'warning';
        statusLabel = '🟡 غير نشط مؤخراً';
        missingNote = `آخر حركة منذ ${daysSinceLast} أيام`;
      }
    } else if (u.id === 'u-7' || u.roleKey === 'operations_manager') {
      summaryParts.push(`تشغيل جذوع: ${d.logSerialsRun}`, `إنتاج: ${d.prodEntries}`, `حركات سجل: ${rec.auditCount}`);
      if (rec.auditCount === 0 && d.logSerialsRun === 0 && d.prodEntries === 0) {
        statusKey = 'warning';
        statusLabel = '🟡 لم يسجل بيانات في الشهر';
        missingNote = 'لا توجد إدخالات مباشرة من حسابه هذا الشهر (يعتمد على المدير الإداري/أمين المخزن)';
      }
    } else if (u.id === 'u-1' || u.id === 'u-2') {
      summaryParts.push(`موافقات طلبيات: ${d.partnerApprovals}`, `حركات سجل: ${rec.auditCount}`);
      if (totalUnapprovedSet > 0) {
        statusKey = 'warning';
        statusLabel = '🟡 تسويات بانتظار الاعتماد';
        missingNote = `${totalUnapprovedSet} تسوية مقفلة بانتظار اعتماد شريك`;
      }
    } else {
      summaryParts.push(`حركات: ${rec.auditCount}`);
      statusLabel = 'ℹ️ حساب اطلاع';
      missingNote = 'حساب متابعة واطلاع';
    }

    return {
      id: u.id,
      name: u.name,
      roleTitle: u.roleTitle || u.roleKey,
      auditCount: rec.auditCount,
      activeDaysCount: rec.activeDays.size,
      lastActionAt: rec.lastActionAt,
      daysSinceLast,
      dutiesSummary: summaryParts.join(' | '),
      statusKey,
      statusLabel,
      missingNote
    };
  });

  // Check #10: Inactive Operational Users Alert
  const inactiveCriticalUsers = userRows.filter(u =>
    ['u-3', 'u-4', 'u-5', 'u-6'].includes(u.id) &&
    ((isCurrentMonth && u.daysSinceLast !== null && u.daysSinceLast >= 3) || (!u.lastActionAt && completedDays.length >= 3))
  );
  if (inactiveCriticalUsers.length > 0) {
    pushCheck(
      'inactive_users',
      `انقطاع أو تأخر بعض المستخدمين عن الإدخال (${inactiveCriticalUsers.length} مستخدم)`,
      'warning',
      '🟡 متأخر عن الإدخال لأكثر من 3 أيام',
      inactiveCriticalUsers.map(u => u.name).join('، '),
      inactiveCriticalUsers.map(u => `${u.name}: ${u.lastActionAt ? `آخر إدخال ${u.lastActionAt.slice(0, 10)} (منذ ${u.daysSinceLast} يوم)` : 'لا توجد أي حركة في هذا الشهر!'}`).join(' | ')
    );
  } else {
    pushCheck(
      'inactive_users',
      'انتظام دخول وإدخال المستخدمين الأساسيين',
      'ok',
      '🟢 جميع المسؤولين نشطون',
      'فريق التشغيل والحسابات',
      'جميع المستخدمين التنفيذيين (مدير الحسابات، المحاسب، المدير الإداري، أمين المخزن) لديهم نشاط حديث.'
    );
  }

  // Compute overall completeness score (0 - 100%)
  const criticalCount = checks.filter(c => c.severity === 'critical').length;
  const warningCount = checks.filter(c => c.severity === 'warning').length;
  const okCount = checks.filter(c => c.severity === 'ok').length;
  const scorePct = checks.length > 0
    ? Math.max(0, Math.min(100, Math.round(((okCount * 1 + warningCount * 0.5) / checks.length) * 100)))
    : 100;

  // Sort checks: critical first, then warning, then ok
  const sevOrder = { critical: 0, warning: 1, ok: 2 };
  checks.sort((a, b) => (sevOrder[a.severity] ?? 9) - (sevOrder[b.severity] ?? 9));

  return {
    ym,
    today,
    lastDay,
    isCurrentMonth,
    totalElapsedDays: days.length,
    completedDaysCount: completedDays.length,
    coveredTsCompleted,
    missingTsCount: missingTsDays.length,
    missingProdAndLogCount: missingProdAndLogDays.length,
    checks,
    criticalCount,
    warningCount,
    okCount,
    scorePct,
    userRows,
    dailyRows,
    holidays: getOfficialHolidaysList()
  };
}

function getMonthlyAuditCriticalBadgeCount() {
  try {
    if (!canAccessMonthlyAuditRadar(currentUser)) return 0;
    const data = computeMonthlyAuditRadarData();
    return data.criticalCount;
  } catch (_) {
    return 0;
  }
}

function copyMonthlyAuditMissingSummaryToWhatsApp(ym = '') {
  const d = computeMonthlyAuditRadarData(ym || _monthlyAuditSelectedYm);
  const issues = d.checks.filter(c => c.severity !== 'ok');
  const lines = [
    `📊 *تقرير رادار اكتمال البيانات الشهرية — شهر ${d.ym}*`,
    `🏭 مصنع العاصمة للصناعات المتخصصة`,
    `✅ نسبة اكتمال البيانات: *${d.scorePct}%* (حرج: ${d.criticalCount} | متابعة: ${d.warningCount} | مكتمل: ${d.okCount})`,
    ``
  ];
  if (issues.length === 0) {
    lines.push(`🎉 جميع بيانات شهر ${d.ym} مكتملة 100% ولا توجد أي نواقص!`);
  } else {
    lines.push(`🚨 *البيانات الناقصة المطلوب استكمالها:*`);
    issues.forEach((c, idx) => {
      lines.push(`${idx + 1}. *${c.title}* [${c.ownerRole}]`);
      lines.push(`   • ${c.statusLabel}`);
      lines.push(`   • ${c.detail}`);
    });
  }
  const msg = encodeURIComponent(lines.join('\n'));
  window.open(`https://wa.me/?text=${msg}`, '_blank');
}

function openMonthlyAuditRadarModal(ymInput = '', subTab = '') {
  if (!canAccessMonthlyAuditRadar(currentUser)) {
    alert('⛔ رادار اكتمال البيانات الشهرية متاح للشركاء (م. عبد المنعم وم. وهدان) ومدير الحسابات فقط.');
    return;
  }
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  if (ymInput && /^\d{4}-\d{2}$/.test(ymInput)) {
    _monthlyAuditSelectedYm = ymInput;
  } else if (!_monthlyAuditSelectedYm) {
    _monthlyAuditSelectedYm = today.slice(0, 7);
  }
  if (subTab) _monthlyAuditActiveSubTab = subTab;

  const d = computeMonthlyAuditRadarData(_monthlyAuditSelectedYm);
  const canEditHol = canManageOfficialHolidays(currentUser);
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const scoreColor = d.scorePct >= 85 ? '#059669' : d.scorePct >= 60 ? '#d97706' : '#dc2626';

  const missingTabHtml = `
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${d.checks.map(c => {
        const borderCol = c.severity === 'critical' ? '#dc2626' : c.severity === 'warning' ? '#d97706' : '#059669';
        const bgCol = c.severity === 'critical' ? 'rgba(220,38,38,0.06)' : c.severity === 'warning' ? 'rgba(217,119,6,0.06)' : 'rgba(5,150,105,0.06)';
        return `
          <div style="background:${bgCol};border:1.5px solid ${borderCol};border-right:5px solid ${borderCol};border-radius:10px;padding:10px 13px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div style="flex:1;min-width:260px;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:0.93rem;color:var(--text-main);">${c.title}</strong>
                <span class="badge" style="background:${borderCol};color:#fff;font-weight:800;font-size:0.74rem;padding:2px 8px;">${c.statusLabel}</span>
                <span class="badge" style="background:#334155;color:#fff;font-weight:700;font-size:0.72rem;padding:2px 8px;">👤 المسؤول: ${c.ownerRole}</span>
              </div>
              <div style="font-size:0.81rem;color:var(--text-main);margin-top:5px;line-height:1.5;font-weight:700;">
                ${c.detail}
              </div>
            </div>
            ${c.actionLabel && c.actionOnclick ? `
              <div>
                <button type="button" class="btn btn-sm" style="background:${borderCol};color:#fff;font-weight:900;white-space:nowrap;" onclick="${c.actionOnclick}">
                  ${c.actionLabel}
                </button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;

  const usersTabHtml = `
    <div class="table-responsive">
      <table style="font-size:0.82rem;" data-no-auto-total="1">
        <thead>
          <tr>
            <th>المستخدم</th>
            <th>أيام النشاط</th>
            <th>آخر إدخال</th>
            <th>إجمالي الحركات</th>
            <th>تفصيل ما أدخله في ${d.ym}</th>
            <th>الحالة</th>
            <th>النواقص المطلوبة منه</th>
          </tr>
        </thead>
        <tbody>
          ${d.userRows.map(u => {
            const stBg = u.statusKey === 'critical' ? '#dc2626' : u.statusKey === 'warning' ? '#d97706' : '#059669';
            return `
              <tr>
                <td style="text-align:right;white-space:nowrap;">
                  <strong>${u.name}</strong>
                  <div style="font-size:0.7rem;color:var(--text-muted);">${u.roleTitle}</div>
                </td>
                <td style="font-weight:900;">${u.activeDaysCount} يوم</td>
                <td style="white-space:nowrap;font-size:0.76rem;">
                  ${u.lastActionAt
                    ? `<strong>${u.lastActionAt.slice(0, 10)}</strong>${u.daysSinceLast !== null ? `<br/><small style="color:${u.daysSinceLast >= 3 ? '#dc2626' : '#059669'};font-weight:800;">${u.daysSinceLast === 0 ? 'اليوم' : `منذ ${u.daysSinceLast} يوم`}</small>` : ''}`
                    : '<span style="color:#dc2626;font-weight:900;">لا يوجد إدخال!</span>'}
                </td>
                <td style="font-weight:900;">${u.auditCount}</td>
                <td style="text-align:right;font-size:0.76rem;font-weight:700;">${u.dutiesSummary}</td>
                <td><span class="badge" style="background:${stBg};color:#fff;font-weight:800;padding:3px 7px;white-space:nowrap;">${u.statusLabel}</span></td>
                <td style="text-align:right;font-size:0.76rem;font-weight:800;color:${u.statusKey === 'critical' ? '#dc2626' : u.statusKey === 'warning' ? '#b45309' : '#047857'};">${u.missingNote}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;

  const tsCoveredTotal = d.dailyRows.filter(r => r.tsCount > 0).length;
  const prodCoveredTotal = d.dailyRows.filter(r => r.prodCount > 0).length;
  const logCoveredTotal = d.dailyRows.filter(r => r.logRunCount > 0).length;
  const salesCoveredTotal = d.dailyRows.filter(r => r.salesCount > 0).length;
  const admCoveredTotal = d.dailyRows.filter(r => r.adminCustCount > 0).length;
  const trCoveredTotal = d.dailyRows.filter(r => r.treasuryBankCount > 0).length;

  const calendarTabHtml = `
    <div style="font-size:0.8rem;color:var(--text-muted);font-weight:800;margin-bottom:8px;">
      ℹ️ قاعدة المصنع: <strong>لا يوجد استثناء لأي يوم في الأسبوع (بما في ذلك الجمعة)</strong> — كشف التايم شيت إلزامي يومياً للحراسة والعمالة حتى في العطلات الرسمية، بينما تُعفى العطلات الرسمية المعتمدة من الشركاء من «إنتاج القشرة وتشغيل الجذوع» فقط.
    </div>
    <div class="table-responsive">
      <table style="font-size:0.8rem;" data-no-auto-total="1">
        <thead>
          <tr>
            <th>اليوم والتاريخ</th>
            <th>طبيعة اليوم</th>
            <th>⏱️ تايم شيت (إلزامي يومياً)</th>
            <th>🏭 إنتاج قشرة</th>
            <th>🪵 تشغيل جذوع</th>
            <th>💰 مبيعات / تحصيل</th>
            <th>💼 عهدة إداري</th>
            <th>🏦 خزينة / بنك</th>
          </tr>
        </thead>
        <tbody>
          ${d.dailyRows.map(r => {
            const tsBad = r.isCompletedDay && r.tsCount === 0;
            const prodBad = r.isCompletedDay && !r.holiday && r.prodCount === 0 && r.logRunCount === 0;
            const rowBg = r.holiday ? 'rgba(124,58,237,0.08)' : (tsBad ? 'rgba(220,38,38,0.08)' : (r.isToday ? 'rgba(2,132,199,0.08)' : ''));
            return `
              <tr style="background:${rowBg};">
                <td style="white-space:nowrap;font-weight:900;">${r.dayName} ${r.ymd}</td>
                <td>
                  ${r.holiday
                    ? `<span class="badge" style="background:#7c3aed;color:#fff;font-size:0.7rem;">🌙 ${r.holiday.name} (حراسة)</span>`
                    : r.isToday
                      ? `<span class="badge" style="background:#0284c7;color:#fff;font-size:0.7rem;">⏳ اليوم الجاري</span>`
                      : `<span style="color:var(--text-muted);font-weight:700;">يوم تشغيل</span>`}
                </td>
                <td style="font-weight:900;color:${r.tsCount > 0 ? '#059669' : (r.isToday ? '#0284c7' : '#dc2626')};">
                  ${r.tsCount > 0 ? `✅ (${r.tsCount} عامل)` : (r.isToday ? '⏳ جاري' : '❌ ناقص!')}
                </td>
                <td style="font-weight:800;color:${r.prodCount > 0 ? '#059669' : (r.holiday ? '#7c3aed' : (prodBad ? '#d97706' : 'var(--text-muted)'))};">
                  ${r.prodCount > 0 ? `✅ (${r.prodCount})` : (r.holiday ? '🌙 عطلة' : (r.isToday ? '⏳' : '—'))}
                </td>
                <td style="font-weight:800;color:${r.logRunCount > 0 ? '#059669' : (r.holiday ? '#7c3aed' : 'var(--text-muted)')};">
                  ${r.logRunCount > 0 ? `✅ (${r.logRunCount})` : (r.holiday ? '🌙 عطلة' : '—')}
                </td>
                <td style="font-weight:800;color:${r.salesCount > 0 ? '#0284c7' : 'var(--text-muted)'};">
                  ${r.salesCount > 0 ? `✅ (${r.salesCount})` : '—'}
                </td>
                <td style="font-weight:800;color:${r.adminCustCount > 0 ? '#b45309' : 'var(--text-muted)'};">
                  ${r.adminCustCount > 0 ? `✅ (${r.adminCustCount})` : '—'}
                </td>
                <td style="font-weight:800;color:${r.treasuryBankCount > 0 ? '#0f766e' : 'var(--text-muted)'};">
                  ${r.treasuryBankCount > 0 ? `✅ (${r.treasuryBankCount})` : '—'}
                </td>
              </tr>
            `;
          }).join('') || '<tr><td colspan="8" style="text-align:center;padding:16px;">لا توجد أيام منقضية في هذا الشهر بعد.</td></tr>'}
        </tbody>
        ${d.dailyRows.length > 0 ? `
          <tfoot>
            <tr style="background:rgba(15,118,110,0.12);font-weight:900;">
              <td colspan="2">إجمالي أيام التغطية (من ${d.dailyRows.length} يوم)</td>
              <td style="color:${d.missingTsCount > 0 ? '#dc2626' : '#059669'};">${tsCoveredTotal} / ${d.dailyRows.length}</td>
              <td>${prodCoveredTotal} / ${d.dailyRows.length}</td>
              <td>${logCoveredTotal} / ${d.dailyRows.length}</td>
              <td>${salesCoveredTotal} / ${d.dailyRows.length}</td>
              <td>${admCoveredTotal} / ${d.dailyRows.length}</td>
              <td>${trCoveredTotal} / ${d.dailyRows.length}</td>
            </tr>
          </tfoot>
        ` : ''}
      </table>
    </div>
  `;

  const holidaysTabHtml = `
    <div style="background:rgba(124,58,237,0.06);border:1.5px solid #7c3aed;border-radius:12px;padding:12px 14px;margin-bottom:12px;">
      <div style="font-weight:900;color:#5b21b6;font-size:0.95rem;margin-bottom:4px;">
        🌙 إدارة العطلات الرسمية الكبرى (عيد الفطر / عيد الأضحى / توقف صيانة معتمد)
      </div>
      <div style="font-size:0.8rem;color:var(--text-main);font-weight:700;">
        • <strong>التحديد والحذف حصري لأحد الشركاء فقط (م. عبد المنعم أو م. وهدان).</strong><br/>
        • العطلة الرسمية المعتمدة تعفي أيامها من تنبيه <strong>«عدم إدخال إنتاج القشرة / تشغيل الجذوع»</strong> فقط، بينما يظل <strong>«كشف التايم شيت»</strong> إلزامياً يومياً لوجود عمال الحراسة بالمصنع.
      </div>
    </div>
    ${canEditHol ? `
      <form onsubmit="addOfficialHolidayByPartner(event)" style="background:var(--bg-card);border:1.5px solid #0284c7;border-radius:12px;padding:12px;margin-bottom:12px;">
        <div style="font-weight:900;color:#0369a1;font-size:0.88rem;margin-bottom:8px;">👑➕ تحديد عطلة رسمية جديدة:</div>
        <div style="display:grid;grid-template-columns:1.5fr 1fr 1fr 1.2fr auto;gap:8px;align-items:end;">
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">اسم العطلة الرسمية</label>
            <input id="mar-hol-name" class="form-control" placeholder="مثال: إجازة عيد الفطر المبارك" required />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">من تاريخ</label>
            <input id="mar-hol-from" type="date" class="form-control" value="${today}" required />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">إلى تاريخ</label>
            <input id="mar-hol-to" type="date" class="form-control" value="${today}" required />
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:0.75rem;font-weight:800;">ملاحظات (اختياري)</label>
            <input id="mar-hol-notes" class="form-control" placeholder="عمال الحراسة متواجدون..." />
          </div>
          <div>
            <button type="submit" class="btn btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;padding:8px 14px;">➕ حفظ العطلة</button>
          </div>
        </div>
      </form>
    ` : ''}
    <div class="table-responsive">
      <table style="font-size:0.82rem;" data-no-auto-total="1">
        <thead>
          <tr>
            <th>اسم العطلة</th>
            <th>من تاريخ</th>
            <th>إلى تاريخ</th>
            <th>ملاحظات</th>
            <th>اعتمدها</th>
            ${canEditHol ? '<th>إجراء</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${d.holidays.map(h => `
            <tr>
              <td style="font-weight:900;color:#5b21b6;">🌙 ${h.name}</td>
              <td style="font-weight:800;">${h.fromDate}</td>
              <td style="font-weight:800;">${h.toDate}</td>
              <td>${h.notes || '—'}</td>
              <td>${h.createdBy || 'الشركاء'}</td>
              ${canEditHol ? `<td><button type="button" class="btn btn-sm btn-danger" onclick="deleteOfficialHolidayByPartner('${h.id}')">🗑️ حذف</button></td>` : ''}
            </tr>
          `).join('') || `<tr><td colspan="${canEditHol ? 6 : 5}" style="text-align:center;padding:16px;color:var(--text-muted);font-weight:800;">لا توجد عطلات رسمية مسجلة حالياً — النظام يتابع جميع أيام السنة (7 أيام/أسبوع).</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  modalRoot.innerHTML = `
    <div id="monthly-audit-radar-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1180px;max-height:93vh;overflow-y:auto;">
        <div class="card-header" style="margin-bottom:10px;padding-bottom:8px;border-bottom:2px solid #0f766e;flex-wrap:wrap;gap:8px;">
          <div>
            <div class="card-title" style="color:#0f766e;">🕵️✅ رادار اكتمال البيانات ومتابعة المستخدمين الشهري</div>
            <small style="color:var(--text-muted);font-weight:700;">رقابة فورية على إدخال البيانات لكل مستخدم وكشف النواقص قبل إقفال الحسابات وقائمة الأرباح والخسائر</small>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <input type="month" class="form-control" style="width:155px;font-weight:900;padding:4px 8px;" value="${d.ym}" onchange="handleSafeDateFilterChange(this, (v) => openMonthlyAuditRadarModal(v, _monthlyAuditActiveSubTab))" />
            <button type="button" class="btn btn-sm btn-primary" onclick="printMonthlyAuditRadarPdf('${d.ym}')">🖨️ طباعة PDF</button>
            <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:800;" onclick="sendReportViaWhatsAppImage(() => printMonthlyAuditRadarPdf('${d.ym}'))">🖼️ واتساب صورة</button>
            <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:800;" onclick="copyMonthlyAuditMissingSummaryToWhatsApp('${d.ym}')">💬 واتساب النواقص</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>

        <!-- KPI Summary Strip -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-bottom:12px;">
          <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:2px solid ${scoreColor};">
            <small style="color:var(--text-muted);font-weight:800;">📊 نسبة اكتمال شهر ${d.ym}</small>
            <div style="font-size:1.35rem;font-weight:900;color:${scoreColor};">${d.scorePct}%</div>
          </div>
          <div style="background:rgba(220,38,38,0.08);padding:10px 12px;border-radius:10px;border-right:4px solid #dc2626;">
            <small style="color:#991b1b;font-weight:800;">🔴 نواقص حرجة</small>
            <div style="font-size:1.25rem;font-weight:900;color:#dc2626;">${d.criticalCount} بند</div>
          </div>
          <div style="background:rgba(217,119,6,0.08);padding:10px 12px;border-radius:10px;border-right:4px solid #d97706;">
            <small style="color:#92400e;font-weight:800;">🟡 بنود للمتابعة</small>
            <div style="font-size:1.25rem;font-weight:900;color:#b45309;">${d.warningCount} بند</div>
          </div>
          <div style="background:rgba(5,150,105,0.08);padding:10px 12px;border-radius:10px;border-right:4px solid #059669;">
            <small style="color:#065f46;font-weight:800;">⏱️ تغطية التايم شيت (7 أيام/أسبوع)</small>
            <div style="font-size:1.2rem;font-weight:900;color:${d.missingTsCount > 0 ? '#dc2626' : '#059669'};">${d.coveredTsCompleted} / ${d.completedDaysCount} يوم</div>
          </div>
        </div>

        <!-- Sub-tabs -->
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;border-bottom:1px solid var(--border-color);padding-bottom:8px;">
          <button type="button" class="btn btn-sm ${_monthlyAuditActiveSubTab === 'missing' ? 'btn-danger' : 'btn-outline'}" style="font-weight:900;" onclick="openMonthlyAuditRadarModal('${d.ym}', 'missing')">
            🚨 1️⃣ البيانات الناقصة والأولويات (${d.criticalCount + d.warningCount})
          </button>
          <button type="button" class="btn btn-sm ${_monthlyAuditActiveSubTab === 'users' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;" onclick="openMonthlyAuditRadarModal('${d.ym}', 'users')">
            👥 2️⃣ متابعة الـ 8 مستخدمين (${d.userRows.length})
          </button>
          <button type="button" class="btn btn-sm ${_monthlyAuditActiveSubTab === 'calendar' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;border-color:#0f766e;${_monthlyAuditActiveSubTab === 'calendar' ? 'background:#0f766e;' : 'color:#0f766e;'}" onclick="openMonthlyAuditRadarModal('${d.ym}', 'calendar')">
            📅 3️⃣ التغطية اليومية (يوم بيوم — ${d.dailyRows.length} يوم)
          </button>
          <button type="button" class="btn btn-sm ${_monthlyAuditActiveSubTab === 'holidays' ? 'btn-primary' : 'btn-outline'}" style="font-weight:900;border-color:#7c3aed;${_monthlyAuditActiveSubTab === 'holidays' ? 'background:#7c3aed;' : 'color:#5b21b6;'}" onclick="openMonthlyAuditRadarModal('${d.ym}', 'holidays')">
            🌙 4️⃣ العطلات الرسمية المعتمدة (${d.holidays.length})
          </button>
        </div>

        ${_monthlyAuditActiveSubTab === 'missing' ? missingTabHtml
          : _monthlyAuditActiveSubTab === 'users' ? usersTabHtml
          : _monthlyAuditActiveSubTab === 'calendar' ? calendarTabHtml
          : holidaysTabHtml}
      </div>
    </div>
  `;
}

function printMonthlyAuditRadarPdf(ymInput = '') {
  if (!canAccessMonthlyAuditRadar(currentUser) || typeof triggerOfficialReportPdf !== 'function') return;
  const d = computeMonthlyAuditRadarData(ymInput || _monthlyAuditSelectedYm);
  const bodyHtml = `
    <div style="margin-bottom:10px;font-weight:800;font-size:11px;background:#f0fdf4;border:1px solid #059669;padding:8px 10px;border-radius:6px;">
      نسبة اكتمال شهر (${d.ym}): <strong>${d.scorePct}%</strong> &nbsp;|&nbsp;
      بنود حرجة: <strong style="color:#dc2626;">${d.criticalCount}</strong> &nbsp;|&nbsp;
      بنود للمتابعة: <strong style="color:#b45309;">${d.warningCount}</strong> &nbsp;|&nbsp;
      تغطية التايم شيت (7 أيام/أسبوع): <strong>${d.coveredTsCompleted} / ${d.completedDaysCount} يوم</strong>
    </div>

    <h3 style="margin:8px 0 4px;font-size:12px;color:#0f766e;">أولاً: فحص اكتمال البيانات والبنود الناقصة</h3>
    <table class="pdf-report-table">
      <thead>
        <tr><th style="width:24%;">البند</th><th style="width:18%;">الحالة</th><th style="width:16%;">المسؤول</th><th>التفاصيل الدقيقة</th></tr>
      </thead>
      <tbody>
        ${d.checks.map(c => `
          <tr>
            <td style="text-align:right;"><strong>${c.title}</strong></td>
            <td><strong>${c.statusLabel}</strong></td>
            <td>${c.ownerRole}</td>
            <td style="text-align:right;">${c.detail}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <h3 style="margin:12px 0 4px;font-size:12px;color:#0f766e;">ثانياً: ملخص أداء وإدخال الـ 8 مستخدمين خلال شهر ${d.ym}</h3>
    <table class="pdf-report-table">
      <thead>
        <tr><th>المستخدم</th><th>أيام النشاط</th><th>آخر إدخال</th><th>الحركات</th><th>تفصيل الإدخالات</th><th>الحالة / النواقص</th></tr>
      </thead>
      <tbody>
        ${d.userRows.map(u => `
          <tr>
            <td style="text-align:right;"><strong>${u.name}</strong></td>
            <td>${u.activeDaysCount}</td>
            <td>${u.lastActionAt ? u.lastActionAt.slice(0, 10) : 'لا يوجد'}</td>
            <td>${u.auditCount}</td>
            <td style="text-align:right;">${u.dutiesSummary}</td>
            <td style="text-align:right;"><strong>${u.statusLabel}</strong> — ${u.missingNote}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  triggerOfficialReportPdf(
    `🕵️✅ تقرير رادار اكتمال البيانات ومتابعة المستخدمين — شهر ${d.ym}`,
    `اكتمال: ${d.scorePct}% | نواقص حرجة: ${d.criticalCount} | متابعة: ${d.warningCount} | التايم شيت: ${d.coveredTsCompleted}/${d.completedDaysCount} يوم`,
    bodyHtml,
    false
  );
}
