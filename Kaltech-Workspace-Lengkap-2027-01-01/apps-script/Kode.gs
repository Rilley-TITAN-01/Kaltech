/**
 * KALTECH Workspace — API Google Spreadsheet (database website KALTECH Workspace)
 *
 * GET  ?action=all     → semua data dari seluruh sheet (dipakai server web untuk polling)
 * GET  ?action=ping    → cek koneksi
 * GET  ?action=setup   → buat/rapikan sheet, header, format, dropdown status (aman diulang)
 * GET  ?action=migrate → tambahkan kolom/header baru yang belum ada + isi kolom ID permanen
 * POST JSON {action:'append', entity, values}
 * POST JSON {action:'update', entity, row, match, values}
 * POST JSON {action:'delete', entity, row, match}
 * POST JSON {action:'syncEmployees', employees:[{username,name,role,position,active,created_at}]}
 * POST JSON {action:'uploadAttachment', entity, name, mimeType, data(base64)} -> simpan ke Drive (KALTECH Workspace/Lampiran/<sheet>)
 * POST JSON {action:'backup', keep}            -> salin spreadsheet ke Drive (KALTECH Workspace/Backup)
 * POST JSON {action:'sendMail', to, subject, html, text} -> kirim email via Gmail (default ke pemilik script)
 * POST JSON {action:'syncCalendar', events:[{key,title,date,description}], keys:[...]} -> sinkron Google Calendar
 * POST JSON {action:'trashFiles', ids:[...]}   -> buang ke sampah Drive file di dalam folder KALTECH Workspace (maintenance)
 *
 * Setiap register punya kolom ID permanen (dibuat otomatis) sehingga baris
 * tetap dikenali walau baris lain dihapus/diurutkan ulang. update/delete
 * dengan match.id akan mencari baris berdasarkan ID tersebut.
 *
 * Kolom dicocokkan lewat judul header, jadi urutan kolom boleh diubah karyawan.
 * Kolom/header baru yang ditambahkan ke SCHEMA akan otomatis ditambahkan ke
 * sheet yang sudah ada saat action=migrate atau saat baris baru ditulis.
 */

const SPREADSHEET_ID = '1jOFMKlU_4y4ZuFKAkPlNw9a7I4Fg3Z4FtGzOpktsW8g';
const STAMP_LABEL = 'Diinput Pada';
const ID_LABEL = 'ID';

const OPT_ACTIVITY_TYPES = ['Customer Visit', 'Customer Meeting', 'Technical Discussion', 'Follow Up', 'New Customer', 'New Opportunity', 'Site Survey', 'Presentation'];
const OPT_ACTIVITY_STATUSES = ['Selesai', 'Pending', 'Reschedule', 'Cancelled', 'Need Follow-up'];
const OPT_SEGMENTS = ['Conveyor Component', 'Mechanical', 'Electrical', 'Rubber & Ceramic', 'Engineering', 'Fabrication', 'Installation', 'Maintenance'];
const OPT_QUOTE_STATUSES = ['New RFQ', 'Under Preparation', 'Submitted', 'Follow Up', 'Technical Clarification', 'Commercial Negotiation', 'Won', 'Lost', 'Cancelled'];
const OPT_OPP_STAGES = ['New Opportunity', 'Quotation Submitted', 'Negotiation', 'Verbal Commitment', 'Won', 'Lost'];
const OPT_PO_STATUSES = ['Not Started', 'In Progress', 'Delivered', 'Partial', 'Cancelled'];
const OPT_DELIVERY_STAGES = ['PO Received', 'Order Processing', 'Material Delivery', 'Installation', 'BAST', 'Completed', 'Cancelled'];
const OPT_INVOICE_STATUSES = ['Unpaid', 'Partial', 'Paid', 'Overdue', 'Disputed'];
const OPT_CUSTOMER_STATUSES = ['Prospect', 'Active', 'Inactive', 'Potential'];

const SCHEMA = {
  activities: {
    sheet: 'Daily Activity',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'date', label: 'Tanggal', type: 'date' },
      { key: 'activity_type', label: 'Jenis Aktivitas', type: 'select', options: OPT_ACTIVITY_TYPES },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'contact', label: 'Kontak / PIC', type: 'text' },
      { key: 'purpose', label: 'Tujuan Aktivitas', type: 'text' },
      { key: 'next_action', label: 'Next Action', type: 'text' },
      { key: 'follow_up_date', label: 'Tanggal Follow-up', type: 'date' },
      { key: 'quotation_no', label: 'No. Penawaran Terkait', type: 'text' },
      { key: 'activity_status', label: 'Status Aktivitas', type: 'select', options: OPT_ACTIVITY_STATUSES },
      { key: 'result', label: 'Hasil / Update', type: 'text' },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  opportunities: {
    sheet: 'Opportunity Pipeline',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'title', label: 'Nama Opportunity', type: 'text' },
      { key: 'date', label: 'Tanggal Opportunity', type: 'date' },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'project', label: 'Project / Area', type: 'text' },
      { key: 'category', label: 'Segmen Produk', type: 'select', options: OPT_SEGMENTS },
      { key: 'value', label: 'Estimasi Nilai (Rp)', type: 'currency' },
      { key: 'stage', label: 'Tahap Pipeline', type: 'select', options: OPT_OPP_STAGES },
      { key: 'probability', label: 'Probability (%)', type: 'percent' },
      { key: 'target_closing', label: 'Target Closing', type: 'date' },
      { key: 'next_step', label: 'Next Step', type: 'text' },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  quotations: {
    sheet: 'Quotation Register',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'quotation_no', label: 'No. Penawaran', type: 'text' },
      { key: 'date', label: 'Tanggal Penawaran', type: 'date' },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'project', label: 'Project / Area', type: 'text' },
      { key: 'category', label: 'Kategori', type: 'select', options: OPT_SEGMENTS },
      { key: 'value', label: 'Nilai Penawaran (Rp)', type: 'currency' },
      { key: 'probability', label: 'Probability (%)', type: 'percent' },
      { key: 'target_closing', label: 'Target Closing', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: OPT_QUOTE_STATUSES },
      { key: 'closing_date', label: 'Tanggal Closing', type: 'date' },
      { key: 'next_follow_up', label: 'Next Follow-up', type: 'date' },
      { key: 'description', label: 'Deskripsi Barang / Jasa', type: 'text' },
      { key: 'lost_reason', label: 'Alasan Lost / Cancelled', type: 'text' },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  pos: {
    sheet: 'PO Register',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'po_no', label: 'No. PO', type: 'text' },
      { key: 'po_date', label: 'Tanggal PO', type: 'date' },
      { key: 'quotation_no', label: 'No. Penawaran', type: 'text' },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'project', label: 'Project / Area', type: 'text' },
      { key: 'category', label: 'Segmen Produk', type: 'select', options: OPT_SEGMENTS },
      { key: 'value', label: 'Nilai PO (Rp)', type: 'currency' },
      { key: 'cost', label: 'Biaya Pokok / HPP (Rp)', type: 'currency' },
      { key: 'target_delivery', label: 'Target Delivery', type: 'date' },
      { key: 'status_delivery', label: 'Status Delivery', type: 'select', options: OPT_PO_STATUSES },
      { key: 'description', label: 'Deskripsi PO', type: 'text' },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  deliveries: {
    sheet: 'Delivery & Project',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'po_no', label: 'No. PO', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'project', label: 'Project / Area', type: 'text' },
      { key: 'value', label: 'Nilai Project (Rp)', type: 'currency' },
      { key: 'start_date', label: 'Tanggal Mulai', type: 'date' },
      { key: 'target_date', label: 'Target Selesai', type: 'date' },
      { key: 'stage', label: 'Tahapan', type: 'select', options: OPT_DELIVERY_STAGES },
      { key: 'progress', label: 'Progress (%)', type: 'percent' },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  invoices: {
    sheet: 'Invoice Register',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'invoice_no', label: 'No. Invoice', type: 'text' },
      { key: 'invoice_date', label: 'Tanggal Invoice', type: 'date' },
      { key: 'po_no', label: 'No. PO', type: 'text' },
      { key: 'sales', label: 'Sales', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'value', label: 'Nilai Invoice (Rp)', type: 'currency' },
      { key: 'due_date', label: 'Due Date', type: 'date' },
      { key: 'paid_value', label: 'Nilai Dibayar (Rp)', type: 'currency' },
      { key: 'payment_date', label: 'Tanggal Pembayaran', type: 'date' },
      { key: 'status_payment', label: 'Status Pembayaran', type: 'select', options: OPT_INVOICE_STATUSES },
      { key: 'notes', label: 'Catatan', type: 'text' },
      { key: 'attachment', label: 'Lampiran (Link Drive)', type: 'text' },
    ],
  },

  customers: {
    sheet: 'Customer Master',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'industry', label: 'Industry / Site', type: 'text' },
      { key: 'location', label: 'Lokasi', type: 'text' },
      { key: 'pic_name', label: 'Nama PIC', type: 'text' },
      { key: 'pic_title', label: 'Jabatan', type: 'text' },
      { key: 'contact', label: 'Telepon / Email', type: 'text' },
      { key: 'sales_pic', label: 'Sales PIC', type: 'text' },
      { key: 'status', label: 'Status Customer', type: 'select', options: OPT_CUSTOMER_STATUSES },
      { key: 'potential', label: 'Potensi / Kebutuhan', type: 'text' },
      { key: 'notes', label: 'Catatan', type: 'text' },
    ],
  },

  targets: {
    sheet: 'Master Data',
    stamp: true,
    idCol: true,
    columns: [
      { key: 'year', label: 'Tahun', type: 'number' },
      { key: 'sales', label: 'Sales (kosongkan untuk target total perusahaan)', type: 'text' },
      { key: 'target_value', label: 'Target Penjualan (Rp)', type: 'currency' },
      { key: 'notes', label: 'Catatan', type: 'text' },
    ],
  },

  employees: {
    sheet: 'Karyawan',
    stamp: false,
    columns: [
      { key: 'username', label: 'Username', type: 'text' },
      { key: 'name', label: 'Nama', type: 'text' },
      { key: 'role', label: 'Role', type: 'text' },
      { key: 'position', label: 'Jabatan', type: 'text' },
      { key: 'active', label: 'Aktif', type: 'text' },
      { key: 'created_at', label: 'Dibuat Pada', type: 'text' },
    ],
  },
};

const ENTITY_ORDER = ['activities', 'opportunities', 'quotations', 'pos', 'deliveries', 'invoices', 'customers', 'targets', 'employees'];

/* ------------------------------------------------------------- utilitas */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ss_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function tz_() {
  return ss_().getSpreadsheetTimeZone() || 'Asia/Jakarta';
}

function headers_(entity) {
  const def = SCHEMA[entity];
  const out = def.columns.map((c) => c.label);
  if (def.stamp) out.push(STAMP_LABEL);
  if (def.idCol) out.push(ID_LABEL);
  return out;
}

function idPos_(entity) {
  const def = SCHEMA[entity];
  if (!def.idCol) return -1;
  return def.columns.length + (def.stamp ? 1 : 0);
}

function newId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function isoDate_(date) {
  return Utilities.formatDate(date, tz_(), 'yyyy-MM-dd');
}

function isoStamp_(date) {
  return Utilities.formatDate(date, tz_(), "yyyy-MM-dd'T'HH:mm:ss") + '+07:00';
}

/* ------------------------------------------------------------- sheet */

function ensureSheet_(entity) {
  const def = SCHEMA[entity];
  const ss = ss_();
  let sh = ss.getSheetByName(def.sheet);
  if (!sh) sh = ss.insertSheet(def.sheet);
  const headers = headers_(entity);
  const width = headers.length;
  const firstRow = sh.getRange(1, 1, 1, width).getValues()[0];
  const mismatch = headers.some((h, i) => String(firstRow[i] == null ? '' : firstRow[i]).trim() !== h);
  if (mismatch && sh.getLastRow() <= 1) {
    sh.getRange(1, 1, 1, width).setValues([headers]);
    sh.getRange(1, 1, 1, width)
      .setFontWeight('bold')
      .setFontColor('#ffffff')
      .setBackground('#1f2a44')
      .setVerticalAlignment('middle');
    sh.setFrozenRows(1);
  }
  return sh;
}

// Tambahkan header kolom baru yang belum ada di sheet (di kolom paling kanan)
function ensureHeaders_(sh, entity) {
  const headers = headers_(entity);
  const lastCol = sh.getLastColumn();
  const first = lastCol >= 1 ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  const lookup = first.map((h) => String(h == null ? '' : h).trim().toLowerCase());
  let added = false;
  headers.forEach((h) => {
    if (lookup.indexOf(h.toLowerCase()) >= 0) return;
    const col = sh.getLastColumn() + 1;
    sh.getRange(1, col).setValue(h)
      .setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2a44').setVerticalAlignment('middle');
    added = true;
  });
  return added;
}

// Posisi kolom (0-based) untuk setiap kolom SCHEMA; -1 bila header tidak ditemukan
function columnIndexes_(sh, entity) {
  const headers = headers_(entity);
  const width = Math.max(sh.getLastColumn(), headers.length);
  const firstRow = sh.getRange(1, 1, 1, width).getValues()[0];
  const lookup = firstRow.map((h) => String(h == null ? '' : h).trim().toLowerCase());
  return headers.map((h) => lookup.indexOf(h.toLowerCase()));
}

// Format angka/validasi untuk rentang baris (mulai rowStart, numRows baris)
function formatColumnRange_(sh, entity, rowStart, numRows, light) {
  const def = SCHEMA[entity];
  const idx = columnIndexes_(sh, entity);
  const rows = Math.min(Math.max(numRows, 1), 1000);
  def.columns.forEach((c, i) => {
    if (idx[i] < 0) return;
    if (c.type === 'date') sh.getRange(rowStart, idx[i] + 1, rows, 1).setNumberFormat('yyyy-mm-dd');
    else if (c.type === 'currency') sh.getRange(rowStart, idx[i] + 1, rows, 1).setNumberFormat('#,##0');
    else if (c.type === 'percent') sh.getRange(rowStart, idx[i] + 1, rows, 1).setNumberFormat('0');
    else if (!light && c.type === 'text') sh.getRange(rowStart, idx[i] + 1, rows, 1).setNumberFormat('@');
    if (!light && c.type === 'select' && c.options && c.options.length) {
      const range = sh.getRange(rowStart, idx[i] + 1, rows, 1);
      const rule = SpreadsheetApp.newDataValidation().requireValueInList(c.options, true).setAllowInvalid(true).build();
      range.setDataValidation(rule);
    }
  });
  if (def.stamp && idx[def.columns.length] >= 0) {
    sh.getRange(rowStart, idx[def.columns.length] + 1, rows, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  }
  if (def.idCol && idx[idPos_(entity)] >= 0) {
    sh.getRange(rowStart, idx[idPos_(entity)] + 1, rows, 1).setNumberFormat('@');
  }
}

function readEntity_(entity) {
  const def = SCHEMA[entity];
  const sh = ss_().getSheetByName(def.sheet);
  if (!sh) return [];
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const idx = columnIndexes_(sh, entity);
  const out = [];
  for (let r = 1; r < values.length; r++) {
    const line = values[r];
    const rec = { _row: r + 1 };
    let has = false;
    def.columns.forEach((c, i) => {
      if (idx[i] < 0) { rec[c.key] = null; return; }
      const v = line[idx[i]];
      if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) {
        rec[c.key] = null;
        return;
      }
      has = true;
      if (c.type === 'date') {
        rec[c.key] = v instanceof Date ? isoDate_(v) : String(v).trim();
      } else if ((c.type === 'currency' || c.type === 'percent' || c.type === 'number') && v instanceof Date) {
        // sel berformat tanggal yang menyimpan angka: kembalikan ke serial angka
        rec[c.key] = Math.round((v.getTime() - Date.UTC(1899, 11, 30)) / 86400000);
      } else if (typeof v === 'string') {
        rec[c.key] = v.trim();
      } else {
        rec[c.key] = v;
      }
    });
    if (def.stamp) {
      const spos = idx[def.columns.length];
      const sv = spos >= 0 ? line[spos] : null;
      rec.created_at = sv instanceof Date ? isoStamp_(sv) : (String(sv == null ? '' : sv).trim() || null);
    }
    if (def.idCol) {
      const ipos = idx[idPos_(entity)];
      const iv = ipos >= 0 ? line[ipos] : null;
      rec.id = iv === null || iv === undefined ? null : (String(iv).trim() || null);
    }
    if (!has) continue;
    out.push(rec);
  }
  return out;
}

function cellValue_(v, type) {
  if (v === null || v === undefined) return '';
  const isText = type === 'text' || type === 'select';
  if (typeof v === 'number' || typeof v === 'boolean') return isText ? "'" + String(v) : v;
  const s = String(v);
  // cegah Sheets mengubah teks seperti "0812" atau "001" menjadi angka
  if (isText && /^[0-9+\-().\s/]+$/.test(s) && /[0-9]/.test(s)) return "'" + s;
  return s;
}

function findRow_(sh, entity, row, match) {
  const def = SCHEMA[entity];
  const lastRow = sh.getLastRow();
  const r = Number(row);
  if (lastRow < 2) return -1;
  const width = sh.getLastColumn();
  const values = sh.getRange(1, 1, lastRow, width).getValues();
  const idx = columnIndexes_(sh, entity);
  const checks = [];
  if (match && typeof match === 'object') {
    Object.keys(match).forEach((key) => {
      const col = def.columns.findIndex((c) => c.key === key);
      if (col >= 0 && idx[col] >= 0) checks.push({ pos: idx[col], want: String(match[key] == null ? '' : match[key]).trim().toLowerCase() });
    });
  }
  const ok = (rowNumber) => {
    if (rowNumber < 2 || rowNumber > lastRow) return false;
    const line = values[rowNumber - 1];
    let filled = false;
    for (let i = 0; i < def.columns.length; i++) {
      if (idx[i] < 0) continue;
      const v = line[idx[i]];
      if (v !== '' && v !== null && v !== undefined) { filled = true; break; }
    }
    if (!filled) return false;
    return checks.every((chk) => {
      let v = line[chk.pos];
      if (v instanceof Date) v = isoDate_(v);
      return String(v == null ? '' : v).trim().toLowerCase() === chk.want;
    });
  };
  if (def.idCol && match && typeof match === 'object' && match.id != null && String(match.id).trim() !== '') {
    const idIdx = idx[idPos_(entity)];
    if (idIdx >= 0) {
      const want = String(match.id).trim().toLowerCase();
      for (let i = 2; i <= lastRow; i++) {
        const v = values[i - 1][idIdx];
        if (v !== null && v !== undefined && String(v).trim().toLowerCase() === want) return i;
      }
      return -1;
    }
  }
  if (Number.isInteger(r) && ok(r)) return r;
  if (!checks.length && Number.isInteger(r)) return r >= 2 && r <= lastRow ? r : -1;
  for (let i = 2; i <= lastRow; i++) {
    if (ok(i)) return i;
  }
  return -1;
}

/* ------------------------------------------------------------- aksi tulis */

function appendRow_(body) {
  const entity = body && body.entity;
  const def = SCHEMA[entity];
  if (!def) return { ok: false, error: 'Entitas tidak dikenal: ' + entity };
  const values = (body && body.values) || {};
  const sh = ensureSheet_(entity);
  ensureHeaders_(sh, entity);
  const idx = columnIndexes_(sh, entity);
  const width = Math.max(sh.getLastColumn(), headers_(entity).length);
  const row = new Array(width).fill('');
  def.columns.forEach((c, i) => { if (idx[i] >= 0) row[idx[i]] = cellValue_(values[c.key], c.type); });
  if (def.stamp) row[idx[def.columns.length]] = new Date();
  const id = newId_();
  if (def.idCol) row[idx[idPos_(entity)]] = cellValue_(id, 'text');
  const target = Math.max(sh.getLastRow(), 1) + 1;
  sh.getRange(target, 1, 1, width).setValues([row]);
  formatColumnRange_(sh, entity, target, 1);
  return { ok: true, row: target, id: def.idCol ? id : undefined, rows: readEntity_(entity) };
}

function updateRow_(body) {
  const entity = body && body.entity;
  const def = SCHEMA[entity];
  if (!def) return { ok: false, error: 'Entitas tidak dikenal: ' + entity };
  const sh = ss_().getSheetByName(def.sheet);
  if (!sh) return { ok: false, error: 'Sheet belum dibuat. Jalankan setup.' };
  ensureHeaders_(sh, entity);
  const target = findRow_(sh, entity, body.row, body.match);
  if (target < 0) return { ok: false, stale: true, error: 'Data di Google Sheet sudah berubah. Muat ulang lalu coba lagi.' };
  const idx = columnIndexes_(sh, entity);
  const width = Math.max(sh.getLastColumn(), headers_(entity).length);
  const values = (body && body.values) || {};
  const current = sh.getRange(target, 1, 1, Math.max(sh.getLastColumn(), width)).getValues()[0];
  const row = new Array(width).fill('');
  def.columns.forEach((c, i) => { if (idx[i] >= 0) row[idx[i]] = cellValue_(values[c.key], c.type); });
  if (def.stamp) {
    const spos = idx[def.columns.length];
    const old = spos >= 0 ? current[spos] : null;
    row[spos] = old === '' || old === null || old === undefined ? new Date() : old;
  }
  let id;
  if (def.idCol) {
    const ipos = idx[idPos_(entity)];
    const oldId = ipos >= 0 ? current[ipos] : null;
    id = oldId === '' || oldId === null || oldId === undefined ? newId_() : String(oldId).trim();
    row[ipos] = cellValue_(id, 'text');
  }
  sh.getRange(target, 1, 1, width).setValues([row]);
  formatColumnRange_(sh, entity, target, 1);
  return { ok: true, row: target, id, rows: readEntity_(entity) };
}

function deleteRow_(body) {
  const entity = body && body.entity;
  const def = SCHEMA[entity];
  if (!def) return { ok: false, error: 'Entitas tidak dikenal: ' + entity };
  const sh = ss_().getSheetByName(def.sheet);
  if (!sh) return { ok: false, error: 'Sheet belum dibuat. Jalankan setup.' };
  ensureHeaders_(sh, entity);
  const target = findRow_(sh, entity, body.row, body.match);
  if (target < 0) return { ok: false, stale: true, error: 'Data di Google Sheet sudah berubah. Muat ulang lalu coba lagi.' };
  sh.deleteRow(target);
  return { ok: true, rows: readEntity_(entity) };
}

function syncEmployees_(body) {
  const list = Array.isArray(body && body.employees) ? body.employees : [];
  const def = SCHEMA.employees;
  const sh = ensureSheet_('employees');
  const headers = headers_('employees');
  const width = headers.length;
  if (sh.getLastRow() > 0) {
    sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), width)).clearContent();
  }
  const rows = [headers];
  list.forEach((emp) => {
    rows.push(def.columns.map((c) => {
      if (c.key === 'created_at' && emp.created_at) {
        const d = new Date(emp.created_at);
        if (!isNaN(d.getTime())) return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd HH:mm');
      }
      return cellValue_(emp[c.key], c.type);
    }));
  });
  sh.getRange(1, 1, rows.length, width).setValues(rows);
  sh.getRange(1, 1, 1, width)
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#1f2a44')
    .setVerticalAlignment('middle');
  sh.setFrozenRows(1);
  return { ok: true, count: list.length };
}

/* ------------------------------------------------------------- setup */

function migrate_() {
  const ss = ss_();
  const out = {};
  ENTITY_ORDER.forEach((entity) => {
    const def = SCHEMA[entity];
    const existed = !!ss.getSheetByName(def.sheet);
    const sh = ensureSheet_(entity);
    const headersAdded = ensureHeaders_(sh, entity);
    const info = { created: !existed, headersAdded };
    if (def.idCol) {
      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      const values = lastRow >= 1 && lastCol >= 1 ? sh.getRange(1, 1, lastRow, lastCol).getValues() : [];
      const idx = columnIndexes_(sh, entity);
      const col = idx[idPos_(entity)];
      const seen = new Set();
      for (let r = 1; r < values.length; r++) {
        const v = values[r][col];
        if (v !== null && v !== undefined && String(v).trim() !== '') seen.add(String(v).trim().toLowerCase());
      }
      let filled = 0;
      for (let r = 1; r < values.length; r++) {
        const line = values[r];
        let hasData = false;
        for (let c = 0; c < line.length; c++) {
          if (c === col) continue;
          const x = line[c];
          if (x !== '' && x !== null && x !== undefined) { hasData = true; break; }
        }
        if (!hasData) continue;
        const cur = line[col] === null || line[col] === undefined ? '' : String(line[col]).trim();
        if (cur) continue;
        let id = newId_();
        while (seen.has(id.toLowerCase())) id = newId_();
        seen.add(id.toLowerCase());
        sh.getRange(r + 1, col + 1).setValue(cellValue_(id, 'text'));
        filled++;
      }
      info.column = col + 1;
      info.filled = filled;
    }
    formatColumnRange_(sh, entity, 2, sh.getMaxRows() - 1);
    out[entity] = info;
  });
  return { ok: true, migrated: out };
}

function setupSpreadsheet_() {
  const ss = ss_();
  const created = [];
  ENTITY_ORDER.forEach((entity) => {
    const def = SCHEMA[entity];
    const sh = ensureSheet_(entity);
    ensureHeaders_(sh, entity);
    const headers = headers_(entity);
    const width = Math.max(sh.getLastColumn(), headers.length);
    const head = sh.getRange(1, 1, 1, width);
    head.setFontWeight('bold').setFontColor('#ffffff').setBackground('#1f2a44').setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    const rows = Math.min(Math.max(sh.getMaxRows() - 1, 1), 1000);
    formatColumnRange_(sh, entity, 2, rows);
    created.push(def.sheet);
  });

  const legacy = ss.getSheetByName('Sheet1');
  if (legacy && legacy.getLastRow() === 0 && ss.getSheets().length > 1) {
    ss.deleteSheet(legacy);
  }

  return { ok: true, sheets: created, spreadsheetUrl: ss.getUrl() };
}

/* ------------------------------------------------- integrasi Google */

const DRIVE_ROOT = 'KALTECH Workspace';
const CAL_NAME = 'KALTECH Workspace';

function rootFolder_() {
  const it = DriveApp.getFoldersByName(DRIVE_ROOT);
  if (it.hasNext()) return it.next();
  const folder = DriveApp.createFolder(DRIVE_ROOT);
  try { folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (err) {}
  return folder;
}

function subFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function uploadAttachment_(body) {
  const entity = body && body.entity;
  const def = SCHEMA[entity];
  if (!def) return { ok: false, error: 'Entitas tidak dikenal: ' + entity };
  const name = String((body && body.name) || '').trim().slice(0, 140);
  const data = String((body && body.data) || '');
  if (!name || !data) return { ok: false, error: 'Nama atau isi lampiran kosong.' };
  const mime = String((body && body.mimeType) || 'application/octet-stream');
  const bytes = Utilities.base64Decode(data);
  const blob = Utilities.newBlob(bytes, mime, name);
  const folder = subFolder_(subFolder_(rootFolder_(), 'Lampiran'), def.sheet);
  const file = folder.createFile(blob);
  let shared = false;
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    shared = true;
  } catch (err) {
    shared = false;
  }
  return { ok: true, id: file.getId(), url: file.getUrl(), name: file.getName(), size: file.getSize(), shared: shared, folder: folder.getName() };
}

function backupSpreadsheet_(body) {
  const keep = Math.max(1, Math.min(Number(body && body.keep) || 14, 60));
  const folder = subFolder_(rootFolder_(), 'Backup');
  const stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH.mm.ss');
  const copy = DriveApp.getFileById(SPREADSHEET_ID).makeCopy('KALTECH Workspace DB - ' + stamp, folder);
  const files = [];
  const it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  let removed = 0;
  for (let i = keep; i < files.length; i++) {
    try { files[i].setTrashed(true); removed++; } catch (err) {}
  }
  return { ok: true, id: copy.getId(), name: copy.getName(), url: copy.getUrl(), keep: keep, removed: removed };
}

// Hanya men-trash file di dalam folder "KALTECH Workspace" (maintenance / bersih-bersih file uji).
function trashFiles_(body) {
  const ids = Array.isArray(body && body.ids) ? body.ids : [];
  if (!ids.length) return { ok: false, error: 'ids wajib berupa array.' };
  const rootId = rootFolder_().getId();
  const results = [];
  ids.forEach(function (raw) {
    const id = String(raw || '').trim();
    if (!id) return;
    try {
      const file = DriveApp.getFileById(id);
      let inside = false;
      const parents = file.getParents();
      while (parents.hasNext() && !inside) {
        let folder = parents.next();
        for (let depth = 0; folder && depth < 8; depth++) {
          if (folder.getId() === rootId) { inside = true; break; }
          const up = folder.getParents();
          folder = up.hasNext() ? up.next() : null;
        }
      }
      if (!inside) { results.push({ id: id, ok: false, error: 'di luar folder KALTECH Workspace' }); return; }
      file.setTrashed(true);
      results.push({ id: id, ok: true });
    } catch (err) {
      results.push({ id: id, ok: false, error: String((err && err.message) || err) });
    }
  });
  return { ok: true, results: results };
}

function sendMail_(body) {
  const to = String((body && body.to) || '').trim() || Session.getEffectiveUser().getEmail();
  const subject = String((body && body.subject) || 'KALTECH Workspace').trim();
  const html = String((body && body.html) || '');
  const text = String((body && body.text) || '');
  if (!to) return { ok: false, error: 'Email tujuan tidak diketahui.' };
  MailApp.sendEmail({ to: to, subject: subject, body: text || html, htmlBody: html || undefined, name: 'KALTECH Workspace' });
  let quota = null;
  try { quota = MailApp.getRemainingDailyQuota(); } catch (err) {}
  return { ok: true, to: to, subject: subject, quota: quota };
}

function calendar_() {
  const list = CalendarApp.getCalendarsByName(CAL_NAME);
  if (list && list.length) return list[0];
  return CalendarApp.createCalendar(CAL_NAME, { summary: 'Jadwal follow-up, target closing, dan kunjungan KALTECH Workspace' });
}

function ymdIn_(date, tz) {
  return Utilities.formatDate(date, tz, 'yyyy-MM-dd');
}

// getAllDayStartDate() bisa dikodekan sebagai tengah malam zona skrip, zona kalender, atau UTC.
function evDateMatches_(ev, date, ctz) {
  const d = ev.getAllDayStartDate();
  if (!d) return false;
  const zones = [tz_(), ctz, 'UTC'];
  for (let i = 0; i < zones.length; i++) if (ymdIn_(d, zones[i]) === date) return true;
  return false;
}

function syncCalendar_(body) {
  const cal = calendar_();
  const ctz = cal.getTimeZone() || tz_();
  const now = Date.now();
  const scanStart = new Date(now - 45 * 86400000);
  const scanEnd = new Date(now + 200 * 86400000);
  const existing = cal.getEvents(scanStart, scanEnd);
  const byKey = {};
  existing.forEach(function (ev) {
    const m = String(ev.getDescription() || '').match(/\[KALTECH:([^\]\s]+)\]/);
    if (!m) return;
    if (!byKey[m[1]]) byKey[m[1]] = [];
    byKey[m[1]].push(ev);
  });
  const events = Array.isArray(body && body.events) ? body.events : [];
  const keys = Array.isArray(body && body.keys) ? body.keys : null;
  const desired = {};
  events.forEach(function (ev) { if (ev && ev.key) desired[ev.key] = true; });
  if (keys) keys.forEach(function (k) { desired[k] = true; });
  let created = 0, updated = 0, deleted = 0, unchanged = 0;
  events.forEach(function (ev) {
    if (!ev || !ev.key || !ev.date || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) return;
    const title = String(ev.title || 'KALTECH').slice(0, 180);
    const desc = String(ev.description || '') + '\n\n[KALTECH:' + ev.key + ']';
    const p = ev.date.split('-').map(Number);
    const list = byKey[ev.key] || [];
    const same = list.length === 1 && list[0].isAllDayEvent() && list[0].getTitle() === title && evDateMatches_(list[0], ev.date, ctz);
    if (same) {
      if (String(list[0].getDescription() || '') !== desc) { list[0].setDescription(desc); updated++; } else { unchanged++; }
      return;
    }
    list.forEach(function (old) { try { old.deleteEvent(); deleted++; } catch (err) {} });
    // jam 12:00 UTC = tanggal yang sama di hampir semua zona waktu
    cal.createAllDayEvent(title, new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0)), { description: desc });
    created++;
    byKey[ev.key] = [];
  });
  Object.keys(byKey).forEach(function (k) {
    if (desired[k]) return;
    byKey[k].forEach(function (old) { try { old.deleteEvent(); deleted++; } catch (err) {} });
  });
  return { ok: true, created: created, updated: updated, deleted: deleted, unchanged: unchanged, calendarId: cal.getId(), name: cal.getName(), timezone: ctz, scanned: existing.length };
}

// Jalankan manual dari editor untuk memicu izin Drive/Calendar/Email dan cek kesiapan integrasi.
function integrationCheck() {
  const out = {};
  out.email = Session.getEffectiveUser().getEmail();
  const root = rootFolder_();
  out.folder = root.getName();
  out.folderUrl = root.getUrl();
  const cal = calendar_();
  out.calendar = cal.getName();
  out.calendarId = cal.getId();
  out.mailQuota = MailApp.getRemainingDailyQuota();
  return out;
}

/* ------------------------------------------------------------- web app */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'all';
    if (action === 'ping') return json_({ ok: true, pong: new Date().toISOString() });
    if (action === 'whoami') return json_({ ok: true, email: Session.getEffectiveUser().getEmail(), timezone: tz_() });
    if (action === 'setup') return json_(setupSpreadsheet_());
    if (action === 'migrate') return json_(migrate_());
    if (action === 'all') {
      const data = {};
      ENTITY_ORDER.forEach((key) => { data[key] = readEntity_(key); });
      return json_({ ok: true, version: 4, generatedAt: new Date().toISOString(), data });
    }
    return json_({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Body bukan JSON yang valid.' });
  }
  const action = body && body.action;
  if (action === 'ping') return json_({ ok: true, pong: new Date().toISOString() });
  // Aksi integrasi Google (Drive/Calendar/Gmail) berjalan TANPA LockService
  // supaya tidak menahan antrean tulis sheet.
  if (action === 'uploadAttachment' || action === 'backup' || action === 'sendMail' || action === 'syncCalendar' || action === 'trashFiles') {
    try {
      if (action === 'uploadAttachment') return json_(uploadAttachment_(body));
      if (action === 'backup') return json_(backupSpreadsheet_(body));
      if (action === 'sendMail') return json_(sendMail_(body));
      if (action === 'trashFiles') return json_(trashFiles_(body));
      return json_(syncCalendar_(body));
    } catch (err) {
      return json_({ ok: false, error: String((err && err.message) || err) });
    }
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    if (action === 'append') return json_(appendRow_(body));
    if (action === 'update') return json_(updateRow_(body));
    if (action === 'delete') return json_(deleteRow_(body));
    if (action === 'syncEmployees') return json_(syncEmployees_(body));
    return json_({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    try { lock.releaseLock(); } catch (err2) { /* ignore */ }
  }
}
