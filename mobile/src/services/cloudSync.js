// A single persisted envelope is the write-ahead source of truth for snapshots
// and pending operations. AsyncStorage projections can be recovered after a crash.
export function ownsDataKey(key, userId) {
  return typeof key === "string" && ["gf_profile", "gf_weights", "gf_onboarded", "gf_sleep_history", "gofit_mealplan"]
    .some(prefix => key === `${prefix}_${userId}`) ||
    typeof key === "string" && key.startsWith(`gf_log_${userId}_`);
}

export function createCloudSync({ storage, remote, userId, uuid, now = Date.now, transport = null }) {
  if (!userId) throw new Error("Authenticated account required for sync.");
  const journalKey = `gf_cloud_journal_${userId}`;
  const validRevision = value => Number.isSafeInteger(value) && value >= 1 || typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  let chain = Promise.resolve(), flushing = null, disposed = false;
  const serial = fn => {
    const next = chain.then(fn);
    chain = next.catch(() => {});
    return next;
  };
  async function read() {
    const raw = await storage.getItem(journalKey);
    if (!raw) return { version: 1, documents: {}, pending: [], lastSynced: null };
    const state = JSON.parse(raw);
    if (state.version !== 1 || !state.documents || !Array.isArray(state.pending)) throw new Error("Cloud journal requires recovery; pending data was not discarded.");
    return state;
  }
  const write = state => storage.setItem(journalKey, JSON.stringify(state));
  async function project(documents) {
    for (const [key, doc] of Object.entries(documents)) {
      if (!ownsDataKey(key, userId)) throw new Error("Cross-account snapshot rejected.");
      if (doc.value === null) await storage.removeItem(key);
      else await storage.setItem(key, doc.value);
    }
  }
  async function initialize() {
    return serial(async () => {
      const existing = await storage.getItem(journalKey);
      const state = await read();
      if (!existing) {
        const keys = (await storage.getAllKeys()).filter(key => ownsDataKey(key, userId));
        for (const key of keys) {
          const cached = await storage.getItem(key);
          const value = transport?.prepareValue && cached !== null ? transport.prepareValue(key,cached,uuid) : cached;
          if (value === null) continue;
          state.documents[key] = { value, revision: null };
          state.pending.push({ id: uuid(), key, value, revision: null, attempts: 0, retryAt: 0 });
        }
        await write(state);
      }
      if (transport && state.transport !== transport.name) {
        state.migrationArchive = [...(state.migrationArchive || []), ...state.pending];
        const keys = [...new Set(state.pending.map(op => op.key))];
        state.pending = keys.map(key => {
          if (!ownsDataKey(key,userId)) throw new Error("Invalid account in migration queue.");
          const value = transport.prepareValue(key,state.documents[key].value,uuid);
          state.documents[key] = {value,revision:null};
          return {id:uuid(),key,value,baseValue:null,revision:null,attempts:0,retryAt:0};
        });
        state.transport = transport.name;
        await write(state);
      }
      await project(state.documents);
    });
  }
  async function commit(entries) {
    return serial(async () => {
      if (disposed) throw new Error("Account session changed.");
      const state = await read();
      const prepared = entries.map(([key,value]) => [key, transport?.prepareValue ? transport.prepareValue(key,value,uuid) : value]);
      for (const [key, value] of prepared) {
        if (!ownsDataKey(key, userId) || !(value === null || typeof value === "string")) throw new Error("Invalid account snapshot.");
        const revision = state.documents[key]?.revision ?? null;
        const baseValue = state.documents[key]?.value ?? null;
        state.documents[key] = { ...state.documents[key], value, revision };
        state.pending.push({ id: uuid(), key, value, baseValue, revision, attempts: 0, retryAt: 0 });
      }
      // Persist operations and local values together BEFORE writing cache projections.
      await write(state);
      await project(Object.fromEntries(prepared.map(([key]) => [key, state.documents[key]])));
      return { status: "pending" };
    });
  }
  async function authenticate() {
    if (disposed) throw new Error("Account session changed.");
    const { data, error } = await remote.auth.getUser();
    if (error || data?.user?.id !== userId) throw new Error("Sync account does not match signed-in user.");
  }
  async function pull() {
    await authenticate();
    let cursor = "", count = 0;
    while (!disposed) {
      const { data, error } = await (transport ? transport.pull(cursor) : remote.rpc("wegofit_sync_pull", { p_after: cursor }));
      if (disposed) throw new Error("Account session changed.");
      if (error) throw new Error(error.message);
      if (!Array.isArray(data)) throw new Error("Invalid cloud snapshot response.");
      if (!data.length) break;
      await serial(async () => {
        const state = await read(), changes = {};
        for (const row of data) {
          if (!ownsDataKey(row.doc_key, userId) || !validRevision(row.revision) || !(row.value === null || typeof row.value === "string")) throw new Error("Invalid cloud document.");
          // Never replace pending local edits or tombstones with an older cloud value.
          if (state.pending.some(op => op.key === row.doc_key)) continue;
          state.documents[row.doc_key] = { value: row.value, remoteValue: row.value, revision: row.revision };
          changes[row.doc_key] = state.documents[row.doc_key];
        }
        await write(state); await project(changes);
      });
      const next = data[data.length - 1].doc_key;
      if (typeof next !== "string" || next <= cursor || ++count > 1000) throw new Error("Invalid sync pagination.");
      cursor = next;
      if (data.length < 100) break;
    }
  }
  async function performFlush(force) {
    await authenticate();
    const blocked = new Set();
    // Bounded work per cycle; subsequent cycles continue large offline backlogs.
    for (let i = 0; i < 100 && !disposed; i++) {
      const state = await serial(read);
      const op = state.pending.find(item => !blocked.has(item.key));
      if (!op) break;
      if (op.conflict || !force && op.retryAt > now()) { blocked.add(op.key); continue; }
      let result;
      try {
        await authenticate();
        const { data, error } = await (transport ? transport.apply(op) : remote.rpc("wegofit_sync_apply", { p_op_id: op.id, p_doc_key: op.key, p_value: op.value, p_expected_revision: op.revision }));
        if (error) throw new Error(error.message);
        if (data?.op_id !== op.id || !["applied", "conflict"].includes(data.status) || !validRevision(data.revision)) throw new Error("Sync acknowledgment not verified.");
        result = data;
      } catch (error) { result = { status: "failed", error: error.message }; }
      if (disposed) break;
      await serial(async () => {
        const latest = await read(), pending = latest.pending.find(item => item.id === op.id);
        if (!pending) return;
        if (result.status === "applied") {
          latest.pending = latest.pending.filter(item => item.id !== op.id);
          latest.documents[op.key].revision = result.revision;
          latest.documents[op.key].remoteValue = op.value;
          const next = latest.pending.find(item => item.key === op.key);
          if (next) { next.revision = result.revision; next.baseValue = op.value; }
        } else {
          pending.attempts += 1;
          pending.error = result.error || "Another device changed this record. Both versions are retained.";
          pending.conflict = result.status === "conflict";
          pending.serverRevision = result.revision;
          pending.retryAt = now() + Math.min(300000, 1000 * 2 ** Math.min(pending.attempts, 8));
          blocked.add(op.key);
        }
        await write(latest);
      });
    }
    await pull();
    return serial(async () => {
      const state = await read();
      if (!state.pending.length) { state.lastSynced = new Date(now()).toISOString(); await write(state); }
      return { status: state.pending.length ? "pending" : "synced", pending: state.pending.length, conflicts: state.pending.filter(op => op.conflict).length, lastSynced: state.lastSynced };
    });
  }
  function flush(force = false) {
    if (!flushing) flushing = performFlush(force).finally(() => { flushing = null; });
    return flushing;
  }
  async function resolveConflict(key, choice) {
    if (!["local", "cloud"].includes(choice) || !ownsDataKey(key,userId)) throw new Error("Invalid conflict choice.");
    await authenticate();
    const before = await serial(read);
    const pendingIds = before.pending.filter(op => op.key === key).map(op => op.id).join(",");
    if (!before.pending.some(op => op.key === key && op.conflict)) throw new Error("No conflict to resolve.");
    const { data, error } = await (transport ? transport.read(key) : remote.rpc("wegofit_sync_read", { p_doc_key: key }));
    if (error) throw new Error(error.message);
    if (disposed || data?.doc_key !== key || !validRevision(data.revision) || !(data.value === null || typeof data.value === "string")) throw new Error("Conflict version could not be verified.");
    return serial(async () => {
      const state = await read();
      if (pendingIds !== state.pending.filter(op => op.key === key).map(op => op.id).join(",")) throw new Error("This record changed while resolving. Please review it again.");
      state.conflictArchive = [...(state.conflictArchive || []), { key, local: state.documents[key].value, cloud: data.value, resolvedAt: new Date(now()).toISOString(), choice }];
      state.pending = state.pending.filter(op => op.key !== key);
      state.documents[key].revision = data.revision;
      state.documents[key].remoteValue = data.value;
      if (choice === "cloud") state.documents[key].value = data.value;
      else state.pending.push({ id: uuid(), key, value: state.documents[key].value, baseValue: data.value, revision: data.revision, attempts: 0, retryAt: 0 });
      await write(state); await project({ [key]: state.documents[key] });
    });
  }
  return { initialize, commit, flush, resolveConflict, inspect: () => serial(read), dispose: () => { disposed = true; } };
}
