'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, hashPassword, verifyPassword, settings } = require('./db');
const { ENTITIES, OPTIONS, PO_OPEN, PO_CLOSED, QUOTE_OPEN, QUOTE_CLOSED, OPP_OPEN, OPP_CLOSED, DELIVERY_DONE, KPI_WEIGHTS, SCORING } = require('./config');
const sheets = require('./sheets');
const reports = require('./reports');

const PORT = Number(process.env.PORT) || 3210;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 7;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/* ---------------------------------------------------------------- helpers */

function sendJson(res, status, data, extraHeaders = {}) {
  if (status >= 400 && typeof data?.error === 'string') res.auditError = data.error.slice(0, 500);
  const body = JSON.stringify(data);
  const write = () => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(body);
  };
  const req = res.req;
  if (req && !req.complete && !req.readableEnded) {
    // habiskan sisa body dulu agar klien tidak menerima reset koneksi saat respons dikirim lebih awal
    let drained = 0;
    let finished = false;
    let timer = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      write();
    };
    req.on('data', (c) => { drained += c.length; if (drained > 4 * 1024 * 1024) finish(); });
    req.once('end', finish);
    req.once('error', finish);
    timer = setTimeout(finish, 3000);
    if (timer.unref) timer.unref();
    return;
  }
  write();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > 512 * 1024) {
        tooLarge = true;
        chunks.length = 0;
        reject(Object.assign(new Error('Payload terlalu besar.'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) return;
      if (!chunks.length) return resolve({});
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid body');
        resolve(data);
      } catch {
        reject(Object.assign(new Error('Format JSON tidak valid.'), { status: 400 }));
      }
    });
    req.once('aborted', () => reject(Object.assign(new Error('Permintaan terputus.'), { status: 400 })));
    req.on('error', reject);
  });
}

function parseCookies(header) {
  const out = Object.create(null);
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const raw = part.slice(i + 1).trim();
    let val = raw;
    try { val = decodeURIComponent(raw); } catch { /* nilai rusak dibiarkan apa adanya */ }
    out[part.slice(0, i).trim()] = val;
  }
  return out;
}

const safeUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, position: u.position });

function getSession(req) {
  const token = parseCookies(req.headers.cookie).sid;
  if (!token) return null;
  const row = db.prepare(
    'SELECT s.token AS session_token, s.expires_at, u.id, u.username, u.name, u.role, u.position, u.active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  ).get(token);
  if (!row) return null;
  if (row.expires_at < new Date().toISOString() || !row.active) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    recordCrewAction(row, 'session_expired', null, null, { reason: row.active ? 'Masa sesi berakhir' : 'Akun dinonaktifkan' });
    closeUserStreams(row.id, token);
    return null;
  }
  return row;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400 * 1000);
  const expired = db.prepare('SELECT s.token, u.id, u.username, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.expires_at < ?').all(now.toISOString());
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  for (const old of expired) {
    recordCrewAction(old, 'session_expired', null, null, { reason: 'Masa sesi berakhir' });
    closeUserStreams(old.id, old.token);
  }
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token, userId, now.toISOString(), expires.toISOString()
  );
  return token;
}

const sessionCookie = (token, maxAgeSec) =>
  `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`;

/* ---------------------------------------------------------------- realtime */

const sseClients = new Map();

function writeEvent(res, message) {
  try {
    if (res.destroyed || res.writableEnded) return;
    if (!res.write(message)) res.destroy();
  } catch { res.destroy(); }
}

function broadcast(payload) {
  const msg = `event: changed\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [res, client] of sseClients) {
    if (client.role !== 'ceo') {
      if (payload.type === 'monitoring' || payload.entity === '__users' || payload.entity === 'targets') continue;
      if (payload.entity !== 'sheets' && payload.byId !== client.id && !ENTITIES[payload.entity]?.shared) continue;
    }
    writeEvent(res, msg);
  }
}

function recordCrewAction(user, action, entity = null, recordId = null, detail = {}) {
  if (user.role !== 'crew') return;
  const at = new Date().toISOString();
  const r = db.prepare('INSERT INTO crew_audit (user_id, username, name, action, entity, record_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(user.id, user.username, user.name, action, entity, recordId == null ? null : String(recordId), JSON.stringify(detail), at);
  broadcast({ type: 'monitoring', by: user.name, byId: user.id, action, auditId: Number(r.lastInsertRowid), at });
}

function closeUserStreams(userId, token = null) {
  for (const [res, client] of sseClients) {
    if (client.id === userId && (!token || client.token === token)) res.end();
  }
}

function handleEvents(req, res) {
  const user = getSession(req);
  if (!user) { sendJson(res, 401, { error: 'Sesi berakhir. Silakan masuk kembali.' }); return; }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  sseClients.set(res, { id: user.id, role: user.role, token: user.session_token });
  const ping = setInterval(() => {
    try {
      const current = getSession(req);
      if (!current || current.role !== user.role) { res.end(); return; }
      writeEvent(res, ': ping\n\n');
    } catch (err) {
      console.error('[sse]', err);
      res.destroy();
    }
  }, 25000);
  res.on('error', () => res.destroy());
  res.once('close', () => {
    clearInterval(ping);
    sseClients.delete(res);
    if (user.role === 'crew') broadcast({ type: 'monitoring', action: 'presence', byId: user.id });
  });
  writeEvent(res, `retry: 2000\n\nevent: hello\ndata: ${JSON.stringify({ user: user.name })}\n\n`);
  if (user.role === 'crew') broadcast({ type: 'monitoring', action: 'presence', byId: user.id });
}

function crewMonitor(params) {
  const clauses = [];
  const args = [];
  for (const [key, column] of [['userId', 'user_id'], ['before', 'id']]) {
    if (!params.has(key) || params.get(key) === '') continue;
    const n = Number(params.get(key));
    if (!Number.isSafeInteger(n) || n <= 0) throw Object.assign(new Error('Filter aktivitas tidak valid.'), { status: 400 });
    clauses.push(`${column} ${key === 'before' ? '<' : '='} ?`);
    args.push(n);
  }
  const actions = ['login', 'login_failed', 'logout', 'session_expired', 'view', 'create', 'update', 'delete', 'upload', 'rejected'];
  const action = params.get('action');
  if (action) {
    if (!actions.includes(action)) throw Object.assign(new Error('Jenis aktivitas tidak valid.'), { status: 400 });
    clauses.push('action = ?'); args.push(action);
  }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM crew_audit ${where} ORDER BY id DESC LIMIT 51`).all(...args);
  const more = rows.length > 50;
  const entries = rows.slice(0, 50).map((r) => ({ ...r, detail: JSON.parse(r.detail) }));
  const now = new Date().toISOString();
  const crew = listUsers().filter((u) => u.role === 'crew').map((u) => {
    const session = db.prepare('SELECT COUNT(*) AS count, MAX(created_at) AS lastLogin FROM sessions WHERE user_id = ? AND expires_at > ?').get(u.id, now);
    const online = !!u.active && [...sseClients.values()].some((c) => c.id === u.id);
    const last = db.prepare('SELECT action, entity, created_at FROM crew_audit WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(u.id) || null;
    const view = db.prepare("SELECT entity FROM crew_audit WHERE user_id = ? AND action = 'view' ORDER BY id DESC LIMIT 1").get(u.id);
    const login = db.prepare("SELECT created_at FROM crew_audit WHERE user_id = ? AND action = 'login' ORDER BY id DESC LIMIT 1").get(u.id);
    return { ...u, online, loggedIn: !!u.active && session.count > 0, sessions: session.count, lastLogin: login?.created_at || session.lastLogin, last, page: view?.entity || null };
  });
  return { crew, entries, nextBefore: more ? entries[entries.length - 1].id : null, generatedAt: now };
}

/* ------------------------------------------------------------------- meta */

function handleMeta(res, user) {
  const entities = Object.values(ENTITIES).map((e) => ({
    key: e.key,
    label: e.label,
    title: e.title,
    singular: e.singular,
    icon: e.icon,
    accent: e.accent,
    description: e.description,
    shared: !!e.shared,
    ceoOnly: !!e.ceoOnly,
    fields: e.fields.map((f) => ({ ...f, options: f.options ? OPTIONS[f.options] : undefined })),
    computed: e.computed || [],
    listColumns: e.listColumns,
    crewColumns: e.crewColumns,
  }));
  sendJson(res, 200, {
    entities,
    options: OPTIONS,
    poOpen: PO_OPEN,
    poClosed: PO_CLOSED,
    quoteOpen: QUOTE_OPEN,
    quoteClosed: QUOTE_CLOSED,
    oppOpen: OPP_OPEN,
    oppClosed: OPP_CLOSED,
    deliveryDone: DELIVERY_DONE,
    kpiWeights: KPI_WEIGHTS,
    scoring: SCORING,
    user: safeUser(user),
  });
}

/* ------------------------------------------------------------------- data */

const NUMERIC_TYPES = new Set(['currency', 'percent', 'number']);

// Kunci pembanding longgar: "customer visit", "Customer  Visit", "CUSTOMER-VISIT" dianggap sama.
const normKey = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

function validateEntity(entity, body) {
  const values = {};
  const errors = [];
  for (const f of entity.fields) {
    let raw = body[f.name];
    if (typeof raw === 'string') raw = raw.trim();
    const empty = raw === undefined || raw === null || raw === '';
    if (empty) {
      if (f.required) errors.push(`${f.label} wajib diisi.`);
      values[f.name] = null;
      continue;
    }
    if (NUMERIC_TYPES.has(f.type)) {
      const n = Number(String(raw).replace(',', '.'));
      if (!Number.isFinite(n)) { errors.push(`${f.label} harus berupa angka.`); continue; }
      if (n < 0) { errors.push(`${f.label} tidak boleh negatif.`); continue; }
      if (f.integer && !Number.isInteger(n)) { errors.push(`${f.label} harus berupa bilangan bulat.`); continue; }
      if (f.max != null && n > f.max) { errors.push(`${f.label} maksimal ${f.max}.`); continue; }
      values[f.name] = n;
    } else if (f.type === 'date') {
      const s = String(raw);
      let ok = /^\d{4}-\d{2}-\d{2}$/.test(s);
      if (ok) {
        const [y, m, d] = s.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        ok = dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
      }
      if (!ok) { errors.push(`${f.label} harus berupa tanggal yang valid.`); continue; }
      values[f.name] = s;
    } else if (f.type === 'select') {
      // Crew mengetik manual: istilah resmi diseragamkan otomatis, ketikan lain disimpan apa adanya.
      const opts = OPTIONS[f.options] || [];
      const s = String(raw).replace(/\s+/g, ' ').trim();
      const matched = opts.find((o) => normKey(o) === normKey(s));
      if (!matched && s.length > 120) { errors.push(`${f.label} terlalu panjang (maks. 120 karakter).`); continue; }
      values[f.name] = matched || s;
    } else if (f.type === 'file') {
      const s = String(raw);
      if (!/^https:\/\/drive\.google\.com\/\S+$/.test(s) || s.length > 500) { errors.push(`${f.label} tidak valid.`); continue; }
      values[f.name] = s;
    } else {
      const max = f.type === 'textarea' ? 3000 : 300;
      if (String(raw).length > max) { errors.push(`${f.label} terlalu panjang (maks. ${max} karakter).`); continue; }
      values[f.name] = String(raw);
    }
  }
  return { values, errors };
}

function decorateRow(entity, row) {
  const out = { ...row };
  if (entity.key === 'quotations' || entity.key === 'opportunities') {
    out.weighted = row.value != null && row.probability != null
      ? Math.round(row.value * row.probability) / 100
      : null;
  }
  if (entity.key === 'invoices') {
    out.outstanding = row.value != null
      ? Math.round((row.value - (row.paid_value || 0)) * 100) / 100
      : null;
  }
  return out;
}

const MATCH_FIELDS = {
  activities: ['date', 'customer', 'sales'],
  opportunities: ['title', 'customer'],
  quotations: ['quotation_no'],
  pos: ['po_no'],
  deliveries: ['po_no', 'customer'],
  invoices: ['invoice_no'],
  customers: ['customer'],
  targets: ['year', 'sales'],
};

const SALES_FIELD = {
  activities: 'sales',
  opportunities: 'sales',
  quotations: 'sales',
  pos: 'sales',
  deliveries: 'sales',
  invoices: 'sales',
  customers: 'sales_pic',
  targets: null,
};

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function ownsRow(entity, row, user) {
  if (entity.shared) return true;
  return sameName(row[SALES_FIELD[entity.key]], user.name);
}

function canWrite(entity, user) {
  return entity.ceoOnly ? user.role === 'ceo' : user.role === 'crew';
}

function writeDenied(res, entity) {
  return sendJson(res, 403, {
    error: entity.ceoOnly ? 'Hanya C.E.O yang dapat mengelola Master Data.' : 'Hanya role Crew yang dapat mengisi data.',
  });
}

/* Kepemilikan register ditentukan oleh nama sales; Crew tidak boleh mengatasnamakan sales lain. */
function pinOwner(entity, user, values) {
  if (entity.shared || user.role !== 'crew') return;
  const field = SALES_FIELD[entity.key];
  if (field) values[field] = user.name;
}

function countOwnedRows(name) {
  let count = 0;
  for (const entity of Object.values(ENTITIES)) {
    if (entity.shared) continue;
    const field = SALES_FIELD[entity.key];
    if (!field) continue;
    count += sheets.getRows(entity.key).filter((r) => sameName(r[field], name)).length;
  }
  return count;
}

function matchFor(entity, row) {
  const match = {};
  if (row.id !== null && row.id !== undefined && !/^row-\d+$/.test(String(row.id))) match.id = String(row.id);
  for (const f of MATCH_FIELDS[entity.key] || []) {
    if (row[f] !== null && row[f] !== undefined && row[f] !== '') match[f] = row[f];
  }
  return match;
}

function findCachedRow(entity, id) {
  const key = String(id);
  return sheets.getRows(entity.key).find((r) => String(r.id) === key) || null;
}

function requireCurrentSession(req, user) {
  const current = getSession(req);
  if (!current || current.id !== user.id || current.role !== user.role || current.name !== user.name || current.username !== user.username) {
    throw Object.assign(new Error('Sesi atau akun berubah. Silakan masuk kembali.'), { status: 401 });
  }
  if (req.aborted) throw Object.assign(new Error('Permintaan terputus.'), { status: 400 });
  return current;
}

function checkRegisterWrite(req, user, entity, existing = null) {
  requireCurrentSession(req, user);
  if (!sheets.status().ok) throw Object.assign(new Error('Google Sheet belum tersinkron. Tunggu koneksi pulih sebelum menyimpan.'), { status: 503 });
  if (existing && JSON.stringify(findCachedRow(entity, existing.id)) !== JSON.stringify(existing)) {
    throw Object.assign(new Error('Data telah berubah. Muat ulang sebelum menyimpan kembali.'), { status: 409 });
  }
}

function auditRowDetail(entity, row, previous = null, deleted = false) {
  const reference = row.po_no || row.quotation_no || row.invoice_no || row.customer || row.title || row.date || '';
  const fields = entity.fields.filter((f) => !previous || String(previous[f.name] ?? '') !== String(row[f.name] ?? ''));
  return { reference, changes: fields.map((f) => ({ field: f.name, before: deleted ? row[f.name] ?? null : previous ? previous[f.name] ?? null : null, after: deleted ? null : row[f.name] ?? null })) };
}

function listRows(entity, user) {
  let rows = sheets.getRows(entity.key);
  if (user.role === 'crew' && !entity.shared) rows = rows.filter((r) => ownsRow(entity, r, user));
  return rows.map((r) => decorateRow(entity, r));
}

async function createRow(entity, user, req, res) {
  if (!canWrite(entity, user)) return writeDenied(res, entity);
  const body = await readJson(req);
  const { values, errors } = validateEntity(entity, body);
  if (errors.length) return sendJson(res, 400, { error: errors[0], errors });
  pinOwner(entity, user, values);
  const now = new Date().toISOString();
  const newId = await sheets.append(entity.key, values, () => checkRegisterWrite(req, user, entity));
  const cached = findCachedRow(entity, newId);
  const row = cached
    ? decorateRow(entity, cached)
    : decorateRow(entity, {
      id: newId, _row: null, ...values, created_at: now, creator_name: user.name,
    });
  recordCrewAction(user, 'create', entity.key, row.id, auditRowDetail(entity, row));
  broadcast({ type: 'changed', entity: entity.key, action: 'create', by: user.name, byId: user.id, at: now });
  if (CAL_ENTITIES.has(entity.key)) scheduleCalendarSync();
  sendJson(res, 201, { row });
}

async function updateRow(entity, user, id, req, res) {
  if (!canWrite(entity, user)) return writeDenied(res, entity);
  const existing = findCachedRow(entity, id);
  if (!existing) return sendJson(res, 404, { error: 'Data tidak ditemukan.' });
  if (!ownsRow(entity, existing, user)) {
    return sendJson(res, 403, { error: 'Anda hanya dapat mengubah data milik sendiri.' });
  }
  const body = await readJson(req);
  const { values, errors } = validateEntity(entity, body);
  if (errors.length) return sendJson(res, 400, { error: errors[0], errors });
  pinOwner(entity, user, values);
  const now = new Date().toISOString();
  const newId = await sheets.update(entity.key, existing._row, matchFor(entity, existing), values, () => checkRegisterWrite(req, user, entity, existing));
  const cached = findCachedRow(entity, newId);
  const row = cached
    ? decorateRow(entity, cached)
    : decorateRow(entity, { id: newId, _row: existing._row, ...values, created_at: existing.created_at, creator_name: user.name });
  recordCrewAction(user, 'update', entity.key, row.id, auditRowDetail(entity, row, existing));
  broadcast({ type: 'changed', entity: entity.key, action: 'update', by: user.name, byId: user.id, at: now });
  if (CAL_ENTITIES.has(entity.key)) scheduleCalendarSync();
  sendJson(res, 200, { row });
}

async function deleteRow(entity, user, id, res) {
  if (!canWrite(entity, user)) return writeDenied(res, entity);
  const existing = findCachedRow(entity, id);
  if (!existing) return sendJson(res, 404, { error: 'Data tidak ditemukan.' });
  if (!ownsRow(entity, existing, user)) {
    return sendJson(res, 403, { error: 'Anda hanya dapat menghapus data milik sendiri.' });
  }
  await sheets.remove(entity.key, existing._row, matchFor(entity, existing), () => checkRegisterWrite(res.req, user, entity, existing));
  recordCrewAction(user, 'delete', entity.key, existing.id, auditRowDetail(entity, existing, null, true));
  broadcast({ type: 'changed', entity: entity.key, action: 'delete', by: user.name, byId: user.id, at: new Date().toISOString() });
  if (CAL_ENTITIES.has(entity.key)) scheduleCalendarSync();
  sendJson(res, 200, { ok: true });
}

/* -------------------------------------------------------------- dashboard */

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const pad2 = (n) => String(n).padStart(2, '0');
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sumBy = (arr, fn) => arr.reduce((a, r) => a + (Number(fn(r)) || 0), 0);
const isVisit = (r) => r.activity_type === 'Customer Visit' || r.activity_type === 'Visit';

function altYear(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysUntil(iso, today) {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

function computeDashboard(searchParams) {
  const now = new Date();
  const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const qYear = Number(searchParams.get('year'));
  const year = Number.isInteger(qYear) && qYear >= 2000 && qYear <= 2100 ? qYear : now.getFullYear();
  const y = String(year);
  const yPrev = String(year - 1);
  const inYear = (date, yr = y) => !!date && String(date).slice(0, 4) === yr;

  const invoices = sheets.getRows('invoices');
  const activities = sheets.getRows('activities');
  const pos = sheets.getRows('pos');
  const quotations = sheets.getRows('quotations');
  const customers = sheets.getRows('customers');
  const opportunities = sheets.getRows('opportunities');
  const deliveries = sheets.getRows('deliveries');
  const targets = sheets.getRows('targets');

  /* ---- Invoice: nilai & jumlah invoice per bulan (berdasarkan Tanggal Invoice) */
  const invoice = {
    count: 0, value: 0, outstanding: 0, paid: 0,
    monthly: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0, value: 0 })),
  };
  for (const r of invoices) {
    if (!inYear(r.invoice_date)) continue;
    const val = r.value || 0;
    const out = Math.max(0, val - (r.paid_value || 0));
    const m = Number(r.invoice_date.slice(5, 7)) - 1;
    invoice.count += 1;
    invoice.value += val;
    invoice.outstanding += out;
    invoice.monthly[m].count += 1;
    invoice.monthly[m].value += val;
  }
  invoice.paid = invoice.value - invoice.outstanding;

  /* ---- Kunjungan: jumlah aktivitas kunjungan (Customer Visit / Visit lama) per bulan */
  const kunjungan = {
    total: 0,
    totalActivities: 0,
    monthly: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0 })),
  };
  for (const r of activities) {
    if (!inYear(r.date)) continue;
    kunjungan.totalActivities += 1;
    if (isVisit(r)) {
      kunjungan.total += 1;
      kunjungan.monthly[Number(r.date.slice(5, 7)) - 1].count += 1;
    }
  }

  /* ---- PO: open vs closed per bulan (berdasarkan Tanggal PO) */
  const openSet = new Set(PO_OPEN);
  const closedSet = new Set(PO_CLOSED);
  const poOpen = { count: 0, value: 0, monthly: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0, value: 0 })) };
  const poClosed = { count: 0, value: 0, monthly: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0, value: 0 })) };
  for (const r of pos) {
    if (!inYear(r.po_date)) continue;
    const bucket = openSet.has(r.status_delivery) ? poOpen : closedSet.has(r.status_delivery) ? poClosed : null;
    if (!bucket) continue;
    const m = Number(r.po_date.slice(5, 7)) - 1;
    const val = r.value || 0;
    bucket.count += 1;
    bucket.value += val;
    bucket.monthly[m].count += 1;
    bucket.monthly[m].value += val;
  }

  /* ---- Ringkasan pipeline penawaran per status (tahun terpilih) */
  const quoteOpenSet = new Set(QUOTE_OPEN);
  const oppOpenSet = new Set(OPP_OPEN);
  const pipeMap = new Map(OPTIONS.quoteStatuses.map((s) => [s, { status: s, count: 0, value: 0, weighted: 0 }]));
  for (const r of quotations) {
    if (!inYear(r.date)) continue;
    const row = pipeMap.get(r.status);
    if (!row) continue;
    row.count += 1;
    row.value += r.value || 0;
    row.weighted += ((r.value || 0) * (r.probability || 0)) / 100;
  }
  const pipeline = [...pipeMap.values()].map((p) => ({ ...p, weighted: round2(p.weighted) }));

  /* ---- KPI utama (01 Executive Dashboard) */
  const posYear = pos.filter((r) => inYear(r.po_date));
  const posValid = posYear.filter((r) => r.status_delivery !== 'Cancelled');
  const actual = round2(sumBy(posValid, (r) => r.value));
  const prevActual = round2(sumBy(pos.filter((r) => inYear(r.po_date, yPrev) && r.status_delivery !== 'Cancelled'), (r) => r.value));
  const growthPct = prevActual > 0 ? round1(((actual - prevActual) / prevActual) * 100) : null;

  const targetsYear = targets.filter((r) => Number(r.year) === year);
  const companyTargetRows = targetsYear.filter((r) => !r.sales);
  const perSalesTargetRows = targetsYear.filter((r) => !!r.sales);
  const companyTarget = round2(sumBy(companyTargetRows, (r) => r.target_value));
  const totalPerSalesTarget = round2(sumBy(perSalesTargetRows, (r) => r.target_value));
  const targetValue = companyTarget > 0 ? companyTarget : totalPerSalesTarget;
  const targetSource = companyTarget > 0 ? 'company' : perSalesTargetRows.length ? 'sales' : null;
  const achievement = targetValue > 0 ? round1((actual / targetValue) * 100) : null;

  const openQuotes = quotations.filter((r) => inYear(r.date) && quoteOpenSet.has(r.status));
  const openQuoteValue = round2(sumBy(openQuotes, (r) => r.value));
  const oppYear = opportunities.filter((r) => inYear(r.date) || inYear(r.target_closing));
  const openOpps = oppYear.filter((r) => oppOpenSet.has(r.stage));
  const openOppValue = round2(sumBy(openOpps, (r) => r.value));
  const openPipeline = round2(openQuoteValue + openOppValue);

  const salesRepsActual = [...new Map(
    posValid.filter((r) => r.sales).map((r) => [r.sales.trim().toLowerCase(), r.sales.trim()]),
  ).values()];
  const avgSales = salesRepsActual.length ? round2(actual / salesRepsActual.length) : 0;

  const costed = posValid.filter((r) => r.cost != null && r.value != null);
  const costedValue = round2(sumBy(costed, (r) => r.value));
  const costedCost = round2(sumBy(costed, (r) => r.cost));
  const grossProfit = costed.length ? round2(costedValue - costedCost) : null;
  const grossMargin = costedValue > 0 ? round1(((costedValue - costedCost) / costedValue) * 100) : null;

  const actualMonthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, count: 0, value: 0 }));
  for (const r of posValid) {
    const m = actualMonthly[Number(r.po_date.slice(5, 7)) - 1];
    m.count += 1;
    m.value += r.value || 0;
  }
  for (const m of actualMonthly) m.value = round2(m.value);

  const kpi = {
    year,
    target: targetValue,
    targetSource,
    actual,
    achievement,
    poCount: posValid.length,
    poCountAll: posYear.length,
    openPipeline,
    openPipelineQuotes: openQuoteValue,
    openPipelineOpps: openOppValue,
    openQuoteCount: openQuotes.length,
    openQuoteValue,
    growthPct,
    prevYear: year - 1,
    prevYearActual: prevActual,
    avgSales,
    salesRepCount: salesRepsActual.length,
    grossProfit,
    grossMargin,
    costedCount: costed.length,
    costedValue,
  };

  /* ---- Sales Pipeline & Opportunity (04) */
  const funnelMap = new Map(OPTIONS.opportunityStages.map((s) => [s, { stage: s, open: oppOpenSet.has(s), count: 0, value: 0, weighted: 0 }]));
  for (const r of oppYear) {
    const f = funnelMap.get(r.stage);
    if (!f) continue;
    f.count += 1;
    f.value += r.value || 0;
    f.weighted += ((r.value || 0) * (r.probability || 0)) / 100;
  }
  const funnel = [...funnelMap.values()].map((f) => ({ ...f, value: round2(f.value), weighted: round2(f.weighted) }));

  /* ---- Product & Business Segment Performance (09) */
  const segments = OPTIONS.quoteCategories.map((seg) => ({
    segment: seg, quoteCount: 0, quoteValue: 0, wonCount: 0, wonValue: 0, poCount: 0, poValue: 0,
  }));
  const segMap = new Map(segments.map((s) => [s.segment, s]));
  for (const r of quotations) {
    if (!inYear(r.date)) continue;
    const s = segMap.get(r.category);
    if (!s) continue;
    s.quoteCount += 1;
    s.quoteValue += r.value || 0;
    if (r.status === 'Won') { s.wonCount += 1; s.wonValue += r.value || 0; }
  }
  for (const r of posValid) {
    const s = segMap.get(r.category);
    if (!s) continue;
    s.poCount += 1;
    s.poValue += r.value || 0;
  }
  const segTotalPo = sumBy(segments, (s) => s.poValue);
  for (const s of segments) {
    s.quoteValue = round2(s.quoteValue);
    s.wonValue = round2(s.wonValue);
    s.poValue = round2(s.poValue);
    s.sharePct = segTotalPo > 0 ? round1((s.poValue / segTotalPo) * 100) : null;
  }

  /* ---- Sales Order & Invoice Monitoring (tahapan PO Received s.d. Outstanding) */
  const normKey = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  const ORDER_FLOW_STAGES = [
    ['PO Received', 'PO diterima'],
    ['Order Processing', 'Proses pengadaan'],
    ['Material Delivery', 'Pengiriman barang'],
    ['Installation', 'Pelaksanaan pekerjaan'],
    ['BAST', 'Berita acara serah terima'],
    ['Invoice Submitted', 'Invoice dikirim'],
    ['Payment', 'Pembayaran customer'],
    ['Outstanding', 'Piutang belum dibayar'],
  ];
  const DELIVERY_STAGE_RANK = { 'PO Received': 0, 'Order Processing': 1, 'Material Delivery': 2, Installation: 3, BAST: 4, Completed: 4 };
  const PO_STATUS_RANK = { 'Not Started': 0, 'In Progress': 1, Partial: 2, Delivered: 2 };
  const deliveryRankByPo = new Map();
  for (const r of deliveries) {
    const k = normKey(r.po_no);
    const rank = DELIVERY_STAGE_RANK[r.stage];
    if (!k || rank == null) continue;
    deliveryRankByPo.set(k, Math.max(deliveryRankByPo.has(k) ? deliveryRankByPo.get(k) : -1, rank));
  }
  const invoiceByPo = new Map();
  for (const r of invoices) {
    const k = normKey(r.po_no);
    if (!k) continue;
    const cur = invoiceByPo.get(k) || { value: 0, outstanding: 0, overdue: false };
    const val = r.value || 0;
    const out = Math.max(0, val - (r.paid_value || 0));
    cur.value += val;
    cur.outstanding += out;
    if (out > 0 && r.status_payment !== 'Paid' && (r.status_payment === 'Overdue' || (!!r.due_date && r.due_date < today))) cur.overdue = true;
    invoiceByPo.set(k, cur);
  }
  const orderFlow = ORDER_FLOW_STAGES.map(([stage, hint]) => ({ stage, hint, count: 0, value: 0 }));
  for (const r of posValid) {
    const k = normKey(r.po_no);
    const inv = k ? invoiceByPo.get(k) : null;
    let stageIdx;
    if (inv && inv.value > 0) {
      if (inv.outstanding <= 0) stageIdx = 6; // Payment
      else stageIdx = inv.overdue ? 7 : 5; // Outstanding / Invoice Submitted
    } else {
      const dRank = k ? deliveryRankByPo.get(k) : undefined;
      if (dRank != null) stageIdx = dRank;
      else {
        const pRank = PO_STATUS_RANK[r.status_delivery];
        stageIdx = pRank != null ? pRank : 0;
      }
    }
    orderFlow[stageIdx].count += 1;
    orderFlow[stageIdx].value += r.value || 0;
  }
  for (const s of orderFlow) s.value = round2(s.value);
  const orderFlowTotal = orderFlow.reduce((acc, s) => ({ count: acc.count + s.count, value: acc.value + s.value }), { count: 0, value: 0 });

  /* ---- Salesman Performance (10) */
  const monthsElapsed = year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const pacePct = round1((monthsElapsed / 12) * 100);
  const repNames = new Map();
  const addRep = (n) => {
    const s = String(n || '').trim();
    if (!s) return;
    const k = s.toLowerCase();
    if (!repNames.has(k)) repNames.set(k, s);
  };
  posYear.forEach((r) => addRep(r.sales));
  quotations.filter((r) => inYear(r.date)).forEach((r) => addRep(r.sales));
  activities.filter((r) => inYear(r.date)).forEach((r) => addRep(r.sales));
  oppYear.forEach((r) => addRep(r.sales));
  deliveries.forEach((r) => { if (inYear(r.target_date) || inYear(r.start_date)) addRep(r.sales); });
  perSalesTargetRows.forEach((r) => addRep(r.sales));

  const salesmen = [...repNames.values()].map((name) => {
    const repPos = posValid.filter((r) => sameName(r.sales, name));
    const actualRep = round2(sumBy(repPos, (r) => r.value));
    let targetRep = round2(sumBy(perSalesTargetRows.filter((r) => sameName(r.sales, name)), (r) => r.target_value));
    let tSource = targetRep > 0 ? 'sales' : null;
    if (!targetRep && companyTarget > 0 && salesRepsActual.length) {
      targetRep = round2(companyTarget / salesRepsActual.length);
      tSource = 'split';
    }
    const achPct = targetRep > 0 ? round1((actualRep / targetRep) * 100) : null;

    const repActs = activities.filter((r) => inYear(r.date) && sameName(r.sales, name));
    const newCustomers = repActs.filter((r) => r.activity_type === 'New Customer').length;
    const visits = repActs.filter(isVisit).length;

    const repQuotes = quotations.filter((r) => inYear(r.date) && sameName(r.sales, name));
    const won = repQuotes.filter((r) => r.status === 'Won');
    const lost = repQuotes.filter((r) => r.status === 'Lost');
    const decided = won.length + lost.length;
    const conversionPct = decided ? (won.length / decided) * 100 : null;

    const pipelineRep = round2(
      sumBy(openOpps.filter((r) => sameName(r.sales, name)), (r) => r.value)
      + sumBy(openQuotes.filter((r) => sameName(r.sales, name)), (r) => r.value),
    );

    const repInv = invoices.filter((r) => inYear(r.invoice_date) && sameName(r.sales, name));
    const invValue = round2(sumBy(repInv, (r) => r.value));
    const invOut = round2(sumBy(repInv, (r) => Math.max(0, (r.value || 0) - (r.paid_value || 0))));
    const collectionPct = invValue > 0 ? Math.max(0, ((invValue - invOut) / invValue) * 100) : null;

    const visitTarget = SCORING.visitTargetPerMonth * monthsElapsed;
    const pipelineTargetRep = targetRep > 0 ? targetRep * SCORING.pipelineMultiplier : 0;

    const comp = {
      salesAchievement: achPct == null ? 0 : Math.min(Math.max(achPct, 0), 100),
      newCustomer: Math.min(newCustomers / SCORING.newCustomerTarget, 1) * 100,
      conversion: conversionPct == null ? 0 : Math.min(conversionPct, 100),
      visitActivity: visitTarget > 0 ? Math.min(visits / visitTarget, 1) * 100 : 0,
      pipelineDev: pipelineTargetRep > 0 ? Math.min(pipelineRep / pipelineTargetRep, 1) * 100 : 0,
      collection: collectionPct == null ? 0 : Math.min(collectionPct / SCORING.collectionTarget, 1) * 100,
    };
    const components = Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, round1(v)]));
    const score = round1(KPI_WEIGHTS.reduce((a, w) => a + w.weight * components[w.key], 0) / 100);

    return {
      name,
      target: targetRep,
      targetSource: tSource,
      actual: actualRep,
      achievement: achPct,
      newCustomers,
      visits,
      visitTarget,
      activityCount: repActs.length,
      quotesTotal: repQuotes.length,
      quotesWon: won.length,
      quotesLost: lost.length,
      conversionPct: conversionPct == null ? null : round1(conversionPct),
      openPipeline: pipelineRep,
      pipelineTarget: round2(pipelineTargetRep),
      invoiceValue: invValue,
      invoiceOutstanding: invOut,
      collectionPct: collectionPct == null ? null : round1(collectionPct),
      components,
      score,
    };
  });
  salesmen.sort((a, b) => b.score - a.score || b.actual - a.actual || a.name.localeCompare(b.name));
  salesmen.forEach((s, i) => { s.rank = i + 1; });

  /* ---- Forecast & Business Alert (11) */
  const nmDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const nmKey = `${nmDate.getFullYear()}-${pad2(nmDate.getMonth() + 1)}`;
  const closingQuotes = quotations.filter((r) => quoteOpenSet.has(r.status) && r.target_closing && String(r.target_closing).slice(0, 7) === nmKey);
  const closingOpps = opportunities.filter((r) => oppOpenSet.has(r.stage) && r.target_closing && String(r.target_closing).slice(0, 7) === nmKey);
  const forecastItems = [
    ...closingQuotes.map((r) => ({ value: r.value || 0, prob: r.probability || 0 })),
    ...closingOpps.map((r) => ({ value: r.value || 0, prob: r.probability || 0 })),
  ];
  const forecast = {
    month: nmKey,
    monthLabel: `${MONTH_NAMES[nmDate.getMonth()]} ${nmDate.getFullYear()}`,
    weighted: round2(sumBy(forecastItems, (i) => (i.value * i.prob) / 100)),
    optimistic: round2(sumBy(forecastItems, (i) => i.value)),
    count: forecastItems.length,
    avgMonthly: round2(actual / Math.max(monthsElapsed, 1)),
    monthlyTarget: targetValue > 0 ? round2(targetValue / 12) : null,
  };

  // Invoice overdue / belum tertagih lewat jatuh tempo
  const overdueAll = invoices
    .filter((r) => {
      const out = Math.max(0, (r.value || 0) - (r.paid_value || 0));
      if (out <= 0) return false;
      if (r.status_payment === 'Paid') return false;
      return r.status_payment === 'Overdue' || (!!r.due_date && r.due_date < today);
    })
    .map((r) => ({
      id: r.id,
      invoice_no: r.invoice_no,
      customer: r.customer,
      sales: r.sales,
      due_date: r.due_date,
      outstanding: round2(Math.max(0, (r.value || 0) - (r.paid_value || 0))),
      status_payment: r.status_payment,
      days: r.due_date ? -daysUntil(r.due_date, today) : null,
    }))
    .sort((a, b) => (b.days || 0) - (a.days || 0));

  // Quotation aktif yang belum di-follow-up (tanpa jadwal atau lewat jadwal)
  const staleQuotes = quotations
    .filter((r) => quoteOpenSet.has(r.status) && (!r.next_follow_up || r.next_follow_up < today))
    .map((r) => ({
      id: r.id,
      quotation_no: r.quotation_no,
      customer: r.customer,
      sales: r.sales,
      status: r.status,
      value: r.value || 0,
      next_follow_up: r.next_follow_up,
      days: r.next_follow_up ? -daysUntil(r.next_follow_up, today) : null,
    }))
    .sort((a, b) => (b.days || 0) - (a.days || 0));

  // Opportunity berpotensi closing (target closing ≤ 60 hari / sudah lewat)
  const oppClosingAll = openOpps
    .filter((r) => r.target_closing && r.target_closing <= altYear(today, 60))
    .map((r) => ({
      id: r.id,
      title: r.title,
      customer: r.customer,
      sales: r.sales,
      stage: r.stage,
      value: r.value || 0,
      probability: r.probability || 0,
      weighted: r.value != null && r.probability != null ? round2((r.value * r.probability) / 100) : 0,
      target_closing: r.target_closing,
      days: daysUntil(r.target_closing, today),
    }))
    .sort((a, b) => a.days - b.days);

  // Tender yang akan datang (tahap awal, target closing ≤ 45 hari)
  const tenderStatuses = new Set(['New RFQ', 'Under Preparation', 'Submitted']);
  const tendersAll = quotations
    .filter((r) => tenderStatuses.has(r.status) && r.target_closing && r.target_closing <= altYear(today, 45))
    .map((r) => ({
      id: r.id,
      quotation_no: r.quotation_no,
      customer: r.customer,
      sales: r.sales,
      status: r.status,
      value: r.value || 0,
      target_closing: r.target_closing,
      days: daysUntil(r.target_closing, today),
    }))
    .sort((a, b) => a.days - b.days);

  // Customer aktif/potensial yang tidak dikunjungi > 60 hari
  const lastVisitByCustomer = new Map();
  for (const r of activities) {
    if (!isVisit(r) || !r.customer || !r.date) continue;
    const k = r.customer.trim().toLowerCase();
    if (!lastVisitByCustomer.has(k) || lastVisitByCustomer.get(k) < r.date) lastVisitByCustomer.set(k, r.date);
  }
  const visitCutoff = altYear(today, -60);
  const notVisitedAll = customers
    .filter((c) => c.customer && ['Active', 'Potential'].includes(c.status))
    .map((c) => {
      const last = lastVisitByCustomer.get(c.customer.trim().toLowerCase()) || null;
      return {
        id: c.id,
        customer: c.customer,
        sales_pic: c.sales_pic,
        status: c.status,
        last_visit: last,
        days: last ? -daysUntil(last, today) : null,
      };
    })
    .filter((c) => !c.last_visit || c.last_visit < visitCutoff)
    .sort((a, b) => (b.days || 99999) - (a.days || 99999));

  // Salesman di bawah target berjalan (pro-rata)
  const belowTarget = salesmen
    .filter((s) => s.target > 0 && s.achievement != null && s.achievement < pacePct)
    .map((s) => ({
      name: s.name, target: s.target, actual: s.actual, achievement: s.achievement,
      pace_pct: pacePct, target_source: s.targetSource,
    }))
    .sort((a, b) => a.achievement - b.achievement);

  // Project / delivery berisiko terlambat
  const projectsAll = deliveries
    .filter((r) => !DELIVERY_DONE.includes(r.stage) && r.target_date
      && (r.target_date < today || (r.target_date <= altYear(today, 14) && (r.progress || 0) < 70)))
    .map((r) => ({
      id: r.id,
      po_no: r.po_no,
      customer: r.customer,
      sales: r.sales,
      project: r.project,
      stage: r.stage,
      progress: r.progress || 0,
      value: r.value || 0,
      target_date: r.target_date,
      days_left: daysUntil(r.target_date, today),
      days_late: r.target_date < today ? -daysUntil(r.target_date, today) : 0,
    }))
    .sort((a, b) => b.days_late - a.days_late || a.days_left - b.days_left);

  const alerts = {
    overdueInvoices: { count: overdueAll.length, amount: round2(sumBy(overdueAll, (i) => i.outstanding)), items: overdueAll.slice(0, 8) },
    quotesNotFollowedUp: { count: staleQuotes.length, value: round2(sumBy(staleQuotes, (i) => i.value)), items: staleQuotes.slice(0, 8) },
    opportunitiesClosing: { count: oppClosingAll.length, value: round2(sumBy(oppClosingAll, (i) => i.value)), items: oppClosingAll.slice(0, 8) },
    upcomingTenders: { count: tendersAll.length, value: round2(sumBy(tendersAll, (i) => i.value)), items: tendersAll.slice(0, 8) },
    customersNotVisited: { count: notVisitedAll.length, items: notVisitedAll.slice(0, 8) },
    salesBelowTarget: { count: belowTarget.length, items: belowTarget },
    projectsAtRisk: { count: projectsAll.length, value: round2(sumBy(projectsAll, (i) => i.value)), items: projectsAll.slice(0, 8) },
  };

  /* ---- Aktivitas terbaru lintas register */
  const recent = [];
  const addRecent = (entity, rows, refFn, amountFn, dateFn) => {
    for (const r of rows) {
      const stamp = r.created_at || (dateFn(r) ? `${dateFn(r)}T00:00:00` : null);
      if (!stamp) continue;
      recent.push({
        entity,
        id: r.id,
        customer: r.customer || null,
        ref: refFn(r) || null,
        amount: amountFn(r),
        created_at: stamp,
        by: r.creator_name || r.sales || r.sales_pic || 'Tim Sales',
      });
    }
  };
  addRecent('activities', activities, (r) => r.activity_type, () => null, (r) => r.date);
  addRecent('opportunities', opportunities, (r) => r.title, (r) => r.value, (r) => r.date);
  addRecent('quotations', quotations, (r) => r.quotation_no, (r) => r.value, (r) => r.date);
  addRecent('pos', pos, (r) => r.po_no, (r) => r.value, (r) => r.po_date);
  addRecent('deliveries', deliveries, (r) => r.po_no, (r) => r.value, (r) => r.start_date || r.target_date);
  addRecent('invoices', invoices, (r) => r.invoice_no, (r) => r.value, (r) => r.invoice_date);
  addRecent('customers', customers, (r) => r.status, () => null, () => null);
  recent.sort((a, b) => {
    const ta = Date.parse(a.created_at) || 0;
    const tb = Date.parse(b.created_at) || 0;
    if (tb !== ta) return tb - ta;
    return (b._row || 0) - (a._row || 0);
  });

  /* ---- Daftar tahun yang tersedia */
  const years = new Set([now.getFullYear()]);
  for (const [rows, field] of [
    [activities, 'date'], [opportunities, 'date'], [quotations, 'date'], [pos, 'po_date'],
    [deliveries, 'target_date'], [invoices, 'invoice_date'], [targets, 'year'],
  ]) {
    for (const r of rows) {
      if (r[field]) {
        const yy = Number(String(r[field]).slice(0, 4));
        if (Number.isFinite(yy) && yy >= 2000) years.add(yy);
      }
    }
  }
  const yearList = [...years].filter(Number.isFinite).sort((a, b) => b - a);

  return {
    year,
    years: yearList,
    generatedAt: new Date().toISOString(),
    sheets: sheets.status(),
    kpi,
    actualMonthly,
    invoice,
    kunjungan,
    poOpen,
    poClosed,
    pipeline,
    funnel,
    segments,
    orderFlow,
    orderFlowTotal,
    salesman: salesmen,
    forecast,
    alerts,
    recent: recent.slice(0, 14),
  };
}

/* ------------------------------------------------------------ integrasi */

const envNum = (name, def) => {
  const rawEnv = process.env[name];
  if (rawEnv === undefined || rawEnv === '') return def;
  const n = Number(rawEnv);
  return Number.isFinite(n) ? n : def;
};

const INTEGRATIONS = {
  backupKeep: Math.max(1, Math.min(Math.round(envNum('BACKUP_KEEP', 14)), 60)),
  backupEveryMs: Math.max(60 * 1000, envNum('BACKUP_INTERVAL_MIN', 24 * 60) * 60 * 1000),
  calendarEveryMs: Math.max(30 * 1000, envNum('CALENDAR_SYNC_MIN', 15) * 60 * 1000),
  digestHour: Math.max(0, Math.min(Math.round(envNum('DIGEST_HOUR', 7)), 23)),
  digestTo: process.env.DIGEST_TO || '',
  uploadMaxBytes: 6 * 1024 * 1024,
  uploadTypes: {
    'application/pdf': 'pdf',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  },
};

const CAL_ENTITIES = new Set(['quotations', 'opportunities', 'activities', 'deliveries']);

const integrationState = {
  googleEmail: settings.get('googleEmail') || null,
  lastBackup: settings.getJson('lastBackup'),
  lastCalendar: settings.getJson('lastCalendar'),
  lastDigest: settings.getJson('lastDigest'),
};

function saveIntegration(key, value) {
  integrationState[key] = value;
  settings.set(key, value);
}

const ymdLocal = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const rpFmt = new Intl.NumberFormat('id-ID');
const rpText = (n) => `Rp ${rpFmt.format(Math.round(Number(n) || 0))}`;
const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---- Google Calendar: follow-up, target closing, kunjungan */

function buildCalendarEvents(now = new Date()) {
  const today = ymdLocal(now);
  const from = altYear(today, -14);
  const to = altYear(today, 90);
  const events = [];
  const add = (key, title, date, description) => {
    if (!date || date < from || date > to) return;
    events.push({ key, title, date, description });
  };

  for (const r of sheets.getRows('quotations')) {
    if (!QUOTE_OPEN.includes(r.status)) continue;
    const info = [
      `No. Penawaran: ${r.quotation_no || '-'}`,
      `Customer: ${r.customer || '-'}`,
      `Sales: ${r.sales || '-'}`,
      `Status: ${r.status || '-'}`,
      `Nilai: ${rpText(r.value)}`,
    ].join('\n');
    if (r.next_follow_up) add(`q-fu:${r.id}`, `[Follow-up] ${r.quotation_no || 'Penawaran'} - ${r.customer || ''}`, r.next_follow_up, `Jadwal follow-up penawaran\n${info}`);
    if (r.target_closing) add(`q-tc:${r.id}`, `[Target Closing] ${r.quotation_no || 'Penawaran'} - ${r.customer || ''}`, r.target_closing, `Target closing penawaran\n${info}`);
  }
  for (const r of sheets.getRows('opportunities')) {
    if (!OPP_OPEN.includes(r.stage) || !r.target_closing) continue;
    const info = [
      `Opportunity: ${r.title || '-'}`,
      `Customer: ${r.customer || '-'}`,
      `Sales: ${r.sales || '-'}`,
      `Tahap: ${r.stage || '-'}`,
      `Estimasi: ${rpText(r.value)}`,
    ].join('\n');
    add(`opp-tc:${r.id}`, `[Target Closing] ${r.title || 'Opportunity'} - ${r.customer || ''}`, r.target_closing, `Target closing opportunity\n${info}`);
  }
  for (const r of sheets.getRows('activities')) {
    if (!r.follow_up_date) continue;
    if (r.activity_status === 'Selesai' || r.activity_status === 'Cancelled') continue;
    const info = [
      `Jenis: ${r.activity_type || '-'}`,
      `Customer: ${r.customer || '-'}`,
      `Sales: ${r.sales || '-'}`,
      `Status: ${r.activity_status || '-'}`,
      `Next action: ${r.next_action || r.purpose || '-'}`,
    ].join('\n');
    add(`act-fu:${r.id}`, `[Follow-up] ${r.customer || 'Aktivitas'} - ${r.activity_type || ''}`, r.follow_up_date, `Follow-up aktivitas\n${info}`);
  }
  for (const r of sheets.getRows('deliveries')) {
    if (!r.target_date || DELIVERY_DONE.includes(r.stage)) continue;
    const info = [
      `No. PO: ${r.po_no || '-'}`,
      `Customer: ${r.customer || '-'}`,
      `Sales: ${r.sales || '-'}`,
      `Tahapan: ${r.stage || '-'}`,
      `Progress: ${r.progress != null ? r.progress : 0}%`,
    ].join('\n');
    add(`del-tc:${r.id}`, `[Target Selesai] ${r.po_no || 'Delivery'} - ${r.customer || ''}`, r.target_date, `Target selesai delivery / project\n${info}`);
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key.localeCompare(b.key)));
  return events;
}

let calendarSyncRunning = false;
let calendarSyncQueued = false;
let calendarSyncTimer = null;
let integrationsStarted = false;

function scheduleCalendarSync(delay = 4000) {
  if (!integrationsStarted) return;
  clearTimeout(calendarSyncTimer);
  calendarSyncTimer = setTimeout(() => {
    calendarSyncTimer = null;
    runCalendarSync('otomatis').catch(() => {});
  }, delay);
  if (calendarSyncTimer.unref) calendarSyncTimer.unref();
}

async function runCalendarSync(reason = 'auto') {
  if (calendarSyncRunning) {
    calendarSyncQueued = true;
    return integrationState.lastCalendar || { ok: false, error: 'Sinkron kalender sedang berjalan.' };
  }
  calendarSyncRunning = true;
  try {
    if (!sheets.status().ok) throw new Error('Google Sheet belum tersinkron; sinkron kalender dilewati.');
    const events = buildCalendarEvents();
    const keys = events.map((e) => e.key);
    const totals = { created: 0, updated: 0, deleted: 0, unchanged: 0 };
    let meta = null;
    const batchSize = 12;
    if (!events.length) {
      meta = await sheets.syncCalendar([], []);
    } else {
      for (let i = 0; i < events.length; i += batchSize) {
        const json = await sheets.syncCalendar(events.slice(i, i + batchSize), keys);
        totals.created += Number(json.created) || 0;
        totals.updated += Number(json.updated) || 0;
        totals.deleted += Number(json.deleted) || 0;
        totals.unchanged += Number(json.unchanged) || 0;
        meta = json;
      }
    }
    const prev = integrationState.lastCalendar || {};
    const res = {
      at: new Date().toISOString(),
      ok: true,
      reason,
      total: events.length,
      created: totals.created,
      updated: totals.updated,
      deleted: totals.deleted,
      unchanged: totals.unchanged,
      calendarId: (meta && meta.calendarId) || prev.calendarId || null,
      name: (meta && meta.name) || prev.name || 'KALTECH Workspace',
      timezone: (meta && meta.timezone) || prev.timezone || null,
      error: null,
    };
    saveIntegration('lastCalendar', res);
    return res;
  } catch (err) {
    const prev = integrationState.lastCalendar || {};
    const res = {
      at: new Date().toISOString(),
      ok: false,
      reason,
      total: prev.total || 0,
      created: 0,
      updated: 0,
      deleted: 0,
      unchanged: 0,
      calendarId: prev.calendarId || null,
      name: prev.name || 'KALTECH Workspace',
      timezone: prev.timezone || null,
      error: (err && err.message) || 'Sinkron kalender gagal.',
    };
    saveIntegration('lastCalendar', res);
    return res;
  } finally {
    calendarSyncRunning = false;
    if (calendarSyncQueued) {
      calendarSyncQueued = false;
      scheduleCalendarSync(1500);
    }
  }
}

/* ---- Backup spreadsheet ke Google Drive */

let backupRunning = false;

async function runBackup(reason = 'auto') {
  if (backupRunning) {
    return { ok: false, error: 'Backup sedang berjalan.' };
  }
  backupRunning = true;
  try {
    const json = await sheets.backup(INTEGRATIONS.backupKeep);
    const res = {
      at: new Date().toISOString(),
      ok: true,
      reason,
      id: json.id || null,
      name: json.name || null,
      url: json.url || null,
      keep: json.keep != null ? json.keep : INTEGRATIONS.backupKeep,
      removed: Number(json.removed) || 0,
      error: null,
    };
    saveIntegration('lastBackup', res);
    console.log('[integrasi] backup spreadsheet dibuat:', res.name);
    return res;
  } catch (err) {
    const res = {
      at: new Date().toISOString(),
      ok: false,
      reason,
      error: (err && err.message) || 'Backup gagal.',
    };
    saveIntegration('lastBackup', res);
    console.error('[integrasi] backup gagal:', res.error);
    return res;
  } finally {
    backupRunning = false;
  }
}

/* ---- Email ringkasan harian */

function tanggalPanjang(d) {
  try {
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch {
    return ymdLocal(d);
  }
}

function digestPayload(now = new Date()) {
  const d = computeDashboard(new URLSearchParams());
  const k = d.kpi;
  const a = d.alerts;
  const tgl = tanggalPanjang(now);
  const subject = `[KALTECH] Ringkasan Harian - ${tgl}`;

  const kpiRows = [
    ['Target Tahunan', rpText(k.target)],
    ['Realisasi PO', `${rpText(k.actual)} (${k.poCount} PO)`],
    ['Pencapaian Target', k.achievement == null ? '-' : `${k.achievement}%`],
    ['Pipeline Aktif', `${rpText(k.openPipeline)} (${k.openQuoteCount} penawaran terbuka)`],
    ['Pertumbuhan vs Tahun Lalu', k.growthPct == null ? '-' : `${k.growthPct}%`],
    ['Gross Margin', k.grossMargin == null ? '-' : `${k.grossMargin}%`],
  ];

  const sections = [
    {
      title: 'Invoice Overdue',
      data: a.overdueInvoices,
      line: (it) => `${it.invoice_no || '-'} | ${it.customer || '-'} | ${rpText(it.outstanding)} | ${it.days > 0 ? `terlambat ${it.days} hari` : (it.due_date ? `jatuh tempo ${it.due_date}` : 'belum jatuh tempo')}`,
    },
    {
      title: 'Quotation Belum Di-follow-up',
      data: a.quotesNotFollowedUp,
      line: (it) => `${it.quotation_no || '-'} | ${it.customer || '-'} | ${it.status || '-'} | ${rpText(it.value)} | ${it.next_follow_up ? `jadwal ${it.next_follow_up}${it.days > 0 ? ` (lewat ${it.days} hari)` : ''}` : 'belum ada jadwal follow-up'}`,
    },
    {
      title: 'Opportunity Berpotensi Closing',
      data: a.opportunitiesClosing,
      line: (it) => `${it.title || '-'} | ${it.customer || '-'} | ${it.stage || '-'} | ${rpText(it.value)} | closing ${it.target_closing} (${it.days < 0 ? `lewat ${-it.days} hari` : it.days === 0 ? 'hari ini' : `${it.days} hari lagi`})`,
    },
    {
      title: 'Tender Akan Datang',
      data: a.upcomingTenders,
      line: (it) => `${it.quotation_no || '-'} | ${it.customer || '-'} | ${it.status || '-'} | ${rpText(it.value)} | closing ${it.target_closing} (${it.days === 0 ? 'hari ini' : `${it.days} hari lagi`})`,
    },
    {
      title: 'Customer Belum Dikunjungi',
      data: a.customersNotVisited,
      line: (it) => `${it.customer || '-'} | ${it.sales_pic || '-'} | ${it.last_visit ? `kunjungan terakhir ${it.last_visit} (${it.days} hari lalu)` : 'belum pernah dikunjungi'}`,
    },
    {
      title: 'Salesman di Bawah Target',
      data: a.salesBelowTarget,
      line: (it) => `${it.name || '-'} | target ${rpText(it.target)} | aktual ${rpText(it.actual)} | ${it.achievement}% vs target berjalan ${it.pace_pct}%`,
    },
    {
      title: 'Project Berisiko Terlambat',
      data: a.projectsAtRisk,
      line: (it) => `${it.po_no || '-'} | ${it.customer || '-'} | ${it.stage || '-'} | progress ${it.progress}% | ${it.days_late > 0 ? `terlambat ${it.days_late} hari` : `deadline ${it.target_date} (${it.days_left === 0 ? 'hari ini' : `${it.days_left} hari lagi`})`}`,
    },
  ]
    .filter((sec) => sec.data && sec.data.count > 0)
    .map((sec) => {
      const extra = sec.data.amount ? ` - total ${rpText(sec.data.amount)}` : (sec.data.value ? ` - total ${rpText(sec.data.value)}` : '');
      return {
        heading: `${sec.title} (${sec.data.count})${extra}`,
        lines: (sec.data.items || []).map((it) => sec.line(it)),
      };
    });

  const th = 'text-align:left;border:1px solid #e5e7eb;padding:6px 8px;background:#f8fafc;font-weight:600';
  const td = 'border:1px solid #e5e7eb;padding:6px 8px';

  let html = '<div style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;max-width:700px">';
  html += `<h2 style="margin:0 0 4px">KALTECH Workspace - Ringkasan Harian</h2>`;
  html += `<p style="margin:0 0 16px;color:#6b7280">${escHtml(tgl)} &middot; dikirim otomatis oleh KALTECH Workspace</p>`;
  html += `<h3 style="margin:16px 0 6px">KPI Utama (Tahun ${k.year})</h3>`;
  html += `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px">`;
  html += kpiRows.map(([l, v]) => `<tr><td style="${th}">${escHtml(l)}</td><td style="${td}"><b>${escHtml(v)}</b></td></tr>`).join('');
  html += '</table>';
  html += '<h3 style="margin:20px 0 6px">Peringatan &amp; Perlu Tindak Lanjut</h3>';
  if (!sections.length) {
    html += '<p>Tidak ada peringatan aktif - semua aman.</p>';
  } else {
    for (const sec of sections) {
      html += `<p style="margin:12px 0 4px"><b>${escHtml(sec.heading)}</b></p><ul style="margin:0 0 8px 18px;padding:0;font-size:13px">`;
      html += sec.lines.map((l) => `<li style="margin:2px 0">${escHtml(l)}</li>`).join('');
      html += '</ul>';
    }
  }
  html += `<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0 8px"><p style="margin:0;color:#6b7280;font-size:12px">Dashboard: <a href="http://localhost:${PORT}/">http://localhost:${PORT}/</a></p></div>`;

  const text = [
    `KALTECH Workspace - Ringkasan Harian`,
    tgl,
    '',
    `KPI Utama (Tahun ${k.year})`,
    ...kpiRows.map(([l, v]) => `- ${l}: ${v}`),
    '',
    'Peringatan & Perlu Tindak Lanjut',
    ...(sections.length
      ? sections.flatMap((sec) => [`${sec.heading}`, ...sec.lines.map((l) => `  - ${l}`)])
      : ['Tidak ada peringatan aktif - semua aman.']),
    '',
    `Dashboard: http://localhost:${PORT}/`,
  ].join('\n');

  return { subject, html, text };
}

let digestRunning = false;

async function runDigest(reason = 'auto') {
  if (digestRunning) {
    return { ok: false, error: 'Email sedang dikirim.' };
  }
  digestRunning = true;
  try {
    const payload = digestPayload();
    const json = await sheets.sendMail({
      to: INTEGRATIONS.digestTo,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
    const res = {
      at: new Date().toISOString(),
      ok: true,
      reason,
      day: ymdLocal(),
      to: json.to || INTEGRATIONS.digestTo || integrationState.googleEmail || null,
      subject: payload.subject,
      quota: json.quota != null ? json.quota : null,
      error: null,
    };
    saveIntegration('lastDigest', res);
    console.log('[integrasi] ringkasan harian dikirim ke', res.to);
    return res;
  } catch (err) {
    const res = {
      at: new Date().toISOString(),
      ok: false,
      reason,
      day: ymdLocal(),
      to: INTEGRATIONS.digestTo || integrationState.googleEmail || null,
      error: (err && err.message) || 'Email gagal dikirim.',
    };
    saveIntegration('lastDigest', res);
    console.error('[integrasi] email ringkasan gagal:', res.error);
    return res;
  } finally {
    digestRunning = false;
  }
}

/* ---- Penjadwal: sinkron kalender berkala, backup harian, email harian */

function integrationsDailyCheck() {
  const now = new Date();
  const today = ymdLocal(now);
  try {
    const lastB = integrationState.lastBackup;
    const lastBAt = lastB && lastB.at ? Date.parse(lastB.at) : 0;
    if (!backupRunning && now.getTime() - lastBAt >= INTEGRATIONS.backupEveryMs) {
      // jangan backup saat sheet belum tersambung
      if (sheets.status().ok) runBackup('otomatis').catch(() => {});
    }
    const lastD = integrationState.lastDigest;
    const sentToday = !!(lastD && lastD.ok && lastD.day === today);
    const triedToday = !!(lastD && lastD.day === today);
    const lastDAt = lastD && lastD.at ? Date.parse(lastD.at) : 0;
    const mayRetry = !triedToday || now.getTime() - lastDAt >= 45 * 60 * 1000;
    if (!digestRunning && !sentToday && mayRetry && now.getHours() >= INTEGRATIONS.digestHour && sheets.status().ok) {
      runDigest('otomatis').catch(() => {});
    }
    reports.reportsDailyCheck();
  } catch (err) {
    console.error('[integrasi] penjadwal error:', err);
  }
}

function startIntegrations() {
  integrationsStarted = true;
  scheduleCalendarSync(3000);
  const calTimer = setInterval(() => { runCalendarSync('periodik').catch(() => {}); }, INTEGRATIONS.calendarEveryMs);
  if (calTimer.unref) calTimer.unref();
  const dailyTimer = setInterval(integrationsDailyCheck, 10 * 60 * 1000);
  if (dailyTimer.unref) dailyTimer.unref();
  const bootTimer = setTimeout(integrationsDailyCheck, 6000);
  if (bootTimer.unref) bootTimer.unref();
  sheets.whoami()
    .then((j) => { if (j && j.email) saveIntegration('googleEmail', String(j.email)); })
    .catch(() => {});
}

/* ---- Status & upload lampiran */

function integrationStatus() {
  return {
    google: {
      email: integrationState.googleEmail,
      folder: 'KALTECH Workspace',
    },
    drive: {
      folder: 'KALTECH Workspace',
      uploadMaxMb: Math.round(INTEGRATIONS.uploadMaxBytes / (1024 * 1024)),
      types: Object.keys(INTEGRATIONS.uploadTypes),
    },
    backup: {
      everyHours: round1(INTEGRATIONS.backupEveryMs / 3600000),
      keep: INTEGRATIONS.backupKeep,
      last: integrationState.lastBackup || null,
      running: backupRunning,
    },
    calendar: {
      everyMinutes: Math.round(INTEGRATIONS.calendarEveryMs / 60000),
      last: integrationState.lastCalendar || null,
      running: calendarSyncRunning,
    },
    email: {
      digestHour: INTEGRATIONS.digestHour,
      to: INTEGRATIONS.digestTo || integrationState.googleEmail || null,
      last: integrationState.lastDigest || null,
      running: digestRunning,
    },
    reports: reports.reportStatus(),
    sheets: sheets.status(),
  };
}

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let done = false;
    const chunks = [];
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        chunks.length = 0;
        req.resume();
        reject(Object.assign(new Error(`Ukuran file melebihi batas ${Math.round(limit / (1024 * 1024))} MB.`), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks));
    });
    req.once('aborted', () => {
      if (done) return;
      done = true;
      chunks.length = 0;
      reject(Object.assign(new Error('Unggahan terputus.'), { status: 400 }));
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

async function handleUpload(req, res, user) {
  if (user.role !== 'crew') return sendJson(res, 403, { error: 'Hanya role Crew yang dapat mengunggah lampiran.' });
  let entityKey = '';
  try { entityKey = decodeURIComponent(String(req.headers['x-entity'] || '')); } catch { entityKey = ''; }
  const entity = Object.hasOwn(ENTITIES, entityKey) ? ENTITIES[entityKey] : null;
  if (!entity || !entity.fields.some((f) => f.type === 'file')) {
    return sendJson(res, 404, { error: 'Register tidak mendukung lampiran.' });
  }
  if (!canWrite(entity, user)) return writeDenied(res, entity);

  let mime = String(req.headers['x-file-type'] || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (!INTEGRATIONS.uploadTypes[mime]) {
    return sendJson(res, 400, { error: 'Tipe file tidak didukung. Gunakan PDF, gambar (PNG/JPG/WEBP), Word (.docx), atau Excel (.xlsx).' });
  }

  let rawName = String(req.headers['x-file-name'] || '');
  try { rawName = decodeURIComponent(rawName); } catch { /* biarkan */ }
  const cleanName = rawName.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_').trim().slice(0, 140)
    || `lampiran-${Date.now()}.${INTEGRATIONS.uploadTypes[mime]}`;

  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > INTEGRATIONS.uploadMaxBytes) {
    return sendJson(res, 413, { error: 'Ukuran file maksimal 6 MB.' });
  }

  let buf;
  try {
    buf = await readRaw(req, INTEGRATIONS.uploadMaxBytes);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.message || 'Gagal membaca file.' });
  }
  if (!buf.length) return sendJson(res, 400, { error: 'File kosong.' });
  requireCurrentSession(req, user);

  try {
    const json = await sheets.uploadAttachment(entity.key, cleanName, mime, buf.toString('base64'));
    recordCrewAction(user, 'upload', entity.key, json.id, { reference: json.name || cleanName, size: buf.length });
    return sendJson(res, 200, {
      ok: true,
      id: json.id || null,
      url: json.url,
      name: json.name || cleanName,
      size: json.size != null ? json.size : buf.length,
      shared: !!json.shared,
      folder: json.folder || null,
    });
  } catch (err) {
    return sendJson(res, err.status || 502, { error: (err && err.message) || 'Gagal mengunggah ke Google Drive.' });
  }
}

/* ------------------------------------------------------------------ users */

function validateUser(body, isCreate) {
  const errors = [];
  const name = String(body.name || '').trim();
  const username = String(body.username || '').trim().toLowerCase();
  const role = body.role === 'ceo' || body.role === 'crew' ? body.role : null;
  const position = String(body.position || '').trim();
  const password = String(body.password || '');
  const active = body.active === false || body.active === 0 || body.active === '0' ? 0 : 1;
  if (!name) errors.push('Nama wajib diisi.');
  if (name.length > 80) errors.push('Nama maksimal 80 karakter.');
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) errors.push('Username 3–30 karakter, hanya huruf, angka, titik, garis bawah, atau tanda hubung.');
  if (!role) errors.push('Peran tidak valid.');
  if (isCreate && password.length < 6) errors.push('Password minimal 6 karakter.');
  if (!isCreate && password && password.length < 6) errors.push('Password minimal 6 karakter.');
  return { name, username, role, position, password, active, errors };
}

const userRow = (id) => db.prepare('SELECT id, username, name, role, position, active, created_at FROM users WHERE id = ?').get(id);
const listUsers = () => db.prepare(
  `SELECT id, username, name, role, position, active, created_at FROM users
   ORDER BY CASE WHEN role = 'ceo' THEN 0 ELSE 1 END, name COLLATE NOCASE`
).all();

function activeCeoCount(excludeId = 0) {
  return db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'ceo' AND active = 1 AND id != ?`).get(excludeId).cnt;
}

function employeeSheetRows() {
  return listUsers().map((u) => ({
    username: u.username,
    name: u.name,
    role: u.role === 'ceo' ? 'C.E.O' : 'Crew',
    position: u.position || '',
    active: u.active ? 'Aktif' : 'Nonaktif',
    created_at: u.created_at,
  }));
}

let employeeSyncTimer = null;
let employeeSyncRunning = false;
let employeeSyncDirty = false;

function syncEmployeesToSheet() {
  employeeSyncDirty = true;
  clearTimeout(employeeSyncTimer);
  employeeSyncTimer = setTimeout(runEmployeeSync, 150);
  if (employeeSyncTimer.unref) employeeSyncTimer.unref();
}

async function runEmployeeSync() {
  if (employeeSyncRunning) return;
  employeeSyncRunning = true;
  try {
    while (employeeSyncDirty) {
      employeeSyncDirty = false;
      try {
        await sheets.syncEmployees(employeeSheetRows());
      } catch (err) {
        console.error('[sheets] gagal memperbarui sheet Karyawan:', err.message);
        employeeSyncDirty = true;
        clearTimeout(employeeSyncTimer);
        employeeSyncTimer = setTimeout(runEmployeeSync, 3000);
        if (employeeSyncTimer.unref) employeeSyncTimer.unref();
        break;
      }
    }
  } finally {
    employeeSyncRunning = false;
  }
}

async function createUser(req, res, user) {
  const body = await readJson(req);
  requireCurrentSession(req, user);
  const { name, username, role, position, password, errors } = validateUser(body, true);
  if (errors.length) return sendJson(res, 400, { error: errors[0], errors });
  if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
    return sendJson(res, 409, { error: 'Username sudah digunakan.' });
  }
  if (role === 'crew' && listUsers().some(u => u.role === 'crew' && sameName(u.name, name))) {
    return sendJson(res, 409, { error: 'Nama Crew sudah digunakan. Gunakan nama lengkap yang berbeda agar data tiap akun tidak bercampur.' });
  }
  const result = db.prepare(
    'INSERT INTO users (username, password_hash, name, role, position, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  ).run(username, hashPassword(password), name, role, position, new Date().toISOString());
  syncEmployeesToSheet();
  broadcast({ type: 'changed', entity: '__users', action: 'create', byId: Number(result.lastInsertRowid) });
  sendJson(res, 201, { user: userRow(Number(result.lastInsertRowid)) });
}

async function updateUser(user, id, req, res) {
  const body = await readJson(req);
  requireCurrentSession(req, user);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return sendJson(res, 404, { error: 'Pengguna tidak ditemukan.' });
  const { name, username, role, position, password, active, errors } = validateUser(body, false);
  if (errors.length) return sendJson(res, 400, { error: errors[0], errors });

  if (target.id === user.id) {
    if (role !== 'ceo') return sendJson(res, 400, { error: 'Anda tidak dapat mengubah peran akun sendiri.' });
    if (!active) return sendJson(res, 400, { error: 'Anda tidak dapat menonaktifkan akun sendiri.' });
  }
  const losesCeo = target.role === 'ceo' && target.active === 1 && (role !== 'ceo' || !active);
  if (losesCeo && activeCeoCount(target.id) === 0) {
    return sendJson(res, 400, { error: 'Harus tersisa minimal satu akun C.E.O aktif.' });
  }
  const dup = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(username, id);
  if (dup) return sendJson(res, 409, { error: 'Username sudah digunakan.' });
  if (role === 'crew' && listUsers().some(u => u.id !== id && u.role === 'crew' && sameName(u.name, name))) {
    return sendJson(res, 409, { error: 'Nama Crew sudah digunakan. Gunakan nama lengkap yang berbeda agar data tiap akun tidak bercampur.' });
  }

  if (!sameName(target.name, name) && target.role === 'crew') {
    const owned = countOwnedRows(target.name);
    if (owned > 0) {
      return sendJson(res, 400, {
        error: `Nama tidak dapat diubah karena masih ada ${owned} data register atas nama "${target.name}". Data register terikat pada nama sales; nonaktifkan akun ini dan buat akun baru bila perlu.`,
      });
    }
  }

  db.prepare('UPDATE users SET username = ?, name = ?, role = ?, position = ?, active = ? WHERE id = ?')
    .run(username, name, role, position, active, id);
  if (password) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
  if (!active || role !== target.role) {
    const removed = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    if (removed.changes) recordCrewAction(target, 'logout', null, null, { reason: !active ? 'Akun dinonaktifkan oleh C.E.O' : 'Peran akun diubah oleh C.E.O' });
    closeUserStreams(target.id);
  }
  broadcast({ type: 'changed', entity: '__users', action: 'update', byId: target.id });
  syncEmployeesToSheet();
  sendJson(res, 200, { user: userRow(id) });
}

function deleteUser(user, id, res) {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return sendJson(res, 404, { error: 'Pengguna tidak ditemukan.' });
  if (target.id === user.id) return sendJson(res, 400, { error: 'Anda tidak dapat menghapus akun sendiri.' });
  if (target.role === 'ceo' && target.active === 1 && activeCeoCount(target.id) === 0) {
    return sendJson(res, 400, { error: 'Harus tersisa minimal satu akun C.E.O aktif.' });
  }
  const removed = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (removed.changes) recordCrewAction(target, 'logout', null, null, { reason: 'Akun dihapus oleh C.E.O' });
  closeUserStreams(target.id);
  broadcast({ type: 'changed', entity: '__users', action: 'delete', byId: target.id });
  syncEmployeesToSheet();
  sendJson(res, 200, { ok: true });
}

/* ------------------------------------------------------- laporan bulanan */

async function handleReportsList(res) {
  try {
    const items = await reports.listMonthlyReports();
    return sendJson(res, 200, { reports: items, status: reports.reportStatus() });
  } catch (err) {
    return sendJson(res, 502, { error: (err && err.message) || 'Gagal membaca penyimpanan laporan di Google Drive.' });
  }
}

async function handleReportGenerate(req, res, user) {
  const body = await readJson(req);
  requireCurrentSession(req, user);
  if (body.period !== undefined && typeof body.period !== 'string') return sendJson(res, 400, { error: 'Periode laporan tidak valid (format YYYY-MM).' });
  const period = String(body.period || '').trim() || reports.prevPeriodOf(new Date());
  if (!reports.parsePeriod(period)) return sendJson(res, 400, { error: 'Periode laporan tidak valid (format YYYY-MM).' });
  try {
    const r = await reports.generateMonthlyReport(period, { reason: 'manual', generatedBy: user.name });
    return sendJson(res, 200, { report: r, status: reports.reportStatus() });
  } catch (err) {
    const status = (err && err.status) || 502;
    return sendJson(res, status, { error: (err && err.message) || 'Gagal membuat laporan bulanan.', last: err && err.last });
  }
}

async function handleReportDownload(res, period, kind) {
  try {
    const f = await reports.downloadReportFile(period, kind);
    res.writeHead(200, {
      'Content-Type': f.mimeType,
      'Content-Length': f.buffer.length,
      'Cache-Control': 'no-store',
      'Content-Disposition': `${kind === 'html' ? 'inline' : 'attachment'}; filename="${f.fileName}"`,
    });
    res.end(f.buffer);
  } catch (err) {
    return sendJson(res, (err && err.status) || 502, { error: (err && err.message) || 'Gagal mengambil laporan.' });
  }
}

/* -------------------------------------------------- kinerja per karyawan */

const EMPLOYEE_REGISTERS = [
  ['activities', 'date'],
  ['opportunities', 'date'],
  ['quotations', 'date'],
  ['pos', 'po_date'],
  ['deliveries', 'target_date'],
  ['invoices', 'invoice_date'],
];

function blankPerformance(name) {
  const components = Object.fromEntries(KPI_WEIGHTS.map((w) => [w.key, 0]));
  return {
    name, target: 0, targetSource: null, actual: 0, achievement: null,
    newCustomers: 0, visits: 0, visitTarget: 0, activityCount: 0,
    quotesTotal: 0, quotesWon: 0, quotesLost: 0, conversionPct: null,
    openPipeline: 0, pipelineTarget: 0,
    invoiceValue: 0, invoiceOutstanding: 0, collectionPct: null,
    components, score: 0, rank: null,
  };
}

function employeeYear(raw) {
  const y = Number(raw);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : new Date().getFullYear();
}

function computeEmployees(yearParam) {
  const dash = computeDashboard(new URLSearchParams('year=' + employeeYear(yearParam)));
  const crew = listUsers().filter((u) => u.role === 'crew');
  const linked = new Set();
  const list = crew.map((u) => {
    const perf = dash.salesman.find((s) => sameName(s.name, u.name));
    if (perf) linked.add(perf.name);
    return {
      ...(perf || blankPerformance(u.name)),
      userId: u.id, username: u.username, position: u.position || '', active: u.active, hasAccount: true,
    };
  });
  for (const s of dash.salesman) {
    if (linked.has(s.name) || crew.some((u) => sameName(u.name, s.name))) continue;
    list.push({ ...s, userId: null, username: null, position: '', active: null, hasAccount: false });
  }
  list.sort((a, b) => b.score - a.score || b.actual - a.actual || a.name.localeCompare(b.name));
  list.forEach((e, i) => { e.rank = i + 1; });
  return { year: dash.year, years: dash.years, generatedAt: dash.generatedAt, sheets: dash.sheets, employees: list };
}

function computeEmployeeDetail(nameParam, yearParam) {
  const dash = computeDashboard(new URLSearchParams('year=' + employeeYear(yearParam)));
  const name = String(nameParam || '').trim();
  const y = String(dash.year);
  const inYear = (d, yr = y) => !!d && String(d).slice(0, 4) === yr;
  const acct = listUsers().find((u) => u.role === 'crew' && sameName(u.name, name)) || null;
  const perf = dash.salesman.find((s) => sameName(s.name, name)) || null;
  const displayName = perf ? perf.name : (acct ? acct.name : name);

  const monthly = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, actual: 0, poCount: 0, visits: 0, activities: 0, quotes: 0, won: 0 }));
  const myRows = (key) => sheets.getRows(key).filter((r) => sameName(r.sales, name));

  for (const r of myRows('pos')) {
    if (!inYear(r.po_date) || r.status_delivery === 'Cancelled') continue;
    const m = monthly[Number(r.po_date.slice(5, 7)) - 1];
    m.actual += r.value || 0;
    m.poCount += 1;
  }
  for (const r of myRows('activities')) {
    if (!inYear(r.date)) continue;
    const m = monthly[Number(r.date.slice(5, 7)) - 1];
    m.activities += 1;
    if (isVisit(r)) m.visits += 1;
  }
  for (const r of myRows('quotations')) {
    if (!inYear(r.date)) continue;
    const m = monthly[Number(r.date.slice(5, 7)) - 1];
    m.quotes += 1;
    if (r.status === 'Won') m.won += 1;
  }
  for (const m of monthly) m.actual = round2(m.actual);

  const registers = EMPLOYEE_REGISTERS.map(([key, dateField]) => {
    const ent = ENTITIES[key];
    const all = myRows(key)
      .filter((r) => inYear(r[dateField]))
      .sort((a, b) => String(b[dateField] || '').localeCompare(String(a[dateField] || '')))
      .map((r) => decorateRow(ent, r));
    return {
      key, label: ent.label, singular: ent.singular, icon: ent.icon, accent: ent.accent,
      count: all.length, rows: all.slice(0, 40), truncated: all.length > 40,
    };
  });

  return {
    year: dash.year,
    years: dash.years,
    generatedAt: dash.generatedAt,
    sheets: dash.sheets,
    employee: {
      name: displayName,
      userId: acct ? acct.id : null,
      username: acct ? acct.username : null,
      position: acct ? acct.position || '' : '',
      active: acct ? acct.active : null,
      hasAccount: !!acct,
    },
    perf: perf || blankPerformance(displayName),
    totalEmployees: dash.salesman.length,
    monthly,
    registers,
  };
}

/* ----------------------------------------------------------------- router */

async function handleApi(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/login' && m === 'POST') {
    const body = await readJson(req);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) return sendJson(res, 400, { error: 'Username dan password wajib diisi.' });
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row || !verifyPassword(password, row.password_hash)) {
      if (row) recordCrewAction(row, 'login_failed', null, null, { reason: 'Kredensial tidak valid' });
      return sendJson(res, 401, { error: 'Username atau password salah.' });
    }
    if (!row.active) {
      recordCrewAction(row, 'login_failed', null, null, { reason: 'Akun dinonaktifkan' });
      return sendJson(res, 403, { error: 'Akun Anda dinonaktifkan. Hubungi C.E.O.' });
    }
    const previous = getSession(req);
    if (previous) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(previous.session_token);
      recordCrewAction(previous, 'logout', null, null, { reason: 'Beralih akun' });
      closeUserStreams(previous.id, previous.session_token);
    }
    const token = createSession(row.id);
    recordCrewAction(row, 'login');
    return sendJson(res, 200, { user: safeUser(row) }, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
  }

  if (p === '/api/logout' && m === 'POST') {
    const user = getSession(req);
    const token = parseCookies(req.headers.cookie).sid;
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    if (user) {
      recordCrewAction(user, 'logout');
      closeUserStreams(user.id, token);
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
  }

  const user = getSession(req);
  if (!user) return sendJson(res, 401, { error: 'Sesi berakhir. Silakan masuk kembali.' });

  if (user.role === 'crew' && ['POST', 'PUT', 'DELETE'].includes(m) && (p.startsWith('/api/data/') || p === '/api/upload')) {
    res.once('finish', () => {
      if (res.statusCode < 400) return;
      const key = p.split('/')[3];
      try {
        recordCrewAction(user, 'rejected', Object.hasOwn(ENTITIES, key) ? key : null, null, { method: m, path: p.slice(0, 200), status: res.statusCode, reason: res.auditError || 'Permintaan gagal' });
      } catch (err) { console.error('[audit]', err); }
    });
  }

  if (p === '/api/crew-monitor' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Pemantauan Crew hanya untuk C.E.O.' });
    return sendJson(res, 200, crewMonitor(url.searchParams));
  }
  if (p === '/api/crew/activity' && m === 'POST') {
    if (user.role !== 'crew') return sendJson(res, 403, { error: 'Pencatatan aktivitas hanya untuk Crew.' });
    const body = await readJson(req);
    const entity = typeof body.entity === 'string' && Object.hasOwn(ENTITIES, body.entity) ? ENTITIES[body.entity] : null;
    if (!entity || entity.ceoOnly) return sendJson(res, 400, { error: 'Halaman register tidak valid.' });
    recordCrewAction(user, 'view', entity.key);
    return sendJson(res, 200, { ok: true });
  }

  if (p === '/api/me' && m === 'GET') return sendJson(res, 200, { user: safeUser(user) });
  if (p === '/api/meta' && m === 'GET') return handleMeta(res, user);

  if (p === '/api/dashboard' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Dashboard hanya dapat diakses oleh C.E.O.' });
    return sendJson(res, 200, computeDashboard(url.searchParams));
  }

  if (p === '/api/upload' && m === 'POST') return handleUpload(req, res, user);

  if (p === '/api/integrations' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    return sendJson(res, 200, integrationStatus());
  }

  if (p === '/api/integrations/backup' && m === 'POST') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    const r = await runBackup('manual');
    return r.ok ? sendJson(res, 200, r) : sendJson(res, 502, { error: r.error || 'Backup gagal.', last: r });
  }

  if (p === '/api/integrations/calendar' && m === 'POST') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    const r = await runCalendarSync('manual');
    return r.ok ? sendJson(res, 200, r) : sendJson(res, 502, { error: r.error || 'Sinkron kalender gagal.', last: r });
  }

  if (p === '/api/integrations/email' && m === 'POST') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    const r = await runDigest('manual');
    return r.ok ? sendJson(res, 200, r) : sendJson(res, 502, { error: r.error || 'Email gagal dikirim.', last: r });
  }

  if (p === '/api/reports' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Laporan bulanan hanya dapat diakses oleh C.E.O.' });
    return handleReportsList(res);
  }

  if (p === '/api/reports/generate' && m === 'POST') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Laporan bulanan hanya dapat diakses oleh C.E.O.' });
    return handleReportGenerate(req, res, user);
  }

  let rm;
  if ((rm = p.match(/^\/api\/reports\/(\d{4}-\d{2})\/(excel|presentation)$/))) {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Laporan bulanan hanya dapat diakses oleh C.E.O.' });
    return handleReportDownload(res, rm[1], rm[2] === 'excel' ? 'xlsx' : 'html');
  }

  if (p === '/api/employees' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Kinerja karyawan hanya dapat diakses oleh C.E.O.' });
    return sendJson(res, 200, computeEmployees(url.searchParams.get('year')));
  }

  if (p === '/api/employees/detail' && m === 'GET') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Kinerja karyawan hanya dapat diakses oleh C.E.O.' });
    const name = String(url.searchParams.get('name') || '').trim();
    if (!name) return sendJson(res, 400, { error: 'Nama karyawan wajib diisi.' });
    return sendJson(res, 200, computeEmployeeDetail(name, url.searchParams.get('year')));
  }

  if (p === '/api/users') {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    if (m === 'GET') return sendJson(res, 200, { users: listUsers() });
    if (m === 'POST') return createUser(req, res, user);
  }

  let mm;
  if ((mm = p.match(/^\/api\/users\/(\d+)$/))) {
    if (user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
    const id = Number(mm[1]);
    if (m === 'PUT') return updateUser(user, id, req, res);
    if (m === 'DELETE') return deleteUser(user, id, res);
  }

  if ((mm = p.match(/^\/api\/data\/([a-z]+)$/))) {
    const entity = Object.hasOwn(ENTITIES, mm[1]) ? ENTITIES[mm[1]] : null;
    if (!entity) return sendJson(res, 404, { error: 'Jenis data tidak ditemukan.' });
    if (m === 'GET') {
      if (entity.ceoOnly && user.role !== 'ceo') return sendJson(res, 403, { error: 'Akses khusus C.E.O.' });
      return sendJson(res, 200, { rows: listRows(entity, user), sheets: sheets.status() });
    }
    if (m === 'POST') return createRow(entity, user, req, res);
  }

  if ((mm = p.match(/^\/api\/data\/([a-z]+)\/([A-Za-z0-9_-]+)$/))) {
    const entity = Object.hasOwn(ENTITIES, mm[1]) ? ENTITIES[mm[1]] : null;
    if (!entity) return sendJson(res, 404, { error: 'Jenis data tidak ditemukan.' });
    const id = mm[2];
    if (m === 'PUT') return updateRow(entity, user, id, req, res);
    if (m === 'DELETE') return deleteRow(entity, user, id, res);
  }

  sendJson(res, 404, { error: 'Endpoint tidak ditemukan.' });
}

/* ---------------------------------------------------------------- static */

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Method not allowed');
  }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { rel = '/'; }
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}

/* ---------------------------------------------------------------- server */

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'URL tidak valid.' }));
    return;
  }
  try {
    if (url.pathname === '/api/events' && req.method === 'GET') return handleEvents(req, res);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return serveStatic(req, res, url.pathname);
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Terjadi kesalahan pada server.' : err.message });
    else res.end();
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} sudah digunakan. Tutup proses lain atau jalankan dengan PORT lain.\n`);
    process.exit(1);
  }
  throw err;
});

(async () => {
  await sheets.start((changedKeys) => {
    broadcast({
      type: 'changed',
      entity: 'sheets',
      action: 'sync',
      by: 'Google Sheet',
      byId: 0,
      sync: sheets.status(),
      keys: changedKeys,
      at: new Date().toISOString(),
    });
    if (changedKeys.some((k) => CAL_ENTITIES.has(k))) scheduleCalendarSync();
  });
  syncEmployeesToSheet();
  startIntegrations();

  server.listen(PORT, () => {
    console.log(`\n  KALTECH Workspace berjalan di http://localhost:${PORT}`);
    console.log('  Login default: ceo / kaltech123');
    const st = sheets.status();
    console.log(st.ok ? '  Database: Google Sheet tersambung.' : `  Database: Google Sheet belum tersambung — ${st.error || 'tidak diketahui'}`);
    console.log('');
  });
})();
