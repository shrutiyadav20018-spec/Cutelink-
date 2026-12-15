'use strict';
// Loads .env (no dependency needed) and exposes typed configuration.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let val = m[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else {
      val = val.replace(/\s+#.*$/, '');
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
loadEnvFile(path.join(ROOT, '.env'));

const env = process.env;
const DATA_DIR = path.resolve(ROOT, env.DATA_DIR || 'data');

let sessionSecret = env.SESSION_SECRET;
if (!sessionSecret) {
  // Persist a generated secret so admin sessions survive restarts.
  const secretFile = path.join(DATA_DIR, '.session_secret');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(secretFile)) sessionSecret = fs.readFileSync(secretFile, 'utf8').trim();
  else {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, sessionSecret, { mode: 0o600 });
  }
}

const config = {
  ROOT,
  PUBLIC_DIR: path.join(ROOT, 'public'),
  DATA_DIR,
  UPLOAD_DIR: path.join(DATA_DIR, 'uploads'),
  DB_FILE: path.join(DATA_DIR, 'cutelink.db'),
  PORT: Number(env.PORT || 3000),
  HOST: env.HOST || '0.0.0.0',
  NODE_ENV: env.NODE_ENV || 'development',
  PUBLIC_BASE_URL: (env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
  TRUST_PROXY: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',

  PRICE_INR: Number(env.PRICE_INR || 49),

  // Manual UPI (QR) payments
  UPI_ID: env.UPI_ID || '',
  UPI_PAYEE_NAME: env.UPI_PAYEE_NAME || 'CuteLink',

  // Admin
  ADMIN_PASSWORD: env.ADMIN_PASSWORD || '',
  SESSION_SECRET: sessionSecret,

  // Razorpay (optional, automatic verification)
  RAZORPAY_KEY_ID: env.RAZORPAY_KEY_ID || '',
  RAZORPAY_KEY_SECRET: env.RAZORPAY_KEY_SECRET || '',
  RAZORPAY_WEBHOOK_SECRET: env.RAZORPAY_WEBHOOK_SECRET || '',

  // Optional instant alert to the owner when a UPI payment is submitted
  TELEGRAM_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN || '',
  TELEGRAM_CHAT_ID: env.TELEGRAM_CHAT_ID || '',

  MAX_PHOTOS: 8,
  MAX_PHOTO_BYTES: 4 * 1024 * 1024,
};

config.RAZORPAY_ENABLED = Boolean(config.RAZORPAY_KEY_ID && config.RAZORPAY_KEY_SECRET);
config.PRICE_PAISE = Math.round(config.PRICE_INR * 100);

fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });

module.exports = config;
