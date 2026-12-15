'use strict';
// Razorpay integration (optional). All secrets stay on the server.
// Docs: https://razorpay.com/docs/payments/server-integration/nodejs/
const crypto = require('node:crypto');
const config = require('./config');
const { HttpError } = require('./http');

function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function authHeader() {
  return 'Basic ' + Buffer.from(`${config.RAZORPAY_KEY_ID}:${config.RAZORPAY_KEY_SECRET}`).toString('base64');
}

async function createOrder({ projectId, amountPaise }) {
  if (!config.RAZORPAY_ENABLED) throw new HttpError(400, 'Online gateway is not enabled.');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authHeader() },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: `cl_${projectId}`,
      notes: { project_id: projectId },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    console.error('[razorpay] order creation failed', res.status, data && data.error);
    throw new HttpError(502, 'Could not start the online payment. Please try UPI QR instead.');
  }
  return data; // { id, amount, currency, ... }
}

// Signature returned to the browser by Checkout: HMAC_SHA256(order_id|payment_id, key_secret)
function verifyCheckoutSignature(orderId, paymentId, signature) {
  if (!config.RAZORPAY_KEY_SECRET) return false;
  const expected = crypto.createHmac('sha256', config.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature || '');
}

// Webhook signature: HMAC_SHA256(raw_body, webhook_secret) in X-Razorpay-Signature
function verifyWebhookSignature(rawBody, signature) {
  if (!config.RAZORPAY_WEBHOOK_SECRET) return false;
  const expected = crypto.createHmac('sha256', config.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature || '');
}

// Server-side double check of a payment's real state at Razorpay.
async function fetchPayment(paymentId) {
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: authHeader() },
  });
  if (!res.ok) return null;
  return res.json();
}

module.exports = { createOrder, verifyCheckoutSignature, verifyWebhookSignature, fetchPayment };
