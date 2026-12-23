/* ============================================================================
   UNIVERSAL AUTOMATIC TABLE TOTALS ENGINE (v204)
   - Automatically adds a clean, live-updating <tfoot data-auto-total-footer="1">
     row underneath EVERY data table in the system (main views, modals, reports)
     that doesn't already have a manual <tfoot> or manual totals row.
   - Respects hidden/filtered rows (display:none) so searching any table
     instantly updates its totals row!
   - Smart Arabic column classification prevents nonsense sums (dates, codes,
     phone numbers, unit prices, thicknesses, %, statuses, action buttons) and
     displays the final balance for running-balance columns instead of summing.
   ============================================================================ */

(function () {
  'use strict';

  const ARABIC_DIGITS_MAP = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };

  function normalizeDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, d => ARABIC_DIGITS_MAP[d] || d)
      .replace(/٬/g, ',')
      .replace(/٫/g, '.')
      .replace(/−/g, '-')
      .replace(/–/g, '-');
  }

  function formatTotalMoney(val) {
    if (typeof fmtMoney === 'function') return fmtMoney(val);
    return Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ج.م';
  }

  function formatTotalNum(val, decimals) {
    if (typeof fmtNum === 'function') return fmtNum(val, decimals);
    return Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function classifyTableColumnForTotals(headerText) {
    const h = String(headerText || '').replace(/\s+/g, ' ').trim();
    if (!h) return 'skip';

    // 1. Running balance columns -> take LAST visible value, NEVER sum
    if (/(رصيد\s*(الخزنة|العهدة|الحساب|البنك|التراكمي|الجاري|النهائي|بعد)|الرصيد\s*(التراكمي|الجاري|النهائي|بعد|المتبقي\s*بالخزنة))/.test(h)) {
      return 'last_balance';
    }

    // 2. Explicit total / sum headers take precedence even if containing "سعر"
    const isExplicitTotal = /(إجمالي|اجمالي|الإجمالي|الاجمالي|المجموع|صافي)/.test(h);

    // 3. Hard-skip non-summable headers
    if (!isExplicitTotal) {
      if (/^(#|م|م\.|التسلسل|الكود|كود|رقم|الرقم)$/.test(h)) return 'skip';
      if (/(^رقم\s|تاريخ|التاريخ|الوقت|الساعة|موعد|صلاحية|هاتف|تليفون|موبايل|كود|الكود|المستند)/.test(h)) return 'skip';
      if (/((?:^|\s)سعر(?:\s|$)|السعر|قيمة\s+(البالتة|الطبلية|الوحدة|المتر|القطعة|الفرخ)|تخانة|التخانة|التخانات|الجودات|الأصناف|مقاس|المقاس|عرض|طول|نسبة|%|متوسط|الحد\s+الأدنى)/.test(h)) return 'skip';
      if (/(الاسم|(?:^|\s)اسم(?:\s|$)|العميل|المورد|المصنع|الموظف|العامل|السائق|السيارة|أذون|إذن|اللوحة|الصنف|النوع|الحالة|البيان|وصف|الوصف|التفاصيل|تفاصيل|سجل\s*(التنفيذ|النشاط|المراجعة|الأحداث)|الحدث|الرسالة|الوظيفة|الصلاحية|ملاحظ|بواسطة|المستخدم|الدور|إجراء|الإجراء|إجراءات|تعديل|حذف|طباعة|تحكم|طريقة|الخزنة|الجهة|الفرع|المدينة|عنوان|البند|الفئة|القسم|الشهر|الوردية|المخزن|الموقع)/.test(h)) {
        return 'skip';
      }
    }

    // 3b. Mixed "القيمة / الكمية" columns -> auto-detect real unit from cells (NEVER force ج.م on قطعة!)
    if (/(القيمة|قيمة)/.test(h) && /(الكمية|كمية|عدد|العدد)/.test(h)) {
      return 'auto';
    }

    // 4. Money headers
    if (/(مبلغ|المبلغ|قيمة|القيمة|مدين|دائن|مدفوع|المدفوع|مسدد|المسدد|متبقي|المتبقي|وارد|الوارد|منصرف|المنصرف|مصروف|المصروف|تأمين|التأمين|تحصيل|(?:^|\s)رد(?:\s|$)|الرد|مديونية|المديونية|مستحق|فواتير|الفواتير|دفعات|الدفعات|راتب|الراتب|أجر|الأجر|سلف|خصم|إضافي|ربح|الربح|تكلفة|التكلفة|سحب|إيداع|عهدة|شيكات|المسحوبات|المدفوعات|إجمالي\s*(السعر|التكلفة|القيمة|الفاتورة|المبلغ)|صافي\s*(الربح|المبلغ|الحساب|المديونية|الراتب))/.test(h)) {
      return 'money';
    }

    // 5. Quantity / count / area / weight headers
    if (/(عدد|العدد|كمية|الكمية|قطعة|قطع|فرخ|أفرخ|بالتة|بالتات|طبلية|طبالي|مسلم|مستلم|مرتجع|طرفه|المساحة|م²|م³|متر|وزن|الوزن|كجم|طن|لتر|جالون|طلبية|طلبيات|أيام|ساعات|حضور|غياب|تأخير|إجمالي|اجمالي|رصيد\s*(المخزن|الصنف|الحالي)|المتوفر|المتاح)/.test(h)) {
      return 'qty';
    }

    return 'auto';
  }

  function detectUnitFromText(text) {
    const s = String(text || '');
    if (/(ج\.م|جنيه|EGP)/.test(s)) return 'ج.م';
    if (/(\$|دولار|USD)/.test(s)) return '$';
    if (/(€|يورو|EUR)/.test(s)) return '€';
    if (/(طبلية|طبالي)/.test(s)) return 'طبلية';
    if (/(بالتة|بالتات)/.test(s)) return 'بالتة';
    if (/(قطعة|قطع|(?:^|\s)ق(?:\s|$))/.test(s)) return 'قطعة';
    if (/(فرخ|أفرخ)/.test(s)) return 'فرخ';
    if (/(جذع|جذوع)/.test(s)) return 'جذع';
    if (/(م³|م3)/.test(s)) return 'م³';
    if (/(م²|م2)/.test(s)) return 'م²';
    if (/(متر|(?:^|\s)م(?:\s|$))/.test(s) && !/ج\.م/.test(s)) return 'متر';
    if (/(كجم|كيلو)/.test(s)) return 'كجم';
    if (/((?:^|\s)طن(?:\s|$))/.test(s)) return 'طن';
    if (/(لتر)/.test(s)) return 'لتر';
    if (/(طلبية|طلبيات)/.test(s)) return 'طلبية';
    if (/(شيك)/.test(s)) return 'شيك';
    if (/(ساعة|ساعات)/.test(s)) return 'ساعة';
    if (/(يوم|أيام)/.test(s)) return 'يوم';
    return '';
  }

  function parseTableCellMetricForTotals(rawText, colKind) {
    const cleaned = normalizeDigits(rawText).trim();
    if (!cleaned || /^[-—–]+$/.test(cleaned)) return null;

    // Look at the first non-empty line, AND also keep a single-line collapsed version for wrapped money cells (e.g. "79 س =\n+1,580 ج.م")
    const firstLine = cleaned.split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
    const singleLine = cleaned.replace(/\s+/g, ' ').trim();
    if (!firstLine) return null;

    // Reject long narrative log sentences on 'auto' columns so prose audit logs NEVER produce nonsense sums!
    if (colKind === 'auto') {
      const arabicWords = firstLine.match(/[\u0621-\u064A]{2,}/g) || [];
      if (firstLine.length > 42 || arabicWords.length > 4) return null;
    }

    // Reject dates (YYYY-MM-DD, DD/MM/YYYY) or voucher codes (CL-101, ORD-2026-101, PDEP-123)
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(firstLine) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(firstLine)) return null;
    if (/^[A-Za-z]{2,}-\d+/.test(firstLine)) return null;
    // Reject Egyptian phone numbers (010xxxxxxxx etc.)
    if (/^01[0125]\d{8}$/.test(firstLine.replace(/[\s-]/g, ''))) return null;
    // Reject percentages when column is auto
    if (colKind === 'auto' && /%/.test(firstLine)) return null;

    // v334: Prefer a money token across BOTH firstLine and wrapped singleLine (so "79 س = +1,580 ج.م" extracts 1580 EGP, NEVER 79 hours!)
    const moneyRe = /([+-]?\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?|[+-]?\s*\d+(?:\.\d+)?)\s*(?:ج\.م|جنيه|EGP)/;
    const moneyMatch = firstLine.match(moneyRe) || ((colKind === 'money' || /(?:ج\.م|جنيه|EGP)/.test(singleLine)) ? singleLine.match(moneyRe) : null);
    let numStr = '';
    let unit = detectUnitFromText(firstLine) || (moneyMatch ? 'ج.م' : '');

    if (moneyMatch) {
      numStr = moneyMatch[1];
      unit = 'ج.م';
    } else {
      // Remove dates/codes inside mixed lines before extracting primary number
      const stripped = firstLine
        .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
        .replace(/\b[A-Za-z]{2,}-\d+(?:-\d+)?\b/g, ' ');
      const m = stripped.match(/([+-]?\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?|[+-]?\s*\d+(?:\.\d+)?)/);
      if (!m) return null;
      numStr = m[1];
    }

    const numeric = Number(numStr.replace(/[\s,]/g, ''));
    if (!Number.isFinite(numeric)) return null;

    let signed = numeric;
    if (signed > 0) {
      if (/(?:^|\s)له\s*:|(?:^|\s)دائن\s*\(له\)/.test(firstLine)) {
        signed = -signed;
      } else if (/^\s*[-−]/.test(firstLine) && !/^\s*-/.test(numStr) && !/\+/.test(numStr)) {
        signed = -signed;
      }
    }

    const explicitNonMoneyUnit = Boolean(unit && unit !== 'ج.م' && unit !== '$' && unit !== '€');
    const isMoney = colKind === 'money'
      ? (unit === 'ج.م' || unit === '$' || unit === '€' || !explicitNonMoneyUnit)
      : (!explicitNonMoneyUnit && (unit === 'ج.م' || unit === '$' || unit === '€'));
    return { value: signed, isMoney, unit: isMoney ? (unit || 'ج.م') : unit };
  }

  function getCellEffectiveText(td) {
    if (!td) return '';
    const inp = td.querySelector && td.querySelector('input[type="number"]');
    if (inp && inp.value !== undefined && inp.value !== '') {
      return String(inp.value);
    }
    return td.innerText !== undefined ? td.innerText : (td.textContent || '');
  }

  function isRowHidden(tr) {
    if (!tr) return true;
    if (tr.hidden) return true;
    if (tr.style && tr.style.display === 'none') return true;
    if (tr.id && tr.id.includes('empty-search-row')) return true;
    return false;
  }

  function attachAutoTotalFooterToTable(table) {
    if (!table || table.tagName !== 'TABLE') return false;
    if (table.getAttribute('data-no-auto-total') === '1') return false;
    if (table.classList && (table.classList.contains('ts-paper-grid') || table.classList.contains('no-auto-total'))) return false;
    // Never inject screen auto-total footers into official print/PDF/image documents!
    if (table.closest && table.closest('#print-area, #standalone-print-body, .pdf-report-wrap, [data-no-auto-total="1"]')) return false;

    // Respect any existing manual <tfoot>
    const existingTfoot = table.querySelector(':scope > tfoot');
    if (existingTfoot && existingTfoot.getAttribute('data-auto-total-footer') !== '1') {
      return false;
    }

    const thead = table.querySelector(':scope > thead');
    const tbody = table.querySelector(':scope > tbody');
    if (!thead || !tbody) return false;

    const headRows = Array.from(thead.querySelectorAll(':scope > tr'));
    if (headRows.length === 0) return false;
    const headerCells = Array.from(headRows[headRows.length - 1].children).filter(el => el.tagName === 'TH' || el.tagName === 'TD');
    if (headerCells.length < 2) return false;
    // Skip complex multi-colspan header grids where column alignment isn't 1:1
    if (headerCells.some(th => Number(th.getAttribute('colspan') || 1) > 1)) return false;

    const colCount = headerCells.length;
    const allBodyRows = Array.from(tbody.querySelectorAll(':scope > tr'));
    const visibleDataRows = allBodyRows.filter(tr => {
      if (isRowHidden(tr)) return false;
      const tds = Array.from(tr.children).filter(el => el.tagName === 'TD' || el.tagName === 'TH');
      if (tds.length === 0) return false;
      // Ignore single empty-state row spanning all columns
      if (tds.length === 1 && Number(tds[0].getAttribute('colspan') || 1) >= Math.max(2, colCount - 1)) return false;
      return true;
    });

    if (visibleDataRows.length === 0) {
      if (existingTfoot) existingTfoot.remove();
      return false;
    }

    // Respect tables that already put a manual totals row as the last row of <tbody>
    const lastRow = visibleDataRows[visibleDataRows.length - 1];
    const lastRowLeadText = Array.from(lastRow.children).slice(0, 2).map(el => (el.textContent || '').trim()).join(' ');
    if (/(الإجمالي|الاجمالي|إجمالي\s+ال|المجموع|الإجمالى)/.test(lastRowLeadText)) {
      if (existingTfoot) existingTfoot.remove();
      return false;
    }

    // Verify column alignment matches (skip irregular colspan rows from per-column sums)
    const alignedRows = visibleDataRows.filter(tr => {
      const tds = Array.from(tr.children).filter(el => el.tagName === 'TD' || el.tagName === 'TH');
      return tds.length === colCount && !tds.some(td => Number(td.getAttribute('colspan') || 1) > 1);
    });

    const colStats = headerCells.map((th, idx) => {
      const headerText = (th.textContent || '').trim();
      const kind = idx === 0 ? 'label' : classifyTableColumnForTotals(headerText);
      return {
        idx,
        headerText,
        kind,
        sum: 0,
        count: 0,
        moneyVotes: 0,
        unitCounts: {},
        lastBalanceText: ''
      };
    });

    for (const tr of alignedRows) {
      const tds = Array.from(tr.children);
      for (let i = 1; i < colCount; i++) {
        const st = colStats[i];
        if (st.kind === 'skip') continue;
        const txt = getCellEffectiveText(tds[i]).trim();
        if (!txt || /^[-—–]+$/.test(txt)) continue;

        if (st.kind === 'last_balance') {
          const firstLine = txt.split(/\r?\n/).map(s => s.trim()).find(Boolean) || txt;
          if (firstLine && !/^(عيني|بنكي|—|-)$/.test(firstLine)) {
            st.lastBalanceText = firstLine;
            st.count++;
          }
          continue;
        }

        const parsed = parseTableCellMetricForTotals(txt, st.kind);
        if (!parsed) continue;
        st.sum = +(st.sum + parsed.value).toFixed(4);
        st.count++;
        if (parsed.isMoney) st.moneyVotes++;
        if (parsed.unit) st.unitCounts[parsed.unit] = (st.unitCounts[parsed.unit] || 0) + 1;
      }
    }

    // Build footer row cells
    const cellsHtml = colStats.map((st, idx) => {
      if (idx === 0) {
        return `<td style="white-space:nowrap;"><strong>📊 الإجمالي (${visibleDataRows.length})</strong></td>`;
      }
      if (st.kind === 'last_balance' && st.lastBalanceText) {
        return `<td style="white-space:nowrap;color:#5b21b6;"><strong>آخر رصيد: ${st.lastBalanceText}</strong></td>`;
      }
      if (st.kind === 'skip' || st.count === 0) {
        return `<td style="color:var(--text-muted);">—</td>`;
      }
      // For 'auto' columns, require at least half of non-empty rows (or >=1 with explicit money/unit) to be numeric
      const topUnit = Object.entries(st.unitCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      if (st.kind === 'auto' && !topUnit && st.moneyVotes === 0 && st.count < Math.ceil(alignedRows.length * 0.6)) {
        return `<td style="color:var(--text-muted);">—</td>`;
      }

      const isMoneyCol = st.kind === 'money' || st.moneyVotes >= Math.ceil(st.count / 2) || topUnit === 'ج.م' || topUnit === '$';
      if (isMoneyCol) {
        const formatted = topUnit === '$'
          ? `$${formatTotalNum(st.sum, 2)}`
          : formatTotalMoney(st.sum);
        return `<td style="white-space:nowrap;"><strong>${formatted}</strong></td>`;
      }

      const isInt = Math.abs(st.sum - Math.round(st.sum)) < 0.001;
      const formattedNum = formatTotalNum(st.sum, isInt ? 0 : 2);
      return `<td style="white-space:nowrap;"><strong>${formattedNum}${topUnit ? ' ' + topUnit : ''}</strong></td>`;
    }).join('');

    const footerHtml = `<tr class="table-total-row">${cellsHtml}</tr>`;
    const tfoot = existingTfoot || document.createElement('tfoot');
    tfoot.setAttribute('data-auto-total-footer', '1');
    if (tfoot.innerHTML !== footerHtml) {
      tfoot.innerHTML = footerHtml;
    }
    if (!existingTfoot) {
      table.appendChild(tfoot);
    }
    return true;
  }

  let _autoTotalsTimer = null;
  let _isMutatingAutoTotals = false;

  function refreshAllAutoTableTotals(root) {
    if (_isMutatingAutoTotals) return;
    const container = root || document;
    if (!container || !container.querySelectorAll) return;
    _isMutatingAutoTotals = true;
    try {
      const tables = container.querySelectorAll('table');
      tables.forEach(tbl => {
        try { attachAutoTotalFooterToTable(tbl); } catch (_) {}
      });
    } finally {
      _isMutatingAutoTotals = false;
    }
  }

  function scheduleRefreshAutoTableTotals() {
    if (_isMutatingAutoTotals) return;
    if (_autoTotalsTimer) clearTimeout(_autoTotalsTimer);
    _autoTotalsTimer = setTimeout(() => {
      _autoTotalsTimer = null;
      refreshAllAutoTableTotals(document);
    }, 80);
  }

  function initAutoTableTotalsObserver() {
    if (typeof document === 'undefined' || !document.body) return;
    refreshAllAutoTableTotals(document);
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver((mutations) => {
        if (_isMutatingAutoTotals) return;
        for (const m of mutations) {
          if (m.target && m.target.getAttribute && m.target.getAttribute('data-auto-total-footer') === '1') continue;
          scheduleRefreshAutoTableTotals();
          return;
        }
      });
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'hidden', 'class']
      });
    }
  }

  if (typeof window !== 'undefined') {
    window.classifyTableColumnForTotals = classifyTableColumnForTotals;
    window.parseTableCellMetricForTotals = parseTableCellMetricForTotals;
    window.attachAutoTotalFooterToTable = attachAutoTotalFooterToTable;
    window.refreshAllAutoTableTotals = refreshAllAutoTableTotals;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initAutoTableTotalsObserver);
    } else {
      setTimeout(initAutoTableTotalsObserver, 120);
    }
  }
})();
