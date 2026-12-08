/* ============================================================================
   UI CUSTOMIZER, COSMIC SPACE THEME, LAYOUT ORDERING & TYPING SOUND ENGINE (v196)
   - Zero-lag CSS variables + lazy Google Font loader + single shared Web Audio API context
   - Supports BOTH per-user/device customization AND Partner company-wide broadcast
   ============================================================================ */

const UI_PREFS_STORAGE_PREFIX = 'al_asimah_ui_prefs_v1_';

const UI_FONT_CATALOG = [
  // خطوط إدارية وعصرية ممتازة للجداول والأرقام
  { key: 'cairo', cat: 'modern', label: 'Cairo (الافتراضي الرسمي)', family: "'Cairo', system-ui, -apple-system, sans-serif", googleSpec: '' },
  { key: 'alexandria', cat: 'modern', label: 'Alexandria (مصري عصري فخم)', family: "'Alexandria', 'Cairo', system-ui, sans-serif", googleSpec: 'Alexandria:wght@500;600;700;800' },
  { key: 'tajawal', cat: 'modern', label: 'Tajawal (عصري وناعم للعين)', family: "'Tajawal', 'Cairo', system-ui, sans-serif", googleSpec: 'Tajawal:wght@500;700;800;900' },
  { key: 'almarai', cat: 'modern', label: 'Almarai (هندسي واضح للأرقام)', family: "'Almarai', 'Cairo', system-ui, sans-serif", googleSpec: 'Almarai:wght@400;700;800' },
  { key: 'ibm_plex', cat: 'modern', label: 'IBM Plex Arabic (احترافي رسمي)', family: "'IBM Plex Sans Arabic', 'Cairo', system-ui, sans-serif", googleSpec: 'IBM+Plex+Sans+Arabic:wght@500;600;700' },
  { key: 'readex', cat: 'modern', label: 'Readex Pro (حديث ومريح للقراءة)', family: "'Readex Pro', 'Cairo', system-ui, sans-serif", googleSpec: 'Readex+Pro:wght@500;600;700' },
  { key: 'rubik', cat: 'modern', label: 'Rubik (دائري عصري وأنيق)', family: "'Rubik', 'Cairo', system-ui, sans-serif", googleSpec: 'Rubik:wght@500;600;700;800' },
  { key: 'noto_sans', cat: 'modern', label: 'Noto Sans Arabic (عالمي متوازن)', family: "'Noto Sans Arabic', 'Cairo', system-ui, sans-serif", googleSpec: 'Noto+Sans+Arabic:wght@500;600;700;800' },
  { key: 'noto_kufi', cat: 'modern', label: 'Noto Kufi Arabic (كوفي هندسي)', family: "'Noto Kufi Arabic', 'Cairo', system-ui, sans-serif", googleSpec: 'Noto+Kufi+Arabic:wght@500;600;700;800' },
  { key: 'vazirmatn', cat: 'modern', label: 'Vazirmatn (ممتاز جداً للجداول)', family: "'Vazirmatn', 'Cairo', system-ui, sans-serif", googleSpec: 'Vazirmatn:wght@500;600;700;800' },
  { key: 'zain', cat: 'modern', label: 'Zain (خفيف وعصري جداً)', family: "'Zain', 'Cairo', system-ui, sans-serif", googleSpec: 'Zain:wght@400;700;800' },
  { key: 'mada', cat: 'modern', label: 'Mada (هندسي نقي ومرتب)', family: "'Mada', 'Cairo', system-ui, sans-serif", googleSpec: 'Mada:wght@500;600;700;800' },
  { key: 'changa', cat: 'modern', label: 'Changa (عريض وواضح جداً)', family: "'Changa', 'Cairo', system-ui, sans-serif", googleSpec: 'Changa:wght@500;700;800' },

  // خطوط فنية وبارزة وتقنية (ممتازة مع الثيم الفضائي والسايبر)
  { key: 'el_messiri', cat: 'artistic', label: 'El Messiri (المسيري الفخم)', family: "'El Messiri', 'Cairo', system-ui, sans-serif", googleSpec: 'El+Messiri:wght@500;600;700' },
  { key: 'baloo', cat: 'artistic', label: 'Baloo Bhaijaan 2 (ممتلئ عصري)', family: "'Baloo Bhaijaan 2', 'Cairo', system-ui, sans-serif", googleSpec: 'Baloo+Bhaijaan+2:wght@500;600;700;800' },
  { key: 'lalezar', cat: 'artistic', label: 'Lalezar (بارز وقوي للعناوين)', family: "'Lalezar', 'Cairo', system-ui, sans-serif", googleSpec: 'Lalezar' },
  { key: 'lemonada', cat: 'artistic', label: 'Lemonada (مميز وحيوي)', family: "'Lemonada', 'Cairo', system-ui, sans-serif", googleSpec: 'Lemonada:wght@500;600;700' },

  // خطوط عربية أصيلة وخط النسخ + خطوط النظام السريعة
  { key: 'amiri', cat: 'classic', label: 'Amiri (الأميري الكلاسيكي الفخم)', family: "'Amiri', 'Cairo', serif", googleSpec: 'Amiri:wght@400;700' },
  { key: 'noto_naskh', cat: 'classic', label: 'Noto Naskh Arabic (نسخ رسمي)', family: "'Noto Naskh Arabic', 'Cairo', serif", googleSpec: 'Noto+Naskh+Arabic:wght@500;600;700' },
  { key: 'markazi', cat: 'classic', label: 'Markazi Text (نسخ إداري أنيق)', family: "'Markazi Text', 'Cairo', serif", googleSpec: 'Markazi+Text:wght@500;600;700' },
  { key: 'harmattan', cat: 'classic', label: 'Harmattan (بسيط ومقروء جداً)', family: "'Harmattan', 'Cairo', sans-serif", googleSpec: 'Harmattan:wght@500;600;700' },
  { key: 'tahoma', cat: 'classic', label: 'Tahoma (كلاسيكي فائق السرعة)', family: "Tahoma, 'Segoe UI', Arial, sans-serif", googleSpec: '' },
  { key: 'segoe_ui', cat: 'classic', label: 'Segoe UI (خط ويندوز الرسمي)', family: "'Segoe UI', Tahoma, Arial, sans-serif", googleSpec: '' }
];

const UI_THEME_PRESETS = [
  {
    key: 'classic_wood',
    label: '🪵 الكلاسيكي الخشبي',
    desc: 'ثيم المصنع الرسمي الدافئ (بني خشبي + زيتي)',
    preview: ['#92400e', '#0f5f58', '#090d16'],
    forceDark: false,
    light: { primary: '#92400e', primaryHover: '#78350f', primaryLight: '#fef3c7', accent: '#0f5f58', accentLight: '#ccfbf1', sidebar: '#090d16', bgMain: '#f1f5f9', bgCard: '#ffffff', bgElevated: '#e2e8f0' },
    dark:  { primary: '#fbbf24', primaryHover: '#f59e0b', primaryLight: 'rgba(251,191,36,0.22)', accent: '#2dd4bf', accentLight: 'rgba(45,212,191,0.22)', sidebar: '#020617', bgMain: '#020617', bgCard: '#0f172a', bgElevated: '#1e293b' }
  },
  {
    key: 'luxury_gold',
    label: '👑 الملكي الذهبي (VIP)',
    desc: 'أسود مخملي فاخر بإطارات ذهب عيار 24 للشركاء والإدارة',
    preview: ['#f5c542', '#d97706', '#0b0a08'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#0b0a08,#271f0e)',
    light: { primary: '#f5c542', primaryHover: '#eab308', primaryLight: 'rgba(245,197,66,0.2)', accent: '#fbbf24', accentLight: 'rgba(251,191,36,0.18)', sidebar: '#0a0907', bgMain: '#0b0a08', bgCard: 'rgba(22, 19, 13, 0.94)', bgElevated: 'rgba(38, 32, 20, 0.95)' },
    dark:  { primary: '#f5c542', primaryHover: '#eab308', primaryLight: 'rgba(245,197,66,0.2)', accent: '#fbbf24', accentLight: 'rgba(251,191,36,0.18)', sidebar: '#0a0907', bgMain: '#0b0a08', bgCard: 'rgba(22, 19, 13, 0.94)', bgElevated: 'rgba(38, 32, 20, 0.95)' }
  },
  {
    key: 'cosmic_space',
    label: '🌌 الفضاء العميق (Cosmic)',
    desc: 'نجوم فضائية هادئة وتوهج نيون أزرق وبنفسجي تفاعلي',
    preview: ['#38bdf8', '#a855f7', '#050816'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#050816,#1e1b4b)',
    light: { primary: '#38bdf8', primaryHover: '#0ea5e9', primaryLight: 'rgba(56,189,248,0.22)', accent: '#c084fc', accentLight: 'rgba(192,132,252,0.22)', sidebar: '#050816', bgMain: '#040714', bgCard: 'rgba(13, 21, 46, 0.88)', bgElevated: 'rgba(24, 36, 74, 0.92)' },
    dark:  { primary: '#38bdf8', primaryHover: '#0ea5e9', primaryLight: 'rgba(56,189,248,0.22)', accent: '#c084fc', accentLight: 'rgba(192,132,252,0.22)', sidebar: '#050816', bgMain: '#040714', bgCard: 'rgba(13, 21, 46, 0.88)', bgElevated: 'rgba(24, 36, 74, 0.92)' }
  },
  {
    key: 'cyberpunk_neon',
    label: '⚡ سايبر نيون (Cyber)',
    desc: 'أخضر ليزر ومجنتا مستقبلية بإطارات مضيئة عالية الحدة',
    preview: ['#00f5a0', '#ff2e93', '#05060b'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#05060b,#1b0a24)',
    light: { primary: '#00f5a0', primaryHover: '#00d98b', primaryLight: 'rgba(0,245,160,0.2)', accent: '#ff4da6', accentLight: 'rgba(255,77,166,0.2)', sidebar: '#05060c', bgMain: '#05060b', bgCard: 'rgba(12, 16, 28, 0.92)', bgElevated: 'rgba(22, 29, 48, 0.94)' },
    dark:  { primary: '#00f5a0', primaryHover: '#00d98b', primaryLight: 'rgba(0,245,160,0.2)', accent: '#ff4da6', accentLight: 'rgba(255,77,166,0.2)', sidebar: '#05060c', bgMain: '#05060b', bgCard: 'rgba(12, 16, 28, 0.92)', bgElevated: 'rgba(22, 29, 48, 0.94)' }
  },
  {
    key: 'aurora_borealis',
    label: '🌠 الشفق القطبي (Aurora)',
    desc: 'أضواء الشمال الساحرة (فيروزي قطبي + بنفسجي حالم)',
    preview: ['#2dd4bf', '#818cf8', '#04121c'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#04121c,#0f2d38,#1e1b4b)',
    light: { primary: '#2dd4bf', primaryHover: '#14b8a6', primaryLight: 'rgba(45,212,191,0.22)', accent: '#818cf8', accentLight: 'rgba(129,140,248,0.22)', sidebar: '#04101a', bgMain: '#04111b', bgCard: 'rgba(10, 29, 42, 0.9)', bgElevated: 'rgba(17, 46, 64, 0.92)' },
    dark:  { primary: '#2dd4bf', primaryHover: '#14b8a6', primaryLight: 'rgba(45,212,191,0.22)', accent: '#818cf8', accentLight: 'rgba(129,140,248,0.22)', sidebar: '#04101a', bgMain: '#04111b', bgCard: 'rgba(10, 29, 42, 0.9)', bgElevated: 'rgba(17, 46, 64, 0.92)' }
  },
  {
    key: 'deep_ocean',
    label: '🌊 أعماق المحيط (Ocean)',
    desc: 'أزرق بحري عميق هادئ بلمسات فيروزية مضيئة ومريحة للعين',
    preview: ['#22d3ee', '#0284c7', '#031525'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#031525,#07344f)',
    light: { primary: '#22d3ee', primaryHover: '#06b6d4', primaryLight: 'rgba(34,211,238,0.2)', accent: '#38bdf8', accentLight: 'rgba(56,189,248,0.2)', sidebar: '#02111f', bgMain: '#031525', bgCard: 'rgba(7, 33, 56, 0.92)', bgElevated: 'rgba(12, 50, 82, 0.94)' },
    dark:  { primary: '#22d3ee', primaryHover: '#06b6d4', primaryLight: 'rgba(34,211,238,0.2)', accent: '#38bdf8', accentLight: 'rgba(56,189,248,0.2)', sidebar: '#02111f', bgMain: '#031525', bgCard: 'rgba(7, 33, 56, 0.92)', bgElevated: 'rgba(12, 50, 82, 0.94)' }
  },
  {
    key: 'desert_sunset',
    label: '🌅 غروب النحاس (Sunset)',
    desc: 'أخشاب الماهوجني والنحاس الدافئ (متناسق مع عالم الأخشاب)',
    preview: ['#fb923c', '#f43f5e', '#1a0c08'],
    forceDark: true,
    darkCardBg: 'linear-gradient(135deg,#1a0c08,#431407)',
    light: { primary: '#fb923c', primaryHover: '#f97316', primaryLight: 'rgba(251,146,60,0.22)', accent: '#fb7185', accentLight: 'rgba(251,113,133,0.2)', sidebar: '#160906', bgMain: '#180b07', bgCard: 'rgba(38, 18, 12, 0.92)', bgElevated: 'rgba(60, 28, 18, 0.94)' },
    dark:  { primary: '#fb923c', primaryHover: '#f97316', primaryLight: 'rgba(251,146,60,0.22)', accent: '#fb7185', accentLight: 'rgba(251,113,133,0.2)', sidebar: '#160906', bgMain: '#180b07', bgCard: 'rgba(38, 18, 12, 0.92)', bgElevated: 'rgba(60, 28, 18, 0.94)' }
  },
  {
    key: 'pearl_glass',
    label: '🤍 اللؤلؤي الكريستالي',
    desc: 'نهاري مشرق وفائق النقاء بتدرج سماوي لؤلؤي حديث',
    preview: ['#2563eb', '#7c3aed', '#eff6ff'],
    forceDark: false,
    light: { primary: '#2563eb', primaryHover: '#1d4ed8', primaryLight: '#dbeafe', accent: '#7c3aed', accentLight: '#ede9fe', sidebar: '#1e1b4b', bgMain: '#f5f7ff', bgCard: 'rgba(255, 255, 255, 0.94)', bgElevated: '#eef2ff' },
    dark:  { primary: '#60a5fa', primaryHover: '#3b82f6', primaryLight: 'rgba(96,165,250,0.22)', accent: '#a78bfa', accentLight: 'rgba(167,139,250,0.22)', sidebar: '#0f1029', bgMain: '#090a1a', bgCard: '#141630', bgElevated: '#202347' }
  },
  {
    key: 'royal_blue',
    label: '💎 الأزرق الملكي',
    desc: 'أزرق إداري رسمي مريح للشغل الطويل',
    preview: ['#1d4ed8', '#0284c7', '#0f172a'],
    forceDark: false,
    light: { primary: '#1d4ed8', primaryHover: '#1e40af', primaryLight: '#dbeafe', accent: '#0284c7', accentLight: '#e0f2fe', sidebar: '#0b1530', bgMain: '#f1f5f9', bgCard: '#ffffff', bgElevated: '#e2e8f0' },
    dark:  { primary: '#60a5fa', primaryHover: '#3b82f6', primaryLight: 'rgba(96,165,250,0.22)', accent: '#38bdf8', accentLight: 'rgba(56,189,248,0.22)', sidebar: '#060c1f', bgMain: '#030712', bgCard: '#0f172a', bgElevated: '#1e293b' }
  },
  {
    key: 'emerald',
    label: '🌿 الأخضر الزمردي',
    desc: 'هادئ للعين ومناسب لشاشات الحسابات والأرقام',
    preview: ['#047857', '#0f766e', '#06261f'],
    forceDark: false,
    light: { primary: '#047857', primaryHover: '#065f46', primaryLight: '#d1fae5', accent: '#0f766e', accentLight: '#ccfbf1', sidebar: '#06241d', bgMain: '#f0fdf9', bgCard: '#ffffff', bgElevated: '#dcfce7' },
    dark:  { primary: '#34d399', primaryHover: '#10b981', primaryLight: 'rgba(52,211,153,0.22)', accent: '#2dd4bf', accentLight: 'rgba(45,212,191,0.22)', sidebar: '#041713', bgMain: '#02120e', bgCard: '#0a1f1a', bgElevated: '#13332b' }
  },
  {
    key: 'crimson',
    label: '🏛️ العنابي الرسمي',
    desc: 'فخامة إدارية عالية التباين (نبيتي + ذهبي)',
    preview: ['#9f1239', '#b45309', '#1c0d14'],
    forceDark: false,
    light: { primary: '#9f1239', primaryHover: '#881337', primaryLight: '#ffe4e6', accent: '#b45309', accentLight: '#fef3c7', sidebar: '#1c0b13', bgMain: '#faf5f7', bgCard: '#ffffff', bgElevated: '#f1e4e8' },
    dark:  { primary: '#fb7185', primaryHover: '#f43f5e', primaryLight: 'rgba(251,113,133,0.22)', accent: '#fbbf24', accentLight: 'rgba(251,191,36,0.22)', sidebar: '#12060c', bgMain: '#0c0508', bgCard: '#1a0c13', bgElevated: '#2a1420' }
  },
  {
    key: 'obsidian',
    label: '🖤 الفحمي الفاخر',
    desc: 'رمادي فحمي أنيق بلمسة بنفسجية هادئة',
    preview: ['#4f46e5', '#6366f1', '#111827'],
    forceDark: false,
    light: { primary: '#4f46e5', primaryHover: '#4338ca', primaryLight: '#e0e7ff', accent: '#0891b2', accentLight: '#cffafe', sidebar: '#111827', bgMain: '#f3f4f6', bgCard: '#ffffff', bgElevated: '#e5e7eb' },
    dark:  { primary: '#818cf8', primaryHover: '#6366f1', primaryLight: 'rgba(129,140,248,0.22)', accent: '#22d3ee', accentLight: 'rgba(34,211,238,0.22)', sidebar: '#090d16', bgMain: '#070a11', bgCard: '#111827', bgElevated: '#1f2937' }
  }
];

const UI_SOUND_MODES = [
  { key: 'off', label: '🔇 صامت (إيقاف)', desc: 'بدون أصوات عند الكتابة أو الضغط' },
  { key: 'mechanical', label: '⌨️ كيبورد ميكانيكي ناعم', desc: 'نقرة ميكانيكية خفيفة تشعر بها مع كل حرف ورقم' },
  { key: 'soft_pop', label: '💧 نقرة زجاجية هادية', desc: 'صوت ناعم جداً وهادي ومريح للعمل الطويل' },
  { key: 'scifi_beep', label: '🚀 نبضة فضائية تقنية (Sci-Fi)', desc: 'نغمة تفاعلية تقنية متناسقة مع الثيم الفضائي' }
];

const UI_SIDEBAR_ITEMS_META = [
  { id: 'dashboard', label: '📊 لوحة القيادة والمؤشرات' },
  { id: 'warehouses', label: '🏭 المخازن الأربعة والرصيد' },
  { id: 'production', label: '📋 أوامر تجهيز طلبية للعميل' },
  { id: 'approvals', label: '✅ اعتماد أذون الصرف والسيارات' },
  { id: 'accounting', label: '💰 حسابات ومبيعات العملاء' },
  { id: 'admin_custody', label: '👷⏱️ التايم شيت الورقي وعهدة الإداري' },
  { id: 'accounts_breakeven', label: '🏦⚖️ مرتبات الإدارة والعمالة والتعادل' },
  { id: 'shipment_costing', label: '🔥🚢 تكلفة رسائل الجذوع وخشب الحريق / م³' },
  { id: 'chat', label: '💬 الشات والمهام بين الحسابات' },
  { id: 'reports', label: '📈 التقارير الشاملة والربحية' },
  { id: 'settings', label: '🔧 الأصناف والـ 8 مستخدمين' }
];

const UI_DASHBOARD_KPI_META = [
  { id: 'veneer_stock', label: '📦 رصيد كميات مخزن القشرة التامة (250×125)' },
  { id: 'veneer_value', label: '💰 قيمة / حجم مخزون البالتات' },
  { id: 'raw_logs', label: '🌲 رصيد الخشب الخام (الجذوع) ونسبة التصافي' },
  { id: 'active_orders', label: '⏳ أوامر التجهيز والمرتجعات الجارية' }
];

const UI_DASHBOARD_SECTION_META = [
  { id: 'cib_rates', label: '🏦 شريط أسعار الدولار واليورو (CIB)' },
  { id: 'alerts_banners', label: '🚨 تنبيهات الموافقات والطلبيات والمرتجعات العاجلة' },
  { id: 'kpi_stats', label: '📊 كروت المؤشرات الرئيسية (الأرصدة والكميات)' },
  { id: 'quick_actions', label: '⚡ أزرار حركات المخازن والإجراءات السريعة' },
  { id: 'smart_alerts', label: '🔔 التنبيهات الذكية للمالية والبالتات' },
  { id: 'breakeven_banner', label: '⚖️ ملخص نقطة التعادل والمصروفات الشهرية' },
  { id: 'active_batch_banner', label: '🚢 بانر الرسالة النشطة حالياً بالتشغيل' },
  { id: 'quick_calc', label: '📐 حاسبة القشرة الخشبية الفورية (للشركاء)' },
  { id: 'bottom_tables', label: '📋 جدولا أوامر التجهيز الجارية وملخص أرصدة القشرة' }
];

function getDefaultUiPreferences() {
  return {
    fontKey: 'cairo',
    customFontName: '',
    fontScale: 100,
    themePreset: 'classic_wood',
    colorMode: (typeof localStorage !== 'undefined' && localStorage.getItem('al_asimah_theme') === 'dark') ? 'dark' : 'light',
    customPrimary: '#92400e',
    customSidebar: '#090d16',
    customAccent: '#0f5f58',
    typingSoundMode: 'off',
    typingSoundVolume: 0.45,
    clickSoundEnabled: true,
    sidebarOrder: UI_SIDEBAR_ITEMS_META.map(x => x.id),
    dashboardKpiOrder: UI_DASHBOARD_KPI_META.map(x => x.id),
    dashboardHiddenKpis: [],
    dashboardSectionOrder: UI_DASHBOARD_SECTION_META.map(x => x.id),
    dashboardHiddenSections: [],
    updatedAt: ''
  };
}

function mergeOrderedIds(savedOrder, defaultIds) {
  const seen = new Set();
  const out = [];
  if (Array.isArray(savedOrder)) {
    for (const id of savedOrder) {
      if (defaultIds.includes(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  for (const id of defaultIds) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function sanitizeCustomFontName(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9\s\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48);
}

function normalizeUiPreferences(raw) {
  const def = getDefaultUiPreferences();
  const src = (raw && typeof raw === 'object') ? raw : {};
  const cleanCustomFont = sanitizeCustomFontName(src.customFontName);
  const validFont = (src.fontKey === 'custom_google' && cleanCustomFont)
    ? 'custom_google'
    : (UI_FONT_CATALOG.some(f => f.key === src.fontKey) ? src.fontKey : def.fontKey);
  const scaleNum = Number(src.fontScale);
  const validScale = (Number.isFinite(scaleNum) && scaleNum >= 85 && scaleNum <= 125) ? Math.round(scaleNum) : 100;
  const validPreset = (src.themePreset === 'custom' || UI_THEME_PRESETS.some(p => p.key === src.themePreset)) ? src.themePreset : def.themePreset;
  const validMode = src.colorMode === 'dark' ? 'dark' : 'light';
  const validSound = UI_SOUND_MODES.some(s => s.key === src.typingSoundMode) ? src.typingSoundMode : 'off';
  const volNum = Number(src.typingSoundVolume);
  const validVol = (Number.isFinite(volNum) && volNum >= 0.05 && volNum <= 1) ? +volNum.toFixed(2) : 0.45;
  const isHex = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());

  return {
    fontKey: validFont,
    customFontName: cleanCustomFont,
    fontScale: validScale,
    themePreset: validPreset,
    colorMode: validMode,
    customPrimary: isHex(src.customPrimary) ? src.customPrimary.trim() : def.customPrimary,
    customSidebar: isHex(src.customSidebar) ? src.customSidebar.trim() : def.customSidebar,
    customAccent: isHex(src.customAccent) ? src.customAccent.trim() : def.customAccent,
    typingSoundMode: validSound,
    typingSoundVolume: validVol,
    clickSoundEnabled: src.clickSoundEnabled !== false,
    sidebarOrder: mergeOrderedIds(src.sidebarOrder, def.sidebarOrder),
    dashboardKpiOrder: mergeOrderedIds(src.dashboardKpiOrder, def.dashboardKpiOrder),
    dashboardHiddenKpis: Array.isArray(src.dashboardHiddenKpis) ? src.dashboardHiddenKpis.filter(id => def.dashboardKpiOrder.includes(id)) : [],
    dashboardSectionOrder: mergeOrderedIds(src.dashboardSectionOrder, def.dashboardSectionOrder),
    dashboardHiddenSections: Array.isArray(src.dashboardHiddenSections) ? src.dashboardHiddenSections.filter(id => def.dashboardSectionOrder.includes(id)) : [],
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : ''
  };
}

function getUiPrefsStorageKey(userObj) {
  const u = userObj || (typeof currentUser !== 'undefined' ? currentUser : null);
  const uid = u && u.id ? String(u.id) : 'guest';
  return UI_PREFS_STORAGE_PREFIX + uid;
}

function getLocalUiPreferencesRaw(userObj) {
  try {
    const raw = localStorage.getItem(getUiPrefsStorageKey(userObj));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function getCompanyBroadcastUiPrefs() {
  try {
    const st = (typeof state !== 'undefined' && state) ? state : null;
    const b = st?.factoryInfo?.companyUiThemeDefault;
    return (b && typeof b === 'object' && b.updatedAt) ? b : null;
  } catch (_) {
    return null;
  }
}

function getActiveUiPreferences(userObj) {
  const localRaw = getLocalUiPreferencesRaw(userObj);
  const companyBroadcast = getCompanyBroadcastUiPrefs();
  if (companyBroadcast && companyBroadcast.updatedAt) {
    const localTs = localRaw && localRaw.updatedAt ? String(localRaw.updatedAt) : '';
    const companyTs = String(companyBroadcast.updatedAt || '');
    if (!localRaw || companyTs > localTs) {
      // Preserve user's personal sound preference even when company layout/theme is broadcast
      const merged = {
        ...companyBroadcast,
        typingSoundMode: localRaw && localRaw.typingSoundMode ? localRaw.typingSoundMode : (companyBroadcast.typingSoundMode || 'off'),
        typingSoundVolume: localRaw && localRaw.typingSoundVolume !== undefined ? localRaw.typingSoundVolume : (companyBroadcast.typingSoundVolume ?? 0.45),
        clickSoundEnabled: localRaw && localRaw.clickSoundEnabled !== undefined ? localRaw.clickSoundEnabled : (companyBroadcast.clickSoundEnabled !== false)
      };
      return normalizeUiPreferences(merged);
    }
  }
  return normalizeUiPreferences(localRaw || getDefaultUiPreferences());
}

function saveLocalUiPreferences(prefs, userObj) {
  const normalized = normalizeUiPreferences({
    ...prefs,
    updatedAt: new Date().toISOString()
  });
  try {
    localStorage.setItem(getUiPrefsStorageKey(userObj), JSON.stringify(normalized));
    const pObj = UI_THEME_PRESETS.find(p => p.key === normalized.themePreset);
    localStorage.setItem('al_asimah_theme', (pObj && pObj.forceDark) ? 'dark' : normalized.colorMode);
  } catch (_) {}
  applyUiPreferencesToDom(normalized);
  return normalized;
}

function ensureGoogleFontLoaded(fontKey, customFontName = '') {
  try {
    if (typeof document === 'undefined' || !document.head) return;
    if (fontKey === 'custom_google') {
      const clean = sanitizeCustomFontName(customFontName);
      if (!clean) return;
      const slug = clean.toLowerCase().replace(/\s+/g, '-');
      const linkId = 'asimah-gfont-custom-' + slug;
      if (document.getElementById(linkId)) return;
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(clean).replace(/%20/g, '+') + '&display=swap';
      document.head.appendChild(link);
      return;
    }
    const f = UI_FONT_CATALOG.find(item => item.key === fontKey);
    if (!f || !f.googleSpec) return;
    const linkId = 'asimah-gfont-' + f.key;
    if (document.getElementById(linkId)) return;
    const link = document.createElement('link');
    link.id = linkId;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' + f.googleSpec + '&display=swap';
    document.head.appendChild(link);
  } catch (_) {}
}

function darkenHexColor(hex, factor = 0.82) {
  try {
    const clean = String(hex || '#92400e').replace('#', '');
    if (clean.length !== 6) return hex;
    const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
  } catch (_) {
    return hex;
  }
}

function hexToRgba(hex, alpha = 0.16) {
  try {
    const clean = String(hex || '#92400e').replace('#', '');
    if (clean.length !== 6) return `rgba(146, 64, 14, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  } catch (_) {
    return `rgba(146, 64, 14, ${alpha})`;
  }
}

function applyUiPreferencesToDom(prefsInput) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const prefs = normalizeUiPreferences(prefsInput || getActiveUiPreferences());
  const root = document.documentElement;

  // 1. Font family & scale
  if (prefs.fontKey === 'custom_google' && prefs.customFontName) {
    ensureGoogleFontLoaded('custom_google', prefs.customFontName);
    root.style.setProperty('--app-font-family', `'${prefs.customFontName}', 'Cairo', system-ui, sans-serif`);
  } else {
    const fontObj = UI_FONT_CATALOG.find(f => f.key === prefs.fontKey) || UI_FONT_CATALOG[0];
    ensureGoogleFontLoaded(fontObj.key);
    root.style.setProperty('--app-font-family', fontObj.family);
  }
  root.style.setProperty('--app-font-scale', (prefs.fontScale / 100).toFixed(3));
  if (prefs.fontScale !== 100) {
    root.style.fontSize = prefs.fontScale + '%';
  } else {
    root.style.removeProperty('font-size');
  }

  // 2. Theme preset & Light/Dark mode
  const presetObj = UI_THEME_PRESETS.find(p => p.key === prefs.themePreset);
  const effectiveMode = (presetObj && presetObj.forceDark) ? 'dark' : prefs.colorMode;
  root.setAttribute('data-theme', effectiveMode);
  root.setAttribute('data-ui-preset', prefs.themePreset);

  if (prefs.themePreset === 'custom') {
    const isDark = effectiveMode === 'dark';
    root.style.setProperty('--primary', prefs.customPrimary);
    root.style.setProperty('--primary-hover', darkenHexColor(prefs.customPrimary, isDark ? 1.15 : 0.84));
    root.style.setProperty('--primary-light', hexToRgba(prefs.customPrimary, isDark ? 0.24 : 0.14));
    root.style.setProperty('--accent', prefs.customAccent);
    root.style.setProperty('--accent-light', hexToRgba(prefs.customAccent, isDark ? 0.24 : 0.14));
    root.style.setProperty('--bg-sidebar', prefs.customSidebar);
    root.style.removeProperty('--bg-main');
    root.style.removeProperty('--bg-card');
    root.style.removeProperty('--bg-elevated');
  } else if (presetObj) {
    const pal = effectiveMode === 'dark' ? presetObj.dark : presetObj.light;
    root.style.setProperty('--primary', pal.primary);
    root.style.setProperty('--primary-hover', pal.primaryHover);
    root.style.setProperty('--primary-light', pal.primaryLight);
    root.style.setProperty('--accent', pal.accent);
    root.style.setProperty('--accent-light', pal.accentLight);
    root.style.setProperty('--bg-sidebar', pal.sidebar);
    root.style.setProperty('--bg-main', pal.bgMain);
    root.style.setProperty('--bg-card', pal.bgCard);
    root.style.setProperty('--bg-elevated', pal.bgElevated);
  }

  // Cache lightweight sound flags on window so keydown handler does ZERO JSON.parse!
  if (typeof window !== 'undefined') {
    window._uiSoundMode = prefs.typingSoundMode;
    window._uiSoundVolume = prefs.typingSoundVolume;
    window._uiClickSoundEnabled = prefs.clickSoundEnabled;
  }
}

/* ============================================================================
   ZERO-LAG WEB AUDIO API SOUND ENGINE (Typing + Button Interactions)
   ============================================================================ */
let _uiSharedAudioCtx = null;
let _uiNoiseBuffer = null;
let _uiLastSoundTs = 0;

function getUiSoundAudioContext() {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!_uiSharedAudioCtx) {
      _uiSharedAudioCtx = new AudioCtx();
    }
    if (_uiSharedAudioCtx.state === 'suspended') {
      _uiSharedAudioCtx.resume().catch(() => {});
    }
    return _uiSharedAudioCtx;
  } catch (_) {
    return null;
  }
}

function getUiShortNoiseBuffer(ctx) {
  if (_uiNoiseBuffer && _uiNoiseBuffer.sampleRate === ctx.sampleRate) return _uiNoiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.025);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
  }
  _uiNoiseBuffer = buf;
  return buf;
}

function playUiInteractionSound(kind = 'char', modeOverride = null, volOverride = null) {
  try {
    const mode = modeOverride || (typeof window !== 'undefined' ? window._uiSoundMode : 'off') || 'off';
    if (!mode || mode === 'off') return;
    const nowMs = Date.now();
    if (!modeOverride && (nowMs - _uiLastSoundTs) < 18) return;
    _uiLastSoundTs = nowMs;

    const ctx = getUiSoundAudioContext();
    if (!ctx) return;
    const vol = Math.max(0.05, Math.min(1, Number(volOverride ?? (typeof window !== 'undefined' ? window._uiSoundVolume : 0.45) ?? 0.45)));
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    if (mode === 'mechanical') {
      // Crisp ultra-short tactile mechanical switch click + subtle low thock
      const noise = ctx.createBufferSource();
      noise.buffer = getUiShortNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime((kind === 'backspace' ? 2400 : kind === 'enter' ? 1500 : 1950) * jitter, t);
      filter.Q.setValueAtTime(1.6, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.32, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.024);

      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = kind === 'enter' ? 150 : kind === 'backspace' ? 240 : kind === 'click' ? 310 : 195;
      osc.frequency.setValueAtTime(baseFreq * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(65, t + 0.02);
      oGain.gain.setValueAtTime(vol * 0.24, t);
      oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.024);
    } else if (mode === 'soft_pop') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startF = kind === 'backspace' ? 420 : kind === 'enter' ? 540 : kind === 'click' ? 680 : 590;
      const endF = kind === 'enter' ? 760 : 280;
      osc.frequency.setValueAtTime(startF * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(endF, t + 0.026);
      gain.gain.setValueAtTime(vol * 0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.03);
    } else if (mode === 'scifi_beep') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'click' || kind === 'enter' ? 'sine' : 'triangle';
      if (kind === 'backspace') {
        osc.frequency.setValueAtTime(560 * jitter, t);
        osc.frequency.exponentialRampToValueAtTime(300, t + 0.028);
      } else if (kind === 'enter' || kind === 'click') {
        osc.frequency.setValueAtTime(720 * jitter, t);
        osc.frequency.exponentialRampToValueAtTime(1240, t + 0.032);
      } else {
        osc.frequency.setValueAtTime(860 * jitter, t);
        osc.frequency.exponentialRampToValueAtTime(1180 * jitter, t + 0.022);
      }
      gain.gain.setValueAtTime(vol * 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.034);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.036);
    }
  } catch (_) {}
}

function initUiSoundEngineListeners() {
  if (typeof document === 'undefined' || window._uiSoundListenersBound) return;
  window._uiSoundListenersBound = true;

  document.addEventListener('keydown', (e) => {
    const mode = window._uiSoundMode;
    if (!mode || mode === 'off') return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key || '';
    if (k === 'Shift' || k === 'Control' || k === 'Alt' || k === 'Meta' || k === 'CapsLock' || k === 'Tab' || k === 'Escape' || k.startsWith('Arrow')) return;
    const el = e.target;
    if (!el) return;
    const tag = el.tagName;
    const isTypingField = tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
    if (!isTypingField) return;
    if (tag === 'INPUT' && ['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit'].includes((el.type || '').toLowerCase())) return;

    if (k === 'Backspace' || k === 'Delete') {
      playUiInteractionSound('backspace');
    } else if (k === 'Enter') {
      playUiInteractionSound('enter');
    } else if (k.length === 1) {
      playUiInteractionSound('char');
    }
  }, { passive: true });

  document.addEventListener('pointerdown', (e) => {
    const mode = window._uiSoundMode;
    if (!mode || mode === 'off' || window._uiClickSoundEnabled === false) return;
    const btn = e.target && e.target.closest ? e.target.closest('button, .nav-item, .tab-btn, .topbar-hub-btn') : null;
    if (btn && !btn.disabled) {
      playUiInteractionSound('click');
    }
  }, { passive: true });
}

/* ============================================================================
   UI CUSTOMIZER MODAL & INTERACTIVE CONTROLS
   ============================================================================ */
let _uiCustomizerActiveTab = 'appearance'; // 'appearance' | 'layout' | 'sound'
let _uiFontCategoryFilter = 'all'; // 'all' | 'modern' | 'artistic' | 'classic'

function openUiCustomizerModal(tab = null) {
  if (tab) _uiCustomizerActiveTab = tab;
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const prefs = getActiveUiPreferences();
  const isPartner = typeof isFullAdmin === 'function' && typeof currentUser !== 'undefined' && isFullAdmin(currentUser);
  const companyBroadcast = getCompanyBroadcastUiPrefs();
  const activePresetObj = UI_THEME_PRESETS.find(p => p.key === prefs.themePreset);
  const isForcedDarkPreset = Boolean(activePresetObj && activePresetObj.forceDark);

  const filteredFonts = _uiFontCategoryFilter === 'all'
    ? UI_FONT_CATALOG
    : UI_FONT_CATALOG.filter(f => f.cat === _uiFontCategoryFilter);

  const renderAppearanceTab = () => `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;">
      <!-- 1. Theme Presets (12 Distinctive Themes) -->
      <div class="card" style="margin:0;padding:14px;">
        <div style="font-weight:900;font-size:0.95rem;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <span>🎨 12 ثيم مميز (ملكي ذهبي / فضائي / سايبر / شفق / محيط...)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm ${prefs.colorMode === 'light' && !isForcedDarkPreset ? 'btn-primary' : 'btn-outline'}" onclick="updateUiPrefField('colorMode', 'light')">☀️ فاتح</button>
            <button type="button" class="btn btn-sm ${prefs.colorMode === 'dark' || isForcedDarkPreset ? 'btn-primary' : 'btn-outline'}" onclick="updateUiPrefField('colorMode', 'dark')">🌙 داكن</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;max-height:430px;overflow-y:auto;padding-left:4px;">
          ${UI_THEME_PRESETS.map(p => {
            const active = prefs.themePreset === p.key;
            const isSpecialDark = Boolean(p.darkCardBg);
            return `
              <button type="button" onclick="selectUiThemePreset('${p.key}')" style="text-align:right;padding:10px;border-radius:10px;cursor:pointer;border:2px solid ${active ? p.preview[0] : 'var(--border-color)'};background:${isSpecialDark ? p.darkCardBg : 'var(--bg-elevated)'};color:${isSpecialDark ? '#f8fafc' : 'var(--text-main)'};box-shadow:${active ? '0 0 0 3px var(--primary-light)' : 'none'};transition:all 0.15s;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:4px;">
                  <strong style="font-size:0.82rem;">${p.label}</strong>
                  ${active ? '<span>✅</span>' : ''}
                </div>
                <div style="display:flex;gap:4px;margin-bottom:5px;">
                  ${p.preview.map(c => `<span style="width:18px;height:10px;border-radius:4px;background:${c};border:1px solid rgba(255,255,255,0.4);display:inline-block;"></span>`).join('')}
                </div>
                <div style="font-size:0.7rem;opacity:0.86;line-height:1.3;">${p.desc}</div>
              </button>
            `;
          }).join('')}
        </div>

        <!-- Custom Color Picker -->
        <div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--border-color);">
          <div style="font-weight:800;font-size:0.84rem;margin-bottom:8px;">🖌️ أو اختَر ألوانك الخاصة بحرية (Custom):</div>
          <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
            <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;cursor:pointer;">
              <input type="color" value="${prefs.customPrimary}" onchange="updateUiCustomColor('customPrimary', this.value)" style="width:34px;height:28px;border:none;cursor:pointer;background:transparent;" />
              <span>اللون الرئيسي</span>
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;cursor:pointer;">
              <input type="color" value="${prefs.customAccent}" onchange="updateUiCustomColor('customAccent', this.value)" style="width:34px;height:28px;border:none;cursor:pointer;background:transparent;" />
              <span>لون التمييز</span>
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-size:0.8rem;cursor:pointer;">
              <input type="color" value="${prefs.customSidebar}" onchange="updateUiCustomColor('customSidebar', this.value)" style="width:34px;height:28px;border:none;cursor:pointer;background:transparent;" />
              <span>القائمة الجانبية</span>
            </label>
          </div>
        </div>
      </div>

      <!-- 2. Font & Size (23 Arabic Fonts + Custom Google Font Input) -->
      <div class="card" style="margin:0;padding:14px;">
        <div style="font-weight:900;font-size:0.95rem;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
          <span>🔤 23 خط عربي + إضافة أي خط حر</span>
          <span class="badge badge-info" style="font-size:0.72rem;">تحمّل عند الاختيار فقط</span>
        </div>

        <!-- Category Filter Pills -->
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:9px;">
          <button type="button" class="btn btn-sm ${_uiFontCategoryFilter === 'all' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-size:0.75rem;" onclick="setUiFontCategoryFilter('all')">الكل (${UI_FONT_CATALOG.length})</button>
          <button type="button" class="btn btn-sm ${_uiFontCategoryFilter === 'modern' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-size:0.75rem;" onclick="setUiFontCategoryFilter('modern')">إداري وعصري (13)</button>
          <button type="button" class="btn btn-sm ${_uiFontCategoryFilter === 'artistic' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-size:0.75rem;" onclick="setUiFontCategoryFilter('artistic')">فني وبارز (4)</button>
          <button type="button" class="btn btn-sm ${_uiFontCategoryFilter === 'classic' ? 'btn-primary' : 'btn-outline'}" style="padding:3px 9px;font-size:0.75rem;" onclick="setUiFontCategoryFilter('classic')">نسخ وأصيل (6)</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;max-height:310px;overflow-y:auto;padding-left:4px;">
          ${filteredFonts.map(f => {
            const active = prefs.fontKey === f.key;
            return `
              <button type="button" onclick="updateUiPrefField('fontKey', '${f.key}')" style="display:flex;align-items:center;justify-content:space-between;padding:7px 11px;border-radius:9px;cursor:pointer;border:2px solid ${active ? 'var(--primary)' : 'var(--border-color)'};background:${active ? 'var(--primary-light)' : 'var(--bg-card)'};color:var(--text-main);text-align:right;">
                <div>
                  <div style="font-weight:800;font-size:0.86rem;font-family:${f.family};">${f.label}</div>
                  <div style="font-size:0.74rem;color:var(--text-muted);font-family:${f.family};">معاينة: مصنع العاصمة — 125 × 250 سم — 540,000 ج.م</div>
                </div>
                <span>${active ? '✅' : '○'}</span>
              </button>
            `;
          }).join('')}
        </div>

        <!-- Custom Google Font by Name -->
        <div style="margin-top:10px;padding:9px 11px;border-radius:10px;border:1px dashed var(--primary);background:var(--bg-elevated);">
          <div style="font-weight:800;font-size:0.8rem;margin-bottom:6px;">➕ إضافة أي خط إضافي من Google Fonts بالاسم:</div>
          <div style="display:flex;gap:6px;align-items:center;">
            <input id="ui-custom-gfont-input" type="text" class="form-control" dir="ltr" style="font-size:0.82rem;padding:5px 9px;"
              value="${prefs.customFontName || ''}"
              placeholder="مثال: Reem Kufi أو Aref Ruqaa أو Scheherazade New" />
            <button type="button" class="btn btn-sm btn-primary" style="white-space:nowrap;" onclick="applyCustomGoogleFontInput()">✨ تطبيق</button>
          </div>
          ${prefs.fontKey === 'custom_google' && prefs.customFontName ? `<div style="font-size:0.74rem;color:var(--success);margin-top:4px;font-weight:800;">✅ مفعّل حالياً: ${prefs.customFontName}</div>` : ''}
        </div>

        <div style="margin-top:10px;padding:9px 11px;border-radius:10px;background:var(--bg-elevated);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span style="font-weight:800;font-size:0.84rem;">🔍 حجم خط البرنامج بالكامل:</span>
            <strong style="color:var(--primary);">${prefs.fontScale}%</strong>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${[90, 95, 100, 105, 110, 115].map(sc => `
              <button type="button" class="btn btn-sm ${prefs.fontScale === sc ? 'btn-primary' : 'btn-outline'}" onclick="updateUiPrefField('fontScale', ${sc})">
                ${sc}%${sc === 100 ? ' (طبيعي)' : ''}
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  const renderLayoutTab = () => `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;">
      <!-- Sidebar Order -->
      <div class="card" style="margin:0;padding:14px;">
        <div style="font-weight:900;font-size:0.95rem;margin-bottom:4px;">📑 ترتيب شبابيك القائمة الجانبية</div>
        <small style="color:var(--text-muted);display:block;margin-bottom:10px;">حرّك أي شباك لأعلى أو لأسفل ليظهر بالترتيب اللي يريحك فوراً</small>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${prefs.sidebarOrder.map((id, idx) => {
            const meta = UI_SIDEBAR_ITEMS_META.find(m => m.id === id);
            if (!meta) return '';
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:1px solid var(--border-color);border-radius:9px;background:var(--bg-elevated);">
                <span style="font-size:0.82rem;font-weight:800;">${idx + 1}. ${meta.label}</span>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;" ${idx === 0 ? 'disabled' : ''} onclick="moveUiOrderItem('sidebarOrder', '${id}', -1)" title="تحريك لأعلى">⬆️</button>
                  <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px;" ${idx === prefs.sidebarOrder.length - 1 ? 'disabled' : ''} onclick="moveUiOrderItem('sidebarOrder', '${id}', 1)" title="تحريك لأسفل">⬇️</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- Dashboard KPIs & Sections Order -->
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="card" style="margin:0;padding:14px;">
          <div style="font-weight:900;font-size:0.95rem;margin-bottom:4px;">📊 ترتيب وإظهار/إخفاء كروت المؤشرات (لوحة القيادة)</div>
          <small style="color:var(--text-muted);display:block;margin-bottom:10px;">رتّب كروت المؤشرات الأربعة أو اخفِ أي كارت غير مهم لك</small>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${prefs.dashboardKpiOrder.map((id, idx) => {
              const meta = UI_DASHBOARD_KPI_META.find(m => m.id === id);
              if (!meta) return '';
              const hidden = prefs.dashboardHiddenKpis.includes(id);
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:1px solid var(--border-color);border-radius:9px;background:var(--bg-elevated);opacity:${hidden ? '0.55' : '1'};">
                  <span style="font-size:0.8rem;font-weight:800;${hidden ? 'text-decoration:line-through;' : ''}">${idx + 1}. ${meta.label}</span>
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="btn btn-sm ${hidden ? 'btn-outline' : 'btn-success'}" style="padding:2px 8px;" onclick="toggleUiHiddenItem('dashboardHiddenKpis', '${id}')" title="${hidden ? 'إظهار' : 'إخفاء'}">${hidden ? '🚫 مخفي' : '👁️ ظاهر'}</button>
                    <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;" ${idx === 0 ? 'disabled' : ''} onclick="moveUiOrderItem('dashboardKpiOrder', '${id}', -1)">⬆️</button>
                    <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;" ${idx === prefs.dashboardKpiOrder.length - 1 ? 'disabled' : ''} onclick="moveUiOrderItem('dashboardKpiOrder', '${id}', 1)">⬇️</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="card" style="margin:0;padding:14px;">
          <div style="font-weight:900;font-size:0.95rem;margin-bottom:4px;">🧩 ترتيب أقسام شاشة لوحة القيادة (Dashboard)</div>
          <small style="color:var(--text-muted);display:block;margin-bottom:10px;">غيّر ترتيب الأقسام من الأعلى للأسفل أو اخفِ ما لا تحتاجه</small>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${prefs.dashboardSectionOrder.map((id, idx) => {
              const meta = UI_DASHBOARD_SECTION_META.find(m => m.id === id);
              if (!meta) return '';
              const hidden = prefs.dashboardHiddenSections.includes(id);
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border-color);border-radius:9px;background:var(--bg-elevated);opacity:${hidden ? '0.55' : '1'};">
                  <span style="font-size:0.79rem;font-weight:800;${hidden ? 'text-decoration:line-through;' : ''}">${idx + 1}. ${meta.label}</span>
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="btn btn-sm ${hidden ? 'btn-outline' : 'btn-success'}" style="padding:2px 7px;" onclick="toggleUiHiddenItem('dashboardHiddenSections', '${id}')">${hidden ? '🚫' : '👁️'}</button>
                    <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;" ${idx === 0 ? 'disabled' : ''} onclick="moveUiOrderItem('dashboardSectionOrder', '${id}', -1)">⬆️</button>
                    <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;" ${idx === prefs.dashboardSectionOrder.length - 1 ? 'disabled' : ''} onclick="moveUiOrderItem('dashboardSectionOrder', '${id}', 1)">⬇️</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  const renderSoundTab = () => `
    <div class="card" style="margin:0;padding:16px;">
      <div style="font-weight:900;font-size:0.98rem;margin-bottom:6px;">🔊 التفاعلات الصوتية عند الكتابة والضغط (خفيفة 100% — صفر تبطيء)</div>
      <small style="color:var(--text-muted);display:block;margin-bottom:14px;">
        اختر نمط الصوت المناسب ليصدر مع كل حرف أو رقم تكتبه فتتأكد فوراً من تسجيله — الإعداد خاص بك ولا يتعارض مع إنذارات الموافقات والشات.
      </small>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:16px;">
        ${UI_SOUND_MODES.map(sm => {
          const active = prefs.typingSoundMode === sm.key;
          return `
            <button type="button" onclick="selectUiSoundMode('${sm.key}')" style="text-align:right;padding:12px;border-radius:10px;cursor:pointer;border:2px solid ${active ? 'var(--primary)' : 'var(--border-color)'};background:${active ? 'var(--primary-light)' : 'var(--bg-elevated)'};color:var(--text-main);">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                <strong style="font-size:0.88rem;">${sm.label}</strong>
                <span>${active ? '✅' : ''}</span>
              </div>
              <div style="font-size:0.75rem;color:var(--text-muted);">${sm.desc}</div>
            </button>
          `;
        }).join('')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;align-items:center;background:var(--bg-elevated);padding:12px 14px;border-radius:10px;">
        <div>
          <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:0.84rem;">
            <strong>🎚️ مستوى صوت الكتابة:</strong>
            <strong style="color:var(--primary);">${Math.round(prefs.typingSoundVolume * 100)}%</strong>
          </div>
          <input type="range" min="10" max="100" step="5" value="${Math.round(prefs.typingSoundVolume * 100)}"
            oninput="updateUiSoundVolume(this.value)" style="width:100%;cursor:pointer;" />
          <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:0.82rem;cursor:pointer;">
            <input type="checkbox" ${prefs.clickSoundEnabled ? 'checked' : ''} onchange="updateUiPrefField('clickSoundEnabled', this.checked)" />
            <span>تفعيل نقرة خفيفة أيضاً عند الضغط على الأزرار والتبويبات</span>
          </label>
        </div>

        <div>
          <label style="display:block;font-size:0.82rem;font-weight:800;margin-bottom:6px;">⌨️ خانة تجربة فورية (اكتب أي أرقام أو حروف هنا للتجربة):</label>
          <input type="text" class="form-control" placeholder="اكتب هنا مثلاً: 12500 أو مصنع العاصمة..." />
          <button type="button" class="btn btn-sm btn-primary" style="margin-top:8px;" onclick="playUiInteractionSound('enter', getActiveUiPreferences().typingSoundMode === 'off' ? 'mechanical' : getActiveUiPreferences().typingSoundMode)">
            🔊 سماع تجربة الصوت الآن
          </button>
        </div>
      </div>
    </div>
  `;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)closeModal()">
      <div class="modal-box" style="max-width:1080px;">
        <div class="card-header" style="flex-wrap:wrap;gap:10px;">
          <div>
            <div class="card-title">🎨 تخصيص المظهر والخطوط والترتيب والتفاعلات الصوتية</div>
            <small style="color:var(--text-muted);">
              التعديلات تُحفظ فوراً لحسابك الشخصي (${typeof currentUser !== 'undefined' && currentUser ? currentUser.name : 'الحالي'}) على هذا الجهاز.
              ${companyBroadcast ? `<br/>👑 آخر تعميم من الشركاء: بواسطة <strong>${companyBroadcast.updatedBy || 'الشركاء'}</strong>` : ''}
            </small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${isPartner ? `
              <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;font-weight:900;" onclick="broadcastUiPreferencesToCompany()">
                👑 تعميم هذا الشكل والترتيب على كل الأجهزة
              </button>
            ` : (companyBroadcast ? `
              <button type="button" class="btn btn-sm btn-outline" onclick="applyCompanyBroadcastUiNow()">
                📥 تطبيق شكل الشركة المعمّم
              </button>
            ` : '')}
            <button type="button" class="btn btn-sm btn-outline" onclick="resetUiPreferencesToDefault()">🔄 استعادة الافتراضي</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="closeModal()">✕ إغلاق</button>
          </div>
        </div>

        <div class="sub-tabs" style="margin-bottom:14px;">
          <button type="button" class="tab-btn ${_uiCustomizerActiveTab === 'appearance' ? 'active' : ''}" onclick="openUiCustomizerModal('appearance')">🎨 الألوان والخطوط والثيم الفضائي</button>
          <button type="button" class="tab-btn ${_uiCustomizerActiveTab === 'layout' ? 'active' : ''}" onclick="openUiCustomizerModal('layout')">🔀 ترتيب الشبابيك والمؤشرات</button>
          <button type="button" class="tab-btn ${_uiCustomizerActiveTab === 'sound' ? 'active' : ''}" onclick="openUiCustomizerModal('sound')">🔊 أصوات الكتابة والتفاعل</button>
        </div>

        ${_uiCustomizerActiveTab === 'appearance' ? renderAppearanceTab() : _uiCustomizerActiveTab === 'layout' ? renderLayoutTab() : renderSoundTab()}
      </div>
    </div>
  `;
}

function selectUiThemePreset(presetKey) {
  const prefs = getActiveUiPreferences();
  const presetObj = UI_THEME_PRESETS.find(p => p.key === presetKey);
  prefs.themePreset = presetKey;
  if (presetObj && presetObj.forceDark) {
    prefs.colorMode = 'dark';
    if (prefs.typingSoundMode === 'off') {
      // Suggest sci-fi sound gently? Keep user's explicit sound choice untouched (respect mute!)
    }
  }
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal(_uiCustomizerActiveTab);
}

function updateUiCustomColor(field, value) {
  const prefs = getActiveUiPreferences();
  prefs.themePreset = 'custom';
  prefs[field] = value;
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal(_uiCustomizerActiveTab);
}

function setUiFontCategoryFilter(cat) {
  _uiFontCategoryFilter = cat || 'all';
  openUiCustomizerModal('appearance');
}

function applyCustomGoogleFontInput() {
  const inp = document.getElementById('ui-custom-gfont-input');
  const clean = sanitizeCustomFontName(inp ? inp.value : '');
  if (!clean) {
    alert('اكتب اسم الخط بالإنجليزية من Google Fonts (مثال: Reem Kufi أو Aref Ruqaa أو Scheherazade New)');
    return;
  }
  const prefs = getActiveUiPreferences();
  prefs.customFontName = clean;
  prefs.fontKey = 'custom_google';
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal('appearance');
  if (typeof showToast === 'function') showToast(`✅ تم تطبيق الخط: ${clean}`, 'success');
}

function updateUiPrefField(field, value) {
  const prefs = getActiveUiPreferences();
  prefs[field] = value;
  if (field === 'colorMode' && value === 'light') {
    const pObj = UI_THEME_PRESETS.find(p => p.key === prefs.themePreset);
    if (pObj && pObj.forceDark) {
      prefs.themePreset = 'pearl_glass';
    }
  }
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal(_uiCustomizerActiveTab);
}

function selectUiSoundMode(modeKey) {
  const prefs = getActiveUiPreferences();
  prefs.typingSoundMode = modeKey;
  saveLocalUiPreferences(prefs);
  if (modeKey !== 'off') {
    playUiInteractionSound('enter', modeKey, prefs.typingSoundVolume);
  }
  openUiCustomizerModal('sound');
}

function updateUiSoundVolume(pctVal) {
  const prefs = getActiveUiPreferences();
  prefs.typingSoundVolume = Math.max(0.1, Math.min(1, Number(pctVal || 45) / 100));
  saveLocalUiPreferences(prefs);
  if (prefs.typingSoundMode !== 'off') {
    playUiInteractionSound('char', prefs.typingSoundMode, prefs.typingSoundVolume);
  }
}

function moveUiOrderItem(listKey, itemId, delta) {
  const prefs = getActiveUiPreferences();
  const arr = Array.isArray(prefs[listKey]) ? [...prefs[listKey]] : [];
  const idx = arr.indexOf(itemId);
  if (idx === -1) return;
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= arr.length) return;
  const tmp = arr[idx];
  arr[idx] = arr[nextIdx];
  arr[nextIdx] = tmp;
  prefs[listKey] = arr;
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal('layout');
}

function toggleUiHiddenItem(listKey, itemId) {
  const prefs = getActiveUiPreferences();
  const set = new Set(Array.isArray(prefs[listKey]) ? prefs[listKey] : []);
  if (set.has(itemId)) set.delete(itemId);
  else set.add(itemId);
  prefs[listKey] = Array.from(set);
  saveLocalUiPreferences(prefs);
  if (typeof render === 'function') render();
  openUiCustomizerModal('layout');
}

function resetUiPreferencesToDefault() {
  if (!confirm('🔄 هل تريد استعادة الخط والألوان والترتيب الافتراضي للبرنامج على حسابك؟')) return;
  const def = getDefaultUiPreferences();
  def.colorMode = 'light';
  saveLocalUiPreferences(def);
  if (typeof render === 'function') render();
  openUiCustomizerModal(_uiCustomizerActiveTab);
  if (typeof showToast === 'function') showToast('✅ تم استعادة المظهر والترتيب الافتراضي بنجاح', 'success');
}

function applyCompanyBroadcastUiNow() {
  const b = getCompanyBroadcastUiPrefs();
  if (!b) return;
  saveLocalUiPreferences({ ...b });
  if (typeof render === 'function') render();
  openUiCustomizerModal(_uiCustomizerActiveTab);
  if (typeof showToast === 'function') showToast('✅ تم تطبيق الشكل والترتيب المعمّم من الشركاء', 'success');
}

function broadcastUiPreferencesToCompany() {
  if (typeof isFullAdmin !== 'function' || typeof currentUser === 'undefined' || !isFullAdmin(currentUser)) {
    alert('⛔ تعميم الشكل والترتيب على كل الأجهزة متاح للشركاء فقط (عبد المنعم ووهدان)!');
    return;
  }
  if (!confirm('👑 هل تريد تعميم هذا الخط والألوان وترتيب الشبابيك والمؤشرات على جميع أجهزة الـ 8 مستخدمين؟\n(مع احتفاظ كل مستخدم بحرية تخصيص جهازه وصوت الكتابة لاحقاً)')) return;
  const prefs = getActiveUiPreferences();
  const now = new Date().toISOString();
  state.factoryInfo = state.factoryInfo || {};
  state.factoryInfo.companyUiThemeDefault = {
    ...prefs,
    updatedAt: now,
    updatedBy: currentUser?.name || 'الشركاء'
  };
  saveLocalUiPreferences({ ...prefs, updatedAt: now });
  if (typeof saveState === 'function') {
    saveState(`👑🎨 تعميم مظهر وترتيب البرنامج (${prefs.themePreset} / خط ${prefs.fontKey}) على جميع الأجهزة بواسطة ${currentUser?.name}`);
  }
  if (typeof showToast === 'function') showToast('👑✅ تم تعميم المظهر والترتيب على كل الأجهزة بنجاح!', 'success');
  openUiCustomizerModal(_uiCustomizerActiveTab);
}

// Auto-initialize lightweight sound listeners immediately on script load
if (typeof window !== 'undefined') {
  initUiSoundEngineListeners();
}
