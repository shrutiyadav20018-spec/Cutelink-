'use strict';
/**
 * CuteLink — Make Love a Little More Special.
 * Zero-dependency Node.js server (Node >= 22.13): API + static files + SQLite.
 */
const http = require('node:http');
const path = require('node:path');
const config = require('./lib/config');
const store = require('./lib/db');
const images = require('./lib/images');
const sec = require('./lib/security');
const razorpay = require('./lib/razorpay');
const { buildStandaloneHtml } = require('./lib/download');
const {
  HttpError, sendJson, sendText, readBody, readJson, parseCookies,
  rateLimit, serveFile, serveStatic, securityHeaders,
} = require('./lib/http');

const TEMPLATES = ['pink', 'purple', 'cartoon', 'luxury', 'floral', 'blue'];
const RELATIONSHIPS = [
  'friend', 'best_friend', 'boyfriend', 'girlfriend', 'husband', 'wife', 'sister', 'brother',
  'mother', 'father', 'son', 'daughter', 'crush', 'colleague', 'someone_special',
];

// ---------------------------------------------------------------- helpers
function cleanText(v, max, field) {
  const s = typeof v === 'string' ? v.replace(/\u0000/g, '').trim() : '';
  if (!s) throw new HttpError(400, `Please fill in ${field}.`);
  if (s.length > max) throw new HttpError(400, `${field[0].toUpperCase() + field.slice(1)} is too long (max ${max} characters).`);
  return s;
}

function validateProjectInput(body) {
  const out = {
    name: cleanText(body.name, 40, 'the birthday person\'s name'),
    message: cleanText(body.message, 600, 'your birthday message'),
    sender: cleanText(body.sender, 40, 'your name'),
    relationship: String(body.relationship || ''),
    template: String(body.template || ''),
  };
  if (!RELATIONSHIPS.includes(out.relationship)) throw new HttpError(400, 'Please choose a relationship.');
  if (!TEMPLATES.includes(out.template)) throw new HttpError(400, 'Please choose a design.');
  if (!Array.isArray(body.photos) || body.photos.length < 1) throw new HttpError(400, 'Please add at least one photo.');
  if (body.photos.length > config.MAX_PHOTOS) throw new HttpError(400, `You can add up to ${config.MAX_PHOTOS} photos.`);
  return out;
}

// photos: array of data URLs (new) or "stored:<filename>" (already uploaded for this project)
function persistPhotos(list, existing = []) {
  const saved = [];
  try {
    for (const item of list) {
      if (typeof item === 'string' && item.startsWith('stored:')) {
        const name = item.slice(7);
        if (!existing.includes(name)) throw new HttpError(400, 'Photo reference not recognised. Please re-upload.');
        saved.push(name);
      } else {
        saved.push(images.saveDataUrl(item));
      }
    }
  } catch (err) {
    images.removeFiles(saved.filter((n) => !existing.includes(n)));
    throw err;
  }
  return saved;
}

function publicData(p) {
  return {
    name: p.name,
    relationship: p.relationship,
    message: p.message,
    sender: p.sender,
    template: p.template,
    photos: p.photos.map((f) => `/uploads/${f}`),
  };
}

function baseUrl(req) {
  if (config.PUBLIC_BASE_URL) return config.PUBLIC_BASE_URL;
  const proto = config.TRUST_PROXY && req.headers['x-forwarded-proto']
    ? String(req.headers['x-forwarded-proto']).split(',')[0] : (req.socket.encrypted ? 'https' : 'http');
  return `${proto}://${req.headers.host}`;
}

function ownerView(req, p) {
  const pay = store.latestPaymentForProject(p.id);
  return {
    id: p.id,
    slug: p.slug,
    status: p.status,
    data: { ...publicData(p), photos: p.photos.map((f) => ({ stored: f, url: `/uploads/${f}` })) },
    payment: pay ? {
      method: pay.method, status: pay.status, utr: pay.utr, note: pay.admin_note, createdAt: pay.created_at,
    } : null,
    shareUrl: p.status === 'paid' ? `${baseUrl(req)}/b/${p.slug}` : null,
  };
}

function requireOwner(req, id) {
  const p = store.getProject(id);
  if (!p) throw new HttpError(404, 'Project not found.');
  if (!sec.checkEditToken(p, req.headers['x-edit-token'])) throw new HttpError(403, 'This link is not valid for this project.');
  return p;
}

function isAdmin(req) {
  return sec.verifyAdminSession(parseCookies(req)[sec.ADMIN_COOKIE]);
}
function requireAdmin(req) {
  if (!config.ADMIN_PASSWORD) throw new HttpError(503, 'Admin is disabled. Set ADMIN_PASSWORD in your .env file.');
  if (!isAdmin(req)) throw new HttpError(401, 'Please log in.');
}

function notifyOwner(text) {
  if (!config.TELEGRAM_BOT_TOKEN || !config.TELEGRAM_CHAT_ID) return;
  fetch(`https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: config.TELEGRAM_CHAT_ID, text }),
  }).catch((e) => console.warn('[notify] telegram failed:', e.message));
}

function approveGatewayPayment(payment, gatewayPaymentId) {
  return store.transaction(() => {
    const fresh = store.getPayment(payment.id);
    if (fresh.status !== 'approved') store.markGatewayPaymentApproved(payment.id, gatewayPaymentId);
    store.markProjectPaid(payment.project_id);
    return true;
  });
}

// ---------------------------------------------------------------- routes
const routes = [];
function route(method, pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, handler });
}

route('GET', '/api/config', async (req, res) => {
  sendJson(res, 200, {
    price: config.PRICE_INR,
    upiId: config.UPI_ID || null,
    upiPayeeName: config.UPI_PAYEE_NAME,
    qrImage: '/assets/upi-qr.jpg',
    razorpay: config.RAZORPAY_ENABLED ? { keyId: config.RAZORPAY_KEY_ID } : null,
    maxPhotos: config.MAX_PHOTOS,
  });
});

// Create a project (draft). Returns a private edit token — the customer's key to their project.
route('POST', '/api/projects', async (req, res) => {
  rateLimit(req, 'create', 20, 60 * 60 * 1000);
  const body = await readJson(req, 40 * 1024 * 1024);
  const input = validateProjectInput(body);
  const photos = persistPhotos(body.photos);
  const token = sec.newEditToken();
  const project = store.createProject({
    id: sec.randomId(12), slug: sec.makeSlug(input.name), editTokenHash: sec.sha256(token), ...input, photos,
  });
  sendJson(res, 201, { token, project: ownerView(req, project) });
});

route('PUT', '/api/projects/:id', async (req, res, { id }) => {
  rateLimit(req, 'update', 60, 60 * 60 * 1000);
  const p = requireOwner(req, id);
  if (p.status === 'paid') throw new HttpError(409, 'This birthday website is already unlocked and can no longer be edited.');
  const body = await readJson(req, 40 * 1024 * 1024);
  const input = validateProjectInput(body);
  const photos = persistPhotos(body.photos, p.photos);
  images.removeFiles(p.photos.filter((f) => !photos.includes(f)));
  const updated = store.updateProject(p.id, { ...input, photos });
  sendJson(res, 200, { project: ownerView(req, updated) });
});

route('GET', '/api/projects/:id', async (req, res, { id }) => {
  rateLimit(req, 'status', 240, 60 * 60 * 1000);
  const p = requireOwner(req, id);
  sendJson(res, 200, { project: ownerView(req, p) });
});

// Manual UPI: customer submits the UPI reference (UTR). Unlocks only after admin approval.
route('POST', '/api/projects/:id/upi', async (req, res, { id }) => {
  rateLimit(req, 'upi', 10, 60 * 60 * 1000);
  const p = requireOwner(req, id);
  if (p.status === 'paid') { sendJson(res, 200, { project: ownerView(req, p) }); return; }
  const body = await readJson(req);
  const utr = String(body.utr || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{10,35}$/.test(utr)) {
    throw new HttpError(400, 'Please enter a valid UPI transaction / reference ID (usually a 12-digit number).');
  }
  const payerName = typeof body.payerName === 'string' ? body.payerName.trim().slice(0, 60) : '';
  const latest = store.latestPaymentForProject(p.id);
  if (latest && latest.status === 'pending') throw new HttpError(409, 'Your payment is already being verified. Please wait a little.');
  if (store.getPaymentByUtr(utr)) throw new HttpError(409, 'This transaction ID has already been submitted.');
  try {
    store.transaction(() => {
      store.createPayment({ projectId: p.id, method: 'upi_manual', utr, payerName, amountPaise: config.PRICE_PAISE, status: 'pending' });
      store.setProjectStatus(p.id, 'pending');
    });
  } catch (err) {
    if (/UNIQUE/i.test(err.message)) throw new HttpError(409, 'This transaction ID has already been submitted.');
    throw err;
  }
  notifyOwner(`💖 CuteLink: new ₹${config.PRICE_INR} UPI payment to verify\nFor: ${p.name} (from ${p.sender})\nUTR: ${utr}${payerName ? `\nPayer: ${payerName}` : ''}\nOpen ${baseUrl(req)}/admin`);
  sendJson(res, 200, { project: ownerView(req, store.getProject(p.id)) });
});

// Razorpay: create an order on the server (amount is fixed server-side).
route('POST', '/api/projects/:id/razorpay/order', async (req, res, { id }) => {
  rateLimit(req, 'rzp', 20, 60 * 60 * 1000);
  const p = requireOwner(req, id);
  if (p.status === 'paid') throw new HttpError(409, 'Already unlocked.');
  const order = await razorpay.createOrder({ projectId: p.id, amountPaise: config.PRICE_PAISE });
  store.createPayment({ projectId: p.id, method: 'razorpay', amountPaise: config.PRICE_PAISE, status: 'created', orderId: order.id });
  sendJson(res, 200, {
    keyId: config.RAZORPAY_KEY_ID, orderId: order.id, amount: order.amount, currency: order.currency,
    name: 'CuteLink', description: `Birthday surprise for ${p.name}`,
  });
});

// Razorpay: Checkout success callback — verify the signature on the server.
route('POST', '/api/projects/:id/razorpay/verify', async (req, res, { id }) => {
  const p = requireOwner(req, id);
  const body = await readJson(req);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body;
  const payment = orderId && store.getPaymentByOrder(orderId);
  if (!payment || payment.project_id !== p.id) throw new HttpError(400, 'Unknown order.');
  if (!razorpay.verifyCheckoutSignature(orderId, paymentId, signature)) throw new HttpError(400, 'Payment signature could not be verified.');
  const live = await razorpay.fetchPayment(paymentId).catch(() => null);
  if (live && (live.amount !== config.PRICE_PAISE || live.currency !== 'INR' || live.order_id !== orderId)) {
    throw new HttpError(400, 'Payment details did not match.');
  }
  if (live && live.status !== 'captured') {
    // Authorized but not captured yet — the webhook will finish the unlock.
    sendJson(res, 202, { project: ownerView(req, p), processing: true });
    return;
  }
  approveGatewayPayment(payment, paymentId);
  sendJson(res, 200, { project: ownerView(req, store.getProject(p.id)) });
});

// Razorpay webhook — the source of truth for automatic verification.
route('POST', '/api/webhooks/razorpay', async (req, res) => {
  const raw = await readBody(req, 1024 * 1024);
  if (!razorpay.verifyWebhookSignature(raw, req.headers['x-razorpay-signature'])) {
    throw new HttpError(400, 'Invalid signature');
  }
  const eventId = req.headers['x-razorpay-event-id'];
  if (eventId && !store.recordWebhookEvent(String(eventId))) { sendJson(res, 200, { ok: true, duplicate: true }); return; }
  const evt = JSON.parse(raw.toString('utf8'));
  if (evt.event === 'payment.captured' || evt.event === 'order.paid') {
    const pay = evt.payload && evt.payload.payment && evt.payload.payment.entity;
    if (pay && pay.order_id && pay.status === 'captured' && pay.amount === config.PRICE_PAISE && pay.currency === 'INR') {
      const payment = store.getPaymentByOrder(pay.order_id);
      if (payment) {
        approveGatewayPayment(payment, pay.id);
        console.log(`[razorpay] unlocked project ${payment.project_id} via webhook (${pay.id})`);
      }
    }
  }
  sendJson(res, 200, { ok: true });
});

// Public birthday data — only for unlocked (paid) projects, or for the admin reviewing one.
route('GET', '/api/public/:slug', async (req, res, { slug }) => {
  const p = store.getProjectBySlug(slug);
  if (!p) throw new HttpError(404, 'This birthday surprise does not exist.');
  if (p.status !== 'paid' && !isAdmin(req)) throw new HttpError(402, 'This birthday surprise is not unlocked yet.');
  sendJson(res, 200, { data: publicData(p), adminPreview: p.status !== 'paid' });
});

route('GET', '/api/public/:slug/download', async (req, res, { slug }) => {
  rateLimit(req, 'download', 30, 60 * 60 * 1000);
  const p = store.getProjectBySlug(slug);
  if (!p || p.status !== 'paid') throw new HttpError(404, 'Not available.');
  const html = buildStandaloneHtml(p, baseUrl(req));
  const fileName = `Happy-Birthday-${p.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'CuteLink'}.html`;
  sendText(res, 200, html, 'text/html; charset=utf-8', {
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'Cache-Control': 'no-store',
  });
});

// ---- Admin
route('POST', '/api/admin/login', async (req, res) => {
  rateLimit(req, 'admin-login', 8, 15 * 60 * 1000);
  if (!config.ADMIN_PASSWORD) throw new HttpError(503, 'Admin is disabled. Set ADMIN_PASSWORD in your .env file.');
  const body = await readJson(req);
  if (!sec.checkAdminPassword(body.password)) throw new HttpError(401, 'Wrong password.');
  const secure = baseUrl(req).startsWith('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${sec.ADMIN_COOKIE}=${sec.createAdminSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sec.SESSION_MS / 1000}${secure}`);
  sendJson(res, 200, { ok: true });
});

route('POST', '/api/admin/logout', async (req, res) => {
  res.setHeader('Set-Cookie', `${sec.ADMIN_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  sendJson(res, 200, { ok: true });
});

route('GET', '/api/admin/me', async (req, res) => {
  sendJson(res, 200, { loggedIn: isAdmin(req), enabled: Boolean(config.ADMIN_PASSWORD) });
});

route('GET', '/api/admin/payments', async (req, res, _params, url) => {
  requireAdmin(req);
  const status = url.searchParams.get('status') || 'pending';
  const allowed = ['pending', 'approved', 'rejected', 'created', 'all'];
  if (!allowed.includes(status)) throw new HttpError(400, 'Bad status filter');
  const s = store.stats();
  sendJson(res, 200, {
    stats: { ...s, revenue: s.revenue_paise / 100 },
    payments: store.listPayments(status, url.searchParams.get('method') || 'all').map((r) => ({
      id: r.id, projectId: r.project_id, method: r.method, utr: r.utr, payerName: r.payer_name,
      amount: r.amount_paise / 100, status: r.status, note: r.admin_note, createdAt: r.created_at,
      reviewedAt: r.reviewed_at, gatewayPaymentId: r.gateway_payment_id,
      project: { name: r.name, sender: r.sender, relationship: r.relationship, slug: r.slug, template: r.template, status: r.project_status },
    })),
  });
});

route('POST', '/api/admin/payments/:id/approve', async (req, res, { id }) => {
  requireAdmin(req);
  const pay = store.getPayment(Number(id));
  if (!pay) throw new HttpError(404, 'Payment not found.');
  if (pay.status === 'approved') { sendJson(res, 200, { ok: true }); return; }
  if (pay.status !== 'pending') throw new HttpError(409, `Payment is ${pay.status}.`);
  store.transaction(() => {
    store.reviewPayment(pay.id, 'approved', null);
    store.markProjectPaid(pay.project_id);
  });
  sendJson(res, 200, { ok: true });
});

route('POST', '/api/admin/payments/:id/reject', async (req, res, { id }) => {
  requireAdmin(req);
  const body = await readJson(req);
  const pay = store.getPayment(Number(id));
  if (!pay) throw new HttpError(404, 'Payment not found.');
  if (pay.status !== 'pending') throw new HttpError(409, `Payment is ${pay.status}.`);
  const note = (typeof body.note === 'string' && body.note.trim().slice(0, 200))
    || 'We could not find this payment. Please check the transaction ID and try again.';
  store.transaction(() => {
    store.reviewPayment(pay.id, 'rejected', note);
    const p = store.getProject(pay.project_id);
    if (p && p.status !== 'paid') store.setProjectStatus(p.id, 'draft');
  });
  sendJson(res, 200, { ok: true });
});

// ---------------------------------------------------------------- server
const PAGES = {
  '/': 'index.html',
  '/create': 'index.html',
  '/admin': 'admin.html',
};

async function handle(req, res) {
  securityHeaders(res);
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(pathname);
      if (!m) continue;
      const params = {};
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      await r.handler(req, res, params, url);
      return;
    }
    throw new HttpError(404, 'Not found');
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');

  if (PAGES[pathname]) {
    serveFile(req, res, path.join(config.PUBLIC_DIR, PAGES[pathname]), { cache: 'no-cache' });
    return;
  }
  if (/^\/b\/[a-z0-9-]{3,60}\/?$/.test(pathname)) {
    serveFile(req, res, path.join(config.PUBLIC_DIR, 'birthday.html'), { cache: 'no-cache' });
    return;
  }
  if (pathname.startsWith('/uploads/')) {
    const name = pathname.slice('/uploads/'.length);
    if (!images.isStoredName(name)) { sendText(res, 404, 'Not found'); return; }
    serveFile(req, res, path.join(config.UPLOAD_DIR, name), { cache: 'public, max-age=31536000, immutable' });
    return;
  }
  serveStatic(req, res, config.PUBLIC_DIR, pathname, { cache: config.NODE_ENV === 'production' ? 'public, max-age=86400' : 'no-cache' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error('[error]', req.method, req.url, err);
    if (res.headersSent) { res.end(); return; }
    sendJson(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : err.message });
  });
});
server.requestTimeout = 120_000;

if (require.main === module) {
  server.listen(config.PORT, config.HOST, () => {
    console.log(`\n  💖 CuteLink running at http://localhost:${config.PORT}`);
    console.log(`  Admin panel: http://localhost:${config.PORT}/admin ${config.ADMIN_PASSWORD ? '' : '(disabled — set ADMIN_PASSWORD)'}`);
    console.log(`  Razorpay: ${config.RAZORPAY_ENABLED ? 'enabled' : 'off (manual UPI verification only)'}\n`);
  });
}

module.exports = server;
