/* Messenger XP — Hoş Geldiniz ekranı (v1) */
(function () {
  'use strict';
  var CSRF = document.querySelector('meta[name=csrf]').content;
  var KEY = 'msnxp_users';
  var AV = window.LOGIN_CFG.avatar;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var users = [];
  try { users = JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { users = []; }
  var saveUsers = function () { try { localStorage.setItem(KEY, JSON.stringify(users.slice(0, 6))); } catch (e) {} };

  function post(a, data) {
    return fetch('auth.php?a=' + a, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF': CSRF }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { throw new Error('Sunucu hatası (' + r.status + ')'); }); })
      .then(function (j) { if (!j.ok) { var e = new Error(j.error || 'Hata'); e.code = j.code; throw e; } return j; });
  }

  function msg(text, kind, html) {
    var m = $('#lgMsg');
    m.hidden = !text;
    m.className = 'lg-msg ' + (kind || '');
    if (html) m.innerHTML = text; else m.textContent = text || '';
  }

  function view(name) {
    $('#tiles').hidden = name !== 'tiles';
    $('#fRegister').hidden = name !== 'register';
    $('#fForgot').hidden = name !== 'forgot';
    $('#lgHint').textContent = name === 'register' ? 'Yeni bir hesap oluşturun' : name === 'forgot' ? 'Parolanızı sıfırlayın' : 'Başlamak için kullanıcı adınızı tıklatın';
    msg('');
    var f = name === 'register' ? $('#fRegister') : name === 'forgot' ? $('#fForgot') : null;
    if (f) setTimeout(function () { var i = f.querySelector('input'); if (i) i.focus(); }, 30);
  }

  function renderTiles() {
    var h = '';
    users.forEach(function (u, i) {
      h += '<div class="tile" data-k="u' + i + '"><div class="tile-pic" style="background-image:url(\'' + esc(AV) + '\')"></div><div class="tile-info">' +
        '<div class="tile-name">' + esc(u.n) + '</div><div class="tile-sub">' + esc(u.u) + '</div>' +
        '<form class="tile-form" hidden><div class="row"><input type="password" name="password" placeholder="Parolanızı yazın" autocomplete="current-password"><button class="go" title="Oturum aç" type="submit"></button></div>' +
        '<div class="tile-links"><a data-forgot>Parolamı unuttum</a><a data-forget="' + i + '">Bu hesabı listeden kaldır</a></div></form></div></div>';
    });
    h += '<div class="tile" data-k="new"><div class="tile-pic"><span class="ico ico-user s48"></span></div><div class="tile-info">' +
      '<div class="tile-name">' + (users.length ? 'Başka bir hesapla oturum aç' : 'Oturum aç') + '</div><div class="tile-sub">Kullanıcı adı veya e-posta ile</div>' +
      '<form class="tile-form" hidden><input name="login" placeholder="Kullanıcı adı veya e-posta" autocomplete="username" autocapitalize="none">' +
      '<div class="row"><input type="password" name="password" placeholder="Parola" autocomplete="current-password"><button class="go" title="Oturum aç" type="submit"></button></div>' +
      '<div class="tile-links"><a data-forgot>Parolamı unuttum</a></div></form></div></div>';
    h += '<div class="tile" data-k="reg"><div class="tile-pic"><span class="ico ico-add s48"></span></div><div class="tile-info"><div class="tile-name">Yeni hesap oluştur</div><div class="tile-sub">Ücretsiz • 100 MB kişisel disk</div></div></div>';
    $('#tiles').innerHTML = h;
  }

  function selectTile(t) {
    Array.prototype.forEach.call(document.querySelectorAll('.tile'), function (x) {
      x.classList.toggle('sel', x === t);
      var f = x.querySelector('.tile-form'); if (f) f.hidden = x !== t;
    });
    var f = t.querySelector('.tile-form');
    if (f) { var i = f.querySelector('input'); setTimeout(function () { i && i.focus(); }, 20); }
  }

  $('#tiles').addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (a && a.hasAttribute('data-forgot')) { e.preventDefault(); view('forgot'); return; }
    if (a && a.hasAttribute('data-forget')) {
      e.preventDefault(); users.splice(+a.getAttribute('data-forget'), 1); saveUsers(); renderTiles(); return;
    }
    if (e.target.closest('.tile-form')) return;
    var t = e.target.closest('.tile'); if (!t) return;
    if (t.dataset.k === 'reg') { view('register'); return; }
    selectTile(t);
  });

  $('#tiles').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, t = f.closest('.tile'), k = t.dataset.k;
    var login = k === 'new' ? f.login.value.trim() : users[+k.slice(1)].u;
    var pass = f.password.value;
    if (!login || !pass) { msg('Kullanıcı adı ve parola girin.', 'bad'); return; }
    var btn = f.querySelector('.go'); btn.disabled = true;
    msg('');
    post('login', { login: login, password: pass }).then(function (j) {
      users = users.filter(function (u) { return u.u !== j.user.username; });
      users.unshift({ u: j.user.username, n: j.user.display_name });
      saveUsers();
      $('#welcome').hidden = false;
      setTimeout(function () { location.href = 'desktop.php'; }, 1300);
    }).catch(function (err) {
      btn.disabled = false;
      f.password.value = '';
      f.password.focus();
      if (err.code === 'inactive') {
        msg(esc(err.message) + '<br><a id="resend">Aktivasyon e-postasını yeniden gönder</a>', 'bad', true);
        $('#resend').onclick = function () {
          post('resend', { login: login }).then(function (j) { msg(j.message, 'good'); }).catch(function (x) { msg(x.message, 'bad'); });
        };
      } else msg(err.message, 'bad');
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); view('tiles'); });
  });

  $('#fRegister').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = this, d = {};
    new FormData(f).forEach(function (v, k) { d[k] = v; });
    d.username = (d.username || '').toLowerCase();
    if (d.password !== d.password2) { msg('Yazdığınız parolalar eşleşmiyor.', 'bad'); return; }
    var b = f.querySelector('button'); b.disabled = true;
    post('register', d).then(function (j) {
      f.reset(); view('tiles'); msg(j.message, j.mail ? 'good' : 'bad');
    }).catch(function (x) { msg(x.message, 'bad'); }).then(function () { b.disabled = false; });
  });

  $('#fForgot').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = this, b = f.querySelector('button'); b.disabled = true;
    post('forgot', { email: f.email.value }).then(function (j) { view('tiles'); msg(j.message, 'good'); })
      .catch(function (x) { msg(x.message, 'bad'); }).then(function () { b.disabled = false; });
  });

  $('#btnPower').addEventListener('click', function () { $('#poweroff').hidden = false; });
  $('#poweroff').addEventListener('click', function () { this.hidden = true; });

  // ziyaret süresi için sayfa açıkken dakikada bir bildir
  setInterval(function () { if (!document.hidden) fetch('track.php', { method: 'POST', credentials: 'same-origin' }).catch(function () {}); }, 60000);

  renderTiles();
  if (window.LOGIN_CFG.register) view('register');
  else if (users.length) selectTile(document.querySelector('.tile'));
})();
