// Local-first storage: every change lands in this device's IndexedDB at once and waits in an
// outbox (one entry per document) until the server has it. Views = server copy + outbox.
export const TEAM = /^\/t\/([a-z0-9]{20,40})(?:\/|$)/.exec(location.pathname)?.[1] || '';
export const DRAFT = TEAM ? 'draft-' + TEAM.slice(0, 10) + ':' : 'draft:';
export const store = (() => {
  const NAME = TEAM ? 'techroute-' + TEAM.slice(0, 10) : 'techroute';
  const KINDS = ['scripts'];
  const srv = { scripts: new Map() }, out = new Map(), subs = { scripts: [] };
  let idb = null, seq = 0, dev = '', known = false, running = false, again = false, epoch = 0;
  const st = { online: true, signed: false, onchange() {}, onsignin() {} };

  const share = TEAM ? { 'x-share': TEAM } : {};
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const save = puts => !idb ? Promise.reject(Error('no idb')) : new Promise((ok, no) => {
    const t = idb.transaction('kv', 'readwrite'), s = t.objectStore('kv');
    for (const [k, v] of puts) v === undefined ? s.delete(k) : s.put(v, k);
    t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
  });
  async function load() {
    try {
      const o = indexedDB.open(NAME, 1); o.onupgradeneeded = () => o.result.createObjectStore('kv');
      // Another open copy of the app can hold the database; the network still works without it.
      idb = await Promise.race([req(o), new Promise((_, no) => setTimeout(() => { o.addEventListener('success', () => o.result.close()); no(Error('busy')); }, 3000))]);
      idb.onversionchange = idb.onclose = () => { idb?.close(); idb = null; };
      const s = idb.transaction('kv').objectStore('kv'), [ks, vs] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      ks.forEach((k, i) => {
        const v = vs[i];
        if (k === 'seq') seq = v; else if (k === 'dev') dev = v; else if (k === 'signed') st.signed = v;
        else if (k.startsWith('d:')) { const [, kind, id] = k.split(':'); srv[kind].set(id, v); }
        else if (k.startsWith('o:')) out.set(k.slice(2), v);
      });
    } catch { idb = null; }
    if (!dev) { dev = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); save([['dev', dev]]).catch(() => {}); }
    known = seq > 0; if (TEAM) st.signed = true;
    navigator.storage?.persist?.().catch(() => {});
  }
  const view = kind => {
    const m = new Map([...srv[kind]].map(([id, d]) => [id, d.data]));
    for (const o of out.values()) if (o.kind === kind) {
      if (o.op === 'delete') m.delete(o.id); else if (o.op === 'set') m.set(o.id, o.data); else if (m.has(o.id)) m.set(o.id, { ...m.get(o.id), ...o.data });
    }
    return m;
  };
  const emit = kind => { const docs = [...view(kind)].map(([id, d]) => ({ id, data: () => d })); for (const f of subs[kind]) f({ docs, metadata: { fromCache: !known } }); };

  async function change(kind, id, op, data, restore) {
    const key = kind + ':' + id, had = out.get(key);
    if (op === 'update' && !view(kind).has(id)) throw Error('missing');
    const base = had?.base ?? srv[kind].get(id)?.seq ?? 0;
    const next = op === 'update' && had && had.op !== 'delete' ? { ...had, data: { ...had.data, ...data } } : { kind, id, op, data, base, restore };
    out.set(key, next); emit(kind); st.onchange();
    if (idb) { await save([['o:' + key, next]]); sync(); }
    else { await sync(); if (out.get(key) === next) throw Error('offline'); }
  }
  async function api(path, body, raw) {
    const r = await fetch('/api/' + path, { method: body === undefined ? 'GET' : 'POST', body: raw ? body : body && JSON.stringify(body), headers: { ...share, ...(raw || body === undefined ? {} : { 'content-type': 'application/json' }) }, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (r.status === 401) { st.signed = false; save([['signed', false]]).catch(() => {}); st.onsignin(j.error); }
    throw Object.assign(Error(j.error || 'http'), { code: j.error || 'http' });
  }
  async function sync() {
    if (!st.signed) return; const mine = epoch;
    if (running) { again = true; return running; }
    return running = (async () => {
      try {
        for (let more = true; more;) {
          again = false;
          const sent = [...out].slice(0, 20);
          const r = await api('sync', { dev, since: seq, ops: sent.map(([, o]) => o) });
          if (mine !== epoch) break; // signed out meanwhile
          const puts = [], touched = new Set();
          for (const d of r.docs) if (srv[d.kind]) {
            const k = 'd:' + d.kind + ':' + d.id, v = d.data ? { data: d.data, seq: d.seq } : undefined;
            v ? srv[d.kind].set(d.id, v) : srv[d.kind].delete(d.id); puts.push([k, v]); touched.add(d.kind);
          }
          for (const [k, o] of sent) if (out.get(k) === o) { out.delete(k); puts.push(['o:' + k, undefined]); touched.add(o.kind); }
          const first = !known && !r.more; seq = r.seq; puts.push(['seq', seq]);
          if (first) known = true;
          await save(puts).catch(() => {});
          st.online = true; if (r.team) st.team = r.team;
          for (const k of first ? KINDS : touched) emit(k);
          st.onchange();
          more = r.more || out.size > 0 || again;
        }
      } catch (e) { if (st.online && st.signed) { st.online = false; } st.onchange(); }
      running = false; st.onchange();
    })();
  }
  const signIn = async () => { st.signed = true; await save([['signed', true]]).catch(() => {}); return sync(); };
  // Emptied, not deleted: deleting waits for every other open copy of the app to close, maybe forever.
  function forget() { epoch++; st.signed = false; known = false; seq = 0; out.clear(); for (const k of KINDS) srv[k].clear(); }
  const others = 'BroadcastChannel' in globalThis ? new BroadcastChannel(NAME) : null;
  if (others) others.onmessage = e => { if (e.data === 'out') { forget(); st.onsignin('signin'); } };
  async function wipe() {
    forget(); others?.postMessage('out');
    if (idb) await Promise.race([new Promise(r => { const t = idb.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.objectStore('kv').put(dev, 'dev'); t.oncomplete = t.onerror = t.onabort = r; }), new Promise(r => setTimeout(r, 2000))]).catch(() => {});
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(DRAFT)) localStorage.removeItem(k); } catch {}
  }
  // The password itself never leaves the device.
  async function derive(password, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: Uint8Array.from(salt.match(/../g), h => parseInt(h, 16)) }, k, 256);
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  return Object.assign(st, {
    load, sync, api, signIn, wipe, derive,
    salt: () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''),
    waiting: key => key ? out.has(key) : out.size,
    collection: kind => ({
      onSnapshot(f) { subs[kind].push(f); emit(kind); },
      doc: id => ({ set: (d, restore) => change(kind, id, 'set', d, restore), update: d => change(kind, id, 'update', d), delete: () => change(kind, id, 'delete') }),
    }),
  });
})();
