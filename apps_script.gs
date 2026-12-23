/**
 * İTÜ Randıman · Atölye Envanteri sunucusu. Takım hesabındaki bağımsız Apps Script projesidir; tabloyu kimliğiyle açar.
 * Kurulum: kodu yapıştır, `kurulum` fonksiyonunu bir kez çalıştır, web uygulaması olarak dağıt (Ben / Herkes).
 * Site kodu tablonun "Ayarlar" sekmesinde durur; bu depoya yazılmaz.
 */
const TABLO_ID = '1qwcM3S6W28_X7dXoS_kkNWqrmkQowd5M_TuZo52B79c'; // yalnızca Drive'da yetkisi olan açabilir
const SEKME = 'Envanter';
const FOTO_SEKME = 'Fotolar'; // gizli: No, dosya, küçük resim
const AYAR_SEKME = 'Ayarlar';
const FOTO_KLASOR = 'Fotoğraflar';
const EN_COK_FOTO = 6 * 1024 * 1024;
const S = { no: 1, foto: 2, esya: 3, tur: 4, adet: 5, aciklama: 6, dosya: 7, zaman: 8 };

function kurulum() {
  const f = fotoSekmesi_();
  f.hideSheet();
  fotoKlasoru_();
  noVer_(sekme_(SEKME));
}

function doGet() { return yanit_({ ok: true, ad: 'Atölye Envanteri' }); }

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    kodDenetle_(d.kod);
    const isler = { liste: liste_, kucukler: kucukler_, foto: foto_, kaydet: kaydet_, sil: sil_ };
    const is = Object.keys(isler).indexOf(d.is) < 0 ? null : isler[d.is];
    if (!is) throw hata_('Bilinmeyen işlem.');
    if (d.is === 'foto' || d.is === 'kucukler') return yanit_({ ok: true, veri: is(d) });
    const kilit = LockService.getScriptLock();
    if (!kilit.tryLock(20000)) throw hata_('Şu an başka biri kaydediyor. Birkaç saniye sonra tekrar dene.');
    try {
      const veri = is(d);
      SpreadsheetApp.flush();
      return yanit_({ ok: true, veri: veri });
    } finally { kilit.releaseLock(); }
  } catch (err) {
    if (!err.bilinen) console.error(err && err.stack || err);
    return yanit_({ ok: false, kod: err.kod || '', hata: err.bilinen ? err.message : 'Beklenmeyen bir hata oldu. Biraz sonra tekrar dene.' });
  }
}

// ---------- işlemler ----------

function liste_() {
  const s = sekme_(SEKME);
  noVer_(s);
  const dosyalar = fotoHaritasi_();
  const son = s.getLastRow();
  const satirlar = son < 2 ? [] : s.getRange(2, 1, son - 1, S.zaman).getValues();
  return {
    turler: turler_(),
    esyalar: satirlar.filter((r) => metin_(r[S.esya - 1])).map((r) => ({
      no: metin_(r[S.no - 1]), esya: metin_(r[S.esya - 1]), tur: metin_(r[S.tur - 1]),
      adet: adetOku_(r[S.adet - 1]), aciklama: metin_(r[S.aciklama - 1]), foto: dosyalar[metin_(r[S.no - 1])] || '',
    })),
  };
}

/** Küçük resimler: istenen numaralar için { no: dataUri }. */
function kucukler_(d) {
  const istenen = new Set((Array.isArray(d.nolar) ? d.nolar : []).slice(0, 60).map(String));
  const o = {};
  fotoSatirlari_().forEach((r) => { if (istenen.has(String(r[0]))) o[r[0]] = r[2]; });
  return o;
}

function foto_(d) {
  const id = fotoHaritasi_()[String(d.no)];
  if (!id) throw hata_('Bu eşyanın fotoğrafı yok.');
  const b = DriveApp.getFileById(id).getBlob();
  return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}

/** no varsa günceller, yoksa ekler. fotograf: { buyuk, kucuk } yeni resim, null siler, verilmezse kalır. */
function kaydet_(d) {
  const esya = metin_(d.esya), tur = metin_(d.tur), aciklama = metin_(d.aciklama), adet = Number(d.adet);
  if (!esya) throw hata_('Eşyanın adını yaz.');
  if (esya.length > 120 || tur.length > 60 || aciklama.length > 500) throw hata_('Metin çok uzun.');
  if (!tur) throw hata_('Eşyanın türünü seç.');
  if (d.adet === '' || d.adet == null || !Number.isInteger(adet) || adet < 0 || adet > 1000000) throw hata_('Adet 0 ya da daha büyük bir tam sayı olmalı.');
  const foto = d.fotograf ? fotoOku_(d.fotograf) : null;

  const s = sekme_(SEKME);
  noVer_(s);
  // Bağlantı kopup istek yinelenirse ikinci kez eklenmesin.
  const cache = CacheService.getScriptCache();
  const anahtar = !d.no && d.istek ? 'istek:' + String(d.istek).slice(0, 80) : '';
  const onceki = anahtar && cache.get(anahtar);
  if (onceki) return { no: onceki };

  let no = metin_(d.no), satir;
  if (no) {
    satir = satirBul_(s, no);
    if (!satir) throw hata_('Bu eşya listeden silinmiş. Listeyi yenile.', 'YOK');
  } else {
    no = yeniNo_(s);
    satir = Math.max(s.getLastRow(), 1) + 1;
    s.getRange(satir, S.no).setValue(no);
  }
  s.getRange(satir, S.esya, 1, 4).setValues([[guvenli_(esya), guvenli_(tur), adet, guvenli_(aciklama)]]);
  s.getRange(satir, S.zaman).setValue(Utilities.formatDate(new Date(), 'Europe/Istanbul', 'dd.MM.yyyy HH:mm'));
  if (anahtar) cache.put(anahtar, no, 21600);
  if (tur && turler_().indexOf(tur) < 0) turEkle_(tur);
  if (foto) fotoYaz_(s, satir, no, esya, foto);
  else if (d.fotograf === null) fotoSil_(s, satir, no);
  return { no: no, foto: fotoHaritasi_()[no] || '' };
}

function sil_(d) {
  const s = sekme_(SEKME);
  const no = metin_(d.no), satir = no && satirBul_(s, no);
  if (!satir) return {};
  fotoSil_(s, satir, no);
  s.deleteRow(satir);
  return {};
}

// ---------- fotoğraf ----------

function fotoOku_(f) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(f.buyuk || ''));
  if (!m || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(f.kucuk || ''))) throw hata_('Fotoğraf okunamadı.');
  if (m[2].length > EN_COK_FOTO || f.kucuk.length > 45000) throw hata_('Fotoğraf çok büyük.');
  return { tur: m[1], veri: m[2], kucuk: f.kucuk };
}

function fotoYaz_(s, satir, no, esya, foto) {
  const uzanti = foto.tur.split('/')[1].replace('jpeg', 'jpg');
  const ad = no + ' ' + esya.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60).trim() + '.' + uzanti;
  const dosya = fotoKlasoru_().createFile(Utilities.newBlob(Utilities.base64Decode(foto.veri), foto.tur, ad));
  fotoSil_(s, satir, no);
  fotoSekmesi_().appendRow([no, dosya.getId(), foto.kucuk]);
  s.getRange(satir, S.dosya).setValue(dosya.getUrl());
  s.setRowHeight(satir, 72);
  try { s.getRange(satir, S.foto).setValue(SpreadsheetApp.newCellImage().setSourceUrl(foto.kucuk).setAltTextTitle(esya).build()); } catch (err) { console.warn('hücre resmi: ' + err); }
}

function fotoSil_(s, satir, no) {
  const f = fotoSekmesi_();
  const l = fotoSatirlari_();
  for (let i = l.length - 1; i >= 0; i--) {
    if (String(l[i][0]) !== no) continue;
    try { DriveApp.getFileById(l[i][1]).setTrashed(true); } catch (err) { console.warn('fotoğraf çöpe atılamadı: ' + err); }
    f.deleteRow(i + 2);
  }
  s.getRange(satir, S.foto).clearContent();
  s.getRange(satir, S.dosya).clearContent();
}

function fotoSekmesi_() {
  const ss = tablo_();
  let f = ss.getSheetByName(FOTO_SEKME);
  if (!f) { f = ss.insertSheet(FOTO_SEKME, ss.getSheets().length); f.appendRow(['No', 'Dosya', 'Küçük resim']); f.hideSheet(); }
  return f;
}
function fotoSatirlari_() {
  const f = fotoSekmesi_(), son = f.getLastRow();
  return son < 2 ? [] : f.getRange(2, 1, son - 1, 3).getValues();
}
function fotoHaritasi_() {
  const o = {};
  fotoSatirlari_().forEach((r) => { if (r[0]) o[r[0]] = String(r[1]); });
  return o;
}

/** Tablonun yanındaki "Fotoğraflar" klasörü. */
function fotoKlasoru_() {
  const ozellik = PropertiesService.getScriptProperties();
  const id = ozellik.getProperty('FOTO_KLASOR_ID');
  if (id) { try { const k = DriveApp.getFolderById(id); if (!k.isTrashed()) return k; } catch (err) { /* silinmiş */ } }
  const ust = DriveApp.getFileById(TABLO_ID).getParents().next();
  const l = ust.getFoldersByName(FOTO_KLASOR);
  const k = l.hasNext() ? l.next() : ust.createFolder(FOTO_KLASOR);
  ozellik.setProperty('FOTO_KLASOR_ID', k.getId());
  return k;
}

// ---------- tablo ----------

let tablo = null;
const tablo_ = () => tablo || (tablo = SpreadsheetApp.openById(TABLO_ID));

function sekme_(ad) {
  const s = tablo_().getSheetByName(ad);
  if (!s) throw hata_('Tabloda "' + ad + '" sekmesi bulunamadı.');
  return s;
}
const noSayisi_ = (v) => { const m = /^E-(\d+)$/.exec(metin_(v)); return m ? Number(m[1]) : 0; };
const noYaz_ = (n) => 'E-' + ('000' + n).slice(-Math.max(3, String(n).length));

function nolar_(s) {
  const son = s.getLastRow();
  return son < 2 ? [] : s.getRange(2, S.no, son - 1, 1).getValues().map((r) => metin_(r[0]));
}
/** Silinen numara yeniden verilmez. */
function yeniNo_(s) {
  const ozellik = PropertiesService.getScriptProperties();
  const n = Math.max(Number(ozellik.getProperty('SON_NO')) || 0, ...nolar_(s).map(noSayisi_)) + 1;
  ozellik.setProperty('SON_NO', String(n));
  return noYaz_(n);
}
/** Tabloya elle eklenen satırlara numara verir; kopyalanan satırda yinelenen numarayı düzeltir. */
function noVer_(s) {
  const son = s.getLastRow();
  if (son < 2) return;
  const gorulen = new Set();
  s.getRange(2, 1, son - 1, S.esya).getValues().forEach((r, i) => {
    const no = metin_(r[S.no - 1]);
    if (no && !gorulen.has(no)) { gorulen.add(no); return; }
    if (metin_(r[S.esya - 1])) s.getRange(i + 2, S.no).setValue(yeniNo_(s));
  });
}
function satirBul_(s, no) { const i = nolar_(s).indexOf(no); return i < 0 ? 0 : i + 2; }

function turler_() {
  const s = sekme_(AYAR_SEKME), son = s.getLastRow();
  return son < 2 ? [] : s.getRange(2, 1, son - 1, 1).getValues().map((r) => metin_(r[0])).filter(Boolean);
}
function turEkle_(tur) {
  const s = sekme_(AYAR_SEKME);
  s.getRange(turler_().length + 2, 1).setValue(guvenli_(tur));
}
function kodDenetle_(kod) {
  const dogru = metin_(sekme_(AYAR_SEKME).getRange('D2').getValue());
  if (!dogru) throw hata_('Tablonun Ayarlar sekmesinde site kodu boş.');
  if (metin_(kod).toLowerCase() !== dogru.toLowerCase()) { Utilities.sleep(600); throw hata_('Kod yanlış.', 'KOD'); }
}

const metin_ = (v) => String(v == null ? '' : v).trim();
/** "=" ve benzeriyle başlayan metin formül sayılmasın. */
const guvenli_ = (m) => (/^[=+\-@']/.test(m) ? "'" + m : m);
const adetOku_ = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
function hata_(mesaj, kod) { const e = new Error(mesaj); e.bilinen = true; e.kod = kod || ''; return e; }
function yanit_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
