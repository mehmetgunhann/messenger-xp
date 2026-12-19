/* Messenger XP — MSN Messenger istemcisi (v1) */
(function () {
'use strict';
const { WM, esc, icon, h, $, $$ } = XP;
const U = XP.cfg.user;

const STATUS = {
  online: ['Çevrimiçi', '#3cb043'], busy: ['Meşgul', '#e0342c'], brb: ['Hemen Döneceğim', '#f0a30a'], away: ['Dışarıda', '#f0a30a'],
  phone: ['Telefonda', '#e0342c'], lunch: ['Yemekte', '#f0a30a'], invisible: ['Çevrimdışı Görün', '#9a9a9a'], offline: ['Çevrimdışı', '#9a9a9a']
};
const SET_ORDER = ['online', 'busy', 'brb', 'away', 'phone', 'lunch', 'invisible'];
const dot = s => `<span class="st-dot" style="--c:${(STATUS[s] || STATUS.offline)[1]}"></span>`;
const label = s => (STATUS[s] || STATUS.offline)[0];

/* ---------- İfadeler (MSN kodları → emoji) ---------- */
const EMO = [
  [':)', '😊'], [':-)', '😊'], [':D', '😃'], [':-D', '😃'], [';)', '😉'], [';-)', '😉'], [':(', '🙁'], [':-(', '🙁'], [':P', '😛'], [':-P', '😛'],
  [':O', '😮'], [':-O', '😮'], [':@', '😠'], [':-@', '😠'], [':S', '😕'], [':-S', '😕'], [':$', '😳'], [':-$', '😳'], [":'(", '😢'], [':|', '😐'],
  ['(H)', '😎'], ['(A)', '😇'], ['(6)', '😈'], [':-#', '🤐'], ['8o|', '😬'], ['8-|', '🤓'], ['^o)', '🤨'], ['+o(', '🤢'], ['*-)', '🤔'], ['|-)', '😴'], ['8-)', '🙄'],
  ['(L)', '❤️'], ['(U)', '💔'], ['(K)', '💋'], ['(F)', '🌹'], ['(W)', '🥀'], ['(Y)', '👍'], ['(N)', '👎'], ['(*)', '⭐'], ['(8)', '🎵'], ['(B)', '🍺'], ['(D)', '🍸'],
  ['(C)', '☕'], ['(^)', '🎂'], ['(G)', '🎁'], ['(I)', '💡'], ['(S)', '🌙'], ['(#)', '☀️'], ['(R)', '🌈'], ['(E)', '✉️'], ['(O)', '🕒'], ['(M)', '💬'],
  ['(P)', '📷'], ['(T)', '📞'], ['(@)', '🐱'], ['(&)', '🐶'], ['(SN)', '🐌'], ['(PL)', '🍽️'], ['(PI)', '🍕'], ['(AU)', '🚗'], ['(AP)', '✈️'], ['(CO)', '💻'], ['(MP)', '📱'], ['(ST)', '🌧️'], ['(LI)', '⚡'], ['(UM)', '☂️'], ['(SO)', '⚽'], ['(XX)', '🎮']
];
const EMO_PICK = ['(Y)', ':)', ':D', ';)', ':P', ':O', ':(', ":'(", ':@', ':S', ':$', '(H)', '(A)', '(6)', '|-)', '*-)', '8-)', '(L)', '(U)', '(K)', '(F)', '(*)', '(8)', '(C)', '(B)', '(^)', '(G)', '(I)', '(S)', '(#)', '(R)', '(@)', '(&)', '(PI)', '(SO)', '(N)'];
const EMO_MAP = new Map(EMO.map(([c, e]) => [esc(c).toUpperCase(), e]));
const EMO_RE = new RegExp('(' + [...EMO_MAP.keys()].sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
const emoOf = code => (EMO.find(x => x[0] === code) || [])[1] || code;
function fmtText(body) {
  let s = esc(body);
  const links = [];
  s = s.replace(/\b((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?)\]'"])/gi, m => { links.push(m); return '\u0001' + (links.length - 1) + '\u0001'; });
  s = s.replace(EMO_RE, m => `<span class="emo" title="${m}">${EMO_MAP.get(m.toUpperCase()) || m}</span>`);
  s = s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<a href="#" data-url="${links[+i]}">${links[+i]}</a>`);
  return s;
}

/* ---------- Durum ---------- */
const MSN = window.MSN = {
  signedIn: false, me: { id: U.id, display_name: U.display_name, personal_msg: U.personal_msg, status: U.status, avatar: U.avatar },
  contacts: new Map(), requests: [], last: -1, chats: new Map(), win: null, timer: null, typing: new Set(),
  shownReq: new Set(), first: true, collapsed: new Set(), filter: '', sel: null, autoAway: false, lastAct: Date.now(), busy: false
};

MSN.boot = () => {
  MSN.signIn(true);
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => {
    MSN.lastAct = Date.now();
    if (MSN.autoAway && MSN.signedIn) { MSN.autoAway = false; MSN.setStatus('online'); }
  }, { passive: true }));
  setInterval(() => {
    if (MSN.signedIn && MSN.me.status === 'online' && Date.now() - MSN.lastAct > 5 * 60 * 1000) { MSN.autoAway = true; MSN.setStatus('away'); }
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && MSN.signedIn) MSN.poll(); });
  const tray = $('#tray-msn');
  tray.addEventListener('click', () => MSN.open());
  XP.bindContext(tray, (e, x, y) => XP.menu(x, y - 10, [
    { label: 'MSN Messenger\'ı aç', bold: true, action: MSN.open },
    { sep: true },
    ...(MSN.signedIn ? SET_ORDER.map(s => ({ label: label(s), check: MSN.me.status === s, action: () => MSN.setStatus(s) })) : []),
    { sep: true },
    MSN.signedIn ? { label: 'Oturumu Kapat', action: MSN.signOut } : { label: 'Oturum Aç', action: () => MSN.signIn() }
  ]));
  MSN.updateTray();
};

MSN.signIn = async (boot) => {
  MSN.signedIn = true; MSN.first = true; MSN.last = -1;
  MSN.renderBody('signing');
  if (MSN.me.status === 'offline') await MSN.setStatus('online', true);
  await MSN.poll();
  if (boot && !XP.isMobile()) MSN.open();
  else if (boot) XP.toast({ title: 'MSN Messenger', text: 'Oturum açıldı. Kişi listenizi görmek için MSN Messenger simgesine dokunun.', onclick: MSN.open });
};
MSN.signOut = async () => {
  clearTimeout(MSN.timer);
  try { await XP.api('set_status', { status: 'offline' }); } catch (e) {}
  MSN.me.status = 'offline'; MSN.signedIn = false; MSN.contacts = new Map();
  MSN.chats.forEach(ch => WM.close(ch.W, true));
  MSN.renderBody(); MSN.updateTray();
};

MSN.setStatus = async (s, quiet) => {
  try { await XP.api('set_status', { status: s }); MSN.me.status = s; if (s !== 'away') MSN.autoAway = false; MSN.renderBody(); MSN.updateTray(); }
  catch (e) { if (!quiet) XP.error(e.message); }
};
MSN.setProfile = async data => {
  const r = await XP.api('set_profile', data);
  Object.assign(MSN.me, r.me); U.display_name = MSN.me.display_name; U.personal_msg = MSN.me.personal_msg;
  const su = $('.sm-user'); if (su) su.textContent = MSN.me.display_name;
  MSN.renderBody();
};
MSN.setAvatar = url => {
  MSN.me.avatar = U.avatar = url;
  const a = $('.sm-avatar'); if (a) a.style.backgroundImage = `url("${url}")`;
  MSN.renderBody();
  MSN.chats.forEach(ch => { const i = $('.pic-me', ch.el); if (i) i.src = url; });
};
MSN.updateTray = () => {
  const t = $('#tray-msn'); if (!t) return;
  const st = MSN.signedIn ? MSN.me.status : 'offline';
  t.querySelector('.tray-st').style.setProperty('--c', (STATUS[st] || STATUS.offline)[1]);
  t.title = 'MSN Messenger - ' + (MSN.signedIn ? label(st) : 'Oturum açılmadı');
};

/* ---------- Yoklama (gerçek zamanlı güncelleme) ---------- */
MSN.poll = async () => {
  clearTimeout(MSN.timer);
  if (!MSN.signedIn) return;
  if (MSN.busy) { MSN.timer = setTimeout(MSN.poll, 1000); return; }
  MSN.busy = true;
  try { MSN.apply(await XP.api('poll', { since: MSN.last })); }
  catch (e) { /* bağlantı hatası: sessizce yeniden dene */ }
  finally { MSN.busy = false; }
  if (MSN.signedIn) MSN.timer = setTimeout(MSN.poll, document.hidden ? 8000 : 2500);
};
MSN.apply = r => {
  if (r.me) { const keep = MSN.me.status; Object.assign(MSN.me, r.me); if (MSN.autoAway) MSN.me.status = keep; }
  const prev = MSN.contacts, next = new Map();
  r.contacts.forEach(c => {
    const p = prev.get(c.id);
    next.set(c.id, c);
    if (!MSN.first && p && p.status === 'offline' && c.status !== 'offline') {
      XP.sound('online');
      XP.toast({ avatar: c.avatar, title: c.display_name, text: 'oturum açtı.', onclick: () => MSN.chat(c.id) });
    }
  });
  MSN.contacts = next;
  MSN.requests = r.requests;
  r.requests.forEach(q => { if (!MSN.shownReq.has(q.id)) { MSN.shownReq.add(q.id); MSN.askRequest(q); } });
  MSN.typing = new Set(r.typing);
  (r.messages || []).forEach(m => MSN.onMessage(m, MSN.first));
  MSN.last = r.last;
  if (r.usage) XP.setUsage(r.usage);
  MSN.chats.forEach(ch => ch.refresh());
  MSN.first = false;
  MSN.renderBody();
  MSN.updateTray();
};

MSN.onMessage = (m, offline) => {
  const mine = m.from_id === MSN.me.id;
  const cid = mine ? m.to_id : m.from_id;
  let ch = MSN.chats.get(cid);
  if (mine) { if (ch) ch.add(m); return; }
  const c = MSN.contacts.get(cid) || { display_name: 'Kişi', avatar: XP.cfg.defaultAvatar };
  const isNew = !ch;
  if (!ch) ch = MSN.chat(cid, { background: true });
  ch.add(m);
  const focused = WM.active === ch.W && !document.hidden;
  if (m.kind === 'nudge') {
    if (!offline) { WM.restore(ch.W); WM.shake(ch.W); XP.sound('nudge'); if (navigator.vibrate) navigator.vibrate([120, 60, 120]); }
    if (!focused) WM.flash(ch.W);
    return;
  }
  if (!focused) {
    WM.flash(ch.W);
    XP.sound('message');
    if (!offline || isNew) XP.toast({ avatar: c.avatar, title: c.display_name + ' diyor ki:', text: m.kind === 'file' ? '"' + m.body + '" dosyasını gönderdi.' : m.body, onclick: () => MSN.chat(cid) });
    if (document.hidden) MSN.titleBlink(c.display_name);
  }
};
MSN.titleBlink = name => {
  if (MSN._blink) return;
  const orig = document.title; let on = false;
  MSN._blink = setInterval(() => { document.title = (on = !on) ? name + ' diyor ki...' : orig; }, 1000);
  const stop = () => { clearInterval(MSN._blink); MSN._blink = null; document.title = orig; document.removeEventListener('visibilitychange', stop); };
  document.addEventListener('visibilitychange', stop);
};

/* ---------- Kişi listesi penceresi ---------- */
MSN.open = () => {
  if (MSN.win && WM.wins.has(MSN.win.id)) { WM.restore(MSN.win); WM.focus(MSN.win); return MSN.win; }
  const el = h(`<div class="msn">
    <div class="menubar"><span data-m="file">Dosya</span><span data-m="contacts">Kişiler</span><span data-m="actions">Eylemler</span><span data-m="tools">Araçlar</span><span data-m="help">Yardım</span></div>
    <div class="msn-body"></div>
    <div class="msn-foot"><span class="msn-brand">${icon('msn', 16)} Messenger</span><span class="msn-foot-st"></span></div></div>`);
  MSN.win = WM.open({ id: 'msn', title: 'MSN Messenger', icon: 'msn', width: 310, height: 560, content: el, minWidth: 240, x: Math.max(8, window.innerWidth - 340), y: 16, onClose: () => { MSN.win = null; } });
  XP.menubar($('.menubar', el), {
    file: () => [
      MSN.signedIn ? { label: 'Oturumu Kapat', icon: 'logoff', action: MSN.signOut } : { label: 'Oturum Aç...', icon: 'msn', action: () => MSN.signIn() },
      { sep: true },
      ...(MSN.signedIn ? SET_ORDER.map(s => ({ label: 'Durumum: ' + label(s), check: MSN.me.status === s, action: () => MSN.setStatus(s) })) : []),
      { sep: true },
      { label: 'Dosya Gönder...', icon: 'sendfile', disabled: !MSN.signedIn, action: () => MSN.sendFileTo(MSN.sel) },
      { label: 'Alınan Dosyaları Aç', icon: 'folder', action: () => window.Apps.openNamedFolder('Alınan Dosyalarım') },
      { sep: true }, { label: 'Kapat', action: () => WM.close(MSN.win) }],
    contacts: () => [
      { label: 'Kişi Ekle...', icon: 'add', disabled: !MSN.signedIn, action: MSN.addContact },
      { label: 'Kişiyi Sil', icon: 'delete', disabled: !MSN.sel, action: () => MSN.removeContact(MSN.sel) },
      { label: MSN.sel && MSN.contacts.get(MSN.sel) && MSN.contacts.get(MSN.sel).blocked ? 'Engeli Kaldır' : 'Kişiyi Engelle', icon: 'block', disabled: !MSN.sel, action: () => MSN.toggleBlock(MSN.sel) },
      { sep: true }, { label: 'Kişi Özellikleri', disabled: !MSN.sel, action: () => MSN.props(MSN.sel) },
      { label: 'Arkadaşını Davet Et...', icon: 'mail', action: () => MSN.invite() }],
    actions: () => [
      { label: 'Anlık İleti Gönder...', icon: 'msn', disabled: !MSN.signedIn, action: () => MSN.sel ? MSN.chat(MSN.sel) : MSN.pickContact('Anlık İleti Gönder').then(id => id && MSN.chat(id)) },
      { label: 'Titreşim Gönder', icon: 'nudge', disabled: !MSN.sel, action: () => MSN.chat(MSN.sel).nudge() },
      { label: 'Dosya Gönder...', icon: 'sendfile', disabled: !MSN.signedIn, action: () => MSN.sendFileTo(MSN.sel) }],
    tools: () => [
      { label: 'Görünen Adımı ve Resmimi Değiştir...', icon: 'user', action: () => window.Apps.control('account') },
      { label: 'Kişisel İletimi Değiştir...', action: MSN.editPm },
      { label: 'Sesler...', icon: 'sound', action: () => window.Apps.control('sound') }],
    help: () => [{ label: 'Yardım Konuları', icon: 'help', action: () => window.Apps.help() }, { label: 'MSN Messenger Hakkında', action: () => window.Apps.about('MSN Messenger') }]
  });
  MSN.renderBody();
  return MSN.win;
};

MSN.renderBody = mode => {
  if (!MSN.win || !WM.wins.has(MSN.win.id)) return;
  const body = $('.msn-body', MSN.win.el);
  $('.msn-foot-st', MSN.win.el).innerHTML = MSN.signedIn ? dot(MSN.me.status) + ' ' + esc(label(MSN.me.status)) : '';
  if (mode === 'signing') {
    body.innerHTML = `<div class="msn-out"><div class="msn-spin">${icon('msn', 48)}</div><b>Oturum açılıyor...</b><small>${esc(U.email)}</small></div>`;
    return;
  }
  if (!MSN.signedIn) {
    body.innerHTML = `<div class="msn-out">${icon('msn', 48)}<b>Oturum açmadınız</b><button class="xbtn" type="button" data-in>Oturum açmak için burayı tıklatın</button><small>${esc(U.email)}</small></div>`;
    $('[data-in]', body).onclick = () => MSN.signIn();
    return;
  }
  const keepScroll = ($('.msn-list', body) || {}).scrollTop || 0;
  const all = [...MSN.contacts.values()];
  const f = MSN.filter.toLocaleLowerCase('tr');
  const vis = f ? all.filter(c => (c.display_name + ' ' + c.email).toLocaleLowerCase('tr').includes(f)) : all;
  const on = vis.filter(c => c.status !== 'offline'), off = vis.filter(c => c.status === 'offline');
  const row = c => `<div class="msn-ct${MSN.sel === c.id ? ' sel' : ''}${c.blocked ? ' blk' : ''}" data-id="${c.id}" title="${esc(c.email)}">${c.blocked ? icon('block', 16) : dot(c.status)}<span class="ctn">${esc(c.display_name)}${c.status !== 'online' && c.status !== 'offline' ? ' <i>(' + esc(label(c.status)) + ')</i>' : ''}${c.pending ? ' <i>(onay bekliyor)</i>' : ''}</span>${c.personal_msg ? `<span class="ctpm"> - ${fmtText(c.personal_msg)}</span>` : ''}${MSN.typing.has(c.id) ? ' <span class="ctyp">✎</span>' : ''}</div>`;
  const grp = (key, title, list) => `<div class="msn-grp" data-g="${key}"><span class="tw${MSN.collapsed.has(key) ? '' : ' open'}"></span>${title} (${list.length})</div>${MSN.collapsed.has(key) ? '' : list.map(row).join('')}`;
  body.innerHTML = `<div class="msn-head"><img class="msn-avatar" alt="" src="${esc(MSN.me.avatar)}" title="Resminizi değiştirmek için tıklatın"><div class="msn-me">
      <div class="msn-name" title="Durumunuzu değiştirmek için tıklatın">${dot(MSN.me.status)}<b>${esc(MSN.me.display_name)}</b> <span>(${esc(label(MSN.me.status))})</span> <span class="dd">▾</span></div>
      <div class="msn-pm" title="Kişisel iletinizi yazmak için tıklatın">${MSN.me.personal_msg ? fmtText(MSN.me.personal_msg) : '<i>&lt;Kişisel ileti yazın&gt;</i>'}</div></div></div>
    ${MSN.requests.length ? `<div class="msn-req">${icon('add', 16)} <a href="#" data-req>${MSN.requests.length} kişi sizi eklemek istiyor</a></div>` : ''}
    <div class="msn-bar"><input type="search" class="msn-find" placeholder="Kişilerde ara..." value="${esc(MSN.filter)}"><button class="tbtn" type="button" data-add title="Kişi ekle">${icon('add', 16)}<span>Kişi ekle</span></button></div>
    <div class="msn-list">${all.length ? grp('on', 'Çevrimiçi', on) + grp('off', 'Çevrimdışı', off) : `<div class="msn-empty">Kişi listeniz boş.<br><br><a href="#" data-add>Kişi eklemek için burayı tıklatın</a><br><br><a href="#" data-invite>Bir arkadaşınızı e-postayla davet edin</a></div>`}</div>`;
  const list = $('.msn-list', body);
  list.scrollTop = keepScroll;
  const fi = $('.msn-find', body);
  fi.addEventListener('input', () => { MSN.filter = fi.value; const pos = fi.selectionStart; MSN.renderBody(); const n = $('.msn-find', MSN.win.el); n.focus(); n.setSelectionRange(pos, pos); });
  $$('[data-add]', body).forEach(b => b.onclick = e => { e.preventDefault(); MSN.addContact(); });
  const inv = $('[data-invite]', body); if (inv) inv.onclick = e => { e.preventDefault(); MSN.invite(); };
  const rq = $('[data-req]', body); if (rq) rq.onclick = e => { e.preventDefault(); MSN.requests.forEach(q => MSN.askRequest(q, true)); };
  $('.msn-avatar', body).onclick = () => window.Apps.control('account');
  $('.msn-name', body).onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    XP.menu(r.left, r.bottom, [...SET_ORDER.map(s => ({ label: label(s), check: MSN.me.status === s, action: () => MSN.setStatus(s) })), { sep: true },
      { label: 'Görünen adımı değiştir...', action: MSN.editName }, { label: 'Resmimi değiştir...', action: () => window.Apps.control('account') }, { sep: true }, { label: 'Oturumu Kapat', action: MSN.signOut }]);
  };
  $('.msn-pm', body).onclick = MSN.editPm;
  $$('.msn-grp', body).forEach(g => g.onclick = () => { const k = g.dataset.g; MSN.collapsed.has(k) ? MSN.collapsed.delete(k) : MSN.collapsed.add(k); MSN.renderBody(); });
  $$('.msn-ct', body).forEach(r => {
    const id = +r.dataset.id;
    r.addEventListener('click', e => { if (e.target.closest('a[data-url]')) return; MSN.sel = id; $$('.msn-ct', body).forEach(x => x.classList.toggle('sel', x === r)); });
    XP.bindOpen(r, () => MSN.chat(id));
    XP.bindContext(r, (e, x, y) => { MSN.sel = id; $$('.msn-ct', body).forEach(z => z.classList.toggle('sel', z === r)); MSN.contactMenu(id, x, y); });
  });
  $$('a[data-url]', body).forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); window.Apps.ie(a.dataset.url); });
};

MSN.contactMenu = (id, x, y) => {
  const c = MSN.contacts.get(id); if (!c) return;
  XP.menu(x, y, [
    { label: 'Anlık İleti Gönder', bold: true, icon: 'msn', action: () => MSN.chat(id) },
    { label: 'Titreşim Gönder', icon: 'nudge', action: () => MSN.chat(id).nudge() },
    { label: 'Dosya Gönder...', icon: 'sendfile', action: () => MSN.sendFileTo(id) },
    { sep: true },
    { label: c.blocked ? 'Engeli Kaldır' : 'Engelle', icon: 'block', action: () => MSN.toggleBlock(id) },
    { label: 'Kişiyi Sil', icon: 'delete', action: () => MSN.removeContact(id) },
    { sep: true },
    { label: 'Özellikler', action: () => MSN.props(id) }
  ]);
};

MSN.editPm = async () => {
  const v = await XP.prompt({ title: 'Kişisel İleti', label: 'Kişilerinizin görmesini istediğiniz kısa iletiyi yazın:', value: MSN.me.personal_msg || '', max: 128, icon: 'msn' });
  if (v !== null) MSN.setProfile({ personal_msg: v }).catch(e => XP.error(e.message));
};
MSN.editName = async () => {
  const v = await XP.prompt({ title: 'Görünen Ad', label: 'Görünen adınızı yazın:', value: MSN.me.display_name, max: 64, icon: 'user' });
  if (v !== null && v.trim()) MSN.setProfile({ display_name: v.trim() }).catch(e => XP.error(e.message));
};
MSN.addContact = async () => {
  if (!MSN.signedIn) return;
  const email = await XP.prompt({ title: 'Kişi Ekle', label: 'Kişinin e-posta adresini (veya kullanıcı adını) yazın:', value: '', type: 'email', icon: 'add', ok: 'Ekle' });
  if (!email) return;
  try { const r = await XP.api('add_contact', { email: email.trim() }); XP.alert(r.message, 'Kişi Ekle', 'msn'); MSN.poll(); }
  catch (e) {
    if (e.code === 'notfound') {
      const i = await XP.msgbox({ icon: 'info', title: 'Kişi Ekle', text: e.message + '\n\nBu kişiye Messenger\'a katılması için bir davet e-postası göndermek ister misiniz?', buttons: ['Davet Gönder', 'İptal'] });
      if (i === 0) MSN.invite(email.trim());
    } else XP.error(e.message, 'Kişi Ekle');
  }
};
MSN.invite = async email => {
  if (!email) email = await XP.prompt({ title: 'Arkadaşını Davet Et', label: 'Davet edilecek kişinin e-posta adresi:', type: 'email', icon: 'mail', ok: 'Gönder' });
  if (!email) return;
  try { const r = await XP.api('invite', { email }); XP.alert(r.message, 'Davet', 'mail'); } catch (e) { XP.error(e.message); }
};
MSN.removeContact = async id => {
  const c = MSN.contacts.get(id); if (!c) return;
  if (!await XP.confirm(`${c.display_name} (${c.email}) kişi listenizden silinsin mi?`, 'Kişiyi Sil')) return;
  try { await XP.api('remove_contact', { id }); MSN.contacts.delete(id); if (MSN.sel === id) MSN.sel = null; MSN.renderBody(); } catch (e) { XP.error(e.message); }
};
MSN.toggleBlock = async id => {
  const c = MSN.contacts.get(id); if (!c) return;
  try { await XP.api('block_contact', { id, on: c.blocked ? 0 : 1 }); c.blocked = c.blocked ? 0 : 1; if (c.blocked) c.status = 'offline'; MSN.renderBody(); MSN.poll(); } catch (e) { XP.error(e.message); }
};
MSN.props = id => {
  const c = MSN.contacts.get(id); if (!c) return;
  XP.msgbox({ title: c.display_name + ' - Özellikler', icon: 'user', ding: false, html: `<div style="display:flex;gap:10px"><img src="${esc(c.avatar)}" alt="" style="width:64px;height:64px;border:1px solid #9cb3d8;border-radius:4px;object-fit:cover"><div><b>${esc(c.display_name)}</b><br>${esc(c.email)}<br>Durum: ${esc(label(c.status))}${c.pending ? '<br><i>Sizi henüz onaylamadı</i>' : ''}${c.blocked ? '<br><i>Engellendi</i>' : ''}${c.personal_msg ? '<br><br>' + fmtText(c.personal_msg) : ''}</div></div>` });
};
MSN.askRequest = async (q, force) => {
  if (!force && WM.wins.has('req-' + q.id)) return;
  const body = h(`<div class="dlg"><div class="dlg-body">${icon('msn', 32)}<div class="dlg-text"><b></b> (<span class="em"></span>) sizi kişi listesine ekledi.<br><br>Bu kişinin sizi çevrimiçi görmesine ve sizinle iletişim kurmasına izin vermek istiyor musunuz?</div></div>
    <div class="dlg-btns"><button class="xbtn def" type="button" data-a="accept">İzin ver ve ekle</button><button class="xbtn" type="button" data-a="block">Engelle</button><button class="xbtn" type="button" data-a="later">Daha sonra</button></div></div>`);
  $('b', body).textContent = q.display_name; $('.em', body).textContent = q.email;
  const W = WM.open({ id: 'req-' + q.id, title: 'MSN Messenger', icon: 'msn', width: 400, height: 'auto', content: body, small: true, resizable: false, maximizable: false });
  XP.sound('online');
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    WM.close(W, true);
    if (b.dataset.a === 'later') return;
    try { await XP.api('respond_request', { id: q.id, action: b.dataset.a }); MSN.poll(); } catch (x) { XP.error(x.message); }
  });
};
MSN.pickContact = title => new Promise(res => {
  const list = [...MSN.contacts.values()].filter(c => !c.blocked && !c.pending);
  if (!list.length) { XP.alert('Kişi listenizde ileti gönderebileceğiniz kimse yok. Önce kişi ekleyin.', title, 'msn'); return res(null); }
  const body = h(`<div class="dlg"><div class="dlg-body" style="flex-direction:column;align-items:stretch"><div>Bir kişi seçin:</div><div class="pick-ct">${list.map(c => `<div class="msn-ct" data-id="${c.id}">${dot(c.status)}<span class="ctn">${esc(c.display_name)}</span> <small>${esc(c.email)}</small></div>`).join('')}</div></div>
    <div class="dlg-btns"><button class="xbtn" type="button" data-no>İptal</button></div></div>`);
  let done = false;
  const W = WM.open({ title, icon: 'msn', width: 340, height: 'auto', content: body, small: true, resizable: false, maximizable: false, onClose: () => { if (!done) res(null); } });
  $$('.msn-ct', body).forEach(r => r.onclick = () => { done = true; WM.close(W, true); res(+r.dataset.id); });
  $('[data-no]', body).onclick = () => WM.close(W);
});
MSN.sendFileTo = async id => {
  if (!MSN.signedIn) return;
  if (!id) id = await MSN.pickContact('Dosya Gönder');
  if (!id) return;
  const f = await window.Apps.pickFile({ title: 'Gönderilecek dosyayı seçin', okText: 'Gönder' });
  if (f) MSN.chat(id).sendFile(f);
};
MSN.sendFilePick = async file => {
  if (!MSN.signedIn) return XP.alert('Dosya göndermek için önce MSN Messenger\'da oturum açın.', 'MSN Messenger', 'msn');
  const id = await MSN.pickContact('MSN ile Gönder');
  if (id) MSN.chat(id).sendFile(file);
};

/* ---------- Konuşma penceresi ---------- */
const COLORS = ['#000000', '#1f3f9f', '#0a6e0a', '#b00000', '#7a1fa2', '#d35400', '#008080', '#c2185b', '#555555'];
MSN.chat = (cid, opts = {}) => {
  cid = +cid;
  let ch = MSN.chats.get(cid);
  if (ch) { if (!opts.background) { WM.restore(ch.W); WM.focus(ch.W); setTimeout(() => ch.ta.focus(), 30); } return ch; }
  const c = () => MSN.contacts.get(cid) || { id: cid, display_name: 'Kişi', email: '', status: 'offline', avatar: XP.cfg.defaultAvatar };
  ch = { cid, seen: new Set(), queue: [], ready: false, lastFrom: null, lastRecv: 0, typingSent: 0, nudgeAt: 0,
    color: localStorage.getItem('msn_color') || '#000000', bold: localStorage.getItem('msn_bold') === '1', oldest: null };
  const el = ch.el = h(`<div class="chat">
    <div class="menubar"><span data-m="file">Dosya</span><span data-m="edit">Düzen</span><span data-m="actions">Eylemler</span><span data-m="help">Yardım</span></div>
    <div class="chat-to">Kime: <b class="to-n"></b> <span class="to-e"></span> <span class="to-pm"></span></div>
    <div class="chat-main">
      <div class="chat-left">
        <div class="chat-log"><div class="chat-more" hidden><a href="#">Önceki iletileri göster</a></div></div>
        <div class="chat-tools">
          <button class="tbtn" type="button" data-t="font" title="Yazı tipi ve renk"><b class="fa">A</b></button>
          <button class="tbtn" type="button" data-t="emo" title="İfade seçin">${icon('emoticon', 16)}</button>
          <button class="tbtn" type="button" data-t="nudge" title="Titreşim gönder">${icon('nudge', 16)}</button>
          <button class="tbtn" type="button" data-t="file" title="Dosya gönder">${icon('sendfile', 16)}<span class="hm">Dosya</span></button>
          <span class="chat-typing"></span>
        </div>
        <div class="chat-input"><textarea maxlength="2000" placeholder=""></textarea><button class="xbtn chat-send" type="button">Gönder</button></div>
      </div>
      <div class="chat-pics"><img class="pic-them" alt=""><img class="pic-me" alt=""></div>
    </div>
    <div class="chat-status"></div></div>`);
  const log = $('.chat-log', el), ta = ch.ta = $('textarea', el);
  const name = () => c().display_name;
  ch.W = WM.open({ id: 'chat-' + cid, title: name() + ' - Konuşma', icon: 'msn', width: 540, height: 460, content: el, minWidth: 300, minHeight: 280,
    noFocus: opts.background, minimized: opts.background && XP.isMobile(),
    onClose: () => MSN.chats.delete(cid), onFocus: () => setTimeout(() => { if (!XP.isTouch) ta.focus(); }, 0) });
  MSN.chats.set(cid, ch);
  $('.pic-me', el).src = MSN.me.avatar;
  const applyFont = () => { ta.style.color = ch.color; ta.style.fontWeight = ch.bold ? 'bold' : 'normal'; $('.fa', el).style.color = ch.color; };
  applyFont();

  ch.refresh = () => {
    const k = c();
    $('.to-n', el).textContent = k.display_name;
    $('.to-e', el).textContent = k.email ? '<' + k.email + '>' : '';
    $('.to-pm', el).innerHTML = k.personal_msg ? '— ' + fmtText(k.personal_msg) : '';
    const pt = $('.pic-them', el); if (pt.getAttribute('src') !== k.avatar) pt.src = k.avatar;
    WM.setTitle(ch.W, k.display_name + ' - Konuşma');
    const typing = MSN.typing.has(cid);
    $('.chat-typing', el).textContent = typing ? k.display_name + ' ileti yazıyor...' : '';
    let s;
    if (k.blocked) s = 'Bu kişiyi engellediniz. İleti gönderemez ve sizi çevrimiçi göremez.';
    else if (k.pending) s = k.display_name + ' sizi henüz onaylamadı; onaylayana kadar ileti gönderemezsiniz.';
    else if (typing) s = k.display_name + ' ileti yazıyor...';
    else if (k.status === 'offline') s = k.display_name + ' çevrimdışı görünüyor. Gönderdiğiniz iletiler, oturum açtığında kendisine ulaşacak.';
    else if (ch.lastRecv) s = 'Son ileti alındığı zaman: ' + XP.fmtDateTime(ch.lastRecv) + '.';
    else s = k.display_name + ' şu anda ' + label(k.status).toLocaleLowerCase('tr') + '.';
    $('.chat-status', el).textContent = s;
    const dis = !!(k.blocked || k.pending);
    ta.disabled = dis; $('.chat-send', el).disabled = dis;
  };

  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  ch.scroll = () => { log.scrollTop = log.scrollHeight; };
  const sys = (html, cls = '') => { const d = h(`<div class="cm-sys ${cls}"></div>`); d.innerHTML = html; return d; };
  const render = (m, hist) => {
    const mine = m.from_id === MSN.me.id;
    const who = mine ? MSN.me.display_name : name();
    const frag = document.createDocumentFragment();
    if (m.kind === 'text') {
      if (ch.lastFrom !== m.from_id || m.ts - (ch.lastTs || 0) > 180) {
        const w = h(`<div class="cm-who"></div>`); w.textContent = who + ' diyor ki' + (hist ? ' (' + XP.fmtTime(m.ts) + ')' : '') + ':'; frag.appendChild(w);
      }
      const t = h(`<div class="cm-txt" title="${esc(XP.fmtDateTime(m.ts))}"></div>`);
      t.innerHTML = fmtText(m.body);
      if (m.meta) { if (m.meta.color) t.style.color = m.meta.color; if (m.meta.bold) t.style.fontWeight = 'bold'; }
      frag.appendChild(t);
      ch.lastFrom = m.from_id;
    } else if (m.kind === 'nudge') {
      frag.appendChild(sys(icon('nudge', 16) + ' ' + (mine ? 'Bir titreşim gönderdiniz.' : esc(who) + ' size bir titreşim gönderdi.'), 'nudge'));
      ch.lastFrom = null;
    } else if (m.kind === 'file') {
      const meta = m.meta || {};
      const fname = esc(meta.name || m.body) + ' (' + XP.fmtBytes(meta.size || 0) + ')';
      if (mine) frag.appendChild(sys(icon('sendfile', 16) + ` "${fname}" dosyasını gönderdiniz.`, 'file'));
      else {
        const d = sys(icon('sendfile', 16) + ` ${esc(who)} size "${fname}" dosyasını gönderdi. <a href="#" data-open>Aç</a> | <a href="#" data-save>Belgelerime kaydet</a>`, 'file');
        $('[data-open]', d).onclick = e => { e.preventDefault(); window.open(XP.apiUrl('fs_shared', { msg: m.id }), '_blank', 'noopener'); };
        $('[data-save]', d).onclick = async e => {
          e.preventDefault();
          try { const r = await XP.api('fs_save_shared', { msg: m.id }); XP.setUsage(r.usage); XP.emit('fs-changed'); e.target.replaceWith(document.createTextNode('Alınan Dosyalarım klasörüne kaydedildi')); }
          catch (x) { if (x.code === 'quota') { const i = await XP.msgbox({ icon: 'warning', title: 'Disk Dolu', text: x.message, buttons: ['Tamam', 'Ek Kapasite Al'] }); if (i === 1) window.Apps.control('storage'); } else XP.error(x.message); }
        };
        frag.appendChild(d);
      }
      ch.lastFrom = null;
    }
    ch.lastTs = m.ts;
    if (!mine && m.kind !== 'nudge') ch.lastRecv = m.ts;
    return frag;
  };
  ch.add = (m, hist) => {
    if (!ch.ready && !hist) { ch.queue.push(m); return; }
    if (ch.seen.has(m.id)) return;
    ch.seen.add(m.id);
    if (ch.oldest === null || m.id < ch.oldest) ch.oldest = m.id;
    const stick = atBottom();
    log.appendChild(render(m, hist));
    if (stick || m.from_id === MSN.me.id) ch.scroll();
    $$('a[data-url]', log).forEach(a => { if (!a._b) { a._b = 1; a.onclick = e => { e.preventDefault(); window.Apps.ie(a.dataset.url); }; } });
  };
  ch.send = async () => {
    const t = ta.value.trim(); if (!t) return;
    ta.value = '';
    try { const r = await XP.api('send', { to: cid, kind: 'text', body: t, color: ch.color, bold: ch.bold ? 1 : 0 }); ch.add(r.message); }
    catch (e) { log.appendChild(sys(icon('error', 16) + ' Aşağıdaki ileti teslim edilemedi: ' + esc(e.message) + '<br><i>' + esc(t) + '</i>', 'err')); ch.scroll(); }
    ta.focus();
  };
  ch.nudge = async () => {
    if (Date.now() - ch.nudgeAt < 10000) { log.appendChild(sys('Çok sık titreşim gönderemezsiniz.')); ch.scroll(); return; }
    ch.nudgeAt = Date.now();
    try { const r = await XP.api('send', { to: cid, kind: 'nudge' }); ch.add(r.message); WM.shake(ch.W); }
    catch (e) { log.appendChild(sys(esc(e.message), 'err')); ch.scroll(); }
  };
  ch.sendFile = async f => {
    try { const r = await XP.api('send', { to: cid, kind: 'file', file_id: f.id }); ch.add(r.message); }
    catch (e) { log.appendChild(sys(icon('error', 16) + ' Dosya gönderilemedi: ' + esc(e.message), 'err')); ch.scroll(); }
  };

  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !XP.isTouch) { e.preventDefault(); ch.send(); } });
  ta.addEventListener('input', () => {
    if (ta.value && Date.now() - ch.typingSent > 3500) { ch.typingSent = Date.now(); XP.api('typing', { to: cid }).catch(() => {}); }
  });
  $('.chat-send', el).onclick = ch.send;
  const insertAtCursor = s => { const a = ta.selectionStart, b = ta.selectionEnd; ta.setRangeText(s, a, b, 'end'); ta.focus(); };
  $('.chat-tools', el).addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const r = b.getBoundingClientRect();
    switch (b.dataset.t) {
      case 'nudge': return ch.nudge();
      case 'file': return MSN.sendFileTo(cid);
      case 'font': return XP.menu(r.left, r.bottom, [
        ...COLORS.map(col => ({ label: '■ ' + col, check: ch.color === col, action: () => { ch.color = col; localStorage.setItem('msn_color', col); applyFont(); } })),
        { sep: true }, { label: 'Kalın', check: ch.bold, action: () => { ch.bold = !ch.bold; localStorage.setItem('msn_bold', ch.bold ? '1' : '0'); applyFont(); } }]);
      case 'emo': {
        $$('.emo-pop').forEach(p => p.remove());
        const pop = h(`<div class="emo-pop">${EMO_PICK.map(code => `<button type="button" title="${esc(code)}" data-c="${esc(code)}">${emoOf(code)}</button>`).join('')}</div>`);
        document.body.appendChild(pop);
        const pr = pop.getBoundingClientRect();
        pop.style.left = Math.max(2, Math.min(r.left, window.innerWidth - pr.width - 4)) + 'px';
        pop.style.top = Math.max(2, r.top - pr.height - 4) + 'px';
        pop.addEventListener('click', ev => { const bb = ev.target.closest('[data-c]'); if (bb) { insertAtCursor(bb.dataset.c + ' '); pop.remove(); } });
        setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
      }
    }
  });
  // önceki iletiler
  const more = $('.chat-more', el);
  more.querySelector('a').onclick = async e => {
    e.preventDefault();
    try {
      const r = await XP.api('history', { with: cid, before: ch.oldest });
      if (!r.messages.length) { more.hidden = true; return; }
      const prevH = log.scrollHeight;
      const saveFrom = ch.lastFrom, saveTs = ch.lastTs, saveRecv = ch.lastRecv;
      ch.lastFrom = null;
      const frag = document.createDocumentFragment();
      r.messages.forEach(m => { if (!ch.seen.has(m.id)) { ch.seen.add(m.id); frag.appendChild(render(m, true)); } });
      ch.oldest = r.messages[0].id;
      more.after(frag);
      ch.lastFrom = saveFrom; ch.lastTs = saveTs; ch.lastRecv = saveRecv;
      log.scrollTop = log.scrollHeight - prevH;
      if (r.messages.length < 40) more.hidden = true;
    } catch (x) { XP.error(x.message); }
  };
  XP.menubar($('.menubar', el), {
    file: () => [{ label: 'Dosya Gönder...', icon: 'sendfile', action: () => MSN.sendFileTo(cid) }, { label: 'Konuşmayı Kaydet (Belgelerim)', icon: 'txt', action: () => saveLog() }, { sep: true }, { label: 'Kapat', action: () => WM.close(ch.W) }],
    edit: () => [{ label: 'Tümünü Seç (ileti kutusu)', action: () => { ta.focus(); ta.select(); } }, { label: 'Pencereyi Temizle', action: () => { $$('.cm-who,.cm-txt,.cm-sys', log).forEach(n => n.remove()); ch.lastFrom = null; } }],
    actions: () => [{ label: 'Titreşim Gönder', icon: 'nudge', action: ch.nudge }, { label: 'Kişi Özellikleri', action: () => MSN.props(cid) }, { label: c().blocked ? 'Engeli Kaldır' : 'Engelle', icon: 'block', action: () => MSN.toggleBlock(cid) }],
    help: () => [{ label: 'İfade kodları', icon: 'emoticon', action: () => XP.msgbox({ title: 'İfadeler', icon: 'emoticon', ding: false, html: '<div class="emo-help">' + EMO_PICK.map(k => `<span>${emoOf(k)} <code>${esc(k)}</code></span>`).join('') + '</div>' }) }]
  });
  async function saveLog() {
    const lines = $$('.cm-who,.cm-txt,.cm-sys', log).map(n => (n.classList.contains('cm-txt') ? '    ' : '') + n.textContent.trim());
    const fname = (name() + ' ile konuşma ' + new Date().toLocaleDateString('tr-TR')).replace(/[\\/:*?"<>|]/g, '-') + '.txt';
    try { const r = await XP.api('fs_save_text', { parent: 0, name: fname, content: lines.join('\r\n') }); XP.setUsage(r.usage); XP.emit('fs-changed'); XP.alert('Konuşma "' + r.item.name + '" olarak Belgelerim klasörüne kaydedildi.', 'Konuşmayı Kaydet', 'txt'); }
    catch (e) { XP.error(e.message); }
  }

  ch.refresh();
  XP.api('history', { with: cid }).then(r => {
    if (r.messages.length >= 40) more.hidden = false;
    if (r.messages.length) {
      const d = h('<div class="cm-hist">— Önceki konuşma —</div>'); log.appendChild(d);
      r.messages.forEach(m => ch.add(m, true));
      log.appendChild(h('<div class="cm-hist"></div>'));
    }
  }).catch(() => {}).finally(() => {
    ch.ready = true;
    ch.lastFrom = null;
    ch.queue.forEach(m => ch.add(m)); ch.queue = [];
    ch.scroll(); ch.refresh();
  });
  if (!opts.background) setTimeout(() => { if (!XP.isTouch) ta.focus(); }, 60);
  return ch;
};
})();
