/* ============================================================================
   INDEPENDENT PALLET DEPOSIT CUSTODY VAULT & CLIENT PALLET RETURNS (v202)
   - Permissions:
     * Partners (عبد المنعم / وهدان) + Admin Manager (المدير الإداري): FULL CRUD
       (Add new/old deposits, partial/full refunds, receive partial/full client pallets,
       edit any movement, delete any movement — all updating client accounts instantly!)
     * Accountant & Accounts Manager: READ-ONLY visibility & PDF printing ONLY!
   - Completely isolated from Admin Manager Expense/Scrap Custody & Accounts Manager Treasury.
   ============================================================================ */

let _palletDepositVaultClientFilter = 'all';
let _palletDepositVaultStatusFilter = 'all'; // 'all' | 'has_deposit' | 'debt_only' | 'refunded_zero'

function setPalletDepositVaultFilter(statusFilter, clientFilter) {
  if (typeof statusFilter === 'string') _palletDepositVaultStatusFilter = statusFilter;
  if (typeof clientFilter === 'string') _palletDepositVaultClientFilter = clientFilter;
  refreshActivePalletDepositVaultViews();
}

function canManagePalletDepositVault(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return true;
  return false;
}

function canViewPalletDepositVault(user = currentUser) {
  if (!user) return false;
  if (canManagePalletDepositVault(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  if (user.roleKey === 'accountant' || user.id === 'u-4') return true;
  return false;
}

// Allow Partners, Admin Manager, Accountant & Accounts Manager to record new pallet deposit / return movements
function canInputPalletDepositVault(user = currentUser) {
  if (!user) return false;
  if (canManagePalletDepositVault(user)) return true;
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return true;
  if (user.roleKey === 'accountant' || user.id === 'u-4') return true;
  return false;
}

function getPalletDepositVaultOpeningBalance() {
  return +Number(state?.factoryInfo?.palletDepositVaultOpeningBalance || 0).toFixed(2);
}

function setPalletDepositVaultOpeningBalanceByPartner() {
  if (!canManagePalletDepositVault(currentUser)) {
    alert('⛔ ضبط الرصيد الافتتاحي لخزنة تأمين الطبالي متاح للشركاء والمدير الإداري فقط!');
    return;
  }
  const cur = getPalletDepositVaultOpeningBalance();
  const raw = prompt('🛡️ أدخل الرصيد الافتتاحي لخزنة تأمين الطبالي (ج.م) قبل العمل على البرنامج:', String(cur));
  if (raw === null) return;
  const val = Number(String(raw).trim());
  if (!Number.isFinite(val)) {
    alert('⚠️ يرجى إدخال رقم صحيح.');
    return;
  }
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.palletDepositVaultOpeningBalance = +val.toFixed(2);
  state.factoryInfo.palletDepositVaultOpeningUpdatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  saveState(`🛡️ ضبط الرصيد الافتتاحي لخزنة تأمين الطبالي إلى ${fmtMoney(val)} بواسطة ${currentUser?.name}`);
  refreshActivePalletDepositVaultViews();
}

function recalculateClientPalletBalanceInstant(clientIdOrName) {
  if (!state || !clientIdOrName) return;
  const clientObj = (state.partners || []).find(p => p && (p.id === clientIdOrName || (p.name && p.name.trim() === String(clientIdOrName).trim())));
  if (!clientObj) return;
  const pms = (state.palletMovements || []).filter(pm => pm && (
    (pm.clientId && pm.clientId === clientObj.id) ||
    (!pm.clientId && pm.clientName && clientObj.name && pm.clientName.trim() === clientObj.name.trim())
  ));
  const delSum = Number(clientObj.openingPalletsDelivered || 0) + pms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  const recSum = Number(clientObj.openingPalletsReceived || 0) + pms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  clientObj.finalNetPallets = Math.max(0, delSum - recSum);
  clientObj.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso(clientObj.updatedAt) : new Date().toISOString();
  if (typeof recalculateClientAccountChainFromOpeningBalance === 'function') {
    try { recalculateClientAccountChainFromOpeningBalance(clientObj.id, true); } catch (_) {}
  }
}

function refreshActivePalletDepositVaultViews() {
  const modalRoot = document.getElementById('modal-root');
  if (typeof _adminCustodyModalSubTab !== 'undefined' && _adminCustodyModalSubTab === 'pallet_deposit_vault' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
    if (modalRoot && modalRoot.innerHTML && modalRoot.innerHTML.includes('openAdminCustodyAndTimesheetWindowModal')) {
      openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault');
      return;
    }
  }
  if (typeof _followUpLedgerSubTab !== 'undefined' && _followUpLedgerSubTab === 'pallet_deposit_vault' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
    openAccountsManagerBreakEvenWindowModal('followup_ledgers');
    return;
  }
  if (typeof render === 'function') render();
}

function computePalletDepositVaultMetrics() {
  const allFin = (Array.isArray(state?.financialTransactions) ? state.financialTransactions : []).filter(Boolean);
  const allPms = (Array.isArray(state?.palletMovements) ? state.palletMovements : []).filter(Boolean);
  const allClients = (Array.isArray(state?.partners) ? state.partners : []).filter(p => p && p.type !== 'supplier');
  const openingBalance = getPalletDepositVaultOpeningBalance();
  const defaultPalletPrice = Number(state?.catalog?.woodenPalletUnitPrice || 500);

  // 1) Financial Pallet Deposit / Refund rows
  const finRows = allFin
    .filter(tx => tx.accountType === 'pallet_deposit' || tx.type === 'pallet_deposit_payment' || tx.type === 'pallet_deposit_refund')
    .filter(tx => Number(tx.paidAmount || tx.totalAmount || 0) > 0)
    .map(tx => {
      const isRefund = tx.type === 'pallet_deposit_refund';
      const amt = +Number(tx.paidAmount || tx.totalAmount || 0).toFixed(2);
      const pm = String(tx.paymentMethod || '');
      const isBankHeld = pm.includes('تحويل بنكي') || Boolean(tx.bankAccountId);
      const clientObj = allClients.find(p => (tx.partnerId && p.id === tx.partnerId) || (tx.partnerName && p.name && p.name.trim() === tx.partnerName.trim()));
      return {
        id: tx.id,
        recordKind: 'fin',
        date: String(tx.date || '').slice(0, 10),
        createdAt: tx.createdAt || tx.updatedAt || '',
        clientId: clientObj ? clientObj.id : (tx.partnerId || tx.partnerName || 'unknown'),
        clientCode: clientObj ? (clientObj.code || 'CL') : (tx.partnerCode || 'CL'),
        clientName: clientObj ? clientObj.name : (tx.partnerName || 'عميل'),
        opMode: isRefund ? 'refund' : (tx.isOldPalletDeposit ? 'old_collect' : 'collect'),
        isRefund,
        isOldDeposit: Boolean(tx.isOldPalletDeposit),
        palletsCount: Math.max(0, Number(tx.palletsCount || 0)),
        amount: amt,
        collectAmt: isRefund ? 0 : amt,
        refundAmt: isRefund ? amt : 0,
        isBankHeld,
        linkedPalletMovementId: tx.linkedPalletMovementId || '',
        voucherNo: tx.voucherNo || '—',
        description: tx.description || (isRefund ? 'رد تأمين طبالي للعميل' : 'تحصيل تأمين طبالي من العميل'),
        createdBy: tx.createdBy || ''
      };
    });

  // 2) Physical Pallet Return movements (receivedCount > 0, not already linked to a fin refund)
  const linkedPmIds = new Set(finRows.map(r => r.linkedPalletMovementId).filter(Boolean));
  const palletReturnRows = allPms
    .filter(pm => Number(pm.receivedCount || 0) > 0 && !linkedPmIds.has(pm.id))
    .map(pm => {
      const clientObj = allClients.find(p => (pm.clientId && p.id === pm.clientId) || (pm.clientName && p.name && p.name.trim() === pm.clientName.trim()));
      return {
        id: pm.id,
        recordKind: 'pallet_return',
        date: String(pm.date || '').slice(0, 10),
        createdAt: pm.createdAt || pm.updatedAt || '',
        clientId: clientObj ? clientObj.id : (pm.clientId || pm.clientName || 'unknown'),
        clientCode: clientObj ? (clientObj.code || 'CL') : (pm.clientCode || 'CL'),
        clientName: clientObj ? clientObj.name : (pm.clientName || 'عميل'),
        opMode: 'receive_pallets_only',
        isRefund: false,
        isOldDeposit: false,
        palletsCount: Math.max(0, Number(pm.receivedCount || 0)),
        amount: 0,
        collectAmt: 0,
        refundAmt: 0,
        isBankHeld: false,
        linkedPalletMovementId: '',
        voucherNo: pm.voucherNo || 'استلام طبالي',
        description: pm.notes || `استلام عدد (${pm.receivedCount}) طبلية مرتجعة من العميل`,
        createdBy: pm.createdBy || ''
      };
    });

  const combinedChrono = [...finRows, ...palletReturnRows].sort((a, b) => {
    const dc = String(a.date || '').localeCompare(String(b.date || ''));
    if (dc !== 0) return dc;
    return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
  });

  let runningVault = openingBalance;
  const rows = combinedChrono.map(r => {
    if (r.recordKind === 'fin' && !r.isBankHeld) {
      runningVault = +(runningVault + r.collectAmt - r.refundAmt).toFixed(2);
    }
    return { ...r, runningVaultBalance: runningVault };
  });

  const cashFinRows = rows.filter(r => r.recordKind === 'fin' && !r.isBankHeld);
  const totalCollected = +cashFinRows.reduce((s, r) => s + r.collectAmt, 0).toFixed(2);
  const totalRefunded = +cashFinRows.reduce((s, r) => s + r.refundAmt, 0).toFixed(2);
  const liveVaultBalance = +(openingBalance + totalCollected - totalRefunded).toFixed(2);

  // Per-Client unified summary (BOTH deposit balances AND physical pallets held / owed!)
  const clientMap = new Map();
  const ensureClientEntry = (clientObj, fallbackId, fallbackCode, fallbackName) => {
    const key = clientObj ? clientObj.id : (fallbackId || fallbackName);
    if (!clientMap.has(key)) {
      const unitP = Number(clientObj?.palletUnitPrice || defaultPalletPrice || 500);
      const clientPms = clientObj ? allPms.filter(pm => (pm.clientId && pm.clientId === clientObj.id) || (!pm.clientId && pm.clientName && clientObj.name && pm.clientName.trim() === clientObj.name.trim())) : [];
      const delCnt = Number(clientObj?.openingPalletsDelivered || 0) + clientPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
      const recCnt = Number(clientObj?.openingPalletsReceived || 0) + clientPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
      const netPalletsAtClient = Math.max(0, delCnt - recCnt);
      clientMap.set(key, {
        clientId: key,
        clientCode: clientObj ? (clientObj.code || 'CL') : (fallbackCode || 'CL'),
        clientName: clientObj ? clientObj.name : (fallbackName || 'عميل'),
        palletUnitPrice: unitP,
        palletsDeliveredTotal: delCnt,
        palletsReturnedTotal: recCnt,
        netPalletsAtClient,
        palletsDebtValue: +(netPalletsAtClient * unitP).toFixed(2),
        totalCollected: 0,
        totalRefunded: 0,
        palletsDepositPaidCount: 0,
        palletsDepositRefundedCount: 0,
        netBalance: 0,
        depositDates: [],
        refundDates: [],
        returnDates: [],
        txCount: 0
      });
    }
    return clientMap.get(key);
  };

  // Seed all clients who currently have physical pallets owed (e.g. مصنع الفنيه: 12 pallets)
  for (const cl of allClients) {
    const cPms = allPms.filter(pm => (pm.clientId && pm.clientId === cl.id) || (!pm.clientId && pm.clientName && cl.name && pm.clientName.trim() === cl.name.trim()));
    const del = Number(cl.openingPalletsDelivered || 0) + cPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
    const rec = Number(cl.openingPalletsReceived || 0) + cPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
    if (del - rec > 0) {
      ensureClientEntry(cl, cl.id, cl.code, cl.name);
    }
  }

  for (const r of rows) {
    const cl = allClients.find(p => p.id === r.clientId || (p.name && p.name.trim() === r.clientName.trim()));
    const c = ensureClientEntry(cl, r.clientId, r.clientCode, r.clientName);
    c.txCount += 1;
    if (r.recordKind === 'pallet_return') {
      if (r.date && !c.returnDates.includes(r.date)) c.returnDates.push(r.date);
    } else if (r.isRefund) {
      c.totalRefunded = +(c.totalRefunded + r.refundAmt).toFixed(2);
      c.palletsDepositRefundedCount += r.palletsCount;
      if (r.date && !c.refundDates.includes(r.date)) c.refundDates.push(r.date);
    } else {
      c.totalCollected = +(c.totalCollected + r.collectAmt).toFixed(2);
      c.palletsDepositPaidCount += r.palletsCount;
      if (r.date && !c.depositDates.includes(r.date)) c.depositDates.push(r.date);
    }
    c.netBalance = +(c.totalCollected - c.totalRefunded).toFixed(2);
  }

  const clientSummaries = Array.from(clientMap.values()).sort((a, b) => {
    const aHasDep = a.netBalance > 0 ? 2 : (a.netPalletsAtClient > 0 ? 1 : 0);
    const bHasDep = b.netBalance > 0 ? 2 : (b.netPalletsAtClient > 0 ? 1 : 0);
    if (bHasDep !== aHasDep) return bHasDep - aHasDep;
    if (b.netBalance !== a.netBalance) return b.netBalance - a.netBalance;
    return b.netPalletsAtClient - a.netPalletsAtClient;
  });

  const activeDepositClientsCount = clientSummaries.filter(c => c.netBalance > 0).length;
  const totalPalletsAtAllClients = clientSummaries.reduce((s, c) => s + c.netPalletsAtClient, 0);

  return {
    openingBalance,
    totalCollected,
    totalRefunded,
    liveVaultBalance,
    activeDepositClientsCount,
    totalPalletsAtAllClients,
    clientSummaries,
    rows
  };
}

function onPalletDepositVaultOpModeChanged() {
  const mode = document.getElementById('pdv-op-mode')?.value || 'collect';
  const amtBox = document.getElementById('pdv-amount-box');
  const amtInp = document.getElementById('pdv-amount');
  const syncRetBox = document.getElementById('pdv-sync-return-box');
  const syncDelBox = document.getElementById('pdv-sync-deliver-box');
  const syncDelChk = document.getElementById('pdv-sync-deliver-chk');
  const pltLbl = document.getElementById('pdv-pallets-label');
  const submitBtn = document.getElementById('pdv-submit-btn');

  const isPalletsOnly = mode === 'receive_pallets_only';
  const isCollectMode = mode === 'collect' || mode === 'old_collect';
  if (amtBox) amtBox.style.display = isPalletsOnly ? 'none' : 'block';
  if (amtInp) amtInp.required = !isPalletsOnly;
  if (syncRetBox) syncRetBox.style.display = mode === 'refund' ? 'flex' : 'none';
  if (syncDelBox) syncDelBox.style.display = isCollectMode ? 'flex' : 'none';
  if (syncDelChk && isCollectMode) {
    const cid = document.getElementById('pdv-client-id')?.value || '';
    const info = cid ? getClientPalletUnitPriceAndNet(cid) : { netPallets: 0 };
    syncDelChk.checked = mode === 'old_collect' || info.netPallets === 0;
  }
  if (pltLbl) {
    pltLbl.textContent = isPalletsOnly
      ? '🪵 عدد الطبالي المستلمة من العميل الآن *'
      : mode === 'refund'
        ? '🪵 عدد الطبالي المرتجعة (إن وجدت)'
        : '🪵 عدد الطبالي المؤمّن عليها';
  }
  if (submitBtn) {
    submitBtn.textContent = isPalletsOnly
      ? '🪵 حفظ استلام الطبالي وتعديل حساب العميل فوراً'
      : mode === 'refund'
        ? '📤 حفظ رد التأمين وتعديل الخزنة وحساب العميل فوراً'
        : mode === 'old_collect'
          ? '⏮️ حفظ تأمين طبالي قديم في الخزنة فوراً'
          : '💾 حفظ تحصيل التأمين في خزنة الطبالي فوراً';
  }
}

function prefillPalletDepositVaultForm(mode, clientId, suggestedAmount = 0, suggestedPallets = 0) {
  const srchEl = document.getElementById('pdv-client-search');
  if (srchEl && srchEl.value) {
    srchEl.value = '';
    filterPalletVaultClientSelectLive('');
  }
  const modeEl = document.getElementById('pdv-op-mode');
  const clEl = document.getElementById('pdv-client-id');
  const amtEl = document.getElementById('pdv-amount');
  const pltEl = document.getElementById('pdv-pallets-count');
  const descEl = document.getElementById('pdv-desc');
  if (modeEl) modeEl.value = mode;
  if (clEl && clientId) clEl.value = clientId;
  if (pltEl) pltEl.value = Math.max(1, Number(suggestedPallets || 1));
  if (amtEl) amtEl.value = mode === 'receive_pallets_only' ? 0 : (Number(suggestedAmount) > 0 ? Number(suggestedAmount) : '');
  if (descEl) {
    descEl.value = mode === 'receive_pallets_only'
      ? 'استلام جزء من الطبالي اللي على العميل (تخفيض مديونية الطبالي)'
      : mode === 'refund'
        ? 'رد جزء / كل تأمين الطبالي للعميل من خزنة تأمين الطبالي'
        : mode === 'old_collect'
          ? 'إضافة تأمين طبالي قديم سابق في خزنة تأمين الطبالي'
          : 'استلام تأمين طبالي من العميل في خزنة تأمين الطبالي';
  }
  selectPalletVaultModeQuickBtn(mode);
  if (modeEl && typeof modeEl.scrollIntoView === 'function') {
    modeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (mode === 'receive_pallets_only' && pltEl) pltEl.focus();
  else if (amtEl) amtEl.focus();
}

function submitPalletDepositVaultTxForm(e) {
  if (e) e.preventDefault();
  if (!canInputPalletDepositVault(currentUser)) {
    alert('⛔ الإضافة والتحصيل والرد واستلام الطبالي متاحة للشركاء والمدير الإداري والمحاسب ومدير الحسابات فقط!');
    return;
  }
  const date = document.getElementById('pdv-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const mode = document.getElementById('pdv-op-mode')?.value || 'collect';
  const clientId = document.getElementById('pdv-client-id')?.value || '';
  const palletsCount = Math.max(0, Math.round(Number(document.getElementById('pdv-pallets-count')?.value || 0)));
  const amount = +Math.max(0, Number(document.getElementById('pdv-amount')?.value || 0)).toFixed(2);
  const syncReturnPalletsOnRefund = Boolean(document.getElementById('pdv-sync-return-chk')?.checked);
  const syncDeliverPalletsOnCollect = Boolean(document.getElementById('pdv-sync-deliver-chk')?.checked);
  const desc = (document.getElementById('pdv-desc')?.value || '').trim();
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);

  if (!clientObj) {
    alert('⚠️ يرجى اختيار العميل أولاً.');
    return;
  }

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const unitPrice = Number(clientObj.palletUnitPrice || state?.catalog?.woodenPalletUnitPrice || 500);

  // Mode 1: Receive partial/full physical pallets from client WITHOUT cash refund (e.g. مصنع الفنيه)
  if (mode === 'receive_pallets_only') {
    if (palletsCount <= 0) {
      alert('⚠️ يرجى إدخال عدد الطبالي المستلمة من العميل (أكبر من صفر).');
      return;
    }
    state.palletMovements = Array.isArray(state.palletMovements) ? state.palletMovements : [];
    const pmId = typeof uid === 'function' ? uid('plm') : ('plm-' + Date.now());
    state.palletMovements.unshift({
      id: pmId,
      voucherNo: 'PLT-IN-' + String(Date.now()).slice(-4),
      date,
      clientId: clientObj.id,
      clientCode: clientObj.code || 'CL',
      clientName: clientObj.name,
      deliveredCount: 0,
      receivedCount: palletsCount,
      palletUnitPrice: unitPrice,
      totalDeliveredValue: 0,
      totalReceivedValue: +(palletsCount * unitPrice).toFixed(2),
      source: 'pallet_deposit_vault',
      notes: desc || `استلام عدد (${palletsCount}) طبلية مرتجعة من العميل ${clientObj.name}`,
      createdBy: currentUser?.name || 'المدير الإداري',
      createdAt: now,
      updatedAt: now
    });
    recalculateClientPalletBalanceInstant(clientObj.id);
    saveState(`🪵↩️ استلام عدد (${palletsCount}) طبلية مرتجعة من العميل (${clientObj.name}) وتخفيض رصيد الطبالي عليه لحظياً بواسطة ${currentUser?.name}`);
    if (typeof showToast === 'function') showToast(`✅ تم استلام (${palletsCount}) طبلية من ${clientObj.name} وتحديث حساباته فوراً`, 'success');
    refreshActivePalletDepositVaultViews();
    return;
  }

  // Modes 2/3/4: Financial Collect / Old Collect / Partial or Full Refund
  if (amount <= 0) {
    alert('⚠️ يرجى إدخال مبلغ تأمين صحيح أكبر من صفر.');
    return;
  }

  const isRefund = mode === 'refund';
  const isOld = mode === 'old_collect';
  const targetTxType = isRefund ? 'pallet_deposit_refund' : 'pallet_deposit_payment';
  const existingDup = (state.financialTransactions || []).find(tx =>
    tx &&
    tx.type === targetTxType &&
    tx.partnerId === clientObj.id &&
    String(tx.date || '').slice(0, 10) === String(date || '').slice(0, 10) &&
    Math.abs(Number(tx.paidAmount || tx.totalAmount || 0) - amount) < 0.01
  );
  if (existingDup) {
    const okDup = confirm(
      `⚠️ تنبيه منع التكرار:\nيوجد بالفعل سند ${isRefund ? 'رد' : 'تحصيل'} تأمين طبالي مطابق تماماً للعميل (${clientObj.name}) بنفس المبلغ (${fmtMoney(amount)}) ونفس التاريخ (${date}) — رقم السند: ${existingDup.voucherNo || existingDup.id}.\n\nاضغط «إلغاء» لمنع التكرار، أو «موافق» فقط إذا كانت هذه حركة ثانية مختلفة فعلياً.`
    );
    if (!okDup) return;
  }

  const voucherNo = 'PDEP-' + String(Date.now()).slice(-5);
  const txId = typeof uid === 'function' ? uid('fin') : ('fin-' + Date.now());

  let linkedPmId = '';
  if (isRefund && syncReturnPalletsOnRefund && palletsCount > 0) {
    // Guard: never log extra returned pallets beyond current netPalletsAtClient (prevents double-return when car dispatch already returned them!)
    const curPms = (state.palletMovements || []).filter(pm => pm && (pm.clientId === clientObj.id || (!pm.clientId && pm.clientName && clientObj.name && pm.clientName.trim() === clientObj.name.trim())));
    const curDel = Number(clientObj.openingPalletsDelivered || 0) + curPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
    const curRec = Number(clientObj.openingPalletsReceived || 0) + curPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
    const curNetAtClient = Math.max(0, curDel - curRec);
    const effectiveReturnCount = Math.min(palletsCount, curNetAtClient);
    if (effectiveReturnCount > 0) {
      state.palletMovements = Array.isArray(state.palletMovements) ? state.palletMovements : [];
      linkedPmId = typeof uid === 'function' ? uid('plm') : ('plm-' + Date.now());
      state.palletMovements.unshift({
        id: linkedPmId,
        voucherNo,
        date,
        clientId: clientObj.id,
        clientCode: clientObj.code || 'CL',
        clientName: clientObj.name,
        deliveredCount: 0,
        receivedCount: effectiveReturnCount,
        palletUnitPrice: unitPrice,
        totalDeliveredValue: 0,
        totalReceivedValue: +(effectiveReturnCount * unitPrice).toFixed(2),
        linkedFinancialTxId: txId,
        source: 'pallet_deposit_vault_refund',
        notes: `استلام (${effectiveReturnCount}) طبلية مرتجعة مع رد تأمين (${fmtMoney(amount)}) — ${desc || clientObj.name}`,
        createdBy: currentUser?.name || 'المدير الإداري',
        createdAt: now,
        updatedAt: now
      });
    }
  } else if (!isRefund && syncDeliverPalletsOnCollect && palletsCount > 0) {
    state.palletMovements = Array.isArray(state.palletMovements) ? state.palletMovements : [];
    linkedPmId = typeof uid === 'function' ? uid('plm') : ('plm-' + Date.now());
    state.palletMovements.unshift({
      id: linkedPmId,
      voucherNo,
      date,
      clientId: clientObj.id,
      clientCode: clientObj.code || 'CL',
      clientName: clientObj.name,
      deliveredCount: palletsCount,
      receivedCount: 0,
      palletUnitPrice: unitPrice,
      totalDeliveredValue: +(palletsCount * unitPrice).toFixed(2),
      totalReceivedValue: 0,
      linkedFinancialTxId: txId,
      source: 'pallet_deposit_vault_collect',
      notes: `إثبات (${palletsCount}) طبلية طرف العميل مع تأمين (${fmtMoney(amount)}) — ${desc || clientObj.name}`,
      createdBy: currentUser?.name || 'المدير الإداري',
      createdAt: now,
      updatedAt: now
    });
  }

  state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
  state.financialTransactions.unshift({
    id: txId,
    voucherNo,
    date,
    type: isRefund ? 'pallet_deposit_refund' : 'pallet_deposit_payment',
    typeLabel: isRefund
      ? '🔄 رد تأمين طبالي للعميل (خزنة تأمين الطبالي)'
      : isOld
        ? '⏮️ تأمين طبالي قديم (خزنة تأمين الطبالي)'
        : '🛡️ تحصيل تأمين طبالي (خزنة تأمين الطبالي)',
    accountType: 'pallet_deposit',
    custodyVault: 'pallet_deposit_vault',
    isOldPalletDeposit: isOld,
    linkedPalletMovementId: linkedPmId,
    partnerId: clientObj.id,
    partnerCode: clientObj.code || 'CL',
    partnerName: clientObj.name,
    palletsCount,
    totalAmount: amount,
    paidAmount: amount,
    remainingAmount: 0,
    paymentMethod: 'خزنة تأمين الطبالي (المدير الإداري)',
    description: desc || (isRefund
      ? `رد تأمين طبالي (${palletsCount ? palletsCount + ' طبلية' : 'جزئي/كلي'}) للعميل ${clientObj.name}`
      : isOld
        ? `تأمين طبالي قديم (${palletsCount || '—'} طبلية) للعميل ${clientObj.name}`
        : `استلام تأمين عدد (${palletsCount || '—'}) طبلية من العميل ${clientObj.name}`),
    createdBy: currentUser?.name || 'المدير الإداري',
    createdAt: now,
    updatedAt: now
  });

  recalculateClientPalletBalanceInstant(clientObj.id);
  saveState(`🛡️ ${isRefund ? 'رد' : isOld ? 'إضافة قديم' : 'تحصيل'} تأمين طبالي للعميل (${clientObj.name}) بمبلغ ${fmtMoney(amount)} (${palletsCount} طبلية) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم تحديث خزنة تأمين الطبالي وحساب العميل (${clientObj.name}) لحظياً`, 'success');
  }
  refreshActivePalletDepositVaultViews();
}

function openEditPalletDepositVaultEntryModal(recordKind, recordId) {
  if (!canManagePalletDepositVault(currentUser)) {
    alert('⛔ تعديل حركات تأمين الطبالي متاح للشركاء والمدير الإداري فقط!');
    return;
  }
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  let rec = null;
  let curDate = '', curClientId = '', curType = 'collect', curPallets = 0, curAmount = 0, curDesc = '';

  if (recordKind === 'pallet_return') {
    rec = (state?.palletMovements || []).find(p => p && p.id === recordId);
    if (!rec) return;
    curDate = String(rec.date || '').slice(0, 10);
    curClientId = rec.clientId || '';
    curType = 'receive_pallets_only';
    curPallets = Number(rec.receivedCount || 0);
    curAmount = 0;
    curDesc = rec.notes || '';
  } else {
    rec = (state?.financialTransactions || []).find(t => t && t.id === recordId);
    if (!rec) return;
    curDate = String(rec.date || '').slice(0, 10);
    curClientId = rec.partnerId || '';
    curType = rec.type === 'pallet_deposit_refund' ? 'refund' : (rec.isOldPalletDeposit ? 'old_collect' : 'collect');
    curPallets = Number(rec.palletsCount || 0);
    curAmount = Number(rec.paidAmount || rec.totalAmount || 0);
    curDesc = rec.description || '';
  }

  const existing = document.getElementById('pdv-edit-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'pdv-edit-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10060';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:520px;">
      <div class="card-header">
        <div class="card-title">✏️ تعديل حركة ${recordKind === 'pallet_return' ? 'استلام طبالي مرتجعة' : 'تأمين طبالي'}</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('pdv-edit-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitEditPalletDepositVaultEntry(event, '${recordKind}', '${recordId}')">
        <div class="form-group">
          <label>📅 التاريخ *</label>
          <input id="pdve-date" type="date" class="form-control" value="${curDate}" required />
        </div>
        <div class="form-group">
          <label>👤 العميل *</label>
          <select id="pdve-client-id" class="form-control" required>
            ${clients.map(c => `<option value="${c.id}" ${c.id === curClientId ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}</option>`).join('')}
          </select>
        </div>
        ${recordKind === 'fin' ? `
          <div class="form-group">
            <label>🔄 نوع الحركة *</label>
            <select id="pdve-type" class="form-control">
              <option value="collect" ${curType === 'collect' ? 'selected' : ''}>📥 تحصيل تأمين طبالي (+)</option>
              <option value="old_collect" ${curType === 'old_collect' ? 'selected' : ''}>⏮️ تأمين طبالي قديم (+)</option>
              <option value="refund" ${curType === 'refund' ? 'selected' : ''}>📤 رد تأمين طبالي للعميل (−)</option>
            </select>
          </div>
        ` : ''}
        <div class="form-group">
          <label>🪵 عدد الطبالي</label>
          <input id="pdve-pallets" type="number" min="0" step="1" class="form-control" value="${curPallets}" required />
        </div>
        ${recordKind === 'fin' ? `
          <div class="form-group">
            <label>💰 المبلغ (ج.م) *</label>
            <input id="pdve-amount" type="number" step="0.01" min="0.01" class="form-control" value="${curAmount}" required style="font-weight:900;border-color:#7c3aed;" />
          </div>
        ` : ''}
        <div class="form-group">
          <label>📝 البيان</label>
          <input id="pdve-desc" type="text" class="form-control" value="${String(curDesc).replace(/"/g, '&quot;')}" />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('pdv-edit-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;">💾 حفظ التعديل وتحديث الحسابات لحظياً</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitEditPalletDepositVaultEntry(e, recordKind, recordId) {
  if (e) e.preventDefault();
  if (!canManagePalletDepositVault(currentUser)) return;
  const date = document.getElementById('pdve-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  const clientId = document.getElementById('pdve-client-id')?.value || '';
  const palletsCount = Math.max(0, Math.round(Number(document.getElementById('pdve-pallets')?.value || 0)));
  const desc = (document.getElementById('pdve-desc')?.value || '').trim();
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);
  if (!clientObj) return;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();

  if (recordKind === 'pallet_return') {
    const pm = (state?.palletMovements || []).find(p => p && p.id === recordId);
    if (!pm) return;
    const oldClientId = pm.clientId;
    const unitP = Number(pm.palletUnitPrice || clientObj.palletUnitPrice || state?.catalog?.woodenPalletUnitPrice || 500);
    pm.date = date;
    pm.clientId = clientObj.id;
    pm.clientCode = clientObj.code || 'CL';
    pm.clientName = clientObj.name;
    pm.receivedCount = palletsCount;
    pm.totalReceivedValue = +(palletsCount * unitP).toFixed(2);
    pm.notes = desc || pm.notes;
    pm.updatedAt = now;
    if (oldClientId && oldClientId !== clientObj.id) recalculateClientPalletBalanceInstant(oldClientId);
    recalculateClientPalletBalanceInstant(clientObj.id);
  } else {
    const tx = (state?.financialTransactions || []).find(t => t && t.id === recordId);
    if (!tx) return;
    const oldClientId = tx.partnerId;
    const newMode = document.getElementById('pdve-type')?.value || 'collect';
    const amount = +Math.max(0.01, Number(document.getElementById('pdve-amount')?.value || 0)).toFixed(2);
    const isRefund = newMode === 'refund';
    tx.date = date;
    tx.partnerId = clientObj.id;
    tx.partnerCode = clientObj.code || 'CL';
    tx.partnerName = clientObj.name;
    tx.type = isRefund ? 'pallet_deposit_refund' : 'pallet_deposit_payment';
    tx.typeLabel = isRefund ? '🔄 رد تأمين طبالي للعميل (خزنة تأمين الطبالي)' : newMode === 'old_collect' ? '⏮️ تأمين طبالي قديم (خزنة تأمين الطبالي)' : '🛡️ تحصيل تأمين طبالي (خزنة تأمين الطبالي)';
    tx.isOldPalletDeposit = newMode === 'old_collect';
    tx.palletsCount = palletsCount;
    tx.totalAmount = amount;
    tx.paidAmount = amount;
    tx.description = desc || tx.description;
    tx.updatedAt = now;
    if (tx.linkedPalletMovementId) {
      const lpm = (state?.palletMovements || []).find(p => p && p.id === tx.linkedPalletMovementId);
      if (lpm) {
        const unitP = Number(lpm.palletUnitPrice || clientObj.palletUnitPrice || 500);
        lpm.date = date;
        lpm.clientId = clientObj.id;
        lpm.clientCode = clientObj.code || 'CL';
        lpm.clientName = clientObj.name;
        if (isRefund) {
          lpm.deliveredCount = 0;
          lpm.receivedCount = palletsCount;
          lpm.totalDeliveredValue = 0;
          lpm.totalReceivedValue = +(palletsCount * unitP).toFixed(2);
        } else {
          lpm.deliveredCount = palletsCount;
          lpm.receivedCount = 0;
          lpm.totalDeliveredValue = +(palletsCount * unitP).toFixed(2);
          lpm.totalReceivedValue = 0;
        }
        lpm.updatedAt = now;
      }
    }
    if (oldClientId && oldClientId !== clientObj.id) recalculateClientPalletBalanceInstant(oldClientId);
    recalculateClientPalletBalanceInstant(clientObj.id);
  }

  document.getElementById('pdv-edit-overlay')?.remove();
  saveState(`✏️ تعديل حركة في خزنة تأمين الطبالي للعميل (${clientObj.name}) بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast('✅ تم حفظ التعديل وتحديث الخزنة وحساب العميل لحظياً', 'success');
  refreshActivePalletDepositVaultViews();
}

function deletePalletDepositVaultEntry(recordKind, recordId) {
  if (!canManagePalletDepositVault(currentUser)) {
    alert('⛔ حذف حركات تأمين الطبالي متاح للشركاء والمدير الإداري فقط!');
    return;
  }
  if (recordKind === 'pallet_return') {
    const pm = (state?.palletMovements || []).find(p => p && p.id === recordId);
    if (!pm) return;
    if (!confirm(`🗑️ هل تريد حذف حركة استلام (${pm.receivedCount} طبلية) من العميل (${pm.clientName}) وإرجاع رصيد الطبالي عليه فوراً؟`)) return;
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(pm.id);
    state.palletMovements = (state.palletMovements || []).filter(p => p && p.id !== recordId);
    recalculateClientPalletBalanceInstant(pm.clientId || pm.clientName);
    saveState(`🗑️ حذف حركة استلام (${pm.receivedCount} طبلية) للعميل (${pm.clientName}) بواسطة ${currentUser?.name}`);
    refreshActivePalletDepositVaultViews();
    return;
  }

  const tx = (state?.financialTransactions || []).find(t => t && t.id === recordId);
  if (!tx) return;
  if (!confirm(`🗑️ هل تريد حذف حركة تأمين الطبالي (${tx.partnerName} — ${fmtMoney(tx.paidAmount || tx.totalAmount)}) وتحديث الخزنة وحساب العميل فوراً؟`)) return;
  if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.id);
  state.financialTransactions = (state.financialTransactions || []).filter(t => t && t.id !== recordId);
  if (tx.linkedPalletMovementId) {
    if (typeof markRecordIdDeleted === 'function') markRecordIdDeleted(tx.linkedPalletMovementId);
    state.palletMovements = (state.palletMovements || []).filter(p => p && p.id !== tx.linkedPalletMovementId);
  }
  if (typeof removeLinkedAutoSyncTransactionsForFinTx === 'function') {
    removeLinkedAutoSyncTransactionsForFinTx(tx.id);
  }
  recalculateClientPalletBalanceInstant(tx.partnerId || tx.partnerName);
  saveState(`🗑️ حذف حركة تأمين طبالي (${tx.partnerName} — ${fmtMoney(tx.paidAmount || tx.totalAmount)}) بواسطة ${currentUser?.name}`);
  refreshActivePalletDepositVaultViews();
}

function normalizePalletSearchArabic(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function getClientSearchHaystackText(c) {
  if (!c) return '';
  const aliases = Array.isArray(c.aliases) ? c.aliases.join(' ') : '';
  return `${c.code || ''} ${c.name || ''} ${c.contactPerson || ''} ${aliases} ${c.city || ''} ${c.phone || ''}`;
}

function getClientPalletUnitPriceAndNet(clientId) {
  const defaultPrice = Number(state?.catalog?.woodenPalletUnitPrice || 500);
  const cl = (state?.partners || []).find(p => p && p.id === clientId);
  if (!cl) return { unitPrice: defaultPrice, netPallets: 0, netDeposit: 0 };
  const unitPrice = Number(cl.palletUnitPrice || defaultPrice || 500);
  const pms = (state?.palletMovements || []).filter(pm => pm && (
    (pm.clientId && pm.clientId === cl.id) ||
    (!pm.clientId && pm.clientName && cl.name && pm.clientName.trim() === cl.name.trim())
  ));
  const delSum = Number(cl.openingPalletsDelivered || 0) + pms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  const recSum = Number(cl.openingPalletsReceived || 0) + pms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  const netPallets = Math.max(0, delSum - recSum);
  const finTxs = (state?.financialTransactions || []).filter(tx => tx &&
    (tx.accountType === 'pallet_deposit' || tx.type === 'pallet_deposit_payment' || tx.type === 'pallet_deposit_refund') &&
    ((tx.partnerId && tx.partnerId === cl.id) || (tx.partnerName && cl.name && tx.partnerName.trim() === cl.name.trim()))
  );
  let depCol = 0, depRef = 0;
  finTxs.forEach(tx => {
    const amt = Number(tx.paidAmount || tx.totalAmount || 0);
    if (tx.type === 'pallet_deposit_refund') depRef += amt;
    else depCol += amt;
  });
  return { unitPrice, netPallets, netDeposit: +(depCol - depRef).toFixed(2) };
}

function onPalletDepositVaultClientChanged(clientId) {
  if (!clientId) return;
  const mode = document.getElementById('pdv-op-mode')?.value || 'collect';
  const pltEl = document.getElementById('pdv-pallets-count');
  const amtEl = document.getElementById('pdv-amount');
  const info = getClientPalletUnitPriceAndNet(clientId);
  const suggestedCount = info.netPallets > 0 ? info.netPallets : 2;
  if (pltEl) pltEl.value = suggestedCount;
  if (amtEl && mode !== 'receive_pallets_only') {
    if (mode === 'refund' && info.netDeposit > 0) {
      amtEl.value = info.netDeposit;
    } else {
      amtEl.value = +(suggestedCount * info.unitPrice).toFixed(2);
    }
  }
  const syncDelChk = document.getElementById('pdv-sync-deliver-chk');
  if (syncDelChk && (mode === 'collect' || mode === 'old_collect')) {
    syncDelChk.checked = mode === 'old_collect' || info.netPallets === 0;
  }
}

function onPalletDepositVaultPalletsInputChanged(rawVal) {
  const mode = document.getElementById('pdv-op-mode')?.value || 'collect';
  const amtEl = document.getElementById('pdv-amount');
  if (!amtEl || mode === 'receive_pallets_only') return;
  const cnt = Math.max(0, Number(rawVal || 0));
  if (cnt <= 0) return;
  const clientId = document.getElementById('pdv-client-id')?.value || '';
  const info = getClientPalletUnitPriceAndNet(clientId);
  amtEl.value = +(cnt * info.unitPrice).toFixed(2);
}

function filterPalletVaultClientSelectLive(query) {
  const sel = document.getElementById('pdv-client-id');
  const badge = document.getElementById('pdv-client-search-badge');
  if (!sel) return;
  const q = normalizePalletSearchArabic(query);
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const matched = !q
    ? clients
    : clients.filter(c => typeof matchesSmartSearchTokens === 'function'
      ? matchesSmartSearchTokens(getClientSearchHaystackText(c), query)
      : normalizePalletSearchArabic(getClientSearchHaystackText(c)).includes(q));
  const prevVal = sel.value;
  sel.innerHTML = (matched.length === 0
    ? `<option value="">❌ لا يوجد عميل/مصنع مطابق — ${typeof isFullAdmin === 'function' && isFullAdmin(currentUser) ? 'اضغط 👑➕ تكويد عميل جديد' : 'جرّب اسم آخر'}</option>`
    : (!q ? `<option value="">— اختر العميل / المصنع (${clients.length}) —</option>` : '') +
      matched.map(c => {
        const aliasHint = Array.isArray(c.aliases) && c.aliases.length > 0 ? ` (${c.aliases.join(' / ')})` : (c.contactPerson ? ` (${c.contactPerson})` : '');
        return `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}${aliasHint}${c.city ? ' — ' + c.city : ''}</option>`;
      }).join(''));
  if (matched.some(c => c.id === prevVal)) {
    sel.value = prevVal;
  } else if (q && matched.length > 0) {
    sel.value = matched[0].id;
    onPalletDepositVaultClientChanged(matched[0].id);
  }
  if (badge) {
    badge.textContent = q ? `نتائج البحث: (${matched.length}) عميل / مصنع` : '';
  }
}

function updatePalletVaultSummaryFooterLive() {
  const tfoot = document.getElementById('pdv-summary-tfoot');
  if (!tfoot) return;
  const rows = Array.from(document.querySelectorAll('tr[data-pdv-client-row="1"]')).filter(tr => tr.style.display !== 'none');
  let totPallets = 0, totPalletsVal = 0, totCol = 0, totRef = 0, totNet = 0;
  rows.forEach(tr => {
    totPallets += Number(tr.getAttribute('data-pdv-pallets') || 0);
    totPalletsVal += Number(tr.getAttribute('data-pdv-pallets-val') || 0);
    totCol += Number(tr.getAttribute('data-pdv-col') || 0);
    totRef += Number(tr.getAttribute('data-pdv-ref') || 0);
    totNet += Number(tr.getAttribute('data-pdv-net') || 0);
  });
  const canManage = canManagePalletDepositVault(currentUser);
  tfoot.innerHTML = `
    <tr class="table-total-row">
      <td><strong>📊 الإجمالي (${rows.length} عميل)</strong></td>
      <td style="color:#b45309;"><strong>🪵 ${fmtNum(totPallets, 0)} طبلية (${fmtMoney(totPalletsVal)})</strong></td>
      <td>—</td>
      <td style="color:#15803d;"><strong>+${fmtMoney(totCol)}</strong></td>
      <td>—</td>
      <td style="color:#dc2626;"><strong>−${fmtMoney(totRef)}</strong></td>
      <td style="color:#5b21b6;font-size:0.96rem;"><strong>${fmtMoney(totNet)}</strong></td>
      ${canManage ? '<td>—</td>' : ''}
    </tr>
  `;
}

function filterPalletVaultSummaryTableLive(query) {
  const q = normalizePalletSearchArabic(query);
  const rows = document.querySelectorAll('tr[data-pdv-client-row="1"]');
  let shown = 0;
  rows.forEach(tr => {
    const rawHay = tr.getAttribute('data-pdv-hay') || '';
    const ok = !q || (typeof matchesSmartSearchTokens === 'function'
      ? matchesSmartSearchTokens(rawHay, query)
      : normalizePalletSearchArabic(rawHay).includes(q));
    tr.style.display = ok ? '' : 'none';
    if (ok) shown++;
  });
  const emptyRow = document.getElementById('pdv-summary-empty-search-row');
  if (emptyRow) emptyRow.style.display = (rows.length > 0 && shown === 0) ? '' : 'none';
  updatePalletVaultSummaryFooterLive();
}

function selectPalletVaultModeQuickBtn(mode) {
  const sel = document.getElementById('pdv-op-mode');
  if (sel) sel.value = mode;
  document.querySelectorAll('.pdv-mode-pill').forEach(btn => {
    const isAct = btn.getAttribute('data-mode') === mode;
    btn.classList.toggle('btn-primary', isAct);
    btn.classList.toggle('btn-outline', !isAct);
    btn.style.background = isAct ? (mode === 'receive_pallets_only' ? '#0f766e' : mode === 'refund' ? '#dc2626' : '#7c3aed') : '';
    btn.style.color = isAct ? '#fff' : '';
  });
  onPalletDepositVaultOpModeChanged();
}

function updateQuickAddClientDepositPreview() {
  const p = Math.max(0, Math.round(Number(document.getElementById('pdv-qc-open-pallets')?.value || 0)));
  const pr = Math.max(0, Number(document.getElementById('pdv-qc-pallet-price')?.value || 500));
  const tot = +(p * pr).toFixed(2);
  const lbl = document.getElementById('pdv-qc-dep-total-lbl');
  if (lbl) lbl.textContent = `${p} × ${pr} = ${fmtMoney(tot)}`;
}

function openQuickAddClientFromPalletVaultModal() {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) {
    alert('⛔ تكويد عميل / مصنع جديد من هذه الشاشة مخصص للشركاء فقط (م. عبدالمنعم و م. وهدان)!');
    return;
  }
  const searchVal = (document.getElementById('pdv-client-search')?.value || '').trim();
  const defaultUnitPrice = Number(state?.catalog?.woodenPalletUnitPrice || 500);
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  const existing = document.getElementById('pdv-quick-add-client-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'pdv-quick-add-client-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10070';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:540px;">
      <div class="card-header">
        <div class="card-title">👑➕ تكويد عميل / مصنع جديد (لخزنة تأمين الطبالي والنظام بالكامل)</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('pdv-quick-add-client-overlay')?.remove()">✕</button>
      </div>
      <form onsubmit="submitQuickAddClientFromPalletVault(event)">
        <div class="form-group">
          <label>🏭 اسم العميل أو المصنع *</label>
          <input id="pdv-qc-name" type="text" class="form-control" value="${searchVal.replace(/"/g, '&quot;')}" placeholder="مثال: مصنع النور للأثاث..." required autofocus />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="form-group">
            <label>📞 رقم التليفون</label>
            <input id="pdv-qc-phone" type="text" class="form-control" placeholder="010xxxxxxxx" />
          </div>
          <div class="form-group">
            <label>📍 المدينة / المحافظة</label>
            <input id="pdv-qc-city" type="text" class="form-control" value="دمياط" placeholder="دمياط..." />
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div class="form-group">
            <label>🪵 طبالي سابقة طرف العميل الآن</label>
            <input id="pdv-qc-open-pallets" type="number" min="0" step="1" class="form-control" value="0" oninput="updateQuickAddClientDepositPreview()" style="font-weight:900;" />
          </div>
          <div class="form-group">
            <label>💰 قيمة الطبلية الواحدة (ج.م)</label>
            <input id="pdv-qc-pallet-price" type="number" min="0" step="1" class="form-control" value="${defaultUnitPrice}" oninput="updateQuickAddClientDepositPreview()" style="font-weight:900;" />
          </div>
        </div>
        <div style="background:rgba(124,58,237,0.07);border:1.5px solid #7c3aed;border-radius:9px;padding:9px 11px;margin-top:6px;">
          <label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:900;color:#5b21b6;font-size:0.83rem;margin:0;">
            <input id="pdv-qc-record-deposit" type="checkbox" checked />
            <span>🛡️ سجل تأمين هذه الطبالي في خزنة التأمين فوراً (<span id="pdv-qc-dep-total-lbl">0 × ${defaultUnitPrice} = 0.00 ج.م</span>)</span>
          </label>
          <div style="margin-top:6px;display:flex;align-items:center;gap:8px;">
            <label style="font-size:0.74rem;font-weight:800;margin:0;white-space:nowrap;">📅 تاريخ دفع التأمين:</label>
            <input id="pdv-qc-deposit-date" type="date" class="form-control" value="${today}" style="padding:3px 7px;font-size:0.78rem;max-width:170px;" />
          </div>
          <small style="color:var(--text-muted);display:block;margin-top:3px;">لو العميل عليه طبالي <strong>بدون تأمين</strong> (مديونية فقط)، شيل علامة الصح من فوق.</small>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('pdv-quick-add-client-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-success" style="font-weight:900;">👑💾 تكويد العميل وحفظ الحساب فوراً</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitQuickAddClientFromPalletVault(e) {
  if (e) e.preventDefault();
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  const name = (document.getElementById('pdv-qc-name')?.value || '').trim();
  const phone = (document.getElementById('pdv-qc-phone')?.value || '').trim();
  const city = (document.getElementById('pdv-qc-city')?.value || '').trim();
  const openPallets = Math.max(0, Math.round(Number(document.getElementById('pdv-qc-open-pallets')?.value || 0)));
  const palletPrice = Math.max(0, Number(document.getElementById('pdv-qc-pallet-price')?.value || 500));
  const recordDepositNow = Boolean(document.getElementById('pdv-qc-record-deposit')?.checked);
  const depositDate = document.getElementById('pdv-qc-deposit-date')?.value || (typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10));
  if (!name) {
    alert('⚠️ يرجى كتابة اسم العميل أو المصنع.');
    return;
  }
  state.partners = Array.isArray(state.partners) ? state.partners : [];
  const dup = state.partners.find(p => p && p.name && normalizePalletSearchArabic(p.name) === normalizePalletSearchArabic(name));
  if (dup) {
    alert(`⚠️ العميل (${dup.name}) مسجل بالفعل بكود (${dup.code}) — سيتم اختياره الآن.`);
    document.getElementById('pdv-quick-add-client-overlay')?.remove();
    const sel = document.getElementById('pdv-client-id');
    if (sel) {
      sel.value = dup.id;
      onPalletDepositVaultClientChanged(dup.id);
    }
    return;
  }
  const maxClNum = state.partners.reduce((mx, p) => {
    const m = String(p?.code || '').match(/(\d+)$/);
    return Math.max(mx, m ? Number(m[1]) : 0);
  }, 100);
  const nextCode = `CL-${maxClNum + 1}`;
  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const newClient = {
    id: typeof uid === 'function' ? uid('pt') : ('pt-' + Date.now()),
    code: nextCode,
    name,
    type: 'client',
    phone,
    city,
    contactPerson: '',
    creditLimit: 500000,
    entryDate: typeof todayStr === 'function' ? todayStr() : now.slice(0, 10),
    openingDebit: 0,
    openingCredit: 0,
    balance: 0,
    openingPalletsDelivered: openPallets,
    openingPalletsReceived: 0,
    finalNetPallets: openPallets,
    palletUnitPrice: palletPrice,
    palletAccountFinalized: true,
    notes: 'تم التكويد السريع من شاشة خزنة تأمين الطبالي',
    createdBy: currentUser?.name || 'الشركاء',
    updatedAt: now
  };
  state.partners.push(newClient);

  const depositAmt = +(openPallets * palletPrice).toFixed(2);
  if (recordDepositNow && openPallets > 0 && depositAmt > 0) {
    state.financialTransactions = Array.isArray(state.financialTransactions) ? state.financialTransactions : [];
    state.financialTransactions.unshift({
      id: typeof uid === 'function' ? uid('fin') : ('fin-' + Date.now()),
      voucherNo: 'PDEP-' + String(Date.now()).slice(-5),
      date: depositDate,
      type: 'pallet_deposit_payment',
      typeLabel: '⏮️ تأمين طبالي قديم (خزنة تأمين الطبالي)',
      accountType: 'pallet_deposit',
      custodyVault: 'pallet_deposit_vault',
      isOldPalletDeposit: true,
      linkedPalletMovementId: '',
      partnerId: newClient.id,
      partnerCode: nextCode,
      partnerName: name,
      palletsCount: openPallets,
      palletUnitPrice: palletPrice,
      totalAmount: depositAmt,
      paidAmount: depositAmt,
      remainingAmount: 0,
      paymentMethod: 'خزنة تأمين الطبالي (المدير الإداري)',
      description: `تأمين طبالي قديم عدد (${openPallets}) طبلية × ${palletPrice} ج للعميل ${name}`,
      createdBy: currentUser?.name || 'الشركاء',
      createdAt: now,
      updatedAt: now
    });
  }

  saveState(`👑➕ تكويد عميل جديد (${nextCode} — ${name})${recordDepositNow && depositAmt > 0 ? ` + تسجيل تأمين (${openPallets} طبلية = ${fmtMoney(depositAmt)})` : ''} من شاشة خزنة تأمين الطبالي بواسطة ${currentUser?.name}`);
  document.getElementById('pdv-quick-add-client-overlay')?.remove();
  _palletDepositVaultClientFilter = newClient.id;
  if (typeof showToast === 'function') {
    showToast(`✅ تم تكويد [${nextCode}] ${name}${recordDepositNow && depositAmt > 0 ? ` وتسجيل تأمين ${fmtMoney(depositAmt)} فوراً` : ''}!`, 'success');
  }
  refreshActivePalletDepositVaultViews();
}

function openEditClientPalletBalanceModal(clientId) {
  if (!canManagePalletDepositVault(currentUser)) {
    alert('⛔ تعديل حساب الطبالي للعميل متاح للشركاء والمدير الإداري فقط!');
    return;
  }
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);
  if (!clientObj) return;
  const allPms = (state?.palletMovements || []).filter(pm => pm && (
    (pm.clientId && pm.clientId === clientObj.id) ||
    (!pm.clientId && pm.clientName && clientObj.name && pm.clientName.trim() === clientObj.name.trim())
  ));
  const movDel = allPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  const movRec = allPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  const openDel = Number(clientObj.openingPalletsDelivered || 0);
  const openRec = Number(clientObj.openingPalletsReceived || 0);
  const curNet = Math.max(0, (openDel + movDel) - (openRec + movRec));
  const unitPrice = Number(clientObj.palletUnitPrice || state?.catalog?.woodenPalletUnitPrice || 500);

  const existing = document.getElementById('pdv-edit-client-acct-overlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'pdv-edit-client-acct-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10070';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:540px;">
      <div class="card-header">
        <div class="card-title">✏️ تعديل حساب الطبالي للعميل [${clientObj.code || 'CL'}] ${clientObj.name}</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('pdv-edit-client-acct-overlay')?.remove()">✕</button>
      </div>
      <div style="background:rgba(2,132,199,0.08);border:1.5px solid #0284c7;padding:10px 12px;border-radius:9px;margin-bottom:12px;font-size:0.82rem;">
        <div>🏁 رصيد أول المدة المسجل: <strong>+${openDel}</strong> / مرتجع افتتاحي: <strong>−${openRec}</strong></div>
        <div>📊 الحركات المسجلة على النظام: مسلم بالسيارات: <strong>+${movDel}</strong> | مرتجع مستلم: <strong>−${movRec}</strong></div>
        <div>🪵 صافي الطبالي الفعلي طرف العميل حالياً: <strong style="color:#b45309;font-size:0.98rem;">${curNet} طبلية</strong> (بقيمة ${fmtMoney(curNet * unitPrice)})</div>
      </div>
      <form onsubmit="submitEditClientPalletBalanceModal(event, '${clientObj.id}')">
        <div class="form-group">
          <label style="font-weight:900;color:#b45309;">🪵 صافي عدد الطبالي الفعلي طرف العميل الآن (يضبط الحساب لحظياً) *</label>
          <input id="pdv-eca-target-net" type="number" min="0" step="1" class="form-control" value="${curNet}" required style="font-weight:900;font-size:1.05rem;border:2px solid #d97706;" />
          <small style="color:var(--text-muted);">اكتب العدد الحقيقي الموجود طرف العميل حالياً وسيتم ضبط رصيد أول المدة وتحديث حسابه فوراً.</small>
        </div>
        <div class="form-group">
          <label>💰 قيمة الطبلية الواحدة لهذا العميل (ج.م)</label>
          <input id="pdv-eca-unit-price" type="number" min="0" step="1" class="form-control" value="${unitPrice}" required />
        </div>
        <div class="form-group">
          <label>📝 سبب / ملاحظة التعديل</label>
          <input id="pdv-eca-note" type="text" class="form-control" placeholder="مثال: جرد فعلي ومطابقة طبالي مع العميل..." />
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('pdv-edit-client-acct-overlay')?.remove()">إلغاء</button>
          <button type="submit" class="btn btn-primary" style="background:#0284c7;border-color:#0284c7;font-weight:900;">💾 حفظ وتعديل حساب الطبالي لحظياً</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
}

function submitEditClientPalletBalanceModal(e, clientId) {
  if (e) e.preventDefault();
  if (!canManagePalletDepositVault(currentUser)) return;
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);
  if (!clientObj) return;
  const targetNet = Math.max(0, Math.round(Number(document.getElementById('pdv-eca-target-net')?.value || 0)));
  const unitPrice = Math.max(0, Number(document.getElementById('pdv-eca-unit-price')?.value || 500));
  const note = (document.getElementById('pdv-eca-note')?.value || '').trim();

  const allPms = (state?.palletMovements || []).filter(pm => pm && (
    (pm.clientId && pm.clientId === clientObj.id) ||
    (!pm.clientId && pm.clientName && clientObj.name && pm.clientName.trim() === clientObj.name.trim())
  ));
  const movDel = allPms.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  const movRec = allPms.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  // Adjust opening delivered/received so (openingDel + movDel) - (openingRec + movRec) === targetNet cleanly
  const diffFromMovs = targetNet - (movDel - movRec);
  if (diffFromMovs >= 0) {
    clientObj.openingPalletsDelivered = diffFromMovs;
    clientObj.openingPalletsReceived = 0;
  } else {
    clientObj.openingPalletsDelivered = 0;
    clientObj.openingPalletsReceived = Math.abs(diffFromMovs);
  }
  const oldUnitPrice = Number(clientObj.palletUnitPrice || state?.catalog?.woodenPalletUnitPrice || 500);
  clientObj.palletUnitPrice = unitPrice;
  if (unitPrice > 0 && Math.abs(unitPrice - oldUnitPrice) > 0.001) {
    const nowPm = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
    allPms.forEach(pm => {
      pm.palletUnitPrice = unitPrice;
      pm.totalDeliveredValue = +(Number(pm.deliveredCount || 0) * unitPrice).toFixed(2);
      pm.totalReceivedValue = +(Number(pm.receivedCount || 0) * unitPrice).toFixed(2);
      pm.updatedAt = nowPm;
    });
  }
  clientObj.finalNetPallets = targetNet;
  clientObj.updatedAt = typeof getMonotonicIso === 'function' ? getMonotonicIso(clientObj.updatedAt) : new Date().toISOString();

  recalculateClientPalletBalanceInstant(clientObj.id);
  document.getElementById('pdv-edit-client-acct-overlay')?.remove();
  saveState(`✏️ تعديل حساب طبالي العميل (${clientObj.name}) إلى (${targetNet} طبلية × ${unitPrice} ج)${note ? ' — ' + note : ''} بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') showToast(`✅ تم تعديل حساب طبالي (${clientObj.name}) إلى ${targetNet} طبلية لحظياً`, 'success');
  refreshActivePalletDepositVaultViews();
}

function renderPalletDepositVaultTabHtml() {
  if (!canViewPalletDepositVault(currentUser)) {
    return `<div style="padding:18px;text-align:center;color:var(--danger);font-weight:800;">⛔ خزنة تأمين الطبالي متاحة للشركاء والمدير الإداري والمحاسب ومدير الحسابات فقط.</div>`;
  }
  const m = computePalletDepositVaultMetrics();
  const canManage = canManagePalletDepositVault(currentUser);
  const canInput = canInputPalletDepositVault(currentUser);
  const isPartner = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const defaultPalletPrice = Number(state?.catalog?.woodenPalletUnitPrice || 500);

  const allCount = m.clientSummaries.length;
  const hasDepCount = m.clientSummaries.filter(c => c.netBalance > 0).length;
  const debtOnlyCount = m.clientSummaries.filter(c => c.netPalletsAtClient > 0 && c.netBalance <= 0).length;
  const refundedCount = m.clientSummaries.filter(c => c.totalRefunded > 0 && c.netBalance <= 0).length;

  const visibleClientSummaries = m.clientSummaries.filter(c => {
    if (_palletDepositVaultClientFilter !== 'all' && c.clientId !== _palletDepositVaultClientFilter) return false;
    if (_palletDepositVaultStatusFilter === 'has_deposit') return c.netBalance > 0;
    if (_palletDepositVaultStatusFilter === 'debt_only') return c.netPalletsAtClient > 0 && c.netBalance <= 0;
    if (_palletDepositVaultStatusFilter === 'refunded_zero') return c.totalRefunded > 0 && c.netBalance <= 0;
    return true;
  });

  const visibleClientIds = new Set(visibleClientSummaries.map(c => c.clientId));
  const filteredRows = (_palletDepositVaultClientFilter === 'all' && _palletDepositVaultStatusFilter === 'all')
    ? m.rows
    : m.rows.filter(r => {
      if (_palletDepositVaultClientFilter !== 'all') return r.clientId === _palletDepositVaultClientFilter;
      return visibleClientIds.has(r.clientId);
    });

  const sumVisPallets = visibleClientSummaries.reduce((s, c) => s + c.netPalletsAtClient, 0);
  const sumVisPalletsVal = +visibleClientSummaries.reduce((s, c) => s + c.palletsDebtValue, 0).toFixed(2);
  const sumVisCol = +visibleClientSummaries.reduce((s, c) => s + c.totalCollected, 0).toFixed(2);
  const sumVisRef = +visibleClientSummaries.reduce((s, c) => s + c.totalRefunded, 0).toFixed(2);
  const sumVisNet = +visibleClientSummaries.reduce((s, c) => s + c.netBalance, 0).toFixed(2);

  const sumLogPallets = filteredRows.reduce((s, r) => s + Number(r.palletsCount || 0), 0);
  const sumLogCol = +filteredRows.reduce((s, r) => s + Number(r.collectAmt || 0), 0).toFixed(2);
  const sumLogRef = +filteredRows.reduce((s, r) => s + Number(r.refundAmt || 0), 0).toFixed(2);
  const sumLogNet = +(sumLogCol - sumLogRef).toFixed(2);

  return `
    <div style="background:rgba(124,58,237,0.05);border:2px solid #7c3aed;border-radius:14px;padding:12px 14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;color:#5b21b6;font-size:1.02rem;">
            🛡️ عهدة وخزنة تأمين الطبالي ومتابعة طبالي العملاء (طرف المدير الإداري)
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            ${canManage
              ? '✅ صلاحية كاملة (تحصيل جديد/قديم + رد تأمين جزئي/كلي + رد/استلام طبالي + تعديل حسابات الطبالي وحذف)'
              : '👁️ وضع العرض والمتابعة والطباعة فقط (الإدخال والتعديل والحذف مقتصر على الشركاء والمدير الإداري فقط)'}
          </small>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${isPartner ? `
            <button type="button" class="btn btn-sm btn-success" style="font-weight:900;" onclick="openQuickAddClientFromPalletVaultModal()">
              👑➕ تكويد عميل / مصنع جديد
            </button>
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="openMergeClientsModal()">
              👑🔗 دمج كودين عميل في كود واحد
            </button>
          ` : ''}
          ${canManage ? `
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="setPalletDepositVaultOpeningBalanceByPartner()">
              🏁 رصيد افتتاحي (${fmtMoney(m.openingBalance)})
            </button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;" onclick="printPalletDepositVaultPdf('${_palletDepositVaultClientFilter}')">
            🖨️ طباعة التقرير PDF
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;display:inline-flex;align-items:center;gap:5px;" onclick="sendPalletDepositVaultReportViaWhatsApp('image', '${_palletDepositVaultClientFilter}')">
            ${typeof getWhatsAppSvgIconHtml === 'function' ? getWhatsAppSvgIconHtml(14) : '💬'}<span>🖼️ واتساب صورة</span>
          </button>
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:900;display:inline-flex;align-items:center;gap:5px;" onclick="sendPalletDepositVaultReportViaWhatsApp('pdf', '${_palletDepositVaultClientFilter}')">
            ${typeof getWhatsAppSvgIconHtml === 'function' ? getWhatsAppSvgIconHtml(14) : '💬'}<span>📄 واتساب PDF</span>
          </button>
        </div>
      </div>

      <!-- Vault Summary Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px;margin-bottom:12px;">
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1.5px solid #7c3aed;border-right:5px solid #7c3aed;">
          <small style="color:var(--text-muted);font-weight:800;">💰 الفلوس الموجودة بخزنة تأمين الطبالي الآن</small>
          <div style="font-weight:900;font-size:1.2rem;color:#5b21b6;margin-top:2px;">${fmtMoney(m.liveVaultBalance)}</div>
          <small style="color:#6d28d9;font-weight:800;">أمانة لعدد (${m.activeDepositClientsCount}) عميل</small>
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);border-right:4px solid #16a34a;">
          <small style="color:var(--text-muted);font-weight:800;">📥 إجمالي التأمينات المحصّلة (+)</small>
          <div style="font-weight:900;font-size:1.06rem;color:#15803d;margin-top:2px;">+${fmtMoney(m.totalCollected)}</div>
          ${m.openingBalance !== 0 ? `<small style="color:var(--text-muted);">+ افتتاحي: ${fmtMoney(m.openingBalance)}</small>` : ''}
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);border-right:4px solid #dc2626;">
          <small style="color:var(--text-muted);font-weight:800;">📤 إجمالي التأمينات المردودة (−)</small>
          <div style="font-weight:900;font-size:1.06rem;color:#dc2626;margin-top:2px;">−${fmtMoney(m.totalRefunded)}</div>
        </div>
        <div style="background:var(--bg-card);padding:10px 12px;border-radius:10px;border:1px solid var(--border-color);border-right:4px solid #d97706;">
          <small style="color:var(--text-muted);font-weight:800;">🪵 إجمالي الطبالي طرف العملاء حالياً</small>
          <div style="font-weight:900;font-size:1.06rem;color:#b45309;margin-top:2px;">${fmtNum(m.totalPalletsAtAllClients, 0)} طبلية</div>
          <small style="color:var(--text-muted);">بقيمة تقديرية: ${fmtMoney(m.totalPalletsAtAllClients * defaultPalletPrice)}</small>
        </div>
      </div>

      <!-- Unified Entry Form (Partners, Admin Manager, Accountant & Accounts Manager) -->
      ${canInput ? `
        <form onsubmit="submitPalletDepositVaultTxForm(event)" style="background:var(--bg-card);border:1.5px solid #7c3aed;border-radius:10px;padding:10px 12px;margin-bottom:12px;">
          <div style="font-weight:900;color:#5b21b6;font-size:0.88rem;margin-bottom:8px;">
            ➕ اختر نوع العملية وسجّل الحركة مباشرة:
          </div>

          <!-- 4 Clear 1-Click Mode Buttons -->
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
            <button type="button" class="btn btn-sm btn-primary pdv-mode-pill" data-mode="collect" style="background:#7c3aed;color:#fff;font-weight:900;" onclick="selectPalletVaultModeQuickBtn('collect')">📥 تحصيل تأمين جديد</button>
            <button type="button" class="btn btn-sm btn-outline pdv-mode-pill" data-mode="old_collect" style="border-color:#7c3aed;color:#5b21b6;font-weight:900;" onclick="selectPalletVaultModeQuickBtn('old_collect')">⏮️ إضافة تأمين قديم</button>
            <button type="button" class="btn btn-sm btn-outline pdv-mode-pill" data-mode="refund" style="border-color:#dc2626;color:#dc2626;font-weight:900;" onclick="selectPalletVaultModeQuickBtn('refund')">📤 رد تأمين (جزئي / كلي)</button>
            <button type="button" class="btn btn-sm btn-outline pdv-mode-pill" data-mode="receive_pallets_only" style="border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="selectPalletVaultModeQuickBtn('receive_pallets_only')">🪵↩️ رد / استلام طبالي من العميل (بدون فلوس)</button>
          </div>

          <div class="at-entry-grid">
            <div class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:800;">📅 التاريخ *</label>
              <input id="pdv-date" type="date" class="form-control" value="${typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10)}" required />
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-size:0.75rem;font-weight:800;">🔄 نوع العملية *</label>
              <select id="pdv-op-mode" class="form-control" style="font-weight:900;border-color:#7c3aed;" onchange="selectPalletVaultModeQuickBtn(this.value)">
                <option value="collect">📥 تحصيل تأمين طبالي جديد (+ للخزنة)</option>
                <option value="old_collect">⏮️ إضافة تأمين طبالي قديم سابق (+ للخزنة)</option>
                <option value="refund">📤 رد جزء أو كل تأمين الطبالي للعميل (− من الخزنة)</option>
                <option value="receive_pallets_only">🪵↩️ رد / استلام جزء من الطبالي اللي على العميل (بدون رد فلوس — يخصم من الطبالي فوراً)</option>
              </select>
            </div>
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
                <label style="font-size:0.75rem;font-weight:800;margin:0;">👤 العميل / المصنع *</label>
                ${isPartner ? `<button type="button" class="btn btn-sm btn-outline" style="padding:1px 7px;font-size:0.71rem;border-color:#059669;color:#047857;font-weight:900;" onclick="openQuickAddClientFromPalletVaultModal()">👑➕ تكويد عميل جديد</button>` : ''}
              </div>
              <input id="pdv-client-search" type="text" class="form-control" placeholder="🔍 بحث سريع باسم العميل أو المصنع أو الكود..." oninput="filterPalletVaultClientSelectLive(this.value)" style="margin-bottom:4px;padding:4px 8px;font-size:0.78rem;border-color:#0284c7;" autocomplete="off" />
              <small id="pdv-client-search-badge" style="display:block;font-size:0.7rem;color:#0369a1;font-weight:800;"></small>
              <select id="pdv-client-id" class="form-control" required style="font-weight:900;" onchange="onPalletDepositVaultClientChanged(this.value)">
                <option value="">— اختر العميل / المصنع (${clients.length}) —</option>
                ${clients.map(c => `<option value="${c.id}" ${_palletDepositVaultClientFilter === c.id ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}${c.city ? ' — ' + c.city : ''}</option>`).join('')}
              </select>
            </div>
            ${(() => {
              const selInfo = _palletDepositVaultClientFilter !== 'all' ? getClientPalletUnitPriceAndNet(_palletDepositVaultClientFilter) : { unitPrice: defaultPalletPrice, netPallets: 2 };
              const initCnt = selInfo.netPallets > 0 ? selInfo.netPallets : 2;
              const initAmt = +(initCnt * selInfo.unitPrice).toFixed(2);
              return `
            <div class="form-group" style="margin:0;">
              <label id="pdv-pallets-label" style="font-size:0.75rem;font-weight:800;">🪵 عدد الطبالي المؤمّن عليها</label>
              <input id="pdv-pallets-count" type="number" min="0" step="1" class="form-control" value="${initCnt}" oninput="onPalletDepositVaultPalletsInputChanged(this.value)" style="font-weight:900;text-align:center;" />
            </div>
            <div id="pdv-amount-box" class="form-group" style="margin:0;">
              <label style="font-size:0.75rem;font-weight:900;color:#5b21b6;">💰 المبلغ (ج.م) *</label>
              <input id="pdv-amount" type="number" step="0.01" min="0.01" class="form-control" value="${initAmt}" required style="font-weight:900;border:2px solid #7c3aed;" />
            </div>
              `;
            })()}
            <div class="form-group" style="margin:0;grid-column:span 2;">
              <label style="font-size:0.75rem;font-weight:800;">📝 البيان / رقم السيارة / ملاحظات</label>
              <input id="pdv-desc" type="text" class="form-control" placeholder="مثال: استلام 5 طبالي من مصنع الفنيه / أو رد تأمين جزئي..." />
            </div>
            <div>
              <button id="pdv-submit-btn" type="submit" class="btn btn-primary" style="width:100%;background:#7c3aed;border-color:#7c3aed;font-weight:900;padding:8px;">
                💾 حفظ تحصيل التأمين في خزنة الطبالي فوراً
              </button>
            </div>
          </div>
          <label id="pdv-sync-deliver-box" style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:0.8rem;font-weight:800;color:#b45309;cursor:pointer;">
            <input id="pdv-sync-deliver-chk" type="checkbox" />
            <span>🪵 إضافة عدد الطبالي أعلاه لرصيد الطبالي طرف العميل (فعّلها للتأمينات القديمة التي ليس لها إذن سيارة سابق)</span>
          </label>
          <label id="pdv-sync-return-box" style="display:none;align-items:center;gap:6px;margin-top:8px;font-size:0.8rem;font-weight:800;color:#0f766e;cursor:pointer;">
            <input id="pdv-sync-return-chk" type="checkbox" checked />
            <span>✅ إثبات استلام الطبالي المرتجعة (العدد أعلاه) في حساب العميل تلقائياً مع رد التأمين</span>
          </label>
        </form>
      ` : ''}

      <!-- Per-Client Breakdown: Deposits + Physical Pallets Debt + Filter Bar + Live Search -->
      <div style="margin-bottom:14px;">
        <div style="background:var(--bg-card);border:1.5px solid #cbd5e1;border-radius:10px;padding:9px 11px;margin-bottom:8px;">
          <div style="font-weight:900;color:#5b21b6;font-size:0.86rem;margin-bottom:7px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <span>🔍 فلتر خزنة تأمين الطبالي (اعرف في الخزنة كام ولمين أو اعرض الكل):</span>
            ${(_palletDepositVaultStatusFilter !== 'all' || _palletDepositVaultClientFilter !== 'all') ? `
              <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;font-size:0.74rem;font-weight:900;" onclick="setPalletDepositVaultFilter('all', 'all')">♻️ إظهار الكل</button>
            ` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
            <button type="button" class="btn btn-sm ${_palletDepositVaultStatusFilter === 'all' ? 'btn-primary' : 'btn-outline'}" style="${_palletDepositVaultStatusFilter === 'all' ? 'background:#5b21b6;border-color:#5b21b6;color:#fff;' : ''}font-weight:900;" onclick="setPalletDepositVaultFilter('all', _palletDepositVaultClientFilter)">
              📋 الكل (${allCount})
            </button>
            <button type="button" class="btn btn-sm ${_palletDepositVaultStatusFilter === 'has_deposit' ? 'btn-primary' : 'btn-outline'}" style="${_palletDepositVaultStatusFilter === 'has_deposit' ? 'background:#16a34a;border-color:#16a34a;color:#fff;' : 'border-color:#16a34a;color:#15803d;'}font-weight:900;" onclick="setPalletDepositVaultFilter('has_deposit', _palletDepositVaultClientFilter)">
              💰 في الخزنة الآن — لمين؟ (${hasDepCount})
            </button>
            <button type="button" class="btn btn-sm ${_palletDepositVaultStatusFilter === 'debt_only' ? 'btn-primary' : 'btn-outline'}" style="${_palletDepositVaultStatusFilter === 'debt_only' ? 'background:#d97706;border-color:#d97706;color:#fff;' : 'border-color:#d97706;color:#b45309;'}font-weight:900;" onclick="setPalletDepositVaultFilter('debt_only', _palletDepositVaultClientFilter)">
              ⚠️ طبالي بدون تأمين (${debtOnlyCount})
            </button>
            <button type="button" class="btn btn-sm ${_palletDepositVaultStatusFilter === 'refunded_zero' ? 'btn-primary' : 'btn-outline'}" style="${_palletDepositVaultStatusFilter === 'refunded_zero' ? 'background:#0284c7;border-color:#0284c7;color:#fff;' : 'border-color:#0284c7;color:#0369a1;'}font-weight:900;" onclick="setPalletDepositVaultFilter('refunded_zero', _palletDepositVaultClientFilter)">
              ✅ تم رد تأمينهم (${refundedCount})
            </button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select class="form-control" style="width:270px;max-width:100%;padding:4px 8px;font-size:0.8rem;font-weight:800;border-color:#7c3aed;" onchange="setPalletDepositVaultFilter(_palletDepositVaultStatusFilter, this.value)">
              <option value="all" ${_palletDepositVaultClientFilter === 'all' ? 'selected' : ''}>👥 عرض كل العملاء / المصانع (${m.clientSummaries.length})</option>
              ${m.clientSummaries.map(c => `<option value="${c.clientId}" ${_palletDepositVaultClientFilter === c.clientId ? 'selected' : ''}>[${c.clientCode}] ${c.clientName} — بالخزنة: ${fmtMoney(c.netBalance)} | طبالي: ${c.netPalletsAtClient}</option>`).join('')}
            </select>
            <input type="text" class="form-control" placeholder="🔍 ابحث في الجدول باسم العميل أو المصنع..." oninput="filterPalletVaultSummaryTableLive(this.value)" style="width:250px;max-width:100%;padding:4px 9px;font-size:0.78rem;border-color:#0284c7;" />
            <span style="font-size:0.78rem;font-weight:900;color:#5b21b6;margin-right:auto;">
              الظاهر الآن: (${visibleClientSummaries.length}) عميل — إجمالي بالخزنة: ${fmtMoney(sumVisNet)}
            </span>
          </div>
        </div>

        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>العميل / المصنع</th>
                <th>الطبالي القائمة طرف العميل الآن</th>
                <th>تاريخ دفع التأمين</th>
                <th>إجمالي التأمين المدفوع (+)</th>
                <th>تاريخ رد التأمين</th>
                <th>إجمالي التأمين المردود (−)</th>
                <th>المتبقي له في خزنة الطبالي</th>
                ${canManage ? '<th>رد طبالي / تأمين / تعديل الحساب</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${visibleClientSummaries.map(c => {
                const fullPartner = (state?.partners || []).find(p => p && p.id === c.clientId);
                const aliasText = fullPartner ? [fullPartner.contactPerson || '', ...(Array.isArray(fullPartner.aliases) ? fullPartner.aliases : [])].filter(Boolean).join(' / ') : '';
                const rowHay = `${c.clientCode} ${c.clientName} ${aliasText}`;
                return `
                <tr data-pdv-client-row="1" data-pdv-hay="${String(rowHay).replace(/"/g, '&quot;')}" data-pdv-pallets="${c.netPalletsAtClient}" data-pdv-pallets-val="${c.palletsDebtValue}" data-pdv-col="${c.totalCollected}" data-pdv-ref="${c.totalRefunded}" data-pdv-net="${c.netBalance}" style="${c.netBalance > 0 ? 'background:rgba(124,58,237,0.06);' : c.netPalletsAtClient > 0 ? 'background:rgba(217,119,6,0.05);' : ''}">
                  <td>
                    <strong style="cursor:pointer;color:#5b21b6;" onclick="setPalletDepositVaultFilter(_palletDepositVaultStatusFilter, '${_palletDepositVaultClientFilter === c.clientId ? 'all' : c.clientId}')">[${c.clientCode}] ${c.clientName}</strong>
                    ${aliasText ? `<br/><small style="color:#0f766e;font-weight:700;">👤 ${aliasText}</small>` : ''}
                  </td>
                  <td>
                    <strong style="color:${c.netPalletsAtClient > 0 ? '#b45309' : '#15803d'};">${c.netPalletsAtClient} طبلية</strong>
                    ${c.netPalletsAtClient > 0 && c.netBalance <= 0 ? `<br/><small style="color:#dc2626;font-weight:800;">مديونية بدون تأمين (${fmtMoney(c.palletsDebtValue)})</small>` : ''}
                    ${c.returnDates.length > 0 ? `<br/><small style="color:#0f766e;">آخر رد/استلام طبالي: ${c.returnDates[c.returnDates.length - 1]}</small>` : ''}
                  </td>
                  <td style="white-space:nowrap;color:#15803d;font-weight:800;">${c.depositDates.join(' ، ') || '—'}</td>
                  <td style="color:#15803d;font-weight:900;">${c.totalCollected > 0 ? fmtMoney(c.totalCollected) : '—'}</td>
                  <td style="white-space:nowrap;color:#dc2626;font-weight:800;">${c.refundDates.join(' ، ') || '—'}</td>
                  <td style="color:#dc2626;font-weight:900;">${c.totalRefunded > 0 ? fmtMoney(c.totalRefunded) : '—'}</td>
                  <td style="font-weight:900;font-size:0.94rem;color:${c.netBalance > 0 ? '#5b21b6' : 'var(--text-muted)'};">
                    ${c.netBalance > 0 ? fmtMoney(c.netBalance) : '0 ج.م'}
                  </td>
                  ${canManage ? `
                    <td>
                      <div style="display:flex;gap:4px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="prefillPalletDepositVaultForm('receive_pallets_only', '${c.clientId}', 0, ${Math.max(1, c.netPalletsAtClient)})">🪵 رد/استلام طبالي</button>
                        <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#7c3aed;color:#5b21b6;font-weight:800;" onclick="prefillPalletDepositVaultForm('collect', '${c.clientId}', ${Math.max(1, c.netPalletsAtClient) * c.palletUnitPrice}, ${Math.max(1, c.netPalletsAtClient)})">📥 تحصيل تأمين</button>
                        ${c.netBalance > 0 ? `<button type="button" class="btn btn-sm btn-danger" style="padding:2px 7px;font-size:0.72rem;font-weight:800;" onclick="prefillPalletDepositVaultForm('refund', '${c.clientId}', ${c.netBalance}, ${Math.max(1, c.netPalletsAtClient)})">📤 رد تأمين</button>` : ''}
                        <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#0284c7;color:#0369a1;font-weight:900;" onclick="openEditClientPalletBalanceModal('${c.clientId}')">✏️ تعديل الحساب</button>
                        <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;font-size:0.72rem;border-color:#25D366;color:#15803d;font-weight:900;" onclick="sendPalletDepositVaultReportViaWhatsApp('pdf', '${c.clientId}')" title="إرسال كشف طبالي وتأمين هذا العميل واتساب PDF">💬 واتساب</button>
                        ${isPartner ? `<button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;border-color:#0f766e;color:#0f766e;font-weight:900;" onclick="openMergeClientsModal('${c.clientId}')" title="دمج هذا الكود مع كود شركة/عميل آخر">🔗 دمج كود</button>` : ''}
                      </div>
                    </td>
                  ` : ''}
                </tr>
              `;
              }).join('') || `<tr><td colspan="${canManage ? 8 : 7}" style="text-align:center;padding:14px;color:var(--text-muted);">لا توجد بيانات مطابقة للفلتر المختار.</td></tr>`}
              <tr id="pdv-summary-empty-search-row" style="display:none;"><td colspan="${canManage ? 8 : 7}" style="text-align:center;padding:12px;color:var(--text-muted);font-weight:800;">لا يوجد عميل أو مصنع مطابق للبحث.</td></tr>
            </tbody>
            <tfoot id="pdv-summary-tfoot">
              <tr class="table-total-row">
                <td><strong>📊 الإجمالي (${visibleClientSummaries.length} عميل)</strong></td>
                <td style="color:#b45309;"><strong>🪵 ${fmtNum(sumVisPallets, 0)} طبلية (${fmtMoney(sumVisPalletsVal)})</strong></td>
                <td>—</td>
                <td style="color:#15803d;"><strong>+${fmtMoney(sumVisCol)}</strong></td>
                <td>—</td>
                <td style="color:#dc2626;"><strong>−${fmtMoney(sumVisRef)}</strong></td>
                <td style="color:#5b21b6;font-size:0.96rem;"><strong>${fmtMoney(sumVisNet)}</strong></td>
                ${canManage ? '<td>—</td>' : ''}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <!-- Full Chronological Log with Edit & Delete (Partners & Admin Manager ONLY!) -->
      <div>
        <div style="font-weight:900;color:var(--text-main);font-size:0.9rem;margin-bottom:6px;">
          📋 سجل حركات التأمين واستلام الطبالي المرتجعة (${filteredRows.length} حركة):
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>التاريخ</th>
                <th>العميل</th>
                <th>النوع</th>
                <th>عدد الطبالي</th>
                <th>تأمين مستلم (+)</th>
                <th>تأمين مردود (−)</th>
                <th>رصيد الخزنة</th>
                <th>البيان والسند</th>
                <th>بواسطة</th>
                ${canManage ? '<th>تعديل / حذف</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${filteredRows.map((r, idx) => `
                <tr>
                  <td><strong>${idx + 1}</strong></td>
                  <td style="white-space:nowrap;"><strong>${r.date}</strong></td>
                  <td><strong>[${r.clientCode}] ${r.clientName}</strong></td>
                  <td>
                    <span class="badge ${r.recordKind === 'pallet_return' ? 'badge-info' : r.isRefund ? 'badge-danger' : 'badge-success'}">
                      ${r.recordKind === 'pallet_return' ? '🪵 استلام طبالي' : r.isRefund ? '📤 رد تأمين' : r.isOldDeposit ? '⏮️ تأمين قديم' : '📥 تحصيل تأمين'}
                    </span>
                  </td>
                  <td><strong>${r.palletsCount || '—'}</strong></td>
                  <td style="color:#15803d;font-weight:900;white-space:nowrap;">${r.collectAmt > 0 ? '+' + fmtMoney(r.collectAmt) : '—'}</td>
                  <td style="color:#dc2626;font-weight:900;white-space:nowrap;">${r.refundAmt > 0 ? '−' + fmtMoney(r.refundAmt) : '—'}</td>
                  <td style="font-weight:900;color:#5b21b6;white-space:nowrap;">${r.recordKind === 'pallet_return' ? '<small style="color:var(--text-muted);">عيني</small>' : r.isBankHeld ? '<small>بنكي</small>' : fmtMoney(r.runningVaultBalance)}</td>
                  <td>${r.description} <small style="color:var(--text-muted);">(${r.voucherNo})</small></td>
                  <td>${r.createdBy || '—'}</td>
                  ${canManage ? `
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;border-color:#0284c7;color:#0369a1;" onclick="openEditPalletDepositVaultEntryModal('${r.recordKind}', '${r.id}')" title="تعديل">✏️</button>
                      <button type="button" class="btn btn-sm btn-danger" style="padding:2px 6px;" onclick="deletePalletDepositVaultEntry('${r.recordKind}', '${r.id}')" title="حذف">🗑️</button>
                    </td>
                  ` : ''}
                </tr>
              `).join('') || `<tr><td colspan="${canManage ? 11 : 10}" style="text-align:center;padding:14px;">لا توجد حركات مسجلة.</td></tr>`}
            </tbody>
            <tfoot>
              <tr class="table-total-row">
                <td colspan="4"><strong>📊 الإجمالي (${filteredRows.length} حركة)</strong></td>
                <td><strong>${fmtNum(sumLogPallets, 0)} طبلية</strong></td>
                <td style="color:#15803d;white-space:nowrap;"><strong>+${fmtMoney(sumLogCol)}</strong></td>
                <td style="color:#dc2626;white-space:nowrap;"><strong>−${fmtMoney(sumLogRef)}</strong></td>
                <td style="color:#5b21b6;white-space:nowrap;"><strong>صافي: ${fmtMoney(sumLogNet)}</strong></td>
                <td colspan="${canManage ? 3 : 2}">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  `;
}

function sendPalletDepositVaultReportViaWhatsApp(mode = 'pdf', clientFilter = 'all') {
  const cf = clientFilter || _palletDepositVaultClientFilter || 'all';
  const clObj = cf !== 'all' ? (state?.partners || []).find(p => p && p.id === cf) : null;
  const presetPhone = clObj?.phone || '';
  const presetName = clObj ? `كشف تأمين وطبالي - ${clObj.name}` : 'تقرير عهدة وخزنة تأمين الطبالي';
  const triggerFn = () => printPalletDepositVaultPdf(cf);
  if (mode === 'image' && typeof sendReportViaWhatsAppImage === 'function') {
    sendReportViaWhatsAppImage(triggerFn, presetPhone, presetName);
  } else if (typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(triggerFn, presetPhone, presetName, mode === 'image' ? 'image' : 'pdf');
  } else {
    printPalletDepositVaultPdf(cf);
  }
}

function printPalletDepositVaultPdf(clientFilter = 'all') {
  const m = computePalletDepositVaultMetrics();
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const isSingleClient = Boolean(clientFilter && clientFilter !== 'all');
  const singleClientObj = isSingleClient ? (state?.partners || []).find(p => p && p.id === clientFilter) : null;
  const filteredClients = m.clientSummaries.filter(c => {
    if (isSingleClient && c.clientId !== clientFilter) return false;
    if (!isSingleClient && _palletDepositVaultStatusFilter === 'has_deposit') return c.netBalance > 0;
    if (!isSingleClient && _palletDepositVaultStatusFilter === 'debt_only') return c.netPalletsAtClient > 0 && c.netBalance <= 0;
    if (!isSingleClient && _palletDepositVaultStatusFilter === 'refunded_zero') return c.totalRefunded > 0 && c.netBalance <= 0;
    return true;
  });
  const allowedIds = new Set(filteredClients.map(c => c.clientId));
  const rows = isSingleClient
    ? m.rows.filter(r => r.clientId === clientFilter)
    : (_palletDepositVaultStatusFilter === 'all' ? m.rows : m.rows.filter(r => allowedIds.has(r.clientId)));

  const filterSubtitle = isSingleClient && singleClientObj
    ? `عميل محدد: [${singleClientObj.code || 'CL'}] ${singleClientObj.name}`
    : _palletDepositVaultStatusFilter === 'has_deposit'
      ? 'فلتر العرض: العملاء الذين لهم تأمين في الخزنة الآن فقط'
      : _palletDepositVaultStatusFilter === 'debt_only'
        ? 'فلتر العرض: العملاء الذين عليهم طبالي بدون تأمين فقط'
        : _palletDepositVaultStatusFilter === 'refunded_zero'
          ? 'فلتر العرض: العملاء الذين تم رد تأمينهم بالكامل'
          : 'فلتر العرض: جميع العملاء والمصانع (التقرير الشامل)';

  const pdfSumPlt = filteredClients.reduce((s, c) => s + c.netPalletsAtClient, 0);
  const pdfSumCol = +filteredClients.reduce((s, c) => s + c.totalCollected, 0).toFixed(2);
  const pdfSumRef = +filteredClients.reduce((s, c) => s + c.totalRefunded, 0).toFixed(2);
  const pdfSumNet = +filteredClients.reduce((s, c) => s + c.netBalance, 0).toFixed(2);

  const pdfLogPlt = rows.reduce((s, r) => s + Number(r.palletsCount || 0), 0);
  const pdfLogCol = +rows.reduce((s, r) => s + Number(r.collectAmt || 0), 0).toFixed(2);
  const pdfLogRef = +rows.reduce((s, r) => s + Number(r.refundAmt || 0), 0).toFixed(2);

  const html = `
    <div style="border:2.5px solid #000;padding:18px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:#5b21b6;">🛡️ كشف عهدة وخزنة تأمين الطبالي وطبالي العملاء (طرف المدير الإداري)</h2>
          <div style="margin-top:3px;font-size:12px;font-weight:800;color:#334155;">${filterSubtitle}</div>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:12px;"><strong>رصيد خزنة التأمين (الظاهر):</strong> ${fmtMoney(pdfSumNet)}<br/><strong>الطبالي طرف العملاء:</strong> ${pdfSumPlt} طبلية<br/><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      <h3 style="margin:0 0 6px;font-size:14px;">👤 موقف الطبالي والتأمين لكل عميل (${filteredClients.length}):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
        <thead>
          <tr style="background:#ede9fe;">
            <th style="border:1px solid #000;padding:5px;">العميل</th>
            <th style="border:1px solid #000;padding:5px;">طبالي طرفه الآن</th>
            <th style="border:1px solid #000;padding:5px;">تاريخ الدفع</th>
            <th style="border:1px solid #000;padding:5px;">تأمين مدفوع (+)</th>
            <th style="border:1px solid #000;padding:5px;">تاريخ الرد</th>
            <th style="border:1px solid #000;padding:5px;">تأمين مردود (−)</th>
            <th style="border:1px solid #000;padding:5px;">المتبقي بالخزنة</th>
          </tr>
        </thead>
        <tbody>
          ${filteredClients.map(c => `
            <tr>
              <td style="border:1px solid #000;padding:5px;font-weight:800;">[${c.clientCode}] ${c.clientName}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:800;">${c.netPalletsAtClient} طبلية</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${c.depositDates.join(' ، ') || '—'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#15803d;font-weight:800;">${c.totalCollected > 0 ? fmtMoney(c.totalCollected) : '—'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;">${c.refundDates.join(' ، ') || '—'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;color:#b91c1c;font-weight:800;">${c.totalRefunded > 0 ? fmtMoney(c.totalRefunded) : '—'}</td>
              <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:900;">${fmtMoney(c.netBalance)}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9;font-weight:900;">
            <td style="border:1.5px solid #000;padding:5px;">الإجمالي (${filteredClients.length} عميل)</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;">${pdfSumPlt} طبلية</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;">—</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#15803d;">+${fmtMoney(pdfSumCol)}</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;">—</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#b91c1c;">−${fmtMoney(pdfSumRef)}</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#5b21b6;">${fmtMoney(pdfSumNet)}</td>
          </tr>
        </tfoot>
      </table>

      <h3 style="margin:0 0 6px;font-size:14px;">📋 سجل الحركات الزمني الكامل (${rows.length} حركة):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:5px;">#</th>
            <th style="border:1px solid #000;padding:5px;">التاريخ</th>
            <th style="border:1px solid #000;padding:5px;">العميل</th>
            <th style="border:1px solid #000;padding:5px;">النوع</th>
            <th style="border:1px solid #000;padding:5px;">الطبالي</th>
            <th style="border:1px solid #000;padding:5px;">تأمين (+)</th>
            <th style="border:1px solid #000;padding:5px;">رد (−)</th>
            <th style="border:1px solid #000;padding:5px;">رصيد الخزنة</th>
            <th style="border:1px solid #000;padding:5px;">البيان</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${i + 1}</td>
              <td style="border:1px solid #000;padding:4px;white-space:nowrap;">${r.date}</td>
              <td style="border:1px solid #000;padding:4px;font-weight:700;">${r.clientName}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.recordKind === 'pallet_return' ? 'استلام طبالي' : r.isRefund ? 'رد تأمين' : 'تحصيل تأمين'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;">${r.palletsCount || '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#15803d;font-weight:800;">${r.collectAmt > 0 ? fmtMoney(r.collectAmt) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;color:#b91c1c;font-weight:800;">${r.refundAmt > 0 ? fmtMoney(r.refundAmt) : '—'}</td>
              <td style="border:1px solid #000;padding:4px;text-align:center;font-weight:900;">${r.recordKind === 'pallet_return' ? 'عيني' : fmtMoney(r.runningVaultBalance)}</td>
              <td style="border:1px solid #000;padding:4px;">${r.description}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9;font-weight:900;">
            <td colspan="4" style="border:1.5px solid #000;padding:5px;">الإجمالي (${rows.length} حركة)</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;">${pdfLogPlt} طبلية</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#15803d;">+${fmtMoney(pdfLogCol)}</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#b91c1c;">−${fmtMoney(pdfLogRef)}</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;color:#5b21b6;">${fmtMoney(pdfLogCol - pdfLogRef)}</td>
            <td style="border:1.5px solid #000;padding:5px;text-align:center;">—</td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;

  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(html, 'كشف عهدة وخزنة تأمين الطبالي وطبالي العملاء', true);
  }
}


/* ============================================================================
   PARTNER-ONLY MERGE TWO CLIENT CODES INTO ONE UNIFIED CLIENT (v205)
   - Transfers ALL orders, invoices, payments, pallet deposits, pallet movements,
     checks, sales returns, warehouse movements, approvals, treasury txs,
     quotations, opening balances, and preserves source name as alias/contactPerson!
   - Strictly Partners ONLY (isFullAdmin).
   ============================================================================ */

function _recordMatchesClientForMerge(rec, clientObj, idKeys, nameKeys) {
  if (!rec || !clientObj) return false;
  for (const k of idKeys) {
    if (rec[k] && rec[k] === clientObj.id) return true;
  }
  const hasAnyId = idKeys.some(k => Boolean(rec[k]));
  if (!hasAnyId && clientObj.name) {
    const cNorm = String(clientObj.name).trim();
    for (const nk of nameKeys) {
      if (rec[nk] && String(rec[nk]).trim() === cNorm) return true;
    }
  }
  return false;
}

function computeClientMergeSnapshot(clientId) {
  const clientObj = (state?.partners || []).find(p => p && p.id === clientId);
  if (!clientObj) return null;

  const orders = (state?.productionOrders || []).filter(o => _recordMatchesClientForMerge(o, clientObj, ['clientId'], ['clientName']));
  const finTxs = (state?.financialTransactions || []).filter(t => _recordMatchesClientForMerge(t, clientObj, ['partnerId', 'clientId'], ['partnerName', 'clientName']));
  const palletMoves = (state?.palletMovements || []).filter(pm => _recordMatchesClientForMerge(pm, clientObj, ['clientId'], ['clientName']));
  const checks = (state?.checksUnderCollection || []).filter(c => _recordMatchesClientForMerge(c, clientObj, ['clientId'], ['clientName']));
  const salesReturns = (state?.salesReturns || []).filter(r => _recordMatchesClientForMerge(r, clientObj, ['clientId'], ['clientName']));
  const whMoves = (state?.warehouseMovements || []).filter(w => _recordMatchesClientForMerge(w, clientObj, ['clientId', 'partnerId'], ['clientName', 'partnerName']));
  const approvals = (state?.approvalRequests || []).filter(a => _recordMatchesClientForMerge(a, clientObj, ['clientId', 'partnerId'], ['clientName', 'partnerName']));
  const quotations = (state?.quotations || []).filter(q => _recordMatchesClientForMerge(q, clientObj, ['clientId'], ['clientName']));

  let depositPaid = Number(clientObj.openingPalletDepositPaid || 0);
  let depositRefunded = 0;
  let palletDepositTxCount = 0;
  let otherFinTxCount = 0;
  for (const tx of finTxs) {
    const isPDep = tx.accountType === 'pallet_deposit' || tx.type === 'pallet_deposit_payment' || tx.type === 'pallet_deposit_refund' || tx.type === 'pallet_deposit_charge';
    if (isPDep) {
      palletDepositTxCount++;
      const amt = Number(tx.paidAmount || tx.totalAmount || 0);
      if (tx.type === 'pallet_deposit_refund') depositRefunded += amt;
      else depositPaid += amt;
    } else {
      otherFinTxCount++;
    }
  }
  const netPalletDeposit = +(depositPaid - depositRefunded).toFixed(2);
  const delSum = Number(clientObj.openingPalletsDelivered || 0) + palletMoves.reduce((s, pm) => s + Number(pm.deliveredCount || 0), 0);
  const recSum = Number(clientObj.openingPalletsReceived || 0) + palletMoves.reduce((s, pm) => s + Number(pm.receivedCount || 0), 0);
  const netPallets = Math.max(0, delSum - recSum);

  return {
    client: clientObj,
    ordersCount: orders.length,
    palletDepositTxCount,
    otherFinTxCount,
    netPalletDeposit,
    palletMovesCount: palletMoves.length,
    netPallets,
    checksCount: checks.length,
    salesReturnsCount: salesReturns.length,
    whMovesCount: whMoves.length,
    approvalsCount: approvals.length,
    quotationsCount: quotations.length,
    openingDebit: Number(clientObj.openingDebit || 0),
    openingCredit: Number(clientObj.openingCredit || 0)
  };
}

function filterMergeClientDropdown(which, query) {
  const sel = document.getElementById(which === 'source' ? 'pdv-merge-source-id' : 'pdv-merge-target-id');
  if (!sel) return;
  const q = normalizePalletSearchArabic(query);
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const matched = !q ? clients : clients.filter(c => typeof matchesSmartSearchTokens === 'function'
    ? matchesSmartSearchTokens(getClientSearchHaystackText(c), query)
    : normalizePalletSearchArabic(getClientSearchHaystackText(c)).includes(q));
  const prev = sel.value;
  sel.innerHTML = (matched.length === 0
    ? '<option value="">❌ لا يوجد عميل مطابق</option>'
    : (!q ? `<option value="">— اختر العميل (${clients.length}) —</option>` : '') +
      matched.map(c => `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}${c.city ? ' — ' + c.city : ''}</option>`).join(''));
  if (matched.some(c => c.id === prev)) sel.value = prev;
  else if (q && matched.length > 0) sel.value = matched[0].id;
  updateMergeClientsPreview();
}

function updateMergeClientsPreview() {
  const box = document.getElementById('pdv-merge-preview-box');
  const btn = document.getElementById('pdv-merge-confirm-btn');
  if (!box) return;
  const sourceId = document.getElementById('pdv-merge-source-id')?.value || '';
  const targetId = document.getElementById('pdv-merge-target-id')?.value || '';

  if (!sourceId || !targetId) {
    box.innerHTML = `<div style="text-align:center;color:var(--text-muted);font-weight:700;padding:10px;">اختر الكود الفرعي (الذي سيُدمج) والكود الأساسي (الذي سيبقى) لعرض معاينة كاملة قبل التنفيذ.</div>`;
    if (btn) btn.disabled = true;
    return;
  }
  if (sourceId === targetId) {
    box.innerHTML = `<div style="text-align:center;color:#dc2626;font-weight:900;padding:10px;">⚠️ لا يمكن دمج العميل مع نفسه — اختر كودين مختلفين.</div>`;
    if (btn) btn.disabled = true;
    return;
  }

  const srcSnap = computeClientMergeSnapshot(sourceId);
  const tgtSnap = computeClientMergeSnapshot(targetId);
  if (!srcSnap || !tgtSnap) {
    if (btn) btn.disabled = true;
    return;
  }

  const combinedPallets = srcSnap.netPallets + tgtSnap.netPallets;
  const combinedDeposit = +(srcSnap.netPalletDeposit + tgtSnap.netPalletDeposit).toFixed(2);
  const combinedOrders = srcSnap.ordersCount + tgtSnap.ordersCount;

  box.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
      <div style="background:rgba(220,38,38,0.06);border:1.5px solid #dc2626;border-radius:9px;padding:9px 11px;font-size:0.8rem;">
        <div style="font-weight:900;color:#b91c1c;margin-bottom:4px;">🔴 سيتم نقله وإلغاء كوده:</div>
        <div style="font-weight:900;">[${srcSnap.client.code}] ${srcSnap.client.name}</div>
        <div>🛡️ تأمين طبالي بالخزنة: <strong style="color:#5b21b6;">${fmtMoney(srcSnap.netPalletDeposit)}</strong> (${srcSnap.palletDepositTxCount} حركة)</div>
        <div>🪵 طبالي طرفه: <strong style="color:#b45309;">${srcSnap.netPallets} طبلية</strong> (${srcSnap.palletMovesCount} حركة)</div>
        <div>📋 طلبيات: <strong>${srcSnap.ordersCount}</strong> | فواتير/دفعات: <strong>${srcSnap.otherFinTxCount}</strong> | شيكات: <strong>${srcSnap.checksCount}</strong></div>
      </div>
      <div style="background:rgba(22,163,74,0.06);border:1.5px solid #16a34a;border-radius:9px;padding:9px 11px;font-size:0.8rem;">
        <div style="font-weight:900;color:#15803d;margin-bottom:4px;">🟢 الكود الأساسي بعد الدمج:</div>
        <div style="font-weight:900;">[${tgtSnap.client.code}] ${tgtSnap.client.name}</div>
        <div>🛡️ إجمالي تأمين الطبالي الموحّد: <strong style="color:#5b21b6;">${fmtMoney(combinedDeposit)}</strong></div>
        <div>🪵 إجمالي الطبالي الموحّدة طرفه: <strong style="color:#b45309;">${combinedPallets} طبلية</strong></div>
        <div>📋 إجمالي الطلبيات: <strong>${combinedOrders}</strong> | + سيُحفظ اسم <strong>(${srcSnap.client.name})</strong> كاسم بديل يظهر في البحث فوراً!</div>
      </div>
    </div>
    <div style="background:rgba(124,58,237,0.08);border:1px dashed #7c3aed;border-radius:8px;padding:7px 10px;font-size:0.78rem;color:#5b21b6;font-weight:800;">
      ✅ سيتم تحويل كل الحسابات والطلبيات وتأمينات الطبالي وحركات الطبالي والشيكات والأرصدة الافتتاحية من <strong>[${srcSnap.client.code}] ${srcSnap.client.name}</strong> إلى <strong>[${tgtSnap.client.code}] ${tgtSnap.client.name}</strong> وحذف الكود المكرر نهائياً.
    </div>
  `;
  if (btn) btn.disabled = false;
}

function openMergeClientsModal(preselectedSourceId = '') {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) {
    alert('⛔ دمج كودين عميل في كود واحد متاح للشركاء فقط (م. عبدالمنعم و م. وهدان)!');
    return;
  }
  const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier').sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const existing = document.getElementById('pdv-merge-clients-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'pdv-merge-clients-overlay';
  overlay.className = 'modal-backdrop';
  overlay.style.zIndex = '10080';
  overlay.onclick = (ev) => { if (ev.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="modal-box" style="max-width:680px;">
      <div class="card-header">
        <div class="card-title" style="color:#0f766e;">👑🔗 دمج كودين عميل في كود واحد موحّد (صلاحية الشركاء فقط)</div>
        <button type="button" class="btn btn-sm btn-outline" onclick="document.getElementById('pdv-merge-clients-overlay')?.remove()">✕</button>
      </div>
      <div style="font-size:0.8rem;color:var(--text-muted);margin-bottom:10px;">
        استخدم هذه الأداة عندما يكون للعميل كود مؤقت باسم الشخص (مثلاً في خزنة الطبالي) وكود آخر باسم الشركة أو المصنع، لتوحيد جميع الحسابات والتأمينات والطبالي والطلبيات في كود واحد.
      </div>
      <form onsubmit="submitMergeClientsModal(event)" onkeydown="if(event.key==='Enter'){event.preventDefault();}">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
          <div style="background:rgba(220,38,38,0.04);border:1.5px solid #fca5a5;border-radius:10px;padding:10px;">
            <label style="font-weight:900;color:#b91c1c;display:block;margin-bottom:4px;">🔴 1) الكود الفرعي / المكرر (سيُنقل ويُحذف) *</label>
            <input type="text" class="form-control" placeholder="🔍 ابحث باسم الشخص أو الكود..." oninput="filterMergeClientDropdown('source', this.value)" style="margin-bottom:5px;padding:4px 8px;font-size:0.78rem;" autocomplete="off" />
            <select id="pdv-merge-source-id" class="form-control" required onchange="updateMergeClientsPreview()" style="font-weight:800;">
              <option value="">— اختر الكود الفرعي (${clients.length}) —</option>
              ${clients.map(c => `<option value="${c.id}" ${c.id === preselectedSourceId ? 'selected' : ''}>[${c.code || 'CL'}] ${c.name}${c.city ? ' — ' + c.city : ''}</option>`).join('')}
            </select>
          </div>
          <div style="background:rgba(22,163,74,0.04);border:1.5px solid #86efac;border-radius:10px;padding:10px;">
            <label style="font-weight:900;color:#15803d;display:block;margin-bottom:4px;">🟢 2) الكود الأساسي الموحّد (سيبقى) *</label>
            <input type="text" class="form-control" placeholder="🔍 ابحث باسم الشركة أو المصنع..." oninput="filterMergeClientDropdown('target', this.value)" style="margin-bottom:5px;padding:4px 8px;font-size:0.78rem;" autocomplete="off" />
            <select id="pdv-merge-target-id" class="form-control" required onchange="updateMergeClientsPreview()" style="font-weight:800;">
              <option value="">— اختر الكود الأساسي (${clients.length}) —</option>
              ${clients.map(c => `<option value="${c.id}">[${c.code || 'CL'}] ${c.name}${c.city ? ' — ' + c.city : ''}</option>`).join('')}
            </select>
          </div>
        </div>

        <div id="pdv-merge-preview-box" style="margin-bottom:12px;"></div>

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-outline" onclick="document.getElementById('pdv-merge-clients-overlay')?.remove()">إلغاء</button>
          <button id="pdv-merge-confirm-btn" type="submit" class="btn btn-primary" disabled style="background:#0f766e;border-color:#0f766e;font-weight:900;">👑🔗 تأكيد الدمج ونقل جميع الحسابات فوراً</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);
  updateMergeClientsPreview();
}

function submitMergeClientsModal(e) {
  if (e) e.preventDefault();
  const sourceId = document.getElementById('pdv-merge-source-id')?.value || '';
  const targetId = document.getElementById('pdv-merge-target-id')?.value || '';
  const ok = executeMergeTwoClients(sourceId, targetId, false);
  if (ok) {
    document.getElementById('pdv-merge-clients-overlay')?.remove();
  }
}

function executeMergeTwoClients(sourceId, targetId, skipConfirm = false) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) {
    alert('⛔ دمج كودين عميل متاح للشركاء فقط (م. عبدالمنعم و م. وهدان)!');
    return false;
  }
  if (!sourceId || !targetId || sourceId === targetId) {
    alert('⚠️ يرجى اختيار كودين مختلفين للدمج.');
    return false;
  }
  state.partners = Array.isArray(state.partners) ? state.partners : [];
  const source = state.partners.find(p => p && p.id === sourceId && p.type !== 'supplier');
  const target = state.partners.find(p => p && p.id === targetId && p.type !== 'supplier');
  if (!source || !target) {
    alert('⚠️ تعذر العثور على أحد العميلين المحددين.');
    return false;
  }

  if (!skipConfirm) {
    const confirmed = confirm(
      `👑🔗 تأكيد دمج العميلين نهائياً:\n\n` +
      `• سيتم نقل جميع حسابات وتأمينات وطبالي وطلبيات العميل:\n  [${source.code}] ${source.name}\n` +
      `• إلى الكود الأساسي:\n  [${target.code}] ${target.name}\n` +
      `• وسيتم حفظ اسم (${source.name}) كاسم بديل وحذف الكود [${source.code}] نهائياً.\n\nهل تريد المتابعة؟`
    );
    if (!confirmed) return false;
  }

  const now = typeof getMonotonicIso === 'function' ? getMonotonicIso() : new Date().toISOString();
  const today = typeof todayStr === 'function' ? todayStr() : now.slice(0, 10);
  let movedCount = 0;

  // 1. Production Orders & Car Dispatches
  for (const ord of (state.productionOrders || [])) {
    if (_recordMatchesClientForMerge(ord, source, ['clientId'], ['clientName'])) {
      ord.clientId = target.id;
      ord.clientCode = target.code || ord.clientCode || 'CL';
      ord.clientName = target.name;
      ord.updatedAt = now;
      movedCount++;
    }
  }

  // 2. Financial Transactions (Invoices, Payments, Pallet Deposits & Refunds)
  for (const tx of (state.financialTransactions || [])) {
    if (_recordMatchesClientForMerge(tx, source, ['partnerId', 'clientId'], ['partnerName', 'clientName'])) {
      if ('partnerId' in tx || !('clientId' in tx)) tx.partnerId = target.id;
      if ('clientId' in tx) tx.clientId = target.id;
      if ('partnerCode' in tx || tx.partnerCode !== undefined) tx.partnerCode = target.code || 'CL';
      if ('clientCode' in tx) tx.clientCode = target.code || 'CL';
      tx.partnerName = target.name;
      if ('clientName' in tx) tx.clientName = target.name;
      tx.updatedAt = now;
      movedCount++;
    }
  }

  // 3. Pallet Movements
  for (const pm of (state.palletMovements || [])) {
    if (_recordMatchesClientForMerge(pm, source, ['clientId'], ['clientName'])) {
      pm.clientId = target.id;
      pm.clientCode = target.code || 'CL';
      pm.clientName = target.name;
      pm.updatedAt = now;
      movedCount++;
    }
  }

  // 4. Checks Under Collection
  for (const chk of (state.checksUnderCollection || [])) {
    if (_recordMatchesClientForMerge(chk, source, ['clientId'], ['clientName'])) {
      chk.clientId = target.id;
      chk.clientCode = target.code || 'CL';
      chk.clientName = target.name;
      chk.updatedAt = now;
      movedCount++;
    }
  }

  // 5. Sales Returns
  for (const ret of (state.salesReturns || [])) {
    if (_recordMatchesClientForMerge(ret, source, ['clientId'], ['clientName'])) {
      ret.clientId = target.id;
      ret.clientCode = target.code || 'CL';
      ret.clientName = target.name;
      ret.updatedAt = now;
      movedCount++;
    }
  }

  // 6. Warehouse Movements
  for (const wm of (state.warehouseMovements || [])) {
    if (_recordMatchesClientForMerge(wm, source, ['clientId', 'partnerId'], ['clientName', 'partnerName'])) {
      if ('clientId' in wm) wm.clientId = target.id;
      if ('partnerId' in wm) wm.partnerId = target.id;
      if ('clientName' in wm) wm.clientName = target.name;
      if ('partnerName' in wm) wm.partnerName = target.name;
      wm.updatedAt = now;
      movedCount++;
    }
  }

  // 7. Approval Requests
  for (const ap of (state.approvalRequests || [])) {
    if (_recordMatchesClientForMerge(ap, source, ['clientId', 'partnerId'], ['clientName', 'partnerName'])) {
      if ('clientId' in ap) ap.clientId = target.id;
      if ('partnerId' in ap) ap.partnerId = target.id;
      if ('clientName' in ap) ap.clientName = target.name;
      if ('partnerName' in ap) ap.partnerName = target.name;
      ap.updatedAt = now;
      movedCount++;
    }
  }

  // 8. Treasury & Custody Transactions referencing client
  for (const arrKey of ['accountsTreasuryTransactions', 'partnerCustodyTransactions', 'adminCustodyTransactions']) {
    for (const r of (state[arrKey] || [])) {
      if (_recordMatchesClientForMerge(r, source, ['partnerId', 'clientId'], ['partnerName', 'clientName'])) {
        if ('partnerId' in r) r.partnerId = target.id;
        if ('clientId' in r) r.clientId = target.id;
        if ('partnerName' in r) r.partnerName = target.name;
        if ('clientName' in r) r.clientName = target.name;
        r.updatedAt = now;
        movedCount++;
      }
    }
  }

  // 9. Quotations
  for (const q of (state.quotations || [])) {
    if (_recordMatchesClientForMerge(q, source, ['clientId'], ['clientName'])) {
      q.clientId = target.id;
      q.clientCode = target.code || 'CL';
      q.clientName = target.name;
      q.updatedAt = now;
      movedCount++;
    }
  }

  // 10. Merge Opening Balances & Preserve Aliases / Contact Info on Target
  const srcOpenDebit = Number(source.openingDebit ?? (Number(source.balance || 0) > 0 ? Number(source.balance) : 0));
  const srcOpenCredit = Number(source.openingCredit ?? (Number(source.balance || 0) < 0 ? Math.abs(Number(source.balance)) : 0));
  const tgtOpenDebit = Number(target.openingDebit ?? (Number(target.balance || 0) > 0 ? Number(target.balance) : 0));
  const tgtOpenCredit = Number(target.openingCredit ?? (Number(target.balance || 0) < 0 ? Math.abs(Number(target.balance)) : 0));

  target.openingDebit = +(tgtOpenDebit + srcOpenDebit).toFixed(2);
  target.openingCredit = +(tgtOpenCredit + srcOpenCredit).toFixed(2);
  target.openingPalletsDelivered = Number(target.openingPalletsDelivered || 0) + Number(source.openingPalletsDelivered || 0);
  target.openingPalletsReceived = Number(target.openingPalletsReceived || 0) + Number(source.openingPalletsReceived || 0);
  target.openingPalletDepositPaid = +(Number(target.openingPalletDepositPaid || 0) + Number(source.openingPalletDepositPaid || 0)).toFixed(2);

  // Deduplicated aliases preserving person's old name & contact person
  const aliasSet = new Set();
  const addAlias = (v) => {
    const clean = String(v || '').trim();
    if (clean && normalizePalletSearchArabic(clean) !== normalizePalletSearchArabic(target.name)) {
      aliasSet.add(clean);
    }
  };
  (Array.isArray(target.aliases) ? target.aliases : []).forEach(addAlias);
  (Array.isArray(source.aliases) ? source.aliases : []).forEach(addAlias);
  addAlias(source.name);
  addAlias(source.contactPerson);
  target.aliases = Array.from(aliasSet);

  if (!target.contactPerson && source.name) target.contactPerson = source.name;
  if (!target.phone && source.phone) target.phone = source.phone;
  if (!target.city && source.city) target.city = source.city;

  const mergeNote = `[تم دمج الكود ${source.code || source.id} (${source.name}) بتاريخ ${today} بواسطة ${currentUser?.name || 'الشركاء'}]`;
  target.notes = target.notes ? `${target.notes} | ${mergeNote}` : mergeNote;
  target.updatedAt = now;

  // 11. Permanently Delete Source Client Record (with deletedIds tombstone for Firebase sync!)
  if (typeof markRecordIdDeleted === 'function') {
    markRecordIdDeleted(source.id);
  } else {
    state.deletedIds = Array.isArray(state.deletedIds) ? state.deletedIds : [];
    if (!state.deletedIds.includes(source.id)) state.deletedIds.push(source.id);
  }
  state.partners = state.partners.filter(p => p && p.id !== source.id);

  // 12. Instant Recalculation & UI Refresh
  if (_palletDepositVaultClientFilter === source.id) {
    _palletDepositVaultClientFilter = target.id;
  }
  recalculateClientPalletBalanceInstant(target.id);
  saveState(`👑🔗 دمج كود العميل [${source.code}] (${source.name}) في الكود الأساسي [${target.code}] (${target.name}) — تم نقل (${movedCount}) حركة وحفظ الاسم البديل بواسطة ${currentUser?.name}`);
  if (typeof showToast === 'function') {
    showToast(`✅ تم دمج [${source.code}] ${source.name} في [${target.code}] ${target.name} بنجاح!`, 'success');
  }
  refreshActivePalletDepositVaultViews();
  return true;
}
