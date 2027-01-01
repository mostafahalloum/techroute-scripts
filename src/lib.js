import { useSyncExternalStore } from 'react';
import { store, TEAM_TOKEN, DRAFT_PREFIX } from './store.js';
export { store, TEAM_TOKEN, DRAFT_PREFIX };
export const BASE_PATH = TEAM_TOKEN ? '/t/' + TEAM_TOKEN : '';
export const link = {
  home: BASE_PATH || '/',
  script: (id) => `${BASE_PATH}/script?id=${id}`,
  shoot: (id) => `${BASE_PATH}/shoot?id=${id}`,
  team: '/team',
};
export const STEPS = [
  ['idea', 'فكرة'],
  ['draft', 'مسودة'],
  ['ready', 'جاهز'],
  ['shot', 'تصوّر'],
  ['live', 'نُشر'],
];

// 0 idea, 1 draft, 2 ready, 3 filmed, 4 published.
export const stepIndexOf = (script) =>
  Math.max(
    0,
    STEPS.findIndex((step) => step[0] === script?.status),
  );
let allScripts = [];
let fromCache = true;
let changeCount = 0;
const listeners = new Set();
const notifyAll = () => {
  changeCount++;
  listeners.forEach((listener) => listener());
};

export function start() {
  store.collection('scripts').onSnapshot((snapshot) => {
    allScripts = snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((first, second) => (second.updatedAt || 0) - (first.updatedAt || 0));
    fromCache = snapshot.metadata.fromCache;
    notifyAll();
  });
  store.onchange = notifyAll;
}
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const onScripts = (listener) => {
  let lastSeen;
  const check = () => {
    if (lastSeen !== allScripts) listener((lastSeen = allScripts));
  };
  check();
  return subscribe(check);
};
export const useScripts = () => useSyncExternalStore(subscribe, () => allScripts);
export const useStoreUpdates = () => useSyncExternalStore(subscribe, () => changeCount);
export const isReady = () => !fromCache || allScripts.length > 0;
export const scripts = () => allScripts;
export const scriptDocs = store.collection('scripts');
export const canEdit = () => !TEAM_TOKEN || store.team?.role !== 'view';

// A random id for a new script.
export const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(8))]
    .map((byte) => byte.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 14);

const countWords = (text) => (text.match(/[\p{L}\p{N}]+/gu) || []).length;

// "[هوك]" on its own line starts a part. Speech runs at about 2.3 words a second.
export function parseScript(body = '') {
  const parts = [];
  let position = 0;
  let current = { name: '', at: 0, text: '' };
  for (const line of body.split('\n')) {
    const heading = /^\s*\[(.{1,40})\]\s*$/.exec(line);
    if (heading) {
      if (current.name || current.text.trim()) parts.push(current);
      current = { name: heading[1], at: position, text: '' };
    } else current.text += line + '\n';
    position += line.length + 1;
  }
  if (current.name || current.text.trim()) parts.push(current);
  for (const part of parts) {
    part.words = countWords(part.text);
    part.seconds = Math.round(part.words / 2.3);
  }
  return {
    parts,
    words: parts.reduce((total, part) => total + part.words, 0),
    seconds: Math.round(parts.reduce((total, part) => total + part.words, 0) / 2.3),
  };
}
export const formatDuration = (seconds) =>
  seconds < 60 ? `${seconds} ث` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} د`;

// "5 minutes ago", in Arabic.
export function timeAgo(timestamp) {
  const minutes = Math.round((Date.now() - timestamp) / 6e4);
  const formatter = new Intl.RelativeTimeFormat('ar', { numeric: 'auto', numberingSystem: 'latn' });
  if (minutes < 1) return 'هلق';
  if (minutes < 60) return formatter.format(-minutes, 'minute');
  if (minutes < 1440) return formatter.format(-Math.round(minutes / 60), 'hour');
  if (minutes < 10080) return formatter.format(-Math.round(minutes / 1440), 'day');
  return new Date(timestamp).toLocaleDateString('ar-SY-u-nu-latn', { day: 'numeric', month: 'long' });
}

// "YYYY-MM-DDTHH:MM", in the reader's own clock.
export function describeTime(script, field = 'due') {
  const date = new Date(script[field] || NaN);
  if (isNaN(date)) return null;
  const locale = 'ar-SY-u-nu-latn';
  const daysAway = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5,
  );
  const isDone = stepIndexOf(script) >= (field === 'due' ? 4 : 3);
  const isLate = !isDone && date < Date.now();
  const hourText = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  const dayText =
    daysAway === 0
      ? 'اليوم'
      : daysAway === 1
        ? 'بكرا'
        : daysAway === -1
          ? 'مبارح'
          : daysAway > 1 && daysAway < 7
            ? date.toLocaleDateString(locale, { weekday: 'long' })
            : date.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
  const label =
    field === 'due'
      ? isDone
        ? 'نزل'
        : isLate
          ? 'فات وقت النزول،'
          : 'النزول'
      : isLate
        ? 'فات وقت التصوير،'
        : 'التصوير';
  return {
    late: isLate,
    done: isDone,
    text: `${label} ${dayText} ${hourText}`,
    full:
      date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
      '، ' +
      hourText,
  };
}
export const TIMES = { shoot: 'وقت التصوير', due: 'وقت النزول' };
let toastTimer;

// The short message at the bottom, with an optional button.
export function toast(text, actionLabel, onAction) {
  const toastElement = document.getElementById('toast');
  toastElement.replaceChildren(text);
  if (actionLabel) {
    const button = document.createElement('button');
    button.textContent = actionLabel;
    button.onclick = () => {
      toastElement.className = '';
      onAction();
    };
    toastElement.append(button);
  }
  toastElement.className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => {
      toastElement.className = '';
    },
    actionLabel ? 7000 : 2600,
  );
}

// The phone's share sheet where there is one, otherwise copy.
export async function share(data, copiedMessage) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join('\n'));
    toast(copiedMessage);
  } catch {
    toast('المتصفح ما سمح بالنسخ');
  }
}

// A script's text with its parts, for pasting elsewhere.
export const plainText = (script) =>
  [script.title, (script.body || '').replace(/^[^\S\n]*\[(.{1,40})\][^\S\n]*$/gm, '$1:')]
    .filter(Boolean)
    .join('\n\n');

// The address for the group is the plain one: a member's own address carries their key. Whoever opens it gets in with their own access (see main.jsx).
export const shareScript = (script) =>
  share(
    { title: script.title || 'سكريبت', url: `${location.origin}/script?id=${script.id}` },
    'انتسخ رابط السكريبت',
  );

// Set by main.jsx, so views can reach the 3D route and page changes without importing them.
export const app = {
  scene: null,
  go: (url) => {
    location.href = url;
  },
};

// Chrome offers its install prompt once, early; keep it for the button.
let installPrompt = null;
let isInstalled = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  notifyAll();
});
addEventListener('appinstalled', () => {
  isInstalled = true;
  installPrompt = null;
  notifyAll();
  toast('نزل التطبيق، بتلاقي أيقونته عندك');
});
export const useInstall = () =>
  useSyncExternalStore(subscribe, () => (isInstalled ? 'done' : installPrompt ? 'ready' : 'manual'));

export async function install() {
  if (!installPrompt) return false;
  const promptEvent = installPrompt;
  installPrompt = null;
  await promptEvent.prompt();
  await promptEvent.userChoice;
  notifyAll();
  return true;
}

// Builds the PDF and hands it to the person.
export async function savePdf(scriptList, cover) {
  toast('عم جهّز ملف PDF');
  try {
    const { makePdf } = await import('./pdf.js');
    const blob = await makePdf(scriptList, { cover });
    const safeTitle = (scriptList[0].title || 'سكريبت')
      .replace(/[\\/:*?"<>|\n]+/g, ' ')
      .trim()
      .slice(0, 60);
    const fileName =
      (cover ? 'TechRoute-scripts-' + new Date().toISOString().slice(0, 10) : 'TechRoute - ' + safeTitle) +
      '.pdf';
    const file = new File([blob], fileName, { type: 'application/pdf' });
    // An installed iPhone app cannot download, only hand a file over, and only right after a tap.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] }))
      return toast('الملف جاهز', 'احفظه', () => navigator.share({ files: [file] }).catch(() => {}));
    const downloadLink = document.createElement('a');
    downloadLink.href = URL.createObjectURL(blob);
    downloadLink.download = fileName;
    downloadLink.click();
    setTimeout(() => URL.revokeObjectURL(downloadLink.href), 60000);
    toast('نزل ملف PDF');
  } catch (error) {
    console.error(error);
    toast('ما زبط الملف، جرّب مرة تانية');
  }
}

// Reminders reach the phone through its push service, with the app closed too. on | off | denied | install (iPhone: home-screen app only) | no
const IS_APPLE =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let bellState = canPush ? 'off' : IS_APPLE && !isInstalled ? 'install' : 'no';
const setBell = (state) => {
  bellState = state;
  notifyAll();
};
export const useBell = () => useSyncExternalStore(subscribe, () => bellState);
const workerReady = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(Error('sw')), 8000)),
  ]);
const sendSubscription = (subscription, isTest) =>
  store.api('push', {
    sub: subscription.toJSON(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    test: isTest,
  });

export async function bellStart() {
  if (!canPush) return;
  if (Notification.permission === 'denied') return setBell('denied');
  try {
    const subscription = await (await workerReady()).pushManager.getSubscription();
    if (subscription && Notification.permission === 'granted') {
      setBell('on');
      await sendSubscription(subscription);
    }
  } catch {}
}

export async function bellOn() {
  // Asked first, straight from the tap: browsers refuse the question later.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    if (permission === 'denied') setBell('denied');
    return false;
  }
  const { key } = await store.api('push');
  const pushManager = (await workerReady()).pushManager;
  const rawKey = Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (character) =>
    character.charCodeAt(0),
  );
  const subscription =
    (await pushManager.getSubscription()) ||
    (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: rawKey }));
  await sendSubscription(subscription, true);
  setBell('on');
  return true;
}

export async function bellOff() {
  const subscription = await (await workerReady()).pushManager.getSubscription();
  if (subscription) {
    await store.api('push', { off: subscription.endpoint });
    await subscription.unsubscribe();
  }
  setBell('off');
}

// Attachments: a list of { u: address } and { id, name, type, size }.
// Turns pasted text into a safe web address, or nothing.
export function toUrl(text) {
  text = (/https?:\/\/\S+/i.exec(text)?.[0] || text).trim();
  if (!text || /\s/.test(text)) return '';
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/]+\.[^/]+:\d/.test(text) ? text : 'https://' + text,
    );
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : '';
  } catch {
    return '';
  }
}
export const attachmentName = (attachment) => {
  if (!attachment.u) return attachment.name;
  try {
    return new URL(attachment.u).hostname.replace(/^www\./, '');
  } catch {
    return attachment.u;
  }
};
export const attachmentUrl = (attachment) =>
  attachment.u ? toUrl(attachment.u) : `/api/file?id=${attachment.id}${TEAM_TOKEN ? '&s=' + TEAM_TOKEN : ''}`;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;

// Sends one file and reports its progress.
export const upload = (file, onProgress) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/file');
    request.setRequestHeader('x-name', encodeURIComponent(file.name));
    if (TEAM_TOKEN) request.setRequestHeader('x-share', TEAM_TOKEN);
    request.setRequestHeader('content-type', file.type || 'application/octet-stream');
    request.responseType = 'json';
    request.upload.onprogress = (event) => onProgress(Math.round((event.loaded / event.total) * 100));
    request.onerror = () => reject(Error('net'));
    request.onload = () =>
      request.status === 200 && request.response?.id
        ? resolve(request.response)
        : reject(Error(request.response?.error || 'http'));
    request.send(file);
  });

export async function openFile(attachment) {
  if (!IS_APPLE) return void window.open(attachmentUrl(attachment), '_blank', 'noopener');
  toast('عم جهّز الملف'); // an iPhone app hands the file over, right after a tap
  try {
    const file = new File([await (await fetch(attachmentUrl(attachment))).blob()], attachment.name, {
      type: attachment.type,
    });
    toast('الملف جاهز', 'افتحه', () => navigator.share({ files: [file] }).catch(() => {}));
  } catch {
    toast('ما قدرت افتح الملف، تأكد من النت');
  }
}
