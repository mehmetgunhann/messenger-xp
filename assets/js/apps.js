/* Messenger XP — uygulamalar: Gezgin, Geri Dönüşüm Kutusu, Not Defteri, IE, WMP, Resim Görüntüleyici, Hesap Makinesi, Mayın Tarlası, Denetim Masası (v1) */
(function () {
'use strict';
const { WM, esc, icon, h, $, $$ } = XP;
const fmt = XP.fmtBytes;
const U = XP.cfg.user;
const Apps = window.Apps = {};

/* ---------- dosya türleri ---------- */
const EXT = {
  text: ['txt', 'log', 'md', 'csv', 'json', 'ini', 'xml', 'css', 'js', 'php', 'html', 'htm'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'],
  audio: ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac'],
  video: ['mp4', 'webm', 'ogv', 'mov', 'm4v'],
};
const TYPE_NAME = { text: 'Metin Belgesi', image: 'Resim', audio: 'Ses Dosyası', video: 'Video Dosyası', file: 'Dosya' };
Apps.ext = n => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };
Apps.kind = n => { const x = Apps.ext(n); for (const k in EXT) if (EXT[k].includes(x)) return k; return 'file'; };
Apps.folderIcon = n => ({ 'Resimlerim': 'my_pics', 'Müziğim': 'my_music', 'Videolarım': 'folder', 'Alınan Dosyalarım': 'folder' }[n] || 'folder');
Apps.fileIcon = f => f.is_folder ? Apps.folderIcon(f.name) : ({ text: 'txt', image: 'image', audio: 'audio', video: 'video' }[Apps.kind(f.name)] || 'file');
Apps.typeName = f => f.is_folder ? 'Dosya Klasörü' : (Apps.ext(f.name).toUpperCase() + ' ' + TYPE_NAME[Apps.kind(f.name)]).trim();
const DOCS = () => 'C:\\Documents and Settings\\' + U.username + '\\Belgelerim';

Apps.openFile = f => {
  const k = Apps.kind(f.name);
  if (k === 'text') return Apps.notepad(f);
  if (k === 'image') return Apps.viewer(f);
  if (k === 'audio' || k === 'video') return Apps.wmp({ play: f });
  return Apps.download(f);
};
Apps.download = f => {
  const a = document.createElement('a');
  a.href = XP.apiUrl('fs_get', { id: f.id, dl: 1 }); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
};
Apps.openNamedFolder = async name => {
  try { const r = await XP.api('fs_list', { folder: 0 }); const f = r.items.find(i => i.is_folder && i.name === name); Apps.explorer(f ? 'f:' + f.id : 'f:0'); }
  catch (e) { Apps.explorer('f:0'); }
};
Apps.setWallpaper = async v => {
  try { await XP.api('set_wallpaper', { value: v }); XP.applyWallpaper(v); } catch (e) { XP.error(e.message); }
};
Apps.uploadFiles = async (files, folderId) => {
  files = Array.from(files || []);
  if (!files.length) return;
  const total = files.reduce((s, f) => s + f.size, 0);
  const u = XP.usage || { used: 0, quota: 0 };
  const big = files.find(f => f.size > XP.cfg.maxUpload);
  if (big) return XP.error(`"${big.name}" dosyası çok büyük.\n\nTek seferde en fazla ${fmt(XP.cfg.maxUpload)} yükleyebilirsiniz.`, 'Dosya Çok Büyük');
  if (u.used + total > u.quota) {
    const i = await XP.msgbox({ icon: 'warning', title: 'Disk Dolu', text: `Yerel Disk (C:) üzerinde yeterli boş alan yok.\n\nGereken: ${fmt(total)}\nKullanılabilir: ${fmt(Math.max(0, u.quota - u.used))}\n\nGeri Dönüşüm Kutusu'nu boşaltarak yer açabilir veya ek kapasite alabilirsiniz.`, buttons: ['Tamam', 'Ek Kapasite Al'] });
    if (i === 1) Apps.control('storage');
    return;
  }
  const fd = new FormData();
  fd.append('parent', folderId);
  files.forEach(f => fd.append('files[]', f, f.name));
  const pr = XP.progress('Kopyalanıyor...', files.length + ' öğe kopyalanıyor — ' + fmt(total));
  try {
    const r = await XP.upload('fs_upload', fd, p => pr.set(p));
    XP.setUsage(r.usage);
    if (r.errors && r.errors.length) XP.msgbox({ icon: 'warning', title: 'Bazı dosyalar kopyalanamadı', text: r.errors.join('\n') });
  } catch (e) { XP.error(e.message, 'Dosya Kopyalama Hatası'); }
  finally { pr.close(); XP.emit('fs-changed'); }
};

/* ---------- ortak dosya işlemleri (masaüstü ve diğer uygulamalar için) ---------- */
Apps.deleteItem = async it => {
  const what = it.is_folder ? `'${it.name}' klasörünü ve tüm içeriğini` : `'${it.name}' öğesini`;
  if (!await XP.confirm(`${what} Geri Dönüşüm Kutusu'na göndermek istediğinizden emin misiniz?`, it.is_folder ? 'Klasör Silmeyi Onayla' : 'Dosya Silmeyi Onayla')) return;
  try { const r = await XP.api('fs_delete', { id: it.id }); XP.setUsage(r.usage); XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
};
Apps.renameItem = async it => {
  const n = await XP.prompt({ title: 'Yeniden Adlandır', label: 'Yeni ad:', value: it.name, selectName: !it.is_folder });
  if (n === null || n === it.name) return;
  try { await XP.api('fs_rename', { id: it.id, name: n }); XP.emit('fs-changed'); } catch (e) { XP.error(e.message, 'Yeniden Adlandırılırken Hata'); }
};
Apps.newFolderIn = async parent => {
  const n = await XP.prompt({ title: 'Yeni Klasör', label: 'Klasör adı:', value: 'Yeni Klasör', icon: 'newfolder' });
  if (n === null) return;
  try { await XP.api('fs_mkdir', { parent, name: n || 'Yeni Klasör' }); XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
};
Apps.newTextIn = async parent => {
  const n = await XP.prompt({ title: 'Yeni Metin Belgesi', label: 'Dosya adı:', value: 'Yeni Metin Belgesi.txt', icon: 'txt', selectName: true });
  if (n === null) return;
  try { const r = await XP.api('fs_save_text', { parent, name: n, content: '' }); XP.setUsage(r.usage); XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
};

/* ================================================================
   UPLOAD — bilgisayardan / telefondan resim, müzik, video yükleme
   ================================================================ */
Apps.uploader = () => {
  const ex = WM.wins.get('uploader'); if (ex) { WM.restore(ex); WM.focus(ex); return ex; }
  const KINDS = { image: 'Resimlerim', audio: 'Müziğim', video: 'Videolarım' };
  let queue = [];
  const el = h(`<div class="upl">
    <div class="upl-head">${icon('upload', 32)}<div><b>Resim, Müzik ve Video Yükle</b><small>Bilgisayarınızdaki veya telefonunuzdaki dosyaları XP'ye aktarın</small></div></div>
    <div class="upl-drop" tabindex="0">${icon('upload', 48)}<b>Dosyaları buraya sürükleyin</b><span>veya</span><button class="xbtn def" type="button" data-a="pick">Dosya Seç...</button>
      <small>JPG, PNG, GIF, WEBP • MP3, WAV, OGG, M4A • MP4, WEBM, MOV — en fazla ${fmt(XP.cfg.maxUpload)} / dosya</small></div>
    <div class="upl-list"></div>
    <div class="upl-foot"><label>Hedef: <select data-t>
        <option value="auto">Otomatik (Resimlerim / Müziğim / Videolarım)</option>
        <option value="desk">Masaüstü</option><option value="docs">Belgelerim</option></select></label>
      <span class="upl-free"></span>
      <button class="xbtn def" type="button" data-a="go" disabled>Yükle</button><button class="xbtn" type="button" data-a="close">Kapat</button></div>
    <input type="file" multiple hidden accept="image/*,audio/*,video/*,.mp3,.m4a,.wav,.ogg,.flac,.aac,.mp4,.webm,.mov,.m4v"></div>`);
  const W = WM.open({ id: 'uploader', title: 'UPLOAD - Dosya Yükleme Sihirbazı', icon: 'upload', width: 560, height: 470, content: el, minWidth: 320 });
  const input = $('input[type=file]', el), list = $('.upl-list', el), drop = $('.upl-drop', el);
  const free = () => { const u = XP.usage || { used: 0, quota: 0 }; $('.upl-free', el).textContent = fmt(Math.max(0, u.quota - u.used)) + ' boş'; };
  const off = XP.on('usage', free); W.o.onClose = off; free();
  function add(files) {
    const bad = [];
    Array.from(files).forEach(f => {
      const k = Apps.kind(f.name);
      if (!KINDS[k]) { bad.push(f.name); return; }
      if (!queue.some(q => q.name === f.name && q.size === f.size)) queue.push(f);
    });
    draw();
    if (bad.length) XP.msgbox({ icon: 'warning', title: 'UPLOAD', text: 'Yalnızca resim, müzik ve video dosyaları yüklenebilir. Şu dosyalar atlandı:\n\n' + bad.slice(0, 10).join('\n') + (bad.length > 10 ? '\n...' : '') });
  }
  function draw() {
    const total = queue.reduce((a, f) => a + f.size, 0);
    list.innerHTML = queue.length ? queue.map((f, i) => `<div class="upl-r">${icon(Apps.fileIcon({ name: f.name }), 16)}<span>${esc(f.name)}</span><small>${fmt(f.size)}</small><b data-x="${i}" title="Listeden çıkar">✕</b></div>`).join('')
      + `<div class="upl-sum">${queue.length} dosya • toplam ${fmt(total)}</div>` : '<div class="upl-empty">Henüz dosya seçilmedi.</div>';
    $('[data-a=go]', el).disabled = !queue.length;
    $$('[data-x]', list).forEach(x => x.onclick = () => { queue.splice(+x.dataset.x, 1); draw(); });
  }
  async function folderIds() {
    const r = await XP.api('fs_list', { folder: 0 });
    const map = {};
    for (const k in KINDS) {
      let f = r.items.find(i => i.is_folder && i.name === KINDS[k]);
      if (!f) f = (await XP.api('fs_mkdir', { parent: 0, name: KINDS[k] })).item;
      map[k] = f.id;
    }
    return map;
  }
  async function go() {
    if (!queue.length) return;
    const t = $('[data-t]', el).value;
    const files = queue.slice(); queue = []; draw();
    try {
      if (t === 'desk') await Apps.uploadFiles(files, XP.cfg.desktopId);
      else if (t === 'docs') await Apps.uploadFiles(files, 0);
      else {
        const ids = await folderIds();
        for (const k in KINDS) { const g = files.filter(f => Apps.kind(f.name) === k); if (g.length) await Apps.uploadFiles(g, ids[k]); }
      }
      XP.balloon('Yükleme tamamlandı', files.length + ' dosya aktarıldı.', 'upload');
    } catch (e) { XP.error(e.message); }
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    if (b.dataset.a === 'pick') input.click();
    if (b.dataset.a === 'go') go();
    if (b.dataset.a === 'close') WM.close(W);
  });
  drop.addEventListener('click', e => { if (!e.target.closest('button')) input.click(); });
  input.onchange = () => { add(input.files); input.value = ''; };
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); drop.classList.add('on'); }));
  drop.addEventListener('dragleave', () => drop.classList.remove('on'));
  drop.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('on'); add(e.dataTransfer.files); });
  draw();
  return W;
};

/* ================================================================
   Windows Gezgini / Bilgisayarım
   ================================================================ */
const LOCKED = {
  'v:pf': 'C:\\Program Files', 'v:win': 'C:\\WINDOWS', 'v:allusers': 'C:\\Documents and Settings\\All Users',
  'v:fav': 'Sık Kullanılanlar', 'v:startm': 'Başlat Menüsü', 'v:shared': 'Paylaşılan Belgeler'
};
const PARENT = { 'v:c': 'v:computer', 'v:das': 'v:c', 'v:user': 'v:das', 'f:0': 'v:user' };
function vview(loc) {
  switch (loc) {
    case 'v:computer': return { title: 'Bilgisayarım', path: 'Bilgisayarım', icon: 'computer', items: [] };
    case 'v:c': return { title: 'Yerel Disk (C:)', path: 'C:\\', icon: 'drive', items: [
      { name: 'Documents and Settings', icon: 'folder', loc: 'v:das' }, { name: 'Program Files', icon: 'folder', loc: 'v:pf' }, { name: 'WINDOWS', icon: 'folder', loc: 'v:win' }] };
    case 'v:das': return { title: 'Documents and Settings', path: 'C:\\Documents and Settings', icon: 'folder', items: [
      { name: 'All Users', icon: 'folder', loc: 'v:allusers' }, { name: U.username, icon: 'folder', loc: 'v:user' }] };
    case 'v:user': return { title: U.username, path: 'C:\\Documents and Settings\\' + U.username, icon: 'folder', items: [
      { name: 'Belgelerim', icon: 'my_docs', loc: 'f:0' }, { name: 'Masaüstü', icon: 'display', loc: 'f:' + XP.cfg.desktopId },
      { name: 'Sık Kullanılanlar', icon: 'folder', loc: 'v:fav' }, { name: 'Başlat Menüsü', icon: 'folder', loc: 'v:startm' }] };
  }
  return null;
}
const denied = loc => XP.msgbox({ icon: 'error', title: LOCKED[loc], text: LOCKED[loc] + ' erişilebilir değil.\n\nErişim engellendi.' });

Apps.explorer = (loc = 'v:computer') => {
  const st = { loc: null, back: [], fwd: [], items: [], sel: null, folderId: null, parentLoc: null, title: '', path: '', icon: 'computer' };
  const el = h(`<div class="ex">
    <div class="menubar"><span data-m="file">Dosya</span><span data-m="edit">Düzen</span><span data-m="view">Görünüm</span><span data-m="fav">Sık Kullanılanlar</span><span data-m="tools">Araçlar</span><span data-m="help">Yardım</span></div>
    <div class="toolbar">
      <button class="tbtn" data-a="back" type="button">${icon('back', 24)}<span>Geri</span></button>
      <button class="tbtn" data-a="fwd" type="button">${icon('forward', 24)}</button>
      <button class="tbtn" data-a="up" type="button" title="Yukarı">${icon('up', 24)}</button>
      <span class="tsep"></span>
      <button class="tbtn" data-a="search" type="button">${icon('search', 24)}<span>Ara</span></button>
      <button class="tbtn" data-a="upload" type="button">${icon('upload', 24)}<span>Yükle</span></button>
      <button class="tbtn" data-a="mkdir" type="button">${icon('newfolder', 24)}<span>Klasör</span></button>
      <button class="tbtn mob-only" data-a="tasks" type="button">${icon('control_panel', 24)}<span>Görevler</span></button>
    </div>
    <div class="addrbar"><span class="lbl">Adres</span><div class="addr-input"><span class="ai"></span><span class="at"></span></div><button class="tbtn" data-a="refresh" type="button">${icon('forward', 16)}<span>Git</span></button></div>
    <div class="ex-main"><div class="taskpane"></div><div class="ex-files" tabindex="0"></div></div>
    <div class="statusbar"><div class="sb1"></div><div class="sb2"></div><div class="sb3">${icon('computer', 16)} Bilgisayarım</div></div>
  </div>`);
  const files = $('.ex-files', el), pane = $('.taskpane', el);
  const input = h('<input type="file" multiple hidden>');
  el.appendChild(input);
  input.onchange = () => { if (st.folderId !== null) Apps.uploadFiles(input.files, st.folderId); input.value = ''; };
  const offs = [XP.on('fs-changed', () => go(st.loc, false, true)), XP.on('usage', () => { if (st.loc === 'v:computer') renderComputer(); status(); renderPane(); })];
  const W = WM.open({ title: 'Bilgisayarım', icon: 'computer', width: 740, height: 480, content: el, onClose: () => offs.forEach(f => f()) });

  XP.menubar($('.menubar', el), {
    file: () => [
      { label: 'Yeni Klasör', icon: 'newfolder', disabled: st.folderId === null, action: mkdir },
      { label: 'Yeni Metin Belgesi', icon: 'txt', disabled: st.folderId === null, action: newText },
      { label: 'Dosya Yükle...', icon: 'upload', disabled: st.folderId === null, action: () => input.click() },
      { sep: true },
      { label: 'Sil', icon: 'delete', disabled: !st.sel || !st.sel.id, action: () => del(st.sel) },
      { label: 'Yeniden Adlandır', icon: 'rename', disabled: !st.sel || !st.sel.id, action: () => rename(st.sel) },
      { label: 'Özellikler', disabled: !st.sel || !st.sel.id, action: () => props(st.sel) },
      { sep: true }, { label: 'Kapat', action: () => WM.close(W) }],
    edit: () => [{ label: 'Tümünü Seç', disabled: true }, { label: 'Yenile', icon: 'refresh', action: () => go(st.loc, false) }],
    view: () => [{ label: 'Simgeler', check: true }, { label: 'Yenile', icon: 'refresh', action: () => go(st.loc, false) }],
    fav: () => [{ label: 'Belgelerim', icon: 'my_docs', action: () => go('f:0') }, { label: 'Bilgisayarım', icon: 'computer', action: () => go('v:computer') }, { label: 'Geri Dönüşüm Kutusu', icon: 'recycle_empty', action: () => Apps.bin() }],
    tools: () => [{ label: 'Denetim Masası', icon: 'control_panel', action: () => Apps.control() }, { label: 'Depolama ve Ek Kapasite', icon: 'storage', action: () => Apps.control('storage') }],
    help: () => [{ label: 'Yardım ve Destek', icon: 'help', action: () => Apps.help() }, { label: 'Hakkında', action: () => Apps.about() }]
  });

  el.querySelector('.toolbar').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    act(b.dataset.a, b);
  });
  $('.addrbar [data-a=refresh]', el).onclick = () => go(st.loc, false);

  function act(a, b) {
    switch (a) {
      case 'back': if (st.back.length) { const t = st.back.pop(); st.fwd.push(st.loc); go(t, false); } break;
      case 'fwd': if (st.fwd.length) { const t = st.fwd.pop(); st.back.push(st.loc); go(t, false); } break;
      case 'up': if (st.parentLoc) go(st.parentLoc); break;
      case 'search': Apps.search(); break;
      case 'upload': if (st.folderId !== null) input.click(); break;
      case 'mkdir': mkdir(); break;
      case 'tasks': { const r = b.getBoundingClientRect(); st.sel && st.sel.id ? itemMenu(st.sel, r.left, r.bottom) : bgMenu(r.left, r.bottom); break; }
    }
  }

  async function go(loc, push = true, quiet = false) {
    if (LOCKED[loc]) return denied(loc);
    if (loc === 'v:d') return XP.msgbox({ icon: 'error', title: 'D:\\', text: 'D:\\ erişilebilir değil.\n\nAygıt hazır değil. Lütfen sürücüye bir disk takın.' });
    let next;
    if (loc.startsWith('f:')) {
      const id = +loc.slice(2);
      if (!quiet) files.innerHTML = '<div class="ex-empty">Yükleniyor...</div>';
      try {
        const r = await XP.api('fs_list', { folder: id });
        XP.setUsage(r.usage);
        const isDesk = r.crumbs.length && r.crumbs[0].special === 'desktop';
        const names = r.crumbs.map(c => c.name);
        const t = names.length ? names[names.length - 1] : 'Belgelerim';
        const base = isDesk ? 'C:\\Documents and Settings\\' + U.username : DOCS();
        let items = r.items;
        // Masaüstü klasörü: masaüstündeki kısayolları da göster
        if (isDesk && r.crumbs.length === 1) items = XP.DESK.map(d => ({ name: d.label, icon: d.icon, run: d.run, shortcut: true })).concat(items);
        next = { items, folderId: id, title: t, icon: isDesk && names.length === 1 ? 'display' : (names.length ? Apps.folderIcon(t) : 'my_docs'),
          path: base + (names.length ? '\\' + names.join('\\') : ''),
          parentLoc: r.crumbs.length > 1 ? 'f:' + r.crumbs[r.crumbs.length - 2].id : (r.crumbs.length === 1 && !isDesk ? 'f:0' : 'v:user') };
      } catch (e) {
        if (quiet) { if (st.loc === loc) go('f:0', false); return; }
        XP.error(e.message); if (st.loc) render(); return;
      }
    } else {
      const v = vview(loc); if (!v) return;
      next = { items: v.items, folderId: null, title: v.title, icon: v.icon, path: v.path, parentLoc: PARENT[loc] || null };
      if (loc === 'v:computer' && !quiet) XP.api('usage').then(r => XP.setUsage(r.usage)).catch(() => {});
    }
    if (push && st.loc && st.loc !== loc) { st.back.push(st.loc); st.fwd = []; }
    const keep = quiet && st.sel && st.sel.id ? st.sel.id : null;
    Object.assign(st, next, { loc });
    st.sel = keep ? st.items.find(i => i.id === keep) || null : null;
    render();
  }

  function render() {
    WM.setTitle(W, st.title, st.icon);
    $('.ai', el).innerHTML = icon(st.icon, 16);
    $('.at', el).textContent = st.path;
    $('[data-a=back]', el).disabled = !st.back.length;
    $('[data-a=fwd]', el).disabled = !st.fwd.length;
    $('[data-a=up]', el).disabled = !st.parentLoc;
    $('[data-a=upload]', el).disabled = st.folderId === null;
    $('[data-a=mkdir]', el).disabled = st.folderId === null;
    if (st.loc === 'v:computer') renderComputer(); else renderItems();
    renderPane(); status();
  }

  function renderComputer() {
    const u = XP.usage || { used: 0, quota: 1 };
    const pct = Math.min(100, u.used / Math.max(1, u.quota) * 100);
    files.className = 'ex-files ex-tiles';
    files.innerHTML = `<div class="ex-sec"><h4>Bu Bilgisayarda Depolanan Dosyalar</h4>
        <div class="tile" data-loc="v:shared">${icon('folder', 48)}<div><b>Paylaşılan Belgeler</b><small>Dosya Klasörü</small></div></div>
        <div class="tile" data-loc="f:0">${icon('my_docs', 48)}<div><b>${esc(U.username)} Belgeleri</b><small>Dosya Klasörü</small></div></div></div>
      <div class="ex-sec"><h4>Sabit Disk Sürücüleri</h4>
        <div class="tile" data-loc="v:c">${icon('drive', 48)}<div><b>Yerel Disk (C:)</b><div class="capbar${pct > 90 ? ' full' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div><small>${fmt(Math.max(0, u.quota - u.used))} boş, toplam ${fmt(u.quota)}</small></div></div></div>
      <div class="ex-sec"><h4>Çıkarılabilir Depolama Aygıtları</h4>
        <div class="tile" data-loc="v:d">${icon('cdrom', 48)}<div><b>CD Sürücüsü (D:)</b><small>CD Sürücüsü</small></div></div></div>`;
    $$('.tile', files).forEach(t => {
      t.addEventListener('click', () => { $$('.tile', files).forEach(x => x.classList.toggle('sel', x === t)); });
      XP.bindOpen(t, () => go(t.dataset.loc));
      XP.bindContext(t, (e, x, y) => XP.menu(x, y, [{ label: 'Aç', bold: true, action: () => go(t.dataset.loc) },
        t.dataset.loc === 'v:c' ? { label: 'Özellikler', action: driveProps } : null]));
    });
  }

  function renderItems() {
    files.className = 'ex-files';
    if (!st.items.length) { files.innerHTML = st.folderId !== null ? '<div class="ex-empty">Bu klasör boş.<br><small>Dosyaları buraya sürükleyip bırakabilir veya "Yükle" düğmesini kullanabilirsiniz.</small></div>' : ''; return; }
    files.innerHTML = st.items.map((it, i) => `<div class="fitem${st.sel === it ? ' sel' : ''}" data-i="${i}" title="${esc(it.name)}${it.shortcut ? '\nKısayol' : ''}${!it.loc && !it.run && !it.is_folder ? '\n' + Apps.typeName(it) + '\nBoyut: ' + fmt(it.size) : ''}">${icon(it.icon || Apps.fileIcon(it), 48)}<span class="nm">${esc(it.name)}</span></div>`).join('');
    $$('.fitem', files).forEach(d => {
      const it = st.items[+d.dataset.i];
      d.addEventListener('click', e => { e.stopPropagation(); select(it); });
      XP.bindOpen(d, () => open(it));
      XP.bindContext(d, (e, x, y) => { select(it); itemMenu(it, x, y); });
    });
  }

  function select(it) {
    st.sel = it;
    $$('.fitem', files).forEach(d => d.classList.toggle('sel', st.items[+d.dataset.i] === it));
    renderPane(); status();
  }
  files.addEventListener('click', e => { if (e.target === files) select(null); });
  XP.bindContext(files, (e, x, y) => { bgMenu(x, y); });
  files.addEventListener('keydown', e => {
    if (e.key === 'Delete' && st.sel && st.sel.id) del(st.sel);
    else if (e.key === 'F2' && st.sel && st.sel.id) rename(st.sel);
    else if (e.key === 'Enter' && st.sel) open(st.sel);
    else if (e.key === 'Backspace' && st.parentLoc) go(st.parentLoc);
  });
  files.addEventListener('dragover', e => { if (st.folderId !== null && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); files.classList.add('drop'); } });
  files.addEventListener('dragleave', () => files.classList.remove('drop'));
  files.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); files.classList.remove('drop'); if (st.folderId !== null) Apps.uploadFiles(e.dataTransfer.files, st.folderId); });

  function open(it) {
    if (it.run) return XP.run(it.run);
    if (it.loc) return go(it.loc);
    if (it.is_folder) return go('f:' + it.id);
    Apps.openFile(it);
  }

  function itemMenu(it, x, y) {
    if (it.run) return XP.menu(x, y, [{ label: 'Aç', bold: true, action: () => open(it) }]);
    if (it.loc) return XP.menu(x, y, [{ label: 'Aç', bold: true, action: () => open(it) }, { label: 'Yeni pencerede aç', action: () => Apps.explorer(it.loc) }]);
    const k = it.is_folder ? 'folder' : Apps.kind(it.name);
    XP.menu(x, y, [
      { label: 'Aç', bold: true, action: () => open(it) },
      it.is_folder ? { label: 'Yeni pencerede aç', action: () => Apps.explorer('f:' + it.id) } : null,
      k === 'text' ? { label: 'Not Defteri ile düzenle', icon: 'notepad', action: () => Apps.notepad(it) } : null,
      k === 'audio' || k === 'video' ? { label: 'Windows Media Player ile çal', icon: 'wmp', action: () => Apps.wmp({ play: it }) } : null,
      k === 'image' ? { label: 'Masaüstü Arka Planı Olarak Ayarla', icon: 'display', action: () => Apps.setWallpaper('file:' + it.id) } : null,
      !it.is_folder ? { label: 'İndir', icon: 'download', action: () => Apps.download(it) } : null,
      !it.is_folder ? { label: 'MSN ile Gönder...', icon: 'msn', action: () => window.MSN.sendFilePick(it) } : null,
      { sep: true },
      { label: 'Sil', icon: 'delete', action: () => del(it) },
      { label: 'Yeniden Adlandır', icon: 'rename', action: () => rename(it) },
      { sep: true },
      { label: 'Özellikler', action: () => props(it) }
    ]);
  }
  function bgMenu(x, y) {
    const f = st.folderId !== null;
    XP.menu(x, y, [
      { label: 'Yenile', icon: 'refresh', action: () => go(st.loc, false) },
      f ? { sep: true } : null,
      f ? { label: 'Yeni Klasör', icon: 'newfolder', action: mkdir } : null,
      f ? { label: 'Yeni Metin Belgesi', icon: 'txt', action: newText } : null,
      f ? { label: 'Dosya Yükle...', icon: 'upload', action: () => input.click() } : null,
      { sep: true },
      { label: 'Özellikler', action: () => f ? driveProps() : (st.loc === 'v:computer' ? Apps.sysinfo() : driveProps()) }
    ]);
  }

  async function mkdir() {
    if (st.folderId === null) return;
    const n = await XP.prompt({ title: 'Yeni Klasör', label: 'Klasör adı:', value: 'Yeni Klasör', icon: 'newfolder' });
    if (n === null) return;
    try { await XP.api('fs_mkdir', { parent: st.folderId, name: n || 'Yeni Klasör' }); XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
  }
  async function newText() {
    if (st.folderId === null) return;
    const n = await XP.prompt({ title: 'Yeni Metin Belgesi', label: 'Dosya adı:', value: 'Yeni Metin Belgesi.txt', icon: 'txt', selectName: true });
    if (n === null) return;
    try { const r = await XP.api('fs_save_text', { parent: st.folderId, name: n, content: '' }); XP.setUsage(r.usage); XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
  }
  async function del(it) {
    if (!it || !it.id) return;
    const what = it.is_folder ? `'${it.name}' klasörünü ve tüm içeriğini` : `'${it.name}' öğesini`;
    if (!await XP.confirm(`${what} Geri Dönüşüm Kutusu'na göndermek istediğinizden emin misiniz?`, it.is_folder ? 'Klasör Silmeyi Onayla' : 'Dosya Silmeyi Onayla')) return;
    try { const r = await XP.api('fs_delete', { id: it.id }); XP.setUsage(r.usage); st.sel = null; XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
  }
  async function rename(it) {
    if (!it || !it.id) return;
    const n = await XP.prompt({ title: 'Yeniden Adlandır', label: 'Yeni ad:', value: it.name, selectName: !it.is_folder });
    if (n === null || n === it.name) return;
    if (!it.is_folder && Apps.ext(n) !== Apps.ext(it.name)) {
      if (!await XP.confirm('Dosya adı uzantısını değiştirirseniz, dosya kullanılamaz duruma gelebilir.\n\nAdı değiştirmek istediğinizden emin misiniz?', 'Yeniden Adlandır')) return;
    }
    try { await XP.api('fs_rename', { id: it.id, name: n }); XP.emit('fs-changed'); } catch (e) { XP.error(e.message, 'Yeniden Adlandırılırken Hata'); }
  }
  function props(it) {
    if (!it || !it.id) return;
    XP.msgbox({ title: it.name + ' Özellikleri', icon: Apps.fileIcon(it), ding: false, html:
      `<table class="props"><tr><td>Ad:</td><td><b>${esc(it.name)}</b></td></tr><tr><td>Tür:</td><td>${esc(Apps.typeName(it))}</td></tr>
       <tr><td>Konum:</td><td>${esc(st.path)}</td></tr>${it.is_folder ? '' : `<tr><td>Boyut:</td><td>${fmt(it.size)} (${(+it.size).toLocaleString('tr-TR')} bayt)</td></tr>`}
       <tr><td>Oluşturulma:</td><td>${esc(it.created)}</td></tr><tr><td>Değiştirilme:</td><td>${esc(it.modified)}</td></tr></table>` });
  }
  function driveProps() {
    const u = XP.usage || { used: 0, quota: 1 };
    const pct = Math.min(100, u.used / Math.max(1, u.quota) * 100);
    XP.msgbox({ title: 'Yerel Disk (C:) Özellikleri', icon: 'drive', ding: false, buttons: ['Tamam', 'Ek Kapasite Al'], html:
      `<table class="props"><tr><td>Tür:</td><td>Yerel Disk</td></tr><tr><td>Dosya sistemi:</td><td>NTFS</td></tr>
       <tr><td><span class="sw used"></span>Kullanılan alan:</td><td>${fmt(u.used)}</td></tr><tr><td><span class="sw free"></span>Boş alan:</td><td>${fmt(Math.max(0, u.quota - u.used))}</td></tr>
       <tr><td>Kapasite:</td><td><b>${fmt(u.quota)}</b></td></tr></table>
       <div class="pie" style="--p:${pct.toFixed(1)}"></div><div style="text-align:center">Sürücü C:</div>` }).then(i => { if (i === 1) Apps.control('storage'); });
  }

  function renderPane() {
    if (XP.isMobile()) { pane.innerHTML = ''; return; }
    const grp = (title, rows) => `<div class="tp-group"><div class="tp-head">${esc(title)}</div><div class="tp-body">${rows.filter(Boolean).join('')}</div></div>`;
    const link = (ic, label, t) => `<div class="tp-link" data-t="${t}">${icon(ic, 16)}<span>${esc(label)}</span></div>`;
    let html = '';
    const s = st.sel && st.sel.id ? st.sel : null;
    const noun = s ? (s.is_folder ? 'klasörü' : 'dosyayı') : '';
    if (st.folderId !== null) {
      html += grp('Dosya ve Klasör Görevleri', s ? [
        link('rename', 'Bu ' + noun + ' yeniden adlandır', 'rename'),
        !s.is_folder ? link('download', 'Bu dosyayı indir', 'download') : '',
        !s.is_folder ? link('msn', 'Bu dosyayı MSN ile gönder', 'sendmsn') : '',
        link('delete', 'Bu ' + noun + ' sil', 'delete')
      ] : [link('newfolder', 'Yeni klasör oluştur', 'mkdir'), link('upload', 'Bu klasöre dosya yükle', 'upload'), link('txt', 'Yeni metin belgesi', 'newtxt')]);
    } else if (st.loc === 'v:computer' || st.loc === 'v:c') {
      html += grp('Sistem Görevleri', [link('info', 'Sistem bilgilerini görüntüle', 'sysinfo'), link('storage', 'Ek disk alanı al', 'storage'), link('control_panel', 'Bir ayarı değiştir', 'control')]);
    }
    const places = [['display', 'Masaüstü', 'go:f:' + XP.cfg.desktopId], ['computer', 'Bilgisayarım', 'go:v:computer'], ['my_docs', 'Belgelerim', 'go:f:0'], ['network', 'Ağ Bağlantılarım', 'net'], ['recycle_empty', 'Geri Dönüşüm Kutusu', 'bin'], ['control_panel', 'Denetim Masası', 'control']]
      .filter(p => p[2] !== 'go:' + st.loc).map(p => link(p[0], p[1], p[2]));
    html += grp('Diğer Yerler', places);
    let det = '';
    if (s) det = `<b>${esc(s.name)}</b><br>${esc(Apps.typeName(s))}${s.is_folder ? '' : '<br>Boyut: ' + fmt(s.size)}<br>Değiştirilme: ${esc(s.modified)}`;
    else if (st.loc === 'v:computer' || st.loc === 'v:c') { const u = XP.usage || { used: 0, quota: 0 }; det = `<b>Yerel Disk (C:)</b><br>Boş alan: ${fmt(Math.max(0, u.quota - u.used))}<br>Toplam boyut: ${fmt(u.quota)}`; }
    else det = `<b>${esc(st.title)}</b><br>Dosya Klasörü`;
    html += `<div class="tp-group"><div class="tp-head">Ayrıntılar</div><div class="tp-body tp-det">${det}</div></div>`;
    pane.innerHTML = html;
    $$('[data-t]', pane).forEach(l => l.onclick = () => task(l.dataset.t));
  }
  function task(t) {
    if (t.startsWith('go:')) return go(t.slice(3));
    switch (t) {
      case 'mkdir': return mkdir();
      case 'upload': return input.click();
      case 'newtxt': return newText();
      case 'rename': return rename(st.sel);
      case 'delete': return del(st.sel);
      case 'download': return Apps.download(st.sel);
      case 'sendmsn': return window.MSN.sendFilePick(st.sel);
      case 'sysinfo': return Apps.sysinfo();
      case 'storage': return Apps.control('storage');
      case 'control': return Apps.control();
      case 'net': return Apps.network();
      case 'bin': return Apps.bin();
    }
  }
  function status() {
    const u = XP.usage || { used: 0, quota: 0 };
    $('.sb1', el).textContent = st.sel && st.sel.shortcut ? 'Kısayol: ' + st.sel.name : st.sel && st.sel.id ? `Tür: ${Apps.typeName(st.sel)}${st.sel.is_folder ? '' : '  Boyut: ' + fmt(st.sel.size)}` : (st.loc === 'v:computer' ? '3 nesne' : st.items.length + ' nesne');
    $('.sb2', el).textContent = st.folderId !== null || st.loc === 'v:computer' || st.loc === 'v:c' ? fmt(Math.max(0, u.quota - u.used)) + ' boş alan' : '';
  }

  go(loc);
  return W;
};

/* ================================================================
   Geri Dönüşüm Kutusu
   ================================================================ */
Apps.emptyBin = async () => {
  if (!await XP.confirm("Geri Dönüşüm Kutusu'ndaki tüm öğeleri kalıcı olarak silmek istediğinizden emin misiniz?", 'Birden Çok Dosya Silmeyi Onayla')) return;
  try { const r = await XP.api('fs_empty'); XP.setUsage(r.usage); XP.emit('fs-changed'); XP.sound('ding'); } catch (e) { XP.error(e.message); }
};
Apps.bin = () => {
  let items = [], sel = null;
  const el = h(`<div class="ex">
    <div class="menubar"><span data-m="file">Dosya</span><span data-m="edit">Düzen</span><span data-m="help">Yardım</span></div>
    <div class="toolbar"><button class="tbtn" data-a="empty" type="button">${icon('delete', 24)}<span>Boşalt</span></button><button class="tbtn" data-a="restoreall" type="button">${icon('restore', 24)}<span>Tümünü geri yükle</span></button><span class="tsep"></span><button class="tbtn" data-a="restore" type="button">${icon('restore', 24)}<span>Geri yükle</span></button><button class="tbtn" data-a="purge" type="button">${icon('stop', 24)}<span>Kalıcı sil</span></button></div>
    <div class="addrbar"><span class="lbl">Adres</span><div class="addr-input">${icon('recycle_empty', 16)}<span>Geri Dönüşüm Kutusu</span></div></div>
    <div class="ex-main"><div class="taskpane"></div><div class="ex-files ex-list"></div></div>
    <div class="statusbar"><div class="sb1"></div><div class="sb2"></div></div></div>`);
  const files = $('.ex-files', el), pane = $('.taskpane', el);
  const off = XP.on('fs-changed', load);
  const W = WM.open({ id: 'bin', title: 'Geri Dönüşüm Kutusu', icon: 'recycle_empty', width: 680, height: 420, content: el, onClose: off });
  XP.menubar($('.menubar', el), {
    file: () => [{ label: 'Geri Dönüşüm Kutusunu Boşalt', icon: 'delete', disabled: !items.length, action: Apps.emptyBin }, { label: 'Geri Yükle', icon: 'restore', disabled: !sel, action: () => restore(sel) }, { label: 'Sil', disabled: !sel, action: () => purge(sel) }, { sep: true }, { label: 'Kapat', action: () => WM.close(W) }],
    edit: () => [{ label: 'Tüm öğeleri geri yükle', disabled: !items.length, action: restoreAll }],
    help: () => [{ label: 'Hakkında', action: () => Apps.about() }]
  });
  el.querySelector('.toolbar').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    ({ empty: Apps.emptyBin, restoreall: restoreAll, restore: () => restore(sel), purge: () => purge(sel) })[b.dataset.a]();
  });
  async function load() {
    try { const r = await XP.api('fs_bin'); items = r.items; XP.setUsage(r.usage); sel = sel && items.find(i => i.id === sel.id) || null; draw(); } catch (e) { XP.error(e.message); }
  }
  function draw() {
    WM.setTitle(W, 'Geri Dönüşüm Kutusu', items.length ? 'recycle_full' : 'recycle_empty');
    files.innerHTML = items.length ? `<div class="lst-h"><span>Ad</span><span>Özgün Konum</span><span>Boyut</span></div>` + items.map((it, i) =>
      `<div class="lst-r${sel === it ? ' sel' : ''}" data-i="${i}"><span>${icon(Apps.fileIcon(it), 16)} ${esc(it.name)}</span><span>${esc(it.orig)}</span><span>${fmt(it.size)}</span></div>`).join('')
      : '<div class="ex-empty">Geri Dönüşüm Kutusu boş.</div>';
    $$('.lst-r', files).forEach(r => {
      const it = items[+r.dataset.i];
      r.onclick = () => { sel = it; draw(); };
      XP.bindOpen(r, () => props(it));
      XP.bindContext(r, (e, x, y) => { sel = it; draw(); XP.menu(x, y, [{ label: 'Geri Yükle', bold: true, icon: 'restore', action: () => restore(it) }, { sep: true }, { label: 'Sil', icon: 'delete', action: () => purge(it) }, { sep: true }, { label: 'Özellikler', action: () => props(it) }]); });
    });
    $('[data-a=restore]', el).disabled = $('[data-a=purge]', el).disabled = !sel;
    $('[data-a=empty]', el).disabled = $('[data-a=restoreall]', el).disabled = !items.length;
    const total = items.reduce((s, i) => s + i.size, 0);
    $('.sb1', el).textContent = items.length + ' nesne';
    $('.sb2', el).textContent = fmt(total);
    if (XP.isMobile()) { pane.innerHTML = ''; return; }
    pane.innerHTML = `<div class="tp-group"><div class="tp-head">Geri Dönüşüm Kutusu Görevleri</div><div class="tp-body">
      <div class="tp-link" data-t="empty">${icon('delete', 16)}<span>Geri Dönüşüm Kutusunu boşalt</span></div>
      <div class="tp-link" data-t="all">${icon('restore', 16)}<span>Tüm öğeleri geri yükle</span></div>
      ${sel ? `<div class="tp-link" data-t="one">${icon('restore', 16)}<span>Bu öğeyi geri yükle</span></div>` : ''}</div></div>
      <div class="tp-group"><div class="tp-head">Diğer Yerler</div><div class="tp-body"><div class="tp-link" data-t="docs">${icon('my_docs', 16)}<span>Belgelerim</span></div><div class="tp-link" data-t="pc">${icon('computer', 16)}<span>Bilgisayarım</span></div></div></div>
      <div class="tp-group"><div class="tp-head">Ayrıntılar</div><div class="tp-body tp-det">${sel ? `<b>${esc(sel.name)}</b><br>Özgün konum: ${esc(sel.orig)}<br>Silinme: ${esc(sel.deleted)}<br>Boyut: ${fmt(sel.size)}` : '<b>Geri Dönüşüm Kutusu</b><br>Silinen dosyalar kalıcı olarak silinene kadar disk alanı kullanır.'}</div></div>`;
    $$('[data-t]', pane).forEach(l => l.onclick = () => ({ empty: Apps.emptyBin, all: restoreAll, one: () => restore(sel), docs: () => Apps.explorer('f:0'), pc: () => Apps.explorer('v:computer') })[l.dataset.t]());
  }
  async function restore(it) { if (!it) return; try { await XP.api('fs_restore', { id: it.id }); sel = null; XP.emit('fs-changed'); } catch (e) { XP.error(e.message); } }
  async function restoreAll() { for (const it of items.slice()) { try { await XP.api('fs_restore', { id: it.id }); } catch (e) {} } sel = null; XP.emit('fs-changed'); }
  async function purge(it) {
    if (!it || !await XP.confirm(`'${it.name}' öğesini kalıcı olarak silmek istediğinizden emin misiniz?`, 'Dosya Silmeyi Onayla')) return;
    try { const r = await XP.api('fs_purge', { id: it.id }); XP.setUsage(r.usage); sel = null; XP.emit('fs-changed'); } catch (e) { XP.error(e.message); }
  }
  function props(it) { XP.msgbox({ title: it.name + ' Özellikleri', icon: Apps.fileIcon(it), ding: false, html: `<table class="props"><tr><td>Ad:</td><td><b>${esc(it.name)}</b></td></tr><tr><td>Özgün konum:</td><td>${esc(it.orig)}</td></tr><tr><td>Silinme:</td><td>${esc(it.deleted)}</td></tr><tr><td>Boyut:</td><td>${fmt(it.size)}</td></tr></table>` }); }
  load();
  return W;
};

/* ================================================================
   Dosya seçici (Aç / Gönder iletişim kutusu)
   ================================================================ */
Apps.pickFile = ({ title = 'Aç', kinds = null, okText = 'Aç' } = {}) => new Promise(res => {
  let folder = 0, crumbs = [], items = [], sel = null, done = false;
  let root = 0;
  const el = h(`<div class="pick"><div class="addrbar"><span class="lbl">Konum:</span><div class="addr-input"><span class="at"></span></div><button class="tbtn" type="button" data-a="up" title="Üst klasör">${icon('up', 16)}</button><button class="tbtn" type="button" data-a="docs" title="Belgelerim">${icon('my_docs', 16)}</button><button class="tbtn" type="button" data-a="desk" title="Masaüstü">${icon('display', 16)}</button></div>
    <div class="ex-files pick-files"></div>
    <div class="pick-foot"><span class="pick-name"></span><button class="xbtn def" type="button" data-a="ok">${esc(okText)}</button><button class="xbtn" type="button" data-a="cancel">İptal</button></div></div>`);
  const W = WM.open({ title, icon: 'my_docs', width: 540, height: 400, content: el, onClose: () => { if (!done) res(null); } });
  const list = $('.pick-files', el);
  async function load(id) {
    try {
      const r = await XP.api('fs_list', { folder: id });
      folder = id; crumbs = r.crumbs; sel = null;
      items = r.items.filter(it => it.is_folder || !kinds || kinds.includes(Apps.kind(it.name)));
      draw();
    } catch (e) { XP.error(e.message); }
  }
  function draw() {
    $('.at', el).textContent = crumbs.length && crumbs[0].special === 'desktop' ? crumbs.map(c => c.name).join('\\') : 'Belgelerim' + (crumbs.length ? '\\' + crumbs.map(c => c.name).join('\\') : '');
    $('[data-a=up]', el).disabled = !folder || folder === XP.cfg.desktopId;
    list.innerHTML = items.length ? items.map((it, i) => `<div class="fitem${sel === it ? ' sel' : ''}" data-i="${i}">${icon(Apps.fileIcon(it), 48)}<span class="nm">${esc(it.name)}</span></div>`).join('') : '<div class="ex-empty">Uygun dosya yok.</div>';
    $('.pick-name', el).textContent = sel ? sel.name : '';
    $('[data-a=ok]', el).disabled = !sel;
    $$('.fitem', list).forEach(d => {
      const it = items[+d.dataset.i];
      d.onclick = () => { if (it.is_folder && XP.isTouch) return load(it.id); sel = it.is_folder ? null : it; if (!it.is_folder) draw(); };
      if (!XP.isTouch) d.ondblclick = () => it.is_folder ? load(it.id) : finish(it);
    });
  }
  const finish = it => { done = true; WM.close(W, true); res(it); };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    if (b.dataset.a === 'up') load(crumbs.length > 1 ? crumbs[crumbs.length - 2].id : 0);
    if (b.dataset.a === 'docs') load(0);
    if (b.dataset.a === 'desk') load(XP.cfg.desktopId);
    if (b.dataset.a === 'ok' && sel) finish(sel);
    if (b.dataset.a === 'cancel') WM.close(W);
  });
  load(0);
});

/* ================================================================
   Not Defteri
   ================================================================ */
Apps.notepad = async (file = null) => {
  if (file && file.id) { const ex = WM.wins.get('np-' + file.id); if (ex) { WM.restore(ex); WM.focus(ex); return ex; } }
  const st = { file, dirty: false, wrap: localStorage.getItem('np_wrap') !== '0' };
  const el = h(`<div class="np"><div class="menubar"><span data-m="file">Dosya</span><span data-m="edit">Düzen</span><span data-m="format">Biçim</span><span data-m="help">Yardım</span></div><textarea spellcheck="false"></textarea></div>`);
  const ta = $('textarea', el);
  ta.classList.toggle('nowrap', !st.wrap);
  const title = () => (st.file ? st.file.name : 'Adsız') + ' - Not Defteri';
  const W = WM.open({ id: file && file.id ? 'np-' + file.id : undefined, title: title(), icon: 'notepad', width: 560, height: 400, content: el,
    onBeforeClose: () => { if (!st.dirty) return true; askSave().then(ok => { if (ok) WM.close(W, true); }); return false; } });
  ta.addEventListener('input', () => { st.dirty = true; });
  ta.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
    if (e.key === 'F5') { e.preventDefault(); insert(new Date().toLocaleString('tr-TR')); }
  });
  const insert = s => { const a = ta.selectionStart, b = ta.selectionEnd; ta.setRangeText(s, a, b, 'end'); st.dirty = true; };
  async function askSave() {
    const i = await XP.msgbox({ icon: 'warning', title: 'Not Defteri', text: `${st.file ? st.file.name : 'Adsız'} dosyasındaki metin değiştirildi.\n\nDeğişiklikleri kaydetmek istiyor musunuz?`, buttons: ['Evet', 'Hayır', 'İptal'] });
    if (i === 0) return await save();
    return i === 1;
  }
  async function load(f) {
    try { ta.value = 'Yükleniyor...'; ta.disabled = true; const r = await XP.api('fs_read_text', { id: f.id }); st.file = r.item; ta.value = r.content; st.dirty = false; WM.setTitle(W, title()); }
    catch (e) { ta.value = ''; XP.error(e.message, 'Not Defteri'); }
    finally { ta.disabled = false; ta.focus(); }
  }
  async function save() {
    if (!st.file) return saveAs();
    try { const r = await XP.api('fs_save_text', { id: st.file.id, content: ta.value }); st.file = r.item; st.dirty = false; XP.setUsage(r.usage); XP.emit('fs-changed'); return true; }
    catch (e) { XP.error(e.message, 'Not Defteri'); return false; }
  }
  async function saveAs() {
    const n = await XP.prompt({ title: 'Farklı Kaydet', label: 'Dosya adı (Belgelerim klasörüne kaydedilir):', value: st.file ? st.file.name : 'Adsız.txt', icon: 'notepad', selectName: true });
    if (n === null) return false;
    try { const r = await XP.api('fs_save_text', { parent: st.file ? st.file.parent_id : 0, name: n, content: ta.value }); st.file = r.item; st.dirty = false; WM.setTitle(W, title()); XP.setUsage(r.usage); XP.emit('fs-changed'); return true; }
    catch (e) { XP.error(e.message, 'Not Defteri'); return false; }
  }
  XP.menubar($('.menubar', el), {
    file: () => [
      { label: 'Yeni', action: async () => { if (st.dirty && !await askSave()) return; st.file = null; ta.value = ''; st.dirty = false; WM.setTitle(W, title()); } },
      { label: 'Aç...', action: async () => { if (st.dirty && !await askSave()) return; const f = await Apps.pickFile({ title: 'Aç', kinds: ['text'] }); if (f) load(f); } },
      { label: 'Kaydet', action: save }, { label: 'Farklı Kaydet...', action: saveAs },
      { sep: true }, { label: 'İndir', disabled: !st.file, action: () => Apps.download(st.file) },
      { sep: true }, { label: 'Çıkış', action: () => WM.close(W) }],
    edit: () => [
      { label: 'Tümünü Seç', action: () => { ta.focus(); ta.select(); } },
      { label: 'Saat/Tarih   F5', action: () => insert(new Date().toLocaleString('tr-TR')) }],
    format: () => [{ label: 'Sözcük Kaydır', check: st.wrap, action: () => { st.wrap = !st.wrap; ta.classList.toggle('nowrap', !st.wrap); localStorage.setItem('np_wrap', st.wrap ? '1' : '0'); } }],
    help: () => [{ label: 'Not Defteri Hakkında', action: () => Apps.about('Not Defteri') }]
  });
  if (file) load(file); else setTimeout(() => ta.focus(), 50);
  return W;
};

/* ================================================================
   Resim ve Faks Görüntüleyicisi
   ================================================================ */
Apps.viewer = async file => {
  let list = [file], idx = 0, zoom = 1, rot = 0;
  const el = h(`<div class="iv"><div class="iv-stage"><img alt=""></div><div class="iv-bar">
    <button class="tbtn" data-a="prev" type="button" title="Önceki">${icon('back', 24)}</button><button class="tbtn" data-a="next" type="button" title="Sonraki">${icon('forward', 24)}</button><span class="tsep"></span>
    <button class="tbtn" data-a="zin" type="button" title="Yakınlaştır"><b>＋</b></button><button class="tbtn" data-a="zout" type="button" title="Uzaklaştır"><b>－</b></button><button class="tbtn" data-a="fit" type="button" title="En uygun boyut"><b>⤢</b></button>
    <button class="tbtn" data-a="rot" type="button" title="Saat yönünde döndür"><b>↻</b></button><span class="tsep"></span>
    <button class="tbtn" data-a="wall" type="button" title="Masaüstü arka planı yap">${icon('display', 24)}</button><button class="tbtn" data-a="dl" type="button" title="İndir">${icon('download', 24)}</button></div></div>`);
  const img = $('img', el);
  const W = WM.open({ title: file.name + ' - Windows Resim ve Faks Görüntüleyicisi', icon: 'image', width: 640, height: 500, content: el });
  const show = () => {
    const f = list[idx]; zoom = 1; rot = 0; apply();
    img.src = XP.apiUrl('fs_get', { id: f.id });
    WM.setTitle(W, f.name + ' - Windows Resim ve Faks Görüntüleyicisi');
  };
  const apply = () => { img.style.transform = `scale(${zoom}) rotate(${rot}deg)`; };
  el.querySelector('.iv-bar').addEventListener('click', e => {
    const a = (e.target.closest('[data-a]') || {}).dataset; if (!a || !a.a) return;
    if (a.a === 'prev' && list.length > 1) { idx = (idx - 1 + list.length) % list.length; show(); }
    if (a.a === 'next' && list.length > 1) { idx = (idx + 1) % list.length; show(); }
    if (a.a === 'zin') { zoom = Math.min(8, zoom * 1.25); apply(); }
    if (a.a === 'zout') { zoom = Math.max(.1, zoom / 1.25); apply(); }
    if (a.a === 'fit') { zoom = 1; apply(); }
    if (a.a === 'rot') { rot = (rot + 90) % 360; apply(); }
    if (a.a === 'wall') Apps.setWallpaper('file:' + list[idx].id);
    if (a.a === 'dl') Apps.download(list[idx]);
  });
  show();
  try {
    const r = await XP.api('fs_list', { folder: file.parent_id || 0 });
    const imgs = r.items.filter(i => !i.is_folder && Apps.kind(i.name) === 'image');
    const i = imgs.findIndex(x => x.id === file.id);
    if (i >= 0) { list = imgs; idx = i; }
  } catch (e) {}
  return W;
};

/* ================================================================
   Internet Explorer
   ================================================================ */
const IE_HOME = 'assets/ie/home.html';
Apps.ie = (url) => {
  const st = { hist: [], pos: -1 };
  const el = h(`<div class="ie">
    <div class="menubar"><span data-m="file">Dosya</span><span data-m="edit">Düzen</span><span data-m="view">Görünüm</span><span data-m="fav">Sık Kullanılanlar</span><span data-m="tools">Araçlar</span><span data-m="help">Yardım</span></div>
    <div class="toolbar">
      <button class="tbtn" data-a="back" type="button">${icon('back', 24)}<span>Geri</span></button>
      <button class="tbtn" data-a="fwd" type="button">${icon('forward', 24)}</button>
      <button class="tbtn" data-a="stop" type="button" title="Durdur">${icon('stop', 24)}</button>
      <button class="tbtn" data-a="reload" type="button" title="Yenile">${icon('refresh', 24)}</button>
      <button class="tbtn" data-a="home" type="button" title="Giriş Sayfası">${icon('home', 24)}</button>
      <span class="tsep"></span>
      <button class="tbtn" data-a="search" type="button">${icon('search', 24)}<span>Ara</span></button>
      <button class="tbtn" data-a="fav" type="button">${icon('fav', 24)}<span>Sık Kullanılanlar</span></button>
      <button class="tbtn" data-a="ext" type="button" title="Yeni sekmede aç">${icon('ie', 24)}</button>
    </div>
    <form class="addrbar"><span class="lbl">Adres</span><div class="addr-input">${icon('ie', 16)}<input name="u" autocomplete="off" autocapitalize="none" spellcheck="false"></div><button class="tbtn" type="submit">${icon('forward', 16)}<span>Git</span></button></form>
    <div class="ie-info" hidden>${icon('info', 16)}<span>Bu sayfa güvenli görüntüleme modunda açıldı; bazı etkileşimli bölümler (giriş, video, sepet) çalışmayabilir. Tam sürüm için <u>buraya tıklayıp yeni sekmede açın</u>.</span><b class="x">✕</b></div>
    <iframe referrerpolicy="no-referrer" allow="fullscreen; autoplay"></iframe>
    <div class="statusbar"><div class="sb1">Bitti</div><div>${icon('network', 16)} Internet</div></div></div>`);
  const fr = $('iframe', el), inp = $('input', el), info = $('.ie-info', el), sb = $('.sb1', el);
  const W = WM.open({ title: 'Internet Explorer', icon: 'ie', width: 820, height: 560, content: el, onClose: () => window.removeEventListener('message', onMsg) });
  // Çerçeveye izin veren bilinen adresler doğrudan, diğerleri güvenli aracı (proxy.php) üzerinden açılır
  const DIRECT = [/^https:\/\/www\.google\.[a-z.]+\/(search|webhp)\?.*igu=1/i, /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html/i];
  const useProxy = u => /^https?:/i.test(u) && !u.startsWith(location.origin) && localStorage.getItem('ie_direct') !== '1' && !DIRECT.some(r => r.test(u));
  const SB_SAFE = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals';
  const norm = u => {
    u = (u || '').trim();
    if (!u || u === 'about:home') return IE_HOME;
    if (/^https?:\/\//i.test(u) || u.startsWith('assets/') || /^[\w-]+\.php/.test(u)) return u;
    if (u.startsWith('//')) return 'https:' + u;
    if (/^[^\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(u)) return 'https://' + u;
    return 'https://www.google.com/search?igu=1&q=' + encodeURIComponent(u);
  };
  const show = u => u === IE_HOME ? 'about:home' : u;
  function nav(u, push = true) {
    u = norm(u);
    if (push) { st.hist = st.hist.slice(0, st.pos + 1); st.hist.push(u); st.pos = st.hist.length - 1; }
    inp.value = show(u);
    sb.textContent = 'Web sayfası açılıyor: ' + show(u);
    const px = useProxy(u);
    info.hidden = !px || st.infoClosed;
    // Aracı üzerinden gelen sayfa kesinlikle yalıtılır (allow-same-origin yok); kendi sayfalarımız normal
    fr.setAttribute('sandbox', SB_SAFE + (px ? '' : ' allow-same-origin'));
    fr.src = px ? 'proxy.php?u=' + encodeURIComponent(u) : u;
    WM.setTitle(W, show(u) + ' - Internet Explorer');
    upd();
  }
  const upd = () => { $('[data-a=back]', el).disabled = st.pos <= 0; $('[data-a=fwd]', el).disabled = st.pos >= st.hist.length - 1; };
  fr.addEventListener('load', () => {
    sb.textContent = 'Bitti';
    try { const t = fr.contentDocument && fr.contentDocument.title; if (t) WM.setTitle(W, t + ' - Internet Explorer'); } catch (e) {}
  });
  function onMsg(e) {
    if (e.source !== fr.contentWindow || !e.data) return;
    if (e.data.ieNav) nav(String(e.data.ieNav));
    if (e.data.ieTitle) WM.setTitle(W, String(e.data.ieTitle).slice(0, 120) + ' - Internet Explorer');
  }
  window.addEventListener('message', onMsg);
  $('form', el).addEventListener('submit', e => { e.preventDefault(); nav(inp.value); });
  info.addEventListener('click', e => { if (e.target.classList.contains('x')) { info.hidden = true; st.infoClosed = true; return; } window.open(st.hist[st.pos], '_blank', 'noopener'); });
  const FAV = [['Google', 'https://www.google.com/webhp?igu=1'], ['Vikipedi', 'https://tr.wikipedia.org'], ['OpenStreetMap', 'https://www.openstreetmap.org/export/embed.html?bbox=28.80,40.95,29.15,41.12&layer=mapnik'], ['Giriş Sayfası', 'about:home']];
  el.querySelector('.toolbar').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'back' && st.pos > 0) { st.pos--; nav(st.hist[st.pos], false); }
    if (a === 'fwd' && st.pos < st.hist.length - 1) { st.pos++; nav(st.hist[st.pos], false); }
    if (a === 'stop') { try { fr.contentWindow.stop(); } catch (x) {} sb.textContent = 'Durduruldu'; }
    if (a === 'reload') { const s = fr.src; fr.src = 'about:blank'; setTimeout(() => { fr.src = s; }, 30); }
    if (a === 'home') nav('about:home');
    if (a === 'search') { inp.value = ''; inp.focus(); }
    if (a === 'fav') { const r = b.getBoundingClientRect(); XP.menu(r.left, r.bottom, FAV.map(f => ({ label: f[0], icon: 'fav', action: () => nav(f[1]) }))); }
    if (a === 'ext') window.open(st.hist[st.pos] === IE_HOME ? IE_HOME : st.hist[st.pos], '_blank', 'noopener');
  });
  XP.menubar($('.menubar', el), {
    file: () => [{ label: 'Yeni Pencere', action: () => Apps.ie() }, { label: 'Yeni sekmede aç', action: () => window.open(st.hist[st.pos], '_blank', 'noopener') }, { sep: true }, { label: 'Kapat', action: () => WM.close(W) }],
    edit: () => [{ label: 'Adresi kopyala', action: () => navigator.clipboard && navigator.clipboard.writeText(inp.value) }],
    view: () => [{ label: 'Yenile', icon: 'refresh', action: () => nav(st.hist[st.pos], false) }],
    fav: () => FAV.map(f => ({ label: f[0], icon: 'fav', action: () => nav(f[1]) })),
    tools: () => [{ label: 'Uyumluluk modu (tüm siteleri aç)', check: localStorage.getItem('ie_direct') !== '1', action: () => { localStorage.setItem('ie_direct', localStorage.getItem('ie_direct') === '1' ? '0' : '1'); nav(st.hist[st.pos], false); } },
      { label: 'Internet Seçenekleri', icon: 'control_panel', action: () => Apps.control('network') }],
    help: () => [{ label: 'Internet Explorer Hakkında', action: () => Apps.about('Internet Explorer') }]
  });
  nav(url || 'about:home');
  return W;
};

/* ================================================================
   Windows Media Player
   ================================================================ */
Apps.wmp = (opt = {}) => {
  const ex = WM.wins.get('wmp');
  if (ex) { WM.restore(ex); WM.focus(ex); if (opt.play) ex.player.add([opt.play], true); return ex; }
  const st = { list: [], idx: -1, shuffle: false, repeat: false, viz: null, an: null };
  const el = h(`<div class="wmp">
    <div class="wmp-top"><span>Windows Media Player</span><span class="wmp-now"></span></div>
    <div class="wmp-main">
      <div class="wmp-nav"><div data-v="now" class="on">Şimdi Çalınan</div><div data-v="lib">Kitaplık</div><div data-v="open">Dosya Aç...</div><div data-v="docs">Müziğim</div></div>
      <div class="wmp-stage"><canvas></canvas><video playsinline preload="metadata"></video><div class="wmp-lib" hidden></div></div>
      <div class="wmp-pl"><div class="pl-h">Çalma Listesi</div><div class="pl-list"></div></div>
    </div>
    <div class="wmp-ctrl"><input type="range" class="seek" min="0" max="1000" value="0">
      <div class="wmp-btns">
        <button type="button" class="wb big" data-a="play" title="Çal">▶</button><button type="button" class="wb" data-a="stop" title="Durdur">■</button>
        <button type="button" class="wb" data-a="prev" title="Önceki">⏮</button><button type="button" class="wb" data-a="next" title="Sonraki">⏭</button>
        <button type="button" class="wb" data-a="mute" title="Sessiz">🔊</button><input type="range" class="vol" min="0" max="100" value="80">
        <span class="time">00:00 / 00:00</span>
        <button type="button" class="wb sm" data-a="shuffle" title="Karıştır">🔀</button><button type="button" class="wb sm" data-a="repeat" title="Yinele">🔁</button><button type="button" class="wb sm" data-a="pl" title="Çalma listesi">☰</button>
      </div></div></div>`);
  const v = $('video', el), cv = $('canvas', el), lib = $('.wmp-lib', el), plist = $('.pl-list', el);
  const W = WM.open({ id: 'wmp', title: 'Windows Media Player', icon: 'wmp', width: 760, height: 470, content: el, onClose: () => { v.pause(); v.removeAttribute('src'); v.load(); cancelAnimationFrame(st.viz); } });
  const t2 = s => { s = Math.floor(s || 0); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  v.volume = .8;

  function drawList() {
    plist.innerHTML = st.list.length ? st.list.map((f, i) => `<div class="${i === st.idx ? 'on' : ''}" data-i="${i}">${i + 1}. ${esc(f.name)}</div>`).join('') : '<div class="pl-empty">Çalma listesi boş.<br>Kitaplık veya "Dosya Aç" ile ekleyin.</div>';
    $$('[data-i]', plist).forEach(d => {
      d.onclick = () => play(+d.dataset.i);
      XP.bindContext(d, (e, x, y) => XP.menu(x, y, [{ label: 'Çal', bold: true, action: () => play(+d.dataset.i) }, { label: 'Listeden kaldır', action: () => { const i = +d.dataset.i; st.list.splice(i, 1); if (i < st.idx) st.idx--; else if (i === st.idx) { st.idx = -1; v.pause(); } drawList(); } }]));
    });
  }
  function add(files, playNow) {
    const start = st.list.length;
    files.forEach(f => { if (!st.list.some(x => x.id === f.id)) st.list.push(f); });
    drawList();
    if (playNow) play(st.list.findIndex(x => x.id === files[0].id));
    else if (st.idx < 0 && st.list.length > start) play(start);
  }
  function play(i) {
    if (i < 0 || i >= st.list.length) return;
    st.idx = i;
    const f = st.list[i];
    const isVideo = Apps.kind(f.name) === 'video';
    el.classList.toggle('video', isVideo);
    v.src = XP.apiUrl('fs_get', { id: f.id });
    initViz();
    v.play().catch(() => {});
    $('.wmp-now', el).textContent = f.name;
    WM.setTitle(W, f.name + ' - Windows Media Player');
    view('now'); drawList();
  }
  function next(d = 1) {
    if (!st.list.length) return;
    if (st.shuffle) return play(Math.floor(Math.random() * st.list.length));
    let i = st.idx + d;
    if (i >= st.list.length) { if (!st.repeat) { v.pause(); return; } i = 0; }
    if (i < 0) i = st.list.length - 1;
    play(i);
  }
  function initViz() {
    if (st.an) return;
    const ctx = XP.getAudio(); if (!ctx) return;
    try { const src = ctx.createMediaElementSource(v); st.an = ctx.createAnalyser(); st.an.fftSize = 128; src.connect(st.an); st.an.connect(ctx.destination); } catch (e) { st.an = null; return; }
    const g = cv.getContext('2d'), data = new Uint8Array(st.an.frequencyBinCount);
    const loop = () => {
      st.viz = requestAnimationFrame(loop);
      if (el.classList.contains('video') || lib.hidden === false) return;
      const w = cv.width = cv.clientWidth, hh = cv.height = cv.clientHeight;
      st.an.getByteFrequencyData(data);
      g.fillStyle = '#000'; g.fillRect(0, 0, w, hh);
      const n = data.length, bw = w / n;
      for (let i = 0; i < n; i++) {
        const val = data[i] / 255, bh = val * hh * .9;
        const grd = g.createLinearGradient(0, hh, 0, hh - bh);
        grd.addColorStop(0, '#1a5cff'); grd.addColorStop(.6, '#38d0ff'); grd.addColorStop(1, '#b8ff6a');
        g.fillStyle = grd; g.fillRect(i * bw + 1, hh - bh, bw - 2, bh);
      }
    };
    loop();
  }
  async function view(name) {
    $$('.wmp-nav div', el).forEach(d => d.classList.toggle('on', d.dataset.v === name));
    lib.hidden = name !== 'lib';
    if (name === 'lib') {
      lib.innerHTML = '<div class="lib-h">Yükleniyor...</div>';
      try {
        const r = await XP.api('fs_media');
        lib.innerHTML = `<div class="lib-h">Tüm Müzik ve Videolar (${r.items.length}) ${r.items.length ? '<button class="xbtn" type="button" data-all>Tümünü çal</button>' : ''}</div>` +
          (r.items.length ? r.items.map((f, i) => `<div class="lib-r" data-i="${i}">${icon(Apps.fileIcon(f), 16)} <span>${esc(f.name)}</span><small>${fmt(f.size)}</small></div>`).join('') : '<div class="pl-empty">Belgelerim klasörünüzde müzik veya video yok.<br>MP3, WAV, OGG, M4A, MP4 veya WEBM dosyalarını yükleyin.</div>');
        $$('.lib-r', lib).forEach(d => { d.onclick = () => add([r.items[+d.dataset.i]], true); });
        const all = $('[data-all]', lib); if (all) all.onclick = () => { st.list = []; st.idx = -1; add(r.items, true); };
      } catch (e) { lib.innerHTML = '<div class="pl-empty">' + esc(e.message) + '</div>'; }
    }
  }
  $('.wmp-nav', el).addEventListener('click', async e => {
    const d = e.target.closest('[data-v]'); if (!d) return;
    if (d.dataset.v === 'open') { const f = await Apps.pickFile({ title: 'Aç', kinds: ['audio', 'video'] }); if (f) add([f], true); return; }
    if (d.dataset.v === 'docs') { Apps.openNamedFolder('Müziğim'); return; }
    view(d.dataset.v);
  });
  $('.wmp-btns', el).addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    switch (b.dataset.a) {
      case 'play': if (st.idx < 0) { st.list.length ? play(0) : view('lib'); } else v.paused ? v.play() : v.pause(); break;
      case 'stop': v.pause(); v.currentTime = 0; break;
      case 'prev': v.currentTime > 3 ? v.currentTime = 0 : next(-1); break;
      case 'next': next(1); break;
      case 'mute': v.muted = !v.muted; b.textContent = v.muted ? '🔇' : '🔊'; break;
      case 'shuffle': st.shuffle = !st.shuffle; b.classList.toggle('on', st.shuffle); break;
      case 'repeat': st.repeat = !st.repeat; b.classList.toggle('on', st.repeat); break;
      case 'pl': el.classList.toggle('nopl'); break;
    }
  });
  const seek = $('.seek', el);
  v.addEventListener('play', () => { $('[data-a=play]', el).textContent = '❚❚'; });
  v.addEventListener('pause', () => { $('[data-a=play]', el).textContent = '▶'; });
  v.addEventListener('timeupdate', () => { if (v.duration) seek.value = v.currentTime / v.duration * 1000; $('.time', el).textContent = t2(v.currentTime) + ' / ' + t2(v.duration); });
  v.addEventListener('ended', () => next(1));
  v.addEventListener('error', () => { if (st.idx >= 0) XP.msgbox({ icon: 'error', title: 'Windows Media Player', text: `"${st.list[st.idx].name}" çalınamıyor.\n\nBu dosya biçimi tarayıcınız tarafından desteklenmiyor olabilir.` }); });
  seek.addEventListener('input', () => { if (v.duration) v.currentTime = seek.value / 1000 * v.duration; });
  $('.vol', el).addEventListener('input', e => { v.volume = e.target.value / 100; });
  v.addEventListener('click', () => { v.paused ? v.play() : v.pause(); });
  W.player = { add };
  drawList();
  if (opt.play) add([opt.play], true); else view('lib');
  return W;
};

/* ================================================================
   Hesap Makinesi
   ================================================================ */
Apps.calc = () => {
  const ex = WM.wins.get('calc'); if (ex) { WM.restore(ex); WM.focus(ex); return ex; }
  let cur = '0', acc = null, op = null, fresh = true, mem = 0;
  const keys = [['MC', 'mc', 'r'], ['7'], ['8'], ['9'], ['/', '/', 'o'], ['sqrt', 'sqrt', 'b'],
    ['MR', 'mr', 'r'], ['4'], ['5'], ['6'], ['*', '*', 'o'], ['%', '%', 'b'],
    ['MS', 'ms', 'r'], ['1'], ['2'], ['3'], ['-', '-', 'o'], ['1/x', 'inv', 'b'],
    ['M+', 'm+', 'r'], ['0'], ['+/-', 'neg', 'b'], [',', '.', 'b'], ['+', '+', 'o'], ['=', '=', 'o']];
  const el = h(`<div class="calc"><div class="menubar"><span data-m="edit">Düzen</span><span data-m="view">Görünüm</span><span data-m="help">Yardım</span></div>
    <input class="calc-disp" readonly value="0,">
    <div class="calc-top"><span class="calc-mem"></span><button type="button" data-k="back" class="o">Geri Al</button><button type="button" data-k="ce" class="o">CE</button><button type="button" data-k="c" class="o">C</button></div>
    <div class="calc-grid">${keys.map(k => `<button type="button" data-k="${esc(k[1] || k[0])}" class="${k[2] || 'n'}">${esc(k[0])}</button>`).join('')}</div></div>`);
  const W = WM.open({ id: 'calc', title: 'Hesap Makinesi', icon: 'calc', width: 300, height: 'auto', content: el, small: true, maximizable: false, resizable: false });
  const disp = $('.calc-disp', el);
  const show = () => { let s = cur; if (!s.includes('.')) s += '.'; disp.value = s.replace('.', ','); $('.calc-mem', el).textContent = mem ? 'M' : ''; };
  const num = () => parseFloat(cur) || 0;
  const out = n => { if (!isFinite(n)) { cur = '0'; disp.value = 'Sıfıra bölünemez.'; fresh = true; return false; } cur = String(+n.toPrecision(14)); return true; };
  const calc = () => { if (op === null || acc === null) return; const b = num(); const r = { '+': acc + b, '-': acc - b, '*': acc * b, '/': b === 0 ? Infinity : acc / b }[op]; if (out(r)) show(); acc = null; op = null; };
  function press(k) {
    if (/^[0-9]$/.test(k)) { cur = fresh || cur === '0' ? k : (cur.length < 16 ? cur + k : cur); fresh = false; }
    else if (k === '.') { if (fresh) { cur = '0.'; fresh = false; } else if (!cur.includes('.')) cur += '.'; }
    else if ('+-*/'.includes(k)) { if (op && !fresh) calc(); acc = num(); op = k; fresh = true; }
    else if (k === '=') { calc(); fresh = true; }
    else if (k === 'c') { cur = '0'; acc = null; op = null; fresh = true; }
    else if (k === 'ce') { cur = '0'; fresh = true; }
    else if (k === 'back') { if (!fresh) cur = cur.length > 1 ? cur.slice(0, -1) : '0'; }
    else if (k === 'neg') { cur = String(-num()); }
    else if (k === 'sqrt') { if (num() < 0) { disp.value = 'Geçersiz giriş.'; fresh = true; return; } out(Math.sqrt(num())); fresh = true; }
    else if (k === 'inv') { if (!out(1 / num())) return; fresh = true; }
    else if (k === '%') { out(acc !== null ? acc * num() / 100 : 0); fresh = true; }
    else if (k === 'mc') mem = 0; else if (k === 'mr') { cur = String(mem); fresh = true; } else if (k === 'ms') mem = num(); else if (k === 'm+') mem += num();
    if (disp.value.indexOf('bölünemez') < 0 || /^[0-9.c]/.test(k)) show();
  }
  el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); });
  el.tabIndex = 0;
  el.addEventListener('keydown', e => {
    const m = { Enter: '=', Escape: 'c', Backspace: 'back', Delete: 'ce', ',': '.' }[e.key] || e.key;
    if (/^[0-9.+\-*/=]$/.test(m) || ['c', 'back', 'ce'].includes(m)) { e.preventDefault(); press(m); }
  });
  XP.menubar($('.menubar', el), {
    edit: () => [{ label: 'Kopyala', action: () => navigator.clipboard && navigator.clipboard.writeText(disp.value.replace(/,$/, '')) }],
    view: () => [{ label: 'Standart', check: true }],
    help: () => [{ label: 'Hesap Makinesi Hakkında', action: () => Apps.about('Hesap Makinesi') }]
  });
  setTimeout(() => el.focus(), 50);
  return W;
};

/* ================================================================
   Mayın Tarlası
   ================================================================ */
Apps.mines = () => {
  const ex = WM.wins.get('mines'); if (ex) { WM.restore(ex); WM.focus(ex); return ex; }
  const LV = { b: [9, 9, 10], o: [16, 16, 40] };
  let lv = 'b', R, Cn, M, grid, over, started, flags, opened, timer, secs;
  const el = h(`<div class="mines"><div class="menubar"><span data-m="game">Oyun</span><span data-m="help">Yardım</span></div>
    <div class="mn-board"><div class="mn-top"><div class="mn-led mn-left">010</div><button type="button" class="mn-face">🙂</button><div class="mn-led mn-time">000</div></div><div class="mn-grid"></div></div></div>`);
  const W = WM.open({ id: 'mines', title: 'Mayın Tarlası', icon: 'minesweeper', width: 200, height: 'auto', content: el, small: true, maximizable: false, resizable: false, onClose: () => clearInterval(timer) });
  const gridEl = $('.mn-grid', el), face = $('.mn-face', el);
  const led = n => String(Math.max(-99, Math.min(999, n))).padStart(3, '0');
  function reset() {
    [R, Cn, M] = LV[lv];
    clearInterval(timer); secs = 0; over = false; started = false; flags = 0; opened = 0;
    grid = Array.from({ length: R * Cn }, () => ({ m: 0, n: 0, o: 0, f: 0 }));
    gridEl.style.gridTemplateColumns = `repeat(${Cn}, 16px)`;
    gridEl.innerHTML = grid.map((_, i) => `<button type="button" class="mc" data-i="${i}"></button>`).join('');
    face.textContent = '🙂';
    $('.mn-left', el).textContent = led(M); $('.mn-time', el).textContent = led(0);
    W.el.style.width = (Cn * 16 + 34) + 'px';
  }
  const nb = i => { const r = Math.floor(i / Cn), c = i % Cn, out = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < R && cc >= 0 && cc < Cn) out.push(rr * Cn + cc); } return out; };
  function plant(safe) {
    const avoid = new Set([safe, ...nb(safe)]);
    let n = 0;
    while (n < M) { const i = Math.floor(Math.random() * R * Cn); if (!grid[i].m && !avoid.has(i)) { grid[i].m = 1; n++; } }
    grid.forEach((c, i) => { c.n = nb(i).filter(j => grid[j].m).length; });
    started = true;
    timer = setInterval(() => { secs++; $('.mn-time', el).textContent = led(secs); }, 1000);
  }
  const cell = i => gridEl.children[i];
  function open(i) {
    const c = grid[i]; if (c.o || c.f) return;
    c.o = 1; opened++;
    const b = cell(i); b.classList.add('op');
    if (c.m) { b.classList.add('boom'); b.textContent = '💣'; return lose(); }
    if (c.n) { b.textContent = c.n; b.classList.add('n' + c.n); }
    else nb(i).forEach(open);
  }
  function lose() {
    over = true; clearInterval(timer); face.textContent = '😵'; XP.sound('error');
    grid.forEach((c, i) => { if (c.m && !c.o && !c.f) { cell(i).classList.add('op'); cell(i).textContent = '💣'; } if (!c.m && c.f) cell(i).textContent = '❌'; });
  }
  function check() {
    if (opened === R * Cn - M && !over) {
      over = true; clearInterval(timer); face.textContent = '😎';
      grid.forEach((c, i) => { if (c.m) { c.f = 1; cell(i).textContent = '🚩'; } });
      $('.mn-left', el).textContent = led(0);
      setTimeout(() => XP.alert(`Tebrikler! Oyunu ${secs} saniyede kazandınız.`, 'Mayın Tarlası', 'info'), 200);
    }
  }
  function flag(i) {
    const c = grid[i]; if (over || c.o) return;
    c.f = c.f ? 0 : 1; flags += c.f ? 1 : -1;
    cell(i).textContent = c.f ? '🚩' : '';
    $('.mn-left', el).textContent = led(M - flags);
  }
  gridEl.addEventListener('click', e => {
    const b = e.target.closest('.mc'); if (!b || over || b._lp) { if (b) b._lp = false; return; }
    const i = +b.dataset.i;
    if (!started) plant(i);
    const c = grid[i];
    if (c.o && c.n) { // akor: çevredeki bayraklar tamamsa aç
      const ns = nb(i); if (ns.filter(j => grid[j].f).length === c.n) ns.forEach(open);
    } else open(i);
    check();
  });
  gridEl.addEventListener('contextmenu', e => { e.preventDefault(); const b = e.target.closest('.mc'); if (b) flag(+b.dataset.i); });
  let lpT = null;
  gridEl.addEventListener('touchstart', e => { const b = e.target.closest('.mc'); if (!b) return; lpT = setTimeout(() => { b._lp = true; flag(+b.dataset.i); if (navigator.vibrate) navigator.vibrate(30); }, 450); }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach(t => gridEl.addEventListener(t, () => clearTimeout(lpT), { passive: true }));
  gridEl.addEventListener('pointerdown', () => { if (!over) face.textContent = '😮'; });
  document.addEventListener('pointerup', () => { if (!over && face.isConnected) face.textContent = '🙂'; });
  face.onclick = reset;
  XP.menubar($('.menubar', el), {
    game: () => [{ label: 'Yeni   F2', action: reset }, { sep: true }, { label: 'Başlangıç', check: lv === 'b', action: () => { lv = 'b'; reset(); } }, { label: 'Orta', check: lv === 'o', action: () => { lv = 'o'; reset(); } }, { sep: true }, { label: 'Çıkış', action: () => WM.close(W) }],
    help: () => [{ label: 'Nasıl oynanır?', action: () => XP.alert('Mayın olmayan tüm kareleri açın.\nSayılar, o karenin çevresindeki mayın sayısını gösterir.\nSağ tıklayarak (dokunmatikte basılı tutarak) bayrak koyun.', 'Mayın Tarlası') }]
  });
  reset();
  return W;
};

/* ================================================================
   Denetim Masası
   ================================================================ */
Apps.control = (page) => {
  let W = WM.wins.get('control');
  if (!W) {
    const el = h(`<div class="ex cp"><div class="toolbar"><button class="tbtn" data-a="home" type="button">${icon('back', 24)}<span>Geri</span></button><span class="tsep"></span><span class="cp-title"></span></div>
      <div class="ex-main"><div class="taskpane"><div class="tp-group"><div class="tp-head">Denetim Masası</div><div class="tp-body"><div class="tp-link" data-p="home">${icon('control_panel', 16)}<span>Kategori Görünümü</span></div></div></div>
      <div class="tp-group"><div class="tp-head">Ayrıca Bkz.</div><div class="tp-body"><div class="tp-link" data-p="help">${icon('help', 16)}<span>Yardım ve Destek</span></div><div class="tp-link" data-p="msn">${icon('msn', 16)}<span>MSN Messenger</span></div></div></div></div>
      <div class="cp-body"></div></div></div>`);
    W = WM.open({ id: 'control', title: 'Denetim Masası', icon: 'control_panel', width: 700, height: 500, content: el });
    W.go = p => renderCp(W, p);
    el.querySelector('[data-a=home]').onclick = () => W.go('home');
    $$('[data-p]', el).forEach(l => l.onclick = () => l.dataset.p === 'help' ? Apps.help() : l.dataset.p === 'msn' ? window.MSN.open() : W.go(l.dataset.p));
  } else { WM.restore(W); WM.focus(W); }
  W.go(page || 'home');
  return W;
};
function renderCp(W, p) {
  const body = $('.cp-body', W.el);
  const title = { home: 'Bir kategori seçin', display: 'Görünüm ve Temalar', account: 'Kullanıcı Hesapları', storage: 'Depolama ve Disk Alanı', sound: 'Ses ve Ses Aygıtları', network: 'Ağ ve Internet Bağlantıları' }[p] || '';
  $('.cp-title', W.el).textContent = title;
  $('[data-a=home]', W.el).disabled = p === 'home';
  WM.setTitle(W, p === 'home' ? 'Denetim Masası' : title, 'control_panel');
  if (p === 'home') {
    const cats = [['display', 'display', 'Görünüm ve Temalar', 'Masaüstü arka planını değiştirin'], ['account', 'user', 'Kullanıcı Hesapları', 'Ad, resim ve parola'], ['storage', 'storage', 'Depolama ve Disk Alanı', 'Kullanım ve ek kapasite'],
      ['sound', 'sound', 'Ses ve Ses Aygıtları', 'Sistem seslerini açın/kapatın'], ['network', 'network', 'Ağ ve Internet Bağlantıları', 'Bağlantı durumu'], ['msn', 'msn', 'MSN Messenger', 'Durum ve kişiler']];
    body.innerHTML = `<h2 class="cp-h">Bir kategori seçin</h2><div class="cp-cats">${cats.map(c => `<div class="cp-cat" data-c="${c[0]}">${icon(c[1], 48)}<div><b>${c[2]}</b><small>${c[3]}</small></div></div>`).join('')}</div>`;
    $$('.cp-cat', body).forEach(c => c.onclick = () => c.dataset.c === 'msn' ? window.MSN.open() : c.dataset.c === 'network' ? Apps.network() : W.go(c.dataset.c));
    return;
  }
  if (p === 'display') {
    const colors = ['#004e98', '#3a6ea5', '#5a7edc', '#008080', '#245edb', '#2f4f4f', '#000000', '#6b2c91', '#7a4b1f', '#a52a2a', '#2e8b57', '#808080'];
    body.innerHTML = `<h2 class="cp-h">Masaüstü arka planı</h2><div class="cp-mon"><div class="cp-scr"></div></div>
      <h4>Düz renkler</h4><div class="cp-sw">${colors.map(c => `<span data-w="color:${c}" style="background:${c}" title="${c}"></span>`).join('')}<label class="cp-cust">Özel: <input type="color" value="#004e98"></label></div>
      <h4>Duvar kağıtları</h4><div class="cp-walls"><small>Yükleniyor...</small></div>
      <h4>Kendi resminiz</h4><button class="xbtn" type="button" data-pick>${icon('my_pics', 16)} Resimlerim'den seç...</button>`;
    const scr = $('.cp-scr', body);
    const preview = v => { scr.style.background = v.startsWith('color:') ? v.slice(6) : `#004e98 center/cover url("${v.startsWith('server:') ? 'assets/wallpapers/' + encodeURIComponent(v.slice(7)) : XP.apiUrl('fs_get', { id: v.slice(5) })}")`; };
    preview(U.wallpaper);
    const set = v => { preview(v); Apps.setWallpaper(v); };
    $$('[data-w]', body).forEach(s => s.onclick = () => set(s.dataset.w));
    $('input[type=color]', body).onchange = e => set('color:' + e.target.value);
    $('[data-pick]', body).onclick = async () => { const f = await Apps.pickFile({ title: 'Arka plan resmi seçin', kinds: ['image'], okText: 'Seç' }); if (f) set('file:' + f.id); };
    XP.api('server_wallpapers').then(r => {
      const box = $('.cp-walls', body);
      box.innerHTML = r.items.length ? r.items.map(n => `<span data-w="server:${esc(n)}" title="${esc(n)}" style="background-image:url('assets/wallpapers/${encodeURIComponent(n)}')"></span>`).join('') : '<small>Sunucuda duvar kağıdı yok. Yönetici <b>assets/wallpapers/</b> klasörüne JPG/PNG ekleyebilir.</small>';
      $$('[data-w]', box).forEach(s => s.onclick = () => set(s.dataset.w));
    }).catch(() => {});
    return;
  }
  if (p === 'account') {
    body.innerHTML = `<h2 class="cp-h">Hesabınız</h2>
      <div class="cp-acc"><img class="cp-av" alt="" src="${esc(U.avatar)}"><div><b class="cp-dn"></b><br><span>${esc(U.email)}</span><br><small>Kullanıcı adı: ${esc(U.username)}</small><br><br>
      <label class="xbtn">${icon('my_pics', 16)} Resmimi değiştir<input type="file" accept="image/*" hidden></label></div></div>
      <fieldset><legend>Görünen ad ve kişisel ileti</legend><div class="cp-f"><label>Görünen ad<input name="dn" maxlength="64"></label><label>Kişisel ileti<input name="pm" maxlength="128"></label><button class="xbtn" type="button" data-save>Kaydet</button></div></fieldset>
      <fieldset><legend>Parolamı değiştir</legend><div class="cp-f"><label>Geçerli parola<input type="password" name="old" autocomplete="current-password"></label><label>Yeni parola<input type="password" name="new" autocomplete="new-password"></label><label>Yeni parola (tekrar)<input type="password" name="new2" autocomplete="new-password"></label><button class="xbtn" type="button" data-pass>Parolayı değiştir</button></div></fieldset>`;
    const M = window.MSN;
    $('.cp-dn', body).textContent = M.me.display_name;
    $('[name=dn]', body).value = M.me.display_name; $('[name=pm]', body).value = M.me.personal_msg || '';
    $('input[type=file]', body).onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const fd = new FormData(); fd.append('avatar', f);
      try { const r = await XP.api('upload_avatar', fd); M.setAvatar(r.avatar); $('.cp-av', body).src = r.avatar; } catch (x) { XP.error(x.message); }
    };
    $('[data-save]', body).onclick = async () => {
      try { await M.setProfile({ display_name: $('[name=dn]', body).value, personal_msg: $('[name=pm]', body).value }); $('.cp-dn', body).textContent = M.me.display_name; XP.alert('Bilgileriniz kaydedildi.', 'Kullanıcı Hesapları'); } catch (x) { XP.error(x.message); }
    };
    $('[data-pass]', body).onclick = async () => {
      const o = $('[name=old]', body).value, n = $('[name=new]', body).value, n2 = $('[name=new2]', body).value;
      if (n !== n2) return XP.error('Yeni parolalar eşleşmiyor.');
      try { const r = await XP.api('change_password', { old: o, new: n }); $$('input[type=password]', body).forEach(i => { i.value = ''; }); XP.alert(r.message, 'Kullanıcı Hesapları'); } catch (x) { XP.error(x.message); }
    };
    return;
  }
  if (p === 'storage') {
    const draw = () => {
      const u = XP.usage || { used: 0, quota: 1, bin: 0 };
      const pct = Math.min(100, u.used / Math.max(1, u.quota) * 100);
      body.innerHTML = `<h2 class="cp-h">Yerel Disk (C:)</h2>
        <div class="cp-store"><div class="pie big" style="--p:${pct.toFixed(1)}"></div><div><table class="props"><tr><td><span class="sw used"></span>Kullanılan:</td><td><b>${fmt(u.used)}</b></td></tr><tr><td><span class="sw free"></span>Boş:</td><td><b>${fmt(Math.max(0, u.quota - u.used))}</b></td></tr><tr><td>Kapasite:</td><td><b>${fmt(u.quota)}</b></td></tr><tr><td>Geri Dönüşüm Kutusu:</td><td>${u.bin} öğe ${u.bin ? '<a href="#" data-empty>(boşalt)</a>' : ''}</td></tr></table>
        <div class="capbar wide${pct > 90 ? ' full' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div><small>%${pct.toFixed(1).replace('.', ',')} dolu</small></div></div>
        <h4>Ek kapasite paketleri</h4><div class="cp-pk">${(XP.cfg.packages || []).map(k => `<div class="pk">${icon('storage', 32)}<b>${esc(k.label)}</b>${k.price ? `<span>${esc(k.price)}</span>` : ''}<button class="xbtn" type="button" data-pk="${esc(k.id)}">Talep et</button></div>`).join('')}</div>
        <small>Talebiniz yönetici onayından sonra diskinize eklenir ve e-posta ile bilgilendirilirsiniz.</small>
        <h4>Taleplerim</h4><div class="cp-reqs"><small>Yükleniyor...</small></div>`;
      $$('[data-pk]', body).forEach(b => b.onclick = async () => {
        if (!await XP.confirm(`${b.parentNode.querySelector('b').textContent} ek kapasite talep edilsin mi?`, 'Ek Kapasite', 'storage')) return;
        try { const r = await XP.api('quota_request', { pkg: b.dataset.pk }); XP.alert(r.message, 'Ek Kapasite', 'storage'); reqs(); } catch (x) { XP.error(x.message); }
      });
      const em = $('[data-empty]', body); if (em) em.onclick = e => { e.preventDefault(); Apps.emptyBin(); };
      reqs();
    };
    const reqs = () => XP.api('quota_requests').then(r => {
      const box = $('.cp-reqs', body); if (!box) return;
      const S = { pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi' };
      box.innerHTML = r.items.length ? '<table class="props">' + r.items.map(q => `<tr><td>${esc(q.label)}</td><td class="st-${esc(q.status)}">${S[q.status] || esc(q.status)}</td><td><small>${esc(q.created_at)}</small></td></tr>`).join('') + '</table>' : '<small>Henüz talebiniz yok.</small>';
    }).catch(() => {});
    XP.api('usage').then(r => { XP.setUsage(r.usage); draw(); }).catch(draw);
    return;
  }
  if (p === 'sound') {
    body.innerHTML = `<h2 class="cp-h">Sesler</h2><label class="cp-chk"><input type="checkbox" ${+U.sound_on ? 'checked' : ''}> Sistem ve Messenger seslerini çal</label>
      <h4>Sesleri dinle</h4><div class="cp-snd">${[['startup', 'Windows Başlangıç'], ['logoff', 'Oturumu Kapat'], ['message', 'Yeni anlık ileti'], ['online', 'Kişi oturum açtı'], ['nudge', 'Titreşim'], ['error', 'Kritik Durdurma']].map(s => `<button class="xbtn" type="button" data-s="${s[0]}">▶ ${s[1]}</button>`).join('')}</div>
      <p><small>Yönetici <b>assets/sounds/</b> klasörüne startup.mp3, message.mp3, online.mp3, nudge.mp3 gibi dosyalar koyarsa bunlar kullanılır.</small></p>`;
    $('input', body).onchange = e => { U.sound_on = e.target.checked ? 1 : 0; XP.api('set_sound', { on: U.sound_on }).catch(() => {}); XP.emit('sound-changed'); };
    $$('[data-s]', body).forEach(b => b.onclick = () => { const o = U.sound_on; U.sound_on = 1; XP.sound(b.dataset.s); U.sound_on = o; });
  }
}

/* ================================================================
   Ağ Bağlantısı Durumu
   ================================================================ */
Apps.network = () => {
  const ex = WM.wins.get('net'); if (ex) { WM.restore(ex); WM.focus(ex); return ex; }
  const el = h(`<div class="net"><div class="net-tabs"><span class="on">Genel</span><span>Destek</span></div><div class="net-body">
    <fieldset><legend>Bağlantı</legend><table class="props"><tr><td>Durum:</td><td class="n-st"></td></tr><tr><td>Süre:</td><td class="n-dur"></td></tr><tr><td>Hız:</td><td class="n-sp"></td></tr><tr><td>Gecikme:</td><td class="n-ping">ölçülüyor...</td></tr></table></fieldset>
    <fieldset><legend>Etkinlik</legend><div class="net-act"><div>Gönderilen<br><b class="n-tx"></b></div>${icon('network', 48)}<div>Alınan<br><b class="n-rx"></b></div></div><div style="text-align:center;color:#555">Paket</div></fieldset>
    <div class="dlg-btns" style="padding:0"><button class="xbtn" type="button" data-a="prop" disabled>Özellikler</button><button class="xbtn" type="button" data-a="off">Devre Dışı Bırak</button></div></div>
    <div class="dlg-btns"><button class="xbtn def" type="button" data-a="close">Kapat</button></div></div>`);
  const W = WM.open({ id: 'net', title: 'Yerel Ağ Bağlantısı Durumu', icon: 'network', width: 340, height: 'auto', content: el, small: true, maximizable: false, resizable: false, onClose: () => clearInterval(t) });
  const q = s => $(s, el);
  const tick = () => {
    const s = Math.floor((Date.now() - XP.stats.start) / 1000);
    q('.n-st').textContent = XP.online ? 'Bağlı' : 'Ağ kablosu çıkarıldı';
    q('.n-dur').textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
    q('.n-sp').textContent = navigator.connection && navigator.connection.downlink ? navigator.connection.downlink.toLocaleString('tr-TR') + ' Mbps' : '100,0 Mbps';
    q('.n-tx').textContent = XP.stats.sent.toLocaleString('tr-TR'); q('.n-rx').textContent = XP.stats.recv.toLocaleString('tr-TR');
  };
  const ping = async () => { const t0 = performance.now(); try { await XP.api('ping'); q('.n-ping').textContent = Math.round(performance.now() - t0) + ' ms'; } catch (e) { q('.n-ping').textContent = 'Yanıt yok'; } };
  tick(); ping();
  const t = setInterval(() => { tick(); if (Math.random() < .25) ping(); }, 1000);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'close') WM.close(W);
    if (b.dataset.a === 'off') XP.msgbox({ icon: 'warning', title: 'Ağ Bağlantıları', text: 'Bu bağlantı Messenger için gereklidir ve devre dışı bırakılamaz.' });
  });
  return W;
};

/* ================================================================
   Çalıştır, Ara, Yardım, Hakkında, Sistem bilgisi
   ================================================================ */
Apps.run = () => {
  const ex = WM.wins.get('run'); if (ex) { WM.focus(ex); return; }
  const el = h(`<div class="dlg"><div class="dlg-body">${icon('run', 32)}<div class="dlg-text">Açmak istediğiniz programın, klasörün, belgenin veya Internet kaynağının adını yazın; Windows sizin için açsın.
    <div style="display:flex;align-items:center;gap:6px;margin-top:10px"><span>Aç:</span><input list="runlist" style="flex:1" autocapitalize="none"></div>
    <datalist id="runlist"><option value="notepad"><option value="calc"><option value="iexplore"><option value="msnmsgr"><option value="wmplayer"><option value="winmine"><option value="explorer"><option value="control"><option value="C:\\"></datalist></div></div>
    <div class="dlg-btns" style="justify-content:flex-end"><button class="xbtn def" type="button" data-ok>Tamam</button><button class="xbtn" type="button" data-no>İptal</button><button class="xbtn" type="button" data-br>Gözat...</button></div></div>`);
  const W = WM.open({ id: 'run', title: 'Çalıştır', icon: 'run', width: 380, height: 'auto', content: el, small: true, maximizable: false, resizable: false, x: 8, y: window.innerHeight - 260 });
  const inp = $('input', el);
  inp.value = localStorage.getItem('run_last') || '';
  const go = () => {
    const raw = inp.value.trim(), c = raw.toLowerCase().replace(/\.exe$/, '');
    if (!c) return;
    const map = { notepad: 'notepad', calc: 'calc', iexplore: 'ie', msnmsgr: 'msn', msmsgs: 'msn', wmplayer: 'wmp', winmine: 'mines', explorer: 'explorer', control: 'control', 'c:': 'computer', 'c:\\': 'computer', help: 'help', mydocuments: 'docs' };
    localStorage.setItem('run_last', raw);
    if (map[c]) { WM.close(W); return XP.run(map[c]); }
    if (/^(https?:\/\/|www\.)/i.test(c)) { WM.close(W); return Apps.ie(raw); }
    if (c === 'cmd' || c === 'regedit' || c === 'msconfig') return XP.msgbox({ icon: 'error', title: raw, text: 'Bu işlem yönetici tarafından kısıtlanmıştır. Lütfen sistem yöneticinize başvurun.' });
    XP.msgbox({ icon: 'error', title: raw, text: `'${raw}' bulunamıyor. Adı doğru yazdığınızdan emin olun ve yeniden deneyin. Bir öğe aramak için Başlat düğmesini, sonra da Ara'yı tıklatın.` });
  };
  $('[data-ok]', el).onclick = go;
  $('[data-no]', el).onclick = () => WM.close(W);
  $('[data-br]', el).onclick = async () => { const f = await Apps.pickFile({ title: 'Gözat' }); if (f) { WM.close(W); Apps.openFile(f); } };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); if (e.key === 'Escape') WM.close(W); });
  setTimeout(() => { inp.focus(); inp.select(); }, 40);
};

Apps.search = () => {
  const ex = WM.wins.get('search'); if (ex) { WM.restore(ex); WM.focus(ex); return; }
  const el = h(`<div class="ex"><div class="ex-main"><div class="taskpane srch"><div class="srch-dog">${icon('search', 48)}</div><b>Aramak istediğiniz dosyanın veya klasörün adının tümü ya da bir bölümü:</b>
    <input class="sq" type="search"><small>Arama yeri: Belgelerim</small><button class="xbtn" type="button" data-go>Ara</button></div><div class="ex-files"></div></div><div class="statusbar"><div class="sb1">Aramak için bir ad yazın.</div></div></div>`);
  const W = WM.open({ id: 'search', title: 'Arama Sonuçları', icon: 'search', width: 680, height: 440, content: el });
  const res = $('.ex-files', el), inp = $('.sq', el);
  const go = async () => {
    const qv = inp.value.trim(); if (!qv) return;
    $('.sb1', el).textContent = 'Aranıyor...';
    try {
      const r = await XP.api('fs_search', { q: qv });
      res.innerHTML = r.items.length ? r.items.map((it, i) => `<div class="fitem" data-i="${i}" title="${esc(it.path)}">${icon(Apps.fileIcon(it), 48)}<span class="nm">${esc(it.name)}</span><small class="pth">${esc(it.path)}</small></div>`).join('') : '<div class="ex-empty">Arama tamamlandı. Görüntülenecek sonuç yok.</div>';
      $$('.fitem', res).forEach(d => { const it = r.items[+d.dataset.i]; XP.bindOpen(d, () => it.is_folder ? Apps.explorer('f:' + it.id) : Apps.openFile(it)); d.onclick = () => $$('.fitem', res).forEach(x => x.classList.toggle('sel', x === d)); });
      $('.sb1', el).textContent = r.items.length + ' dosya bulundu';
    } catch (e) { XP.error(e.message); }
  };
  $('[data-go]', el).onclick = go;
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  setTimeout(() => inp.focus(), 40);
};

Apps.help = () => {
  const ex = WM.wins.get('help'); if (ex) { WM.restore(ex); WM.focus(ex); return; }
  const el = h(`<div class="help"><div class="help-top">${icon('help', 32)}<b>Yardım ve Destek Merkezi</b></div><div class="help-body">
    <h3>${esc(XP.cfg.site)} hakkında</h3><p>Bu masaüstü, tanıdık XP görünümüyle web üzerinden MSN tarzı sohbet etmeniz için tasarlandı. Telefon, tablet ve bilgisayarda çalışır.</p>
    <h4>${icon('msn', 16)} Messenger ile sohbet</h4><ul><li>Masaüstündeki <b>MSN Messenger</b> simgesini açın, <b>Kişi ekle</b> ile arkadaşınızın e-posta adresini yazın.</li><li>Arkadaşınız sizi onayladığında çevrimiçi durumunu görür, çift tıklayarak sohbet başlatırsınız.</li><li>Sohbet penceresinden <b>titreşim</b> gönderebilir, ifadeler ekleyebilir ve Belgelerim'deki dosyaları paylaşabilirsiniz.</li><li>Siz çevrimdışıyken gelen iletiler, oturum açtığınızda size ulaşır.</li></ul>
    <h4>${icon('drive', 16)} Yerel Disk (C:)</h4><ul><li>Her kullanıcıya ${fmt((XP.usage || {}).quota || 104857600)} kişisel alan verilir. Yalnızca <b>Belgelerim</b> klasörü yazılabilir.</li><li>Dosyaları pencereye sürükleyip bırakarak veya <b>Yükle</b> düğmesiyle ekleyin.</li><li>Silinen dosyalar Geri Dönüşüm Kutusu boşaltılana kadar yer kaplar.</li><li>Alan yetmezse Denetim Masası &gt; Depolama bölümünden ek kapasite talep edin.</li></ul>
    <h4>${icon('ie', 16)} Internet Explorer</h4><p>Adres çubuğuna site adresi veya aranacak kelime yazın. Bazı siteler başka sayfa içinde açılmayı engeller; bu durumda sarı çubuğa tıklayarak yeni sekmede açın.</p>
    <h4>${icon('info', 16)} İpuçları</h4><ul><li>Masaüstünde ve dosyalarda sağ tıklayın (dokunmatikte basılı tutun).</li><li>Pencere başlığına çift tıklayarak ekranı kaplatın.</li></ul>
    <p class="help-ver">Sürüm ${esc(XP.cfg.version)}</p></div></div>`);
  WM.open({ id: 'help', title: 'Yardım ve Destek Merkezi', icon: 'help', width: 640, height: 480, content: el });
};
Apps.about = (what) => XP.msgbox({ icon: 'info', title: (what || XP.cfg.site) + ' Hakkında', ding: false, html: `<b>${esc(what || XP.cfg.site)}</b><br>${esc(XP.cfg.site)} — sürüm ${esc(XP.cfg.version)}<br><br>Bu ürün şu kullanıcıya lisanslanmıştır:<br><b>${esc(U.display_name)}</b><br>${esc(U.email)}` });
Apps.sysinfo = () => {
  const u = XP.usage || { used: 0, quota: 0 };
  XP.msgbox({ icon: 'computer', title: 'Sistem Özellikleri', ding: false, width: 400, html: `<b>Sistem:</b><br>${esc(XP.cfg.site)} ${esc(XP.cfg.version)}<br>Service Pack 2<br><br><b>Kayıtlı kullanıcı:</b><br>${esc(U.display_name)} (${esc(U.username)})<br><br><b>Bilgisayar:</b><br>${esc(navigator.platform || 'Web')}<br>${navigator.hardwareConcurrency ? navigator.hardwareConcurrency + ' çekirdekli işlemci<br>' : ''}Yerel Disk (C:): ${fmt(u.quota)}` });
};
})();
