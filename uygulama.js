(() => {
  const $ = (s, k = document) => k.querySelector(s);
  const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? '/api' : AYAR.API;
  const YENI = '\u0000yeni';
  const depo = {
    al(a) { try { return localStorage.getItem('envanter:' + a) || ''; } catch { return ''; } },
    yaz(a, v) { try { localStorage.setItem('envanter:' + a, v); } catch { /* depo kapalı */ } },
  };
  const sirala = (l) => l.sort((a, b) => a.esya.localeCompare(b.esya, 'tr', { numeric: true }));
  const sade = (s) => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  const el = (ad, sinif, ...ic) => { const e = document.createElement(ad); if (sinif) e.className = sinif; e.append(...ic.filter((x) => x != null)); return e; };

  let kod = '', turler = [], esyalar = [], acik = null, yeniFoto, istek = '', mesgul = false, ilkHal = '';
  const resimler = new Map(); // dosya kimliği → küçük resim

  // ---------- sunucu ----------
  async function sor(is, veri = {}) {
    let y;
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...veri, is, kod }) });
      y = await r.json();
    } catch { throw new Error('Bağlantı kurulamadı. İnternetini denetleyip tekrar dene.'); }
    if (y.ok) return y.veri;
    const e = new Error(y.hata);
    e.kod = y.kod;
    if (y.kod === 'KOD') { depo.yaz('kod', ''); kapiAc(y.hata); }
    throw e;
  }

  let haberZaman;
  function haber(m) { $('#haber').textContent = m; clearTimeout(haberZaman); haberZaman = setTimeout(() => { $('#haber').textContent = ''; }, 4000); }
  const hataYaz = (kok, m) => { const p = $('.hata', kok); p.textContent = m || ''; p.hidden = !m; };

  // ---------- giriş ----------
  function kapiAc(m) {
    if ($('#form').open) $('#form').close();
    $('#ekran').hidden = true; $('#kapi').hidden = false; $('#tablo').hidden = true;
    hataYaz($('#kapi'), m); $('#kod').value = ''; $('#kod').focus();
  }
  $('#kapi').addEventListener('submit', async (e) => {
    e.preventDefault();
    kod = $('#kod').value.trim();
    const d = $('#kapi .ana'); d.disabled = true;
    hataYaz($('#kapi'), '');
    try { await yenile(); } catch (err) { hataYaz($('#kapi'), err.message); } finally { d.disabled = false; }
  });

  // ---------- liste ----------
  async function yenile() {
    const v = await sor('liste');
    turler = v.turler; esyalar = sirala(v.esyalar);
    depo.yaz('kod', kod);
    $('#kapi').hidden = true; $('#ekran').hidden = false;
    $('#tablo').hidden = !/^https/.test(AYAR.TABLO); $('#tablo').href = AYAR.TABLO;
    ciz();
    resimGetir();
  }
  async function resimGetir() {
    const l = esyalar.filter((x) => x.foto && !resimler.has(x.foto));
    for (let i = 0; i < l.length; i += 40) {
      const parca = l.slice(i, i + 40);
      try {
        const v = await sor('kucukler', { nolar: parca.map((x) => x.no) });
        parca.forEach((x) => { if (/^data:image\//.test(v[x.no] || '')) resimler.set(x.foto, v[x.no]); });
      } catch { return; }
      ciz();
    }
  }
  function ciz() {
    const kullanilan = [...new Set(esyalar.map((x) => x.tur).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    const secili = kullanilan.includes($('#turSuz').value) ? $('#turSuz').value : '';
    $('#turSuz').replaceChildren(new Option('Tüm türler', ''), ...kullanilan.map((t) => new Option(t, t)));
    $('#turSuz').value = secili;
    const q = sade($('#ara').value.trim());
    const l = esyalar.filter((x) => (!secili || x.tur === secili) && (!q || sade([x.esya, x.tur, x.aciklama, x.no].join(' ')).includes(q)));
    $('#ozet').textContent = esyalar.length ? `${l.length} çeşit, toplam ${l.reduce((t, x) => t + (x.adet || 0), 0).toLocaleString('tr')} adet` : '';
    $('#liste').replaceChildren(...(l.length ? l.map(kart) : [bosluk()]));
  }
  function bosluk() {
    if (esyalar.length) return el('div', 'bos', el('p', '', 'Aramana uyan eşya yok.'));
    const b = el('button', 'dugme ana', 'İlk eşyayı ekle'); b.onclick = () => formAc();
    return el('div', 'bos', el('p', '', 'Envanter boş. Eşyayı eline al, fotoğrafını çek, adını ve adedini yaz.'), b);
  }
  function kart(x) {
    const resim = el('button', 'resim'); resim.type = 'button';
    const src = resimler.get(x.foto);
    if (src) { const i = el('img'); i.src = src; i.alt = ''; resim.append(i); } else resim.append(x.foto ? 'Yükleniyor' : 'Foto ekle');
    resim.setAttribute('aria-label', x.foto ? `${x.esya} fotoğrafını büyüt` : `${x.esya} için fotoğraf ekle`);
    resim.onclick = () => (x.foto ? buyut(x) : formAc(x, true));
    const bilgi = el('button', 'bilgi', el('b', '', x.esya),
      el('span', 'adet', x.adet == null ? '?' : x.adet.toLocaleString('tr'), el('small', '', 'adet')),
      el('span', 'tur', x.tur || 'Türü yok'), x.aciklama ? el('span', 'not', x.aciklama) : null);
    bilgi.type = 'button'; bilgi.onclick = () => formAc(x);
    return el('article', 'kart', resim, bilgi);
  }
  $('#ara').addEventListener('input', ciz);
  $('#turSuz').addEventListener('change', ciz);
  $('#ekle').addEventListener('click', () => formAc());

  async function buyut(x) {
    const d = $('#buyuk'), i = $('img', d), p = $('p', d);
    i.src = resimler.get(x.foto) || ''; i.alt = x.esya; p.textContent = 'Fotoğraf yükleniyor';
    d.dataset.no = x.no; d.showModal();
    try {
      const v = await sor('foto', { no: x.no });
      if (d.open && d.dataset.no === x.no && /^data:image\//.test(v)) { i.src = v; p.textContent = x.esya; }
    } catch (err) { p.textContent = err.message; }
  }
  $('#buyuk .kapat').onclick = () => $('#buyuk').close();
  $('#buyuk').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // ---------- ekleme, düzenleme ----------
  const form = $('#form');
  const alan = { esya: $('#esya'), tur: $('#tur'), adet: $('#adet'), aciklama: $('#aciklama'), yeniTur: $('#yeniTur') };
  const hal = () => JSON.stringify([...Object.values(alan).map((a) => a.value), yeniFoto === undefined ? '' : yeniFoto ? yeniFoto.kucuk.length : 'yok']);

  function fotoGoster(src) {
    const i = $('#fotoSec img');
    i.hidden = !src; if (src) i.src = src; else i.removeAttribute('src');
    $('#fotoSec').setAttribute('aria-label', src ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle');
    $('#fotoKaldir').hidden = !src;
  }
  function formAc(x, foto) {
    acik = x || null; yeniFoto = undefined; istek = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
    $('#formBaslik').textContent = x ? 'Eşyayı düzenle' : 'Eşya ekle';
    const l = [...turler]; if (x && x.tur && !l.includes(x.tur)) l.push(x.tur);
    alan.tur.replaceChildren(new Option('Seç', ''), ...l.map((t) => new Option(t, t)), new Option('Yeni tür yaz', YENI));
    alan.esya.value = x ? x.esya : ''; alan.tur.value = x ? x.tur : ''; alan.adet.value = x ? (x.adet ?? '') : '1';
    alan.aciklama.value = x ? x.aciklama : ''; alan.yeniTur.value = ''; $('#yeniTurAlan').hidden = true;
    $('#sil').hidden = !x; hataYaz(form, ''); fotoGoster(x && resimler.get(x.foto));
    ilkHal = hal(); form.showModal(); $('.pgovde').scrollTop = 0;
    if (foto) $('#dosya').click();
  }
  const kapat = () => { if (!mesgul && (hal() === ilkHal || confirm('Yazdıkların kaydedilmedi. Kapatılsın mı?'))) form.close(); };
  $('.kapat', form).onclick = kapat;
  form.addEventListener('cancel', (e) => { e.preventDefault(); kapat(); });
  addEventListener('beforeunload', (e) => { if (form.open && hal() !== ilkHal) e.preventDefault(); });
  alan.tur.addEventListener('change', () => { const y = alan.tur.value === YENI; $('#yeniTurAlan').hidden = !y; if (y) alan.yeniTur.focus(); });
  $('.sayac').addEventListener('click', (e) => { const a = Number(e.target.dataset.adim); if (a) alan.adet.value = Math.max(0, (parseInt(alan.adet.value, 10) || 0) + a); });

  $('#fotoSec').onclick = () => $('#dosya').click();
  $('#fotoKaldir').onclick = () => { yeniFoto = acik && acik.foto ? null : undefined; fotoGoster(''); };
  $('#dosya').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    hataYaz(form, '');
    try { yeniFoto = await kucult(f); fotoGoster(yeniFoto.buyuk); } catch { hataYaz(form, 'Bu fotoğraf açılamadı. JPG ya da PNG dene.'); }
  });
  /** Fotoğraf telefonda küçültülür: Drive'a 1600 px, listeye 240 px gider. */
  async function kucult(f) {
    const url = URL.createObjectURL(f);
    try {
      const i = new Image(); i.src = url; await i.decode();
      const ciz1 = (kenar, kalite) => {
        const o = Math.min(1, kenar / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(i.naturalWidth * o)); c.height = Math.max(1, Math.round(i.naturalHeight * o));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', kalite);
      };
      let kucuk = ciz1(240, 0.72);
      if (kucuk.length > 45000) kucuk = ciz1(200, 0.5);
      return { buyuk: ciz1(1600, 0.82), kucuk };
    } finally { URL.revokeObjectURL(url); }
  }

  async function islet(dugme, metin, fn) {
    if (mesgul) return;
    mesgul = true; const eski = dugme.textContent;
    form.querySelectorAll('button').forEach((b) => { b.disabled = true; }); dugme.textContent = metin; hataYaz(form, '');
    try { await fn(); } catch (err) { if (form.open) hataYaz(form, err.message); }
    finally { mesgul = false; form.querySelectorAll('button').forEach((b) => { b.disabled = false; }); dugme.textContent = eski; }
  }
  $('form', form).addEventListener('submit', (e) => {
    e.preventDefault();
    const tur = (alan.tur.value === YENI ? alan.yeniTur.value : alan.tur.value).trim();
    const v = { esya: alan.esya.value.trim(), tur, adet: alan.adet.value.trim(), aciklama: alan.aciklama.value.trim() };
    const yanlis = !v.esya ? [alan.esya, 'Eşyanın adını yaz.'] : !tur ? [alan.tur.value === YENI ? alan.yeniTur : alan.tur, 'Eşyanın türünü seç.'] : !/^\d+$/.test(v.adet) ? [alan.adet, 'Adedi rakamla yaz.'] : null;
    if (yanlis) { hataYaz(form, yanlis[1]); yanlis[0].focus(); return; }
    v.adet = Number(v.adet);
    islet($('#kaydet'), yeniFoto ? 'Fotoğraf yükleniyor' : 'Kaydediliyor', async () => {
      const y = await sor('kaydet', { ...v, istek, ...(acik ? { no: acik.no } : {}), ...(yeniFoto === undefined ? {} : { fotograf: yeniFoto }) });
      if (yeniFoto && y.foto) resimler.set(y.foto, yeniFoto.kucuk);
      esyalar = sirala([...esyalar.filter((x) => x.no !== y.no), { ...v, no: y.no, foto: y.foto || '' }]);
      if (!turler.includes(tur)) turler.push(tur);
      form.close(); ciz(); haber(acik ? 'Değişiklik kaydedildi' : `${v.esya} eklendi`);
    });
  });
  $('#sil').onclick = () => {
    if (mesgul || !confirm(`"${acik.esya}" envanterden silinsin mi?`)) return;
    islet($('#sil'), 'Siliniyor', async () => {
      await sor('sil', { no: acik.no });
      esyalar = esyalar.filter((x) => x.no !== acik.no);
      form.close(); ciz(); haber(`${acik.esya} silindi`);
    });
  };

  // ---------- açılış ----------
  // Paylaşım bağlantısı: .../#kod=XXXX
  const adres = /[#&]kod=([^&]+)/.exec(location.hash);
  if (adres) { try { kod = decodeURIComponent(adres[1]); } catch { /* bozuk bağlantı */ } history.replaceState(null, '', location.pathname); } else kod = depo.al('kod');
  async function basla() {
    if (!kod) { kapiAc(''); return; }
    $('#ekran').hidden = false; $('#ozet').textContent = 'Liste yükleniyor';
    try { await yenile(); } catch (err) {
      if (err.kod === 'KOD') return;
      const b = el('button', 'dugme', 'Tekrar dene'); b.onclick = basla;
      $('#ozet').textContent = ''; $('#liste').replaceChildren(el('div', 'bos', el('p', '', err.message), b));
    }
  }
  basla();
  let sonBakis = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !kod || form.open || Date.now() - sonBakis < 60000) return;
    sonBakis = Date.now(); yenile().catch(() => {});
  });
})();
