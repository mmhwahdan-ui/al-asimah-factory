// ============================================================================
// INTERNAL CLIENT CASH HANDOVER CUSTODY ENGINE (حافظة تسليم واستلام تحصيلات العملاء — v229)
// Workflow:
//  Step 1 (Admin Manager or Partners): Receives cash from client's truck/driver
//         -> IMMEDIATELY deducts client debt (financialTransactions: client_payment)
//         -> Status = 'with_admin' (🟡 في حيازة المدير الإداري — لا تدخل عهدة المصاريف!)
//  Step 2 (Admin Manager or Partners): Sends cash to Company Treasury (specifying courier/driver)
//         -> Status = 'in_transit' (🔵 في الطريق لخزينة الشركة)
//  Step 3 (Accounts Manager, Accountant, or Partners ONLY — NEVER Admin Manager!):
//         Confirms physical cash receipt in Company Treasury
//         -> Status = 'received_treasury' (✅ مستلمة في خزينة مدير الحسابات)
//         -> AUTOMATICALLY adds 'in' entry to Accounts Manager Treasury open settlement!
//         -> ZERO double-counting on client balance (client already credited in Step 1).
// ============================================================================

let _cashHandoverStatusFilter = 'all'; // 'all' | 'pending' | 'with_admin' | 'in_transit' | 'received_treasury'

function canViewClientCashHandover(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function canAdminReceiveAndDispatchCashHandover(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return true;
  return false;
}

function canTreasuryConfirmCashHandover(user = currentUser) {
  if (!user) return false;
  // Admin Manager CANNOT self-confirm receipt in company treasury!
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  return Boolean(user.roleKey === 'accountant' || user.id === 'u-4');
}

function canEditOrDeleteCashHandover(user = currentUser) {
  return Boolean(user && typeof isFullAdmin === 'function' && isFullAdmin(user));
}

function getCashHandoverStatusMeta(status) {
  if (status === 'received_treasury') {
    return { key: 'received_treasury', label: '✅ تم التسليم للخزينة', badgeBg: '#059669', color: '#047857' };
  }
  if (status === 'in_transit') {
    return { key: 'in_transit', label: '🔵 في الطريق للخزينة', badgeBg: '#0284c7', color: '#0369a1' };
  }
  return { key: 'with_admin', label: '🟡 مع المدير الإداري', badgeBg: '#d97706', color: '#b45309' };
}

function computeClientCashHandoverMetrics() {
  const all = (Array.isArray(state?.clientCashHandovers) ? state.clientCashHandovers : [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')));

  const withAdminList = all.filter(h => (h.status || 'with_admin') === 'with_admin');
  const inTransitList = all.filter(h => h.status === 'in_transit');
  const receivedList = all.filter(h => h.status === 'received_treasury');
  const pendingList = [...inTransitList, ...withAdminList];

  const sumAmt = (arr) => +arr.reduce((s, h) => s + Math.max(0, Number(h.amount || 0)), 0).toFixed(2);
  const withAdminTotal = sumAmt(withAdminList);
  const inTransitTotal = sumAmt(inTransitList);
  const receivedTotal = sumAmt(receivedList);
  const pendingTotal = +(withAdminTotal + inTransitTotal).toFixed(2);
  const grandTotal = +(pendingTotal + receivedTotal).toFixed(2);

  return {
    all,
    withAdminList,
    inTransitList,
    receivedList,
    pendingList,
    withAdminCount: withAdminList.length,
    inTransitCount: inTransitList.length,
    receivedCount: receivedList.length,
    pendingCount: pendingList.length,
    withAdminTotal,
    inTransitTotal,
    receivedTotal,
    pendingTotal,
    grandTotal
  };
}

function generateNextCashHandoverVoucherNo() {
  const yr = todayStr().slice(0, 4);
  const list = Array.isArray(state?.clientCashHandovers) ? state.clientCashHandovers : [];
  let maxSeq = 0;
  for (const h of list) {
    const m = String(h?.voucherNo || '').match(/(\d+)$/);
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
  }
  return `CHND-${yr}-${String(maxSeq + 1).padStart(3, '0')}`;
}

function createClientCashHandoverRecord({
  date,
  clientId,
  amount,
  driverName = '',
  carPlateNumber = '',
  orderId = '',
  orderNumber = '',
  notes = ''
}, skipSaveState = false) {
  if (!canAdminReceiveAndDispatchCashHandover(currentUser)) return null;
  const cleanAmt = +Math.max(0, Number(amount || 0)).toFixed(2);
  if (!(cleanAmt > 0)) return null;

  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);
  if (!clientObj) return null;

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const hDate = String(date || todayStr()).slice(0, 10);
  const handoverId = typeof uid === 'function' ? uid('chnd') : `chnd-${Date.now()}`;
  const voucherNo = generateNextCashHandoverVoucherNo();
  const finTxId = typeof uid === 'function' ? uid('fin') : `fin-chnd-${Date.now()}`;
  const actorName = currentUser?.name || 'المدير الإداري';

  // v231 ANTI-DUPLICATION GUARD:
  // If Accountant mistakenly entered this exact same amount as "نقدي بالخزينة" during order release before the truck arrived,
  // automatically neutralize the premature unsettled treasury inflow & invoice paidAmount so cash enters Treasury ONLY on Step 3!
  state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
  state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  const prematureInv = state.financialTransactions.find(tx =>
    tx && tx.type === 'sales_invoice' &&
    Number(tx.paidAmount || 0) > 0 &&
    Math.abs(Number(tx.paidAmount || 0) - cleanAmt) < 0.01 &&
    (tx.partnerId === clientObj.id || (!tx.partnerId && tx.partnerName === clientObj.name)) &&
    ((orderId && tx.orderId === orderId) || tx.date === hDate)
  );
  if (prematureInv) {
    prematureInv.paidAmount = 0;
    prematureInv.remainingAmount = Number(prematureInv.totalAmount || 0);
    prematureInv.updatedAt = now;
  }
  const prematureTreasuryTxs = state.accountsTreasuryTransactions.filter(tx =>
    tx && !tx.isSettled && tx.direction === 'in' &&
    Math.abs(Number(tx.amount || 0) - cleanAmt) < 0.01 &&
    Boolean(tx.isAutoLinkedClientPayment || tx.linkedFinancialTxId || tx.linkedOrderId) &&
    (
      (prematureInv && tx.linkedFinancialTxId === prematureInv.id) ||
      (orderId && tx.linkedOrderId === orderId) ||
      (tx.linkedClientId === clientObj.id && tx.date === hDate)
    )
  );
  if (prematureTreasuryTxs.length > 0) {
    const premIds = new Set(prematureTreasuryTxs.map(t => t.id));
    premIds.forEach(id => { if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(id); });
    state.accountsTreasuryTransactions = state.accountsTreasuryTransactions.filter(t => t && !premIds.has(t.id));
  }
  if (orderId) {
    const linkedOrd = (state.productionOrders || []).find(o => o && o.id === orderId);
    if (linkedOrd) {
      linkedOrd.awaitingAdminCashHandover = false;
      if (linkedOrd.financialSettlement) {
        linkedOrd.financialSettlement.paymentMethod = `نقدي عبر المدير الإداري — حافظة ${voucherNo}`;
      }
    }
  }

  // 1) IMMEDIATELY deduct client debt in financialTransactions!
  //    (DOES NOT enter Accounts Manager Treasury yet — waits for Step 3 physical confirmation!)
  state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
  const finDesc = `تحصيل نقدي من سيارة العميل استلمه (${actorName}) — إيصال داخلي ${voucherNo}${orderNumber ? ` — طلبية ${orderNumber}` : ''}${driverName ? ` — سائق: ${driverName}` : ''}${notes ? ` — ${notes}` : ''}`;
  state.financialTransactions.unshift({
    id: finTxId,
    date: hDate,
    type: 'client_payment',
    typeLabel: 'تحصيل نقدي عبر المدير الإداري (تسليم داخلي)',
    partnerId: clientObj.id,
    partnerName: clientObj.name,
    orderId: orderId || '',
    orderNumber: orderNumber || '',
    totalAmount: cleanAmt,
    paidAmount: cleanAmt,
    remainingAmount: 0,
    paymentMethod: 'نقدي — حافظة تسليم المدير الإداري للخزينة',
    voucherNo,
    description: finDesc,
    linkedCashHandoverId: handoverId,
    createdBy: actorName,
    approvedBy: actorName,
    createdAt: now,
    updatedAt: now
  });

  // 2) Create Cash Handover Custody record (Status = 'with_admin')
  state.clientCashHandovers = Array.isArray(state.clientCashHandovers) ? state.clientCashHandovers : [];
  const rec = {
    id: handoverId,
    voucherNo,
    date: hDate,
    clientId: clientObj.id,
    clientCode: clientObj.code || 'CL',
    clientName: clientObj.name,
    orderId: orderId || '',
    orderNumber: orderNumber || '',
    amount: cleanAmt,
    driverName: String(driverName || '').trim(),
    carPlateNumber: String(carPlateNumber || '').trim(),
    notes: String(notes || '').trim(),
    status: 'with_admin',
    receivedByAdminName: actorName,
    receivedByAdminAt: now,
    sentToTreasuryAt: '',
    sentToTreasuryBy: '',
    courierName: '',
    dispatchNotes: '',
    receivedByTreasuryAt: '',
    receivedByTreasuryBy: '',
    treasuryReceiptVoucherNo: '',
    treasuryRejectionNote: '',
    linkedClientFinancialTxId: finTxId,
    linkedAccountsTreasuryTxId: '',
    createdAt: now,
    updatedAt: now
  };
  state.clientCashHandovers.unshift(rec);

  if (typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
    try { recalculateClientAccountChainFromOpeningBalance(clientObj.id, true); } catch (_) {}
  }

  if (!skipSaveState) {
    saveState(`💼💵 استلام تحصيل نقدي من سيارة العميل (${clientObj.name}) بمبلغ ${fmtMoney(cleanAmt)} — إيصال ${voucherNo} (خُصم فوراً من مديونية العميل وفي حيازة ${actorName} لحين التسليم للخزينة)`);
    if (typeof showToast === 'function') {
      showToast(`✅ تم تسجيل استلام ${fmtMoney(cleanAmt)} من (${clientObj.name}) وخصمها فوراً من مديونيته — بانتظار تسليمها للخزينة!`, 'success');
    }
  }
  return rec;
}

function submitNewClientCashHandoverForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!canAdminReceiveAndDispatchCashHandover(currentUser)) {
    alert('⛔ تسجيل استلام النقدية من سيارة العميل متاح للمدير الإداري والشركاء فقط.');
    return;
  }
  const date = (document.getElementById('chnd-date')?.value || todayStr()).trim();
  const clientId = (document.getElementById('chnd-client-id')?.value || '').trim();
  const amount = Number(document.getElementById('chnd-amount')?.value || 0);
  const driverName = (document.getElementById('chnd-driver')?.value || '').trim();
  const carPlateNumber = (document.getElementById('chnd-plate')?.value || '').trim();
  const orderNumber = (document.getElementById('chnd-order-no')?.value || '').trim();
  const notes = (document.getElementById('chnd-notes')?.value || '').trim();

  if (!clientId) {
    alert('⚠️ يرجى اختيار العميل أولاً.');
    return;
  }
  if (!(amount > 0)) {
    alert('⚠️ يرجى إدخال مبلغ صحيح أكبر من صفر.');
    return;
  }
  createClientCashHandoverRecord({ date, clientId, amount, driverName, carPlateNumber, orderNumber, notes }, false);
  refreshActiveCashHandoverView();
}

function filterCashHandoverClientDropdown(query) {
  const sel = document.getElementById('chnd-client-id');
  const statusEl = document.getElementById('chnd-client-search-status');
  if (!sel) return;
  const q = String(query || '').trim();
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier');
  if (!q) {
    Array.from(sel.options).forEach(opt => { opt.hidden = false; });
    if (statusEl) statusEl.innerHTML = '';
    return;
  }
  const qCompact = (typeof normalizeSmartSearchText === 'function' ? normalizeSmartSearchText(q) : q.toLowerCase()).replace(/[\s\-_]/g, '');
  let exactMatch = null;
  const matched = clients.filter(c => {
    const cCodeCompact = (typeof normalizeSmartSearchText === 'function' ? normalizeSmartSearchText(c.code || '') : String(c.code || '').toLowerCase()).replace(/[\s\-_]/g, '');
    if (qCompact && (cCodeCompact === qCompact || cCodeCompact === `cl${qCompact}`)) exactMatch = c;
    const extra = `${Array.isArray(c.aliases) ? c.aliases.join(' ') : ''} ${c.contactPerson || ''}`;
    if (typeof matchesClientSearchQuery === 'function') {
      return matchesClientSearchQuery(c.code, c.name, c.phone, c.city, extra, q);
    }
    return `${c.code || ''} ${c.name || ''} ${c.phone || ''} ${extra}`.toLowerCase().includes(q.toLowerCase());
  });
  const matchedSet = new Set(matched.map(c => c.id));
  Array.from(sel.options).forEach(opt => {
    opt.hidden = Boolean(opt.value) && !matchedSet.has(opt.value);
  });
  const chosen = exactMatch || matched[0] || null;
  if (chosen) {
    const prev = sel.value;
    sel.value = chosen.id;
    if (prev !== chosen.id) {
      try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }
    if (statusEl) statusEl.innerHTML = `<span class="badge badge-success">✅ ${chosen.code || 'CL'} — ${chosen.name} (${matched.length} مطابق)</span>`;
  } else if (statusEl) {
    statusEl.innerHTML = `<span class="badge badge-danger">⚠️ لا يوجد عميل مطابق</span>`;
  }
}

// Step 2: Admin Manager dispatches cash to Company Treasury
function dispatchCashHandoverToTreasury(handoverId) {
  if (!canAdminReceiveAndDispatchCashHandover(currentUser)) {
    alert('⛔ إرسال النقدية لخزينة الشركة متاح للمدير الإداري والشركاء فقط.');
    return;
  }
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h) return;
  if (h.status === 'received_treasury') {
    alert('ℹ️ هذه الحركة تم استلامها بالفعل في خزينة مدير الحسابات.');
    return;
  }
  const courier = prompt(
    `🚚 إرسال مبلغ (${fmtMoney(h.amount)}) — تحصيل العميل (${h.clientName}) إلى خزينة الشركة:\n\nاكتب اسم الشخص / السائق اللي معاه الفلوس في الطريق (مثال: السائق محمد سليمان / تسليم باليد لمدير الحسابات):`,
    h.courierName || 'تسليم باليد إلى خزينة الشركة'
  );
  if (courier === null) return;
  const cleanCourier = String(courier).trim();
  if (!cleanCourier) {
    alert('⚠️ يرجى كتابة اسم المندوب أو السائق أو طريقة التسليم.');
    return;
  }
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  h.status = 'in_transit';
  h.courierName = cleanCourier;
  h.sentToTreasuryAt = now;
  h.sentToTreasuryBy = currentUser?.name || 'المدير الإداري';
  h.treasuryRejectionNote = '';
  h.updatedAt = now;

  saveState(`🚚💼 إرسال تحصيل العميل (${h.clientName}) بمبلغ ${fmtMoney(h.amount)} (${h.voucherNo}) من المدير الإداري إلى خزينة الشركة بيد: (${cleanCourier})`);
  if (typeof showToast === 'function') {
    showToast(`🚚 تم تسجيل إرسال ${fmtMoney(h.amount)} للخزينة بيد (${cleanCourier}) — بانتظار تأكيد مدير الحسابات!`, 'info');
  }
  refreshActiveCashHandoverView();
}

// Step 3: Accounts Manager / Accountant / Partner confirms physical receipt -> auto-posts to Accounts Treasury!
function confirmCashHandoverReceivedInTreasury(handoverId) {
  if (!canTreasuryConfirmCashHandover(currentUser)) {
    alert('⛔ تأكيد استلام النقدية في خزينة الشركة متاح لمدير الحسابات والمحاسب والشركاء فقط (لا يمكن للمدير الإداري تأكيد استلامه بنفسه!).');
    return;
  }
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h) return;
  if (h.status === 'received_treasury') {
    alert('✅ تم تأكيد استلام هذه الحركة وإيداعها في الخزينة بالفعل.');
    return;
  }
  const ok = confirm(
    `✅ تأكيد استلام نقدية فعلية في خزينة الشركة:\n\n` +
    `• الإيصال الداخلي: ${h.voucherNo}\n` +
    `• العميل: ${h.clientName} (${h.clientCode})\n` +
    `• المبلغ الفعلي: ${fmtMoney(h.amount)}\n` +
    `• المُسلّم: ${h.receivedByAdminName || 'المدير الإداري'}${h.courierName ? `\n• بيد / الوسيط: ${h.courierName}` : ''}\n\n` +
    `بالتأكيد سيتم إيداع المبلغ أوتوماتيكياً كـ «وارد (+)» في تسوية خزينة مدير الحسابات الجارية وإبراء ذمة المدير الإداري من هذه الأمانة.`
  );
  if (!ok) return;

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const receiverName = currentUser?.name || 'مدير الحسابات';
  const todayYmd = todayStr();

  // Auto-create inflow in Accounts Manager Treasury open settlement (ZERO client double-counting!)
  state.accountsTreasuryTransactions = Array.isArray(state.accountsTreasuryTransactions) ? state.accountsTreasuryTransactions : [];
  let treasuryTxId = h.linkedAccountsTreasuryTxId || '';
  const alreadyExists = treasuryTxId && state.accountsTreasuryTransactions.some(t => t && t.id === treasuryTxId);
  if (!alreadyExists) {
    treasuryTxId = typeof uid === 'function' ? uid('attx') : `attx-chnd-${Date.now()}`;
    state.accountsTreasuryTransactions.push({
      id: treasuryTxId,
      date: todayYmd,
      direction: 'in',
      amount: +Number(h.amount || 0).toFixed(2),
      voucherNo: h.voucherNo,
      analysisKey: 'clients',
      analysisLabel: 'عملاء',
      expenseSubCategoryKey: '',
      partnerKey: '',
      partnerName: '',
      description: `استلام تحصيل نقدي للعميل (${h.clientName}) محوّل من المدير الإداري (${h.receivedByAdminName || 'المدير الإداري'})${h.courierName ? ` بيد (${h.courierName})` : ''} — إيصال ${h.voucherNo}${h.orderNumber ? ` — طلبية ${h.orderNumber}` : ''}`,
      linkedCashHandoverId: h.id,
      settlementId: '',
      settlementCode: '',
      isSettled: false,
      isPartnerApproved: false,
      createdBy: receiverName,
      createdAt: now,
      updatedAt: now
    });
  }

  h.status = 'received_treasury';
  h.receivedByTreasuryAt = now;
  h.receivedByTreasuryBy = receiverName;
  h.treasuryReceiptVoucherNo = h.voucherNo;
  h.treasuryRejectionNote = '';
  h.linkedAccountsTreasuryTxId = treasuryTxId;
  h.updatedAt = now;

  // Update linked client financial transaction note to reflect treasury confirmation
  const finTx = (state.financialTransactions || []).find(t => t && t.id === h.linkedClientFinancialTxId);
  if (finTx) {
    finTx.approvedBy = receiverName;
    finTx.description = `تحصيل نقدي للعميل (${h.clientName}) — استلمه (${h.receivedByAdminName || 'المدير الإداري'}) وتأكد إيداعه بخزينة الشركة بواسطة (${receiverName}) بتاريخ ${todayYmd} — إيصال ${h.voucherNo}`;
    finTx.updatedAt = now;
  }

  saveState(`✅🏦 تأكيد استلام تحصيل العميل (${h.clientName}) بمبلغ ${fmtMoney(h.amount)} (${h.voucherNo}) في خزينة الشركة بواسطة (${receiverName}) وإدراجه أوتوماتيكياً في تسوية الخزينة الجارية`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم استلام ${fmtMoney(h.amount)} وإيداعها أوتوماتيكياً في خزينة مدير الحسابات!`, 'success');
  }
  refreshActiveCashHandoverView();
}

function rejectCashHandoverBackToAdmin(handoverId) {
  if (!canTreasuryConfirmCashHandover(currentUser)) return;
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h || h.status === 'received_treasury') return;
  const reason = prompt(`↩️ سبب إعادة حركة التسليم (${h.voucherNo} — ${fmtMoney(h.amount)}) إلى المدير الإداري (مثال: المبلغ لم يصل بعد / يوجد فرق في العد):`, '');
  if (reason === null) return;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  h.status = 'with_admin';
  h.treasuryRejectionNote = String(reason).trim() || 'تم الإرجاع للمراجعة من خزينة الشركة';
  h.updatedAt = now;
  saveState(`↩️⚠️ إرجاع حافظة تسليم النقدية (${h.voucherNo} — ${h.clientName} — ${fmtMoney(h.amount)}) للمدير الإداري للمراجعة: ${h.treasuryRejectionNote}`);
  refreshActiveCashHandoverView();
}

// Partner-Only Atomic Edit & Delete
function editClientCashHandoverAmountByPartner(handoverId) {
  if (!canEditOrDeleteCashHandover(currentUser)) {
    alert('⛔ تعديل أو حذف حركات تسليم النقدية حصري للشركاء فقط.');
    return;
  }
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h) return;
  const raw = prompt(`👑✏️ تعديل مبلغ التحصيل الداخلي (${h.voucherNo} — ${h.clientName}):`, String(h.amount));
  if (raw === null) return;
  const newAmt = +Number(String(raw).trim()).toFixed(2);
  if (!(newAmt > 0)) {
    alert('⚠️ يرجى إدخال مبلغ صحيح أكبر من صفر.');
    return;
  }
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const oldAmt = h.amount;
  h.amount = newAmt;
  h.updatedAt = now;

  const finTx = (state.financialTransactions || []).find(t => t && t.id === h.linkedClientFinancialTxId);
  if (finTx) {
    finTx.totalAmount = newAmt;
    finTx.paidAmount = newAmt;
    finTx.updatedAt = now;
  }
  if (h.linkedAccountsTreasuryTxId) {
    const trTx = (state.accountsTreasuryTransactions || []).find(t => t && t.id === h.linkedAccountsTreasuryTxId);
    if (trTx) {
      trTx.amount = newAmt;
      trTx.updatedAt = now;
    }
  }
  if (typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
    try { recalculateClientAccountChainFromOpeningBalance(h.clientId, true); } catch (_) {}
  }
  saveState(`👑✏️ تعديل مبلغ حافظة تسليم النقدية (${h.voucherNo} — ${h.clientName}) من ${fmtMoney(oldAmt)} إلى ${fmtMoney(newAmt)} بواسطة ${currentUser?.name}`);
  refreshActiveCashHandoverView();
}

function deleteClientCashHandoverByPartner(handoverId) {
  if (!canEditOrDeleteCashHandover(currentUser)) {
    alert('⛔ حذف حركات تسليم النقدية حصري للشركاء فقط.');
    return;
  }
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h) return;
  const ok = confirm(
    `👑🗑️ تأكيد حذف حافظة تسليم النقدية (${h.voucherNo}) للعميل (${h.clientName}) بمبلغ ${fmtMoney(h.amount)}؟\n\n` +
    `سيتم عكس الخصم من حساب العميل تلقائياً${h.linkedAccountsTreasuryTxId ? ' + وحذف الحركة المرتبطة من خزينة مدير الحسابات' : ''}.`
  );
  if (!ok) return;

  if (typeof markRecordIdDeleted === 'function') {
    markRecordIdDeleted(h.id);
    if (h.linkedClientFinancialTxId) markRecordIdDeleted(h.linkedClientFinancialTxId);
    if (h.linkedAccountsTreasuryTxId) markRecordIdDeleted(h.linkedAccountsTreasuryTxId);
  }
  state.clientCashHandovers = (state.clientCashHandovers || []).filter(x => x && x.id !== h.id);
  if (h.linkedClientFinancialTxId) {
    state.financialTransactions = (state.financialTransactions || []).filter(t => t && t.id !== h.linkedClientFinancialTxId);
  }
  if (h.linkedAccountsTreasuryTxId) {
    state.accountsTreasuryTransactions = (state.accountsTreasuryTransactions || []).filter(t => t && t.id !== h.linkedAccountsTreasuryTxId);
  }
  if (typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
    try { recalculateClientAccountChainFromOpeningBalance(h.clientId, true); } catch (_) {}
  }
  saveState(`👑🗑️ حذف حافظة تسليم النقدية (${h.voucherNo} — ${h.clientName} — ${fmtMoney(h.amount)}) وعكس أثرها المحاسبي بالكامل بواسطة ${currentUser?.name}`);
  refreshActiveCashHandoverView();
}

function refreshActiveCashHandoverView() {
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot && modalRoot.innerHTML) {
    if (modalRoot.innerHTML.includes('cash-handover-standalone-modal')) {
      openClientCashHandoverModal(_cashHandoverStatusFilter);
      return;
    }
    if (typeof _adminCustodyModalSubTab !== 'undefined' && _adminCustodyModalSubTab === 'cash_handover' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
      openAdminCustodyAndTimesheetWindowModal('cash_handover');
      return;
    }
    if (typeof _acctExpModalSubTab !== 'undefined' && _acctExpModalSubTab === 'treasury_settlement' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
      openAccountsManagerBreakEvenWindowModal('treasury_settlement');
      return;
    }
  }
  if (typeof render === 'function') render();
}

// Live Pending Banner (Displayed on Dashboard AND top of Accounts Manager Treasury Settlement!)
function renderClientCashHandoverPendingBannerHtml() {
  if (!canViewClientCashHandover(currentUser)) return '';
  const m = computeClientCashHandoverMetrics();
  if (m.pendingCount === 0) return '';
  const canConfirm = canTreasuryConfirmCashHandover(currentUser);

  return `
    <div class="card" style="padding:11px 15px;margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(135deg,rgba(2,132,199,0.10),rgba(217,119,6,0.08));">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="flex:1;min-width:260px;">
          <div style="font-weight:900;color:#0369a1;font-size:0.94rem;">
            💼➡️🏦 تنبيه حافظة تسليم تحصيلات العملاء (نقدية قيد التسليم للخزينة — ${m.pendingCount} حركة بإجمالي ${fmtMoney(m.pendingTotal)}):
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:5px;font-size:0.82rem;font-weight:800;">
            ${m.withAdminCount > 0 ? `<span class="badge badge-warning" style="padding:4px 9px;">🟡 مع المدير الإداري الآن: ${fmtMoney(m.withAdminTotal)} (${m.withAdminCount} حركة)</span>` : ''}
            ${m.inTransitCount > 0 ? `<span class="badge" style="background:#0284c7;color:#fff;padding:4px 9px;">🔵 في الطريق للخزينة الآن: ${fmtMoney(m.inTransitTotal)} (${m.inTransitCount} حركة)</span>` : ''}
          </div>
          <div style="font-size:0.78rem;color:var(--text-main);font-weight:700;margin-top:5px;">
            ${m.pendingList.slice(0, 4).map(h => `
              • <strong>${h.clientName}</strong>: <strong style="color:#0369a1;">${fmtMoney(h.amount)}</strong> (${h.status === 'in_transit' ? `🔵 في الطريق بيد: ${h.courierName}` : `🟡 مع ${h.receivedByAdminName || 'المدير الإداري'}`})
              ${canConfirm ? `<button type="button" class="btn btn-sm btn-success" style="padding:1px 7px;font-size:0.72rem;font-weight:900;margin-right:4px;" onclick="confirmCashHandoverReceivedInTreasury('${h.id}')">✅ استلام بالخزينة</button>` : ''}
            `).join('<br/>')}
          </div>
        </div>
        <div>
          <button type="button" class="btn btn-sm btn-primary" style="background:#0369a1;border-color:#0369a1;font-weight:900;" onclick="openClientCashHandoverModal('pending')">
            💼➡️🏦 فتح حافظة التسليم الكاملة (${m.pendingCount})
          </button>
        </div>
      </div>
    </div>
  `;
}

// Main Tab / Modal Body HTML
function renderClientCashHandoverTabHtml() {
  const m = computeClientCashHandoverMetrics();
  const canReceive = canAdminReceiveAndDispatchCashHandover(currentUser);
  const canConfirm = canTreasuryConfirmCashHandover(currentUser);
  const isPartner = canEditOrDeleteCashHandover(currentUser);
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier')
    .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));

  let filtered = m.all;
  if (_cashHandoverStatusFilter === 'pending') filtered = m.pendingList;
  else if (_cashHandoverStatusFilter === 'with_admin') filtered = m.withAdminList;
  else if (_cashHandoverStatusFilter === 'in_transit') filtered = m.inTransitList;
  else if (_cashHandoverStatusFilter === 'received_treasury') filtered = m.receivedList;

  const filtSum = +filtered.reduce((s, h) => s + Number(h.amount || 0), 0).toFixed(2);

  return `
    <div style="background:var(--bg-card);border:2px solid #0284c7;border-radius:14px;padding:14px 16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div>
          <div style="font-weight:900;font-size:1.05rem;color:#0369a1;">
            💼➡️🏦 حافظة تسليم واستلام تحصيلات العملاء (حركة داخلية مستقلة عن عهدة المصاريف)
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            المدير الإداري يستلم من سيارة العميل (يُخصم فوراً من مديونية العميل) ⬅ يُرسل للخزينة ⬅ مدير الحسابات يؤكد الاستلام (يدخل تسوية الخزينة أوتوماتيكياً)
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-primary" onclick="printCashHandoverLedgerReportPdf()">🖨️ طباعة كشف الحافظة PDF</button>
          <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:800;" onclick="sendReportViaWhatsAppImage(printCashHandoverLedgerReportPdf)">🖼️ واتساب صورة</button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:800;" onclick="sendReportViaWhatsApp(printCashHandoverLedgerReportPdf)">📄 واتساب PDF</button>
        </div>
      </div>

      <!-- 4 Live Custody Tracking KPIs -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px;">
        <div style="background:rgba(217,119,6,0.10);border:2px solid #d97706;border-radius:10px;padding:10px 12px;">
          <small style="color:#92400e;font-weight:900;">🟡 مع المدير الإداري الآن</small>
          <div style="font-size:1.2rem;font-weight:900;color:#b45309;">${fmtMoney(m.withAdminTotal)}</div>
          <small style="color:var(--text-muted);font-weight:700;">${m.withAdminCount} حركة بانتظار الإرسال</small>
        </div>
        <div style="background:rgba(2,132,199,0.10);border:2px solid #0284c7;border-radius:10px;padding:10px 12px;">
          <small style="color:#0369a1;font-weight:900;">🔵 في الطريق للخزينة الآن</small>
          <div style="font-size:1.2rem;font-weight:900;color:#0369a1;">${fmtMoney(m.inTransitTotal)}</div>
          <small style="color:var(--text-muted);font-weight:700;">${m.inTransitCount} حركة بانتظار تأكيد الخزينة</small>
        </div>
        <div style="background:rgba(5,150,105,0.10);border:2px solid #059669;border-radius:10px;padding:10px 12px;">
          <small style="color:#065f46;font-weight:900;">✅ تم التسليم لخزينة الحسابات</small>
          <div style="font-size:1.2rem;font-weight:900;color:#047857;">${fmtMoney(m.receivedTotal)}</div>
          <small style="color:var(--text-muted);font-weight:700;">${m.receivedCount} حركة مؤكدة ومودعة</small>
        </div>
        <div style="background:var(--bg-elevated);border:2px solid var(--border-color);border-radius:10px;padding:10px 12px;">
          <small style="color:var(--text-muted);font-weight:900;">📊 إجمالي كل التحصيلات المسلمة</small>
          <div style="font-size:1.2rem;font-weight:900;color:var(--text-main);">${fmtMoney(m.grandTotal)}</div>
          <small style="color:var(--text-muted);font-weight:700;">إجمالي ${m.all.length} إيصال داخلي</small>
        </div>
      </div>

      <!-- Step 1 Entry Form (Admin Manager & Partners ONLY) -->
      ${canReceive ? `
        <form onsubmit="submitNewClientCashHandoverForm(event)" style="background:rgba(217,119,6,0.06);border:1.5px solid #d97706;border-radius:12px;padding:12px 14px;margin-bottom:14px;">
          <div style="font-weight:900;color:#92400e;font-size:0.92rem;margin-bottom:8px;">
            ➕ الخطوة 1: تسجيل استلام نقدية من سيارة عميل (تُخصم فوراً من مديونية العميل وتبقى أمانة مع المدير الإداري لحين التسليم للخزينة)
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;align-items:end;">
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">🔍 بحث سريع عن العميل</label>
              <input type="text" class="form-control" placeholder="اكتب كود أو اسم العميل..." oninput="filterCashHandoverClientDropdown(this.value)" />
              <div id="chnd-client-search-status" style="margin-top:3px;"></div>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:900;color:#b45309;">👤 العميل *</label>
              <select id="chnd-client-id" class="form-control" required style="font-weight:800;">
                <option value="">-- اختر العميل --</option>
                ${clients.map(c => `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:900;color:#047857;">💵 المبلغ المستلم (ج.م) *</label>
              <input id="chnd-amount" type="number" step="0.01" min="1" class="form-control" required placeholder="مثال: 50000" style="font-weight:900;border-color:#059669;" />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">📅 التاريخ</label>
              <input id="chnd-date" type="date" class="form-control" value="${todayStr()}" required />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">🚚 اسم السائق / المندوب</label>
              <input id="chnd-driver" type="text" class="form-control" placeholder="اسم سائق سيارة العميل..." />
            </div>
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">🔢 رقم السيارة / الطلبية (اختياري)</label>
              <div style="display:flex;gap:4px;">
                <input id="chnd-plate" type="text" class="form-control" placeholder="رقم السيارة" />
                <input id="chnd-order-no" type="text" class="form-control" placeholder="ORD-..." />
              </div>
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-size:0.75rem;font-weight:800;">📝 ملاحظات (اختياري)</label>
              <input id="chnd-notes" type="text" class="form-control" placeholder="دفعة تحت الحساب مع سيارة التحميل..." />
            </div>
            <div>
              <button type="submit" class="btn btn-primary" style="width:100%;background:#d97706;border-color:#d97706;font-weight:900;padding:8px;">
                💼💵 تسجيل الاستلام وخصم العميل فوراً
              </button>
            </div>
          </div>
        </form>
      ` : ''}

      <!-- Status Filter Bar -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        <button type="button" class="btn btn-sm ${_cashHandoverStatusFilter === 'all' ? 'btn-primary' : 'btn-outline'}" onclick="_cashHandoverStatusFilter='all';refreshActiveCashHandoverView();">📋 الكل (${m.all.length})</button>
        <button type="button" class="btn btn-sm ${_cashHandoverStatusFilter === 'pending' ? 'btn-danger' : 'btn-outline'}" onclick="_cashHandoverStatusFilter='pending';refreshActiveCashHandoverView();">⏳ لم تُسلّم بعد (${m.pendingCount})</button>
        <button type="button" class="btn btn-sm ${_cashHandoverStatusFilter === 'with_admin' ? 'btn-accent' : 'btn-outline'}" onclick="_cashHandoverStatusFilter='with_admin';refreshActiveCashHandoverView();">🟡 مع الإداري (${m.withAdminCount})</button>
        <button type="button" class="btn btn-sm ${_cashHandoverStatusFilter === 'in_transit' ? 'btn-primary' : 'btn-outline'}" onclick="_cashHandoverStatusFilter='in_transit';refreshActiveCashHandoverView();">🔵 في الطريق (${m.inTransitCount})</button>
        <button type="button" class="btn btn-sm ${_cashHandoverStatusFilter === 'received_treasury' ? 'btn-success' : 'btn-outline'}" onclick="_cashHandoverStatusFilter='received_treasury';refreshActiveCashHandoverView();">✅ مستلمة بالخزينة (${m.receivedCount})</button>
      </div>

      <!-- Handover Register Table -->
      <div class="table-responsive">
        <table style="font-size:0.83rem;" data-no-auto-total="1">
          <thead>
            <tr>
              <th>الإيصال</th>
              <th>التاريخ</th>
              <th>العميل</th>
              <th>المبلغ (ج.م)</th>
              <th>الفلوس مع مين الآن؟ (الحالة)</th>
              <th>تفاصيل السائق / التسليم</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map(h => {
              const st = getCashHandoverStatusMeta(h.status);
              return `
                <tr>
                  <td><strong>${h.voucherNo}</strong></td>
                  <td>${h.date}</td>
                  <td style="text-align:right;">
                    <strong>${h.clientName}</strong> <small style="color:var(--text-muted);">(${h.clientCode})</small>
                    ${h.orderNumber ? `<br/><small style="color:#0369a1;">طلبية: ${h.orderNumber}</small>` : ''}
                  </td>
                  <td style="font-weight:900;font-size:0.95rem;color:${st.color};">${fmtMoney(h.amount)}</td>
                  <td>
                    <span class="badge" style="background:${st.badgeBg};color:#fff;font-weight:900;padding:4px 8px;">${st.label}</span>
                    ${h.status === 'with_admin' ? `<div style="font-size:0.72rem;color:#92400e;font-weight:800;margin-top:2px;">بحوزة: ${h.receivedByAdminName || 'المدير الإداري'}</div>` : ''}
                    ${h.status === 'in_transit' ? `<div style="font-size:0.72rem;color:#0369a1;font-weight:800;margin-top:2px;">بيد: ${h.courierName}</div>` : ''}
                    ${h.status === 'received_treasury' ? `<div style="font-size:0.72rem;color:#065f46;font-weight:800;margin-top:2px;">استلمها: ${h.receivedByTreasuryBy} (${String(h.receivedByTreasuryAt || '').slice(0, 10)})</div>` : ''}
                    ${h.treasuryRejectionNote ? `<div style="font-size:0.72rem;color:#dc2626;font-weight:900;margin-top:2px;">⚠️ ملاحظة الخزينة: ${h.treasuryRejectionNote}</div>` : ''}
                  </td>
                  <td style="text-align:right;font-size:0.76rem;">
                    ${h.driverName ? `<div>سائق العميل: <strong>${h.driverName}</strong>${h.carPlateNumber ? ` (سيارة ${h.carPlateNumber})` : ''}</div>` : ''}
                    ${h.notes ? `<div style="color:var(--text-muted);">${h.notes}</div>` : ''}
                  </td>
                  <td style="white-space:nowrap;">
                    <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center;">
                      ${canReceive && h.status === 'with_admin' ? `
                        <button type="button" class="btn btn-sm btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;padding:3px 8px;font-size:0.74rem;" onclick="dispatchCashHandoverToTreasury('${h.id}')">🚚 إرسال للخزينة</button>
                      ` : ''}
                      ${canConfirm && h.status !== 'received_treasury' ? `
                        <button type="button" class="btn btn-sm btn-success" style="font-weight:900;padding:3px 8px;font-size:0.74rem;" onclick="confirmCashHandoverReceivedInTreasury('${h.id}')">✅ تأكيد الاستلام بالخزينة</button>
                        ${h.status === 'in_transit' ? `<button type="button" class="btn btn-sm btn-outline" style="border-color:#dc2626;color:#dc2626;padding:3px 7px;font-size:0.72rem;" onclick="rejectCashHandoverBackToAdmin('${h.id}')">↩️ إرجاع</button>` : ''}
                      ` : ''}
                      <button type="button" class="btn btn-sm btn-outline" style="padding:3px 7px;font-size:0.72rem;" onclick="printSingleCashHandoverReceiptPdf('${h.id}')" title="طباعة إيصال تسليم واستلام داخلي">🖨️ إيصال</button>
                      ${isPartner ? `
                        <button type="button" class="btn btn-sm btn-accent" style="padding:3px 6px;font-size:0.72rem;" onclick="editClientCashHandoverAmountByPartner('${h.id}')" title="تعديل المبلغ (الشركاء فقط)">✏️</button>
                        <button type="button" class="btn btn-sm btn-danger" style="padding:3px 6px;font-size:0.72rem;" onclick="deleteClientCashHandoverByPartner('${h.id}')" title="حذف وعكس القيد (الشركاء فقط)">🗑️</button>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `;
            }).join('') || '<tr><td colspan="7" style="text-align:center;padding:16px;color:var(--text-muted);font-weight:800;">لا توجد حركات تسليم نقدية في هذا الفلتر حالياً.</td></tr>'}
          </tbody>
          ${filtered.length > 0 ? `
            <tfoot>
              <tr style="background:rgba(2,132,199,0.12);font-weight:900;">
                <td colspan="3">الإجمالي (${filtered.length} حركة)</td>
                <td style="color:#0369a1;font-size:0.96rem;">${fmtMoney(filtSum)}</td>
                <td colspan="3">مع الإداري: ${fmtMoney(m.withAdminTotal)} | في الطريق: ${fmtMoney(m.inTransitTotal)} | بالخزينة: ${fmtMoney(m.receivedTotal)}</td>
              </tr>
            </tfoot>
          ` : ''}
        </table>
      </div>
    </div>
  `;
}

function openClientCashHandoverModal(statusFilter = '') {
  if (!canViewClientCashHandover(currentUser)) {
    alert('⛔ حافظة تسليم تحصيلات العملاء متاحة للشركاء ومدير الحسابات والمحاسب والمدير الإداري فقط.');
    return;
  }
  if (statusFilter) _cashHandoverStatusFilter = statusFilter;
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  modalRoot.innerHTML = `
    <div id="cash-handover-standalone-modal" class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1120px;max-height:92vh;overflow-y:auto;">
        <div class="card-header" style="margin-bottom:10px;padding-bottom:8px;border-bottom:2px solid #0284c7;">
          <div class="card-title" style="color:#0369a1;">💼➡️🏦 حافظة تسليم واستلام تحصيلات العملاء للخزينة</div>
          <button type="button" class="btn btn-sm btn-outline" onclick="closeModal()">✕ إغلاق</button>
        </div>
        ${renderClientCashHandoverTabHtml()}
      </div>
    </div>
  `;
}

function printSingleCashHandoverReceiptPdf(handoverId) {
  const h = (state?.clientCashHandovers || []).find(x => x && x.id === handoverId);
  if (!h || typeof triggerOfficialReportPdf !== 'function') return;
  const st = getCashHandoverStatusMeta(h.status);
  const bodyHtml = `
    <table class="pdf-report-table">
      <tbody>
        <tr><td style="width:32%;background:#f1f5f9;"><strong>رقم الإيصال الداخلي</strong></td><td><strong>${h.voucherNo}</strong></td><td style="width:22%;background:#f1f5f9;"><strong>التاريخ</strong></td><td><strong>${h.date}</strong></td></tr>
        <tr><td style="background:#f1f5f9;"><strong>اسم العميل / الكود</strong></td><td colspan="3" style="text-align:right;"><strong>${h.clientName} (${h.clientCode})</strong>${h.orderNumber ? ` — طلبية: ${h.orderNumber}` : ''}</td></tr>
        <tr style="background:#ecfdf5;"><td><strong>المبلغ النقدي المستلم</strong></td><td colspan="3" style="font-size:15px;font-weight:900;color:#047857;">${fmtMoney(h.amount)} (تم خصمه فوراً من مديونية العميل)</td></tr>
        <tr><td style="background:#f1f5f9;"><strong>الحالة الحالية للنقدية</strong></td><td colspan="3"><strong>${st.label}</strong></td></tr>
        <tr><td style="background:#f1f5f9;"><strong>سائق / مندوب العميل</strong></td><td>${h.driverName || '—'}</td><td style="background:#f1f5f9;"><strong>رقم السيارة</strong></td><td>${h.carPlateNumber || '—'}</td></tr>
        <tr><td style="background:#f1f5f9;"><strong>المستلم بالمصنع</strong></td><td>${h.receivedByAdminName || 'المدير الإداري'}</td><td style="background:#f1f5f9;"><strong>الوسيط للخزينة</strong></td><td>${h.courierName || 'لم يُرسل بعد'}</td></tr>
        <tr><td style="background:#f1f5f9;"><strong>تأكيد خزينة الشركة</strong></td><td colspan="3">${h.status === 'received_treasury' ? `✅ تم الاستلام والإيداع بالخزينة بواسطة (${h.receivedByTreasuryBy}) بتاريخ ${String(h.receivedByTreasuryAt || '').slice(0, 16).replace('T', ' ')}` : '⏳ بانتظار تأكيد الاستلام في خزينة مدير الحسابات'}</td></tr>
        ${h.notes ? `<tr><td style="background:#f1f5f9;"><strong>ملاحظات</strong></td><td colspan="3" style="text-align:right;">${h.notes}</td></tr>` : ''}
      </tbody>
    </table>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:26px;text-align:center;font-weight:800;font-size:11px;">
      <div>المُسلّم (المدير الإداري)<br/><br/>.....................................</div>
      <div>الوسيط / السائق الناقل<br/><br/>.....................................</div>
      <div>المستلم (مدير الحسابات / الخزينة)<br/><br/>.....................................</div>
    </div>
  `;
  triggerOfficialReportPdf(`🧾 إيصال تسليم واستلام نقدية داخلي (${h.voucherNo})`, `تحصيل العميل: ${h.clientName} — المبلغ: ${fmtMoney(h.amount)}`, bodyHtml, false);
}

function printCashHandoverLedgerReportPdf() {
  if (!canViewClientCashHandover(currentUser) || typeof triggerOfficialReportPdf !== 'function') return;
  const m = computeClientCashHandoverMetrics();
  const bodyHtml = `
    <table class="pdf-report-table">
      <thead>
        <tr><th>الإيصال</th><th>التاريخ</th><th>العميل</th><th>المبلغ</th><th>الحالة الحالية</th><th>السائق / الوسيط</th><th>تأكيد الخزينة</th></tr>
      </thead>
      <tbody>
        ${m.all.map(h => {
          const st = getCashHandoverStatusMeta(h.status);
          return `
            <tr>
              <td><strong>${h.voucherNo}</strong></td>
              <td>${h.date}</td>
              <td style="text-align:right;"><strong>${h.clientName}</strong></td>
              <td><strong>${fmtMoney(h.amount)}</strong></td>
              <td>${st.label}</td>
              <td>${h.courierName || h.driverName || '—'}</td>
              <td>${h.status === 'received_treasury' ? `${h.receivedByTreasuryBy} (${String(h.receivedByTreasuryAt || '').slice(0, 10)})` : 'بانتظار الاستلام'}</td>
            </tr>
          `;
        }).join('') || '<tr><td colspan="7">لا توجد حركات مسجلة</td></tr>'}
      </tbody>
      <tfoot>
        <tr style="background:#e0f2fe;font-weight:900;">
          <td colspan="3">الإجمالي (${m.all.length} حركة)</td>
          <td>${fmtMoney(m.grandTotal)}</td>
          <td colspan="3">مع الإداري: ${fmtMoney(m.withAdminTotal)} | في الطريق: ${fmtMoney(m.inTransitTotal)} | بالخزينة: ${fmtMoney(m.receivedTotal)}</td>
        </tr>
      </tfoot>
    </table>
  `;
  triggerOfficialReportPdf(
    '💼➡️🏦 كشف حافظة تسليم واستلام تحصيلات العملاء للخزينة',
    `مع الإداري: ${fmtMoney(m.withAdminTotal)} | في الطريق: ${fmtMoney(m.inTransitTotal)} | مستلمة بالخزينة: ${fmtMoney(m.receivedTotal)}`,
    bodyHtml,
    false
  );
}
