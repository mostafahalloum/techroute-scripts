// Local-first storage: every change lands in this device's IndexedDB at once and waits in an
// outbox (one entry per document) until the server has it. Views = server copy + outbox.
export const TEAM_TOKEN = /^\/t\/([a-z0-9]{20,40})(?:\/|$)/.exec(location.pathname)?.[1] || '';
export const DRAFT_PREFIX = TEAM_TOKEN ? 'draft-' + TEAM_TOKEN.slice(0, 10) + ':' : 'draft:';
export const store = (() => {
  const DATABASE_NAME = TEAM_TOKEN ? 'techroute-' + TEAM_TOKEN.slice(0, 10) : 'techroute';
  const KINDS = ['scripts'];
  const serverCopy = { scripts: new Map() };
  const outbox = new Map();
  const subscribers = { scripts: [] };
  let database = null;
  let lastSeq = 0;
  let deviceId = '';
  let hasServerCopy = false;
  let currentSync = false;
  let runAgain = false;
  let sessionNumber = 0;
  const state = { online: true, signed: false, onchange() {}, onsignin() {} };

  const shareHeader = TEAM_TOKEN ? { 'x-share': TEAM_TOKEN } : {};
  // IndexedDB's old-style requests as promises.
  const requestDone = (request) =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  // Writes a list of [key, value]; undefined deletes the key.
  const saveEntries = (entries) =>
    !database
      ? Promise.reject(Error('no idb'))
      : new Promise((resolve, reject) => {
          const transaction = database.transaction('kv', 'readwrite');
          const objectStore = transaction.objectStore('kv');
          for (const [key, value] of entries)
            if (value === undefined) {
              objectStore.delete(key);
            } else {
              objectStore.put(value, key);
            }
          transaction.oncomplete = resolve;
          transaction.onerror = transaction.onabort = () => reject(transaction.error);
        });
  // Reads what this device already has.
  async function load() {
    try {
      const openRequest = indexedDB.open(DATABASE_NAME, 1);
      openRequest.onupgradeneeded = () => openRequest.result.createObjectStore('kv');
      // Another open copy of the app can hold the database; the network still works without it.
      database = await Promise.race([
        requestDone(openRequest),
        new Promise((_, reject) =>
          setTimeout(() => {
            openRequest.addEventListener('success', () => openRequest.result.close());
            reject(Error('busy'));
          }, 3000),
        ),
      ]);
      database.onversionchange = database.onclose = () => {
        database?.close();
        database = null;
      };
      const objectStore = database.transaction('kv').objectStore('kv');
      const [keys, values] = await Promise.all([
        requestDone(objectStore.getAllKeys()),
        requestDone(objectStore.getAll()),
      ]);
      keys.forEach((key, index) => {
        const value = values[index];
        if (key === 'seq') lastSeq = value;
        else if (key === 'dev') deviceId = value;
        else if (key === 'signed') state.signed = value;
        else if (key.startsWith('d:')) {
          const [, kind, id] = key.split(':');
          serverCopy[kind].set(id, value);
        } else if (key.startsWith('o:')) outbox.set(key.slice(2), value);
      });
    } catch {
      database = null;
    }
    if (!deviceId) {
      deviceId = [...crypto.getRandomValues(new Uint8Array(8))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      saveEntries([['dev', deviceId]]).catch(() => {});
    }
    hasServerCopy = lastSeq > 0;
    if (TEAM_TOKEN) state.signed = true;
    navigator.storage?.persist?.().catch(() => {});
  }
  // The server copy with the changes still waiting on top.
  const mergedView = (kind) => {
    const merged = new Map([...serverCopy[kind]].map(([id, doc]) => [id, doc.data]));
    for (const change of outbox.values())
      if (change.kind === kind) {
        if (change.op === 'delete') merged.delete(change.id);
        else if (change.op === 'set') merged.set(change.id, change.data);
        else if (merged.has(change.id)) merged.set(change.id, { ...merged.get(change.id), ...change.data });
      }
    return merged;
  };
  const notifySubscribers = (kind) => {
    const docs = [...mergedView(kind)].map(([id, docData]) => ({ id, data: () => docData }));
    for (const subscriber of subscribers[kind]) subscriber({ docs, metadata: { fromCache: !hasServerCopy } });
  };

  // Records one change here first, then sends it.
  async function change(kind, id, operation, data, restore) {
    const outboxKey = kind + ':' + id;
    const pending = outbox.get(outboxKey);
    if (operation === 'update' && !mergedView(kind).has(id)) throw Error('missing');
    const baseSeq = pending?.base ?? serverCopy[kind].get(id)?.seq ?? 0;
    const nextChange =
      operation === 'update' && pending && pending.op !== 'delete'
        ? { ...pending, data: { ...pending.data, ...data } }
        : { kind, id, op: operation, data, base: baseSeq, restore };
    outbox.set(outboxKey, nextChange);
    notifySubscribers(kind);
    state.onchange();
    if (database) {
      await saveEntries([['o:' + outboxKey, nextChange]]);
      sync();
    } else {
      await sync();
      if (outbox.get(outboxKey) === nextChange) throw Error('offline');
    }
  }
  // One call to the server.
  async function api(path, body, isRaw) {
    const response = await fetch('/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      body: isRaw ? body : body && JSON.stringify(body),
      headers: {
        ...shareHeader,
        ...(isRaw || body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok) return result;
    if (response.status === 401) {
      state.signed = false;
      saveEntries([['signed', false]]).catch(() => {});
      state.onsignin(result.error);
    }
    throw Object.assign(Error(result.error || 'http'), { code: result.error || 'http' });
  }
  // Sends waiting changes and brings new ones, until nothing is left.
  async function sync() {
    if (!state.signed) return;
    const startedIn = sessionNumber;
    if (currentSync) {
      runAgain = true;
      return currentSync;
    }
    return (currentSync = (async () => {
      try {
        for (let hasMore = true; hasMore;) {
          runAgain = false;
          const sentChanges = [...outbox].slice(0, 20);
          const response = await api('sync', {
            dev: deviceId,
            since: lastSeq,
            ops: sentChanges.map(([, change]) => change),
          });
          if (startedIn !== sessionNumber) break; // signed out meanwhile
          const updates = [];
          const changedKinds = new Set();
          for (const doc of response.docs)
            if (serverCopy[doc.kind]) {
              const key = 'd:' + doc.kind + ':' + doc.id;
              const value = doc.data ? { data: doc.data, seq: doc.seq } : undefined;
              if (value) {
                serverCopy[doc.kind].set(doc.id, value);
              } else {
                serverCopy[doc.kind].delete(doc.id);
              }
              updates.push([key, value]);
              changedKinds.add(doc.kind);
            }
          for (const [key, change] of sentChanges)
            if (outbox.get(key) === change) {
              outbox.delete(key);
              updates.push(['o:' + key, undefined]);
              changedKinds.add(change.kind);
            }
          const isFirstSync = !hasServerCopy && !response.more;
          lastSeq = response.seq;
          updates.push(['seq', lastSeq]);
          if (isFirstSync) hasServerCopy = true;
          await saveEntries(updates).catch(() => {});
          state.online = true;
          if (response.team) state.team = response.team;
          for (const kind of isFirstSync ? KINDS : changedKinds) notifySubscribers(kind);
          state.onchange();
          hasMore = response.more || outbox.size > 0 || runAgain;
        }
      } catch (error) {
        if (state.online && state.signed) {
          state.online = false;
        }
        state.onchange();
      }
      currentSync = false;
      state.onchange();
    })());
  }
  const signIn = async () => {
    state.signed = true;
    await saveEntries([['signed', true]]).catch(() => {});
    return sync();
  };
  // Emptied, not deleted: deleting waits for every other open copy of the app to close, maybe forever.
  function clearMemory() {
    sessionNumber++;
    state.signed = false;
    hasServerCopy = false;
    lastSeq = 0;
    outbox.clear();
    for (const kind of KINDS) serverCopy[kind].clear();
  }
  const otherTabs = 'BroadcastChannel' in globalThis ? new BroadcastChannel(DATABASE_NAME) : null;
  if (otherTabs)
    otherTabs.onmessage = (event) => {
      if (event.data === 'out') {
        clearMemory();
        state.onsignin('signin');
      }
    };
  // Signing out: removes the scripts from this device.
  async function wipe() {
    clearMemory();
    otherTabs?.postMessage('out');
    if (database)
      await Promise.race([
        new Promise((resolve) => {
          const transaction = database.transaction('kv', 'readwrite');
          transaction.objectStore('kv').clear();
          transaction.objectStore('kv').put(deviceId, 'dev');
          transaction.oncomplete = transaction.onerror = transaction.onabort = resolve;
        }),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]).catch(() => {});
    try {
      for (const key of Object.keys(localStorage))
        if (key.startsWith(DRAFT_PREFIX)) localStorage.removeItem(key);
    } catch {}
  }
  // The password itself never leaves the device.
  async function derive(password, salt) {
    const passwordKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password.normalize('NFKC')),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: 600000,
        salt: Uint8Array.from(salt.match(/../g), (pair) => parseInt(pair, 16)),
      },
      passwordKey,
      256,
    );
    return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return Object.assign(state, {
    load,
    sync,
    api,
    signIn,
    wipe,
    derive,
    salt: () =>
      [...crypto.getRandomValues(new Uint8Array(16))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(''),
    waiting: (key) => (key ? outbox.has(key) : outbox.size),
    collection: (kind) => ({
      onSnapshot(listener) {
        subscribers[kind].push(listener);
        notifySubscribers(kind);
      },
      doc: (id) => ({
        set: (data, restore) => change(kind, id, 'set', data, restore),
        update: (data) => change(kind, id, 'update', data),
        delete: () => change(kind, id, 'delete'),
      }),
    }),
  });
})();
