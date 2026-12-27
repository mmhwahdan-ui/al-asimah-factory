/* ============================================================================
   AL-ASIMAH FACTORY — WINDOWS FULL-SCREEN MULTI-WINDOW WORKSPACE (v358)
   ----------------------------------------------------------------------------
   - Desktop Home: 6 Live KPI Result Cards + Full System Windows Launcher Grid
   - Full-Screen Multi-Window Tabs: Any opened window fills 100% of the monitor
     edge-to-edge below ONE slim 42px top Windows Tab Bar (zero sidebar clutter).
   - Side-by-Side Comparison Mode (Split-Screen 50/50 + Draggable Resizer):
     Compare any 2 live windows side-by-side (e.g., 2 clients, Client vs Treasury,
     Wahdan Custody vs Islam Custody, Stock vs Orders, Cost vs AI Advisor) with
     ZERO DOM ID collisions & instant real-time state sync!
   - Instant 1-click toggle between "🖥️ وضع الشبابيك (ويندوز)" and "📱 الوضع الكلاسيكي"
     persisted per user in localStorage.
   ============================================================================ */

const WIN_WORKSPACE_MODE_PREFIX = 'al_asimah_workspace_mode_v1_';

let _winOpenTabs = [];       // [{ id, kind, title, icon, accent, iframeReady }]
let _winActiveTabId = null;  // null => Desktop Home KPI Cards
let _winSplitActive = false; // true => Side-by-side comparison mode (2 panes)
let _winSplitRightId = null; // Right pane tab id (RTL primary)
let _winSplitLeftId = null;  // Left pane tab id (RTL comparison)
let _winSplitRatioPct = 50;  // Draggable divider percentage (25..75)
let _winTabSeq = 1;
let _winMenuOpen = false;
let _winOverlayMounted = false;

function isEmbeddedWindowPaneMode() {
  try {
    const sp = new URLSearchParams(window.location.search || '');
    return sp.get('winPane') === '1';
  } catch (_) {
    return false;
  }
}

function getEmbeddedWindowPaneParams() {
  try {
    const sp = new URLSearchParams(window.location.search || '');
    return {
      isPane: sp.get('winPane') === '1',
      target: String(sp.get('winTarget') || 'dashboard').trim(),
      tabId: String(sp.get('winTabId') || '').trim()
    };
  } catch (_) {
    return { isPane: false, target: 'dashboard', tabId: '' };
  }
}

function getUserWorkspaceModePref(user = currentUser) {
  if (isEmbeddedWindowPaneMode()) return 'classic';
  const uidKey = user?.id ? `${WIN_WORKSPACE_MODE_PREFIX}${user.id}` : `${WIN_WORKSPACE_MODE_PREFIX}default`;
  try {
    const saved = localStorage.getItem(uidKey);
    if (saved === 'windows' || saved === 'classic') return saved;
  } catch (_) {}
  // Default on Desktop screens (>= 960px): Windows Mode! On narrow mobile: Classic Mode (still switchable in 1 click).
  return (typeof window !== 'undefined' && window.innerWidth >= 960) ? 'windows' : 'classic';
}

function setUserWorkspaceModePref(mode, user = currentUser) {
  const clean = mode === 'windows' ? 'windows' : 'classic';
  const uidKey = user?.id ? `${WIN_WORKSPACE_MODE_PREFIX}${user.id}` : `${WIN_WORKSPACE_MODE_PREFIX}default`;
  try { localStorage.setItem(uidKey, clean); } catch (_) {}
  if (clean === 'classic') {
    unmountWindowsWorkspaceShell();
    if (typeof render === 'function') render();
  } else {
    mountOrRefreshWindowsWorkspaceShell(true);
  }
}

function isWindowsWorkspaceActive() {
  if (isEmbeddedWindowPaneMode()) return false;
  if (typeof currentUser === 'undefined' || !currentUser) return false;
  if (typeof window !== 'undefined' && window._isPrintingActive) return false;
  return getUserWorkspaceModePref(currentUser) === 'windows';
}

function getWindowsCatalogForCurrentUser() {
  if (typeof currentUser === 'undefined' || !currentUser) return [];
  const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();
  const isAdmin = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const canWh = typeof hasPerm === 'function' && hasPerm('warehouses');
  const canProd = typeof hasPerm === 'function' && hasPerm('production') && !(typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(currentUser));
  const canApp = typeof hasPerm === 'function' && hasPerm('approvals');
  const canAcct = showPrices && typeof hasPerm === 'function' && (hasPerm('salesAccounting') || hasPerm('clientsSuppliers'));
  const canRep = typeof hasPerm === 'function' && hasPerm('reports');
  const canAdminCust = typeof canAccessAdminCustodyWindow === 'function' && canAccessAdminCustodyWindow(currentUser);
  const canAcctWin = typeof canAccessAccountsManagerConfidentialWindow === 'function' && canAccessAccountsManagerConfidentialWindow(currentUser);
  const canShipCost = typeof canSeeLogPurchaseCosts === 'function' && canSeeLogPurchaseCosts(currentUser);
  const canPnl = typeof canAccessExecutivePnlAndBriefing === 'function' && canAccessExecutivePnlAndBriefing(currentUser);
  const canHandover = typeof canViewClientCashHandover === 'function' && canViewClientCashHandover(currentUser);
  const canPortal = typeof canAccessClientPortalAdminAny === 'function'
    ? canAccessClientPortalAdminAny(currentUser)
    : (typeof canViewClientPortalOrders === 'function' && canViewClientPortalOrders(currentUser));
  const canAi = typeof canCurrentUserUseAiAdvisor === 'function' ? canCurrentUserUseAiAdvisor() : (isAdmin || showPrices);

  const items = [];
  if (canAcct) {
    items.push({ kind: 'accounting', title: 'العملاء والمبيعات وكشوف الحساب', shortTitle: 'العملاء والمبيعات', icon: '🤝', accent: '#1d4ed8', category: 'finance' });
  }
  if (canAcctWin) {
    items.push({ kind: 'treasury_settlement', title: 'خزينة مدير الحسابات والتسويات', shortTitle: 'خزينة الحسابات', icon: '🏦', accent: '#065f46', category: 'finance' });
    items.push({ kind: 'banks_visa', title: 'البنوك والفيزا وخزنة العملة', shortTitle: 'البنوك والعملة', icon: '🏛️', accent: '#0369a1', category: 'finance' });
    items.push({ kind: 'partner_custody', title: 'عهد الشركاء (وهدان / عبد المنعم)', shortTitle: 'عهد الشركاء', icon: '👑', accent: '#be185d', category: 'finance' });
    items.push({ kind: 'breakeven', title: 'المرتبات والتشغيل ونقطة التعادل', shortTitle: 'المرتبات والتعادل', icon: '⚖️', accent: '#6d28d9', category: 'finance' });
  }
  if (canAdminCust) {
    items.push({ kind: 'admin_custody', title: 'التايم شيت وعهدة المدير الإداري', shortTitle: 'عهدة إسلام والتايم شيت', icon: '👷', accent: '#b45309', category: 'ops' });
  }
  if (canWh) {
    items.push({ kind: 'warehouses', title: showPrices ? 'المخازن الأربعة والرصيد' : 'أرصدة كميات المخازن', shortTitle: 'المخازن الأربعة', icon: '📦', accent: '#0284c7', category: 'ops' });
  }
  if (canProd) {
    items.push({ kind: 'production', title: 'أوامر التجهيز والطلبيات', shortTitle: 'الطلبيات والتجهيز', icon: '🚚', accent: '#0f766e', category: 'ops' });
  }
  if (canApp) {
    items.push({ kind: 'approvals', title: showPrices ? 'اعتماد أذون الصرف والسيارات' : 'أذون تحميل وصرف السيارات', shortTitle: 'الاعتمادات والصرف', icon: '✅', accent: '#dc2626', category: 'ops' });
  }
  if (canAi) {
    items.push({ kind: 'ai_advisor', title: 'المستشار الذكي (Gemini AI)', shortTitle: 'المستشار الذكي', icon: '🤖', accent: '#7c3aed', category: 'smart' });
  }
  if (canPnl) {
    items.push({ kind: 'pnl', title: 'قائمة الأرباح والخسائر (P&L)', shortTitle: 'الأرباح والخسائر', icon: '📊', accent: '#047857', category: 'finance' });
    items.push({ kind: 'audit_radar', title: 'رادار اكتمال ومراجعة البيانات', shortTitle: 'رادار المراجعة', icon: '🕵️', accent: '#0f766e', category: 'smart' });
    items.push({ kind: 'daily_briefing', title: 'ملخص اليوم الشامل (دقيقة واحدة)', shortTitle: 'ملخص اليوم', icon: '⚡', accent: '#0284c7', category: 'smart' });
  }
  if (canShipCost) {
    items.push({ kind: 'shipment_costing', title: 'تكلفة رسائل الجذوع وخشب الحريق', shortTitle: 'تكلفة الجذوع والحريق', icon: '🌲', accent: '#92400e', category: 'finance' });
  }
  if (showPrices) {
    items.push({ kind: 'quotations', title: 'عروض الأسعار الرسمية (PDF/واتساب)', shortTitle: 'عروض الأسعار', icon: '📄', accent: '#0e7490', category: 'finance' });
  }
  if (canHandover) {
    items.push({ kind: 'cash_handover', title: 'تسليم تحصيلات العملاء للخزينة', shortTitle: 'حافظات الكاش', icon: '💼', accent: '#2563eb', category: 'finance' });
  }
  if (canPortal) {
    items.push({ kind: 'client_portal', title: 'بوابة العملاء والعروض السحابية', shortTitle: 'بوابة العملاء', icon: '🌐', accent: '#059669', category: 'smart' });
  }
  items.push({ kind: 'chat', title: 'الشات وجروبات الواتساب والمهام', shortTitle: 'الشات والواتساب', icon: '💬', accent: '#15803d', category: 'ops' });
  if (canRep) {
    items.push({ kind: 'reports', title: showPrices ? 'التقارير الشاملة والربحية' : 'تقارير جرد كميات المخازن', shortTitle: 'التقارير الشاملة', icon: '📈', accent: '#1e3a8a', category: 'ops' });
  }
  items.push({ kind: 'dashboard', title: showPrices ? 'لوحة القيادة التفصيلية' : 'لوحة متابعة كميات المخازن', shortTitle: 'لوحة القيادة', icon: '🧭', accent: '#334155', category: 'ops' });
  if (showPrices) {
    items.push({ kind: 'settings', title: 'الأصناف والأسعار والمستخدمين', shortTitle: 'الإعدادات والأصناف', icon: '⚙️', accent: '#475569', category: 'admin' });
  }
  return items;
}

function computeWindowsDesktopKpis() {
  const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();
  const fmtM = (v) => (typeof fmtMoney === 'function' ? fmtMoney(v) : `${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} ج.م`);
  const fmtN = (v, d = 0) => (typeof fmtNum === 'function' ? fmtNum(v, d) : Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: d }));

  // Warehouse metrics (safe for all roles)
  const palletsInStock = (state?.pallets || []).filter(p => p && p.status === 'in_stock');
  const totalSheets = palletsInStock.reduce((s, p) => s + Number(p.sheetsCount || 0), 0);
  const totalM3 = palletsInStock.reduce((s, p) => s + Number(p.volumeM3 || 0), 0);
  const logsInStock = (state?.logItems || []).filter(l => l && l.status === 'in_stock');
  const logsM3 = logsInStock.reduce((s, l) => s + Number(l.volumeM3 || 0), 0);

  // Active orders & approvals
  const allOrders = (state?.productionOrders || []).filter(Boolean);
  const readyDispatchCount = allOrders.filter(o => (o.stage || o.status) === 'ready_for_car_dispatch').length;
  const activeOrdersCount = allOrders.filter(o => (o.stage || o.status) !== 'completed' && (o.stage || o.status) !== 'cancelled').length;
  const delayedCount = typeof getMyDelayedApprovalsList === 'function' ? getMyDelayedApprovalsList().length : 0;
  const unreadChatCount = typeof getMyUnreadChatMessagesList === 'function' ? getMyUnreadChatMessagesList().length : 0;

  if (!showPrices) {
    const cards = [
      {
        kind: 'warehouses',
        icon: '📦',
        title: 'مخزن المنتج التام (القشرة)',
        value: `${fmtN(totalSheets)} وش`,
        sub: `إجمالي الحجم: ${fmtN(totalM3, 2)} م³ • اضغط لفتح جدول الرصيد بملء الشاشة`,
        accent: '#0284c7'
      },
      {
        kind: 'production',
        icon: '🚚',
        title: 'أوامر التجهيز والتحميل',
        value: `${readyDispatchCount} جاهز للتحميل`,
        sub: `إجمالي الطلبيات المفتوحة: ${activeOrdersCount} طلبية • اضغط للتنفيذ`,
        accent: '#0f766e'
      },
      {
        kind: 'approvals',
        icon: '✅',
        title: 'أذون الصرف والموافقات المتأخرة',
        value: delayedCount > 0 ? `${delayedCount} بانتظارك!` : 'لا يوجد تأخير ✓',
        sub: delayedCount > 0 ? 'اضغط للمراجعة الفورية بملء الشاشة' : 'كل أذون السيارات والصرف محدثة',
        accent: delayedCount > 0 ? '#dc2626' : '#059669',
        highlight: delayedCount > 0
      },
      {
        kind: 'warehouses',
        icon: '🌲',
        title: 'مخزن الجذوع الخام',
        value: `${fmtN(logsInStock.length)} جذع`,
        sub: `إجمالي المتبقي للتشغيل: ${fmtN(logsM3, 2)} م³`,
        accent: '#b45309'
      },
      {
        kind: 'chat',
        icon: '💬',
        title: 'الشات وجروبات الواتساب والمهام',
        value: unreadChatCount > 0 ? `${unreadChatCount} رسالة جديدة` : 'متصل الآن ✓',
        sub: 'غرف التواصل والمهام مع الإدارة والمخازن',
        accent: '#15803d'
      }
    ];
    if (typeof canAccessAdminCustodyWindow === 'function' && canAccessAdminCustodyWindow(currentUser)) {
      cards.push({
        kind: 'admin_custody',
        icon: '👷',
        title: 'التايم شيت وعهدة الإداري',
        value: 'فتح السجل اليومي',
        sub: 'حضور وانصراف العمالة ومصروفات المصنع اليومية',
        accent: '#7c3aed'
      });
    } else {
      cards.push({
        kind: 'reports',
        icon: '📈',
        title: 'تقارير جرد الكميات',
        value: 'طباعة / واتساب PNG',
        sub: 'جرد فوري للمخازن والأرصدة السالبة',
        accent: '#1e3a8a'
      });
    }
    return { cards, miniBadgeText: `🚚 ${readyDispatchCount} جاهز للتحميل • 📦 ${fmtN(totalSheets)} وش`, miniBadgeKind: 'production' };
  }

  // Financial / Partner live KPIs
  let treasuryBal = 0;
  try {
    if (typeof computeAccountsTreasurySettlementMetrics === 'function') {
      treasuryBal = Number(computeAccountsTreasurySettlementMetrics('unsettled')?.closingBalance || 0);
    }
  } catch (_) {}

  let wahdanBal = 0;
  let abdelBal = 0;
  try {
    if (typeof computePartnerCustodyMetrics === 'function') {
      wahdanBal = Number(computePartnerCustodyMetrics('wahdan', 'unsettled')?.liveBalance ?? 0);
      abdelBal = Number(computePartnerCustodyMetrics('abdelmonem', 'unsettled')?.liveBalance ?? 0);
    }
  } catch (_) {}

  let totalClientDebt = 0;
  let clientsCount = 0;
  try {
    const clients = (state?.partners || []).filter(p => p && p.type !== 'supplier');
    clientsCount = clients.length;
    for (const c of clients) {
      if (typeof computeClientMetrics === 'function') {
        const m = computeClientMetrics(c);
        const d = Number(m?.veneerNetDebt ?? m?.netDebt ?? 0);
        if (d > 0) totalClientDebt += d;
      }
    }
  } catch (_) {}

  let islamBal = 0;
  try {
    if (typeof computeAdminCustodyAndTimesheetMetrics === 'function') {
      const adm = computeAdminCustodyAndTimesheetMetrics('', 'unsettled');
      islamBal = Number(adm?.netBalance ?? adm?.closingBalance ?? adm?.liveBalance ?? 0);
    }
  } catch (_) {}

  const cards = [
    {
      kind: 'treasury_settlement',
      icon: '🏦',
      title: 'خزينة مدير الحسابات والبنوك',
      value: fmtM(treasuryBal),
      sub: `رصيد الخزينة المفتوحة الآن • اضغط لفتح شباك الخزينة والتسويات بملء الشاشة`,
      accent: '#065f46'
    },
    {
      kind: 'accounting',
      icon: '🤝',
      title: 'مديونيات العملاء والمبيعات',
      value: fmtM(totalClientDebt),
      sub: `${clientsCount} عميل مسجل • كشوف حساب، تحصيل، طبالي، وتسوية 1% خصم وإضافة`,
      accent: '#1d4ed8'
    },
    {
      kind: 'partner_custody',
      icon: '👑',
      title: 'عهد الشركاء وعهدة إسلام',
      value: `وهدان: ${fmtM(wahdanBal)}`,
      sub: `عبد المنعم: ${fmtM(abdelBal)} • عهدة إسلام: ${fmtM(islamBal)}`,
      accent: '#be185d'
    },
    {
      kind: 'warehouses',
      icon: '📦',
      title: 'مخزن المنتج التام والجذوع',
      value: `${fmtN(totalSheets)} وش (${fmtN(totalM3, 1)} م³)`,
      sub: `الجذوع المتبقية: ${fmtN(logsInStock.length)} جذع (${fmtN(logsM3, 1)} م³)`,
      accent: '#0284c7'
    },
    {
      kind: 'production',
      icon: '🚚',
      title: 'الطلبيات والتجهيز والتحميل',
      value: `${readyDispatchCount} جاهز للتحميل`,
      sub: `${activeOrdersCount} طلبية مفتوحة • إجمالي ${allOrders.length} طلبية مسجلة`,
      accent: '#0f766e'
    },
    {
      kind: 'approvals',
      icon: '🛡️',
      title: 'الموافقات والرادار الرقابي',
      value: delayedCount > 0 ? `${delayedCount} موافقة بانتظارك!` : 'النظام آمن 100% ✓',
      sub: delayedCount > 0 ? 'اضغط لاعتماد الطلبات والتعويضات المعلّقة فوراً' : 'لا توجد موافقات متأخرة حالياً',
      accent: delayedCount > 0 ? '#dc2626' : '#059669',
      highlight: delayedCount > 0
    }
  ];

  return {
    cards,
    miniBadgeText: `🏦 الخزينة: ${fmtM(treasuryBal)}`,
    miniBadgeKind: 'treasury_settlement'
  };
}

function buildEmbeddedPaneUrl(kind, tabId) {
  const basePath = window.location.pathname || './index.html';
  const params = new URLSearchParams();
  params.set('winPane', '1');
  params.set('winTarget', kind);
  params.set('winTabId', tabId);
  return `${basePath}?${params.toString()}`;
}

function openWorkspaceWindow(kind, opts = {}) {
  const catalog = getWindowsCatalogForCurrentUser();
  const meta = catalog.find(w => w.kind === kind) || catalog[0];
  if (!meta) return;

  _winMenuOpen = false;
  const forceNewInstance = Boolean(opts.forceNew);
  const openIntoSide = opts.intoSide || ''; // 'right' | 'left' | ''

  let tab = !forceNewInstance ? _winOpenTabs.find(t => t.kind === kind) : null;
  if (!tab) {
    const sameCount = _winOpenTabs.filter(t => t.kind === kind).length;
    const seq = _winTabSeq++;
    const tabId = `wtab_${kind}_${seq}`;
    const titleSuffix = sameCount > 0 ? ` (${sameCount + 1})` : '';
    tab = {
      id: tabId,
      kind: meta.kind,
      title: (opts.customTitle || meta.shortTitle || meta.title) + titleSuffix,
      icon: meta.icon,
      accent: meta.accent
    };
    _winOpenTabs.push(tab);
    ensureWindowIframeMounted(tab);
  }

  if (openIntoSide === 'left') {
    _winSplitActive = true;
    if (!_winSplitRightId) {
      _winSplitRightId = _winActiveTabId || (_winOpenTabs[0] && _winOpenTabs[0].id !== tab.id ? _winOpenTabs[0].id : tab.id);
    }
    _winSplitLeftId = tab.id;
    _winActiveTabId = tab.id;
  } else if (openIntoSide === 'right') {
    _winSplitActive = true;
    _winSplitRightId = tab.id;
    if (!_winSplitLeftId) {
      const other = _winOpenTabs.find(t => t.id !== tab.id);
      _winSplitLeftId = other ? other.id : null;
    }
    _winActiveTabId = tab.id;
  } else if (_winSplitActive) {
    // In split mode, clicking a new window puts it in the empty slot or active right slot
    if (!_winSplitRightId) _winSplitRightId = tab.id;
    else if (!_winSplitLeftId && _winSplitRightId !== tab.id) _winSplitLeftId = tab.id;
    else _winSplitRightId = tab.id;
    _winActiveTabId = tab.id;
  } else {
    _winActiveTabId = tab.id;
  }

  refreshWindowsWorkspaceChromeAndLayout();
}

function activateWorkspaceTab(tabId) {
  if (!_winOpenTabs.some(t => t.id === tabId)) return;
  _winActiveTabId = tabId;
  if (_winSplitActive) {
    if (_winSplitRightId !== tabId && _winSplitLeftId !== tabId) {
      _winSplitRightId = tabId;
    }
  }
  refreshWindowsWorkspaceChromeAndLayout();
}

function closeWorkspaceTab(tabId, ev) {
  if (ev) ev.stopPropagation();
  const idx = _winOpenTabs.findIndex(t => t.id === tabId);
  if (idx === -1) return;
  _winOpenTabs.splice(idx, 1);

  const frameEl = document.getElementById(`win-pane-wrap-${tabId}`);
  if (frameEl) frameEl.remove();

  if (_winSplitRightId === tabId) {
    const rem = _winOpenTabs.find(t => t.id !== _winSplitLeftId);
    _winSplitRightId = rem ? rem.id : null;
  }
  if (_winSplitLeftId === tabId) {
    const rem = _winOpenTabs.find(t => t.id !== _winSplitRightId);
    _winSplitLeftId = rem ? rem.id : null;
  }
  if (_winSplitActive && (!_winSplitRightId || !_winSplitLeftId)) {
    _winSplitActive = false;
    _winActiveTabId = _winSplitRightId || _winSplitLeftId || null;
  } else if (_winActiveTabId === tabId) {
    _winActiveTabId = _winOpenTabs.length ? _winOpenTabs[Math.max(0, idx - 1)].id : null;
  }
  refreshWindowsWorkspaceChromeAndLayout();
}

function showWindowsDesktopHome() {
  _winActiveTabId = null;
  _winSplitActive = false;
  refreshWindowsWorkspaceChromeAndLayout();
}

function toggleWindowsSplitCompareMode() {
  if (window.innerWidth < 860) {
    if (typeof showToast === 'function') showToast('📱 وضع مقارنة شباكين جنباً إلى جنب مخصص لشاشة الكمبيوتر العريضة.', 'info');
    return;
  }
  if (_winSplitActive) {
    _winSplitActive = false;
    _winActiveTabId = _winSplitRightId || _winSplitLeftId || (_winOpenTabs[0]?.id || null);
    refreshWindowsWorkspaceChromeAndLayout();
    return;
  }
  // Turn ON split compare mode!
  const catalog = getWindowsCatalogForCurrentUser();
  if (_winOpenTabs.length === 0) {
    // Open 2 most useful windows by default for instant comparison
    const first = catalog[0];
    const second = catalog[1] || catalog[0];
    if (first) openWorkspaceWindow(first.kind);
    if (second) openWorkspaceWindow(second.kind, { forceNew: first && second.kind === first.kind });
  } else if (_winOpenTabs.length === 1) {
    const existing = _winOpenTabs[0];
    const nextSuggested = catalog.find(c => c.kind !== existing.kind) || existing;
    _winSplitRightId = existing.id;
    openWorkspaceWindow(nextSuggested.kind, { forceNew: nextSuggested.kind === existing.kind, intoSide: 'left' });
    return;
  }
  _winSplitRightId = _winActiveTabId || _winOpenTabs[0]?.id || null;
  const otherTab = _winOpenTabs.find(t => t.id !== _winSplitRightId);
  _winSplitLeftId = otherTab ? otherTab.id : null;
  _winSplitActive = Boolean(_winSplitRightId && _winSplitLeftId);
  refreshWindowsWorkspaceChromeAndLayout();
}

function assignPaneSideWindow(side, value) {
  if (!value) return;
  if (value.startsWith('tab:')) {
    const id = value.slice(4);
    if (side === 'right') {
      if (_winSplitLeftId === id) _winSplitLeftId = _winSplitRightId;
      _winSplitRightId = id;
    } else {
      if (_winSplitRightId === id) _winSplitRightId = _winSplitLeftId;
      _winSplitLeftId = id;
    }
    _winActiveTabId = id;
    refreshWindowsWorkspaceChromeAndLayout();
  } else if (value.startsWith('new:')) {
    const kind = value.slice(4);
    openWorkspaceWindow(kind, { forceNew: true, intoSide: side });
  }
}

function maximizeSplitSide(side) {
  const targetId = side === 'left' ? _winSplitLeftId : _winSplitRightId;
  _winSplitActive = false;
  if (targetId) _winActiveTabId = targetId;
  refreshWindowsWorkspaceChromeAndLayout();
}

function reloadWorkspaceTab(tabId) {
  const tab = _winOpenTabs.find(t => t.id === tabId);
  if (!tab) return;
  const iframe = document.getElementById(`win-iframe-${tabId}`);
  if (iframe) {
    iframe.src = buildEmbeddedPaneUrl(tab.kind, tab.id) + `&_r=${Date.now()}`;
  }
}

function ensureWindowIframeMounted(tab) {
  const stage = document.getElementById('win-panes-stage');
  if (!stage) return;
  if (document.getElementById(`win-pane-wrap-${tab.id}`)) return;

  const wrap = document.createElement('div');
  wrap.id = `win-pane-wrap-${tab.id}`;
  wrap.className = 'win-pane-wrapper';
  wrap.style.cssText = 'position:absolute;inset:0;display:none;flex-direction:column;background:#f8fafc;overflow:hidden;';

  wrap.innerHTML = `
    <div id="win-pane-subbar-${tab.id}" class="win-pane-split-subbar" style="display:none;height:34px;background:#1e293b;color:#fff;padding:0 8px;align-items:center;justify-content:space-between;gap:6px;border-bottom:1px solid #334155;font-size:0.76rem;flex-shrink:0;">
      <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
        <span id="win-pane-side-tag-${tab.id}" style="background:#0f766e;color:#fff;padding:2px 7px;border-radius:6px;font-weight:900;font-size:0.7rem;white-space:nowrap;">شباك</span>
        <select id="win-pane-side-sel-${tab.id}" style="background:#0f172a;color:#fff;border:1px solid #475569;border-radius:6px;padding:3px 8px;font-size:0.76rem;font-weight:800;max-width:260px;font-family:'Cairo',Tahoma,sans-serif;"></select>
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
        <button type="button" onclick="reloadWorkspaceTab('${tab.id}')" title="تحديث هذا الشباك" style="background:rgba(255,255,255,0.12);color:#fff;border:none;border-radius:6px;padding:3px 7px;cursor:pointer;font-size:0.74rem;font-weight:800;">🔄</button>
        <button type="button" id="win-pane-max-btn-${tab.id}" title="توسيع هذا الشباك لملء الشاشة 100%" style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:3px 8px;cursor:pointer;font-size:0.72rem;font-weight:900;font-family:'Cairo',Tahoma,sans-serif;">⬛ 100%</button>
        <button type="button" onclick="closeWorkspaceTab('${tab.id}', event)" title="إغلاق هذا الشباك" style="background:#dc2626;color:#fff;border:none;border-radius:6px;padding:3px 8px;cursor:pointer;font-size:0.74rem;font-weight:900;">✕</button>
      </div>
    </div>
    <iframe id="win-iframe-${tab.id}" src="${buildEmbeddedPaneUrl(tab.kind, tab.id)}" style="width:100%;flex:1;border:none;display:block;background:#ffffff;" allow="clipboard-read; clipboard-write; microphone"></iframe>
  `;
  stage.appendChild(wrap);
}

function buildSplitPaneDropdownOptions(selectedTabId) {
  const catalog = getWindowsCatalogForCurrentUser();
  const openOpts = _winOpenTabs.map(t =>
    `<option value="tab:${t.id}" ${t.id === selectedTabId ? 'selected' : ''}>🟢 مفتوح: ${t.icon} ${t.title}</option>`
  ).join('');
  const newOpts = catalog.map(c =>
    `<option value="new:${c.kind}">＋ فتح نسخة جديدة: ${c.icon} ${c.shortTitle}</option>`
  ).join('');
  return `<optgroup label="الشبابيك المفتوحة حالياً">${openOpts}</optgroup><optgroup label="فتح شباك جديد للمقارنة">${newOpts}</optgroup>`;
}

function setupWindowsSplitResizer(resizerEl) {
  if (!resizerEl || resizerEl._boundDrag) return;
  resizerEl._boundDrag = true;
  resizerEl.addEventListener('mousedown', (startEv) => {
    startEv.preventDefault();
    const stage = document.getElementById('win-panes-stage');
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    // Temporarily disable pointer events on iframes while dragging divider!
    document.querySelectorAll('#win-panes-stage iframe').forEach(f => { f.style.pointerEvents = 'none'; });
    const onMove = (ev) => {
      // RTL: Right pane is from right edge to clientX
      const rightWidthPx = rect.right - ev.clientX;
      const pct = Math.max(25, Math.min(75, (rightWidthPx / Math.max(1, rect.width)) * 100));
      _winSplitRatioPct = +pct.toFixed(1);
      applyWindowsPanesGeometryOnly();
    };
    const onUp = () => {
      document.querySelectorAll('#win-panes-stage iframe').forEach(f => { f.style.pointerEvents = ''; });
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}

function applyWindowsPanesGeometryOnly() {
  const stage = document.getElementById('win-panes-stage');
  const resizer = document.getElementById('win-split-resizer');
  const desktopEl = document.getElementById('win-desktop-home');
  if (!stage || !desktopEl) return;

  const isDesktopHome = !_winSplitActive && (!_winActiveTabId || !_winOpenTabs.some(t => t.id === _winActiveTabId));
  desktopEl.style.display = isDesktopHome ? 'block' : 'none';
  stage.style.display = isDesktopHome ? 'none' : 'block';

  // Hide all panes first
  for (const tab of _winOpenTabs) {
    const wrap = document.getElementById(`win-pane-wrap-${tab.id}`);
    if (!wrap) continue;
    wrap.style.display = 'none';
    const subbar = document.getElementById(`win-pane-subbar-${tab.id}`);
    if (subbar) subbar.style.display = 'none';
  }

  if (isDesktopHome) {
    if (resizer) resizer.style.display = 'none';
    return;
  }

  if (_winSplitActive && _winSplitRightId && _winSplitLeftId && _winSplitRightId !== _winSplitLeftId && window.innerWidth >= 860) {
    const rPct = Math.max(25, Math.min(75, _winSplitRatioPct));
    const lPct = +(100 - rPct).toFixed(1);
    const rightWrap = document.getElementById(`win-pane-wrap-${_winSplitRightId}`);
    const leftWrap = document.getElementById(`win-pane-wrap-${_winSplitLeftId}`);

    if (rightWrap) {
      rightWrap.style.display = 'flex';
      rightWrap.style.top = '0';
      rightWrap.style.bottom = '0';
      rightWrap.style.right = '0';
      rightWrap.style.left = 'auto';
      rightWrap.style.width = `calc(${rPct}% - 3px)`;
      const sb = document.getElementById(`win-pane-subbar-${_winSplitRightId}`);
      if (sb) sb.style.display = 'flex';
      const tag = document.getElementById(`win-pane-side-tag-${_winSplitRightId}`);
      if (tag) { tag.textContent = 'يمين'; tag.style.background = '#0f766e'; }
      const sel = document.getElementById(`win-pane-side-sel-${_winSplitRightId}`);
      if (sel) {
        sel.innerHTML = buildSplitPaneDropdownOptions(_winSplitRightId);
        sel.onchange = () => assignPaneSideWindow('right', sel.value);
      }
      const maxBtn = document.getElementById(`win-pane-max-btn-${_winSplitRightId}`);
      if (maxBtn) maxBtn.onclick = () => maximizeSplitSide('right');
    }

    if (leftWrap) {
      leftWrap.style.display = 'flex';
      leftWrap.style.top = '0';
      leftWrap.style.bottom = '0';
      leftWrap.style.left = '0';
      leftWrap.style.right = 'auto';
      leftWrap.style.width = `calc(${lPct}% - 3px)`;
      const sb = document.getElementById(`win-pane-subbar-${_winSplitLeftId}`);
      if (sb) sb.style.display = 'flex';
      const tag = document.getElementById(`win-pane-side-tag-${_winSplitLeftId}`);
      if (tag) { tag.textContent = 'شمال (مقارنة)'; tag.style.background = '#7c3aed'; }
      const sel = document.getElementById(`win-pane-side-sel-${_winSplitLeftId}`);
      if (sel) {
        sel.innerHTML = buildSplitPaneDropdownOptions(_winSplitLeftId);
        sel.onchange = () => assignPaneSideWindow('left', sel.value);
      }
      const maxBtn = document.getElementById(`win-pane-max-btn-${_winSplitLeftId}`);
      if (maxBtn) maxBtn.onclick = () => maximizeSplitSide('left');
    }

    if (resizer) {
      resizer.style.display = 'flex';
      resizer.style.right = `calc(${rPct}% - 3px)`;
    }
  } else {
    if (resizer) resizer.style.display = 'none';
    const activeWrap = document.getElementById(`win-pane-wrap-${_winActiveTabId}`);
    if (activeWrap) {
      activeWrap.style.display = 'flex';
      activeWrap.style.top = '0';
      activeWrap.style.bottom = '0';
      activeWrap.style.left = '0';
      activeWrap.style.right = '0';
      activeWrap.style.width = '100%';
    }
  }
}

function renderWindowsDesktopHomeHtml() {
  const catalog = getWindowsCatalogForCurrentUser();
  const kpiData = computeWindowsDesktopKpis();
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : './icons/logo.svg';
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
  const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();

  return `
    <div style="max-width:1380px;margin:0 auto;padding:16px 18px 80px;direction:rtl;font-family:'Cairo',Tahoma,sans-serif;">
      <!-- Welcome & Quick Actions Header -->
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;background:var(--bg-card,#ffffff);border:1.5px solid var(--border-color,#cbd5e1);border-radius:16px;padding:12px 16px;box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="display:flex;align-items:center;gap:12px;min-width:0;">
          <img src="${logoSrc}" alt="شعار المصنع" style="width:46px;height:46px;object-fit:contain;background:#fff;border-radius:10px;border:1px solid #cbd5e1;padding:3px;flex-shrink:0;" />
          <div style="min-width:0;">
            <div style="font-size:1.05rem;font-weight:900;color:var(--text-main,#0f172a);">🖥️ سطح مكتب ${factoryName}</div>
            <div style="font-size:0.78rem;font-weight:700;color:var(--text-muted,#64748b);">
              مرحباً <strong>${currentUser?.name || ''}</strong> (${currentUser?.roleTitle || ''}) — اضغط أي كارت أو شباك لفتحه بملء الشاشة 100% أو افتح شباكين للمقارنة!
            </div>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;">
          <button type="button" onclick="toggleWindowsSplitCompareMode()" style="background:linear-gradient(135deg,#7c3aed,#5b21b6);color:#fff;border:none;padding:8px 13px;border-radius:10px;font-weight:900;font-size:0.8rem;cursor:pointer;font-family:'Cairo',sans-serif;">
            ⇄ مقارنة شباكين (جنب بعض)
          </button>
          <button type="button" onclick="openGlobalSmartSearchModal()" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;border:none;padding:8px 13px;border-radius:10px;font-weight:900;font-size:0.8rem;cursor:pointer;font-family:'Cairo',sans-serif;">
            🔍 بحث شامل
          </button>
          <button type="button" onclick="if(typeof forceRefreshFromCloud==='function')forceRefreshFromCloud(); else if(typeof manualCloudSyncNow==='function')manualCloudSyncNow(); else location.reload();" style="background:#f8fafc;color:#0f172a;border:1.5px solid #cbd5e1;padding:7px 12px;border-radius:10px;font-weight:800;font-size:0.8rem;cursor:pointer;font-family:'Cairo',sans-serif;">
            ☁️ تحديث السحابة
          </button>
          ${showPrices ? `
            <button type="button" onclick="openWorkspaceWindow('ai_advisor')" style="background:linear-gradient(135deg,#0f766e,#0d9488);color:#fff;border:none;padding:8px 13px;border-radius:10px;font-weight:900;font-size:0.8rem;cursor:pointer;font-family:'Cairo',sans-serif;">
              🤖 المستشار الذكي
            </button>
          ` : ''}
        </div>
      </div>

      <!-- 6 Large Live Results KPI Cards -->
      <div style="font-size:0.86rem;font-weight:900;color:var(--text-main,#0f172a);margin-bottom:10px;">
        📊 كروت النتائج الحية (اضغط أي كارت لفتح شباكه بملء الشاشة 100%):
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;margin-bottom:22px;">
        ${kpiData.cards.map(c => `
          <button type="button" onclick="openWorkspaceWindow('${c.kind}')" style="text-align:right;background:var(--bg-card,#ffffff);border:1.5px solid ${c.highlight ? '#dc2626' : 'var(--border-color,#cbd5e1)'};border-right:6px solid ${c.accent};border-radius:14px;padding:15px 16px;cursor:pointer;box-shadow:0 3px 12px rgba(15,23,42,0.06);transition:transform 0.14s ease,box-shadow 0.14s ease;font-family:'Cairo',Tahoma,sans-serif;display:flex;flex-direction:column;gap:6px;"
            onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 10px 24px rgba(15,23,42,0.12)';"
            onmouseout="this.style.transform='';this.style.boxShadow='0 3px 12px rgba(15,23,42,0.06)';">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;">
              <span style="font-size:0.84rem;font-weight:900;color:var(--text-muted,#475569);">${c.title}</span>
              <span style="font-size:1.35rem;">${c.icon}</span>
            </div>
            <div style="font-size:1.25rem;font-weight:900;color:${c.accent};line-height:1.3;">${c.value}</div>
            <div style="font-size:0.77rem;font-weight:700;color:var(--text-muted,#64748b);line-height:1.45;">${c.sub}</div>
          </button>
        `).join('')}
      </div>

      <!-- Quick Launcher Grid for All System Windows -->
      <div style="font-size:0.86rem;font-weight:900;color:var(--text-main,#0f172a);margin-bottom:10px;">
        ⇄ شبابيك وأقسام النظام (كل شباك يفتح بملء الشاشة بالكامل مع إمكانية فتح أكتر من شباك معاً):
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:10px;">
        ${catalog.map(w => `
          <div style="background:var(--bg-card,#ffffff);border:1.5px solid var(--border-color,#cbd5e1);border-radius:12px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
            <button type="button" onclick="openWorkspaceWindow('${w.kind}')" style="border:none;background:transparent;display:flex;align-items:center;gap:10px;cursor:pointer;text-align:right;flex:1;min-width:0;padding:0;font-family:'Cairo',Tahoma,sans-serif;">
              <span style="width:38px;height:38px;border-radius:10px;background:${w.accent};color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.15rem;flex-shrink:0;">${w.icon}</span>
              <div style="min-width:0;">
                <div style="font-size:0.83rem;font-weight:900;color:var(--text-main,#0f172a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${w.shortTitle}</div>
                <div style="font-size:0.7rem;font-weight:700;color:var(--text-muted,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">فتح بملء الشاشة ↗</div>
              </div>
            </button>
            <button type="button" onclick="openWorkspaceWindow('${w.kind}', { forceNew: true, intoSide: 'left' })" title="فتح هذا الشباك في وضع المقارنة جنباً إلى جنب" style="border:1px solid #cbd5e1;background:#f8fafc;color:#475569;border-radius:8px;padding:4px 7px;cursor:pointer;font-size:0.78rem;font-weight:900;flex-shrink:0;" onmouseover="this.style.background='#ede9fe';this.style.color='#6d28d9';" onmouseout="this.style.background='#f8fafc';this.style.color='#475569';">
              ⇄
            </button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function toggleWindowsNewMenu(ev) {
  if (ev) ev.stopPropagation();
  _winMenuOpen = !_winMenuOpen;
  const menu = document.getElementById('win-new-dropdown-menu');
  if (menu) menu.style.display = _winMenuOpen ? 'block' : 'none';
}

function refreshWindowsWorkspaceChromeAndLayout() {
  const shell = document.getElementById('al-asimah-windows-shell');
  if (!shell) return;

  const catalog = getWindowsCatalogForCurrentUser();
  const kpiData = computeWindowsDesktopKpis();

  // 1) Render Tabs Strip
  const tabsHost = document.getElementById('win-topbar-tabs');
  if (tabsHost) {
    if (_winOpenTabs.length === 0) {
      tabsHost.innerHTML = `<span style="font-size:0.76rem;color:#94a3b8;font-weight:700;padding:0 6px;white-space:nowrap;">لا توجد شبابيك مفتوحة — اختر أي كارت أو شباك للبدء</span>`;
    } else {
      tabsHost.innerHTML = _winOpenTabs.map(t => {
        const isCurrent = (!_winSplitActive && t.id === _winActiveTabId) || (_winSplitActive && (t.id === _winSplitRightId || t.id === _winSplitLeftId));
        const splitTag = _winSplitActive
          ? (t.id === _winSplitRightId ? ' [يمين]' : (t.id === _winSplitLeftId ? ' [شمال]' : ''))
          : '';
        return `
          <div onclick="activateWorkspaceTab('${t.id}')" style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:8px;cursor:pointer;flex-shrink:0;font-size:0.76rem;font-weight:${isCurrent ? '900' : '700'};background:${isCurrent ? t.accent : '#1e293b'};color:#ffffff;border:1px solid ${isCurrent ? 'rgba(255,255,255,0.75)' : '#334155'};max-width:210px;user-select:none;">
            <span>${t.icon}</span>
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${t.title}${splitTag}</span>
            <button type="button" onclick="closeWorkspaceTab('${t.id}', event)" style="background:transparent;border:none;color:rgba(255,255,255,0.8);cursor:pointer;padding:0 2px;font-weight:900;font-size:0.78rem;line-height:1;">✕</button>
          </div>
        `;
      }).join('');
    }
  }

  // 2) Update Split Compare button state
  const splitBtn = document.getElementById('win-split-toggle-btn');
  if (splitBtn) {
    if (_winSplitActive) {
      splitBtn.style.background = '#7c3aed';
      splitBtn.style.borderColor = '#c4b5fd';
      splitBtn.textContent = '⬛ شباك كامل 100%';
      splitBtn.title = 'العودة لوضع الشباك الواحد بملء الشاشة 100%';
    } else {
      splitBtn.style.background = 'rgba(255,255,255,0.12)';
      splitBtn.style.borderColor = 'rgba(255,255,255,0.28)';
      splitBtn.textContent = '⇄ مقارنة شباكين';
      splitBtn.title = 'تقسيم الشاشة لمقارنة شباكين جنباً إلى جنب';
    }
  }

  // 3) Update Home button highlight
  const homeBtn = document.getElementById('win-home-btn');
  if (homeBtn) {
    const onHome = !_winSplitActive && !_winActiveTabId;
    homeBtn.style.boxShadow = onHome ? '0 0 0 2px #ffffff' : 'none';
  }

  // 4) Update + New Window Dropdown
  const menu = document.getElementById('win-new-dropdown-menu');
  if (menu) {
    menu.style.display = _winMenuOpen ? 'block' : 'none';
    menu.innerHTML = catalog.map(w => `
      <div style="display:flex;align-items:center;gap:4px;">
        <button type="button" onclick="openWorkspaceWindow('${w.kind}')" style="flex:1;text-align:right;background:transparent;border:none;color:#0f172a;padding:7px 9px;border-radius:8px;cursor:pointer;font-weight:800;font-size:0.79rem;display:flex;align-items:center;gap:7px;font-family:'Cairo',Tahoma,sans-serif;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='transparent'">
          <span>${w.icon}</span>
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${w.title}</span>
        </button>
        <button type="button" onclick="openWorkspaceWindow('${w.kind}', { forceNew: true, intoSide: 'left' })" title="فتح نسخة مقارنة على الشمال" style="border:1px solid #cbd5e1;background:#f8fafc;color:#6d28d9;border-radius:6px;padding:4px 7px;cursor:pointer;font-size:0.78rem;font-weight:900;">⇄</button>
      </div>
    `).join('');
  }

  // 5) Update Live Mini Badge
  const miniEl = document.getElementById('win-mini-kpi-badge');
  if (miniEl) {
    miniEl.textContent = kpiData.miniBadgeText;
    miniEl.onclick = () => openWorkspaceWindow(kpiData.miniBadgeKind);
  }

  // 6) Refresh Desktop Home HTML when visible
  const desktopEl = document.getElementById('win-desktop-home');
  if (desktopEl && (!_winSplitActive && !_winActiveTabId)) {
    desktopEl.innerHTML = renderWindowsDesktopHomeHtml();
  }

  // 7) Ensure all open tab iframes exist & apply exact 100% or 50/50 geometry
  for (const tab of _winOpenTabs) {
    ensureWindowIframeMounted(tab);
  }
  applyWindowsPanesGeometryOnly();
}

function mountOrRefreshWindowsWorkspaceShell(forceReset = false) {
  if (!isWindowsWorkspaceActive()) {
    unmountWindowsWorkspaceShell();
    return;
  }

  let shell = document.getElementById('al-asimah-windows-shell');
  if (shell && forceReset) {
    // Keep open tabs if same user, just refresh chrome
    refreshWindowsWorkspaceChromeAndLayout();
    return;
  }
  if (!shell) {
    shell = document.createElement('div');
    shell.id = 'al-asimah-windows-shell';
    shell.setAttribute('dir', 'rtl');
    shell.style.cssText = 'position:fixed;inset:0;z-index:950;display:flex;flex-direction:column;background:var(--bg-body,#f1f5f9);width:100vw;height:100vh;overflow:hidden;font-family:"Cairo",Tahoma,sans-serif;';

    const userOpts = (state?.users || []).map(u =>
      `<option value="${u.id}" ${u.id === currentUser?.id ? 'selected' : ''}>👤 ${u.name}</option>`
    ).join('');

    shell.innerHTML = `
      <!-- ONE Slim 42px Top Windows Tab Bar -->
      <div id="win-top-bar" style="height:42px;min-height:42px;background:#0b192c;border-bottom:1px solid #1e3a5f;padding:0 8px;display:flex;align-items:center;gap:6px;flex-shrink:0;position:relative;z-index:20;">
        <button id="win-home-btn" type="button" onclick="showWindowsDesktopHome()" style="background:#00d09c;color:#060b14;border:none;border-radius:8px;padding:5px 10px;font-weight:900;font-size:0.78rem;cursor:pointer;display:inline-flex;align-items:center;gap:5px;flex-shrink:0;font-family:'Cairo',Tahoma,sans-serif;">
          <span>🏠</span>
          <span>الرئيسية (الكروت)</span>
        </button>

        <div style="width:1px;height:22px;background:#334155;flex-shrink:0;"></div>

        <!-- Open Full-Screen Window Tabs -->
        <div id="win-topbar-tabs" style="display:flex;align-items:center;gap:5px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:thin;padding:2px 0;"></div>

        <!-- + New Window Menu -->
        <div style="position:relative;flex-shrink:0;">
          <button type="button" onclick="toggleWindowsNewMenu(event)" style="background:rgba(255,255,255,0.14);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:8px;padding:4px 9px;font-size:0.76rem;font-weight:800;cursor:pointer;font-family:'Cairo',Tahoma,sans-serif;">
            ＋ شباك جديد
          </button>
          <div id="win-new-dropdown-menu" style="display:none;position:fixed;left:14px;top:46px;z-index:9999;width:300px;max-height:76vh;overflow-y:auto;background:#ffffff;border:2px solid #0f766e;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,0.32);padding:6px;"></div>
        </div>

        <!-- Split-Screen 2-Windows Comparison Toggle -->
        <button id="win-split-toggle-btn" type="button" onclick="toggleWindowsSplitCompareMode()" style="background:rgba(255,255,255,0.12);color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:8px;padding:4px 9px;font-size:0.75rem;font-weight:900;cursor:pointer;flex-shrink:0;font-family:'Cairo',Tahoma,sans-serif;">
          ⇄ مقارنة شباكين
        </button>

        <!-- Live Mini KPI Badge -->
        <button id="win-mini-kpi-badge" type="button" style="background:#065f46;color:#fff;border:none;border-radius:8px;padding:4px 9px;font-size:0.74rem;font-weight:900;cursor:pointer;flex-shrink:0;font-family:'Cairo',Tahoma,sans-serif;"></button>

        <!-- Switch to Classic Mode Button -->
        <button type="button" onclick="setUserWorkspaceModePref('classic')" title="الانتقال فوراً إلى الوضع الكلاسيكي للبرنامج" style="background:#f59e0b;color:#0f172a;border:none;border-radius:8px;padding:4px 10px;font-size:0.75rem;font-weight:900;cursor:pointer;flex-shrink:0;font-family:'Cairo',Tahoma,sans-serif;">
          📱 الوضع الكلاسيكي
        </button>

        <!-- Quick User Switcher -->
        <select onchange="if(typeof quickSwitchUser==='function')quickSwitchUser(this.value);" title="تبديل الحساب" style="background:#1e293b;color:#fff;border:1px solid #334155;border-radius:7px;padding:3px 6px;font-size:0.73rem;font-weight:800;max-width:118px;flex-shrink:0;font-family:'Cairo',Tahoma,sans-serif;">
          ${userOpts}
        </select>
      </div>

      <!-- Workspace Body: Either Desktop Home OR 100% Full-Screen / Split-Compare Panes -->
      <div style="position:relative;flex:1;min-height:0;width:100%;overflow:hidden;">
        <div id="win-desktop-home" style="position:absolute;inset:0;overflow-y:auto;background:var(--bg-body,#f1f5f9);"></div>
        <div id="win-panes-stage" style="position:absolute;inset:0;display:none;background:#0f172a;">
          <!-- Draggable 6px Center Resizer for Split-Screen Comparison -->
          <div id="win-split-resizer" title="اسحب يميناً أو يساراً لتغيير عرض الشباكين" style="display:none;position:absolute;top:0;bottom:0;width:6px;background:#334155;cursor:col-resize;z-index:15;align-items:center;justify-content:center;">
            <div style="width:2px;height:42px;background:#94a3b8;border-radius:999px;"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(shell);
    setupWindowsSplitResizer(document.getElementById('win-split-resizer'));
    _winOverlayMounted = true;
  }

  document.body.classList.add('win-workspace-active');
  refreshWindowsWorkspaceChromeAndLayout();
}

function unmountWindowsWorkspaceShell() {
  const shell = document.getElementById('al-asimah-windows-shell');
  if (shell) shell.remove();
  document.body.classList.remove('win-workspace-active');
  _winOverlayMounted = false;
}

// Called by embedded iframes right after saveState() so Desktop KPIs & sibling panes refresh instantly!
window.onEmbeddedPaneStateSaved = function(senderTabId) {
  try {
    const raw = localStorage.getItem('al_asimah_factory_v1_state');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users) && parsed.users.length > 0 && typeof normalizeState === 'function') {
        state = normalizeState(parsed);
      }
    }
    if (_winOverlayMounted) {
      refreshWindowsWorkspaceChromeAndLayout();
    }
    // Notify sibling open iframes to pull latest localStorage state live
    for (const tab of _winOpenTabs) {
      if (tab.id === senderTabId) continue;
      try {
        const f = document.getElementById(`win-iframe-${tab.id}`);
        if (f && f.contentWindow && typeof f.contentWindow.syncEmbeddedPaneFromLocalStorage === 'function') {
          f.contentWindow.syncEmbeddedPaneFromLocalStorage();
        }
      } catch (_) {}
    }
  } catch (_) {}
};

// Called inside embedded ?winPane=1 iframe when parent/sibling saves state
window.syncEmbeddedPaneFromLocalStorage = function() {
  try {
    if (!isEmbeddedWindowPaneMode()) return;
    const raw = localStorage.getItem('al_asimah_factory_v1_state');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.users) && typeof normalizeState === 'function') {
      state = normalizeState(parsed);
      if (typeof isSafeToAutoRenderFromPoll === 'function' && isSafeToAutoRenderFromPoll()) {
        if (typeof render === 'function') render();
      }
    }
  } catch (_) {}
};

// Opens the requested screen at 100% full-screen inside an embedded ?winPane=1 iframe
function applyEmbeddedWindowPaneTargetOnBoot() {
  const { isPane, target } = getEmbeddedWindowPaneParams();
  if (!isPane || !currentUser) return false;

  document.body.classList.add('win-embedded-pane-mode');

  const tabTargets = new Set(['dashboard', 'warehouses', 'production', 'approvals', 'accounting', 'chat', 'reports', 'settings', 'user_guide', 'quick_home']);
  if (tabTargets.has(target)) {
    if (typeof setTab === 'function') setTab(target);
    return true;
  }

  // Modal-based full-screen windows: render dashboard underneath + immediately expand target modal to 100% edge-to-edge!
  const openModalTarget = () => {
    try {
      if (target === 'treasury_settlement' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        openAccountsManagerBreakEvenWindowModal('treasury_settlement');
      } else if (target === 'banks_visa' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        if (typeof _followUpLedgerSubTab !== 'undefined') _followUpLedgerSubTab = 'bank';
        openAccountsManagerBreakEvenWindowModal('followup_ledgers');
      } else if (target === 'partner_custody') {
        if (typeof openPartnerCustodyForCurrentUser === 'function') openPartnerCustodyForCurrentUser();
        else if (typeof openAccountsManagerBreakEvenWindowModal === 'function') openAccountsManagerBreakEvenWindowModal('partner_custody');
      } else if (target === 'breakeven' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        openAccountsManagerBreakEvenWindowModal('payroll');
      } else if (target === 'admin_custody' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
        openAdminCustodyAndTimesheetWindowModal('timesheet');
      } else if (target === 'ai_advisor' && typeof openSmartAiAssistantModal === 'function') {
        openSmartAiAssistantModal();
      } else if (target === 'pnl' && typeof openMonthlyPnlStatementModal === 'function') {
        openMonthlyPnlStatementModal();
      } else if (target === 'audit_radar' && typeof openMonthlyAuditRadarModal === 'function') {
        openMonthlyAuditRadarModal();
      } else if (target === 'daily_briefing' && typeof openExecutiveDailyBriefingModal === 'function') {
        openExecutiveDailyBriefingModal();
      } else if (target === 'shipment_costing' && typeof openShipmentFullCostingReportModal === 'function') {
        openShipmentFullCostingReportModal();
      } else if (target === 'quotations' && typeof openPriceQuotationsWindowModal === 'function') {
        openPriceQuotationsWindowModal('list');
      } else if (target === 'cash_handover' && typeof openClientCashHandoverModal === 'function') {
        openClientCashHandoverModal();
      } else if (target === 'client_portal' && typeof openClientPortalAdminModal === 'function') {
        openClientPortalAdminModal();
      }
    } catch (err) {
      console.warn('[WinPane] openModalTarget error:', err);
    }
  };

  setTimeout(openModalTarget, 90);
  return true;
}

// Close dropdown on outside click
document.addEventListener('click', (e) => {
  if (_winMenuOpen && !e.target.closest('#win-new-dropdown-menu') && !e.target.closest('button[onclick*="toggleWindowsNewMenu"]')) {
    _winMenuOpen = false;
    const m = document.getElementById('win-new-dropdown-menu');
    if (m) m.style.display = 'none';
  }
});

// Re-adjust split geometry cleanly on window resize
window.addEventListener('resize', () => {
  if (_winOverlayMounted) applyWindowsPanesGeometryOnly();
});
