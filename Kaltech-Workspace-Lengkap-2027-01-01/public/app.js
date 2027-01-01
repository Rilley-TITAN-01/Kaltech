'use strict';

/* ================================================================ helpers */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const nf = new Intl.NumberFormat('id-ID');

const fmtNum = (n) => nf.format(Math.round(Number(n) || 0));
const fmtRp = (n) => 'Rp ' + fmtNum(n);
const compact = (x) => (Math.round(x * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 });
function fmtCompact(n) {
  n = Number(n) || 0;
  const a = Math.abs(n);
  if (a >= 1e12) return 'Rp ' + compact(n / 1e12) + ' T';
  if (a >= 1e9) return 'Rp ' + compact(n / 1e9) + ' M';
  if (a >= 1e6) return 'Rp ' + compact(n / 1e6) + ' jt';
  if (a >= 1e3) return 'Rp ' + compact(n / 1e3) + ' rb';
  return 'Rp ' + nf.format(n);
}
function axisLabel(v, money) {
  v = Number(v) || 0;
  const a = Math.abs(v);
  if (money) {
    if (a >= 1e12) return compact(v / 1e12) + ' T';
    if (a >= 1e9) return compact(v / 1e9) + ' M';
    if (a >= 1e6) return compact(v / 1e6) + ' jt';
    if (a >= 1e3) return compact(v / 1e3) + ' rb';
    return nf.format(v);
  }
  return Number.isInteger(v) ? fmtNum(v) : compact(v);
}

function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  if (!y || !m || !d) return String(iso);
  return `${+d} ${MONTHS_SHORT[+m - 1]} ${y}`;
}
function fmtDateLocal(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
function relTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 45) return 'baru saja';
  if (sec < 3600) return `${Math.floor(sec / 60)} mnt lalu`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} jam lalu`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}, ${hh}.${mm}`;
}
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const DRIVE_URL_RE = /^https:\/\/drive\.google\.com\//;
const UPLOAD_MIME_BY_EXT = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
function fmtBytes(n) {
  n = Number(n) || 0;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}
function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
}

/* ================================================================ icons */

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  quote: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  po: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  invoice: '<path d="M5 3h14v18l-2.5-1.6L14 21l-2.5-1.6L9 21l-2.5-1.6L5 21z"/><path d="M9 8h6M9 12h6"/>',
  customer: '<path d="M3 21h18"/><path d="M5 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M16 9h3a2 2 0 0 1 2 2v10"/><path d="M9 7h3M9 11h3M9 15h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>',
  truck: '<path d="M1 4h15v12H1z"/><path d="M16 8h4l3 4v4h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  trend: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M8.2 13.1 7 22l5-3 5 3-1.2-8.9"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  cloud: '<path d="M18 10h-1.3A7 7 0 1 0 5 15.5"/><path d="M8 19h10a4 4 0 0 0 .6-7.95"/>',
  report: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M7 13l3-3 2.5 2.5L17 8"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
};

function icon(name, size = 18) {
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ================================================================ constants */

const STATUS_COLORS = {
  'Selesai': 'green', 'Pending': 'amber', 'Reschedule': 'purple', 'Cancelled': 'gray', 'Need Follow-up': 'blue',
  'New RFQ': 'sky', 'Under Preparation': 'cyan', 'Submitted': 'blue', 'Follow Up': 'amber', 'Technical Clarification': 'purple',
  'Commercial Negotiation': 'amber', 'Won': 'green', 'Lost': 'red',
  'New Opportunity': 'sky', 'Quotation Submitted': 'blue', 'Negotiation': 'amber', 'Verbal Commitment': 'purple',
  'Not Started': 'gray', 'In Progress': 'blue', 'Delivered': 'green', 'Partial': 'amber',
  'PO Received': 'sky', 'Order Processing': 'blue', 'Material Delivery': 'cyan', 'Installation': 'amber', 'BAST': 'green', 'Completed': 'green',
  'Unpaid': 'red', 'Paid': 'green', 'Overdue': 'red', 'Disputed': 'purple', 'Potential': 'cyan',
  'Prospect': 'sky', 'Active': 'green', 'Inactive': 'gray',
};
const STATUS_HEX = {
  'New RFQ': '#54b8ff', 'Under Preparation': '#5fe0e6', 'Submitted': '#3b8bff', 'Follow Up': '#ffb648',
  'Technical Clarification': '#b07cff', 'Commercial Negotiation': '#ff8a3d', 'Won': '#2ecc71', 'Lost': '#ff5d6c', 'Cancelled': '#8792a8',
  'Open': '#54b8ff', 'Negotiation': '#ffb648', 'Hold': '#b07cff',
};
const FUNNEL_HEX = ['#54b8ff', '#7aa2ff', '#ffb648', '#b07cff'];
const SEGMENT_HINTS = {
  'Conveyor Component': 'Roller, pulley, belt, cleaner',
  'Mechanical': 'Bearing, coupling, gearbox',
  'Electrical': 'Motor, cable, panel',
  'Rubber & Ceramic': 'Remalox, ceramic liner, rubber lining',
  'Engineering': 'Design, engineering service',
  'Fabrication': 'Structure, chute, hopper',
  'Installation': 'Mechanical & electrical installation',
  'Maintenance': 'Conveyor maintenance',
};
const SEGMENT_SHORT = {
  'Conveyor Component': 'Conveyor', 'Mechanical': 'Mechanical', 'Electrical': 'Electrical',
  'Rubber & Ceramic': 'Rubber', 'Engineering': 'Engineering', 'Fabrication': 'Fabrication',
  'Installation': 'Installation', 'Maintenance': 'Maintenance',
};
const ALERT_DEFS = [
  { key: 'overdueInvoices', label: 'Invoice Overdue', icon: 'invoice', color: '#ff5d6c', hint: 'Invoice belum lunas dan melewati due date' },
  { key: 'quotesNotFollowedUp', label: 'Quotation Belum Di-follow-up', icon: 'quote', color: '#ff8a3d', hint: 'Penawaran aktif tanpa jadwal / lewat jadwal follow-up' },
  { key: 'opportunitiesClosing', label: 'Opportunity Berpotensi Closing', icon: 'target', color: '#ff6b9d', hint: 'Target closing dalam 60 hari atau sudah lewat' },
  { key: 'upcomingTenders', label: 'Tender Akan Datang', icon: 'calendar', color: '#b07cff', hint: 'RFQ / penawaran tahap awal dengan target closing ≤ 45 hari' },
  { key: 'customersNotVisited', label: 'Customer Belum Dikunjungi', icon: 'customer', color: '#35c2ff', hint: 'Customer aktif/potensial tanpa kunjungan > 60 hari' },
  { key: 'salesBelowTarget', label: 'Salesman di Bawah Target', icon: 'award', color: '#fbbf24', hint: 'Pencapaian di bawah target berjalan (pro-rata)' },
  { key: 'projectsAtRisk', label: 'Project Berisiko Terlambat', icon: 'truck', color: '#e07a5f', hint: 'Delivery lewat target / deadline dekat dengan progress rendah' },
];
const CEO_ANALYSIS_VIEWS = ['dashboard', 'products', 'salesmen', 'forecast'];
const MENU_ORDER = ['activities', 'customers', 'opportunities', 'quotations', 'pos', 'deliveries', 'invoices'];
const ACTIVITY_MONITORS = [
  { type: 'Customer Visit', hint: 'Jumlah kunjungan' },
  { type: 'Customer Meeting', hint: 'Pertemuan customer' },
  { type: 'Technical Discussion', hint: 'Diskusi teknis' },
  { type: 'Follow Up', hint: 'Follow up penawaran' },
  { type: 'New Customer', hint: 'Customer baru' },
  { type: 'New Opportunity', hint: 'Peluang baru' },
  { type: 'Site Survey', hint: 'Kunjungan lokasi' },
  { type: 'Presentation', hint: 'Presentasi produk' },
];
const FLOW_COLORS = ['#54b8ff', '#7aa2ff', '#5fe0e6', '#ffb648', '#2ecc71', '#ff8a3d', '#2ed3a3', '#ff5d6c'];
const NUMERIC_TYPES = new Set(['currency', 'percent', 'number']);

/* ================================================================ state */

const state = {
  user: null,
  meta: null,
  view: null,
  entity: null,
  year: new Date().getFullYear(),
  dashboard: null,
  employees: [],
  employeeName: null,
  employeeDetail: null,
  monitor: null,
  monitorUser: '',
  monitorAction: '',
  monitorBefore: null,
  monitorRequest: 0,
  lastCrewPage: null,
  rows: [],
  users: [],
  sse: null,
  live: false,
  refreshTimer: null,
};

/* ================================================================ api */

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Permintaan gagal (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data || {};
}

function handleErr(e) {
  if (e && e.status === 401) {
    disconnectSSE();
    state.user = null;
    state.meta = null;
    state.view = null;
    renderLogin('Sesi Anda telah berakhir. Silakan masuk kembali.');
    return;
  }
  if (e && e.status === 403) {
    showToast('Sesi akun berubah di tab lain. Memuat ulang…', 'err');
    setTimeout(() => location.reload(), 800);
    return;
  }
  showToast((e && e.message) || 'Terjadi kesalahan.', 'err');
}

async function uploadAttachment(entityKey, file, onState) {
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  const mime = UPLOAD_MIME_BY_EXT[ext];
  if (!mime) throw new Error('Tipe file tidak didukung. Gunakan PDF, gambar (PNG/JPG/WEBP), Word (.docx), atau Excel (.xlsx).');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Ukuran file maksimal 6 MB.');
  if (onState) onState('Mengunggah lampiran…');
  const res = await fetch('/api/upload', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Entity': entityKey,
      'X-File-Name': encodeURIComponent(file.name),
      'X-File-Type': mime,
    },
    body: file,
  });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok || !data || !data.url) {
    const err = new Error((data && data.error) || `Gagal mengunggah lampiran (${res.status}).`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ================================================================ toast */

function showToast(msg, type = 'info') {
  const root = $('#toast-root');
  if (!root) return;
  while (root.children.length >= 3) root.firstChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 3400);
}

/* ================================================================ boot / auth */

async function boot() {
  bindGlobalEvents();
  try {
    const me = await api('/api/me');
    state.user = me.user;
    await enterApp();
  } catch (e) {
    if (e.status === 401) renderLogin();
    else showToast(e.message || 'Gagal terhubung ke server.', 'err');
  }
}

const ICON_EYE = '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF = '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4.1M6.6 6.6C3.8 8.5 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

function renderLogin(errMsg) {
  state.user = null;
  state.live = false;
  state.lastCrewPage = null;
  state.monitor = null;
  state.monitorUser = '';
  state.monitorAction = '';
  document.title = 'Masuk — Kaltech Workspace';
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
  let lastUser = '';
  try { lastUser = localStorage.getItem('kt_last_user') || ''; } catch { lastUser = ''; }
  $('#app').innerHTML = `
    <div class="login-page" id="login-page">
      <div class="login-bg" aria-hidden="true"></div>
      <div class="login-aura login-aura-a" aria-hidden="true"></div>
      <div class="login-aura login-aura-b" aria-hidden="true"></div>
      <div class="login-grain" aria-hidden="true"></div>
      <div class="login-card">
        <div class="login-hero">
          <img class="login-hero-img" src="/assets/login-design.avif" alt="">
          <div class="login-hero-glow" aria-hidden="true"></div>
          <div class="login-hero-scrim" aria-hidden="true"></div>
          <div class="login-brand">
            <span class="login-brand-mark" aria-hidden="true"></span>
            <span class="login-brand-name">Kaltech Workspace</span>
          </div>
          <div class="login-hero-foot">
            <strong>PT Kalimantan Teknik Prima</strong>
            <span>Monitoring kinerja sales — realtime dari Google Sheet</span>
          </div>
        </div>
        <div class="login-panel">
          <p class="login-eyebrow">Selamat datang kembali!</p>
          <h1 class="login-title">Masuk ke Kaltech Workspace</h1>
          <div class="form-error login-error" id="login-error" ${errMsg ? '' : 'style="display:none"'}>${esc(errMsg || '')}</div>
          <form id="login-form" autocomplete="off">
            <label class="login-field"><input type="text" name="username" placeholder="Username" required autocomplete="username" value="${esc(lastUser)}"></label>
            <label class="login-field login-field-pass">
              <input type="password" name="password" placeholder="Password" required autocomplete="current-password">
              <button type="button" class="login-eye" id="login-eye" aria-label="Tampilkan password" aria-pressed="false">${ICON_EYE}</button>
            </label>
            <button type="submit" class="login-submit" id="login-submit">
              <span class="login-spin" aria-hidden="true"></span>
              <span class="login-submit-label">Masuk</span>
              <svg class="ic login-arrow" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>
            </button>
          </form>
          <p class="login-alt">Lupa password? <button type="button" class="login-link" id="login-help">Hubungi C.E.O.</button></p>
          <p class="login-foot">© ${new Date().getFullYear()} PT Kalimantan Teknik Prima · Contractor for Coal Mining Company</p>
        </div>
      </div>
    </div>`;
  const form = $('#login-form');
  const eye = $('#login-eye');
  eye.addEventListener('click', () => {
    const input = form.elements.password;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.innerHTML = show ? ICON_EYE_OFF : ICON_EYE;
    eye.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
    eye.setAttribute('aria-pressed', String(show));
    input.focus();
  });
  $('#login-help').addEventListener('click', () => {
    showToast('Reset password dilakukan oleh C.E.O melalui menu Manajemen Pengguna.', 'info');
  });
  (lastUser ? form.elements.password : form.elements.username).focus();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errBox = $('#login-error');
    errBox.style.display = 'none';
    const btn = $('#login-submit');
    const label = btn.querySelector('.login-submit-label');
    btn.disabled = true;
    label.textContent = 'Memeriksa…';
    try {
      const res = await api('/api/login', {
        method: 'POST',
        body: { username: form.elements.username.value, password: form.elements.password.value },
      });
      try { localStorage.setItem('kt_last_user', form.elements.username.value.trim().toLowerCase()); } catch { /* Penyimpanan preferensi tidak boleh menghalangi login. */ }
      state.user = res.user;
      await enterApp();
    } catch (e) {
      errBox.textContent = e.message;
      errBox.style.display = 'block';
      btn.disabled = false;
      label.textContent = 'Masuk';
      form.elements.password.focus();
      form.elements.password.select();
    }
  });
}

async function doLogout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) { handleErr(e); return; }
  disconnectSSE();
  state.lastCrewPage = null;
  state.monitor = null;
  state.user = null;
  state.meta = null;
  state.dashboard = null;
  state.rows = [];
  state.view = null;
  state.entity = null;
  history.replaceState(null, '', location.pathname);
  renderLogin();
}

/* ================================================================ shell / route */

async function enterApp() {
  const meta = await api('/api/meta');
  state.meta = meta;
  document.title = `Kaltech Workspace — ${state.user.name}`;
  renderShell();
  connectSSE();
  loadDatalist();
  const home = state.user.role === 'ceo' ? '#/dashboard' : '#/data/activities';
  if (!location.hash || location.hash === '#/' || location.hash === '#') {
    history.replaceState(null, '', location.pathname + home);
  }
  route();
}

function renderShell() {
  const u = state.user;
  const roleLabel = u.role === 'ceo' ? 'C.E.O' : 'Crew';
  const entByKey = new Map(state.meta.entities.map((e) => [e.key, e]));
  const registerItems = MENU_ORDER
    .map((k) => entByKey.get(k))
    .filter((e) => e && (u.role === 'ceo' || !e.ceoOnly))
    .map((e) => ({ nav: `data/${e.key}`, href: `#/data/${e.key}`, icon: e.icon, label: e.label }));
  let navItems;
  let navExtra = '';
  if (u.role === 'ceo') {
    const mainItems = [
      { nav: 'dashboard', href: '#/dashboard', icon: 'dashboard', label: 'Ringkasan' },
      { nav: 'employees', href: '#/employees', icon: 'award', label: 'Kinerja Karyawan' },
      { nav: 'monitor', href: '#/monitor', icon: 'clock', label: 'Aktivitas Crew' },
      { nav: 'reports', href: '#/reports', icon: 'report', label: 'Laporan Bulanan' },
    ];
    const moreItems = [
      { nav: 'products', href: '#/products', icon: 'box', label: 'Product Performance' },
      { nav: 'salesmen', href: '#/salesmen', icon: 'award', label: 'Salesman Performance' },
      { nav: 'forecast', href: '#/forecast', icon: 'trend', label: 'Sales Forecast' },
      { nav: 'master', href: '#/master', icon: 'sliders', label: 'Master Data' },
    ];
    const linkHtml = (it) => `<a class="nav-item" data-nav="${it.nav}" href="${it.href}">${icon(it.icon, 18)}<span class="nav-txt">${esc(it.label)}</span></a>`;
    const groupHtml = (title, items) => `<details class="nav-group"><summary>${esc(title)}<span class="nav-count">${items.length}</span>${icon('chev', 14)}</summary><div class="nav-sub">${items.map(linkHtml).join('')}</div></details>`;
    navExtra = `<div class="nav-sep"></div>
          ${groupHtml('Data Register', registerItems)}
          ${groupHtml('Analisis & Master', moreItems)}
          <div class="nav-sep"></div>
          <a class="nav-item" data-nav="users" href="#/users">${icon('users', 18)}<span class="nav-txt">Manajemen Pengguna</span></a>`;
    navItems = mainItems;
  } else {
    navItems = registerItems.map((it, i) => ({ ...it, no: String(i + 2).padStart(2, '0') }));
  }

  $('#app').innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><img src="/assets/logo.jpeg" alt="Kalimantan Teknik Prima"></div>
        <div class="nav-section-title">Menu Utama</div>
        <nav class="nav">
          ${navItems.map((it) => `${it.sep ? '<div class="nav-sep"></div>' : ''}<a class="nav-item" data-nav="${it.nav}" href="${it.href}">${it.no ? `<span class="nav-no">${it.no}</span>` : ''}${icon(it.icon, 18)}<span class="nav-txt">${esc(it.label)}</span></a>`).join('')}
          ${navExtra}
        </nav>
        <div class="sidebar-foot">
          <div class="user-chip">
            <div class="avatar">${esc(initials(u.name))}</div>
            <div class="user-meta"><b>${esc(u.name)}</b><span>${roleLabel}${u.position ? ' · ' + esc(u.position) : ''}</span></div>
            <button class="icon-btn" data-action="logout" title="Keluar">${icon('logout', 16)}</button>
          </div>
        </div>
      </aside>
      <main class="main"><div id="view"></div></main>
    </div>
    <datalist id="dl-customers"></datalist>`;
}

function syncNav(key) {
  $$('.nav-item').forEach((a) => {
    const on = a.dataset.nav === key;
    a.classList.toggle('active', on);
  });
  $$('details.nav-group').forEach((g) => { g.open = !!g.querySelector('.nav-item.active'); });
}

function parseHash() {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

async function route() {
  if (!state.user) return;
  const view = $('#view');
  if (!view) return;
  const parts = parseHash();
  const role = state.user.role;
  if (role === 'ceo') {
    if (parts[0] === 'users') {
      state.view = 'users';
      syncNav('users');
      await renderUsers(view);
    } else if (parts[0] === 'products' || parts[0] === 'salesmen' || parts[0] === 'forecast') {
      state.view = parts[0];
      syncNav(parts[0]);
      await renderAnalysis(view, parts[0]);
    } else if (parts[0] === 'master') {
      state.view = 'master';
      syncNav('master');
      await renderMaster(view);
    } else if (parts[0] === 'employees') {
      state.view = 'employees';
      state.employeeName = parts[1] ? decodeURIComponent(parts[1]) : null;
      syncNav('employees');
      await renderEmployees(view);
    } else if (parts[0] === 'monitor') {
      state.view = 'monitor';
      state.monitorBefore = null;
      syncNav('monitor');
      await renderMonitor(view);
    } else if (parts[0] === 'reports') {
      state.view = 'reports';
      syncNav('reports');
      await renderReports(view);
    } else if (parts[0] === 'data' && parts[1] && state.meta.entities.some((e) => e.key === parts[1] && (state.user?.role === 'ceo' || !e.ceoOnly))) {
      state.view = 'data';
      state.entity = parts[1];
      syncNav(`data/${parts[1]}`);
      await renderDataView(view, parts[1]);
    } else {
      state.view = 'dashboard';
      syncNav('dashboard');
      if (parts[0] !== 'dashboard') history.replaceState(null, '', location.pathname + '#/dashboard');
      await renderDashboard(view);
    }
  } else {
    let key = parts[0] === 'data' ? parts[1] : 'activities';
    if (!state.meta.entities.find((e) => e.key === key && !e.ceoOnly)) key = 'activities';
    state.view = 'data';
    state.entity = key;
    syncNav(`data/${key}`);
    if (parts[0] !== 'data' || parts[1] !== key) history.replaceState(null, '', location.pathname + `#/data/${key}`);
    await renderDataView(view, key);
  }
}

/* ================================================================ SSE realtime */

function connectSSE() {
  disconnectSSE();
  const es = new EventSource('/api/events');
  state.sse = es;
  es.addEventListener('hello', () => {
    if (state.sse !== es || !state.user) return;
    state.live = true;
    setLiveUI();
    loadDatalist();
    scheduleRefresh();
    if (state.user.role === 'crew') reportCrewPage(state.entity);
  });
  es.addEventListener('changed', (ev) => {
    let d;
    try { d = JSON.parse(ev.data); } catch { return; }
    onRemoteChange(d);
  });
  es.onerror = () => { state.live = false; setLiveUI(); };
}
function disconnectSSE() {
  if (state.sse) { state.sse.close(); state.sse = null; }
  state.live = false;
}
function setLiveUI() {
  const pill = $('#live-pill');
  const txt = $('#live-text');
  if (!pill) return;
  pill.classList.toggle('off', !state.live);
  if (txt) txt.textContent = state.live ? 'Terhubung real-time' : 'Menyambung ulang…';
}

let sheetsNoticeAt = 0;
function onSheetsSynced(sync) {
  const now = Date.now();
  if (sync && !sync.ok) {
    showToast(sync.error || 'Google Sheet belum tersinkron. Data terakhir tetap ditampilkan.', 'error');
  } else if (now - sheetsNoticeAt > 15000) {
    sheetsNoticeAt = now;
    showToast('Data Google Sheet diperbarui — tampilan disegarkan.', 'info');
  }
  if (CEO_ANALYSIS_VIEWS.includes(state.view) || state.view === 'employees' || state.view === 'master') scheduleRefresh();
  else if (state.view === 'data') {
    loadDatalist();
    scheduleRefresh();
  }
}

function onRemoteChange(d) {
  if (!state.user) return;
  if (d.type === 'monitoring') {
    if (state.user.role === 'ceo' && (state.view === 'dashboard' || state.view === 'monitor')) scheduleMonitorRefresh();
    return;
  }
  if (d.entity === '__users') {
    if (state.user.role !== 'ceo') return;
    if (state.view === 'dashboard' || state.view === 'monitor') scheduleMonitorRefresh();
    if (state.view === 'users') loadUsers();
    else if (state.view === 'dashboard' || state.view === 'employees') scheduleRefresh();
    return;
  }
  if (d.entity === 'sheets') {
    onSheetsSynced(d.sync);
    return;
  }
  const ent = state.meta.entities.find((e) => e.key === d.entity);
  if (CEO_ANALYSIS_VIEWS.includes(state.view) || state.view === 'employees') {
    if (d.byId !== state.user.id) {
      const verb = d.action === 'delete' ? 'menghapus' : d.action === 'update' ? 'memperbarui' : 'menambah';
      if (state.view === 'dashboard' || state.view === 'employees') showToast(`${d.by} ${verb} ${ent ? ent.singular : 'data'} — tampilan diperbarui.`, 'info');
    }
    scheduleRefresh();
  } else if (state.view === 'master') {
    if (d.entity === 'targets') scheduleRefresh();
  } else if (state.view === 'data') {
    if (d.entity === 'customers') loadDatalist();
    if (d.entity === state.entity) scheduleRefresh();
  } else if (state.view === 'users') {
    if (d.entity === '__users') loadUsers();
  }
}
function scheduleRefresh() {
  clearTimeout(state.refreshTimer);
  state.refreshTimer = setTimeout(() => {
    if (CEO_ANALYSIS_VIEWS.includes(state.view)) loadDashboard();
    else if (state.view === 'employees') loadEmployees();
    else if (state.view === 'master') loadMaster();
    else if (state.view === 'monitor') loadMonitor();
    else if (state.view === 'users') loadUsers();
    else if (state.view === 'data' && state.entity) loadList(state.entity);
    if (state.view === 'dashboard') loadMonitor();
  }, 120);
}

let monitorRefreshTimer;
function scheduleMonitorRefresh() {
  clearTimeout(monitorRefreshTimer);
  monitorRefreshTimer = setTimeout(() => loadMonitor(), 120);
}

async function reportCrewPage(key) {
  const user = state.user;
  if (user?.role !== 'crew' || state.view !== 'data' || !state.meta.entities.some(e => e.key === key && !e.ceoOnly)) return;
  if (state.lastCrewPage === key) return;
  state.lastCrewPage = key;
  try {
    await api('/api/crew/activity', { method: 'POST', body: { entity: key } });
  } catch (e) {
    if (state.user !== user) return;
    if (state.lastCrewPage === key) state.lastCrewPage = null;
    handleErr(e);
  }
}

async function loadDatalist() {
  if (!state.user || state.user.role !== 'ceo') return;
  try {
    const { rows } = await api('/api/data/customers');
    const names = [...new Set(rows.map((r) => r.customer).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const dl = $('#dl-customers');
    if (dl) dl.innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join('');
  } catch { /* ignore */ }
}

/* ================================================================ dashboard (CEO) */

function yearOptions(selected, years) {
  const now = new Date().getFullYear();
  const set = new Set([now, selected, ...(years || [])]);
  return [...set].sort((a, b) => b - a).map((y) => `<option value="${y}"${y === selected ? ' selected' : ''}>Tahun ${y}</option>`).join('');
}

function chartCard(id, title, subtitle, iconName, color) {
  return `<section class="card chart-card" style="--accent:${color}">
    <div class="card-head">
      <div class="card-icon">${icon(iconName, 20)}</div>
      <div class="card-titles"><h3>${title}</h3><p>${subtitle}</p></div>
    </div>
    <div class="stat-value" id="stat-${id}">—</div>
    <div class="stat-sub" id="sub-${id}"></div>
    <div class="chart" id="chart-${id}"></div>
  </section>`;
}

function kpiCard(id, label, hint) {
  return `<article class="kpi-card">
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value" id="kpi-${id}">—</div>
    <div class="kpi-hint" id="kpih-${id}">${esc(hint)}</div>
  </article>`;
}

function livePillHtml() {
  return '<span class="live-pill" id="live-pill"><span class="live-dot"></span><span id="live-text">Menghubungkan…</span></span>';
}

function setText(sel, text) { const el = $(sel); if (el) el.textContent = text; }
function setHtml(sel, html) { const el = $(sel); if (el) el.innerHTML = html; }

async function renderDashboard(view) {
  const u = state.user;
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting">
        <h1>${greeting()}, ${esc(u.name)}</h1>
        <p>Ringkasan kinerja penjualan Kaltech — real-time.</p>
      </div>
      <div class="top-actions">
        ${livePillHtml()}
        <select class="year-select" id="year-select" title="Tahun laporan">${yearOptions(state.year, state.dashboard ? state.dashboard.years : [])}</select>
      </div>
    </div>
    <section class="kpi-grid kpi-grid-4">
      ${kpiCard('actual', 'Actual Sales', 'Realisasi dari PO valid')}
      ${kpiCard('achievement', 'Achievement', 'Pencapaian terhadap target')}
      ${kpiCard('po', 'Jumlah PO', 'Purchase order tahun ini')}
      ${kpiCard('pipeline', 'Open Pipeline', 'Penawaran & opportunity terbuka')}
    </section>
    <section class="card progress-card">
      <div class="card-head">
        <div class="card-icon" style="--accent:#2ed3a3">${icon('trend', 20)}</div>
        <div class="card-titles"><h3>Sales Achievement</h3><p id="achv-sub">Realisasi vs target tahunan</p></div>
        <span class="head-tag" id="achv-pct">—</span>
      </div>
      <div class="achv-bar"><div class="achv-fill" id="achv-fill" style="width:0%"></div></div>
      <div class="achv-legend"><span id="achv-actual">—</span><span id="achv-target">—</span></div>
    </section>
    <div class="sec-head"><div><h2>Aktivitas Crew</h2><p>Login, perubahan data, dan logout — lintas tahun.</p></div><a class="head-link" href="#/monitor">Riwayat lengkap →</a></div>
    <section class="card monitor-summary" id="monitor-summary"><div class="empty-note">Memuat aktivitas…</div></section>
    <div class="sec-head">
      <div><h2>Kinerja Karyawan</h2><p>Klik satu karyawan untuk melihat kinerjanya per akun.</p></div>
      <a class="head-link" href="#/employees">Semua karyawan →</a>
    </div>
    <div id="emp-strip" class="emp-strip"><div class="empty-note">Memuat…</div></div>
    <div class="grid-2" style="margin-top:18px">
      ${chartCard('actual', 'Penjualan per Bulan', 'Nilai PO valid per bulan', 'trend', '#2ed3a3')}
      ${chartCard('kunjungan', 'Kunjungan', 'Jumlah kunjungan sales per bulan', 'calendar', '#4b9bff')}
    </div>`;
  $('#year-select').addEventListener('change', (e) => {
    state.year = Number(e.target.value);
    loadDashboard();
  });
  setLiveUI();
  await Promise.all([loadDashboard(), loadMonitor()]);
}

const CREW_ACTIONS = {
  login: 'Masuk', login_failed: 'Percobaan login gagal', logout: 'Keluar',
  session_expired: 'Sesi berakhir', view: 'Membuka register', create: 'Menambah data',
  update: 'Mengubah data', delete: 'Menghapus data', upload: 'Mengunggah lampiran', rejected: 'Permintaan ditolak',
};

function monitorEntity(key) {
  return state.meta.entities.find(e => e.key === key)?.label || key || '';
}

function auditEntryHtml(entry, compact = false) {
  const detail = entry.detail;
  const ent = state.meta.entities.find(e => e.key === entry.entity);
  const color = ['rejected', 'login_failed', 'delete'].includes(entry.action) ? 'red' : entry.action === 'login' ? 'green' : 'blue';
  const changes = (detail.changes || []).map(change => {
    const field = ent ? colDef(ent, change.field) : { label: change.field };
    const value = v => v == null || v === '' ? '—' : String(v);
    return `<tr><th scope="row">${esc(field.label)}</th><td>${esc(value(change.before))}</td><td>${esc(value(change.after))}</td></tr>`;
  }).join('');
  const extra = !compact && (changes || entry.record_id) ? `<details class="audit-detail"><summary>Lihat rincian${entry.record_id ? ' · ID ' + esc(entry.record_id) : ''}</summary>${changes ? `<div class="table-wrap"><table class="data-table audit-values"><thead><tr><th>Kolom</th><th>Sebelum</th><th>Sesudah</th></tr></thead><tbody>${changes}</tbody></table></div>` : ''}</details>` : '';
  return `<article class="audit-entry"><div class="audit-heading"><b>${esc(entry.name)}</b><span class="mono">@${esc(entry.username)}</span><span class="badge badge-${color}">${esc(CREW_ACTIONS[entry.action] || entry.action)}</span><time datetime="${esc(entry.created_at)}" title="${esc(new Date(entry.created_at).toLocaleString('id-ID'))}">${esc(relTime(entry.created_at))}</time></div>
    <p>${esc(monitorEntity(entry.entity))}${detail.reference ? ' · ' + esc(detail.reference) : ''}${detail.reason ? ' · ' + esc(detail.reason) : ''}${detail.status ? ' · HTTP ' + esc(detail.status) : ''}${detail.size != null ? ' · ' + esc(fmtBytes(detail.size)) : ''}</p>${entry.action === 'login_failed' ? '<p class="muted">Percobaan terhadap akun ini; identitas pelaku tidak dapat dipastikan.</p>' : ''}${extra}</article>`;
}

function crewPresenceHtml(crew) {
  return crew.length ? crew.map(u => `<div class="crew-presence"><b>${esc(u.name)}</b><span class="badge badge-${u.online ? 'green' : u.loggedIn ? 'amber' : 'gray'}">${!u.active ? 'Nonaktif' : u.online ? 'Terhubung' : u.loggedIn ? 'Sesi aktif · tidak terhubung' : 'Tidak ada sesi'}</span><span class="muted">${u.online && u.page ? esc(monitorEntity(u.page)) : u.last ? 'Aktivitas terakhir ' + esc(relTime(u.last.created_at)) : 'Belum ada aktivitas'}</span></div>`).join('') : '<div class="empty-note">Belum ada akun Crew.</div>';
}

async function renderMonitor(view) {
  view.innerHTML = `<div class="topbar"><div class="greeting"><h1>Aktivitas Crew</h1><p>Riwayat aktivitas aplikasi per akun, dari login hingga logout.</p></div><div class="top-actions">${livePillHtml()}</div></div>
    <section class="card"><div class="card-head"><div class="card-titles"><h3>Status koneksi</h3><p>Menutup tab tidak berarti logout. Status sesi dibedakan dari koneksi realtime.</p></div></div><div id="crew-presence" class="crew-presence-grid"></div></section>
    <section class="card table-card monitor-history"><div class="table-tools monitor-tools"><label>Akun <select id="monitor-user" class="year-select"><option value="">Semua akun</option></select></label><label>Aktivitas <select id="monitor-action" class="year-select"><option value="">Semua aktivitas</option>${Object.entries(CREW_ACTIONS).map(([key, label]) => `<option value="${key}"${key === state.monitorAction ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label><button class="btn btn-ghost" id="monitor-latest">Terbaru</button><span class="muted" id="monitor-updated"></span></div>
    <div id="audit-list" class="audit-list"><div class="empty-note">Memuat…</div></div><div class="monitor-pagination"><button class="btn btn-ghost" id="monitor-older" disabled>Lebih lama</button></div></section>
    <p class="muted monitor-note">Hanya aktivitas di aplikasi yang dicatat, bukan ketikan, password, atau aktivitas perangkat. Riwayat dimulai sejak fitur ini diaktifkan.</p>`;
  for (const id of ['monitor-user', 'monitor-action']) $( '#' + id).addEventListener('change', () => {
    state.monitorUser = $('#monitor-user').value;
    state.monitorAction = $('#monitor-action').value;
    state.monitorBefore = null;
    loadMonitor();
  });
  $('#monitor-latest').addEventListener('click', () => { state.monitorBefore = null; loadMonitor(); });
  $('#monitor-older').addEventListener('click', () => { state.monitorBefore = state.monitor?.nextBefore || null; loadMonitor(); });
  setLiveUI();
  await loadMonitor();
}

async function loadMonitor() {
  if (state.user?.role !== 'ceo' || !['dashboard', 'monitor'].includes(state.view)) return;
  const view = state.view;
  const user = state.user;
  const request = ++state.monitorRequest;
  const params = new URLSearchParams();
  if (view === 'monitor') {
    if (state.monitorUser) params.set('userId', state.monitorUser);
    if (state.monitorAction) params.set('action', state.monitorAction);
    if (state.monitorBefore) params.set('before', state.monitorBefore);
  }
  try {
    const data = await api('/api/crew-monitor?' + params);
    if (state.user !== user || state.view !== view || request !== state.monitorRequest) return;
    state.monitor = data;
    if (view === 'dashboard') {
      setHtml('#monitor-summary', `<div class="crew-presence-grid">${crewPresenceHtml(data.crew)}</div><div class="audit-list">${data.entries.slice(0, 4).map(e => auditEntryHtml(e, true)).join('') || '<div class="empty-note">Belum ada aktivitas tercatat.</div>'}</div>`);
    } else {
      setHtml('#crew-presence', crewPresenceHtml(data.crew));
      const accounts = new Map(data.crew.map(u => [String(u.id), u.name]));
      data.entries.forEach(e => { if (!accounts.has(String(e.user_id))) accounts.set(String(e.user_id), e.name + ' (riwayat)'); });
      if (state.monitorUser && !accounts.has(state.monitorUser)) accounts.set(state.monitorUser, 'Akun #' + state.monitorUser);
      setHtml('#monitor-user', '<option value="">Semua akun</option>' + [...accounts].map(([id, name]) => `<option value="${esc(id)}"${id === state.monitorUser ? ' selected' : ''}>${esc(name)}</option>`).join(''));
      setHtml('#audit-list', data.entries.map(e => auditEntryHtml(e)).join('') || '<div class="empty-note">Tidak ada aktivitas untuk filter ini.</div>');
      $('#monitor-older').disabled = !data.nextBefore;
      setText('#monitor-updated', 'Diperbarui ' + new Date(data.generatedAt).toLocaleTimeString('id-ID') + (state.monitorBefore ? ' · halaman riwayat' : ''));
    }
  } catch (e) {
    if (state.user === user && state.view === view && request === state.monitorRequest) handleErr(e);
  }
}

function paintSheetsBanner(info) {
  const view = $('#view');
  if (!view) return;
  const old = $('#sheets-banner');
  if (old) old.remove();
  if (!info || info.ok) return;
  const bar = document.createElement('div');
  bar.className = 'sheets-banner';
  bar.id = 'sheets-banner';
  const when = info.lastSyncAt ? ` Data yang tampil adalah data terakhir ${relTime(info.lastSyncAt)}.` : '';
  bar.innerHTML = `${icon('shield', 16)}<span><b>Google Sheet tidak tersinkron.</b> ${esc(info.error || 'Gagal membaca data.')}${esc(when)}</span>`;
  view.prepend(bar);
}

let dashboardRequest = 0;
async function loadDashboard() {
  const user = state.user;
  const view = state.view;
  const request = ++dashboardRequest;
  try {
    const d = await api('/api/dashboard?year=' + state.year);
    if (state.user !== user || state.view !== view || request !== dashboardRequest) return;
    state.year = d.year;
    state.dashboard = d;
    const sel = $('#year-select');
    if (sel) sel.innerHTML = yearOptions(d.year, d.years);
    paintSheetsBanner(d.sheets);
    if (state.view === 'dashboard') { paintDashboard(d); loadEmpStrip(); }
    else if (state.view === 'products') paintProducts(d);
    else if (state.view === 'salesmen') paintSalesmen(d);
    else if (state.view === 'forecast') paintForecast(d);
  } catch (e) {
    handleErr(e);
  }
}

/* ---- 01 Executive Dashboard */

function paintKpi(d) {
  const k = d.kpi;
  setText('#kpi-target', fmtCompact(k.target));
  setText('#kpih-target', k.target > 0
    ? (k.targetSource === 'company' ? `Target total perusahaan ${d.year}` : `Total target per sales ${d.year}`)
    : 'Belum diatur — isi di menu Master Data');
  setText('#kpi-actual', fmtCompact(k.actual));
  setText('#kpih-actual', `${fmtNum(k.poCount)} PO valid${k.poCountAll !== k.poCount ? ` dari ${fmtNum(k.poCountAll)} PO tercatat` : ''}`);
  setText('#kpi-achievement', k.achievement == null ? '—' : `${compact(k.achievement)}%`);
  setText('#kpih-achievement', k.target > 0 ? `dari target ${fmtCompact(k.target)}` : 'Target belum diatur');
  setText('#kpi-pipeline', fmtCompact(k.openPipeline));
  setText('#kpih-pipeline', `Penawaran ${fmtCompact(k.openPipelineQuotes)} · Opportunity ${fmtCompact(k.openPipelineOpps)}`);
  setText('#kpi-po', fmtNum(k.poCount));
  setText('#kpih-po', k.poCountAll !== k.poCount ? `dari ${fmtNum(k.poCountAll)} PO tercatat` : 'PO tahun ini');
  setText('#kpi-openQuote', fmtNum(k.openQuoteCount));
  setText('#kpih-openQuote', `Nilai ${fmtCompact(k.openQuoteValue)}`);
  setText('#kpi-growth', k.growthPct == null ? '—' : `${k.growthPct >= 0 ? '+' : ''}${compact(k.growthPct)}%`);
  setText('#kpih-growth', `vs ${k.prevYear}: ${fmtCompact(k.prevYearActual)}`);
  const growthEl = $('#kpi-growth');
  if (growthEl) growthEl.classList.toggle('down', k.growthPct != null && k.growthPct < 0);
  setText('#kpi-avg', fmtCompact(k.avgSales));
  setText('#kpih-avg', `per sales · ${fmtNum(k.salesRepCount)} sales aktif`);
  setText('#kpi-gp', k.grossProfit == null ? '—' : fmtCompact(k.grossProfit));
  setText('#kpih-gp', k.grossProfit == null ? 'Isi Biaya Pokok (HPP) di register PO' : `dari ${fmtNum(k.costedCount)} PO ber-HPP`);
  setText('#kpi-gm', k.grossMargin == null ? '—' : `${compact(k.grossMargin)}%`);
  setText('#kpih-gm', 'Gross profit ÷ nilai PO ber-HPP');

  setText('#achv-pct', k.achievement == null ? 'Belum ada target' : `${compact(k.achievement)}%`);
  const fill = $('#achv-fill');
  if (fill) {
    fill.style.width = `${Math.max(0, Math.min(100, k.achievement || 0))}%`;
    fill.classList.toggle('full', (k.achievement || 0) >= 100);
  }
  setText('#achv-sub', `Tahun ${d.year} · ${fmtNum(k.poCount)} PO valid`);
  setHtml('#achv-actual', `Realisasi <b>${esc(fmtRp(k.actual))}</b>`);
  setHtml('#achv-target', `Target <b>${k.target > 0 ? esc(fmtRp(k.target)) : '—'}</b>`);
}

function paintDashboard(d) {
  paintKpi(d);
  setHtml('#sub-actual', `<span>${fmtNum(d.kpi.poCount)} PO valid</span><span>Growth <b>${d.kpi.growthPct == null ? '—' : (d.kpi.growthPct >= 0 ? '+' : '') + compact(d.kpi.growthPct) + '%'}</b> vs ${d.kpi.prevYear}</span>`);
  setText('#stat-actual', fmtRp(d.kpi.actual));
  const monthly = Array.isArray(d.actualMonthly) ? d.actualMonthly : [];
  drawBars($('#chart-actual'), monthly.map((m) => ({
    label: MONTHS_SHORT[m.month - 1], value: m.value,
    tipTitle: `${MONTHS_FULL[m.month - 1]} ${d.year}`,
    tip: `${fmtRp(m.value)}<br>${m.count} PO valid`,
  })), { id: 'actual', color: '#2ed3a3', money: true });
  setText('#stat-kunjungan', `${fmtNum(d.kunjungan.total)} kunjungan`);
  setHtml('#sub-kunjungan', `<span>dari ${fmtNum(d.kunjungan.totalActivities)} aktivitas tercatat</span>`);
  drawBars($('#chart-kunjungan'), d.kunjungan.monthly.map((m) => ({
    label: MONTHS_SHORT[m.month - 1], value: m.count,
    tipTitle: `${MONTHS_FULL[m.month - 1]} ${d.year}`,
    tip: `${fmtNum(m.count)} kunjungan`,
  })), { id: 'kunjungan', color: '#4b9bff', money: false });
}

async function loadEmpStrip() {
  const user = state.user;
  const year = state.year;
  try {
    const res = await api('/api/employees?year=' + year);
    if (state.user !== user || state.view !== 'dashboard' || state.year !== year) return;
    state.employees = res.employees;
    const box = $('#emp-strip');
    if (box) box.innerHTML = state.employees.length
      ? state.employees.map(empCardHtml).join('')
      : '<div class="empty-note">Belum ada karyawan.</div>';
  } catch { /* ringkasan saja; halaman Kinerja Karyawan menampilkan pesan galat lengkap */ }
}

/* ---- Kinerja Karyawan per akun (C.E.O) */

const scoreCls = (s) => (s >= 70 ? 'good' : s >= 40 ? 'mid' : 'low');
const clampPct = (n) => Math.max(0, Math.min(100, Number(n) || 0));

function empCardHtml(e) {
  return `<a class="emp-card" href="#/employees/${encodeURIComponent(e.name)}">
    <div class="emp-top">
      <div class="avatar">${esc(initials(e.name))}</div>
      <div class="emp-id"><b>${esc(e.name)}</b><span>${e.hasAccount ? esc(e.position || 'Crew') + ' · @' + esc(e.username) : 'Tanpa akun'}${e.active === 0 ? ' · nonaktif' : ''}</span></div>
      <span class="score-pill ${scoreCls(e.score)}" title="Skor KPI">${compact(e.score)}</span>
    </div>
    <div class="emp-metrics">
      <div><span>Actual</span><b>${fmtCompact(e.actual)}</b></div>
      <div><span>Achievement</span><b>${e.achievement == null ? '—' : compact(e.achievement) + '%'}</b></div>
      <div><span>Kunjungan</span><b>${fmtNum(e.visits)}</b></div>
      <div><span>Pipeline</span><b>${fmtCompact(e.openPipeline)}</b></div>
    </div>
    <div class="emp-bar"><i style="width:${clampPct(e.achievement)}%"></i></div>
    <div class="emp-foot">Lihat kinerja →</div>
  </a>`;
}

function statCard(label, value, hint) {
  return `<article class="kpi-card"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${value}</div><div class="kpi-hint">${hint}</div></article>`;
}

async function renderEmployees(view) {
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting">
        <h1>Kinerja Karyawan</h1>
        <p>Pantau kinerja satu karyawan dalam satu waktu — pilih akunnya, data yang tampil hanya milik karyawan tersebut.</p>
      </div>
      <div class="top-actions">
        ${livePillHtml()}
        <select class="year-select" id="year-select" title="Tahun laporan">${yearOptions(state.year, state.dashboard ? state.dashboard.years : [])}</select>
      </div>
    </div>
    <div id="emp-body"><div class="empty-note">Memuat…</div></div>`;
  $('#year-select').addEventListener('change', (e) => {
    state.year = Number(e.target.value);
    loadEmployees();
  });
  setLiveUI();
  await loadEmployees();
}

let employeeRequest = 0;
async function loadEmployees() {
  const user = state.user;
  const name = state.employeeName;
  const request = ++employeeRequest;
  const current = () => state.user === user && state.view === 'employees' && state.employeeName === name && request === employeeRequest;
  try {
    if (name) {
      const d = await api('/api/employees/detail?year=' + state.year + '&name=' + encodeURIComponent(name));
      if (!current()) return;
      state.year = d.year;
      state.employeeDetail = d;
      const sel = $('#year-select');
      if (sel) sel.innerHTML = yearOptions(d.year, d.years);
      paintSheetsBanner(d.sheets);
      if (state.view === 'employees') paintEmployeeDetail(d);
    } else {
      const d = await api('/api/employees?year=' + state.year);
      if (!current()) return;
      state.year = d.year;
      state.employees = d.employees;
      state.employeeDetail = null;
      const sel = $('#year-select');
      if (sel) sel.innerHTML = yearOptions(d.year, d.years);
      paintSheetsBanner(d.sheets);
      if (state.view === 'employees') paintEmployeeList(d);
    }
  } catch (e) {
    if (current()) handleErr(e);
  }
}

function paintEmployeeList(d) {
  const body = $('#emp-body');
  if (!body) return;
  const list = d.employees || [];
  if (!list.length) {
    body.innerHTML = `<section class="card"><div class="empty-note">Belum ada akun karyawan. Tambahkan akun Crew lewat menu Manajemen Pengguna.</div></section>`;
    return;
  }
  body.innerHTML = `
    <div class="emp-pick">
      <label for="emp-select">Pilih karyawan</label>
      <select id="emp-select" class="year-select">
        <option value="">— Pilih satu karyawan —</option>
        ${list.map((e) => `<option value="${esc(e.name)}">${esc(e.name)}${e.hasAccount ? '' : ' (tanpa akun)'}</option>`).join('')}
      </select>
      <span class="dim" style="font-size:12px">${list.length} karyawan · tahun ${d.year}</span>
    </div>
    <div class="emp-strip">${list.map(empCardHtml).join('')}</div>`;
  const pick = $('#emp-select');
  if (pick) pick.addEventListener('change', () => {
    if (pick.value) location.hash = '#/employees/' + encodeURIComponent(pick.value);
  });
}

function paintEmployeeDetail(d) {
  const body = $('#emp-body');
  if (!body) return;
  const e = d.employee;
  const p = d.perf;
  const sc = state.meta.scoring;
  const weights = state.meta.kpiWeights;
  const hintFor = (key) => {
    switch (key) {
      case 'salesAchievement': return p.target > 0 ? `Actual ${fmtRp(p.actual)} vs target ${fmtRp(p.target)}` : 'Target belum diatur untuk karyawan ini';
      case 'newCustomer': return `${p.newCustomers} customer baru (target ${sc.newCustomerTarget}/tahun)`;
      case 'conversion': return `${p.quotesWon} Won / ${p.quotesLost} Lost dari ${p.quotesTotal} quotation`;
      case 'visitActivity': return `${p.visits} kunjungan (target ${p.visitTarget}) · ${p.activityCount} aktivitas`;
      case 'pipelineDev': return `Pipeline aktif ${fmtCompact(p.openPipeline)} (target ${fmtCompact(p.pipelineTarget)})`;
      case 'collection': return p.collectionPct == null ? 'Belum ada invoice tahun ini' : `${compact(p.collectionPct)}% tertagih (target ${sc.collectionTarget}%)`;
      default: return '';
    }
  };
  const regHtml = (d.registers || []).map((r, i) => {
    const ent = state.meta.entities.find((x) => x.key === r.key);
    const cols = ent ? tableColumns(ent).filter((c) => c !== 'sales') : [];
    const inner = !r.count
      ? `<div class="empty-note">Belum ada data ${esc(r.label)} milik ${esc(e.name)} pada tahun ${d.year}.</div>`
      : `<div class="table-wrap"><table class="data-table">
          <thead><tr>${cols.map((c) => { const def = colDef(ent, c); return `<th class="${NUMERIC_TYPES.has(def.type) ? 'num' : ''}">${esc(def.label)}</th>`; }).join('')}</tr></thead>
          <tbody>${r.rows.map((row) => `<tr>${cols.map((c) => { const def = colDef(ent, c); return `<td class="${NUMERIC_TYPES.has(def.type) ? 'num' : ''}">${cellHtml(ent, c, row)}</td>`; }).join('')}</tr>`).join('')}</tbody>
        </table></div>${r.truncated ? `<div class="reg-more">Menampilkan ${r.rows.length} dari ${r.count} data terbaru.</div>` : ''}`;
    return `<details class="card emp-reg"${i === 0 && r.count ? ' open' : ''}>
      <summary><span class="card-icon" style="--accent:${esc(r.accent || '#4b9bff')}">${icon(r.icon || 'quote', 17)}</span><span>${esc(r.label)}</span><span class="reg-count">${fmtNum(r.count)} data</span></summary>
      ${inner}
    </details>`;
  }).join('');

  body.innerHTML = `
    <section class="card emp-hero">
      <div class="emp-hero-main">
        <a class="btn btn-ghost btn-sm" href="#/employees">← Semua karyawan</a>
        <div class="avatar lg">${esc(initials(e.name))}</div>
        <div class="emp-hero-id">
          <h2>${esc(e.name)}</h2>
          <p>${e.hasAccount ? `Akun @${esc(e.username)}${e.position ? ' · ' + esc(e.position) : ''}` : 'Tanpa akun terdaftar'} · Tahun ${d.year}${p.rank ? ` · Peringkat ${p.rank} dari ${d.totalEmployees} sales berdata` : ''}</p>
        </div>
        <span class="score-pill ${scoreCls(p.score)}">Skor KPI ${compact(p.score)}</span>
      </div>
    </section>
    <section class="emp-kpis">
      ${statCard('Target', p.target > 0 ? fmtCompact(p.target) : '—', p.targetSource === 'sales' ? 'Target khusus karyawan ini' : p.targetSource === 'split' ? 'Target bagi rata perusahaan' : 'Target belum diatur di Master Data')}
      ${statCard('Actual Sales', fmtCompact(p.actual), 'Dari PO valid milik karyawan ini')}
      ${statCard('Achievement', p.achievement == null ? '—' : `${compact(p.achievement)}%`, p.target > 0 ? `dari target ${fmtCompact(p.target)}` : 'Target belum diatur')}
      ${statCard('Open Pipeline', fmtCompact(p.openPipeline), `Penawaran &amp; opportunity aktif${p.pipelineTarget > 0 ? ' · target ' + fmtCompact(p.pipelineTarget) : ''}`)}
      ${statCard('Kunjungan', `${fmtNum(p.visits)}${p.visitTarget ? ' / ' + fmtNum(p.visitTarget) : ''}`, `${fmtNum(p.activityCount)} aktivitas tercatat${p.visitTarget ? ' · target s.d. bulan berjalan' : ''}`)}
      ${statCard('Customer Baru', fmtNum(p.newCustomers), `Target ${sc.newCustomerTarget} per tahun`)}
      ${statCard('Quotation', `${fmtNum(p.quotesWon)} Won`, `${fmtNum(p.quotesTotal)} penawaran · ${fmtNum(p.quotesLost)} Lost${p.conversionPct == null ? '' : ' · konversi ' + compact(p.conversionPct) + '%'}`)}
      ${statCard('Invoice', fmtCompact(p.invoiceValue), p.invoiceValue > 0 ? `Outstanding ${fmtCompact(p.invoiceOutstanding)} · tertagih ${p.collectionPct == null ? '—' : compact(p.collectionPct) + '%'}` : 'Belum ada invoice tahun ini')}
    </section>
    <div class="grid-2" style="margin-top:16px">
      <section class="card comp-card">
        <div class="card-head">
          <div class="card-icon" style="--accent:#7aa2ff">${icon('award', 20)}</div>
          <div class="card-titles"><h3>Rincian Skor KPI</h3><p>Skor akhir = Σ (bobot × skor komponen) · tahun ${d.year}</p></div>
          <span class="head-tag">${compact(p.score)}</span>
        </div>
        <div class="comp-list">${weights.map((w) => `<div class="comp-row" title="${esc(hintFor(w.key))}">
          <span class="comp-name">${esc(w.label)} <small>${w.weight}%</small></span>
          <div class="comp-track"><div class="comp-fill" style="width:${clampPct(p.components[w.key])}%"></div></div>
          <span class="comp-val">${compact(p.components[w.key] || 0)}</span>
        </div>`).join('')}</div>
      </section>
      <section class="card chart-card" style="--accent:#2ed3a3">
        <div class="card-head">
          <div class="card-icon">${icon('trend', 20)}</div>
          <div class="card-titles"><h3>Penjualan per Bulan</h3><p>Nilai PO valid milik ${esc(e.name)} · tahun ${d.year}</p></div>
        </div>
        <div class="chart" id="emp-chart"></div>
      </section>
    </div>
    <div class="sec-head"><div><h2>Data Register Milik ${esc(e.name)}</h2><p>Hanya baris dengan kolom Sales atas nama karyawan ini.</p></div></div>
    <div class="emp-regs">${regHtml}</div>`;
  paintEmployeeChart(d);
}

function paintEmployeeChart(d) {
  const box = $('#emp-chart');
  if (!box) return;
  drawBars(box, (d.monthly || []).map((m) => ({
    label: MONTHS_SHORT[m.month - 1], value: m.actual,
    tipTitle: `${MONTHS_FULL[m.month - 1]} ${d.year}`,
    tip: `${fmtRp(m.actual)}<br>${m.poCount} PO valid · ${m.visits} kunjungan · ${m.quotes} penawaran`,
  })), { id: 'emp', color: '#2ed3a3', money: true });
}

/* ---- Analysis views (09 / 10 / 11) */
async function renderAnalysis(view, kind) {
  const titles = {
    products: ['Product Performance', 'Analisis penjualan per kategori / segmen bisnis — dari Conveyor Component hingga Maintenance.'],
    salesmen: ['Salesman Performance', 'Skor KPI tiap sales: Sales Achievement 40% · New Customer 15% · Conversion 15% · Visit & Activity 10% · Pipeline 10% · Collection 10%.'],
    forecast: ['Sales Forecast & Business Alert', 'Proyeksi omzet bulan berikutnya dan peringatan dini untuk tindak lanjut.'],
  };
  const [title, sub] = titles[kind];
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting">
        <h1>${esc(title)}</h1>
        <p>${esc(sub)}</p>
      </div>
      <div class="top-actions">
        ${livePillHtml()}
        <select class="year-select" id="year-select" title="Tahun laporan">${yearOptions(state.year, state.dashboard ? state.dashboard.years : [])}</select>
      </div>
    </div>
    <div id="analysis-body"><div class="empty-note">Memuat…</div></div>`;
  $('#year-select').addEventListener('change', (e) => {
    state.year = Number(e.target.value);
    loadDashboard();
  });
  setLiveUI();
  await loadDashboard();
}

function paintProducts(d) {
  const body = $('#analysis-body');
  if (!body) return;
  const segs = d.segments;
  const totalPo = segs.reduce((a, s) => a + s.poValue, 0);
  const totalQuote = segs.reduce((a, s) => a + s.quoteValue, 0);
  body.innerHTML = `
    <div class="grid-2">
      <section class="card chart-card" style="--accent:#fbbf24">
        <div class="card-head">
          <div class="card-icon">${icon('box', 20)}</div>
          <div class="card-titles"><h3>Nilai PO per Segmen</h3><p>Realisasi penjualan (PO valid) · Tahun ${d.year}</p></div>
        </div>
        <div class="chart" id="chart-segments"></div>
      </section>
      <section class="card pipe-card">
        <div class="card-head">
          <div class="card-icon" style="--accent:#ff8a3d">${icon('quote', 20)}</div>
          <div class="card-titles"><h3>Penawaran per Segmen</h3><p>Nilai quotation &amp; yang sudah Won · Tahun ${d.year}</p></div>
        </div>
        <div id="seg-quote-list">${totalQuote === 0 ? '<div class="empty-note">Belum ada penawaran untuk tahun ini.</div>' : segs.map((s) => `<div class="pipe-row">
          <span class="pipe-name">${esc(s.segment)}</span>
          <span class="pipe-count">${fmtNum(s.quoteCount)}</span>
          <span class="pipe-val">${esc(fmtCompact(s.quoteValue))}${s.wonValue > 0 ? ` <em class="won-tag">Won ${esc(fmtCompact(s.wonValue))}</em>` : ''}</span>
        </div>`).join('')}</div>
      </section>
    </div>
    <section class="card table-card" style="margin-top:18px">
      <div class="card-head">
        <div class="card-icon" style="--accent:#fbbf24">${icon('box', 20)}</div>
        <div class="card-titles"><h3>Product &amp; Business Segment Performance</h3><p>Contoh produk tiap segmen dan kinerjanya · total PO ${esc(fmtRp(totalPo))}</p></div>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Segmen / Contoh Produk</th><th class="num">Quotation</th><th class="num">Nilai Quotation</th><th class="num">Won</th><th class="num">Nilai Won</th><th class="num">PO</th><th class="num">Nilai PO</th><th class="num">Share</th></tr></thead>
        <tbody>${segs.map((s) => `<tr>
          <td><b>${esc(s.segment)}</b><div class="seg-hint">${esc(SEGMENT_HINTS[s.segment] || '')}</div></td>
          <td class="num">${fmtNum(s.quoteCount)}</td>
          <td class="num">${esc(fmtRp(s.quoteValue))}</td>
          <td class="num">${fmtNum(s.wonCount)}</td>
          <td class="num">${esc(fmtRp(s.wonValue))}</td>
          <td class="num">${fmtNum(s.poCount)}</td>
          <td class="num">${esc(fmtRp(s.poValue))}</td>
          <td class="num">${s.sharePct == null ? '<span class="dim">—</span>' : esc(compact(s.sharePct) + '%')}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </section>`;
  const items = segs.map((s) => ({
    label: SEGMENT_SHORT[s.segment] || s.segment, value: s.poValue,
    tipTitle: s.segment, tip: `${fmtRp(s.poValue)}<br>${s.poCount} PO · ${s.quoteCount} quotation`,
  }));
  drawBars($('#chart-segments'), items, { id: 'segments', color: '#fbbf24', money: true });
}

function paintSalesmen(d) {
  const body = $('#analysis-body');
  if (!body) return;
  const weights = state.meta.kpiWeights;
  const sc = state.meta.scoring;
  if (!d.salesman.length) {
    body.innerHTML = `<section class="card"><div class="empty-note">Belum ada data sales untuk tahun ${d.year}.</div></section>`;
    return;
  }
  const tipFor = (s, key) => {
    switch (key) {
      case 'salesAchievement': return s.target > 0 ? `Actual ${fmtRp(s.actual)} vs target ${fmtRp(s.target)}` : 'Target belum diatur untuk sales ini';
      case 'newCustomer': return `${s.newCustomers} customer baru (target ${sc.newCustomerTarget}/tahun)`;
      case 'conversion': return `${s.quotesWon} Won / ${s.quotesLost} Lost dari ${s.quotesTotal} quotation`;
      case 'visitActivity': return `${s.visits} kunjungan (target ${s.visitTarget}) · ${s.activityCount} aktivitas`;
      case 'pipelineDev': return `Pipeline aktif ${fmtCompact(s.openPipeline)} (target ${fmtCompact(s.pipelineTarget)})`;
      case 'collection': return s.collectionPct == null ? 'Belum ada invoice tahun ini' : `${compact(s.collectionPct)}% tertagih (target ${sc.collectionTarget}%)`;
      default: return '';
    }
  };
  body.innerHTML = `
    <section class="card table-card">
      <div class="card-head">
        <div class="card-icon" style="--accent:#7aa2ff">${icon('award', 20)}</div>
        <div class="card-titles"><h3>KPI &amp; Pencapaian per Sales</h3><p>Skor akhir = Σ (bobot × skor komponen) · Tahun ${d.year} · arahkan kursor ke skor untuk rincian</p></div>
      </div>
      <div class="table-wrap"><table class="data-table sales-table">
        <thead><tr><th>#</th><th>Sales</th><th class="num">Target</th><th class="num">Actual</th><th class="num">Achievement</th>
          ${weights.map((w) => `<th class="num">${esc(w.label)}<div class="th-weight">${w.weight}%</div></th>`).join('')}
          <th class="num">Skor</th></tr></thead>
        <tbody>${d.salesman.map((s) => `<tr>
          <td><span class="rank-no">${s.rank}</span></td>
          <td><b>${esc(s.name)}</b><div class="seg-hint">${s.targetSource === 'split' ? 'target bagi rata' : s.targetSource === 'sales' ? 'target khusus' : 'tanpa target'}</div></td>
          <td class="num">${s.target > 0 ? esc(fmtCompact(s.target)) : '<span class="dim">—</span>'}</td>
          <td class="num">${esc(fmtCompact(s.actual))}</td>
          <td class="num">${s.achievement == null ? '<span class="dim">—</span>' : esc(compact(s.achievement) + '%')}</td>
          ${weights.map((w) => `<td class="num"><span class="comp-score" title="${esc(tipFor(s, w.key))}">${esc(compact(s.components[w.key]))}</span></td>`).join('')}
          <td class="num"><span class="score-pill ${s.score >= 70 ? 'good' : s.score >= 40 ? 'mid' : 'low'}">${esc(compact(s.score))}</span></td>
        </tr>`).join('')}</tbody>
      </table></div>
      <p class="note-line">Parameter: target customer baru ${sc.newCustomerTarget}/sales/tahun · target kunjungan ${sc.visitTargetPerMonth}/bulan · pipeline aktif minimal ${sc.pipelineMultiplier}× target · collection target ${sc.collectionTarget}%. Target penjualan diatur di menu Master Data.</p>
    </section>`;
}

function alertItemHtml(key, it) {
  let title = '';
  let sub = '';
  let right = '';
  if (key === 'overdueInvoices') {
    title = `${it.invoice_no || 'Invoice'} · ${it.customer || ''}`;
    sub = `${it.sales || '—'} · jatuh tempo ${fmtDate(it.due_date)}${it.days != null && it.days > 0 ? ` · ${fmtNum(it.days)} hari terlambat` : ''}${it.status_payment ? ' · ' + it.status_payment : ''}`;
    right = `<span class="alert-val red">${esc(fmtCompact(it.outstanding))}</span>`;
  } else if (key === 'quotesNotFollowedUp') {
    title = `${it.quotation_no || 'Penawaran'} · ${it.customer || ''}`;
    sub = `${it.sales || '—'} · ${it.status || ''} · ${it.days == null ? 'belum dijadwalkan follow-up' : `follow-up lewat ${fmtNum(it.days)} hari`}`;
    right = `<span class="alert-val">${esc(fmtCompact(it.value))}</span>`;
  } else if (key === 'opportunitiesClosing') {
    title = `${it.title || 'Opportunity'} · ${it.customer || ''}`;
    sub = `${it.sales || '—'} · ${it.stage} · ${compact(it.probability)}% · closing ${fmtDate(it.target_closing)} · ${it.days < 0 ? `lewat ${fmtNum(-it.days)} hari` : it.days === 0 ? 'hari ini' : `${fmtNum(it.days)} hari lagi`}`;
    right = `<span class="alert-val">${esc(fmtCompact(it.weighted))}</span>`;
  } else if (key === 'upcomingTenders') {
    title = `${it.quotation_no || 'Tender'} · ${it.customer || ''}`;
    sub = `${it.sales || '—'} · ${it.status} · target closing ${fmtDate(it.target_closing)} · ${it.days < 0 ? `lewat ${fmtNum(-it.days)} hari` : it.days === 0 ? 'hari ini' : `${fmtNum(it.days)} hari lagi`}`;
    right = `<span class="alert-val">${esc(fmtCompact(it.value))}</span>`;
  } else if (key === 'customersNotVisited') {
    title = it.customer || 'Customer';
    sub = `${it.sales_pic || '—'} · ${it.last_visit ? `kunjungan terakhir ${fmtDate(it.last_visit)} (${fmtNum(it.days)} hari lalu)` : 'belum pernah dikunjungi'}`;
    right = `<span class="badge badge-${STATUS_COLORS[it.status] || 'gray'}">${esc(it.status || '—')}</span>`;
  } else if (key === 'salesBelowTarget') {
    title = it.name;
    sub = `Target ${fmtCompact(it.target)} · aktual ${fmtCompact(it.actual)} · target berjalan ${compact(it.pace_pct)}%`;
    right = `<span class="alert-val red">${esc(compact(it.achievement) + '%')}</span>`;
  } else if (key === 'projectsAtRisk') {
    title = `${it.po_no || 'Delivery'} · ${it.customer || ''}`;
    sub = `${it.project ? it.project + ' · ' : ''}${it.stage} · progress ${fmtNum(it.progress)}% · ${it.days_late > 0 ? `terlambat ${fmtNum(it.days_late)} hari` : `deadline ${it.days_left === 0 ? 'hari ini' : fmtNum(it.days_left) + ' hari lagi'}`}`;
    right = `<span class="alert-val">${esc(fmtCompact(it.value))}</span>`;
  }
  return `<div class="alert-item">
    <div class="alert-main"><div class="alert-title">${esc(title)}</div><div class="alert-sub">${esc(sub)}</div></div>
    <div class="alert-right">${right}</div>
  </div>`;
}

function alertCardHtml(def, data) {
  const items = (data && data.items) || [];
  const count = (data && data.count) || 0;
  const badge = count ? `<span class="alert-count">${fmtNum(count)}</span>` : '';
  const extra = data && data.amount ? ` · ${fmtRp(data.amount)}` : (data && data.value ? ` · ${fmtCompact(data.value)}` : '');
  return `<section class="card alert-card${count ? '' : ' ok'}">
    <div class="card-head">
      <div class="card-icon" style="--accent:${def.color}">${icon(def.icon, 18)}</div>
      <div class="card-titles"><h3>${esc(def.label)} ${badge}</h3><p>${esc(def.hint)}${extra ? esc(extra) : ''}</p></div>
    </div>
    ${items.length ? `<div class="alert-list">${items.map((it) => alertItemHtml(def.key, it)).join('')}</div>` : '<div class="empty-note">Tidak ada — aman.</div>'}
  </section>`;
}

function paintForecast(d) {
  const body = $('#analysis-body');
  if (!body) return;
  const f = d.forecast;
  body.innerHTML = `
    <div class="kpi-grid forecast-grid">
      <article class="kpi-card"><div class="kpi-label">Forecast ${esc(f.monthLabel)}</div><div class="kpi-value">${esc(fmtCompact(f.weighted))}</div><div class="kpi-hint">Weighted pipeline yang diperkirakan closing bulan depan</div></article>
      <article class="kpi-card"><div class="kpi-label">Optimistic ${esc(f.monthLabel)}</div><div class="kpi-value">${esc(fmtCompact(f.optimistic))}</div><div class="kpi-hint">${fmtNum(f.count)} peluang / penawaran bertarget closing bulan depan</div></article>
      <article class="kpi-card"><div class="kpi-label">Rata-rata Omzet Bulanan</div><div class="kpi-value">${esc(fmtCompact(f.avgMonthly))}</div><div class="kpi-hint">Realisasi PO tahun ${d.year}</div></article>
      <article class="kpi-card"><div class="kpi-label">Target Bulanan</div><div class="kpi-value">${f.monthlyTarget == null ? '—' : esc(fmtCompact(f.monthlyTarget))}</div><div class="kpi-hint">Target tahunan ÷ 12</div></article>
    </div>
    <div class="alert-grid">${ALERT_DEFS.map((a) => alertCardHtml(a, d.alerts[a.key])).join('')}</div>`;
}

/* ---- Laporan Bulanan (C.E.O) */

function defaultReportPeriod() {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
}

function reportPeriodLabel(period) {
  const [y, m] = String(period || '').split('-');
  const nama = MONTHS_FULL[Number(m) - 1];
  return nama ? `${nama} ${y}` : String(period || '—');
}

async function renderReports(view) {
  const def = defaultReportPeriod();
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting"><h1>Laporan Bulanan</h1><p>Laporan resmi bulanan otomatis: presentasi bergaya VFX dan workbook Excel bergrafik, tersimpan di Google Drive — hanya untuk C.E.O.</p></div>
      <div class="top-actions rpt-actions">
        <label class="rpt-period"><span>Periode</span><input type="month" id="report-period" value="${def}" max="${def}"></label>
        <button type="button" class="btn btn-primary" data-action="gen-report">${icon('report', 16)} Buat Laporan Bulanan</button>
      </div>
    </div>
    <section class="card master-card" id="report-status"><div class="rpt-loading">Memuat status laporan…</div></section>
    <div id="report-list" class="rpt-grid"><div class="rpt-loading">Memuat arsip laporan dari Google Drive…</div></div>`;
  await loadReports();
}

async function loadReports() {
  try {
    const res = await api('/api/reports');
    state.reportList = res.reports || [];
    paintReportStatus(res.status || {});
    paintReportList();
  } catch (e) {
    if (e.status === 401) { handleErr(e); return; }
    const box = $('#report-status');
    if (box) box.innerHTML = `<div class="rpt-loading red">Gagal memuat status laporan: ${esc(e.message)}</div>`;
    const list = $('#report-list');
    if (list) list.innerHTML = `<div class="rpt-loading red">Arsip Google Drive tidak dapat dibaca: ${esc(e.message)}</div>`;
  }
}

function paintReportStatus(st) {
  const box = $('#report-status');
  if (!box) return;
  const last = st.last || null;
  const sched = st.schedule || {};
  const running = !!st.running;
  let badge;
  if (running) badge = '<span class="badge badge-amber">Sedang dibuat…</span>';
  else if (!last || last.reason === 'pembersihan') badge = '<span class="badge badge-gray">Belum ada arsip</span>';
  else badge = last.ok ? '<span class="badge badge-green">Berhasil</span>' : '<span class="badge badge-red">Gagal</span>';
  let note;
  if (last && last.reason === 'pembersihan') {
    note = `<div class="int-note">Data percobaan — termasuk arsip laporan ${esc(reportPeriodLabel(last.period))} — sudah dibersihkan · ${esc(relTime(last.at))}. Laporan bulanan berikutnya dibuat otomatis sesuai jadwal.</div>`;
  } else if (last) {
    const when = relTime(last.at);
    note = last.ok
      ? `<div class="int-note">Laporan ${esc(reportPeriodLabel(last.period))} dibuat ${last.reason === 'otomatis' ? 'otomatis oleh penjadwal' : 'manual'} · ${esc(when)}${last.files && last.files.xlsx ? ` · Excel ${fmtBytes(last.files.xlsx.size)} + presentasi ${fmtBytes(last.files.html && last.files.html.size)}` : ''}</div>`
      : `<div class="int-note red">Gagal membuat laporan ${esc(reportPeriodLabel(last.period))}: ${esc(last.error || 'kesalahan tidak diketahui')} · ${esc(when)}</div>`;
  } else {
    note = '<div class="int-note">Laporan pertama akan dibuat otomatis sesuai jadwal — atau pilih periode lalu klik “Buat Laporan Bulanan” sekarang.</div>';
  }
  box.innerHTML = `
    <div class="card-head">
      <div class="card-icon" style="--accent:#e8c56b">${icon('cloud', 20)}</div>
      <div class="card-titles"><h3>Penjadwal &amp; Penyimpanan Laporan ${badge}</h3><p>Semua data register dirangkum menjadi laporan resmi bulanan lalu diunggah ke Google Drive.</p></div>
    </div>
    <div class="int-list">
      <div class="int-row">
        <div class="card-icon" style="--accent:#58a6ff">${icon('clock', 18)}</div>
        <div class="int-main">
          <div class="int-title">Pembuatan Otomatis ${running ? '<span class="badge badge-amber">Berjalan</span>' : ''}</div>
          <div class="int-sub">Setiap ${esc(sched.text || 'tanggal 1 pukul 07.00')} WITA, seluruh data bulan sebelumnya dirangkum menjadi presentasi VFX (<b>.html</b>) dan laporan grafik Excel (<b>.xlsx</b>), lalu diarsipkan ke Google Drive.</div>
          ${note}
        </div>
      </div>
      <div class="int-row">
        <div class="card-icon" style="--accent:#b07cff">${icon('shield', 18)}</div>
        <div class="int-main">
          <div class="int-title">Akses Khusus C.E.O <span class="badge badge-purple">Terbatas</span></div>
          <div class="int-sub">Menu, arsip, pemutaran presentasi, dan unduhan Excel hanya terbuka untuk akun C.E.O — akun Crew tidak melihat menu ini dan ditolak server.</div>
        </div>
      </div>
    </div>`;
}

function paintReportList() {
  const list = $('#report-list');
  if (!list) return;
  const rows = state.reportList || [];
  if (!rows.length) {
    list.innerHTML = `<div class="card rpt-empty">
      <div class="card-icon" style="--accent:#e8c56b">${icon('report', 20)}</div>
      <b>Belum ada laporan bulanan di Google Drive</b>
      <span>Pilih periode di atas lalu klik “Buat Laporan Bulanan” untuk membuat laporan pertama — presentasi VFX dan Excel bergrafik tersimpan otomatis.</span>
    </div>`;
    return;
  }
  list.innerHTML = rows.map((r, i) => {
    const when = r.generatedAt ? relTime(r.generatedAt) : '';
    return `<article class="card rpt-card">
      <div class="rpt-cover">
        <img class="rpt-cover-logo" src="/assets/logo.jpeg" alt="KTP">
        <div class="rpt-cover-kicker">Laporan Resmi Bulanan</div>
        <div class="rpt-cover-title">${esc(r.label)}</div>
        <div class="rpt-cover-rule"></div>
        <div class="rpt-cover-sub">PT Kalimantan Teknik Prima</div>
      </div>
      <div class="rpt-body">
        <div class="rpt-head">
          <div>
            <h3>${esc(r.label)}</h3>
            <p>Periode ${esc(r.period)}${when ? ` · dibuat ${esc(when)}` : ''}</p>
          </div>
          <span class="badge badge-green">Tersimpan di Drive</span>
        </div>
        <div class="rpt-files">
          <div class="rpt-file">
            <div class="card-icon" style="--accent:#ff8a3d">${icon('report', 16)}</div>
            <div><b>Presentasi VFX</b><span>${r.html ? `${esc(r.html.name)}${r.html.size ? ' · ' + fmtBytes(r.html.size) : ''}` : 'Belum tersedia'}</span></div>
          </div>
          <div class="rpt-file">
            <div class="card-icon" style="--accent:#2ed3a3">${icon('trend', 16)}</div>
            <div><b>Laporan Grafik Excel</b><span>${r.xlsx ? `${esc(r.xlsx.name)}${r.xlsx.size ? ' · ' + fmtBytes(r.xlsx.size) : ''}` : 'Belum tersedia'}</span></div>
          </div>
        </div>
        <div class="rpt-btns">
          ${r.html ? `<button type="button" class="btn btn-primary btn-sm" data-action="play-report" data-period="${esc(r.period)}">${icon('report', 14)} Putar Presentasi</button>` : ''}
          ${r.xlsx ? `<a class="btn btn-ghost btn-sm" href="/api/reports/${esc(r.period)}/excel" download>${icon('cloud', 14)} Unduh Excel</a>` : ''}
          ${r.xlsx && r.xlsx.url ? `<a class="btn btn-ghost btn-sm" href="${esc(r.xlsx.url)}" target="_blank" rel="noopener">${icon('link', 14)} Buka di Drive</a>` : ''}
        </div>
      </div>
    </article>`;
  }).join('');
}

async function generateReport(btn) {
  const input = $('#report-period');
  const period = (input && input.value) || defaultReportPeriod();
  if (!/^\d{4}-\d{2}$/.test(period)) { showToast('Pilih periode laporan terlebih dahulu.', 'err'); return; }
  const label = reportPeriodLabel(period);
  const existing = (state.reportList || []).find((r) => r.period === period);
  if (existing && !confirm(`Laporan ${label} sudah ada di Google Drive. Buat ulang dan ganti dengan data terbaru?`)) return;
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Menyusun laporan…';
  showToast(`Menyusun laporan ${label} — presentasi & Excel sedang dibuat lalu diunggah ke Google Drive…`, 'info');
  try {
    const res = await api('/api/reports/generate', { method: 'POST', body: { period } });
    const r = res.report || {};
    showToast(`Laporan ${label} berhasil dibuat & tersimpan di Google Drive${r.files && r.files.xlsx ? ` (Excel ${fmtBytes(r.files.xlsx.size)}, presentasi ${fmtBytes(r.files.html && r.files.html.size)})` : ''}.`, 'ok');
  } catch (e) {
    if (e.status === 401) { handleErr(e); return; }
    showToast(e.message || 'Gagal membuat laporan bulanan.', 'err');
  } finally {
    btn.disabled = false;
    btn.innerHTML = old;
  }
  if (state.view === 'reports') await loadReports();
}

function openDeck(period) {
  closeDeck();
  const label = reportPeriodLabel(period);
  const wrap = document.createElement('div');
  wrap.id = 'deck-root';
  wrap.innerHTML = `<button type="button" class="deck-close" data-action="close-deck" title="Tutup presentasi (Esc)">${icon('x', 16)}</button>
    <iframe class="deck-frame" src="/api/reports/${encodeURIComponent(period)}/presentation#1" title="Presentasi Laporan Bulanan ${esc(label)}" allow="fullscreen" allowfullscreen></iframe>`;
  document.body.appendChild(wrap);
  document.body.classList.add('deck-open');
  state.deckPeriod = period;
}

function closeDeck() {
  const el = $('#deck-root');
  if (el) el.remove();
  document.body.classList.remove('deck-open');
  state.deckPeriod = null;
}

/* ---- 12 Master Data (C.E.O) */

async function renderMaster(view) {
  const o = state.meta.options;
  const weights = state.meta.kpiWeights;
  const sc = state.meta.scoring;
  const group = (title, list) => `<div class="master-group"><h4>${esc(title)}</h4><div class="chip-wrap">${list.map((x) => `<span class="badge badge-${STATUS_COLORS[x] || 'gray'}">${esc(x)}</span>`).join('')}</div></div>`;
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting"><h1>Master Data</h1><p>Target penjualan, kategori/segmen produk, status, dan parameter KPI — khusus C.E.O.</p></div>
      <div class="top-actions"><button class="btn btn-primary" data-action="add-entry">${icon('plus', 16)} Tambah Target</button></div>
    </div>
    <section class="card table-card">
      <div class="card-head">
        <div class="card-icon" style="--accent:#2ed3a3">${icon('target', 20)}</div>
        <div class="card-titles"><h3>Target Penjualan Tahunan</h3><p>Satu baris per sales per tahun; kosongkan kolom Sales untuk target total perusahaan.</p></div>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Tahun</th><th>Sales</th><th class="num">Target Penjualan</th><th>Catatan</th><th class="th-actions"></th></tr></thead>
        <tbody id="table-body"><tr><td colspan="5" class="empty-row">Memuat…</td></tr></tbody>
      </table></div>
    </section>
    <div class="split">
      <section class="card master-card">
        <div class="card-head">
          <div class="card-icon" style="--accent:#fbbf24">${icon('box', 20)}</div>
          <div class="card-titles"><h3>Kategori / Segmen Produk</h3><p>Dipakai di quotation, opportunity, dan PO</p></div>
        </div>
        <div class="master-list">${o.quoteCategories.map((c) => `<div class="master-item"><b>${esc(c)}</b><span>${esc(SEGMENT_HINTS[c] || '')}</span></div>`).join('')}</div>
      </section>
      <section class="card master-card">
        <div class="card-head">
          <div class="card-icon" style="--accent:#7aa2ff">${icon('award', 20)}</div>
          <div class="card-titles"><h3>Bobot KPI Salesman</h3><p>Total ${weights.reduce((a, w) => a + w.weight, 0)}% · parameter skor</p></div>
        </div>
        <div class="master-list">
          ${weights.map((w) => `<div class="master-item row"><b>${esc(w.label)}</b><span>${w.weight}%</span></div>`).join('')}
          <div class="master-item row"><b>Target customer baru</b><span>${sc.newCustomerTarget} / sales / tahun</span></div>
          <div class="master-item row"><b>Target kunjungan</b><span>${sc.visitTargetPerMonth} / sales / bulan</span></div>
          <div class="master-item row"><b>Pipeline aktif minimal</b><span>${sc.pipelineMultiplier}× target penjualan</span></div>
          <div class="master-item row"><b>Target collection</b><span>${sc.collectionTarget}%</span></div>
        </div>
      </section>
    </div>
    <section class="card master-card" style="margin-top:18px">
      <div class="card-head">
        <div class="card-icon" style="--accent:#b07cff">${icon('sliders', 20)}</div>
        <div class="card-titles"><h3>Status &amp; Tahapan</h3><p>Daftar pilihan dropdown di seluruh register</p></div>
      </div>
      <div class="master-groups">
        ${group('Status Quotation & Tender', o.quoteStatuses)}
        ${group('Tahap Opportunity Pipeline', o.opportunityStages)}
        ${group('Tahapan Delivery & Project', o.deliveryStages)}
        ${group('Jenis Aktivitas Harian', o.activityTypes)}
        ${group('Status Aktivitas', o.activityStatuses)}
        ${group('Status PO', o.poStatuses)}
        ${group('Status Invoice', o.invoiceStatuses)}
        ${group('Status Customer', o.customerStatuses)}
      </div>
    </section>
    <section class="card master-card" id="integrations-card" style="margin-top:18px">
      <div class="card-head">
        <div class="card-icon" style="--accent:#34a853">${icon('link', 20)}</div>
        <div class="card-titles"><h3>Integrasi Google</h3><p>Memuat status integrasi…</p></div>
      </div>
    </section>`;
  state.entity = 'targets';
  await loadMaster();
  await loadIntegrations();
}

async function loadMaster() {
  try {
    const res = await api('/api/data/targets');
    state.rows = res.rows;
    paintSheetsBanner(res.sheets);
    paintMasterTable();
  } catch (e) {
    handleErr(e);
  }
}

function paintMasterTable() {
  const body = $('#table-body');
  if (!body) return;
  if (!state.rows.length) {
    body.innerHTML = '<tr><td colspan="5" class="empty-row">Belum ada target. Klik “Tambah Target” untuk mulai mengisi.</td></tr>';
    return;
  }
  body.innerHTML = state.rows.map((r) => `<tr>
    <td><b>${esc(r.year ?? '—')}</b></td>
    <td>${r.sales ? esc(r.sales) : '<span class="badge badge-blue">Semua Sales (Total Perusahaan)</span>'}</td>
    <td class="num">${esc(fmtRp(r.target_value))}</td>
    <td>${r.notes ? esc(String(r.notes).slice(0, 60)) : '<span class="dim">—</span>'}</td>
    <td class="td-actions">
      <button class="icon-btn" data-action="edit-entry" data-id="${esc(r.id)}" title="Edit">${icon('edit', 15)}</button>
      <button class="icon-btn danger" data-action="del-entry" data-id="${esc(r.id)}" title="Hapus">${icon('trash', 15)}</button>
    </td></tr>`).join('');
}

async function loadIntegrations() {
  const box = $('#integrations-card');
  if (!box) return;
  try {
    const st = await api('/api/integrations');
    paintIntegrations(box, st);
  } catch (e) {
    if (e.status === 401) { handleErr(e); return; }
    const sub = box.querySelector('.card-titles p');
    if (sub) sub.textContent = `Status integrasi tidak dapat dimuat: ${e.message}`;
  }
}

function paintIntegrations(box, st) {
  const b = st.backup || {};
  const c = st.calendar || {};
  const e = st.email || {};
  const g = st.google || {};
  const drive = st.drive || {};
  const badge = (last, okText, errText) => {
    if (!last) return '<span class="badge badge-gray">Belum berjalan</span>';
    return last.ok ? `<span class="badge badge-green">${esc(okText)}</span>` : `<span class="badge badge-red">${esc(errText)}</span>`;
  };
  const note = (last, okText, emptyText) => {
    if (!last) return `<div class="int-note">${esc(emptyText)}</div>`;
    const when = relTime(last.at);
    if (last.ok) return `<div class="int-note">${esc(okText)} · ${when}</div>`;
    return `<div class="int-note red">${esc(last.error || 'Gagal.')} · ${when}</div>`;
  };
  const lb = b.last;
  const lc = c.last;
  const le = e.last;
  const calInfo = lc && lc.ok
    ? `${fmtNum(lc.total)} jadwal (${fmtNum(lc.created)} baru, ${fmtNum(lc.updated)} diubah, ${fmtNum(lc.deleted)} dihapus, ${fmtNum(lc.unchanged)} tetap)`
    : 'Kalender tersinkron';
  const backupInfo = lb && lb.ok
    ? `Backup ${lb.name || 'tersimpan'}${lb.removed ? ` · ${fmtNum(lb.removed)} backup lama dibersihkan` : ''}`
    : 'Backup tersimpan di Google Drive';
  const digestInfo = le && le.ok ? `Terkirim: ${le.subject || 'Ringkasan Harian'}` : 'Ringkasan harian terkirim';

  box.innerHTML = `
    <div class="card-head">
      <div class="card-icon" style="--accent:#34a853">${icon('link', 20)}</div>
      <div class="card-titles"><h3>Integrasi Google</h3><p>Terhubung sebagai ${esc(g.email || 'pemilik skrip Apps Script')} — lampiran Drive, kalender, backup, dan email ringkasan harian.</p></div>
    </div>
    <div class="int-list">
      <div class="int-row">
        <div class="card-icon" style="--accent:#4b9bff">${icon('box', 18)}</div>
        <div class="int-main">
          <div class="int-title">Google Drive — Lampiran Register <span class="badge badge-green">Aktif</span></div>
          <div class="int-sub">File dari form register diunggah ke folder “${esc(drive.folder || 'KALTECH Workspace')}/Lampiran” lalu link-nya tersimpan di kolom Lampiran. PDF, gambar, Word, Excel · maks. ${fmtNum(drive.uploadMaxMb || 6)} MB per file.</div>
          <div class="int-note">Cukup pilih file di form Tambah/Edit register — unggah otomatis saat data disimpan.</div>
        </div>
      </div>
      <div class="int-row">
        <div class="card-icon" style="--accent:#ff8a3d">${icon('calendar', 18)}</div>
        <div class="int-main">
          <div class="int-title">Google Calendar ${badge(lc, 'Tersinkron', 'Gagal')}</div>
          <div class="int-sub">Kalender “${esc((lc && lc.name) || 'KALTECH Workspace')}”: follow-up penawaran, target closing, follow-up aktivitas, dan target selesai delivery. Sinkron otomatis tiap ${fmtNum(c.everyMinutes || 15)} menit dan saat data berubah.</div>
          ${note(lc, calInfo, 'Belum pernah sinkron — jadwal akan dibuat otomatis.')}
        </div>
        <div class="int-side"><button type="button" class="btn btn-ghost btn-sm" data-action="int-calendar">${icon('calendar', 14)} Sinkron sekarang</button></div>
      </div>
      <div class="int-row">
        <div class="card-icon" style="--accent:#b07cff">${icon('cloud', 18)}</div>
        <div class="int-main">
          <div class="int-title">Backup Spreadsheet ke Drive ${badge(lb, 'Aktif', 'Gagal')}</div>
          <div class="int-sub">Salinan spreadsheet otomatis tiap ${fmtNum(b.everyHours || 24)} jam ke folder “KALTECH Workspace/Backup”; ${fmtNum(b.keep || 14)} versi terakhir disimpan.</div>
          ${note(lb, backupInfo, 'Belum ada backup — akan dibuat otomatis.')}
          ${lb && lb.ok && lb.url ? `<div class="int-note"><a class="file-link" href="${esc(lb.url)}" target="_blank" rel="noopener">${icon('eye', 14)} Buka file backup terakhir</a></div>` : ''}
        </div>
        <div class="int-side"><button type="button" class="btn btn-ghost btn-sm" data-action="int-backup">${icon('cloud', 14)} Backup sekarang</button></div>
      </div>
      <div class="int-row">
        <div class="card-icon" style="--accent:#2ed3a3">${icon('mail', 18)}</div>
        <div class="int-main">
          <div class="int-title">Email Ringkasan Harian ${badge(le, 'Aktif', 'Gagal')}</div>
          <div class="int-sub">Ringkasan KPI &amp; peringatan (invoice overdue, quotation belum di-follow-up, opportunity closing, dll.) dikirim tiap hari mulai pukul ${String(e.digestHour || 0).padStart(2, '0')}.00 ke ${esc(e.to || 'pemilik skrip Google')}.</div>
          ${note(le, digestInfo, 'Belum pernah dikirim — email harian dikirim otomatis.')}
        </div>
        <div class="int-side"><button type="button" class="btn btn-ghost btn-sm" data-action="int-email">${icon('mail', 14)} Kirim sekarang</button></div>
      </div>
      ${(() => {
        const rp = st.reports || {};
        const lr = rp.last || null;
        const rpBadge = rp.running ? '<span class="badge badge-amber">Sedang dibuat…</span>' : badge(lr, 'Aktif', 'Gagal');
        const rpInfo = lr && lr.ok ? `Laporan ${reportPeriodLabel(lr.period)} tersimpan di Drive` : 'Presentasi VFX & Excel tersimpan di Google Drive';
        return `<div class="int-row">
        <div class="card-icon" style="--accent:#e8c56b">${icon('report', 18)}</div>
        <div class="int-main">
          <div class="int-title">Laporan Bulanan ke Google Drive ${rpBadge}</div>
          <div class="int-sub">Setiap ${esc((rp.schedule && rp.schedule.text) || 'tanggal 1 pukul 07.00')} WITA seluruh data bulan sebelumnya dirangkum menjadi presentasi bergaya VFX dan workbook Excel bergrafik, lalu diarsipkan ke Google Drive — hanya dapat dilihat C.E.O.</div>
          ${note(lr, rpInfo, 'Belum ada laporan — dibuat otomatis sesuai jadwal.')}
        </div>
        <div class="int-side"><a class="btn btn-ghost btn-sm" href="#/reports">${icon('report', 14)} Buka Laporan</a></div>
      </div>`;
      })()}
    </div>`;
}

async function runIntegrationAction(action, btn) {
  const map = {
    'int-backup': ['/api/integrations/backup', 'Membuat backup…'],
    'int-calendar': ['/api/integrations/calendar', 'Menyinkronkan kalender…'],
    'int-email': ['/api/integrations/email', 'Mengirim email…'],
  };
  const cfg = map[action];
  if (!cfg) return;
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = cfg[1];
  try {
    const res = await api(cfg[0], { method: 'POST' });
    let msg;
    if (action === 'int-backup') msg = `Backup dibuat: ${res.name || 'OK'}${res.removed ? ` (${fmtNum(res.removed)} backup lama dibersihkan)` : ''}.`;
    else if (action === 'int-calendar') msg = `Kalender tersinkron: ${fmtNum(res.total)} jadwal (${fmtNum(res.created)} baru, ${fmtNum(res.deleted)} dihapus, ${fmtNum(res.unchanged)} tetap).`;
    else msg = `Email ringkasan terkirim ke ${res.to || 'C.E.O'}.`;
    showToast(msg, 'ok');
  } catch (e) {
    if (e.status === 401) { handleErr(e); return; }
    showToast(e.message || 'Aksi integrasi gagal.', 'err');
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
    await loadIntegrations();
  }
}

/* ================================================================ charts (SVG) */

function niceMax(max) {
  if (max <= 0) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = Math.pow(10, exp);
  const f = max / base;
  const nice = f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * base;
}

function drawBars(container, items, opts = {}) {
  if (!container) return;
  const W = Math.max(container.clientWidth || 320, 240);
  const H = 162;
  const padL = 46, padR = 6, padT = 12, padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = Math.max(0, ...items.map((i) => Number(i.value) || 0));
  const top = niceMax(max);
  const color = opts.color || '#4b9bff';
  const gid = 'grad-' + (opts.id || 'x');

  let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik">`;
  svg += `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="1"/><stop offset="100%" stop-color="${color}" stop-opacity="0.3"/></linearGradient></defs>`;
  for (const frac of [0, 0.5, 1]) {
    const y = padT + plotH - plotH * frac;
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${frac === 0 ? '#2b3347' : '#1c2332'}" stroke-width="1" ${frac === 0 ? '' : 'stroke-dasharray="3 4"'}/>`;
    svg += `<text x="${padL - 8}" y="${y + 3.5}" text-anchor="end" class="axis-label">${frac === 0 ? '0' : esc(axisLabel(top * frac, opts.money))}</text>`;
  }
  const step = plotW / items.length;
  const bw = Math.max(7, Math.min(26, step * 0.52));
  const showEvery = step < 30 ? 2 : 1;

  items.forEach((it, i) => {
    const v = Number(it.value) || 0;
    const cx = padL + step * i + step / 2;
    const h = top > 0 ? (v / top) * plotH : 0;
    svg += `<g class="bar-g" data-i="${i}">`;
    svg += `<rect x="${padL + step * i}" y="${padT}" width="${step}" height="${plotH}" fill="transparent"/>`;
    if (v > 0) {
      const bh = Math.max(h, 3);
      svg += `<rect class="bar" x="${cx - bw / 2}" y="${padT + plotH - bh}" width="${bw}" height="${bh}" rx="${Math.min(5, bw / 2)}" fill="url(#${gid})" style="animation-delay:${i * 16}ms"/>`;
    } else {
      svg += `<rect x="${cx - bw / 2}" y="${padT + plotH - 2}" width="${bw}" height="2" rx="1" fill="#222a3a"/>`;
    }
    if (i % showEvery === 0) svg += `<text x="${cx}" y="${H - 6}" text-anchor="middle" class="axis-label">${esc(it.label)}</text>`;
    svg += '</g>';
  });
  svg += '</svg>';
  if (max === 0) svg += '<div class="chart-empty">Belum ada data</div>';
  container.innerHTML = svg;

  container.querySelectorAll('.bar-g').forEach((g) => {
    const it = items[Number(g.dataset.i)];
    g.addEventListener('mouseenter', () => showTip(it, g));
    g.addEventListener('mouseleave', hideTip);
  });
}

function showTip(it, g) {
  const tip = $('#chart-tip');
  if (!tip) return;
  const bar = g.querySelector('.bar') || g;
  const r = bar.getBoundingClientRect();
  tip.innerHTML = `<b>${esc(it.tipTitle || it.label)}</b><br>${it.tip || ''}`;
  tip.classList.add('show');
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
  let y = r.top - th - 8;
  if (y < 8) y = r.bottom + 8;
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}
function hideTip() {
  const tip = $('#chart-tip');
  if (tip) tip.classList.remove('show');
}

/* ================================================================ data views (Crew + CEO read-only) */

async function renderDataView(view, entityKey) {
  const ent = state.meta.entities.find((e) => e.key === entityKey);
  const readOnly = state.user.role === 'ceo';
  const desc = readOnly ? ent.description.replace(/^Catat /, 'Pantau ') : ent.description;
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting">
        <h1>${esc(ent.title)}</h1>
        <p>${esc(desc)}</p>
      </div>
      <div class="top-actions">
        ${livePillHtml()}
        ${readOnly
          ? `<span class="view-only-tag">${icon('eye', 15)} Mode pantau · hanya baca</span>`
          : `<button class="btn btn-primary btn-crew-add" data-action="add-entry">${icon('plus', 18)} Tambah ${esc(ent.singular)}</button>`}
      </div>
    </div>
    ${entityKey === 'activities' && readOnly ? '<div id="activity-monitor"></div>' : ''}
    <section class="card table-card">
      <div class="table-tools">
        <div class="search-box">${icon('search', 16)}<input id="table-search" type="search" placeholder="Cari data…" autocomplete="off"></div>
        <span class="row-count" id="row-count"></span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>${tableHead(ent)}${readOnly ? '' : '<th class="th-actions"></th>'}</tr></thead>
          <tbody id="table-body"><tr><td colspan="${tableColumns(ent).length + (readOnly ? 0 : 1)}" class="empty-row">Memuat data…</td></tr></tbody>
        </table>
      </div>
    </section>`;
  $('#table-search').addEventListener('input', () => paintTable());
  setLiveUI();
  await loadList(entityKey);
}

function tableColumns(ent) {
  const crew = state.user && state.user.role !== 'ceo';
  return crew && ent.crewColumns && ent.crewColumns.length ? ent.crewColumns : ent.listColumns;
}

function colDef(ent, name) {
  return ent.fields.find((f) => f.name === name) || (ent.computed || []).find((f) => f.name === name) || { name, label: name, type: 'text' };
}

function tableHead(ent) {
  return tableColumns(ent).map((c) => {
    const d = colDef(ent, c);
    return `<th class="${NUMERIC_TYPES.has(d.type) ? 'num' : ''}">${esc(d.label)}</th>`;
  }).join('');
}

let listRequest = 0;
async function loadList(key = state.entity) {
  const user = state.user;
  const request = ++listRequest;
  try {
    const res = await api('/api/data/' + key);
    if (state.user !== user || state.view !== 'data' || state.entity !== key || request !== listRequest) return;
    state.rows = res.rows;
    paintSheetsBanner(res.sheets);
    paintTable();
    if (user.role === 'crew') reportCrewPage(key);
  } catch (e) {
    if (state.user === user && state.view === 'data' && state.entity === key && request === listRequest) handleErr(e);
  }
}

function cellHtml(ent, col, row) {
  const d = colDef(ent, col);
  const v = row[col];
  if (v === null || v === undefined || v === '') return '<span class="dim">—</span>';
  if (d.type === 'date') return esc(fmtDate(v));
  if (d.type === 'select') return `<span class="badge badge-${STATUS_COLORS[v] || 'gray'}">${esc(v)}</span>`;
  if (d.type === 'currency') return esc(fmtRp(v));
  if (d.type === 'percent') return esc(fmtNum(v) + '%');
  if (d.type === 'number') return esc(fmtNum(v));
  if (d.type === 'file') {
    const url = String(v);
    return DRIVE_URL_RE.test(url)
      ? `<a class="file-chip" href="${esc(url)}" target="_blank" rel="noopener" title="Buka lampiran di Google Drive">${icon('eye', 13)} Lampiran</a>`
      : '<span class="dim">—</span>';
  }
  const s = String(v);
  return s.length > 38 ? `<span class="truncate" title="${esc(s)}">${esc(s)}</span>` : esc(s);
}

function paintTable() {
  const ent = state.meta.entities.find((e) => e.key === state.entity);
  const body = $('#table-body');
  if (!ent || !body) return;
  const readOnly = state.user.role === 'ceo';
  if (state.entity === 'activities') paintActivityMonitor();
  const q = ($('#table-search') ? $('#table-search').value : '').trim().toLowerCase();
  const cols = tableColumns(ent).length + (readOnly ? 0 : 1);
  const rows = state.rows.filter((r) => !q || Object.values(r).join(' ').toLowerCase().includes(q));
  const cnt = $('#row-count');
  if (cnt) cnt.textContent = `${rows.length} data`;
  if (!state.rows.length) {
    body.innerHTML = readOnly
      ? `<tr><td colspan="${cols}" class="empty-row">Belum ada data. Register ini diisi oleh tim sales melalui akun masing-masing.</td></tr>`
      : `<tr><td colspan="${cols}" class="empty-row">Belum ada data. Klik “Tambah ${esc(ent.singular)}” untuk mulai mengisi.</td></tr>`;
    return;
  }
  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="${cols}" class="empty-row">Tidak ada data yang cocok dengan pencarian.</td></tr>`;
    return;
  }
  body.innerHTML = rows.map((r) => {
    const tds = tableColumns(ent).map((c) => {
      const d = colDef(ent, c);
      return `<td class="${NUMERIC_TYPES.has(d.type) ? 'num' : ''}">${cellHtml(ent, c, r)}</td>`;
    }).join('');
    const actions = readOnly ? '' : `<td class="td-actions">
      <button class="icon-btn" data-action="edit-entry" data-id="${r.id}" title="Edit">${icon('edit', 15)}</button>
      <button class="icon-btn danger" data-action="del-entry" data-id="${r.id}" title="Hapus">${icon('trash', 15)}</button>
    </td>`;
    return `<tr>${tds}${actions}</tr>`;
  }).join('');
}

function paintActivityMonitor() {
  const box = $('#activity-monitor');
  if (!box) return;
  const now = new Date();
  const y = String(state.year || now.getFullYear());
  const ym = `${y}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const yearCounts = new Map();
  const monthCounts = new Map();
  let totalYear = 0;
  let totalMonth = 0;
  for (const r of state.rows) {
    const d = String(r.date || '');
    if (d.slice(0, 4) !== y) continue;
    yearCounts.set(r.activity_type, (yearCounts.get(r.activity_type) || 0) + 1);
    totalYear += 1;
    if (d.slice(0, 7) === ym) {
      monthCounts.set(r.activity_type, (monthCounts.get(r.activity_type) || 0) + 1);
      totalMonth += 1;
    }
  }
  const active = ($('#table-search') ? $('#table-search').value : '').trim().toLowerCase();
  box.innerHTML = `
    <section class="card act-monitor">
      <div class="card-head">
        <div class="card-icon" style="--accent:#4b9bff">${icon('calendar', 20)}</div>
        <div class="card-titles"><h3>Daily Sales Activity Monitoring</h3><p>Jumlah aktivitas per jenis · Tahun ${y} · ${esc(MONTHS_FULL[now.getMonth()])} ${fmtNum(totalMonth)} dari ${fmtNum(totalYear)} aktivitas</p></div>
      </div>
      <div class="act-grid">
        ${ACTIVITY_MONITORS.map((a) => {
          const cy = yearCounts.get(a.type) || 0;
          const cm = monthCounts.get(a.type) || 0;
          const on = !!active && active === a.type.toLowerCase();
          return `<button type="button" class="act-tile${on ? ' active' : ''}${cy ? '' : ' zero'}" data-action="quick-filter" data-q="${esc(a.type)}" title="Klik untuk menyaring tabel">
            <span class="act-count">${fmtNum(cy)}</span>
            <span class="act-name">${esc(a.type)}</span>
            <span class="act-hint">${esc(a.hint)}</span>
            <span class="act-month">${fmtNum(cm)} bulan ini</span>
          </button>`;
        }).join('')}
      </div>
    </section>`;
}

async function deleteEntry(id) {
  const ent = state.meta.entities.find((e) => e.key === state.entity);
  if (!ent) return;
  if (!confirm('Hapus data ini? Tindakan ini tidak dapat dibatalkan.')) return;
  try {
    await api(`/api/data/${ent.key}/${id}`, { method: 'DELETE' });
    showToast('Data dihapus.', 'ok');
    if (state.view === 'master') await loadMaster();
    else await loadList(ent.key);
  } catch (e) {
    handleErr(e);
  }
}

/* ================================================================ entry modal */

function fileFieldHtml(f, val) {
  const link = DRIVE_URL_RE.test(val) ? val : '';
  const meta = link
    ? `<a class="file-link" href="${esc(link)}" target="_blank" rel="noopener">${icon('eye', 14)} Lihat lampiran saat ini</a><button type="button" class="btn-link" data-action="clear-file">Hapus</button>`
    : '<span class="dim">Belum ada lampiran. PDF, gambar, Word, atau Excel — maks. 6 MB.</span>';
  return `<div class="field full"><span class="field-label">${esc(f.label)}</span>
    <div class="file-field" data-file-field="${f.name}">
      <input type="file" class="file-input" data-file-input accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx">
      <input type="hidden" name="${f.name}" value="${esc(link)}">
      <div class="file-meta">${meta}</div>
    </div>
  </div>`;
}

function fieldHtml(f, row, isEdit) {
  const v = row ? row[f.name] : null;
  const val = v === null || v === undefined ? '' : String(v);
  if (f.type === 'file') return fileFieldHtml(f, val);
  const full = f.type === 'textarea' ? ' full' : '';
  const req = f.required ? ' required' : '';
  const star = f.required ? '<span class="req">*</span>' : '';
  // Crew mengisi semua kolom dengan mengetik sendiri — tanpa dropdown maupun daftar saran.
  // Ketikan yang sama dengan istilah resmi (tanpa peduli huruf besar/kecil) diseragamkan server.
  const manual = state.user && state.user.role === 'crew';
  let control = '';
  if (f.type === 'select' && !manual) {
    control = `<select name="${f.name}"${req}><option value="">— Pilih —</option>${(f.options || []).map((o) => `<option value="${esc(o)}"${o === val ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  } else if (f.type === 'select') {
    const hint = (f.options || []).length ? `mis. ${f.options.slice(0, 2).join(' / ')}` : '';
    control = `<input type="text" name="${f.name}" value="${esc(val)}"${req} autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="${esc(hint)}">`;
  } else if (f.type === 'textarea') {
    control = `<textarea name="${f.name}" rows="2"${req}>${esc(val)}</textarea>`;
  } else if (f.type === 'date') {
    const dv = val || (!isEdit && f.required ? todayISO() : '');
    control = `<input type="date" name="${f.name}" value="${esc(dv)}"${req}>`;
  } else if (NUMERIC_TYPES.has(f.type)) {
    control = `<input type="number" name="${f.name}" value="${esc(val)}" min="0"${f.max != null ? ` max="${f.max}"` : ''} step="any" inputmode="decimal" placeholder="0"${req}>`;
  } else {
    let dv = val;
    if (!isEdit && !dv && f.prefillUser) dv = state.user.name;
    const dl = f.datalist && !manual ? ` list="dl-${f.datalist}"` : '';
    const lock = f.prefillUser ? ' readonly title="Terisi otomatis sesuai akun Anda"' : '';
    control = `<input type="text" name="${f.name}" value="${esc(dv)}"${dl} autocomplete="off"${req}${lock}>`;
  }
  return `<label class="field${full}"><span class="field-label">${esc(f.label)}${star}</span>${control}</label>`;
}

function closeModal() {
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
  hideTip();
}

function openEntryModal(entityKey, row = null) {
  const ent = state.meta.entities.find((e) => e.key === entityKey);
  if (!ent) return;
  const isEdit = !!row;
  const modalUser = state.user;
  const crew = state.user && state.user.role === 'crew';
  let formBody;
  if (crew) {
    // Crew hanya melihat kolom wajib; kolom opsional dilipat agar form tetap ringkas.
    const pinned = ent.fields.filter((f) => f.prefillUser);
    const rest = ent.fields.filter((f) => !f.prefillUser);
    const mainFields = rest.filter((f) => f.required);
    const moreFields = rest.filter((f) => !f.required);
    const moreOpen = isEdit && moreFields.some((f) => row[f.name] !== null && row[f.name] !== undefined && row[f.name] !== '');
    formBody = `
          ${pinned.map((f) => `<input type="hidden" name="${f.name}" value="${esc(isEdit && row[f.name] ? row[f.name] : state.user.name)}">`).join('')}
          <div class="crew-note">${icon('users', 14)} Tersimpan atas nama <b>${esc(state.user.name)}</b>${state.user.position ? ` · ${esc(state.user.position)}` : ''}</div>
          <div class="form-grid">${mainFields.map((f) => fieldHtml(f, row, isEdit)).join('')}</div>
          ${moreFields.length ? `<details class="more-fields"${moreOpen ? ' open' : ''}>
            <summary>Detail lainnya <span class="more-count">${moreFields.length} kolom, opsional</span></summary>
            <div class="form-grid">${moreFields.map((f) => fieldHtml(f, row, isEdit)).join('')}</div>
          </details>` : ''}`;
  } else {
    formBody = `
          <div class="form-grid">${ent.fields.map((f) => fieldHtml(f, row, isEdit)).join('')}</div>`;
  }
  $('#modal-root').innerHTML = `
    <div class="modal-backdrop" data-action="backdrop">
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div>
            <h2>${isEdit ? 'Edit' : 'Tambah'} ${esc(ent.singular)}</h2>
            <p class="modal-sub">${esc(ent.title)} · tersimpan seketika dan langsung tampil di dashboard C.E.O.</p>
          </div>
          <button class="icon-btn" data-action="close-modal" title="Tutup">${icon('x', 18)}</button>
        </div>
        <div class="form-error" id="form-error" style="display:none"></div>
        <form id="entry-form" autocomplete="off">${formBody}
          <div class="modal-foot">
            <button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button>
            <button type="submit" class="btn btn-primary">${icon('check', 16)} ${isEdit ? 'Simpan Perubahan' : 'Simpan Data'}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.classList.add('modal-open');

  const form = $('#entry-form');
  form.addEventListener('change', (ev) => {
    const inp = ev.target && ev.target.closest ? ev.target.closest('input[type="file"][data-file-input]') : null;
    if (!inp) return;
    const box = inp.closest('.file-field');
    const meta = box ? box.querySelector('.file-meta') : null;
    const f = inp.files && inp.files[0];
    if (meta && f) {
      meta.innerHTML = `<span class="file-picked">${icon('check', 14)} ${esc(f.name)} · ${esc(fmtBytes(f.size))} — akan diunggah saat disimpan</span><button type="button" class="btn-link" data-action="clear-file">Batalkan</button>`;
    }
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errBox = $('#form-error');
    errBox.style.display = 'none';
    const payload = {};
    for (const f of ent.fields) {
      const el = form.elements[f.name];
      let v = el ? String(el.value).trim() : '';
      if (v === '') { payload[f.name] = null; continue; }
      if (NUMERIC_TYPES.has(f.type)) {
        const n = Number(v.replace(',', '.'));
        payload[f.name] = Number.isFinite(n) ? n : v;
      } else {
        payload[f.name] = v;
      }
    }
    const btn = form.querySelector('button[type="submit"]');
    const submitLabel = btn.innerHTML;
    const fileField = ent.fields.find((f) => f.type === 'file');
    const fileInput = fileField ? form.querySelector('input[type="file"][data-file-input]') : null;
    const picked = fileInput && fileInput.files && fileInput.files[0];
    btn.disabled = true;
    try {
      if (fileField && picked) {
        const up = await uploadAttachment(ent.key, picked, (txt) => { btn.textContent = txt; });
        if (state.user !== modalUser || $('#entry-form') !== form) return;
        payload[fileField.name] = up.url;
        btn.textContent = 'Menyimpan data…';
      }
      if (isEdit) await api(`/api/data/${ent.key}/${row.id}`, { method: 'PUT', body: payload });
      else await api(`/api/data/${ent.key}`, { method: 'POST', body: payload });
      if (state.user !== modalUser || $('#entry-form') !== form) return;
      closeModal();
      showToast(isEdit ? `${ent.singular} berhasil diperbarui.` : `${ent.singular} berhasil ditambahkan.`, 'ok');
      if (state.view === 'master') await loadMaster();
      else await loadList(ent.key);
    } catch (e) {
      if (state.user !== modalUser || $('#entry-form') !== form) return;
      if (e.status === 401) { closeModal(); handleErr(e); return; }
      errBox.textContent = e.message;
      errBox.style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.innerHTML = submitLabel;
    }
  });
  const first = form.querySelector('input:not([type="hidden"]):not([type="file"]), select, textarea');
  if (first) first.focus();
}

/* ================================================================ users view (CEO) */

async function renderUsers(view) {
  view.innerHTML = `
    <div class="topbar">
      <div class="greeting">
        <h1>Manajemen Pengguna</h1>
        <p>Tambah atau kelola akun Crew dan C.E.O tanpa menyentuh program.</p>
      </div>
      <div class="top-actions">
        <button class="btn btn-primary" data-action="add-user">${icon('userplus', 16)} Tambah Pengguna</button>
      </div>
    </div>
    <section class="card table-card">
      <div class="table-tools"><span class="row-count" id="user-count"></span></div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Jabatan</th><th>Status</th><th>Dibuat</th><th class="th-actions"></th></tr></thead>
          <tbody id="user-body"><tr><td colspan="7" class="empty-row">Memuat data…</td></tr></tbody>
        </table>
      </div>
    </section>`;
  await loadUsers();
}

let userRequest = 0;
async function loadUsers() {
  const user = state.user;
  const request = ++userRequest;
  try {
    const { users } = await api('/api/users');
    if (state.user !== user || state.view !== 'users' || request !== userRequest) return;
    state.users = users;
    paintUsers();
  } catch (e) {
    if (state.user === user && state.view === 'users' && request === userRequest) handleErr(e);
  }
}

function paintUsers() {
  const body = $('#user-body');
  if (!body) return;
  const cnt = $('#user-count');
  if (cnt) cnt.textContent = `${state.users.length} pengguna`;
  body.innerHTML = state.users.map((u) => {
    const isSelf = u.id === state.user.id;
    return `<tr>
      <td><div class="u-cell"><div class="avatar sm">${esc(initials(u.name))}</div><div><b>${esc(u.name)}</b>${isSelf ? ' <span class="you-tag">Anda</span>' : ''}</div></div></td>
      <td class="mono">${esc(u.username)}</td>
      <td><span class="badge badge-${u.role === 'ceo' ? 'amber' : 'blue'}">${u.role === 'ceo' ? 'C.E.O' : 'Crew'}</span></td>
      <td>${u.position ? esc(u.position) : '<span class="dim">—</span>'}</td>
      <td><span class="badge badge-${u.active ? 'green' : 'gray'}">${u.active ? 'Aktif' : 'Nonaktif'}</span></td>
      <td>${esc(fmtDateLocal(u.created_at))}</td>
      <td class="td-actions">
        <button class="icon-btn" data-action="edit-user" data-id="${u.id}" title="Edit">${icon('edit', 15)}</button>
        ${isSelf ? '' : `<button class="icon-btn danger" data-action="del-user" data-id="${u.id}" title="Hapus">${icon('trash', 15)}</button>`}
      </td>
    </tr>`;
  }).join('');
}

function openUserModal(user = null) {
  const isEdit = !!user;
  $('#modal-root').innerHTML = `
    <div class="modal-backdrop" data-action="backdrop">
      <div class="modal modal-sm" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div>
            <h2>${isEdit ? 'Edit Pengguna' : 'Tambah Pengguna'}</h2>
            <p class="modal-sub">${isEdit ? 'Perbarui data akun, reset password, atau ubah status.' : 'Akun baru langsung dapat digunakan untuk masuk.'}</p>
          </div>
          <button class="icon-btn" data-action="close-modal" title="Tutup">${icon('x', 18)}</button>
        </div>
        <div class="form-error" id="form-error" style="display:none"></div>
        <form id="user-form" autocomplete="off">
          <div class="form-grid">
            <label class="field"><span class="field-label">Nama Lengkap<span class="req">*</span></span><input type="text" name="name" value="${esc(user ? user.name : '')}" required></label>
            <label class="field"><span class="field-label">Username<span class="req">*</span></span><input type="text" name="username" value="${esc(user ? user.username : '')}" required placeholder="mis. andi.pratama"></label>
            <label class="field"><span class="field-label">Peran<span class="req">*</span></span>
              <select name="role" required>
                <option value="crew"${!user || user.role !== 'ceo' ? ' selected' : ''}>Crew — pengisi data</option>
                <option value="ceo"${user && user.role === 'ceo' ? ' selected' : ''}>C.E.O — pemantau dashboard</option>
              </select>
            </label>
            <label class="field"><span class="field-label">Jabatan</span><input type="text" name="position" value="${esc(user ? user.position : '')}" placeholder="mis. Sales Area Banjarmasin"></label>
            <label class="field"><span class="field-label">${isEdit ? 'Password Baru' : 'Password'}${isEdit ? '' : '<span class="req">*</span>'}</span><input type="password" name="password" placeholder="${isEdit ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}"${isEdit ? '' : ' required'} autocomplete="new-password"></label>
            ${isEdit ? `<label class="field"><span class="field-label">Status Akun</span><select name="active"><option value="1"${user.active ? ' selected' : ''}>Aktif</option><option value="0"${!user.active ? ' selected' : ''}>Nonaktif</option></select></label>` : ''}
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-ghost" data-action="close-modal">Batal</button>
            <button type="submit" class="btn btn-primary">${icon('check', 16)} ${isEdit ? 'Simpan Perubahan' : 'Buat Pengguna'}</button>
          </div>
        </form>
      </div>
    </div>`;
  document.body.classList.add('modal-open');

  const form = $('#user-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errBox = $('#form-error');
    errBox.style.display = 'none';
    const payload = {
      name: form.elements.name.value.trim(),
      username: form.elements.username.value.trim(),
      role: form.elements.role.value,
      position: form.elements.position.value.trim(),
      password: form.elements.password.value,
    };
    if (isEdit) payload.active = form.elements.active.value === '1';
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      if (isEdit) await api(`/api/users/${user.id}`, { method: 'PUT', body: payload });
      else await api('/api/users', { method: 'POST', body: payload });
      closeModal();
      showToast(isEdit ? 'Pengguna berhasil diperbarui.' : 'Pengguna berhasil dibuat.', 'ok');
      await loadUsers();
    } catch (e) {
      if (e.status === 401) { closeModal(); handleErr(e); return; }
      errBox.textContent = e.message;
      errBox.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  });
  const first = form.querySelector('input, select');
  if (first) first.focus();
}

async function deleteUser(id) {
  if (!confirm('Hapus pengguna ini? Data yang pernah diinput tetap tersimpan.')) return;
  try {
    await api(`/api/users/${id}`, { method: 'DELETE' });
    showToast('Pengguna dihapus.', 'ok');
    await loadUsers();
  } catch (e) {
    handleErr(e);
  }
}

/* ================================================================ global events */

function bindGlobalEvents() {
  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-action]');
    if (!t) return;
    const action = t.dataset.action;
    if (action === 'logout') {
      ev.preventDefault();
      await doLogout();
    } else if (action === 'close-modal') {
      ev.preventDefault();
      closeModal();
    } else if (action === 'backdrop') {
      if (ev.target === t) closeModal();
    } else if (action === 'add-entry') {
      ev.preventDefault();
      openEntryModal(state.entity);
    } else if (action === 'edit-entry') {
      ev.preventDefault();
      const row = state.rows.find((r) => String(r.id) === t.dataset.id);
      if (row) openEntryModal(state.entity, row);
    } else if (action === 'del-entry') {
      ev.preventDefault();
      await deleteEntry(t.dataset.id);
    } else if (action === 'quick-filter') {
      ev.preventDefault();
      const input = $('#table-search');
      if (!input) return;
      const q = t.dataset.q || '';
      input.value = input.value.trim().toLowerCase() === q.toLowerCase() ? '' : q;
      paintTable();
    } else if (action === 'add-user') {
      ev.preventDefault();
      openUserModal();
    } else if (action === 'edit-user') {
      ev.preventDefault();
      const u = state.users.find((x) => x.id === Number(t.dataset.id));
      if (u) openUserModal(u);
    } else if (action === 'del-user') {
      ev.preventDefault();
      await deleteUser(Number(t.dataset.id));
    } else if (action === 'clear-file') {
      ev.preventDefault();
      const box = t.closest('.file-field');
      if (!box) return;
      const inp = box.querySelector('input[type="file"]');
      const hid = box.querySelector('input[type="hidden"]');
      if (inp) inp.value = '';
      if (hid) hid.value = '';
      const meta = box.querySelector('.file-meta');
      if (meta) meta.innerHTML = '<span class="dim">Belum ada lampiran. PDF, gambar, Word, atau Excel — maks. 6 MB.</span>';
    } else if (action === 'int-backup' || action === 'int-calendar' || action === 'int-email') {
      ev.preventDefault();
      await runIntegrationAction(action, t);
    } else if (action === 'gen-report') {
      ev.preventDefault();
      await generateReport(t);
    } else if (action === 'play-report') {
      ev.preventDefault();
      openDeck(t.dataset.period);
    } else if (action === 'close-deck') {
      ev.preventDefault();
      closeDeck();
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if ($('#deck-root')) { closeDeck(); return; }
      if ($('#modal-root').innerHTML) closeModal();
    }
  });

  window.addEventListener('message', (ev) => {
    const d = ev && ev.data;
    if (d && d.kind === 'kt-deck-parent' && d.cmd === 'close') closeDeck();
  });

  window.addEventListener('hashchange', () => { route(); });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.dashboard) return;
      if (state.view === 'dashboard') paintDashboard(state.dashboard);
      else if (state.view === 'employees' && state.employeeDetail) paintEmployeeChart(state.employeeDetail);
      else if (state.view === 'products') paintProducts(state.dashboard);
    }, 150);
  });
}

boot();
