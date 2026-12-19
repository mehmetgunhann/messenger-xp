/* Messenger XP — çekirdek: API, pencere yöneticisi, masaüstü, görev çubuğu, başlat menüsü (v1) */
(function () {
'use strict';
const C = window.APP_CFG;
const XP = window.XP = { cfg: C, usage: C.usage, stats: { sent: 0, recv: 0, start: Date.now() }, online: true };
const $ = XP.$ = (s, r = document) => r.querySelector(s);
const $$ = XP.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = XP.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = XP.icon = (n, s = 16) => `<span class="ico ico-${n} s${s}"></span>`;
XP.h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
XP.isMobile = () => window.matchMedia('(max-width: 768px)').matches;
XP.isTouch = window.matchMedia('(pointer: coarse)').matches;
XP.fmtBytes = b => {
  b = +b || 0;
  if (b >= 1073741824) return (b / 1073741824).toFixed(2).replace('.', ',') + ' GB';
  if (b >= 1048576) return (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
  if (b >= 1024) return Math.round(b / 1024).toLocaleString('tr-TR') + ' KB';
  return b + ' bayt';
};
XP.fmtTime = ts => new Date(ts * 1000).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
XP.fmtDateTime = ts => new Date(ts * 1000).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* ---------- olay yolu ---------- */
const bus = {};
XP.on = (n, f) => { (bus[n] = bus[n] || []).push(f); return () => { bus[n] = bus[n].filter(x => x !== f); }; };
XP.emit = (n, d) => (bus[n] || []).slice().forEach(f => { try { f(d); } catch (e) { console.error(e); } });

/* ---------- API ---------- */
XP.api = async (action, data = {}) => {
  const fd = data instanceof FormData;
  XP.stats.sent++;
  let r;
  try {
    r = await fetch('api.php?a=' + encodeURIComponent(action), {
      method: 'POST', credentials: 'same-origin',
      headers: fd ? { 'X-CSRF': C.csrf } : { 'X-CSRF': C.csrf, 'Content-Type': 'application/json' },
      body: fd ? data : JSON.stringify(data)
    });
  } catch (e) { XP.setOnline(false); throw new Error('Sunucuya bağlanılamadı. İnternet bağlantınızı denetleyin.'); }
  XP.setOnline(true);
  if (r.status === 401) { location.href = 'index.php?expired=1'; throw new Error('Oturum kapandı'); }
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('Sunucu yanıtı okunamadı (' + r.status + ').'); }
  XP.stats.recv++;
  if (!j.ok) { const er = new Error(j.error || 'Bir hata oluştu.'); er.code = j.code; throw er; }
  return j;
};
XP.apiUrl = (a, p = {}) => 'api.php?' + new URLSearchParams(Object.assign({ a }, p)).toString();
XP.upload = (action, formData, onProgress) => new Promise((res, rej) => {
  const x = new XMLHttpRequest();
  x.open('POST', 'api.php?a=' + action);
  x.setRequestHeader('X-CSRF', C.csrf);
  x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
  x.onload = () => {
    if (x.status === 401) { location.href = 'index.php?expired=1'; return; }
    let j; try { j = JSON.parse(x.responseText); } catch (e) { return rej(new Error('Yükleme başarısız oldu (' + x.status + '). Dosya sunucu sınırını aşıyor olabilir.')); }
    j.ok ? res(j) : rej(new Error(j.error || 'Hata'));
  };
  x.onerror = () => rej(new Error('Bağlantı hatası'));
  x.send(formData);
});

XP.setOnline = on => {
  if (on === XP.online) return;
  XP.online = on;
  const n = $('#tray-net'); if (n) n.classList.toggle('off', !on);
  if (!on) XP.balloon('Ağ kablosu çıkarıldı', 'Sunucuyla bağlantı kesildi. Yeniden bağlanmaya çalışılıyor...', 'warning');
  else XP.balloon('Yerel Ağ Bağlantısı', 'Bağlantı yeniden kuruldu.', 'network');
};

XP.setUsage = u => {
  if (!u) return;
  XP.usage = u;
  const b = $('#dicon-bin .ico');
  if (b) b.className = 'ico ico-' + (u.bin > 0 ? 'recycle_full' : 'recycle_empty') + ' s32';
  XP.emit('usage', u);
};

/* ---------- açma / bağlam yardımcıları (fare + dokunmatik) ---------- */
XP.bindOpen = (el, fn) => {
  if (XP.isTouch) el.addEventListener('click', e => { if (!el._lpFired) fn(e); el._lpFired = false; });
  else el.addEventListener('dblclick', fn);
};
let lastCtx = 0;
XP.bindContext = (el, fn) => {
  // fn false döndürürse olay işlenmemiş sayılır (tarayıcı menüsü açılır)
  const fire = (e, x, y) => { if (Date.now() - lastCtx < 600) return true; const r = fn(e, x, y); if (r !== false) lastCtx = Date.now(); return r !== false; };
  el.addEventListener('contextmenu', e => { if (e._ctxDone) return; if (fire(e, e.clientX, e.clientY)) { e._ctxDone = true; e.preventDefault(); } });
  let t = null, sx = 0, sy = 0, tg = null;
  el.addEventListener('touchstart', e => {
    if (e._ctxBound) return; e._ctxBound = true;
    const p = e.touches[0]; sx = p.clientX; sy = p.clientY; tg = e.target;
    t = setTimeout(() => { t = null; if (fire({ target: tg }, sx, sy)) el._lpFired = true; }, 550);
  }, { passive: true });
  const cancel = () => { if (t) { clearTimeout(t); t = null; } };
  el.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.abs(p.clientX - sx) > 10 || Math.abs(p.clientY - sy) > 10) cancel(); }, { passive: true });
  el.addEventListener('touchend', cancel);
  el.addEventListener('touchcancel', cancel);
};

/* ---------- Pencere yöneticisi ---------- */
const WM = XP.WM = { wins: new Map(), z: 10, seq: 0, active: null };
WM.open = o => {
  if (o.id && WM.wins.has(o.id)) { const w = WM.wins.get(o.id); WM.restore(w); WM.focus(w); return w; }
  const id = o.id || ('w' + (++WM.seq));
  const el = document.createElement('div');
  el.className = 'window inactive' + (o.className ? ' ' + o.className : '') + (o.small ? ' small dialog' : '');
  el.dataset.id = id;
  el.innerHTML = `<div class="title-bar"><span class="ico ico-${o.icon || 'file'} s16"></span><div class="title-bar-text"></div><div class="title-bar-controls">` +
    (o.minimizable === false ? '' : '<button class="tb-min" type="button" aria-label="Simge Durumuna Küçült"></button>') +
    (o.maximizable === false ? '' : '<button class="tb-max" type="button" aria-label="Ekranı Kapla"></button>') +
    '<button class="tb-close" type="button" aria-label="Kapat"></button></div></div><div class="window-body"></div>' +
    (o.resizable === false ? '' : '<div class="resize-handle"></div>');
  const body = el.querySelector('.window-body');
  if (typeof o.content === 'string') body.innerHTML = o.content; else if (o.content) body.appendChild(o.content);
  const W = { id, el, body, o, minimized: false, maximized: false };
  el.querySelector('.title-bar-text').textContent = o.title || '';

  const dw = window.innerWidth, dh = window.innerHeight - 30;
  const w = Math.min(o.width || 520, dw - 8);
  el.style.width = w + 'px';
  if (o.height !== 'auto') el.style.height = Math.min(o.height || 380, dh - 8) + 'px';
  $('#windows').appendChild(el);
  const h = el.offsetHeight;
  const n = [...WM.wins.values()].filter(x => !x.o.small).length % 8;
  const x = o.x != null ? o.x : Math.max(4, (dw - w) / 2 - (o.small ? 0 : 60) + (o.small ? 0 : n * 24));
  const y = o.y != null ? o.y : Math.max(4, (dh - h) / 2 - (o.small ? 20 : 50) + (o.small ? 0 : n * 22));
  el.style.left = Math.min(Math.max(0, x), Math.max(0, dw - 60)) + 'px';
  el.style.top = Math.min(Math.max(0, y), Math.max(0, dh - 40)) + 'px';
  WM.wins.set(id, W);

  if (o.taskbar !== false) {
    const tb = document.createElement('button');
    tb.type = 'button'; tb.className = 'task-btn';
    tb.innerHTML = icon(o.icon || 'file', 16) + '<span></span>';
    tb.lastChild.textContent = o.title || '';
    tb.title = o.title || '';
    tb.onclick = () => { if (WM.active === W && !W.minimized) WM.minimize(W); else { WM.restore(W); WM.focus(W); } };
    $('#task-buttons').appendChild(tb);
    W.tb = tb;
  }

  el.addEventListener('pointerdown', () => { if (WM.active !== W) WM.focus(W); }, true);
  const q = s => el.querySelector(s);
  q('.tb-min') && (q('.tb-min').onclick = e => { e.stopPropagation(); WM.minimize(W); });
  q('.tb-max') && (q('.tb-max').onclick = e => { e.stopPropagation(); WM.toggleMax(W); });
  q('.tb-close').onclick = e => { e.stopPropagation(); WM.close(W); };
  makeDraggable(W);
  if ((XP.isMobile() && !o.small) || o.maximized) WM.maximize(W);
  if (o.minimized) { WM.minimize(W); if (W.tb) W.tb.classList.add('flash'); }
  else if (o.noFocus && WM.active) { el.style.zIndex = ++WM.z - 1; const a = WM.active; a.el.style.zIndex = ++WM.z; if (W.tb) W.tb.classList.add('flash'); }
  else WM.focus(W);
  return W;
};
WM.setTitle = (W, t, ic) => {
  W.el.querySelector('.title-bar-text').textContent = t;
  if (W.tb) { W.tb.lastChild.textContent = t; W.tb.title = t; }
  if (ic) { W.el.querySelector('.title-bar .ico').className = 'ico ico-' + ic + ' s16'; if (W.tb) W.tb.firstChild.className = 'ico ico-' + ic + ' s16'; }
};
WM.focus = W => {
  if (WM.active && WM.active !== W && WM.wins.has(WM.active.id)) {
    WM.active.el.classList.add('inactive');
    WM.active.tb && WM.active.tb.classList.remove('active');
  }
  W.el.style.zIndex = ++WM.z;
  W.el.classList.remove('inactive');
  if (W.tb) { W.tb.classList.add('active'); W.tb.classList.remove('flash'); }
  WM.active = W;
  XP.closeStart && XP.closeStart();
  W.o.onFocus && W.o.onFocus(W);
};
WM.blurAll = () => {
  if (WM.active) { WM.active.el.classList.add('inactive'); WM.active.tb && WM.active.tb.classList.remove('active'); }
  WM.active = null;
};
WM.topmost = () => [...WM.wins.values()].filter(w => !w.minimized).sort((a, b) => (+b.el.style.zIndex) - (+a.el.style.zIndex))[0];
WM.minimize = W => {
  W.minimized = true;
  W.el.classList.add('minimized', 'inactive');
  W.tb && W.tb.classList.remove('active');
  if (WM.active === W) { WM.active = null; const t = WM.topmost(); if (t) WM.focus(t); }
};
WM.restore = W => { if (W.minimized) { W.minimized = false; W.el.classList.remove('minimized'); } };
WM.maximize = W => { if (W.maximized) return; W.maximized = true; W.el.classList.add('maximized'); W.o.onResize && W.o.onResize(W); };
WM.unmaximize = W => { if (!W.maximized) return; W.maximized = false; W.el.classList.remove('maximized'); W.o.onResize && W.o.onResize(W); };
WM.toggleMax = W => { if (W.o.maximizable === false) return; W.maximized ? WM.unmaximize(W) : WM.maximize(W); };
WM.close = (W, force) => {
  if (!WM.wins.has(W.id)) return;
  if (!force && W.o.onBeforeClose && W.o.onBeforeClose(W) === false) return;
  W.el.remove(); W.tb && W.tb.remove();
  WM.wins.delete(W.id);
  if (WM.active === W) { WM.active = null; const t = WM.topmost(); if (t) WM.focus(t); }
  W.o.onClose && W.o.onClose(W);
};
WM.flash = W => { if (W.tb && WM.active !== W) W.tb.classList.add('flash'); };
WM.shake = W => { W.el.classList.remove('shake'); void W.el.offsetWidth; W.el.classList.add('shake'); setTimeout(() => W.el.classList.remove('shake'), 1100); };
WM.showDesktop = () => { const any = [...WM.wins.values()].some(w => !w.minimized); WM.wins.forEach(w => any ? WM.minimize(w) : WM.restore(w)); if (!any) { const t = WM.topmost(); t && WM.focus(t); } };

function makeDraggable(W) {
  const tb = W.el.querySelector('.title-bar');
  tb.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || W.maximized || e.button !== 0) return;
    const r = W.el.getBoundingClientRect();
    const ox = e.clientX - r.left, oy = e.clientY - r.top;
    const cover = XP.h('<div class="drag-cover"></div>'); document.body.appendChild(cover);
    const mv = ev => {
      const x = Math.max(-r.width + 80, Math.min(ev.clientX - ox, window.innerWidth - 80));
      const y = Math.max(0, Math.min(ev.clientY - oy, window.innerHeight - 60));
      W.el.style.left = x + 'px'; W.el.style.top = y + 'px';
    };
    const up = () => { cover.remove(); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    e.preventDefault();
  });
  tb.addEventListener('dblclick', e => { if (!e.target.closest('button')) WM.toggleMax(W); });
  const rh = W.el.querySelector('.resize-handle');
  if (rh) rh.addEventListener('pointerdown', e => {
    if (W.maximized) return;
    const r = W.el.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    const cover = XP.h('<div class="drag-cover" style="cursor:nwse-resize"></div>'); document.body.appendChild(cover);
    const mv = ev => {
      W.el.style.width = Math.max(W.o.minWidth || 220, r.width + ev.clientX - sx) + 'px';
      W.el.style.height = Math.max(W.o.minHeight || 120, r.height + ev.clientY - sy) + 'px';
    };
    const up = () => { cover.remove(); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); W.o.onResize && W.o.onResize(W); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    e.preventDefault(); e.stopPropagation();
  });
}
// iframe içine tıklanınca pencereyi öne getir
window.addEventListener('blur', () => setTimeout(() => {
  const a = document.activeElement;
  if (a && a.tagName === 'IFRAME') { const w = a.closest('.window'); if (w && WM.wins.has(w.dataset.id)) WM.focus(WM.wins.get(w.dataset.id)); }
}, 0));

/* ---------- İletişim kutuları ---------- */
XP.msgbox = o => new Promise(res => {
  const btns = o.buttons || ['Tamam'];
  const body = XP.h(`<div class="dlg"><div class="dlg-body">${o.icon ? icon(o.icon, 32) : ''}<div class="dlg-text"></div></div><div class="dlg-btns">${btns.map((b, i) => `<button class="xbtn${i === 0 ? ' def' : ''}" type="button" data-i="${i}">${esc(b)}</button>`).join('')}</div></div>`);
  if (o.html) body.querySelector('.dlg-text').innerHTML = o.html; else body.querySelector('.dlg-text').innerHTML = esc(o.text || '').replace(/\n/g, '<br>');
  let done = false;
  const W = WM.open({ title: o.title || C.site, icon: o.icon || 'info', width: o.width || 380, height: 'auto', content: body, small: true, resizable: false, maximizable: false, minimizable: false, taskbar: false, onClose: () => { if (!done) res(-1); } });
  body.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { done = true; WM.close(W, true); res(+b.dataset.i); });
  body.addEventListener('keydown', e => { if (e.key === 'Escape') { WM.close(W); } });
  setTimeout(() => { const b = body.querySelector('button'); b && b.focus(); }, 30);
  if (o.icon === 'error' || o.icon === 'warning') XP.sound('error'); else if (o.ding !== false) XP.sound('ding');
});
XP.alert = (text, title, ic = 'info') => XP.msgbox({ text, title, icon: ic });
XP.error = (text, title = 'Hata') => XP.msgbox({ text, title, icon: 'error' });
XP.confirm = async (text, title, ic = 'warning') => (await XP.msgbox({ text, title, icon: ic, buttons: ['Evet', 'Hayır'] })) === 0;
XP.prompt = o => new Promise(res => {
  const body = XP.h(`<div class="dlg"><div class="dlg-body">${icon(o.icon || 'rename', 32)}<div class="dlg-text"><div class="lbl"></div><input type="${o.type || 'text'}" maxlength="${o.max || 200}"></div></div><div class="dlg-btns"><button class="xbtn def" type="button" data-ok>${esc(o.ok || 'Tamam')}</button><button class="xbtn" type="button" data-no>İptal</button></div></div>`);
  body.querySelector('.lbl').textContent = o.label || '';
  const inp = body.querySelector('input'); inp.value = o.value || '';
  let done = false;
  const W = WM.open({ title: o.title || C.site, icon: o.icon || 'rename', width: o.width || 380, height: 'auto', content: body, small: true, resizable: false, maximizable: false, minimizable: false, taskbar: false, onClose: () => { if (!done) res(null); } });
  const ok = () => { done = true; WM.close(W, true); res(inp.value); };
  body.querySelector('[data-ok]').onclick = ok;
  body.querySelector('[data-no]').onclick = () => WM.close(W);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') WM.close(W); });
  setTimeout(() => { inp.focus(); const dot = inp.value.lastIndexOf('.'); inp.setSelectionRange(0, o.selectName && dot > 0 ? dot : inp.value.length); }, 40);
});
XP.progress = (title, text) => {
  const body = XP.h(`<div class="dlg"><div class="dlg-body">${icon('upload', 32)}<div class="dlg-text"><div class="pt"></div><div class="progress" style="margin-top:8px"><i></i></div><div class="pp" style="margin-top:4px;color:#555"></div></div></div></div>`);
  body.querySelector('.pt').textContent = text;
  const W = WM.open({ title, icon: 'upload', width: 380, height: 'auto', content: body, small: true, resizable: false, maximizable: false, taskbar: false });
  return { set: p => { body.querySelector('i').style.width = Math.round(p * 100) + '%'; body.querySelector('.pp').textContent = '%' + Math.round(p * 100); }, close: () => WM.close(W, true) };
};

/* ---------- Bağlam menüsü ---------- */
XP.menu = (x, y, items) => {
  XP.closeMenu();
  const m = document.createElement('div');
  m.className = 'ctx';
  items.filter(Boolean).forEach(it => {
    if (it.sep) { m.appendChild(XP.h('<div class="ctx-sep"></div>')); return; }
    const d = XP.h(`<div class="ctx-item${it.disabled ? ' dis' : ''}${it.bold ? ' b' : ''}">${it.icon ? icon(it.icon, 16) : '<span class="ico s16"></span>'}<span></span>${it.check ? '<span class="ck">✓</span>' : ''}</div>`);
    d.children[1].textContent = it.label;
    if (!it.disabled) d.addEventListener('click', e => { e.stopPropagation(); XP.closeMenu(); it.action && it.action(); });
    m.appendChild(d);
  });
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(0, Math.min(x, window.innerWidth - r.width - 2)) + 'px';
  m.style.top = Math.max(0, Math.min(y, window.innerHeight - r.height - 2)) + 'px';
  XP._menu = m;
};
XP.closeMenu = () => { if (XP._menu) { XP._menu.remove(); XP._menu = null; } $$('.menubar>span.open').forEach(s => s.classList.remove('open')); };
document.addEventListener('pointerdown', e => { if (XP._menu && !XP._menu.contains(e.target)) XP.closeMenu(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { XP.closeMenu(); XP.closeStart(); } });
/** Menü çubuğu: {anahtar: () => [öğeler]} */
XP.menubar = (bar, defs) => {
  bar.addEventListener('click', e => {
    const s = e.target.closest('span[data-m]'); if (!s || !defs[s.dataset.m]) return;
    e.stopPropagation();
    const r = s.getBoundingClientRect();
    const items = defs[s.dataset.m]();
    XP.menu(r.left, r.bottom, items);
    s.classList.add('open');
  });
};

/* ---------- Bildirimler ---------- */
XP.toast = o => {
  const t = XP.h(`<div class="toast"><div class="toast-h">${icon('msn', 16)}<span>MSN Messenger</span><span class="x">✕</span></div><div class="toast-b">${o.avatar ? `<img alt="" src="${esc(o.avatar)}">` : icon(o.icon || 'msn', 32)}<div class="toast-t"><b></b><br><span></span></div></div></div>`);
  t.querySelector('b').textContent = o.title || '';
  t.querySelector('.toast-t span').textContent = (o.text || '').slice(0, 140);
  const box = $('#toasts');
  while (box.children.length >= 3) box.firstChild.remove();
  box.appendChild(t);
  const kill = () => t.remove();
  t.querySelector('.x').onclick = e => { e.stopPropagation(); kill(); };
  t.onclick = () => { kill(); o.onclick && o.onclick(); };
  setTimeout(kill, o.ms || 6000);
};
XP.balloon = (title, text, ic = 'info') => {
  $$('.balloon').forEach(b => b.remove());
  const b = XP.h(`<div class="balloon"><span class="x">×</span><b>${icon(ic, 16)}<span></span></b><div></div></div>`);
  b.querySelector('b span:last-child').textContent = title; b.querySelector('div').textContent = text;
  document.body.appendChild(b);
  b.onclick = () => b.remove();
  setTimeout(() => b.remove(), 7000);
};

/* ---------- Sesler (dosya yoksa sentezlenir) ---------- */
XP.audioCtx = null;
XP.getAudio = () => {
  try {
    if (!XP.audioCtx) XP.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (XP.audioCtx.state === 'suspended') XP.audioCtx.resume();
  } catch (e) { return null; }
  return XP.audioCtx;
};
document.addEventListener('pointerdown', () => XP.getAudio(), { once: true });
XP.sound = name => {
  if (!+C.user.sound_on) return;
  if (C.sounds[name]) { try { const a = new Audio(C.sounds[name]); a.play().catch(() => {}); } catch (e) {} return; }
  const ctx = XP.getAudio(); if (!ctx) return;
  const seq = {
    message: [[880, 0, .12], [1175, .11, .28]],
    online: [[523, 0, .12], [659, .1, .12], [784, .2, .3]],
    nudge: [[90, 0, .45, 'sawtooth'], [70, .05, .45, 'square']],
    startup: [[392, 0, .35], [523, .22, .35], [659, .44, .35], [784, .66, .7]],
    logoff: [[784, 0, .3], [659, .2, .3], [523, .4, .3], [392, .6, .6]],
    error: [[330, 0, .18, 'square'], [247, .12, .25, 'square']],
    ding: [[988, 0, .3]]
  }[name] || [[660, 0, .15]];
  const t0 = ctx.currentTime + .02;
  seq.forEach(([f, s, d, type]) => {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type || 'sine'; osc.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + s);
    g.gain.exponentialRampToValueAtTime(type ? 0.08 : 0.16, t0 + s + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + s + d);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(t0 + s); osc.stop(t0 + s + d + 0.05);
  });
};

/* ---------- Duvar kağıdı ---------- */
XP.applyWallpaper = v => {
  const d = $('#desktop');
  v = v || 'color:#004e98';
  d.style.backgroundImage = '';
  if (v.startsWith('color:')) { d.style.backgroundColor = v.slice(6); }
  else if (v.startsWith('server:')) { d.style.backgroundColor = '#004e98'; d.style.backgroundImage = `url("assets/wallpapers/${encodeURIComponent(v.slice(7))}")`; }
  else if (v.startsWith('file:')) { d.style.backgroundColor = '#004e98'; d.style.backgroundImage = `url("${XP.apiUrl('fs_get', { id: v.slice(5) })}")`; }
  C.user.wallpaper = v;
};

/* ---------- Masaüstü simgeleri ---------- */
const DESK = XP.DESK = [
  { id: 'computer', label: 'Bilgisayarım', icon: 'computer', run: 'computer' },
  { id: 'docs', label: 'Belgelerim', icon: 'my_docs', run: 'docs' },
  { id: 'network', label: 'Ağ Bağlantılarım', icon: 'network', run: 'network' },
  { id: 'bin', label: 'Geri Dönüşüm Kutusu', icon: 'recycle_empty', run: 'bin' },
  { id: 'ie', label: 'Internet Explorer', icon: 'ie', run: 'ie' },
  { id: 'wmp', label: 'Windows Media Player', icon: 'wmp', run: 'wmp' },
  { id: 'msn', label: 'MSN Messenger', icon: 'msn', run: 'msn' },
  { id: 'upload', label: 'UPLOAD', icon: 'upload', run: 'upload' },
];
XP.deskFiles = [];
const selDicon = el => $$('.dicon').forEach(x => x.classList.toggle('sel', x === el));
function renderDesktop() {
  const box = $('#desk-icons');
  const A = () => window.Apps;
  box.innerHTML = DESK.map(d => `<div class="dicon" id="dicon-${d.id}" data-run="${d.run}">${icon(d.icon, 32)}<span class="lbl">${esc(d.label)}</span></div>`).join('') +
    XP.deskFiles.map((f, i) => `<div class="dicon dfile" data-f="${i}" title="${esc(f.name)}">${icon(A().fileIcon(f), 32)}<span class="lbl">${esc(f.name)}</span></div>`).join('');
  $$('.dicon', box).forEach(el => {
    el.addEventListener('click', e => { e.stopPropagation(); selDicon(el); });
    if (el.dataset.run) {
      XP.bindOpen(el, () => { el.classList.remove('sel'); XP.run(el.dataset.run); });
      XP.bindContext(el, (e, x, y) => {
        selDicon(el);
        const r = el.dataset.run;
        const items = [{ label: 'Aç', bold: true, action: () => XP.run(r) }];
        if (r === 'bin') items.push({ sep: true }, { label: 'Geri Dönüşüm Kutusunu Boşalt', icon: 'delete', disabled: !(XP.usage && XP.usage.bin), action: () => A().emptyBin() });
        if (r === 'computer') items.push({ label: 'Araştır', action: () => XP.run('explorer') }, { label: 'Ara...', icon: 'search', action: () => XP.run('search') }, { sep: true }, { label: 'Özellikler', action: () => A().sysinfo() });
        if (r === 'msn') items.push({ sep: true }, { label: MSN.signedIn ? 'Oturumu Kapat' : 'Oturum Aç', action: () => MSN.signedIn ? MSN.signOut() : MSN.signIn() });
        if (r === 'network') items.push({ sep: true }, { label: 'Özellikler', action: () => XP.run('network') });
        XP.menu(x, y, items);
      });
    } else {
      const f = XP.deskFiles[+el.dataset.f];
      const open = () => f.is_folder ? A().explorer('f:' + f.id) : A().openFile(f);
      XP.bindOpen(el, () => { el.classList.remove('sel'); open(); });
      XP.bindContext(el, (e, x, y) => {
        selDicon(el);
        XP.menu(x, y, [
          { label: 'Aç', bold: true, action: open },
          !f.is_folder ? { label: 'İndir', icon: 'download', action: () => A().download(f) } : null,
          !f.is_folder && A().kind(f.name) === 'image' ? { label: 'Masaüstü Arka Planı Olarak Ayarla', icon: 'display', action: () => A().setWallpaper('file:' + f.id) } : null,
          !f.is_folder ? { label: 'MSN ile Gönder...', icon: 'msn', action: () => MSN.sendFilePick(f) } : null,
          { sep: true },
          { label: 'Sil', icon: 'delete', action: () => A().deleteItem(f) },
          { label: 'Yeniden Adlandır', icon: 'rename', action: () => A().renameItem(f) }
        ]);
      });
    }
  });
  XP.setUsage(XP.usage);
}
XP.loadDesktop = async () => {
  try { const r = await XP.api('fs_list', { folder: C.desktopId }); XP.deskFiles = r.items; } catch (e) { XP.deskFiles = []; }
  renderDesktop();
};
function initDesktop() {
  const desk = $('#desktop'), box = $('#desk-icons');
  desk.addEventListener('click', e => { if (e.target === desk || e.target === box) { $$('.dicon').forEach(x => x.classList.remove('sel')); WM.blurAll(); } });
  XP.bindContext(desk, (e, x, y) => {
    if (e.target && e.target.closest && e.target.closest('.window,.dicon')) return false;
    const A = window.Apps;
    XP.menu(x, y, [
      { label: 'Simgeleri Yeniden Düzenle', action: () => XP.loadDesktop() },
      { label: 'Yenile', icon: 'refresh', action: () => XP.loadDesktop() },
      { sep: true },
      { label: 'Yeni Klasör', icon: 'newfolder', action: () => A.newFolderIn(C.desktopId) },
      { label: 'Yeni Metin Belgesi', icon: 'txt', action: () => A.newTextIn(C.desktopId) },
      { label: 'Resim / Müzik / Video Yükle...', icon: 'upload', action: () => A.uploader() },
      { sep: true },
      { label: 'Masaüstü klasörünü aç', icon: 'folder', action: () => A.explorer('f:' + C.desktopId) },
      { label: 'Özellikler', icon: 'display', action: () => XP.run('control', 'display') }
    ]);
  });
  XP.on('fs-changed', () => XP.loadDesktop());
  renderDesktop();
  XP.loadDesktop();
}

/* ---------- Komut yönlendirici ---------- */
XP.run = (cmd, arg) => {
  XP.closeStart();
  const A = window.Apps, M = window.MSN;
  switch (cmd) {
    case 'computer': return A.explorer('v:computer');
    case 'docs': return A.explorer('f:0');
    case 'pics': return A.openNamedFolder('Resimlerim');
    case 'music': return A.openNamedFolder('Müziğim');
    case 'explorer': return A.explorer(arg || 'f:0');
    case 'upload': return A.uploader(arg);
    case 'desktopdir': return A.explorer('f:' + C.desktopId);
    case 'network': return A.network();
    case 'bin': return A.bin();
    case 'ie': return A.ie(arg);
    case 'wmp': return A.wmp(arg);
    case 'msn': return M.open();
    case 'notepad': return A.notepad(arg);
    case 'calc': return A.calc();
    case 'mines': return A.mines();
    case 'control': return A.control(arg);
    case 'help': return A.help();
    case 'search': return A.search();
    case 'runbox': return A.run();
    case 'admin': return window.open('admin.php', '_blank');
    case 'showdesk': return WM.showDesktop();
    case 'logoff': return XP.logoffDialog();
    case 'shutdown': return XP.shutdownDialog();
  }
};

/* ---------- Başlat menüsü ---------- */
XP.closeStart = () => { const s = $('#startmenu'); if (s && !s.hidden) { s.hidden = true; $('#startbtn').classList.remove('active'); $('#allprog').hidden = true; $('#smAll').classList.remove('open'); } };
function initStart() {
  const sm = $('#startmenu'), btn = $('#startbtn');
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (sm.hidden) { sm.hidden = false; btn.classList.add('active'); XP.closeMenu(); } else XP.closeStart();
  });
  sm.addEventListener('click', e => {
    const sub = e.target.closest('[data-sub]');
    if (sub) { const g = sm.querySelector(`[data-grp="${sub.dataset.sub}"]`); g.hidden = !g.hidden; return; }
    const it = e.target.closest('[data-run]');
    if (it) XP.run(it.dataset.run);
  });
  $('#smAll').addEventListener('click', e => { e.stopPropagation(); const a = $('#allprog'); a.hidden = !a.hidden; $('#smAll').classList.toggle('open', !a.hidden); });
  document.addEventListener('pointerdown', e => { if (!sm.hidden && !sm.contains(e.target) && !btn.contains(e.target)) XP.closeStart(); });
  $('#quicklaunch').addEventListener('click', e => { const b = e.target.closest('[data-run]'); if (b) XP.run(b.dataset.run); });
}

/* ---------- Tepsi ve saat ---------- */
function initTray() {
  const clock = $('#clock');
  const tick = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    clock.title = d.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  tick(); setInterval(tick, 5000);
  clock.addEventListener('click', () => XP.alert(new Date().toLocaleString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }), 'Tarih ve Saat', 'datetime'));
  $('#tray-net').addEventListener('click', () => XP.run('network'));
  const vol = $('#tray-vol');
  const syncVol = () => { vol.classList.toggle('muted', !+C.user.sound_on); vol.title = +C.user.sound_on ? 'Ses: Açık' : 'Ses: Kapalı'; };
  syncVol();
  vol.addEventListener('click', () => { C.user.sound_on = +C.user.sound_on ? 0 : 1; syncVol(); XP.api('set_sound', { on: C.user.sound_on }).catch(() => {}); if (+C.user.sound_on) XP.sound('ding'); });
  XP.on('sound-changed', syncVol);
  setTimeout(() => XP.balloon('Yerel Ağ Bağlantısı artık bağlı', 'Hız: ' + (navigator.connection && navigator.connection.downlink ? navigator.connection.downlink + ' Mbps' : '100,0 Mbps'), 'network'), 2500);
}

/* ---------- Oturum kapatma / kapatma ---------- */
XP.exitDialog = (title, buttons) => new Promise(res => {
  XP.closeStart();
  const ov = XP.h(`<div class="exit-ov"><div class="exitdlg"><div class="ed-top"></div><div class="ed-mid">${buttons.map((b, i) => `<button type="button" class="ed-btn" data-i="${i}">${icon(b.icon, 32)}<span>${esc(b.label)}</span></button>`).join('')}</div><div class="ed-bot"><button type="button" class="xbtn" data-i="-1">İptal</button></div></div></div>`);
  ov.querySelector('.ed-top').textContent = title;
  document.body.appendChild(ov);
  document.body.classList.add('exiting');
  ov.addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (!b && e.target !== ov) return;
    ov.remove(); document.body.classList.remove('exiting');
    res(b ? +b.dataset.i : -1);
  });
});
XP.logoffDialog = async () => {
  const i = await XP.exitDialog("Windows'da Oturumu Kapat", [{ icon: 'user', label: 'Kullanıcı Değiştir' }, { icon: 'logoff', label: 'Oturumu Kapat' }]);
  if (i === 0) XP.logout('switch'); else if (i === 1) XP.logout('bye');
};
XP.shutdownDialog = async () => {
  const i = await XP.exitDialog('Bilgisayarı Kapat', [{ icon: 'standby', label: 'Beklemeye Al' }, { icon: 'shutdown', label: 'Kapat' }, { icon: 'refresh', label: 'Yeniden Başlat' }]);
  if (i === 0) XP.standby(); else if (i === 1) XP.logout('bye', 'Windows kapatılıyor...'); else if (i === 2) XP.restart();
};
XP.logout = (mode, text) => {
  XP.sound('logoff');
  const ov = XP.h('<div class="busy-ov"></div>'); ov.textContent = text || 'Oturum kapatılıyor...';
  document.body.appendChild(ov);
  setTimeout(() => { location.href = 'logout.php?m=' + mode; }, 1500);
};
XP.restart = () => {
  const ov = XP.h('<div class="busy-ov">Windows yeniden başlatılıyor...</div>'); document.body.appendChild(ov);
  XP.sound('logoff'); setTimeout(() => location.reload(), 1600);
};
XP.standby = () => {
  const ov = XP.h('<div class="standby-ov"></div>'); document.body.appendChild(ov);
  setTimeout(() => ov.addEventListener('pointerdown', () => { ov.remove(); XP.sound('startup'); }, { once: true }), 600);
};

/* ---------- Başlangıç ---------- */
document.addEventListener('DOMContentLoaded', () => {
  XP.applyWallpaper(C.user.wallpaper);
  initDesktop();
  initStart();
  initTray();
  window.addEventListener('resize', () => { if (XP.isMobile()) WM.wins.forEach(w => { if (!w.o.small) WM.maximize(w); }); });
  // Masaüstüne dosya bırakılırsa Belgelerim'e yükle
  const desk = $('#desktop');
  desk.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  desk.addEventListener('drop', e => { if (e.target.closest('.window')) return; e.preventDefault(); if (e.dataTransfer.files.length) window.Apps.uploadFiles(e.dataTransfer.files, C.desktopId); });
  XP.sound('startup');
  if (window.MSN) window.MSN.boot();
});
})();
