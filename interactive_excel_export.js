// ============================================================================
// INTERACTIVE LIVE EXCEL (.xlsx) WORKBOOK GENERATOR — مصنع العاصمة (v238)
// - 100% Client-Side OpenXML (.xlsx) Builder (Zero external CDN, works Offline!)
// - 16 Comprehensive Interactive Arabic RTL Worksheets covering ALL live modules
// - Real Dynamic Excel Formulas (SUM, SUMIFS, COUNTIF, INDEX/MATCH, IF) + Cached Values
// - Interactive Data Validation Dropdowns on Dashboard (Client & Thickness Live Lookup)
// - Interactive "What-If" Editable Yellow Input Cells (FX Rates & Veneer Unit Prices)
// - AutoFilters, Frozen Headers, Professional Executive Styling, Generous $5:$5000 Ranges
// ============================================================================

(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // 1) PURE-JS ZIP ARCHIVER (IEEE 802.3 CRC32 + STORE Method 0 — 100% OOXML Valid)
  // --------------------------------------------------------------------------
  const _crcTable = (function () {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function _crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = _crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function _utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str));
    }
    const s = unescape(encodeURIComponent(String(str)));
    const arr = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i);
    return arr;
  }

  function _buildZipBytes(entries) {
    // entries: [{ name: string, content: string | Uint8Array }]
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = _utf8Bytes(entry.name);
      const dataBytes = entry.content instanceof Uint8Array ? entry.content : _utf8Bytes(entry.content);
      const crc = _crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed
      lv.setUint16(6, 0x0800, true);     // UTF-8 flag
      lv.setUint16(8, 0, true);          // method 0 = STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      // Central directory header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true);         // version made by
      cv.setUint16(6, 20, true);         // version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // STORE
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralChunks.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const c of centralChunks) centralSize += c.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const chunk of localChunks) { out.set(chunk, pos); pos += chunk.length; }
    for (const chunk of centralChunks) { out.set(chunk, pos); pos += chunk.length; }
    out.set(eocd, pos);
    return out;
  }

  // --------------------------------------------------------------------------
  // 2) OOXML WORKSHEET & STYLING HELPERS
  // --------------------------------------------------------------------------
  function _xmlEsc(v) {
    // Strip illegal XML 1.0 control chars
    return String(v ?? '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function _colLetter(col1) {
    let n = col1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function _ref(r, c) {
    return _colLetter(c) + String(r);
  }

  function _num(v, dec = 2) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Number(n.toFixed(dec));
  }

  // Style indices matching _buildStylesXml()
  const ST = {
    DEF: 0,
    TITLE: 1,
    SUB: 2,
    SEC: 3,
    HDR: 4,
    TXT: 5,
    TXT_C: 6,
    INT: 7,
    MONEY: 8,
    VOL: 9,
    PCT: 10,
    INPUT_MONEY: 11,
    DROPDOWN: 12,
    TOT_TXT: 13,
    TOT_INT: 14,
    TOT_MONEY: 15,
    TOT_VOL: 16,
    POS_MONEY: 17,
    NEG_MONEY: 18,
    KPI_MONEY: 19,
    KPI_INT: 20,
    ZEBRA_TXT: 21,
    ZEBRA_MONEY: 22,
    ZEBRA_INT: 23,
    INPUT_INT: 24,
    KPI_TXT: 25
  };

  function _buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
    <numFmt numFmtId="166" formatCode="#,##0.0000"/>
    <numFmt numFmtId="167" formatCode="0.0%"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Tahoma"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF134E4A"/><name val="Tahoma"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF92400E"/><name val="Tahoma"/></font>
    <font><b/><sz val="11"/><color rgb="FF1E3A8A"/><name val="Tahoma"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF0F172A"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FF047857"/><name val="Tahoma"/></font>
    <font><b/><sz val="10"/><color rgb="FFB91C1C"/><name val="Tahoma"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0FDFA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF9C3"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
  </fills>
  <borders count="6">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
    <border>
      <left style="medium"><color rgb="FFD97706"/></left>
      <right style="medium"><color rgb="FFD97706"/></right>
      <top style="medium"><color rgb="FFD97706"/></top>
      <bottom style="medium"><color rgb="FFD97706"/></bottom>
    </border>
    <border>
      <left style="medium"><color rgb="FF2563EB"/></left>
      <right style="medium"><color rgb="FF2563EB"/></right>
      <top style="medium"><color rgb="FF2563EB"/></top>
      <bottom style="medium"><color rgb="FF2563EB"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FF64748B"/></left>
      <right style="thin"><color rgb="FF64748B"/></right>
      <top style="thin"><color rgb="FF0F172A"/></top>
      <bottom style="double"><color rgb="FF0F172A"/></bottom>
    </border>
    <border>
      <left style="medium"><color rgb="FF0F766E"/></left>
      <right style="medium"><color rgb="FF0F766E"/></right>
      <top style="medium"><color rgb="FF0F766E"/></top>
      <bottom style="medium"><color rgb="FF0F766E"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="26">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="5" fillId="6" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="7" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="0" fontId="7" fillId="8" borderId="4" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>
    <xf numFmtId="164" fontId="7" fillId="8" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="8" fillId="8" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="166" fontId="8" fillId="8" borderId="4" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="8" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="9" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="8" fillId="3" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="8" fillId="3" borderId="5" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="11" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1" readingOrder="2"/></xf>
    <xf numFmtId="165" fontId="0" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="11" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="6" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="3" borderId="5" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" readingOrder="2"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  }

  class SheetBuilder {
    constructor(name, colWidths = []) {
      this.name = String(name).slice(0, 31);
      this.colWidths = colWidths;
      this.rows = new Map(); // rowNum -> { height?, cells: Map(colNum -> cellObj) }
      this.merges = [];
      this.autoFilter = null;
      this.freezeRow = 0;
      this.validations = [];
    }

    _ensureRow(r, height) {
      let row = this.rows.get(r);
      if (!row) {
        row = { height: height || null, cells: new Map() };
        this.rows.set(r, row);
      } else if (height) {
        row.height = height;
      }
      return row;
    }

    setRowHeight(r, h) {
      this._ensureRow(r, h);
    }

    setStr(r, c, text, s = ST.TXT) {
      const row = this._ensureRow(r);
      row.cells.set(c, { t: 'inlineStr', v: String(text ?? ''), s });
    }

    setNum(r, c, val, s = ST.MONEY) {
      const row = this._ensureRow(r);
      const n = Number(val);
      row.cells.set(c, { t: 'n', v: Number.isFinite(n) ? n : 0, s });
    }

    setFormula(r, c, formula, cachedVal, s = ST.MONEY, isStrResult = false) {
      const row = this._ensureRow(r);
      const cleanF = String(formula || '').replace(/^=+/, '');
      row.cells.set(c, {
        t: isStrResult ? 'f_str' : 'f_num',
        f: cleanF,
        v: isStrResult ? String(cachedVal ?? '') : (Number.isFinite(Number(cachedVal)) ? Number(cachedVal) : 0),
        s
      });
    }

    merge(r1, c1, r2, c2) {
      this.merges.push(`${_ref(r1, c1)}:${_ref(r2, c2)}`);
    }

    setBanner(title, subtitle, totalCols) {
      this.setRowHeight(1, 30);
      this.setRowHeight(2, 22);
      this.setStr(1, 1, title, ST.TITLE);
      for (let c = 2; c <= totalCols; c++) this.setStr(1, c, '', ST.TITLE);
      if (totalCols > 1) this.merge(1, 1, 1, totalCols);

      this.setStr(2, 1, subtitle, ST.SUB);
      for (let c = 2; c <= totalCols; c++) this.setStr(2, c, '', ST.SUB);
      if (totalCols > 1) this.merge(2, 1, 2, totalCols);
    }

    setSectionBar(r, title, totalCols) {
      this.setRowHeight(r, 24);
      this.setStr(r, 1, title, ST.SEC);
      for (let c = 2; c <= totalCols; c++) this.setStr(r, c, '', ST.SEC);
      if (totalCols > 1) this.merge(r, 1, r, totalCols);
    }

    setHeaderRow(r, headers, setFilter = true) {
      this.setRowHeight(r, 26);
      headers.forEach((h, idx) => this.setStr(r, idx + 1, h, ST.HDR));
      if (setFilter && !this.autoFilter && headers.length > 0) {
        this.autoFilter = `${_ref(r, 1)}:${_ref(r, headers.length)}`;
      }
      if (!this.freezeRow) this.freezeRow = r;
    }

    addListValidation(sqref, formula1, promptTitle = '', promptText = '') {
      this.validations.push({ sqref, formula1, promptTitle, promptText });
    }

    toXml() {
      const sortedRowNums = Array.from(this.rows.keys()).sort((a, b) => a - b);
      let sheetDataXml = '';
      for (const r of sortedRowNums) {
        const row = this.rows.get(r);
        const htAttr = row.height ? ` ht="${row.height}" customHeight="1"` : '';
        const sortedCols = Array.from(row.cells.keys()).sort((a, b) => a - b);
        let cellsXml = '';
        for (const c of sortedCols) {
          const cell = row.cells.get(c);
          const ref = _ref(r, c);
          if (cell.t === 'inlineStr') {
            cellsXml += `<c r="${ref}" s="${cell.s}" t="inlineStr"><is><t xml:space="preserve">${_xmlEsc(cell.v)}</t></is></c>`;
          } else if (cell.t === 'n') {
            cellsXml += `<c r="${ref}" s="${cell.s}"><v>${cell.v}</v></c>`;
          } else if (cell.t === 'f_num') {
            cellsXml += `<c r="${ref}" s="${cell.s}"><f>${_xmlEsc(cell.f)}</f><v>${cell.v}</v></c>`;
          } else if (cell.t === 'f_str') {
            cellsXml += `<c r="${ref}" s="${cell.s}" t="str"><f>${_xmlEsc(cell.f)}</f><v>${_xmlEsc(cell.v)}</v></c>`;
          }
        }
        sheetDataXml += `<row r="${r}"${htAttr}>${cellsXml}</row>`;
      }

      const colsXml = this.colWidths.length > 0
        ? `<cols>${this.colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
        : '';

      const paneXml = this.freezeRow > 0
        ? `<pane ySplit="${this.freezeRow}" topLeftCell="A${this.freezeRow + 1}" activePane="bottomLeft" state="frozen"/>`
        : '';

      const afXml = this.autoFilter ? `<autoFilter ref="${this.autoFilter}"/>` : '';

      const mergesXml = this.merges.length > 0
        ? `<mergeCells count="${this.merges.length}">${this.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
        : '';

      const dvXml = this.validations.length > 0
        ? `<dataValidations count="${this.validations.length}">${this.validations.map(dv =>
            `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="${_xmlEsc(dv.promptTitle)}" prompt="${_xmlEsc(dv.promptText)}" sqref="${dv.sqref}"><formula1>${_xmlEsc(dv.formula1)}</formula1></dataValidation>`
          ).join('')}</dataValidations>`
        : '';

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView rightToLeft="1" workbookViewId="0">${paneXml}</sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  ${colsXml}
  <sheetData>${sheetDataXml}</sheetData>
  ${afXml}
  ${mergesXml}
  ${dvXml}
  <pageSetup orientation="landscape" paperSize="9"/>
</worksheet>`;
    }
  }

  function _compileWorkbookToBytes(sheets) {
    const entries = [];
    const contentTypesOverrides = [
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`,
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
    ];
    const wbSheetsXml = [];
    const wbRelsXml = [
      `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    ];

    sheets.forEach((sh, idx) => {
      const i = idx + 1;
      const rId = `rIdSheet${i}`;
      contentTypesOverrides.push(
        `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      );
      wbSheetsXml.push(`<sheet name="${_xmlEsc(sh.name)}" sheetId="${i}" r:id="${rId}"/>`);
      wbRelsXml.push(
        `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`
      );
      entries.push({ name: `xl/worksheets/sheet${i}.xml`, content: sh.toXml() });
    });

    entries.push({
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${contentTypesOverrides.join('\n  ')}
</Types>`
    });

    entries.push({
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    });

    entries.push({
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/></bookViews>
  <sheets>${wbSheetsXml.join('')}</sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`
    });

    entries.push({
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml.join('\n  ')}
</Relationships>`
    });

    entries.push({ name: 'xl/styles.xml', content: _buildStylesXml() });

    return _buildZipBytes(entries);
  }

  // --------------------------------------------------------------------------
  // 3) LIVE DATA COLLECTOR & 16 INTERACTIVE WORKSHEETS BUILDER
  // --------------------------------------------------------------------------
  function _getSafeToday() {
    if (typeof todayStr === 'function') return todayStr();
    return new Date().toISOString().slice(0, 10);
  }

  function _getDefaultLiveFxRate(code) {
    try {
      const fxRows = (Array.isArray(state?.fxVaultTransactions) ? state.fxVaultTransactions : []).filter(t => t && String(t.currency || '').toUpperCase() === code && Number(t.rate || 0) > 0);
      if (fxRows.length > 0) return _num(fxRows[fxRows.length - 1].rate, 2);
    } catch (_) {}
    if (code === 'USD') return 50.0;
    if (code === 'EUR') return 54.0;
    return 1.0;
  }

  function _isStandardPalletDim(p) {
    const l = Number(p?.lengthCm || 250);
    const w = Number(p?.widthCm || 125);
    return (l === 250 && w === 125) || (l === 125 && w === 250);
  }

  function _palletThicknessLabel(p, thicknesses) {
    if (!_isStandardPalletDim(p)) return 'مقاسات خاصة (غير قياسية)';
    const thk = thicknesses.find(t =>
      (typeof matchPalletToThicknessRow === 'function' && matchPalletToThicknessRow(p, t)) ||
      t.id === p.thicknessId ||
      (Number(t.mm) === Number(p.thicknessMm) && (t.direction || 'qas') === (p.direction || 'qas'))
    );
    if (thk) return thk.label || `${thk.mm} مم — ${thk.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص'}`;
    return `${Number(p.thicknessMm || 0)} مم — ${p.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص'}`;
  }

  function _gradeCodeNorm(p, grades) {
    const g = grades.find(gr =>
      (typeof matchPalletToGrade === 'function' && matchPalletToGrade(p, gr.id)) ||
      gr.id === p.gradeId ||
      String(gr.code || '').trim() === String(p.gradeCode || '').trim()
    );
    return g ? String(g.code || g.name || '—').trim() : String(p.gradeCode || p.gradeName || '—').trim();
  }

  function _buildInteractiveWorkbookBytesFromState() {
    const s = (typeof state !== 'undefined' && state) ? state : {};
    const factoryName = s.factoryInfo?.name || 'مصنع العاصمة للصناعات المتخصصة';
    const exportDate = _getSafeToday();
    const exportTime = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const issuerName = (typeof currentUser !== 'undefined' && currentUser)
      ? `${currentUser.name || ''} (${currentUser.roleTitle || ''})`.trim()
      : 'إدارة المصنع';
    const metaSub = `تاريخ التصدير الحي: ${exportDate} — ${exportTime} | المُصدِر: ${issuerName} | شيت تفاعلي كامل بالمعادلات الحية والقوائم المنسدلة`;

    // Pull authoritative metrics via app calculators (with safe fallbacks)
    const ctx = (typeof collectUnifiedMasterBackupContext === 'function')
      ? collectUnifiedMasterBackupContext()
      : {
          followup: { bankAccountsSummary: [], bankRows: [], workerLoans: [], totalLoansRemaining: 0 },
          totalBankNetBalanceEgp: 0,
          acctTreasury: { openingBalance: 0, totalIn: 0, totalOut: 0, closingBalance: 0, rows: [], allSettlements: [] },
          abCustody: { openingBalance: 0, totalIn: 0, totalOut: 0, liveBalance: 0, rows: [] },
          whCustody: { openingBalance: 0, totalIn: 0, totalOut: 0, liveBalance: 0, rows: [] },
          adminCustody: { currentCustodyBalance: 0, unsettledScrapSalesEgp: 0, unsettledTxs: [], workerSummaries: [] },
          fxVault: { summaries: [], rows: [] },
          palletVault: { openingBalance: 0, totalCollected: 0, totalRefunded: 0, liveVaultBalance: 0, clientSummaries: [], rows: [] },
          scrapAnalytics: null,
          customsLedger: null,
          veneerSummary: { totalSheets: 0, totalVolumeM3: 0, totalValue: 0 },
          rawLogsM3: 0,
          rawLogsTotalValueEgp: 0,
          inStockLogItemsCount: 0,
          clientRows: [],
          clientsSummary: { clientCount: 0, totalNetDebt: 0, totalPalletsAtClients: 0, pendingChecksTotal: 0 },
          activeOrdersCount: 0,
          completedOrdersCount: 0
        };

    const handoversM = (typeof computeClientCashHandoverMetrics === 'function')
      ? computeClientCashHandoverMetrics()
      : { all: s.clientCashHandovers || [], pendingTotal: 0, receivedTotal: 0, grandTotal: 0 };

    const thicknesses = (typeof getSortedThicknesses === 'function')
      ? getSortedThicknesses()
      : [...(s.catalog?.thicknesses || [])];
    const grades = (Array.isArray(s.catalog?.grades) && s.catalog.grades.length > 0)
      ? s.catalog.grades
      : [
          { id: 'gr-abc', code: 'ABC+', name: 'جودة ABC+' },
          { id: 'gr-cps', code: 'C+/PS/K-B', name: 'جودة C+/PS/K-B' },
          { id: 'gr-c', code: 'C', name: 'جودة C' },
          { id: 'gr-pc', code: 'P-C', name: 'جودة P-C' },
          { id: 'gr-r', code: 'R', name: 'جودة R' },
          { id: 'gr-b', code: 'B', name: 'جودة B' }
        ];
    const gradeCodes = grades.map(g => String(g.code || g.name || '—').trim());

    const usdRate = _getDefaultLiveFxRate('USD');
    const eurRate = _getDefaultLiveFxRate('EUR');

    // ========================================================================
    // SHEET 4 (Built early so its exact aggregates feed Sheets 1, 2, 3): سجل_البالتات
    // ========================================================================
    const shPallets = new SheetBuilder('سجل_البالتات', [18, 13, 24, 15, 11, 11, 12, 13, 13, 16, 15, 11, 20, 28]);
    shPallets.setBanner(`📦 سجل البالتات ومخزون القشرة التامة التفصيلي — ${factoryName}`, metaSub, 14);
    shPallets.setHeaderRow(4, [
      'كود البالتة', 'تاريخ الدخول', 'التخانة والاتجاه', 'الجودة',
      'الطول (سم)', 'العرض (سم)', 'عدد القطع', 'الحجم (م³)',
      'سعر القطعة (ج.م)', 'إجمالي القيمة (ج.م)', 'الحالة', 'التخانة (مم)',
      'الموقع', 'البيان / التشغيل'
    ], true);

    const allPallets = (Array.isArray(s.pallets) ? s.pallets : [])
      .filter(p => p && Number(p.sheetsCount || 0) > 0)
      .slice()
      .sort((a, b) => {
        const sa = a.status === 'in_stock' ? 0 : 1;
        const sb = b.status === 'in_stock' ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return String(b.entryDate || b.createdAt || '').localeCompare(String(a.entryDate || a.createdAt || ''));
      });

    // Track in-stock aggregates for cached values in Sheets 2 & 3
    const stockAgg = new Map(); // `${thkLabel}||${gradeCode}` -> { sheets, vol, val }
    const thkVolAgg = new Map(); // thkLabel -> { sheets, vol, val }
    let palletsInStockSheets = 0;
    let palletsInStockVol = 0;
    let palletsInStockVal = 0;
    let palletsAllSheets = 0;
    let palletsAllVol = 0;
    let palletsAllVal = 0;

    allPallets.forEach((p, idx) => {
      const r = 5 + idx;
      const thkLabel = _palletThicknessLabel(p, thicknesses);
      const gCode = _gradeCodeNorm(p, grades);
      const len = _num(p.lengthCm || 250, 1);
      const wid = _num(p.widthCm || 125, 1);
      const mm = _num(p.thicknessMm || 0, 2);
      const sheets = Math.round(Number(p.sheetsCount || 0));
      const vol = _num((len / 100) * (wid / 100) * (mm / 1000) * sheets, 4);
      const unitP = _num(p.unitSheetPrice || 0, 2);
      const totVal = _num(sheets * unitP, 2);
      const statusAr = p.status === 'in_stock' ? 'متاح بالمخزن' : (p.status === 'reserved' ? 'محجوز' : 'منصرف');
      const isZebra = idx % 2 === 1;

      shPallets.setStr(r, 1, p.palletCode || p.id || `PLT-${idx + 1}`, isZebra ? ST.ZEBRA_TXT : ST.TXT_C);
      shPallets.setStr(r, 2, String(p.entryDate || p.createdAt || '').slice(0, 10), ST.TXT_C);
      shPallets.setStr(r, 3, thkLabel, isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shPallets.setStr(r, 4, gCode, ST.TXT_C);
      shPallets.setNum(r, 5, len, ST.INT);
      shPallets.setNum(r, 6, wid, ST.INT);
      shPallets.setNum(r, 7, sheets, isZebra ? ST.ZEBRA_INT : ST.INT);
      shPallets.setFormula(r, 8, `IF(G${r}>0,ROUND((E${r}/100)*(F${r}/100)*(L${r}/1000)*G${r},4),0)`, vol, ST.VOL);
      shPallets.setNum(r, 9, unitP, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shPallets.setFormula(r, 10, `ROUND(G${r}*I${r},2)`, totVal, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shPallets.setStr(r, 11, statusAr, ST.TXT_C);
      shPallets.setNum(r, 12, mm, ST.MONEY);
      shPallets.setStr(r, 13, p.location || 'مخزن القشرة التامة', ST.TXT);
      shPallets.setStr(r, 14, p.batchNumber || p.notes || '', ST.TXT);

      palletsAllSheets += sheets;
      palletsAllVol = _num(palletsAllVol + vol, 4);
      palletsAllVal = _num(palletsAllVal + totVal, 2);

      if (statusAr === 'متاح بالمخزن') {
        palletsInStockSheets += sheets;
        palletsInStockVol = _num(palletsInStockVol + vol, 4);
        palletsInStockVal = _num(palletsInStockVal + totVal, 2);
        const k = `${thkLabel}||${gCode}`;
        const cur = stockAgg.get(k) || { sheets: 0, vol: 0, val: 0 };
        cur.sheets += sheets;
        cur.vol = _num(cur.vol + vol, 4);
        cur.val = _num(cur.val + totVal, 2);
        stockAgg.set(k, cur);

        const tv = thkVolAgg.get(thkLabel) || { sheets: 0, vol: 0, val: 0 };
        tv.sheets += sheets;
        tv.vol = _num(tv.vol + vol, 4);
        tv.val = _num(tv.val + totVal, 2);
        thkVolAgg.set(thkLabel, tv);
      }
    });

    const palTotRow = Math.max(5, 5 + allPallets.length);
    shPallets.setStr(palTotRow, 1, 'إجمالي المتاح بالمخزن فقط', ST.TOT_TXT);
    for (let c = 2; c <= 6; c++) shPallets.setStr(palTotRow, c, '', ST.TOT_TXT);
    shPallets.setFormula(palTotRow, 7, `SUMIFS(G5:G${palTotRow - 1},K5:K${palTotRow - 1},"متاح بالمخزن")`, palletsInStockSheets, ST.TOT_INT);
    shPallets.setFormula(palTotRow, 8, `SUMIFS(H5:H${palTotRow - 1},K5:K${palTotRow - 1},"متاح بالمخزن")`, palletsInStockVol, ST.TOT_VOL);
    shPallets.setStr(palTotRow, 9, '—', ST.TOT_TXT);
    shPallets.setFormula(palTotRow, 10, `SUMIFS(J5:J${palTotRow - 1},K5:K${palTotRow - 1},"متاح بالمخزن")`, palletsInStockVal, ST.TOT_MONEY);
    for (let c = 11; c <= 14; c++) shPallets.setStr(palTotRow, c, '', ST.TOT_TXT);

    // ========================================================================
    // SHEET 2: جدول_كميات_القشرة (Dynamic SUMIFS Matrix from سجل_البالتات)
    // ========================================================================
    const matrixRows = thicknesses.map(t => ({
      id: t.id,
      label: t.label || `${t.mm} مم — ${t.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص'}`,
      mm: _num(t.mm, 2),
      dir: t.direction || 'qas',
      dirAr: t.direction === 'sada' ? 'اتجاه سدا' : 'اتجاه قص',
      isCustom: false
    }));
    matrixRows.push({
      id: '__custom__',
      label: 'مقاسات خاصة (غير قياسية)',
      mm: 0,
      dir: 'custom',
      dirAr: 'مقاسات خاصة',
      isCustom: true
    });

    const gCount = gradeCodes.length;
    const totQtyCol = 4 + gCount; // Column after grades
    const totVolCol = 5 + gCount;
    const matWidths = [26, 12, 13, ...gradeCodes.map(() => 14), 16, 15];
    const shVeneerQty = new SheetBuilder('جدول_كميات_القشرة', matWidths);
    shVeneerQty.setBanner(`🪵 مصفوفة كميات مخزون القشرة التامة (متاح بالمخزن) — ${factoryName}`, `${metaSub} | كل الأرقام مربوطة بمعادلات SUMIFS حية مع شيت (سجل_البالتات)`, totVolCol);
    shVeneerQty.setHeaderRow(4, ['التخانة والاتجاه', 'التخانة (مم)', 'الاتجاه', ...gradeCodes, 'إجمالي القطع', 'إجمالي الحجم (م³)'], true);

    const firstGradeColLet = _colLetter(4);
    const lastGradeColLet = _colLetter(3 + gCount);
    const totQtyColLet = _colLetter(totQtyCol);
    const totVolColLet = _colLetter(totVolCol);

    matrixRows.forEach((mr, idx) => {
      const r = 5 + idx;
      shVeneerQty.setStr(r, 1, mr.label, ST.TXT);
      if (mr.isCustom) shVeneerQty.setStr(r, 2, 'متنوع', ST.TXT_C);
      else shVeneerQty.setNum(r, 2, mr.mm, ST.MONEY);
      shVeneerQty.setStr(r, 3, mr.dirAr, ST.TXT_C);

      let rowSheets = 0;
      gradeCodes.forEach((gc, gi) => {
        const col = 4 + gi;
        const colLet = _colLetter(col);
        const agg = stockAgg.get(`${mr.label}||${gc}`) || { sheets: 0, vol: 0, val: 0 };
        rowSheets += agg.sheets;
        shVeneerQty.setFormula(
          r, col,
          `SUMIFS('سجل_البالتات'!$G$5:$G$5000,'سجل_البالتات'!$C$5:$C$5000,$A${r},'سجل_البالتات'!$D$5:$D$5000,${colLet}$4,'سجل_البالتات'!$K$5:$K$5000,"متاح بالمخزن")`,
          agg.sheets,
          idx % 2 === 1 ? ST.ZEBRA_INT : ST.INT
        );
      });
      const tv = thkVolAgg.get(mr.label) || { sheets: 0, vol: 0, val: 0 };
      shVeneerQty.setFormula(r, totQtyCol, `SUM(${firstGradeColLet}${r}:${lastGradeColLet}${r})`, rowSheets, ST.TOT_INT);
      shVeneerQty.setFormula(
        r, totVolCol,
        `SUMIFS('سجل_البالتات'!$H$5:$H$5000,'سجل_البالتات'!$C$5:$C$5000,$A${r},'سجل_البالتات'!$K$5:$K$5000,"متاح بالمخزن")`,
        _num(tv.vol, 4),
        ST.TOT_VOL
      );
    });

    const vqTotRow = 5 + matrixRows.length;
    shVeneerQty.setStr(vqTotRow, 1, 'الإجمالي العام لمخزون القشرة التامة', ST.TOT_TXT);
    shVeneerQty.setStr(vqTotRow, 2, '', ST.TOT_TXT);
    shVeneerQty.setStr(vqTotRow, 3, '', ST.TOT_TXT);
    gradeCodes.forEach((gc, gi) => {
      const col = 4 + gi;
      const colLet = _colLetter(col);
      let gSum = 0;
      matrixRows.forEach(mr => { gSum += (stockAgg.get(`${mr.label}||${gc}`)?.sheets || 0); });
      shVeneerQty.setFormula(vqTotRow, col, `SUM(${colLet}5:${colLet}${vqTotRow - 1})`, gSum, ST.TOT_INT);
    });
    shVeneerQty.setFormula(vqTotRow, totQtyCol, `SUM(${totQtyColLet}5:${totQtyColLet}${vqTotRow - 1})`, palletsInStockSheets, ST.TOT_INT);
    shVeneerQty.setFormula(vqTotRow, totVolCol, `SUM(${totVolColLet}5:${totVolColLet}${vqTotRow - 1})`, palletsInStockVol, ST.TOT_VOL);

    // ========================================================================
    // SHEET 3: جدول_الأسعار_والتقييم (Interactive Editable Pricing + Live Valuation!)
    // ========================================================================
    const shPricing = new SheetBuilder('جدول_الأسعار_والتقييم', [26, ...gradeCodes.map(() => 15), 18]);
    const prCols = 2 + gCount;
    const prTotColLet = _colLetter(prCols);
    const prFirstG = _colLetter(2);
    const prLastG = _colLetter(1 + gCount);
    shPricing.setBanner(`💲 مصفوفة أسعار القشرة وتقييم المخزون التفاعلي — ${factoryName}`, '✏️ الخلايا الصفراء قابلة للتعديل المباشر: غيّر أي سعر فرخ وسيتحدث تقييم المخزون ولوحة التحكم أوتوماتيكياً فوراً!', prCols);
    shPricing.setSectionBar(3, '1) أسعار بيع القطعة المعتمدة حالياً (ج.م / قطعة) — خلايا صفراء تفاعلية قابلة للتعديل والمحاكاة', prCols);
    shPricing.setHeaderRow(4, ['التخانة والاتجاه', ...gradeCodes, 'متوسط سعر التخانة'], false);
    shPricing.freezeRow = 4;

    const stdRows = matrixRows.filter(m => !m.isCustom);
    const priceCache = new Map(); // `${rIdx}||${gi}` -> price

    stdRows.forEach((mr, idx) => {
      const r = 5 + idx;
      shPricing.setStr(r, 1, mr.label, ST.TXT);
      let sumP = 0;
      let cntP = 0;
      grades.forEach((g, gi) => {
        const col = 2 + gi;
        let p = 0;
        if (typeof getCellUnitPrice === 'function') {
          p = _num(getCellUnitPrice(mr.id, g.id, mr.mm, mr.dir), 2);
        } else {
          // Fallback from matching in-stock pallet
          const mp = allPallets.find(pl => pl.status === 'in_stock' && _palletThicknessLabel(pl, thicknesses) === mr.label && _gradeCodeNorm(pl, grades) === gradeCodes[gi] && Number(pl.unitSheetPrice || 0) > 0);
          p = mp ? _num(mp.unitSheetPrice, 2) : 0;
        }
        priceCache.set(`${idx}||${gi}`, p);
        if (p > 0) { sumP += p; cntP++; }
        shPricing.setNum(r, col, p, ST.INPUT_MONEY);
      });
      const avgP = cntP > 0 ? _num(sumP / cntP, 2) : 0;
      shPricing.setFormula(r, prCols, `IF(COUNTIF(${prFirstG}${r}:${prLastG}${r},">0")>0,SUM(${prFirstG}${r}:${prLastG}${r})/COUNTIF(${prFirstG}${r}:${prLastG}${r},">0"),0)`, avgP, ST.MONEY);
    });

    const valSecRow = 6 + stdRows.length;
    const valHdrRow = valSecRow + 1;
    const valStartRow = valHdrRow + 1;
    shPricing.setSectionBar(valSecRow, '2) التقييم المالي الحي لمخزون القشرة التامة (ج.م) = الكمية في (جدول_كميات_القشرة) × السعر أعلاه', prCols);
    shPricing.setRowHeight(valHdrRow, 24);
    ['التخانة والاتجاه', ...gradeCodes, 'إجمالي قيمة التخانة (ج.م)'].forEach((h, i) => shPricing.setStr(valHdrRow, i + 1, h, ST.HDR));

    let grandValMatrix = 0;
    const gradeValSums = gradeCodes.map(() => 0);

    stdRows.forEach((mr, idx) => {
      const pRow = 5 + idx;
      const qRow = 5 + idx; // matches جدول_كميات_القشرة row!
      const vRow = valStartRow + idx;
      shPricing.setStr(vRow, 1, mr.label, ST.TXT);
      let rowVal = 0;
      gradeCodes.forEach((gc, gi) => {
        const col = 2 + gi;
        const pColLet = _colLetter(col);
        const qColLet = _colLetter(4 + gi); // column in جدول_كميات_القشرة
        const qty = stockAgg.get(`${mr.label}||${gc}`)?.sheets || 0;
        const price = priceCache.get(`${idx}||${gi}`) || 0;
        const val = _num(qty * price, 2);
        rowVal = _num(rowVal + val, 2);
        gradeValSums[gi] = _num(gradeValSums[gi] + val, 2);
        shPricing.setFormula(vRow, col, `ROUND('جدول_كميات_القشرة'!${qColLet}${qRow}*${pColLet}${pRow},2)`, val, idx % 2 === 1 ? ST.ZEBRA_MONEY : ST.MONEY);
      });
      grandValMatrix = _num(grandValMatrix + rowVal, 2);
      shPricing.setFormula(vRow, prCols, `SUM(${prFirstG}${vRow}:${prLastG}${vRow})`, rowVal, ST.TOT_MONEY);
    });

    // Custom dimensions valuation row (pulls directly from سجل_البالتات so non-standard sizes are valued accurately!)
    const customValRow = valStartRow + stdRows.length;
    const customAggVal = _num((thkVolAgg.get('مقاسات خاصة (غير قياسية)')?.val) || 0, 2);
    shPricing.setStr(customValRow, 1, 'مقاسات خاصة (غير قياسية)', ST.TXT);
    gradeCodes.forEach((gc, gi) => {
      const col = 2 + gi;
      const v = _num(stockAgg.get(`مقاسات خاصة (غير قياسية)||${gc}`)?.val || 0, 2);
      gradeValSums[gi] = _num(gradeValSums[gi] + v, 2);
      shPricing.setFormula(
        customValRow, col,
        `SUMIFS('سجل_البالتات'!$J$5:$J$5000,'سجل_البالتات'!$C$5:$C$5000,"مقاسات خاصة (غير قياسية)",'سجل_البالتات'!$D$5:$D$5000,${_colLetter(col)}$${valHdrRow},'سجل_البالتات'!$K$5:$K$5000,"متاح بالمخزن")`,
        v, ST.MONEY
      );
    });
    grandValMatrix = _num(grandValMatrix + customAggVal, 2);
    shPricing.setFormula(customValRow, prCols, `SUM(${prFirstG}${customValRow}:${prLastG}${customValRow})`, customAggVal, ST.TOT_MONEY);

    const valTotRow = customValRow + 1;
    shPricing.setStr(valTotRow, 1, 'الإجمالي العام لقيمة مخزون القشرة التامة (ج.م)', ST.TOT_TXT);
    gradeCodes.forEach((gc, gi) => {
      const col = 2 + gi;
      const colLet = _colLetter(col);
      shPricing.setFormula(valTotRow, col, `SUM(${colLet}${valStartRow}:${colLet}${customValRow})`, gradeValSums[gi], ST.TOT_MONEY);
    });
    shPricing.setFormula(valTotRow, prCols, `SUM(${prTotColLet}${valStartRow}:${prTotColLet}${customValRow})`, grandValMatrix, ST.TOT_MONEY);

    // ========================================================================
    // SHEET 7: الفواتير_والدفعات (Built before Clients so Clients SUMIFS are exact!)
    // ========================================================================
    const shFins = new SheetBuilder('الفواتير_والدفعات', [18, 12, 12, 24, 15, 22, 16, 16, 15, 15, 18, 32]);
    shFins.setBanner(`🧾 سجل الفواتير والدفعات وحركات العملاء المالية — ${factoryName}`, `${metaSub} | فصل محاسبي كامل بين (حساب القشرة) و(تأمين البالتات) لمنع أي خلط في الأرصدة`, 12);
    shFins.setHeaderRow(4, [
      'رقم المستند', 'التاريخ', 'كود العميل', 'اسم العميل',
      'التصنيف المحاسبي', 'نوع الحركة',
      'فواتير / مدين قشرة', 'تحصيلات / دائن قشرة',
      'تأمين بالتات محصّل', 'تأمين بالتات مرتجع',
      'طريقة الدفع', 'البيان والملاحظات'
    ], true);

    const partnerById = new Map();
    const partnerByName = new Map();
    (Array.isArray(s.partners) ? s.partners : []).forEach(p => {
      if (!p) return;
      if (p.id) partnerById.set(p.id, p);
      if (p.name) partnerByName.set(String(p.name).trim(), p);
    });

    const finTypeAr = {
      sales_invoice: 'فاتورة مبيعات قشرة',
      client_payment: 'دفعة / تحصيل عميل',
      receipt: 'سند قبض عميل',
      client_credit: 'إشعار خصم / دائن للعميل',
      pallet_deposit_charge: 'تحصيل تأمين بالتات',
      pallet_deposit_payment: 'دفعة تأمين بالتات',
      pallet_deposit_refund: 'رد تأمين بالتات للعميل'
    };

    const allFins = (Array.isArray(s.financialTransactions) ? s.financialTransactions : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));

    let sumVeneerInv = 0, sumVeneerPay = 0, sumPdepIn = 0, sumPdepOut = 0;

    allFins.forEach((tx, idx) => {
      const r = 5 + idx;
      const pt = (tx.partnerId && partnerById.get(tx.partnerId)) || (tx.partnerName && partnerByName.get(String(tx.partnerName).trim())) || null;
      const cCode = pt?.code || tx.partnerCode || '—';
      const cName = pt?.name || tx.partnerName || '—';
      const isPdep = (typeof isPalletDepositTransaction === 'function')
        ? isPalletDepositTransaction(tx)
        : (String(tx.type || '').includes('pallet_deposit') || String(tx.referenceNo || '').startsWith('PDEP'));

      let vInv = 0, vPay = 0, pIn = 0, pOut = 0;
      if (isPdep) {
        const pAmt = _num(tx.paidAmount || tx.totalAmount || 0, 2);
        if (tx.type === 'pallet_deposit_refund') pOut = pAmt;
        else if (tx.type === 'pallet_deposit_charge') pIn = _num(tx.paidAmount || 0, 2);
        else pIn = pAmt;
      } else if (tx.type === 'sales_invoice') {
        vInv = _num(tx.totalAmount || 0, 2);
        vPay = _num(tx.paidAmount || 0, 2);
      } else if (tx.type === 'client_payment' || tx.type === 'receipt') {
        vPay = _num(tx.paidAmount || tx.totalAmount || 0, 2);
      } else if (tx.type === 'client_credit') {
        vPay = _num(tx.totalAmount || 0, 2);
      }

      sumVeneerInv = _num(sumVeneerInv + vInv, 2);
      sumVeneerPay = _num(sumVeneerPay + vPay, 2);
      sumPdepIn = _num(sumPdepIn + pIn, 2);
      sumPdepOut = _num(sumPdepOut + pOut, 2);

      const isZebra = idx % 2 === 1;
      shFins.setStr(r, 1, tx.referenceNo || tx.invoiceNumber || tx.id || `TX-${idx + 1}`, ST.TXT_C);
      shFins.setStr(r, 2, String(tx.date || tx.createdAt || '').slice(0, 10), ST.TXT_C);
      shFins.setStr(r, 3, cCode, ST.TXT_C);
      shFins.setStr(r, 4, cName, isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shFins.setStr(r, 5, isPdep ? 'تأمين بالتات' : 'قشرة', ST.TXT_C);
      shFins.setStr(r, 6, finTypeAr[tx.type] || tx.type || 'حركة مالية', ST.TXT);
      shFins.setNum(r, 7, vInv, vInv > 0 ? ST.MONEY : (isZebra ? ST.ZEBRA_MONEY : ST.MONEY));
      shFins.setNum(r, 8, vPay, vPay > 0 ? ST.POS_MONEY : (isZebra ? ST.ZEBRA_MONEY : ST.MONEY));
      shFins.setNum(r, 9, pIn, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shFins.setNum(r, 10, pOut, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shFins.setStr(r, 11, tx.paymentMethod || '—', ST.TXT_C);
      shFins.setStr(r, 12, tx.notes || tx.description || '', ST.TXT);
    });

    const finTotRow = Math.max(5, 5 + allFins.length);
    shFins.setStr(finTotRow, 1, 'الإجماليات (مفصولة بدقة: قشرة ≠ تأمين بالتات)', ST.TOT_TXT);
    for (let c = 2; c <= 6; c++) shFins.setStr(finTotRow, c, '', ST.TOT_TXT);
    shFins.setFormula(finTotRow, 7, `SUM(G5:G${finTotRow - 1})`, sumVeneerInv, ST.TOT_MONEY);
    shFins.setFormula(finTotRow, 8, `SUM(H5:H${finTotRow - 1})`, sumVeneerPay, ST.TOT_MONEY);
    shFins.setFormula(finTotRow, 9, `SUM(I5:I${finTotRow - 1})`, sumPdepIn, ST.TOT_MONEY);
    shFins.setFormula(finTotRow, 10, `SUM(J5:J${finTotRow - 1})`, sumPdepOut, ST.TOT_MONEY);
    shFins.setStr(finTotRow, 11, '', ST.TOT_TXT);
    shFins.setStr(finTotRow, 12, '', ST.TOT_TXT);

    // ========================================================================
    // SHEET 8: تأمين_البالتات (Independent Pallet Deposit Vault + Physical Pallet Movements)
    // ========================================================================
    const shPalletVault = new SheetBuilder('تأمين_البالتات', [14, 12, 24, 18, 13, 13, 15, 15, 16, 30]);
    shPalletVault.setBanner(`🛡️ خزنة تأمين الطبالي المستقلة وسجل حركة البالتات الخشبية — ${factoryName}`, metaSub, 10);

    const pvOpen = _num(ctx.palletVault?.openingBalance || 0, 2);
    const pvColl = _num(ctx.palletVault?.totalCollected || sumPdepIn, 2);
    const pvRef = _num(ctx.palletVault?.totalRefunded || sumPdepOut, 2);
    const pvLive = _num(pvOpen + pvColl - pvRef, 2);

    shPalletVault.setStr(3, 1, 'الرصيد الافتتاحي للخزنة', ST.TOT_TXT);
    shPalletVault.setNum(3, 2, pvOpen, ST.INPUT_MONEY);
    shPalletVault.setStr(3, 3, 'إجمالي التأمين المحصّل (+)', ST.TOT_TXT);
    shPalletVault.setFormula(3, 4, `SUM('الفواتير_والدفعات'!I5:I5000)`, sumPdepIn, ST.POS_MONEY);
    shPalletVault.setStr(3, 5, 'إجمالي المرتجع (−)', ST.TOT_TXT);
    shPalletVault.setFormula(3, 6, `SUM('الفواتير_والدفعات'!J5:J5000)`, sumPdepOut, ST.NEG_MONEY);
    shPalletVault.setStr(3, 7, 'صافي خزنة تأمين الطبالي (ج.م)', ST.KPI_TXT);
    shPalletVault.setFormula(3, 8, `B3+D3-F3`, _num(pvOpen + sumPdepIn - sumPdepOut, 2), ST.KPI_MONEY);
    shPalletVault.setStr(3, 9, 'رصيد التطبيق الفعلي', ST.TOT_TXT);
    shPalletVault.setNum(3, 10, _num(ctx.palletVault?.liveVaultBalance || pvLive, 2), ST.KPI_MONEY);

    shPalletVault.setHeaderRow(5, [
      'التاريخ', 'كود العميل', 'اسم العميل', 'نوع الحركة',
      'بالتات منصرفة (+)', 'بالتات مرتجعة (−)',
      'تأمين محصّل (ج.م)', 'تأمين مرتجع (ج.م)', 'سعر البالتة', 'ملاحظات / رقم السيارة'
    ], true);
    shPalletVault.freezeRow = 5;

    const palletMoves = (Array.isArray(s.palletMovements) ? s.palletMovements : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));

    let totPmOut = 0, totPmIn = 0;
    palletMoves.forEach((pm, idx) => {
      const r = 6 + idx;
      const pt = (pm.clientId && partnerById.get(pm.clientId)) || (pm.clientName && partnerByName.get(String(pm.clientName).trim())) || null;
      const cCode = pt?.code || pm.clientCode || '—';
      const cName = pt?.name || pm.clientName || '—';
      const isOut = pm.type === 'delivery' || pm.type === 'out' || pm.direction === 'out';
      const cnt = Math.round(Number(pm.count || pm.palletsCount || pm.quantity || 0));
      const pOut = isOut ? cnt : 0;
      const pIn = isOut ? 0 : cnt;
      totPmOut += pOut;
      totPmIn += pIn;

      shPalletVault.setStr(r, 1, String(pm.date || pm.createdAt || '').slice(0, 10), ST.TXT_C);
      shPalletVault.setStr(r, 2, cCode, ST.TXT_C);
      shPalletVault.setStr(r, 3, cName, ST.TXT);
      shPalletVault.setStr(r, 4, isOut ? 'صرف بالتات مع طلبية' : 'مرتجع بالتات من العميل', ST.TXT_C);
      shPalletVault.setNum(r, 5, pOut, ST.INT);
      shPalletVault.setNum(r, 6, pIn, ST.INT);
      shPalletVault.setNum(r, 7, 0, ST.MONEY);
      shPalletVault.setNum(r, 8, 0, ST.MONEY);
      shPalletVault.setNum(r, 9, _num(pm.unitPrice || s.catalog?.woodenPalletUnitPrice || 500, 2), ST.MONEY);
      shPalletVault.setStr(r, 10, pm.notes || pm.orderNumber || '', ST.TXT);
    });

    const pmTotRow = Math.max(6, 6 + palletMoves.length);
    shPalletVault.setStr(pmTotRow, 1, 'إجمالي حركة البالتات الخشبية', ST.TOT_TXT);
    for (let c = 2; c <= 4; c++) shPalletVault.setStr(pmTotRow, c, '', ST.TOT_TXT);
    shPalletVault.setFormula(pmTotRow, 5, `SUM(E6:E${pmTotRow - 1})`, totPmOut, ST.TOT_INT);
    shPalletVault.setFormula(pmTotRow, 6, `SUM(F6:F${pmTotRow - 1})`, totPmIn, ST.TOT_INT);
    shPalletVault.setFormula(pmTotRow, 7, `SUM(G6:G${pmTotRow - 1})`, 0, ST.TOT_MONEY);
    shPalletVault.setFormula(pmTotRow, 8, `SUM(H6:H${pmTotRow - 1})`, 0, ST.TOT_MONEY);
    shPalletVault.setStr(pmTotRow, 9, 'صافي لدى العملاء:', ST.TOT_TXT);
    shPalletVault.setFormula(pmTotRow, 10, `E${pmTotRow}-F${pmTotRow}`, totPmOut - totPmIn, ST.TOT_INT);

    // ========================================================================
    // SHEET 6: الطلبيات_والسيارات (Built before Clients so COUNTIF matches!)
    // ========================================================================
    const shOrders = new SheetBuilder('الطلبيات_والسيارات', [18, 12, 12, 24, 22, 12, 15, 13, 13, 16, 15, 18, 12, 26]);
    shOrders.setBanner(`🚚 سجل الطلبيات وأوامر التجهيز وصرف السيارات — ${factoryName}`, metaSub, 14);
    shOrders.setHeaderRow(4, [
      'رقم الطلبية', 'التاريخ', 'كود العميل', 'اسم العميل',
      'المرحلة الحالية', 'عدد القطع', 'إجمالي الأصناف',
      'الخصم', 'الشحن / التوصيل', 'صافي قيمة الطلبية',
      'رقم السيارة', 'اسم السائق', 'بالتات منصرفة', 'ملاحظات'
    ], true);

    const allOrders = (Array.isArray(s.productionOrders) ? s.productionOrders : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(b.orderDate || b.createdAt || '').localeCompare(String(a.orderDate || a.createdAt || '')));

    let sumOrdSheets = 0, sumOrdGross = 0, sumOrdDisc = 0, sumOrdDeliv = 0, sumOrdNet = 0, sumOrdPallets = 0;

    allOrders.forEach((o, idx) => {
      const r = 5 + idx;
      const pt = (o.clientId && partnerById.get(o.clientId)) || (o.clientName && partnerByName.get(String(o.clientName).trim())) || null;
      const cCode = pt?.code || o.clientCode || '—';
      const cName = pt?.name || o.clientName || '—';
      const om = (typeof getMasterBackupOrderMetrics === 'function')
        ? getMasterBackupOrderMetrics(o)
        : { sheets: Number(o.totalSheetsCount || 0), amount: Number(o.netTotalAmount || o.totalAmount || 0) };
      const disc = _num(o.discountAmount || 0, 2);
      const deliv = _num(o.deliveryCost || 0, 2);
      const net = _num(om.amount, 2);
      const gross = _num(net + disc - deliv, 2);
      const stageAr = (typeof getMasterBackupOrderStageLabelAr === 'function')
        ? getMasterBackupOrderStageLabelAr(o.stage || o.status)
        : String(o.stage || o.status || '—');
      const pCnt = Math.round(Number(o.dispatchedPalletsCount || o.woodenPalletsCount || 0));

      sumOrdSheets += om.sheets;
      sumOrdGross = _num(sumOrdGross + gross, 2);
      sumOrdDisc = _num(sumOrdDisc + disc, 2);
      sumOrdDeliv = _num(sumOrdDeliv + deliv, 2);
      sumOrdNet = _num(sumOrdNet + net, 2);
      sumOrdPallets += pCnt;

      const isZebra = idx % 2 === 1;
      shOrders.setStr(r, 1, o.orderNumber || o.id || `ORD-${idx + 1}`, ST.TXT_C);
      shOrders.setStr(r, 2, String(o.orderDate || o.createdAt || '').slice(0, 10), ST.TXT_C);
      shOrders.setStr(r, 3, cCode, ST.TXT_C);
      shOrders.setStr(r, 4, cName, isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shOrders.setStr(r, 5, stageAr, ST.TXT_C);
      shOrders.setNum(r, 6, om.sheets, isZebra ? ST.ZEBRA_INT : ST.INT);
      shOrders.setNum(r, 7, gross, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shOrders.setNum(r, 8, disc, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shOrders.setNum(r, 9, deliv, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shOrders.setFormula(r, 10, `ROUND(G${r}-H${r}+I${r},2)`, net, ST.POS_MONEY);
      shOrders.setStr(r, 11, o.carPlate || o.vehiclePlate || '—', ST.TXT_C);
      shOrders.setStr(r, 12, o.driverName || '—', ST.TXT);
      shOrders.setNum(r, 13, pCnt, ST.INT);
      shOrders.setStr(r, 14, o.notes || '', ST.TXT);
    });

    const ordTotRow = Math.max(5, 5 + allOrders.length);
    shOrders.setStr(ordTotRow, 1, `إجمالي الطلبيات (${allOrders.length} طلبية)`, ST.TOT_TXT);
    for (let c = 2; c <= 5; c++) shOrders.setStr(ordTotRow, c, '', ST.TOT_TXT);
    shOrders.setFormula(ordTotRow, 6, `SUM(F5:F${ordTotRow - 1})`, sumOrdSheets, ST.TOT_INT);
    shOrders.setFormula(ordTotRow, 7, `SUM(G5:G${ordTotRow - 1})`, sumOrdGross, ST.TOT_MONEY);
    shOrders.setFormula(ordTotRow, 8, `SUM(H5:H${ordTotRow - 1})`, sumOrdDisc, ST.TOT_MONEY);
    shOrders.setFormula(ordTotRow, 9, `SUM(I5:I${ordTotRow - 1})`, sumOrdDeliv, ST.TOT_MONEY);
    shOrders.setFormula(ordTotRow, 10, `SUM(J5:J${ordTotRow - 1})`, sumOrdNet, ST.TOT_MONEY);
    shOrders.setStr(ordTotRow, 11, '', ST.TOT_TXT);
    shOrders.setStr(ordTotRow, 12, '', ST.TOT_TXT);
    shOrders.setFormula(ordTotRow, 13, `SUM(M5:M${ordTotRow - 1})`, sumOrdPallets, ST.TOT_INT);
    shOrders.setStr(ordTotRow, 14, '', ST.TOT_TXT);

    // ========================================================================
    // SHEET 5: حسابات_العملاء (All 35 Clients — 100% Live Formulas!)
    // ========================================================================
    const shClients = new SheetBuilder('حسابات_العملاء', [11, 26, 15, 15, 15, 16, 16, 17, 13, 13, 13, 15, 11, 16]);
    shClients.setBanner(`👤 كشف حسابات ومديونيات جميع العملاء والبالتات — ${factoryName}`, `${metaSub} | كل الأرصدة مربوطة بمعادلات SUMIFS حية حتى الصف 5000`, 14);
    shClients.setHeaderRow(4, [
      'كود العميل', 'اسم العميل', 'رقم الهاتف',
      'افتتاحي مدين', 'افتتاحي دائن',
      'فواتير القشرة', 'تحصيلات القشرة', 'صافي مديونية القشرة',
      'بالتات منصرفة', 'بالتات مرتجعة', 'صافي البالتات لديه',
      'صافي تأمين البالتات', 'عدد الطلبيات', 'حالة الحساب'
    ], true);

    const clientPartners = (Array.isArray(s.partners) ? s.partners : [])
      .filter(p => p && p.type !== 'supplier')
      .slice()
      .sort((a, b) => String(a.code || a.name || '').localeCompare(String(b.code || b.name || ''), 'ar'));

    let sumClOpenD = 0, sumClOpenC = 0, sumClInv = 0, sumClPay = 0, sumClNet = 0;
    let sumClPalOut = 0, sumClPalIn = 0, sumClPalNet = 0, sumClDep = 0, sumClOrds = 0;

    clientPartners.forEach((pt, idx) => {
      const r = 5 + idx;
      const cm = (typeof computeClientMetrics === 'function')
        ? computeClientMetrics(pt)
        : { totalInvoiced: 0, totalPaid: 0, netDebt: 0, palletsDelivered: 0, palletsReceived: 0, netPalletsAtClient: 0, netPalletDepositPaid: 0, orders: [] };
      const openD = _num(pt.openingDebit ?? (Number(pt.balance || 0) > 0 ? Number(pt.balance) : 0), 2);
      const openC = _num(pt.openingCredit ?? (Number(pt.balance || 0) < 0 ? Math.abs(Number(pt.balance)) : 0), 2);
      const openPalOut = Math.round(Number(pt.openingPalletsAtClient || 0));
      const openDep = _num(pt.openingPalletDepositPaid || 0, 2);

      // Compute exact transaction sums matching Excel formulas for cached values
      const cInv = _num(Number(cm.veneerTotalDebit ?? cm.totalInvoiced ?? 0) - openD, 2);
      const cPay = _num(Number(cm.veneerTotalCredit ?? cm.totalPaid ?? 0) - openC, 2);
      const cNet = _num(openD + cInv - openC - cPay, 2);
      const pOut = Math.round(Number(cm.palletsDelivered || openPalOut));
      const pIn = Math.round(Number(cm.palletsReceived || 0));
      const pNet = pOut - pIn;
      const depNet = _num(cm.netPalletDepositPaid || openDep, 2);
      const oCnt = Array.isArray(cm.orders) ? cm.orders.length : 0;

      sumClOpenD = _num(sumClOpenD + openD, 2);
      sumClOpenC = _num(sumClOpenC + openC, 2);
      sumClInv = _num(sumClInv + cInv, 2);
      sumClPay = _num(sumClPay + cPay, 2);
      sumClNet = _num(sumClNet + cNet, 2);
      sumClPalOut += pOut;
      sumClPalIn += pIn;
      sumClPalNet += pNet;
      sumClDep = _num(sumClDep + depNet, 2);
      sumClOrds += oCnt;

      const isZebra = idx % 2 === 1;
      shClients.setStr(r, 1, pt.code || `CL-${idx + 1}`, ST.TXT_C);
      shClients.setStr(r, 2, pt.name || '—', isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shClients.setStr(r, 3, pt.phone || '—', ST.TXT_C);
      shClients.setNum(r, 4, openD, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shClients.setNum(r, 5, openC, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shClients.setFormula(r, 6, `SUMIFS('الفواتير_والدفعات'!$G$5:$G$5000,'الفواتير_والدفعات'!$D$5:$D$5000,$B${r})`, cInv, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shClients.setFormula(r, 7, `SUMIFS('الفواتير_والدفعات'!$H$5:$H$5000,'الفواتير_والدفعات'!$D$5:$D$5000,$B${r})`, cPay, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shClients.setFormula(r, 8, `ROUND(D${r}+F${r}-E${r}-G${r},2)`, cNet, cNet > 0 ? ST.NEG_MONEY : (cNet < 0 ? ST.POS_MONEY : ST.MONEY));
      shClients.setFormula(r, 9, `${openPalOut}+SUMIFS('تأمين_البالتات'!$E$6:$E$5000,'تأمين_البالتات'!$C$6:$C$5000,$B${r})`, pOut, ST.INT);
      shClients.setFormula(r, 10, `SUMIFS('تأمين_البالتات'!$F$6:$F$5000,'تأمين_البالتات'!$C$6:$C$5000,$B${r})`, pIn, ST.INT);
      shClients.setFormula(r, 11, `I${r}-J${r}`, pNet, ST.INT);
      shClients.setFormula(r, 12, `${openDep}+SUMIFS('الفواتير_والدفعات'!$I$5:$I$5000,'الفواتير_والدفعات'!$D$5:$D$5000,$B${r})-SUMIFS('الفواتير_والدفعات'!$J$5:$J$5000,'الفواتير_والدفعات'!$D$5:$D$5000,$B${r})`, depNet, ST.MONEY);
      shClients.setFormula(r, 13, `COUNTIF('الطلبيات_والسيارات'!$D$5:$D$5000,$B${r})`, oCnt, ST.INT);
      const statusText = cNet > 0 ? 'مدين للمصنع' : (cNet < 0 ? 'له رصيد دائن' : 'متوازن');
      shClients.setFormula(r, 14, `IF(H${r}>0,"مدين للمصنع",IF(H${r}<0,"له رصيد دائن","متوازن"))`, statusText, ST.TXT_C, true);
    });

    const clEndRow = Math.max(5, 4 + clientPartners.length);
    const clTotRow = clEndRow + 1;
    shClients.setStr(clTotRow, 1, 'الإجمالي', ST.TOT_TXT);
    shClients.setStr(clTotRow, 2, `إجمالي العملاء (${clientPartners.length} عميل)`, ST.TOT_TXT);
    shClients.setStr(clTotRow, 3, '', ST.TOT_TXT);
    shClients.setFormula(clTotRow, 4, `SUM(D5:D${clEndRow})`, sumClOpenD, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 5, `SUM(E5:E${clEndRow})`, sumClOpenC, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 6, `SUM(F5:F${clEndRow})`, sumClInv, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 7, `SUM(G5:G${clEndRow})`, sumClPay, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 8, `SUM(H5:H${clEndRow})`, sumClNet, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 9, `SUM(I5:I${clEndRow})`, sumClPalOut, ST.TOT_INT);
    shClients.setFormula(clTotRow, 10, `SUM(J5:J${clEndRow})`, sumClPalIn, ST.TOT_INT);
    shClients.setFormula(clTotRow, 11, `SUM(K5:K${clEndRow})`, sumClPalNet, ST.TOT_INT);
    shClients.setFormula(clTotRow, 12, `SUM(L5:L${clEndRow})`, sumClDep, ST.TOT_MONEY);
    shClients.setFormula(clTotRow, 13, `SUM(M5:M${clEndRow})`, sumClOrds, ST.TOT_INT);
    shClients.setStr(clTotRow, 14, '', ST.TOT_TXT);

    // ========================================================================
    // SHEET 9: البنوك_والحركات (Multi-Currency Banks + Full Statement Ledger)
    // ========================================================================
    const shBanks = new SheetBuilder('البنوك_والحركات', [22, 22, 10, 16, 16, 16, 18, 18, 30]);
    shBanks.setBanner(`🏦 حسابات البنوك متعددة العملات (EGP / USD / EUR) وكشف الحركات — ${factoryName}`, `${metaSub} | المعادل بالمصري يتحدث أوتوماتيكياً عند تعديل سعر الصرف في لوحة التحكم`, 9);
    shBanks.setSectionBar(3, '1) ملخص أرصدة حسابات البنوك المسجلة للشركة (معادلات حية مربوطة بكشف الحركات أدناه)', 9);
    shBanks.setRowHeight(4, 24);
    ['اسم البنك', 'رقم الحساب', 'العملة', 'الرصيد الافتتاحي', 'إجمالي الإيداعات (+)', 'إجمالي السحوبات (−)', 'الرصيد الفعلي بالعملة', 'المعادل بالمصري (ج.م)', 'ملاحظات'].forEach((h, i) => shBanks.setStr(4, i + 1, h, ST.HDR));

    const bankAccs = Array.isArray(ctx.followup?.bankAccountsSummary) ? ctx.followup.bankAccountsSummary : [];
    const bankRows = Array.isArray(ctx.followup?.bankRows) ? ctx.followup.bankRows : [];
    const bankStartRow = 5;
    const bankEndRow = Math.max(5, 4 + bankAccs.length);
    const bankTotRow = bankEndRow + 1;
    const bankMovSecRow = bankTotRow + 2;
    const bankMovHdrRow = bankMovSecRow + 1;
    const bankMovStartRow = bankMovHdrRow + 1;

    let totalBanksEgpEq = 0;
    let totalBanksEgpOnly = 0;
    let totalBanksFxEgpEq = 0;

    bankAccs.forEach((b, idx) => {
      const r = bankStartRow + idx;
      const cur = String(b.currency || 'EGP').toUpperCase();
      const accNo = String(b.accountNumber || b.bankName || `ACC-${idx + 1}`);
      const openB = _num(b.openingBalance || 0, 2);
      const depB = _num(b.totalDeposits || 0, 2);
      const wdrB = _num(b.totalWithdrawals || 0, 2);
      const curB = _num(openB + depB - wdrB, 2);
      const rate = cur === 'USD' ? usdRate : (cur === 'EUR' ? eurRate : 1);
      const egpEq = _num(curB * rate, 2);
      totalBanksEgpEq = _num(totalBanksEgpEq + egpEq, 2);
      if (cur === 'EGP') totalBanksEgpOnly = _num(totalBanksEgpOnly + curB, 2);
      else totalBanksFxEgpEq = _num(totalBanksFxEgpEq + egpEq, 2);

      shBanks.setStr(r, 1, b.bankName || 'بنك', ST.TXT);
      shBanks.setStr(r, 2, accNo, ST.TXT_C);
      shBanks.setStr(r, 3, cur, ST.TXT_C);
      shBanks.setNum(r, 4, openB, ST.MONEY);
      shBanks.setFormula(r, 5, `SUMIFS($E$${bankMovStartRow}:$E$5000,$B$${bankMovStartRow}:$B$5000,$B${r})`, depB, ST.POS_MONEY);
      shBanks.setFormula(r, 6, `SUMIFS($F$${bankMovStartRow}:$F$5000,$B$${bankMovStartRow}:$B$5000,$B${r})`, wdrB, ST.NEG_MONEY);
      shBanks.setFormula(r, 7, `ROUND(D${r}+E${r}-F${r},2)`, curB, ST.KPI_MONEY);
      // Link live to Dashboard interactive FX rates at C19 (USD) and C20 (EUR)!
      shBanks.setFormula(r, 8, `ROUND(IF(C${r}="USD",G${r}*'لوحة_التحكم'!$C$19,IF(C${r}="EUR",G${r}*'لوحة_التحكم'!$C$20,G${r})),2)`, egpEq, ST.MONEY);
      shBanks.setStr(r, 9, b.notes || (cur === 'EGP' ? 'حساب جاري مصري' : `حساب عملة أجنبية (${cur})`), ST.TXT);
    });

    shBanks.setStr(bankTotRow, 1, 'إجمالي أرصدة البنوك (معادل بالمصري)', ST.TOT_TXT);
    shBanks.setStr(bankTotRow, 2, `${bankAccs.length} حساب بنكي`, ST.TOT_TXT);
    shBanks.setStr(bankTotRow, 3, 'EGP Eq.', ST.TOT_TXT);
    shBanks.setFormula(bankTotRow, 4, `SUMIFS(D${bankStartRow}:D${bankEndRow},C${bankStartRow}:C${bankEndRow},"EGP")`, _num(bankAccs.filter(b => (b.currency || 'EGP') === 'EGP').reduce((a, b) => a + Number(b.openingBalance || 0), 0), 2), ST.TOT_MONEY);
    shBanks.setFormula(bankTotRow, 5, `SUMIFS(E${bankStartRow}:E${bankEndRow},C${bankStartRow}:C${bankEndRow},"EGP")`, _num(bankAccs.filter(b => (b.currency || 'EGP') === 'EGP').reduce((a, b) => a + Number(b.totalDeposits || 0), 0), 2), ST.TOT_MONEY);
    shBanks.setFormula(bankTotRow, 6, `SUMIFS(F${bankStartRow}:F${bankEndRow},C${bankStartRow}:C${bankEndRow},"EGP")`, _num(bankAccs.filter(b => (b.currency || 'EGP') === 'EGP').reduce((a, b) => a + Number(b.totalWithdrawals || 0), 0), 2), ST.TOT_MONEY);
    shBanks.setFormula(bankTotRow, 7, `SUMIFS(G${bankStartRow}:G${bankEndRow},C${bankStartRow}:C${bankEndRow},"EGP")`, totalBanksEgpOnly, ST.TOT_MONEY);
    shBanks.setFormula(bankTotRow, 8, `SUM(H${bankStartRow}:H${bankEndRow})`, totalBanksEgpEq, ST.TOT_MONEY);
    shBanks.setStr(bankTotRow, 9, '', ST.TOT_TXT);

    shBanks.setSectionBar(bankMovSecRow, `2) كشف الحركات البنكية الكامل (${bankRows.length} حركة)`, 9);
    shBanks.setHeaderRow(bankMovHdrRow, ['التاريخ', 'رقم الحساب', 'اسم البنك', 'العملة', 'إيداع (+)', 'سحب / تحويل (−)', 'المصدر / الطريقة', 'رقم المستند / الشيك', 'البيان'], true);
    shBanks.freezeRow = 4;

    bankRows.forEach((br, idx) => {
      const r = bankMovStartRow + idx;
      const acc = bankAccs.find(a => a.id === br.bankAccountId || (br.bankAccountNumber && a.accountNumber === br.bankAccountNumber)) || null;
      const accNo = String(br.bankAccountNumber || acc?.accountNumber || br.bankName || '—');
      const cur = String(br.currency || acc?.currency || 'EGP').toUpperCase();
      const dep = _num(br.depositAmt ?? br.depositAmount ?? (br.direction === 'in' ? br.amount : 0), 2);
      const wdr = _num(br.withdrawAmt ?? br.withdrawalAmount ?? (br.direction === 'out' ? br.amount : 0), 2);
      const isZebra = idx % 2 === 1;

      shBanks.setStr(r, 1, String(br.date || '').slice(0, 10), ST.TXT_C);
      shBanks.setStr(r, 2, accNo, ST.TXT_C);
      shBanks.setStr(r, 3, br.bankName || acc?.bankName || '—', isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shBanks.setStr(r, 4, cur, ST.TXT_C);
      shBanks.setNum(r, 5, dep, dep > 0 ? ST.POS_MONEY : ST.MONEY);
      shBanks.setNum(r, 6, wdr, wdr > 0 ? ST.NEG_MONEY : ST.MONEY);
      shBanks.setStr(r, 7, br.source || br.sourceLabel || br.methodLabel || 'حركة بنكية', ST.TXT_C);
      shBanks.setStr(r, 8, br.voucherNo || br.referenceNo || br.checkNumber || '—', ST.TXT_C);
      shBanks.setStr(r, 9, br.description || '', isZebra ? ST.ZEBRA_TXT : ST.TXT);
    });

    // ========================================================================
    // SHEET 10: خزينة_مدير_الحسابات (Accounts Manager Treasury)
    // ========================================================================
    const shAcctTr = new SheetBuilder('خزينة_مدير_الحسابات', [12, 14, 14, 18, 15, 15, 16, 15, 34]);
    shAcctTr.setBanner(`💰 خزينة مدير الحسابات (الحركات المفتوحة + أرشيف التسويات) — ${factoryName}`, metaSub, 9);

    const allAtTxs = (Array.isArray(s.accountsTreasuryTransactions) ? s.accountsTreasuryTransactions : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')) || (Number(a.seqOrder || 0) - Number(b.seqOrder || 0)));

    const atInitOpen = _num(ctx.acctTreasury?.openingBalance || 0, 2);
    const atLiveClosing = _num(ctx.acctTreasury?.closingBalance || 0, 2);

    shAcctTr.setStr(3, 1, 'الرصيد الافتتاحي للتسوية المفتوحة', ST.TOT_TXT);
    shAcctTr.setNum(3, 2, atInitOpen, ST.MONEY);
    shAcctTr.setStr(3, 3, 'وارد التسوية المفتوحة (+)', ST.TOT_TXT);
    shAcctTr.setFormula(3, 4, `SUMIFS(E6:E5000,B6:B5000,"مفتوحة")`, _num(ctx.acctTreasury?.totalIn || 0, 2), ST.POS_MONEY);
    shAcctTr.setStr(3, 5, 'صادر التسوية المفتوحة (−)', ST.TOT_TXT);
    shAcctTr.setFormula(3, 6, `SUMIFS(F6:F5000,B6:B5000,"مفتوحة")`, _num(ctx.acctTreasury?.totalOut || 0, 2), ST.NEG_MONEY);
    shAcctTr.setStr(3, 7, 'صافي الخزينة الحالي (ج.م)', ST.KPI_TXT);
    shAcctTr.setFormula(3, 8, `ROUND(B3+D3-F3,2)`, atLiveClosing, ST.KPI_MONEY);
    shAcctTr.setStr(3, 9, `عدد التسويات المقفلة: ${(ctx.acctTreasury?.allSettlements || []).length}`, ST.TXT_C);

    shAcctTr.setHeaderRow(5, ['التاريخ', 'كود التسوية', 'رقم الإيصال', 'التحليل / البند', 'وارد (+)', 'صادر (−)', 'الرصيد التراكمي', 'اعتماد الشركاء', 'البيان'], true);
    shAcctTr.freezeRow = 5;

    let runAt = 0;
    allAtTxs.forEach((t, idx) => {
      const r = 6 + idx;
      const isIn = t.direction === 'in';
      const inA = isIn ? _num(t.amount || 0, 2) : 0;
      const outA = isIn ? 0 : _num(t.amount || 0, 2);
      runAt = _num(runAt + inA - outA, 2);
      const stlCode = t.isSettled ? (t.settlementCode || 'مقفلة') : 'مفتوحة';
      const isZebra = idx % 2 === 1;

      shAcctTr.setStr(r, 1, String(t.date || '').slice(0, 10), ST.TXT_C);
      shAcctTr.setStr(r, 2, stlCode, ST.TXT_C);
      shAcctTr.setStr(r, 3, t.voucherNo || '—', ST.TXT_C);
      shAcctTr.setStr(r, 4, t.analysisLabel || t.analysisKey || '—', ST.TXT_C);
      shAcctTr.setNum(r, 5, inA, inA > 0 ? ST.POS_MONEY : ST.MONEY);
      shAcctTr.setNum(r, 6, outA, outA > 0 ? ST.NEG_MONEY : ST.MONEY);
      shAcctTr.setFormula(r, 7, idx === 0 ? `E${r}-F${r}` : `G${r - 1}+E${r}-F${r}`, runAt, ST.MONEY);
      shAcctTr.setStr(r, 8, t.isPartnerApproved ? 'معتمد ✅' : 'معلّق', ST.TXT_C);
      shAcctTr.setStr(r, 9, t.description || '', isZebra ? ST.ZEBRA_TXT : ST.TXT);
    });

    // ========================================================================
    // SHEET 11: عهدة_المدير_الإداري (Admin Manager Custody & 12 Categories)
    // ========================================================================
    const shAdm = new SheetBuilder('عهدة_المدير_الإداري', [12, 13, 22, 15, 15, 16, 12, 15, 34]);
    shAdm.setBanner(`💼 عهدة المدير الإداري وبنود المصروفات والهوالك — ${factoryName}`, metaSub, 9);

    const allAdmTxs = (Array.isArray(s.adminCustodyTransactions) ? s.adminCustodyTransactions : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));

    const admUnsettledIn = _num(allAdmTxs.filter(t => !t.isSettled && t.direction === 'in').reduce((a, t) => a + Number(t.amount || 0), 0), 2);
    const admUnsettledOut = _num(allAdmTxs.filter(t => !t.isSettled && t.direction === 'out').reduce((a, t) => a + Number(t.amount || 0), 0), 2);
    const admLiveBal = _num(ctx.adminCustody?.currentCustodyBalance ?? (admUnsettledIn - admUnsettledOut), 2);
    const admOpenAdj = _num(admLiveBal - (admUnsettledIn - admUnsettledOut), 2);

    shAdm.setStr(3, 1, 'رصيد مرحّل / افتتاحي', ST.TOT_TXT);
    shAdm.setNum(3, 2, admOpenAdj, ST.MONEY);
    shAdm.setStr(3, 3, 'وارد العهدة المفتوحة (+)', ST.TOT_TXT);
    shAdm.setFormula(3, 4, `SUMIFS(D6:D5000,B6:B5000,"مفتوحة")`, admUnsettledIn, ST.POS_MONEY);
    shAdm.setStr(3, 5, 'منصرف العهدة المفتوحة (−)', ST.TOT_TXT);
    shAdm.setFormula(3, 6, `SUMIFS(E6:E5000,B6:B5000,"مفتوحة")`, admUnsettledOut, ST.NEG_MONEY);
    shAdm.setStr(3, 7, 'صافي العهدة الحالية', ST.KPI_TXT);
    shAdm.setFormula(3, 8, `ROUND(B3+D3-F3,2)`, admLiveBal, ST.KPI_MONEY);
    shAdm.setStr(3, 9, `إجمالي الحركات المسجلة: ${allAdmTxs.length}`, ST.TXT_C);

    shAdm.setHeaderRow(5, ['التاريخ', 'حالة التسوية', 'البند / التصنيف', 'وارد (+)', 'منصرف (−)', 'الرصيد التراكمي', 'الكمية (طن)', 'نوع الهوالك', 'الملاحظات والبيان'], true);
    shAdm.freezeRow = 5;

    let runAdm = 0;
    allAdmTxs.forEach((t, idx) => {
      const r = 6 + idx;
      const isIn = t.direction === 'in';
      const inA = isIn ? _num(t.amount || 0, 2) : 0;
      const outA = isIn ? 0 : _num(t.amount || 0, 2);
      runAdm = _num(runAdm + inA - outA, 2);
      const stlCode = t.isSettled ? (t.settlementCode || 'مقفلة') : 'مفتوحة';
      const isZebra = idx % 2 === 1;

      shAdm.setStr(r, 1, String(t.date || '').slice(0, 10), ST.TXT_C);
      shAdm.setStr(r, 2, stlCode, ST.TXT_C);
      shAdm.setStr(r, 3, t.categoryLabel || t.categoryKey || '—', ST.TXT);
      shAdm.setNum(r, 4, inA, inA > 0 ? ST.POS_MONEY : ST.MONEY);
      shAdm.setNum(r, 5, outA, outA > 0 ? ST.NEG_MONEY : ST.MONEY);
      shAdm.setFormula(r, 6, idx === 0 ? `D${r}-E${r}` : `F${r - 1}+D${r}-E${r}`, runAdm, ST.MONEY);
      shAdm.setNum(r, 7, _num(t.quantityTon || (Number(t.quantityKg || 0) / 1000), 3), ST.VOL);
      shAdm.setStr(r, 8, t.scrapCategoryLabel || t.scrapCategoryKey || '—', ST.TXT_C);
      shAdm.setStr(r, 9, t.notes || t.description || '', isZebra ? ST.ZEBRA_TXT : ST.TXT);
    });

    // ========================================================================
    // SHEET 12: عهد_الشركاء (Partners Custody: م. عبد المنعم & م. وهدان)
    // ========================================================================
    const shPartners = new SheetBuilder('عهد_الشركاء', [12, 16, 13, 22, 15, 15, 14, 34]);
    shPartners.setBanner(`👑 عهد الشركاء (م. عبد المنعم & م. وهدان) ومتابعة جاري الشركاء — ${factoryName}`, metaSub, 8);

    const allPcTxs = (Array.isArray(s.partnerCustodyTransactions) ? s.partnerCustodyTransactions : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')));

    const abLive = _num(ctx.abCustody?.liveBalance || 0, 2);
    const whLive = _num(ctx.whCustody?.liveBalance || 0, 2);
    const abOpenUnset = _num(ctx.abCustody?.openingBalance || 0, 2);
    const whOpenUnset = _num(ctx.whCustody?.openingBalance || 0, 2);
    const abInU = _num(allPcTxs.filter(t => t.partnerKey === 'abdelmonem' && !t.isSettled && t.direction === 'in').reduce((a, t) => a + Number(t.amount || 0), 0), 2);
    const abOutU = _num(allPcTxs.filter(t => t.partnerKey === 'abdelmonem' && !t.isSettled && t.direction === 'out').reduce((a, t) => a + Number(t.amount || 0), 0), 2);
    const whInU = _num(allPcTxs.filter(t => t.partnerKey === 'wahdan' && !t.isSettled && t.direction === 'in').reduce((a, t) => a + Number(t.amount || 0), 0), 2);
    const whOutU = _num(allPcTxs.filter(t => t.partnerKey === 'wahdan' && !t.isSettled && t.direction === 'out').reduce((a, t) => a + Number(t.amount || 0), 0), 2);

    shPartners.setStr(3, 1, 'افتتاحي م. عبدالمنعم', ST.TOT_TXT);
    shPartners.setNum(3, 2, _num(abLive - (abInU - abOutU), 2), ST.MONEY);
    shPartners.setStr(3, 3, 'صافي عهدة م. عبدالمنعم', ST.KPI_TXT);
    shPartners.setFormula(3, 4, `ROUND(B3+SUMIFS(E6:E5000,B6:B5000,"م. عبدالمنعم",C6:C5000,"مفتوحة")-SUMIFS(F6:F5000,B6:B5000,"م. عبدالمنعم",C6:C5000,"مفتوحة"),2)`, abLive, ST.KPI_MONEY);
    shPartners.setStr(3, 5, 'افتتاحي م. وهدان', ST.TOT_TXT);
    shPartners.setNum(3, 6, _num(whLive - (whInU - whOutU), 2), ST.MONEY);
    shPartners.setStr(3, 7, 'صافي عهدة م. وهدان', ST.KPI_TXT);
    shPartners.setFormula(3, 8, `ROUND(F3+SUMIFS(E6:E5000,B6:B5000,"م. وهدان",C6:C5000,"مفتوحة")-SUMIFS(F6:F5000,B6:B5000,"م. وهدان",C6:C5000,"مفتوحة"),2)`, whLive, ST.KPI_MONEY);

    shPartners.setHeaderRow(5, ['التاريخ', 'الشريك', 'التسوية', 'نوع العملية', 'وارد للشريك (+)', 'منصرف من الشريك (−)', 'رقم الإيصال', 'البيان والتفاصيل'], true);
    shPartners.freezeRow = 5;

    allPcTxs.forEach((t, idx) => {
      const r = 6 + idx;
      const pName = t.partnerKey === 'wahdan' ? 'م. وهدان' : 'م. عبدالمنعم';
      const stl = t.isSettled ? (t.settlementCode || 'مقفلة') : 'مفتوحة';
      const isIn = t.direction === 'in';
      const isZebra = idx % 2 === 1;

      shPartners.setStr(r, 1, String(t.date || '').slice(0, 10), ST.TXT_C);
      shPartners.setStr(r, 2, pName, ST.TXT_C);
      shPartners.setStr(r, 3, stl, ST.TXT_C);
      shPartners.setStr(r, 4, t.txTypeLabel || t.txType || 'حركة عهدة', ST.TXT);
      shPartners.setNum(r, 5, isIn ? _num(t.amount || 0, 2) : 0, isIn ? ST.POS_MONEY : ST.MONEY);
      shPartners.setNum(r, 6, isIn ? 0 : _num(t.amount || 0, 2), !isIn ? ST.NEG_MONEY : ST.MONEY);
      shPartners.setStr(r, 7, t.voucherNo || '—', ST.TXT_C);
      shPartners.setStr(r, 8, t.description || '', isZebra ? ST.ZEBRA_TXT : ST.TXT);
    });

    // ========================================================================
    // SHEET 13: العملات_والتحصيلات (FX Vault + Cash Handovers + Scrap 4 + Customs)
    // ========================================================================
    const shFx = new SheetBuilder('العملات_والتحصيلات', [16, 18, 15, 15, 16, 18, 20, 30]);
    shFx.setBanner(`💱 خزنة العملات الأجنبية + حافظة تحصيلات العملاء + الهوالك الـ 4 + التخليص الجمركي — ${factoryName}`, metaSub, 8);

    // Table A: FX Vault
    shFx.setSectionBar(3, '1) أرصدة خزنة العملات الأجنبية النقدية (مربوطة بأسعار الصرف التفاعلية في لوحة التحكم)', 8);
    shFx.setRowHeight(4, 24);
    ['العملة', 'اسم العملة', 'الرصيد الافتتاحي', 'إجمالي الوارد (+)', 'إجمالي الصادر (−)', 'الرصيد الفعلي', 'سعر الصرف (من لوحة التحكم)', 'المعادل بالمصري (ج.م)'].forEach((h, i) => shFx.setStr(4, i + 1, h, ST.HDR));

    const fxSums = (Array.isArray(ctx.fxVault?.summaries) && ctx.fxVault.summaries.length > 0)
      ? ctx.fxVault.summaries
      : [{ code: 'USD', name: 'دولار أمريكي', openingBalance: 0, totalIn: 0, totalOut: 0, liveBalance: 0 }, { code: 'EUR', name: 'يورو أوروبي', openingBalance: 0, totalIn: 0, totalOut: 0, liveBalance: 0 }];

    let fxVaultTotalEgp = 0;
    fxSums.forEach((c, idx) => {
      const r = 5 + idx;
      const code = String(c.code || 'USD').toUpperCase();
      const openV = _num(c.openingBalance || 0, 2);
      const inV = _num(c.totalIn || 0, 2);
      const outV = _num(c.totalOut || 0, 2);
      const liveV = _num(openV + inV - outV, 2);
      const rate = code === 'USD' ? usdRate : (code === 'EUR' ? eurRate : 1);
      const egpV = _num(liveV * rate, 2);
      fxVaultTotalEgp = _num(fxVaultTotalEgp + egpV, 2);

      shFx.setStr(r, 1, code, ST.TXT_C);
      shFx.setStr(r, 2, c.name || code, ST.TXT);
      shFx.setNum(r, 3, openV, ST.MONEY);
      shFx.setNum(r, 4, inV, ST.POS_MONEY);
      shFx.setNum(r, 5, outV, ST.NEG_MONEY);
      shFx.setFormula(r, 6, `ROUND(C${r}+D${r}-E${r},2)`, liveV, ST.KPI_MONEY);
      shFx.setFormula(r, 7, code === 'USD' ? `'لوحة_التحكم'!$C$19` : (code === 'EUR' ? `'لوحة_التحكم'!$C$20` : '1'), rate, ST.MONEY);
      shFx.setFormula(r, 8, `ROUND(F${r}*G${r},2)`, egpV, ST.TOT_MONEY);
    });
    const fxTotRow = 5 + fxSums.length;
    shFx.setStr(fxTotRow, 1, 'إجمالي خزنة العملات (بالمصري)', ST.TOT_TXT);
    for (let c = 2; c <= 7; c++) shFx.setStr(fxTotRow, c, '', ST.TOT_TXT);
    shFx.setFormula(fxTotRow, 8, `SUM(H5:H${fxTotRow - 1})`, fxVaultTotalEgp, ST.TOT_MONEY);

    // Table B: Client Cash Handovers
    const chSecRow = fxTotRow + 2;
    const chHdrRow = chSecRow + 1;
    const chStartRow = chHdrRow + 1;
    shFx.setSectionBar(chSecRow, `2) حافظة تسليم تحصيلات العملاء الداخلية للخزينة (${handoversM.all.length} حافظة)`, 8);
    shFx.setRowHeight(chHdrRow, 24);
    ['رقم الحافظة', 'التاريخ', 'اسم العميل', 'المبلغ (ج.م)', 'الحالة', 'المستلم من السائق', 'استلام الخزينة', 'البيان'].forEach((h, i) => shFx.setStr(chHdrRow, i + 1, h, ST.HDR));

    const chStatusMap = { with_admin: 'في عهدة المدير الإداري', in_transit: 'في الطريق للخزينة', received_treasury: 'تم الاستلام بالخزينة ✅' };
    let chPendingSum = 0;
    let chGrandSum = 0;
    handoversM.all.forEach((h, idx) => {
      const r = chStartRow + idx;
      const amt = _num(h.amount || 0, 2);
      const stLabel = chStatusMap[h.status || 'with_admin'] || h.status;
      if ((h.status || 'with_admin') !== 'received_treasury') chPendingSum = _num(chPendingSum + amt, 2);
      chGrandSum = _num(chGrandSum + amt, 2);
      shFx.setStr(r, 1, h.voucherNo || h.id || `CHND-${idx + 1}`, ST.TXT_C);
      shFx.setStr(r, 2, String(h.date || h.createdAt || '').slice(0, 10), ST.TXT_C);
      shFx.setStr(r, 3, h.clientName || '—', ST.TXT);
      shFx.setNum(r, 4, amt, ST.KPI_MONEY);
      shFx.setStr(r, 5, stLabel, ST.TXT_C);
      shFx.setStr(r, 6, h.receivedByAdminName || h.createdBy || 'المدير الإداري', ST.TXT_C);
      shFx.setStr(r, 7, h.receivedByTreasuryAt ? String(h.receivedByTreasuryAt).slice(0, 10) : 'لم تُستلم بعد', ST.TXT_C);
      shFx.setStr(r, 8, h.notes || '', ST.TXT);
    });
    const chEndRow = Math.max(chStartRow, chStartRow + handoversM.all.length - 1);
    if (handoversM.all.length === 0) {
      shFx.setStr(chStartRow, 1, 'لا توجد حافظات مسجلة', ST.TXT_C);
      shFx.setNum(chStartRow, 4, 0, ST.MONEY);
    }
    const chTotRow = chEndRow + 1;
    shFx.setStr(chTotRow, 1, 'إجمالي الحافظات المعلّقة (لم تصل للخزينة بعد)', ST.TOT_TXT);
    shFx.setStr(chTotRow, 2, '', ST.TOT_TXT);
    shFx.setStr(chTotRow, 3, '', ST.TOT_TXT);
    shFx.setFormula(chTotRow, 4, `SUMIFS(D${chStartRow}:D${chEndRow},E${chStartRow}:E${chEndRow},"<>تم الاستلام بالخزينة ✅")`, chPendingSum, ST.TOT_MONEY);
    shFx.setStr(chTotRow, 5, 'إجمالي كل الحافظات:', ST.TOT_TXT);
    shFx.setFormula(chTotRow, 6, `SUM(D${chStartRow}:D${chEndRow})`, chGrandSum, ST.TOT_MONEY);
    shFx.setStr(chTotRow, 7, '', ST.TOT_TXT);
    shFx.setStr(chTotRow, 8, '', ST.TOT_TXT);

    // Table C: Scrap 4 Categories Analytics
    const scSecRow = chTotRow + 2;
    const scHdrRow = scSecRow + 1;
    const scStartRow = scHdrRow + 1;
    shFx.setSectionBar(scSecRow, '3) تحليل مبيعات الهوالك الـ 4 أصناف (قرم / بلر / حشو / شرائط بلر)', 8);
    shFx.setRowHeight(scHdrRow, 24);
    ['صنف الهوالك', 'السعر الافتراضي للطن', 'عدد العمليات', 'إجمالي الكمية (طن)', 'متوسط السعر الفعلي', 'إجمالي المبيعات (ج.م)', 'نسبة الكمية %', 'ملاحظات'].forEach((h, i) => shFx.setStr(scHdrRow, i + 1, h, ST.HDR));

    const scrapCats = (ctx.scrapAnalytics && Array.isArray(ctx.scrapAnalytics.byCategory)) ? ctx.scrapAnalytics.byCategory : [];
    scrapCats.forEach((sc, idx) => {
      const r = scStartRow + idx;
      shFx.setStr(r, 1, sc.label || sc.key || '—', ST.TXT);
      shFx.setNum(r, 2, _num(sc.defaultPricePerTon || 0, 2), ST.INPUT_MONEY);
      shFx.setNum(r, 3, Math.round(Number(sc.count || 0)), ST.INT);
      shFx.setNum(r, 4, _num(sc.totalTon || 0, 3), ST.VOL);
      shFx.setFormula(r, 5, `IF(D${r}>0,ROUND(F${r}/D${r},2),0)`, _num(sc.avgPricePerTon || 0, 2), ST.MONEY);
      shFx.setNum(r, 6, _num(sc.totalAmount || 0, 2), ST.POS_MONEY);
      shFx.setNum(r, 7, _num((sc.qtySharePct || 0) / 100, 4), ST.PCT);
      shFx.setStr(r, 8, '', ST.TXT);
    });
    const scEndRow = Math.max(scStartRow, scStartRow + scrapCats.length - 1);
    if (scrapCats.length === 0) {
      shFx.setStr(scStartRow, 1, 'لا توجد مبيعات هوالك مسجلة', ST.TXT_C);
      shFx.setNum(scStartRow, 4, 0, ST.VOL);
      shFx.setNum(scStartRow, 6, 0, ST.MONEY);
    }
    const scTotRow = scEndRow + 1;
    shFx.setStr(scTotRow, 1, 'إجمالي الهوالك', ST.TOT_TXT);
    shFx.setStr(scTotRow, 2, '', ST.TOT_TXT);
    shFx.setFormula(scTotRow, 3, `SUM(C${scStartRow}:C${scEndRow})`, scrapCats.reduce((a, b) => a + Number(b.count || 0), 0), ST.TOT_INT);
    shFx.setFormula(scTotRow, 4, `SUM(D${scStartRow}:D${scEndRow})`, _num(scrapCats.reduce((a, b) => a + Number(b.totalTon || 0), 0), 3), ST.TOT_VOL);
    shFx.setFormula(scTotRow, 5, `IF(D${scTotRow}>0,ROUND(F${scTotRow}/D${scTotRow},2),0)`, 0, ST.TOT_MONEY);
    shFx.setFormula(scTotRow, 6, `SUM(F${scStartRow}:F${scEndRow})`, _num(scrapCats.reduce((a, b) => a + Number(b.totalAmount || 0), 0), 2), ST.TOT_MONEY);
    shFx.setStr(scTotRow, 7, '100%', ST.TOT_TXT);
    shFx.setStr(scTotRow, 8, '', ST.TOT_TXT);

    // Table D: Customs Agencies Summary
    const cuSecRow = scTotRow + 2;
    const cuHdrRow = cuSecRow + 1;
    const cuStartRow = cuHdrRow + 1;
    const cuAgencies = (ctx.customsLedger && Array.isArray(ctx.customsLedger.agencies))
      ? ctx.customsLedger.agencies
      : ((ctx.customsLedger && Array.isArray(ctx.customsLedger.agencySummaries)) ? ctx.customsLedger.agencySummaries : []);
    shFx.setSectionBar(cuSecRow, `4) ملخص حسابات شركات التخليص الجمركي (${cuAgencies.length} شركة)`, 8);
    shFx.setRowHeight(cuHdrRow, 24);
    ['شركة التخليص', 'عدد الحركات', 'إجمالي الدفعات المحولة (+)', 'إجمالي الفواتير المعتمدة (−)', 'صافي الرصيد لدى الشركة', 'الحالة', 'هاتف', 'ملاحظات'].forEach((h, i) => shFx.setStr(cuHdrRow, i + 1, h, ST.HDR));

    cuAgencies.forEach((ag, idx) => {
      const r = cuStartRow + idx;
      const paid = _num(ag.totalPaid ?? ag.totalPaidAdvance ?? 0, 2);
      const inv = _num(ag.totalInvoices ?? ag.totalInvoicesDue ?? 0, 2);
      const net = _num(paid - inv, 2);
      shFx.setStr(r, 1, ag.name || '—', ST.TXT);
      shFx.setNum(r, 2, Math.round(Number(ag.txCount ?? ag.rowsCount ?? (Array.isArray(ag.rows) ? ag.rows.length : 0))), ST.INT);
      shFx.setNum(r, 3, paid, ST.POS_MONEY);
      shFx.setNum(r, 4, inv, ST.NEG_MONEY);
      shFx.setFormula(r, 5, `ROUND(C${r}-D${r},2)`, net, ST.KPI_MONEY);
      shFx.setFormula(r, 6, `IF(E${r}>0,"لنا رصيد مقدم",IF(E${r}<0,"مستحق للشركة","متوازن"))`, net > 0 ? 'لنا رصيد مقدم' : (net < 0 ? 'مستحق للشركة' : 'متوازن'), ST.TXT_C, true);
      shFx.setStr(r, 7, ag.phone || '—', ST.TXT_C);
      shFx.setStr(r, 8, ag.notes || '', ST.TXT);
    });

    // ========================================================================
    // SHEET 14: التايم_شيت_والعمالة (All Daily Worker Timesheet Entries)
    // ========================================================================
    const shTs = new SheetBuilder('التايم_شيت_والعمالة', [12, 11, 10, 24, 16, 11, 24, 11, 11, 13, 13, 13, 15, 22]);
    shTs.setBanner(`👷 سجل التايم شيت اليومي ومستحقات العمالة — ${factoryName}`, metaSub, 14);
    shTs.setHeaderRow(4, [
      'التاريخ', 'اليوم', 'كود العامل', 'اسم العامل', 'الوظيفة', 'الحالة',
      'الأقسام والوردية', 'ساعات عادية', 'ساعات إضافي',
      'أجر اليوم الأساسي', 'قيمة الإضافي', 'الخصومات', 'صافي المستحق (ج.م)', 'ملاحظات'
    ], true);

    const allTs = (Array.isArray(s.workerTimesheetEntries) ? s.workerTimesheetEntries : [])
      .filter(Boolean)
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.workerCode || '').localeCompare(String(b.workerCode || '')));

    let sumTsReg = 0, sumTsOt = 0, sumTsBase = 0, sumTsOtAmt = 0, sumTsDed = 0, sumTsNet = 0;
    allTs.forEach((e, idx) => {
      const r = 5 + idx;
      const regH = _num(e.regularHours || 0, 2);
      const otH = _num(e.overtimeHours || 0, 2);
      const baseA = _num(e.dailyWageAmount ?? e.dailyBaseWage ?? 0, 2);
      const otA = _num(e.overtimeAmount || 0, 2);
      const dedA = _num(e.deductionAmount || 0, 2);
      const netA = _num(baseA + otA - dedA, 2);

      sumTsReg = _num(sumTsReg + regH, 2);
      sumTsOt = _num(sumTsOt + otH, 2);
      sumTsBase = _num(sumTsBase + baseA, 2);
      sumTsOtAmt = _num(sumTsOtAmt + otA, 2);
      sumTsDed = _num(sumTsDed + dedA, 2);
      sumTsNet = _num(sumTsNet + netA, 2);

      const stAr = e.attendanceStatus === 'absent' ? 'غائب' : (e.attendanceStatus === 'leave' ? 'إجازة' : 'حاضر');
      const isZebra = idx % 2 === 1;
      shTs.setStr(r, 1, String(e.date || '').slice(0, 10), ST.TXT_C);
      shTs.setStr(r, 2, e.dayName || '—', ST.TXT_C);
      shTs.setStr(r, 3, e.workerCode || '—', ST.TXT_C);
      shTs.setStr(r, 4, e.workerName || '—', isZebra ? ST.ZEBRA_TXT : ST.TXT);
      shTs.setStr(r, 5, e.jobTitle || '—', ST.TXT);
      shTs.setStr(r, 6, stAr, ST.TXT_C);
      shTs.setStr(r, 7, e.activeDeptsSummary || '—', ST.TXT);
      shTs.setNum(r, 8, regH, ST.MONEY);
      shTs.setNum(r, 9, otH, ST.MONEY);
      shTs.setNum(r, 10, baseA, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shTs.setNum(r, 11, otA, isZebra ? ST.ZEBRA_MONEY : ST.MONEY);
      shTs.setNum(r, 12, dedA, dedA > 0 ? ST.NEG_MONEY : ST.MONEY);
      shTs.setFormula(r, 13, `ROUND(J${r}+K${r}-L${r},2)`, netA, ST.POS_MONEY);
      shTs.setStr(r, 14, e.notes || '', ST.TXT);
    });

    const tsTotRow = Math.max(5, 5 + allTs.length);
    shTs.setStr(tsTotRow, 1, `إجمالي سجلات التايم شيت (${allTs.length} سجل)`, ST.TOT_TXT);
    for (let c = 2; c <= 7; c++) shTs.setStr(tsTotRow, c, '', ST.TOT_TXT);
    shTs.setFormula(tsTotRow, 8, `SUM(H5:H${tsTotRow - 1})`, sumTsReg, ST.TOT_MONEY);
    shTs.setFormula(tsTotRow, 9, `SUM(I5:I${tsTotRow - 1})`, sumTsOt, ST.TOT_MONEY);
    shTs.setFormula(tsTotRow, 10, `SUM(J5:J${tsTotRow - 1})`, sumTsBase, ST.TOT_MONEY);
    shTs.setFormula(tsTotRow, 11, `SUM(K5:K${tsTotRow - 1})`, sumTsOtAmt, ST.TOT_MONEY);
    shTs.setFormula(tsTotRow, 12, `SUM(L5:L${tsTotRow - 1})`, sumTsDed, ST.TOT_MONEY);
    shTs.setFormula(tsTotRow, 13, `SUM(M5:M${tsTotRow - 1})`, sumTsNet, ST.TOT_MONEY);
    shTs.setStr(tsTotRow, 14, '', ST.TOT_TXT);

    // ========================================================================
    // SHEET 15: الجذوع_والحاويات (3 Shipments + 28 Containers + 315 Serialized Logs)
    // ========================================================================
    const shLogs = new SheetBuilder('الجذوع_والحاويات', [18, 28, 13, 14, 15, 18, 14, 14, 24]);
    shLogs.setBanner(`🌲 رسائل الجذوع الخام والحاويات الـ 28 وسجل السيريالات — ${factoryName}`, metaSub, 9);

    // Section 1: Raw Log Shipments
    shLogs.setSectionBar(3, '1) رسائل الجذوع الخام المعتمدة وتكلفة المتر المكعب', 9);
    shLogs.setRowHeight(4, 24);
    ['كود الرسالة', 'الاسم / المورد', 'الوحدة', 'الكمية المتاحة (م³)', 'تكلفة المتر (ج.م/م³)', 'إجمالي القيمة (ج.م)', 'تاريخ التحديث', 'الحالة', 'ملاحظات'].forEach((h, i) => shLogs.setStr(4, i + 1, h, ST.HDR));

    const rawLogs = (Array.isArray(s.rawMaterials) ? s.rawMaterials : []).filter(Boolean);
    let rawQtyTot = 0, rawValTot = 0;
    rawLogs.forEach((rm, idx) => {
      const r = 5 + idx;
      const qty = _num(rm.quantity || 0, 3);
      const uCost = _num(rm.unitCost ?? rm.costPerUnit ?? 0, 2);
      const val = _num(qty * uCost, 2);
      if (rm.unit === 'م³') {
        rawQtyTot = _num(rawQtyTot + qty, 3);
        rawValTot = _num(rawValTot + val, 2);
      }
      shLogs.setStr(r, 1, rm.code || rm.id || `RAW-${idx + 1}`, ST.TXT_C);
      shLogs.setStr(r, 2, rm.name || 'جذوع خام', ST.TXT);
      shLogs.setStr(r, 3, rm.unit || 'م³', ST.TXT_C);
      shLogs.setNum(r, 4, qty, ST.VOL);
      shLogs.setNum(r, 5, uCost, ST.INPUT_MONEY);
      shLogs.setFormula(r, 6, `ROUND(D${r}*E${r},2)`, val, ST.KPI_MONEY);
      shLogs.setStr(r, 7, String(rm.updatedAt || rm.createdAt || '').slice(0, 10), ST.TXT_C);
      shLogs.setStr(r, 8, uCost > 0 ? 'مسعّرة ✅' : 'بانتظار إدخال التكلفة', ST.TXT_C);
      shLogs.setStr(r, 9, rm.notes || '', ST.TXT);
    });
    const rawEndRow = Math.max(5, 4 + rawLogs.length);
    const rawTotRow = rawEndRow + 1;
    shLogs.setStr(rawTotRow, 1, 'إجمالي الجذوع الخام (م³)', ST.TOT_TXT);
    shLogs.setStr(rawTotRow, 2, `${rawLogs.length} رسالة`, ST.TOT_TXT);
    shLogs.setStr(rawTotRow, 3, 'م³', ST.TOT_TXT);
    shLogs.setFormula(rawTotRow, 4, `SUMIFS(D5:D${rawEndRow},C5:C${rawEndRow},"م³")`, rawQtyTot, ST.TOT_VOL);
    shLogs.setFormula(rawTotRow, 5, `IF(D${rawTotRow}>0,ROUND(F${rawTotRow}/D${rawTotRow},2),0)`, rawQtyTot > 0 ? _num(rawValTot / rawQtyTot, 2) : 0, ST.TOT_MONEY);
    shLogs.setFormula(rawTotRow, 6, `SUMIFS(F5:F${rawEndRow},C5:C${rawEndRow},"م³")`, rawValTot, ST.TOT_MONEY);
    for (let c = 7; c <= 9; c++) shLogs.setStr(rawTotRow, c, '', ST.TOT_TXT);

    // Section 2: 28 Containers
    const cntSecRow = rawTotRow + 2;
    const cntHdrRow = cntSecRow + 1;
    const cntStartRow = cntHdrRow + 1;
    const allCnts = (Array.isArray(s.logContainers) ? s.logContainers : []).filter(Boolean);
    shLogs.setSectionBar(cntSecRow, `2) جدول الحاويات (${allCnts.length} حاوية)`, 9);
    shLogs.setRowHeight(cntHdrRow, 24);
    ['رقم الحاوية', 'المورد / الرسالة', 'تاريخ الوصول', 'عدد الجذوع', 'إجمالي الحجم (م³)', 'الوزن الصافي (كجم)', 'ناتج قشرة فعلي (م³)', 'نسبة التصافي %', 'ملاحظات'].forEach((h, i) => shLogs.setStr(cntHdrRow, i + 1, h, ST.HDR));

    allCnts.forEach((cn, idx) => {
      const r = cntStartRow + idx;
      const vol = _num(cn.totalVolumeM3 || 0, 3);
      const fin = _num(cn.actualFinishedM3 || 0, 3);
      const yld = vol > 0 ? _num(fin / vol, 4) : 0;
      shLogs.setStr(r, 1, cn.containerNumber || cn.id || '—', ST.TXT_C);
      shLogs.setStr(r, 2, cn.supplierName || '—', ST.TXT);
      shLogs.setStr(r, 3, String(cn.arrivalDate || '').slice(0, 10), ST.TXT_C);
      shLogs.setNum(r, 4, Math.round(Number(cn.totalLogsCount || 0)), ST.INT);
      shLogs.setNum(r, 5, vol, ST.VOL);
      shLogs.setNum(r, 6, Math.round(Number(cn.netWeightKg || 0)), ST.INT);
      shLogs.setNum(r, 7, fin, ST.VOL);
      shLogs.setFormula(r, 8, `IF(E${r}>0,G${r}/E${r},0)`, yld, ST.PCT);
      shLogs.setStr(r, 9, cn.notes || '', ST.TXT);
    });
    const cntEndRow = Math.max(cntStartRow, cntStartRow + allCnts.length - 1);
    const cntTotRow = cntEndRow + 1;
    shLogs.setStr(cntTotRow, 1, `إجمالي الحاويات (${allCnts.length})`, ST.TOT_TXT);
    shLogs.setStr(cntTotRow, 2, '', ST.TOT_TXT);
    shLogs.setStr(cntTotRow, 3, '', ST.TOT_TXT);
    shLogs.setFormula(cntTotRow, 4, `SUM(D${cntStartRow}:D${cntEndRow})`, allCnts.reduce((a, b) => a + Number(b.totalLogsCount || 0), 0), ST.TOT_INT);
    shLogs.setFormula(cntTotRow, 5, `SUM(E${cntStartRow}:E${cntEndRow})`, _num(allCnts.reduce((a, b) => a + Number(b.totalVolumeM3 || 0), 0), 3), ST.TOT_VOL);
    shLogs.setFormula(cntTotRow, 6, `SUM(F${cntStartRow}:F${cntEndRow})`, allCnts.reduce((a, b) => a + Number(b.netWeightKg || 0), 0), ST.TOT_INT);
    shLogs.setFormula(cntTotRow, 7, `SUM(G${cntStartRow}:G${cntEndRow})`, _num(allCnts.reduce((a, b) => a + Number(b.actualFinishedM3 || 0), 0), 3), ST.TOT_VOL);
    shLogs.setFormula(cntTotRow, 8, `IF(E${cntTotRow}>0,G${cntTotRow}/E${cntTotRow},0)`, 0, ST.PCT);
    shLogs.setStr(cntTotRow, 9, '', ST.TOT_TXT);

    // Section 3: Serialized Log Items (315 logs)
    const liSecRow = cntTotRow + 2;
    const liHdrRow = liSecRow + 1;
    const liStartRow = liHdrRow + 1;
    const allLogItems = (Array.isArray(s.logItems) ? s.logItems : []).filter(Boolean);
    shLogs.setSectionBar(liSecRow, `3) سجل سيريالات الجذوع الكامل (${allLogItems.length} جذع — متاح: ${ctx.inStockLogItemsCount})`, 9);
    shLogs.setHeaderRow(liHdrRow, ['سيريال الجذع', 'رقم الحاوية', 'تاريخ الوصول', 'الطول (م)', 'القطر (سم)', 'الحجم (م³)', 'الحالة', 'تاريخ التشغيل', 'ملاحظات'], true);
    shLogs.freezeRow = 4;

    allLogItems.forEach((li, idx) => {
      const r = liStartRow + idx;
      const stAr = li.status === 'processed' ? 'تم التشغيل ✅' : (li.status === 'sold' ? 'مُباع' : 'متاح بالمخزن');
      shLogs.setStr(r, 1, String(li.serialNumber || li.id || ''), ST.TXT_C);
      shLogs.setStr(r, 2, li.containerNumber || '—', ST.TXT_C);
      shLogs.setStr(r, 3, String(li.arrivalDate || '').slice(0, 10), ST.TXT_C);
      shLogs.setNum(r, 4, _num(li.lengthM || 0, 2), ST.MONEY);
      shLogs.setNum(r, 5, _num(li.diameterCm || 0, 1), ST.INT);
      shLogs.setNum(r, 6, _num(li.volumeM3 || 0, 3), ST.VOL);
      shLogs.setStr(r, 7, stAr, ST.TXT_C);
      shLogs.setStr(r, 8, li.processedAt ? String(li.processedAt).slice(0, 10) : '—', ST.TXT_C);
      shLogs.setStr(r, 9, li.notes || '', ST.TXT);
    });

    // ========================================================================
    // SHEET 16: الأرباح_والخسائر (Monthly P&L Current vs Previous Month)
    // ========================================================================
    const shPnl = new SheetBuilder('الأرباح_والخسائر', [34, 18, 18, 18, 28]);
    const curYm = exportDate.slice(0, 7);
    const [cy, cmNum] = curYm.split('-').map(Number);
    const prevDate = new Date(cy, cmNum - 2, 1);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const pnlCur = (typeof computeMonthlyPnlMetrics === 'function') ? computeMonthlyPnlMetrics(curYm) : null;
    const pnlPrev = (typeof computeMonthlyPnlMetrics === 'function') ? computeMonthlyPnlMetrics(prevYm) : null;

    shPnl.setBanner(`📈 قائمة الأرباح والخسائر الشهرية واقتصاديات المتر المكعب (P&L) — ${factoryName}`, `${metaSub} | مقارنة بين الشهر الجاري (${curYm}) والشهر السابق (${prevYm})`, 5);
    shPnl.setHeaderRow(4, ['البند المحاسبي', `الشهر السابق (${prevYm})`, `الشهر الجاري (${curYm})`, 'الفرق (جاري − سابق)', 'ملاحظات'], false);
    shPnl.freezeRow = 4;

    const pnlItems = [
      { label: 'إجمالي مبيعات القشرة قبل المرتجعات', p: pnlPrev?.grossSalesRevenueEgp || 0, c: pnlCur?.grossSalesRevenueEgp || 0, note: 'إيرادات فواتير القشرة' },
      { label: 'مرتجعات وخصومات المبيعات (−)', p: pnlPrev?.salesReturnsEgp || 0, c: pnlCur?.salesReturnsEgp || 0, note: '' },
      { label: 'صافي مبيعات القشرة', fPrev: 'B5-B6', fCur: 'C5-C6', p: pnlPrev?.netSalesRevenueEgp || 0, c: pnlCur?.netSalesRevenueEgp || 0, tot: true, note: '' },
      { label: 'إيرادات مبيعات الهوالك والقصاصيص (+)', p: pnlPrev?.scrapRevenueEgp || 0, c: pnlCur?.scrapRevenueEgp || 0, note: 'قرم / بلر / حشو / شرائط' },
      { label: 'إجمالي الإيرادات التشغيلية', fPrev: 'B7+B8', fCur: 'C7+C8', p: pnlPrev?.totalRevenuesEgp || 0, c: pnlCur?.totalRevenuesEgp || 0, tot: true, note: '' },
      { label: 'تكلفة الخشب الخام للمبيعات (COGS)', p: pnlPrev?.cogsSoldRawWoodEgp || 0, c: pnlCur?.cogsSoldRawWoodEgp || 0, note: 'بمعدل تصافي 60% معياري' },
      { label: 'مجمل الربح قبل المصروفات التشغيلية', fPrev: 'B9-B10', fCur: 'C9-C10', p: pnlPrev?.grossProfitBeforeOpexEgp || 0, c: pnlCur?.grossProfitBeforeOpexEgp || 0, tot: true, note: '' },
      { label: 'المصروفات التشغيلية والعمالة والإدارة', p: pnlPrev?.operatingAndPayrollExpEgp || 0, c: pnlCur?.operatingAndPayrollExpEgp || 0, note: 'شامل التايم شيت والعهد' },
      { label: 'مصاريف بنكية / فيزا مباشرة', p: pnlPrev?.directBankVisaExpEgp || 0, c: pnlCur?.directBankVisaExpEgp || 0, note: '' },
      { label: 'إجمالي المصروفات التشغيلية', fPrev: 'B12+B13', fCur: 'C12+C13', p: pnlPrev?.totalOperatingExpensesEgp || 0, c: pnlCur?.totalOperatingExpensesEgp || 0, tot: true, note: '' },
      { label: 'صافي الربح / (الخسارة) الشهري (ج.م)', fPrev: 'B11-B14', fCur: 'C11-C14', p: pnlPrev?.netProfitEgp || 0, c: pnlCur?.netProfitEgp || 0, kpi: true, note: 'صافي النتيجة التشغيلية' },
      { label: 'إجمالي التحصيلات النقدية من العملاء', p: pnlPrev?.totalCashCollectionsEgp || 0, c: pnlCur?.totalCashCollectionsEgp || 0, note: 'تدفقات نقدية داخلة' },
      { label: 'متوسط سعر بيع المتر المكعب (ج.م/م³)', p: pnlPrev?.avgSalePricePerM3 || 0, c: pnlCur?.avgSalePricePerM3 || 0, note: '' },
      { label: 'التكلفة الكاملة للمتر المكعب المنتج (ج.م/م³)', p: pnlPrev?.fullCostPerProducedM3 || 0, c: pnlCur?.fullCostPerProducedM3 || 0, note: 'خام + تشغيل' },
      { label: 'الهامش التقديري للمتر المكعب (ج.م/م³)', fPrev: 'B17-B18', fCur: 'C17-C18', p: pnlPrev?.estMarginPerM3 || 0, c: pnlCur?.estMarginPerM3 || 0, tot: true, note: '' }
    ];

    pnlItems.forEach((it, idx) => {
      const r = 5 + idx;
      const pv = _num(it.p, 2);
      const cv = _num(it.c, 2);
      const stL = it.kpi ? ST.KPI_TXT : (it.tot ? ST.TOT_TXT : ST.TXT);
      const stN = it.kpi ? ST.KPI_MONEY : (it.tot ? ST.TOT_MONEY : ST.MONEY);
      shPnl.setStr(r, 1, it.label, stL);
      if (it.fPrev) shPnl.setFormula(r, 2, it.fPrev, pv, stN);
      else shPnl.setNum(r, 2, pv, stN);
      if (it.fCur) shPnl.setFormula(r, 3, it.fCur, cv, stN);
      else shPnl.setNum(r, 3, cv, stN);
      shPnl.setFormula(r, 4, `ROUND(C${r}-B${r},2)`, _num(cv - pv, 2), (cv - pv) >= 0 ? ST.POS_MONEY : ST.NEG_MONEY);
      shPnl.setStr(r, 5, it.note || '', ST.TXT);
    });

    // ========================================================================
    // SHEET 1: لوحة_التحكم (Interactive Executive Dashboard + Live Dropdowns + What-If!)
    // ========================================================================
    const shDash = new SheetBuilder('لوحة_التحكم', [34, 18, 22, 26, 20, 22]);
    shDash.setBanner(`🏛️ لوحة التحكم التفاعلية الشاملة — ${factoryName}`, metaSub, 6);
    shDash.freezeRow = 2;

    // Section 1: Live KPIs (Rows 3..16)
    shDash.setSectionBar(3, '📊 1) مؤشرات الأداء والأرصدة الحية للمصنع (كل الأرقام مرتبطة بمعادلات حية مع الشيتات الـ 15)', 6);
    shDash.setRowHeight(4, 24);
    ['البند المالي / التشغيلي', 'القيمة الحية (ج.م)', 'الوصف / المرجع', 'مؤشر المخازن والعملاء', 'القيمة / الكمية', 'الوحدة / المرجع'].forEach((h, i) => shDash.setStr(4, i + 1, h, ST.HDR));

    const totalCashAll = _num(totalBanksEgpOnly + totalBanksFxEgpEq + atLiveClosing + admLiveBal + abLive + whLive + pvLive + fxVaultTotalEgp, 2);

    const kpiLeft = [
      { l: '🏦 إجمالي أرصدة البنوك (مصري فقط)', f: `'البنوك_والحركات'!G${bankTotRow}`, v: totalBanksEgpOnly, n: 'مربوط بشيت البنوك_والحركات' },
      { l: '💵 أرصدة البنوك الأجنبية (معادل مصري)', f: `ROUND('البنوك_والحركات'!H${bankTotRow}-'البنوك_والحركات'!G${bankTotRow},2)`, v: totalBanksFxEgpEq, n: 'يتحدث مع محاكي سعر الصرف أدناه' },
      { l: '💰 صافي خزينة مدير الحسابات', f: `'خزينة_مدير_الحسابات'!H3`, v: atLiveClosing, n: 'التسوية الجارية المفتوحة' },
      { l: '💼 صافي عهدة المدير الإداري', f: `'عهدة_المدير_الإداري'!H3`, v: admLiveBal, n: 'التسوية الجارية المفتوحة' },
      { l: '👑 صافي عهدة الشريك م. عبد المنعم', f: `'عهد_الشركاء'!D3`, v: abLive, n: 'مربوط بشيت عهد_الشركاء' },
      { l: '👑 صافي عهدة الشريك م. وهدان', f: `'عهد_الشركاء'!H3`, v: whLive, n: 'مربوط بشيت عهد_الشركاء' },
      { l: '🛡️ صافي خزنة تأمين الطبالي المستقلة', f: `'تأمين_البالتات'!H3`, v: _num(pvOpen + sumPdepIn - sumPdepOut, 2), n: 'خزنة مستقلة عن القشرة' },
      { l: '💱 خزنة العملات الأجنبية (معادل مصري)', f: `'العملات_والتحصيلات'!H${fxTotRow}`, v: fxVaultTotalEgp, n: 'يتحدث مع محاكي سعر الصرف أدناه' },
      { l: '🚚 حافظات تحصيلات العملاء المعلّقة', f: `'العملات_والتحصيلات'!D${chTotRow}`, v: chPendingSum, n: 'في عهدة الإداري / بالطريق للخزينة' },
      { l: '💎 إجمالي السيولة النقدية والبنكية الكلية', f: `SUM(B5:B12)`, v: totalCashAll, n: 'بنوك + خزينة + عهد + طبالي + عملات', kpi: true }
    ];

    const kpiRight = [
      { l: '🪵 مخزون القشرة التامة (عدد القطع)', f: `'جدول_كميات_القشرة'!${totQtyColLet}${vqTotRow}`, v: palletsInStockSheets, u: 'قطعة (متاح بالمخزن)', isInt: true },
      { l: '📐 حجم مخزون القشرة التامة (م³)', f: `'جدول_كميات_القشرة'!${totVolColLet}${vqTotRow}`, v: palletsInStockVol, u: 'متر مكعب (م³)', isVol: true },
      { l: '💲 القيمة التقديرية لمخزون القشرة (ج.م)', f: `'جدول_الأسعار_والتقييم'!${prTotColLet}${valTotRow}`, v: grandValMatrix, u: 'يتحدث بتعديل جدول الأسعار!', kpi: true },
      { l: '🌲 رصيد الجذوع الخام المتاح (م³)', f: `'الجذوع_والحاويات'!D${rawTotRow}`, v: rawQtyTot, u: `م³ (${ctx.inStockLogItemsCount} جذع متاح)`, isVol: true },
      { l: '🌲 قيمة مخزون الجذوع الخام (ج.م)', f: `'الجذوع_والحاويات'!F${rawTotRow}`, v: rawValTot, u: 'حسب تكلفة الرسائل المعتمدة' },
      { l: '👤 إجمالي صافي مديونيات العملاء (قشرة)', f: `'حسابات_العملاء'!H${clTotRow}`, v: sumClNet, u: `${clientPartners.length} عميل مسجل`, alert: true },
      { l: '🪵 صافي عدد البالتات لدى العملاء', f: `'حسابات_العملاء'!K${clTotRow}`, v: sumClPalNet, u: 'بالتة خشبية', isInt: true },
      { l: '🧾 إجمالي فواتير مبيعات القشرة', f: `'الفواتير_والدفعات'!G${finTotRow}`, v: sumVeneerInv, u: 'جنيه مصري' },
      { l: '✅ إجمالي تحصيلات القشرة الفعلية', f: `'الفواتير_والدفعات'!H${finTotRow}`, v: sumVeneerPay, u: 'جنيه مصري' },
      { l: '📈 صافي ربح الشهر الجاري (P&L)', f: `'الأرباح_والخسائر'!C15`, v: _num(pnlCur?.netProfitEgp || 0, 2), u: `شهر ${curYm}`, kpi: true }
    ];

    for (let i = 0; i < 10; i++) {
      const r = 5 + i;
      const kl = kpiLeft[i];
      const kr = kpiRight[i];
      shDash.setStr(r, 1, kl.l, kl.kpi ? ST.KPI_TXT : ST.TXT);
      shDash.setFormula(r, 2, kl.f, kl.v, kl.kpi ? ST.KPI_MONEY : ST.MONEY);
      shDash.setStr(r, 3, kl.n, ST.TXT_C);

      shDash.setStr(r, 4, kr.l, kr.kpi ? ST.KPI_TXT : ST.TXT);
      const stR = kr.kpi ? ST.KPI_MONEY : (kr.alert ? ST.NEG_MONEY : (kr.isInt ? ST.INT : (kr.isVol ? ST.VOL : ST.MONEY)));
      shDash.setFormula(r, 5, kr.f, kr.v, stR);
      shDash.setStr(r, 6, kr.u, ST.TXT_C);
    }

    // Section 2: Interactive What-If FX Rate Simulator (Rows 17..21)
    shDash.setSectionBar(17, '🎛️ 2) محاكي أسعار الصرف التفاعلي (عدّل الخلية الصفراء ليُعاد حساب البنوك والعملات والسيولة فوراً!)', 6);
    shDash.setRowHeight(18, 22);
    ['العملة الأجنبية', 'الرمز', 'سعر الصرف التفاعلي (ج.م) ✏️', 'الأثر الفوري على النظام', 'تاريخ آخر تحديث', 'ملاحظة'].forEach((h, i) => shDash.setStr(18, i + 1, h, ST.HDR));

    // Row 19 = USD rate at C19, Row 20 = EUR rate at C20 (referenced by Banks & FX sheets!)
    shDash.setStr(19, 1, 'دولار أمريكي (USD)', ST.TXT);
    shDash.setStr(19, 2, 'USD', ST.TXT_C);
    shDash.setNum(19, 3, usdRate, ST.INPUT_MONEY);
    shDash.setStr(19, 4, 'يحدّث حساب CIB دولار + خزنة الدولار تلقائياً', ST.TXT);
    shDash.setStr(19, 5, exportDate, ST.TXT_C);
    shDash.setStr(19, 6, 'غيّر الرقم للمحاكاة', ST.TXT_C);

    shDash.setStr(20, 1, 'يورو أوروبي (EUR)', ST.TXT);
    shDash.setStr(20, 2, 'EUR', ST.TXT_C);
    shDash.setNum(20, 3, eurRate, ST.INPUT_MONEY);
    shDash.setStr(20, 4, 'يحدّث حسابات وخزنة اليورو تلقائياً', ST.TXT);
    shDash.setStr(20, 5, exportDate, ST.TXT_C);
    shDash.setStr(20, 6, 'غيّر الرقم للمحاكاة', ST.TXT_C);

    // Section 3: Interactive Client Dropdown Lookup Panel (Rows 22..29)
    const firstClient = clientPartners[0] || { code: '—', name: '—' };
    const firstCm = (clientPartners[0] && typeof computeClientMetrics === 'function')
      ? computeClientMetrics(clientPartners[0])
      : { totalInvoiced: 0, totalPaid: 0, netDebt: 0, netPalletsAtClient: 0, netPalletDepositPaid: 0, orders: [] };

    shDash.setSectionBar(22, '🔍 3) استعلام فوري تفاعلي عن أي عميل (اضغط على الخلية الزرقاء واختر اسم العميل من القائمة المنسدلة)', 6);
    shDash.setRowHeight(23, 25);
    shDash.setStr(23, 1, '👇 اختر اسم العميل من القائمة:', ST.KPI_TXT);
    shDash.setStr(23, 2, firstClient.name || '—', ST.DROPDOWN);
    shDash.setStr(23, 3, '', ST.DROPDOWN);
    shDash.merge(23, 2, 23, 3);
    shDash.setStr(23, 4, 'كود العميل', ST.TOT_TXT);
    shDash.setFormula(23, 5, `IFERROR(INDEX('حسابات_العملاء'!$A$5:$A$${clEndRow},MATCH($B$23,'حسابات_العملاء'!$B$5:$B$${clEndRow},0)),"—")`, firstClient.code || '—', ST.KPI_TXT, true);
    shDash.setStr(23, 6, 'قائمة منسدلة حية ✅', ST.TXT_C);

    // Add real Excel Data Validation Dropdown on B23 pointing to حسابات_العملاء!$B$5:$B$<clEndRow>
    if (clientPartners.length > 0) {
      shDash.addListValidation('B23', `'حسابات_العملاء'!$B$5:$B$${clEndRow}`, 'اختر عميلاً', 'اختر أي عميل من القائمة لعرض كشف حسابه ومديونيته والبالتات فوراً');
    }

    const clLookupRows = [
      { l1: 'الرصيد الافتتاحي (مدين)', c1: 'D', v1: _num(firstClient.openingDebit || 0, 2), l2: 'إجمالي فواتير القشرة', c2: 'F', v2: _num(Number(firstCm.veneerTotalDebit ?? firstCm.totalInvoiced ?? 0) - Number(firstClient.openingDebit || 0), 2) },
      { l1: 'إجمالي تحصيلات القشرة', c1: 'G', v1: _num(Number(firstCm.veneerTotalCredit ?? firstCm.totalPaid ?? 0) - Number(firstClient.openingCredit || 0), 2), l2: 'صافي مديونية القشرة الحالية (ج.م)', c2: 'H', v2: _num(firstCm.netDebt || 0, 2), kpi2: true },
      { l1: 'صافي البالتات الخشبية لديه', c1: 'K', v1: Math.round(Number(firstCm.netPalletsAtClient || 0)), isInt1: true, l2: 'صافي تأمين البالتات المدفوع (ج.م)', c2: 'L', v2: _num(firstCm.netPalletDepositPaid || 0, 2) },
      { l1: 'عدد الطلبيات المسجلة للعميل', c1: 'M', v1: Array.isArray(firstCm.orders) ? firstCm.orders.length : 0, isInt1: true, l2: 'حالة الحساب', c2: 'N', v2: Number(firstCm.netDebt || 0) > 0 ? 'مدين للمصنع' : (Number(firstCm.netDebt || 0) < 0 ? 'له رصيد دائن' : 'متوازن'), isStr2: true }
    ];

    clLookupRows.forEach((lr, idx) => {
      const r = 24 + idx;
      shDash.setStr(r, 1, lr.l1, ST.TXT);
      shDash.setFormula(r, 2, `IFERROR(INDEX('حسابات_العملاء'!$${lr.c1}$5:$${lr.c1}$${clEndRow},MATCH($B$23,'حسابات_العملاء'!$B$5:$B$${clEndRow},0)),0)`, lr.v1, lr.isInt1 ? ST.KPI_INT : ST.MONEY);
      shDash.setStr(r, 3, lr.isInt1 ? 'عدد' : 'ج.م', ST.TXT_C);
      shDash.setStr(r, 4, lr.l2, lr.kpi2 ? ST.KPI_TXT : ST.TXT);
      if (lr.isStr2) {
        shDash.setFormula(r, 5, `IFERROR(INDEX('حسابات_العملاء'!$${lr.c2}$5:$${lr.c2}$${clEndRow},MATCH($B$23,'حسابات_العملاء'!$B$5:$B$${clEndRow},0)),"—")`, lr.v2, ST.KPI_TXT, true);
      } else {
        shDash.setFormula(r, 5, `IFERROR(INDEX('حسابات_العملاء'!$${lr.c2}$5:$${lr.c2}$${clEndRow},MATCH($B$23,'حسابات_العملاء'!$B$5:$B$${clEndRow},0)),0)`, lr.v2, lr.kpi2 ? ST.KPI_MONEY : ST.MONEY);
      }
      shDash.setStr(r, 6, lr.isStr2 ? 'حالة' : 'ج.م', ST.TXT_C);
    });

    // Section 4: Interactive Veneer Thickness Stock & Valuation Dropdown Lookup (Rows 29..33)
    const firstThk = matrixRows[0] || { label: '—' };
    const firstThkEnd = 4 + matrixRows.length;
    shDash.setSectionBar(29, '🪵 4) استعلام فوري تفاعلي عن مخزون وقيمة أي تخانة قشرة (اختر التخانة من القائمة المنسدلة)', 6);
    shDash.setRowHeight(30, 25);
    shDash.setStr(30, 1, '👇 اختر التخانة والاتجاه:', ST.KPI_TXT);
    shDash.setStr(30, 2, firstThk.label, ST.DROPDOWN);
    shDash.setStr(30, 3, '', ST.DROPDOWN);
    shDash.merge(30, 2, 30, 3);
    shDash.setStr(30, 4, 'إجمالي القطع المتاحة', ST.TOT_TXT);
    const ftAgg = thkVolAgg.get(firstThk.label) || { sheets: 0, vol: 0, val: 0 };
    shDash.setFormula(30, 5, `IFERROR(INDEX('جدول_كميات_القشرة'!$${totQtyColLet}$5:$${totQtyColLet}$${firstThkEnd},MATCH($B$30,'جدول_كميات_القشرة'!$A$5:$A$${firstThkEnd},0)),0)`, ftAgg.sheets, ST.KPI_INT);
    shDash.setStr(30, 6, 'قطعة متاحة', ST.TXT_C);

    if (matrixRows.length > 0) {
      shDash.addListValidation('B30', `'جدول_كميات_القشرة'!$A$5:$A$${firstThkEnd}`, 'اختر التخانة', 'اختر أي تخانة لعرض الرصيد المتاح والحجم والقيمة المالية فوراً');
    }

    shDash.setStr(31, 1, 'إجمالي الحجم المتاح (م³)', ST.TXT);
    shDash.setFormula(31, 2, `IFERROR(INDEX('جدول_كميات_القشرة'!$${totVolColLet}$5:$${totVolColLet}$${firstThkEnd},MATCH($B$30,'جدول_كميات_القشرة'!$A$5:$A$${firstThkEnd},0)),0)`, _num(ftAgg.vol, 4), ST.VOL);
    shDash.setStr(31, 3, 'متر مكعب', ST.TXT_C);
    shDash.setStr(31, 4, 'القيمة المالية التقديرية للتخانة (ج.م)', ST.KPI_TXT);
    shDash.setFormula(31, 5, `IFERROR(INDEX('جدول_الأسعار_والتقييم'!$${prTotColLet}$${valStartRow}:$${prTotColLet}$${customValRow},MATCH($B$30,'جدول_الأسعار_والتقييم'!$A$${valStartRow}:$A$${customValRow},0)),0)`, _num(ftAgg.val, 2), ST.KPI_MONEY);
    shDash.setStr(31, 6, 'مربوط بجدول الأسعار', ST.TXT_C);

    // Breakdown across first 6 grades for selected thickness
    shDash.setRowHeight(32, 22);
    gradeCodes.slice(0, 6).forEach((gc, gi) => {
      shDash.setStr(32, gi + 1, `رصيد جودة (${gc})`, ST.HDR);
      const qColLet = _colLetter(4 + gi);
      const cachedG = stockAgg.get(`${firstThk.label}||${gc}`)?.sheets || 0;
      shDash.setFormula(33, gi + 1, `IFERROR(INDEX('جدول_كميات_القشرة'!$${qColLet}$5:$${qColLet}$${firstThkEnd},MATCH($B$30,'جدول_كميات_القشرة'!$A$5:$A$${firstThkEnd},0)),0)`, cachedG, ST.KPI_INT);
    });

    // Assemble all 16 sheets in logical order!
    const allSheets = [
      shDash,         // 1) لوحة_التحكم
      shVeneerQty,    // 2) جدول_كميات_القشرة
      shPricing,      // 3) جدول_الأسعار_والتقييم
      shPallets,      // 4) سجل_البالتات
      shClients,      // 5) حسابات_العملاء
      shOrders,       // 6) الطلبيات_والسيارات
      shFins,         // 7) الفواتير_والدفعات
      shPalletVault,  // 8) تأمين_البالتات
      shBanks,        // 9) البنوك_والحركات
      shAcctTr,       // 10) خزينة_مدير_الحسابات
      shAdm,          // 11) عهدة_المدير_الإداري
      shPartners,     // 12) عهد_الشركاء
      shFx,           // 13) العملات_والتحصيلات
      shTs,           // 14) التايم_شيت_والعمالة
      shLogs,         // 15) الجذوع_والحاويات
      shPnl           // 16) الأرباح_والخسائر
    ];

    return {
      bytes: _compileWorkbookToBytes(allSheets),
      fileName: `Al_Asimah_Interactive_System_${exportDate}.xlsx`,
      sheetsCount: allSheets.length
    };
  }

  // --------------------------------------------------------------------------
  // 4) PUBLIC EXPORT FUNCTION (CALLED FROM TOOLS / SETTINGS / BACKUP MODAL)
  // --------------------------------------------------------------------------
  function canUserExportInteractiveExcel(user) {
    const u = user || (typeof currentUser !== 'undefined' ? currentUser : null);
    if (!u) return false;
    if (typeof isFullAdmin === 'function' && isFullAdmin(u)) return true;
    if (typeof isAccountsManagerRole === 'function' && isAccountsManagerRole(u)) return true;
    return !['admin_manager', 'warehouse_keeper', 'operations_manager'].includes(u.roleKey);
  }

  function exportInteractiveFactoryExcelWorkbook() {
    if (!canUserExportInteractiveExcel()) {
      alert('⛔ تصدير شيت الإكسيل التفاعلي الشامل متاح للشركاء (م. عبد المنعم وم. وهدان) ومدير الحسابات والمحاسب فقط.');
      return;
    }
    try {
      if (typeof showToast === 'function') {
        showToast('⏳ جاري توليد شيت الإكسيل التفاعلي الشامل (16 شيت حي بالمعادلات)...', 'info');
      }
      const result = _buildInteractiveWorkbookBytesFromState();
      const blob = new Blob([result.bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.fileName;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { a.remove(); URL.revokeObjectURL(url); } catch (_) {}
      }, 2000);

      if (typeof showToast === 'function') {
        showToast(`✅ تم تنزيل شيت الإكسيل التفاعلي الشامل (${result.sheetsCount} شيت حي بالمعادلات والقوائم المنسدلة): ${result.fileName}`, 'success');
      }
    } catch (err) {
      console.error('Interactive Excel Export Error:', err);
      alert('❌ حدث خطأ أثناء توليد ملف الإكسيل: ' + (err?.message || err));
    }
  }

  // Expose globals for browser app AND Node verification test
  if (typeof window !== 'undefined') {
    window.canUserExportInteractiveExcel = canUserExportInteractiveExcel;
    window.exportInteractiveFactoryExcelWorkbook = exportInteractiveFactoryExcelWorkbook;
    window._buildInteractiveWorkbookBytesFromState = _buildInteractiveWorkbookBytesFromState;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { _buildInteractiveWorkbookBytesFromState };
  }
})();
