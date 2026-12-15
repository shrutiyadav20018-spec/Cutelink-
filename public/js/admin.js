/* CuteLink admin — manual UPI payment verification */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var current = 'pending';
  var timer = null;

  function toast(msg, kind) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = 'toast'; }, 3000);
  }
  function api(path, opts) {
    opts = opts || {};
    return fetch(path, {
      method: opts.method || 'GET', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function ago(ts) {
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function showLogin(msg) {
    $('#loginView').hidden = false; $('#dashView').hidden = true; $('#logoutBtn').hidden = true;
    if (msg) { $('#loginErr').textContent = msg; $('#loginErr').classList.add('show'); }
    clearInterval(timer);
  }
  function showDash() {
    $('#loginView').hidden = true; $('#dashView').hidden = false; $('#logoutBtn').hidden = false;
    load();
    clearInterval(timer); timer = setInterval(load, 20000);
  }

  function load() {
    api('/api/admin/payments?status=' + current).then(render).catch(function (e) {
      if (e.status === 401) showLogin(); else toast(e.message, 'err');
    });
  }

  function render(res) {
    var s = res.stats;
    $('#sPending').textContent = s.pending; $('#sPaid').textContent = s.paid;
    $('#sRevenue').textContent = '₹' + Number(s.revenue).toLocaleString('en-IN'); $('#sProjects').textContent = s.projects;
    document.title = (s.pending ? '(' + s.pending + ') ' : '') + 'CuteLink Admin';
    var list = $('#list'); list.innerHTML = '';
    if (!res.payments.length) {
      list.appendChild(el('div', 'empty', current === 'pending' ? '🎉 No payments waiting. You’re all caught up!' : 'Nothing here yet.'));
      return;
    }
    res.payments.forEach(function (p) {
      var card = el('div', 'pay');
      var info = el('div');
      var h = el('div', 'pay-h');
      h.appendChild(el('b', null, '🎂 ' + p.project.name));
      h.appendChild(el('span', 'badge ' + p.status, p.status));
      h.appendChild(el('span', 'meta', '₹' + p.amount + ' · ' + (p.method === 'razorpay' ? 'Razorpay' : 'UPI QR')));
      info.appendChild(h);
      var meta = el('div', 'meta');
      meta.textContent = 'From ' + p.project.sender + ' · ' + p.project.relationship.replace('_', ' ') + ' · ' + p.project.template +
        ' · submitted ' + ago(p.createdAt) + (p.payerName ? ' · payer name: ' + p.payerName : '');
      info.appendChild(meta);
      if (p.utr) {
        var u = el('div', 'utr'); u.appendChild(el('span', null, p.utr));
        var cp = el('button', null, 'Copy'); cp.type = 'button';
        cp.addEventListener('click', function () { navigator.clipboard && navigator.clipboard.writeText(p.utr).then(function () { toast('UTR copied'); }); });
        u.appendChild(cp); info.appendChild(u);
      }
      if (p.gatewayPaymentId) info.appendChild(el('div', 'meta', 'Gateway payment: ' + p.gatewayPaymentId));
      if (p.note) info.appendChild(el('div', 'meta', 'Note: ' + p.note));
      card.appendChild(info);

      var actions = el('div', 'pay-actions');
      var view = el('a', 'btn btn-sm btn-soft', '👀 View site'); view.href = '/b/' + p.project.slug; view.target = '_blank'; view.rel = 'noopener';
      actions.appendChild(view);
      if (p.status === 'pending') {
        var ok = el('button', 'btn btn-sm btn-ok', '✓ Approve'); ok.type = 'button';
        var no = el('button', 'btn btn-sm btn-no', '✕ Reject'); no.type = 'button';
        ok.addEventListener('click', function () {
          if (!ok.classList.contains('armed')) {
            ok.classList.add('armed'); ok.textContent = 'Tap to confirm ₹' + p.amount + ' received';
            setTimeout(function () { ok.classList.remove('armed'); ok.textContent = '✓ Approve'; }, 4000); return;
          }
          ok.disabled = true;
          api('/api/admin/payments/' + p.id + '/approve', { method: 'POST' })
            .then(function () { toast('Approved — website unlocked 💖', 'ok'); load(); })
            .catch(function (e) { toast(e.message, 'err'); ok.disabled = false; });
        });
        no.addEventListener('click', function () {
          if (card.querySelector('.reject-box')) return;
          var box = el('div', 'reject-box');
          var inp = el('input'); inp.type = 'text'; inp.placeholder = 'Reason shown to customer (optional)'; inp.maxLength = 200;
          var go = el('button', 'btn btn-sm btn-no', 'Confirm reject'); go.type = 'button';
          go.addEventListener('click', function () {
            go.disabled = true;
            api('/api/admin/payments/' + p.id + '/reject', { method: 'POST', body: { note: inp.value } })
              .then(function () { toast('Payment rejected'); load(); })
              .catch(function (e) { toast(e.message, 'err'); go.disabled = false; });
          });
          box.appendChild(inp); box.appendChild(go); actions.appendChild(box); inp.focus();
        });
        actions.appendChild(ok); actions.appendChild(no);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  $$('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      $$('.tab').forEach(function (x) { x.classList.remove('on'); }); t.classList.add('on');
      current = t.dataset.status; load();
    });
  });
  $('#refreshBtn').addEventListener('click', load);
  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('/api/admin/login', { method: 'POST', body: { password: $('#pw').value } })
      .then(function () { $('#pw').value = ''; $('#loginErr').classList.remove('show'); showDash(); })
      .catch(function (err) { $('#loginErr').textContent = err.message; $('#loginErr').classList.add('show'); });
  });
  $('#logoutBtn').addEventListener('click', function () { api('/api/admin/logout', { method: 'POST' }).then(function () { showLogin(); }); });

  api('/api/config').then(function (c) { $$('.pp').forEach(function (n) { n.textContent = c.price; }); }).catch(function () {});
  api('/api/admin/me').then(function (m) {
    if (!m.enabled) showLogin('Admin is disabled. Set ADMIN_PASSWORD in your .env file and restart the server.');
    else if (m.loggedIn) showDash(); else showLogin();
  });
})();
