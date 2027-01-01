'use strict';

/**
 * Workbook Excel laporan bulanan: lembar Ringkasan, penjualan, segmen, pipeline,
 * invoice, aktivitas, delivery, top PO, plus lembar Data Grafik sebagai sumber
 * seluruh grafik native Excel.
 */

const { Workbook, colName } = require('./report-xlsx');

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const C = {
  navy: '#0B2545', blue: '#1F4E9C', steel: '#2E5DA3', gold: '#C9A227', green: '#2E7D32',
  red: '#B91C1C', teal: '#0F766E', purple: '#6D28D9', orange: '#D97706', slate: '#64748B', lightblue: '#4B9BFF',
};
const PALETTE = [C.navy, C.gold, C.steel, C.green, C.purple, C.orange, C.teal, C.red, C.slate, C.lightblue];

const n = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const frac = (pct) => (pct == null || !Number.isFinite(Number(pct)) ? null : Math.round(Number(pct) * 10) / 1000);
const rp = (v) => `Rp ${Math.round(Number(v) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const pctT = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? '-' : `${String(Math.round(Number(v) * 10 ** d) / 10 ** d).replace('.', ',')}%`);

function buildReportWorkbook(report) {
  const wb = new Workbook({
    title: `LAPORAN BULANAN KALTECH - ${report.label}`,
    creator: 'KALTECH Workspace',
  });
  const k = report.kpi;
  const F = {}; // baris data di lembar Data Grafik (1-based)

  /* ================================================================ Data Grafik */
  const dg = wb.addSheet('Data Grafik');
  dg.colWidths([22, 18, 18, 18, 18, 18]);
  dg.title('DATA GRAFIK', 'Sumber data seluruh grafik laporan', 6);

  // T1: tren bulanan
  dg.blank(1);
  dg.section('Tren Bulanan', 6);
  F.trend = table(dg, ['Bulan', 'Realisasi PO', 'Target Bulanan', 'Nilai Penawaran', 'Nilai Invoice', 'Jumlah Aktivitas'],
    report.trend.map((t) => [{ v: t.label, s: 'text' }, n(t.poValue), n(t.target), n(t.quoteValue), n(t.invoiceValue), n(t.activityCount)]));

  // T2: sales
  const salesTop = report.sales.slice(0, 10);
  F.sales = table(dg, ['Sales', 'Nilai PO', 'Target Bulanan', 'Jumlah PO'],
    salesTop.map((s) => [{ v: s.name, s: 'text' }, n(s.poValue), n(s.monthlyTarget), n(s.poCount)]));

  // T3: segmen (hanya yang ada nilai PO atau penawaran)
  const segs = report.segments.filter((s) => s.poValue > 0 || s.quoteValue > 0).slice(0, 8);
  F.segments = table(dg, ['Segmen Produk', 'Nilai PO', 'Nilai Penawaran'],
    segs.map((s) => [{ v: s.name, s: 'text' }, n(s.poValue), n(s.quoteValue)]));

  // T4: status penawaran
  const stat = report.quoteStatuses.filter((s) => s.count > 0);
  F.quotes = table(dg, ['Status Penawaran', 'Jumlah', 'Nilai'],
    stat.map((s) => [{ v: s.status, s: 'text' }, n(s.count), n(s.value)]));

  // T5: funnel opportunity (tahap terbuka)
  const fun = report.funnel.filter((f) => f.count > 0);
  F.funnel = table(dg, ['Tahap Opportunity', 'Jumlah', 'Nilai', 'Weighted'],
    fun.map((f) => [{ v: f.stage, s: 'text' }, n(f.count), n(f.value), n(f.weighted)]));

  // T6: aging piutang
  F.aging = table(dg, ['Kelompok Umur Piutang', 'Jumlah Invoice', 'Nilai'],
    report.invoices.receivable.aging.map((a) => [{ v: a.label, s: 'text' }, n(a.count), n(a.value)]));

  // T7: invoice bulan ini (lunas vs belum)
  F.invMonth = table(dg, ['Status', 'Nilai'],
    [{ v: 'Terbayar', s: 'text' }, n(report.invoices.month.paid)],
    [{ v: 'Outstanding', s: 'text' }, n(report.invoices.month.outstanding)]);

  // T8: aktivitas per jenis
  F.actTypes = table(dg, ['Jenis Aktivitas', 'Jumlah'],
    report.activities.byType.map((a) => [{ v: a.type, s: 'text' }, n(a.count)]));

  // T9: delivery per tahap
  F.delStage = table(dg, ['Tahapan Delivery', 'Jumlah Proyek', 'Nilai'],
    report.deliveries.byStage.map((d) => [{ v: d.stage, s: 'text' }, n(d.count), n(d.value)]));

  const ref = (col, tbl) => `'Data Grafik'!$${col}$${tbl.first}:$${col}$${tbl.last}`;

  /* ================================================================ Ringkasan */
  const s = wb.addSheet('Ringkasan');
  s.colWidths([36, 20, 20, 16, 46, 14, 14, 14]);
  s.title('LAPORAN BULANAN', `${report.company}  ·  Periode ${report.label}  ·  Disusun ${fmtDate(report.generatedAt)} oleh ${report.generatedBy}`, 5);
  s.blank(1);
  s.section('KPI BULANAN', 5);
  s.headerRow([{ v: 'Indikator', s: 'headerL' }, { v: 'Nilai', s: 'header' }, { v: 'Target', s: 'header' }, { v: 'Capaian', s: 'header' }, { v: 'Catatan', s: 'headerL' }]);
  const kpiRow = (label, val, st, target, tst, cap, cst, note) =>
    s.addRow([{ v: label, s: 'text' }, st ? { v: val, s: st } : null, tst ? { v: target, s: tst } : null, cst ? { v: cap, s: cst } : null, note ? { v: note, s: 'text' } : null]);
  kpiRow('Realisasi PO (PO valid)', k.poValue || 0, 'money', k.targetMonthly || null, 'money', frac(k.achievement), 'pct', k.targetMonthly ? `${k.poCount} PO pada ${report.label}` : `${k.poCount} PO pada ${report.label}`);
  kpiRow('Jumlah PO', k.poCount, 'int', null, null, null, null, null);
  kpiRow(`Pertumbuhan vs ${report.prevLabel || 'bulan lalu'}`, frac(k.momPct), 'pct', null, null, null, null, k.poPrevValue ? `Realisasi bulan lalu ${rp(k.poPrevValue)}` : 'Belum ada pembanding');
  kpiRow('Gross Margin (PO ber-HPP)', frac(k.grossMargin), 'pct', null, null, null, null, k.grossProfit != null ? `Laba kotor ${rp(k.grossProfit)} dari ${k.costedCount} PO` : 'HPP belum diisi pada PO');
  kpiRow('Realisasi YTD (Jan–' + report.label + ')', k.poYtdValue || 0, 'money', k.ytdTarget || null, 'money', frac(k.ytdAchievement), 'pct', `${k.poYtdCount} PO kumulatif`);
  kpiRow('Nilai Penawaran', k.quoteValue || 0, 'money', null, null, null, null, `${k.quoteCount} penawaran · rata-rata ${rp(k.avgQuote)}`);
  kpiRow('Win Rate Penawaran', frac(k.winRate), 'pct', null, null, null, null, k.winRate == null ? 'Belum ada penawaran diputuskan' : `${k.quoteWonCount} menang (${rp(k.quoteWonValue)}) · ${k.quoteLostCount} lost`);
  kpiRow('Piutang Beredar s.d. akhir periode', k.receivableTotal || 0, 'money', null, null, null, null, k.overdueCount ? `${k.overdueCount} invoice jatuh tempo senilai ${rp(k.overdueValue)}` : 'Tidak ada invoice jatuh tempo');
  kpiRow('Invoice Diterbitkan', k.invoiceValue || 0, 'money', null, null, frac(k.collectionPct), 'pct', `${k.invoiceCount} invoice · terbayar ${rp(k.invoicePaid)}`);
  kpiRow('Aktivitas Harian', k.activityCount, 'int', null, null, null, null, `${k.visitCount} kunjungan customer · ${k.newCustomerCount} customer baru`);
  kpiRow('Delivery & Project', k.deliveryCount, 'int', null, null, null, null, `${k.deliveryActive} aktif · ${k.deliveryCompleted} selesai · ${k.deliveryOverdue} terlambat`);
  s.blank(1);

  s.section('SOROTAN BULAN INI', 5);
  s.headerRow([{ v: 'Aspek', s: 'headerL' }, { v: 'Sorotan', s: 'headerL' }, { v: 'Keterangan', s: 'headerL' }]);
  if (report.highlights.length) {
    for (const h of report.highlights) s.addRow([{ v: h.title, s: 'text' }, { v: h.value, s: 'textBold' }, { v: h.note, s: 'text' }]);
  } else {
    s.addRow([{ v: 'Belum ada data pada periode ini.', s: 'text' }]);
  }
  s.blank(2);

  const chRow = s.rowCount + 1; // 0-based anchor row = rowCount (tepat di bawah baris terakhir)
  s.chart({
    type: 'bar', title: 'Realisasi PO vs Target Bulanan',
    cats: report.trend.map((t) => t.label), catsRef: ref('A', F.trend),
    series: [
      { name: 'Realisasi PO', ref: ref('B', F.trend), values: report.trend.map((t) => t.poValue), color: C.navy },
      { name: 'Target Bulanan', ref: ref('C', F.trend), values: report.trend.map((t) => t.target), color: C.gold },
    ],
    numFormat: '#,##0', from: { col: 0, row: chRow }, to: { col: 4, row: chRow + 17 }, gapWidth: 70,
  });
  s.chart({
    type: 'line', title: 'Tren Nilai Penawaran per Bulan',
    cats: report.trend.map((t) => t.label), catsRef: ref('A', F.trend),
    series: [{ name: 'Nilai Penawaran', ref: ref('D', F.trend), values: report.trend.map((t) => t.quoteValue), color: C.steel }],
    numFormat: '#,##0', from: { col: 4, row: chRow }, to: { col: 8, row: chRow + 17 },
  });

  /* ================================================================ Penjualan per Sales */
  const sp = wb.addSheet('Penjualan per Sales');
  sp.colWidths([8, 24, 12, 20, 20, 14, 20, 14, 12, 12, 14, 12]);
  sp.title('PENJUALAN PER SALES', `Kinerja sales ${report.label}`, 12);
  s_hdr(sp, ['#', 'Sales', 'Jml PO', 'Nilai PO', 'Target Bulanan', 'Capaian', 'YTD', 'Capaian YTD', 'Penawaran', 'Won', 'Nilai Won', 'Kunjungan']);
  if (report.sales.length) {
    for (const r of report.sales) {
      sp.addRow([{ v: r.rank, s: 'center' }, { v: r.name, s: 'textBold' }, { v: r.poCount, s: 'int' }, { v: r.poValue, s: 'money' },
        r.monthlyTarget ? { v: r.monthlyTarget, s: 'money' } : null, r.achievement != null ? { v: frac(r.achievement), s: 'pct' } : null,
        { v: r.ytdValue, s: 'money' }, r.ytdAchievement != null ? { v: frac(r.ytdAchievement), s: 'pct' } : null,
        { v: r.quoteCount, s: 'int' }, { v: r.quotesWon, s: 'int' }, { v: r.quotesWonValue, s: 'money' }, { v: r.visits, s: 'int' }]);
    }
    const tot = sp.addRow([{ v: '', s: 'totalText' }, { v: 'TOTAL', s: 'totalText' },
      { v: sumR(report.sales, 'poCount'), s: 'totalInt' }, { v: sumR(report.sales, 'poValue'), s: 'totalMoney' },
      { v: sumR(report.sales, 'monthlyTarget'), s: 'totalMoney' }, null,
      { v: sumR(report.sales, 'ytdValue'), s: 'totalMoney' }, null,
      { v: sumR(report.sales, 'quoteCount'), s: 'totalInt' }, { v: sumR(report.sales, 'quotesWon'), s: 'totalInt' },
      { v: sumR(report.sales, 'quotesWonValue'), s: 'totalMoney' }, { v: sumR(report.sales, 'visits'), s: 'totalInt' }]);
    void tot;
  } else {
    sp.addRow([{ v: 'Belum ada aktivitas sales pada periode ini.', s: 'text' }]);
  }
  sp.blank(2);
  const spRow = sp.rowCount + 1;
  sp.chart({
    type: 'barH', title: 'Nilai PO per Sales',
    cats: salesTop.map((r) => r.name), catsRef: ref('A', F.sales),
    series: [{ name: 'Nilai PO', ref: ref('B', F.sales), values: salesTop.map((r) => r.poValue), color: C.navy }],
    numFormat: '#,##0', from: { col: 0, row: spRow }, to: { col: 6, row: spRow + 15 }, legend: false, gapWidth: 60,
  });
  sp.chart({
    type: 'bar', title: 'Nilai PO vs Target Bulanan per Sales',
    cats: salesTop.map((r) => r.name), catsRef: ref('A', F.sales),
    series: [
      { name: 'Nilai PO', ref: ref('B', F.sales), values: salesTop.map((r) => r.poValue), color: C.steel },
      { name: 'Target Bulanan', ref: ref('C', F.sales), values: salesTop.map((r) => r.monthlyTarget), color: C.gold },
    ],
    numFormat: '#,##0', from: { col: 6, row: spRow }, to: { col: 12, row: spRow + 15 }, gapWidth: 60,
  });

  /* ================================================================ Segmen Produk */
  const sg = wb.addSheet('Segmen Produk');
  sg.colWidths([8, 26, 12, 20, 12, 12, 20, 12, 20]);
  sg.title('SEGMEN PRODUK', `Kontribusi segmen ${report.label}`, 9);
  s_hdr(sg, ['#', 'Segmen', 'Jml PO', 'Nilai PO', 'Share PO', 'Jml Penawaran', 'Nilai Penawaran', 'Won', 'Nilai Won']);
  if (report.segments.length) {
    report.segments.forEach((r, i) => {
      sg.addRow([{ v: i + 1, s: 'center' }, { v: r.name, s: 'textBold' }, { v: r.poCount, s: 'int' }, { v: r.poValue, s: 'money' },
        r.sharePct != null ? { v: frac(r.sharePct), s: 'pct' } : null, { v: r.quoteCount, s: 'int' },
        { v: r.quoteValue, s: 'money' }, { v: r.wonCount, s: 'int' }, { v: r.wonValue, s: 'money' }]);
    });
    sg.addRow([{ v: '', s: 'totalText' }, { v: 'TOTAL', s: 'totalText' }, { v: sumR(report.segments, 'poCount'), s: 'totalInt' },
      { v: sumR(report.segments, 'poValue'), s: 'totalMoney' }, null, { v: sumR(report.segments, 'quoteCount'), s: 'totalInt' },
      { v: sumR(report.segments, 'quoteValue'), s: 'totalMoney' }, { v: sumR(report.segments, 'wonCount'), s: 'totalInt' },
      { v: sumR(report.segments, 'wonValue'), s: 'totalMoney' }]);
  } else {
    sg.addRow([{ v: 'Belum ada data segmen pada periode ini.', s: 'text' }]);
  }
  sg.blank(2);
  const sgRow = sg.rowCount + 1;
  if (segs.length) {
    sg.chart({
      type: 'bar', title: 'Nilai PO per Segmen',
      cats: segs.map((x) => x.name), catsRef: ref('A', F.segments),
      series: [{ name: 'Nilai PO', ref: ref('B', F.segments), values: segs.map((x) => x.poValue), colors: segs.map((_, i) => PALETTE[i % PALETTE.length]) }],
      numFormat: '#,##0', from: { col: 0, row: sgRow }, to: { col: 5, row: sgRow + 15 }, legend: false, gapWidth: 70,
    });
    const segPie = segs.filter((x) => x.poValue > 0);
    if (segPie.length) {
      sg.chart({
        type: 'pie', title: 'Komposisi Nilai PO per Segmen',
        cats: segPie.map((x) => x.name), catsRef: ref('A', { first: F.segments.first, last: F.segments.first + segPie.length - 1 }),
        series: [{ name: 'Nilai PO', ref: ref('B', { first: F.segments.first, last: F.segments.first + segPie.length - 1 }), values: segPie.map((x) => x.poValue) }],
        colors: segPie.map((_, i) => PALETTE[i % PALETTE.length]),
        numFormat: '#,##0', from: { col: 5, row: sgRow }, to: { col: 9, row: sgRow + 15 },
      });
    }
  }

  /* ================================================================ Pipeline Penawaran */
  const pq = wb.addSheet('Pipeline Penawaran');
  pq.colWidths([28, 12, 20, 20, 20, 14, 20, 20]);
  pq.title('PIPELINE PENAWARAN & OPPORTUNITY', `Penawaran dan peluang yang tercatat pada ${report.label}`, 8);
  pq.section('PENAWARAN PER STATUS', 8);
  s_hdr(pq, ['Status', 'Jumlah', 'Nilai', 'Weighted', '', '', '', '']);
  for (const st of report.quoteStatuses) {
    pq.addRow([{ v: st.status, s: 'textBold' }, { v: st.count, s: 'int' }, { v: st.value, s: 'money' }, { v: st.weighted, s: 'money' }]);
  }
  pq.addRow([{ v: 'TOTAL PENAWARAN', s: 'totalText' }, { v: report.kpi.quoteCount, s: 'totalInt' }, { v: report.kpi.quoteValue, s: 'totalMoney' }, null]);
  pq.blank(1);
  pq.addRow([{ v: 'Ringkasan', s: 'textBold' }, { v: `Win Rate ${pctT(report.kpi.winRate)}`, s: 'text' }, { v: `${report.kpi.quoteWonCount} Won / ${report.kpi.quoteLostCount} Lost`, s: 'text' }]);
  pq.blank(2);

  pq.section('OPPORTUNITY PER TAHAP', 8);
  s_hdr(pq, ['Tahap Pipeline', 'Jumlah', 'Nilai', 'Weighted', '', '', '', '']);
  for (const f of report.funnel) {
    pq.addRow([{ v: f.stage, s: 'textBold' }, { v: f.count, s: 'int' }, { v: f.value, s: 'money' }, { v: f.weighted, s: 'money' }]);
  }
  pq.addRow([{ v: 'TOTAL OPPORTUNITY', s: 'totalText' }, { v: report.kpi.oppCount, s: 'totalInt' }, { v: report.kpi.oppValue, s: 'totalMoney' }, { v: report.kpi.oppWeighted, s: 'totalMoney' }]);
  pq.blank(2);
  const pqRow = pq.rowCount + 1;
  if (stat.length) {
    pq.chart({
      type: 'bar', title: 'Nilai Penawaran per Status',
      cats: stat.map((x) => x.status), catsRef: ref('A', F.quotes),
      series: [{ name: 'Nilai', ref: ref('C', F.quotes), values: stat.map((x) => x.value), colors: stat.map((x) => statusColor(x.status)) }],
      numFormat: '#,##0', from: { col: 0, row: pqRow }, to: { col: 4, row: pqRow + 15 }, legend: false, gapWidth: 70,
    });
  }
  if (fun.length) {
    pq.chart({
      type: 'bar', title: 'Nilai Opportunity per Tahap Pipeline',
      cats: fun.map((x) => x.stage), catsRef: ref('A', F.funnel),
      series: [{ name: 'Nilai', ref: ref('C', F.funnel), values: fun.map((x) => x.value), color: C.purple }],
      numFormat: '#,##0', from: { col: 4, row: pqRow }, to: { col: 8, row: pqRow + 15 }, legend: false, gapWidth: 70,
    });
  }

  /* ================================================================ Invoice & Piutang */
  const iv = wb.addSheet('Invoice & Piutang');
  iv.colWidths([30, 14, 20, 14, 22, 16, 20, 16]);
  iv.title('INVOICE & PIUTANG', `Penerbitan invoice dan posisi piutang per ${report.end}`, 8);
  iv.section('INVOICE DITERBITKAN BULAN INI', 8);
  s_hdr(iv, ['Keterangan', 'Nilai', '', '', 'Kelompok Umur Piutang', 'Jml Invoice', 'Nilai', '']);
  iv.addRow([{ v: 'Nilai Invoice Diterbitkan', s: 'textBold' }, { v: report.invoices.month.value, s: 'money' }]);
  iv.addRow([{ v: 'Terbayar', s: 'text' }, { v: report.invoices.month.paid, s: 'money' }]);
  iv.addRow([{ v: 'Outstanding', s: 'text' }, { v: report.invoices.month.outstanding, s: 'money' }]);
  iv.addRow([{ v: 'Collection Rate', s: 'text' }, frac(report.kpi.collectionPct) != null ? { v: frac(report.kpi.collectionPct), s: 'pct' } : null]);
  iv.blank(1);
  iv.addRow([{ v: 'POSISI PIUTANG s.d. AKHIR PERIODE', s: 'textBold' }]);
  iv.addRow([{ v: 'Total Piutang Beredar', s: 'text' }, { v: report.invoices.receivable.total, s: 'money' }]);
  iv.addRow([{ v: 'Jatuh Tempo', s: 'text' }, { v: report.invoices.receivable.overdueValue, s: 'money' }, { v: `${report.invoices.receivable.overdueCount} invoice`, s: 'text' }]);
  iv.blank(2);

  iv.section('UMUR PIUTANG', 8);
  s_hdr(iv, ['Kelompok Umur', 'Jml Invoice', 'Nilai', '', '', '', '', '']);
  for (const a of report.invoices.receivable.aging) {
    iv.addRow([{ v: a.label, s: 'textBold' }, { v: a.count, s: 'int' }, { v: a.value, s: 'money' }]);
  }
  iv.addRow([{ v: 'TOTAL PIUTANG', s: 'totalText' }, { v: sumR(report.invoices.receivable.aging, 'count'), s: 'totalInt' }, { v: sumR(report.invoices.receivable.aging, 'value'), s: 'totalMoney' }]);
  iv.blank(2);
  const ivRow = iv.rowCount + 1;
  iv.chart({
    type: 'doughnut', title: 'Invoice Bulan Ini: Terbayar vs Outstanding',
    cats: ['Terbayar', 'Outstanding'], catsRef: ref('A', F.invMonth),
    series: [{ name: 'Nilai', ref: ref('B', F.invMonth), values: [report.invoices.month.paid, report.invoices.month.outstanding] }],
    colors: [C.green, C.gold], numFormat: '#,##0', from: { col: 0, row: ivRow }, to: { col: 4, row: ivRow + 14 },
  });
  iv.chart({
    type: 'bar', title: 'Umur Piutang (Nilai)',
    cats: report.invoices.receivable.aging.map((a) => a.label), catsRef: ref('A', F.aging),
    series: [{ name: 'Nilai', ref: ref('C', F.aging), values: report.invoices.receivable.aging.map((a) => a.value), colors: [C.steel, C.gold, C.orange, C.red] }],
    numFormat: '#,##0', from: { col: 4, row: ivRow }, to: { col: 8, row: ivRow + 14 }, legend: false, gapWidth: 70,
  });

  for (let i = 0; i < 15; i++) iv.blank();
  const recRow0 = iv.rowCount + 1;
  iv.section('DAFTAR PIUTANG TERATAS', 8);
  s_hdr(iv, ['No. Invoice', 'Customer', 'Jatuh Tempo', 'Sales', 'Outstanding', 'Status', 'Keterangan', '']);
  if (report.invoices.topReceivables.length) {
    for (const r of report.invoices.topReceivables) {
      iv.addRow([{ v: r.invoice_no, s: 'textBold' }, { v: r.customer, s: 'text' }, { v: r.due_date || '-', s: 'center' }, { v: r.sales, s: 'text' },
        { v: r.outstanding, s: 'money' }, { v: r.status_payment || '-', s: 'center' },
        { v: r.overdue ? `Terlambat ${r.daysLate != null ? `${r.daysLate} hari` : ''}` : (r.due_date ? `Jatuh tempo ${r.due_date}` : 'Belum jatuh tempo'), s: 'text' }]);
    }
  } else {
    iv.addRow([{ v: 'Tidak ada piutang beredar.', s: 'text' }]);
  }
  void recRow0;

  /* ================================================================ Aktivitas */
  const ac = wb.addSheet('Aktivitas');
  ac.colWidths([32, 14, 14, 14, 14, 14]);
  ac.title('AKTIVITAS HARIAN & KUNJUNGAN', `Aktivitas sales ${report.label}`, 6);
  ac.section('RINGKASAN', 6);
  s_hdr(ac, ['Indikator', 'Jumlah', '', '', '', '']);
  ac.addRow([{ v: 'Total Aktivitas', s: 'textBold' }, { v: report.activities.total, s: 'int' }]);
  ac.addRow([{ v: 'Kunjungan Customer (Visit)', s: 'text' }, { v: report.activities.visits, s: 'int' }]);
  ac.addRow([{ v: 'Customer Baru', s: 'text' }, { v: report.activities.newCustomers, s: 'int' }]);
  ac.blank(2);
  ac.section('AKTIVITAS PER JENIS', 6);
  s_hdr(ac, ['Jenis Aktivitas', 'Jumlah', '', '', '', '']);
  if (report.activities.byType.length) {
    for (const a of report.activities.byType) ac.addRow([{ v: a.type, s: 'textBold' }, { v: a.count, s: 'int' }]);
    ac.addRow([{ v: 'TOTAL', s: 'totalText' }, { v: report.activities.total, s: 'totalInt' }]);
  } else {
    ac.addRow([{ v: 'Belum ada aktivitas pada periode ini.', s: 'text' }]);
  }
  ac.blank(2);
  const acRow = ac.rowCount + 1;
  if (report.activities.byType.length) {
    ac.chart({
      type: 'bar', title: 'Aktivitas per Jenis',
      cats: report.activities.byType.map((a) => a.type), catsRef: ref('A', F.actTypes),
      series: [{ name: 'Jumlah', ref: ref('B', F.actTypes), values: report.activities.byType.map((a) => a.count), colors: report.activities.byType.map((_, i) => PALETTE[(i + 2) % PALETTE.length]) }],
      numFormat: '#,##0', from: { col: 0, row: acRow }, to: { col: 6, row: acRow + 15 }, legend: false, gapWidth: 70,
    });
  }

  /* ================================================================ Delivery */
  const dl = wb.addSheet('Delivery');
  dl.colWidths([26, 14, 20, 16, 26, 14, 20, 16]);
  dl.title('DELIVERY & PROJECT', `Proyek yang berjalan/berjadwal pada ${report.label}`, 8);
  dl.section('PROYEK PER TAHAPAN', 8);
  s_hdr(dl, ['Tahapan', 'Jumlah', 'Nilai', 'Rata-rata Progress', '', '', '', '']);
  if (report.deliveries.byStage.length) {
    for (const d of report.deliveries.byStage) {
      dl.addRow([{ v: d.stage, s: 'textBold' }, { v: d.count, s: 'int' }, { v: d.value, s: 'money' }, d.avgProgress != null ? { v: frac(d.avgProgress), s: 'pct' } : null]);
    }
    dl.addRow([{ v: 'TOTAL', s: 'totalText' }, { v: report.deliveries.count, s: 'totalInt' }, { v: sumR(report.deliveries.byStage, 'value'), s: 'totalMoney' }, null]);
  } else {
    dl.addRow([{ v: 'Belum ada proyek pada periode ini.', s: 'text' }]);
  }
  dl.blank(2);
  const dlRow = dl.rowCount + 1;
  if (report.deliveries.byStage.length) {
    dl.chart({
      type: 'bar', title: 'Jumlah Proyek per Tahapan',
      cats: report.deliveries.byStage.map((d) => d.stage), catsRef: ref('A', F.delStage),
      series: [{ name: 'Jumlah Proyek', ref: ref('B', F.delStage), values: report.deliveries.byStage.map((d) => d.count), color: C.teal }],
      numFormat: '#,##0', from: { col: 0, row: dlRow }, to: { col: 4, row: dlRow + 14 }, legend: false, gapWidth: 70,
    });
    dl.chart({
      type: 'bar', title: 'Nilai Proyek per Tahapan',
      cats: report.deliveries.byStage.map((d) => d.stage), catsRef: ref('A', F.delStage),
      series: [{ name: 'Nilai', ref: ref('C', F.delStage), values: report.deliveries.byStage.map((d) => d.value), color: C.gold }],
      numFormat: '#,##0', from: { col: 4, row: dlRow }, to: { col: 8, row: dlRow + 14 }, legend: false, gapWidth: 70,
    });
  }
  for (let i = 0; i < 15; i++) dl.blank();
  dl.section('PROYEK TERLAMBAT (AKTIF)', 8);
  s_hdr(dl, ['No. PO', 'Customer', 'Tahapan', 'Progress', 'Nilai', 'Target Selesai', 'Terlambat', '']);
  if (report.deliveries.overdue.length) {
    for (const r of report.deliveries.overdue) {
      dl.addRow([{ v: r.po_no, s: 'textBold' }, { v: r.customer, s: 'text' }, { v: r.stage, s: 'text' }, { v: frac(r.progress), s: 'pct' },
        { v: r.value, s: 'money' }, { v: r.target_date, s: 'center' }, { v: `${r.daysLate} hari`, s: 'center' }]);
    }
  } else {
    dl.addRow([{ v: 'Tidak ada proyek terlambat.', s: 'text' }]);
  }

  /* ================================================================ Top PO & Customer */
  const tp = wb.addSheet('Top PO & Customer');
  tp.colWidths([8, 20, 14, 28, 20, 22, 18, 16]);
  tp.title('PO TERBESAR & CUSTOMER UTAMA', `Transaksi terbesar ${report.label}`, 8);
  tp.section('PO TERBESAR', 8);
  s_hdr(tp, ['#', 'No. PO', 'Tanggal', 'Customer', 'Sales', 'Segmen', 'Nilai', 'Status']);
  if (report.topPo.length) {
    report.topPo.forEach((r, i) => {
      tp.addRow([{ v: i + 1, s: 'center' }, { v: r.po_no, s: 'textBold' }, { v: r.po_date || '-', s: 'center' }, { v: r.customer, s: 'text' },
        { v: r.sales, s: 'text' }, { v: r.category, s: 'text' }, { v: r.value, s: 'money' }, { v: r.status_delivery, s: 'center' }]);
    });
    tp.addRow([{ v: '', s: 'totalText' }, { v: 'TOTAL TOP PO', s: 'totalText' }, null, null, null, null, { v: sumR(report.topPo, 'value'), s: 'totalMoney' }, null]);
  } else {
    tp.addRow([{ v: 'Belum ada PO pada periode ini.', s: 'text' }]);
  }
  tp.blank(2);
  tp.section('CUSTOMER DENGAN NILAI PO TERBESAR', 8);
  s_hdr(tp, ['#', 'Customer', 'Jml PO', 'Nilai PO', 'Share', '', '', '']);
  if (report.topCustomers.length) {
    report.topCustomers.forEach((c, i) => {
      tp.addRow([{ v: i + 1, s: 'center' }, { v: c.customer, s: 'textBold' }, { v: c.poCount, s: 'int' }, { v: c.poValue, s: 'money' },
        c.sharePct != null ? { v: frac(c.sharePct), s: 'pct' } : null]);
    });
  } else {
    tp.addRow([{ v: 'Belum ada data customer pada periode ini.', s: 'text' }]);
  }
  tp.blank(2);
  tp.section('DATABASE CUSTOMER', 8);
  s_hdr(tp, ['Keterangan', 'Jumlah', '', '', '', '', '', '']);
  tp.addRow([{ v: 'Total Customer Terdaftar', s: 'textBold' }, { v: report.kpi.customerTotal, s: 'int' }]);
  tp.addRow([{ v: 'Customer Status Active', s: 'text' }, { v: report.kpi.customerActive, s: 'int' }]);

  return wb.build(new Date(report.generatedAt));
}

/* ---------------------------------------------------------------- helper */

function table(sheet, headers, ...rowGroups) {
  sheet.addRow(headers.map((h, i) => ({ v: h, s: i === 0 ? 'headerL' : 'header' })));
  const first = sheet.rowCount + 1;
  const rows = rowGroups.flatMap((g) => (Array.isArray(g[0]) ? g : [g]));
  for (const row of rows) {
    sheet.addRow(row.map((cell, i) => {
      if (cell === null || cell === undefined) return null;
      if (typeof cell === 'object') return cell;
      if (typeof cell === 'number') return { v: cell, s: i === 0 ? 'intBold' : 'money' };
      return { v: cell, s: 'text' };
    }));
  }
  return { first, last: sheet.rowCount };
}

function s_hdr(sheet, cells) {
  return sheet.addRow(cells.map((c, i) => (c === '' ? null : { v: c, s: i === 0 ? 'headerL' : 'header' })));
}

function sumR(arr, key) {
  return Math.round(arr.reduce((a, r) => a + (Number(r[key]) || 0), 0) * 100) / 100;
}

function fmtDate(iso) {
  try {
    const d = new Date(iso);
    const pad = (x) => String(x).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())} WITA`;
  } catch {
    return String(iso || '');
  }
}

function statusColor(status) {
  if (status === 'Won') return C.green;
  if (status === 'Lost' || status === 'Cancelled') return C.red;
  if (status === 'New RFQ' || status === 'Under Preparation') return C.lightblue;
  if (status === 'Submitted') return C.steel;
  if (status === 'Follow Up') return C.gold;
  return C.purple;
}

module.exports = { buildReportWorkbook };
