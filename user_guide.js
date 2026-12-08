/* ============================================================================
   INTERACTIVE ROLE-BASED USER GUIDE IN EGYPTIAN ARABIC (v209)
   - Dedicated Sidebar Tab: 📖 دليل الاستخدام (شرح بالعامية)
   - Automatically tailored to the logged-in user's exact permissions!
   - Partners (م. عبد المنعم / م. وهدان) can switch to preview, print, or
     WhatsApp the guide for ANY employee role in the factory.
   - Includes:
     1) Daily & Weekly Partner Audit Routine (للشركاء فقط)
     2) Visual Step-by-Step Interactive Screen Mockups ("👁️ ورّيني شكل الشاشة والزرار فين")
     3) Live "🚀 افتح الشاشة دي الآن" jump buttons
     4) Complete per-report Print & WhatsApp (Image / PDF) guide for EVERY report
     5) Live Arabic-normalized instant search + Print/WhatsApp the Guide itself!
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

const USER_GUIDE_ROLES_META = {
  partner: {
    key: 'partner',
    icon: '👑',
    label: 'الشركاء (م. عبد المنعم / م. وهدان)',
    color: '#d97706',
    tagline: 'كامل الصلاحيات — الاعتماد التنفيذي، الرقابة الشاملة، عهد الشركاء، دمج الأكواد، الإعدادات والنسخ الاحتياطي',
    summary: 'إنت صاحب الكلمة الأخيرة في السيستم: بتعتمد الطلبيات تنفيذياً، بتتابع الخزن التلاتة والبنك والفيزا والطبالي، وتقدر تعدل أو تحذف أو تدمج أكواد العملاء أو تتحكم في صلاحيات أي موظف.'
  },
  accounts_manager: {
    key: 'accounts_manager',
    icon: '🏦',
    label: 'مدير الحسابات والمالية',
    color: '#7c3aed',
    tagline: 'مراجعة الخزينة والتسويات، التكاليف ونقطة التعادل، البنك والفيزا والتخليص الجمركي، والاطلاع على خزنة الطبالي',
    summary: 'دورك الإشراف المالي الكامل: بتراجع خزينة الحسابات وتقفل الفترات كل 15 يوم، بتحسب نقطة التعادل وتكلفة رسائل الجذوع، بتتابع البنك والفيزا والتخليص الجمركي، وبتطلع وتطبع كشف خزنة تأمين الطبالي.'
  },
  accountant: {
    key: 'accountant',
    icon: '💵',
    label: 'المحاسب',
    color: '#10b981',
    tagline: 'حسابات العملاء والفواتير والشيكات، خزنة الحسابات، التحويلات البنكية والفيزا، عروض الأسعار، ومتابعة خزنة الطبالي',
    summary: 'شغلك اليومي هو إدخال الفواتير والدفعات والشيكات، تسجيل مصروفات وواردات خزينة الحسابات، إدخال التحويلات البنكية وكارت الفيزا والتخليص الجمركي، وإصدار عروض الأسعار — مع اطلاع وطباعة لخزنة الطبالي.'
  },
  admin_manager: {
    key: 'admin_manager',
    icon: '🛡️',
    label: 'المدير الإداري وشؤون التشغيل',
    color: '#0f766e',
    tagline: 'خزنة تأمين الطبالي، عهدة المصروفات الإدارية والهالك، الحضور والانصراف والرواتب، وأذون صرف السيارات',
    summary: 'أنت مسؤول عن 4 حاجات أساسية: عهدة خزنة تأمين الطبالي (تحصيل ورد وتعديل واستلام طبالي)، عهدة المصروفات الإدارية والسكراب، شيت الحضور والانصراف، وإخراج أذون صرف وتحميل السيارات.'
  },
  warehouse_keeper: {
    key: 'warehouse_keeper',
    icon: '📦',
    label: 'أمين المخزن',
    color: '#0284c7',
    tagline: 'أرصدة المخزن، استلام الإنتاج، تحميل وصرف السيارات برقم الإذن الداخلي والبالتات، وجرد الكميات',
    summary: 'شغلك كله على الكميات والخشب والطبالي بدون أسعار: تستلم الإنتاج للمخزن، تحمّل السيارات بأذون الصرف (وتدخل رقم الإذن الداخلي وعدد البالتات)، وتتابع باقي الطلبيات القديمة وجرد المخزن.'
  },
  operations_manager: {
    key: 'operations_manager',
    icon: '⚙️',
    label: 'مدير التشغيل والإنتاج',
    color: '#ea580c',
    tagline: 'حاويات الجذوع واللمبة الحمراء، خطوط تقشير القشرة وإنتاج الورديات، الخامات والصيانة',
    summary: 'شغلك هو متابعة تشغيل الجذوع من الحاويات لحد ما تتحول لقشرة، تسجيل إنتاج الورديات اليومي، سحب الخامات والمستهلكات، ومتابعة الصيانة وقطع الغيار.'
  },
  reserve_user: {
    key: 'reserve_user',
    icon: '👁️',
    label: 'حساب الاطلاع الكامل',
    color: '#475569',
    tagline: 'متابعة وطباعة وإرسال تقارير واتساب حسب الصلاحيات المحددة من الشركاء',
    summary: 'تقدر تتابع الشاشات المفتوحة لك وتطبع أي تقرير PDF أو تبعته على الواتساب بسهولة.'
  }
};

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
        <!-- Mini Sidebar -->
        <div style="background:#0f172a;padding:8px;display:flex;flex-direction:column;gap:4px;border-left:1px solid #334155;">
          <div style="font-size:0.62rem;color:#94a3b8;font-weight:800;margin-bottom:2px;">القائمة الجانبية:</div>
          ${sideItems}
        </div>
        <!-- Mini Main Content -->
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
      id: 'orders_and_exec',
      category: 'الطلبيات والمبيعات',
      icon: '📋',
      color: '#2563eb',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      title: 'إزاي تعمل طلبية عميل جديدة وتعتمدها تنفيذياً؟',
      shortDesc: 'من أول ما العميل يطلب قشرة لحد ما الطلبية تنزل للمخزن للتحميل.',
      steps: [
        'ادخل من القائمة الجانبية على «💰 الحسابات والمبيعات والعملاء» ← اضغط زر «📋 إنشاء أمر تجهيز طلبية لعميل».',
        'اختار العميل (أو كوّد عميل جديد)، واختار الأصناف والتخانات والكميات وسعر الفرخ، واضغط حفظ.',
        'الطلبية أول ما تتعمل بتقف في مرحلة «بانتظار الاعتماد التنفيذي» — ومبتظهرش لأمين المخزن ولا للمدير الإداري غير بعد ما واحد من الشركاء (م. عبد المنعم أو م. وهدان) يعتمدها!',
        'الشريك بيدخل على «✅ الاعتمادات» (أو يضغط على التنبيه الأحمر فوق) ويضغط «✅ اعتماد تنفيذي» ← وقتها تنزل فوراً لأمين المخزن للتحميل.'
      ],
      example: 'مثال: المحاسب عمل طلبية لـ «مصنع الفنيه» بـ 1,500 قطعة قشرة 0.6 مم. أمين المخزن مش هيشوفها لحد ما م. وهدان أو م. عبد المنعم يضغط اعتماد تنفيذي.',
      jumpLabel: '🚀 افتح شاشة الاعتمادات الآن',
      jumpJs: `setTab('approvals')`,
      mockup: {
        screenTitle: 'الاعتمادات وتجهيز الطلبيات',
        pathText: 'القائمة الجانبية ← الحسابات أو الاعتمادات',
        cardTitle: 'شريط أزرار حسابات العملاء والاعتمادات',
        sidebarItems: [
          { label: '📊 لوحة القيادة' },
          { label: '✅ الاعتمادات', active: true },
          { label: '💰 الحسابات والعملاء' }
        ],
        headerButtons: [
          { label: '➕ إضافة عميل' },
          { label: '📋 إنشاء أمر تجهيز طلبية', target: true },
          { label: '✅ اعتماد تنفيذي (للشركاء)', target: true }
        ],
        tip: 'ممنوع صرف أي عربية قبل الاعتماد التنفيذي من الشركاء.'
      }
    },
    {
      id: 'car_dispatch_pallets',
      category: 'المخزن وتحميل السيارات',
      icon: '🚚',
      color: '#0284c7',
      roles: ['partner', 'admin_manager', 'warehouse_keeper'],
      title: 'إزاي تخرج عربية (إذن صرف السيارة) وتحسب البالتات ورقم الإذن الداخلي؟',
      shortDesc: 'البرنامج بيحسبلك عدد البالتات الافتراضي لوحده لكل تخانة ويخصمها ويسجلها على العميل تلقائياً.',
      steps: [
        'ادخل على «✅ الاعتمادات» أو «📦 المخازن» ← هتلاقي الطلبيات المعتمدة الجاهزة للتحميل ← اضغط «🚚 إصدار إذن صرف وتحميل سيارة».',
        'اكتب «رقم الإذن الداخلي» (إجباري — والشركاء بس اللي يقدروا يعدلوه أو يلغوا إجباريته من الإعدادات)، واكتب رقم السيارة واسم السائق.',
        'البرنامج بيحسب عدد البالتات الافتراضي تلقائياً لكل سطر تخانة لوحده: التخانات الأقل من 1 مم (كل 600 قطعة = 2 باليتة، ولو أقل من 600 = 2 باليتة) — وباقي التخانات 1 مم فأكبر (كل 500 قطعة = 2 باليتة، ولو أقل من 500 = 2 باليتة) — وتقدر تعدّل الرقم بإيدك عادي.',
        'لو العميل رجّع مع العربية طبالي قديمة (مثلاً رجّع 10 وخد 4 جديدة)، اكتب الرقمين في خانة «مسلم للعميل» و«مستلم من العميل» ← البرنامج هيخصم ويضيف تلقائياً في حساب العميل وخزنة الطبالي!',
        'اضغط «💾 حفظ وطباعة إذن السيارة» ← هيتخصم الشغل من المخزن ويتطبع الإذن فوراً.'
      ],
      example: 'مثال: عميل عليه 18 طبلية، جت عربيته رجّعت 10 وخدت 4 جديدة → البرنامج تلقائياً هيحسب عليه (18 + 4 − 10 = 12 طبلية = 6,000 ج.م) في حسابه فوراً بدون أي شغل يدوي!',
      jumpLabel: '🚀 افتح شاشة المخازن والطلبيات الجاهزة',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'إذن صرف وتحميل السيارة',
        pathText: 'القائمة الجانبية ← الاعتمادات ← تحميل سيارة',
        cardTitle: 'نموذج إذن صرف وتحميل سيارة',
        sidebarItems: [
          { label: '📦 المخازن والرصيد' },
          { label: '✅ الاعتمادات', active: true },
          { label: '⚙️ الإنتاج والتشغيل' }
        ],
        headerButtons: [
          { label: '🚚 إصدار إذن صرف وتحميل سيارة', target: true },
          { label: '🖨️ طباعة الإذن PDF' }
        ],
        fields: [
          { label: '📄 رقم الإذن الداخلي *', sample: 'مثال: 4521 (إجباري)', highlight: true },
          { label: '🪵 بالتات مسلمة (تلقائي)', sample: '4 بالتة (قابل للتعديل)', highlight: true },
          { label: '🪵↩️ بالتات مرتجعة من العميل', sample: '10 بالتة (تتخصم فوراً)', highlight: true },
          { label: '🚛 رقم السيارة والسائق', sample: '5986 — اسم السائق' }
        ],
        tip: 'لو العميل مش هيحمّل الطلبية كلها مرة واحدة، اكتب الكمية اللي اتمحّلت بس والباقي هيفضل متسجل «باقي طلبية قديمة/جارية» للعميل.'
      }
    },
    {
      id: 'pallet_deposit_vault',
      category: 'خزنة تأمين الطبالي',
      icon: '🛡️',
      color: '#7c3aed',
      roles: ['partner', 'admin_manager', 'accountant', 'accounts_manager'],
      title: 'كل حاجة عن «خزنة تأمين الطبالي المستقلة» (تحصيل، رد، استلام طبالي، فلاتر، تعديل)',
      shortDesc: 'خزنة مستقلة 100% طرف المدير الإداري عشان تعرف فيها كام ولمين وتاريخ الدفع والرد.',
      steps: [
        'ادخل من القائمة الجانبية على «🧾 عهدة المدير الإداري والحضور» ← اختار التبويب رقم 6 «🛡️ خزنة تأمين الطبالي» (أو من شاشة الحسابات اضغط «🛡️ فتح خزنة تأمين الطبالي»).',
        'فوق النموذج هتلاقي 4 أزرار سريعة: (📥 تحصيل تأمين جديد) — (⏮️ إضافة تأمين قديم) — (📤 رد تأمين جزئي/كلي) — (🪵↩️ رد/استلام طبالي من العميل بدون فلوس).',
        'ابحث باسم العميل أو المصنع في خانة البحث السريع (بتفهم الـ ة/ه والـ أ/ا تلقائياً)، ولما تختار العميل البرنامج هيحسبلك عدد الطبالي والمبلغ لوحده!',
        'لو عايز تعرف «في الخزنة كام ولمين الآن؟» اضغط زر الفلتر الأخضر «💰 في الخزنة الآن — لمين؟»، ولو عايز اللي عليهم طبالي بدون تأمين (زي مصنع الفنيه) اضغط «⚠️ طبالي بدون تأمين»، ولو عايز الكل اضغط «📋 الكل».',
        'قدام كل عميل في الجدول فيه زرار «🪵 رد/استلام طبالي» وزرار «✏️ تعديل الحساب» (للشركاء والمدير الإداري فقط) — والمحاسب ومدير الحسابات يقدروا يشوفوا ويطبعوا التقرير بس.'
      ],
      example: 'مثال: مصنع الفنيه عليه 12 طبلية بدون تأمين وبعت 5 طبالي → تضغط «🪵 رد/استلام طبالي» وتكتب 5 → حسابه ينزل لحظياً لـ 7 طبالي (3,500 ج.م).',
      jumpLabel: '🚀 افتح خزنة تأمين الطبالي الآن',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault')`,
      mockup: {
        screenTitle: 'عهدة وخزنة تأمين الطبالي (طرف المدير الإداري)',
        pathText: 'القائمة الجانبية ← عهدة المدير الإداري ← 🛡️ خزنة تأمين الطبالي',
        cardTitle: 'أزرار العمليات والفلاتر والطباعة',
        sidebarItems: [
          { label: '💰 الحسابات والعملاء' },
          { label: '🧾 عهدة المدير الإداري', active: true },
          { label: '📈 التقارير الشاملة' }
        ],
        subTabs: [
          { label: '🧾 العهدة الإدارية' },
          { label: '🕒 الحضور والرواتب' },
          { label: '🛡️ خزنة تأمين الطبالي', target: true }
        ],
        headerButtons: [
          { label: '📥 تحصيل تأمين جديد', target: true },
          { label: '🪵↩️ رد/استلام طبالي', target: true },
          { label: '💰 في الخزنة الآن — لمين؟', target: true },
          { label: '🖨️ PDF / 💬 واتساب' }
        ],
        fields: [
          { label: '🔍 بحث سريع عن العميل', sample: 'اكتب مثلاً: الفنيه أو فرج', highlight: true },
          { label: '🪵 عدد الطبالي', sample: 'يتحسب تلقائياً حسب العميل', highlight: true },
          { label: '💰 المبلغ (ج.م)', sample: '4 × 500 = 2,000 ج.م', highlight: true }
        ],
        tip: 'فلوس تأمين الطبالي مفصولة تماماً عن خزنة الحسابات وعن عهدة المصروفات الإدارية.'
      }
    },
    {
      id: 'merge_clients_and_quick_add',
      category: 'خزنة تأمين الطبالي',
      icon: '👑🔗',
      color: '#0f766e',
      roles: ['partner'],
      title: 'تكويد عميل جديد بسرعة + دمج كودين عميل في كود واحد (للشركاء فقط)',
      shortDesc: 'لو كوّدت عميل باسمه الشخصي في خزنة الطبالي وبعدين اتكوّد باسم شركته — ادمجهم في ثانية!',
      steps: [
        'لتكويد عميل جديد من جوه خزنة الطبالي: اضغط «👑➕ تكويد عميل / مصنع جديد»، اكتب اسمه وعدد طبالي سابقة وسعر الطبلية، وعلّم صح على «🛡️ سجل تأمين هذه الطبالي فوراً» لو دافع تأمينها.',
        'لو اكتشفت إن فيه عميل متكوّد بكودين (كود باسمه الشخصي في خزنة الطبالي وكود تاني باسم شركته): اضغط زر «👑🔗 دمج كودين عميل في كود واحد» (موجود في خزنة الطبالي وفي شاشة حسابات العملاء).',
        'اختار في الخانة الحمراء (🔴 الكود الفرعي اللي هيتنقل ويتحذف)، وفي الخانة الخضراء (🟢 الكود الأساسي بتاع الشركة اللي هيفضل).',
        'راجع المعاينة اللي هتظهرلك (إجمالي التأمين + الطبالي + الطلبيات بعد الدمج) واضغط «تأكيد الدمج» ← كل الحسابات هتتوحّد واسم الشخص هيتحفظ كاسم بديل يطلع في البحث دايماً!'
      ],
      example: 'مثال: كود CL-140 «أ. محمد علي» له 2,000 ج.م تأمين، وكود CL-118 «مصنع النور» عليه شغل → بالدمج يبقوا كود واحد CL-118 ولو بحثت بـ «محمد علي» أو «النور» يطلعلك نفس العميل.',
      jumpLabel: '🚀 افتح أداة دمج كودين عميل الآن',
      jumpJs: `openMergeClientsModal()`,
      mockup: {
        screenTitle: 'دمج كودين عميل في كود واحد',
        pathText: 'خزنة الطبالي أو حسابات العملاء ← 👑🔗 دمج كودين',
        cardTitle: 'شاشة الدمج والمعاينة الفورية (الشركاء فقط)',
        sidebarItems: [
          { label: '💰 الحسابات والعملاء', active: true },
          { label: '🧾 عهدة المدير الإداري' }
        ],
        headerButtons: [
          { label: '👑➕ تكويد عميل جديد' },
          { label: '👑🔗 دمج كودين عميل في كود واحد', target: true }
        ],
        fields: [
          { label: '🔴 1) الكود المكرر (يتحذف)', sample: '[CL-140] أ. محمد علي', highlight: true },
          { label: '🟢 2) الكود الأساسي (يفضل)', sample: '[CL-118] مصنع النور للأثاث', highlight: true }
        ],
        tip: 'الصلاحية دي للشركاء فقط (م. عبد المنعم و م. وهدان) ولا يمكن لأي موظف دمج أكواد.'
      }
    },
    {
      id: 'clients_debt_checks',
      category: 'الحسابات والعملاء',
      icon: '🤝',
      color: '#16a34a',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      title: 'حسابات العملاء، المديونية النهائية، الدفعات، والشيكات تحت التحصيل',
      shortDesc: 'إزاي تراجع مديونية أي عميل وتسجّل دفعة نقدية أو تحصل شيك من الشيكات تحت التحصيل.',
      steps: [
        'ادخل على «💰 الحسابات والمبيعات والعملاء» من القائمة الجانبية.',
        'قدام كل عميل هتلاقي عمود «المديونية النهائية» (بيجمع مديونية القشرة + قيمة الطبالي اللي بدون تأمين) وعمود «🪵 البالتات طرف العميل». أما فلوس التأمين النقدية فمكانها في خزنة الطبالي فقط.',
        'اضغط «📂 كشف الحساب» لفتح تفاصيل العميل كلها (طلبياته، فواتيره، دفعاته، شيكاته، وطباليّه) — وتحت كل جدول هتلاقي صف «📊 الإجمالي» محسوب تلقائياً.',
        'لتسجيل دفعة جديدة من العميل: اضغط «⚡ إجراءات العميل» ← «💵 تسجيل تحصيل دفعة مالية» واختار طريقة الدفع (خزنة / بنك / شيك).',
        'لو العميل مدّي شيك: بيفضل في جدول «📝 الشيكات تحت التحصيل» — ويوم ما يتصرف من البنك اضغط قدامه «✅ تم التحصيل» فيتخصم من مديونية العميل ويدخل البنك فوراً!'
      ],
      example: 'مثال: عميل عليه 50,000 قشرة و 6,000 طبالي بدون تأمين → المديونية النهائية تظهر 56,000 ج.م (ومكتوب تحتها بالتفصيل: قشرة 50,000 + طبالي 6,000).',
      jumpLabel: '🚀 افتح شاشة حسابات العملاء الآن',
      jumpJs: `setTab('accounting')`,
      mockup: {
        screenTitle: 'حسابات ومبيعات العملاء',
        pathText: 'القائمة الجانبية ← 💰 الحسابات والمبيعات والعملاء',
        cardTitle: 'جدول العملاء وصف الإجمالي',
        sidebarItems: [
          { label: '📊 لوحة القيادة' },
          { label: '💰 الحسابات والعملاء', active: true },
          { label: '📈 التقارير الشاملة' }
        ],
        headerButtons: [
          { label: '📂 كشف الحساب', target: true },
          { label: '⚡ إجراءات العميل ▾', target: true },
          { label: '⏳ أعمار الديون ▾' }
        ],
        fields: [
          { label: '🔍 بحث بالعميل أو الاسم البديل', sample: 'الكود / الاسم / التليفون' },
          { label: '💰 المديونية النهائية', sample: 'قشرة + طبالي بدون تأمين', highlight: true }
        ],
        tip: 'أي بحث في جدول العملاء بيحدّث صف «📊 الإجمالي» تحت الجدول لحظياً!'
      }
    },
    {
      id: 'bank_visa_customs',
      category: 'البنك والفيزا والتخليص الجمركي',
      icon: '🏦💳',
      color: '#1d4ed8',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'التحويلات البنكية الأونلاين + كارت فيزا البنك (خصم يوم 25) + كشف شركات التخليص الجمركي',
      shortDesc: 'إزاي تدخل أي تحويل أونلاين لم. عبد المنعم أو مصروف بفيزا الشركة وتطلع كشف حساب لشركة ريمارين أو غيرها.',
      steps: [
        'ادخل من القائمة الجانبية على «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← تبويب «📒 كشوف المتابعة» ← اختار «🏦 البنك والفيزا والتخليص الجمركي».',
        'لما تدفع حاجة بكارت فيزا البنك: اختار نوع العملية «💳 مشتريات / مصروفات بكارت الفيزا» ← بتتسجل كمصروف ومديونية فيزا **ومبتتخصمش من رصيد البنك الحي** لحد يوم سداد الفيزا (يوم 25 من الشهر).',
        'يوم 25 لما البنك يخصم قيمة الفيزا: اختار «🏦⬅️💳 سداد كارت الفيزا من حساب البنك» ← يتخصم من البنك ويصفّر الفيزا!',
        'لما م. عبد المنعم يحوّل فلوس أونلاين لشركة تخليص جمركي (زي شركة ريمارين) أو لأي مورد أو جهة: اختار «🌐 تحويل بنكي أونلاين صادر» وحدد الجهة (شركة تخليص جمركي ← ريمارين) ← تدخل فوراً في كشف حساب شركة التخليص!',
        'عشان تطلع كشف حساب لشركة التخليص الجمركي: انزل لقسم «🚢 شركات التخليص الجمركي» واضغط «📄 كشف حساب PDF» قدام اسم الشركة.'
      ],
      example: 'مثال: اشتريت قطع غيار بفيزا الشركة بـ 12,000 ج.م يوم 10 → تفضل في حساب الفيزا ومبتخصمش من البنك؛ ويوم 25 تسجل سداد الفيزا فتتخصم من البنك مظبوطة 100%.',
      jumpLabel: '🚀 افتح شاشة البنك والفيزا والتخليص الجمركي',
      jumpJs: `_followUpLedgerSubTab='bank_visa_customs'; openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'التحويلات البنكية والفيزا وشركات التخليص الجمركي',
        pathText: 'القائمة الجانبية ← مرتبات الإدارة والتعادل ← كشوف المتابعة ← البنك والفيزا',
        cardTitle: 'تسجيل تحويل أونلاين / فيزا / كشف التخليص',
        sidebarItems: [
          { label: '💰 الحسابات والعملاء' },
          { label: '🏦⚖️ الإدارة والتعادل', active: true },
          { label: '📈 التقارير الشاملة' }
        ],
        subTabs: [
          { label: '📒 كشوف المتابعة', target: true },
          { label: '🏦 البنك والفيزا والتخليص', target: true }
        ],
        headerButtons: [
          { label: '🌐 تحويل بنكي أونلاين', target: true },
          { label: '💳 مصروف بفيزا البنك', target: true },
          { label: '🚢 كشف شركة التخليص PDF' }
        ],
        fields: [
          { label: '📅 يوم خصم الفيزا الشهري', sample: 'يوم 25 (قابل للتعديل)', highlight: true },
          { label: '🚢 شركة التخليص الجمركي', sample: 'شركة ريمارين للتخليص الجمركي' }
        ],
        tip: 'المحاسب ومدير الحسابات والشركاء لهم صلاحية الإدخال، والشركاء فقط يقدروا يحذفوا أو يغيروا يوم خصم الفيزا.'
      }
    },
    {
      id: 'treasury_15days',
      category: 'الخزينة والعهد',
      icon: '🔐',
      color: '#059669',
      roles: ['partner', 'accountant', 'accounts_manager'],
      title: 'خزنة الحسابات وتقفيل الفترة كل 15 يوم',
      shortDesc: 'إزاي تسجل وارد ومنصرف خزينة الحسابات وتقفل كل فترة 15 يوم وتنقل الرصيد للفترة الجديدة.',
      steps: [
        'ادخل على «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← اختار «💰 خزينة الحسابات والتقفيل النصف شهري».',
        'سجل أي وارد (تحصيل عميل / تمويل من الشركاء) أو منصرف (مصروفات تشغيل / عهد) بالتاريخ والبيان ورقم الإيصال.',
        'كل 15 يوم (يوم 15 ويوم آخر الشهر): راجع الرصيد الفعلي في الدرج مع الرصيد الظاهر في البرنامج، واضغط «🔒 إقفال الفترة وترحيل الرصيد».',
        'البرنامج بيقفل الفترة برقم تسوية ثابت (زي AT-SET-001) ويرحّل الرصيد الختامي تلقائياً كرصيد افتتاحي للفترة الجديدة!'
      ],
      example: 'مثال: فترة 1–15 قفلت برصيد 65,853 ج.م → الفترة الجديدة 16–30 تبدأ تلقائياً بـ 65,853 ج.م رصيد افتتاحي.',
      jumpLabel: '🚀 افتح خزينة الحسابات الآن',
      jumpJs: `openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'خزينة الحسابات والتقفيل كل 15 يوم',
        pathText: 'القائمة الجانبية ← مرتبات الإدارة والتعادل ← كشوف المتابعة',
        cardTitle: 'سجل خزينة الحسابات والتسويات',
        sidebarItems: [
          { label: '💰 الحسابات والعملاء' },
          { label: '🏦⚖️ الإدارة والتعادل', active: true }
        ],
        headerButtons: [
          { label: '➕ إضافة حركة خزينة', target: true },
          { label: '🔒 تقفيل الفترة (15 يوم)', target: true },
          { label: '🖨️ طباعة التسوية PDF' }
        ],
        tip: 'تأمينات الطبالي لا تدخل خزينة الحسابات نهائياً — لها خزنتها المستقلة.'
      }
    },
    {
      id: 'admin_custody_attendance',
      category: 'الشؤون الإدارية والعمالة',
      icon: '🧾🕒',
      color: '#b45309',
      roles: ['partner', 'admin_manager', 'accounts_manager'],
      title: 'عهدة المصروفات الإدارية والهالك + شيت الحضور والانصراف والرواتب',
      shortDesc: 'إدارة مصروفات المصنع اليومية ومبيعات الهالك والسكراب وحضور وغياب وسلف العمالة.',
      steps: [
        'ادخل من القائمة الجانبية على «🧾 عهدة المدير الإداري والحضور».',
        'في تبويب «🧾 العهدة الإدارية»: سجل أي مبلغ مستلم للعهدة وأي مصروف إداري أو بيع هالك/سكراب، وتقدر تقفل العهدة في أي وقت وتطبع كشفها.',
        'في تبويب «🕒 شيت الحضور والانصراف»: علّم حضور وغياب وساعات الإضافي والتأخير والخصومات لكل عامل يوم بيوم — والبرنامج بيحسب صافي المستحق والراتب تلقائياً!',
        'في نهاية الشهر أو الأسبوع: اطبع كشف الرواتب أو ابعته واتساب مباشرة.'
      ],
      example: 'مثال: المدير الإداري استلم 10,000 ج.م عهدة وصرف 7,400 ج.م → يظهر فوراً المتبقي معاه 2,600 ج.م (منفصل تماماً عن خزنة تأمين الطبالي).',
      jumpLabel: '🚀 افتح شاشة العهدة الإدارية والحضور',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('custody')`,
      mockup: {
        screenTitle: 'عهدة المدير الإداري وشيت الحضور',
        pathText: 'القائمة الجانبية ← 🧾 عهدة المدير الإداري والحضور',
        cardTitle: 'تبويبات المدير الإداري',
        sidebarItems: [
          { label: '📦 المخازن والرصيد' },
          { label: '🧾 عهدة المدير الإداري', active: true }
        ],
        subTabs: [
          { label: '🧾 العهدة الإدارية', target: true },
          { label: '♻️ الهالك والسكراب' },
          { label: '🕒 شيت الحضور والرواتب', target: true },
          { label: '🛡️ خزنة الطبالي' }
        ],
        headerButtons: [
          { label: '➕ تسجيل مصروف / وارد', target: true },
          { label: '🖨️ طباعة الكشف PDF' }
        ],
        tip: 'مرتبات الإدارة العليا في شباك مستقل لمدير الحسابات والشركاء فقط.'
      }
    },
    {
      id: 'production_logs_redlight',
      category: 'الإنتاج والتشغيل',
      icon: '⚙️🔴',
      color: '#ea580c',
      roles: ['partner', 'operations_manager', 'warehouse_keeper'],
      title: 'حاويات الجذوع (واللمبة الحمراء) + تقشير القشرة وإنتاج الورديات + الصيانة',
      shortDesc: 'إزاي تتابع الجذوع من ساعة ما الحاوية توصل لحد ما تخلص تشغيل وتسجل إنتاج الوردية.',
      steps: [
        'ادخل من القائمة الجانبية على «⚙️ الإنتاج وخطوط القشرة».',
        'في قسم «🚢 حاويات الجذوع»: بتشوف كل حاوية وصلت وفيها كام جذع ومتر مكعب — وأول ما جذوع حاوية تخلص تشغيل بالكامل بتنور قدامها «🔴 لمبة حمراء» عشان الإدارة تعرف إن الحاوية انتهت وتقفل تكلفتها.',
        'لتسجيل إنتاج اليوم: اضغط «➕ تسجيل إنتاج وردية قشرة»، اختار النوع والتخانة والمقاس وعدد القطع المنتجة ← بتتضاف تلقائياً في رصيد المخزن الرئيسي!',
        'لمتابعة الخامات والمستهلكات أو الصيانة: استخدم أزرار «🧪 صرف خامات» و«🔧 سجل الصيانة وقطع الغيار» من نفس الشاشة.'
      ],
      example: 'مثال: الوردية طلّعت 1,200 قطعة قشرة زان 0.6 مم → بمجرد الحفظ تزيد فوراً في رصيد المخزن عند أمين المخزن وتظهر في تقرير الإنتاج اليومي.',
      jumpLabel: '🚀 افتح شاشة الإنتاج والتشغيل الآن',
      jumpJs: `setTab('production')`,
      mockup: {
        screenTitle: 'الإنتاج وخطوط تقشير القشرة وحاويات الجذوع',
        pathText: 'القائمة الجانبية ← ⚙️ الإنتاج وخطوط القشرة',
        cardTitle: 'متابعة الحاويات وتسجيل الورديات',
        sidebarItems: [
          { label: '📦 المخازن والرصيد' },
          { label: '⚙️ الإنتاج والتشغيل', active: true }
        ],
        headerButtons: [
          { label: '➕ تسجيل إنتاج وردية', target: true },
          { label: '🚢 حاويات الجذوع 🔴', target: true },
          { label: '🔧 الصيانة والخامات' }
        ],
        tip: 'مدير التشغيل وأمين المخزن بيتعاملوا بالكميات والأمتار والقطع فقط بدون ظهور أسعار البيع أو التكاليف المالية.'
      }
    },
    {
      id: 'partner_custody_breakeven',
      category: 'الشركاء والتكاليف والربحية',
      icon: '👤🤝',
      color: '#9333ea',
      roles: ['partner', 'accounts_manager'],
      title: 'تسويات عهد الشركاء (م. عبد المنعم / م. وهدان) + نقطة التعادل وتكلفة الجذوع',
      shortDesc: 'متابعة كل جنيه دفعه أو سحبه أي شريك، ومعرفة المصنع بيكسب كام بالضبط وتكلفة المتر المكعب.',
      steps: [
        'لعهد الشركاء: من «💰 الحسابات والمبيعات» اضغط زر «👤🤝 تسويات عهد الشركاء (م. عبدالمنعم / م. وهدان)» ← تسجل أي مبلغ دفعه الشريك للمصنع أو لشركة التخليص الجمركي أو استلمه.',
        'لنقطة التعادل ومرتبات الإدارة: من القائمة الجانبية اضغط «🏦⚖️ مرتبات الإدارة والعمالة والتعادل» ← يحسبلك المصروفات الثابتة والمصنع محتاج يبيع كام قطعة/متر عشان يغطي مصاريفه ويبدأ يكسب.',
        'لتكلفة رسائل الجذوع وخشب الحريق: من القائمة الجانبية اضغط «🔥🚢 تكلفة رسائل الجذوع وخشب الحريق / م³» ← تشوف تكلفة كل حاوية ورسالة بالجنيه والدولار والتخليص والنقل.'
      ],
      example: 'مثال: م. عبد المنعم حوّل 500,020 ج.م لشركة ريمارين للتخليص الجمركي → بتظهر في عهدة م. عبد المنعم وفي نفس الوقت في كشف حساب شركة ريمارين تلقائياً!',
      jumpLabel: '🚀 افتح شباك عهد الشركاء الآن',
      jumpJs: `openPartnerCustodyStandaloneModal()`,
      mockup: {
        screenTitle: 'عهد الشركاء ونقطة التعادل وتكلفة الرسائل',
        pathText: 'الحسابات ← عهد الشركاء | القائمة ← الإدارة والتعادل',
        cardTitle: 'شاشات الرقابة المالية العليا',
        sidebarItems: [
          { label: '💰 الحسابات والعملاء', active: true },
          { label: '🏦⚖️ الإدارة والتعادل' },
          { label: '🔥🚢 تكلفة رسائل الجذوع' }
        ],
        headerButtons: [
          { label: '👤🤝 تسويات عهد الشركاء', target: true },
          { label: '⚖️ نقطة التعادل والربحية', target: true }
        ],
        tip: 'عهد الشركاء وتكلفة شراء الجذوع مقفولة على الشركاء ومدير الحسابات فقط.'
      }
    },
    {
      id: 'chat_customizer_backup',
      category: 'التواصل والإعدادات والأمان',
      icon: '💬🎨',
      color: '#4f46e5',
      roles: ['partner', 'accounts_manager', 'accountant', 'admin_manager', 'warehouse_keeper', 'operations_manager', 'reserve_user'],
      title: 'الشات والمهام بين الموظفين + تغيير الخطوط والألوان + النسخ الاحتياطي',
      shortDesc: 'ابعت مهام داخلية لأي موظف، وغيّر شكل ولون وخط البرنامج على ذوقك.',
      steps: [
        'الشات والمهام: من القائمة الجانبية اضغط «💬 الشات والمهام بين الحسابات» (أو الزرار العائم تحت) ← تقدر تبعت رسالة أو مهمة محددة لموظف وتعرف لما يخلصها.',
        'تخصيص الشكل والخطوط والأصوات: من الشريط العلوي اضغط زر «🎨 تخصيص المظهر» ← اختار من 23 خط عربي و 12 ثيم (فاتح/داكن/ذهبي/فضائي) + ترتيب القائمة الجانبية — والشركاء يقدروا يعمموا الشكل على كل الموظفين بضغطة!',
        'للشركاء فقط (الأمان والصلاحيات): من «🔧 الأصناف والـ 8 مستخدمين» تقدر تعدل صلاحيات أي موظف أو تغير الباسورد أو تعمل نسخة احتياطية شاملة لكل بيانات المصنع.'
      ],
      example: 'مثال: عايز تكبّر الخط أو تخلي الثيم داكن لراحة العين → اضغط «🎨» فوق واختار خط Cairo أو Tajawal وثيم «المحيط العميق» ويتحفظ لحسابك فوراً.',
      jumpLabel: '🚀 افتح الشات والمهام الآن',
      jumpJs: `setTab('chat')`,
      mockup: {
        screenTitle: 'الشات والمهام وتخصيص المظهر',
        pathText: 'القائمة الجانبية ← 💬 الشات والمهام | الشريط العلوي ← 🎨',
        cardTitle: 'التواصل الداخلي وتخصيص الواجهة',
        sidebarItems: [
          { label: '💬 الشات والمهام', active: true },
          { label: '🔧 الأصناف والمستخدمين' },
          { label: '📖 دليل الاستخدام' }
        ],
        headerButtons: [
          { label: '💬 إرسال مهمة لموظف', target: true },
          { label: '🎨 تخصيص المظهر والخطوط', target: true }
        ],
        tip: 'لو لاحظت أي تحديث جديد للبرنامج، اضغط Ctrl + F5 مرة واحدة على الكمبيوتر (أو اعمل سحب لتحديث الصفحة على الموبايل).'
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
      where: 'القائمة الجانبية ← 💰 الحسابات والعملاء ← اضغط «📂 كشف الحساب» قدام اسم العميل ← فوق هتلاقي «📤 طباعة وواتساب ▾»',
      howToSend: 'اختار «🖨️ طباعة مباشرة» أو «🖼️ إرسال واتساب صورة» (ممتازة للعميل على الموبايل) أو «📄 إرسال واتساب PDF» (للمراجعة الرسمية) — ورقم تليفون العميل بيتملّى تلقائياً!',
      jumpLabel: '🚀 افتح شاشة العملاء',
      jumpJs: `setTab('accounting')`,
      mockup: {
        screenTitle: 'إرسال كشف حساب عميل واتساب أو PDF',
        pathText: 'الحسابات ← 📂 كشف الحساب ← 📤 طباعة وواتساب',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [
          { label: '📂 كشف الحساب' },
          { label: '🖼️ واتساب صورة', target: true },
          { label: '📄 واتساب PDF', target: true },
          { label: '🖨️ طباعة' }
        ],
        tip: 'تقدر تختار إرسال «كشف الحساب الكامل» أو «الطلبيات فقط» أو «الشيكات فقط» من جوه شاشة العميل.'
      }
    },
    {
      id: 'rep_all_clients',
      icon: '🤝',
      title: '2) كشف حسابات جميع العملاء والمديونيات الإجمالية',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      where: 'القائمة الجانبية ← 💰 الحسابات والعملاء ← أعلى الجدول اضغط زر «📤 طباعة ومشاركة كشف العملاء ▾»',
      howToSend: 'يفتحلك شباك فيه 3 اختيارات جاهزة: طباعة PDF، إرسال واتساب صورة، أو إرسال واتساب PDF شامل صف الإجمالي.',
      jumpLabel: '🚀 افتح واطبع كشف كل العملاء',
      jumpJs: `if(typeof openPrintShareWindowByKey==='function'&&typeof printAllClientsAccountingReportPdf==='function'){registerPrintShareAction('ug_all_cl','كشف حسابات جميع العملاء',printAllClientsAccountingReportPdf);openPrintShareWindowByKey('ug_all_cl');}else{setTab('accounting');}`,
      mockup: {
        screenTitle: 'كشف جميع العملاء والمديونيات',
        pathText: 'الحسابات ← 📤 طباعة ومشاركة كشف العملاء ▾',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [{ label: '📤 طباعة ومشاركة كشف العملاء ▾', target: true }]
      }
    },
    {
      id: 'rep_pallet_vault',
      icon: '🛡️',
      title: '3) تقرير خزنة تأمين الطبالي وطبالي العملاء (شامل أو بفلتر أو لعميل واحد)',
      roles: ['partner', 'admin_manager', 'accountant', 'accounts_manager'],
      where: 'عهدة المدير الإداري ← تبويب «🛡️ خزنة تأمين الطبالي» ← أعلى الشاشة (أو زر «💬 واتساب» قدام كل عميل)',
      howToSend: 'الأول اختار الفلتر اللي عايزه («📋 الكل» أو «💰 في الخزنة الآن — لمين؟» أو «⚠️ طبالي بدون تأمين» أو عميل محدد)، وبعدين اضغط «🖨️ طباعة التقرير PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF» — التقرير بيتطبع حسب الفلتر اللي إنت واقف عليه بالظبط!',
      jumpLabel: '🚀 افتح خزنة تأمين الطبالي',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('pallet_deposit_vault')`,
      mockup: {
        screenTitle: 'طباعة وإرسال تقرير خزنة تأمين الطبالي',
        pathText: 'عهدة المدير الإداري ← 🛡️ خزنة تأمين الطبالي ← أزرار الطباعة والواتساب',
        sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }],
        subTabs: [{ label: '🛡️ خزنة تأمين الطبالي', target: true }],
        headerButtons: [
          { label: '🖨️ طباعة التقرير PDF', target: true },
          { label: '🖼️ واتساب صورة', target: true },
          { label: '📄 واتساب PDF', target: true }
        ],
        tip: 'لو عايز تبعت لعميل واحد كشف طباليّه بس، اضغط زر «💬 واتساب» الأخضر الصغير اللي قدام اسمه في الجدول.'
      }
    },
    {
      id: 'rep_car_dispatch',
      icon: '🚚',
      title: '4) إذن صرف وتحميل السيارة (برقم الإذن الداخلي وعدد البالتات)',
      roles: ['partner', 'admin_manager', 'warehouse_keeper', 'accountant', 'accounts_manager'],
      where: 'المخازن أو الاعتمادات ← الطلبية المنصرفة ← زر «🖨️ طباعة إذن السيارة» أو «💬 واتساب»',
      howToSend: 'بعد حفظ إذن السيارة بيتطبع فوراً تلقائياً، وتقدر ترجع تطبع أي إذن سابق أو تبعته صورة واتساب للعميل أو للسائق في أي وقت.',
      jumpLabel: '🚀 افتح المخازن وأذون السيارات',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'طباعة وإرسال إذن السيارة',
        pathText: 'المخازن / الاعتمادات ← إذن صرف السيارة ← طباعة / واتساب',
        sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }],
        headerButtons: [{ label: '🖨️ طباعة إذن السيارة', target: true }, { label: '🖼️ واتساب صورة', target: true }]
      }
    },
    {
      id: 'rep_warehouse_stock',
      icon: '📦',
      title: '5) تقرير جرد وأرصدة المخزن الرئيسي (القشرة بالتخانات والمقاسات)',
      roles: ['partner', 'warehouse_keeper', 'admin_manager', 'operations_manager', 'accounts_manager', 'accountant', 'reserve_user'],
      where: 'القائمة الجانبية ← 📦 المخازن والرصيد (أو 📈 التقارير الشاملة ← جرد المخزن)',
      howToSend: 'اضغط «🖨️ طباعة جرد المخزن PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF» (يظهر لأمين المخزن بالكميات فقط، وللإدارة بالكميات والقيمة).',
      jumpLabel: '🚀 افتح شاشة جرد المخزن',
      jumpJs: `setTab('warehouses')`,
      mockup: {
        screenTitle: 'تقرير جرد المخزن الرئيسي',
        pathText: 'القائمة الجانبية ← 📦 المخازن والرصيد ← طباعة / واتساب',
        sidebarItems: [{ label: '📦 المخازن والرصيد', active: true }],
        headerButtons: [{ label: '🖨️ طباعة جرد المخزن PDF', target: true }, { label: '📄 واتساب PDF', target: true }]
      }
    },
    {
      id: 'rep_treasury_settlement',
      icon: '🔐',
      title: '6) كشف تقفيل خزنة الحسابات (كل 15 يوم)',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: 'القائمة الجانبية ← 🏦⚖️ مرتبات الإدارة والتعادل ← كشوف المتابعة ← خزنة الحسابات',
      howToSend: 'تقدر تطبع كشف الفترة المفتوحة الآن أو أي تسوية مقفولة سابقة (زي AT-SET-001) PDF أو تبعتها واتساب للشركاء.',
      jumpLabel: '🚀 افتح خزنة الحسابات',
      jumpJs: `openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'تقرير تقفيل خزنة الحسابات',
        pathText: 'الإدارة والتعادل ← كشوف المتابعة ← خزنة الحسابات ← طباعة PDF',
        sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }],
        headerButtons: [{ label: '🖨️ طباعة كشف التسوية PDF', target: true }, { label: '💬 واتساب', target: true }]
      }
    },
    {
      id: 'rep_admin_custody_payroll',
      icon: '🧾',
      title: '7) كشف عهدة المدير الإداري + كشف الحضور والرواتب',
      roles: ['partner', 'admin_manager', 'accounts_manager'],
      where: 'القائمة الجانبية ← 🧾 عهدة المدير الإداري والحضور ← تبويب العهدة أو تبويب الحضور والرواتب',
      howToSend: 'في كل تبويب هتلاقي فوق زرار «🖨️ طباعة PDF» و «💬 واتساب» لإرسال كشف العهدة أو كشف رواتب العمال جاهزاً للإدارة.',
      jumpLabel: '🚀 افتح العهدة الإدارية والرواتب',
      jumpJs: `openAdminCustodyAndTimesheetWindowModal('custody')`,
      mockup: {
        screenTitle: 'تقرير العهدة الإدارية وكشف الرواتب',
        pathText: 'عهدة المدير الإداري ← العهدة أو الحضور ← طباعة / واتساب',
        sidebarItems: [{ label: '🧾 عهدة المدير الإداري', active: true }],
        headerButtons: [{ label: '🖨️ طباعة الكشف PDF', target: true }, { label: '💬 إرسال واتساب', target: true }]
      }
    },
    {
      id: 'rep_bank_customs',
      icon: '🏦',
      title: '8) كشف البنك والتحويلات الأونلاين والفيزا + كشف شركة التخليص الجمركي',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: 'الإدارة والتعادل ← كشوف المتابعة ← 🏦 البنك والفيزا والتخليص الجمركي',
      howToSend: 'أعلى القسم فيه زر «🖨️ طباعة كشف البنك والفيزا PDF»، وفي جدول شركات التخليص (زي ريمارين) قدام كل شركة زر «📄 كشف حساب PDF» مستقل ليها لوحدها.',
      jumpLabel: '🚀 افتح كشوف البنك والتخليص الجمركي',
      jumpJs: `_followUpLedgerSubTab='bank_visa_customs'; openAccountsManagerBreakEvenWindowModal('followup_ledgers')`,
      mockup: {
        screenTitle: 'كشوف البنك والفيزا والتخليص الجمركي',
        pathText: 'الإدارة والتعادل ← كشوف المتابعة ← البنك والفيزا والتخليص',
        sidebarItems: [{ label: '🏦⚖️ الإدارة والتعادل', active: true }],
        headerButtons: [{ label: '🖨️ كشف البنك والفيزا PDF', target: true }, { label: '🚢 كشف ريمارين PDF', target: true }]
      }
    },
    {
      id: 'rep_checks',
      icon: '📝',
      title: '9) كشف الشيكات تحت التحصيل والمحصلة',
      roles: ['partner', 'accountant', 'accounts_manager', 'reserve_user'],
      where: 'الحسابات والعملاء ← انزل لبطاقة «📝 سجل الشيكات تحت التحصيل»',
      howToSend: 'هتلاقي التلات زراير جنب بعض: «🖨️ طباعة سجل الشيكات PDF» + «🖼️ واتساب صورة» + «📄 واتساب PDF».',
      jumpLabel: '🚀 افتح شاشة الشيكات',
      jumpJs: `setTab('accounting')`,
      mockup: {
        screenTitle: 'تقرير الشيكات تحت التحصيل',
        pathText: 'الحسابات والعملاء ← سجل الشيكات تحت التحصيل',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [{ label: '🖨️ طباعة PDF', target: true }, { label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }]
      }
    },
    {
      id: 'rep_daily_weekly_profit',
      icon: '📈',
      title: '10) تقرير المصنع اليومي والأسبوعي والشهري + الربحية الشاملة',
      roles: ['partner', 'accounts_manager', 'accountant', 'reserve_user'],
      where: 'القائمة الجانبية ← 📈 التقارير الشاملة والربحية',
      howToSend: 'اختار الفترة (يومي / أسبوعي / شهري / مخصص) واضغط «🖨️ طباعة التقرير PDF» أو «🖼️ واتساب صورة» أو «📄 واتساب PDF» — يجمعلك الإنتاج والمبيعات والتحصيل والمصروفات والأرباح في تقرير واحد أنيق.',
      jumpLabel: '🚀 افتح شاشة التقارير الشاملة',
      jumpJs: `setTab('reports')`,
      mockup: {
        screenTitle: 'التقارير الشاملة واليومي والأسبوعي والربحية',
        pathText: 'القائمة الجانبية ← 📈 التقارير الشاملة والربحية',
        sidebarItems: [{ label: '📈 التقارير الشاملة', active: true }],
        headerButtons: [{ label: '📅 يومي / أسبوعي / شهري' }, { label: '🖨️ PDF', target: true }, { label: '🖼️ واتساب صورة', target: true }, { label: '📄 واتساب PDF', target: true }]
      }
    },
    {
      id: 'rep_partner_custody',
      icon: '👤🤝',
      title: '11) كشف تسويات عهد الشركاء (م. عبد المنعم / م. وهدان)',
      roles: ['partner', 'accounts_manager'],
      where: 'الحسابات والعملاء ← زر «👤🤝 تسويات عهد الشركاء» ← داخل الشباك اختار الشريك واضغط طباعة / واتساب',
      howToSend: 'تقدر تطبع كشف عهدة م. عبد المنعم لوحده أو م. وهدان لوحده أو الكل PDF وتبعته واتساب.',
      jumpLabel: '🚀 افتح عهد الشركاء',
      jumpJs: `openPartnerCustodyStandaloneModal()`,
      mockup: {
        screenTitle: 'كشف عهد الشركاء',
        pathText: 'الحسابات ← 👤🤝 تسويات عهد الشركاء ← طباعة / واتساب',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [{ label: '👤🤝 عهد الشركاء' }, { label: '🖨️ طباعة الكشف PDF', target: true }, { label: '💬 واتساب', target: true }]
      }
    },
    {
      id: 'rep_quotations',
      icon: '📄',
      title: '12) طباعة وإرسال عرض سعر رسمي للعميل',
      roles: ['partner', 'accountant', 'accounts_manager'],
      where: 'الحسابات والعملاء ← شباك العمليات المالية ← «📄 عروض الأسعار» (أو من شاشة الوصول السريع)',
      howToSend: 'تختار الأصناف والأسعار ومدة الصلاحية وتضغط «🖨️ طباعة عرض السعر PDF» أو «💬 إرسال واتساب للعميل» بلوجو وختم المصنع.',
      jumpLabel: '🚀 افتح عروض الأسعار الآن',
      jumpJs: `if(typeof openQuotationsModal==='function'){openQuotationsModal();}else{setTab('accounting');}`,
      mockup: {
        screenTitle: 'إصدار وإرسال عرض سعر للعميل',
        pathText: 'الحسابات ← عروض الأسعار ← طباعة / واتساب',
        sidebarItems: [{ label: '💰 الحسابات والعملاء', active: true }],
        headerButtons: [{ label: '➕ عرض سعر جديد' }, { label: '🖨️ PDF رسمي', target: true }, { label: '💬 واتساب للعميل', target: true }]
      }
    }
  ];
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
  const topics = getAllUserGuideTopics().filter(t => t.roles.includes(roleKey));
  const reports = getAllUserGuideReports().filter(r => r.roles.includes(roleKey));
  const factoryName = state?.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';

  return `
    <div style="border:2.5px solid #000;padding:18px;font-family:'Cairo',sans-serif;direction:rtl;background:#fff;color:#000;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px;">
        <div>
          <h1 style="margin:0;font-size:19px;font-weight:900;">${factoryName}</h1>
          <h2 style="margin:4px 0 0;font-size:15px;color:${meta.color};">📖 دليل الاستخدام المبسط — ${meta.icon} ${meta.label}</h2>
          <div style="font-size:12px;color:#334155;margin-top:3px;">${meta.summary}</div>
        </div>
        ${typeof getPrintTopLeftLogoHtml === 'function' ? getPrintTopLeftLogoHtml(`<div style="border:1.5px solid #000;padding:4px 10px;border-radius:6px;font-size:11.5px;"><strong>الدور:</strong> ${meta.label}<br/><strong>التاريخ:</strong> ${typeof todayStr === 'function' ? todayStr() : ''}</div>`) : ''}
      </div>

      ${roleKey === 'partner' ? `
        <div style="border:1.5px solid #d97706;background:#fffbeb;padding:10px 12px;border-radius:8px;margin-bottom:14px;">
          <h3 style="margin:0 0 6px;font-size:14px;color:#b45309;">☀️ روتين المراجعة اليومية والأسبوعية للشركاء:</h3>
          <div style="font-size:12px;line-height:1.6;">
            <strong>كل يوم الصبح (دقيقتين):</strong> 1) مراجعة «🚨 الموافقات المتأخرة» للاعتماد التنفيذي — 2) رصيد الخزن الثلاثة (خزنة الحسابات + عهدة المدير الإداري + خزنة تأمين الطبالي) — 3) رصيد البنك والفيزا (خصوصاً قبل يوم 25) — 4) حركة الطبالي مع السيارات — 5) حاويات الجذوع اللي نوّرت لمبة حمراء.<br/>
            <strong>كل أسبوع (5 دقائق):</strong> 1) مراجعة تقفيل خزينة الـ 15 يوم — 2) مراجعة أعمار الديون وجدول التحصيل (المتأخرين +21 يوم) — 3) التقرير الأسبوعي ونقطة التعادل — 4) كشف شركات التخليص الجمركي — 5) حفظ نسخة احتياطية.
          </div>
        </div>
      ` : ''}

      <h3 style="margin:0 0 8px;font-size:14.5px;border-bottom:1.5px solid #000;padding-bottom:4px;">📚 أولاً: شرح الشاشات والخطوات اليومية (${topics.length} موضوع):</h3>
      ${topics.map((t, idx) => `
        <div style="border:1px solid #94a3b8;border-radius:8px;padding:9px 11px;margin-bottom:9px;page-break-inside:avoid;">
          <div style="font-weight:900;font-size:13px;color:${t.color};margin-bottom:4px;">${idx + 1}. ${t.icon} ${t.title}</div>
          <div style="font-size:11.5px;color:#475569;margin-bottom:5px;"><strong>المسار في البرنامج:</strong> ${t.mockup?.pathText || ''}</div>
          <ol style="margin:0 0 5px 0;padding-right:18px;font-size:12px;line-height:1.55;">
            ${t.steps.map(st => `<li>${st}</li>`).join('')}
          </ol>
          <div style="background:#f8fafc;border-right:3px solid ${t.color};padding:4px 8px;font-size:11.5px;"><strong>💡 مثال عملي:</strong> ${t.example}</div>
        </div>
      `).join('')}

      <h3 style="margin:14px 0 8px;font-size:14.5px;border-bottom:1.5px solid #000;padding-bottom:4px;">📤 ثانياً: دليل طباعة وإرسال كل تقرير على حدة (PDF وواتساب — ${reports.length} تقرير):</h3>
      <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
        <thead>
          <tr style="background:#e2e8f0;">
            <th style="border:1px solid #000;padding:5px;width:26%;">اسم التقرير</th>
            <th style="border:1px solid #000;padding:5px;width:32%;">توصله إزاي؟ (الشاشة ← الزرار)</th>
            <th style="border:1px solid #000;padding:5px;width:42%;">طريقة الطباعة وإرسال الواتساب</th>
          </tr>
        </thead>
        <tbody>
          ${reports.map(r => `
            <tr>
              <td style="border:1px solid #000;padding:5px;font-weight:800;">${r.icon} ${r.title}</td>
              <td style="border:1px solid #000;padding:5px;">${r.where}</td>
              <td style="border:1px solid #000;padding:5px;">${r.howToSend}</td>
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

  const topics = getAllUserGuideTopics().filter(t => t.roles.includes(activeRoleKey));
  const reports = getAllUserGuideReports().filter(r => r.roles.includes(activeRoleKey));
  const qNorm = _normalizeGuideAr(_userGuideSearchQuery);

  const workflowSteps = [
    { step: '1', label: 'العميل يطلب شغل', owner: 'المحاسب / الشركاء', active: ['partner', 'accountant', 'accounts_manager'].includes(activeRoleKey) },
    { step: '2', label: 'اعتماد تنفيذي', owner: 'الشركاء فقط 👑', active: activeRoleKey === 'partner' },
    { step: '3', label: 'إنتاج وتقشير الجذوع', owner: 'مدير التشغيل ⚙️', active: ['partner', 'operations_manager'].includes(activeRoleKey) },
    { step: '4', label: 'تحميل السيارة والبالتات', owner: 'أمين المخزن / المدير الإداري 🚚', active: ['partner', 'warehouse_keeper', 'admin_manager'].includes(activeRoleKey) },
    { step: '5', label: 'تحصيل الفلوس وتأمين الطبالي', owner: 'المحاسب / المدير الإداري 💰', active: ['partner', 'accountant', 'accounts_manager', 'admin_manager'].includes(activeRoleKey) }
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
                  دليل استخدام نظام مصنع العاصمة (بالعامية المصرية البسيطة)
                </h2>
                <div style="font-size:0.84rem;font-weight:900;color:${meta.color};margin-top:2px;">
                  ${meta.icon} الدليل المخصص لحساب: ${meta.label}
                </div>
              </div>
            </div>
            <p style="margin:8px 0 0;font-size:0.84rem;color:var(--text-main);line-height:1.55;font-weight:700;">
              ${meta.summary}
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
              👑 ميزة للشركاء فقط — استعرض أو اطبع أو ابعت دليل أي وظيفة تانية في المصنع:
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
          <input id="ug-search-input" type="text" class="form-control" value="${String(_userGuideSearchQuery).replace(/"/g, '&quot;')}" placeholder="🔍 ابحث بسرعة في الدليل... (مثلاً: طبالي، فيزا، إذن سيارة، دمج، واتساب، شيك، تقفيل، جمركي)" oninput="filterUserGuideLive(this.value)" style="flex:1;min-width:250px;border:2px solid #0284c7;font-weight:800;" />
          <span style="font-size:0.78rem;font-weight:800;color:var(--text-muted);">
            📚 ${topics.length} شرح تفاعلي | 📤 ${reports.length} تقرير للطباعة والواتساب
          </span>
        </div>
      </div>

      <!-- Workflow Map -->
      <div class="card" style="margin-bottom:0;padding:12px 14px;">
        <div style="font-weight:900;font-size:0.9rem;color:var(--text-main);margin-bottom:8px;">
          🗺️ خريطة الشغل في المصنع (دورك مُعلّم بالأخضر):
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
                <li>راجع <strong>أذون السيارات والطبالي</strong> الخارجة والراجعة النهارده.</li>
                <li>شوف لو فيه حاوية جذوع نوّرت <strong>🔴 لمبة حمراء</strong> (يعني خلصت تشغيل وجاهزة لتقفيل تكلفتها).</li>
              </ol>
            </div>
            <div style="background:var(--bg-card);border:1.5px solid #0284c7;border-radius:10px;padding:11px 13px;">
              <div style="font-weight:900;color:#0369a1;font-size:0.88rem;margin-bottom:6px;">📅 كل أسبوع / كل 15 يوم (5 دقائق):</div>
              <ol style="margin:0;padding-right:18px;font-size:0.82rem;line-height:1.75;font-weight:700;">
                <li>راجع <strong>تقفيل خزنة الحسابات كل 15 يوم</strong> وطابق الرقم مع الفلوس الفعلية في الدرج.</li>
                <li>افتح <strong>«⏳ أعمار الديون وجدول التحصيل الذكي»</strong> وشوف مين متأخر في الدفع أكتر من 21 يوم.</li>
                <li>بص على <strong>التقرير الأسبوعي والربحية ونقطة التعادل</strong> من «📈 التقارير الشاملة».</li>
                <li>راجع <strong>كشف شركات التخليص الجمركي</strong> (زي ريمارين) والتحويلات البنكية الأونلاين.</li>
                <li>اعمل <strong>نسخة احتياطية</strong> من الإعدادات عشان بياناتك تبقى في أمان 100%.</li>
              </ol>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- Section 1: Interactive Step-by-Step Topic Cards -->
      <div>
        <div style="font-weight:900;font-size:0.98rem;color:var(--text-main);margin-bottom:8px;">
          📚 أولاً: إزاي تستخدم كل شاشة خطوة بخطوة (اضغط «👁️ ورّيني شكل الشاشة» عشان تحفظ مكان الزرار):
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${topics.map((t, idx) => {
            const hay = `${t.category} ${t.title} ${t.shortDesc} ${t.steps.join(' ')} ${t.example} ${t.mockup?.pathText || ''}`;
            const isVis = !qNorm || _normalizeGuideAr(hay).includes(qNorm);
            const mockupOpen = _userGuideShowAllMockups || Boolean(_userGuideExpandedCards[t.id]);
            return `
              <div class="card" data-ug-card="1" data-ug-hay="${String(hay).replace(/"/g, '&quot;')}" style="margin-bottom:0;border-right:5px solid ${t.color};display:${isVis ? '' : 'none'};">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                  <div>
                    <span class="badge" style="background:${t.color};color:#fff;font-size:0.7rem;margin-bottom:4px;">${t.category}</span>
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
                  ${t.steps.map(st => `<li>${st}</li>`).join('')}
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
            📤 ثانياً: دليل طباعة وإرسال كل تقرير على حدة (PDF + واتساب صورة + واتساب PDF)
          </div>
          <div style="font-size:0.8rem;color:var(--text-muted);font-weight:700;margin-top:3px;">
            💡 <strong>الفرق السريع:</strong> زرار <strong>«🖼️ واتساب صورة»</strong> بيبعت التقرير كصورة واضحة تتفتح فوراً على موبايل العميل أو الشريك — وزرار <strong>«📄 واتساب PDF»</strong> بيبعته كملف رسمي ممتاز للطباعة والأرشيف — وزرار <strong>«🖨️ طباعة»</strong> بيطبعه على الطابعة مباشرة.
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
        ❌ مفيش موضوع مطابق لكلمة البحث — جرّب كلمة تانية زي: «طبالي» أو «فيزا» أو «واتساب» أو «سيارة» أو «شيك».
      </div>
    </div>
  `;
}
