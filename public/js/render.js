/* CuteLink — birthday website renderer.
 * Used for: live preview in the builder, the public /b/<slug> page, and downloaded HTML files.
 * All customer text is inserted with textContent (never innerHTML) so it can't inject markup.
 */
(function (global) {
  'use strict';
  var T = global.CuteTemplates;
  var reduceMotion = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------ helpers
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function graphemes(str) {
    if (global.Intl && Intl.Segmenter) {
      var out = [];
      var it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(str);
      for (var s of it) out.push(s.segment);
      return out;
    }
    return Array.from(str);
  }

  // ------------------------------------------------------------------ music box (Web Audio, no files needed)
  // Melody: "Happy Birthday to You" (public domain). [midi note, beats, optional bass note]
  var MELODY = [
    [67, .75], [67, .25], [69, 1, 48], [67, 1], [72, 1], [71, 2, 43],
    [67, .75], [67, .25], [69, 1, 43], [67, 1], [74, 1], [72, 2, 48],
    [67, .75], [67, .25], [79, 1, 48], [76, 1], [72, 1, 41], [71, 1], [69, 2],
    [77, .75], [77, .25], [76, 1, 48], [72, 1], [74, 1, 43], [72, 3, 48], [0, 2],
  ];
  function MusicBox() { this.ctx = null; this.playing = false; this.timer = null; }
  MusicBox.prototype._init = function () {
    if (this.ctx) return true;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    var ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.16;
    var delay = ctx.createDelay(); delay.delayTime.value = 0.27;
    var fb = ctx.createGain(); fb.gain.value = 0.28;
    var wet = ctx.createGain(); wet.gain.value = 0.35;
    this.master.connect(ctx.destination);
    this.master.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(ctx.destination);
    return true;
  };
  MusicBox.prototype._tone = function (midi, t, len, vol, type) {
    var ctx = this.ctx;
    var f = 440 * Math.pow(2, (midi - 69) / 12);
    [[1, vol, type || 'sine'], [2, vol * 0.25, 'triangle'], [3, vol * 0.08, 'sine']].forEach(function (h) {
      var o = ctx.createOscillator(); var g = ctx.createGain();
      o.type = h[2]; o.frequency.value = f * h[0];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(h[1], t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + len + 0.05);
    }, this);
  };
  MusicBox.prototype.play = function () {
    if (!this._init()) return false;
    var self = this;
    this.ctx.resume();
    if (this.playing) return true;
    this.playing = true;
    this.beat = 0.5;
    this.idx = 0;
    this.next = this.ctx.currentTime + 0.1;
    this.timer = setInterval(function () {
      while (self.next < self.ctx.currentTime + 0.35) {
        var n = MELODY[self.idx];
        var dur = n[1] * self.beat;
        if (n[0]) self._tone(n[0], self.next, Math.min(1.8, dur * 1.9 + 0.3), 0.5);
        if (n[2]) self._tone(n[2], self.next, 1.6, 0.32, 'triangle');
        self.next += dur;
        self.idx = (self.idx + 1) % MELODY.length;
      }
    }, 60);
    return true;
  };
  MusicBox.prototype.pause = function () {
    this.playing = false;
    clearInterval(this.timer);
    if (this.ctx) this.ctx.suspend();
  };
  MusicBox.prototype.destroy = function () {
    this.pause();
    if (this.ctx) { try { this.ctx.close(); } catch (e) { /* ignore */ } }
  };

  // ------------------------------------------------------------------ confetti
  function Confetti(canvas, colors) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.colors = colors; this.p = []; this.raf = 0;
    this.resize = this.resize.bind(this); this.tick = this.tick.bind(this);
    global.addEventListener('resize', this.resize); this.resize();
  }
  Confetti.prototype.resize = function () {
    var d = Math.min(global.devicePixelRatio || 1, 2);
    this.c.width = innerWidth * d; this.c.height = innerHeight * d; this.d = d;
  };
  Confetti.prototype.burst = function (n, x, y) {
    if (reduceMotion) n = Math.min(n, 30);
    x = x == null ? innerWidth / 2 : x; y = y == null ? innerHeight / 2 : y;
    for (var i = 0; i < n; i++) {
      var a = rand(0, Math.PI * 2), sp = rand(4, 13);
      this.p.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rand(3, 7),
        s: rand(6, 11), col: pick(this.colors), r: rand(0, 6.28), vr: rand(-.25, .25),
        shape: Math.random() < .25 ? 'heart' : (Math.random() < .5 ? 'rect' : 'circle'), life: 0,
      });
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  };
  Confetti.prototype.rain = function (n) {
    for (var i = 0; i < n; i++) {
      this.p.push({ x: rand(0, innerWidth), y: rand(-200, -10), vx: rand(-1, 1), vy: rand(1, 4), s: rand(6, 10),
        col: pick(this.colors), r: rand(0, 6.28), vr: rand(-.2, .2), shape: Math.random() < .3 ? 'heart' : 'rect', life: 0 });
    }
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  };
  Confetti.prototype.tick = function () {
    var g = this.g, d = this.d;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.setTransform(d, 0, 0, d, 0, 0);
    var H = innerHeight;
    this.p = this.p.filter(function (p) {
      p.vy += 0.16; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy + 0.4; p.r += p.vr; p.life++;
      if (p.y > H + 40 || p.life > 600) return false;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.col;
      if (p.shape === 'rect') g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      else if (p.shape === 'circle') { g.beginPath(); g.arc(0, 0, p.s / 2.6, 0, 6.28); g.fill(); }
      else {
        var s = p.s / 10; g.beginPath(); g.moveTo(0, 3 * s);
        g.bezierCurveTo(-6 * s, -2 * s, -3 * s, -7 * s, 0, -3.5 * s);
        g.bezierCurveTo(3 * s, -7 * s, 6 * s, -2 * s, 0, 3 * s); g.fill();
      }
      g.restore();
      return true;
    });
    this.raf = this.p.length ? requestAnimationFrame(this.tick) : 0;
    if (!this.raf) g.clearRect(0, 0, this.c.width, this.c.height);
  };
  Confetti.prototype.destroy = function () {
    cancelAnimationFrame(this.raf); global.removeEventListener('resize', this.resize);
  };

  // ------------------------------------------------------------------ building blocks
  function giftBox(big) {
    var g = el('div', 'gift' + (big ? ' gift-big' : ''));
    g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', 'Open the gift');
    var lid = el('div', 'gift-lid');
    lid.appendChild(el('span', 'bow bow-l')); lid.appendChild(el('span', 'bow bow-r')); lid.appendChild(el('span', 'bow-knot'));
    g.appendChild(lid);
    g.appendChild(el('div', 'gift-body'));
    g.appendChild(el('div', 'gift-shadow'));
    return g;
  }

  function cake() {
    var wrap = el('div', 'cake');
    wrap.setAttribute('data-reveal', 'cake');
    var candles = el('div', 'candles');
    for (var i = 0; i < 5; i++) {
      var c = el('div', 'candle'); c.style.setProperty('--i', i);
      c.appendChild(el('div', 'flame')); c.appendChild(el('div', 'smoke'));
      candles.appendChild(c);
    }
    wrap.appendChild(candles);
    ['tier tier-3', 'tier tier-2', 'tier tier-1'].forEach(function (cls) {
      var t = el('div', cls);
      t.appendChild(el('div', 'icing'));
      for (var d = 0; d < 6; d++) { var dr = el('span', 'drip'); dr.style.setProperty('--d', d); t.appendChild(dr); }
      for (var s = 0; s < 7; s++) { var sp = el('span', 'sprinkle'); sp.style.setProperty('--s', s); t.appendChild(sp); }
      wrap.appendChild(t);
    });
    wrap.appendChild(el('div', 'plate'));
    return wrap;
  }

  function nameLetters(name) {
    var h = el('h1', 'hero-name');
    h.setAttribute('aria-label', name);
    graphemes(name).forEach(function (ch, i) {
      var s = el('span', ch === ' ' ? 'ltr sp' : 'ltr', ch === ' ' ? ' ' : ch);
      s.setAttribute('aria-hidden', 'true');
      s.style.setProperty('--i', i);
      h.appendChild(s);
    });
    return h;
  }

  // ------------------------------------------------------------------ main render
  function render(root, data, opts) {
    opts = opts || {};
    if (root.__cutelink) root.__cutelink.destroy();
    root.innerHTML = '';

    var tpl = T.get(data.template);
    var rel = T.relationship(data.relationship);
    var photos = (data.photos || []).filter(Boolean);
    var cleanups = [];
    var timers = [];
    function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }

    var site = el('div', 'bd t-' + tpl.id + ' hero-' + tpl.hero + ' gal-' + tpl.gallery);
    if (opts.preview) site.classList.add('is-preview');
    site.style.setProperty('--b1', tpl.balloons[0]);
    root.appendChild(site);

    // background layers
    var stars = el('div', 'bd-stars'); stars.setAttribute('aria-hidden', 'true');
    for (var si = 0; si < 46; si++) {
      var st = el('i'); st.style.left = rand(0, 100) + '%'; st.style.top = rand(0, 100) + '%';
      st.style.animationDelay = rand(0, 4) + 's'; st.style.setProperty('--sz', rand(1, 3.2).toFixed(1) + 'px');
      stars.appendChild(st);
    }
    site.appendChild(stars);

    var floatLayer = el('div', 'bd-float'); floatLayer.setAttribute('aria-hidden', 'true');
    site.appendChild(floatLayer);

    var canvas = el('canvas', 'bd-confetti'); canvas.setAttribute('aria-hidden', 'true');
    site.appendChild(canvas);
    var confetti = new Confetti(canvas, tpl.confetti);
    cleanups.push(function () { confetti.destroy(); });

    if (opts.preview) {
      var wm = el('div', 'bd-watermark'); wm.setAttribute('aria-hidden', 'true');
      for (var w = 0; w < 18; w++) wm.appendChild(el('span', null, 'CuteLink · PREVIEW'));
      site.appendChild(wm);
    }

    // music
    var music = new MusicBox();
    cleanups.push(function () { music.destroy(); });
    var musicBtn = el('button', 'bd-music');
    musicBtn.type = 'button';
    musicBtn.setAttribute('aria-label', 'Play or pause music');
    musicBtn.innerHTML = '<span class="mi-on">♫</span><span class="mi-off">♪</span><span class="ring"></span>';
    function setMusic(on) {
      if (on) { if (music.play()) musicBtn.classList.add('playing'); }
      else { music.pause(); musicBtn.classList.remove('playing'); }
      musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    musicBtn.addEventListener('click', function () { setMusic(!music.playing); });
    site.appendChild(musicBtn);

    // ---------------- intro / surprise reveal
    var intro = el('section', 'bd-intro');
    var introInner = el('div', 'intro-inner');
    introInner.appendChild(el('p', 'intro-hey', 'Hey ' + data.name + '! ' + rel.emoji));
    introInner.appendChild(el('p', 'intro-line', tpl.intro));
    var introGift = giftBox(false);
    introInner.appendChild(introGift);
    var openBtn = el('button', 'bd-btn intro-btn', 'Open your surprise 🎁');
    openBtn.type = 'button';
    introInner.appendChild(openBtn);
    introInner.appendChild(el('p', 'intro-from', 'from ' + data.sender));
    intro.appendChild(introInner);
    var countdown = el('div', 'bd-countdown'); countdown.setAttribute('aria-live', 'polite');
    intro.appendChild(countdown);
    site.appendChild(intro);

    // ---------------- main content
    var main = el('main', 'bd-main');
    main.hidden = true;
    site.appendChild(main);

    // hero
    var hero = el('section', 'sec hero');
    var hp = el('div', 'hero-photo'); hp.setAttribute('data-reveal', 'zoom');
    var frame = el('div', 'hp-frame');
    if (photos[0]) { var img0 = el('img'); img0.src = photos[0]; img0.alt = data.name; img0.decoding = 'async'; frame.appendChild(img0); }
    else frame.appendChild(el('div', 'hp-empty', tpl.emoji));
    hp.appendChild(frame);
    var deco = el('div', 'hp-deco'); deco.setAttribute('aria-hidden', 'true');
    for (var di = 0; di < 8; di++) { var dd = el('span', null, tpl.decor[di % tpl.decor.length]); dd.style.setProperty('--i', di); deco.appendChild(dd); }
    hp.appendChild(deco);
    hero.appendChild(hp);
    var ht = el('div', 'hero-text');
    ht.appendChild(el('p', 'kicker', tpl.kicker));
    ht.appendChild(nameLetters(data.name));
    ht.appendChild(el('p', 'tagline', rel.tagline));
    var hint = el('div', 'scroll-hint'); hint.innerHTML = '<span></span>'; hint.appendChild(document.createTextNode('Scroll for more'));
    ht.appendChild(hint);
    hero.appendChild(ht);
    main.appendChild(hero);

    // cake
    var cakeSec = el('section', 'sec cake-sec');
    var ct = el('h2', 'sec-title', 'Make a wish, ' + data.name); ct.setAttribute('data-reveal', '');
    cakeSec.appendChild(ct);
    cakeSec.appendChild(el('p', 'sec-sub', 'Close your eyes, make a wish, then blow out the candles'));
    var cakeEl = cake();
    cakeSec.appendChild(cakeEl);
    var blowBtn = el('button', 'bd-btn', '🌬️ Blow the candles');
    blowBtn.type = 'button';
    var cakeMsg = el('p', 'cake-msg'); cakeMsg.setAttribute('aria-live', 'polite');
    blowBtn.addEventListener('click', function () {
      var out = cakeEl.classList.toggle('blown');
      if (out) {
        var r = cakeEl.getBoundingClientRect();
        confetti.burst(140, r.left + r.width / 2, r.top + 20);
        cakeMsg.textContent = 'Your wish is on its way ✨';
        blowBtn.textContent = '🕯️ Light them again';
      } else {
        cakeMsg.textContent = '';
        blowBtn.textContent = '🌬️ Blow the candles';
      }
    });
    cakeSec.appendChild(blowBtn);
    cakeSec.appendChild(cakeMsg);
    main.appendChild(cakeSec);

    // wishes + personal message
    var wishSec = el('section', 'sec wishes-sec');
    var wt = el('h2', 'sec-title', 'A message for you'); wt.setAttribute('data-reveal', '');
    wishSec.appendChild(wt);
    var letter = el('article', 'letter'); letter.setAttribute('data-reveal', '');
    letter.appendChild(el('div', 'letter-seal', tpl.decor[0]));
    letter.appendChild(el('p', 'letter-to', 'Dear ' + data.name + ','));
    var body = el('p', 'letter-body');
    body.setAttribute('aria-label', data.message);
    var bodyGhost = el('span', 'lb-ghost', data.message);   // reserves space so the page doesn't jump
    var bodyLive = el('span', 'lb-live');
    body.appendChild(bodyGhost); body.appendChild(bodyLive);
    letter.appendChild(body);
    var sign = el('p', 'letter-sign', 'With all my love,');
    sign.appendChild(el('span', 'letter-sender', data.sender));
    letter.appendChild(sign);
    wishSec.appendChild(letter);
    var cards = el('div', 'wish-cards');
    rel.wishes.concat(T.genericWishes).forEach(function (txt, i) {
      var c = el('div', 'wish-card'); c.setAttribute('data-reveal', ''); c.style.setProperty('--i', i);
      c.appendChild(el('span', 'wc-emoji', tpl.decor[(i + 1) % tpl.decor.length]));
      c.appendChild(el('p', null, txt));
      cards.appendChild(c);
    });
    wishSec.appendChild(cards);
    main.appendChild(wishSec);

    // gallery
    if (photos.length) {
      var galSec = el('section', 'sec gallery-sec');
      var gt = el('h2', 'sec-title', 'Beautiful memories'); gt.setAttribute('data-reveal', '');
      galSec.appendChild(gt);
      galSec.appendChild(el('p', 'sec-sub', 'Every picture, a little piece of my heart'));
      if (photos.length > 1) galSec.appendChild(el('p', 'swipe-hint', 'Swipe to see more →'));
      var gal = el('div', 'gallery');
      photos.forEach(function (src, i) {
        var f = el('figure', 'g-item'); f.setAttribute('data-reveal', 'zoom');
        f.style.setProperty('--i', i);
        f.style.setProperty('--r', (i % 2 ? 1 : -1) * rand(2, 5).toFixed(1) + 'deg');
        var im = el('img'); im.src = src; im.alt = 'Memory ' + (i + 1); im.loading = 'lazy'; im.decoding = 'async';
        f.appendChild(im);
        f.appendChild(el('span', 'tape'));
        f.appendChild(el('figcaption', null, tpl.decor[i % tpl.decor.length]));
        f.addEventListener('click', function () { openLightbox(i); });
        gal.appendChild(f);
      });
      galSec.appendChild(gal);
      main.appendChild(galSec);
    }

    // gift
    var giftSec = el('section', 'sec gift-sec');
    var gft = el('h2', 'sec-title', 'One more surprise…'); gft.setAttribute('data-reveal', '');
    giftSec.appendChild(gft);
    giftSec.appendChild(el('p', 'sec-sub', 'Tap the gift to open it'));
    var bigGift = giftBox(true);
    bigGift.setAttribute('data-reveal', 'zoom');
    giftSec.appendChild(bigGift);
    var reveal = el('div', 'gift-reveal');
    reveal.appendChild(el('div', 'gr-heart', '💝'));
    reveal.appendChild(el('p', 'gr-text', rel.final));
    reveal.appendChild(el('p', 'gr-from', '— ' + data.sender));
    giftSec.appendChild(reveal);
    function openGift() {
      if (bigGift.classList.contains('open')) return;
      bigGift.classList.add('open');
      var r = bigGift.getBoundingClientRect();
      confetti.burst(160, r.left + r.width / 2, r.top + r.height / 3);
      later(function () { reveal.classList.add('show'); }, 450);
    }
    bigGift.addEventListener('click', openGift);
    bigGift.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openGift(); } });
    main.appendChild(giftSec);

    // footer
    var foot = el('footer', 'bd-foot');
    foot.appendChild(el('p', 'foot-big', 'Happy Birthday, ' + data.name + '! ' + tpl.emoji));
    foot.appendChild(el('p', 'foot-from', 'Made with love by ' + data.sender));
    var brand = el('a', 'foot-brand');
    brand.href = data.brandUrl || '/';
    brand.target = '_blank'; brand.rel = 'noopener';
    brand.innerHTML = '<b>CuteLink</b> · Make Love a Little More Special';
    foot.appendChild(brand);
    main.appendChild(foot);

    // lightbox
    var lb = el('div', 'bd-lightbox'); lb.hidden = true;
    var lbImg = el('img'); lb.appendChild(lbImg);
    var lbPrev = el('button', 'lb-nav lb-prev', '‹'); var lbNext = el('button', 'lb-nav lb-next', '›'); var lbClose = el('button', 'lb-close', '×');
    [lbPrev, lbNext, lbClose].forEach(function (b) { b.type = 'button'; lb.appendChild(b); });
    lbPrev.setAttribute('aria-label', 'Previous photo'); lbNext.setAttribute('aria-label', 'Next photo'); lbClose.setAttribute('aria-label', 'Close');
    var lbIndex = 0;
    function openLightbox(i) { lbIndex = i; lbImg.src = photos[i]; lb.hidden = false; requestAnimationFrame(function () { lb.classList.add('show'); }); }
    function closeLightbox() { lb.classList.remove('show'); later(function () { lb.hidden = true; }, 250); }
    lbPrev.addEventListener('click', function (e) { e.stopPropagation(); openLightbox((lbIndex - 1 + photos.length) % photos.length); });
    lbNext.addEventListener('click', function (e) { e.stopPropagation(); openLightbox((lbIndex + 1) % photos.length); });
    lb.addEventListener('click', closeLightbox);
    lbClose.addEventListener('click', closeLightbox);
    if (photos.length < 2) { lbPrev.hidden = true; lbNext.hidden = true; }
    site.appendChild(lb);

    // ---------------- floating hearts & balloons
    function spawnFloaters() {
      var small = innerWidth < 600;
      var n = reduceMotion ? 5 : (small ? 12 : 20);
      for (var i = 0; i < n; i++) {
        var isBalloon = i % 3 === 0;
        var f = el('span', isBalloon ? 'fl balloon' : 'fl heart', isBalloon ? null : pick(tpl.decor));
        f.style.left = rand(-2, 96) + '%';
        f.style.setProperty('--dur', rand(isBalloon ? 13 : 9, isBalloon ? 22 : 17).toFixed(1) + 's');
        f.style.setProperty('--delay', (-rand(0, 18)).toFixed(1) + 's');
        f.style.setProperty('--sway', rand(12, 40).toFixed(0) + 'px');
        f.style.setProperty('--sz', (isBalloon ? rand(34, 54) : rand(16, 30)).toFixed(0) + 'px');
        if (isBalloon) f.style.setProperty('--bc', pick(tpl.balloons));
        floatLayer.appendChild(f);
      }
    }

    // ---------------- scroll reveal + typewriter
    var typed = false;
    function typeLetter() {
      if (typed) return; typed = true;
      var chars = graphemes(data.message);
      if (reduceMotion || chars.length < 2) { bodyLive.textContent = data.message; bodyGhost.style.visibility = 'hidden'; return; }
      var step = Math.max(10, Math.min(45, 3800 / chars.length));
      var i = 0;
      body.classList.add('typing');
      (function tick() {
        i++;
        bodyLive.textContent = chars.slice(0, i).join('');
        if (i < chars.length) later(tick, step); else body.classList.remove('typing');
      })();
    }

    var io = null;
    if ('IntersectionObserver' in global) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          en.target.classList.add('in');
          if (en.target === letter) typeLetter();
          io.unobserve(en.target);
        });
      }, { threshold: 0.18, rootMargin: '0px 0px -5% 0px' });
      cleanups.push(function () { io.disconnect(); });
    }
    function startReveals() {
      var items = main.querySelectorAll('[data-reveal]');
      for (var i = 0; i < items.length; i++) {
        if (io) io.observe(items[i]); else items[i].classList.add('in');
      }
      if (!io) typeLetter();
    }

    // ---------------- open sequence
    var opened = false;
    function openSurprise() {
      if (opened) return; opened = true;
      setMusic(true); // must start inside the tap for mobile browsers
      introGift.classList.add('open');
      openBtn.disabled = true;
      var seq = reduceMotion ? [] : ['3', '2', '1'];
      var t = 650;
      seq.forEach(function (n) {
        later(function () {
          countdown.textContent = n;
          countdown.classList.remove('pop'); void countdown.offsetWidth; countdown.classList.add('pop');
          introInner.classList.add('hide');
        }, t);
        t += 800;
      });
      later(function () {
        countdown.textContent = '';
        intro.classList.add('gone');
        main.hidden = false;
        site.classList.add('opened');
        confetti.burst(220, innerWidth / 2, innerHeight * 0.4);
        later(function () { confetti.rain(90); }, 500);
        spawnFloaters();
        startReveals();
        if (opts.scrollTop) opts.scrollTop();
        else if (site.getBoundingClientRect().top < 0) site.scrollIntoView();
        later(function () { intro.hidden = true; }, 900);
      }, t);
    }
    openBtn.addEventListener('click', openSurprise);
    introGift.addEventListener('click', openSurprise);
    introGift.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSurprise(); } });

    function onKey(e) {
      if (lb.hidden) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowRight') lbNext.click();
      if (e.key === 'ArrowLeft') lbPrev.click();
    }
    document.addEventListener('keydown', onKey);
    cleanups.push(function () { document.removeEventListener('keydown', onKey); });

    var api = {
      open: openSurprise,
      destroy: function () {
        timers.forEach(clearTimeout);
        cleanups.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
        root.innerHTML = '';
        root.__cutelink = null;
      },
    };
    root.__cutelink = api;
    return api;
  }

  global.CuteBirthday = { render: render };
})(window);
