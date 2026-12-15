'use strict';
// SQLite persistence using Node's built-in driver (node:sqlite, Node >= 22.13).
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const db = new DatabaseSync(config.DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  edit_token_hash TEXT NOT NULL,
  name            TEXT NOT NULL,
  relationship    TEXT NOT NULL,
  message         TEXT NOT NULL,
  sender          TEXT NOT NULL,
  template        TEXT NOT NULL,
  photos          TEXT NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'draft',  -- draft | pending | paid
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  paid_at         INTEGER
);

CREATE TABLE IF NOT EXISTS payments (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id         TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  method             TEXT NOT NULL,                 -- upi_manual | razorpay
  utr                TEXT,                          -- UPI reference / transaction id (manual)
  payer_name         TEXT,
  amount_paise       INTEGER NOT NULL,
  status             TEXT NOT NULL,                 -- created | pending | approved | rejected
  gateway_order_id   TEXT,
  gateway_payment_id TEXT,
  admin_note         TEXT,
  created_at         INTEGER NOT NULL,
  reviewed_at        INTEGER
);

CREATE INDEX IF NOT EXISTS idx_payments_project ON payments(project_id);
CREATE INDEX IF NOT EXISTS idx_payments_status  ON payments(status);
-- The same UTR can never be used twice (unless the earlier claim was rejected).
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_utr ON payments(utr)
  WHERE utr IS NOT NULL AND status != 'rejected';
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_order ON payments(gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id    TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
);
`);

function now() { return Date.now(); }

function rowToProject(row) {
  if (!row) return null;
  return { ...row, photos: JSON.parse(row.photos || '[]') };
}

const q = {
  insertProject: db.prepare(`INSERT INTO projects
    (id, slug, edit_token_hash, name, relationship, message, sender, template, photos, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`),
  updateProject: db.prepare(`UPDATE projects SET name=?, relationship=?, message=?, sender=?, template=?, photos=?, updated_at=? WHERE id=?`),
  getProject: db.prepare('SELECT * FROM projects WHERE id = ?'),
  getProjectBySlug: db.prepare('SELECT * FROM projects WHERE slug = ?'),
  setProjectStatus: db.prepare('UPDATE projects SET status=?, updated_at=? WHERE id=?'),
  markPaid: db.prepare(`UPDATE projects SET status='paid', paid_at=?, updated_at=? WHERE id=? AND status != 'paid'`),

  insertPayment: db.prepare(`INSERT INTO payments
    (project_id, method, utr, payer_name, amount_paise, status, gateway_order_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  getPayment: db.prepare('SELECT * FROM payments WHERE id = ?'),
  getPaymentByUtr: db.prepare(`SELECT * FROM payments WHERE utr = ? AND status != 'rejected'`),
  getPaymentByOrder: db.prepare('SELECT * FROM payments WHERE gateway_order_id = ?'),
  latestPaymentForProject: db.prepare('SELECT * FROM payments WHERE project_id = ? ORDER BY id DESC LIMIT 1'),
  reviewPayment: db.prepare('UPDATE payments SET status=?, admin_note=?, reviewed_at=? WHERE id=?'),
  gatewayPaid: db.prepare(`UPDATE payments SET status='approved', gateway_payment_id=?, reviewed_at=? WHERE id=?`),
  listPayments: db.prepare(`SELECT pay.*, p.name, p.sender, p.relationship, p.slug, p.template, p.status AS project_status
    FROM payments pay JOIN projects p ON p.id = pay.project_id
    WHERE (? = 'all' OR pay.status = ?) AND pay.method LIKE ?
    ORDER BY pay.id DESC LIMIT 200`),
  stats: db.prepare(`SELECT
      (SELECT COUNT(*) FROM projects) AS projects,
      (SELECT COUNT(*) FROM projects WHERE status='paid') AS paid,
      (SELECT COUNT(*) FROM payments WHERE status='pending') AS pending,
      (SELECT COALESCE(SUM(amount_paise),0) FROM payments WHERE status='approved') AS revenue_paise`),

  insertWebhookEvent: db.prepare('INSERT OR IGNORE INTO webhook_events (event_id, received_at) VALUES (?, ?)'),
};

function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = {
  db,
  now,
  transaction,

  createProject(p) {
    const t = now();
    q.insertProject.run(p.id, p.slug, p.editTokenHash, p.name, p.relationship, p.message, p.sender,
      p.template, JSON.stringify(p.photos), t, t);
    return this.getProject(p.id);
  },
  updateProject(id, p) {
    q.updateProject.run(p.name, p.relationship, p.message, p.sender, p.template, JSON.stringify(p.photos), now(), id);
    return this.getProject(id);
  },
  getProject(id) { return rowToProject(q.getProject.get(id)); },
  getProjectBySlug(slug) { return rowToProject(q.getProjectBySlug.get(slug)); },
  setProjectStatus(id, status) { q.setProjectStatus.run(status, now(), id); },
  markProjectPaid(id) { const t = now(); return q.markPaid.run(t, t, id).changes > 0; },

  createPayment(p) {
    const r = q.insertPayment.run(p.projectId, p.method, p.utr || null, p.payerName || null,
      p.amountPaise, p.status, p.orderId || null, now());
    return q.getPayment.get(Number(r.lastInsertRowid));
  },
  getPayment(id) { return q.getPayment.get(id); },
  getPaymentByUtr(utr) { return q.getPaymentByUtr.get(utr); },
  getPaymentByOrder(orderId) { return q.getPaymentByOrder.get(orderId); },
  latestPaymentForProject(projectId) { return q.latestPaymentForProject.get(projectId); },
  reviewPayment(id, status, note) { q.reviewPayment.run(status, note || null, now(), id); },
  markGatewayPaymentApproved(id, gatewayPaymentId) { q.gatewayPaid.run(gatewayPaymentId, now(), id); },
  listPayments(status, method) {
    return q.listPayments.all(status, status, method === 'all' || !method ? '%' : method);
  },
  stats() { return q.stats.get(); },
  recordWebhookEvent(eventId) { return q.insertWebhookEvent.run(eventId, now()).changes > 0; },
};
