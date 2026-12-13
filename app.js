/* Card to Contact — offline edition. Everything runs on the phone; nothing is sent anywhere by this app. */
(() => {
'use strict';
const APP_VERSION = '1.4.0';
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Phone storage is full — save a backup and discard old photos.'); } }
};
const el = (t, txt, cls) => { const n = document.createElement(t); if (txt != null) n.textContent = txt; if (cls) n.className = cls; return n; };
const status = (id, msg, cls) => { const e = $(id); if (!e) return; e.textContent = msg || ''; e.className = 'status ' + (cls || ''); };
let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }
const DAY = 86400000;
const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const ago = t => { const d = Math.floor((startOfDay() - startOfDay(t)) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };

/* ---------- IndexedDB: card photos + quick-snap queue ---------- */
const idb = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('ctc', 3); r.onupgradeneeded = () => { const db = r.result; ['photos', 'snaps', 'kv'].forEach(n => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n); }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (st, mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction(st, mode); const r = fn(t.objectStore(st)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  const api = st => ({ get: k => tx(st, 'readonly', s => s.get(k)).catch(() => null), set: (k, v) => tx(st, 'readwrite', s => s.put(v, k)).catch(() => {}), del: k => tx(st, 'readwrite', s => s.delete(k)).catch(() => {}), clear: () => tx(st, 'readwrite', s => s.clear()).catch(() => {}) });
  return { photos: api('photos'), snaps: api('snaps'), kv: api('kv') };
})();

/* ---------- fields & settings ---------- */
const F = [['prefix','Title (Engr., Atty., Dr.)','text','h'],['first','First name','text'],['middle','Middle name / initial','text'],['last','Last name','text'],['suffix','Suffix (Jr., III, PhD)','text','h'],['title','Job title','text'],['company','Company / organization','text','w'],['mobile','Mobile','tel'],['phone','Office phone','tel'],['email','Email','email'],['website','Website','url'],['facebook','Facebook','text'],['linkedin','LinkedIn','text'],['address','Address','text','w'],['notes','Notes (what you talked about)','text','w']];
const M = [['first','First name'],['last','Last name'],['prefix','Name prefix'],['suffix','Name suffix'],['title','Title','w'],['company','Organization','w'],['mobile','Mobile'],['email','Email'],['website','Website','w'],['facebook','Facebook','w'],['address','Address','w']];
const MINE_DEF = Object.fromEntries(M.map(([k]) => [k, '']));
const SUB_DEF = 'Great meeting you, {first} — my contact details';
const BODY_DEF = `Hi {first},

It was a pleasure meeting you{event}. I've saved your contact details to my phone.

I've attached my contact card (vCard) so you can save my details too — just open the attachment and tap "Add to contacts".

Looking forward to staying in touch.
{privacy}

Best regards,
{my_signature}`;
const SMS_DEF = `Hi {first}! This is {my_name} — great meeting you{event}. I saved your number. Mine: {my_mobile}{my_email_sep}{my_email}. {privacy}`;
const PRIV_DEF = 'I keep your details only for our professional follow-ups — just reply if you\'d like me to remove them.';
const TAGS_DEF = ['Follow up', 'Investor', 'Partner', 'Customer', 'Mentor', 'Government', 'Academe', 'Media', 'Supplier', 'Wants demo'];

const field = (pfx, k, l, t, w) => `<label class="${w || ''}">${l}<input type="${t || 'text'}" id="${pfx}${k}" autocomplete="off"${t === 'tel' ? ' inputmode="tel"' : ''}></label>`;
$('fields').innerHTML = F.map(([k, l, t, w]) => field('c_', k, l, t, w)).join('');
$('mine').innerHTML = M.map(([k, l, w]) => field('m_', k, l, k === 'email' ? 'email' : 'text', w)).join('');
const mine0 = Object.assign({}, MINE_DEF, store.get('ctc_mine', {}));
M.forEach(([k]) => $('m_' + k).value = mine0[k] || '');
const TPL = [['tSub', 'ctc_sub', SUB_DEF], ['tBody', 'ctc_body2', BODY_DEF], ['tSms', 'ctc_sms', SMS_DEF], ['tPriv', 'ctc_priv', PRIV_DEF]];
TPL.forEach(([id, k, d]) => { $(id).value = store.get(k, d); $(id).addEventListener('input', () => { store.set(k, $(id).value); mailEdited = smsEdited = false; refreshMsgs(); }); });
[['defQueue', true], ['defPhoto', false], ['bkPhotos', false]].forEach(([id, d]) => { $(id).checked = store.get('ctc_' + id, d); $(id).addEventListener('change', () => store.set('ctc_' + id, $(id).checked)); });

const blank = () => Object.fromEntries(F.map(([k]) => [k, '']));
const getC = () => Object.fromEntries(F.map(([k]) => [k, $('c_' + k).value.trim()]));
const getMine = () => Object.fromEntries(M.map(([k]) => [k, $('m_' + k).value.trim()]));
const hasAny = c => c && (c.first || c.last || c.company || c.email || c.mobile || c.phone);
const okMail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s || '');
const whoOf = c => [c.first, c.middle, c.last].filter(Boolean).join(' ') || c.company || c.email || c.mobile || 'Contact';
const initials = c => (((c.first || '')[0] || '') + ((c.last || '')[0] || '') || (whoOf(c)[0] || '?')).toUpperCase();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const digits = s => String(s || '').replace(/\D/g, '');
const intl = n => { let d = String(n || '').replace(/[^\d+]/g, ''); if (/^09\d{9}$/.test(d)) d = '+63' + d.slice(1); else if (/^639\d{9}$/.test(d)) d = '+' + d; return d; };
const fbUrl = v => !v ? '' : /^https?:\/\//i.test(v) ? v : /facebook\.com|fb\.com|fb\.me/i.test(v) ? 'https://' + v.replace(/^\/+/, '') : 'https://facebook.com/' + v.replace(/^@/, '');
const liUrl = v => !v ? '' : /^https?:\/\//i.test(v) ? v : /linkedin\.com/i.test(v) ? 'https://' + v.replace(/^\/+/, '') : 'https://www.linkedin.com/in/' + v.replace(/^@/, '');
const fbHandle = v => { const m = String(v || '').match(/(?:facebook\.com|fb\.com|fb\.me)\/(?:profile\.php\?id=)?([\w.\-]+)/i); return m ? m[1] : String(v || '').replace(/^@/, '').trim(); };

/* ---------- vCard ---------- */
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
function fold(line) {
  const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n ');
}
function vcard(c, opts = {}) {
  const fn = [c.prefix, c.first, c.middle, c.last].filter(Boolean).join(' ') + (c.suffix ? ', ' + c.suffix : '');
  const L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(c.last)};${esc(c.first)};${esc(c.middle)};${esc(c.prefix)};${esc(c.suffix)}`, `FN:${esc(fn || c.company || 'Contact')}`];
  if (c.company) L.push('ORG:' + esc(c.company));
  if (c.title) L.push('TITLE:' + esc(c.title));
  if (c.mobile) L.push('TEL;TYPE=CELL:' + c.mobile);
  if (c.phone) L.push('TEL;TYPE=WORK,VOICE:' + c.phone);
  if (c.email) L.push('EMAIL;TYPE=INTERNET:' + c.email);
  if (c.website) L.push('URL:' + c.website);
  if (c.facebook) { L.push('URL;TYPE=Facebook:' + fbUrl(c.facebook)); L.push('X-SOCIALPROFILE;TYPE=facebook:' + fbUrl(c.facebook)); }
  if (c.linkedin) { L.push('URL;TYPE=LinkedIn:' + liUrl(c.linkedin)); L.push('X-SOCIALPROFILE;TYPE=linkedin:' + liUrl(c.linkedin)); }
  if (c.address) L.push('ADR;TYPE=WORK:;;' + esc(c.address) + ';;;;');
  if (opts.tags && opts.tags.length) L.push('CATEGORIES:' + opts.tags.map(esc).join(','));
  const note = [c.notes, opts.events && opts.events.length ? 'Met at: ' + opts.events.join(', ') : '', opts.note].filter(Boolean).join(' — ');
  if (note) L.push('NOTE:' + esc(note));
  if (opts.photo) { const b = String(opts.photo).split(',')[1]; if (b) L.push('PHOTO;ENCODING=b;TYPE=JPEG:' + b); }
  L.push('END:VCARD');
  return L.map(fold).join('\r\n') + '\r\n';
}
const vcOf = (e, photo) => vcard(e.c, { tags: e.tags, events: e.events, note: 'Added ' + new Date(e.created || Date.now()).toLocaleDateString(), photo });
const fileName = (c, fb) => (([c.first, c.last].filter(Boolean).join(' ') || c.company || fb).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().replace(/\s+/g, ' ') || fb) + '.vcf';
const vcfBlob = t => new Blob([t], { type: 'text/vcard' });
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
/* ---------- save location (File System Access: Chrome on Android 132+, desktop Chrome) ---------- */
const fsOK = typeof window.showDirectoryPicker === 'function';
let dirHandle = null;
const SUBS = { contacts: 'Contacts', backups: 'Backups', exports: 'Exports', reminders: 'Reminders', mine: '' };
const safePart = s => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
async function dirPerm(h, ask) { const o = { mode: 'readwrite' }; try { if ((await h.queryPermission(o)) === 'granted') return true; return ask ? (await h.requestPermission(o)) === 'granted' : false; } catch (e) { return false; } }
async function uniqueName(dir, name) {
  const m = name.match(/^(.*?)(\.[^.]+)?$/), base = m[1], ext = m[2] || '';
  for (let i = 1; i < 100; i++) { const n = i === 1 ? name : `${base} (${i})${ext}`; try { await dir.getFileHandle(n); } catch (e) { return n; } }
  return `${base} ${Date.now()}${ext}`;
}
// Saves into the chosen folder (sorted into a subfolder if switched on); falls back to the normal download.
async function saveOut(blob, name, kind, eventName) {
  if (dirHandle) {
    try {
      if (await dirPerm(dirHandle, true)) {
        let d = dirHandle, path = dirHandle.name;
        if (store.get('ctc_subdirs', true)) {
          const parts = kind === 'contacts' && eventName ? [safePart(eventName)] : SUBS[kind] ? [SUBS[kind]] : [];
          for (const p of parts) { d = await d.getDirectoryHandle(p, { create: true }); path += '/' + p; }
        }
        const n = await uniqueName(d, name), fh = await d.getFileHandle(n, { create: true }), w = await fh.createWritable();
        await w.write(blob); await w.close();
        return path + '/' + n;
      }
    } catch (e) { console.warn('folder save failed', e); toast('Couldn\'t save to your folder — saved to Downloads instead.'); }
  }
  download(blob, name); return 'Downloads/' + name;
}
async function shareFiles(files, title, text) {
  if (!navigator.canShare || !navigator.canShare({ files })) return false;
  try { await navigator.share({ files, title, text }); return true; }
  catch (e) { if (e.name === 'AbortError') return 'cancel'; return false; }
}

/* ---------- QR read ---------- */
let jsqrP = null;
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });
const loadJsQR = () => jsqrP || (jsqrP = loadScript('jsQR.js').then(() => window.jsQR).catch(e => { jsqrP = null; throw e; }));
async function findQR(bmp) {
  if ('BarcodeDetector' in window) { try { const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bmp); if (r.length && r[0].rawValue) return r[0].rawValue; } catch (e) {} }
  const jsQR = await loadJsQR();
  for (const max of [1400, 800, 2400]) {
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const r = jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'attemptBoth' });
    if (r && r.data) return r.data;
    if (s === 1) break;
  }
  return '';
}
const unesc = s => String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1').trim();
const splitU = (s, ch) => { const out = []; let cur = ''; for (let i = 0; i < s.length; i++) { if (s[i] === '\\' && i + 1 < s.length) { cur += s[i] + s[i + 1]; i++; } else if (s[i] === ch) { out.push(cur); cur = ''; } else cur += s[i]; } out.push(cur); return out; };
function parseQR(t) {
  t = String(t).trim();
  const c = blank(), extra = [], tags = [];
  let photo = '';
  if (/^BEGIN:VCARD/i.test(t)) {
    const lines = t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    let fn = '';
    for (const ln of lines) {
      const i = ln.indexOf(':'); if (i < 0) continue;
      const head = ln.slice(0, i), val = ln.slice(i + 1), key = head.split(';')[0].replace(/^item\d+\./i, '').toUpperCase(), params = head.toUpperCase();
      if (key === 'N') { const p = splitU(val, ';').map(unesc); c.last = p[0] || ''; c.first = p[1] || ''; c.middle = p[2] || ''; c.prefix = p[3] || ''; c.suffix = p[4] || ''; }
      else if (key === 'FN') fn = unesc(val);
      else if (key === 'ORG') c.company = splitU(val, ';').map(unesc).filter(Boolean).join(', ');
      else if (key === 'TITLE' || key === 'ROLE') { if (!c.title) c.title = unesc(val); }
      else if (key === 'TEL') { const v = unesc(val).replace(/^tel:/i, ''); if (/CELL|MOBILE|IPHONE/.test(params) && !c.mobile) c.mobile = v; else if (!c.mobile && !/WORK|VOICE|HOME|FAX/.test(params)) c.mobile = v; else if (!c.phone && !/FAX/.test(params)) c.phone = v; else if (!c.mobile) c.mobile = v; else extra.push((/FAX/.test(params) ? 'Fax ' : 'Tel ') + v); }
      else if (key === 'EMAIL') { const v = unesc(val); if (!c.email) c.email = v; else extra.push(v); }
      else if (key === 'URL' || key === 'X-SOCIALPROFILE') { const v = unesc(val); if (/facebook|fb\.com|fb\.me/i.test(v + params)) { if (!c.facebook) c.facebook = v; } else if (/linkedin/i.test(v + params)) { if (!c.linkedin) c.linkedin = v; } else if (!c.website) c.website = v; else extra.push(v); }
      else if (key === 'ADR') { if (!c.address) c.address = splitU(val, ';').map(unesc).filter(Boolean).join(', '); }
      else if (key === 'NOTE') extra.unshift(unesc(val));
      else if (key === 'CATEGORIES') splitU(val, ',').map(unesc).filter(Boolean).forEach(x => tags.push(x));
      else if (key === 'PHOTO' && /ENCODING=B|BASE64/.test(params)) photo = 'data:image/jpeg;base64,' + val.trim();
    }
    if (!c.first && !c.last && fn) { const n = splitName(fn); Object.assign(c, Object.fromEntries(Object.entries(n).filter(([, v]) => v))); }
  } else if (/^MECARD:/i.test(t)) {
    for (const part of splitU(t.slice(7), ';')) {
      const i = part.indexOf(':'); if (i < 0) continue;
      const k = part.slice(0, i).toUpperCase(), v = unesc(part.slice(i + 1));
      if (k === 'N') { const p = v.split(','); if (p.length > 1) { c.last = p[0].trim(); c.first = p[1].trim(); } else Object.assign(c, splitName(v)); }
      else if (k === 'TEL') { if (!c.mobile) c.mobile = v; else if (!c.phone) c.phone = v; else extra.push('Tel ' + v); }
      else if (k === 'EMAIL') { if (!c.email) c.email = v; else extra.push(v); }
      else if (k === 'URL') { if (/facebook|fb\.com/i.test(v)) c.facebook = v; else if (/linkedin/i.test(v)) c.linkedin = v; else c.website = v; }
      else if (k === 'ADR') c.address = v.replace(/,+/g, ', ');
      else if (k === 'ORG') c.company = v;
      else if (k === 'TITLE') c.title = v;
      else if (k === 'NOTE') extra.unshift(v);
    }
  } else return null;
  c.notes = extra.filter(Boolean).join(' — ');
  if (!hasAny(c)) return null;
  return { c, tags, photo };
}
const parseVcfFile = text => (String(text).match(/BEGIN:VCARD[\s\S]*?END:VCARD/gi) || []).map(parseQR).filter(Boolean);

/* ---------- Filipino-aware name splitting ---------- */
const HON = /^((?:engr|eng|dr|dra|atty|arch|prof|mr|mrs|ms|miss|hon|rev|fr|sr|sis|capt|col|gen|maj|lt|sgt|dean|judge|mayor|gov|sen|rep|coun|kgd|brgy\.?\s*capt|ar|chef|pastor)\.?)\s+/i;
const SUFFIX_TOK = /^(jr|sr|ii|iii|iv|v|phd|md|mba|cpa|rn|lpt|ree|ece|pece|ee|me|ce|ae|rmt|rph|dmd|edd|dba|mpa|ms|ma|msc|bsc|cfa|pmp)\.?$/i;
const PARTICLE = /^(de|del|dela|delos|de\s?la|dos|van|von|da|di|la|las|los|san|santa|sta\.?|sto\.?|y)$/i;
function splitName(raw) {
  const n = { prefix: '', first: '', middle: '', last: '', suffix: '' };
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  const hp = []; let m; while ((m = s.match(HON))) { hp.push(m[1].replace(/^./, x => x.toUpperCase()).replace(/\.?$/, '.')); s = s.slice(m[0].length); }
  n.prefix = hp.join(' ');
  const parts = s.split(','); s = parts[0].trim(); const sx = parts.slice(1).map(x => x.trim()).filter(Boolean);
  // "DELA CRUZ, MARIA" style: comma followed by a name, not credentials
  if (sx.length === 1 && !sx[0].split(/\s+/).every(w => SUFFIX_TOK.test(w)) && /^[\p{L}.\s'-]+$/u.test(sx[0]) && sx[0].split(/\s+/).length <= 3) { const tmp = s; s = sx[0] + ' ' + tmp; sx.length = 0; n._lastFirst = tmp; }
  const tc = w => (w === w.toUpperCase() && w.replace(/[^\p{L}]/gu, '').length > 2 && !/^(II|III|IV)$/.test(w)) ? w.charAt(0) + w.slice(1).toLowerCase() : w;
  let w = s.split(' ').filter(Boolean).map(x => x.split('-').map(tc).join('-'));
  const suf = []; while (w.length > 1 && SUFFIX_TOK.test(w[w.length - 1])) suf.unshift(w.pop());
  n.suffix = [...suf, ...sx].join(', ').replace(/^(jr|sr)$/i, x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase() + '.');
  if (n._lastFirst) { const lw = n._lastFirst.split(' ').map(tc); n.last = lw.join(' '); w = w.slice(0, w.length - lw.length); }
  if (!n.last) {
    if (w.length === 1) { n.first = w[0]; return clean(n); }
    let ls = w.length - 1; while (ls > 1 && PARTICLE.test(w[ls - 1])) ls--;
    if (ls > 1 && /^(de|del|dela|san|sta\.?|sto\.?)$/i.test(w[ls - 1])) ls--;
    n.last = w.slice(ls).join(' '); w = w.slice(0, ls);
  }
  const mi = w.findIndex((x, i) => i > 0 && /^\p{Lu}\.?$/u.test(x));
  if (mi > 0) { n.middle = w[mi].replace(/^(\p{Lu})$/u, '$1.'); n.first = w.slice(0, mi).join(' '); }
  else n.first = w.join(' ');
  return clean(n);
  function clean(o) { delete o._lastFirst; return o; }
}

/* ---------- on-device OCR (Tesseract) ---------- */
let ocrWorker = null, ocrLoading = null, ocrLog = null;
async function getOCR() {
  if (ocrWorker) return ocrWorker;
  if (!ocrLoading) ocrLoading = (async () => {
    if (!window.Tesseract) await loadScript('tesseract.min.js');
    const base = new URL('.', location.href).href.replace(/\/$/, '');
    const w = await Tesseract.createWorker('eng', 1, { workerPath: base + '/worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false, logger: m => ocrLog && ocrLog(m) });
    await w.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1' });
    ocrWorker = w; return w;
  })().catch(e => { ocrLoading = null; throw e; });
  return ocrLoading;
}
let ocrChain = Promise.resolve();
const ocrLocked = fn => { const p = ocrChain.then(fn, fn); ocrChain = p.catch(() => {}); return p; };
function prepForOCR(bmp) {
  const s = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), up = Math.max(bmp.width, bmp.height) < 900 ? 2 : 1;
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s * up); cv.height = Math.round(bmp.height * s * up);
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const img = ctx.getImageData(0, 0, cv.width, cv.height), d = img.data; let lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; d[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
  const r = hi - lo || 1;
  for (let i = 0; i < d.length; i += 4) { const g = Math.max(0, Math.min(255, (d[i] - lo) * 255 / r)); d[i] = d[i + 1] = d[i + 2] = g; }
  ctx.putImageData(img, 0, 0); return cv;
}

/* ---------- business-card text → fields ---------- */
const TITLE_RE = /\b(director|manager|engineer|officer|president|ceo|cto|coo|cfo|cio|cmo|founder|co-founder|head|lead|professor|dean|chair(man|person)?|consultant|specialist|analyst|coordinator|assistant|associate|partner|owner|proprietor|vp|vice|executive|supervisor|architect|developer|designer|administrator|representative|agent|chief|secretary|treasurer|mayor|councilor|councillor|kagawad|attorney|lawyer|physician|nurse|teacher|faculty|instructor|lecturer|researcher|scientist|sales|marketing|advisor|adviser|principal|staff|intern|program|project|account|business development|operations|technician|accountant|auditor|broker|realtor|editor|writer|producer|photographer|chef|pastor|mentor|incubation|investor|superintendent|chief of staff|secretary general)\b/i;
const ORG_RE = /\b(inc|incorporated|corp|corporation|co\.|company|ltd|llc|llp|opc|university|universidad|college|school|academy|institute|foundation|bank|group|solutions|technologies|technology|tech|enterprises?|holdings|services|agency|department|dept|ministry|bureau|office of|government|hospital|clinic|medical|center|centre|association|society|council|cooperative|coop|ventures|labs?|studio|consulting|consultancy|partners|industries|international|global|systems|digital|media|marketing|trading|realty|properties|pharma|motors|resort|hotel|restaurant|cafe|store|shop|incubator|tbi|dost|dti|deped|ched|dict|lgu|ngo|startup|network|federation|chamber|church|parish|diocese|archdiocese|province of|city of|municipality of|barangay)\b/i;
const ADDR_RE = /\b(st\.?|street|ave\.?|avenue|road|rd\.?|blvd|boulevard|hwy|highway|brgy\.?|barangay|bgy|purok|sitio|subd\.?|subdivision|village|vill\.?|phase|blk|block|lot|unit|suite|floor|flr|bldg\.?|building|tower|plaza|province|municipality|zone|district|metro|manila|cebu|davao|naga|legazpi|iriga|sorsogon|quezon|makati|taguig|pasig|camarines|albay|catanduanes|masbate|philippines|usa|singapore)\b|\b\d{4}\b(?!\s*-)/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const FB_RE = /(?:(?:https?:\/\/)?(?:www\.|m\.)?(?:facebook\.com|fb\.com|fb\.me)\/[\w.\-\/?=]+)|(?:\b(?:fb|facebook)\s*[:\-]\s*@?([\w.\-]{3,}))/i;
const LI_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|company|pub)\/[\w\-%\/]+/i;
const WEB_RE = /\b((https?:\/\/)?(www\.)?[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.(com|net|org|edu|gov|ph|io|co|ai|app|biz|info|me|tech|asia|dev|xyz|online|store|site|us|uk|sg|th|jp)(\.[a-z]{2})?(\/[^\s]*)?)\b/i;
const PHONE_RE = /(\+?\(?\d[\d\s().\-\/]{6,}\d)/g;
function normPH(n) { const d = n.replace(/[^\d+]/g, ''); if (/^09\d{9}$/.test(d)) return '+63' + d.slice(1); if (/^639\d{9}$/.test(d)) return '+' + d; if (/^\+639\d{9}$/.test(d)) return d; if (/^9\d{9}$/.test(d)) return '+63' + d; return n.replace(/\s+/g, ' ').trim(); }
const isMobilePH = d => /^(\+?63|0)?9\d{9}$/.test(d.replace(/[^\d+]/g, ''));
function cleanOCR(t) {
  return String(t).replace(/[|]/g, 'l').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s*@\s*/g, '@').replace(/\(at\)|\[at\]/gi, '@')
    .split(/\r?\n/).map(s => s.replace(/\s{2,}/g, ' ').replace(/^[^\p{L}\p{N}+(@]+|[^\p{L}\p{N}).]+$/gu, '').trim()).filter(s => s.length > 1);
}
function parseCardText(text) {
  const lines = cleanOCR(text), used = new Set(), c = blank(), extra = [], emails = [], phones = [];
  lines.forEach((ln, i) => {
    let rest = ln;
    const em = rest.match(EMAIL_RE); if (em) { em.forEach(e => emails.push(e.replace(/[.,;]+$/, ''))); used.add(i); rest = rest.replace(EMAIL_RE, ' '); }
    const fb = rest.match(FB_RE); if (fb && !c.facebook) { c.facebook = fb[1] ? fb[1] : fb[0]; used.add(i); rest = rest.replace(fb[0], ' '); }
    const li = rest.match(LI_RE); if (li && !c.linkedin) { c.linkedin = li[0]; used.add(i); rest = rest.replace(li[0], ' '); }
    const w = rest.match(WEB_RE); if (w && !c.website && !/@/.test(w[0])) { c.website = w[1].replace(/[.,;]+$/, ''); used.add(i); rest = rest.replace(w[0], ' '); }
    const ph = rest.match(PHONE_RE);
    if (ph) ph.forEach(p => { const dg = p.replace(/\D/g, ''); if (dg.length < 7 || dg.length > 15) return; const lbl = rest.toLowerCase(); phones.push({ n: p, mob: isMobilePH(p) || /\b(mobile|mob|cell|cp|m|viber|whatsapp)\b\s*[:.]?/.test(lbl), fax: /\bfax\b|\bf\s*[:.]/.test(lbl) }); used.add(i); });
  });
  if (emails[0]) c.email = emails[0]; emails.slice(1).forEach(e => extra.push(e));
  phones.forEach(p => { const n = normPH(p.n); if (p.fax) extra.push('Fax ' + n); else if (p.mob && !c.mobile) c.mobile = n; else if (!c.phone) c.phone = n; else if (!c.mobile) c.mobile = n; else extra.push('Tel ' + n); });
  const free = lines.map((l, i) => ({ l, i })).filter(x => !used.has(x.i));
  const nameCand = free.filter(x => x.i < 9 && !/\d/.test(x.l) && !TITLE_RE.test(x.l.replace(HON, '')) && !ORG_RE.test(x.l) && !ADDR_RE.test(x.l))
    .map(x => { const words = x.l.replace(HON, '').split(/,/)[0].trim().split(/\s+/); const capsOk = words.every(w => /^[\p{Lu}][\p{L}'.-]*$/u.test(w) || /^[\p{Lu}]\.?$/u.test(w) || PARTICLE.test(w)); return { ...x, score: (words.length >= 2 && words.length <= 6 ? 3 : 0) + (capsOk ? 3 : 0) + (HON.test(x.l) ? 2 : 0) + (/,\s*\S/.test(x.l) ? .5 : 0) - x.i * 0.4 }; })
    .filter(x => x.score > 2).sort((a, b) => b.score - a.score);
  if (nameCand[0]) { used.add(nameCand[0].i); Object.assign(c, splitName(nameCand[0].l)); }
  const left = () => free.filter(x => !used.has(x.i));
  const t = left().find(x => TITLE_RE.test(x.l) && !ORG_RE.test(x.l)) || left().find(x => TITLE_RE.test(x.l));
  if (t) { c.title = t.l; used.add(t.i); }
  const o = left().find(x => ORG_RE.test(x.l) && !ADDR_RE.test(x.l)) || left().find(x => ORG_RE.test(x.l));
  if (o) { c.company = o.l; used.add(o.i); }
  const ad = left().filter(x => ADDR_RE.test(x.l));
  if (ad.length) { c.address = ad.map(x => x.l).join(', ').replace(/,\s*,/g, ','); ad.forEach(x => used.add(x.i)); }
  if (!c.company) { const cap = left().find(x => x.l.length > 3 && x.l === x.l.toUpperCase() && /[A-Z]{3}/.test(x.l)); if (cap) { c.company = cap.l; used.add(cap.i); } }
  c.notes = extra.join(' — ');
  return { c, lines };
}

/* ---------- one photo → contact details ---------- */
function thumb(bmp, max = 1280, q = .8) { const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); }
async function toBitmap(blob) { try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { return await createImageBitmap(blob); } }
/* ---------- AI reading (Claude via the user's own Anthropic API key) ---------- */
const AI_MODELS = { fast: 'claude-haiku-5-5', best: 'claude-sonnet-5-5' };
const aiKey = () => store.get('ctc_aikey', '');
const aiOn = () => store.get('ctc_aion', true) && !!aiKey();
const aiReady = () => aiOn() && navigator.onLine;
const AI_PROMPT = `You read business cards, name tags, ID lanyards and email signatures, often from the Philippines. Extract the details of the main person in the image.
Reply with ONLY one JSON object, no other text, with exactly these string keys:
prefix, first, middle, last, suffix, title, company, mobile, phone, email, website, facebook, linkedin, address, notes
Rules:
- Use "" for anything not visible. Never invent details.
- prefix: honorifics like Engr., Atty., Dr., Arch., Hon., Prof. suffix: Jr., Sr., III, and credentials like PhD, MBA, CPA, MS ECE.
- Filipino names: "Ma." is part of the first name; a single letter like "B." is the middle initial; keep surname particles together (dela Cruz, de los Santos, San Jose).
- mobile is a cellphone; phone is an office/landline. Write Philippine mobiles as +639XXXXXXXXX (0917... becomes +63917...). Keep landlines as printed, e.g. (054) 472-1234.
- facebook and linkedin: the URL or handle as printed. website: the company site.
- company: the organization's proper name (fix ALL-CAPS to normal capitalisation unless it is an acronym).
- notes: anything useful left over — extra emails or numbers, Viber/WhatsApp/Telegram, fax, taglines, a second person on the card.`;
function blobToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
async function bmpToJpeg(bmp, max = 1568, q = .85) { const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); }
async function callClaude(content, maxTokens = 900, timeoutMs = 30000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': aiKey(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: AI_MODELS[store.get('ctc_aimodel', 'fast')] || AI_MODELS.fast, max_tokens: maxTokens, messages: [{ role: 'user', content }] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const m = (j.error && j.error.message) || ('HTTP ' + r.status); const err = new Error(r.status === 401 ? 'API key not accepted' : /credit|billing/i.test(m) ? 'No API credits left' : r.status === 429 || r.status === 529 ? 'AI is busy' : m); err.status = r.status; throw err; }
    return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  } catch (e) { if (e.name === 'AbortError') throw new Error('Signal too slow'); if (e instanceof TypeError) throw new Error('No connection'); throw e; }
  finally { clearTimeout(t); }
}
async function aiRead(bmp) {
  const data = await blobToB64(await bmpToJpeg(bmp));
  const txt = await callClaude([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }, { type: 'text', text: AI_PROMPT }]);
  const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error('AI found no details');
  const d = JSON.parse(m[0]), c = blank();
  F.forEach(([k]) => { if (typeof d[k] === 'string') c[k] = d[k].trim(); });
  ['mobile', 'phone'].forEach(k => { if (c[k] && isMobilePH(c[k])) c[k] = normPH(c[k]); });
  if (!hasAny(c)) throw new Error('AI found no details');
  return c;
}
let aiLastErr = '';
async function analyze(blob, onStage, opts = {}) {
  const bmp = await toBitmap(blob);
  try {
    const photo = thumb(bmp);
    let qrText = ''; try { qrText = await findQR(bmp); } catch (e) {}
    if (qrText) { const q = parseQR(qrText); if (q) return { c: q.c, tags: q.tags, photo: q.photo || photo, lines: [], src: 'QR code' }; }
    aiLastErr = '';
    if (!opts.noAI && aiReady()) {
      onStage && onStage('ai', qrText);
      try { const c = await aiRead(bmp); if (qrText) c.notes = [c.notes, 'QR: ' + qrText.slice(0, 300)].filter(Boolean).join(' — '); return { c, tags: [], photo, lines: [], src: 'Photo (AI)' }; }
      catch (e) { aiLastErr = e.message || String(e); onStage && onStage('aifail', aiLastErr); }
    }
    onStage && onStage('ocr', qrText);
    const w = await getOCR();
    const { data } = await ocrLocked(() => w.recognize(prepForOCR(bmp)));
    const { c, lines } = parseCardText(data.text || '');
    if (qrText) c.notes = [c.notes, 'QR: ' + qrText.slice(0, 300)].filter(Boolean).join(' — ');
    return { c, tags: [], photo, lines, src: 'Photo (on-device)' };
  } finally { bmp.close && bmp.close(); }
}
async function shrinkBlob(file, max = 1800) { const bmp = await toBitmap(file); const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close && bmp.close(); return await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)); }

/* ---------- data ---------- */
let contacts = store.get('ctc_contacts', []), acts = store.get('ctc_acts', []), outbox = store.get('ctc_outbox', []), snaps = store.get('ctc_snaps', []);
contacts.forEach(e => { e.c = Object.assign(blank(), e.c); if (!Array.isArray(e.tags)) e.tags = []; if (!Array.isArray(e.events)) e.events = e.event ? [e.event] : []; delete e.event; if (!Array.isArray(e.done)) e.done = []; });
let curEvent = store.get('ctc_event', '');
let lastBackup = store.get('ctc_lastBackup', 0), changedSince = store.get('ctc_changed', 0);
const saveC = () => { store.set('ctc_contacts', contacts); changedSince = Date.now(); store.set('ctc_changed', changedSince); badges(); };
const saveO = () => { store.set('ctc_outbox', outbox); badges(); };
const saveS = () => { store.set('ctc_snaps', snaps); badges(); queueUI(); };
const KIND = { added:'Added', edited:'Edited', merged:'Merged', downloaded:'Saved to phone', shared:'Shared', queued:'Queued email', emailed:'Card emailed', texted:'Texted', viber:'Viber', whatsapp:'WhatsApp', messenger:'Messenger', followup:'Follow-up set', followdone:'Followed up', snapped:'Photos taken', deleted:'Deleted', wiped:'All deleted', imported:'Imported', exported:'Backup saved' };
function logAct(kind, e, note) { acts.unshift({ ts: Date.now(), kind, id: e ? e.id : null, who: e ? e.who : '', note: note || '' }); acts = acts.slice(0, 1500); store.set('ctc_acts', acts); }
function mark(e, kind, note) { if (!e) return; if (!e.done.includes(kind)) e.done.push(kind); e.updated = Date.now(); saveC(); logAct(kind, e, note); }
const isDue = e => e.followUp && !e.followDone && e.followUp <= startOfDay() + DAY - 1;
const backupDue = () => contacts.length >= 3 && changedSince > lastBackup && (Date.now() - (lastBackup || 0) > 7 * DAY);
function badges() {
  $('cCount').hidden = !contacts.length; const due = contacts.filter(isDue).length;
  $('cCount').textContent = due ? due + '!' : contacts.length; $('cCount').classList.toggle('warn', !!due);
  const n = outbox.filter(o => !o.sent).length; $('oCount').hidden = !n; $('oCount').textContent = n;
  const s = snaps.length; $('sCount').hidden = !s; $('sCount').textContent = s;
  $('mDot').hidden = !backupDue();
  $('bkState').textContent = lastBackup ? 'Last backup ' + ago(lastBackup) : contacts.length ? 'No backup yet' : 'Export, import, sync with Claude';
  $('bkState').className = backupDue() ? 'warnT' : '';
}

/* ---------- online / offline ---------- */
function netUI() { const on = navigator.onLine; $('net').textContent = on ? 'Online' : 'Offline'; $('net').classList.toggle('off', !on); if (view === 'outbox') renderOutbox(); if (step === 4) $('offNote').hidden = on; }
addEventListener('online', () => { netUI(); if (aiReady() && snaps.some(x => x.result && x.result.src === 'Photo (on-device)' && !x.aiTried)) { toast('Back online — re-reading your quick-snaps with AI…'); processQueue(); } const n = outbox.filter(o => !o.sent).length; if (n) toast(`Back online — ${n} email${n > 1 ? 's' : ''} waiting in Outbox.`); else if (backupDue()) toast('You\'re online — a good time to back up (More → Backup & sync).'); });
addEventListener('offline', netUI);

/* ---------- tabs ---------- */
let view = 'scan';
function show(v) {
  view = v;
  ['scan', 'contacts', 'outbox', 'activity', 'more'].forEach(x => $('v-' + x).hidden = x !== v);
  [...$('tabs').children].forEach(b => b.setAttribute('aria-current', b.dataset.v === v ? 'page' : 'false'));
  if (v === 'contacts') { openC = null; renderContacts(); } else { selMode = false; sel.clear(); }
  if (v === 'outbox') renderOutbox();
  if (v === 'activity') renderActs();
  if (v === 'more') morePane(null);
  if (v === 'scan') { queueUI(); evUI(); }
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v); });

/* ---------- event ---------- */
// Event names that match apart from capital letters and extra spaces are one event.
const evKey = s => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const tidyEv = s => String(s || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
function uniqEvents(list) { const m = new Map(); list.forEach(x => { const k = evKey(x); if (k && !m.has(k)) m.set(k, tidyEv(x)); }); return [...m.values()]; }
// Events that have at least one contact (for filters); plus the current event (for suggestions).
const eventsWithContacts = () => uniqEvents(contacts.flatMap(e => e.events)).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
const allEvents = () => uniqEvents([curEvent, ...contacts.flatMap(e => e.events)]);
function canonEvent(name) { const k = evKey(name); if (!k) return ''; return contacts.flatMap(e => e.events).find(x => evKey(x) === k) || (evKey(curEvent) === k ? tidyEv(curEvent) : tidyEv(name)); }
const hasEvent = (e, name) => e.events.some(x => evKey(x) === evKey(name));
function normalizeEvents() { // one spelling per event (the most used), no repeats on a contact
  const count = new Map(), best = new Map();
  contacts.forEach(e => e.events.forEach(x => { const k = evKey(x), t = tidyEv(x); if (!k) return; const c = (count.get(k + '|' + t) || 0) + 1; count.set(k + '|' + t, c); if (!best.has(k) || c > count.get(k + '|' + best.get(k))) best.set(k, t); }));
  let changed = false;
  contacts.forEach(e => { const nx = uniqEvents(e.events.map(x => best.get(evKey(x)) || x)); if (JSON.stringify(nx) !== JSON.stringify(e.events)) { e.events = nx; changed = true; } });
  if (curEvent && best.has(evKey(curEvent))) { curEvent = best.get(evKey(curEvent)); store.set('ctc_event', curEvent); }
  if (changed) store.set('ctc_contacts', contacts);
}
normalizeEvents();
function evUI() {
  $('evName').textContent = curEvent || 'none'; $('btnEv').textContent = curEvent ? 'Change' : 'Set event';
  const dl = $('evList'); dl.textContent = ''; allEvents().forEach(v => { const o = el('option'); o.value = v; dl.append(o); });
}
$('btnEv').addEventListener('click', () => { $('evEdit').hidden = !$('evEdit').hidden; $('evIn').value = curEvent; if (!$('evEdit').hidden) $('evIn').focus(); });
$('evSave').addEventListener('click', () => { curEvent = canonEvent($('evIn').value); store.set('ctc_event', curEvent); $('evEdit').hidden = true; evUI(); if (!curId) $('cEvent').value = curEvent; toast(curEvent ? 'New contacts will be tagged "' + curEvent + '".' : 'No event set.'); });
$('evClear').addEventListener('click', () => { curEvent = ''; store.set('ctc_event', ''); $('evEdit').hidden = true; evUI(); if (!curId) $('cEvent').value = ''; });

/* ---------- tags ---------- */
let curTags = [];
const allTags = () => [...new Set([...TAGS_DEF, ...store.get('ctc_tags', []), ...contacts.flatMap(e => e.tags)])];
function tagUI() {
  const box = $('tagChips'); box.textContent = '';
  [...new Set([...allTags(), ...curTags])].forEach(t => { const b = el('button', t); b.setAttribute('aria-pressed', curTags.includes(t)); b.addEventListener('click', () => { curTags = curTags.includes(t) ? curTags.filter(x => x !== t) : [...curTags, t]; tagUI(); }); box.append(b); });
}
$('tagAdd').addEventListener('click', () => { const t = $('tagNew').value.trim(); if (!t) return; store.set('ctc_tags', [...new Set([...store.get('ctc_tags', []), t])]); if (!curTags.includes(t)) curTags.push(t); $('tagNew').value = ''; tagUI(); });
$('tagNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('tagAdd').click(); } });

/* ---------- wizard ---------- */
let step = 1, curId = null, src = 'Typed in', curPhoto = null, mailEdited = false, smsEdited = false, ocrLines = [], curSnap = null, fuDays = 0, dupOf = null, dupDecided = false;
const cur = () => contacts.find(x => x.id === curId);
const FOOT = { 1: ['', 'Type it in instead'], 2: ['Back', 'Save & continue'], 3: ['Back', 'Save contact'], 4: ['Back', 'Done — next contact'] };
function go(n) {
  step = n;
  document.querySelectorAll('.step').forEach(s => s.hidden = +s.dataset.step !== n);
  [...$('steps').children].forEach(b => { const s = +b.dataset.s; b.setAttribute('aria-current', s === n ? 'step' : 'false'); b.classList.toggle('done', s < n); });
  $('back').hidden = n === 1; $('back').textContent = FOOT[n][0];
  $('next').textContent = n === 1 && hasAny(getC()) ? 'Next' : n === 4 && snaps.length ? `Next card (${snaps.length} left)` : FOOT[n][1];
  if (n === 2) tagUI();
  if (n === 3) { renderSum(); $('optPhoto').disabled = !curPhoto; if (!curPhoto) $('optPhoto').checked = false; fuSegUI(); }
  if (n === 4) { refreshMsgs(); $('offNote').hidden = navigator.onLine; chanUI(); }
  $('wizScroll').scrollTop = 0;
}
$('steps').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; const s = +b.dataset.s; if (s > 2 && step <= 2 && !commit()) return go(2); go(s); });
$('back').addEventListener('click', () => go(Math.max(1, step - 1)));
$('next').addEventListener('click', () => { if (step === 1) return go(2); if (step === 2) { if (commit()) go(3); return; } if (step === 3) return doSave(); if (snaps.length) { resetWizard(true); reviewNext(); } else resetWizard(); });

function findDup(c, selfId) {
  const em = (c.email || '').toLowerCase(), mob = digits(intl(c.mobile)).slice(-10), nm = [c.first, c.last].join(' ').toLowerCase().trim();
  return contacts.find(e => e.id !== selfId && ((em && (e.c.email || '').toLowerCase() === em) || (mob.length >= 10 && digits(intl(e.c.mobile)).slice(-10) === mob) || (nm.length > 3 && c.last && [e.c.first, e.c.last].join(' ').toLowerCase().trim() === nm)));
}
function commit() {
  const c = getC();
  if (!hasAny(c)) { status('st2', 'Add at least a name, company, email or number first.', 'bad'); return false; }
  const ev = canonEvent($('cEvent').value); let e = cur(); const now = Date.now();
  if (!e && !dupDecided) { const d = findDup(c); if (d) { dupOf = d; $('dupTxt').textContent = `${d.who}${d.c.company ? ' (' + d.c.company + ')' : ''} is already in your contacts${d.events.length ? ' — met at ' + d.events.join(', ') : ''}. Same person?`; $('dup').hidden = false; go(2); return false; } }
  if (!e) { e = { id: newId(), c, who: whoOf(c), done: [], src, created: now, updated: now, photo: !!curPhoto, tags: [...curTags], events: ev ? [ev] : [], followUp: null, followDone: false }; contacts.unshift(e); curId = e.id; if (curPhoto) idb.photos.set(e.id, curPhoto); saveC(); logAct('added', e, [src, ev].filter(Boolean).join(' · ')); }
  else { const ch = JSON.stringify(e.c) !== JSON.stringify(c) || JSON.stringify(e.tags) !== JSON.stringify(curTags) || (ev && !hasEvent(e, ev)); e.c = c; e.who = whoOf(c); e.tags = [...curTags]; if (ev && !hasEvent(e, ev)) e.events.push(ev); e.updated = now; if (curPhoto && !e.photo) { e.photo = true; idb.photos.set(e.id, curPhoto); } saveC(); if (ch) logAct('edited', e); }
  if (curSnap) { idb.snaps.del(curSnap.id); snaps = snaps.filter(s => s.id !== curSnap.id); curSnap = null; saveS(); $('snapBar').hidden = true; }
  $('dup').hidden = true; setEditing(null); status('st2', ''); return true;
}
$('btnKeepBoth').addEventListener('click', () => { dupDecided = true; $('dup').hidden = true; if (commit()) go(3); });
$('btnMerge').addEventListener('click', () => {
  const d = dupOf, c = getC(), ev = canonEvent($('cEvent').value); if (!d) return;
  const old = Object.assign({}, d.c), moved = [];
  F.forEach(([k]) => { if (!c[k]) return; if (!d.c[k]) d.c[k] = c[k]; else if (k === 'notes') { if (!d.c.notes.includes(c.notes)) d.c.notes += ' — ' + c.notes; } else if (d.c[k] !== c[k] && ['title', 'company', 'mobile', 'phone', 'email', 'address'].includes(k)) { moved.push(`Previous ${k}: ${old[k]}`); d.c[k] = c[k]; } });
  if (moved.length) d.c.notes = [d.c.notes, moved.join('; ')].filter(Boolean).join(' — ');
  d.tags = [...new Set([...d.tags, ...curTags])]; if (ev && !hasEvent(d, ev)) d.events.push(ev);
  d.who = whoOf(d.c); d.updated = Date.now(); if (curPhoto && !d.photo) { d.photo = true; idb.photos.set(d.id, curPhoto); }
  saveC(); logAct('merged', d, ev); curId = d.id; dupOf = null; $('dup').hidden = true;
  if (curSnap) { idb.snaps.del(curSnap.id); snaps = snaps.filter(s => s.id !== curSnap.id); curSnap = null; saveS(); $('snapBar').hidden = true; }
  fillForm(d.c); curTags = [...d.tags]; toast('Merged into ' + d.who + '.'); go(3);
});
function setEditing(e) { $('editing').hidden = !e; if (e) $('editTxt').textContent = 'Editing: ' + e.who; }
function fillForm(c, e) { F.forEach(([k]) => $('c_' + k).value = (c && c[k]) || ''); curTags = e ? [...e.tags] : []; $('cEvent').value = e ? (e.events[e.events.length - 1] || '') : curEvent; mailEdited = smsEdited = false; delete $('mTo').dataset.touched; refreshMsgs(true); }
function setOCR(lines) {
  ocrLines = lines || []; $('ocrBox').hidden = !ocrLines.length; $('assign').hidden = true;
  const box = $('ocrChips'); box.textContent = '';
  ocrLines.forEach((l, i) => { const b = el('button', l); b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => pickChip(i, b)); box.append(b); });
}
let chipSel = null;
function pickChip(i, b) {
  [...$('ocrChips').children].forEach(x => x.setAttribute('aria-pressed', 'false'));
  if (chipSel === i) { chipSel = null; $('assign').hidden = true; return; }
  chipSel = i; b.setAttribute('aria-pressed', 'true');
  const a = $('assign'); a.textContent = ''; a.hidden = false;
  [['name', 'Full name'], ...F.map(([k, l]) => [k, l.split(' (')[0]])].forEach(([k, l]) => {
    const btn = el('button', l); btn.addEventListener('click', () => {
      const v = ocrLines[chipSel];
      if (k === 'name') { const n = splitName(v); ['prefix', 'first', 'middle', 'last', 'suffix'].forEach(f => $('c_' + f).value = n[f] || ''); }
      else if (k === 'notes') $('c_notes').value = [$('c_notes').value, v].filter(Boolean).join(' — ');
      else if (k === 'address' && $('c_address').value) $('c_address').value += ', ' + v;
      else $('c_' + k).value = (k === 'mobile' || k === 'phone') ? normPH(v.replace(/^[^\d+]+/, '')) : k === 'email' ? (v.match(EMAIL_RE) || [v])[0] : v;
      refreshMsgs(); chipSel = null; a.hidden = true; [...$('ocrChips').children].forEach(x => x.setAttribute('aria-pressed', 'false'));
    }); a.append(btn);
  });
}
function resetWizard(keepPhoto) {
  fillForm(null); curId = null; src = 'Typed in'; curPhoto = null; curSnap = null; dupOf = null; dupDecided = false; fuDays = 0; setEditing(null); setOCR([]);
  $('dup').hidden = true; $('snapBar').hidden = true;
  if (!keepPhoto) { const pv = $('prev'); pv.removeAttribute('src'); pv.hidden = true; $('capEmpty').hidden = false; }
  $('prog').hidden = true; $('optPhoto').checked = $('defPhoto').checked; $('optQueue').checked = $('defQueue').checked;
  ['st1', 'st2', 'st3', 'st4'].forEach(id => status(id, '')); go(1);
}
$('btnCancelEdit').addEventListener('click', () => { resetWizard(); show('contacts'); });
F.forEach(([k]) => $('c_' + k).addEventListener('input', () => { refreshMsgs(); if (step === 1) go(1); if (!$('dup').hidden) { $('dup').hidden = true; dupDecided = false; } }));
async function avatarInto(box, e, c) { box.textContent = initials(c); if (e && e.photo) { const p = await idb.photos.get(e.id); if (p) { const i = el('img'); i.src = p; i.alt = ''; box.textContent = ''; box.append(i); } } }
function renderSum() {
  const c = getC(), box = $('sum3'); box.textContent = '';
  const av = el('div', initials(c), 'av'); if (curPhoto) { av.textContent = ''; const i = el('img'); i.src = curPhoto; i.alt = ''; av.append(i); }
  const t = el('div'), e = cur(); t.append(el('b', whoOf(c)), el('span', [[c.title, c.company].filter(Boolean).join(' · ') || c.email || c.mobile || '', e && e.events.length ? '@ ' + e.events.join(', ') : '', e && e.tags.length ? e.tags.join(', ') : ''].filter(Boolean).join(' — ')));
  box.append(av, t);
}

/* ---------- capture: single + quick-snap ---------- */
$('quick').checked = store.get('ctc_quick', false);
function quickUI() { const q = $('quick').checked; $('capTitle').textContent = q ? 'Quick-snap' : 'Capture the card'; $('capSub').textContent = q ? 'Snap card after card — review them later, even on the way home. Works offline.' : 'Business card, contact QR code, name tag or email signature. Works offline.'; $('capHint').textContent = q ? 'Tap to snap the next card' : 'Tap to take a photo'; $('btnCam').textContent = q ? 'Snap next card' : 'Take photo'; }
$('quick').addEventListener('change', () => { store.set('ctc_quick', $('quick').checked); quickUI(); });
quickUI();
$('btnCam').addEventListener('click', () => $('fCam').click());
$('btnUp').addEventListener('click', () => $('fUp').click());
$('cap').addEventListener('click', () => $('fCam').click());
$('cap').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fCam').click(); } });
['fCam', 'fUp'].forEach(id => $(id).addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return; if ($('quick').checked || fs.length > 1) fs.forEach(addSnap); else handle(fs[0]); }));
$('cap').addEventListener('dragover', e => e.preventDefault());
$('cap').addEventListener('drop', e => { e.preventDefault(); const fs = [...e.dataTransfer.files].filter(x => x.type.startsWith('image/')); if (fs.length > 1 || $('quick').checked) fs.forEach(addSnap); else if (fs[0]) handle(fs[0]); });

let snapSession = 0;
async function addSnap(file) {
  try {
    const blob = await shrinkBlob(file), id = newId();
    await idb.snaps.set(id, blob);
    snaps.push({ id, ts: Date.now(), event: curEvent, status: 'new' }); saveS();
    snapSession++; const pv = $('prev'); pv.src = URL.createObjectURL(blob); pv.hidden = false; $('capEmpty').hidden = true;
    $('snapCount').hidden = false; $('snapCount').textContent = snapSession + ' snapped';
    status('st1', `Saved. ${snaps.length} card${snaps.length > 1 ? 's' : ''} waiting for review — snap the next one.`, 'ok');
    if (snapSession === 1) logAct('snapped', null, curEvent);
    processQueue();
  } catch (e) { status('st1', 'Couldn\'t keep that photo (' + (e.message || e) + ').', 'bad'); }
}
function queueUI() {
  const n = snaps.length, ready = snaps.filter(s => s.status === 'read').length;
  $('queueBar').hidden = !n || step !== 1;
  $('queueTxt').textContent = `${n} card photo${n > 1 ? 's' : ''} to review${ready < n ? ` (${ready} read so far)` : ''}.`;
}
let qRunning = false;
async function processQueue() {
  if (qRunning) return; qRunning = true;
  try {
    for (;;) {
      if (aiReady()) snaps.forEach(x => { if (x.status === 'read' && x.result && x.result.src === 'Photo (on-device)' && !x.aiTried && (!curSnap || curSnap.id !== x.id)) x.status = 'new'; });
      const s = snaps.find(x => x.status === 'new'); if (!s) break;
      const blob = await idb.snaps.get(s.id); if (!blob) { snaps = snaps.filter(x => x !== s); saveS(); continue; }
      try { const tryAI = aiReady(); const r = await analyze(blob); if (tryAI) s.aiTried = true; s.result = { c: r.c, tags: r.tags, lines: r.lines, src: r.src, photo: r.photo }; s.status = 'read'; }
      catch (e) { s.status = 'failed'; s.err = String(e.message || e); }
      saveS();
    }
  } finally { qRunning = false; }
}
$('btnReviewQ').addEventListener('click', reviewNext);
async function reviewNext() {
  const s = snaps[0]; if (!s) { resetWizard(); return; }
  resetWizard(true); curSnap = s;
  const blob = await idb.snaps.get(s.id);
  if (blob) { const pv = $('prev'); pv.src = URL.createObjectURL(blob); pv.hidden = false; $('capEmpty').hidden = true; }
  $('snapBar').hidden = false; $('snapTxt').textContent = `Reviewing photo 1 of ${snaps.length}${s.event ? ' · ' + s.event : ''}`;
  if (s.status !== 'read' && blob) {
    go(1); status('st1', 'Reading this card…'); $('prog').hidden = false; $('progBar').style.width = '30%';
    try { const r = await analyze(blob); s.result = { c: r.c, tags: r.tags, lines: r.lines, src: r.src, photo: r.photo }; s.status = 'read'; saveS(); }
    catch (e) { status('st1', 'Couldn\'t read it — type the details.', 'bad'); }
    $('prog').hidden = true;
  }
  const r = s.result || { c: blank(), tags: [], lines: [], src: 'Typed in', photo: null };
  fillForm(r.c); curTags = [...(r.tags || [])]; $('cEvent').value = s.event || curEvent; curPhoto = r.photo; src = r.src; setOCR(r.lines);
  $('snapBar').hidden = false; status('st2', hasAny(r.c) ? 'Check the details, then Save & continue.' : 'Couldn\'t read much — fill in what you need or tap lines under Scanned text.', hasAny(r.c) ? 'ok' : 'bad');
  go(2);
}
$('btnSkipSnap').addEventListener('click', () => { if (!curSnap) return; idb.snaps.del(curSnap.id); snaps = snaps.filter(s => s.id !== curSnap.id); curSnap = null; saveS(); toast('Photo discarded.'); if (snaps.length) reviewNext(); else resetWizard(); });

let busy = false;
async function handle(file) {
  if (busy) return; busy = true;
  curId = null; curSnap = null; setEditing(null); setOCR([]); dupDecided = false;
  const pv = $('prev'); pv.src = URL.createObjectURL(file); pv.hidden = false; $('capEmpty').hidden = true; $('snapCount').hidden = true;
  status('st1', 'Checking for a QR code…');
  try {
    $('prog').hidden = false; $('progBar').style.width = '3%';
    ocrLog = m => { if (m.status === 'recognizing text') $('progBar').style.width = Math.round(25 + m.progress * 75) + '%'; else if (/loading|initializ/.test(m.status)) { $('progBar').style.width = Math.round(3 + (m.progress || 0) * 20) + '%'; status('st1', 'Getting the text reader ready (first time takes a little longer)…'); } };
    const r = await analyze(file, (stage, x) => {
      if (stage === 'ai') { status('st1', 'Reading the card with AI…'); $('progBar').style.width = '40%'; }
      else if (stage === 'aifail') status('st1', `AI reading didn't work (${x}) — reading on your phone instead…`);
      else status('st1', x ? 'The QR code isn\'t a contact — reading the card text…' : 'Reading the card text on your phone…');
    });
    $('progBar').style.width = '100%';
    if (r.src === 'Photo (on-device)' && !r.lines.length) { status('st1', 'No text found — try a closer, sharper photo in good light, or type it in.', 'bad'); return; }
    fillForm(r.c); curTags = [...(r.tags || [])]; curPhoto = r.photo; src = r.src; setOCR(r.lines);
    const got = F.filter(([k]) => r.c[k]).length;
    status('st1', ''); status('st2', r.src === 'QR code' ? 'Read from the QR code — check the details.' : r.src === 'Photo (AI)' ? `Read with AI: ${got} detail${got === 1 ? '' : 's'} — check them.` : `Read on your phone: ${got} detail${got === 1 ? '' : 's'}${aiLastErr ? ' (AI: ' + aiLastErr + ')' : ''}. Missing something? Tap it under "Scanned text".${aiOn() ? ' You can re-read with AI later from the contact\'s page.' : ''}`, 'ok');
    $('ocrBox').open = r.src !== 'QR code' && got < 5; go(2);
  } catch (e) { status('st1', 'Couldn\'t read the card (' + (e && e.message || e) + '). Try another photo or type it in.', 'bad'); }
  finally { busy = false; $('prog').hidden = true; ocrLog = null; }
}

/* ---------- save (step 3) ---------- */
function fuSegUI() { const e = cur(); [...$('fuSeg').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.d === fuDays)); }
$('fuSeg').addEventListener('click', ev => { const b = ev.target.closest('button[data-d]'); if (!b) return; fuDays = +b.dataset.d; fuSegUI(); });
function applyFollowUp(e) { if (!e) return; if (fuDays) { e.followUp = startOfDay() + fuDays * DAY + 9 * 3600000; e.followDone = false; saveC(); logAct('followup', e, fmtDate(e.followUp)); } }
async function photoFor(e) { return e && e.photo ? await idb.photos.get(e.id) : null; }
async function doSave() {
  if (!commit()) return go(2);
  const e = cur(), photo = $('optPhoto').checked ? (curPhoto || await photoFor(e)) : null;
  const where = await saveOut(vcfBlob(vcOf(e, photo)), fileName(e.c, 'Contact'), 'contacts', e.events[e.events.length - 1]);
  mark(e, 'downloaded'); applyFollowUp(e);
  status('st3', `Saved to ${where} — open it, then Add to contacts.`, 'ok');
  if ($('optQueue').checked && okMail(e.c.email)) queueFor(e, true);
  setTimeout(() => go(4), 900);
}
$('btnLater').addEventListener('click', () => { if (!commit()) return go(2); const e = cur(); applyFollowUp(e); if ($('optQueue').checked && okMail(e.c.email)) queueFor(e, true); status('st3', 'Kept in the app. Contacts → "Save all new" puts everyone on your phone at once.', 'ok'); setTimeout(() => go(4), 700); });
$('btnShareC').addEventListener('click', async () => {
  if (!commit()) return go(2);
  const e = cur(), photo = $('optPhoto').checked ? (curPhoto || await photoFor(e)) : null;
  const r = await shareFiles([new File([vcOf(e, photo)], fileName(e.c, 'Contact'), { type: 'text/vcard' })], e.who);
  if (r === true) { mark(e, 'shared'); applyFollowUp(e); status('st3', 'Shared.', 'ok'); }
  else if (r === 'cancel') status('st3', '');
  else status('st3', 'Your phone doesn\'t allow sharing contact files from here — use Save contact.', 'bad');
});

/* ---------- messages: text + email ---------- */
function vars(c, e) {
  const me = getMine(), name = [c.first, c.last].filter(Boolean).join(' '), ev = (e && e.events.length ? e.events[e.events.length - 1] : $('cEvent').value.trim()) || '';
  const myName = [me.first, me.last].filter(Boolean).join(' ');
  const sig = [[me.prefix, me.first, me.last].filter(Boolean).join(' ') + (me.suffix ? ', ' + me.suffix : ''), me.title, me.company, [me.email, me.mobile].filter(Boolean).join(' | ')].filter(Boolean).join('\n');
  return { first: c.first || name || 'there', name: name || 'there', company: c.company || 'your organization', event: ev ? ' at ' + ev : '', privacy: $('tPriv').value.trim(), my_name: myName || 'me', my_mobile: me.mobile || '', my_email: me.email || '', my_email_sep: me.mobile && me.email ? ' / ' : '', my_signature: sig };
}
const fill = (t, c, e) => { const v = vars(c, e); return t.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, ''); };
function refreshMsgs(force) {
  const c = getC(), e = cur();
  if (!$('mTo').dataset.touched || force) $('mTo').value = c.email;
  if (!mailEdited || force) { $('mSub').value = fill($('tSub').value, c, e); $('mBody').value = fill($('tBody').value, c, e); }
  if (!smsEdited || force) $('smsBody').value = fill($('tSms').value, c, e);
}
$('mTo').addEventListener('input', () => $('mTo').dataset.touched = 1);
['mSub', 'mBody'].forEach(id => $(id).addEventListener('input', () => mailEdited = true));
$('smsBody').addEventListener('input', () => smsEdited = true);
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const smsHref = (num, body) => 'sms:' + intl(num) + (isIOS ? '&' : '?') + 'body=' + encodeURIComponent(body);
const viberHref = num => 'viber://chat?number=' + encodeURIComponent(intl(num));
const waHref = (num, body) => 'https://wa.me/' + digits(intl(num)) + '?text=' + encodeURIComponent(body);
const msgrHref = fb => 'https://m.me/' + encodeURIComponent(fbHandle(fb));
function chanUI() {
  const c = getC(), num = c.mobile || c.phone;
  $('btnSms').disabled = !num; $('btnViber').disabled = !num; $('btnWa').disabled = !num; $('btnMsgr').disabled = !c.facebook;
  $('chanHint').textContent = !num ? 'Add their mobile number in Review to text them.' : 'Viber and Messenger don\'t accept a pre-written message from other apps — the text is copied, so long-press and Paste.' + (c.facebook ? '' : ' Add their Facebook in Review to use Messenger.');
}
async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
function chan(kind) {
  if (!commit()) return go(2);
  const e = cur(), c = e.c, num = c.mobile || c.phone, body = $('smsBody').value;
  if (kind === 'texted') location.href = smsHref(num, body);
  if (kind === 'whatsapp') location.href = waHref(num, body);
  if (kind === 'viber') { copy(body); location.href = viberHref(num); }
  if (kind === 'messenger') { copy(body); location.href = msgrHref(c.facebook); }
  mark(e, kind); status('st4', kind === 'texted' ? 'Your messaging app opened with the text ready — press Send.' : 'Opened. Message copied — paste it if it isn\'t there.', 'ok');
}
$('btnSms').addEventListener('click', () => chan('texted'));
$('btnViber').addEventListener('click', () => chan('viber'));
$('btnWa').addEventListener('click', () => chan('whatsapp'));
$('btnMsgr').addEventListener('click', () => chan('messenger'));

function queueFor(e, auto) {
  const c = e.c, ex = outbox.find(o => o.cid === e.id && !o.sent);
  const item = { id: ex ? ex.id : newId(), cid: e.id, who: e.who, to: (step === 4 ? $('mTo').value.trim() : '') || c.email, subject: step === 4 ? $('mSub').value : fill($('tSub').value, c, e), body: step === 4 ? $('mBody').value : fill($('tBody').value, c, e), created: ex ? ex.created : Date.now(), sent: null };
  if (ex) Object.assign(ex, item); else { outbox.unshift(item); mark(e, 'queued', item.to); }
  saveO(); if (!auto) toast('In Outbox — send it when you have signal.');
  return item;
}
const myFile = () => { const me = getMine(); return new File([vcard(me)], fileName(me, 'My contact'), { type: 'text/vcard' }); };
function mailtoHref(item) { return 'mailto:' + encodeURIComponent(item.to) + '?subject=' + encodeURIComponent(item.subject) + '&body=' + encodeURIComponent(item.body); }
async function emailWithCard(item) { // Android won't share .vcf from web apps: try share, else download card + open email
  const r = await shareFiles([myFile()], item.subject, item.body);
  if (r === true) { copy(item.to); return 'shared'; }
  if (r === 'cancel') return 'cancel';
  const me = getMine(); lastMine = await saveOut(vcfBlob(vcard(me)), fileName(me, 'My contact'), 'mine');
  setTimeout(() => { location.href = mailtoHref(item); }, 700); return 'mailto';
}
let lastMine = 'Downloads';
function markSent(item, how) { item.sent = Date.now(); item.how = how; saveO(); const e = contacts.find(x => x.id === item.cid); if (e) mark(e, 'emailed', how); else logAct('emailed', { id: null, who: item.who }, how); }
$('btnShareMail').addEventListener('click', async () => {
  if (!commit()) return go(2); const to = $('mTo').value.trim(); if (!okMail(to)) return status('st4', 'Enter a valid email address first.', 'bad');
  const item = queueFor(cur(), true); item.to = to; item.subject = $('mSub').value; item.body = $('mBody').value; saveO();
  const r = await emailWithCard(item);
  if (r === 'shared') { markSent(item, 'share'); status('st4', 'Shared — pick your email app and paste their address if needed.', 'ok'); }
  else if (r === 'mailto') status('st4', `Your card is saved in ${lastMine.replace(/\/[^/]*$/, '')} and your email app is open — tap 📎, attach it from there, Send. Then mark it sent in Outbox.`, 'ok');
});
$('btnQueue').addEventListener('click', () => { if (!commit()) return; if (!okMail($('mTo').value.trim())) return status('st4', 'Enter a valid email address first.', 'bad'); queueFor(cur()); status('st4', 'Waiting in Outbox.', 'ok'); });
$('btnMyQR').addEventListener('click', () => { show('more'); morePane('qr'); });

function renderOutbox() {
  const box = $('oList'); box.textContent = '';
  const pending = outbox.filter(o => !o.sent), sent = outbox.filter(o => o.sent).slice(0, 30);
  if (pending.length) box.append(el('div', navigator.onLine ? `You're online — ${pending.length} ready to send.` : 'You\'re offline — these will wait. Come back here when you have signal.', 'banner'));
  if (!pending.length) box.append(el('p', 'Nothing waiting. Emails you queue while offline show up here.', 'empty'));
  pending.forEach(o => box.append(outItem(o)));
  if (sent.length) { box.append(el('div', 'Sent', 'day')); sent.forEach(o => { const r = el('div', null, 'ev'); r.append(el('time', new Date(o.sent).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), el('span', 'Sent', 'k'), el('span', o.who + ' · ' + o.to)); box.append(r); }); }
}
function outItem(o) {
  const p = el('div', null, 'panel'); p.style.marginBottom = '10px';
  const h = el('div', null, 'sumc'), t = el('div'); t.append(el('b', o.who), el('span', (o.to || 'no email') + ' · queued ' + new Date(o.created).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
  h.append(el('div', initials({ first: o.who, last: o.who.split(' ').slice(-1)[0] }), 'av'), t);
  const ed = el('div'); ed.hidden = true; ed.style.cssText = 'display:grid;gap:8px;margin-bottom:10px';
  const to = el('input'); to.type = 'email'; to.value = o.to; const sub = el('input'); sub.type = 'text'; sub.value = o.subject; const bd = el('textarea'); bd.rows = 7; bd.value = o.body;
  const lt = el('label', 'To'); lt.append(to); const ls = el('label', 'Subject'); ls.append(sub); const lb = el('label', 'Message'); lb.append(bd);
  const sv = el('button', 'Save changes', 'pri'); sv.addEventListener('click', () => { o.to = to.value.trim(); o.subject = sub.value; o.body = bd.value; saveO(); renderOutbox(); });
  ed.append(lt, ls, lb, sv);
  const st = el('div', null, 'status'), a = el('div', null, 'acts');
  const s1 = el('button', 'Email with my card', 'pri');
  s1.addEventListener('click', async () => { if (!okMail(o.to)) { st.textContent = 'Add a valid email address (Edit).'; st.className = 'status bad'; return; } const r = await emailWithCard(o); if (r === 'shared') { markSent(o, 'share'); renderOutbox(); toast('Marked as sent.'); } else if (r === 'mailto') { st.textContent = `Card saved in ${lastMine.replace(/\/[^/]*$/, '')} — in your email tap 📎, attach it, Send, then "Mark as sent".`; st.className = 'status ok'; } });
  const s3 = el('button', 'Mark as sent'); s3.addEventListener('click', () => { markSent(o, 'manual'); renderOutbox(); });
  const s4 = el('button', 'Edit'); s4.addEventListener('click', () => { ed.hidden = !ed.hidden; });
  const s5 = el('button', 'Remove', 'del'); s5.addEventListener('click', () => { outbox = outbox.filter(x => x !== o); saveO(); renderOutbox(); });
  a.append(s1, s3, s4, s5); p.append(h, ed, a, st); return p;
}

/* ---------- contacts tab ---------- */
let openC = null, sortK = store.get('ctc_sort', 'recent'), fEv = '', fTg = '', selMode = false, sel = new Set();
$('btnSel').addEventListener('click', () => { selMode = !selMode; sel.clear(); renderContacts(); });
$('q').addEventListener('input', renderContacts);
$('sortSeg').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; sortK = b.dataset.k; store.set('ctc_sort', sortK); renderContacts(); });
$('fEvent').addEventListener('change', () => { fEv = $('fEvent').value; renderContacts(); });
$('fTag').addEventListener('change', () => { fTg = $('fTag').value; renderContacts(); });
$('btnAdd').addEventListener('click', () => { resetWizard(); show('scan'); go(2); $('c_first').focus({ preventScroll: true }); });
function fillSelect(sel, label, items, val) { sel.textContent = ''; const o = el('option', label); o.value = ''; sel.append(o); items.forEach(v => { const x = el('option', v); x.value = v; sel.append(x); }); sel.value = items.includes(val) ? val : ''; }
const visibleRows = () => {
  const q = $('q').value.trim().toLowerCase();
  let rows = contacts.filter(e => (!q || [e.who, ...Object.values(e.c), ...e.tags, ...e.events].join(' ').toLowerCase().includes(q)) && (!fEv || hasEvent(e, fEv)) && (!fTg || e.tags.includes(fTg)));
  const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  if (sortK === 'name') rows.sort((a, b) => cmp(a.c.last || a.who, b.c.last || b.who) || cmp(a.who, b.who));
  else if (sortK === 'company') rows.sort((a, b) => cmp(a.c.company || '~', b.c.company || '~') || cmp(a.who, b.who));
  else if (sortK === 'due') rows = rows.filter(e => e.followUp && !e.followDone).sort((a, b) => a.followUp - b.followUp);
  else rows.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return rows;
};
function renderContacts() {
  const list = $('cList'), det = $('cDet'), ban = $('cBanners');
  [...$('sortSeg').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === sortK));
  if (openC) { const e = contacts.find(x => x.id === openC); if (e) { list.hidden = true; ban.hidden = true; det.hidden = false; $('cTools').hidden = true; $('btnAdd').hidden = true; $('btnSel').hidden = true; $('cTitle').textContent = 'Contact'; renderDetail(e); return; } openC = null; }
  list.hidden = false; ban.hidden = false; det.hidden = true; $('cTools').hidden = !contacts.length; $('btnAdd').hidden = selMode; $('btnSel').hidden = !contacts.length; $('btnSel').textContent = selMode ? 'Cancel' : 'Select'; $('cTitle').textContent = selMode ? 'Select contacts' : 'Contacts';
  fillSelect($('fEvent'), 'All events', eventsWithContacts(), fEv); fEv = $('fEvent').value;
  fillSelect($('fTag'), 'All tags', [...new Set(contacts.flatMap(e => e.tags))].sort(), fTg); fTg = $('fTag').value;
  ban.textContent = '';
  if (selMode) {
    const rows0 = visibleRows(), chosen = contacts.filter(e => sel.has(e.id));
    const bar = el('div', null, 'selbar'); bar.append(el('b', chosen.length ? `${chosen.length} selected` : 'Tap people to select them'));
    const a = el('div', null, 'acts');
    const all = el('button', rows0.every(e => sel.has(e.id)) && rows0.length ? 'Clear selection' : `Select all shown (${rows0.length})`);
    all.addEventListener('click', () => { if (rows0.every(e => sel.has(e.id))) sel.clear(); else rows0.forEach(e => sel.add(e.id)); renderContacts(); });
    const each = el('button', `One .vcf each (${chosen.length})`, 'pri'); each.disabled = !chosen.length; each.addEventListener('click', () => saveEach(chosen));
    const one = el('button', `All in one .vcf (${chosen.length})`); one.disabled = !chosen.length; one.addEventListener('click', () => saveAll(chosen));
    a.append(each, one, all); bar.append(a); ban.append(bar);
  }
  const due = selMode ? [] : contacts.filter(isDue);
  if (due.length && sortK !== 'due') { const b = el('div', null, 'banner warn'); b.append(el('span', `${due.length} follow-up${due.length > 1 ? 's' : ''} due`)); const x = el('button', 'Show', 'pri'); x.addEventListener('click', () => { sortK = 'due'; renderContacts(); }); b.append(x); ban.append(b); }
  const rows = visibleRows();
  const unsaved = rows.filter(e => !e.done.includes('downloaded') && !e.done.includes('shared'));
  if (unsaved.length && !selMode) { const b = el('div', null, 'banner'); b.append(el('span', `${unsaved.length} ${fEv || fTg || $('q').value ? 'shown ' : ''}not on your phone yet`)); const x = el('button', 'Save all new', 'pri'); x.addEventListener('click', () => saveAll(unsaved)); b.append(x); ban.append(b); }
  if (backupDue() && !selMode) { const b = el('div', null, 'banner warn'); b.append(el('span', lastBackup ? `Last backup ${ago(lastBackup)}` : 'You haven\'t backed up yet — a lost phone means lost contacts.')); const x = el('button', 'Back up'); x.addEventListener('click', () => { show('more'); morePane('sync'); }); b.append(x); ban.append(b); }
  if (rows.length && (fEv || fTg) && !selMode) { const b = el('div', null, 'acts'); b.style.marginBottom = '10px'; const x = el('button', `Save these ${rows.length} to phone (.vcf)`); x.addEventListener('click', () => saveAll(rows)); b.append(x); ban.append(b); }
  list.textContent = '';
  if (!rows.length) { list.append(el('li', contacts.length ? (sortK === 'due' ? 'No follow-ups scheduled.' : 'No match.') : 'No contacts yet. Scan a card or tap + New.', 'empty')); return; }
  rows.forEach(e => {
    const li = el('li'), b = el('button', null, 'row'), t = el('div'), av = el('div', initials(e.c), 'av'), sub = el('span');
    if (e.followUp && !e.followDone) { const p = el('span', (isDue(e) ? 'Due ' : '') + fmtDate(e.followUp), 'pill' + (isDue(e) ? ' due' : '')); p.style.display = 'inline-flex'; p.style.marginRight = '6px'; sub.append(p); }
    sub.append(document.createTextNode([e.c.company, e.events[e.events.length - 1], e.tags.slice(0, 2).join(', ')].filter(Boolean).join(' · ') || (e.done.length ? e.done.map(k => KIND[k]).join(' · ') : 'Not saved to phone yet')));
    t.append(el('b', e.who), sub);
    const mk = selMode ? el('i', sel.has(e.id) ? '✓' : '', 'box' + (sel.has(e.id) ? ' on' : '')) : el('i', '›');
    b.append(av, t, mk); avatarInto(av, e, e.c);
    if (selMode) b.setAttribute('aria-pressed', sel.has(e.id));
    b.addEventListener('click', () => { if (selMode) { sel.has(e.id) ? sel.delete(e.id) : sel.add(e.id); renderContacts(); } else { openC = e.id; renderContacts(); } });
    li.append(b); list.append(li);
  });
}
async function saveAll(list) {
  if (!list.length) return;
  let t = ''; for (const e of list) t += vcOf(e, $('defPhoto').checked ? await photoFor(e) : null);
  const label = fEv || fTg || 'contacts';
  const where = await saveOut(vcfBlob(t), `${label.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'contacts'} (${list.length}).vcf`, 'contacts', fEv);
  list.forEach(e => { if (!e.done.includes('downloaded')) e.done.push('downloaded'); e.updated = e.updated || Date.now(); });
  saveC(); logAct('downloaded', null, `${list.length} contact${list.length === 1 ? "" : "s"} at once${fEv ? ' · ' + fEv : ''}`);
  toast(`Saved to ${where} — open it and choose Import / Add all (${list.length}).`); selMode = false; sel.clear(); if (view === 'contacts') renderContacts();
}
async function saveEach(list) {
  if (!list.length) return;
  if (!dirHandle && list.length > 1) toast('If Chrome asks "Download multiple files?", tap Allow.');
  let n = 0, where = '';
  for (const e of list) {
    where = await saveOut(vcfBlob(vcOf(e, $('defPhoto').checked ? await photoFor(e) : null)), fileName(e.c, 'Contact'), 'contacts', e.events[e.events.length - 1]);
    if (!e.done.includes('downloaded')) e.done.push('downloaded'); n++;
    if (!dirHandle) await new Promise(r => setTimeout(r, 450)); // give the browser time between downloads
  }
  saveC(); logAct('downloaded', null, `${n} separate .vcf file${n === 1 ? '' : 's'}`);
  toast(`Saved ${n} file${n === 1 ? '' : 's'} to ${where.replace(/\/[^/]*$/, '')}${store.get('ctc_subdirs', true) && dirHandle ? ' (sorted by event)' : ''}.`);
  selMode = false; sel.clear(); if (view === 'contacts') renderContacts();
}
function icsFor(e) {
  const p = n => String(n).padStart(2, '0'), d = new Date(e.followUp), ds = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`, e2 = new Date(e.followUp + DAY), de = `${e2.getFullYear()}${p(e2.getMonth() + 1)}${p(e2.getDate())}`;
  const ix = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const desc = [e.c.title, e.c.company, e.c.mobile, e.c.email, e.events.length ? 'Met at ' + e.events.join(', ') : '', e.c.notes].filter(Boolean).join('\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Card to Contact//EN', 'BEGIN:VEVENT', 'UID:' + e.id + '-fu@card-to-contact', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), 'DTSTART;VALUE=DATE:' + ds, 'DTEND;VALUE=DATE:' + de, 'SUMMARY:' + ix('Follow up: ' + e.who), 'DESCRIPTION:' + ix(desc), 'BEGIN:VALARM', 'TRIGGER:PT9H', 'ACTION:DISPLAY', 'DESCRIPTION:' + ix('Follow up: ' + e.who), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n');
}
async function renderDetail(e) {
  const d = $('cDet'), c = e.c; d.textContent = '';
  const back = el('button', '‹ All contacts'); back.style.marginBottom = '12px'; back.addEventListener('click', () => { openC = null; renderContacts(); });
  d.append(back);
  const ph = await photoFor(e); if (ph) { const i = el('img', null, 'photo'); i.src = ph; i.alt = 'Card photo'; d.append(i); }
  const head = el('div', null, 'sumc'), t = el('div'), av = el('div', initials(c), 'av'); t.append(el('b', [c.prefix, e.who].filter(Boolean).join(' ') + (c.suffix ? ', ' + c.suffix : '')), el('span', [c.title, c.company].filter(Boolean).join(' · ')));
  head.append(av, t); avatarInto(av, e, c);
  const st = el('div', null, 'status');
  // follow-up box
  const fu = el('div', null, 'panel'); fu.style.marginBottom = '12px';
  fu.append(el('div', e.followUp && !e.followDone ? (isDue(e) ? 'Follow-up due: ' : 'Follow up on: ') + fmtDate(e.followUp) : e.followDone ? 'Followed up ✓' : 'No follow-up set', ''));
  fu.firstChild.style.cssText = 'font-weight:600;margin-bottom:8px' + (isDue(e) ? ';color:var(--warn)' : '');
  const seg = el('div', null, 'seg');
  [[1, 'Tomorrow'], [3, '3 days'], [7, '1 week'], [14, '2 weeks'], [30, '1 month']].forEach(([n, l]) => { const b = el('button', l); b.addEventListener('click', () => { e.followUp = startOfDay() + n * DAY + 9 * 3600000; e.followDone = false; e.updated = Date.now(); saveC(); logAct('followup', e, fmtDate(e.followUp)); renderDetail(e); }); seg.append(b); });
  fu.append(seg);
  if (e.followUp && !e.followDone) { const a = el('div', null, 'acts'); a.style.marginTop = '8px'; const done = el('button', 'Mark followed up', 'pri'); done.addEventListener('click', () => { e.followDone = true; e.updated = Date.now(); saveC(); logAct('followdone', e); renderDetail(e); }); const cal = el('button', 'Add to calendar'); cal.addEventListener('click', async () => { const w = await saveOut(new Blob([icsFor(e)], { type: 'text/calendar' }), 'Follow up ' + e.who.replace(/[^\p{L}\p{N} ]/gu, '') + '.ics', 'reminders'); st.textContent = `Saved to ${w} — open it to add the reminder to your calendar.`; st.className = 'status ok'; }); a.append(done, cal); fu.append(a); }
  const dl = el('dl'); F.forEach(([k, l]) => { if (c[k]) dl.append(el('dt', l.split(' (')[0]), el('dd', c[k])); });
  dl.append(el('dt', 'Met at'), el('dd', e.events.join(', ') || '—'), el('dt', 'Tags'), el('dd', e.tags.join(', ') || '—'), el('dt', 'Source'), el('dd', e.src || '—'), el('dt', 'Done'), el('dd', e.done.map(k => KIND[k] || k).join(', ') || 'Nothing yet'), el('dt', 'Added'), el('dd', new Date(e.created || Date.now()).toLocaleString()));
  const acts = el('div', null, 'acts');
  const ed = el('button', 'Edit', 'pri'); ed.addEventListener('click', () => { fillForm(c, e); curId = e.id; src = e.src; curPhoto = ph; setEditing(e); setOCR([]); show('scan'); go(2); });
  let rr = null;
  if (ph && aiOn()) { rr = el('button', e.src === 'Photo (AI)' ? 'Re-read card with AI' : 'Improve with AI'); rr.addEventListener('click', async () => {
    if (!navigator.onLine) { st.textContent = 'You\'re offline — try again when you have signal.'; st.className = 'status bad'; return; }
    rr.disabled = true; st.textContent = 'Reading the card photo with AI…'; st.className = 'status';
    try { const bmp = await toBitmap(await (await fetch(ph)).blob()); let nc; try { nc = await aiRead(bmp); } finally { bmp.close && bmp.close(); }
      const merged = Object.assign({}, c); F.forEach(([k]) => { if (nc[k] && k !== 'notes') merged[k] = nc[k]; }); if (nc.notes && !(c.notes || '').includes(nc.notes)) merged.notes = [c.notes, nc.notes].filter(Boolean).join(' — ');
      fillForm(merged, e); curId = e.id; src = 'Photo (AI)'; e.src = 'Photo (AI)'; curPhoto = ph; setEditing(e); setOCR([]); show('scan'); go(2); status('st2', 'Updated with AI — check the details, then Save & continue.', 'ok');
    } catch (err) { st.textContent = 'AI reading didn\'t work: ' + (err.message || err); st.className = 'status bad'; }
    finally { rr.disabled = false; } }); }
  const sv = el('button', 'Save to phone'); sv.addEventListener('click', async () => { const w = await saveOut(vcfBlob(vcOf(e, $('defPhoto').checked ? ph : null)), fileName(c, 'Contact'), 'contacts', e.events[e.events.length - 1]); mark(e, 'downloaded'); st.textContent = `Saved to ${w} — open it, then Add to contacts.`; st.className = 'status ok'; });
  const fw = el('button', 'Follow up…'); fw.addEventListener('click', () => { fillForm(c, e); curId = e.id; curPhoto = ph; show('scan'); go(4); });
  acts.append(ed, sv, fw); if (rr) acts.append(rr);
  const num = c.mobile || c.phone;
  if (num) { const a = el('a', 'Call'); a.href = 'tel:' + intl(num); acts.append(a); }
  const del = el('button', 'Delete', 'del'); acts.append(del);
  const conf = el('div', null, 'confirm'); conf.hidden = true;
  const cy = el('button', 'Yes, delete', 'del pri'), cn = el('button', 'Cancel'), ca = el('div', null, 'acts'); ca.append(cy, cn);
  conf.append(el('span', 'Delete ' + e.who + ' from this app? It stays in your phone contacts if you added it.'), ca);
  del.addEventListener('click', () => { conf.hidden = false; del.hidden = true; });
  cn.addEventListener('click', () => { conf.hidden = true; del.hidden = false; });
  cy.addEventListener('click', () => { contacts = contacts.filter(x => x.id !== e.id); idb.photos.del(e.id); outbox = outbox.filter(o => o.cid !== e.id || o.sent); saveO(); saveC(); logAct('deleted', e); if (curId === e.id) resetWizard(); openC = null; renderContacts(); });
  d.append(head, fu, dl, acts, conf, st);
}

/* ---------- activity ---------- */
let aF = 'all';
const AF = [['all', 'All'], ['added', 'Added'], ['edited', 'Edits'], ['saved', 'Saved'], ['msg', 'Messages'], ['fu', 'Follow-ups'], ['backup', 'Backup'], ['deleted', 'Deleted']];
const inF = k => aF === 'all' || k === aF || (aF === 'edited' && k === 'merged') || (aF === 'added' && k === 'snapped') || (aF === 'saved' && (k === 'downloaded' || k === 'shared')) || (aF === 'msg' && ['emailed', 'queued', 'texted', 'viber', 'whatsapp', 'messenger'].includes(k)) || (aF === 'fu' && (k === 'followup' || k === 'followdone')) || (aF === 'deleted' && k === 'wiped') || (aF === 'backup' && (k === 'imported' || k === 'exported'));
function renderActs() {
  const f = $('aFilter'); f.textContent = '';
  AF.forEach(([k, l]) => { const b = el('button', l); b.setAttribute('aria-pressed', aF === k); b.addEventListener('click', () => { aF = k; renderActs(); }); f.append(b); });
  const box = $('aList'); box.textContent = '';
  const rows = acts.filter(a => inF(a.kind));
  if (!rows.length) { box.append(el('p', 'No activity yet.', 'empty')); return; }
  const now = new Date(), dk = d => d.toDateString(), y = new Date(now); y.setDate(now.getDate() - 1); let last = '';
  rows.slice(0, 500).forEach(a => {
    const d = new Date(a.ts), k = dk(d);
    if (k !== last) { last = k; box.append(el('div', k === dk(now) ? 'Today' : k === dk(y) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }), 'day')); }
    const b = el('button', null, 'ev');
    b.append(el('time', d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })), el('span', KIND[a.kind] || a.kind, 'k' + (a.kind === 'deleted' || a.kind === 'wiped' ? ' x' : '')), el('span', [a.who, a.note].filter(Boolean).join(' · ')));
    if (a.id && contacts.some(x => x.id === a.id)) b.addEventListener('click', () => { show('contacts'); openC = a.id; renderContacts(); }); else b.style.cursor = 'default';
    box.append(b);
  });
}

/* ---------- more ---------- */
function morePane(p) {
  $('moreMenu').hidden = !!p; document.querySelectorAll('.pane').forEach(x => x.hidden = x.dataset.pane !== p);
  $('mTitle').textContent = p ? ({ qr: 'My QR code', ai: 'AI card reading', me: 'My details', tpl: 'Messages', loc: 'Save location', sync: 'Backup & sync', install: 'Install & offline', danger: 'Danger zone' })[p] : 'More';
  if (p === 'qr') drawMyQR(); if (p === 'ai') renderAI(); if (p === 'install') renderInstall(); if (p === 'sync') renderBk(); if (p === 'loc') renderLoc();
  $('v-more').querySelector('.scroll').scrollTop = 0; badges();
}
$('moreMenu').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) morePane(b.dataset.p); });
document.querySelectorAll('.pback').forEach(b => b.addEventListener('click', () => morePane(null)));
function drawMyQR() {
  const box = $('myQR'); box.textContent = ''; box.style.color = '#333';
  const me = getMine(); if (!me.first && !me.last) { box.textContent = 'Fill in My details first.'; return; }
  try { const qr = qrcode(0, 'M'); qr.addData(vcard(me), 'Byte'); qr.make(); box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  catch (e) { box.textContent = 'Your details are too long for one QR code — shorten the address or title.'; }
}
$('btnMyVcf').addEventListener('click', async () => { const me = getMine(); toast('Saved to ' + await saveOut(vcfBlob(vcard(me)), fileName(me, 'My contact'), 'mine')); });
M.forEach(([k]) => $('m_' + k).addEventListener('input', () => { store.set('ctc_mine', getMine()); setupNote(); refreshMsgs(); }));
function setupNote() { const me = getMine(); $('setup').hidden = !!(me.first && (me.email || me.mobile)); }
$('btnSetup').addEventListener('click', () => { show('more'); morePane('me'); });
$('btnReset').addEventListener('click', () => { TPL.forEach(([id, k, d]) => { $(id).value = d; store.set(k, d); }); mailEdited = smsEdited = false; refreshMsgs(); toast('Default messages restored.'); });

/* ---------- AI reading pane ---------- */
function renderAI() {
  const k = aiKey(); $('aiKey').value = k; $('aiOnChk').checked = store.get('ctc_aion', true); $('aiModel').value = store.get('ctc_aimodel', 'fast');
  $('aiState').textContent = !k ? 'Off — no API key yet' : !store.get('ctc_aion', true) ? 'Off (switched off)' : navigator.onLine ? 'On — cards are read with AI while online' : 'On — offline now, reading on the phone';
  $('aiMenu').textContent = k && store.get('ctc_aion', true) ? 'On when online' : 'Off';
}
$('aiSave').addEventListener('click', () => { store.set('ctc_aikey', $('aiKey').value.trim()); renderAI(); status('stAI', $('aiKey').value.trim() ? 'Key saved on this phone. Tap "Test" to check it.' : 'Key removed. Cards will be read on the phone.', 'ok'); });
$('aiShow').addEventListener('click', () => { const t = $('aiKey').type === 'password' ? 'text' : 'password'; $('aiKey').type = t; $('aiShow').textContent = t === 'password' ? 'Show' : 'Hide'; });
$('aiOnChk').addEventListener('change', () => { store.set('ctc_aion', $('aiOnChk').checked); renderAI(); });
$('aiModel').addEventListener('change', () => { store.set('ctc_aimodel', $('aiModel').value); });
$('aiTest').addEventListener('click', async () => {
  if ($('aiKey').value.trim() !== aiKey()) store.set('ctc_aikey', $('aiKey').value.trim());
  if (!aiKey()) return status('stAI', 'Paste your API key first.', 'bad');
  if (!navigator.onLine) return status('stAI', 'You\'re offline — test when you have signal.', 'bad');
  status('stAI', 'Testing…');
  try { const t = await callClaude([{ type: 'text', text: 'Reply with just the word OK.' }], 10, 20000); status('stAI', /ok/i.test(t) ? 'Working ✓ — new cards will be read with AI when you\'re online.' : 'Connected, but got an unexpected reply: ' + t.slice(0, 60), 'ok'); }
  catch (e) { status('stAI', 'Not working: ' + (e.message || e), 'bad'); }
  renderAI();
});
setTimeout(() => { const k = aiKey(); $('aiMenu').textContent = k && store.get('ctc_aion', true) ? 'On when online' : 'Off'; }, 0);

/* ---------- save location pane ---------- */
async function renderLoc() {
  $('locNow').textContent = dirHandle ? dirHandle.name : 'Downloads (phone default)'; $('locMenu').textContent = dirHandle ? 'Folder: ' + dirHandle.name : 'Downloads';
  $('btnLocReset').hidden = !dirHandle; $('locSubs').checked = store.get('ctc_subdirs', true);
  $('locUnsupported').hidden = fsOK; $('locControls').hidden = !fsOK;
  const cv = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1]; $('locDiag').textContent = `Browser: ${/SamsungBrowser/.test(navigator.userAgent) ? 'Samsung Internet' : cv ? 'Chrome ' + cv : 'other'} · folder saving ${fsOK ? 'available' : 'not available'}`;
  $('locPerm').textContent = dirHandle ? ((await dirPerm(dirHandle, false)) ? 'Allowed' : 'Will ask the next time something is saved') : '—';
}
$('btnLocPick').addEventListener('click', async () => {
  status('stL', 'Opening the folder chooser…');
  // Some Android phones reject the extra options, so fall back to simpler calls.
  const tries = [{ mode: 'readwrite' }, undefined, { id: 'card2contact', mode: 'readwrite', startIn: 'downloads' }];
  let h = null, lastErr = null;
  for (const o of tries) {
    try { h = o ? await window.showDirectoryPicker(o) : await window.showDirectoryPicker(); break; }
    catch (e) { lastErr = e; if (e.name === 'AbortError') break; }
  }
  if (!h) {
    if (lastErr && lastErr.name === 'AbortError') return status('stL', 'No folder was picked. In the chooser, open the folder, then tap "Use this folder" at the bottom, then Allow.', 'bad');
    return status('stL', 'This phone wouldn\'t open the folder chooser (' + (lastErr ? (lastErr.name + ': ' + lastErr.message) : 'unknown') + ').', 'bad');
  }
  if (!(await dirPerm(h, true))) return status('stL', 'The app wasn\'t allowed to save there. Try again and tap Allow.', 'bad');
  dirHandle = h; await idb.kv.set('dir', h); status('stL', `Files will be saved in "${h.name}". Tap "Save a test file" to check.`, 'ok'); renderLoc();
});
$('btnLocReset').addEventListener('click', async () => { dirHandle = null; await idb.kv.del('dir'); status('stL', 'Back to the normal Downloads folder.', 'ok'); renderLoc(); });
$('locSubs').addEventListener('change', () => store.set('ctc_subdirs', $('locSubs').checked));
$('btnLocTest').addEventListener('click', async () => { const w = await saveOut(new Blob(['Card to Contact can save here.\n'], { type: 'text/plain' }), 'Card2Contact test.txt', 'exports'); status('stL', 'Test file saved to ' + w + '. You can delete it.', 'ok'); });
idb.kv.get('dir').then(h => { if (h && typeof h.queryPermission === 'function') dirHandle = h; $('locMenu').textContent = dirHandle ? 'Folder: ' + dirHandle.name : 'Downloads'; });

/* ---------- backup & sync ---------- */
function renderBk() { const kv = $('bkKv'); kv.textContent = ''; kv.append(el('dt', 'Last backup'), el('dd', lastBackup ? new Date(lastBackup).toLocaleString() + ' (' + ago(lastBackup) + ')' : 'Never'), el('dt', 'Contacts'), el('dd', String(contacts.length)), el('dt', 'Changed since'), el('dd', changedSince > lastBackup ? 'Yes' : 'No')); }
async function buildBackup() {
  const withPhotos = $('bkPhotos').checked, cs = [];
  for (const e of contacts) { const x = JSON.parse(JSON.stringify(e)); if (withPhotos && e.photo) x.photoData = await idb.photos.get(e.id); cs.push(x); }
  return { app: 'card-to-contact', format: 2, from: 'offline', exported: new Date().toISOString(), contacts: cs, acts, outbox, settings: { mine: getMine(), event: curEvent, tags: store.get('ctc_tags', []) } };
}
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
function backedUp(how) { lastBackup = Date.now(); store.set('ctc_lastBackup', lastBackup); logAct('exported', null, contacts.length + ' contacts · ' + how); badges(); renderBk(); }
$('btnExport').addEventListener('click', async () => { const b = await buildBackup(); const w = await saveOut(new Blob([JSON.stringify(b)], { type: 'application/json' }), `card-to-contact-backup_${stamp()}.json`, 'backups'); backedUp('file'); status('stB', `Backup saved to ${w} (${contacts.length} contacts). Keep a copy somewhere safe too, like Drive.`, 'ok'); });
$('btnExportShare').addEventListener('click', async () => {
  const b = await buildBackup(), name = `card-to-contact-backup_${stamp()}.txt`; // .txt: Android allows sharing text files, not .json
  const r = await shareFiles([new File([JSON.stringify(b)], name, { type: 'text/plain' })], 'Card to Contact backup');
  if (r === true) { backedUp('shared'); status('stB', 'Backup shared. Choose Drive to keep it safe.', 'ok'); }
  else if (r === false) { const w = await saveOut(new Blob([JSON.stringify(b)], { type: 'text/plain' }), name, 'backups'); backedUp('file'); status('stB', `Sharing isn't available — the backup was saved to ${w} instead.`, 'ok'); }
});
$('btnImport').addEventListener('click', () => $('fImport').click());
$('fImport').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try {
    const text = await f.text();
    if (/BEGIN:VCARD/i.test(text)) {
      const list = parseVcfFile(text); let n = 0;
      for (const r of list) { const ent = { id: newId(), c: Object.assign(blank(), r.c), who: whoOf(r.c), done: [], src: 'Imported .vcf', created: Date.now(), updated: Date.now(), photo: !!r.photo, tags: r.tags || [], events: [], followUp: null, followDone: false }; contacts.unshift(ent); if (r.photo) await idb.photos.set(ent.id, r.photo); n++; }
      saveC(); logAct('imported', null, n + ' from .vcf'); status('stB', `Imported ${n} contact${n === 1 ? '' : 's'} from the .vcf.`, n ? 'ok' : 'bad'); return;
    }
    const r = await mergeBackup(JSON.parse(text));
    status('stB', `Merged: ${r.added} new, ${r.updated} updated, ${r.same} unchanged. Activity +${r.acts}, outbox +${r.out}.`, 'ok');
  } catch (err) { status('stB', 'That file isn\'t a Card to Contact backup or a .vcf (' + (err.message || err) + ').', 'bad'); }
});
async function mergeBackup(b) {
  if (!b || b.app !== 'card-to-contact' || !Array.isArray(b.contacts)) throw new Error('unrecognised file');
  let added = 0, updated = 0, same = 0;
  const S = v => String(v == null ? '' : v), arr = v => Array.isArray(v) ? v.map(S).filter(Boolean) : [];
  for (const x of b.contacts) {
    if (!x || !x.id || !x.c) continue;
    const e = contacts.find(y => y.id === x.id), pd = x.photoData;
    const cl = { id: S(x.id), c: Object.fromEntries(F.map(([k]) => [k, S(x.c[k])])), done: arr(x.done), src: S(x.src || 'Imported'), created: +x.created || Date.now(), updated: +x.updated || 0, photo: !!(x.photo || pd), tags: arr(x.tags), events: arr(x.events).length ? arr(x.events) : (x.event ? [S(x.event)] : []), followUp: +x.followUp || null, followDone: !!x.followDone };
    cl.who = whoOf(cl.c);
    if (!e) { contacts.push(cl); added++; if (pd) await idb.photos.set(cl.id, pd); }
    else if (cl.updated > (e.updated || 0)) { cl.done = [...new Set([...e.done, ...cl.done])]; cl.tags = [...new Set([...e.tags, ...cl.tags])]; cl.events = [...new Set([...e.events, ...cl.events])]; cl.photo = e.photo || cl.photo; Object.assign(e, cl); updated++; if (pd) await idb.photos.set(e.id, pd); }
    else { e.done = [...new Set([...e.done, ...cl.done])]; e.tags = [...new Set([...e.tags, ...cl.tags])]; e.events = [...new Set([...e.events, ...cl.events])]; same++; }
  }
  contacts.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const key = a => a.ts + '|' + a.kind + '|' + (a.id || '') + '|' + (a.note || '');
  const seen = new Set(acts.map(key)); let na = 0;
  (Array.isArray(b.acts) ? b.acts : []).forEach(a => { if (a && a.ts && a.kind && !seen.has(key(a))) { acts.push({ ts: +a.ts, kind: S(a.kind), id: a.id ? S(a.id) : null, who: S(a.who), note: S(a.note) }); seen.add(key(a)); na++; } });
  acts.sort((p, q) => q.ts - p.ts); acts = acts.slice(0, 1500);
  let no = 0; (Array.isArray(b.outbox) ? b.outbox : []).forEach(o => { if (o && o.id && !outbox.some(x => x.id === o.id)) { outbox.push({ id: S(o.id), cid: S(o.cid), who: S(o.who), to: S(o.to), subject: S(o.subject), body: S(o.body), created: +o.created || Date.now(), sent: o.sent ? +o.sent : null }); no++; } });
  normalizeEvents(); saveC(); saveO(); store.set('ctc_acts', acts); logAct('imported', null, `${added} new, ${updated} updated`);
  return { added, updated, same, acts: na, out: no };
}
$('btnEachVcf').addEventListener('click', () => { if (!contacts.length) return toast('No contacts yet.'); saveEach(contacts.slice()); });
$('btnAllVcf').addEventListener('click', () => { if (!contacts.length) return toast('No contacts yet.'); const f0 = fEv, t0 = fTg; fEv = fTg = ''; saveAll(contacts.slice()); fEv = f0; fTg = t0; });
$('btnCsv').addEventListener('click', () => { if (!contacts.length) return toast('No contacts yet.'); const q = v => '"' + String(v || '').replace(/"/g, '""') + '"'; const head = F.map(([, l]) => q(l.split(' (')[0])).concat(['Met at', 'Tags', 'Follow up', 'Source', 'Added'].map(q)).join(','); const rows = contacts.map(e => F.map(([k]) => q(e.c[k])).concat(q(e.events.join('; ')), q(e.tags.join('; ')), q(e.followUp && !e.followDone ? new Date(e.followUp).toLocaleDateString() : ''), q(e.src), q(new Date(e.created).toLocaleString())).join(',')); saveOut(new Blob(['\ufeff' + [head, ...rows].join('\r\n')], { type: 'text/csv' }), `Contacts_${stamp()}.csv`, 'exports').then(w => toast('Saved to ' + w)); });

/* ---------- install & offline ---------- */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (view === 'more') renderInstall(); });
$('btnInstall').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; renderInstall(); });
async function renderInstall() {
  const body = $('insBody'); body.textContent = '';
  if (standalone()) { $('insTitle').textContent = 'Installed ✓'; body.append(el('p', 'You\'re using the home-screen app. It opens and works without internet.', 'hint')); $('btnInstall').hidden = true; }
  else { $('insTitle').textContent = 'Add to your home screen'; const ol = el('ol', null, 'howto'); (isIOS ? ['Open this page in Safari.', 'Tap Share (square with an arrow).', 'Tap "Add to Home Screen", then Add.'] : ['Open this page in Chrome.', 'Tap Install app below — or ⋮ → "Install app" / "Add to Home screen" → Install.', 'Find Card2Contact in your app list.']).forEach(s => ol.append(el('li', s))); body.append(ol); $('btnInstall').hidden = !deferredPrompt; }
  const kv = $('offKv'); kv.textContent = ''; const add = (k, v) => { const dd = el('dd', v); kv.append(el('dt', k), dd); return dd; };
  add('Offline ready', navigator.serviceWorker && navigator.serviceWorker.controller ? 'Yes' : (navigator.serviceWorker ? 'Not yet — reload once while online' : 'Not supported in this browser'));
  const ocr = add('Card reading', 'Checking…');
  try { const c = await caches.open('ctc-' + APP_VERSION); ocr.textContent = (await c.match(new URL('eng.traineddata.gz', location.href).href)) ? 'Available offline' : 'Downloads on first use'; } catch (e) { ocr.textContent = 'Unknown'; }
  try { if (navigator.storage && navigator.storage.persisted) add('Data protection', (await navigator.storage.persisted()) ? 'Protected from clean-up' : 'Not protected yet'); } catch (e) {}
  try { if (navigator.storage && navigator.storage.estimate) { const q = await navigator.storage.estimate(); add('Space used', (q.usage / 1048576).toFixed(1) + ' MB'); } } catch (e) {}
  add('Contacts', String(contacts.length)); add('Photos to review', String(snaps.length)); add('Version', APP_VERSION);
}
$('btnPersist').addEventListener('click', async () => { try { const ok = navigator.storage && navigator.storage.persist && await navigator.storage.persist(); status('stI', ok ? 'Your data is protected from automatic clean-up.' : 'The browser didn\'t allow it yet — installing the app usually helps. Keep backups too.', ok ? 'ok' : 'bad'); renderInstall(); } catch (e) { status('stI', 'Not supported here — keep backups.', 'bad'); } });
$('btnUpdate').addEventListener('click', async () => { if (!navigator.onLine) return status('stI', 'You\'re offline — check again when online.', 'bad'); const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (!r) return status('stI', 'Offline mode isn\'t set up yet — reload once.', 'bad'); await r.update(); status('stI', r.installing || r.waiting ? 'Update found — close and reopen the app.' : 'You have the latest version.', 'ok'); });

/* ---------- danger zone ---------- */
const WIPE = ['btnWipeC', 'btnWipeA', 'btnWipeO', 'btnWipeS'];
$('dz').addEventListener('input', () => { const ok = $('dz').value.trim().toUpperCase() === 'DELETE'; WIPE.forEach(id => $(id).disabled = !ok); });
const relock = () => { $('dz').value = ''; WIPE.forEach(id => $(id).disabled = true); };
$('btnWipeC').addEventListener('click', () => { const n = contacts.length; contacts = []; idb.photos.clear(); saveC(); logAct('wiped', null, n + ' contacts'); resetWizard(); relock(); status('stD', `Deleted ${n} contact${n === 1 ? '' : 's'}.`, 'ok'); });
$('btnWipeA').addEventListener('click', () => { acts = []; store.set('ctc_acts', acts); relock(); status('stD', 'Activity log cleared.', 'ok'); });
$('btnWipeO').addEventListener('click', () => { outbox = []; saveO(); relock(); status('stD', 'Outbox emptied.', 'ok'); });
$('btnWipeS').addEventListener('click', () => { const n = snaps.length; snaps = []; idb.snaps.clear(); saveS(); relock(); status('stD', `Discarded ${n} photo${n === 1 ? '' : 's'}.`, 'ok'); });

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(r => { r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready — close and reopen the app to use it.'); }); }); }).catch(() => {});
}

$('optPhoto').checked = $('defPhoto').checked; $('optQueue').checked = $('defQueue').checked;
netUI(); setupNote(); evUI(); $('cEvent').value = curEvent; refreshMsgs(); go(1); queueUI(); badges();
if (snaps.some(s => s.status === 'new')) processQueue();
if (location.hash === '#contacts') show('contacts');
if (contacts.some(isDue)) setTimeout(() => toast(`${contacts.filter(isDue).length} follow-up(s) due — see Contacts.`), 800);
})();
