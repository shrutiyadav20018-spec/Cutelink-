/* CuteLink — customer builder app (details → design → preview → payment → share) */
(function () {
  'use strict';

  var T = window.CuteTemplates;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var DRAFT_KEY = 'cutelink_draft_v1';
  var PROJECT_KEY = 'cutelink_project_v1';
  var MAX_PHOTOS = 8;

  var config = { price: 49, upiId: null, razorpay: null, maxPhotos: MAX_PHOTOS };
  var state = {
    name: '', relationship: '', message: '', sender: '', template: 'pink',
    photos: [],          // [{ id, url, stored? }]
    project: null,       // { id, token, status, slug, shareUrl, payment }
    savedSig: null,
  };
  var pollTimer = null;
  var previewApi = null;

  // ------------------------------------------------------------ message ideas
  var IDEAS = {
    romantic: [
      'Happy birthday, {name}! 💖\nFrom the first “hi” to every little moment since, you have made my world softer, brighter and so much happier. Thank you for being you. I can’t wait to make a hundred more memories with you.\nI love you, today and always.',
      'To my favourite person, happy birthday! 🎂\nYou are my calm, my chaos and my home. I hope this year gives you every dream you’ve been holding on to — and I promise to be right there, cheering the loudest.',
    ],
    family: [
      'Happy birthday, {name}! 🎉\nThank you for the love, the laughter, the endless support and all the little things you do without anyone asking. Our family is so lucky to have you. May this year bring you good health, peace and lots of happiness.',
      'Wishing the happiest birthday to someone who means the world to me. ❤️\nEvery memory with you is a treasure. Stay the same wonderful, kind and strong person you are. Love you always!',
    ],
    friend: [
      'Happy birthday, {name}! 🥳\nThank you for the crazy plans, the endless talks and for always being there. Life is so much more fun with you in it. Here’s to more adventures together — party’s on you!',
      'To my partner in crime — happy birthday! 🎈\nYou make the good days better and the bad days easier. May your year be full of laughter, success and cake. Lots and lots of cake.',
    ],
    other: [
      'Happy birthday, {name}! ✨\nMay your day be filled with love, laughter and every little thing that makes you smile. You truly deserve the very best. Have the most beautiful year ahead!',
    ],
  };
  var IDEA_GROUP = {
    boyfriend: 'romantic', girlfriend: 'romantic', husband: 'romantic', wife: 'romantic', crush: 'romantic',
    sister: 'family', brother: 'family', mother: 'family', father: 'family', son: 'family', daughter: 'family',
    friend: 'friend', best_friend: 'friend', colleague: 'friend',
  };
  var ideaIndex = 0;

  // ------------------------------------------------------------ utils
  function toast(msg, kind) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'toast'; }, 3200);
  }
  function loading(on, text) {
    $('#loading').hidden = !on;
    if (text) $('#loadingText').textContent = text;
  }
  function uid() { return Math.random().toString(36).slice(2, 10); }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.project && state.project.token) headers['X-Edit-Token'] = state.project.token;
    return fetch(path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
        j.__status = r.status;
        return j;
      });
    }, function () { throw new Error('No internet connection. Please check and try again.'); });
  }

  function copyText(text, btn) {
    var done = function () {
      toast('Copied! 💖', 'ok');
      if (btn) { var o = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(function () { btn.textContent = o; }, 1600); }
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Please copy the link manually'); }
      document.body.removeChild(ta);
    }
  }

  // ------------------------------------------------------------ persistence (convenience only — the server DB is the source of truth)
  function saveDraft() {
    var d = { name: state.name, relationship: state.relationship, message: state.message, sender: state.sender, template: state.template, photos: state.photos };
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); }
    catch (e) {
      try { d.photos = state.photos.filter(function (p) { return p.stored; }); localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch (e2) { /* ignore */ }
    }
  }
  function loadDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d) return;
      ['name', 'relationship', 'message', 'sender', 'template'].forEach(function (k) { if (typeof d[k] === 'string') state[k] = d[k]; });
      if (Array.isArray(d.photos)) state.photos = d.photos.filter(function (p) { return p && p.url; }).slice(0, MAX_PHOTOS);
    } catch (e) { /* ignore */ }
  }
  function saveProjectRef() {
    try {
      if (state.project) localStorage.setItem(PROJECT_KEY, JSON.stringify({ id: state.project.id, token: state.project.token, name: state.name }));
      else localStorage.removeItem(PROJECT_KEY);
    } catch (e) { /* ignore */ }
  }
  function loadProjectRef() {
    try { return JSON.parse(localStorage.getItem(PROJECT_KEY) || 'null'); } catch (e) { return null; }
  }
  function signature() {
    return JSON.stringify([state.name, state.relationship, state.message, state.sender, state.template,
      state.photos.map(function (p) { return p.stored || p.id; })]);
  }

  // ------------------------------------------------------------ project state from server
  function applyProject(p, token) {
    state.project = {
      id: p.id, token: token || (state.project && state.project.token), status: p.status, slug: p.slug,
      shareUrl: p.shareUrl, payment: p.payment,
    };
    var d = p.data;
    state.name = d.name; state.relationship = d.relationship; state.message = d.message; state.sender = d.sender; state.template = d.template;
    state.photos = d.photos.map(function (ph) { return { id: ph.stored, url: ph.url, stored: ph.stored }; });
    state.savedSig = signature();
    saveDraft(); saveProjectRef(); fillForm();
  }

  function saveProject() {
    if (state.project && state.savedSig === signature()) return Promise.resolve();
    var payload = {
      name: state.name, relationship: state.relationship, message: state.message, sender: state.sender, template: state.template,
      photos: state.photos.map(function (p) { return p.stored ? 'stored:' + p.stored : p.url; }),
    };
    loading(true, 'Saving your surprise…');
    var req = state.project
      ? api('/api/projects/' + state.project.id, { method: 'PUT', body: payload }).catch(function (e) {
        if (e.status === 409) return api('/api/projects/' + state.project.id);
        if (e.status === 403 || e.status === 404) { state.project = null; return api('/api/projects', { method: 'POST', body: payload }); }
        throw e;
      })
      : api('/api/projects', { method: 'POST', body: payload });
    return req.then(function (res) {
      applyProject(res.project, res.token);
      loading(false);
    }, function (e) { loading(false); throw e; });
  }

  function refreshProject() {
    if (!state.project) return Promise.reject(new Error('No project'));
    return api('/api/projects/' + state.project.id).then(function (res) { applyProject(res.project); return res.project; });
  }

  // ------------------------------------------------------------ step 1: details form
  function buildChips() {
    var box = $('#relChips');
    T.relationshipOrder.forEach(function (key) {
      var r = T.relationships[key];
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.dataset.value = key;
      b.setAttribute('role', 'radio');
      b.textContent = r.emoji + ' ' + r.label;
      b.addEventListener('click', function () {
        state.relationship = key; saveDraft(); updateChips(); clearErr('relationship');
      });
      box.appendChild(b);
    });
  }
  function updateChips() {
    $$('#relChips .chip').forEach(function (c) {
      var on = c.dataset.value === state.relationship;
      c.classList.toggle('on', on); c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  function fillForm() {
    $('#fName').value = state.name; $('#fMessage').value = state.message; $('#fSender').value = state.sender;
    $('#msgCount').textContent = state.message.length;
    updateChips(); renderPhotos();
  }
  function setErr(field, msg) { var e = $('[data-err="' + field + '"]'); if (e) { e.textContent = msg; e.classList.add('show'); } }
  function clearErr(field) { var e = $('[data-err="' + field + '"]'); if (e) { e.textContent = ''; e.classList.remove('show'); } }

  function validateDetails(show) {
    var errs = {};
    if (!state.name.trim()) errs.name = 'Please enter the birthday person’s name.';
    if (!state.photos.length) errs.photos = 'Please add at least one photo.';
    if (!state.relationship) errs.relationship = 'Please choose your relationship.';
    if (!state.message.trim()) errs.message = 'Please write a birthday message.';
    if (!state.sender.trim()) errs.sender = 'Please enter your name.';
    if (show) {
      ['name', 'photos', 'relationship', 'message', 'sender'].forEach(function (f) { if (errs[f]) setErr(f, errs[f]); else clearErr(f); });
      var first = Object.keys(errs)[0];
      if (first) {
        var target = { name: '#fName', photos: '#photoGrid', relationship: '#relChips', message: '#fMessage', sender: '#fSender' }[first];
        var el = $(target); el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (el.focus && el.tagName !== 'DIV') el.focus({ preventScroll: true });
      }
    }
    return !Object.keys(errs).length;
  }

  function processImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name)) { reject(new Error('“' + file.name + '” is not an image.')); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1400;
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not open “' + file.name + '”. Try a JPG or PNG photo.')); };
      img.src = url;
    });
  }

  function addFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    var room = MAX_PHOTOS - state.photos.length;
    if (!room) { toast('You can add up to ' + MAX_PHOTOS + ' photos'); return; }
    if (list.length > room) toast('Only the first ' + room + ' photo(s) were added (max ' + MAX_PHOTOS + ')');
    list = list.slice(0, room);
    var add = $('#photoAdd'); add.classList.add('busy');
    list.reduce(function (p, f) {
      return p.then(function () {
        return processImage(f).then(function (dataUrl) {
          state.photos.push({ id: uid(), url: dataUrl }); renderPhotos();
        }, function (e) { toast(e.message, 'err'); });
      });
    }, Promise.resolve()).then(function () {
      add.classList.remove('busy'); saveDraft(); if (state.photos.length) clearErr('photos');
      $('#fPhotos').value = '';
    });
  }

  function renderPhotos() {
    var grid = $('#photoGrid'); var add = $('#photoAdd');
    $$('.photo-item', grid).forEach(function (n) { n.remove(); });
    state.photos.forEach(function (p, i) {
      var d = document.createElement('div'); d.className = 'photo-item' + (i === 0 ? ' main' : '');
      var img = document.createElement('img'); img.src = p.url; img.alt = 'Photo ' + (i + 1); d.appendChild(img);
      if (i === 0) { var b = document.createElement('span'); b.className = 'main-badge'; b.textContent = 'Main'; d.appendChild(b); }
      else {
        var star = document.createElement('button'); star.type = 'button'; star.className = 'ph-star'; star.title = 'Make main photo'; star.textContent = '⭐';
        star.setAttribute('aria-label', 'Make this the main photo');
        star.addEventListener('click', function () { state.photos.unshift(state.photos.splice(i, 1)[0]); renderPhotos(); saveDraft(); });
        d.appendChild(star);
      }
      var x = document.createElement('button'); x.type = 'button'; x.className = 'ph-del'; x.textContent = '×';
      x.setAttribute('aria-label', 'Remove photo');
      x.addEventListener('click', function () { state.photos.splice(i, 1); renderPhotos(); saveDraft(); });
      d.appendChild(x);
      grid.insertBefore(d, add);
    });
    add.hidden = state.photos.length >= MAX_PHOTOS;
    renderTemplateGrid();
  }

  function bindForm() {
    $('#fName').addEventListener('input', function (e) { state.name = e.target.value; saveDraft(); clearErr('name'); });
    $('#fSender').addEventListener('input', function (e) { state.sender = e.target.value; saveDraft(); clearErr('sender'); });
    $('#fMessage').addEventListener('input', function (e) { state.message = e.target.value; $('#msgCount').textContent = state.message.length; saveDraft(); clearErr('message'); });
    $('#fPhotos').addEventListener('change', function (e) { addFiles(e.target.files); });
    var grid = $('#photoGrid');
    grid.addEventListener('dragover', function (e) { e.preventDefault(); grid.classList.add('drag'); });
    grid.addEventListener('dragleave', function () { grid.classList.remove('drag'); });
    grid.addEventListener('drop', function (e) { e.preventDefault(); grid.classList.remove('drag'); addFiles(e.dataTransfer.files); });
    $('#ideaBtn').addEventListener('click', function () {
      var list = IDEAS[IDEA_GROUP[state.relationship] || 'other'];
      var txt = list[ideaIndex++ % list.length].replace('{name}', state.name.trim() || 'my dear');
      if (state.message.trim() && !confirmReplace()) return;
      state.message = txt; $('#fMessage').value = txt; $('#msgCount').textContent = txt.length; saveDraft(); clearErr('message');
    });
    function confirmReplace() {
      var btn = $('#ideaBtn');
      if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = '✨ Need ideas?'; return true; }
      btn.dataset.armed = '1'; btn.textContent = 'Tap again to replace your text';
      setTimeout(function () { delete btn.dataset.armed; btn.textContent = '✨ Need ideas?'; }, 3000);
      return false;
    }
    $('#detailsForm').addEventListener('submit', function (e) {
      e.preventDefault();
      state.name = $('#fName').value.trim(); state.sender = $('#fSender').value.trim(); state.message = $('#fMessage').value;
      if (validateDetails(true)) { saveDraft(); location.hash = 'design'; }
    });
  }

  // ------------------------------------------------------------ step 2: templates
  function thumb(tpl, name, photoUrl) {
    var t = document.createElement('div');
    t.className = 'tthumb tt-' + tpl.id;
    t.style.background = tpl.thumb.bg;
    t.style.color = tpl.thumb.ink;
    var deco = document.createElement('div'); deco.className = 'tt-deco';
    tpl.decor.slice(0, 4).forEach(function (d, i) { var s = document.createElement('span'); s.textContent = d; s.style.setProperty('--i', i); deco.appendChild(s); });
    t.appendChild(deco);
    var ph = document.createElement('div'); ph.className = 'tt-photo';
    if (photoUrl) { var im = document.createElement('img'); im.src = photoUrl; im.alt = ''; ph.appendChild(im); }
    else ph.textContent = '🥰';
    t.appendChild(ph);
    var k = document.createElement('p'); k.className = 'tt-kicker'; k.textContent = 'HAPPY BIRTHDAY'; t.appendChild(k);
    var n = document.createElement('p'); n.className = 'tt-name'; n.textContent = name; n.style.fontFamily = tpl.thumb.font; n.style.color = tpl.thumb.accent;
    t.appendChild(n);
    var c = document.createElement('div'); c.className = 'tt-cake'; c.textContent = '🎂'; t.appendChild(c);
    return t;
  }

  function renderTemplateGrid() {
    var grid = $('#templateGrid'); if (!grid) return;
    grid.innerHTML = '';
    T.list.forEach(function (tpl) {
      var card = document.createElement('div');
      card.className = 'tcard' + (state.template === tpl.id ? ' on' : '');
      card.setAttribute('role', 'radio'); card.setAttribute('tabindex', '0');
      card.setAttribute('aria-checked', state.template === tpl.id ? 'true' : 'false');
      card.appendChild(thumb(tpl, state.name.trim() || 'Your Love', state.photos[0] && state.photos[0].url));
      var info = document.createElement('div'); info.className = 'tinfo';
      var h = document.createElement('h3'); h.textContent = tpl.emoji + ' ' + tpl.name; info.appendChild(h);
      var p = document.createElement('p'); p.textContent = tpl.desc; info.appendChild(p);
      var row = document.createElement('div'); row.className = 'trow';
      var pv = document.createElement('button'); pv.type = 'button'; pv.className = 'btn btn-soft btn-sm'; pv.textContent = '👀 Preview';
      pv.addEventListener('click', function (e) { e.stopPropagation(); selectTemplate(tpl.id); location.hash = 'preview'; });
      var sel = document.createElement('button'); sel.type = 'button'; sel.className = 'btn btn-sm ' + (state.template === tpl.id ? 'btn-primary' : 'btn-outline');
      sel.textContent = state.template === tpl.id ? '✓ Selected' : 'Select';
      row.appendChild(pv); row.appendChild(sel); info.appendChild(row);
      card.appendChild(info);
      var check = document.createElement('span'); check.className = 'tcheck'; check.textContent = '✓'; card.appendChild(check);
      card.addEventListener('click', function () { selectTemplate(tpl.id); });
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectTemplate(tpl.id); } });
      grid.appendChild(card);
    });
  }
  function selectTemplate(id) { state.template = id; saveDraft(); renderTemplateGrid(); }

  function renderShowcase() {
    var g = $('#showGrid');
    var names = ['Ananya', 'Rohan', 'Pihu', 'Kabir', 'Meera', 'Aarav'];
    T.list.forEach(function (tpl, i) {
      var a = document.createElement('a'); a.href = '#create'; a.className = 'show-item';
      a.addEventListener('click', function () { state.template = tpl.id; saveDraft(); });
      a.appendChild(thumb(tpl, names[i], null));
      var l = document.createElement('span'); l.textContent = tpl.emoji + ' ' + tpl.name; a.appendChild(l);
      g.appendChild(a);
    });
  }

  // ------------------------------------------------------------ step 3: preview
  function renderPreview() {
    var sel = $('#pvTemplate');
    if (!sel.options.length) {
      T.list.forEach(function (t) { var o = document.createElement('option'); o.value = t.id; o.textContent = t.emoji + ' ' + t.name; sel.appendChild(o); });
      sel.addEventListener('change', function () { selectTemplate(sel.value); renderPreview(); });
    }
    sel.value = state.template;
    var scroller = $('#pvScroll');
    scroller.scrollTop = 0;
    previewApi = CuteBirthday.render($('#pvRoot'), {
      name: state.name.trim(), relationship: state.relationship, message: state.message.trim(), sender: state.sender.trim(),
      template: state.template, photos: state.photos.map(function (p) { return p.url; }),
    }, { preview: true, scrollTop: function () { scroller.scrollTop = 0; } });
  }
  function closePreview() {
    if (previewApi) { previewApi.destroy(); previewApi = null; }
  }

  // ------------------------------------------------------------ step 4: payment
  function isMobile() { return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent); }

  function setupPay() {
    $('#payName').textContent = state.name;
    var rej = $('#payReject');
    var pay = state.project && state.project.payment;
    if (pay && pay.status === 'rejected') {
      rej.hidden = false;
      rej.textContent = '⚠️ ' + (pay.note || 'We could not verify your last payment.') + ' (UTR: ' + pay.utr + ')';
    } else rej.hidden = true;

    $('#rzpBox').hidden = !config.razorpay;
    var upiBtn = $('#upiAppBtn'); var copyBtn = $('#copyUpiBtn');
    if (config.upiId) {
      var link = 'upi://pay?pa=' + encodeURIComponent(config.upiId) + '&pn=' + encodeURIComponent(config.upiPayeeName || 'CuteLink') +
        '&am=' + config.price + '&cu=INR&tn=' + encodeURIComponent('CuteLink ' + (state.project ? state.project.id : ''));
      upiBtn.href = link; upiBtn.hidden = !isMobile();
      copyBtn.hidden = false;
    }
  }

  function bindPay() {
    $('#utrForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var utr = $('#fUtr').value.replace(/[\s-]/g, '');
      if (!/^[A-Za-z0-9]{10,35}$/.test(utr)) { setErr('utr', 'Please enter the transaction / reference ID from your UPI app (usually 12 digits).'); $('#fUtr').focus(); return; }
      clearErr('utr');
      loading(true, 'Submitting your payment…');
      api('/api/projects/' + state.project.id + '/upi', { method: 'POST', body: { utr: utr, payerName: $('#fPayer').value.trim() } })
        .then(function (res) { loading(false); applyProject(res.project); $('#fUtr').value = ''; location.hash = 'status'; })
        .catch(function (err) { loading(false); setErr('utr', err.message); });
    });
    $('#copyUpiBtn').addEventListener('click', function (e) { copyText(config.upiId, e.currentTarget); });
    $('#rzpBtn').addEventListener('click', startRazorpay);
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (document.querySelector('script[src="' + src + '"]')) { res(); return; }
      var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load the payment window. Please use the UPI QR.')); };
      document.head.appendChild(s);
    });
  }

  function startRazorpay() {
    loading(true, 'Opening secure payment…');
    loadScript('https://checkout.razorpay.com/v1/checkout.js')
      .then(function () { return api('/api/projects/' + state.project.id + '/razorpay/order', { method: 'POST' }); })
      .then(function (o) {
        loading(false);
        var rzp = new window.Razorpay({
          key: o.keyId, amount: o.amount, currency: o.currency, order_id: o.orderId,
          name: 'CuteLink', description: o.description,
          prefill: { name: state.sender },
          theme: { color: '#FF568B' },
          handler: function (resp) {
            loading(true, 'Confirming your payment…');
            api('/api/projects/' + state.project.id + '/razorpay/verify', { method: 'POST', body: resp })
              .then(function (res) {
                loading(false); applyProject(res.project);
                location.hash = res.project.status === 'paid' ? 'share' : 'status';
              })
              .catch(function (err) { loading(false); toast(err.message, 'err'); location.hash = 'status'; });
          },
        });
        rzp.on('payment.failed', function (r) { toast((r.error && r.error.description) || 'Payment failed. Please try again.', 'err'); });
        rzp.open();
      })
      .catch(function (err) { loading(false); toast(err.message, 'err'); });
  }

  // ------------------------------------------------------------ status + share
  function resumeLink() {
    return location.origin + '/?p=' + encodeURIComponent(state.project.id) + '#k=' + encodeURIComponent(state.project.token);
  }

  function setupStatus() {
    $('#stName').textContent = state.name;
    var pay = state.project.payment;
    var chip = $('.utr-chip');
    chip.hidden = !(pay && pay.utr);
    if (pay && pay.utr) $('#stUtr').textContent = pay.utr;
    $('#resumeLink').value = resumeLink();
    startPolling();
  }
  function startPolling() {
    stopPolling();
    pollTimer = setInterval(function () {
      refreshProject().then(function (p) {
        if (p.status === 'paid') { stopPolling(); location.hash = 'share'; }
        else if (p.payment && p.payment.status === 'rejected') { stopPolling(); location.hash = 'pay'; toast('We couldn’t verify that payment. Please check the details.', 'err'); }
      }).catch(function () { /* keep trying */ });
    }, 8000);
  }
  function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function setupShare() {
    var url = state.project.shareUrl;
    $('#shName').textContent = state.name;
    $('#shareLink').value = url;
    var text = '🎁 Happy Birthday ' + state.name + '! I made a special birthday surprise just for you 💖 Open it here: ' + url;
    $('#waBtn').href = 'https://wa.me/?text=' + encodeURIComponent(text);
    $('#openBtn').href = url;
    $('#dlBtn').href = '/api/public/' + encodeURIComponent(state.project.slug) + '/download';
    var ns = $('#nativeShare');
    ns.hidden = !navigator.share;
    ns.onclick = function () { navigator.share({ title: 'Happy Birthday ' + state.name, text: text, url: url }).catch(function () {}); };
    celebrate();
  }
  function celebrate() {
    var box = $('.share-box');
    for (var i = 0; i < 40; i++) {
      var s = document.createElement('i'); s.className = 'cf';
      s.style.left = Math.random() * 100 + '%'; s.style.background = ['#FF568B', '#873BFF', '#ffd23f', '#4dc3ff', '#ff9ab9'][i % 5];
      s.style.animationDelay = (Math.random() * .6) + 's'; s.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
      box.appendChild(s);
      setTimeout(function (n) { return function () { n.remove(); }; }(s), 3200);
    }
  }

  function bindShare() {
    $('#copyShare').addEventListener('click', function (e) { copyText($('#shareLink').value, e.currentTarget); });
    $('#copyResume').addEventListener('click', function (e) { copyText($('#resumeLink').value, e.currentTarget); });
    $('#newSurprise').addEventListener('click', function () {
      state = { name: '', relationship: '', message: '', sender: '', template: 'pink', photos: [], project: null, savedSig: null };
      try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem(PROJECT_KEY); } catch (e) { /* ignore */ }
      fillForm(); location.hash = 'create';
    });
  }

  // ------------------------------------------------------------ router
  var STEP_OF = { create: 1, design: 2, preview: 3, pay: 4, status: 4, share: 5 };

  function show(view, step) {
    $('#view-home').hidden = view !== 'home';
    $('#view-builder').hidden = view !== 'builder';
    $$('.step').forEach(function (s) { s.hidden = s.id !== 'step-' + step; });
    var n = STEP_OF[step] || 0;
    $$('.stepper li').forEach(function (li) {
      var k = Number(li.dataset.step);
      li.classList.toggle('done', k < n); li.classList.toggle('now', k === n);
    });
  }

  function route() {
    var h = location.hash.replace(/^#/, '');
    if (h === 'how') { h = ''; }
    stopPolling();
    var inPreview = h === 'preview';
    if (!inPreview) { closePreview(); $('#preview').hidden = true; document.documentElement.classList.remove('no-scroll'); }

    if (!h || h === 'home') { show('home'); renderResumeBanner(); return; }

    if (h === 'create') { show('builder', 'create'); window.scrollTo(0, 0); return; }

    if (!validateDetails(false)) { location.replace('#create'); setTimeout(function () { validateDetails(true); }, 50); return; }

    if (h === 'design') { show('builder', 'design'); renderTemplateGrid(); window.scrollTo(0, 0); return; }

    if (inPreview) {
      show('builder', 'design');
      $$('.stepper li').forEach(function (li) { li.classList.toggle('now', li.dataset.step === '3'); li.classList.toggle('done', Number(li.dataset.step) < 3); });
      $('#preview').hidden = false; document.documentElement.classList.add('no-scroll');
      renderPreview();
      return;
    }

    if (h === 'pay' || h === 'status' || h === 'share') {
      // make sure the latest version is saved on the server before any payment step
      var ready = (h === 'pay') ? saveProject() : (state.project ? Promise.resolve() : Promise.reject(new Error('Please preview your surprise first.')));
      ready.then(function () {
        var st = state.project.status;
        if (st === 'paid' && h !== 'share') { location.replace('#share'); return; }
        if (st === 'pending' && h !== 'status') { location.replace('#status'); return; }
        if (st === 'draft' && h !== 'pay') { location.replace('#pay'); return; }
        show('builder', h); window.scrollTo(0, 0);
        if (h === 'pay') setupPay();
        if (h === 'status') setupStatus();
        if (h === 'share') setupShare();
      }).catch(function (err) {
        toast(err.message, 'err');
        location.replace(state.project ? '#design' : '#preview');
      });
      return;
    }
    location.replace('#');
  }

  function renderResumeBanner() {
    var box = $('#resumeBanner');
    var ref = loadProjectRef();
    if (!ref || !ref.id) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '';
    var a = document.createElement('a'); a.href = '#pay';
    a.textContent = '💌 Continue your surprise for ' + (ref.name || 'your loved one') + ' →';
    box.appendChild(a);
  }

  // ------------------------------------------------------------ init
  function handleResumeParams() {
    var qs = new URLSearchParams(location.search);
    var id = qs.get('p');
    var m = location.hash.match(/^#k=([a-f0-9]+)$/);
    if (!id || !m) return Promise.resolve(false);
    state.project = { id: id, token: m[1] };
    history.replaceState(null, '', '/#');
    loading(true, 'Opening your surprise…');
    return api('/api/projects/' + encodeURIComponent(id)).then(function (res) {
      loading(false); applyProject(res.project, m[1]);
      location.hash = res.project.status === 'paid' ? 'share' : (res.project.status === 'pending' ? 'status' : 'pay');
      return true;
    }, function (err) {
      loading(false); state.project = null; toast(err.message, 'err'); return false;
    });
  }

  function restoreProjectRef() {
    var ref = loadProjectRef();
    if (ref && ref.id && ref.token) state.project = { id: ref.id, token: ref.token, status: 'draft' };
    if (!state.project) return Promise.resolve();
    return api('/api/projects/' + ref.id).then(function (res) {
      // keep any newer local edits to text; server photos are authoritative once saved
      var local = { name: state.name, message: state.message, sender: state.sender, relationship: state.relationship, template: state.template, photos: state.photos };
      applyProject(res.project, ref.token);
      if (res.project.status !== 'paid' && local.photos.length) {
        Object.assign(state, local); state.savedSig = null; fillForm();
      }
    }, function (err) {
      if (err.status === 403 || err.status === 404) { state.project = null; saveProjectRef(); }
    });
  }

  function init() {
    $('#year').textContent = new Date().getFullYear();
    buildChips(); bindForm(); bindPay(); bindShare(); renderShowcase();
    loadDraft(); fillForm();
    $$('[data-scroll]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (location.hash && location.hash !== '#') { location.hash = ''; }
        setTimeout(function () { var t = document.getElementById(a.dataset.scroll); if (t) t.scrollIntoView({ behavior: 'smooth' }); }, 60);
      });
    });
    window.addEventListener('hashchange', route);

    api('/api/config').then(function (c) { config = c; }).catch(function () { /* defaults */ }).then(function () {
      $$('.pp').forEach(function (n) { n.textContent = config.price; });
      $('#payPrice').textContent = config.price;
      return handleResumeParams();
    }).then(function (resumed) {
      if (resumed) return;
      return restoreProjectRef().then(route);
    });
  }

  init();
})();
