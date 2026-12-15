/* Public birthday page: /b/<slug> — loads the unlocked project and renders it. */
(function () {
  'use strict';
  var app = document.getElementById('app');
  var slug = location.pathname.split('/').filter(Boolean)[1] || '';

  function statusScreen(icon, title, text, link) {
    app.innerHTML = '';
    var wrap = document.createElement('div'); wrap.className = 'status-screen';
    var card = document.createElement('div'); card.className = 'status-card';
    var i = document.createElement('div'); i.className = 'status-icon'; i.textContent = icon;
    var h = document.createElement('h1'); h.textContent = title;
    var p = document.createElement('p'); p.textContent = text;
    card.appendChild(i); card.appendChild(h); card.appendChild(p);
    if (link) {
      var a = document.createElement('a'); a.className = 'status-btn'; a.href = link.href; a.textContent = link.text;
      card.appendChild(a);
    }
    var brand = document.createElement('p'); brand.className = 'status-brand'; brand.innerHTML = '<b>CuteLink</b> · Make Love a Little More Special';
    card.appendChild(brand);
    wrap.appendChild(card); app.appendChild(wrap);
  }

  fetch('/api/public/' + encodeURIComponent(slug), { credentials: 'same-origin' })
    .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
    .then(function (res) {
      if (res.status === 200) {
        var d = res.body.data;
        document.title = 'Happy Birthday ' + d.name + ' 🎂';
        d.brandUrl = location.origin + '/';
        CuteBirthday.render(app, d, {});
        if (res.body.adminPreview) {
          var tag = document.createElement('div');
          tag.className = 'admin-tag';
          tag.textContent = 'Admin preview — not unlocked yet';
          document.body.appendChild(tag);
        }
      } else if (res.status === 402) {
        statusScreen('🔒', 'This surprise is almost ready', 'The birthday website is waiting for payment confirmation. Please check back a little later.', { href: '/', text: 'Make your own surprise' });
      } else {
        statusScreen('🎈', 'Surprise not found', 'This link may be incorrect. Please check the link you received.', { href: '/', text: 'Create a birthday surprise' });
      }
    })
    .catch(function () {
      statusScreen('📶', 'Could not load', 'Please check your internet connection and refresh the page.', null);
    });
})();
