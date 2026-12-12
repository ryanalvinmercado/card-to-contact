/* Card to Contact — offline edition. Everything runs on the phone; nothing is sent anywhere by this app. */
(() => {
'use strict';
const APP_VERSION = '1.0.1';
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Storage is full — save a backup and remove old photos.'); } }
};
const el = (t, txt, cls) => { const n = document.createElement(t); if (txt != null) n.textContent = txt; if (cls) n.className = cls; return n; };
const status = (id, msg, cls) => { const e = $(id); e.textContent = msg || ''; e.className = 'status ' + (cls || ''); };
let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }

/* ---------- photos in IndexedDB ---------- */
const idb = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('ctc', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('photos', mode); const r = fn(t.objectStore('photos')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return { get: k => tx('readonly', s => s.get(k)).catch(() => null), set: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => {}), del: k => tx('readwrite', s => s.delete(k)).catch(() => {}), clear: () => tx('readwrite', s => s.clear()).catch(() => {}) };
})();

/* ---------- fields & settings ---------- */
const F = [['first','First name','text'],['last','Last name','text'],['title','Job title','text'],['company','Company / organization','text'],['mobile','Mobile','tel'],['phone','Office phone','tel'],['email','Email','email'],['website','Website','url'],['address','Address','text','w'],['notes','Notes (where you met, etc.)','text','w']];
const M = [['first','First name'],['last','Last name'],['prefix','Name prefix'],['suffix','Name suffix'],['title','Title','w'],['company','Organization','w'],['mobile','Mobile'],['email','Email'],['website','Website','w'],['address','Address','w']];
const MINE_DEF = { first:'', last:'', prefix:'', suffix:'', title:'', company:'', mobile:'', email:'', website:'', address:'' };
const SUB_DEF = 'Great meeting you, {first} — my contact details';
const BODY_DEF = `Hi {first},

It was a pleasure meeting you. I've saved your contact details to my phone.

I've attached my contact card (vCard) so you can save my details too — just open the attachment and tap "Add to contacts".

Looking forward to staying in touch.

Best regards,
{my_signature}`;

const field = (pfx, k, l, t, w) => `<label class="${w || ''}">${l}<input type="${t || 'text'}" id="${pfx}${k}" autocomplete="off"></label>`;
$('fields').innerHTML = F.map(([k, l, t, w]) => field('c_', k, l, t, w)).join('');
$('mine').innerHTML = M.map(([k, l, w]) => field('m_', k, l, k === 'email' ? 'email' : 'text', w)).join('');
const mine0 = Object.assign({}, MINE_DEF, store.get('ctc_mine', {}));
M.forEach(([k]) => $('m_' + k).value = mine0[k] || '');
$('tSub').value = store.get('ctc_sub', SUB_DEF);
$('tBody').value = store.get('ctc_body', BODY_DEF);
[['defQueue', true], ['defPhoto', false], ['bkPhotos', false]].forEach(([id, d]) => { $(id).checked = store.get('ctc_' + id, d); $(id).addEventListener('change', () => store.set('ctc_' + id, $(id).checked)); });

const getC = () => Object.fromEntries(F.map(([k]) => [k, $('c_' + k).value.trim()]));
const getMine = () => Object.fromEntries(M.map(([k]) => [k, $('m_' + k).value.trim()]));
const hasAny = c => c && (c.first || c.last || c.company || c.email || c.mobile || c.phone);
const okMail = s => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s || '');
const whoOf = c => [c.first, c.last].filter(Boolean).join(' ') || c.company || c.email || c.mobile || 'Contact';
const initials = c => (((c.first || '')[0] || '') + ((c.last || '')[0] || '') || (whoOf(c)[0] || '?')).toUpperCase();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/* ---------- vCard ---------- */
const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
function fold(line) { // RFC 6350: lines over 75 octets are folded
  const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n ');
}
function vcard(c, opts = {}) {
  const fn = [c.prefix, c.first, c.last].filter(Boolean).join(' ') + (c.suffix ? ', ' + c.suffix : '');
  const L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(c.last)};${esc(c.first)};;${esc(c.prefix)};${esc(c.suffix)}`, `FN:${esc(fn || c.company || 'Contact')}`];
  if (c.company) L.push('ORG:' + esc(c.company));
  if (c.title) L.push('TITLE:' + esc(c.title));
  if (c.mobile) L.push('TEL;TYPE=CELL:' + c.mobile);
  if (c.phone) L.push('TEL;TYPE=WORK,VOICE:' + c.phone);
  if (c.email) L.push('EMAIL;TYPE=INTERNET:' + c.email);
  if (c.website) L.push('URL:' + c.website);
  if (c.address) L.push('ADR;TYPE=WORK:;;' + esc(c.address) + ';;;;');
  const note = [c.notes, opts.note].filter(Boolean).join(' — ');
  if (note) L.push('NOTE:' + esc(note));
  if (opts.photo) { const b = String(opts.photo).split(',')[1]; if (b) L.push('PHOTO;ENCODING=b;TYPE=JPEG:' + b); }
  L.push('END:VCARD');
  return L.map(fold).join('\r\n') + '\r\n';
}
const fileName = (c, fb) => (([c.first, c.last].filter(Boolean).join(' ') || c.company || fb).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().replace(/\s+/g, ' ') || fb) + '.vcf';
const vcfBlob = t => new Blob([t], { type: 'text/vcard' });
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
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
  const c = { first:'', last:'', title:'', company:'', mobile:'', phone:'', email:'', website:'', address:'', notes:'' }, extra = [];
  let photo = '';
  if (/^BEGIN:VCARD/i.test(t)) {
    const lines = t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    let fn = '', pre = '';
    for (const ln of lines) {
      const i = ln.indexOf(':'); if (i < 0) continue;
      const head = ln.slice(0, i), val = ln.slice(i + 1), key = head.split(';')[0].replace(/^item\d+\./i, '').toUpperCase(), params = head.toUpperCase();
      if (key === 'N') { const p = splitU(val, ';').map(unesc); c.last = p[0] || ''; c.first = [p[1], p[2]].filter(Boolean).join(' '); pre = p[3] || ''; }
      else if (key === 'FN') fn = unesc(val);
      else if (key === 'ORG') c.company = splitU(val, ';').map(unesc).filter(Boolean).join(', ');
      else if (key === 'TITLE' || key === 'ROLE') { if (!c.title) c.title = unesc(val); }
      else if (key === 'TEL') { const v = unesc(val).replace(/^tel:/i, ''); if (/CELL|MOBILE|IPHONE/.test(params) && !c.mobile) c.mobile = v; else if (!c.mobile && !/WORK|VOICE|HOME|FAX/.test(params)) c.mobile = v; else if (!c.phone && !/FAX/.test(params)) c.phone = v; else if (!c.mobile) c.mobile = v; else extra.push((/FAX/.test(params) ? 'Fax ' : 'Tel ') + v); }
      else if (key === 'EMAIL') { const v = unesc(val); if (!c.email) c.email = v; else extra.push(v); }
      else if (key === 'URL') { const v = unesc(val); if (!c.website) c.website = v; else extra.push(v); }
      else if (key === 'ADR') { if (!c.address) c.address = splitU(val, ';').map(unesc).filter(Boolean).join(', '); }
      else if (key === 'NOTE') extra.unshift(unesc(val));
      else if (key === 'PHOTO' && /ENCODING=B|BASE64/.test(params)) photo = 'data:image/jpeg;base64,' + val.trim();
    }
    if (!c.first && !c.last && fn) { const p = fn.split(/\s+/); c.last = p.length > 1 ? p.pop() : ''; c.first = p.join(' '); }
    if (pre) extra.unshift(pre);
  } else if (/^MECARD:/i.test(t)) {
    for (const part of splitU(t.slice(7), ';')) {
      const i = part.indexOf(':'); if (i < 0) continue;
      const k = part.slice(0, i).toUpperCase(), v = unesc(part.slice(i + 1));
      if (k === 'N') { const p = v.split(','); c.last = (p[0] || '').trim(); c.first = (p[1] || '').trim(); if (!c.first && p.length === 1) { const q = c.last.split(/\s+/); c.last = q.length > 1 ? q.pop() : ''; c.first = q.join(' '); } }
      else if (k === 'TEL') { if (!c.mobile) c.mobile = v; else if (!c.phone) c.phone = v; else extra.push('Tel ' + v); }
      else if (k === 'EMAIL') { if (!c.email) c.email = v; else extra.push(v); }
      else if (k === 'URL') c.website = v;
      else if (k === 'ADR') c.address = v.replace(/,+/g, ', ');
      else if (k === 'ORG') c.company = v;
      else if (k === 'TITLE') c.title = v;
      else if (k === 'NOTE') extra.unshift(v);
    }
  } else return null;
  c.notes = extra.filter(Boolean).join(' — ');
  if (!hasAny(c)) return null;
  if (photo) c._photo = photo;
  return c;
}
const parseVcfFile = text => (String(text).match(/BEGIN:VCARD[\s\S]*?END:VCARD/gi) || []).map(parseQR).filter(Boolean);

/* ---------- on-device OCR (Tesseract) ---------- */
let ocrWorker = null, ocrLoading = null;
async function getOCR(onProg) {
  if (ocrWorker) return ocrWorker;
  if (!ocrLoading) ocrLoading = (async () => {
    if (!window.Tesseract) await loadScript('tesseract.min.js');
    const w = await Tesseract.createWorker('eng', 1, {
      workerPath: new URL('worker.min.js', location.href).href,
      corePath: new URL('.', location.href).href.replace(/\/$/, ''),
      langPath: new URL('.', location.href).href.replace(/\/$/, ''),
      gzip: true, workerBlobURL: false,
      logger: m => ocrLog && ocrLog(m)
    });
    await w.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1' });
    ocrWorker = w; return w;
  })().catch(e => { ocrLoading = null; throw e; });
  return ocrLoading;
}
let ocrLog = null;
function prepForOCR(bmp) { // greyscale + contrast stretch, long side ~1800px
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
const HON = /^(engr|eng|dr|atty|arch|prof|mr|mrs|ms|miss|hon|rev|fr|sr|sis|capt|col|gen|maj|lt|sgt|dra|dean|judge|mayor|gov|sen|rep)\.?\s+/i;
const TITLE_RE = /\b(director|manager|engineer|officer|president|ceo|cto|coo|cfo|cio|cmo|founder|co-founder|head|lead|professor|dean|chair(man|person)?|consultant|specialist|analyst|coordinator|assistant|associate|partner|owner|proprietor|vp|vice|executive|supervisor|architect|developer|designer|administrator|representative|agent|chief|secretary|treasurer|mayor|councilor|councillor|attorney|lawyer|physician|nurse|teacher|faculty|instructor|lecturer|researcher|scientist|sales|marketing|advisor|adviser|principal|staff|intern|program|project|account|business development|operations|technician|accountant|auditor|broker|realtor|editor|writer|producer|photographer|chef|pastor|mentor|incubation|investor)\b/i;
const ORG_RE = /\b(inc|incorporated|corp|corporation|co\.|company|ltd|llc|llp|university|universidad|college|school|academy|institute|foundation|bank|group|solutions|technologies|technology|tech|enterprises?|holdings|services|agency|department|dept|ministry|bureau|office of|government|hospital|clinic|medical|center|centre|association|society|council|cooperative|coop|ventures|labs?|studio|consulting|consultancy|partners|industries|international|global|systems|digital|media|marketing|trading|realty|properties|pharma|motors|resort|hotel|restaurant|cafe|store|shop|incubator|tbi|dost|deped|lgu|ngo|startup|network|federation|chamber|church|parish|diocese|archdiocese)\b/i;
const ADDR_RE = /\b(st\.?|street|ave\.?|avenue|road|rd\.?|blvd|boulevard|hwy|highway|brgy\.?|barangay|bgy|purok|sitio|subd\.?|subdivision|village|vill\.?|phase|blk|block|lot|unit|suite|floor|flr|bldg\.?|building|tower|plaza|city|province|municipality|zone|district|metro|manila|cebu|davao|naga|legazpi|quezon|makati|taguig|pasig|camarines|albay|sorsogon|philippines|usa|singapore)\b|\b\d{4}\b(?!\s*-)/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const WEB_RE = /\b((https?:\/\/)?(www\.)?[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.(com|net|org|edu|gov|ph|io|co|ai|app|biz|info|me|tech|asia|dev|xyz|online|store|site|us|uk|sg|th|jp)(\.[a-z]{2})?(\/[^\s]*)?)\b/i;
const PHONE_RE = /(\+?\(?\d[\d\s().\-\/]{6,}\d)/g;
function normPH(n) {
  let d = n.replace(/[^\d+]/g, '');
  if (/^09\d{9}$/.test(d)) return '+63' + d.slice(1);
  if (/^639\d{9}$/.test(d)) return '+' + d;
  if (/^\+639\d{9}$/.test(d)) return d;
  if (/^9\d{9}$/.test(d)) return '+63' + d;
  return n.replace(/\s+/g, ' ').trim();
}
const isMobilePH = d => /^(\+?63|0)?9\d{9}$/.test(d.replace(/[^\d+]/g, ''));
function cleanOCR(t) {
  return String(t).replace(/[|]/g, 'l').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/\s*@\s*/g, '@').replace(/\(at\)|\[at\]/gi, '@')
    .split(/\r?\n/).map(s => s.replace(/\s{2,}/g, ' ').replace(/^[^\p{L}\p{N}+(@]+|[^\p{L}\p{N}).]+$/gu, '').trim()).filter(s => s.length > 1);
}
function parseCardText(text) {
  const lines = cleanOCR(text), used = new Set(), c = { first:'', last:'', title:'', company:'', mobile:'', phone:'', email:'', website:'', address:'', notes:'' }, extra = [];
  const emails = [], phones = [];
  lines.forEach((ln, i) => {
    const em = ln.match(EMAIL_RE); if (em) { em.forEach(e => emails.push(e.replace(/[.,;]+$/, ''))); used.add(i); }
    let rest = ln.replace(EMAIL_RE, ' ');
    const w = rest.match(WEB_RE); if (w && !c.website && !/@/.test(w[0])) { c.website = w[1].replace(/[.,;]+$/, ''); used.add(i); rest = rest.replace(w[0], ' '); }
    const ph = rest.match(PHONE_RE);
    if (ph) ph.forEach(p => { const digits = p.replace(/\D/g, ''); if (digits.length < 7 || digits.length > 15) return; const lbl = rest.toLowerCase(); phones.push({ n: p, lbl, mob: isMobilePH(p) || /\b(mobile|mob|cell|cp|m)\b\s*[:.]?/.test(lbl), fax: /\bfax\b|\bf\s*[:.]/.test(lbl) }); used.add(i); });
  });
  if (emails[0]) c.email = emails[0]; emails.slice(1).forEach(e => extra.push(e));
  phones.forEach(p => { const n = normPH(p.n); if (p.fax) extra.push('Fax ' + n); else if (p.mob && !c.mobile) c.mobile = n; else if (!c.phone) c.phone = n; else if (!c.mobile) c.mobile = n; else extra.push('Tel ' + n); });
  const free = lines.map((l, i) => ({ l, i })).filter(x => !used.has(x.i));
  // name: early line, 2–5 words, letters only, not a title/org/address line
  const nameCand = free.filter(x => x.i < 8 && !/\d/.test(x.l) && !TITLE_RE.test(x.l) && !ORG_RE.test(x.l) && !ADDR_RE.test(x.l))
    .map(x => { const words = x.l.replace(HON, '').split(/,/)[0].trim().split(/\s+/); const capsOk = words.every(w => /^[\p{Lu}][\p{L}'.-]*$/u.test(w) || /^[\p{Lu}]\.?$/u.test(w) || /^(de|del|dela|de la|dos|van|von|y|da|di)$/i.test(w)); return { ...x, words, score: (words.length >= 2 && words.length <= 5 ? 3 : 0) + (capsOk ? 3 : 0) - x.i * 0.4 + (x.l === x.l.toUpperCase() ? 0.5 : 0) }; })
    .filter(x => x.score > 2).sort((a, b) => b.score - a.score);
  if (nameCand[0]) {
    const x = nameCand[0]; used.add(x.i);
    const hon = (x.l.match(HON) || [''])[0].trim(), parts = x.l.replace(HON, '').split(/,/), suffix = parts.slice(1).join(',').trim();
    const tc = s => s === s.toUpperCase() && s.length > 2 ? s.charAt(0) + s.slice(1).toLowerCase() : s;
    let words = parts[0].trim().split(/\s+/).map(w => w.split('-').map(tc).join('-'));
    const particles = /^(de|del|dela|dos|van|von|da|di|la|delos|san|santa)$/i;
    let lastStart = words.length - 1; while (lastStart > 1 && particles.test(words[lastStart - 1])) lastStart--;
    c.first = words.slice(0, lastStart).join(' '); c.last = words.slice(lastStart).join(' ');
    if (words.length === 1) { c.first = words[0]; c.last = ''; }
    if (hon || suffix) extra.unshift([hon, suffix].filter(Boolean).join(' · '));
  }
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

/* ---------- data ---------- */
let contacts = store.get('ctc_contacts', []), acts = store.get('ctc_acts', []), outbox = store.get('ctc_outbox', []);
const saveC = () => { store.set('ctc_contacts', contacts); badges(); };
const saveO = () => { store.set('ctc_outbox', outbox); badges(); };
const KIND = { added:'Added', edited:'Edited', downloaded:'Saved .vcf', shared:'Shared', queued:'Queued email', emailed:'Card emailed', deleted:'Deleted', wiped:'All deleted', imported:'Imported', exported:'Backup saved' };
function logAct(kind, e, note) { acts.unshift({ ts: Date.now(), kind, id: e ? e.id : null, who: e ? e.who : '', note: note || '' }); acts = acts.slice(0, 1000); store.set('ctc_acts', acts); }
function mark(e, kind, note) { if (!e) return; if (!e.done.includes(kind)) e.done.push(kind); e.updated = Date.now(); saveC(); logAct(kind, e, note); }
function badges() {
  $('cCount').hidden = !contacts.length; $('cCount').textContent = contacts.length;
  const n = outbox.filter(o => !o.sent).length; $('oCount').hidden = !n; $('oCount').textContent = n;
}
badges();

/* ---------- online / offline ---------- */
function netUI() { const on = navigator.onLine; $('net').textContent = on ? 'Online' : 'Offline'; $('net').classList.toggle('off', !on); if (view === 'outbox') renderOutbox(); if (step === 4) $('offNote').hidden = on; }
addEventListener('online', () => { netUI(); const n = outbox.filter(o => !o.sent).length; if (n) toast(`Back online — ${n} email${n > 1 ? 's' : ''} waiting in Outbox.`); });
addEventListener('offline', netUI);

/* ---------- tabs ---------- */
let view = 'scan';
function show(v) {
  view = v;
  ['scan', 'contacts', 'outbox', 'activity', 'more'].forEach(x => $('v-' + x).hidden = x !== v);
  [...$('tabs').children].forEach(b => b.setAttribute('aria-current', b.dataset.v === v ? 'page' : 'false'));
  if (v === 'contacts') { openC = null; renderContacts(); }
  if (v === 'outbox') renderOutbox();
  if (v === 'activity') renderActs();
  if (v === 'more') morePane(null);
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v); });

/* ---------- wizard ---------- */
let step = 1, curId = null, src = 'Typed in', curPhoto = null, mailEdited = false, ocrLines = [];
const cur = () => contacts.find(x => x.id === curId);
const FOOT = { 1: ['', 'Type it in instead'], 2: ['Back', 'Save & continue'], 3: ['Back', 'Save contact'], 4: ['Back', 'Done — next contact'] };
function go(n) {
  step = n;
  document.querySelectorAll('.step').forEach(s => s.hidden = +s.dataset.step !== n);
  [...$('steps').children].forEach(b => { const s = +b.dataset.s; b.setAttribute('aria-current', s === n ? 'step' : 'false'); b.classList.toggle('done', s < n); });
  $('back').hidden = n === 1; $('back').textContent = FOOT[n][0];
  $('next').textContent = n === 1 && hasAny(getC()) ? 'Next' : FOOT[n][1];
  if (n === 3) { renderSum(); $('optPhoto').disabled = !curPhoto; if (!curPhoto) $('optPhoto').checked = false; }
  if (n === 4) { refreshMail(); $('offNote').hidden = navigator.onLine; }
  $('wizScroll').scrollTop = 0;
}
$('steps').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; const s = +b.dataset.s; if (s > 2 && step <= 2 && !commit()) return go(2); go(s); });
$('back').addEventListener('click', () => go(Math.max(1, step - 1)));
$('next').addEventListener('click', () => { if (step === 1) return go(2); if (step === 2) { if (commit()) go(3); return; } if (step === 3) return doSave(); resetWizard(); });
function commit() {
  const c = getC();
  if (!hasAny(c)) { status('st2', 'Add at least a name, company, email or number first.', 'bad'); return false; }
  let e = cur(); const now = Date.now();
  if (!e) { e = { id: newId(), c, who: whoOf(c), done: [], src, created: now, updated: now, photo: !!curPhoto }; contacts.unshift(e); curId = e.id; if (curPhoto) idb.set(e.id, curPhoto); saveC(); logAct('added', e, src); }
  else { const ch = JSON.stringify(e.c) !== JSON.stringify(c); e.c = c; e.who = whoOf(c); e.updated = now; if (curPhoto && !e.photo) { e.photo = true; idb.set(e.id, curPhoto); } saveC(); if (ch) logAct('edited', e); }
  setEditing(null); status('st2', ''); return true;
}
function setEditing(e) { $('editing').hidden = !e; if (e) $('editTxt').textContent = 'Editing: ' + e.who; }
function fillForm(c) { F.forEach(([k]) => $('c_' + k).value = (c && c[k]) || ''); mailEdited = false; delete $('mTo').dataset.touched; refreshMail(true); }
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
      if (k === 'name') { const w = v.replace(HON, '').split(',')[0].trim().split(/\s+/); $('c_last').value = w.length > 1 ? w.pop() : ''; $('c_first').value = w.join(' '); }
      else if (k === 'notes') $('c_notes').value = [$('c_notes').value, v].filter(Boolean).join(' — ');
      else if (k === 'address' && $('c_address').value) $('c_address').value += ', ' + v;
      else $('c_' + k).value = (k === 'mobile' || k === 'phone') ? normPH(v.replace(/^[^\d+]+/, '')) : k === 'email' ? (v.match(EMAIL_RE) || [v])[0] : v;
      refreshMail(); chipSel = null; a.hidden = true; [...$('ocrChips').children].forEach(x => x.setAttribute('aria-pressed', 'false'));
    }); a.append(btn);
  });
}
function resetWizard() {
  fillForm(null); curId = null; src = 'Typed in'; curPhoto = null; setEditing(null); setOCR([]);
  const pv = $('prev'); pv.removeAttribute('src'); pv.hidden = true; $('capEmpty').hidden = false; $('prog').hidden = true;
  $('optPhoto').checked = $('defPhoto').checked; $('optQueue').checked = $('defQueue').checked;
  ['st1', 'st2', 'st3', 'st4'].forEach(id => status(id, '')); go(1);
}
$('btnCancelEdit').addEventListener('click', () => { resetWizard(); show('contacts'); });
F.forEach(([k]) => $('c_' + k).addEventListener('input', () => { refreshMail(); if (step === 1) go(1); }));
async function avatarInto(box, e, c) { box.textContent = initials(c); if (e && e.photo) { const p = await idb.get(e.id); if (p) { const i = el('img'); i.src = p; i.alt = ''; box.textContent = ''; box.append(i); } } }
function renderSum() {
  const c = getC(), box = $('sum3'); box.textContent = '';
  const av = el('div', initials(c), 'av'); if (curPhoto) { av.textContent = ''; const i = el('img'); i.src = curPhoto; i.alt = ''; av.append(i); }
  const t = el('div'); t.append(el('b', whoOf(c)), el('span', [c.title, c.company].filter(Boolean).join(' · ') || c.email || c.mobile || ''));
  box.append(av, t);
}

/* ---------- capture ---------- */
$('btnCam').addEventListener('click', () => $('fCam').click());
$('btnUp').addEventListener('click', () => $('fUp').click());
$('cap').addEventListener('click', () => $('fCam').click());
$('cap').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fCam').click(); } });
['fCam', 'fUp'].forEach(id => $(id).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) handle(f); }));
$('cap').addEventListener('dragover', e => e.preventDefault());
$('cap').addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/')); if (f) handle(f); });

function thumb(bmp, max = 640, q = .78) { const s = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', q); }
let busy = false;
async function handle(file) {
  if (busy) return; busy = true;
  curId = null; setEditing(null); setOCR([]);
  const pv = $('prev'); pv.src = URL.createObjectURL(file); pv.hidden = false; $('capEmpty').hidden = true;
  status('st1', 'Checking for a QR code…');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { try { bmp = await createImageBitmap(file); } catch (e2) { status('st1', 'That file could not be opened as a picture.', 'bad'); busy = false; return; } }
  curPhoto = thumb(bmp);
  try {
    let qrText = ''; try { qrText = await findQR(bmp); } catch (e) {}
    if (qrText) { const q = parseQR(qrText); if (q) { if (q._photo) { curPhoto = q._photo; delete q._photo; } fillForm(q); src = 'QR code'; status('st1', 'Read from the QR code.', 'ok'); status('st2', 'Read from the QR code — check the details.', 'ok'); go(2); return; } }
    status('st1', qrText ? 'The QR code isn\'t a contact — reading the card text…' : 'Reading the card text on your phone…');
    $('prog').hidden = false; $('progBar').style.width = '3%';
    ocrLog = m => { if (m.status === 'recognizing text') $('progBar').style.width = Math.round(25 + m.progress * 75) + '%'; else if (/loading|initializ/.test(m.status)) { $('progBar').style.width = Math.round(3 + (m.progress || 0) * 20) + '%'; status('st1', 'Getting the text reader ready (first time takes a little longer)…'); } };
    const w = await getOCR();
    status('st1', 'Reading the card text…');
    const { data } = await w.recognize(prepForOCR(bmp));
    $('progBar').style.width = '100%';
    const { c, lines } = parseCardText(data.text || '');
    if (qrText) c.notes = [c.notes, 'QR: ' + qrText.slice(0, 300)].filter(Boolean).join(' — ');
    setOCR(lines);
    if (!lines.length) { status('st1', 'No text found — try a closer, sharper photo in good light, or type it in.', 'bad'); return; }
    fillForm(c); src = 'Photo (on-device)';
    const got = F.filter(([k]) => c[k]).length;
    status('st1', ''); status('st2', `Found ${got} detail${got === 1 ? '' : 's'} — check them. Missing something? Tap it under "Scanned text".`, 'ok');
    $('ocrBox').open = got < 4; go(2);
  } catch (e) {
    status('st1', 'Couldn\'t read the card (' + (e && e.message || e) + '). Try another photo or type it in.', 'bad');
  } finally { busy = false; $('prog').hidden = true; bmp && bmp.close && bmp.close(); }
}

/* ---------- save ---------- */
async function photoFor(e) { return e && e.photo ? await idb.get(e.id) : null; }
async function doSave() {
  if (!commit()) return go(2);
  const e = cur(), c = e.c, photo = $('optPhoto').checked ? (curPhoto || await photoFor(e)) : null;
  download(vcfBlob(vcard(c, { note: 'Added ' + today(), photo })), fileName(c, 'Contact'));
  mark(e, 'downloaded');
  status('st3', `Saved ${fileName(c, 'Contact')} — tap the download, then Add to contacts.`, 'ok');
  if ($('optQueue').checked && okMail(c.email)) queueFor(e, true);
  setTimeout(() => go(4), 900);
}
$('btnShareC').addEventListener('click', async () => {
  if (!commit()) return go(2);
  const e = cur(), c = e.c, photo = $('optPhoto').checked ? (curPhoto || await photoFor(e)) : null, name = fileName(c, 'Contact');
  const r = await shareFiles([new File([vcard(c, { note: 'Added ' + today(), photo })], name, { type: 'text/vcard' })], whoOf(c));
  if (r === true) { mark(e, 'shared'); status('st3', 'Shared.', 'ok'); }
  else if (r === 'cancel') status('st3', '');
  else status('st3', 'Sharing files isn\'t supported in this browser — use Save contact.', 'bad');
});

/* ---------- email + outbox ---------- */
function mySig() { const me = getMine(); return [[me.prefix, me.first, me.last].filter(Boolean).join(' ') + (me.suffix ? ', ' + me.suffix : ''), me.title, me.company, [me.email, me.mobile].filter(Boolean).join(' | ')].filter(Boolean).join('\n'); }
function fill(t, c) { const name = [c.first, c.last].filter(Boolean).join(' '); return t.replace(/\{my_signature\}/g, mySig()).replace(/\{first\}/g, c.first || name || 'there').replace(/\{name\}/g, name || 'there').replace(/\{company\}/g, c.company || 'your organization'); }
function refreshMail(force) {
  const c = getC();
  if (!$('mTo').dataset.touched || force) $('mTo').value = c.email;
  if (!mailEdited || force) { $('mSub').value = fill($('tSub').value, c); $('mBody').value = fill($('tBody').value, c); }
}
$('mTo').addEventListener('input', () => $('mTo').dataset.touched = 1);
['mSub', 'mBody'].forEach(id => $(id).addEventListener('input', () => mailEdited = true));
function queueFor(e, auto) {
  const c = e.c, ex = outbox.find(o => o.cid === e.id && !o.sent);
  const item = { id: ex ? ex.id : newId(), cid: e.id, who: e.who, to: (step === 4 ? $('mTo').value.trim() : '') || c.email, subject: step === 4 ? $('mSub').value : fill($('tSub').value, c), body: step === 4 ? $('mBody').value : fill($('tBody').value, c), created: ex ? ex.created : Date.now(), sent: null };
  if (ex) Object.assign(ex, item); else { outbox.unshift(item); mark(e, 'queued', item.to); }
  saveO(); if (!auto) toast('In Outbox — send it when you\'re online.');
  return item;
}
const myFile = () => { const me = getMine(); return new File([vcard(me)], fileName(me, 'My contact'), { type: 'text/vcard' }); };
async function sendShare(item, st) { // copy address, then share sheet with my .vcf
  if (!okMail(item.to)) { status(st, 'Enter a valid email address first.', 'bad'); return false; }
  try { await navigator.clipboard.writeText(item.to); } catch (e) {}
  const r = await shareFiles([myFile()], item.subject, item.body);
  if (r === true) { status(st, `Shared. If your email app didn't fill "To", paste ${item.to} (already copied).`, 'ok'); return true; }
  if (r === 'cancel') { status(st, ''); return false; }
  fallbackMail(item); status(st, 'Your card was saved to Downloads and your email app opened — tap the paperclip and attach the .vcf from Downloads.', 'ok'); return false;
}
function mailtoHref(item) {
  const me = getMine(), sig = '\n\n— My contact —\n' + [[me.prefix, me.first, me.last].filter(Boolean).join(' ') + (me.suffix ? ', ' + me.suffix : ''), me.title, me.company, me.mobile, me.email, me.website].filter(Boolean).join('\n');
  return 'mailto:' + encodeURIComponent(item.to) + '?subject=' + encodeURIComponent(item.subject) + '&body=' + encodeURIComponent(item.body + (me.mobile && item.body.includes(me.mobile) || me.email && item.body.includes(me.email) ? '' : sig));
}
function fallbackMail(item) { const me = getMine(); download(vcfBlob(vcard(me)), fileName(me, 'My contact')); setTimeout(() => { location.href = mailtoHref(item); }, 600); }
function markSent(item, how) { item.sent = Date.now(); item.how = how; saveO(); const e = contacts.find(x => x.id === item.cid); if (e) mark(e, 'emailed', how); else logAct('emailed', { id: null, who: item.who }, how); }
const wizItem = () => { if (!commit()) return null; const e = cur(); const it = { to: $('mTo').value.trim(), subject: $('mSub').value, body: $('mBody').value, cid: e.id, who: e.who }; return it; };
$('btnShareMail').addEventListener('click', async () => { const it = wizItem(); if (!it) return; if (await sendShare(it, 'st4')) { const q = outbox.find(o => o.cid === it.cid && !o.sent); if (q) markSent(q, 'share'); else markSent(Object.assign(it, { id: newId(), created: Date.now() }), 'share'); } });
$('btnMailto').addEventListener('click', () => { const it = wizItem(); if (!it) return; if (!okMail(it.to)) return status('st4', 'Enter a valid email address first.', 'bad'); location.href = mailtoHref(it); const q = outbox.find(o => o.cid === it.cid && !o.sent) || queueFor(cur(), true); askSent(q, 'st4'); });
$('btnQueue').addEventListener('click', () => { if (!commit()) return; if (!okMail($('mTo').value.trim())) return status('st4', 'Enter a valid email address first.', 'bad'); queueFor(cur()); status('st4', 'Waiting in Outbox.', 'ok'); });
$('btnMyQR').addEventListener('click', () => { show('more'); morePane('qr'); });
function askSent(item, st) { status(st, 'After you press Send in your email app, mark it sent in Outbox.', 'ok'); }

function renderOutbox() {
  const box = $('oList'); box.textContent = '';
  const pending = outbox.filter(o => !o.sent), sent = outbox.filter(o => o.sent).slice(0, 30);
  if (pending.length && navigator.onLine) box.append(el('div', `You're online — ${pending.length} ready to send.`, 'banner'));
  if (pending.length && !navigator.onLine) box.append(el('div', 'You\'re offline — these will wait. Come back here when you have signal.', 'banner'));
  if (!pending.length) box.append(el('p', 'Nothing waiting. Emails you queue while offline show up here.', 'empty'));
  pending.forEach(o => box.append(outItem(o)));
  if (sent.length) { box.append(el('div', 'Sent', 'day')); sent.forEach(o => { const r = el('div', null, 'ev'); r.append(el('time', new Date(o.sent).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), el('span', 'Sent', 'k'), el('span', o.who + ' · ' + o.to)); box.append(r); }); }
}
function outItem(o) {
  const p = el('div', null, 'panel'); p.style.marginBottom = '10px';
  const h = el('div', null, 'sumc'), av = el('div', initials({ first: o.who.split(' ')[0], last: o.who.split(' ').slice(-1)[0] }), 'av'), t = el('div');
  t.append(el('b', o.who), el('span', (o.to || 'no email') + ' · queued ' + new Date(o.created).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
  h.append(av, t);
  const ed = el('div'); ed.hidden = true; ed.style.cssText = 'display:grid;gap:8px;margin-bottom:10px';
  const to = el('input'); to.type = 'email'; to.value = o.to; const sub = el('input'); sub.type = 'text'; sub.value = o.subject; const bd = el('textarea'); bd.rows = 7; bd.value = o.body;
  const lt = el('label', 'To'); lt.append(to); const ls = el('label', 'Subject'); ls.append(sub); const lb = el('label', 'Message'); lb.append(bd);
  const sv = el('button', 'Save changes', 'pri'); sv.addEventListener('click', () => { o.to = to.value.trim(); o.subject = sub.value; o.body = bd.value; saveO(); renderOutbox(); });
  ed.append(lt, ls, lb, sv);
  const st = el('div', null, 'status');
  const a = el('div', null, 'acts');
  const s1 = el('button', 'Send with my card attached', 'pri');
  s1.onclick = async () => { const ok = await sendShareEl(o, st); if (ok) { markSent(o, 'share'); renderOutbox(); toast('Marked as sent.'); } };
  const s2 = el('button', 'Email without the card'); s2.addEventListener('click', () => { if (!okMail(o.to)) { st.textContent = 'Add a valid email address (Edit).'; st.className = 'status bad'; return; } location.href = mailtoHref(o); st.textContent = 'This opens without your card attached. After you press Send, tap "Mark as sent".'; st.className = 'status ok'; });
  const s3 = el('button', 'Mark as sent'); s3.addEventListener('click', () => { markSent(o, 'manual'); renderOutbox(); });
  const s4 = el('button', 'Edit'); s4.addEventListener('click', () => { ed.hidden = !ed.hidden; });
  const s5 = el('button', 'Remove', 'del'); s5.addEventListener('click', () => { outbox = outbox.filter(x => x !== o); saveO(); renderOutbox(); });
  a.append(s1, s2, s3, s4, s5);
  p.append(h, ed, a, st); return p;
}
async function sendShareEl(item, stEl) {
  if (!okMail(item.to)) { stEl.textContent = 'Add a valid email address (Edit).'; stEl.className = 'status bad'; return false; }
  try { await navigator.clipboard.writeText(item.to); } catch (e) {}
  const r = await shareFiles([myFile()], item.subject, item.body);
  if (r === true) return true;
  if (r !== 'cancel') { fallbackMail(item); stEl.textContent = 'Your card was saved to Downloads and your email app opened — attach the .vcf with the paperclip, send, then tap "Mark as sent".'; stEl.className = 'status ok'; }
  return false;
}

/* ---------- contacts tab ---------- */
let openC = null, sortK = store.get('ctc_sort', 'recent');
$('q').addEventListener('input', renderContacts);
$('sortSeg').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; sortK = b.dataset.k; store.set('ctc_sort', sortK); renderContacts(); });
$('btnAdd').addEventListener('click', () => { resetWizard(); show('scan'); go(2); $('c_first').focus({ preventScroll: true }); });
function renderContacts() {
  const list = $('cList'), det = $('cDet');
  [...$('sortSeg').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === sortK));
  if (openC) { const e = contacts.find(x => x.id === openC); if (e) { list.hidden = true; det.hidden = false; $('cTools').hidden = true; $('cTitle').textContent = 'Contact'; renderDetail(e); return; } openC = null; }
  list.hidden = false; det.hidden = true; $('cTools').hidden = !contacts.length; $('cTitle').textContent = 'Contacts';
  list.textContent = '';
  const q = $('q').value.trim().toLowerCase();
  let rows = contacts.filter(e => !q || [e.who, e.c.company, e.c.email, e.c.mobile, e.c.phone, e.c.title, e.c.notes].join(' ').toLowerCase().includes(q));
  const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  if (sortK === 'name') rows = rows.slice().sort((a, b) => cmp((a.c.last || a.who), (b.c.last || b.who)) || cmp(a.who, b.who));
  else if (sortK === 'company') rows = rows.slice().sort((a, b) => cmp(a.c.company || '~', b.c.company || '~') || cmp(a.who, b.who));
  else rows = rows.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (!rows.length) { list.append(el('li', contacts.length ? 'No match.' : 'No contacts yet. Scan a card or tap + New.', 'empty')); return; }
  rows.forEach(e => {
    const li = el('li'), b = el('button', null, 'row'), t = el('div'), av = el('div', initials(e.c), 'av');
    t.append(el('b', e.who), el('span', [e.c.company, e.done.length ? e.done.map(k => KIND[k]).join(' · ') : 'Not saved to phone yet'].filter(Boolean).join(' — ')));
    b.append(av, t, el('i', '›')); avatarInto(av, e, e.c);
    b.addEventListener('click', () => { openC = e.id; renderContacts(); });
    li.append(b); list.append(li);
  });
}
async function renderDetail(e) {
  const d = $('cDet'), c = e.c; d.textContent = '';
  const back = el('button', '‹ All contacts'); back.style.marginBottom = '12px'; back.addEventListener('click', () => { openC = null; renderContacts(); });
  d.append(back);
  const ph = await photoFor(e); if (ph) { const i = el('img', null, 'photo'); i.src = ph; i.alt = 'Card photo'; d.append(i); }
  const head = el('div', null, 'sumc'), t = el('div'), av = el('div', initials(c), 'av'); t.append(el('b', e.who), el('span', [c.title, c.company].filter(Boolean).join(' · ')));
  head.append(av, t); avatarInto(av, e, c);
  const dl = el('dl'); F.forEach(([k, l]) => { if (c[k]) dl.append(el('dt', l), el('dd', c[k])); });
  dl.append(el('dt', 'Source'), el('dd', e.src || '—'), el('dt', 'Done'), el('dd', e.done.map(k => KIND[k]).join(', ') || 'Nothing yet'), el('dt', 'Added'), el('dd', new Date(e.created || Date.now()).toLocaleString()));
  const st = el('div', null, 'status'), acts = el('div', null, 'acts');
  const ed = el('button', 'Edit', 'pri'); ed.addEventListener('click', () => { fillForm(c); curId = e.id; src = e.src; curPhoto = ph; setEditing(e); setOCR([]); show('scan'); go(2); });
  const sv = el('button', 'Save .vcf'); sv.addEventListener('click', () => { download(vcfBlob(vcard(c, { note: 'Added ' + today(), photo: $('defPhoto').checked ? ph : null })), fileName(c, 'Contact')); mark(e, 'downloaded'); st.textContent = 'Saved — tap the download, then Add to contacts.'; st.className = 'status ok'; });
  const sh = el('button', 'Share…'); sh.addEventListener('click', async () => { const r = await shareFiles([new File([vcard(c, { photo: $('defPhoto').checked ? ph : null })], fileName(c, 'Contact'), { type: 'text/vcard' })], e.who); if (r === true) mark(e, 'shared'); else if (r !== 'cancel') { st.textContent = 'Sharing files isn\'t supported here — use Save .vcf.'; st.className = 'status bad'; } });
  const em = el('button', 'Email my card'); em.addEventListener('click', () => { fillForm(c); curId = e.id; curPhoto = ph; show('scan'); go(4); });
  acts.append(ed, sv, sh, em);
  const num = (c.mobile || c.phone || '').replace(/[^\d+]/g, '');
  if (num) { const a = el('a', 'Call'); a.href = 'tel:' + num; const s = el('a', 'Text'); s.href = 'sms:' + num; acts.append(a, s); }
  if (okMail(c.email)) { const a = el('a', 'Email'); a.href = 'mailto:' + c.email; acts.append(a); }
  const del = el('button', 'Delete', 'del'); acts.append(del);
  const conf = el('div', null, 'confirm'); conf.hidden = true;
  const cy = el('button', 'Yes, delete', 'del pri'), cn = el('button', 'Cancel'), ca = el('div', null, 'acts'); ca.append(cy, cn);
  conf.append(el('span', 'Delete ' + e.who + ' from this app? It stays in your phone contacts if you added it.'), ca);
  del.addEventListener('click', () => { conf.hidden = false; del.hidden = true; });
  cn.addEventListener('click', () => { conf.hidden = true; del.hidden = false; });
  cy.addEventListener('click', () => { contacts = contacts.filter(x => x.id !== e.id); idb.del(e.id); outbox = outbox.filter(o => o.cid !== e.id || o.sent); saveO(); saveC(); logAct('deleted', e); if (curId === e.id) resetWizard(); openC = null; renderContacts(); });
  d.append(head, dl, acts, conf, st, el('p', 'To open them in your phone, search "' + e.who + '" in your Contacts app.', 'hint'));
}

/* ---------- activity ---------- */
let aF = 'all';
const AF = [['all', 'All'], ['added', 'Added'], ['edited', 'Edits'], ['saved', 'Saved'], ['mail', 'Emails'], ['backup', 'Backup'], ['deleted', 'Deleted']];
const inF = k => aF === 'all' || k === aF || (aF === 'saved' && (k === 'downloaded' || k === 'shared')) || (aF === 'mail' && (k === 'emailed' || k === 'queued')) || (aF === 'deleted' && k === 'wiped') || (aF === 'backup' && (k === 'imported' || k === 'exported'));
function renderActs() {
  const f = $('aFilter'); f.textContent = '';
  AF.forEach(([k, l]) => { const b = el('button', l); b.setAttribute('aria-pressed', aF === k); b.addEventListener('click', () => { aF = k; renderActs(); }); f.append(b); });
  const box = $('aList'); box.textContent = '';
  const rows = acts.filter(a => inF(a.kind));
  if (!rows.length) { box.append(el('p', 'No activity yet.', 'empty')); return; }
  const now = new Date(), dk = d => d.toDateString(), y = new Date(now); y.setDate(now.getDate() - 1); let last = '';
  rows.slice(0, 400).forEach(a => {
    const d = new Date(a.ts), k = dk(d);
    if (k !== last) { last = k; box.append(el('div', k === dk(now) ? 'Today' : k === dk(y) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }), 'day')); }
    const b = el('button', null, 'ev');
    b.append(el('time', d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })), el('span', KIND[a.kind] || a.kind, 'k' + (a.kind === 'deleted' || a.kind === 'wiped' ? ' x' : '')), el('span', [a.who, a.note].filter(Boolean).join(' · ')));
    if (a.id && contacts.some(x => x.id === a.id)) b.addEventListener('click', () => { show('contacts'); openC = a.id; renderContacts(); }); else b.style.cursor = 'default';
    box.append(b);
  });
}

/* ---------- more: panes ---------- */
function morePane(p) {
  $('moreMenu').hidden = !!p; document.querySelectorAll('.pane').forEach(x => x.hidden = x.dataset.pane !== p);
  $('mTitle').textContent = p ? ({ qr: 'My QR code', me: 'My details', tpl: 'Email message', sync: 'Backup & sync', install: 'Install & offline', danger: 'Danger zone' })[p] : 'More';
  if (p === 'qr') drawMyQR(); if (p === 'install') renderInstall();
  $('v-more').querySelector('.scroll').scrollTop = 0;
}
$('moreMenu').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) morePane(b.dataset.p); });
document.querySelectorAll('.pback').forEach(b => b.addEventListener('click', () => morePane(null)));
function drawMyQR() {
  const box = $('myQR'); box.textContent = '';
  const me = getMine(), txt = vcard(me);
  if (!me.first && !me.last) { box.textContent = 'Fill in My details first.'; box.style.color = '#333'; return; }
  try { const qr = qrcode(0, 'M'); qr.addData(txt, 'Byte'); qr.make(); box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  catch (e) { box.textContent = 'Your details are too long for one QR code — shorten the address or title.'; }
}
$('btnMyVcf').addEventListener('click', () => { const me = getMine(); download(vcfBlob(vcard(me)), fileName(me, 'My contact')); });
$('btnMyShare').addEventListener('click', async () => { const r = await shareFiles([myFile()], 'My contact'); if (r === false) toast('Sharing files isn\'t supported here — use Save my .vcf.'); });
M.forEach(([k]) => $('m_' + k).addEventListener('input', () => { store.set('ctc_mine', getMine()); setupNote(); refreshMail(); }));
function setupNote() { const me = getMine(); $('setup').hidden = !!(me.first && (me.email || me.mobile)); }
$('btnSetup').addEventListener('click', () => { show('more'); morePane('me'); });
$('tSub').addEventListener('input', () => { store.set('ctc_sub', $('tSub').value); mailEdited = false; refreshMail(); });
$('tBody').addEventListener('input', () => { store.set('ctc_body', $('tBody').value); mailEdited = false; refreshMail(); });
$('btnReset').addEventListener('click', () => { $('tSub').value = SUB_DEF; $('tBody').value = BODY_DEF; store.set('ctc_sub', SUB_DEF); store.set('ctc_body', BODY_DEF); mailEdited = false; refreshMail(); });

/* ---------- backup & sync ---------- */
async function buildBackup() {
  const withPhotos = $('bkPhotos').checked, cs = [];
  for (const e of contacts) { const x = Object.assign({}, e); if (withPhotos && e.photo) x.photoData = await idb.get(e.id); cs.push(x); }
  return { app: 'card-to-contact', format: 1, from: 'offline', exported: new Date().toISOString(), contacts: cs, acts, outbox, settings: { mine: getMine(), sub: $('tSub').value, body: $('tBody').value } };
}
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
$('btnExport').addEventListener('click', async () => { const b = await buildBackup(); download(new Blob([JSON.stringify(b)], { type: 'application/json' }), `card-to-contact-backup_${stamp()}.json`); logAct('exported', null, contacts.length + ' contacts'); status('stB', `Backup saved (${contacts.length} contacts).`, 'ok'); });
$('btnExportShare').addEventListener('click', async () => { const b = await buildBackup(); const r = await shareFiles([new File([JSON.stringify(b)], `card-to-contact-backup_${stamp()}.json`, { type: 'application/json' })], 'Card to Contact backup'); if (r === true) { logAct('exported', null, contacts.length + ' contacts'); status('stB', 'Backup shared.', 'ok'); } else if (r === false) status('stB', 'Sharing files isn\'t supported here — use Save backup.', 'bad'); });
$('btnImport').addEventListener('click', () => $('fImport').click());
$('fImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const text = await f.text();
    if (/BEGIN:VCARD/i.test(text)) {
      const list = parseVcfFile(text); let n = 0;
      for (const c of list) { const photo = c._photo; delete c._photo; const ent = { id: newId(), c, who: whoOf(c), done: [], src: 'Imported .vcf', created: Date.now(), updated: Date.now(), photo: !!photo }; contacts.unshift(ent); if (photo) await idb.set(ent.id, photo); n++; }
      saveC(); logAct('imported', null, n + ' from .vcf'); status('stB', `Imported ${n} contact${n === 1 ? '' : 's'} from the .vcf.`, n ? 'ok' : 'bad'); return;
    }
    const r = await mergeBackup(JSON.parse(text));
    status('stB', `Merged: ${r.added} new, ${r.updated} updated, ${r.same} unchanged. Activity +${r.acts}, outbox +${r.out}.`, 'ok');
  } catch (err) { status('stB', 'That file isn\'t a Card to Contact backup or a .vcf (' + (err.message || err) + ').', 'bad'); }
});
async function mergeBackup(b) {
  if (!b || b.app !== 'card-to-contact' || !Array.isArray(b.contacts)) throw new Error('unrecognised file');
  let added = 0, updated = 0, same = 0;
  for (const x of b.contacts) {
    if (!x || !x.id || !x.c) continue;
    const e = contacts.find(y => y.id === x.id), pd = x.photoData; delete x.photoData;
    const clean = { id: String(x.id), c: Object.fromEntries(F.map(([k]) => [k, String(x.c[k] || '')])), who: '', done: Array.isArray(x.done) ? x.done.map(String) : [], src: String(x.src || 'Imported'), created: +x.created || Date.now(), updated: +x.updated || 0, photo: !!(x.photo || pd) };
    clean.who = whoOf(clean.c);
    if (!e) { contacts.push(clean); added++; if (pd) await idb.set(clean.id, pd); }
    else if (clean.updated > (e.updated || 0)) { clean.done = [...new Set([...e.done, ...clean.done])]; clean.photo = e.photo || clean.photo; Object.assign(e, clean); updated++; if (pd) await idb.set(e.id, pd); }
    else { e.done = [...new Set([...e.done, ...clean.done])]; same++; }
  }
  contacts.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const key = a => a.ts + '|' + a.kind + '|' + (a.id || '') + '|' + (a.note || '');
  const seen = new Set(acts.map(key)); let na = 0;
  (Array.isArray(b.acts) ? b.acts : []).forEach(a => { if (a && a.ts && a.kind && !seen.has(key(a))) { acts.push({ ts: +a.ts, kind: String(a.kind), id: a.id ? String(a.id) : null, who: String(a.who || ''), note: String(a.note || '') }); seen.add(key(a)); na++; } });
  acts.sort((x, y) => y.ts - x.ts); acts = acts.slice(0, 1000);
  let no = 0; (Array.isArray(b.outbox) ? b.outbox : []).forEach(o => { if (o && o.id && !outbox.some(x => x.id === o.id)) { outbox.push({ id: String(o.id), cid: String(o.cid || ''), who: String(o.who || ''), to: String(o.to || ''), subject: String(o.subject || ''), body: String(o.body || ''), created: +o.created || Date.now(), sent: o.sent ? +o.sent : null }); no++; } });
  saveC(); saveO(); store.set('ctc_acts', acts); logAct('imported', null, `${added} new, ${updated} updated`);
  return { added, updated, same, acts: na, out: no };
}
$('btnAllVcf').addEventListener('click', async () => { if (!contacts.length) return toast('No contacts yet.'); let t = ''; for (const e of contacts) t += vcard(e.c, { photo: $('defPhoto').checked ? await photoFor(e) : null }); download(vcfBlob(t), `All contacts_${stamp()}.vcf`); toast('Open the file and choose Add all / Import.'); });
$('btnCsv').addEventListener('click', () => { if (!contacts.length) return toast('No contacts yet.'); const q = v => '"' + String(v || '').replace(/"/g, '""') + '"'; const rows = [F.map(([, l]) => q(l.split(' (')[0])).concat(q('Source'), q('Added')).join(',')].concat(contacts.map(e => F.map(([k]) => q(e.c[k])).concat(q(e.src), q(new Date(e.created).toLocaleString())).join(','))); download(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' }), `Contacts_${stamp()}.csv`); });

/* ---------- install & offline ---------- */
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (view === 'more') renderInstall(); });
$('btnInstall').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => {}); deferredPrompt = null; renderInstall(); });
async function renderInstall() {
  const body = $('insBody'); body.textContent = '';
  if (standalone()) { $('insTitle').textContent = 'Installed ✓'; body.append(el('p', 'You\'re using the home-screen app. It opens and works without internet.', 'hint')); $('btnInstall').hidden = true; }
  else {
    $('insTitle').textContent = 'Add to your home screen';
    const ol = el('ol', null, 'howto');
    (isIOS ? ['Open this page in Safari (not inside another app).', 'Tap the Share button (square with an arrow).', 'Scroll down and tap "Add to Home Screen".', 'Tap Add. Open the app from its new icon.'] : ['Open this page in Chrome.', 'Tap Install app below — or ⋮ menu → "Install app" / "Add to Home screen".', 'Open the app from its new icon.']).forEach(s => ol.append(el('li', s)));
    body.append(ol); $('btnInstall').hidden = !deferredPrompt;
  }
  const kv = $('offKv'); kv.textContent = '';
  const add = (k, v) => kv.append(el('dt', k), el('dd', v));
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  add('Offline ready', sw ? 'Yes' : (navigator.serviceWorker ? 'Not yet — reload once while online' : 'Not supported in this browser'));
  let ocrReady = 'Checking…'; add('Card reading', ocrReady);
  try { const c = await caches.open(CACHE_NAME_HINT()); const hit = await c.match(new URL('eng.traineddata.gz', location.href).href); kv.lastChild.textContent = hit ? 'Available offline' : 'Downloads on first use'; } catch (e) { kv.lastChild.textContent = 'Unknown'; }
  try { if (navigator.storage && navigator.storage.persisted) add('Data protection', (await navigator.storage.persisted()) ? 'Protected from clean-up' : 'Not protected yet'); } catch (e) {}
  try { if (navigator.storage && navigator.storage.estimate) { const q = await navigator.storage.estimate(); add('Space used', (q.usage / 1048576).toFixed(1) + ' MB'); } } catch (e) {}
  add('Contacts', String(contacts.length)); add('Version', APP_VERSION);
}
const CACHE_NAME_HINT = () => 'ctc-' + APP_VERSION;
$('btnPersist').addEventListener('click', async () => { try { const ok = navigator.storage && navigator.storage.persist && await navigator.storage.persist(); status('stI', ok ? 'Your data is protected from automatic clean-up.' : 'The browser didn\'t allow it yet — installing to the home screen usually helps. Keep backups too.', ok ? 'ok' : 'bad'); renderInstall(); } catch (e) { status('stI', 'Not supported here — keep backups.', 'bad'); } });
$('btnUpdate').addEventListener('click', async () => { if (!navigator.onLine) return status('stI', 'You\'re offline — check again when online.', 'bad'); const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (!r) return status('stI', 'Offline mode isn\'t set up yet — reload once.', 'bad'); await r.update(); status('stI', r.installing || r.waiting ? 'Update found — it will apply when you reopen the app.' : 'You have the latest version.', 'ok'); });

/* ---------- danger zone ---------- */
$('dz').addEventListener('input', () => { const ok = $('dz').value.trim().toUpperCase() === 'DELETE'; ['btnWipeC', 'btnWipeA', 'btnWipeO'].forEach(id => $(id).disabled = !ok); });
const relock = () => { $('dz').value = ''; ['btnWipeC', 'btnWipeA', 'btnWipeO'].forEach(id => $(id).disabled = true); };
$('btnWipeC').addEventListener('click', () => { const n = contacts.length; contacts = []; idb.clear(); saveC(); logAct('wiped', null, n + ' contacts'); resetWizard(); relock(); status('stD', `Deleted ${n} contact${n === 1 ? '' : 's'}.`, 'ok'); });
$('btnWipeA').addEventListener('click', () => { acts = []; store.set('ctc_acts', acts); relock(); status('stD', 'Activity log cleared.', 'ok'); });
$('btnWipeO').addEventListener('click', () => { outbox = []; saveO(); relock(); status('stD', 'Outbox emptied.', 'ok'); });

/* ---------- service worker ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(r => {
    r.addEventListener('updatefound', () => { const w = r.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready — close and reopen the app to use it.'); }); });
  }).catch(() => {});
  // warm the text reader in the background on first visit so it works offline later
  addEventListener('load', () => setTimeout(() => { if (navigator.onLine && !store.get('ctc_warm', false)) fetch('eng.traineddata.gz').then(r => { if (r.ok) store.set('ctc_warm', true); }).catch(() => {}); }, 4000));
}

$('optPhoto').checked = $('defPhoto').checked; $('optQueue').checked = $('defQueue').checked;
netUI(); setupNote(); refreshMail(); go(1);
if (location.hash === '#contacts') show('contacts');
})();
