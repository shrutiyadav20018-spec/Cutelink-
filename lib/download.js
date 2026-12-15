'use strict';
// Builds a single self-contained HTML file of a paid birthday website (photos embedded).
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const images = require('./images');

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function read(rel) { return fs.readFileSync(path.join(config.PUBLIC_DIR, rel), 'utf8'); }

function buildStandaloneHtml(project, brandUrl) {
  const data = {
    name: project.name,
    relationship: project.relationship,
    message: project.message,
    sender: project.sender,
    template: project.template,
    photos: project.photos.map((p) => images.readAsDataUrl(p)).filter(Boolean),
    brandUrl: brandUrl ? `${brandUrl}/` : '#',
  };
  const css = read('css/birthday.css');
  const templatesJs = read('js/templates.js');
  const renderJs = read('js/render.js');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Happy Birthday ${escapeHtml(project.name)} 🎂</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&family=Fredoka:wght@500;600;700&family=Great+Vibes&family=Pacifico&family=Playfair+Display:ital,wght@0,600;0,700;1,600&family=Poppins:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body class="bd-body">
<div id="app"></div>
<script>window.__CUTELINK_DATA__ = ${safeJson(data)};</script>
<script>${templatesJs.replace(/<\/script/gi, '<\\/script')}</script>
<script>${renderJs.replace(/<\/script/gi, '<\\/script')}</script>
<script>CuteBirthday.render(document.getElementById('app'), window.__CUTELINK_DATA__, {});</script>
</body>
</html>`;
}

module.exports = { buildStandaloneHtml, escapeHtml };
