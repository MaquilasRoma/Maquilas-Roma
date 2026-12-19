export interface SyncPayload {
  version: number;
  updatedAt: string;
  unchanged?: boolean;
  store?: Record<string, unknown>;
  updatedKeys?: string[];
  originClientId?: string | null;
}

export interface SyncOp {
  type: 'set' | 'batch_set' | 'seed_if_missing' | 'upsert_item' | 'upsertItem' | 'delete_item' | 'deleteItem' | 'reset_keys';
  key?: string;
  value?: unknown;
  updates?: Record<string, unknown>;
  item?: Record<string, unknown>;
  prepend?: boolean;
  id?: unknown;
  keys?: string[];
  emptyAsObject?: Record<string, unknown>;
}

const CLIENT_ID = 'cli-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);

export const SYNCED_KEYS = [
  'logistix_users_v2',
  'logistix_vehicles',
  'logistix_drivers',
  'logistix_stops',
  'logistix_checkins',
  'logistix_alerts',
  'logistix_config',
  'logistix_trip_records',
  'logistix_fuel_logs',
  'logistix_company_config',
  'logistix_mechanic_services',
  'logistix_vehicle_rotations',
  'logistix_warehouse_checklists',
  'logistix_warehouse_locations',
  'logistix_driver_today_trips',
  'logistix_driver_trip_num',
  'logistix_live_locations',
  'logistix_telemetry',
  'logistix_simulation_active',
  'logistix_completed_stops',
  'logistix_map_incidents',
  'logistix_destination_catalog',
  'logistix_driver_shifts',
] as const;

import { hasSubstantialLocalData, isServerStoreEmptyOrUnseeded } from './fleetRules';

let currentVersion = 0;
let hasLoadedInitial = false;
let initialLoadPromise: Promise<SyncPayload | null> | null = null;
let inFlightMutations = 0;
let pendingPollRefresh = false;
let eventSource: EventSource | null = null;
let pollTimer: number | null = null;
let latestStore: Record<string, unknown> = {};
const serializedSnapshot: Record<string, string> = {};

function readLocalSyncedStore(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (typeof localStorage === 'undefined') return out;
  for (const key of SYNCED_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        out[key] = JSON.parse(raw);
      }
    } catch {}
  }
  return out;
}

function writeLocalMirror(key: string, serialized: string) {
  try {
    localStorage.setItem(key, serialized);
  } catch {
    // Ignore quota errors; latestStore in memory + server persistence remain authoritative
  }
}

function applyOptimisticLocalOp(op: SyncOp) {
  if (op.type === 'set' && typeof op.key === 'string') {
    if (op.key === 'logistix_users_v2' && (!Array.isArray(op.value) || op.value.length === 0)) return;
    latestStore[op.key] = op.value;
    const ser = JSON.stringify(op.value);
    serializedSnapshot[op.key] = ser;
    writeLocalMirror(op.key, ser);
  } else if (op.type === 'batch_set' && op.updates) {
    for (const [k, v] of Object.entries(op.updates)) {
      if (k === 'logistix_users_v2' && (!Array.isArray(v) || v.length === 0)) continue;
      latestStore[k] = v;
      const ser = JSON.stringify(v);
      serializedSnapshot[k] = ser;
      writeLocalMirror(k, ser);
    }
  } else if ((op.type === 'upsert_item' || op.type === 'upsertItem') && typeof op.key === 'string' && op.item) {
    const existing = Array.isArray(latestStore[op.key]) ? [...(latestStore[op.key] as Record<string, unknown>[])] : [];
    const idx = op.item.id !== undefined ? existing.findIndex((x) => x && typeof x === 'object' && x.id === op.item!.id) : -1;
    if (idx >= 0) {
      existing[idx] = { ...existing[idx], ...op.item };
    } else if (op.prepend !== false) {
      existing.unshift(op.item);
    } else {
      existing.push(op.item);
    }
    latestStore[op.key] = existing;
    const ser = JSON.stringify(existing);
    serializedSnapshot[op.key] = ser;
    writeLocalMirror(op.key, ser);
  } else if ((op.type === 'delete_item' || op.type === 'deleteItem') && typeof op.key === 'string' && op.id !== undefined) {
    const existing = Array.isArray(latestStore[op.key]) ? (latestStore[op.key] as Record<string, unknown>[]) : [];
    const next = existing.filter((x) => !x || typeof x !== 'object' || x.id !== op.id);
    latestStore[op.key] = next;
    const ser = JSON.stringify(next);
    serializedSnapshot[op.key] = ser;
    writeLocalMirror(op.key, ser);
  } else if (op.type === 'reset_keys' && Array.isArray(op.keys)) {
    for (const k of op.keys) {
      if (k !== 'logistix_users_v2' && k !== 'logistix_drivers') {
        const val = op.emptyAsObject && k in op.emptyAsObject ? op.emptyAsObject[k] : [];
        latestStore[k] = val;
        const ser = JSON.stringify(val);
        serializedSnapshot[k] = ser;
        writeLocalMirror(k, ser);
      }
    }
  }
}

function applyServerStoreToLocal(store: Record<string, unknown>, updatedKeys?: string[], forceNotify = false) {
  const changedKeys: string[] = [];
  for (const key of SYNCED_KEYS) {
    if (store[key] !== undefined) {
      if (key === 'logistix_users_v2' && Array.isArray(store[key]) && (store[key] as unknown[]).length === 0) {
        continue;
      }
      const serialized = JSON.stringify(store[key]);
      const prevMem = serializedSnapshot[key];
      let prevLocal: string | null = null;
      try {
        prevLocal = localStorage.getItem(key);
      } catch {}

      latestStore[key] = store[key];
      serializedSnapshot[key] = serialized;

      if (prevLocal !== serialized) {
        writeLocalMirror(key, serialized);
      }

      if (prevMem !== serialized || prevLocal !== serialized) {
        changedKeys.push(key);
      }
    }
  }
  const effectiveKeys = changedKeys.length > 0 ? changedKeys : (updatedKeys || []);
  if (effectiveKeys.length > 0 || forceNotify) {
    window.dispatchEvent(
      new CustomEvent('logistix-server-sync', {
        detail: {
          store: latestStore,
          updatedKeys: effectiveKeys.length > 0 ? effectiveKeys : [...SYNCED_KEYS],
          version: currentVersion,
        },
      })
    );
  }
}

async function fetchInitialState(force = false): Promise<SyncPayload | null> {
  if (inFlightMutations > 0 && !force) {
    pendingPollRefresh = true;
    return null;
  }
  try {
    const query = !force && hasLoadedInitial && currentVersion > 0 ? `?sinceVersion=${currentVersion}` : '';
    const res = await fetch(`/api/sync/state${query}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as SyncPayload;
    if (data && data.unchanged) {
      hasLoadedInitial = true;
      return data;
    }
    if (data && data.store) {
      const serverVer = data.version || 0;
      const isFirstHydrate = !hasLoadedInitial;
      if (isFirstHydrate) {
        const localStore = readLocalSyncedStore();
        const serverEmpty = isServerStoreEmptyOrUnseeded(serverVer, data.store);
        const serverLooksUneditedSeed = serverVer <= 1 && !hasSubstantialLocalData(data.store);
        if ((serverEmpty || serverLooksUneditedSeed) && hasSubstantialLocalData(localStore)) {
          // Recover user's saved localStorage edits up to the freshly-started server
          hasLoadedInitial = true;
          currentVersion = Math.max(currentVersion, serverVer);
          const recoverPayload: Record<string, unknown> = {};
          for (const key of SYNCED_KEYS) {
            if (localStore[key] !== undefined) {
              recoverPayload[key] = localStore[key];
            }
          }
          if (Object.keys(recoverPayload).length > 0) {
            latestStore = { ...data.store, ...recoverPayload };
            await mutateServer({ type: 'batch_set', updates: recoverPayload });
            return data;
          }
        }
      }
      if (!hasLoadedInitial || serverVer > currentVersion || force) {
        currentVersion = Math.max(currentVersion, serverVer);
        hasLoadedInitial = true;
        applyServerStoreToLocal(data.store, undefined, isFirstHydrate);
      }
      return data;
    }
    return null;
  } catch (err) {
    console.warn('Server state fetch skipped:', err);
    return null;
  }
}

function connectSse() {
  if (typeof EventSource === 'undefined') return;
  try {
    if (eventSource) {
      eventSource.close();
    }
    eventSource = new EventSource('/api/sync/events');
    eventSource.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg && msg.store) {
          const msgVer = msg.version || 0;
          if (!hasLoadedInitial) {
            // Let fetchInitialState handle first-load recovery comparison cleanly
            return;
          }
          if (msgVer > currentVersion) {
            currentVersion = Math.max(currentVersion, msgVer);
            if (msg.originClientId !== CLIENT_ID) {
              applyServerStoreToLocal(msg.store, msg.updatedKeys, false);
            }
          }
        }
      } catch {}
    };
    eventSource.onerror = () => {
      // EventSource automatically reconnects; polling covers interim gaps.
    };
  } catch {}
}

async function mutateServer(payload: Record<string, unknown>) {
  inFlightMutations += 1;
  try {
    const res = await fetch('/api/sync/mutate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, clientId: CLIENT_ID }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as SyncPayload;
    if (data && data.store) {
      currentVersion = Math.max(currentVersion, data.version || 0);
      hasLoadedInitial = true;
      applyServerStoreToLocal(data.store, data.updatedKeys);
    }
    return data;
  } catch (err) {
    console.warn('Server sync mutation failed:', err);
    return null;
  } finally {
    inFlightMutations = Math.max(0, inFlightMutations - 1);
    if (inFlightMutations === 0 && pendingPollRefresh) {
      pendingPollRefresh = false;
      void fetchInitialState();
    }
  }
}

async function uploadMedia(dataUrl: string, prefix = 'img'): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (dataUrl.startsWith('/api/media/') || dataUrl.startsWith('http://') || dataUrl.startsWith('https://')) {
    return dataUrl;
  }
  try {
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, prefix }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.ok && typeof data.url === 'string') {
      return data.url;
    }
    return null;
  } catch (err) {
    console.warn('Media upload failed, keeping fallback payload:', err);
    return null;
  }
}

export const logistixSync = {
  clientId: CLIENT_ID,
  getVersion: () => currentVersion,
  getStore: () => latestStore,
  uploadMedia,
  set(key: string, value: unknown) {
    applyOptimisticLocalOp({ type: 'set', key, value });
    return mutateServer({ type: 'set', key, value });
  },
  batchSet(updates: Record<string, unknown>) {
    applyOptimisticLocalOp({ type: 'batch_set', updates });
    return mutateServer({ type: 'batch_set', updates });
  },
  async seedIfMissing(updates: Record<string, unknown>) {
    if (initialLoadPromise) {
      await initialLoadPromise.catch(() => null);
    }
    const localStore = readLocalSyncedStore();
    const merged: Record<string, unknown> = { ...updates };
    for (const [k, v] of Object.entries(localStore)) {
      if (v !== undefined) {
        merged[k] = v;
      }
    }
    return mutateServer({ type: 'seed_if_missing', updates: merged });
  },
  upsertItem(key: string, item: Record<string, unknown>, prepend = true) {
    applyOptimisticLocalOp({ type: 'upsert_item', key, item, prepend });
    return mutateServer({ type: 'upsert_item', key, item, prepend });
  },
  deleteItem(key: string, id: unknown) {
    applyOptimisticLocalOp({ type: 'delete_item', key, id });
    return mutateServer({ type: 'delete_item', key, id });
  },
  resetKeys(keys: string[], emptyAsObject?: Record<string, unknown>) {
    applyOptimisticLocalOp({ type: 'reset_keys', keys, emptyAsObject });
    return mutateServer({ type: 'reset_keys', keys, emptyAsObject });
  },
  multi(ops: SyncOp[]) {
    for (const op of ops) {
      applyOptimisticLocalOp(op);
    }
    return mutateServer({ type: 'multi', ops });
  },
  refresh: () => fetchInitialState(true),
};

declare global {
  interface Window {
    __logistixSync?: typeof logistixSync;
  }
}

if (typeof window !== 'undefined') {
  window.__logistixSync = logistixSync;
  initialLoadPromise = fetchInitialState();
  connectSse();
  pollTimer = window.setInterval(() => {
    void fetchInitialState();
  }, 2500);
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void fetchInitialState();
    }
  });
  window.addEventListener('focus', () => {
    void fetchInitialState();
  });
}
