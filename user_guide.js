/* ============================================================================
   COMPREHENSIVE INTERACTIVE ROLE-BASED USER GUIDE IN EGYPTIAN ARABIC (v210)
   - Dedicated Sidebar Tab: 📖 دليل الاستخدام (شرح بالعامية)
   - Reads LIVE permissions from state.users so EVERY user sees:
     * Exact live permission map (✅ مفتوح لك / ⏱️ مؤقت من الشركاء / 👁️ عرض فقط / 🔒 مقفول)
     * Topics & reports dynamically matched to their role + live temporary permissions!
   - Admin Manager includes: Log Serial Dispatch for production + ALL Warehouse Keeper tasks
     + Pallet Deposit Vault + Admin Expense Custody + Attendance & Payroll.
   - Partners (م. عبد المنعم / م. وهدان) can switch to preview, print PDF, or
     WhatsApp the exact role guide for ANY of the 8 users in the factory.
   - Every topic (20 topics) & every report (18 individual reports) includes:
     * "👁️ ورّيني شكل الشاشة والزرار فين" visual interactive screen mockup
     * "🚀 افتح الشاشة دي الآن" direct live jump button
   ============================================================================ */

let _userGuideViewRoleKey = null; // null = current user's own role
let _userGuideShowAllMockups = false;
let _userGuideSearchQuery = '';
let _userGuideExpandedCards = {};

function getUserGuideRoleKeyForUser(user = currentUser) {
  if (!user) return 'reserve_user';
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return 'partner';
  if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(user)) return 'accounts_manager';
  if (user.roleKey === 'accountant' || user.id === 'u-4') return 'accountant';
  if (typeof isAdminManagerRole === 'function' && isAdminManagerRole(user)) return 'admin_manager';
  if (user.roleKey === 'warehouse_keeper' || user.id === 'u-6') return 'warehouse_keeper';
  if (user.roleKey === 'operations_manager' || user.id === 'u-7') return 'operations_manager';
  return 'reserve_user';
}

function getTargetUserObjForGuideRole(roleKey) {
  const users = Array.isArray(state?.users) ? state.users : [];
  if (roleKey === 'partner') return users.find(u => u && (u.id === 'u-2' || u.id === 'u-1')) || currentUser;
  if (roleKey === 'accounts_manager') return users.find(u => u && (u.id === 'u-3' || u.roleKey === 'accounting_manager' || u.roleKey === 'accounts_manager')) || null;
  if (roleKey === 'accountant') return users.find(u => u && (u.id === 'u-4' || u.roleKey === 'accountant')) || null;
  if (roleKey === 'admin_manager') return users.find(u => u && (u.id === 'u-5' || u.roleKey === 'admin_manager')) || null;
  if (roleKey === 'warehouse_keeper') return users.find(u => u && (u.id === 'u-6' || u.roleKey === 'warehouse_keeper')) || null;
  if (roleKey === 'operations_manager') return users.find(u => u && (u.id === 'u-7' || u.roleKey === 'operations_manager')) || null;
  return users.find(u => u && (u.id === 'u-8' || u.roleKey === 'reserve_user')) || null;
}

const USER_GUIDE_ROLES_META = {
  partner: {
    key: 'partner',
    icon: '👑',
    label: 'الشركاء (م. عبد المنعم / م. وهدان)',
    color: '#d97706',
    summary: 'إنت صاحب الكلمة الأخيرة في السيستم كله: بتعتمد الطلبيات تنفيذياً، بتراقب الخزن الـ 3 والبنك والفيزا والطبالي، وتقدر تعدّل أو تحذف أو تدمج كودين عميل أو تفتح/تقفل صلاحيات مؤقتة لأي موظف.'
  },
  accounts_manager: {
    key: 'accounts_manager',
    icon: '🏦',
    label: 'مدير الحسابات والمالية (u-3)',
    color: '#7c3aed',
    summary: 'دورك الإشراف المالي والمراجعة والتكاليف: مراجعة خزينة الحسابات والتقفيل كل 15 يوم، نقطة التعادل ومرتبات الإدارة، تكلفة رسائل الجذوع وخشب الحريق، البنك والفيزا والتخليص الجمركي، ومتابعة وطباعة كشف خزنة تأمين الطبالي.'
  },
  accountant: {
    key: 'accountant',
    icon: '💵',
    label: 'المحاسب (u-4)',
    color: '#10b981',
    summary: 'شغلك اليومي: الطلبيات والاعتماد المالي، حسابات العملاء والدفعات والشيكات، خزنة الحسابات وتقفيل الـ 15 يوم، التحويلات البنكية وكارت الفيزا وشركات التخليص الجمركي، عروض الأسعار، اطلاع وطباعة خزنة الطبالي + أي صلاحية مؤقتة فاتحها لك الشركاء حالياً!'
  },
  admin_manager: {
    key: 'admin_manager',
    icon: '🛡️',
    label: 'المدير الإداري وشؤون التشغيل (u-5)',
    color: '#0f766e',
    summary: 'أنت ذراع التشغيل والإدارة الكامل: ليك **إدخال وصرف سيريال الجذوع للتشغيل** + **كل مهام أمين المخزن بالكامل** (المخازن الـ 5 ومصفوفة القشرة وأذون السيارات والبالتات والمرتجعات) + **خزنة تأمين الطبالي** (تحصيل/رد/استلام/تعديل) + **عهدة المصروفات الإدارية والهالك** + **شيت الحضور والانصراف والرواتب**.'
  },
  warehouse_keeper: {
    key: 'warehouse_keeper',
    icon: '📦',
    label: 'أمين المخزن (u-6)',
    color: '#0284c7',
    summary: 'شغلك كله على الكميات والخشب والطبالي بدون أسعار: إدارة المخازن الـ 5 (مصفوفة القشرة، الجذوع وسيريالاتها، الخامات، الهالك، قطع الغيار)، استلام الإنتاج، إخراج أذون صرف السيارات (برقم الإذن الداخلي وحساب البالتات)، ومتابعة باقي الطلبيات والمرتجعات.'
  },
  operations_manager: {
    key: 'operations_manager',
    icon: '⚙️',
    label: 'مدير التشغيل والإنتاج (u-7)',
    color: '#ea580c',
    summary: 'شغلك على خطوط الإنتاج والجذوع: متابعة حاويات الجذوع (واللمبة الحمراء عند الانتهاء)، استلام سيريالات الجذوع للتشغيل، تحويل الجذوع لبالتات قشرة جاهزة وتسجيل إنتاج الورديات، ومتابعة الخامات والصيانة.'
  },
  reserve_user: {
    key: 'reserve_user',
    icon: '👁️',
    label: 'حساب الاطلاع الكامل (u-8)',
    color: '#475569',
    summary: 'متابعة وطباعة وإرسال تقارير واتساب، وإصدار واعتماد حسابات أوامر التجهيز حسب الصلاحيات المفتوحة لك من الشركاء بدون تعديل السجلات المالية.'
  }
};

// Base permanent permissions per role (so any EXTRA live permission turned on by Partners is highlighted as ⏱️ مؤقتة/إضافية!)
const ROLE_BASE_STANDARD_PERMS = {
  partner: ['dashboard', 'warehouses', 'warehouseIssueReceive', 'production', 'approvals', 'approveFinancial', 'approveExecutive', 'approveWarehouse', 'salesAccounting', 'clientsSuppliers', 'editFinancialRecords', 'reports', 'settingsUsers'],
  accounts_manager: ['dashboard', 'warehouses', 'approvals', 'salesAccounting', 'reports'],
  accountant: ['dashboard', 'warehouses', 'approvals', 'approveFinancial', 'salesAccounting', 'clientsSuppliers', 'reports'],
  admin_manager: ['dashboard', 'warehouses', 'warehouseIssueReceive', 'production', 'approvals', 'approveWarehouse', 'reports'],
  warehouse_keeper: ['dashboard', 'warehouses', 'warehouseIssueReceive', 'approvals', 'approveWarehouse', 'reports'],
  operations_manager: ['dashboard', 'warehouses', 'production', 'approvals', 'reports'],
  reserve_user: ['dashboard', 'warehouses', 'approvals', 'approveFinancial', 'salesAccounting', 'clientsSuppliers', 'reports']
};

const ALL_PERM_CATALOG_AR = [
  { key: 'dashboard', label: 'لوحة القيادة والمؤشرات' },
  { key: 'warehouses', label: 'عرض المخازن الخمسة (قشرة / جذوع / خامات / هالك / قطع غيار)' },
  { key: 'warehouseIssueReceive', label: 'إضافة وصرف وتعديل المخازن وسيريال الجذوع' },
  { key: 'approveWarehouse', label: 'إصدار أذون صرف وتحميل السيارات والمرتجعات' },
  { key: 'production', label: 'الإنتاج وخطوط القشرة وحاويات الجذوع' },
  { key: 'approvals', label: 'شاشة الاعتمادات ومتابعة الطلبيات' },
  { key: 'approveFinancial', label: 'الاعتماد المالي لأوامر التجهيز والطلبيات' },
  { key: 'approveExecutive', label: 'الاعتماد التنفيذي النهائي للطلبيات (للشركاء فقط)' },
  { key: 'salesAccounting', label: 'الحسابات والمبيعات والأسعار والخزينة' },
  { key: 'clientsSuppliers', label: 'تكويد وإدارة العملاء والموردين' },
  { key: 'editFinancialRecords', label: 'تعديل وحذف السجلات والفواتير المالية (صلاحية حساسة)' },
  { key: 'reports', label: 'التقارير الشاملة والطباعة والواتساب' },
  { key: 'settingsUsers', label: 'الإعدادات والـ 8 مستخدمين والصلاحيات والنسخ الاحتياطي' }
];

function getRoleSpecialModuleBadges(roleKey) {
  const list = [];
  if (roleKey === 'partner') {
    list.push({ icon: '👑', text: 'الاعتماد التنفيذي + دمج كودين عميل + تكويد عميل من خزنة الطبالي + الرصيد الافتتاحي + إدارة الصلاحيات المؤقتة', tone: 'gold' });
    list.push({ icon: '🛡️', text: 'خزنة تأمين الطبالي: صلاحية كاملة (إضافة / رد / استلام / تعديل / حذف / طباعة وواتساب)', tone: 'ok' });
    list.push({ icon: '🏦', text: 'البنك والفيزا (يوم 25) والتخليص الجمركي + عهد الشركاء + تكلفة رسائل الجذوع', tone: 'ok' });
  } else if (roleKey === 'admin_manager') {
    list.push({ icon: '🪵', text: 'إدخال وصرف سيريال الجذوع للتشغيل + كامل مهام أمين المخزن (المخازن الـ 5 وأذون السيارات)', tone: 'ok' });
    list.push({ icon: '🛡️', text: 'خزنة تأمين الطبالي: صلاحية كاملة (تحصيل جديد/قديم + رد تأمين + استلام طبالي + تعديل/حذف + طباعة وواتساب)', tone: 'ok' });
    list.push({ icon: '🧾', text: 'عهدة المصروفات الإدارية والهالك والسكراب + شيت الحضور والانصراف والرواتب', tone: 'ok' });
    list.push({ icon: '🔒', text: 'مقفول عنك: أسعار البيع وفواتير القشرة والبنك والفيزا وعهد الشركاء وتكويد/دمج العملاء', tone: 'locked' });
  } else if (roleKey === 'accountant') {
    list.push({ icon: '💵', text: 'الفواتير والدفعات والشيكات + خزنة الحسابات (تقفيل كل 15 يوم) + عروض الأسعار', tone: 'ok' });
    list.push({ icon: '🏦', text: 'إدخال التحويلات البنكية الأونلاين + كارت الفيزا (خصم يوم 25) + شركات التخليص الجمركي', tone: 'ok' });
    list.push({ icon: '👁️', text: 'خزنة تأمين الطبالي: عرض ومتابعة وطباعة وواتساب فقط (الإدخال والتعديل للشركاء والمدير الإداري)', tone: 'view' });
    list.push({ icon: '🔒', text: 'مقفول عنك: الاعتماد التنفيذي (للشركاء فقط) + صرف السيارات والمخازن + عهد الشركاء + الإعدادات', tone: 'locked' });
  } else if (roleKey === 'accounts_manager') {
    list.push({ icon: '⚖️', text: 'نقطة التعادل ومرتبات الإدارة + تكلفة رسائل الجذوع وخشب الحريق + مراجعة عهد الشركاء', tone: 'ok' });
    list.push({ icon: '🏦', text: 'مراجعة وإدخال البنك والفيزا والتخليص الجمركي + مراجعة وتقفيل خزنة الحسابات كل 15 يوم', tone: 'ok' });
    list.push({ icon: '👁️', text: 'خزنة تأمين الطبالي: عرض ومتابعة وطباعة وواتساب فقط', tone: 'view' });
    list.push({ icon: '🔒', text: 'مقفول عنك: الاعتماد التنفيذي + تشغيل المخازن وصرف السيارات + تعديل إعدادات المستخدمين', tone: 'locked' });
  } else if (roleKey === 'warehouse_keeper') {
    list.push({ icon: '📦', text: 'المخازن الـ 5 بالكامل (مصفوفة القشرة + الجذوع وسيريالاتها + الخامات + الهالك + قطع الغيار)', tone: 'ok' });
    list.push({ icon: '🚚', text: 'أذون صرف وتحميل السيارات (رقم الإذن الداخلي + البالتات) + مرتجعات المبيعات + الجرد', tone: 'ok' });
    list.push({ icon: '🔒', text: 'مقفول عنك: الأسعار والحسابات المالية والخزن والبنك والفيزا وخزنة تأمين الطبالي', tone: 'locked' });
  } else if (roleKey === 'operations_manager') {
    list.push({ icon: '⚙️', text: 'حاويات الجذوع (واللمبة الحمراء) + تقشير القشرة وإنتاج الورديات + الخامات والصيانة', tone: 'ok' });
    list.push({ icon: '🔒', text: 'مقفول عنك: الأسعار والحسابات المالية وصرف السيارات للعملاء وخزنة تأمين الطبالي', tone: 'locked' });
  } else {
    list.push({ icon: '👁️', text: 'الاطلاع والطباعة وإرسال واتساب + إصدار واعتماد حسابات أوامر التجهيز بدون تعديل السجلات المالية', tone: 'view' });
    list.push({ icon: '🔒', text: 'مقفول عنك: الاعتماد التنفيذي + تعديل/حذف السجلات المالية + صرف المخازن + خزنة الطبالي', tone: 'locked' });
  }
  return list;
}

function getEffectivePermsForGuideRole(roleKey) {
  const uObj = getTargetUserObjForGuideRole(roleKey);
  if (uObj && uObj.permissions) return uObj.permissions;
  const fallback = {};
  (ROLE_BASE_STANDARD_PERMS[roleKey] || []).forEach(k => { fallback[k] = true; });
  return fallback;
}

function renderRoleLivePermissionsCardHtml(roleKey) {
  const perms = getEffectivePermsForGuideRole(roleKey);
  const baseSet = new Set(ROLE_BASE_STANDARD_PERMS[roleKey] || []);
  const specialBadges = getRoleSpecialModuleBadges(roleKey);
  const uObj = getTargetUserObjForGuideRole(roleKey);

  const openStandard = [];
  const openTemporary = [];
  const lockedPerms = [];

  for (const item of ALL_PERM_CATALOG_AR) {
    const isOn = Boolean(perms[item.key]);
    if (isOn) {
      if (roleKey !== 'partner' && !baseSet.has(item.key)) {
        openTemporary.push(item.label);
      } else {
        openStandard.push(item.label);
      }
    } else {
      lockedPerms.push(item.label);
    }
  }

  return `
    <div class="card" data-ug-card="1" data-ug-hay="صلاحيات صلاحيتي صلاحية مؤقتة مفتوح مقفول المحاسب المدير الاداري امين المخزن الشركاء ${openStandard.join(' ')} ${openTemporary.join(' ')}" style="margin-bottom:0;border:2px solid #0284c7;background:rgba(2,132,199,0.04);">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
        <div>
          <div style="font-weight:900;font-size:0.96rem;color:#0369a1;">
            🔐 خريطة الصلاحيات الدقيقة الآن (${uObj ? uObj.name : USER_GUIDE_ROLES_META[roleKey]?.label}) — مقروءة مباشرة من إعدادات النظام
          </div>
          <small style="color:var(--text-muted);font-weight:700;">
            لو الشركاء فتحوا أو قفلوا أي صلاحية مؤقتة من «🔧 الأصناف والـ 8 مستخدمين»، الخريطة دي والدليل بيتحدثوا أوتوماتيكياً في نفس اللحظة!
          </small>
        </div>
        ${typeof isFullAdmin === 'function' && isFullAdmin(currentUser) ? `
          <button type="button" class="btn btn-sm btn-outline" style="border-color:#d97706;color:#b45309;font-weight:900;" onclick="setTab('settings')">
            👑🔧 تعديل صلاحيات الموظفين الآن
          </button>
        ` : ''}
      </div>

      ${openTemporary.length > 0 ? `
        <div style="background:rgba(245,158,11,0.14);border:2px solid #d97706;border-radius:10px;padding:9px 12px;margin-bottom:10px;">
          <div style="font-weight:900;font-size:0.86rem;color:#b45309;margin-bottom:5px;">
            ⏱️ صلاحيات إضافية / مؤقتة مفتوحة حالياً لهذا الحساب من الشركاء (${openTemporary.length}):
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${openTemporary.map(lbl => `<span class="badge" style="background:#d97706;color:#fff;font-size:0.75rem;padding:4px 9px;font-weight:900;">⏱️✅ ${lbl}</span>`).join('')}
          </div>
          <small style="display:block;margin-top:5px;color:#92400e;font-weight:800;">
            💡 هذه الصلاحيات مفتوحة مؤقتاً لتسهيل الشغل الحالي — ويستطيع الشركاء إغلاقها أو تعديلها في أي وقت من الإعدادات.
          </small>
        </div>
      ` : ''}

      <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;">
        ${specialBadges.map(b => {
          const st = b.tone === 'gold'
            ? 'background:rgba(217,119,6,0.12);border:1.5px solid #d97706;color:#92400e;'
            : b.tone === 'ok'
              ? 'background:rgba(22,163,74,0.1);border:1px solid #16a34a;color:#15803d;'
              : b.tone === 'view'
                ? 'background:rgba(124,58,237,0.1);border:1px solid #7c3aed;color:#5b21b6;'
                : 'background:rgba(100,116,139,0.1);border:1px solid #94a3b8;color:var(--text-muted);';
          return `<div style="${st}padding:6px 10px;border-radius:8px;font-size:0.79rem;font-weight:800;">${b.icon} ${b.text}</div>`;
        }).join('')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;">
        <div style="background:var(--bg-card);border:1px solid #86efac;border-radius:9px;padding:8px 10px;">
          <div style="font-weight:900;font-size:0.8rem;color:#15803d;margin-bottom:5px;">✅ الصلاحيات الأساسية المفتوحة (${openStandard.length}):</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${openStandard.map(lbl => `<span class="badge badge-success" style="font-size:0.71rem;">✓ ${lbl}</span>`).join('') || '<small>—</small>'}
          </div>
        </div>
        ${lockedPerms.length > 0 ? `
          <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:9px;padding:8px 10px;">
            <div style="font-weight:900;font-size:0.8rem;color:var(--text-muted);margin-bottom:5px;">🔒 الصلاحيات المقفولة عن هذا الحساب (${lockedPerms.length}):</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${lockedPerms.map(lbl => `<span class="badge" style="background:var(--bg-elevated);color:var(--text-muted);border:1px solid var(--border-color);font-size:0.71rem;">🔒 ${lbl}</span>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function _normalizeGuideAr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderGuideScreenMockupHtml(mockup) {
  if (!mockup) return '';
  const sideItems = (mockup.sidebarItems || []).map(item => `
    <div style="padding:5px 7px;border-radius:6px;font-size:0.68rem;font-weight:${item.active ? '900' : '600'};background:${item.active ? '#f59e0b' : 'rgba(255,255,255,0.06)'};color:${item.active ? '#0f172a' : '#cbd5e1'};display:flex;align-items:center;justify-content:space-between;gap:4px;${item.active ? 'box-shadow:0 0 0 2px #fde047;' : ''}">
      <span>${item.label}</span>
      ${item.active ? '<span style="font-size:0.62rem;background:#0f172a;color:#fde047;padding:1px 5px;border-radius:4px;white-space:nowrap;">1️⃣ هنا</span>' : ''}
    </div>
  `).join('');

  const headerBtns = (mockup.headerButtons || []).map(b => `
    <span style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:7px;font-size:0.7rem;font-weight:900;${b.target ? 'background:#16a34a;color:#fff;box-shadow:0 0 0 3px rgba(34,197,94,0.38);border:1.5px solid #fef08a;' : 'background:var(--bg-elevated);color:var(--text-muted);border:1px solid var(--border-color);'}">
      ${b.label}
      ${b.target ? '<span style="background:#fef08a;color:#0f172a;padding:0 5px;border-radius:4px;font-size:0.63rem;">👈 دوس هنا</span>' : ''}
    </span>
  `).join('');

  const subTabs = (mockup.subTabs || []).length ? `
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:7px;padding-bottom:6px;border-bottom:1px dashed var(--border-color);">
      ${mockup.subTabs.map(t => `
        <span style="padding:3px 8px;border-radius:6px;font-size:0.68rem;font-weight:${t.target ? '900' : '700'};${t.target ? 'background:#7c3aed;color:#fff;box-shadow:0 0 0 2px rgba(124,58,237,0.35);' : 'background:var(--bg-elevated);color:var(--text-muted);border:1px solid var(--border-color);'}">
          ${t.label}${t.target ? ' 👈' : ''}
        </span>
      `).join('')}
    </div>
  ` : '';

  const fields = (mockup.fields || []).length ? `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-top:6px;">
      ${mockup.fields.map(f => `
        <div style="background:var(--bg-card);border:1.5px ${f.highlight ? 'solid #d97706' : 'dashed var(--border-color)'};border-radius:7px;padding:5px 7px;">
          <div style="font-size:0.64rem;color:${f.highlight ? '#b45309' : 'var(--text-muted)'};font-weight:800;">${f.label}</div>
          <div style="font-size:0.72rem;font-weight:900;color:var(--text-main);margin-top:2px;">${f.sample}</div>
        </div>
      `).join('')}
    </div>
  ` : '';

  return `
    <div style="margin-top:10px;border:2px solid #0284c7;border-radius:12px;overflow:hidden;background:var(--bg-elevated);">
      <div style="background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;padding:6px 10px;font-size:0.74rem;font-weight:900;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
        <span>🖥️ شكل الشاشة في البرنامج: ${mockup.screenTitle}</span>
        <span style="background:rgba(250,204,21,0.2);color:#fde047;padding:2px 8px;border-radius:999px;font-size:0.68rem;">${mockup.pathText}</span>
      </div>
      <div style="display:grid;grid-template-columns:155px 1fr;gap:0;">
        <div style="background:#0f172a;padding:8px;display:flex;flex-direction:column;gap:4px;border-left:1px solid #334155;">
          <div style="font-size:0.62rem;color:#94a3b8;font-weight:800;margin-bottom:2px;">القائمة الجانبية:</div>
          ${sideItems}
        </div>
        <div style="padding:10px;background:var(--bg-card);">
          <div style="font-size:0.72rem;font-weight:900;color:var(--text-main);margin-bottom:6px;">${mockup.cardTitle || mockup.screenTitle}</div>
          ${subTabs}
          ${headerBtns ? `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:6px;">${headerBtns}</div>` : ''}
          ${fields}
          ${mockup.tip ? `<div style="margin-top:7px;font-size:0.7rem;color:#0f766e;font-weight:800;background:rgba(15,118,110,0.08);padding:5px 8px;border-radius:6px;">💡 ${mockup.tip}</div>` : ''}
        </div>
      </div>
    </div>
  `;
}

function getAllUserGuideTopics() {
  return [
    {
      id: 'quick_home_ai_undo',
      category: 'البداية السريعة وأدوات الذكاء',
      icon: '⚡🤖',
      color: '#f59e0b',
      roles: ['partner', 'accounts_manager', 'accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user'],
      title: 'شاشة الوصول السريع + المساعد الذكي بالصوت + البحث الشامل + التراجع السريع (Undo)',
      shortDesc: 'أسرع طرق توصل بيها لأي حاجة في المصنع في ثانية واحدة سواء من الموبايل أو الكمبيوتر.',
      steps: [
        '⚡ الوصول السريع المبسّط: لو ظاهرك زرار «⚡ وصول سريع» فوق، بيجمعلك أهم 6 أزرار في شغلك اليومي في مربعات كبيرة ومريحة خصوصاً على الموبايل.',
        '🤖 المساعد الذكي (بالصوت أو الكتابة): هتلاقي الزرار العائم «🤖 المساعد الذكي 🎤» أسفل الشاشة — اضغط المايك واسأله بالعامية مثلاً: «مصنع الفنيه عليه كام طبلية؟» أو «رصيد قشرة 0.6 كام؟» ويرد عليك فوراً بالأرقام الحية!',
        '🔍 البحث الشامل: من فوق اضغط زر البحث واكتب أي اسم عميل أو رقم طلبية أو رقم إذن أو سيريال جذع يطلعلك كل تفاصيله.',
        '↩️ التراجع السريع (Undo): لو غلطت في أي إدخال أو حذف، هتلاقي شريط «↩️ تراجع عن آخر خطوة» فوق يرجّعلك البيانات فوراً.'
      ],
      example: 'مثال: عايز تعرف رصيد عميل أو عدد طبالي بسرعة وإنت واقف في المصنع → دوس على المايك في «🤖 المساعد الذكي» وقول اسمه بس!',
      jumpLabel: '🚀 افتح المساعد الذكي الآن',
      jumpJs: `if(typeof openSmartAiAssistantModal==='function') openSmartAiAssistantModal()`,
      mockup: {
        screenTitle: 'الشريط العلوي والمساعد الذكي العائم',
        pathText: 'أعلى الشاشة (🔍 / 🎨 / ↩️) + أسفل الشاشة (🤖🎤)',
        cardTitle: 'أدوات السرعة اليومية',
        sidebarItems: [
          { label: '⚡ الوصول السريع', active: true },
          { label: '📊 لوحة القيادة' },
          { label: '📖 دليل الاستخدام' }
        ],
        headerButtons: [
          { label: '🔍 بحث شامل', target: true },
          { label: '↩️ تراجع (Undo)', target: true },
          { label: '🤖 المساعد الذكي 🎤', target: true }
        ],
        tip: 'لو لاحظت إن فيه تحديث جديد نزل للبرنامج، اضغط Ctrl + F5 مرة واحدة على الكمبيوتر لتحديث الكاش فوراً.'
      }
    },
    {
      id: 'orders_and_exec',
      category: 'الطلبيات والاعتماد التنفيذي',
      icon: '📋',
      color: '#2563eb',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      title: 'دورة الطلبية الكاملة: إنشاء الطلبية ← الاعتماد المالي ← الاعتماد التنفيذي (الشركاء فقط)',
      shortDesc: 'من أول ما العميل يطلب قشرة لحد ما الطلبية تتوافق وتنزل لأمين المخزن والمدير الإداري للتحميل.',
      steps: [
        'ادخل على «💰 الحسابات والمبيعات والعملاء» ← اضغط زر «📋 إنشاء أمر تجهيز طلبية لعميل».',
        'اختار العميل (أو كوّد عميل جديد)، وحدد التخانة والمقاس والدرجة والكمية وسعر الفرخ، واضغط حفظ.',
        'المحاسب (أو الاطلاع الكامل بصلاحية الاعتماد المالي) يراجع المديونية والأسعار ويعمل «✅ اعتماد مالي».',
        'الطلبية تفضل مخفية عن أمين المخزن والمدير الإداري لحد ما واحد من الشركاء فقط (م. عبد المنعم أو م. وهدان) يدخل على «✅ الاعتمادات» (أو التنبيه الأحمر المتوهج فوق) ويضغط «👑✅ اعتماد تنفيذي».',
        'أول ما الشريك يعتمدها تنفيذياً، تنزل فوراً لأمين المخزن والمدير الإداري عشان يحمّلوا العربية!'
      ],
      example: 'مثال: المحاسب عمل طلبية لـ «مصنع الفنيه» بـ 1,500 قطعة قشرة 0.6 مم. أمين المخزن والمدير الإداري مش هيشوفوها غير بعد ما م. وهدان أو م. عبد المنعم يضغط «اعتماد تنفيذي».',
      jumpLabel: '🚀 افتح شاشة الاعتمادات الآن',
      jumpJs: `setTab('approvals')`,
      mockup: {
        screenTitle: 'الاعتمادات وتجهيز الطلبيات',
        pathText: 'القائمة الجانبية ← الحسابات أو ✅ الاعتمادات',
        cardTitle: 'مراحل اعتماد الطلبية',
        sidebarItems: [
          { label: '📊 لوحة القيادة' },
          { label: '✅ الاعتمادات', active: true },
          { label: '💰 الحسابات والعملاء' }
        ],
        headerButtons: [
          { label: '📋 إنشاء أمر تجهيز طلبية', target: true },
          { label: '✅ اعتماد مالي (المحاسب)' },
          { label: '👑✅ اعتماد تنفيذي (الشركاء فقط)', target: true }
        ],
        tip: 'ممنوع خروج أي عربية من المصنع قبل الاعتماد التنفيذي من الشركاء.'
      }
    },
    {
      id: 'car_dispatch_pallets',
      category: 'تحميل السيارات والبالتات',
      icon: '🚚',
      color: '#0284c7',
      roles: ['partner', 'admin_manager', 'warehouse_keeper'],
      title: 'إذن صرف وتحميل السيارة + رقم الإذن الداخلي الإجباري + حساب البالتات التلقائي + باقي الطلبيات',
      shortDesc: 'مهمة أساسية لأمين المخزن والمدير الإداري: حساب البالتات تلقائياً لكل تخانة وتحديث حساب العميل لحظياً.',
      steps: [
        'ادخل على «✅ الاعتمادات» أو «📦 المخازن» ← اضغط «🚚 إصدار إذن صرف وتحميل سيارة» قدام الطلبية المعتمدة.',
        'اكتب «رقم الإذن الداخلي» (خانة إجبارية — والشركاء بس يقدروا يعدّلوها أو يلغوا إجباريتها من إعدادات النظام)، واكتب رقم السيارة واسم السائق.',
        'البرنامج بيحسب عدد البالتات الافتراضي لكل سطر تخانة لوحده بالقاعدة دي: التخانة الأقل من 1 مم ← كل 600 قطعة = 2 باليتة (ولو أقل من 600 = 2 باليتة) | باقي التخانات 1 مم فأكبر ← كل 500 قطعة = 2 باليتة (ولو أقل من 500 = 2 باليتة) — وتقدر تعدّل الرقم بإيدك لو احتجت.',
        'لو العميل رجّع طبالي قديمة مع نفس العربية (مثلاً رجّع 10 واستلم 4 جديدة): اكتب الرقمين في «بالتات مسلمة للعميل» و«بالتات مستلمة من العميل» ← البرنامج هيعدّل رصيد العميل فوراً (18 + 4 − 10 = 12 طبلية = 6,000 ج.م)!',
        'لو العربية مش هتشيل الطلبية كلها مرة واحدة: اكتب الكمية اللي اتمحّلت بس في النقلة دي، والباقي هيفضل متسجل أوتوماتيكياً كـ «🚚⏳ باقي طلبية قديمة/جارية» للعميل يتحمّل في نقلة تانية.'
      ],
      example: 'مثال: طلبية فيها 1,100 قطعة تخانة 0.6 مم (< 1مم) → يحسب تلقائياً 4 باليتات (600=2 + 500=2)، و 400 قطعة تخانة 1.5 مم → يحسب 2 باليتة = إجمالي 6 باليتات.',
      jumpLabel: '🚀 افتح الطلبيات الجاهزة للتحميل',
      jumpJs: `setTab('approvals')`,
      mockup: {
        screenTitle: 'إذن صرف وتحميل السيارة',
        pathText: 'القائمة الجانبية ← ✅ الاعتمادات ← 🚚 إصدار إذن صرف وتحميل سيارة',
        cardTitle: 'نموذج إذن صرف وتحميل سيارة',
        sidebarItems: [
          { label: '📦 المخازن والرصيد' },
          { label: '✅ الاعتمادات', active: true },
          { label: '🧾 عهدة المدير الإداري' }
        ],
        headerButtons: [
          { label: '🚚 إصدار إذن صرف وتحميل سيارة', target: true },
          { label: '🖨️ طباعة الإذن PDF' }
        ],
        fields: [
          { label: '📄 رقم الإذن الداخلي *', sample: 'مثال: 4521 (إجباري)', highlight: true },
          { label: '🪵 بالتات مسلمة (لكل تخانة)', sample: 'تتحسب تلقائياً وقابلة للتعديل', highlight: true },
          { label: '🪵↩️ بالتات مرتجعة من العميل', sample: 'تتخصم من حساب العميل فوراً', highlight: true },
          { label: '🚛 رقم السيارة واسم السائق', sample: '5986 — اسم السائق' }
        ],
        tip: 'بمجرد الحفظ، بيتخصم الشغل من مخزن القشرة ويتسجل على حساب العميل وتنزل البالتات في خزنة الطبالي فوراً.'
      }
    },
    {
      id: 'log_serials_containers',
      category: 'الجذوع والحاويات والتشغيل',
      icon: '🪵🚢🔴',
      color: '#dc2626',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager'],
      alsoIfPerm: 'production',
      title: 'حاويات الجذوع + استيراد بيان PDF + إدخال وصرف سيريال الجذوع للتشغيل + اللمبة الحمراء 🔴 والتصافي',
      shortDesc: 'من أهم مهام المدير الإداري وأمين المخزن ومدير التشغيل: إدخال سيريال الجذوع الخارجة للماكينات ومتابعة كل حاوية.',
      steps: [
        'ادخل على «📦 المخازن والرصيد» ← اختار تبويب «🪵 حاويات وسيريالات الجذوع» (أو من «⚙️ الإنتاج»).',
        'لإدخال حاوية جديدة: اضغط «📥 استيراد بيان/PDF حاوية جذوع» ← البرنامج يقرأ أرقام السيريالات والأطوال والأقطار والمكعب (م³) تلقائياً ويضيفها لمخزن الجذوع.',
        'لإدخال وصرف سيريال جذوع للتشغيل (مهمة أساسية للمدير الإداري وأمين المخزن): اضغط زر «⚡ صرف سيريال جذع للتشغيل» ← اختار الحاوية النشطة واكتب أو اختار أرقام السيريالات اللي دخلت الغلاية/الماكينة واضغط حفظ ← يتخصموا من رصيد الجذوع ويدخلوا خط التشغيل فوراً!',
        'لمتابعة انتهاء الحاوية: أول ما آخر جذع في الحاوية يتصرف للتشغيل، بتنور قدام الحاوية «🔴 لمبة حمراء» عشان الإدارة تقفل حساب الحاوية وتعرف «📊 نسبة التصافي وكثافة الجذوع» (كل م³ جذع طلّع كام متر مربع قشرة).'
      ],
      example: 'مثال: المدير الإداري صرف اليوم 14 سيريال جذع من حاوية #MSKU للتشغيل → يختارهم من «⚡ صرف سيريال جذع للتشغيل» في 10 ثواني، وبيبان فوراً كام جذع فاضل في الحاوية!',
      jumpLabel: '🚀 افتح شباك صرف سيريال جذع للتشغيل الآن',
      jumpJs: `if(typeof openQuickLogSerialDispatchModal==='function'){openQuickLogSerialDispatchModal();}else{setTab('warehouses');}`,
      mockup: {
        screenTitle: 'مخزن حاويات الجذوع وصرف السيريالات للتشغيل',
        pathText: 'القائمة الجانبية ← 📦 المخازن ← تبويب 🪵 حاويات الجذوع',
        cardTitle: 'صرف سيريال الجذوع ومتابعة الحاويات',
        sidebarItems: [
          { label: '📦 المخازن والرصيد', active: true },
          { label: '⚙️ الإنتاج والتشغيل' },
          { label: '🧾 عهدة المدير الإداري' }
        ],
        subTabs: [
          { label: '📐 القشرة الجاهزة' },
          { label: '🪵 حاويات وسيريالات الجذوع', target: true },
          { label: '🧪 الخامات' }
        ],
        headerButtons: [
          { label: '⚡ صرف سيريال جذع للتشغيل', target: true },
          { label: '📥 استيراد PDF حاوية' },
          { label: '📊 نسبة التصافي 🔴' }
        ],
        fields: [
          { label: '🚢 الحاوية / الرسالة النشطة', sample: 'اختار الحاوية الجارية', highlight: true },
          { label: '🔢 سيريالات الجذوع المصروفة', sample: 'مثال: 101، 102، 105...', highlight: true }
        ],
        tip: 'مهمة صرف سيريال الجذوع للتشغيل مفتوحة للمدير الإداري وأمين المخزن ومدير التشغيل والشركاء.'
      }
    },
    {
      id: 'veneer_matrix_warehouse',
      category: 'المخازن الـ 5',
      icon: '📐',
      color: '#0369a1',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'accountant', 'accounts_manager', 'reserve_user'],
      title: 'مخزن القشرة الجاهزة (جدول المصفوفة الذكي: التخانة × الطول × الدرجة) + المقاسات المخصصة',
      shortDesc: 'أسهل جدول جرد للمخزن: تشوف كل التخانة والمقاس والدرجة في نظرة واحدة، وتعدل أي خلية بضغطة.',
      steps: [
        'ادخل على «📦 المخازن والرصيد» ← التبويب الأول «📐 مخزن القشرة الجاهزة (المصفوفة)».',
        'هتلاقي جدول منظم: الصفوف فيها الأطوال والمقاسات، والأعمدة فيها الدرجات (A / B / C)، ومتقسمة حسب التخانة (0.6 مم، 0.8 مم، 1.2 مم...).',
        'لأمين المخزن والمدير الإداري والشركاء: اضغط على أي رقم جوه المصفوفة ← يفتحلك شباك تعديل/إضافة/سحب فوري لتلك الخانة مع تسجيل السبب في سجل الحركات!',
        'لو جالك مقاس جديد أو تخانة جديدة مش موجودة: اضغط «➕ إضافة تخانة جديدة» أو «📏 مقاسات مخصصة» فوق الجدول.',
        'تقدر تطبع المصفوفة كلها أو تخانة واحدة PDF أو تبعتها واتساب صورة من زر «🖨️ طباعة مصفوفة القشرة».'
      ],
      example: 'مثال: عايز تعرف فاضل كام قطعة قشرة زان 0.6 مم طول 240 درجة A → بتبص في تقاطع صف 240 مع عمود A تلاقي الرقم بالقطعة والمتر المربع فوراً.',
      jumpLabel: '🚀 افتح مصفوفة مخزن القشرة الآن',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'مخزن القشرة الجاهزة — جدول المصفوفة الذكي',
        pathText: 'القائمة الجانبية ← 📦 المخازن والرصيد ← 📐 القشرة الجاهزة',
        cardTitle: 'مصفوفة التخانات والمقاسات والدرجات',
        sidebarItems: [
          { label: '📊 لوحة القيادة' },
          { label: '📦 المخازن والرصيد', active: true }
        ],
        subTabs: [
          { label: '📐 القشرة الجاهزة (المصفوفة)', target: true },
          { label: '🪵 الجذوع' },
          { label: '🧪 الخامات' },
          { label: '♻️ الهالك' },
          { label: '🔧 قطع الغيار' }
        ],
        headerButtons: [
          { label: '➕ إضافة بالتة / رصيد', target: true },
          { label: '📏 تخانة / مقاس جديد' },
          { label: '🖨️ طباعة المصفوفة PDF', target: true }
        ],
        tip: 'أسفل جدول المصفوفة هتلاقي صف «📊 الإجمالي» بيجمع عدد القطع والأمتار المربعة والمكعبة تلقائياً.'
      }
    },
    {
      id: 'sub_warehouses_3',
      category: 'المخازن الـ 5',
      icon: '🧪♻️🔧',
      color: '#0d9488',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager'],
      title: 'باقي المخازن الـ 3: الخامات والمستهلكات + الهالك والسكراب + قطع الغيار والصيانة',
      shortDesc: 'إزاي تسجل وتصرف أي خامات أو سكراب/هالك أو قطع غيار وتتابع تنبيهات النواقص.',
      steps: [
        'ادخل على «📦 المخازن والرصيد» وهتلاقي فوق 3 تبويبات واضحة: «🧪 الخامات والمستهلكات»، «♻️ الهالك والسكراب»، «🔧 قطع الغيار».',
        'في «🧪 الخامات»: سجل إضافة أي خامة (شريط تجميع، غراء، خيط، سولار، زيوت...) أو صرفها للتشغيل — والبرنامج ينبّهك لو صنف نزل تحت الحد الأدنى.',
        'في «♻️ الهالك والسكراب»: سجل كميات خشب الحريق أو نشارة أو فضلات القشرة، ولما يتباع سكراب بتتسجل الفلوس أوتوماتيكياً في عهدة المدير الإداري.',
        'في «🔧 قطع الغيار»: سجل سكاكين المقشرة والسيور والرولمان بلي واصرفهم لأعمال الصيانة عشان تعرف كل ماكينة استهلكت إيه.'
      ],
      example: 'مثال: صرفت سكين مقشرة جديدة من مخزن قطع الغيار → تفتح تبويب «🔧 قطع الغيار» وتضغط «صرف» فيتخصم من الرصيد ويتسجل بالتاريخ واسم المستلم.',
      jumpLabel: '🚀 افتح المخازن الفرعية الآن',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'مخازن الخامات والهالك وقطع الغيار',
        pathText: 'القائمة الجانبية ← 📦 المخازن ← تبويبات الخامات / الهالك / قطع الغيار',
        cardTitle: 'إضافة وصرف المخازن الفرعية',
        sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }],
        subTabs: [
          { label: '🧪 الخامات والمستهلكات', target: true },
          { label: '♻️ الهالك والسكراب', target: true },
          { label: '🔧 قطع الغيار والصيانة', target: true }
        ],
        headerButtons: [
          { label: '➕ إضافة صنف / توريد', target: true },
          { label: '📤 صرف للتشغيل / بيع هالك', target: true }
        ]
      }
    },
    {
      id: 'sales_returns_movements',
      category: 'المخازن والمرتجعات',
      icon: '↩️',
      color: '#be123c',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'accountant', 'accounts_manager'],
      title: 'مرتجعات المبيعات + سجل حركات المخزن اليومية',
      shortDesc: 'لو عميل رجّع شغل قشرة للمصنع، إزاي تدخّله المخزن تاني وتخصم قيمته من حساب العميل صح.',
      steps: [
        'ادخل على «📦 المخازن والرصيد» ← تبويب «↩️ مرتجعات المبيعات».',
        'اضغط «➕ تسجيل مرتجع عميل»، اختار العميل والطلبية والقطع المرتجعة وسبب المرتجع.',
        'أول ما يتم اعتماد المرتجع، القطع ترجع تلقائياً لرصيد مخزن القشرة، وقيمتها تتخصم تلقائياً من مديونية العميل!',
        'في تبويب «📋 سجل حركات المخزن»: تقدر تراجع كل حركة إضافة أو صرف أو تحميل سيارة حصلت بالتاريخ والساعة واسم الموظف.'
      ],
      example: 'مثال: عميل رجّع 100 قطعة من طلبية سابقة → تتسجل مرتجع مبيعات ← ترجع الـ 100 قطعة لمصفوفة المخزن ويتعمل إشعار خصم للعميل في حسابه.',
      jumpLabel: '🚀 افتح شاشة المخازن والمرتجعات',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'مرتجعات المبيعات وسجل الحركات',
        pathText: 'القائمة الجانبية ← 📦 المخازن ← ↩️ المرتجعات / 📋 الحركات',
        sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }],
        subTabs: [
          { label: '↩️ مرتجعات المبيعات', target: true },
          { label: '📋 سجل حركات المخزن', target: true }
        ],
        headerButtons: [{ label: '➕ تسجيل مرتجع عميل', target: true }]
      }
    },
    {
      id: 'production_ai_shifts',
      category: 'الإنتاج والتشغيل',
      icon: '⚙️🤖',
      color: '#ea580c',
      roles: ['partner', 'operations_manager', 'admin_manager', 'warehouse_keeper'],
      alsoIfPerm: 'production',
      title: 'الإنتاج الذكي: تحويل سيريال الجذوع إلى بالتات قشرة جاهزة + تسجيل إنتاج الورديات',
      shortDesc: 'إزاي تسجل إنتاج اليوم وتربطه بسيريال الجذوع اللي اتقشّرت عشان تعرف إنتاجية وتصافي كل جذع.',
      steps: [
        'ادخل من القائمة الجانبية على «⚙️ الإنتاج وخطوط القشرة».',
        'اضغط «🤖➕ تسجيل إنتاج ذكي من سيريال جذع» ← اختار أرقام السيريالات اللي اتقشرت النهارده، واكتب البالتات اللي طلعت (التخانة، الطول، الدرجة، عدد القطع).',
        'بمجرد الحفظ: البالتات بتتضاف تلقائياً في مصفوفة مخزن القشرة الجاهزة، والنظام يحسبلك فوراً نسبة التصافي وإنتاجية الوردية!',
        'لو الشركاء فاتحين صلاحية «الإنتاج» مؤقتاً للمحاسب، المحاسب يقدر يتابع تقارير الإنتاج اليومي والكميات من نفس الشاشة.'
      ],
      example: 'مثال: الوردية قشّرت 6 جذوع وطلّعت 1,400 قطعة قشرة 0.6 مم → بالتسجيل الذكي تزيد الـ 1,400 قطعة في المخزن وتتحسب نسبة تصافي الجذوع أوتوماتيكياً.',
      jumpLabel: '🚀 افتح شاشة الإنتاج الآن',
      jumpJs: `setTab('production')`,
      mockup: {
        screenTitle: 'الإنتاج وخطوط تقشير القشرة',
        pathText: 'القائمة الجانبية ← ⚙️ الإنتاج وخطوط القشرة',
        sidebarItems: [{ label: '⚙️ الإنتاج وخطوط القشرة', active: true }],
        headerButtons: [
          { label: '🤖➕ إنتاج ذكي من جذوع', target: true },
          { label: '➕ تسجيل إنتاج وردية', target: true },
          { label: '📊 سجل الإنتاج اليومي' }
        ],
        tip: 'مدير التشغيل وأمين المخزن والمدير الإداري بيتعاملوا بالكميات والأمتار والقطع فقط بدون أسعار بيع.'
      }
    },
    {
      id: 'pallet_deposit_vault',
      category: 'خزنة تأمين الطبالي',
      icon: '🛡️',
      color: '#7c3aed',
      roles: ['partner', 'admin_manager', 'accountant', 'accounts_manager'],
      title: 'خزنة تأمين الطبالي المستقلة (طرف المدير الإداري) — تحصيل، رد، استلام طبالي، تعديل وفلاتر',
      shortDesc: 'خزنة منفصلة 100% عن خزنة الحسابات وعن العهدة الإدارية عشان تعرف فيها كام ولمين بالضبط.',
      steps: [
        'افتحها من «🧾 عهدة المدير الإداري والحضور» ← تبويب «🛡️ خزنة تأمين الطبالي» (أو من شاشة الحسابات ← «🛡️ فتح خزنة تأمين الطبالي»).',
        'فوق النموذج فيه 4 أزرار سريعة بضغطة واحدة: (📥 تحصيل تأمين جديد) — (⏮️ إضافة تأمين قديم) — (📤 رد تأمين جزئي/كلي) — (🪵↩️ رد/استلام طبالي من العميل بدون فلوس).',
        'ابحث باسم العميل أو المصنع (البحث السريع يفهم ة/ه و أ/ا والأسماء البديلة)، وأول ما تختار العميل البرنامج يملى لك عدد الطبالي والمبلغ أوتوماتيكياً!',
        'استخدم الفلاتر فوق الجدول: «💰 في الخزنة الآن — لمين؟» (عشان تعرف الفلوس اللي في الدرج بتاعت مين بالضبط)، «⚠️ طبالي بدون تأمين» (زي مصنع الفنيه)، «✅ تم رد تأمينهم»، أو «📋 الكل» — وتحت الجدول صف الإجمالي بيتحدث لحظياً!',
        'الصلاحيات الدقيقة: الشركاء والمدير الإداري (إضافة/رد/استلام/تعديل حساب/حذف) — المحاسب ومدير الحسابات (عرض ومتابعة وطباعة وواتساب فقط).'
      ],
      example: 'مثال: مصنع الفنيه عليه 12 طبلية بدون تأمين وبعت 5 طبالي → تضغط قدامه «🪵 رد/استلام طبالي» وتكتب 5 → حسابه ينزل لحظياً لـ 7 طبالي (3,500 ج.م).',
      jumpLabel: '🚀 افتح خزنة تأمين الطبالي الآن',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault')`,
      mockup: {
        screenTitle: 'عهدة وخزنة تأمين الطبالي (طرف المدير الإداري)',
        pathText: 'القائمة الجانبية ← 🧾 عهدة المدير الإداري ← 🛡️ خزنة تأمين الطبالي',
        sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }],
        subTabs: [
          { label: '🧾 العهدة الإدارية' },
          { label: '🕒 الحضور والرواتب' },
          { label: '🛡️ خزنة تأمين الطبالي', target: true }
        ],
        headerButtons: [
          { label: '📥 تحصيل تأمين', target: true },
          { label: '🪵↩️ رد طبالي بدون فلوس', target: true },
          { label: '💰 في الخزنة الآن — لمين؟', target: true },
          { label: '✏️ تعديل الحساب' }
        ],
        fields: [
          { label: '🔍 بحث سريع بالعميل/المصنع', sample: 'يفهم ة/ه والأسماء البديلة', highlight: true },
          { label: '🪵 عدد الطبالي والمبلغ', sample: 'تعبئة تلقائية (4 × 500 = 2,000)', highlight: true }
        ],
        tip: 'عند تسجيل تأمين قديم بدون إذن سيارة سابق، علّم على خانة «🪵 إضافة الطبالي لرصيد العميل» عشان يتظبط الرصيد العيني مع المبلغ.'
      }
    },
    {
      id: 'merge_clients_quick_add',
      category: 'خزنة تأمين الطبالي والعملاء',
      icon: '👑🔗',
      color: '#0f766e',
      roles: ['partner'],
      title: 'تكويد عميل جديد بسرعة + دمج كودين عميل في كود واحد موحّد (للشركاء فقط)',
      shortDesc: 'لو عميل متكوّد باسمه الشخصي في خزنة الطبالي وبعدين اتكوّد باسم مصنعه — وحّدهم في كود واحد!',
      steps: [
        'لتكويد عميل قديم في خطوة واحدة من خزنة الطبالي: اضغط «👑➕ تكويد عميل / مصنع جديد»، اكتب اسمه وعدد الطبالي وسعر الطبلية، وخلّي علامة الصح على «🛡️ سجل تأمين هذه الطبالي فوراً» (أو شيلها لو مديونية بدون تأمين).',
        'لدمج كودين عميل في كود واحد: اضغط زر «👑🔗 دمج كودين عميل في كود واحد» (موجود في خزنة الطبالي وفي شاشة حسابات العملاء).',
        'اختار في الخانة الحمراء (🔴 الكود المكرر اللي هيتنقل ويتحذف)، وفي الخانة الخضراء (🟢 الكود الأساسي بتاع الشركة اللي هيفضل).',
        'راجع المعاينة الكاملة واضغط «تأكيد الدمج» ← هينقل كل الطلبيات والفواتير والشيكات وتأمين الطبالي والطبالي في كود واحد، ويحفظ اسم الشخص كـ «👤 اسم بديل» يظهر في البحث دايماً!'
      ],
      example: 'مثال: كود CL-140 «أ. محمد علي» له 2,000 ج.م تأمين، وكود CL-118 «مصنع النور» له شغل → بالدمج يبقوا كود واحد CL-118 ولو بحثت بـ «محمد علي» أو «النور» يطلعلك فوراً.',
      jumpLabel: '🚀 افتح أداة دمج كودين عميل الآن',
      jumpJs: `openMergeClientsModal()`,
      mockup: {
        screenTitle: 'دمج كودين عميل في كود واحد (الشركاء فقط)',
        pathText: 'خزنة الطبالي أو الحسابات ← 👑🔗 دمج كودين عميل',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '👑➕ تكويد عميل جديد', target: true },
          { label: '👑🔗 دمج كودين عميل في كود واحد', target: true }
        ],
        fields: [
          { label: '🔴 1) الكود المكرر (يتحذف)', sample: '[CL-140] أ. محمد علي', highlight: true },
          { label: '🟢 2) الكود الأساسي (يفضل)', sample: '[CL-118] مصنع النور', highlight: true }
        ]
      }
    },
    {
      id: 'clients_debt_checks',
      category: 'الحسابات والعملاء',
      icon: '🤝',
      color: '#16a34a',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      title: 'حسابات العملاء، المديونية النهائية، الدفعات النقدية، والشيكات تحت التحصيل',
      shortDesc: 'شاشة المديونية النهائية للعميل (قشرة + طبالي بدون تأمين) وتحويل الشيكات إلى مدفوعات عند صرفها.',
      steps: [
        'ادخل على «💰 الحسابات والمبيعات والعملاء» من القائمة الجانبية.',
        'في الجدول يظهر لكل عميل عمود «المديونية النهائية» (صافي القشرة + قيمة الطبالي غير المغطاة بتأمين) وعمود «🪵 البالتات طرف العميل» — وتحت الجدول صف «📊 الإجمالي» بيتحدث لحظياً مع البحث!',
        'اضغط «📂 كشف الحساب» لمراجعة تاريخ العميل بالكامل (طلبيات، فواتير، دفعات، شيكات، طبالي).',
        'لتسجيل دفعة من العميل: اضغط «⚡ إجراءات العميل» ← «💵 تسجيل تحصيل دفعة مالية».',
        'للشيكات تحت التحصيل: سجل الشيك من «➕ تسجيل شيك جديد تحت التحصيل» — ويوم ما يتصرف من البنك اضغط قدامه «✅ تم التحصيل» ← يتخصم فوراً من مديونية العميل ويدخل حساب البنك!'
      ],
      example: 'مثال: عميل عليه 50,000 قشرة و 6,000 طبالي بدون تأمين → المديونية النهائية تظهر 56,000 ج.م (ومكتوب تحتها: قشرة 50,000 + طبالي 6,000). أما التأمين النقدي فمكانه خزنة الطبالي فقط.',
      jumpLabel: '🚀 افتح شاشة حسابات العملاء',
      jumpJs: `setTab('accounting')`,
      mockup: {
        screenTitle: 'حسابات ومبيعات العملاء والشيكات',
        pathText: 'القائمة الجانبية ← 💰 الحسابات والمبيعات والعملاء',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '📂 كشف الحساب', target: true },
          { label: '⚡ إجراءات العميل ▾', target: true },
          { label: '➕ تسجيل شيك تحت التحصيل' }
        ],
        fields: [
          { label: '💰 المديونية النهائية', sample: 'قشرة + طبالي بدون تأمين', highlight: true },
          { label: '📊 صف الإجمالي', sample: 'تلقائي تحت كل جدول في النظام!' }
        ]
      }
    },
    {
      id: 'aging_prices_opening',
      category: 'الحسابات والعملاء',
      icon: '⏳💰',
      color: '#dc2626',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'أعمار الديون وجدول التحصيل الذكي + تعديل أسعار القطع + الرصيد الافتتاحي',
      shortDesc: 'اعرف مين متأخر في السداد أكتر من 21 يوم، وعدّل أسعار القطع أو الرصيد الافتتاحي بسهولة.',
      steps: [
        'ادخل على «💰 الحسابات والمبيعات والعملاء» واضغط الزرار الأحمر «⏳ أعمار الديون وجدول التحصيل الذكي ▾».',
        'النظام يرتبلك العملاء حسب أقدمية المديونية وعدد الأيام من آخر دفعة عشان تركز في التحصيل على المتأخرين.',
        'لتعديل أسعار القطع أو الأدوات المالية (للمحاسب بصلاحية تعديل السجلات المالية والشركاء): اضغط «💼 شباك العمليات المالية وتعديل الأسعار والبالتات ▾».',
        'لتعديل الرصيد الافتتاحي لأي عميل (للشركاء فقط): اضغط الزرار البرتقالي «👑✏️ رصيد افتتاحي» قدام اسم العميل ← ويعيد حساب السلسلة كلها لحظياً!'
      ],
      example: 'مثال: عميل عدّى 28 يوم من غير ما يدفع دفعة → يظهر باللون الأحمر في «أعمار الديون» ومعاه زرار واتساب مباشر لتذكيره بكشف حسابه.',
      jumpLabel: '🚀 افتح شباك أعمار الديون الآن',
      jumpJs: `if(typeof openDebtAgingAndCollectionWindowModal==='function') openDebtAgingAndCollectionWindowModal()`,
      mockup: {
        screenTitle: 'أعمار الديون وجدول التحصيل الذكي',
        pathText: 'الحسابات والعملاء ← ⏳ أعمار الديون وجدول التحصيل الذكي ▾',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '⏳ أعمار الديون وجدول التحصيل ▾', target: true },
          { label: '💼 شباك العمليات المالية ▾' },
          { label: '👑✏️ رصيد افتتاحي (الشركاء)' }
        ]
      }
    },
    {
      id: 'treasury_15days',
      category: 'الخزينة والتقفيل',
      icon: '🔐',
      color: '#059669',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'خزنة الحسابات وتقفيل الفترة كل 15 يوم (التسويات نصف الشهرية)',
      shortDesc: 'إزاي تسجل وارد ومنصرف خزينة الحسابات وتقفل كل 15 يوم وترحّل الرصيد الختامي تلقائياً.',
      steps: [
        'ادخل على «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← تبويب «📒 كشوف المتابعة» ← «💰 خزينة الحسابات».',
        'سجل أي وارد (تحصيل عميل / تمويل شريك) أو منصرف (مصروفات / دفعات موردين) بالتاريخ ورقم الإيصال.',
        'كل 15 يوم (يوم 15 وآخر الشهر): طابق رصيد الدرج الفعلي مع رصيد البرنامج واضغط «🔒 إقفال الفترة وترحيل الرصيد» ← تتسجل بتسوية ثابتة (زي AT-SET-001) والرصيد الختامي ينزل تلقائياً رصيد افتتاحي للفترة الجديدة!'
      ],
      example: 'مثال: فترة 1–15 نوفمبر قفلت بـ 65,853 ج.م → فترة 16–30 نوفمبر بدأت تلقائياً بـ 65,853 ج.م رصيد افتتاحي.',
      jumpLabel: '🚀 افتح خزينة الحسابات الآن',
      jumpJs: `openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'خزينة الحسابات والتقفيل النصف شهري',
        pathText: 'القائمة الجانبية ← 🏦⚖️ الإدارة والتعادل ← كشوف المتابعة ← خزنة الحسابات',
        sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }],
        headerButtons: [
          { label: '➕ إضافة حركة خزينة', target: true },
          { label: '🔒 تقفيل فترة 15 يوم', target: true },
          { label: '🖨️ طباعة التسوية PDF' }
        ],
        tip: 'تأمينات الطبالي لا تدخل خزينة الحسابات إطلاقاً — مفصولة في خزنة تأمين الطبالي.'
      }
    },
    {
      id: 'bank_visa_customs',
      category: 'البنك والفيزا والتخليص الجمركي',
      icon: '🏦💳',
      color: '#1d4ed8',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'التحويلات البنكية الأونلاين + كارت الفيزا (خصم يوم 25) + كشف شركات التخليص الجمركي (ريمارين)',
      shortDesc: 'تسجيل مصروفات فيزا الشركة بدون خصمها من البنك إلا يوم 25، وتحويلات م. عبد المنعم الأونلاين، وكشف ريمارين.',
      steps: [
        'ادخل على «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← تبويب «📒 كشوف المتابعة» ← «🏦 البنك والفيزا والتخليص الجمركي».',
        'عند الشراء أو الدفع بكارت فيزا البنك: اختار «💳 مشتريات / مصروفات بكارت الفيزا» ← تتسجل مديونية على كارت الفيزا **ولا تتخصم من رصيد البنك الحي** حتى يوم السداد.',
        'يوم 25 من الشهر (موعد خصم الفيزا من حساب البنك — ويمكن للشركاء تعديل اليوم): اختار «🏦⬅️💳 سداد كارت الفيزا من حساب البنك» ← تتخصم من البنك وتصفّر الفيزا!',
        'لما م. عبد المنعم يحوّل فلوس أونلاين لشركة تخليص جمركي (زي ريمارين) أو لأي جهة: اختار «🌐 تحويل بنكي أونلاين صادر» وحدد «شركة تخليص جمركي ← شركة ريمارين» ← تدخل تلقائياً في كشف حساب ريمارين!',
        'من جدول «🚢 شركات التخليص الجمركي» بالأسفل: تقدر تضيف فواتير تخليص أو تطبع «📄 كشف حساب PDF» مستقل لأي شركة تخليص!'
      ],
      example: 'مثال: مصروف 15,000 ج.م بالفيزا يوم 10 → رصيد البنك يفضل ثابت، ومديونية الفيزا تزيد 15,000؛ ويوم 25 تسجل سداد الفيزا فيتخصم من البنك بالظبط.',
      jumpLabel: '🚀 افتح شاشة البنك والفيزا والتخليص',
      jumpJs: `_followUpLedgerSubTab='bank_visa_customs'; openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'التحويلات البنكية والفيزا والتخليص الجمركي',
        pathText: 'الإدارة والتعادل ← كشوف المتابعة ← 🏦 البنك والفيزا والتخليص',
        sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }],
        subTabs: [
          { label: '📒 كشوف المتابعة', target: true },
          { label: '🏦 البنك والفيزا والتخليص', target: true }
        ],
        headerButtons: [
          { label: '🌐 تحويل أونلاين صادر', target: true },
          { label: '💳 مصروف بفيزا البنك', target: true },
          { label: '🏦⬅️💳 سداد الفيزا (يوم 25)' },
          { label: '🚢 كشف ريمارين PDF' }
        ],
        tip: 'المحاسب ومدير الحسابات والشركاء يقدروا يدخلوا الحركات — والحذف وتعديل يوم خصم الفيزا للشركاء فقط.'
      }
    },
    {
      id: 'admin_custody_attendance',
      category: 'الشؤون الإدارية والعمالة',
      icon: '🧾🕒',
      color: '#b45309',
      roles: ['partner', 'admin_manager', 'accounts_manager'],
      title: 'عهدة المصروفات الإدارية والسكراب + شيت الحضور والانصراف والرواتب والتسوية المبكرة',
      shortDesc: 'كل المصاريف اليومية للمصنع وحضور وغياب وإضافي وسلف وتسوية العمالة في شاشة واحدة.',
      steps: [
        'ادخل من القائمة الجانبية على «🧾 عهدة المدير الإداري والحضور».',
        'تبويب «🧾 العهدة الإدارية»: سجل الفلوس المستلمة للعهدة والمصاريف اليومية وبيع الهالك والسكراب — والرصيد بيتحدث لحظياً (ومنفصل تماماً عن خزنة تأمين الطبالي).',
        'تبويب «🕒 شيت الحضور والانصراف»: علّم حضور وغياب وساعات إضافي وتأخير وسلف وخصومات كل عامل يوم بيوم ← البرنامج يحسب صافي الراتب تلقائياً.',
        'لو عامل ماشي في نص الشهر أو محتاج تصفية بدري: استخدم زر «💸 تسوية مبكرة لعامل» عشان يصفي حسابه باليوم بالضبط.'
      ],
      example: 'مثال: استلمت 10,000 عهدة وصرفت 6,800 مصاريف وبعت سكراب بـ 1,200 → صافي العهدة معاك يظهر 4,400 ج.م فوراً.',
      jumpLabel: '🚀 افتح العهدة الإدارية وشيت الحضور',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('custody')`,
      mockup: {
        screenTitle: 'عهدة المدير الإداري وشيت الحضور والرواتب',
        pathText: 'القائمة الجانبية ← 🧾 عهدة المدير الإداري والحضور',
        sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }],
        subTabs: [
          { label: '🧾 العهدة الإدارية', target: true },
          { label: '🕒 شيت الحضور والرواتب', target: true },
          { label: '🛡️ خزنة تأمين الطبالي' }
        ],
        headerButtons: [
          { label: '➕ تسجيل مصروف / وارد', target: true },
          { label: '💸 تسوية مبكرة لعامل' },
          { label: '🖨️ طباعة الرواتب PDF' }
        ]
      }
    },
    {
      id: 'partner_custody',
      category: 'الشركاء',
      icon: '👤🤝',
      color: '#9333ea',
      roles: ['partner', 'accounts_manager'],
      title: 'تسويات عهد الشركاء (م. عبد المنعم / م. وهدان)',
      shortDesc: 'تسجيل أي مبلغ دفعه الشريك للمصنع أو لشركة التخليص الجمركي أو سحبه، ومعرفة صافي عهدة كل شريك.',
      steps: [
        'من «💰 الحسابات والمبيعات والعملاء» اضغط الزرار البنفسجي «👤🤝 تسويات عهد الشركاء (م. عبدالمنعم / م. وهدان)».',
        'اختار الشريك (م. عبد المنعم أو م. وهدان) ونوع الحركة: تمويل خزنة / دفع لمورد / تحويل لشركة تخليص جمركي / مسحوبات شريك.',
        'لما تختار «تحويل لشركة تخليص جمركي» وتحدد الشركة (مثلاً ريمارين)، الحركة بتسمّع تلقائياً في عهدة الشريك وفي كشف شركة التخليص في نفس اللحظة!'
      ],
      example: 'مثال: م. عبد المنعم دفع 500,020 ج.م لشركة ريمارين → تظهر في عهدته وتظهر فوراً في كشف حساب ريمارين بدون إدخالها مرتين.',
      jumpLabel: '🚀 افتح شباك عهد الشركاء',
      jumpJs: `openPartnerCustodyStandaloneModal()`,
      mockup: {
        screenTitle: 'تسويات عهد الشركاء',
        pathText: 'الحسابات والعملاء ← 👤🤝 تسويات عهد الشركاء',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '👤🤝 تسويات عهد الشركاء', target: true },
          { label: '➕ حركة عهدة شريك', target: true },
          { label: '🖨️ طباعة الكشف PDF' }
        ]
      }
    },
    {
      id: 'breakeven_shipments_cib',
      category: 'التكاليف والربحية والاستيراد',
      icon: '⚖️🔥',
      color: '#4338ca',
      roles: ['partner', 'accounts_manager'],
      title: 'نقطة التعادل ومرتبات الإدارة + تكلفة رسائل الجذوع وخشب الحريق / م³ + سعر الصرف CIB',
      shortDesc: 'تعرف المصنع محتاج يبيع بكام عشان يغطي مصاريفه، وتكلفة كل متر مكعب خشب واصل المصنع.',
      steps: [
        'من القائمة الجانبية اضغط «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← راجع مرتبات الإدارة العليا ونقطة التعادل الشهرية (المصاريف الثابتة ÷ هامش الربح).',
        'من القائمة الجانبية اضغط «🔥🚢 تكلفة رسائل الجذوع وخشب الحريق / م³» ← دخل سعر الرسالة بالدولار + الجمارك + التخليص + النقل ← يحسبلك تكلفة المتر المكعب الواحد واصل المصنع بدقة!',
        'في لوحة القيادة هتلاقي كارت «💱 سعر الصرف الحي من البنك التجاري الدولي (CIB)» و«🔥 مؤشر القشرة سريعة وبطيئة الحركة» لمساعدتك في التسعير.'
      ],
      example: 'مثال: رسالة جذوع وصلت بتكلفة شاملة 2,400,000 ج.م وحجمها 120 م³ → يحسب فوراً تكلفة المتر المكعب = 20,000 ج.م/م³.',
      jumpLabel: '🚀 افتح تكلفة رسائل الجذوع الآن',
      jumpJs: `if(typeof openShipmentFullCostingReportModal==='function') openShipmentFullCostingReportModal()`,
      mockup: {
        screenTitle: 'نقطة التعادل وتكلفة رسائل الجذوع',
        pathText: 'القائمة الجانبية ← 🏦⚖️ التعادل | 🔥🚢 تكلفة رسائل الجذوع',
        sidebarItems: [
          { label: '🏦⚖️ الإدارة والتعادل', active: true },
          { label: '🔥🚢 تكلفة رسائل الجذوع', active: true }
        ],
        headerButtons: [
          { label: '⚖️ نقطة التعادل', target: true },
          { label: '🚢 حساب تكلفة رسالة / م³', target: true }
        ]
      }
    },
    {
      id: 'quotations_guide',
      category: 'المبيعات وعروض الأسعار',
      icon: '📄',
      color: '#0891b2',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'إصدار وإرسال عروض الأسعار الرسمية للعملاء',
      shortDesc: 'اطبع وابعت عرض سعر احترافي بلوجو وختم المصنع على واتساب العميل في دقيقة.',
      steps: [
        'من «💰 الحسابات والمبيعات والعملاء» ← اضغط «💼 شباك العمليات المالية» ← اختار «📄 عروض الأسعار».',
        'اختار العميل، ضيف الأصناف والتخانات وسعر الفرخ، وحدد مدة صلاحية العرض وهل شامل ضريبة أو تأمين بالتات اختياري.',
        'اضغط «🖨️ طباعة PDF» أو «💬 إرسال واتساب للعميل» — وتقدر تحوّل عرض السعر لطلبية حقيقية بعد موافقة العميل!'
      ],
      example: 'مثال: عميل جديد طلب سعر قشرة زان 0.6 و 0.8 مم → تعمل له عرض سعر رسمي بلوجو المصنع وتبعته له واتساب PDF في 30 ثانية.',
      jumpLabel: '🚀 افتح عروض الأسعار الآن',
      jumpJs: `if(typeof openQuotationsModal==='function'){openQuotationsModal();}else{setTab('accounting');}`,
      mockup: {
        screenTitle: 'إدارة عروض الأسعار للعملاء',
        pathText: 'الحسابات ← شباك العمليات المالية ← 📄 عروض الأسعار',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '➕ عرض سعر جديد', target: true },
          { label: '🖨️ PDF رسمي', target: true },
          { label: '💬 واتساب' }
        ]
      }
    },
    {
      id: 'chat_customizer',
      category: 'التواصل والمظهر',
      icon: '💬🎨',
      color: '#4f46e5',
      roles: ['partner', 'accounts_manager', 'accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user'],
      title: 'الشات والمهام الداخلية بين الموظفين + تغيير الخطوط والألوان والأصوات',
      shortDesc: 'ابعت مهام رسمية لأي موظف جوه البرنامج، وغيّر خط ولون وثيم البرنامج زي ما تحب.',
      steps: [
        'من القائمة الجانبية اضغط «💬 الشات والمهام بين الحسابات» ← ابعت رسالة أو مهمة محددة لأي موظف (مثلاً لأمين المخزن أو المحاسب) وتابع تنفيذها.',
        'لتغيير الخط أو الألوان: من الشريط العلوي اضغط «🎨 تخصيص المظهر» ← اختار من 23 خط عربي و 12 ثيم (فاتح/داكن/ذهبي/فضائي) + ترتيب القائمة الجانبية — والشركاء يقدروا يعمموا المظهر على المصنع كله!'
      ],
      example: 'مثال: م. وهدان بعت مهمة للمحاسب في الشات «راجع شيك شركة الجيزة» → بيظهر إشعار رقم أحمر عند المحاسب لحد ما ينفذها.',
      jumpLabel: '🚀 افتح الشات والمهام الآن',
      jumpJs: `setTab('chat')`,
      mockup: {
        screenTitle: 'الشات والمهام وتخصيص المظهر',
        pathText: 'القائمة الجانبية ← 💬 الشات والمهام | الشريط العلوي ← 🎨',
        sidebarItems: [{ label: '💬 الشات والمهام', active: true }],
        headerButtons: [
          { label: '💬 إرسال مهمة لموظف', target: true },
          { label: '🎨 23 خط و 12 ثيم', target: true }
        ]
      }
    },
    {
      id: 'partner_settings_admin',
      category: 'إعدادات وأمان الشركاء',
      icon: '👑🔧',
      color: '#b91c1c',
      roles: ['partner'],
      title: 'إدارة الـ 8 مستخدمين والصلاحيات المؤقتة + اللوجو والختم + الباسوردات + النسخ الاحتياطي + نشاط الموظفين',
      shortDesc: 'تحكّم كامل للشركاء في فتح أو قفل أي صلاحية مؤقتة لأي موظف ومراقبة كل حركة عملها كل موظف اليوم.',
      steps: [
        'ادخل من القائمة الجانبية على «🔧 الأصناف والـ 8 مستخدمين».',
        'في تبويب «👥 المستخدمين والصلاحيات»: تقدر تفتح أو تقفل أي صلاحية لأي موظف (مثلاً فتح صلاحية مؤقتة للمحاسب ثم قفلها بعد ما يخلص)، وتغيّر الباسوردات (PIN) في أي وقت.',
        'في تبويب «💾 النسخ الاحتياطي»: نزّل نسخة احتياطية كاملة (JSON أو كتاب PDF شامل) في ثانية للأمان.',
        'لتغيير لوجو الشركة أو الختم الرسمي: اضغط مباشرة على صورة اللوجو في الشريط العلوي فوق.',
        'لمتابعة مين اشتغل إيه النهارده: في «📊 لوحة القيادة» هتلاقي قسم «👥 نشاط الموظفين اليومي» بيوضحلك كل حركة عملها كل مستخدم بالساعة والدقيقة!'
      ],
      example: 'مثال: فتحت للمحاسب صلاحية الإنتاج مؤقتاً ← يظهرله في دليله علامة «⏱️ صلاحية مؤقتة من الشركاء»؛ وأول ما تقفلها من الإعدادات تختفي منه في نفس اللحظة.',
      jumpLabel: '🚀 افتح شاشة الإعدادات والـ 8 مستخدمين',
      jumpJs: `setTab('settings')`,
      mockup: {
        screenTitle: 'الإعدادات والـ 8 مستخدمين والصلاحيات والنسخ الاحتياطي',
        pathText: 'القائمة الجانبية ← 🔧 الأصناف والـ 8 مستخدمين',
        sidebarItems: [{ label: '🔧 الأصناف والـ 8 مستخدمين', active: true }],
        subTabs: [
          { label: '📦 الأصناف والأسعار' },
          { label: '👥 المستخدمين والصلاحيات', target: true },
          { label: '💾 النسخ الاحتياطي', target: true }
        ],
        headerButtons: [
          { label: '☑️ فتح/قفل صلاحية مؤقتة', target: true },
          { label: '🔑 إدارة الباسوردات' },
          { label: '💾 تنزيل نسخة احتياطية', target: true }
        ]
      }
    }
  ];
}

function getAllUserGuideReports() {
  return [
    {
      id: 'rep_client_statement',
      icon: '📂',
      title: '1) كشف حساب عميل محدد (فواتير + دفعات + شيكات + طبالي)',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      where: '💰 الحسابات والعملاء ← «📂 كشف الحساب» قدام العميل ← «📤 طباعة وواتساب ▾»',
      howToSend: 'اختار «🖨️ طباعة» أو «🖼️ واتساب صورة» (أسرع لموبايل العميل) أو «📄 واتساب PDF» (رسمي) — ورقم العميل بيتملّى أوتوماتيك!',
      jumpLabel: '🚀 افتح شاشة العملاء',
      jumpJs: `setTab('accounting')`,
      mockup: { screenTitle: 'كشف حساب عميل واحد', pathText: 'الحسابات ← 📂 كشف الحساب ← 📤 طباعة وواتساب', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }, { label: '🖨️ طباعة' }] }
    },
    {
      id: 'rep_all_clients',
      icon: '🤝',
      title: '2) كشف حسابات جميع العملاء والمديونيات النهائية',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      where: '💰 الحسابات والعملاء ← أعلى الجدول ← «📤 طباعة ومشاركة كشف العملاء ▾»',
      howToSend: 'شباك واحد فيه طباعة PDF + واتساب صورة + واتساب PDF شامل صف الإجمالي لكل العملاء.',
      jumpLabel: '🚀 اطبع/ابعت كشف كل العملاء',
      jumpJs: `if(typeof openPrintShareWindowByKey==='function'&&typeof printAllClientsAccountingReportPdf==='function'){registerPrintShareAction('ug_all_cl','كشف حسابات جميع العملاء',printAllClientsAccountingReportPdf);openPrintShareWindowByKey('ug_all_cl');}else{setTab('accounting');}`,
      mockup: { screenTitle: 'كشف جميع العملاء', pathText: 'الحسابات ← 📤 طباعة ومشاركة كشف العملاء ▾', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '📤 طباعة ومشاركة كشف العملاء ▾', target: true }] }
    },
    {
      id: 'rep_debt_aging',
      icon: '⏳',
      title: '3) تقرير أعمار الديون وجدول التحصيل الذكي',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: '💰 الحسابات والعملاء ← الزرار الأحمر «⏳ أعمار الديون وجدول التحصيل الذكي ▾»',
      howToSend: 'اضغط «🖨️ طباعة PDF» أو «💬 واتساب» من أعلى نافذة أعمار الديون لإرسال قائمة المتأخرين للشركاء.',
      jumpLabel: '🚀 افتح أعمار الديون',
      jumpJs: `if(typeof openDebtAgingAndCollectionWindowModal==='function') openDebtAgingAndCollectionWindowModal()`,
      mockup: { screenTitle: 'تقرير أعمار الديون', pathText: 'الحسابات ← ⏳ أعمار الديون ← طباعة / واتساب', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '⏳ أعمار الديون ▾', target: true }, { label: '🖨️ PDF / 💬 واتساب' }] }
    },
    {
      id: 'rep_pallet_vault',
      icon: '🛡️',
      title: '4) تقرير خزنة تأمين الطبالي وطبالي العملاء (شامل / بفلتر / لعميل واحد)',
      roles: ['partner', 'admin_manager', 'accountant', 'accounts_manager'],
      where: '🧾 عهدة المدير الإداري ← تبويب «🛡️ خزنة تأمين الطبالي» ← أعلى الشاشة (أو زر «💬 واتساب» قدام كل عميل)',
      howToSend: 'اختار الفلتر الأول («📋 الكل» أو «💰 في الخزنة الآن — لمين؟» أو «⚠️ طبالي بدون تأمين») واضغط «🖨️ طباعة التقرير PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF»!',
      jumpLabel: '🚀 افتح خزنة تأمين الطبالي',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault')`,
      mockup: { screenTitle: 'تقرير خزنة تأمين الطبالي', pathText: 'عهدة المدير الإداري ← 🛡️ خزنة الطبالي ← PDF / واتساب', sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }], subTabs: [{ label: '🛡️ خزنة تأمين الطبالي', target: true }], headerButtons: [{ label: '🖨️ PDF', target: true }, { label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }] }
    },
    {
      id: 'rep_car_dispatch',
      icon: '🚚',
      title: '5) إذن صرف وتحميل السيارة (برقم الإذن الداخلي والبالتات)',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'accountant', 'accounts_manager'],
      where: '✅ الاعتمادات أو 📦 المخازن ← الطلبية المصروفة ← «🖨️ طباعة إذن السيارة» أو «💬 واتساب»',
      howToSend: 'يتطبع أوتوماتيك عند التحميل، وتقدر تبعته صورة واتساب للعميل أو السائق أو الشركاء في أي وقت.',
      jumpLabel: '🚀 افتح أذون السيارات',
      jumpJs: `setTab('warehouses')`,
      mockup: { screenTitle: 'إذن صرف وتحميل السيارة', pathText: 'المخازن / الاعتمادات ← إذن السيارة ← طباعة / واتساب', sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }], headerButtons: [{ label: '🖨️ طباعة إذن السيارة', target: true }, { label: '🖼️ واتساب صورة', target: true }] }
    },
    {
      id: 'rep_veneer_matrix',
      icon: '📐',
      title: '6) تقرير مصفوفة القشرة الجاهزة (بكل التخانة والمقاسات والدرجات)',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'accountant', 'accounts_manager', 'reserve_user'],
      where: '📦 المخازن والرصيد ← تبويب القشرة الجاهزة ← زر «🖨️ طباعة مصفوفة القشرة»',
      howToSend: 'تختار طباعة المصفوفة كاملة أو تخانة محددة PDF أو إرسالها واتساب صورة/PDF.',
      jumpLabel: '🚀 افتح طباعة مصفوفة القشرة',
      jumpJs: `if(typeof openVeneerMatrixPrintWindowModal==='function'){openVeneerMatrixPrintWindowModal();}else{setTab('warehouses');}`,
      mockup: { screenTitle: 'طباعة مصفوفة القشرة', pathText: 'المخازن ← 📐 القشرة ← 🖨️ طباعة المصفوفة', sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }], headerButtons: [{ label: '🖨️ طباعة مصفوفة القشرة', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_log_serials_yield',
      icon: '🪵🚢',
      title: '7) كشف سيريالات الجذوع وتصافي وكثافة الحاوية',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'accounts_manager'],
      alsoIfPerm: 'production',
      where: '📦 المخازن ← تبويب «🪵 حاويات الجذوع» ← زر «🖨️ طباعة ومشاركة سيريالات وتصافي الحاوية»',
      howToSend: 'يطبع كشف بكل سيريالات الحاوية (المصروفة والمتبقية) + نسبة التصافي PDF أو يبعته واتساب.',
      jumpLabel: '🚀 افتح شباك تقارير الجذوع',
      jumpJs: `if(typeof openLogSerialsPrintAndShareWindowModal==='function'){openLogSerialsPrintAndShareWindowModal();}else{setTab('warehouses');}`,
      mockup: { screenTitle: 'تقرير سيريالات الجذوع والتصافي', pathText: 'المخازن ← 🪵 الجذوع ← 🖨️ طباعة ومشاركة السيريالات', sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }], headerButtons: [{ label: '🖨️ كشف السيريالات والتصافي PDF', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_sub_warehouses',
      icon: '🧪🔧',
      title: '8) تقارير جرد المخازن الفرعية (الخامات + الهالك + قطع الغيار)',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'accounts_manager'],
      where: '📦 المخازن والرصيد ← ادخل التبويب المطلوب (الخامات / الهالك / قطع الغيار) ← زر «🖨️ طباعة الجرد PDF»',
      howToSend: 'كل مخزن فيه زر طباعة PDF وإرسال واتساب مستقل بالكميات والأصناف الناقصة.',
      jumpLabel: '🚀 افتح المخازن',
      jumpJs: `setTab('warehouses')`,
      mockup: { screenTitle: 'جرد الخامات والهالك وقطع الغيار', pathText: 'المخازن ← الخامات / الهالك / قطع الغيار ← طباعة PDF', sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }], headerButtons: [{ label: '🖨️ طباعة جرد المخزن PDF', target: true }] }
    },
    {
      id: 'rep_treasury_15',
      icon: '🔐',
      title: '9) كشف تقفيل خزنة الحسابات (كل 15 يوم)',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: '🏦⚖️ الإدارة والتعادل ← كشوف المتابعة ← خزنة الحسابات ← زر «🖨️ طباعة كشف الفترة/التسوية PDF»',
      howToSend: 'تقدر تطبع الفترة الجارية أو أي فترة مقفولة سابقة (AT-SET-001...) وتبعتها واتساب للشركاء.',
      jumpLabel: '🚀 افتح خزنة الحسابات',
      jumpJs: `openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: { screenTitle: 'كشف تقفيل خزنة الحسابات', pathText: 'الإدارة والتعادل ← كشوف المتابعة ← خزنة الحسابات', sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }], headerButtons: [{ label: '🖨️ طباعة التسوية PDF', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_admin_custody',
      icon: '🧾',
      title: '10) كشف عهدة المصروفات الإدارية والهالك والسكراب',
      roles: ['partner', 'admin_manager', 'accounts_manager'],
      where: '🧾 عهدة المدير الإداري والحضور ← تبويب «🧾 العهدة الإدارية» ← «🖨️ طباعة PDF / 💬 واتساب»',
      howToSend: 'يطبع كل الوارد والمنصرف ومبيعات السكراب والرصيد المتبقي مع المدير الإداري ويبعته واتساب بضغطة.',
      jumpLabel: '🚀 افتح العهدة الإدارية',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('custody')`,
      mockup: { screenTitle: 'كشف العهدة الإدارية', pathText: 'عهدة المدير الإداري ← 🧾 العهدة ← طباعة / واتساب', sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }], headerButtons: [{ label: '🖨️ PDF', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_attendance_payroll',
      icon: '🕒',
      title: '11) كشف شيت الحضور والانصراف ومرتبات العمالة',
      roles: ['partner', 'admin_manager', 'accounts_manager'],
      where: '🧾 عهدة المدير الإداري والحضور ← تبويب «🕒 شيت الحضور والرواتب» ← «🖨️ طباعة كشف الرواتب PDF»',
      howToSend: 'تختار الشهر أو الأسبوع وتطبع شيت الحضور والإضافي والخصومات وصافي راتب كل عامل وتبعته واتساب.',
      jumpLabel: '🚀 افتح شيت الحضور والرواتب',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('timesheet')`,
      mockup: { screenTitle: 'كشف الحضور والرواتب', pathText: 'عهدة المدير الإداري ← 🕒 الحضور والرواتب ← طباعة PDF', sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }], headerButtons: [{ label: '🖨️ طباعة كشف الرواتب PDF', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_bank_visa',
      icon: '🏦💳',
      title: '12) كشف التحويلات البنكية الأونلاين وحركات كارت الفيزا',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: '🏦⚖️ الإدارة والتعادل ← كشوف المتابعة ← 🏦 البنك والفيزا والتخليص ← «🖨️ طباعة كشف البنك والفيزا PDF»',
      howToSend: 'يعرض التحويلات الأونلاين + مشتريات الفيزا + تسديدات يوم 25 + الرصيد الحي للبنك في تقرير PDF رسمي.',
      jumpLabel: '🚀 افتح كشف البنك والفيزا',
      jumpJs: `_followUpLedgerSubTab='bank_visa_customs'; openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: { screenTitle: 'كشف البنك والفيزا', pathText: 'الإدارة والتعادل ← كشوف المتابعة ← البنك والفيزا', sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }], headerButtons: [{ label: '🖨️ طباعة كشف البنك والفيزا PDF', target: true }] }
    },
    {
      id: 'rep_customs_agency',
      icon: '🚢',
      title: '13) كشف حساب شركة التخليص الجمركي (مثل شركة ريمارين)',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: '🏦 البنك والفيزا والتخليص ← جدول «🚢 شركات التخليص الجمركي» ← زر «📄 كشف حساب PDF» قدام اسم الشركة',
      howToSend: 'يطلع كشف حساب مستقل للشركة (التحويلات الأونلاين + تحويلات عهد الشركاء − فواتير التخليص = صافي الرصيد).',
      jumpLabel: '🚀 افتح شركات التخليص الجمركي',
      jumpJs: `_followUpLedgerSubTab='bank_visa_customs'; openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: { screenTitle: 'كشف حساب شركة التخليص الجمركي', pathText: 'البنك والفيزا ← 🚢 شركات التخليص ← 📄 كشف حساب PDF', sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }], headerButtons: [{ label: '📄 كشف حساب شركة ريمارين PDF', target: true }] }
    },
    {
      id: 'rep_checks',
      icon: '📝',
      title: '14) كشف الشيكات تحت التحصيل والمحصلة',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      where: '💰 الحسابات والعملاء ← بطاقة «📝 سجل الشيكات تحت التحصيل»',
      howToSend: 'تضغط مباشرة على «🖨️ طباعة سجل الشيكات PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF».',
      jumpLabel: '🚀 افتح سجل الشيكات',
      jumpJs: `setTab('accounting')`,
      mockup: { screenTitle: 'كشف الشيكات تحت التحصيل', pathText: 'الحسابات ← 📝 سجل الشيكات تحت التحصيل', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '🖨️ PDF', target: true }, { label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }] }
    },
    {
      id: 'rep_partner_custody',
      icon: '👤🤝',
      title: '15) كشف تسويات عهد الشركاء (م. عبد المنعم / م. وهدان)',
      roles: ['partner', 'accounts_manager'],
      where: '💰 الحسابات والعملاء ← «👤🤝 تسويات عهد الشركاء» ← اختار الشريك ← طباعة / واتساب',
      howToSend: 'تطبع كشف عهدة كل شريك على حدة أو الكل مع بعض PDF وتبعته واتساب.',
      jumpLabel: '🚀 افتح عهد الشركاء',
      jumpJs: `openPartnerCustodyStandaloneModal()`,
      mockup: { screenTitle: 'كشف عهد الشركاء', pathText: 'الحسابات ← 👤🤝 عهد الشركاء ← طباعة PDF', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '🖨️ كشف عهدة الشريك PDF', target: true }, { label: '💬 واتساب', target: true }] }
    },
    {
      id: 'rep_shipment_costing',
      icon: '🔥🚢',
      title: '16) تقرير تكلفة رسائل الجذوع وخشب الحريق بالمتر المكعب',
      roles: ['partner', 'accounts_manager'],
      where: 'القائمة الجانبية ← «🔥🚢 تكلفة رسائل الجذوع وخشب الحريق / م³»',
      howToSend: 'يطبع تحليل التكلفة الكاملة لكل رسالة استيراد (ثمن الخشب + الجمارك + التخليص + النقل ÷ الأمتار المكعبة) PDF أو واتساب.',
      jumpLabel: '🚀 افتح تكلفة الرسائل',
      jumpJs: `if(typeof openShipmentFullCostingReportModal==='function') openShipmentFullCostingReportModal()`,
      mockup: { screenTitle: 'تكلفة رسائل الجذوع / م³', pathText: 'القائمة الجانبية ← 🔥🚢 تكلفة رسائل الجذوع', sidebarItems: [{ label: '🔥🚢 تكلفة رسائل الجذوع', active: true }], headerButtons: [{ label: '🖨️ طباعة التحليل PDF', target: true }] }
    },
    {
      id: 'rep_daily_weekly_profit',
      icon: '📈',
      title: '17) التقرير الشامل للمصنع (يومي / أسبوعي / شهري + الربحية ونقطة التعادل)',
      roles: ['partner', 'accounts_manager', 'accountant', 'reserve_user'],
      where: 'القائمة الجانبية ← «📈 التقارير الشاملة والربحية» (أو زر «📊 ملخص المصنع اليومي» من لوحة القيادة)',
      howToSend: 'اختار الفترة (يومي / أسبوعي / شهري) واضغط «🖨️ طباعة PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF».',
      jumpLabel: '🚀 افتح التقارير الشاملة',
      jumpJs: `setTab('reports')`,
      mockup: { screenTitle: 'التقارير الشاملة واليومي والربحية', pathText: 'القائمة الجانبية ← 📈 التقارير الشاملة والربحية', sidebarItems: [{ label: '📈 التقارير الشاملة', active: true }], headerButtons: [{ label: '📅 يومي / أسبوعي / شهري' }, { label: '🖨️ PDF', target: true }, { label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }] }
    },
    {
      id: 'rep_quotations',
      icon: '📄',
      title: '18) طباعة وإرسال عرض سعر رسمي للعميل (بلوجو وختم المصنع)',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: '💰 الحسابات ← 💼 شباك العمليات المالية ← «📄 عروض الأسعار»',
      howToSend: 'تضغط «🖨️ PDF» أو «💬 واتساب» قدام أي عرض سعر ليتبعت للعميل بشكل رسمي شيك.',
      jumpLabel: '🚀 افتح عروض الأسعار',
      jumpJs: `if(typeof openQuotationsModal==='function'){openQuotationsModal();}else{setTab('accounting');}`,
      mockup: { screenTitle: 'عروض الأسعار PDF وواتساب', pathText: 'الحسابات ← عروض الأسعار ← PDF / واتساب', sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }], headerButtons: [{ label: '🖨️ PDF رسمي', target: true }, { label: '💬 واتساب للعميل', target: true }] }
    }
  ];
}

function _isGuideItemVisibleForRole(item, roleKey, perms) {
  if (item.roles && item.roles.includes(roleKey)) return true;
  if (item.alsoIfPerm && perms && Boolean(perms[item.alsoIfPerm])) return true;
  return false;
}

function toggleUserGuideMockupCard(cardId) {
  _userGuideExpandedCards[cardId] = !_userGuideExpandedCards[cardId];
  const box = document.getElementById(`ug-mockup-${cardId}`);
  const btn = document.getElementById(`ug-mockup-btn-${cardId}`);
  const isOpen = _userGuideShowAllMockups || Boolean(_userGuideExpandedCards[cardId]);
  if (box) box.style.display = isOpen ? 'block' : 'none';
  if (btn) btn.textContent = isOpen ? '🙈 إخفاء شكل الشاشة' : '👁️ ورّيني شكل الشاشة والزرار فين';
}

function toggleAllUserGuideMockups() {
  _userGuideShowAllMockups = !_userGuideShowAllMockups;
  _userGuideExpandedCards = {};
  if (typeof render === 'function') render();
}

function setUserGuidePreviewRole(roleKey) {
  if (!(typeof isFullAdmin === 'function' && isFullAdmin(currentUser))) return;
  _userGuideViewRoleKey = roleKey;
  if (typeof render === 'function') render();
}

function filterUserGuideLive(val) {
  _userGuideSearchQuery = val || '';
  const q = _normalizeGuideAr(val);
  let visibleCards = 0;
  document.querySelectorAll('[data-ug-card="1"]').forEach(el => {
    const hay = _normalizeGuideAr(el.getAttribute('data-ug-hay') || '');
    const ok = !q || hay.includes(q);
    el.style.display = ok ? '' : 'none';
    if (ok) visibleCards++;
  });
  const emptyBox = document.getElementById('ug-empty-search');
  if (emptyBox) emptyBox.style.display = visibleCards === 0 ? 'block' : 'none';
}

function buildUserGuidePrintableHtml(roleKey) {
  const meta = USER_GUIDE_ROLES_META[roleKey] || USER_GUIDE_ROLES_META.partner;
  const perms = getEffectivePermsForGuideRole(roleKey);
  const baseSet = new Set(ROLE_BASE_STANDARD_PERMS[roleKey] || []);
  const topics = getAllUserGuideTopics().filter(t => _isGuideItemVisibleForRole(t, roleKey, perms));
  const reports = getAllUserGuideReports().filter(r => _isGuideItemVisibleForRole(r, roleKey, perms));
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';

  const openList = ALL_PERM_CATALOG_AR.filter(p => Boolean(perms[p.key])).map(p => (roleKey !== 'partner' && !baseSet.has(p.key)) ? `⏱️ ${p.label} (مؤقتة)` : `✅ ${p.label}`);
  const lockedList = ALL_PERM_CATALOG_AR.filter(p => !perms[p.key]).map(p => `🔒 ${p.label}`);

  return `
    <div style="border:2.5px solid #000;padding:18px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:${meta.color};">📖 دليل الاستخدام الشامل — ${meta.icon} ${meta.label}</h2>
          <div style="font-size:12px;color:#334155;margin-top:3px;">${meta.summary.replace(/\*\*/g, '')}</div>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:11.5px;"><strong>الدور:</strong> ${meta.label}<br/><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      <div style="border:1.5px solid #0284c7;background:#f0f9ff;padding:9px 11px;border-radius:8px;margin-bottom:12px;font-size:11.5px;">
        <div style="font-weight:900;color:#0369a1;margin-bottom:4px;">🔐 صلاحيات هذا الحساب بدقة:</div>
        <div style="margin-bottom:4px;"><strong>مفتوح له:</strong> ${openList.join(' | ')}</div>
        ${lockedList.length ? `<div><strong>مقفول عنه:</strong> ${lockedList.join(' | ')}</div>` : ''}
      </div>

      ${roleKey === 'partner' ? `
        <div style="border:1.5px solid #d97706;background:#fffbeb;padding:10px 12px;border-radius:8px;margin-bottom:12px;">
          <h3 style="margin:0 0 6px;font-size:13.5px;color:#b45309;">☀️ روتين المراجعة اليومية والأسبوعية للشركاء:</h3>
          <div style="font-size:11.5px;line-height:1.6;">
            <strong>كل يوم الصبح (دقيقتين):</strong> 1) الموافقات المتأخرة للاعتماد التنفيذي — 2) الخزن الـ 3 (خزنة الحسابات + عهدة المدير الإداري + خزنة تأمين الطبالي) — 3) البنك والفيزا (خصوصاً قبل يوم 25) — 4) أذون السيارات والطبالي — 5) حاويات الجذوع اللي نوّرت لمبة حمراء.<br/>
            <strong>كل أسبوع (5 دقائق):</strong> 1) تقفيل خزنة الـ 15 يوم — 2) أعمار الديون (+21 يوم) — 3) التقرير الأسبوعي والربحية ونقطة التعادل — 4) كشف شركات التخليص الجمركي — 5) نسخة احتياطية.
          </div>
        </div>
      ` : ''}

      <h3 style="margin:0 0 8px;font-size:14px;border-bottom:1.5px solid #000;padding-bottom:4px;">📚 أولاً: شرح كل شاشة وكل خطوة بالتفصيل (${topics.length} موضوع):</h3>
      ${topics.map((t, idx) => `
        <div style="border:1px solid #94a3b8;border-radius:8px;padding:8px 10px;margin-bottom:8px;page-break-inside:avoid;">
          <div style="font-weight:900;font-size:12.5px;color:${t.color};margin-bottom:3px;">${idx + 1}. ${t.icon} ${t.title}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:4px;"><strong>المسار:</strong> ${t.mockup?.pathText || ''}</div>
          <ol style="margin:0 0 4px 0;padding-right:18px;font-size:11.5px;line-height:1.5;">
            ${t.steps.map(st => `<li>${st.replace(/\*\*/g, '')}</li>`).join('')}
          </ol>
          <div style="background:#f8fafc;border-right:3px solid ${t.color};padding:3px 7px;font-size:11px;"><strong>💡 مثال:</strong> ${t.example}</div>
        </div>
      `).join('')}

      <h3 style="margin:12px 0 8px;font-size:14px;border-bottom:1.5px solid #000;padding-bottom:4px;">📤 ثانياً: دليل طباعة وإرسال كل تقرير على حدة (${reports.length} تقرير):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:5px;width:26%;">اسم التقرير</th>
            <th style="border:1px solid #000;padding:5px;width:34%;">توصله إزاي؟</th>
            <th style="border:1px solid #000;padding:5px;width:40%;">طريقة الطباعة والواتساب</th>
          </tr>
        </thead>
        <tbody>
          ${reports.map(r => `
            <tr>
              <td style="border:1px solid #000;padding:4px;font-weight:800;">${r.icon} ${r.title}</td>
              <td style="border:1px solid #000;padding:4px;">${r.where}</td>
              <td style="border:1px solid #000;padding:4px;">${r.howToSend}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function printUserGuidePdf(roleKey) {
  const rk = roleKey || _userGuideViewRoleKey || getUserGuideRoleKeyForUser(currentUser);
  const meta = USER_GUIDE_ROLES_META[rk] || USER_GUIDE_ROLES_META.partner;
  const html = buildUserGuidePrintableHtml(rk);
  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(html, `دليل استخدام النظام - ${meta.label}`, false);
  }
}

function sendUserGuideViaWhatsApp(mode = 'pdf', roleKey) {
  const rk = roleKey || _userGuideViewRoleKey || getUserGuideRoleKeyForUser(currentUser);
  const meta = USER_GUIDE_ROLES_META[rk] || USER_GUIDE_ROLES_META.partner;
  const triggerFn = () => printUserGuidePdf(rk);
  if (mode === 'image' && typeof sendReportViaWhatsAppImage === 'function') {
    sendReportViaWhatsAppImage(triggerFn, '', `دليل استخدام - ${meta.label}`);
  } else if (typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(triggerFn, '', `دليل استخدام - ${meta.label}`, mode === 'image' ? 'image' : 'pdf');
  } else {
    printUserGuidePdf(rk);
  }
}

function renderUserGuideTab() {
  const isPartner = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const myRoleKey = getUserGuideRoleKeyForUser(currentUser);
  const activeRoleKey = (isPartner && _userGuideViewRoleKey && USER_GUIDE_ROLES_META[_userGuideViewRoleKey])
    ? _userGuideViewRoleKey
    : myRoleKey;
  const meta = USER_GUIDE_ROLES_META[activeRoleKey] || USER_GUIDE_ROLES_META.partner;
  const perms = getEffectivePermsForGuideRole(activeRoleKey);

  const topics = getAllUserGuideTopics().filter(t => _isGuideItemVisibleForRole(t, activeRoleKey, perms));
  const reports = getAllUserGuideReports().filter(r => _isGuideItemVisibleForRole(r, activeRoleKey, perms));
  const qNorm = _normalizeGuideAr(_userGuideSearchQuery);

  const workflowSteps = [
    { step: '1', label: 'العميل يطلب شغل', owner: 'المحاسب / الشركاء', active: ['partner', 'accountant', 'accounts_manager'].includes(activeRoleKey) },
    { step: '2', label: 'اعتماد تنفيذي', owner: 'الشركاء فقط 👑', active: activeRoleKey === 'partner' },
    { step: '3', label: 'صرف سيريال الجذوع والتشغيل', owner: 'المدير الإداري / المخزن / التشغيل 🪵⚙️', active: ['partner', 'admin_manager', 'warehouse_keeper', 'operations_manager'].includes(activeRoleKey) || Boolean(perms.production) },
    { step: '4', label: 'تحميل السيارة والبالتات', owner: 'أمين المخزن / المدير الإداري 🚚', active: ['partner', 'warehouse_keeper', 'admin_manager'].includes(activeRoleKey) },
    { step: '5', label: 'تحصيل الفلوس وتأمين الطبالي', owner: 'المحاسب / المدير الإداري / البنك 💰', active: ['partner', 'accountant', 'accounts_manager', 'admin_manager'].includes(activeRoleKey) }
  ];

  return `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <!-- Hero Banner -->
      <div class="card" style="border:2px solid ${meta.color};background:linear-gradient(135deg, rgba(15,118,110,0.07), rgba(124,58,237,0.06));margin-bottom:0;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
          <div style="flex:1;min-width:260px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:1.7rem;">📖</span>
              <div>
                <h2 style="margin:0;font-size:1.18rem;font-weight:900;color:var(--text-main);">
                  دليل استخدام نظام مصنع العاصمة الشامل (بالعامية المصرية)
                </h2>
                <div style="font-size:0.84rem;font-weight:900;color:${meta.color};margin-top:2px;">
                  ${meta.icon} الدليل المخصص لحساب: ${meta.label}
                </div>
              </div>
            </div>
            <p style="margin:8px 0 0;font-size:0.84rem;color:var(--text-main);line-height:1.58;font-weight:700;">
              ${meta.summary.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}
            </p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-sm ${_userGuideShowAllMockups ? 'btn-primary' : 'btn-outline'}" style="${_userGuideShowAllMockups ? 'background:#0284c7;border-color:#0284c7;color:#fff;' : 'border-color:#0284c7;color:#0369a1;'}font-weight:900;" onclick="toggleAllUserGuideMockups()">
              ${_userGuideShowAllMockups ? '🙈 إخفاء كل واجهات الشاشات' : '👁️ إظهار كل واجهات الشاشات'}
            </button>
            <button type="button" class="btn btn-sm btn-primary" style="background:#7c3aed;border-color:#7c3aed;font-weight:900;" onclick="printUserGuidePdf('${activeRoleKey}')">
              🖨️ طباعة الدليل PDF
            </button>
            <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;display:inline-flex;align-items:center;gap:5px;" onclick="sendUserGuideViaWhatsApp('image', '${activeRoleKey}')">
              ${typeof getWhatsAppSvgIconHtml === 'function' ? getWhatsAppSvgIconHtml(14) : '💬'}<span>🖼️ واتساب صورة</span>
            </button>
            <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#25D366,#128C7E);color:#fff;font-weight:900;display:inline-flex;align-items:center;gap:5px;" onclick="sendUserGuideViaWhatsApp('pdf', '${activeRoleKey}')">
              ${typeof getWhatsAppSvgIconHtml === 'function' ? getWhatsAppSvgIconHtml(14) : '💬'}<span>📄 واتساب PDF</span>
            </button>
          </div>
        </div>

        <!-- Partner Role Switcher -->
        ${isPartner ? `
          <div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--border-color);">
            <div style="font-size:0.78rem;font-weight:900;color:#b45309;margin-bottom:6px;">
              👑 ميزة للشركاء فقط — استعرض أو اطبع أو ابعت دليل وصلاحيات أي موظف في المصنع:
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${Object.values(USER_GUIDE_ROLES_META).map(rm => `
                <button type="button" class="btn btn-sm ${activeRoleKey === rm.key ? 'btn-primary' : 'btn-outline'}" style="${activeRoleKey === rm.key ? `background:${rm.color};border-color:${rm.color};color:#fff;` : ''}font-weight:800;font-size:0.76rem;" onclick="setUserGuidePreviewRole('${rm.key}')">
                  ${rm.icon} ${rm.label}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Instant Search -->
        <div style="margin-top:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="ug-search-input" type="text" class="form-control" value="${String(_userGuideSearchQuery).replace(/"/g, '&quot;')}" placeholder="🔍 ابحث بسرعة في الدليل... (مثلاً: سيريال جذوع، مصفوفة، طبالي، فيزا، إذن سيارة، دمج، واتساب، صلاحية، شيك، ريمارين)" oninput="filterUserGuideLive(this.value)" style="flex:1;min-width:250px;border:2px solid #0284c7;font-weight:800;" />
          <span style="font-size:0.78rem;font-weight:800;color:var(--text-muted);">
            📚 ${topics.length} شرح تفصيلي | 📤 ${reports.length} تقرير للطباعة والواتساب
          </span>
        </div>
      </div>

      <!-- LIVE PERMISSIONS MAP CARD -->
      ${renderRoleLivePermissionsCardHtml(activeRoleKey)}

      <!-- Workflow Map -->
      <div class="card" style="margin-bottom:0;padding:12px 14px;">
        <div style="font-weight:900;font-size:0.9rem;color:var(--text-main);margin-bottom:8px;">
          🗺️ خريطة الشغل في المصنع (مراحل دورك مُعلّمة بالأخضر):
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
          ${workflowSteps.map(ws => `
            <div style="padding:8px 10px;border-radius:10px;border:2px solid ${ws.active ? '#16a34a' : 'var(--border-color)'};background:${ws.active ? 'rgba(22,163,74,0.09)' : 'var(--bg-elevated)'};">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:0.75rem;background:${ws.active ? '#16a34a' : '#64748b'};color:#fff;">${ws.step}</span>
                <strong style="font-size:0.8rem;color:var(--text-main);">${ws.label}</strong>
              </div>
              <div style="font-size:0.72rem;color:${ws.active ? '#15803d' : 'var(--text-muted)'};font-weight:800;margin-top:4px;">${ws.owner}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Partner Daily & Weekly Routine (Partners ONLY!) -->
      ${activeRoleKey === 'partner' ? `
        <div class="card" data-ug-card="1" data-ug-hay="روتين المراجعة اليومية والاسبوعية للشركاء الصبح موافقات خزنة بنك فيزا يوم 25 طبالي جذوع لمبة حمراء تقفيل 15 يوم اعمار الديون نسخة احتياطية" style="border:2px solid #d97706;background:rgba(245,158,11,0.06);margin-bottom:0;">
          <div style="font-weight:900;font-size:0.98rem;color:#b45309;margin-bottom:10px;">
            ☀️ روتين المراجعة اليومية والأسبوعية للشركاء (تطمن على المصنع كله في دقيقتين!)
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;">
            <div style="background:var(--bg-card);border:1.5px solid #f59e0b;border-radius:10px;padding:11px 13px;">
              <div style="font-weight:900;color:#b45309;font-size:0.88rem;margin-bottom:6px;">🌅 كل يوم الصبح (5 حاجات في دقيقتين):</div>
              <ol style="margin:0;padding-right:18px;font-size:0.82rem;line-height:1.75;font-weight:700;">
                <li>بص على <strong>«🚨 موافقات متأخرة»</strong> فوق عشان تعتمد أي طلبية جديدة وتتحرك للمخزن.</li>
                <li>بص على <strong>الخزن الـ 3</strong>: خزنة الحسابات + عهدة المدير الإداري + <strong>خزنة تأمين الطبالي</strong> (بفلتر «في الخزنة الآن — لمين؟»).</li>
                <li>بص على <strong>البنك وكارت الفيزا</strong> (وخصوصاً قبل <strong>يوم 25</strong> موعد خصم الفيزا الشهري).</li>
                <li>راجع <strong>أذون السيارات والطبالي</strong> وسيريالات الجذوع المصروفة النهارده.</li>
                <li>شوف لو فيه حاوية جذوع نوّرت <strong>🔴 لمبة حمراء</strong> (يعني خلصت تشغيل وجاهزة لتقفيل تكلفتها).</li>
              </ol>
            </div>
            <div style="background:var(--bg-card);border:1.5px solid #0284c7;border-radius:10px;padding:11px 13px;">
              <div style="font-weight:900;color:#0369a1;font-size:0.88rem;margin-bottom:6px;">📅 كل أسبوع / كل 15 يوم (5 دقائق):</div>
              <ol style="margin:0;padding-right:18px;font-size:0.82rem;line-height:1.75;font-weight:700;">
                <li>راجع <strong>تقفيل خزنة الحسابات كل 15 يوم</strong> وطابق الرقم مع الفلوس الفعلية في الدرج.</li>
                <li>افتح <strong>«⏳ أعمار الديون وجدول التحصيل الذكي»</strong> وشوف مين متأخر في الدفع أكتر من 21 يوم.</li>
                <li>بص على <strong>التقرير الأسبوعي والربحية ونقطة التعادل</strong> و<strong>نشاط الموظفين اليومي</strong>.</li>
                <li>راجع <strong>كشف شركات التخليص الجمركي</strong> (زي ريمارين) و<strong>الصلاحيات المؤقتة</strong> المفتوحة لأي موظف.</li>
                <li>اعمل <strong>نسخة احتياطية</strong> من الإعدادات عشان بياناتك تبقى في أمان 100%.</li>
              </ol>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Section 1: Interactive Step-by-Step Topic Cards -->
      <div>
        <div style="font-weight:900;font-size:0.98rem;color:var(--text-main);margin-bottom:8px;">
          📚 أولاً: شرح كل شاشة وكل خطوة بالتفصيل (${topics.length} موضوع — اضغط «👁️ ورّيني شكل الشاشة» لحفظ مكان الزرار):
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${topics.map((t, idx) => {
            const hay = `${t.category} ${t.title} ${t.shortDesc} ${t.steps.join(' ')} ${t.example} ${t.mockup?.pathText || ''}`;
            const isVis = !qNorm || _normalizeGuideAr(hay).includes(qNorm);
            const mockupOpen = _userGuideShowAllMockups || Boolean(_userGuideExpandedCards[t.id]);
            const isTempUnlocked = !t.roles.includes(activeRoleKey) && Boolean(t.alsoIfPerm && perms[t.alsoIfPerm]);
            return `
              <div class="card" data-ug-card="1" data-ug-hay="${String(hay).replace(/"/g, '&quot;')}" style="margin-bottom:0;border-right:5px solid ${t.color};display:${isVis ? '' : 'none'};">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                  <div>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:4px;">
                      <span class="badge" style="background:${t.color};color:#fff;font-size:0.7rem;">${t.category}</span>
                      ${isTempUnlocked ? `<span class="badge" style="background:#d97706;color:#fff;font-size:0.68rem;font-weight:900;">⏱️ ظاهر لك بصلاحية مؤقتة من الشركاء</span>` : ''}
                    </div>
                    <div style="font-weight:900;font-size:0.96rem;color:var(--text-main);">${idx + 1}) ${t.icon} ${t.title}</div>
                    <small style="color:var(--text-muted);font-weight:700;">${t.shortDesc}</small>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button id="ug-mockup-btn-${t.id}" type="button" class="btn btn-sm btn-outline" style="border-color:#0284c7;color:#0369a1;font-weight:900;" onclick="toggleUserGuideMockupCard('${t.id}')">
                      ${mockupOpen ? '🙈 إخفاء شكل الشاشة' : '👁️ ورّيني شكل الشاشة والزرار فين'}
                    </button>
                    <button type="button" class="btn btn-sm btn-primary" style="background:${t.color};border-color:${t.color};font-weight:900;" onclick="${t.jumpJs}">
                      ${t.jumpLabel}
                    </button>
                  </div>
                </div>
                <ol style="margin:0 0 8px 0;padding-right:20px;font-size:0.84rem;line-height:1.72;color:var(--text-main);font-weight:600;">
                  ${t.steps.map(st => `<li>${st.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`).join('')}
                </ol>
                <div style="background:rgba(15,118,110,0.07);border-right:3.5px solid #0f766e;padding:7px 10px;border-radius:7px;font-size:0.8rem;font-weight:800;color:var(--text-main);">
                  💡 ${t.example}
                </div>
                <div id="ug-mockup-${t.id}" style="display:${mockupOpen ? 'block' : 'none'};">
                  ${renderGuideScreenMockupHtml(t.mockup)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Section 2: Every Single Report Print & WhatsApp Guide -->
      <div class="card" style="margin-bottom:0;border:2px solid #25D366;">
        <div style="margin-bottom:10px;">
          <div style="font-weight:900;font-size:0.98rem;color:#15803d;">
            📤 ثانياً: دليل طباعة وإرسال كل تقرير على حدة (${reports.length} تقرير — PDF + واتساب صورة + واتساب PDF)
          </div>
          <div style="font-size:0.8rem;color:var(--text-muted);font-weight:700;margin-top:3px;">
            💡 <strong>الفرق السريع:</strong> <strong>«🖼️ واتساب صورة»</strong> للعرض السريع على الموبايل — <strong>«📄 واتساب PDF»</strong> للطباعة والمراجعة الرسمية — <strong>«🖨️ طباعة»</strong> للطباعة المباشرة.
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;">
          ${reports.map(r => {
            const hay = `${r.title} ${r.where} ${r.howToSend} واتساب طباعة تقرير pdf صورة`;
            const isVis = !qNorm || _normalizeGuideAr(hay).includes(qNorm);
            const mockupOpen = _userGuideShowAllMockups || Boolean(_userGuideExpandedCards[r.id]);
            return `
              <div data-ug-card="1" data-ug-hay="${String(hay).replace(/"/g, '&quot;')}" style="background:var(--bg-elevated);border:1.5px solid var(--border-color);border-right:4px solid #16a34a;border-radius:10px;padding:10px 12px;display:${isVis ? '' : 'none'};">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
                  <div style="flex:1;min-width:240px;">
                    <div style="font-weight:900;font-size:0.88rem;color:var(--text-main);">${r.icon} ${r.title}</div>
                    <div style="font-size:0.79rem;color:#0369a1;font-weight:800;margin-top:4px;">📍 فين تلاقيه؟ ${r.where}</div>
                    <div style="font-size:0.79rem;color:var(--text-main);font-weight:600;margin-top:3px;">💬 إزاي تبعته أو تطبعه؟ ${r.howToSend}</div>
                  </div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button id="ug-mockup-btn-${r.id}" type="button" class="btn btn-sm btn-outline" style="border-color:#0284c7;color:#0369a1;font-weight:800;font-size:0.73rem;" onclick="toggleUserGuideMockupCard('${r.id}')">
                      ${mockupOpen ? '🙈 إخفاء شكل الشاشة' : '👁️ ورّيني شكل الشاشة والزرار فين'}
                    </button>
                    <button type="button" class="btn btn-sm btn-success" style="font-weight:900;font-size:0.73rem;" onclick="${r.jumpJs}">
                      ${r.jumpLabel}
                    </button>
                  </div>
                </div>
                <div id="ug-mockup-${r.id}" style="display:${mockupOpen ? 'block' : 'none'};">
                  ${renderGuideScreenMockupHtml(r.mockup)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div id="ug-empty-search" style="display:none;text-align:center;padding:24px;background:var(--bg-card);border-radius:12px;border:1.5px dashed var(--border-color);font-weight:900;color:var(--text-muted);">
        ❌ مفيش موضوع مطابق لكلمة البحث — جرّب كلمة تانية زي: «سيريال جذوع» أو «طبالي» أو «فيزا» أو «واتساب» أو «صلاحية».
      </div>
    </div>
  `;
}
