'use strict';
const crypto = require('node:crypto');
const config = require('./config');

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

function randomId(len = 10) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function newEditToken() { return crypto.randomBytes(24).toString('hex'); }
function checkEditToken(project, token) {
  if (!project || !token || typeof token !== 'string') return false;
  return safeEqual(sha256(token), project.edit_token_hash);
}

function makeSlug(name) {
  const base = String(name).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  return `${base || 'birthday'}-${randomId(6)}`;
}

// ---- Admin sessions: signed, expiring cookie value "expiry.signature" ----
const ADMIN_COOKIE = 'cl_admin';
const SESSION_MS = 12 * 60 * 60 * 1000;

function hmac(data, secret = config.SESSION_SECRET) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

function createAdminSession() {
  const exp = Date.now() + SESSION_MS;
  // Bind the session to the current password so changing the password logs everyone out.
  const payload = `${exp}`;
  return `${payload}.${hmac(payload + '|' + sha256(config.ADMIN_PASSWORD))}`;
}

function verifyAdminSession(value) {
  if (!value || !config.ADMIN_PASSWORD) return false;
  const [exp, sig] = String(value).split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, hmac(exp + '|' + sha256(config.ADMIN_PASSWORD)));
}

function checkAdminPassword(pw) {
  if (!config.ADMIN_PASSWORD || typeof pw !== 'string') return false;
  return safeEqual(sha256(pw), sha256(config.ADMIN_PASSWORD));
}

module.exports = {
  randomId, sha256, safeEqual, newEditToken, checkEditToken, makeSlug, hmac,
  ADMIN_COOKIE, SESSION_MS, createAdminSession, verifyAdminSession, checkAdminPassword,
};
