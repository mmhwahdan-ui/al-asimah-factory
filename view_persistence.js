// ============================================================================
// GLOBAL SCROLL PRESERVATION & VIEW PERSISTENCE ENGINE (v236)
// 1) Prevents ANY modal or page re-render (bank filter click, sub-tab click,
//    edit/save refresh) from jumping back to the top of the screen!
// 2) Saves the user's exact active tab, open modal, sub-tab, filters, and
//    scroll position in localStorage so refreshing (F5 / app update reload)
//    brings the user right back to the exact screen they were working on!
// ============================================================================

const LAST_VIEW_STORAGE_KEY = 'al_asimah_last_view_v1';

let _vpLastModalSig = '';
let _vpLastModalBackdropScrollTop = 0;
let _vpLastModalBoxScrollTop = 0;
let _vpLastWindowScrollY = 0;
let _vpRestoringBootView = false;
let _vpBootRestoredOnce = false;
let _vpSaveDebounceTimer = null;

function _vpDetectOpenModalDescriptor() {
  const modalRoot = typeof document !== 'undefined' ? document.getElementById('modal-root') : null;
  if (!modalRoot || !modalRoot.innerHTML || !modalRoot.innerHTML.trim()) {
    return null;
  }
  const html = modalRoot.innerHTML;
  const titleEl = modalRoot.querySelector('.card-title');
  const titleText = (titleEl ? titleEl.textContent : '').trim();

  if (html.includes('منظومة التكاليف ونقطة التعادل الشهرية')) {
    return {
      key: 'accounts_breakeven',
      sig: 'accounts_breakeven',
      args: {
        subTab: typeof _acctExpModalSubTab !== 'undefined' ? _acctExpModalSubTab : 'payroll',
        month: typeof _acctExpSelectedMonth !== 'undefined' ? _acctExpSelectedMonth : '',
        followUpSubTab: typeof _followUpLedgerSubTab !== 'undefined' ? _followUpLedgerSubTab : 'bank',
        followUpBankFilter: typeof _followUpBankAccountFilter !== 'undefined' ? _followUpBankAccountFilter : 'all',
        treasurySetFilter: typeof _acctTreasurySettlementFilter !== 'undefined' ? _acctTreasurySettlementFilter : 'unsettled',
        partnerKey: typeof _partnerCustodyActiveKey !== 'undefined' ? _partnerCustodyActiveKey : 'abdelmonem',
        fxFilter: typeof _fxVaultCurrencyFilter !== 'undefined' ? _fxVaultCurrencyFilter : 'ALL'
      }
    };
  }
  if (html.includes('admin-custody-modal-root') || titleText.includes('عهدة المدير الإداري') || titleText.includes('التايم شيت الورقي')) {
    return {
      key: 'admin_custody',
      sig: 'admin_custody',
      args: {
        subTab: typeof _adminCustodyModalSubTab !== 'undefined' ? _adminCustodyModalSubTab : 'timesheet',
        month: typeof _adminCustodySelectedMonth !== 'undefined' ? _adminCustodySelectedMonth : '',
        settlementFilter: typeof _adminCustodySettlementFilter !== 'undefined' ? _adminCustodySettlementFilter : 'unsettled',
        tsDayDate: typeof _timesheetSelectedDayDate !== 'undefined' ? _timesheetSelectedDayDate : ''
      }
    };
  }
  if (html.includes('monthly-audit-radar-modal')) {
    return {
      key: 'monthly_audit_radar',
      sig: 'monthly_audit_radar',
      args: {
        ym: typeof _monthlyAuditSelectedYm !== 'undefined' ? _monthlyAuditSelectedYm : '',
        subTab: typeof _monthlyAuditActiveSubTab !== 'undefined' ? _monthlyAuditActiveSubTab : 'missing'
      }
    };
  }
  if (html.includes('cash-handover-standalone-modal')) {
    return {
      key: 'cash_handover',
      sig: 'cash_handover',
      args: {
        filter: typeof _cashHandoverStatusFilter !== 'undefined' ? _cashHandoverStatusFilter : 'all'
      }
    };
  }
  if (html.includes('exec-monthly-pnl-modal') || titleText.includes('قائمة الأرباح والخسائر')) {
    return {
      key: 'monthly_pnl',
      sig: 'monthly_pnl',
      args: {
        ym: typeof _execPnlSelectedYm !== 'undefined' ? _execPnlSelectedYm : ''
      }
    };
  }
  if (html.includes('exec-daily-briefing-modal') || titleText.includes('ملخص اليوم الشامل')) {
    return {
      key: 'daily_briefing',
      sig: 'daily_briefing',
      args: {
        date: typeof _execBriefingSelectedDate !== 'undefined' ? _execBriefingSelectedDate : ''
      }
    };
  }
  if (titleText.includes('تكلفة كل رسالة جذوع') || titleText.includes('التكلفة الفعلية الشاملة لرسالة')) {
    return {
      key: 'shipment_costing',
      sig: 'shipment_costing',
      args: {
        shpKey: typeof _shipmentCostSelectedKey !== 'undefined' ? _shipmentCostSelectedKey : '',
        fixedMode: typeof _shipmentCostFixedMode !== 'undefined' ? _shipmentCostFixedMode : 'prorated_days'
      }
    };
  }
  // Generic fallback for any other modal (preserves scroll in-place without auto-reopening transient edit dialogs on refresh)
  const genericSig = modalRoot.firstElementChild?.id || titleText.slice(0, 36) || 'generic_modal';
  return {
    key: '',
    sig: genericSig,
    args: {}
  };
}

function saveCurrentViewState(immediate = false) {
  if (_vpRestoringBootView) return;
  if (typeof currentUser === 'undefined' || !currentUser || !currentUser.id) return;
  const doSave = () => {
    try {
      if (typeof currentUser === 'undefined' || !currentUser || !currentUser.id) return;
      const modalDesc = _vpDetectOpenModalDescriptor();
      const modalRoot = document.getElementById('modal-root');
      const backdrop = modalRoot ? modalRoot.querySelector('.modal-backdrop') : null;
      const box = modalRoot ? modalRoot.querySelector('.modal-box') : null;

      const payload = {
        userId: currentUser.id,
        activeTab: typeof activeTab !== 'undefined' ? activeTab : 'dashboard',
        activeWarehouseSubTab: typeof activeWarehouseSubTab !== 'undefined' ? activeWarehouseSubTab : 'finished',
        activeSettingsSubTab: typeof activeSettingsSubTab !== 'undefined' ? activeSettingsSubTab : 'catalog',
        openModalKey: modalDesc ? modalDesc.key : '',
        openModalArgs: modalDesc ? modalDesc.args : {},
        windowScrollY: Math.max(0, Math.round(window.scrollY || window.pageYOffset || _vpLastWindowScrollY || 0)),
        modalBackdropScrollTop: backdrop ? Math.max(0, Math.round(backdrop.scrollTop || 0)) : 0,
        modalBoxScrollTop: box ? Math.max(0, Math.round(box.scrollTop || 0)) : 0,
        savedAt: Date.now()
      };
      localStorage.setItem(LAST_VIEW_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  };
  if (immediate) {
    if (_vpSaveDebounceTimer) clearTimeout(_vpSaveDebounceTimer);
    doSave();
  } else {
    if (_vpSaveDebounceTimer) clearTimeout(_vpSaveDebounceTimer);
    _vpSaveDebounceTimer = setTimeout(doSave, 120);
  }
}

function clearSavedViewStateOnLogout() {
  try {
    localStorage.removeItem(LAST_VIEW_STORAGE_KEY);
    _vpLastModalSig = '';
    _vpLastModalBackdropScrollTop = 0;
    _vpLastModalBoxScrollTop = 0;
  } catch (_) {}
}

function readSavedViewStateForUser(userObj) {
  if (!userObj || !userObj.id) return null;
  try {
    const raw = localStorage.getItem(LAST_VIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== userObj.id) return null;
    // Expire after 24 hours so returning days later starts cleanly
    if (Date.now() - Number(parsed.savedAt || 0) > 24 * 60 * 60 * 1000) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function applySavedTabBeforeBootRender(userObj) {
  const saved = readSavedViewStateForUser(userObj);
  if (!saved) return false;
  const validTabs = new Set(['dashboard', 'quick_home', 'warehouses', 'production', 'approvals', 'accounting', 'chat', 'reports', 'settings', 'user_guide']);
  if (saved.activeTab && validTabs.has(saved.activeTab) && typeof activeTab !== 'undefined') {
    activeTab = saved.activeTab;
  }
  if (saved.activeWarehouseSubTab && typeof activeWarehouseSubTab !== 'undefined') {
    activeWarehouseSubTab = saved.activeWarehouseSubTab;
  }
  if (saved.activeSettingsSubTab && typeof activeSettingsSubTab !== 'undefined') {
    activeSettingsSubTab = saved.activeSettingsSubTab;
  }
  return true;
}

function restoreSavedModalAndScrollAfterBoot(userObj) {
  if (_vpBootRestoredOnce) return;
  const saved = readSavedViewStateForUser(userObj);
  if (!saved) {
    _vpBootRestoredOnce = true;
    return;
  }
  _vpBootRestoredOnce = true;
  _vpRestoringBootView = true;

  try {
    // 1) Restore window scroll position
    if (saved.windowScrollY > 0 && typeof window.scrollTo === 'function') {
      requestAnimationFrame(() => {
        try { window.scrollTo(0, saved.windowScrollY); } catch (_) {}
      });
    }

    // 2) Restore open modal & exact sub-tabs/filters
    const mk = saved.openModalKey || '';
    const args = saved.openModalArgs || {};
    let opened = false;

    if (mk === 'accounts_breakeven' && typeof openAccountsManagerBreakEvenWindowModal === 'function' &&
        (typeof canAccessAccountsManagerConfidentialWindow !== 'function' || canAccessAccountsManagerConfidentialWindow(userObj))) {
      if (args.followUpSubTab && typeof _followUpLedgerSubTab !== 'undefined') _followUpLedgerSubTab = args.followUpSubTab;
      if (args.followUpBankFilter && typeof _followUpBankAccountFilter !== 'undefined') _followUpBankAccountFilter = args.followUpBankFilter;
      if (args.treasurySetFilter && typeof _acctTreasurySettlementFilter !== 'undefined') _acctTreasurySettlementFilter = args.treasurySetFilter;
      if (args.partnerKey && typeof _partnerCustodyActiveKey !== 'undefined') _partnerCustodyActiveKey = args.partnerKey;
      if (args.fxFilter && typeof _fxVaultCurrencyFilter !== 'undefined') _fxVaultCurrencyFilter = args.fxFilter;
      openAccountsManagerBreakEvenWindowModal(args.subTab || 'payroll', args.month || '');
      opened = true;
    } else if (mk === 'admin_custody' && typeof openAdminCustodyAndTimesheetWindowModal === 'function' &&
        (typeof canAccessAdminCustodyWindow !== 'function' || canAccessAdminCustodyWindow(userObj))) {
      if (args.tsDayDate && typeof _timesheetSelectedDayDate !== 'undefined') _timesheetSelectedDayDate = args.tsDayDate;
      openAdminCustodyAndTimesheetWindowModal(args.subTab || 'timesheet', args.month || '', args.settlementFilter || '');
      opened = true;
    } else if (mk === 'monthly_audit_radar' && typeof openMonthlyAuditRadarModal === 'function' &&
        (typeof canAccessMonthlyAuditRadar !== 'function' || canAccessMonthlyAuditRadar(userObj))) {
      openMonthlyAuditRadarModal(args.ym || '', args.subTab || 'missing');
      opened = true;
    } else if (mk === 'cash_handover' && typeof openClientCashHandoverModal === 'function' &&
        (typeof canViewClientCashHandover !== 'function' || canViewClientCashHandover(userObj))) {
      openClientCashHandoverModal(args.filter || 'all');
      opened = true;
    } else if (mk === 'monthly_pnl' && typeof openMonthlyPnlStatementModal === 'function' &&
        (typeof canAccessExecutivePnlAndBriefing !== 'function' || canAccessExecutivePnlAndBriefing(userObj))) {
      openMonthlyPnlStatementModal(args.ym || '');
      opened = true;
    } else if (mk === 'daily_briefing' && typeof openExecutiveDailyBriefingModal === 'function' &&
        (typeof canAccessExecutivePnlAndBriefing !== 'function' || canAccessExecutivePnlAndBriefing(userObj))) {
      openExecutiveDailyBriefingModal(args.date || '');
      opened = true;
    } else if (mk === 'shipment_costing' && typeof openShipmentFullCostingReportModal === 'function' &&
        (typeof canSeeLogPurchaseCosts !== 'function' || canSeeLogPurchaseCosts(userObj))) {
      openShipmentFullCostingReportModal(args.shpKey || '', args.fixedMode || 'prorated_days');
      opened = true;
    }

    // 3) Restore exact scroll position inside the re-opened modal
    if (opened && (saved.modalBoxScrollTop > 0 || saved.modalBackdropScrollTop > 0)) {
      const applyScroll = () => {
        const mr = document.getElementById('modal-root');
        if (!mr) return;
        const bd = mr.querySelector('.modal-backdrop');
        const bx = mr.querySelector('.modal-box');
        if (bd && saved.modalBackdropScrollTop > 0) bd.scrollTop = saved.modalBackdropScrollTop;
        if (bx && saved.modalBoxScrollTop > 0) bx.scrollTop = saved.modalBoxScrollTop;
      };
      requestAnimationFrame(() => {
        applyScroll();
        setTimeout(applyScroll, 60);
      });
    }
  } catch (_) {
  } finally {
    setTimeout(() => { _vpRestoringBootView = false; }, 180);
  }
}

function _vpApplyScrollRestorationAfterModalMutation() {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const desc = _vpDetectOpenModalDescriptor();

  if (!desc) {
    _vpLastModalSig = '';
    _vpLastModalBackdropScrollTop = 0;
    _vpLastModalBoxScrollTop = 0;
    saveCurrentViewState(false);
    return;
  }

  const newSig = desc.sig;
  const isSameModalReRender = Boolean(_vpLastModalSig && _vpLastModalSig === newSig);
  const targetAnchorId = window._vpScrollModalToAnchorId || '';
  window._vpScrollModalToAnchorId = '';

  if (targetAnchorId) {
    const scrollToTarget = () => {
      const el = document.getElementById(targetAnchorId);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    requestAnimationFrame(() => {
      scrollToTarget();
      setTimeout(scrollToTarget, 60);
    });
  } else if (isSameModalReRender && (_vpLastModalBoxScrollTop > 0 || _vpLastModalBackdropScrollTop > 0)) {
    const savedBd = _vpLastModalBackdropScrollTop;
    const savedBx = _vpLastModalBoxScrollTop;
    const restoreNow = () => {
      const bd = modalRoot.querySelector('.modal-backdrop');
      const bx = modalRoot.querySelector('.modal-box');
      if (bd && savedBd > 0) bd.scrollTop = savedBd;
      if (bx && savedBx > 0) bx.scrollTop = savedBx;
    };
    restoreNow();
    requestAnimationFrame(() => {
      restoreNow();
      setTimeout(restoreNow, 35);
    });
  } else if (!isSameModalReRender) {
    _vpLastModalBackdropScrollTop = 0;
    _vpLastModalBoxScrollTop = 0;
  }

  _vpLastModalSig = newSig;
  saveCurrentViewState(false);
}

function initGlobalScrollAndViewPersistence() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window._vpInitialized) return;
  window._vpInitialized = true;

  // 1) Continuously capture scroll positions inside modals and main window
  document.addEventListener('scroll', (ev) => {
    const t = ev.target;
    if (t === document || t === document.documentElement || t === document.body) {
      _vpLastWindowScrollY = window.scrollY || window.pageYOffset || 0;
      saveCurrentViewState(false);
      return;
    }
    if (t && t.classList) {
      if (t.classList.contains('modal-backdrop')) {
        _vpLastModalBackdropScrollTop = t.scrollTop || 0;
        saveCurrentViewState(false);
      } else if (t.classList.contains('modal-box')) {
        _vpLastModalBoxScrollTop = t.scrollTop || 0;
        saveCurrentViewState(false);
      }
    }
  }, { capture: true, passive: true });

  // 2) Observe #modal-root replacements globally so EVERY modal re-render preserves exact scroll!
  const attachObserver = () => {
    const mr = document.getElementById('modal-root');
    if (!mr || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      _vpApplyScrollRestorationAfterModalMutation();
    });
    obs.observe(mr, { childList: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachObserver);
  } else {
    attachObserver();
  }

  // 3) Save exact position right before page refresh / close / backgrounding
  window.addEventListener('beforeunload', () => saveCurrentViewState(true));
  window.addEventListener('pagehide', () => saveCurrentViewState(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveCurrentViewState(true);
  });
}

initGlobalScrollAndViewPersistence();
