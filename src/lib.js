import { useSyncExternalStore } from 'react';
import { store, TEAM, DRAFT } from './store.js';
export { store, TEAM, DRAFT };
export const BASE = TEAM ? '/t/' + TEAM : '';
export const link = { home: BASE || '/', script: id => `${BASE}/script?id=${id}`, shoot: id => `${BASE}/shoot?id=${id}`, team: '/team' };
export const STEPS = [['idea', 'فكرة'], ['draft', 'مسودة'], ['ready', 'جاهز'], ['shot', 'تصوّر'], ['live', 'نُشر']];
export const stepOf = s => Math.max(0, STEPS.findIndex(x => x[0] === s?.status));
let list = [], fromCache = true, tick = 0; const subs = new Set(), ping = () => { tick++; subs.forEach(f => f()); };
export function start() {
  store.collection('scripts').onSnapshot(s => { list = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); fromCache = s.metadata.fromCache; ping(); });
  store.onchange = ping;
}
const sub = f => { subs.add(f); return () => subs.delete(f); };
export const onScripts = f => { let last; const go = () => { if (last !== list) f(last = list); }; go(); return sub(go); };
export const useScripts = () => useSyncExternalStore(sub, () => list);
export const useTick = () => useSyncExternalStore(sub, () => tick);
export const ready = () => !fromCache || list.length > 0;
export const scripts = () => list;
export const col = store.collection('scripts');
export const canEdit = () => !TEAM || store.team?.role !== 'view';
export const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 14);

const words = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length;
// "[هوك]" on its own line starts a part. Speech runs at about 2.3 words a second.
export function parse(body = '') {
  const parts = []; let at = 0, cur = { name: '', at: 0, text: '' };
  for (const l of body.split('\n')) { const m = /^\s*\[(.{1,40})\]\s*$/.exec(l); if (m) { if (cur.name || cur.text.trim()) parts.push(cur); cur = { name: m[1], at, text: '' }; } else cur.text += l + '\n'; at += l.length + 1; }
  if (cur.name || cur.text.trim()) parts.push(cur);
  for (const p of parts) { p.words = words(p.text); p.sec = Math.round(p.words / 2.3); }
  return { parts, words: parts.reduce((a, p) => a + p.words, 0), sec: Math.round(parts.reduce((a, p) => a + p.words, 0) / 2.3) };
}
export const time = s => s < 60 ? `${s} ث` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} د`;
export function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4), rtf = new Intl.RelativeTimeFormat('ar', { numeric: 'auto', numberingSystem: 'latn' });
  if (m < 1) return 'هلق'; if (m < 60) return rtf.format(-m, 'minute'); if (m < 1440) return rtf.format(-Math.round(m / 60), 'hour'); if (m < 10080) return rtf.format(-Math.round(m / 1440), 'day');
  return new Date(t).toLocaleDateString('ar-SY-u-nu-latn', { day: 'numeric', month: 'long' });
}
// "YYYY-MM-DDTHH:MM", in the reader's own clock.
export function when(s, k = 'due') {
  const d = new Date(s[k] || NaN); if (isNaN(d)) return null;
  const loc = 'ar-SY-u-nu-latn', n = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5), done = stepOf(s) >= (k === 'due' ? 4 : 3), late = !done && d < Date.now();
  const hour = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' }), day = n === 0 ? 'اليوم' : n === 1 ? 'بكرا' : n === -1 ? 'مبارح' : n > 1 && n < 7 ? d.toLocaleDateString(loc, { weekday: 'long' }) : d.toLocaleDateString(loc, { day: 'numeric', month: 'long' });
  const say = k === 'due' ? (done ? 'نزل' : late ? 'فات وقت النزول،' : 'النزول') : late ? 'فات وقت التصوير،' : 'التصوير';
  return { late, done, text: `${say} ${day} ${hour}`, full: d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '، ' + hour };
}
export const TIMES = { shoot: 'وقت التصوير', due: 'وقت النزول' };
let tt; export function toast(text, act, fn) {
  const t = document.getElementById('toast'); t.replaceChildren(text); if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { t.className = ''; fn(); }; t.append(b); }
  t.className = 'on'; clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, act ? 7000 : 2600);
}
export async function share(data, done) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n')); toast(done); } catch { toast('المتصفح ما سمح بالنسخ'); }
}
// A script's text with its parts, for pasting elsewhere.
export const plain = s => [s.title, (s.body || '').replace(/^[^\S\n]*\[(.{1,40})\][^\S\n]*$/gm, '$1:')].filter(Boolean).join('\n\n');
// The address for the group is the plain one: a member's own address carries their key. Whoever opens it gets in with their own access (see main.jsx).
export const shareScript = s => share({ title: s.title || 'سكريبت', url: `${location.origin}/script?id=${s.id}` }, 'انتسخ رابط السكريبت');
// Set by main.jsx, so views can reach the 3D route and page changes without importing them.
export const app = { scene: null, go: url => { location.href = url; } };

// Chrome offers its install prompt once, early; keep it for the button.
let offer = null, installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; ping(); });
addEventListener('appinstalled', () => { installed = true; offer = null; ping(); toast('نزل التطبيق، بتلاقي أيقونته عندك'); });
export const useInstall = () => useSyncExternalStore(sub, () => installed ? 'done' : offer ? 'ready' : 'manual');
export async function install() { if (!offer) return false; const e = offer; offer = null; await e.prompt(); await e.userChoice; ping(); return true; }

export async function savePdf(list, cover) {
  toast('عم جهّز ملف PDF');
  try {
    const { makePdf } = await import('./pdf.js'), blob = await makePdf(list, { cover }), clean = (list[0].title || 'سكريبت').replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60), name = (cover ? 'TechRoute-scripts-' + new Date().toISOString().slice(0, 10) : 'TechRoute - ' + clean) + '.pdf';
    const file = new File([blob], name, { type: 'application/pdf' });
    // An installed iPhone app cannot download, only hand a file over, and only right after a tap.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return toast('الملف جاهز', 'احفظه', () => navigator.share({ files: [file] }).catch(() => {}));
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('نزل ملف PDF');
  } catch (e) { console.error(e); toast('ما زبط الملف، جرّب مرة تانية'); }
}

// Reminders reach the phone through its push service, with the app closed too. on | off | denied | install (iPhone: home-screen app only) | no
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let bell = able ? 'off' : IOS && !installed ? 'install' : 'no'; const setBell = v => { bell = v; ping(); };
export const useBell = () => useSyncExternalStore(sub, () => bell);
const worker = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(Error('sw')), 8000))]);
const tell = (s, test) => store.api('push', { sub: s.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, test });
export async function bellStart() {
  if (!able) return; if (Notification.permission === 'denied') return setBell('denied');
  try { const s = await (await worker()).pushManager.getSubscription(); if (s && Notification.permission === 'granted') { setBell('on'); await tell(s); } } catch {}
}
export async function bellOn() {
  // Asked first, straight from the tap: browsers refuse the question later.
  const p = await Notification.requestPermission(); if (p !== 'granted') { if (p === 'denied') setBell('denied'); return false; }
  const { key } = await store.api('push'), m = (await worker()).pushManager, raw = Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const s = await m.getSubscription() || await m.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await tell(s, true); setBell('on'); return true;
}
export async function bellOff() { const s = await (await worker()).pushManager.getSubscription(); if (s) { await store.api('push', { off: s.endpoint }); await s.unsubscribe(); } setBell('off'); }

// Attachments: a list of { u: address } and { id, name, type, size }.
export function toUrl(t) {
  t = (/https?:\/\/\S+/i.exec(t)?.[0] || t).trim(); if (!t || /\s/.test(t)) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+\.[^/]+:\d/.test(t) ? t : 'https://' + t); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : ''; } catch { return ''; }
}
export const attName = a => { if (!a.u) return a.name; try { return new URL(a.u).hostname.replace(/^www\./, ''); } catch { return a.u; } };
export const attHref = a => a.u ? toUrl(a.u) : `/api/file?id=${a.id}${TEAM ? '&s=' + TEAM : ''}`;
export const BIG = 25 * 1024 * 1024;
export const upload = (file, progress) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); x.open('POST', '/api/file'); x.setRequestHeader('x-name', encodeURIComponent(file.name)); if (TEAM) x.setRequestHeader('x-share', TEAM);
  x.setRequestHeader('content-type', file.type || 'application/octet-stream'); x.responseType = 'json';
  x.upload.onprogress = e => progress(Math.round(e.loaded / e.total * 100)); x.onerror = () => no(Error('net')); x.onload = () => x.status === 200 && x.response?.id ? ok(x.response) : no(Error(x.response?.error || 'http')); x.send(file);
});
export async function openFile(a) {
  if (!IOS) return void window.open(attHref(a), '_blank', 'noopener');
  toast('عم جهّز الملف');   // an iPhone app hands the file over, right after a tap
  try { const file = new File([await (await fetch(attHref(a))).blob()], a.name, { type: a.type }); toast('الملف جاهز', 'افتحه', () => navigator.share({ files: [file] }).catch(() => {})); } catch { toast('ما قدرت افتح الملف، تأكد من النت'); }
}
