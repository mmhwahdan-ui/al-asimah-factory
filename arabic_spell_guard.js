/* ============================================================================
   AL-ASIMAH FACTORY — 100% OFFLINE ARABIC SPELL GUARD & SMART AUTOCOMPLETE (v368)
   ----------------------------------------------------------------------------
   - Zero internet required, < 2ms execution, works on Desktop, Mobile & Windows Panes!
   - Layer 1: Native offline browser Arabic spellcheck (lang="ar" spellcheck="true")
   - Layer 2: Curated Factory/Veneer/Accounting/HR exact typo auto-correction
              on Space/Blur with instant 1-click Undo + "Add to Dictionary"
   - Layer 3: Dynamic local lexicon harvested automatically from factory state
              (Clients, Workers, Drivers, Banks, Wood Types, Expense Categories)
   - Layer 4: Fast offline normalized Arabic Levenshtein fuzzy matcher + prefix
              autocomplete bar right under the active input/textarea!
   - Strict Guard: NEVER alters numbers, English codes (+ABC, ORD-, PLT-), dates,
              passwords, serials, vouchers, phones, or search filters mid-typing!
   ============================================================================ */
(function initAlAsimahArabicSpellGuard() {
  if (typeof window === 'undefined' || window.__alAsimahSpellGuardLoaded) return;
  window.__alAsimahSpellGuardLoaded = true;

  const ENABLED_KEY = 'al_asimah_spellguard_enabled_v1';
  const CUSTOM_DICT_KEY = 'al_asimah_spellguard_custom_v1';

  // High-confidence unambiguous Egyptian/Factory/Accounting Arabic typo -> clean canonical spelling
  const EXACT_TYPOS = {
    // 1) Factory, Wood, Logs & Veneer Production
    'جزع': 'جذع',
    'الجزع': 'الجذع',
    'جزوع': 'جذوع',
    'الجزوع': 'الجذوع',
    'جذوعه': 'جذوع',
    'حربيق': 'حريق',
    'الحربيق': 'الحريق',
    'حرييق': 'حريق',
    'قشره': 'قشرة',
    'القشره': 'القشرة',
    'بالته': 'باليتة',
    'البالته': 'الباليتة',
    'باليته': 'باليتة',
    'الباليته': 'الباليتة',
    'طبليه': 'طبلية',
    'الطبليه': 'الطبلية',
    'تخانه': 'تخانة',
    'التخانه': 'التخانة',
    'تخانات': 'تخانات',
    'جوده': 'جودة',
    'الجوده': 'الجودة',
    'مقشره': 'مقشرة',
    'المقشره': 'المقشرة',
    'غلايه': 'غلاية',
    'الغلايه': 'الغلاية',
    'قصاقيس': 'قصاقيص',
    'القصاقيس': 'القصاقيص',
    'نشاره': 'نشارة',
    'النشاره': 'النشارة',
    'هوالك': 'هوالك',
    'حاويه': 'حاوية',
    'الحاويه': 'الحاوية',
    'رساله': 'رسالة',
    'الرساله': 'الرسالة',
    'بكنج': 'باكنج',
    'باكينج': 'باكنج',
    'مخزان': 'مخزن',
    'المخزان': 'المخزن',
    'مخازين': 'مخازن',
    'المخازين': 'المخازن',
    'قطعه': 'قطعة',
    'القطعه': 'القطعة',
    'كليو': 'كيلو',
    'بلجيكى': 'بلجيكي',
    'البلجيكى': 'البلجيكي',
    'خشبيه': 'خشبية',
    'الخشبيه': 'الخشبية',
    'ماكينه': 'ماكينة',
    'الماكينه': 'الماكينة',
    'مكنه': 'ماكينة',
    'المكنه': 'الماكينة',
    'صيانه': 'صيانة',
    'الصيانه': 'الصيانة',
    'صيانت': 'صيانة',
    'عطال': 'أعطال',
    'الاعطال': 'الأعطال',
    'اعطال': 'أعطال',
    'تشعيل': 'تشغيل',
    'التشعيل': 'التشغيل',
    'تشفيل': 'تشغيل',
    'انتاج': 'إنتاج',
    'الانتاج': 'الإنتاج',
    'انتاجيه': 'إنتاجية',

    // 2) Orders, Sales, Dispatch & Logistics
    'طلبيه': 'طلبية',
    'الطلبيه': 'الطلبية',
    'طالبيه': 'طلبية',
    'الطالبيه': 'الطلبية',
    'طالبيات': 'طلبيات',
    'الطالبيات': 'الطلبيات',
    'فاتوره': 'فاتورة',
    'الفاتوره': 'الفاتورة',
    'فواتير': 'فواتير',
    'سواق': 'سائق',
    'السواق': 'السائق',
    'سياره': 'سيارة',
    'السياره': 'السيارة',
    'عربيه': 'عربية',
    'العربيه': 'العربية',
    'نقله': 'نقلة',
    'النقله': 'النقلة',
    'تحمبل': 'تحميل',
    'التحمبل': 'التحميل',
    'تجهير': 'تجهيز',
    'التجهير': 'التجهيز',
    'تجهيس': 'تجهيز',
    'اذن': 'إذن',
    'الاذن': 'الإذن',
    'ازن': 'إذن',
    'الازن': 'الإذن',
    'اذون': 'أذون',
    'الاذون': 'الأذون',
    'موافقه': 'موافقة',
    'الموافقه': 'الموافقة',
    'مرتجاع': 'مرتجع',
    'المرتجاع': 'المرتجع',
    'تعويز': 'تعويض',
    'التعويز': 'التعويض',
    'شركه': 'شركة',
    'الشركه': 'الشركة',
    'عملا': 'عملاء',
    'العملا': 'العملاء',
    'كميه': 'كمية',
    'الكميه': 'الكمية',
    'بضاعه': 'بضاعة',
    'البضاعه': 'البضاعة',
    'شحنه': 'شحنة',
    'الشحنه': 'الشحنة',
    'توصبل': 'توصيل',

    // 3) Finance, Treasury, Custody & Tax
    'خزنه': 'خزينة',
    'الخزنه': 'الخزينة',
    'خزينه': 'خزينة',
    'الخزينه': 'الخزينة',
    'عهده': 'عهدة',
    'العهده': 'العهدة',
    'تسويه': 'تسوية',
    'التسويه': 'التسوية',
    'فدافون': 'فودافون',
    'فودفون': 'فودافون',
    'فودافوون': 'فودافون',
    'انستاباي': 'إنستاباي',
    'انستا': 'إنستا',
    'كمبياله': 'كمبيالة',
    'الكمبياله': 'الكمبيالة',
    'ايصال': 'إيصال',
    'الايصال': 'الإيصال',
    'دفعه': 'دفعة',
    'الدفعه': 'الدفعة',
    'مديونيه': 'مديونية',
    'المديونيه': 'المديونية',
    'ضريبه': 'ضريبة',
    'الضريبه': 'الضريبة',
    'ضريبيه': 'ضريبية',
    'الضريبيه': 'الضريبية',
    'اجار': 'إيجار',
    'ايجار': 'إيجار',
    'الايجار': 'الإيجار',
    'كهربا': 'كهرباء',
    'الكهربا': 'الكهرباء',
    'انترنت': 'إنترنت',
    'الانترنت': 'الإنترنت',
    'تامين': 'تأمين',
    'التامين': 'التأمين',
    'تامينات': 'تأمينات',
    'التامينات': 'التأمينات',
    'ارباح': 'أرباح',
    'الارباح': 'الأرباح',
    'تكلفه': 'تكلفة',
    'التكلفه': 'التكلفة',
    'تكلفت': 'تكلفة',
    'خسم': 'خصم',
    'الخسم': 'الخصم',
    'اضافه': 'إضافة',
    'الاضافه': 'الإضافة',
    'اضافي': 'إضافي',
    'الاضافي': 'الإضافي',
    'اضافى': 'إضافي',
    'نقدى': 'نقدي',
    'بنكى': 'بنكي',
    'شركا': 'شركاء',
    'الشركا': 'الشركاء',
    'توريد': 'توريد',
    'تحصبل': 'تحصيل',
    'دفترى': 'دفتري',
    'الدفترى': 'الدفتري',

    // 4) HR, Timesheet & General Admin
    'عماله': 'عمالة',
    'العماله': 'العمالة',
    'اجازه': 'إجازة',
    'الاجازه': 'الإجازة',
    'اجازة': 'إجازة',
    'الاجازة': 'الإجازة',
    'سلفه': 'سلفة',
    'السلفه': 'السلفة',
    'سلاف': 'سلف',
    'ملاحظه': 'ملاحظة',
    'ملاحضه': 'ملاحظة',
    'ملاحضات': 'ملاحظات',
    'مسؤل': 'مسؤول',
    'المسؤل': 'المسؤول',
    'اداري': 'إداري',
    'الاداري': 'الإداري',
    'ادارى': 'إداري',
    'الادارى': 'الإداري',
    'اداره': 'إدارة',
    'الاداره': 'الإدارة',
    'اسبوع': 'أسبوع',
    'الاسبوع': 'الأسبوع',
    'اسبوعيه': 'أسبوعية',
    'يوميه': 'يومية',
    'اليوميه': 'اليومية',
    'شهريه': 'شهرية',
    'الشهريه': 'الشهرية',
    'نهائيه': 'نهائية',
    'النهائيه': 'النهائية',
    'متبقيه': 'متبقية',
    'المتبقيه': 'المتبقية',
    'متاخره': 'متأخرة',
    'المتاخره': 'المتأخرة',
    'اخري': 'أخرى',
    'اخرى': 'أخرى',
    'فورى': 'فوري',
    'انشاء': 'إنشاء',
    'الغاء': 'إلغاء',
    'الالغاء': 'الإلغاء',
    'ارسال': 'إرسال',
    'الارسال': 'الإرسال',
    'اعاده': 'إعادة',
    'الاعاده': 'الإعادة',
    'اشعار': 'إشعار',
    'الاشعار': 'الإشعار',
    'اجمالى': 'إجمالي',
    'الاجمالى': 'الإجمالي',
    'اجمالي': 'إجمالي',
    'الاجمالي': 'الإجمالي',
    'الجمعه': 'الجمعة',
    'جمعه': 'جمعة',
    'الاربعاء': 'الأربعاء',
    'اربعاء': 'أربعاء',
    'الاحد': 'الأحد',
    'احد': 'أحد',
    'عبدالمنعم': 'عبد المنعم',
    'اسلام': 'إسلام',
    'امس': 'أمس',
    'النهارده': 'اليوم',
    'الموبيل': 'الموبايل',
    'موبيل': 'موبايل'
  };

  // Curated factory phrases for smart autocomplete suggestions
  const FACTORY_COMMON_PHRASES = [
    'شراء خشب حريق للغلاية',
    'إجازة بإذن',
    'غياب بدون إذن',
    'غياب بإذن',
    'صرف سلفة عامل',
    'تحويل فودافون كاش',
    'تحويل بنكي',
    'تحويل إنستاباي',
    'دفعة تحت الحساب',
    'تسوية ضريبة 1% خصم وإضافة',
    'تأمين طبالي',
    'رد تأمين طبالي',
    'صيانة مقشرة',
    'صيانة مجفف',
    'صيانة غلاية',
    'صيانة مقص',
    'قطع غيار وصيانة',
    'مرتجع مبيعات',
    'إعادة تشغيل منتج تام',
    'تعويض عميل',
    'تغذية عهدة المدير الإداري',
    'توريد للخزينة',
    'مبيعات هوالك',
    'قشرة حور بلجيكي'
  ];

  // Canonical vocabulary words (for fuzzy matching against typos)
  const CANONICAL_BASE_WORDS = Array.from(new Set([
    ...Object.values(EXACT_TYPOS),
    'مصنع', 'العاصمة', 'قشرة', 'حور', 'بلجيكي', 'جذوع', 'خشب', 'حريق', 'غلاية',
    'مجفف', 'مقشرة', 'مقص', 'بلر', 'مخزن', 'مخازن', 'باليتة', 'بالتات', 'طبلية', 'طبالي',
    'طلبية', 'طلبيات', 'تجهيز', 'تحميل', 'سيارة', 'سائق', 'نقلة', 'إذن', 'صرف', 'إضافة',
    'مرتجع', 'تعويض', 'خصم', 'ضريبة', 'فاتورة', 'عميل', 'عملاء', 'مورد', 'شركة',
    'خزينة', 'عهدة', 'تسوية', 'تحويل', 'فودافون', 'كاش', 'إنستاباي', 'شيك', 'كمبيالة',
    'إيصال', 'دفعة', 'تحصيل', 'مديونية', 'رصيد', 'بنك', 'بنوك', 'دولار', 'يورو',
    'مصروفات', 'إيجار', 'كهرباء', 'مياه', 'إنترنت', 'تأمين', 'تأمينات', 'سولار', 'بنزين',
    'صيانة', 'أعطال', 'قطع', 'غيار', 'مستهلكات', 'هوالك', 'قصاقيص', 'نشارة', 'قلوب',
    'عمالة', 'عامل', 'حضور', 'غياب', 'إجازة', 'سلفة', 'سلف', 'جزاء', 'إضافي', 'مرتب', 'مرتبات',
    'تايم', 'شيت', 'تصفية', 'شركاء', 'وهدان', 'عبدالمنعم', 'إسلام', 'محاسب', 'مدير', 'إداري',
    'ملاحظة', 'ملاحظات', 'موافقة', 'اعتماد', 'متبقي', 'تخانة', 'جودة', 'حاوية', 'رسالة', 'باكنج'
  ]));

  let _cachedLexicon = { builtAt: 0, words: [], phrases: [], normWordMap: new Map() };
  let _activeInputEl = null;
  let _suggestBoxEl = null;
  let _undoToastEl = null;
  let _undoTimer = null;
  let _suggestDebounce = null;
  let _lastAutoFix = null; // { el, beforeVal, oldWord, newWord, caret }

  function isEnabled() {
    try {
      const v = localStorage.getItem(ENABLED_KEY);
      return v !== '0';
    } catch (_) {
      return true;
    }
  }

  function setEnabled(flag) {
    try {
      localStorage.setItem(ENABLED_KEY, flag ? '1' : '0');
    } catch (_) {}
    if (!flag) hideSuggestBox();
  }

  function getCustomWordsSet() {
    try {
      const raw = localStorage.getItem(CUSTOM_DICT_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.filter(Boolean).map(w => String(w).trim()) : []);
    } catch (_) {
      return new Set();
    }
  }

  function addCustomWord(word) {
    const clean = String(word || '').trim();
    if (!clean) return;
    const set = getCustomWordsSet();
    set.add(clean);
    try {
      localStorage.setItem(CUSTOM_DICT_KEY, JSON.stringify(Array.from(set).slice(-500)));
    } catch (_) {}
    _cachedLexicon.builtAt = 0; // force refresh
  }

  function normalizeAr(str) {
    return String(str || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel + tatweel
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .trim();
  }

  function isPureArabicWord(w) {
    return /^[\u0621-\u064A]{3,}$/.test(String(w || '').trim());
  }

  function levenshteinMax2(a, b) {
    if (a === b) return 0;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 2) return 3;
    let prev = new Array(lb + 1);
    let curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
      curr[0] = i;
      let rowMin = curr[0];
      const ca = a.charCodeAt(i - 1);
      for (let j = 1; j <= lb; j++) {
        const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        // Adjacent transposition counts as 1 typo (Damerau)
        if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
          val = Math.min(val, (prev[j - 2] || 0) + 1);
        }
        curr[j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > 2) return 3;
      const tmp = prev; prev = curr; curr = tmp;
    }
    return prev[lb];
  }

  function rebuildDynamicLexicon(force = false) {
    const now = Date.now();
    if (!force && _cachedLexicon.builtAt && (now - _cachedLexicon.builtAt) < 30000) {
      return _cachedLexicon;
    }
    const wordSet = new Set(CANONICAL_BASE_WORDS);
    const phraseSet = new Set(FACTORY_COMMON_PHRASES);
    const customSet = getCustomWordsSet();
    for (const cw of customSet) wordSet.add(cw);

    const addPhraseAndWords = (raw) => {
      const clean = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length < 3) return;
      if (/[\u0621-\u064A]/.test(clean) && clean.length <= 48) {
        phraseSet.add(clean);
      }
      for (const tok of clean.split(/[\s\-_/()\[\]،,.:;+]+/)) {
        if (isPureArabicWord(tok)) wordSet.add(tok);
      }
    };

    try {
      const st = (typeof state !== 'undefined' && state) ? state : null;
      if (st) {
        for (const p of (st.partners || [])) if (p?.name) addPhraseAndWords(p.name);
        for (const w of (st.workerRoster || [])) if (w?.name) addPhraseAndWords(w.name);
        for (const m of (st.managementStaffRoster || [])) if (m?.name) addPhraseAndWords(m.name);
        for (const u of (st.users || [])) if (u?.name) addPhraseAndWords(u.name);
        for (const b of (st.companyBankAccounts || [])) {
          if (b?.bankName) addPhraseAndWords(b.bankName);
          if (b?.name) addPhraseAndWords(b.name);
        }
        for (const c of (st.customExpenseCategories || [])) {
          if (c?.label) addPhraseAndWords(c.label);
        }
        for (const o of (st.productionOrders || []).slice(-60)) {
          for (const cd of (o?.carDispatches || [])) {
            if (cd?.driverName) addPhraseAndWords(cd.driverName);
          }
        }
      }
    } catch (_) {}

    const words = Array.from(wordSet);
    const normWordMap = new Map();
    for (const w of words) {
      const nw = normalizeAr(w);
      if (nw && !normWordMap.has(nw)) normWordMap.set(nw, w);
    }
    _cachedLexicon = {
      builtAt: now,
      words,
      phrases: Array.from(phraseSet),
      normWordMap
    };
    return _cachedLexicon;
  }

  function isEligibleInput(el) {
    if (!el || el.readOnly || el.disabled) return false;
    if (el.getAttribute('data-no-spellguard') === '1') return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag !== 'INPUT') return false;
    const tp = String(el.type || 'text').toLowerCase();
    if (tp !== 'text' && tp !== 'search') return false;
    const idName = `${el.id || ''} ${el.name || ''} ${el.placeholder || ''}`.toLowerCase();
    if (/pass|pin|serial|voucher|plate|phone|mobile|whatsapp|email|http|url|ip|json|code|كود|رقم الإذن|رقم الشيك|سيريال|لوحة|تليفون|موبايل|هاتف|كلمة المرور/.test(idName)) {
      return false;
    }
    return true;
  }

  function isSearchOnlyInput(el) {
    const tp = String(el?.type || '').toLowerCase();
    const idName = `${el?.id || ''} ${el?.name || ''} ${el?.placeholder || ''}`.toLowerCase();
    return tp === 'search' || /search|filter|بحث|فلتر/.test(idName);
  }

  function getWordContextAtCaret(val, caret) {
    const pos = Math.max(0, Math.min(caret, val.length));
    let start = pos;
    while (start > 0 && /[\u0621-\u064A\u064B-\u065F\u0670]/.test(val[start - 1])) start--;
    let end = pos;
    while (end < val.length && /[\u0621-\u064A\u064B-\u065F\u0670]/.test(val[end])) end++;
    return {
      start,
      end,
      word: val.slice(start, end)
    };
  }

  function lookupExactCorrection(word) {
    const w = String(word || '').trim();
    if (!isPureArabicWord(w)) return '';
    const customSet = getCustomWordsSet();
    if (customSet.has(w)) return '';
    if (Object.prototype.hasOwnProperty.call(EXACT_TYPOS, w)) {
      const target = EXACT_TYPOS[w];
      return target && target !== w ? target : '';
    }
    return '';
  }

  function findSuggestionsForWord(word, fullTextBeforeCaret = '') {
    const w = String(word || '').trim();
    if (!isPureArabicWord(w)) return { exactFix: '', items: [] };
    const lex = rebuildDynamicLexicon();
    const customSet = getCustomWordsSet();
    if (customSet.has(w)) return { exactFix: '', items: [] };

    const exactFix = lookupExactCorrection(w);
    const nw = normalizeAr(w);
    const items = [];
    const seen = new Set([w]);

    const pushItem = (text, kind, replaceWholePhrase = false) => {
      if (!text || seen.has(text)) return;
      seen.add(text);
      items.push({ text, kind, replaceWholePhrase });
    };

    if (exactFix) {
      pushItem(exactFix, 'fix', false);
    }

    // 1) Phrase prefix / substring completion (clients, workers, factory phrases) when user typed >= 3 chars
    const trimmedFull = String(fullTextBeforeCaret || '').trim();
    const normFull = normalizeAr(trimmedFull);
    if (normFull.length >= 3) {
      for (const ph of lex.phrases) {
        if (items.length >= 4) break;
        const nph = normalizeAr(ph);
        if (nph !== normFull && (nph.startsWith(normFull) || (normFull.length >= 4 && nph.includes(normFull)))) {
          pushItem(ph, 'phrase', true);
        }
      }
    }

    // 2) Normalized exact match with better hamza/ta-marbuta spelling in factory lexicon
    const normMatch = lex.normWordMap.get(nw);
    if (normMatch && normMatch !== w) {
      pushItem(normMatch, 'fix', false);
    }

    // 3) Fuzzy typo suggestions (edit distance 1, or 2 for longer words >= 5 chars)
    if (!lex.normWordMap.has(nw) && items.length < 4) {
      const scored = [];
      const maxDist = nw.length >= 5 ? 2 : 1;
      for (const cand of lex.words) {
        const nc = normalizeAr(cand);
        if (!nc || Math.abs(nc.length - nw.length) > maxDist) continue;
        // Speed filter: share first or last character
        if (nc[0] !== nw[0] && nc[nc.length - 1] !== nw[nw.length - 1]) continue;
        const d = levenshteinMax2(nw, nc);
        if (d > 0 && d <= maxDist) {
          scored.push({ cand, d, sameFirst: nc[0] === nw[0] ? 0 : 1 });
        }
      }
      scored.sort((a, b) => (a.d - b.d) || (a.sameFirst - b.sameFirst) || (a.cand.length - b.cand.length));
      for (const sc of scored.slice(0, 3)) {
        if (items.length >= 4) break;
        pushItem(sc.cand, 'fuzzy', false);
      }
    }

    // 4) Single-word prefix autocomplete from factory lexicon (e.g. typing "فودا" -> "فودافون")
    if (items.length < 4 && nw.length >= 3) {
      for (const cand of lex.words) {
        if (items.length >= 4) break;
        const nc = normalizeAr(cand);
        if (nc.length > nw.length && nc.startsWith(nw)) {
          pushItem(cand, 'auto', false);
        }
      }
    }

    return { exactFix, items: items.slice(0, 4) };
  }

  function replaceWordInInput(el, start, end, replacement, appendSpace = false) {
    if (!el) return;
    const val = String(el.value || '');
    const before = val.slice(0, start);
    const after = val.slice(end);
    const sep = appendSpace && !after.startsWith(' ') ? ' ' : '';
    const nextVal = before + replacement + sep + after;
    const nextCaret = before.length + replacement.length + sep.length;
    el.value = nextVal;
    try { el.setSelectionRange(nextCaret, nextCaret); } catch (_) {}
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
  }

  function ensureUndoToastEl() {
    if (_undoToastEl && document.body.contains(_undoToastEl)) return _undoToastEl;
    const div = document.createElement('div');
    div.id = 'al-asimah-spellguard-undo';
    div.setAttribute('dir', 'rtl');
    div.style.cssText = 'display:none;position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:999998;background:#0f172a;color:#fff;border:1.5px solid #10b981;border-radius:999px;padding:6px 12px;font-family:"Cairo",Tahoma,sans-serif;font-size:0.76rem;font-weight:800;box-shadow:0 10px 28px rgba(0,0,0,0.32);align-items:center;gap:8px;max-width:94vw;';
    document.body.appendChild(div);
    _undoToastEl = div;
    return div;
  }

  function showUndoAutoFixBanner(fixInfo) {
    _lastAutoFix = fixInfo;
    const box = ensureUndoToastEl();
    box.innerHTML = `
      <span>✨ تصحيح إملائي: <s style="color:#fca5a5;">${fixInfo.oldWord}</s> ← <strong style="color:#34d399;">${fixInfo.newWord}</strong></span>
      <button type="button" id="sg-undo-btn" style="background:#f59e0b;color:#0f172a;border:none;border-radius:999px;padding:2px 9px;font-weight:900;font-size:0.72rem;cursor:pointer;font-family:inherit;">↩️ تراجع</button>
    `;
    box.style.display = 'inline-flex';
    const undoBtn = box.querySelector('#sg-undo-btn');
    if (undoBtn) {
      undoBtn.onmousedown = (e) => {
        e.preventDefault();
        if (_lastAutoFix && _lastAutoFix.el) {
          addCustomWord(_lastAutoFix.oldWord);
          _lastAutoFix.el.value = _lastAutoFix.beforeVal;
          try { _lastAutoFix.el.setSelectionRange(_lastAutoFix.caret, _lastAutoFix.caret); } catch (_) {}
          try { _lastAutoFix.el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
          _lastAutoFix.el.focus();
        }
        box.style.display = 'none';
      };
    }
    clearTimeout(_undoTimer);
    _undoTimer = setTimeout(() => { box.style.display = 'none'; }, 3800);
  }

  function ensureSuggestBoxEl() {
    if (_suggestBoxEl && document.body.contains(_suggestBoxEl)) return _suggestBoxEl;
    const box = document.createElement('div');
    box.id = 'al-asimah-spellguard-box';
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'display:none;position:fixed;z-index:999997;background:#ffffff;color:#0f172a;border:1.5px solid #0d9488;border-radius:11px;box-shadow:0 12px 32px rgba(15,23,42,0.22);padding:5px 7px;font-family:"Cairo",Tahoma,sans-serif;max-width:min(460px,94vw);';
    document.body.appendChild(box);
    _suggestBoxEl = box;
    return box;
  }

  function hideSuggestBox() {
    if (_suggestBoxEl) _suggestBoxEl.style.display = 'none';
  }

  function showSuggestBoxForInput(el, wordCtx, items) {
    if (!el || !items || items.length === 0) {
      hideSuggestBox();
      return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideSuggestBox();
      return;
    }

    const box = ensureSuggestBoxEl();
    const hasFuzzy = items.some(it => it.kind === 'fix' || it.kind === 'fuzzy');
    box.innerHTML = `
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;">
        <span style="font-size:0.68rem;font-weight:900;color:#0f766e;padding:0 3px;">${hasFuzzy ? '✍️ تصحيح:' : '💡 اقتراح:'}</span>
        ${items.map((it, idx) => `
          <button type="button" data-sg-idx="${idx}" style="border:1px solid ${it.kind === 'fix' || it.kind === 'fuzzy' ? '#059669' : '#cbd5e1'};background:${it.kind === 'fix' || it.kind === 'fuzzy' ? '#ecfdf5' : '#f8fafc'};color:${it.kind === 'fix' || it.kind === 'fuzzy' ? '#065f46' : '#0f172a'};border-radius:8px;padding:3px 9px;font-size:0.76rem;font-weight:900;cursor:pointer;font-family:inherit;white-space:nowrap;">
            ${it.kind === 'phrase' ? '📋 ' : ''}${it.text}
          </button>
        `).join('')}
        ${hasFuzzy ? `
          <button type="button" data-sg-add-dict="1" title="حفظ الكلمة «${wordCtx.word}» في قاموس المصنع" style="border:1px dashed #94a3b8;background:#fff;color:#475569;border-radius:8px;padding:2px 7px;font-size:0.68rem;font-weight:800;cursor:pointer;font-family:inherit;">
            ➕ حفظ بالقاموس
          </button>
        ` : ''}
        <button type="button" data-sg-close="1" title="إغلاق" style="border:none;background:transparent;color:#94a3b8;cursor:pointer;font-weight:900;font-size:0.76rem;padding:0 3px;">✕</button>
      </div>
    `;

    box.querySelectorAll('button[data-sg-idx]').forEach(btn => {
      btn.onmousedown = (e) => {
        e.preventDefault();
        const item = items[Number(btn.getAttribute('data-sg-idx'))];
        if (!item || !el) return;
        if (item.replaceWholePhrase) {
          el.value = item.text;
          try { el.setSelectionRange(item.text.length, item.text.length); } catch (_) {}
          try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        } else {
          replaceWordInInput(el, wordCtx.start, wordCtx.end, item.text, true);
        }
        hideSuggestBox();
        el.focus();
      };
    });

    const addBtn = box.querySelector('[data-sg-add-dict]');
    if (addBtn) {
      addBtn.onmousedown = (e) => {
        e.preventDefault();
        addCustomWord(wordCtx.word);
        hideSuggestBox();
        el.focus();
      };
    }
    const closeBtn = box.querySelector('[data-sg-close]');
    if (closeBtn) {
      closeBtn.onmousedown = (e) => {
        e.preventDefault();
        hideSuggestBox();
      };
    }

    box.style.display = 'block';
    const bRect = box.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    let top = rect.bottom + 4;
    if (top + bRect.height > vh - 8) {
      top = Math.max(8, rect.top - bRect.height - 4);
    }
    // Align right edge with input right edge in RTL
    let left = Math.min(vw - bRect.width - 8, Math.max(8, rect.right - bRect.width));
    box.style.top = `${top}px`;
    box.style.left = `${left}px`;
  }

  function tryAutoCorrectPreviousWordOnBoundary(el, boundaryChar) {
    if (!isEnabled() || !isEligibleInput(el) || isSearchOnlyInput(el)) return false;
    const val = String(el.value || '');
    const caret = typeof el.selectionStart === 'number' ? el.selectionStart : val.length;
    if (caret < 3) return false;

    // If boundaryChar === ' ', the space was just inserted at caret - 1
    const scanEnd = boundaryChar === ' ' ? caret - 1 : caret;
    if (scanEnd <= 0) return false;
    const ctx = getWordContextAtCaret(val, scanEnd);
    if (!ctx.word || ctx.end !== scanEnd) return false;

    const fix = lookupExactCorrection(ctx.word);
    if (!fix || fix === ctx.word) return false;

    const beforeVal = val;
    const before = val.slice(0, ctx.start);
    const after = val.slice(ctx.end);
    el.value = before + fix + after;
    const newCaret = caret + (fix.length - ctx.word.length);
    try { el.setSelectionRange(newCaret, newCaret); } catch (_) {}
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    showUndoAutoFixBanner({ el, beforeVal, oldWord: ctx.word, newWord: fix, caret });
    return true;
  }

  function autoCorrectAllExactTyposOnBlur(el) {
    if (!isEnabled() || !isEligibleInput(el) || isSearchOnlyInput(el)) return;
    const val = String(el.value || '');
    if (!val || !/[\u0621-\u064A]/.test(val)) return;
    let changed = false;
    let lastPair = null;
    const nextVal = val.replace(/[\u0621-\u064A]{3,}/g, (tok) => {
      const fix = lookupExactCorrection(tok);
      if (fix && fix !== tok) {
        changed = true;
        lastPair = { oldWord: tok, newWord: fix };
        return fix;
      }
      return tok;
    });
    if (changed && nextVal !== val) {
      const beforeVal = val;
      el.value = nextVal;
      try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      if (lastPair) {
        showUndoAutoFixBanner({ el, beforeVal, oldWord: lastPair.oldWord, newWord: lastPair.newWord, caret: beforeVal.length });
      }
    }
  }

  // Event delegation across entire app (including dynamically rendered modals & Windows iframes!)
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!isEligibleInput(el)) {
      hideSuggestBox();
      return;
    }
    _activeInputEl = el;
    try {
      if (!el.getAttribute('lang')) el.setAttribute('lang', 'ar');
      el.setAttribute('spellcheck', 'true');
    } catch (_) {}
  }, true);

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!isEnabled() || !isEligibleInput(el)) return;
    _activeInputEl = el;

    const val = String(el.value || '');
    const caret = typeof el.selectionStart === 'number' ? el.selectionStart : val.length;
    const lastTyped = caret > 0 ? val[caret - 1] : '';

    // Instant exact auto-correct right when pressing Space or Arabic comma/period
    if (lastTyped === ' ' || lastTyped === '،' || lastTyped === '.') {
      const didFix = tryAutoCorrectPreviousWordOnBoundary(el, ' ');
      if (didFix) {
        hideSuggestBox();
        return;
      }
    }

    clearTimeout(_suggestDebounce);
    _suggestDebounce = setTimeout(() => {
      if (!el || document.activeElement !== el) return;
      const curVal = String(el.value || '');
      const curCaret = typeof el.selectionStart === 'number' ? el.selectionStart : curVal.length;
      const ctx = getWordContextAtCaret(curVal, curCaret);
      if (!ctx.word || ctx.word.length < 3) {
        hideSuggestBox();
        return;
      }
      const { items } = findSuggestionsForWord(ctx.word, curVal.slice(0, curCaret));
      if (items.length > 0) {
        showSuggestBoxForInput(el, ctx, items);
      } else {
        hideSuggestBox();
      }
    }, 150);
  }, true);

  document.addEventListener('focusout', (e) => {
    const el = e.target;
    setTimeout(() => {
      if (document.activeElement !== _activeInputEl) {
        hideSuggestBox();
      }
    }, 120);
    if (isEligibleInput(el)) {
      autoCorrectAllExactTyposOnBlur(el);
    }
  }, true);

  document.addEventListener('scroll', () => {
    if (_suggestBoxEl && _suggestBoxEl.style.display !== 'none') hideSuggestBox();
  }, true);

  window.AlAsimahSpellGuard = {
    isEnabled,
    setEnabled,
    addCustomWord,
    getCustomWords: () => Array.from(getCustomWordsSet()),
    refreshLexicon: () => rebuildDynamicLexicon(true),
    correctTextOffline: (txt) => String(txt || '').replace(/[\u0621-\u064A]{3,}/g, (tok) => lookupExactCorrection(tok) || tok)
  };
})();
