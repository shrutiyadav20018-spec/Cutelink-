'use strict';
// Stores customer photos on disk. The browser resizes/compresses photos before upload
// and sends them as data URLs; we verify the real file signature before saving.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { HttpError } = require('./http');

const FILE_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

function detectType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function saveDataUrl(dataUrl) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl || '');
  if (!m) throw new HttpError(400, 'Each photo must be a JPG, PNG or WEBP image.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > config.MAX_PHOTO_BYTES) throw new HttpError(413, 'A photo is too large (max 4 MB each).');
  const ext = detectType(buf);
  if (!ext) throw new HttpError(400, 'One of the photos is not a valid image.');
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(config.UPLOAD_DIR, name), buf);
  return name;
}

function isStoredName(name) { return FILE_RE.test(name); }

function removeFiles(names) {
  for (const n of names) {
    if (!isStoredName(n)) continue;
    fs.rm(path.join(config.UPLOAD_DIR, n), { force: true }, () => {});
  }
}

function readAsDataUrl(name) {
  if (!isStoredName(name)) return null;
  const file = path.join(config.UPLOAD_DIR, name);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(name).slice(1);
  const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

module.exports = { saveDataUrl, isStoredName, removeFiles, readAsDataUrl };
