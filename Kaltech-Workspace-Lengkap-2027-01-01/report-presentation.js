'use strict';

/**
 * Presentasi HTML laporan bulanan KALTECH: satu file mandiri (CSS + JS + SVG
 * tertanam), panggung 16:9, tema navy–emas formal dengan efek visual:
 * partikel kanvas, aurora, sorot kursor, transisi slide blur/scale, animasi
 * grafik SVG, dan angka bergulir. Dinavigasi lewat tombol, keyboard, autoplay.
 */

/* ------------------------------------------------------------- format util */

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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
const rpF = (n) => `Rp ${fmtInt(n)}`;
const rpShortF = (n) => {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  if (a >= 1e12) return `Rp ${fmtDec(v / 1e12, 2)} T`;
  if (a >= 1e9) return `Rp ${fmtDec(v / 1e9, 2)} M`;
  if (a >= 1e6) return `Rp ${fmtDec(v / 1e6, 1)} jt`;
  if (a >= 1e3) return `Rp ${fmtDec(v / 1e3, 0)} rb`;
  return rpF(v);
};
const shortNum = (n) => {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  if (a >= 1e12) return `${fmtDec(v / 1e12, 1)} T`;
  if (a >= 1e9) return `${fmtDec(v / 1e9, a >= 1e10 ? 0 : 1)} M`;
  if (a >= 1e6) return `${fmtDec(v / 1e6, a >= 1e7 ? 0 : 1)} jt`;
  if (a >= 1e3) return `${fmtDec(v / 1e3, 0)} rb`;
  return fmtInt(v);
};
const pctF = (n, d = 1) => (n == null || !Number.isFinite(Number(n)) ? '—' : `${fmtDec(n, d)}%`);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const niceMax = (max) => {
  if (!(max > 0)) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = 10 ** exp;
  const f = max / base;
  const nice = f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * base;
};
const fmtDate = (iso) => {
  try {
    const d = new Date(iso);
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}.${p(d.getMinutes())} WITA`;
  } catch {
    return String(iso || '');
  }
};
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
const sumBy = (arr, fn) => arr.reduce((a, r) => a + (Number(fn(r)) || 0), 0);

/* ------------------------------------------------------------------- warna */

const PAL = ['#e8c56b', '#58a6ff', '#37d39a', '#b07cff', '#ff8a5c', '#ff6b9d', '#4fd1c5', '#94a3b8'];

/* ----------------------------------------------------- komponen SVG & HTML */

function donutSvg(items, { size = 240, r = 84, sw = 30, center = '' } = {}) {
  const total = items.reduce((a, i) => a + Math.max(0, Number(i.value) || 0), 0);
  const cx = size / 2;
  const cy = size / 2;
  let cum = 0;
  const segs = (total > 0 ? items.filter((i) => i.value > 0) : []).map((it, idx) => {
    const frac = (Number(it.value) || 0) / total;
    const s = `<circle class="dseg" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${sw}" pathLength="100" stroke-dasharray="${(frac * 100).toFixed(2)} ${(100 - frac * 100).toFixed(2)}" stroke-dashoffset="${(-cum * 100).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" style="--gd:${(0.25 + idx * 0.14).toFixed(2)}s"/>`;
    cum += frac;
    return s;
  }).join('');
  return `<div class="donut" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="${sw}"/>
      ${segs}
    </svg>
    <div class="donut-c">${center}</div>
  </div>`;
}

function gaugeSvg(pctVal, { size = 150 } = {}) {
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2;
  const v = pctVal == null ? 0 : clamp(pctVal, 0, 100);
  const col = pctVal == null ? '#64748b' : v >= 100 ? '#37d39a' : v >= 75 ? '#e8c56b' : '#ff8a5c';
  const center = pctVal == null
    ? '<span class="gauge-val">—</span>'
    : `<span class="gauge-val num" data-to="${v}" data-kind="pct" data-dec="1">${pctF(pctVal)}</span>`;
  return `<div class="gauge" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="11"/>
      <circle class="dseg" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="11" stroke-linecap="round" pathLength="100" stroke-dasharray="${v.toFixed(1)} 100" transform="rotate(-90 ${cx} ${cy})" style="--gd:.35s;filter:drop-shadow(0 0 6px ${col}88)"/>
    </svg>
    ${center}
  </div>`;
}

function vbarsSvg(items, { height = 250 } = {}) {
  if (!items.length) return '<div class="empty">Belum ada data pada periode ini.</div>';
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<div class="vbars" style="height:${height}px">${items.map((it, i) => `
    <div class="vb">
      <div class="vb-val">${esc(it.valueText != null ? it.valueText : it.value)}</div>
      <div class="vb-col"><i class="vgrow" style="height:${Math.max(3, (it.value / max) * 100).toFixed(1)}%;--gd:${(0.3 + i * 0.09).toFixed(2)}s;background:linear-gradient(180deg,${it.color || '#58a6ff'},${it.color || '#58a6ff'}55)"></i></div>
      <div class="vb-lbl">${esc(it.label)}</div>
    </div>`).join('')}</div>`;
}

/* ------------------------------------------------------------ slide-slide */

function slideCover(report, logo) {
  return `<section class="slide cover" data-dur="9000">
    <div class="cov-ring r" style="--i:0"><div class="logo-plate"><img src="${logo}" alt="KALTECH" class="cov-logo"></div></div>
    <div class="kicker r" style="--i:1">Laporan Resmi Bulanan</div>
    <h1 class="cov-title r" style="--i:2">${esc(report.label)}</h1>
    <div class="cov-sub r" style="--i:3">${esc(report.company)}</div>
    <div class="cov-meta r" style="--i:4">
      <span>Disusun ${esc(fmtDate(report.generatedAt))}</span>
      <i></i><span>${esc(report.generatedBy)}</span>
      <i></i><span>Dokumen internal · akses C.E.O</span>
    </div>
  </section>`;
}

function slideExec(report) {
  const k = report.kpi;
  const avgPerPo = k.poCount > 0 ? k.poValue / k.poCount : 0;
  const mom = k.momPct;
  const momChip = mom == null
    ? `<span class="chip">${esc(report.prevLabel ? `vs ${report.prevLabel}` : 'vs bulan lalu')}: —</span>`
    : `<span class="chip ${mom >= 0 ? 'up' : 'down'}">${mom >= 0 ? '▲' : '▼'} ${esc(pctF(Math.abs(mom)))} vs bulan lalu</span>`;
  const gm = k.grossMargin;
  const hl = report.highlights.slice(0, 5);
  const ytd = k.ytdAchievement;
  return `<section class="slide" data-dur="14000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Ringkasan Eksekutif</div>
      <h2>${esc(report.label)} dalam Angka</h2>
      <div class="sub">Realisasi penjualan, capaian target, dan sorotan utama periode ${esc(report.label)}</div>
    </div>
    <div class="kpi-row">
      <div class="card kpi r" style="--i:1">
        <div class="kpi-label">Realisasi PO</div>
        <div class="kpi-value gold"><span class="num" data-to="${k.poValue}" data-kind="rp">${esc(rpF(k.poValue))}</span></div>
        <div class="kpi-sub">${k.poCount} PO valid · rata-rata ${esc(rpShortF(avgPerPo))} per PO</div>
        <div class="kpi-foot">${momChip}</div>
      </div>
      <div class="card kpi r" style="--i:2">
        <div class="kpi-label">Capaian Target Bulanan</div>
        <div class="kpi-gauge">${gaugeSvg(k.achievement, { size: 132 })}</div>
        <div class="kpi-sub">Target ${esc(rpShortF(k.targetMonthly))} / bulan</div>
      </div>
      <div class="card kpi r" style="--i:3">
        <div class="kpi-label">Gross Margin</div>
        <div class="kpi-value">${gm == null ? '—' : `<span class="num" data-to="${gm}" data-kind="pct" data-dec="1">${esc(pctF(gm))}</span>`}</div>
        <div class="kpi-sub">${k.grossProfit != null ? `Laba kotor ${esc(rpShortF(k.grossProfit))} dari ${k.costedCount} PO ber-HPP` : 'HPP belum diisi pada PO bulan ini'}</div>
      </div>
      <div class="card kpi r" style="--i:4">
        <div class="kpi-label">Piutang &amp; Jatuh Tempo</div>
        <div class="kpi-value">${esc(rpShortF(k.receivableTotal))}</div>
        <div class="kpi-sub">${k.overdueCount > 0 ? `<span class="red">${k.overdueCount} invoice jatuh tempo · ${esc(rpShortF(k.overdueValue))}</span>` : 'Tidak ada invoice jatuh tempo'}</div>
        <div class="kpi-foot"><span class="chip">Koleksi bulan ini: ${esc(pctF(k.collectionPct))}</span></div>
      </div>
    </div>
    <div class="exec-grid">
      <div class="card pad r" style="--i:5">
        <div class="card-title">Capaian Target Tahunan <span>Januari – ${esc(report.label)}</span></div>
        <div class="ytd-nums">
          <div><small>Realisasi YTD</small><b>${esc(rpF(k.poYtdValue))}</b></div>
          <div><small>Target YTD</small><b>${k.ytdTarget > 0 ? esc(rpF(k.ytdTarget)) : '—'}</b></div>
          <div class="ytd-pct"><small>Capaian YTD</small><b>${esc(pctF(ytd))}</b></div>
        </div>
        <div class="prog"><i class="grow" style="width:${ytd == null ? 0 : clamp(ytd, 0, 100).toFixed(1)}%;--gd:.5s"></i></div>
        <div class="prog-note">${k.targetAnnual > 0 ? `Target tahunan ${esc(rpF(k.targetAnnual))} · ${k.poYtdCount} PO kumulatif` : 'Target tahunan belum ditetapkan di Master Data'}</div>
      </div>
      <div class="card pad r" style="--i:6">
        <div class="card-title">Sorotan Bulan Ini</div>
        <div class="hl-list">
          ${hl.length ? hl.map((h) => `<div class="hl"><div class="hl-t">${esc(h.title)}</div><div class="hl-v">${esc(h.value)}</div><div class="hl-n">${esc(h.note)}</div></div>`).join('')
            : '<div class="empty">Belum ada transaksi pada periode ini.</div>'}
        </div>
      </div>
    </div>
  </section>`;
}

function slideTrend(report) {
  const tr = report.trend;
  const W = 1380, H = 430;
  const x0 = 78, x1 = 1352, y0 = 30, y1 = 350;
  const n = tr.length;
  const maxPo = Math.max(0, ...tr.map((t) => t.poValue));
  const ymax = niceMax(Math.max(maxPo, report.kpi.targetMonthly || 0) * 1.08);
  const X = (i) => x0 + (i * (x1 - x0)) / (n - 1);
  const Y = (v) => y1 - (clamp(v, 0, ymax) / ymax) * (y1 - y0);
  const pts = tr.map((t, i) => ({ x: X(i), y: Y(t.poValue), t }));
  const linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${x1},${y1} L${x0},${y1} Z`;
  const tgtY = Y(report.kpi.targetMonthly || 0);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = y1 - f * (y1 - y0);
    return `<line x1="${x0}" x2="${x1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${f === 0 ? 0.22 : 0.07})" stroke-width="1"/>
      <text x="${x0 - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="ax">${esc(f === 0 ? '0' : shortNum(f * ymax))}</text>`;
  }).join('');
  const xlabels = tr.map((t, i) => `<text x="${X(i).toFixed(1)}" y="${y1 + 26}" text-anchor="middle" class="ax ${t.current ? 'cur' : ''} ${t.future ? 'fut' : ''}">${esc(t.label)}</text>`).join('');
  const dots = tr.map((t, i) => {
    if (t.future) return '';
    const p = pts[i];
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${t.current ? 6.5 : 3.6}" fill="${t.current ? '#e8c56b' : '#0b2545'}" stroke="${t.current ? '#fff' : '#58a6ff'}" stroke-width="${t.current ? 2 : 2}"/>`;
  }).join('');
  const cur = tr.find((t) => t.current);
  const curPt = pts.find((p) => p.t.current);
  const curTag = cur && curPt ? `<g class="tag">
      <rect x="${(curPt.x - 74).toFixed(1)}" y="${Math.max(6, curPt.y - 46).toFixed(1)}" width="148" height="30" rx="8" fill="rgba(232,197,107,.16)" stroke="rgba(232,197,107,.6)"/>
      <text x="${curPt.x.toFixed(1)}" y="${(Math.max(6, curPt.y - 46) + 20).toFixed(1)}" text-anchor="middle" class="tag-t">${esc(rpShortF(cur.poValue))}</text>
    </g>` : '';
  const targetLine = report.kpi.targetMonthly > 0
    ? `<line x1="${x0}" x2="${x1}" y1="${tgtY.toFixed(1)}" y2="${tgtY.toFixed(1)}" stroke="#e8c56b" stroke-width="2" stroke-dasharray="8 7" opacity=".85"/>
       <text x="${x1 - 4}" y="${(tgtY - 9).toFixed(1)}" text-anchor="end" class="ax gold">Target bulanan ${esc(shortNum(report.kpi.targetMonthly))}</text>`
    : '';
  const nonFuture = tr.filter((t) => !t.future);
  const best = nonFuture.slice().sort((a, b) => b.poValue - a.poValue)[0];
  const avg = nonFuture.length ? report.kpi.poYtdValue / report.kpi.poYtdValue && report.month > 0 ? report.kpi.poYtdValue / report.month : 0 : 0;
  const k = report.kpi;
  return `<section class="slide" data-dur="13000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Tren Kinerja</div>
      <h2>Realisasi PO Sepanjang ${report.year}</h2>
      <div class="sub">Perbandingan realisasi PO valid terhadap target bulanan ${esc(rpShortF(k.targetMonthly))}</div>
    </div>
    <div class="card pad chart-card r" style="--i:1">
      <svg class="trend" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#58a6ff" stop-opacity=".42"/>
            <stop offset="100%" stop-color="#58a6ff" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="lineG" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#8cc8ff"/>
            <stop offset="100%" stop-color="#e8c56b"/>
          </linearGradient>
        </defs>
        ${grid}${xlabels}${targetLine}
        <path d="${areaPath}" fill="url(#areaG)" class="area"/>
        <path d="${linePath}" fill="none" stroke="url(#lineG)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" pathLength="1" class="draw"/>
        ${dots}${curTag}
      </svg>
    </div>
    <div class="stat-row">
      <div class="card stat r" style="--i:2"><small>Rata-rata realisasi bulanan</small><b>${esc(rpShortF(avg))}</b><span>Januari – ${esc(report.label)}</span></div>
      <div class="card stat r" style="--i:3"><small>Bulan terbaik</small><b>${best && best.poValue > 0 ? `${esc(best.labelFull)}` : '—'}</b><span>${best && best.poValue > 0 ? `${esc(rpF(best.poValue))} dari ${best.poCount} PO` : 'Belum ada PO'}</span></div>
      <div class="card stat r" style="--i:4"><small>Nilai penawaran bulan ini</small><b>${esc(rpShortF(k.quoteValue))}</b><span>${k.quoteCount} penawaran · win rate ${esc(pctF(k.winRate))}</span></div>
      <div class="card stat r" style="--i:5"><small>Aktivitas bulan ini</small><b>${esc(fmtInt(k.activityCount))} aktivitas</b><span>${k.visitCount} kunjungan customer</span></div>
    </div>
  </section>`;
}

function slideSales(report) {
  const list = report.sales.slice(0, 7);
  const max = Math.max(1, ...list.map((s) => s.poValue));
  const top = report.sales[0];
  const bars = list.length ? list.map((s, i) => {
    const w = Math.max(4, (s.poValue / max) * 100);
    const col = i === 0 ? 'linear-gradient(90deg,#c9a227,#f0d58a)' : 'linear-gradient(90deg,#1f4e9c,#58a6ff)';
    return `<div class="hbar r" style="--i:${i + 2}">
      <div class="rk">${s.rank}</div>
      <div class="hb-main">
        <div class="hb-top"><b>${esc(s.name)}</b><span class="hb-val">${esc(rpShortF(s.poValue))}</span></div>
        <div class="hb-track"><i class="grow" style="width:${w.toFixed(1)}%;--gd:${(0.25 + i * 0.1).toFixed(2)}s;background:${col}"></i></div>
        <div class="hb-sub">${s.poCount} PO · ${esc(pctF(s.sharePct))} kontribusi${s.achievement != null ? ` · capaian ${esc(pctF(s.achievement))}` : ''}</div>
      </div>
    </div>`;
  }).join('') : '<div class="empty">Belum ada aktivitas sales pada periode ini.</div>';

  const spotlight = top ? `<div class="spot r" style="--i:9">
      <div class="spot-ava">${esc(initials(top.name))}</div>
      <div class="spot-name">${esc(top.name)}</div>
      <div class="spot-lbl">Sales Teratas ${esc(report.label)}</div>
      <div class="spot-val">${esc(rpF(top.poValue))}</div>
      <div class="spot-chips">
        <span class="chip">${top.poCount} PO</span>
        ${top.achievement != null ? `<span class="chip ${top.achievement >= 100 ? 'up' : ''}">Capaian ${esc(pctF(top.achievement))}</span>` : ''}
        <span class="chip">${top.quotesWon} penawaran won</span>
        <span class="chip">${top.visits} kunjungan</span>
      </div>
      ${report.sales.length > 1 ? `<div class="spot-rest">${report.sales.slice(1, 4).map((s) => `<div><span>${esc(s.name)}</span><b>${esc(rpShortF(s.poValue))}</b></div>`).join('')}</div>` : ''}
    </div>` : '';
  return `<section class="slide" data-dur="13000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Kinerja Sales</div>
      <h2>Kontribusi Penjualan per Sales</h2>
      <div class="sub">Peringkat berdasarkan nilai PO valid pada ${esc(report.label)}</div>
    </div>
    <div class="sales-grid">
      <div class="card pad r" style="--i:1"><div class="bars">${bars}</div></div>
      ${spotlight}
    </div>
  </section>`;
}

function slideSegments(report) {
  const segs = report.segments.filter((s) => s.poValue > 0 || s.quoteValue > 0).slice(0, 8);
  const items = segs.map((s, i) => ({ label: s.name, value: s.poValue, color: PAL[i % PAL.length], raw: s }));
  const total = sumBy(segs, (s) => s.poValue);
  const donut = donutSvg(items, {
    size: 300, r: 104, sw: 34,
    center: `<div class="donut-total">${esc(rpShortF(total))}</div><div class="donut-cap">Nilai PO</div>`,
  });
  const legend = segs.length ? segs.map((s, i) => `<div class="lg r" style="--i:${i + 2}">
      <span class="dotc" style="background:${PAL[i % PAL.length]}"></span>
      <div class="lg-main"><div class="lg-top"><b>${esc(s.name)}</b><span>${esc(rpF(s.poValue))}</span></div>
        <div class="lg-sub">${s.poCount} PO · ${s.quoteCount} penawaran · share <b>${esc(pctF(s.sharePct))}</b></div></div>
    </div>`).join('') : '<div class="empty">Belum ada data segmen pada periode ini.</div>';
  return `<section class="slide" data-dur="12000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Segmen Produk</div>
      <h2>Komposisi Nilai PO per Segmen</h2>
      <div class="sub">Kontribusi tiap segmen terhadap total PO valid ${esc(report.label)}</div>
    </div>
    <div class="seg-grid">
      <div class="card pad seg-donut r" style="--i:1">${donut}</div>
      <div class="card pad seg-legend r" style="--i:2">${legend}</div>
    </div>
  </section>`;
}

function slidePipeline(report) {
  const k = report.kpi;
  const stat = report.quoteStatuses.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  const maxStat = Math.max(1, ...stat.map((s) => s.count));
  const decided = k.quoteWonCount + k.quoteLostCount;
  const winItems = decided > 0
    ? [{ label: 'Won', value: k.quoteWonCount, color: '#37d39a' }, { label: 'Lost', value: k.quoteLostCount, color: '#ff6b6b' }]
    : [];
  const winCenter = (decided > 0
    ? `<div class="donut-total"><span class="num" data-to="${k.winRate || 0}" data-kind="pct" data-dec="1">${esc(pctF(k.winRate))}</span></div>`
    : '<div class="donut-total">—</div>') + '<div class="donut-cap">Win Rate</div>';
  const bars = stat.length ? stat.map((s, i) => `<div class="hbar slim r" style="--i:${i + 1}">
      <div class="hb-main">
        <div class="hb-top"><b>${esc(s.status)}</b><span class="hb-val">${s.count} · ${esc(rpShortF(s.value))}</span></div>
        <div class="hb-track"><i class="grow" style="width:${Math.max(4, (s.count / maxStat) * 100).toFixed(1)}%;--gd:${(0.2 + i * 0.07).toFixed(2)}s;background:linear-gradient(90deg,#1f4e9c,#58a6ff)"></i></div>
      </div>
    </div>`).join('') : '<div class="empty">Belum ada penawaran pada periode ini.</div>';
  const fun = report.funnel.filter((f) => f.count > 0);
  const maxF = Math.max(1, ...fun.map((f) => f.count));
  const funnel = fun.length ? fun.map((f, i) => `<div class="fn r" style="--i:${i + 1}">
      <div class="fn-top"><b>${esc(f.stage)}</b><span>${f.count} · ${esc(rpShortF(f.value))}</span></div>
      <div class="hb-track"><i class="grow" style="width:${Math.max(5, (f.count / maxF) * 100).toFixed(1)}%;--gd:${(0.3 + i * 0.08).toFixed(2)}s;background:linear-gradient(90deg,#6d28d9,#b07cff)"></i></div>
    </div>`).join('') : '<div class="empty">Belum ada opportunity pada periode ini.</div>';
  return `<section class="slide" data-dur="13000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Pipeline Penawaran</div>
      <h2>Penawaran &amp; Peluang ${esc(report.label)}</h2>
      <div class="sub">${k.quoteCount} penawaran senilai ${esc(rpShortF(k.quoteValue))} · ${k.oppCount} opportunity senilai ${esc(rpShortF(k.oppValue))}</div>
    </div>
    <div class="pipe-grid">
      <div class="card pad r" style="--i:1">
        <div class="card-title">Win Rate Penawaran</div>
        <div class="win-wrap">
          ${donutSvg(winItems, { size: 190, r: 72, sw: 24, center: winCenter })}
          <div class="win-side">
            <div class="wrow"><span class="dotc" style="background:#37d39a"></span>Won <b>${k.quoteWonCount}</b><i>${esc(rpShortF(k.quoteWonValue))}</i></div>
            <div class="wrow"><span class="dotc" style="background:#ff6b6b"></span>Lost <b>${k.quoteLostCount}</b><i>${esc(rpShortF(k.quoteLostValue))}</i></div>
            <div class="wrow"><span class="dotc" style="background:#58a6ff"></span>Terbuka <b>${k.openQuoteCount}</b><i>${esc(rpShortF(k.openQuoteValue))}</i></div>
          </div>
        </div>
      </div>
      <div class="card pad r" style="--i:2">
        <div class="card-title">Penawaran per Status <span>${k.quoteCount} penawaran</span></div>
        <div class="bars">${bars}</div>
      </div>
      <div class="card pad r" style="--i:3">
        <div class="card-title">Funnel Opportunity <span>Weighted ${esc(rpShortF(k.oppWeighted))}</span></div>
        <div class="fn-list">${funnel}</div>
        <div class="fn-total"><span>Peluang terbuka</span><b>${esc(rpShortF(k.openOppValue))}</b></div>
      </div>
    </div>
  </section>`;
}

function slideInvoice(report) {
  const m = report.invoices.month;
  const r = report.invoices.receivable;
  const k = report.kpi;
  const items = [{ label: 'Terbayar', value: m.paid, color: '#37d39a' }, { label: 'Outstanding', value: m.outstanding, color: '#e8c56b' }];
  const donut = donutSvg(items, {
    size: 280, r: 96, sw: 32,
    center: `<div class="donut-total">${esc(rpShortF(m.value))}</div><div class="donut-cap">Invoice ${esc(report.labelShort)}</div>`,
  });
  const maxA = Math.max(1, ...r.aging.map((a) => a.value));
  const aging = r.aging.map((a, i) => `<div class="hbar slim r" style="--i:${i + 2}">
      <div class="hb-main">
        <div class="hb-top"><b>${esc(a.label)}</b><span class="hb-val">${esc(rpShortF(a.value))} · ${a.count} inv</span></div>
        <div class="hb-track"><i class="grow" style="width:${a.value > 0 ? Math.max(4, (a.value / maxA) * 100).toFixed(1) : 0}%;--gd:${(0.3 + i * 0.1).toFixed(2)}s;background:${['#58a6ff', '#e8c56b', '#ff8a5c', '#ff6b6b'][i]}"></i></div>
      </div>
    </div>`).join('');
  const recs = report.invoices.topReceivables.slice(0, 3);
  return `<section class="slide" data-dur="13000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Invoice &amp; Piutang</div>
      <h2>Penagihan dan Posisi Piutang</h2>
      <div class="sub">Invoice diterbitkan ${esc(report.label)} serta umur piutang per ${esc(report.end)}</div>
    </div>
    <div class="inv-grid">
      <div class="card pad r" style="--i:1">
        <div class="card-title">Invoice Bulan Ini</div>
        <div class="inv-donut">${donut}</div>
        <div class="inv-legend">
          <div><span class="dotc" style="background:#37d39a"></span>Terbayar <b>${esc(rpShortF(m.paid))}</b></div>
          <div><span class="dotc" style="background:#e8c56b"></span>Outstanding <b>${esc(rpShortF(m.outstanding))}</b></div>
          <div><span class="dotc" style="background:rgba(255,255,255,.2)"></span>Collection <b>${esc(pctF(k.collectionPct))}</b></div>
        </div>
      </div>
      <div class="card pad r" style="--i:2">
        <div class="card-title">Umur Piutang per ${esc(report.end)} <span>Total ${esc(rpShortF(r.total))}</span></div>
        <div class="bars">${aging}</div>
        <div class="alert-box ${r.overdueCount ? 'warn' : 'ok'}">
          <div class="al-t">${r.overdueCount ? `${r.overdueCount} invoice jatuh tempo` : 'Tidak ada invoice jatuh tempo'}</div>
          <div class="al-v">${r.overdueCount ? esc(rpF(r.overdueValue)) : 'Semua piutang dalam batas waktu'}</div>
        </div>
      </div>
      <div class="card pad r" style="--i:3">
        <div class="card-title">Piutang Teratas</div>
        ${recs.length ? recs.map((x, i) => `<div class="rec r" style="--i:${i + 3}">
            <div class="rec-top"><b>${esc(x.invoice_no)}</b><span>${esc(rpShortF(x.outstanding))}</span></div>
            <div class="rec-sub">${esc(x.customer)}</div>
            <div class="rec-meta">${x.overdue ? `<span class="chip down">Terlambat${x.daysLate != null ? ` ${x.daysLate} hari` : ''}</span>` : `<span class="chip">${x.due_date ? `Jatuh tempo ${esc(x.due_date)}` : 'Belum jatuh tempo'}</span>`}</div>
          </div>`).join('') : '<div class="empty">Tidak ada piutang beredar.</div>'}
      </div>
    </div>
  </section>`;
}

function slideActivities(report) {
  const a = report.activities;
  const ratio = a.total > 0 ? (a.visits / a.total) * 100 : null;
  const bars = a.byType.map((t, i) => ({ label: t.type, value: t.count, color: PAL[i % PAL.length] }));
  return `<section class="slide" data-dur="12000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Aktivitas &amp; Kunjungan</div>
      <h2>Aktivitas Harian Sales</h2>
      <div class="sub">${esc(fmtInt(a.total))} aktivitas tercatat pada ${esc(report.label)} dari seluruh tim sales</div>
    </div>
    <div class="act-grid">
      <div class="act-stats">
        <div class="card stat big r" style="--i:1"><small>Total Aktivitas</small><b><span class="num" data-to="${a.total}" data-kind="int">${fmtInt(a.total)}</span></b><span>seluruh jenis aktivitas</span></div>
        <div class="card stat big r" style="--i:2"><small>Kunjungan Customer</small><b><span class="num" data-to="${a.visits}" data-kind="int">${fmtInt(a.visits)}</span></b><span>${esc(pctF(ratio))} dari total aktivitas</span></div>
        <div class="card stat big r" style="--i:3"><small>Customer Baru</small><b><span class="num" data-to="${a.newCustomers}" data-kind="int">${fmtInt(a.newCustomers)}</span></b><span>akuisisi customer baru</span></div>
      </div>
      <div class="card pad r" style="--i:2">
        <div class="card-title">Aktivitas per Jenis <span>${a.byType.length} jenis</span></div>
        ${vbarsSvg(bars, { height: 300 })}
      </div>
    </div>
  </section>`;
}

function slideDelivery(report) {
  const d = report.deliveries;
  const maxC = Math.max(1, ...d.byStage.map((s) => s.count));
  const bars = d.byStage.length ? d.byStage.map((s, i) => `<div class="hbar slim r" style="--i:${i + 1}">
      <div class="hb-main">
        <div class="hb-top"><b>${esc(s.stage)}</b><span class="hb-val">${s.count} proyek · ${esc(rpShortF(s.value))}${s.avgProgress != null ? ` · ${esc(pctF(s.avgProgress, 0))}` : ''}</span></div>
        <div class="hb-track"><i class="grow" style="width:${Math.max(4, (s.count / maxC) * 100).toFixed(1)}%;--gd:${(0.25 + i * 0.09).toFixed(2)}s;background:linear-gradient(90deg,#0f766e,#4fd1c5)"></i></div>
      </div>
    </div>`).join('') : '<div class="empty">Belum ada proyek pada periode ini.</div>';
  const late = d.overdue.slice(0, 4);
  return `<section class="slide" data-dur="12000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Delivery &amp; Project</div>
      <h2>Progres Pengiriman dan Proyek</h2>
      <div class="sub">${d.count} proyek berjadwal/berjalan pada ${esc(report.label)} · ${d.completed} selesai · ${d.overdueCount} terlambat</div>
    </div>
    <div class="del-grid">
      <div class="card pad r" style="--i:1">
        <div class="card-title">Proyek per Tahapan</div>
        <div class="bars">${bars}</div>
      </div>
      <div class="del-side">
        <div class="del-stats">
          <div class="card stat r" style="--i:2"><small>Aktif</small><b>${d.active}</b><span>proyek berjalan</span></div>
          <div class="card stat r" style="--i:3"><small>Selesai</small><b>${d.completed}</b><span>BAST / Completed</span></div>
          <div class="card stat r ${d.overdueCount ? 'bad' : ''}" style="--i:4"><small>Terlambat</small><b>${d.overdueCount}</b><span>lewat target selesai</span></div>
        </div>
        <div class="card pad r" style="--i:5">
          <div class="card-title">Proyek Terlambat <span>${d.overdueCount} proyek</span></div>
          ${late.length ? late.map((x) => `<div class="late"><div><b>${esc(x.po_no)}</b><span>${esc(x.customer)}</span></div><div class="late-r"><i>${esc(x.stage)} · ${esc(pctF(x.progress, 0))}</i><em>+${x.daysLate} hari</em></div></div>`).join('') : '<div class="empty ok-empty">Tidak ada proyek yang melewati target selesai.</div>'}
        </div>
      </div>
    </div>
  </section>`;
}

function slideDeals(report) {
  const top = report.topPo.slice(0, 5);
  const maxC = Math.max(1, ...report.topCustomers.map((c) => c.poValue));
  const rows = top.length ? top.map((p, i) => `<div class="deal r" style="--i:${i + 1}">
      <div class="deal-rank">${i + 1}</div>
      <div class="deal-main">
        <div class="deal-no">${esc(p.po_no)}</div>
        <div class="deal-cust">${esc(p.customer)}</div>
        <div class="deal-meta">${esc(p.category)} · ${esc(p.sales)} · ${esc(p.po_date || '')}</div>
      </div>
      <div class="deal-right">
        <div class="deal-val">${esc(rpF(p.value))}</div>
        <span class="chip">${esc(p.status_delivery)}</span>
      </div>
    </div>`).join('') : '<div class="empty">Belum ada PO pada periode ini.</div>';
  const cust = report.topCustomers.length ? report.topCustomers.map((c, i) => `<div class="cn r" style="--i:${i + 2}">
      <div class="cn-top"><b>${esc(c.customer)}</b><span>${esc(rpShortF(c.poValue))}</span></div>
      <div class="hb-track"><i class="grow" style="width:${Math.max(5, (c.poValue / maxC) * 100).toFixed(1)}%;--gd:${(0.3 + i * 0.08).toFixed(2)}s;background:linear-gradient(90deg,#c9a227,#f0d58a)"></i></div>
      <div class="cn-sub">${c.poCount} PO · ${esc(pctF(c.sharePct))} dari total nilai PO</div>
    </div>`).join('') : '<div class="empty">Belum ada data customer.</div>';
  return `<section class="slide" data-dur="13000">
    <div class="s-head r" style="--i:0">
      <div class="kicker">Transaksi Utama</div>
      <h2>PO Terbesar &amp; Customer Kunci</h2>
      <div class="sub">Transaksi bernilai tertinggi pada ${esc(report.label)}</div>
    </div>
    <div class="deal-grid">
      <div class="card pad r" style="--i:1"><div class="deal-list">${rows}</div></div>
      <div class="card pad r" style="--i:2">
        <div class="card-title">Customer dengan Nilai PO Terbesar</div>
        <div class="cn-list">${cust}</div>
      </div>
    </div>
  </section>`;
}

function slideClosing(report, logo) {
  return `<section class="slide closing" data-dur="10000">
    <div class="close-logo r" style="--i:0"><div class="logo-plate"><img src="${logo}" alt="KALTECH" class="close-img"></div></div>
    <div class="kicker r" style="--i:1">Laporan Resmi Bulanan</div>
    <h2 class="close-title r" style="--i:2">${esc(report.label)}</h2>
    <div class="close-sub r" style="--i:3">${esc(report.company)}</div>
    <div class="close-line r" style="--i:4"></div>
    <div class="close-note r" style="--i:5">Disusun otomatis oleh KALTECH Workspace · ${esc(fmtDate(report.generatedAt))}</div>
    <div class="close-note r" style="--i:6">Disimpan di Google Drive · akses khusus C.E.O · Sumber data: Google Spreadsheet KALTECH Workspace</div>
  </section>`;
}

/* ------------------------------------------------------------------- CSS */

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;overflow:hidden;background:#050d1a;color:#f2f6fb;font-family:'Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased}
#bg{position:fixed;inset:0;overflow:hidden;background:radial-gradient(1200px 700px at 78% -10%,#12365f 0%,transparent 60%),radial-gradient(900px 620px at 6% 108%,#0f2f55 0%,transparent 58%),linear-gradient(160deg,#050d1a 0%,#071a33 55%,#040a14 100%)}
#fx{position:absolute;inset:0;width:100%;height:100%}
.aurora{position:absolute;border-radius:50%;filter:blur(80px);opacity:.5;mix-blend-mode:screen;animation:drift 28s ease-in-out infinite alternate}
.a1{width:720px;height:720px;left:-200px;top:-240px;background:radial-gradient(circle,#1d4f8f 0%,transparent 66%)}
.a2{width:600px;height:600px;right:-160px;bottom:-200px;background:radial-gradient(circle,#7a5c1e 0%,transparent 66%);animation-duration:34s;animation-delay:-9s}
.a3{width:460px;height:460px;left:40%;top:55%;background:radial-gradient(circle,#0e6b63 0%,transparent 66%);opacity:.32;animation-duration:40s;animation-delay:-16s}
@keyframes drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(80px,46px,0) scale(1.16)}}
#spot{position:absolute;inset:0;background:radial-gradient(640px circle at var(--mx,52%) var(--my,38%),rgba(232,197,107,.11),rgba(88,166,255,.05) 42%,transparent 66%);pointer-events:none}
.vignette{position:absolute;inset:0;background:radial-gradient(1500px 860px at 50% 46%,transparent 52%,rgba(2,6,12,.6) 100%);pointer-events:none}
#deck{position:fixed;left:50%;top:50%;width:1600px;height:900px;transform:translate(-50%,-50%) scale(var(--s,1));transform-origin:center center;overflow:hidden}
#topbar{position:absolute;left:0;right:0;top:0;height:64px;display:flex;align-items:center;gap:14px;padding:0 44px;z-index:20}
#topbar .brand{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.06);border:1px solid rgba(216,180,90,.28);border-radius:12px;padding:6px 12px 6px 7px}
#topbar .brand img{height:30px;width:auto;display:block;border-radius:6px;background:#fff;padding:2px 5px}
#topbar .brand span{font-size:12.5px;letter-spacing:.22em;text-transform:uppercase;color:#e8c56b;font-weight:600}
#topbar .ttl{font-size:13px;letter-spacing:.08em;color:#8ea6bf}
#pbar-wrap{position:absolute;left:0;right:0;top:0;height:3px;background:rgba(255,255,255,.06);z-index:30}
#pbar{display:block;height:100%;width:0;background:linear-gradient(90deg,#58a6ff,#e8c56b);box-shadow:0 0 12px rgba(232,197,107,.75)}
#controls{position:absolute;left:0;right:0;bottom:0;height:64px;display:flex;align-items:center;justify-content:center;gap:12px;z-index:25}
#controls button{appearance:none;border:1px solid rgba(216,180,90,.34);background:rgba(255,255,255,.05);color:#e8c56b;width:38px;height:38px;border-radius:50%;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:all .2s ease;font-family:inherit;line-height:1}
#controls button:hover{background:#e8c56b;color:#081527;border-color:#e8c56b;box-shadow:0 0 18px rgba(232,197,107,.5)}
#controls button:focus-visible{outline:2px solid #58a6ff;outline-offset:2px}
#dots{display:flex;align-items:center;gap:7px;margin:0 8px}
.dot{appearance:none;border:none;padding:0;width:8px;height:8px;border-radius:99px;background:rgba(255,255,255,.22);cursor:pointer;transition:all .35s ease}
.dot.on{width:26px;background:linear-gradient(90deg,#58a6ff,#e8c56b);box-shadow:0 0 10px rgba(232,197,107,.6)}
#counter{font-size:12.5px;letter-spacing:.14em;color:#8ea6bf;min-width:62px;text-align:center;font-variant-numeric:tabular-nums}
#hint{position:absolute;right:40px;bottom:22px;font-size:11px;letter-spacing:.1em;color:rgba(142,166,191,.55);z-index:25}

.slide{position:absolute;left:0;right:0;top:64px;bottom:64px;padding:30px 76px 20px;display:flex;flex-direction:column;justify-content:center;opacity:0;visibility:hidden;transform:translateY(20px) scale(.986);filter:blur(12px);transition:opacity .6s ease,transform .8s cubic-bezier(.2,.75,.2,1),filter .6s ease,visibility 0s linear .8s;pointer-events:none;will-change:opacity,transform,filter}
.slide.active{opacity:1;visibility:visible;transform:none;filter:none;transition:opacity .6s ease .06s,transform .8s cubic-bezier(.2,.75,.2,1) .06s,filter .6s ease .06s,visibility 0s;pointer-events:auto}
.r{opacity:0;transform:translateY(26px);filter:blur(7px);transition:opacity .75s ease,transform .85s cubic-bezier(.16,1,.3,1),filter .75s ease}
.slide.active .r{opacity:1;transform:none;filter:none;transition-delay:calc(var(--i,0)*85ms + 140ms)}
.s-head{position:relative;margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid rgba(216,180,90,.18)}
.s-head::after{content:'';position:absolute;left:0;bottom:-1px;width:86px;height:2px;background:linear-gradient(90deg,#e8c56b,transparent)}
.kicker{font-size:12.5px;letter-spacing:.34em;text-transform:uppercase;color:#e8c56b;font-weight:600}
.s-head h2{font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:42px;line-height:1.12;margin:7px 0 5px;color:#fff;letter-spacing:.005em}
.s-head .sub{color:#93a9c0;font-size:15px}
.card{background:linear-gradient(165deg,rgba(255,255,255,.068),rgba(255,255,255,.018));border:1px solid rgba(216,180,90,.20);border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.36),inset 0 1px 0 rgba(255,255,255,.06);position:relative;overflow:hidden}
.card::before{content:'';position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(232,197,107,.55),transparent);opacity:.7}
.pad{padding:20px 24px}
.card-title{font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:#c8d6e6;font-weight:600;margin-bottom:14px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.card-title span{font-size:12px;letter-spacing:.04em;text-transform:none;color:#7f96af;font-weight:400}
.empty{padding:26px 8px;color:#7f96af;font-size:14px}
.red{color:#ff8a8a}
.gold{color:#e8c56b}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;letter-spacing:.04em;padding:4px 10px;border-radius:99px;background:rgba(88,166,255,.12);border:1px solid rgba(88,166,255,.32);color:#a9d0ff;white-space:nowrap}
.chip.up{background:rgba(55,211,154,.12);border-color:rgba(55,211,154,.36);color:#7ee9c1}
.chip.down{background:rgba(255,107,107,.12);border-color:rgba(255,107,107,.36);color:#ffa4a4}
.dotc{display:inline-block;width:10px;height:10px;border-radius:50%;flex:none}

/* cover */
.slide.cover{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 90px}
.cover::before{content:'';position:absolute;left:50%;top:50%;width:1100px;height:1100px;margin:-550px 0 0 -550px;border-radius:50%;background:conic-gradient(from 0deg,transparent 0deg,rgba(232,197,107,.10) 60deg,transparent 130deg,rgba(88,166,255,.10) 220deg,transparent 300deg);animation:spin 34s linear infinite;pointer-events:none;filter:blur(6px)}
.cov-ring{position:relative;margin-bottom:40px;z-index:1}
.cov-ring::before{content:'';position:absolute;inset:-24px;border-radius:50%;border:1px dashed rgba(232,197,107,.42);animation:spin 26s linear infinite}
.cov-ring::after{content:'';position:absolute;inset:-48px;border-radius:50%;border:1px solid rgba(88,166,255,.22);animation:ringPulse 4.2s ease-in-out infinite}
.logo-plate{background:#fff;border-radius:22px;padding:14px 20px;box-shadow:0 0 70px rgba(232,197,107,.30),0 18px 50px rgba(0,0,0,.45)}
.cov-logo{display:block;height:92px;width:auto}
.cov-title{font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:128px;line-height:1.02;letter-spacing:-.012em;margin:14px 0 8px;background:linear-gradient(180deg,#ffffff 8%,#f6e2a6 52%,#c9a227 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:#f3d98f;filter:drop-shadow(0 8px 34px rgba(232,197,107,.28));position:relative;z-index:1}
.cov-sub{font-size:23px;letter-spacing:.3em;text-transform:uppercase;color:#dbe6f2;position:relative;z-index:1}
.cov-meta{margin-top:44px;display:flex;align-items:center;gap:16px;font-size:13.5px;letter-spacing:.06em;color:#8ea6bf;position:relative;z-index:1}
.cov-meta i{width:4px;height:4px;border-radius:50%;background:#e8c56b;display:inline-block}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes ringPulse{0%,100%{transform:scale(1);opacity:.7}50%{transform:scale(1.05);opacity:.3}}

/* animasi grafis */
.dseg{animation:none}
.slide.active .dseg{animation:dsegIn 1.1s cubic-bezier(.3,.7,.2,1) both;animation-delay:var(--gd,.3s)}
@keyframes dsegIn{from{stroke-dasharray:0 100}}
.draw{stroke-dasharray:1;stroke-dashoffset:1}
.slide.active .draw{animation:dashIn 2s cubic-bezier(.45,0,.2,1) forwards;animation-delay:.45s}
@keyframes dashIn{to{stroke-dashoffset:0}}
.area{opacity:0}
.slide.active .area{animation:areaIn 1.4s ease forwards;animation-delay:1.1s}
@keyframes areaIn{to{opacity:.9}}
.tag{opacity:0}
.slide.active .tag{animation:tagIn .7s ease forwards;animation-delay:2s}
@keyframes tagIn{to{opacity:1}}
.grow{transform-origin:left center;transform:scaleX(0)}
.slide.active .grow{animation:growX 1s cubic-bezier(.2,.8,.2,1) forwards;animation-delay:var(--gd,.3s)}
@keyframes growX{to{transform:scaleX(1)}}
.vgrow{transform-origin:center bottom;transform:scaleY(0)}
.slide.active .vgrow{animation:growY 1s cubic-bezier(.2,.8,.2,1) forwards;animation-delay:var(--gd,.3s)}
@keyframes growY{to{transform:scaleY(1)}}

/* exec */
.kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.kpi{padding:18px 22px 16px;min-height:196px}
.kpi-label{font-size:11.5px;letter-spacing:.2em;text-transform:uppercase;color:#93a9c0;font-weight:600}
.kpi-value{font-size:33px;font-weight:700;letter-spacing:-.01em;margin-top:10px;line-height:1.15;font-variant-numeric:tabular-nums;white-space:nowrap}
.kpi-value.gold{color:#f0d58a;text-shadow:0 0 26px rgba(232,197,107,.35)}
.kpi-gauge{display:flex;justify-content:center;margin:6px 0 2px}
.kpi-sub{font-size:12.8px;color:#8ea6bf;margin-top:8px;line-height:1.45}
.kpi-foot{margin-top:10px}
.gauge{position:relative}
.gauge svg{display:block}
.gauge-val{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
.exec-grid{display:grid;grid-template-columns:1.05fr 1.35fr;gap:18px;margin-top:18px}
.ytd-nums{display:flex;gap:26px;align-items:flex-end;flex-wrap:wrap}
.ytd-nums small{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8ea6bf;margin-bottom:5px}
.ytd-nums b{font-size:21px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
.ytd-nums .ytd-pct b{color:#f0d58a}
.prog{height:12px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin-top:18px;position:relative}
.prog .grow{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#1f4e9c,#58a6ff 55%,#e8c56b);box-shadow:0 0 16px rgba(232,197,107,.45)}
.prog-note{font-size:12.5px;color:#8ea6bf;margin-top:10px}
.hl-list{display:flex;flex-direction:column;gap:10px}
.hl{display:grid;grid-template-columns:150px 1fr;column-gap:14px;align-items:baseline;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.035);border-left:2px solid rgba(232,197,107,.55)}
.hl-t{font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:#93a9c0;font-weight:600;grid-row:span 2}
.hl-v{font-size:17px;font-weight:700;color:#f0d58a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hl-n{font-size:12.3px;color:#93a9c0}

/* trend */
.chart-card{padding:12px 14px 8px}
.trend{width:100%;height:auto;display:block;max-height:394px}
.trend .ax{font-size:13px;fill:#8ea6bf;font-family:'Segoe UI',Arial,sans-serif}
.trend .ax.cur{fill:#f0d58a;font-weight:700}
.trend .ax.fut{fill:rgba(142,166,191,.35)}
.trend .ax.gold{fill:#e8c56b;font-size:12.5px}
.trend .tag-t{font-size:14px;font-weight:700;fill:#f6e2a6;font-family:'Segoe UI',Arial,sans-serif}
.stat-row{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;margin-top:16px}
.stat{padding:15px 20px 14px}
.stat small{display:block;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8ea6bf;font-weight:600;margin-bottom:6px}
.stat b{display:block;font-size:23px;font-weight:700;color:#fff;line-height:1.2;font-variant-numeric:tabular-nums}
.stat span{display:block;font-size:12px;color:#8ea6bf;margin-top:5px;line-height:1.4}
.stat.big{padding:18px 24px}
.stat.big b{font-size:40px;color:#f0d58a}
.card.stat.bad b{color:#ff8a8a}

/* sales */
.sales-grid{display:grid;grid-template-columns:1fr 400px;gap:18px;align-items:stretch}
.bars{display:flex;flex-direction:column;gap:14px}
.hbar{display:flex;gap:14px;align-items:flex-start}
.hbar.slim{gap:0}
.rk{width:34px;height:34px;flex:none;border-radius:10px;background:rgba(88,166,255,.14);border:1px solid rgba(88,166,255,.32);color:#a9d0ff;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;margin-top:2px}
.hbar:first-child .rk{background:rgba(232,197,107,.18);border-color:rgba(232,197,107,.5);color:#f0d58a}
.hb-main{flex:1;min-width:0}
.hb-top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:6px}
.hb-top b{font-size:15.5px;font-weight:600;color:#eef4fb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hb-val{font-size:14px;font-weight:700;color:#f0d58a;white-space:nowrap;font-variant-numeric:tabular-nums}
.hb-track{height:10px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden}
.hb-track .grow{display:block;height:100%;border-radius:99px;box-shadow:0 0 14px rgba(88,166,255,.3)}
.hb-sub{font-size:12px;color:#8ea6bf;margin-top:5px}
.spot{padding:24px;display:flex;flex-direction:column;align-items:center;text-align:center;background:linear-gradient(170deg,rgba(232,197,107,.14),rgba(255,255,255,.02));border:1px solid rgba(232,197,107,.34);border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.36)}
.spot-ava{width:78px;height:78px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f6e2a6,#c9a227);color:#081527;font-weight:800;font-size:27px;display:flex;align-items:center;justify-content:center;box-shadow:0 0 34px rgba(232,197,107,.5);margin-bottom:14px}
.spot-name{font-family:Georgia,serif;font-size:27px;color:#fff}
.spot-lbl{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#e8c56b;margin:6px 0 12px;font-weight:600}
.spot-val{font-size:27px;font-weight:700;color:#f0d58a;margin-bottom:14px;font-variant-numeric:tabular-nums}
.spot-chips{display:flex;flex-wrap:wrap;gap:7px;justify-content:center}
.spot-rest{margin-top:18px;padding-top:14px;border-top:1px solid rgba(255,255,255,.1);width:100%;display:flex;flex-direction:column;gap:8px}
.spot-rest div{display:flex;justify-content:space-between;font-size:13.5px;color:#b9c9da}
.spot-rest b{color:#f0d58a;font-variant-numeric:tabular-nums}

/* segments */
.seg-grid{display:grid;grid-template-columns:480px 1fr;gap:18px;align-items:stretch}
.seg-donut{display:flex;align-items:center;justify-content:center;min-height:430px}
.seg-legend{display:flex;flex-direction:column;justify-content:center;gap:12px}
.donut{position:relative;flex:none}
.donut svg{display:block}
.donut-c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.donut-total{font-size:26px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
.donut-cap{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#93a9c0;margin-top:4px}
.lg{display:flex;gap:12px;align-items:flex-start;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.025)}
.lg-main{flex:1;min-width:0}
.lg-top{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.lg-top b{font-size:15px;color:#eef4fb;font-weight:600}
.lg-top span{font-size:14px;color:#f0d58a;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.lg-sub{font-size:12px;color:#8ea6bf;margin-top:3px}

/* pipeline */
.pipe-grid{display:grid;grid-template-columns:390px 1fr 1fr;gap:18px;align-items:stretch}
.win-wrap{display:flex;align-items:center;gap:18px}
.win-side{display:flex;flex-direction:column;gap:12px;flex:1}
.wrow{display:flex;align-items:center;gap:8px;font-size:13px;color:#a9bbcd}
.wrow b{color:#fff;font-size:15px;margin-left:2px}
.wrow i{margin-left:auto;font-style:normal;color:#f0d58a;font-weight:600;font-size:12.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.fn-list{display:flex;flex-direction:column;gap:12px}
.fn-top{display:flex;justify-content:space-between;gap:10px;margin-bottom:5px;font-size:13.5px}
.fn-top b{color:#eef4fb;font-weight:600}
.fn-top span{color:#c9b2ff;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
.fn-total{display:flex;justify-content:space-between;align-items:baseline;margin-top:16px;padding-top:12px;border-top:1px solid rgba(255,255,255,.1);font-size:13px;color:#a9bbcd}
.fn-total b{font-size:18px;color:#f0d58a}

/* invoice */
.inv-grid{display:grid;grid-template-columns:420px 1fr 1fr;gap:18px;align-items:stretch}
.inv-donut{display:flex;justify-content:center;margin:2px 0 12px}
.inv-legend{display:flex;justify-content:center;gap:18px;font-size:12.5px;color:#a9bbcd;flex-wrap:wrap}
.inv-legend b{color:#fff;margin-left:4px;font-variant-numeric:tabular-nums}
.alert-box{margin-top:16px;padding:12px 16px;border-radius:12px;border:1px solid rgba(55,211,154,.3);background:rgba(55,211,154,.08)}
.alert-box.warn{border-color:rgba(255,107,107,.38);background:rgba(255,107,107,.09)}
.al-t{font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;color:#93a9c0;font-weight:600}
.al-v{font-size:19px;font-weight:700;color:#7ee9c1;margin-top:3px}
.alert-box.warn .al-v{color:#ffa4a4}
.rec{padding:11px 12px;border-radius:11px;background:rgba(255,255,255,.035);margin-bottom:10px}
.rec-top{display:flex;justify-content:space-between;gap:8px;font-size:13.5px}
.rec-top b{color:#eef4fb;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rec-top span{color:#f0d58a;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.rec-sub{font-size:12.5px;color:#b9c9da;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rec-meta{margin-top:6px}

/* activities */
.act-grid{display:grid;grid-template-columns:360px 1fr;gap:18px;align-items:stretch}
.act-stats{display:flex;flex-direction:column;gap:14px}
.act-stats .card{flex:1;display:flex;flex-direction:column;justify-content:center}
.vbars{display:flex;align-items:stretch;gap:10px;padding:6px 4px 0}
.vb{flex:1;display:flex;flex-direction:column;align-items:center;min-width:0}
.vb-val{font-size:14px;font-weight:700;color:#f0d58a;margin-bottom:7px;font-variant-numeric:tabular-nums}
.vb-col{height:200px;display:flex;align-items:flex-end;justify-content:center;width:100%}
.vgrow{display:block;width:64%;max-width:58px;border-radius:8px 8px 3px 3px;box-shadow:0 0 18px rgba(88,166,255,.2)}
.vb-lbl{font-size:11.5px;color:#a9bbcd;text-align:center;margin-top:9px;line-height:1.3;height:34px;overflow:hidden}

/* delivery */
.del-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:stretch}
.del-side{display:flex;flex-direction:column;gap:14px}
.del-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.late{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:13px}
.late:last-child{border-bottom:none}
.late b{color:#eef4fb;font-weight:600;margin-right:8px}
.late span{color:#8ea6bf}
.late-r{text-align:right;white-space:nowrap}
.late-r i{display:block;font-style:normal;color:#a9bbcd;font-size:12px}
.late-r em{display:block;font-style:normal;color:#ff9b9b;font-weight:700;font-size:12.5px;margin-top:2px}
.ok-empty{color:#7ee9c1}

/* deals */
.deal-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:18px;align-items:stretch}
.deal-list{display:flex;flex-direction:column;gap:10px}
.deal{display:flex;gap:14px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.032);border-left:2px solid rgba(232,197,107,.5)}
.deal-rank{font-family:Georgia,serif;font-size:26px;color:#e8c56b;width:30px;text-align:center;flex:none}
.deal-main{flex:1;min-width:0}
.deal-no{font-size:15px;font-weight:700;color:#eef4fb}
.deal-cust{font-size:13.5px;color:#c4d3e3;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.deal-meta{font-size:11.8px;color:#8ea6bf;margin-top:2px}
.deal-right{text-align:right;flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.deal-val{font-size:17px;font-weight:700;color:#f0d58a;font-variant-numeric:tabular-nums;white-space:nowrap}
.cn-list{display:flex;flex-direction:column;gap:16px}
.cn-top{display:flex;justify-content:space-between;gap:10px;align-items:baseline;margin-bottom:6px}
.cn-top b{font-size:14px;color:#eef4fb;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cn-top span{font-size:14px;color:#f0d58a;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.cn-sub{font-size:11.8px;color:#8ea6bf;margin-top:5px}

/* closing */
.slide.closing{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.close-logo{margin-bottom:30px}
.close-img{display:block;height:74px;width:auto}
.close-title{font-family:Georgia,serif;font-weight:400;font-size:80px;line-height:1.05;margin:12px 0 8px;background:linear-gradient(180deg,#fff 10%,#f6e2a6 55%,#c9a227 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:#f3d98f}
.close-sub{font-size:19px;letter-spacing:.28em;text-transform:uppercase;color:#dbe6f2}
.close-line{width:130px;height:1px;margin:28px auto;background:linear-gradient(90deg,transparent,#e8c56b,transparent)}
.close-note{font-size:13.5px;color:#8ea6bf;letter-spacing:.04em;line-height:1.9}
@media (prefers-reduced-motion: reduce){
  .aurora,.cover::before,.cov-ring::before,.cov-ring::after{animation:none}
  .slide,.r{transition:none}
  .slide.active .dseg,.slide.active .draw,.slide.active .grow,.slide.active .vgrow,.slide.active .area,.slide.active .tag{animation:none;stroke-dashoffset:0;transform:none;opacity:1}
  .slide.active .draw{stroke-dashoffset:0}
  .area{opacity:.9}
  .tag{opacity:1}
}
`;

/* -------------------------------------------------------------- runtime JS */

const RUNTIME = `(function(){
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var total = slides.length;
  var idx = -1, playing = true, timer = 0;
  var dotsEl = document.getElementById('dots');
  var counterEl = document.getElementById('counter');
  var barEl = document.getElementById('pbar');
  var btnPlay = document.getElementById('btn-play');
  var btnFs = document.getElementById('btn-fs');
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function fmtInt(v){ var s = Math.round(Math.abs(v)).toString().replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.'); return (v < 0 ? '-' : '') + s; }
  function fmt(v, kind, dec){
    if (kind === 'pct') return v.toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%';
    if (kind === 'rp') return 'Rp ' + fmtInt(v);
    if (kind === 'dec') return v.toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return fmtInt(v);
  }

  function countNums(slide){
    var nums = slide.querySelectorAll('.num');
    for (var i = 0; i < nums.length; i++) (function(el, k){
      var to = parseFloat(el.getAttribute('data-to')) || 0;
      var kind = el.getAttribute('data-kind') || 'int';
      var dec = parseInt(el.getAttribute('data-dec') || '0', 10);
      if (reduce) { el.textContent = fmt(to, kind, dec); return; }
      var t0 = performance.now();
      var dur = 1250 + Math.min(650, k * 110);
      el.textContent = fmt(0, kind, dec);
      function step(t){
        var p = Math.min(1, (t - t0) / dur);
        var e = 1 - Math.pow(1 - p, 4);
        el.textContent = fmt(to * e, kind, dec);
        if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(to, kind, dec);
      }
      requestAnimationFrame(step);
    })(nums[i], i);
  }

  for (var d = 0; d < total; d++) {
    (function(i){
      var b = document.createElement('button');
      b.className = 'dot';
      b.type = 'button';
      b.setAttribute('aria-label', 'Slide ' + (i + 1));
      b.addEventListener('click', function(){ go(i); });
      dotsEl.appendChild(b);
    })(d);
  }
  var dots = dotsEl.children;

  function schedule(){
    clearTimeout(timer);
    var s = slides[idx];
    var dur = parseInt(s.getAttribute('data-dur') || '12000', 10);
    barEl.style.transition = 'none';
    barEl.style.width = '0%';
    void barEl.offsetWidth;
    if (playing) {
      barEl.style.transition = 'width ' + dur + 'ms linear';
      barEl.style.width = '100%';
      timer = setTimeout(function(){ go(idx + 1 >= total ? 0 : idx + 1); }, dur);
    }
  }

  function go(i){
    if (i < 0) i = 0;
    if (i >= total) i = total - 1;
    if (i === idx) return;
    if (idx >= 0) slides[idx].classList.remove('active');
    idx = i;
    var s = slides[idx];
    s.classList.remove('active');
    void s.offsetWidth;
    s.classList.add('active');
    for (var k = 0; k < dots.length; k++) dots[k].className = k === idx ? 'dot on' : 'dot';
    counterEl.textContent = (idx + 1) + ' / ' + total;
    countNums(s);
    schedule();
  }

  function setPlay(v){
    playing = v;
    btnPlay.innerHTML = v ? '&#10073;&#10073;' : '&#9654;';
    btnPlay.title = v ? 'Jeda (P)' : 'Putar (P)';
    if (v) schedule(); else { clearTimeout(timer); barEl.style.transition = 'none'; barEl.style.width = '0%'; }
  }

  document.getElementById('btn-prev').addEventListener('click', function(){ go(idx - 1); });
  document.getElementById('btn-next').addEventListener('click', function(){ go(idx + 1); });
  btnPlay.addEventListener('click', function(){ setPlay(!playing); });
  btnFs.addEventListener('click', function(){
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch (e) {}
  });
  document.addEventListener('keydown', function(e){
    if (e.key === 'ArrowRight' || (e.key === ' ' && !e.shiftKey) || e.key === 'PageDown') { e.preventDefault(); go(idx + 1); }
    else if (e.key === 'ArrowLeft' || (e.key === ' ' && e.shiftKey) || e.key === 'PageUp') { e.preventDefault(); go(idx - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(total - 1); }
    else if (e.key === 'p' || e.key === 'P') { setPlay(!playing); }
    else if (e.key === 'f' || e.key === 'F') { btnFs.click(); }
    else if (e.key === 'Escape' && window.parent !== window) { try { window.parent.postMessage({ kind: 'kt-deck-parent', cmd: 'close' }, '*'); } catch (err) {} }
  });
  window.addEventListener('message', function(ev){
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.kind === 'kt-deck') {
      if (d.cmd === 'next') go(idx + 1);
      else if (d.cmd === 'prev') go(idx - 1);
      else if (d.cmd === 'first') go(0);
      else if (d.cmd === 'play') setPlay(true);
      else if (d.cmd === 'pause') setPlay(false);
      else if (d.cmd === 'fullscreen') btnFs.click();
    }
  });

  function fit(){
    var s = Math.min(window.innerWidth / 1600, window.innerHeight / 900);
    document.getElementById('deck').style.setProperty('--s', String(s));
  }
  fit();
  window.addEventListener('resize', fit);

  window.addEventListener('mousemove', function(e){
    var bg = document.getElementById('bg');
    bg.style.setProperty('--mx', e.clientX + 'px');
    bg.style.setProperty('--my', e.clientY + 'px');
  });

  var cv = document.getElementById('fx');
  var cx = cv ? cv.getContext('2d') : null;
  var W = 0, H = 0, P = [], dpr = Math.min(2, window.devicePixelRatio || 1);
  function resizeFx(){
    W = cv.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    H = cv.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    cv.style.width = window.innerWidth + 'px';
    cv.style.height = window.innerHeight + 'px';
  }
  function seedFx(){
    P = [];
    var count = Math.round(Math.min(84, (window.innerWidth * window.innerHeight) / 23000));
    for (var i = 0; i < count; i++) {
      P.push({ x: Math.random() * W, y: Math.random() * H, r: (0.7 + Math.random() * 1.9) * dpr, vx: (-0.10 + Math.random() * 0.20) * dpr, vy: (-0.14 - Math.random() * 0.24) * dpr, a: 0.16 + Math.random() * 0.46, tw: Math.random() * 6.283 });
    }
  }
  function tick(){
    if (!cx) return;
    cx.clearRect(0, 0, W, H);
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      p.x += p.vx; p.y += p.vy; p.tw += 0.022;
      if (p.y < -24) { p.y = H + 16; p.x = Math.random() * W; }
      if (p.x < -24) p.x = W + 16; if (p.x > W + 24) p.x = -16;
      var al = p.a * (0.55 + 0.45 * Math.sin(p.tw));
      cx.beginPath();
      cx.fillStyle = 'rgba(232,197,107,' + al.toFixed(3) + ')';
      cx.arc(p.x, p.y, p.r, 0, 6.2832);
      cx.fill();
    }
    requestAnimationFrame(tick);
  }
  if (cv && cx) {
    resizeFx(); seedFx();
    window.addEventListener('resize', function(){ resizeFx(); seedFx(); });
    if (!reduce) requestAnimationFrame(tick);
  }

  var start = 0;
  try { start = parseInt((location.hash || '').replace('#', ''), 10) - 1; } catch (e) {}
  if (!(start >= 0 && start < total)) start = 0;
  go(start);
})();`;

/* ---------------------------------------------------------------- rakitan */

function buildPresentationHtml(report, opts = {}) {
  const logo = opts.logoDataUri || '';
  const slides = [
    slideCover(report, logo),
    slideExec(report),
    slideTrend(report),
    slideSales(report),
    slideSegments(report),
    slidePipeline(report),
    slideInvoice(report),
    slideActivities(report),
    slideDelivery(report),
    slideDeals(report),
    slideClosing(report, logo),
  ].join('\n');
  const title = `Laporan Bulanan ${report.label} — ${report.company}`;
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<div id="bg"><canvas id="fx"></canvas><div class="aurora a1"></div><div class="aurora a2"></div><div class="aurora a3"></div><div id="spot"></div><div class="vignette"></div></div>
<div id="pbar-wrap"><i id="pbar"></i></div>
<div id="deck">
  <header id="topbar">
    <div class="brand">${logo ? `<img src="${logo}" alt="KALTECH">` : ''}<span>KALTECH</span></div>
    <div class="ttl">Laporan Bulanan · ${esc(report.label)}</div>
  </header>
  ${slides}
  <footer id="controls">
    <button type="button" id="btn-prev" title="Sebelumnya (Panah kiri)">&#9664;</button>
    <div id="dots"></div>
    <button type="button" id="btn-next" title="Berikutnya (Panah kanan)">&#9654;</button>
    <button type="button" id="btn-play" title="Jeda (P)">&#10073;&#10073;</button>
    <button type="button" id="btn-fs" title="Layar penuh (F)">&#x26F6;</button>
    <span id="counter">1 / ${slides.split('<section class="slide').length - 1}</span>
  </footer>
  <div id="hint">&#8592; &#8594; navigasi · P jeda · F layar penuh</div>
</div>
<script>${RUNTIME}</script>
</body>
</html>`;
}

module.exports = { buildPresentationHtml };
