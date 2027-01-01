'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'kaltech.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'crew',
  position TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT, sales TEXT, customer TEXT, activity_type TEXT, contact TEXT,
  purpose TEXT, result TEXT, next_action TEXT, follow_up_date TEXT,
  quotation_no TEXT, activity_status TEXT, notes TEXT,
  created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quotation_no TEXT, date TEXT, sales TEXT, customer TEXT, project TEXT,
  description TEXT, category TEXT, "value" REAL, probability REAL,
  target_closing TEXT, status TEXT, closing_date TEXT, lost_reason TEXT,
  next_follow_up TEXT, notes TEXT,
  created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_date TEXT, po_no TEXT, quotation_no TEXT, sales TEXT, customer TEXT,
  project TEXT, description TEXT, "value" REAL, target_delivery TEXT,
  status_delivery TEXT, notes TEXT,
  created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_date TEXT, invoice_no TEXT, po_no TEXT, customer TEXT, sales TEXT,
  "value" REAL, due_date TEXT, payment_date TEXT, paid_value REAL,
  status_payment TEXT, notes TEXT,
  created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer TEXT, industry TEXT, location TEXT, pic_name TEXT, pic_title TEXT,
  contact TEXT, sales_pic TEXT, status TEXT, potential TEXT, notes TEXT,
  created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_date ON daily_activities(date);
CREATE INDEX IF NOT EXISTS idx_quotes_date ON quotations(date);
CREATE INDEX IF NOT EXISTS idx_pos_date ON pos(po_date);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crew_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT,
  record_id TEXT,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crew_audit_user ON crew_audit(user_id, id DESC);
`);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
if (userCount === 0) {
  db.prepare(
    'INSERT INTO users (username, password_hash, name, role, position, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  ).run('ceo', hashPassword('kaltech123'), 'C.E.O Kaltech', 'ceo', 'Chief Executive Officer', new Date().toISOString());
}

const settings = {
  get(key) {
    const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return r ? r.value : null;
  },
  getJson(key) {
    const v = settings.get(key);
    if (v == null) return null;
    try { return JSON.parse(v); } catch { return null; }
  },
  set(key, value) {
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    db.prepare(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).run(key, raw, new Date().toISOString());
  },
};

module.exports = { db, hashPassword, verifyPassword, settings };
