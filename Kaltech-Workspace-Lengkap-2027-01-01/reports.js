'use strict';

/**
 * Laporan bulanan KALTECH: kompilasi data bulanan dari cache Google Sheet,
 * disimpan ke penyimpanan Google Drive (Apps Script storage API) sebagai
 * workbook Excel bergrafik (.xlsx) dan presentasi HTML bergaya VFX (.html).
 */

const fs = require('node:fs');
const path = require('node:path');
const sheets = require('./sheets');
const { settings } = require('./db');
const {
  OPTIONS, PO_OPEN, PO_CLOSED, QUOTE_OPEN, QUOTE_CLOSED, OPP_OPEN, OPP_CLOSED, DELIVERY_DONE,
} = require('./config');
const { buildPresentationHtml } = require('./report-presentation');
const { buildReportWorkbook } = require('./report-workbook');

const DRIVE_STORE_URL = process.env.DRIVE_STORE_URL
  || 'https://script.google.com/macros/s/AKfycbwKVstshr2Z0NfVJpKiSkVy1DvuEFZJALzZAtZBUsIXRNff5hjgADac5aDRy9xO0YGwIg/exec';

const REPORT_DAY = Math.max(1, Math.min(28, Number(process.env.REPORT_DAY) || 1));
const REPORT_HOUR = Math.max(0, Math.min(23, Number(process.env.REPORT_HOUR) || 7));
const REPORT_TZ_OFFSET_MIN = 8 * 60; // WITA (Asia/Makassar)

const COMPANY = 'PT Kalimantan Teknik Prima';
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const REPORT_TAG = 'kaltech-report';

/* ------------------------------------------------------------ format angka */

const fmtInt = (n) => {
  const v = Math.round(Math.abs(Number(n) || 0));
  return (Number(n) < 0 ? '-' : '') + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};
const fmtDec = (n, d = 1) => {
  const v = Number(n) || 0;
  const fixed = Math.abs(v).toFixed(d);
  const [a, b] = fixed.split('.');
  const out = `${String(Number(a)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${b !== undefined && d > 0 ? `,${b}` : ''}`;
  return (v < 0 ? '-' : '') + out;
};
const rp = (n) => `Rp ${fmtInt(n)}`;
const rpShort = (n) => {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  if (a >= 1e12) return `Rp ${fmtDec(v / 1e12, 2)} T`;
  if (a >= 1e9) return `Rp ${fmtDec(v / 1e9, 2)} M`;
  if (a >= 1e6) return `Rp ${fmtDec(v / 1e6, 1)} jt`;
  if (a >= 1e3) return `Rp ${fmtDec(v / 1e3, 0)} rb`;
  return rp(v);
};
const pctText = (n, d = 1) => (n == null || !Number.isFinite(n) ? '-' : `${fmtDec(n, d)}%`);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sumBy = (arr, fn) => arr.reduce((a, r) => a + (Number(fn(r)) || 0), 0);
const isVisit = (r) => r.activity_type === 'Customer Visit' || r.activity_type === 'Visit';
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/* --------------------------------------------------------------- periode */

const pad2 = (n) => String(n).padStart(2, '0');

function parsePeriod(period) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(period || ''));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    period: `${year}-${pad2(month)}`,
    year, month,
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(last)}`,
    label: `${MONTH_NAMES[month - 1]} ${year}`,
    labelShort: `${MONTH_SHORT[month - 1]} ${year}`,
  };
}

function periodOf(date) {
  const s = String(date || new Date().toISOString());
  return s.slice(0, 7);
}

function prevPeriodOf(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/* ------------------------------------------------------ kompilasi laporan */

function computeMonthlyReport(periodInput, opts = {}) {
  const p = parsePeriod(periodInput);
  if (!p) throw new Error('Periode laporan tidak valid (format YYYY-MM).');
  const { year, month, start, end } = p;
  const y = String(year);
  const prevP = parsePeriod(`${month === 1 ? year - 1 : year}-${pad2(month === 1 ? 12 : month - 1)}`);
  const ytdStart = `${year}-01-01`;
  const inP = (d) => !!d && d >= start && d <= end;
  const inRange = (d, a, b) => !!d && d >= a && d <= b;

  const invoices = sheets.getRows('invoices');
  const activities = sheets.getRows('activities');
  const pos = sheets.getRows('pos');
  const quotations = sheets.getRows('quotations');
  const customers = sheets.getRows('customers');
  const opportunities = sheets.getRows('opportunities');
  const deliveries = sheets.getRows('deliveries');
  const targets = sheets.getRows('targets');

  /* ---- Target tahunan & bulanan */
  const targetsYear = targets.filter((r) => Number(r.year) === year);
  const companyRows = targetsYear.filter((r) => !r.sales);
  const perSalesRows = targetsYear.filter((r) => !!r.sales);
  const companyTarget = round2(sumBy(companyRows, (r) => r.target_value));
  const perSalesTotal = round2(sumBy(perSalesRows, (r) => r.target_value));
  const targetAnnual = companyTarget > 0 ? companyTarget : perSalesTotal;
  const targetSource = companyTarget > 0 ? 'company' : perSalesRows.length ? 'sales' : null;
  const targetMonthly = targetAnnual > 0 ? round2(targetAnnual / 12) : 0;
  const ytdTarget = targetAnnual > 0 ? round2((targetAnnual * month) / 12) : 0;

  /* ---- PO (realisasi penjualan) */
  const posValidOf = (rows) => rows.filter((r) => r.status_delivery !== 'Cancelled');
  const posMonth = pos.filter((r) => inP(r.po_date));
  const posMonthValid = posValidOf(posMonth);
  const poValue = round2(sumBy(posMonthValid, (r) => r.value));
  const poCount = posMonthValid.length;
  const posPrev = posValidOf(pos.filter((r) => inP2(r.po_date, prevP)));
  const poPrevValue = round2(sumBy(posPrev, (r) => r.value));
  const momPct = poPrevValue > 0 ? round1(((poValue - poPrevValue) / poPrevValue) * 100) : null;

  const posYtd = posValidOf(pos.filter((r) => inRange(r.po_date, ytdStart, end)));
  const poYtdValue = round2(sumBy(posYtd, (r) => r.value));
  const poYtdCount = posYtd.length;
  const achievement = targetMonthly > 0 ? round1((poValue / targetMonthly) * 100) : null;
  const ytdAchievement = ytdTarget > 0 ? round1((poYtdValue / ytdTarget) * 100) : null;

  const costed = posMonthValid.filter((r) => r.cost != null && r.value != null);
  const costedValue = round2(sumBy(costed, (r) => r.value));
  const costedCost = round2(sumBy(costed, (r) => r.cost));
  const grossProfit = costed.length ? round2(costedValue - costedCost) : null;
  const grossMargin = costedValue > 0 ? round1(((costedValue - costedCost) / costedValue) * 100) : null;

  /* ---- Tren 12 bulan (Jan..Des tahun laporan; bulan setelah periode dikosongkan) */
  const trend = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const key = `${year}-${pad2(m)}`;
    const after = m > month;
    const valid = after ? [] : posValidOf(pos.filter((r) => String(r.po_date || '').slice(0, 7) === key));
    const invM = after ? [] : invoices.filter((r) => String(r.invoice_date || '').slice(0, 7) === key);
    const qM = after ? [] : quotations.filter((r) => String(r.date || '').slice(0, 7) === key);
    const actM = after ? [] : activities.filter((r) => String(r.date || '').slice(0, 7) === key);
    const isCurrent = m === month;
    return {
      key, month: m, label: MONTH_SHORT[i], labelFull: MONTH_NAMES[i],
      poValue: round2(sumBy(valid, (r) => r.value)),
      poCount: valid.length,
      target: targetMonthly > 0 ? targetMonthly : 0,
      invoiceValue: round2(sumBy(invM, (r) => r.value)),
      quoteValue: round2(sumBy(qM, (r) => r.value)),
      activityCount: actM.length,
      visits: actM.filter(isVisit).length,
      future: after,
      current: isCurrent,
    };
  });

  /* ---- Quotation (penawaran) dalam periode */
  const quoteOpenSet = new Set(QUOTE_OPEN);
  const quotesMonth = quotations.filter((r) => inP(r.date));
  const quoteValue = round2(sumBy(quotesMonth, (r) => r.value));
  const wonQuotes = quotesMonth.filter((r) => r.status === 'Won');
  const lostQuotes = quotesMonth.filter((r) => r.status === 'Lost');
  const quoteWonCount = wonQuotes.length;
  const quoteWonValue = round2(sumBy(wonQuotes, (r) => r.value));
  const quoteLostCount = lostQuotes.length;
  const quoteLostValue = round2(sumBy(lostQuotes, (r) => r.value));
  const decided = quoteWonCount + quoteLostCount;
  const winRate = decided > 0 ? round1((quoteWonCount / decided) * 100) : null;
  const openQuotesMonth = quotesMonth.filter((r) => quoteOpenSet.has(r.status));
  const pipelineQuoteValue = round2(sumBy(openQuotesMonth, (r) => r.value));
  const avgQuote = quotesMonth.length ? round2(quoteValue / quotesMonth.length) : 0;

  /* ---- Pipeline penawaran per status (quotation periode) */
  const statusMap = new Map(OPTIONS.quoteStatuses.map((s) => [s, { status: s, count: 0, value: 0, weighted: 0 }]));
  for (const r of quotesMonth) {
    const row = statusMap.get(r.status);
    if (!row) continue;
    row.count += 1;
    row.value += r.value || 0;
    row.weighted += ((r.value || 0) * (r.probability || 0)) / 100;
  }
  const quoteStatuses = [...statusMap.values()].map((r) => ({ ...r, value: round2(r.value), weighted: round2(r.weighted) }));

  /* ---- Opportunity (peluang) dalam periode */
  const oppOpenSet = new Set(OPP_OPEN);
  const oppMonth = opportunities.filter((r) => inP(r.date));
  const oppValue = round2(sumBy(oppMonth, (r) => r.value));
  const oppWeighted = round2(sumBy(oppMonth, (r) => ((r.value || 0) * (r.probability || 0)) / 100));
  const funnelMap = new Map(OPTIONS.opportunityStages.map((s) => [s, { stage: s, open: oppOpenSet.has(s), count: 0, value: 0, weighted: 0 }]));
  for (const r of oppMonth) {
    const f = funnelMap.get(r.stage);
    if (!f) continue;
    f.count += 1;
    f.value += r.value || 0;
    f.weighted += ((r.value || 0) * (r.probability || 0)) / 100;
  }
  const funnel = [...funnelMap.values()].map((f) => ({ ...f, value: round2(f.value), weighted: round2(f.weighted) }));
  const openOppsMonth = oppMonth.filter((r) => oppOpenSet.has(r.stage));
  const openOppValue = round2(sumBy(openOppsMonth, (r) => r.value));

  /* ---- Invoice: penerbitan dalam periode + piutang berjalan per akhir periode */
  const invMonth = invoices.filter((r) => inP(r.invoice_date));
  const invMonthValue = round2(sumBy(invMonth, (r) => r.value));
  const invMonthOutstanding = round2(sumBy(invMonth, (r) => Math.max(0, (r.value || 0) - (r.paid_value || 0))));
  const invMonthPaid = round2(invMonthValue - invMonthOutstanding);

  const outstandingAll = invoices
    .filter((r) => r.invoice_date && r.invoice_date <= end)
    .map((r) => {
      const out = Math.max(0, (r.value || 0) - (r.paid_value || 0));
      const due = r.due_date || null;
      const daysLate = due && due < end ? Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000) : null;
      const overdue = out > 0 && r.status_payment !== 'Paid' && (r.status_payment === 'Overdue' || (daysLate != null && daysLate > 0));
      return {
        invoice_no: r.invoice_no || '-', customer: r.customer || '-', sales: r.sales || '-',
        invoice_date: r.invoice_date, due_date: due, value: round2(r.value),
        outstanding: round2(out), status_payment: r.status_payment, daysLate, overdue,
      };
    })
    .filter((r) => r.outstanding > 0 && r.status_payment !== 'Paid');
  const receivableTotal = round2(sumBy(outstandingAll, (r) => r.outstanding));
  const overdueList = outstandingAll.filter((r) => r.overdue).sort((a, b) => (b.daysLate || 0) - (a.daysLate || 0));
  const overdueValue = round2(sumBy(overdueList, (r) => r.outstanding));
  const overdueCount = overdueList.length;
  const agingDefs = [
    ['Belum Jatuh Tempo', (r) => !r.overdue && (r.daysLate == null || r.daysLate <= 0)],
    ['Lewat 1-30 hari', (r) => r.overdue && r.daysLate != null && r.daysLate <= 30],
    ['Lewat 31-60 hari', (r) => r.overdue && r.daysLate != null && r.daysLate > 30 && r.daysLate <= 60],
    ['Lewat > 60 hari', (r) => r.overdue && (r.daysLate == null || r.daysLate > 60)],
  ];
  const aging = agingDefs.map(([label, fn]) => {
    const rows = outstandingAll.filter(fn);
    return { label, count: rows.length, value: round2(sumBy(rows, (r) => r.outstanding)) };
  });
  const collectionPct = invMonthValue > 0 ? round1((invMonthPaid / invMonthValue) * 100) : null;
  const topReceivables = outstandingAll.slice().sort((a, b) => b.outstanding - a.outstanding).slice(0, 8);

  /* ---- Aktivitas harian & kunjungan */
  const actsMonth = activities.filter((r) => inP(r.date));
  const activityCount = actsMonth.length;
  const visits = actsMonth.filter(isVisit);
  const visitCount = visits.length;
  const newCustomerCount = actsMonth.filter((r) => r.activity_type === 'New Customer').length;
  const actTypesAll = [...new Set([...OPTIONS.activityTypes, ...actsMonth.map((r) => r.activity_type).filter(Boolean)])];
  const activityByType = actTypesAll
    .map((t) => ({ type: t, count: actsMonth.filter((r) => r.activity_type === t).length }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);

  /* ---- Delivery & project */
  const delUniverse = deliveries.filter((r) => r.stage && r.stage !== 'Cancelled');
  const delMonth = delUniverse.filter((r) => inP(r.start_date) || inP(r.target_date));
  const delDoneSet = new Set(DELIVERY_DONE);
  const deliveryByStage = OPTIONS.deliveryStages
    .filter((s) => s !== 'Cancelled')
    .map((s) => {
      const rows = delMonth.filter((r) => r.stage === s);
      const avgProgress = rows.length ? round1(sumBy(rows, (r) => r.progress || 0) / rows.length) : null;
      return { stage: s, count: rows.length, value: round2(sumBy(rows, (r) => r.value)), avgProgress };
    })
    .filter((r) => r.count > 0);
  const delActive = delMonth.filter((r) => !delDoneSet.has(r.stage));
  const delCompleted = delMonth.filter((r) => r.stage === 'Completed' || r.stage === 'BAST');
  const delOverdue = delUniverse
    .filter((r) => !delDoneSet.has(r.stage) && r.target_date && r.target_date < end)
    .map((r) => ({
      po_no: r.po_no || '-', customer: r.customer || '-', sales: r.sales || '-', stage: r.stage,
      progress: r.progress || 0, value: r.value || 0, target_date: r.target_date,
      daysLate: Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${r.target_date}T00:00:00Z`)) / 86400000),
    }))
    .sort((a, b) => b.daysLate - a.daysLate);

  /* ---- Sales / salesman */
  const repNames = new Map();
  const addRep = (n) => {
    const s = String(n || '').trim();
    if (!s) return;
    const k = s.toLowerCase();
    if (!repNames.has(k)) repNames.set(k, s);
  };
  posMonthValid.forEach((r) => addRep(r.sales));
  quotesMonth.forEach((r) => addRep(r.sales));
  actsMonth.forEach((r) => addRep(r.sales));
  const repList = [...repNames.values()];
  const sales = repList.map((name) => {
    const repPos = posMonthValid.filter((r) => sameName(r.sales, name));
    const poVal = round2(sumBy(repPos, (r) => r.value));
    const repPosYtd = posYtd.filter((r) => sameName(r.sales, name));
    const ytdVal = round2(sumBy(repPosYtd, (r) => r.value));
    const repActs = actsMonth.filter((r) => sameName(r.sales, name));
    const repQuotes = quotesMonth.filter((r) => sameName(r.sales, name));
    const won = repQuotes.filter((r) => r.status === 'Won');
    const lost = repQuotes.filter((r) => r.status === 'Lost');
    const repDecided = won.length + lost.length;
    const tRow = round2(sumBy(perSalesRows.filter((r) => sameName(r.sales, name)), (r) => r.target_value));
    return {
      name,
      poCount: repPos.length,
      poValue: poVal,
      ytdValue: ytdVal,
      targetAnnual: tRow,
      monthlyTarget: round2(tRow / 12),
      achievement: tRow > 0 ? round1((poVal / (tRow / 12)) * 100) : null,
      ytdAchievement: tRow > 0 ? round1((ytdVal / (tRow * month / 12)) * 100) : null,
      quoteCount: repQuotes.length,
      quoteValue: round2(sumBy(repQuotes, (r) => r.value)),
      quotesWon: won.length,
      quotesWonValue: round2(sumBy(won, (r) => r.value)),
      winRate: repDecided > 0 ? round1((won.length / repDecided) * 100) : null,
      activityCount: repActs.length,
      visits: repActs.filter(isVisit).length,
    };
  }).sort((a, b) => b.poValue - a.poValue || b.poCount - a.poCount || a.name.localeCompare(b.name));
  const poTotalForShare = sumBy(sales, (s) => s.poValue);
  sales.forEach((s, i) => {
    s.rank = i + 1;
    s.sharePct = poTotalForShare > 0 ? round1((s.poValue / poTotalForShare) * 100) : null;
  });
  if (!perSalesRows.length && companyTarget > 0 && repList.length) {
    // tanpa target per sales: tampilkan target bulanan bagi rata agar capaian tetap terukur
    const splitAnnual = companyTarget / repList.length;
    for (const s of sales) {
      s.targetAnnual = round2(splitAnnual);
      s.monthlyTarget = round2(splitAnnual / 12);
      s.achievement = s.monthlyTarget > 0 ? round1((s.poValue / s.monthlyTarget) * 100) : null;
      s.ytdAchievement = s.targetAnnual > 0 ? round1((s.ytdValue / (s.targetAnnual * month / 12)) * 100) : null;
      s.targetSplit = true;
    }
  }

  /* ---- Segmen produk */
  const segments = OPTIONS.quoteCategories.map((seg) => {
    const pRows = posMonthValid.filter((r) => r.category === seg);
    const qRows = quotesMonth.filter((r) => r.category === seg);
    const wonRows = qRows.filter((r) => r.status === 'Won');
    return {
      name: seg,
      poCount: pRows.length,
      poValue: round2(sumBy(pRows, (r) => r.value)),
      quoteCount: qRows.length,
      quoteValue: round2(sumBy(qRows, (r) => r.value)),
      wonCount: wonRows.length,
      wonValue: round2(sumBy(wonRows, (r) => r.value)),
    };
  }).sort((a, b) => b.poValue - a.poValue || b.quoteValue - a.quoteValue);
  const segTotal = sumBy(segments, (s) => s.poValue);
  segments.forEach((s) => { s.sharePct = segTotal > 0 ? round1((s.poValue / segTotal) * 100) : null; });

  /* ---- Customer & PO teratas */
  const posSorted = posMonthValid.slice().sort((a, b) => (b.value || 0) - (a.value || 0));
  const topPo = posSorted.slice(0, 6).map((r) => ({
    po_no: r.po_no || '-', po_date: r.po_date, customer: r.customer || '-', sales: r.sales || '-',
    category: r.category || '-', value: round2(r.value), status_delivery: r.status_delivery || '-',
    target_delivery: r.target_delivery || null,
  }));
  const custMap = new Map();
  for (const r of posMonthValid) {
    const k = String(r.customer || '').trim();
    if (!k) continue;
    const key = k.toLowerCase();
    if (!custMap.has(key)) custMap.set(key, { customer: k, poCount: 0, poValue: 0 });
    const c = custMap.get(key);
    c.poCount += 1;
    c.poValue += r.value || 0;
  }
  const topCustomers = [...custMap.values()]
    .map((c) => ({ ...c, poValue: round2(c.poValue), sharePct: segTotal > 0 ? round1((c.poValue / segTotal) * 100) : null }))
    .sort((a, b) => b.poValue - a.poValue)
    .slice(0, 5);

  const customerTotal = customers.length;
  const customerActive = customers.filter((c) => c.status === 'Active').length;

  /* ---- Sorotan (fakta turunan, bukan karangan) */
  const highlights = [];
  if (sales.length && sales[0].poValue > 0) {
    highlights.push({ title: 'Sales Terbaik', value: sales[0].name, note: `${rpShort(sales[0].poValue)} dari ${sales[0].poCount} PO` });
  }
  if (topPo.length) {
    highlights.push({ title: 'PO Terbesar', value: topPo[0].po_no, note: `${topPo[0].customer} · ${rpShort(topPo[0].value)}` });
  }
  const bestSeg = segments.find((s) => s.poValue > 0);
  if (bestSeg) {
    highlights.push({ title: 'Segmen Terkuat', value: bestSeg.name, note: `${pctText(bestSeg.sharePct)} dari nilai PO` });
  }
  if (decided > 0) {
    highlights.push({ title: 'Win Rate Penawaran', value: pctText(winRate), note: `${quoteWonCount} menang dari ${decided} penawaran diputuskan` });
  }
  if (overdueCount > 0) {
    highlights.push({ title: 'Piutang Jatuh Tempo', value: rpShort(overdueValue), note: `${overdueCount} invoice perlu penagihan` });
  } else if (receivableTotal > 0) {
    highlights.push({ title: 'Piutang Berjalan', value: rpShort(receivableTotal), note: 'Tidak ada invoice jatuh tempo' });
  }
  if (visitCount > 0) {
    highlights.push({ title: 'Kunjungan Customer', value: `${visitCount} kunjungan`, note: `${activityCount} aktivitas tercatat` });
  }

  const report = {
    kind: 'kaltech-monthly-report',
    version: 1,
    company: COMPANY,
    period: p.period,
    year, month,
    label: p.label,
    labelShort: p.labelShort,
    start, end,
    prevPeriod: prevP ? prevP.period : null,
    prevLabel: prevP ? prevP.label : null,
    generatedAt: new Date().toISOString(),
    generatedBy: opts.generatedBy || 'KALTECH Workspace',
    kpi: {
      poValue, poCount,
      targetAnnual, targetMonthly, targetSource,
      achievement, ytdTarget, ytdAchievement,
      poYtdValue, poYtdCount,
      poPrevValue, momPct,
      grossProfit, grossMargin, costedCount: costed.length,
      quoteCount: quotesMonth.length, quoteValue, avgQuote,
      quoteWonCount, quoteWonValue, quoteLostCount, quoteLostValue, winRate,
      openQuoteCount: openQuotesMonth.length, openQuoteValue: pipelineQuoteValue,
      oppCount: oppMonth.length, oppValue, oppWeighted, openOppValue,
      invoiceCount: invMonth.length, invoiceValue: invMonthValue, invoicePaid: invMonthPaid,
      invoiceOutstanding: invMonthOutstanding,
      receivableTotal, overdueValue, overdueCount, collectionPct,
      activityCount, visitCount, newCustomerCount,
      deliveryCount: delMonth.length, deliveryActive: delActive.length, deliveryCompleted: delCompleted.length,
      deliveryOverdue: delOverdue.length,
      customerTotal, customerActive,
    },
    trend,
    sales,
    segments,
    quoteStatuses,
    funnel,
    invoices: {
      month: { count: invMonth.length, value: invMonthValue, paid: invMonthPaid, outstanding: invMonthOutstanding },
      receivable: { total: receivableTotal, overdueValue, overdueCount, aging },
      topReceivables,
      overdueList: overdueList.slice(0, 10),
    },
    activities: { total: activityCount, visits: visitCount, newCustomers: newCustomerCount, byType: activityByType },
    deliveries: {
      count: delMonth.length, active: delActive.length, completed: delCompleted.length,
      byStage: deliveryByStage, overdue: delOverdue.slice(0, 8), overdueCount: delOverdue.length,
    },
    topPo,
    topCustomers,
    highlights,
  };
  return report;
}

function inP2(date, period) {
  return !!date && !!period && date >= period.start && date <= period.end;
}

/* ------------------------------------------------------- klien penyimpanan Drive */

class StoreError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'StoreError';
    this.status = status;
  }
}

async function storeCall(query, { method = 'GET', body, timeout = 60000 } = {}) {
  const url = DRIVE_STORE_URL + (query ? `?${query}` : '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    let res;
    try {
      res = await fetch(url, {
        method,
        redirect: 'follow',
        signal: ctrl.signal,
        headers: body !== undefined
          ? { 'Content-Type': 'text/plain;charset=utf-8' }
          : { Accept: 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      if (ctrl.signal.aborted || (err && err.name === 'AbortError')) throw new StoreError('Penyimpanan Drive tidak merespons (waktu habis).', 504);
      throw new StoreError('Penyimpanan Drive tidak dapat dihubungi. Periksa koneksi internet.');
    }
    if (!res.ok) throw new StoreError(`Penyimpanan Drive membalas status ${res.status}.`);
    let json;
    try {
      json = await res.json();
    } catch (err) {
      if (ctrl.signal.aborted || (err && err.name === 'AbortError')) throw new StoreError('Penyimpanan Drive tidak merespons (waktu habis).', 504);
      throw new StoreError('Respons penyimpanan Drive tidak dapat dibaca.');
    }
    if (!json || json.success !== true) throw new StoreError((json && json.error) || 'Permintaan ke penyimpanan Drive gagal.');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function storeList() {
  const json = await storeCall('', { timeout: 30000 });
  if (!Array.isArray(json.data)) throw new StoreError('Respons penyimpanan Drive tidak dapat dibaca.');
  return json.data;
}

async function storeAdd({ name, base64, mimeType, description }) {
  const json = await storeCall('', { method: 'POST', body: { action: 'add', name, base64, mimeType, description }, timeout: 120000 });
  const d = json.data || {};
  const id = String(d.id || '').trim();
  if (!id) throw new StoreError('Respons penyimpanan Drive tidak menyertakan ID file.');
  return { id, name: d.name || name, url: d.url || `https://drive.google.com/file/d/${id}/view` };
}

async function storeDelete(id) {
  return storeCall('', { method: 'POST', body: { action: 'delete', id }, timeout: 60000 });
}

async function storeDownload(file) {
  const url = file.downloadUrl || (file.id ? `https://drive.google.com/uc?id=${file.id}&export=download` : null);
  if (!url) throw new StoreError('URL unduhan file tidak tersedia.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ctrl.signal });
    if (!res.ok) throw new StoreError(`File Drive membalas status ${res.status}.`);
    const ab = await res.arrayBuffer();
    return Buffer.from(ab);
  } catch (err) {
    if (err instanceof StoreError) throw err;
    if (err && err.name === 'AbortError') throw new StoreError('Unduhan file Drive terlalu lama (waktu habis).', 504);
    throw new StoreError('File Drive tidak dapat diunduh.');
  } finally {
    clearTimeout(timer);
  }
}

/* ----------------------------------------------------------- tag deskripsi */

function reportTag({ period, kind, generatedAt }) {
  return `${REPORT_TAG}|period=${period}|kind=${kind}|generatedAt=${generatedAt}`;
}

function parseReportTag(desc) {
  const s = String(desc || '');
  if (!s.startsWith(`${REPORT_TAG}|`)) return null;
  const out = {};
  for (const part of s.split('|').slice(1)) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  if (!/^\d{4}-\d{2}$/.test(out.period || '')) return null;
  if (out.kind !== 'xlsx' && out.kind !== 'html') return null;
  return out;
}

function reportFileName(period, kind) {
  const name = `KALTECH_Laporan_Bulanan_${period}`;
  return kind === 'xlsx' ? `${name}.xlsx` : `${name}_Presentasi.html`;
}

function listStoredReports(files) {
  const map = new Map();
  for (const f of files || []) {
    const tag = parseReportTag(f.description);
    const id = String(f.id || '').trim();
    if (!tag || !parsePeriod(tag.period) || !id || !tag.generatedAt || !Number.isFinite(Date.parse(tag.generatedAt))) continue;
    const key = `${tag.period}|${tag.generatedAt}`;
    if (!map.has(key)) map.set(key, { period: tag.period, generatedAt: tag.generatedAt, files: {} });
    const entry = map.get(key);
    if (entry.files[tag.kind] && entry.files[tag.kind].id <= id) continue;
    entry.files[tag.kind] = {
      id,
      name: f.name,
      url: f.url || `https://drive.google.com/file/d/${id}/view`,
      size: Number(f.size) || null,
      updatedAt: f.updatedAt || tag.generatedAt || null,
      generatedAt: tag.generatedAt,
    };
  }
  const latest = new Map();
  for (const entry of map.values()) {
    if (!entry.files.xlsx || !entry.files.html) continue;
    const previous = latest.get(entry.period);
    if (!previous || Date.parse(entry.generatedAt) > Date.parse(previous.generatedAt)
      || (Date.parse(entry.generatedAt) === Date.parse(previous.generatedAt) && entry.generatedAt > previous.generatedAt)) {
      latest.set(entry.period, entry);
    }
  }
  return [...latest.values()]
    .map((r) => ({
      period: r.period,
      label: (parsePeriod(r.period) || {}).label || r.period,
      xlsx: r.files.xlsx,
      html: r.files.html,
      generatedAt: r.generatedAt,
    }))
    .sort((a, b) => (a.period < b.period ? 1 : -1));
}

/* ------------------------------------------------------------- orkestrasi */

const reportState = {
  last: settings.getJson('lastMonthlyReport') || null,
  completions: { ...(settings.getJson('monthlyReportCompletions') || {}) },
};
if (reportState.last && reportState.last.ok && parsePeriod(reportState.last.period)) {
  reportState.completions[reportState.last.period] = reportState.last;
}

function saveReportState(v) {
  reportState.last = v;
  settings.set('lastMonthlyReport', v);
  if (v.ok) reportState.completions[v.period] = v;
  settings.set('monthlyReportCompletions', reportState.completions);
}

function logoDataUri() {
  try {
    const p = path.join(__dirname, 'public', 'assets', 'logo.jpeg');
    return `data:image/jpeg;base64,${fs.readFileSync(p).toString('base64')}`;
  } catch {
    return '';
  }
}

let reportRunning = null;

async function generateMonthlyReport(periodInput, opts = {}) {
  const p = parsePeriod(periodInput);
  if (!p) throw new Error('Periode laporan tidak valid (format YYYY-MM).');
  if (reportRunning) throw Object.assign(new Error('Laporan sedang dibuat. Tunggu sebentar.'), { status: 409 });
  reportRunning = p.period;
  const startedAt = new Date().toISOString();
  try {
    if (!sheets.status().ok) throw Object.assign(new Error('Data Google Sheet belum siap. Coba lagi setelah sinkronisasi selesai.'), { status: 503 });
    const report = computeMonthlyReport(p.period, { generatedBy: opts.generatedBy || 'C.E.O' });
    const generatedAt = report.generatedAt;
    const xlsxBuf = buildReportWorkbook(report);
    const html = buildPresentationHtml(report, { logoDataUri: logoDataUri() });

    const existing = await storeList();
    const samePeriod = existing.filter((f) => {
      const t = parseReportTag(f.description);
      return t && t.period === p.period;
    });

    const xlsxFile = await storeAdd({
      name: reportFileName(p.period, 'xlsx'),
      base64: xlsxBuf.toString('base64'),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      description: reportTag({ period: p.period, kind: 'xlsx', generatedAt }),
    });
    const htmlFile = await storeAdd({
      name: reportFileName(p.period, 'html'),
      base64: Buffer.from(html, 'utf8').toString('base64'),
      mimeType: 'text/html',
      description: reportTag({ period: p.period, kind: 'html', generatedAt }),
    });

    // file lama periode yang sama dihapus (konten tidak bisa ditimpa di storage)
    const warnings = [];
    for (const old of samePeriod) {
      if (String(old.id) === xlsxFile.id || String(old.id) === htmlFile.id) continue;
      try {
        await storeDelete(String(old.id));
      } catch (err) {
        const message = (err && err.message) || String(err);
        warnings.push(`Gagal menghapus file lama ${old.id}: ${message}`);
        console.error('[laporan] gagal hapus file lama:', message);
      }
    }

    const res = {
      at: new Date().toISOString(),
      ok: true,
      reason: opts.reason || 'manual',
      period: p.period,
      label: p.label,
      startedAt,
      error: null,
      warnings,
      files: {
        xlsx: { ...xlsxFile, name: reportFileName(p.period, 'xlsx'), size: xlsxBuf.length, generatedAt },
        html: { ...htmlFile, name: reportFileName(p.period, 'html'), size: Buffer.byteLength(html, 'utf8'), generatedAt },
      },
      summary: {
        poValue: report.kpi.poValue, poCount: report.kpi.poCount, achievement: report.kpi.achievement,
      },
    };
    saveReportState(res);
    console.log(`[laporan] laporan bulanan ${p.period} dibuat & disimpan ke Drive (${xlsxBuf.length} B xlsx, ${Buffer.byteLength(html)} B html)`);
    return res;
  } catch (err) {
    const res = {
      at: new Date().toISOString(),
      ok: false,
      reason: opts.reason || 'manual',
      period: p.period,
      label: p.label,
      startedAt,
      error: (err && err.message) || 'Gagal membuat laporan bulanan.',
      files: null,
    };
    saveReportState(res);
    console.error('[laporan] gagal membuat laporan bulanan:', res.error);
    if (err && err.status) throw err;
    throw Object.assign(new Error(res.error), { status: 502, last: res });
  } finally {
    reportRunning = null;
  }
}

async function listMonthlyReports() {
  const files = await storeList();
  return listStoredReports(files);
}

async function downloadReportFile(period, kind) {
  const p = parsePeriod(period);
  if (!p) throw Object.assign(new Error('Periode tidak valid.'), { status: 400 });
  const files = await storeList();
  const report = listStoredReports(files).find((r) => r.period === p.period);
  const selected = report && (kind === 'xlsx' || kind === 'html') ? report[kind] : null;
  const hit = selected && files.find((f) => String(f.id || '').trim() === selected.id);
  if (!hit) throw Object.assign(new Error(`Laporan ${kind === 'xlsx' ? 'Excel' : 'presentasi'} periode ${p.label} belum tersedia di Drive.`), { status: 404 });
  const buf = await storeDownload(hit);
  return {
    buffer: buf,
    fileName: reportFileName(p.period, kind),
    mimeType: kind === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/html; charset=utf-8',
  };
}

/* ------------------------------------------------------------- penjadwal */

function reportScheduleText() {
  return `setiap tanggal ${REPORT_DAY} pukul ${pad2(REPORT_HOUR)}.00`;
}

function reportDueCheck(now = new Date()) {
  const day = now.getDate();
  const hour = now.getHours();
  if (day < REPORT_DAY || hour < REPORT_HOUR) return null;
  const target = prevPeriodOf(now);
  const last = reportState.last;
  const completion = reportState.completions[target];
  if ((completion && completion.ok) || (last && last.ok && last.period === target)) return null;
  // gagal untuk target yang sama: coba lagi paling cepat 45 menit
  if (last && !last.ok && last.period === target && last.at && now.getTime() - Date.parse(last.at) < 45 * 60 * 1000) return null;
  return target;
}

function reportsDailyCheck() {
  try {
    if (reportRunning) return;
    if (!sheets.status().ok) return;
    const due = reportDueCheck(new Date());
    if (!due) return;
    generateMonthlyReport(due, { reason: 'otomatis', generatedBy: 'KALTECH Workspace' }).catch((err) => {
      console.error('[laporan] penjadwal gagal:', (err && err.message) || err);
    });
  } catch (err) {
    console.error('[laporan] penjadwal error:', err);
  }
}

function reportStatus() {
  return {
    running: !!reportRunning,
    last: reportState.last,
    schedule: { day: REPORT_DAY, hour: REPORT_HOUR, text: reportScheduleText() },
    storage: 'Google Drive',
  };
}

module.exports = {
  DRIVE_STORE_URL,
  REPORT_DAY,
  REPORT_HOUR,
  parsePeriod,
  prevPeriodOf,
  computeMonthlyReport,
  generateMonthlyReport,
  listMonthlyReports,
  listStoredReports,
  downloadReportFile,
  reportsDailyCheck,
  reportStatus,
  reportScheduleText,
  reportDueCheck,
  storeList,
  storeAdd,
  storeDelete,
  storeDownload,
  parseReportTag,
  reportFileName,
  rp,
  rpShort,
  pctText,
  fmtInt,
  fmtDec,
};
