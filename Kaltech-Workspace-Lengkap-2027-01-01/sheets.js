'use strict';

/**
 * Klien Google Sheet (database KALTECH Workspace).
 *
 * Sheet adalah sumber data utama. Semua pembacaan dilayani dari cache di memori
 * yang disegarkan lewat polling `?action=all` dan diperbarui seketika setiap
 * kali web menulis data (append/update/delete).
 */

const crypto = require('node:crypto');
const { ENTITIES, OPTIONS } = require('./config');

const SHEETS_URL = process.env.SHEETS_URL
  || 'https://script.google.com/macros/s/AKfycbxqHGu9z9ttZNRwDn0DJgvsO4w7euuGuW-jMEx1RCSF_9ubnKbTgjb6ynLM9ufvz1u8/exec';
const POLL_MS = Math.max(1500, Number(process.env.SHEETS_POLL_MS) || 5000);
const REQUEST_TIMEOUT_MS = 25000;

const KEYS = Object.keys(ENTITIES);
const NUMERIC = new Set(['currency', 'percent', 'number']);

/* ------------------------------------------------------------------ error */

class SheetsError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'SheetsError';
    this.status = status;
  }
}

/* --------------------------------------------------------------- API call */

async function callApi(query, { method = 'GET', body, timeout = REQUEST_TIMEOUT_MS } = {}) {
  const url = SHEETS_URL + (query ? `?${query}` : '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      signal: ctrl.signal,
      headers: body !== undefined
        ? { 'Content-Type': 'text/plain;charset=utf-8' }
        : { Accept: 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new SheetsError(`Google Sheet membalas status ${res.status}.`);
    let json;
    try {
      json = await res.json();
    } catch (err) {
      if (ctrl.signal.aborted) throw err;
      throw new SheetsError('Respons Google Sheet tidak dapat dibaca.');
    }
    if (!json || json.ok !== true) {
      throw new SheetsError(
        (json && json.error) || 'Permintaan ke Google Sheet gagal.',
        json && json.stale ? 409 : 502,
      );
    }
    return json;
  } catch (err) {
    if (ctrl.signal.aborted) throw new SheetsError('Google Sheet tidak merespons (waktu habis).', 504);
    if (err instanceof SheetsError) throw err;
    throw new SheetsError('Google Sheet tidak dapat dihubungi. Periksa koneksi internet.');
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------------------------------------- normalisasi */

const pad2 = (n) => String(n).padStart(2, '0');

function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/^rp\.?\s*/i, '').replace(/[%\s\u00a0]/g, '');
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  if (hasDot && hasComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s) || s.split('.').length > 2) s = s.replace(/\./g, '');
  }
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function validYmd(y, m, d) {
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function normalizeDate(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : validYmd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (a > 12) return validYmd(y, b, a);
    if (b > 12) return validYmd(y, a, b);
    return validYmd(y, b, a) || validYmd(y, a, b); // utamakan format Indonesia d/m/Y
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : validYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function normalizeSelect(f, v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  const hit = (OPTIONS[f.options] || []).find((o) => o.toLowerCase() === s.toLowerCase());
  return hit || s;
}

function normalizeRow(entity, raw) {
  const rowNum = Number(raw._row);
  const rawId = raw.id === null || raw.id === undefined ? '' : String(raw.id).trim();
  const out = { id: rawId || `row-${rowNum}`, _row: rowNum };
  for (const f of entity.fields) {
    const v = raw[f.name];
    if (NUMERIC.has(f.type)) out[f.name] = num(v);
    else if (f.type === 'date') out[f.name] = normalizeDate(v);
    else if (f.type === 'select') out[f.name] = normalizeSelect(f, v);
    else {
      const s = v === null || v === undefined ? '' : String(v).trim();
      out[f.name] = s === '' ? null : s;
    }
  }
  const stamp = raw.created_at === null || raw.created_at === undefined ? '' : String(raw.created_at).trim();
  out.created_at = stamp || null;
  out.creator_name = out.sales || out.sales_pic || null;
  return out;
}

function cmpDateDesc(a, b) {
  if (a && b) return a < b ? 1 : a > b ? -1 : 0;
  if (a) return -1;
  if (b) return 1;
  return 0;
}

const SORTERS = {
  activities: (a, b) => cmpDateDesc(a.date, b.date) || b._row - a._row,
  opportunities: (a, b) => cmpDateDesc(a.date, b.date) || b._row - a._row,
  quotations: (a, b) => cmpDateDesc(a.date, b.date) || b._row - a._row,
  pos: (a, b) => cmpDateDesc(a.po_date, b.po_date) || b._row - a._row,
  deliveries: (a, b) => cmpDateDesc(a.target_date, b.target_date) || b._row - a._row,
  invoices: (a, b) => cmpDateDesc(a.invoice_date, b.invoice_date) || b._row - a._row,
  customers: (a, b) => String(a.customer || '').localeCompare(String(b.customer || ''), 'id', { sensitivity: 'base' }) || a._row - b._row,
  targets: (a, b) => (Number(b.year) || 0) - (Number(a.year) || 0)
    || String(a.sales || '').localeCompare(String(b.sales || ''), 'id', { sensitivity: 'base' })
    || b._row - a._row,
};

/* ------------------------------------------------------------- cache state */

let data = Object.fromEntries(KEYS.map((k) => [k, []]));
let sigByKey = {};
let generation = 0;
let ready = false;
let started = false;
let polling = false;
let lastSyncAt = null;
let lastError = null;
let lastLoggedError = null;
let onChanged = null;

function keySig(rows) {
  return crypto.createHash('sha1').update(JSON.stringify(rows)).digest('hex');
}

function buildRows(key, rawRows) {
  if (!Array.isArray(rawRows) || rawRows.some(r => !r || typeof r !== 'object' || Array.isArray(r))) {
    throw new SheetsError('Respons Google Sheet tidak lengkap. Data terakhir tetap dipertahankan.');
  }
  const rows = rawRows.map(r => normalizeRow(ENTITIES[key], r)).sort(SORTERS[key]);
  if (new Set(rows.map(r => r.id)).size !== rows.length) {
    throw new SheetsError('ID data Google Sheet tidak unik. Data terakhir tetap dipertahankan.');
  }
  return rows;
}

async function pull() {
  const gen = generation;
  const json = await callApi('action=all');
  if (gen !== generation) return null;
  const src = json.data || {};
  const next = {};
  for (const key of KEYS) next[key] = buildRows(key, src[key]);
  const changed = [];
  for (const key of KEYS) {
    const sig = keySig(next[key]);
    if (sigByKey[key] !== sig) {
      if (sigByKey[key] !== undefined) changed.push(key);
      sigByKey[key] = sig;
    }
  }
  const wasReady = ready;
  data = next;
  ready = true;
  return wasReady ? changed : [];
}

async function pollOnce() {
  if (polling) return;
  polling = true;
  const previousError = lastError;
  let changed = [];
  let notify = false;
  try {
    const result = await pull();
    if (result === null) return;
    changed = result;
    lastError = null;
    lastLoggedError = null;
    lastSyncAt = new Date().toISOString();
    notify = changed.length > 0 || !!previousError;
  } catch (err) {
    lastError = (err && err.message) || 'Gagal membaca Google Sheet.';
    notify = lastError !== previousError;
    if (lastError !== lastLoggedError) {
      lastLoggedError = lastError;
      console.error('[sheets] sinkronisasi gagal:', lastError);
    }
  } finally {
    polling = false;
  }
  if (notify && typeof onChanged === 'function') {
    try { onChanged(changed); } catch (err) { console.error('[sheets] callback error:', err); }
  }
}

async function start(cb) {
  onChanged = cb || null;
  await pollOnce();
  if (started) return;
  started = true;
  const loop = async () => {
    const t = setTimeout(async () => {
      await pollOnce();
      loop();
    }, POLL_MS);
    if (t.unref) t.unref();
  };
  loop();
}

/* ----------------------------------------------------------------- akses */

function getRows(key) {
  return data[key] || [];
}

function status() {
  return { ok: ready && !lastError, lastSyncAt, error: lastError };
}

function setEntity(key, rawRows) {
  const rows = buildRows(key, rawRows);
  generation++;
  data[key] = rows;
  sigByKey[key] = keySig(rows);
}

/* Penulisan ke Apps Script memakai LockService; bila beberapa permintaan tulis
   dikirim serentak, satukan antreannya agar tidak saling menunggu kunci sampai
   waktu habis (yang membuat sebagian permintaan gagal 502). */
let writeChain = Promise.resolve();
function enqueueWrite(task) {
  const run = writeChain.then(task);
  writeChain = run.then(() => undefined, () => undefined);
  return run;
}

async function append(key, values, beforeWrite) {
  return enqueueWrite(async () => {
    beforeWrite?.();
    const json = await callApi('', { method: 'POST', body: { action: 'append', entity: key, values } });
    setEntity(key, json.rows);
    return json.id !== null && json.id !== undefined ? String(json.id) : Number(json.row);
  });
}

async function update(key, row, match, values, beforeWrite) {
  return enqueueWrite(async () => {
    beforeWrite?.();
    const json = await callApi('', { method: 'POST', body: { action: 'update', entity: key, row, match, values } });
    setEntity(key, json.rows);
    return json.id !== null && json.id !== undefined ? String(json.id) : Number(json.row);
  });
}

async function remove(key, row, match, beforeWrite) {
  return enqueueWrite(async () => {
    beforeWrite?.();
    const json = await callApi('', { method: 'POST', body: { action: 'delete', entity: key, row, match } });
    setEntity(key, json.rows);
  });
}

async function syncEmployees(employees) {
  return enqueueWrite(async () => {
    const json = await callApi('', { method: 'POST', body: { action: 'syncEmployees', employees } });
    return Number(json.count) || 0;
  });
}

/* ------------------------------------------------- integrasi Google (Drive/Calendar/Gmail) */

const UPLOAD_TIMEOUT_MS = 45000;
const BACKUP_TIMEOUT_MS = 120000;
const CALENDAR_TIMEOUT_MS = 60000;
const MAIL_TIMEOUT_MS = 60000;

async function whoami() {
  return callApi('action=whoami');
}

async function uploadAttachment(entity, fileName, mimeType, base64) {
  return callApi('', {
    method: 'POST',
    body: { action: 'uploadAttachment', entity, name: fileName, mimeType, data: base64 },
    timeout: UPLOAD_TIMEOUT_MS,
  });
}

async function backup(keep) {
  return callApi('', { method: 'POST', body: { action: 'backup', keep }, timeout: BACKUP_TIMEOUT_MS });
}

async function syncCalendar(events, keys) {
  return callApi('', {
    method: 'POST',
    body: { action: 'syncCalendar', events, keys },
    timeout: CALENDAR_TIMEOUT_MS,
  });
}

async function sendMail({ to, subject, html, text }) {
  return callApi('', {
    method: 'POST',
    body: { action: 'sendMail', to, subject, html, text },
    timeout: MAIL_TIMEOUT_MS,
  });
}

module.exports = {
  SHEETS_URL,
  POLL_MS,
  SheetsError,
  start,
  status,
  getRows,
  append,
  update,
  remove,
  syncEmployees,
  whoami,
  uploadAttachment,
  backup,
  syncCalendar,
  sendMail,
};
