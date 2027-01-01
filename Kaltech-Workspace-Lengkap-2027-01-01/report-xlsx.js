'use strict';

/**
 * Penulis file .xlsx minimal (tanpa dependency) dengan dukungan grafik native Excel:
 * bar/column, line, pie, doughnut. Dipakai laporan bulanan (report-laporan.js).
 */

const zlib = require('node:zlib');

/* ------------------------------------------------------------------ zip */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(entries, date = new Date()) {
  const dosTime = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((Math.floor(date.getSeconds() / 2)) & 31);
  const dosDate = (((date.getFullYear() - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31);
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 6 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, name, comp);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += 30 + name.length + comp.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, end]);
}

/* ------------------------------------------------------------------ xml utils */

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const xesc = (v) => String(v == null ? '' : v)
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function colName(n) {
  let s = '';
  n += 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/* ------------------------------------------------------------------ styles */

const STYLE_ORDER = [
  'default', 'title', 'subtitle', 'section', 'sectionGold', 'header', 'headerL',
  'text', 'textBold', 'money', 'moneyBold', 'int', 'intBold', 'pct', 'pctBold',
  'center', 'totalText', 'totalMoney', 'totalInt', 'totalPct', 'kpiLabel', 'kpiVal', 'kpiMoney', 'plain',
];
const STYLE_ID = Object.fromEntries(STYLE_ORDER.map((n, i) => [n, i]));

function stylesXml() {
  const fonts = [
    '<font><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/><family val="2"/></font>',
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
    '<font><b/><sz val="16"/><color rgb="FF0B2545"/><name val="Calibri"/><family val="2"/></font>',
    '<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>',
    '<font><sz val="10"/><color rgb="FF1F2937"/><name val="Calibri"/><family val="2"/></font>',
    '<font><b/><sz val="10"/><color rgb="FF1F2937"/><name val="Calibri"/><family val="2"/></font>',
    '<font><b/><sz val="11"/><color rgb="FF0B2545"/><name val="Calibri"/><family val="2"/></font>',
  ];
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF0B2545"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFC9A227"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEAF0F8"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill>',
  ];
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border><left style="thin"><color rgb="FFD0D7E2"/></left><right style="thin"><color rgb="FFD0D7E2"/></right><top style="thin"><color rgb="FFD0D7E2"/></top><bottom style="thin"><color rgb="FFD0D7E2"/></bottom><diagonal/></border>',
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FFC9A227"/></bottom><diagonal/></border>',
  ];
  // [font, fill, border, numFmt, align, boldTotal?]
  const defs = {
    default: [0, 0, 0, 0, ''],
    title: [2, 0, 0, 0, 'left'],
    subtitle: [3, 0, 0, 0, 'left'],
    section: [1, 2, 0, 0, 'left'],
    sectionGold: [1, 3, 0, 0, 'left'],
    header: [1, 2, 1, 0, 'center'],
    headerL: [1, 2, 1, 0, 'left'],
    text: [4, 0, 1, 0, 'left'],
    textBold: [5, 0, 1, 0, 'left'],
    money: [4, 0, 1, 164, 'right'],
    moneyBold: [5, 0, 1, 164, 'right'],
    int: [4, 0, 1, 166, 'right'],
    intBold: [5, 0, 1, 166, 'right'],
    pct: [4, 0, 1, 165, 'right'],
    pctBold: [5, 0, 1, 165, 'right'],
    center: [4, 0, 1, 0, 'center'],
    totalText: [5, 4, 1, 0, 'left'],
    totalMoney: [5, 4, 1, 164, 'right'],
    totalInt: [5, 4, 1, 166, 'right'],
    totalPct: [5, 4, 1, 165, 'right'],
    kpiLabel: [5, 5, 1, 0, 'left'],
    kpiVal: [6, 5, 1, 0, 'right'],
    kpiMoney: [6, 5, 1, 164, 'right'],
    plain: [0, 0, 0, 0, 'left'],
  };
  const xfs = STYLE_ORDER.map((name) => {
    const [f, fl, b, nf, al] = defs[name];
    const attrs = [`numFmtId="${nf}"`, `fontId="${f}"`, `fillId="${fl}"`, `borderId="${b}"`, 'xfId="0"'];
    if (nf) attrs.push('applyNumberFormat="1"');
    if (f) attrs.push('applyFont="1"');
    if (fl) attrs.push('applyFill="1"');
    if (b) attrs.push('applyBorder="1"');
    let inner = '';
    if (al === 'left') { attrs.push('applyAlignment="1"'); inner = '<alignment horizontal="left" vertical="center"/>'; }
    else if (al === 'center') { attrs.push('applyAlignment="1"'); inner = '<alignment horizontal="center" vertical="center"/>'; }
    else if (al === 'right') { attrs.push('applyAlignment="1"'); inner = '<alignment horizontal="right" vertical="center"/>'; }
    return `<xf ${attrs.join(' ')}${inner ? `>${inner}</xf>` : '/>'}`;
  });
  return XML_HEAD + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + '<numFmts count="3">'
    + '<numFmt numFmtId="164" formatCode="&quot;Rp&quot; #,##0"/>'
    + '<numFmt numFmtId="165" formatCode="0.0%"/>'
    + '<numFmt numFmtId="166" formatCode="#,##0"/>'
    + '</numFmts>'
    + `<fonts count="${fonts.length}">${fonts.join('')}</fonts>`
    + `<fills count="${fills.length}">${fills.join('')}</fills>`
    + `<borders count="${borders.length}">${borders.join('')}</borders>`
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    + '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>'
    + '</styleSheet>';
}

/* ------------------------------------------------------------------ charts */

const CHART_NS = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function chartTitleXml(title) {
  if (!title) return '<c:autoTitleDeleted val="1"/>';
  return '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1300" b="1"><a:solidFill><a:srgbClr val="0B2545"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:r><a:rPr lang="id-ID" sz="1300" b="1"><a:solidFill><a:srgbClr val="0B2545"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>' + xesc(title) + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>';
}

function strCache(list) {
  return `<c:strCache><c:ptCount val="${list.length}"/>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${xesc(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
}

function numCache(values, fmt) {
  return `<c:numCache><c:formatCode>${xesc(fmt || 'General')}</c:formatCode><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${Number.isFinite(Number(v)) ? Number(v) : 0}</c:v></c:pt>`).join('')}</c:numCache>`;
}

function serName(name) {
  return `<c:tx><c:v>${xesc(name || '')}</c:v></c:tx>`;
}

function barChartXml(spec) {
  const hasLegend = spec.legend !== false && spec.series.length > 1;
  const horizontal = spec.type === 'barH';
  const ax1 = 111100000 + spec._idx * 20 + 1;
  const ax2 = 111100000 + spec._idx * 20 + 2;
  const serXml = spec.series.map((s, si) => {
    const pts = (s.colors || []).map((c, i) => `<c:dPt><c:idx val="${i}"/><c:spPr><a:solidFill><a:srgbClr val="${String(c || '#1F3864').replace('#', '')}"/></a:solidFill></c:spPr></c:dPt>`).join('');
    return `<c:ser><c:idx val="${si}"/><c:order val="${si}"/>${serName(s.name)}`
      + `<c:spPr><a:solidFill><a:srgbClr val="${(s.color || '#1F3864').replace('#', '')}"/></a:solidFill></c:spPr>`
      + `${pts}<c:cat><c:strRef><c:f>${xesc(spec.catsRef)}</c:f>${strCache(spec.cats)}</c:strRef></c:cat>`
      + `<c:val><c:numRef><c:f>${xesc(s.ref)}</c:f>${numCache(s.values, spec.numFormat)}</c:numRef></c:val></c:ser>`;
  }).join('');
  const catAx = `<c:catAx><c:axId val="${ax1}"/><c:scaling><c:orientation val="${horizontal ? 'minMax' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr><c:crossAx val="${ax2}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx = `<c:valAx><c:axId val="${ax2}"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${xesc(spec.numFormat || '#,##0')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr><c:crossAx val="${ax1}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  return XML_HEAD + `<c:chartSpace ${CHART_NS}><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${chartTitleXml(spec.title)}`
    + `<c:plotArea><c:layout/><c:barChart><c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${serXml}<c:gapWidth val="${spec.gapWidth || 90}"/>${spec.series.length > 1 ? '<c:overlap val="-10"/>' : ''}<c:axId val="${ax1}"/><c:axId val="${ax2}"/></c:barChart>${catAx}${valAx}</c:plotArea>`
    + `${hasLegend ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr></c:legend>' : ''}`
    + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="DCE3EC"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';
}

function lineChartXml(spec) {
  const hasLegend = spec.legend === true && spec.series.length > 0;
  const ax1 = 111100000 + spec._idx * 20 + 1;
  const ax2 = 111100000 + spec._idx * 20 + 2;
  const serXml = spec.series.map((s, si) => {
    const color = (s.color || '#1F3864').replace('#', '');
    return `<c:ser><c:idx val="${si}"/><c:order val="${si}"/>${serName(s.name)}`
      + `<c:spPr><a:ln w="${s.width || 32000}" cap="rnd"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:round/></a:ln></c:spPr>`
      + `<c:marker><c:symbol val="${s.marker === false ? 'none' : 'circle'}"/><c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln w="15875"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker>`
      + `<c:cat><c:strRef><c:f>${xesc(spec.catsRef)}</c:f>${strCache(spec.cats)}</c:strRef></c:cat>`
      + `<c:val><c:numRef><c:f>${xesc(s.ref)}</c:f>${numCache(s.values, spec.numFormat)}</c:numRef></c:val><c:smooth val="0"/></c:ser>`;
  }).join('');
  const catAx = `<c:catAx><c:axId val="${ax1}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr><c:crossAx val="${ax2}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx = `<c:valAx><c:axId val="${ax2}"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${xesc(spec.numFormat || '#,##0')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr><c:crossAx val="${ax1}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  return XML_HEAD + `<c:chartSpace ${CHART_NS}><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${chartTitleXml(spec.title)}`
    + `<c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${serXml}<c:marker val="1"/><c:axId val="${ax1}"/><c:axId val="${ax2}"/></c:lineChart>${catAx}${valAx}</c:plotArea>`
    + `${hasLegend ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr></c:legend>' : ''}`
    + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="DCE3EC"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';
}

function pieChartXml(spec) {
  const donut = spec.type === 'doughnut';
  const s = spec.series[0];
  const pts = (spec.cats || []).map((_, i) => `<c:dPt><c:idx val="${i}"/><c:spPr><a:solidFill><a:srgbClr val="${((spec.colors || [])[i] || '#1F3864').replace('#', '')}"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join('');
  // Excel menolak c:dLblPos pada doughnut (chart gagal dibuka) — pakai label persen bawaan.
  const txPr = '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000" b="1"><a:solidFill><a:srgbClr val="0B2545"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr>';
  const showFlags = '<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/>';
  const dLbls = donut
    ? `<c:dLbls><c:numFmt formatCode="0.0%" sourceLinked="0"/>${txPr}${showFlags}</c:dLbls>`
    : `<c:dLbls><c:numFmt formatCode="0.0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr}<c:dLblPos val="outEnd"/>${showFlags}</c:dLbls>`;
  const ser = `<c:ser><c:idx val="0"/><c:order val="0"/>${serName(s.name)}${pts}${dLbls}`
    + `<c:cat><c:strRef><c:f>${xesc(spec.catsRef)}</c:f>${strCache(spec.cats)}</c:strRef></c:cat>`
    + `<c:val><c:numRef><c:f>${xesc(s.ref)}</c:f>${numCache(s.values, spec.numFormat)}</c:numRef></c:val></c:ser>`;
  const chartTag = donut
    ? `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`
    : `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`;
  return XML_HEAD + `<c:chartSpace ${CHART_NS}><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${chartTitleXml(spec.title)}`
    + `<c:plotArea><c:layout/>${chartTag}</c:plotArea>`
    + '<c:legend><c:legendPos val="r"/><c:overlay val="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr></c:legend>'
    + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="DCE3EC"/></a:solidFill></a:ln></c:spPr></c:chartSpace>';
}

function chartXml(spec) {
  if (spec.type === 'pie' || spec.type === 'doughnut') return pieChartXml(spec);
  if (spec.type === 'line') return lineChartXml(spec);
  return barChartXml(spec);
}

/* ------------------------------------------------------------------ workbook */

class SheetBuilder {
  constructor(name, wb) {
    this.name = name;
    this.wb = wb;
    this.rows = [];
    this.widths = [];
    this.merges = [];
    this.charts = [];
    this.freezeRows = 0;
    this.rowCount = 0;
  }

  colWidths(list) { this.widths = list; return this; }

  setFreeze(rows) { this.freezeRows = rows; return this; }

  // cells: array of null | string | number | {v, s, f?}; opts: { h }
  addRow(cells, opts = {}) {
    this.rowCount += 1;
    this.rows.push({ cells: cells || [], h: opts.h || null });
    return this.rowCount; // 1-based row number
  }

  merge(ref) { this.merges.push(ref); return this; }

  // baris judul + subjudul rapi
  title(text, sub, span = 8) {
    this.addRow([{ v: text, s: 'title' }, ...Array(span - 1).fill({ s: 'title' })], { h: 28 });
    this.merge(`A${this.rowCount}:${colName(span - 1)}${this.rowCount}`);
    if (sub) {
      this.addRow([{ v: sub, s: 'subtitle' }, ...Array(span - 1).fill({ s: 'subtitle' })], { h: 18 });
      this.merge(`A${this.rowCount}:${colName(span - 1)}${this.rowCount}`);
    }
    return this;
  }

  section(text, span = 8) {
    this.addRow([{ v: text, s: 'section' }, ...Array(span - 1).fill({ s: 'section' })], { h: 22 });
    this.merge(`A${this.rowCount}:${colName(span - 1)}${this.rowCount}`);
    return this.rowCount;
  }

  blank(h) { return this.addRow([], h ? { h } : {}); }

  // header tabel: array of {v, s?} atau string (default 'header'); spanLeft untuk header kiri
  headerRow(cells) {
    return this.addRow(cells.map((c) => (typeof c === 'object' && c !== null ? c : { v: c, s: 'header' })));
  }

  // chart: spec {type,title,cats,catsRef,series,from,to,colors,numFormat,...}
  chart(spec) {
    const id = this.wb.chartSeq++;
    spec._idx = id;
    this.charts.push(spec);
    return this;
  }

  xml() {
    const rowsXml = [];
    let maxCols = 1;
    this.rows.forEach((r, ri) => {
      const rn = ri + 1;
      let cellsXml = '';
      r.cells.forEach((cell, ci) => {
        if (cell === null || cell === undefined) return;
        const obj = (typeof cell === 'object' && !Array.isArray(cell)) ? cell : { v: cell };
        let v = obj.v;
        const sName = typeof v === 'string' && obj.s === undefined ? 'plain' : (obj.s || 'default');
        const sid = STYLE_ID[sName] || 0;
        const ref = `${colName(ci)}${rn}`;
        if (v === null || v === undefined || v === '') {
          if (sid) cellsXml += `<c r="${ref}" s="${sid}"/>`;
          return;
        }
        if (typeof v === 'number') {
          if (!Number.isFinite(v)) return;
          const num = Math.round(v * 100) / 100;
          cellsXml += `<c r="${ref}"${sid ? ` s="${sid}"` : ''}><v>${num}</v></c>`;
        } else {
          cellsXml += `<c r="${ref}" t="inlineStr"${sid ? ` s="${sid}"` : ''}><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
        }
      });
      maxCols = Math.max(maxCols, r.cells.length);
      rowsXml.push(`<row r="${rn}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}>${cellsXml}</row>`);
    });
    const dim = `A1:${colName(Math.max(0, maxCols - 1))}${Math.max(1, this.rows.length)}`;
    const cols = this.widths.length
      ? `<cols>${this.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
      : '';
    const freeze = this.freezeRows > 0
      ? `<pane ySplit="${this.freezeRows}" topLeftCell="A${this.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${this.freezeRows + 1}" sqref="A${this.freezeRows + 1}"/>`
      : '<selection activeCell="A1" sqref="A1"/>';
    const merges = this.merges.length
      ? `<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
      : '';
    const drawing = this.charts.length ? '<drawing r:id="rId1"/>' : '';
    return XML_HEAD
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<dimension ref="${dim}"/>`
      + `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${freeze}</sheetView></sheetViews>`
      + '<sheetFormatPr defaultRowHeight="18"/>'
      + cols
      + `<sheetData>${rowsXml.join('')}</sheetData>`
      + merges
      + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
      + drawing
      + '</worksheet>';
  }
}

function drawingXml(sheet) {
  const anchors = sheet.charts.map((c, i) => {
    const f = c.from || { col: 0, row: 0 };
    const t = c.to || { col: f.col + 8, row: f.row + 16 };
    return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${f.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${f.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${t.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${t.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`
      + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Grafik ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>`
      + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">'
      + `<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${i + 1}"/>`
      + '</a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
  }).join('');
  return XML_HEAD + `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchors}</xdr:wsDr>`;
}

const THEME_XML = XML_HEAD + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F497D"/></a:dk2><a:lt2><a:srgbClr val="EEECE1"/></a:lt2><a:accent1><a:srgbClr val="4F81BD"/></a:accent1><a:accent2><a:srgbClr val="C0504D"/></a:accent2><a:accent3><a:srgbClr val="9BBB59"/></a:accent3><a:accent4><a:srgbClr val="8064A2"/></a:accent4><a:accent5><a:srgbClr val="4BACC6"/></a:accent5><a:accent6><a:srgbClr val="F79646"/></a:accent6><a:hlink><a:srgbClr val="0000FF"/></a:hlink><a:folHlink><a:srgbClr val="800080"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Cambria"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="50000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="50000"/></a:schemeClr></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln><a:ln w="25400" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln><a:ln w="38100" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="90000"/></a:schemeClr></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';

class Workbook {
  constructor({ title = 'Laporan', creator = 'Kaltech Workspace' } = {}) {
    this.title = title;
    this.creator = creator;
    this.sheets = [];
    this.chartSeq = 0;
  }

  addSheet(name) {
    const s = new SheetBuilder(name, this);
    this.sheets.push(s);
    return s;
  }

  build(date = new Date()) {
    const entries = [];
    const n = this.sheets.length;
    const wbSheets = [];
    const wbRels = [];
    const ct = [];
    this.sheets.forEach((s, i) => {
      const k = i + 1;
      wbSheets.push(`<sheet name="${xesc(s.name)}" sheetId="${k}" r:id="rId${k}"/>`);
      wbRels.push(`<Relationship Id="rId${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k}.xml"/>`);
      entries.push({ name: `xl/worksheets/sheet${k}.xml`, data: s.xml() });
      ct.push(`<Override PartName="/xl/worksheets/sheet${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    });
    let drawSeq = 0;
    this.sheets.forEach((s, i) => {
      if (!s.charts.length) return;
      drawSeq += 1;
      const k = i + 1;
      entries.push({ name: `xl/worksheets/_rels/sheet${k}.xml.rels`, data: XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawSeq}.xml"/></Relationships>` });
      entries.push({ name: `xl/drawings/drawing${drawSeq}.xml`, data: drawingXml(s) });
      ct.push(`<Override PartName="/xl/drawings/drawing${drawSeq}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      const rels = s.charts.map((c, ci) => `<Relationship Id="rId${ci + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${c._idx}.xml"/>`).join('');
      entries.push({ name: `xl/drawings/_rels/drawing${drawSeq}.xml.rels`, data: XML_HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>` });
      s.charts.forEach((c) => {
        entries.push({ name: `xl/charts/chart${c._idx}.xml`, data: chartXml(c) });
        ct.push(`<Override PartName="/xl/charts/chart${c._idx}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
      });
    });
    const stylesRid = `rId${n + 1}`;
    const themeRid = `rId${n + 2}`;
    const relType = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    wbRels.push(`<Relationship Id="${stylesRid}" Type="${relType}/styles" Target="styles.xml"/>`);
    wbRels.push(`<Relationship Id="${themeRid}" Type="${relType}/theme" Target="theme/theme1.xml"/>`);
    const contentTypes = XML_HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
      + ct.join('')
      + '</Types>';
    const rootRels = XML_HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
      + '</Relationships>';
    const iso = date.toISOString().replace(/\.\d+Z$/, 'Z');
    const core = XML_HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
      + `<dc:title>${xesc(this.title)}</dc:title><dc:creator>${xesc(this.creator)}</dc:creator><cp:lastModifiedBy>${xesc(this.creator)}</cp:lastModifiedBy>`
      + `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;
    const app = XML_HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Kaltech Workspace</Application><Company>PT Kalimantan Teknik Prima</Company><AppVersion>1.0</AppVersion></Properties>';
    const workbookXml = XML_HEAD + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<fileVersion appName="xl" lastEdited="7" lowestEdited="7" rupBuild="10000"/>'
      + '<workbookPr defaultThemeVersion="166925"/>'
      + `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000" activeTab="${Math.max(0, this.sheets.findIndex((s) => s.name === 'Ringkasan'))}"/></bookViews>`
      + `<sheets>${wbSheets.join('')}</sheets>`
      + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    entries.push(
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'docProps/core.xml', data: core },
      { name: 'docProps/app.xml', data: app },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: XML_HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels.join('')}</Relationships>` },
      { name: 'xl/styles.xml', data: stylesXml() },
      { name: 'xl/theme/theme1.xml', data: THEME_XML },
    );
    return zip(entries, date);
  }
}

module.exports = { Workbook, colName };
