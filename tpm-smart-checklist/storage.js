import { EQUIPMENT_DB, TASK_KEYWORD_TEMPLATES } from './equipment-db.js';

const LOCAL_STORAGE_KEY = 'tpm_smart_checklist_v1_state';
const STORAGE_KEY = 'tpmConfig';

export const DEFAULT_FIRESTORE_PROJECT_ID = 'urea1b-project-database';
export const RUNNING_STATUS_CHECKER_URL = 'https://crocolatozz.github.io/running-status/';
export const OPERATOR_PRESETS = EQUIPMENT_DB;
export const KEYWORD_TEMPLATES = TASK_KEYWORD_TEMPLATES;
export const VALID_OPERATOR_IDS = ['op1', 'op2', 'op3'];

export const LOCKED_CONFIG = Object.freeze({
  projectId: 'urea1b-project-database',
  autoPullOnOpen: true,
  targetUrlPattern: '*',
  clickDelayMs: 150,
  autoDetectShift: true,
  autoShowAllRows: true
});

const VALID_FILTERS = new Set([
  'morning_shift',
  'afternoon_shift',
  'night_shift'
]);

const VALID_STATES = new Set(['RUNNING', 'STANDBY', 'IGNORE']);
const VALID_SYNC_STATUSES = new Set(['offline', 'synced', 'error']);
export const MAX_EQUIPMENT_TAG_LENGTH = 25;

let activePullPromise = null;
let equipmentMutationEpoch = 0;
let keywordMutationEpoch = 0;
const pendingTagWrites = new Map();
const tagPatchQueues = new Map();
let keywordPatchQueue = Promise.resolve();

export function validateEquipmentUpdate(tagId, nextStatus) {
  const cleanTag = String(tagId || '').trim();
  const cleanStatus = String(nextStatus || '').trim().toUpperCase();
  if (!cleanTag) {
    throw new Error('Tag equipment tidak boleh kosong.');
  }
  if (cleanTag.length > MAX_EQUIPMENT_TAG_LENGTH) {
    throw new Error('Panjang tagId melebihi batas maksimal ' + MAX_EQUIPMENT_TAG_LENGTH + ' karakter.');
  }
  if (cleanTag.includes('/')) {
    throw new Error('Tag equipment mengandung karakter tidak valid.');
  }
  if (!VALID_STATES.has(cleanStatus)) {
    throw new Error('Status equipment tidak valid (harus RUNNING, STANDBY, atau IGNORE).');
  }
  return { tagId: cleanTag, status: cleanStatus };
}

export function normalizeKeywordArray(raw, fallbackList) {
  if (raw === undefined || raw === null) {
    return Array.isArray(fallbackList) ? fallbackList.slice() : [];
  }
  const source = Array.isArray(raw)
    ? raw
    : String(raw)
        .split(',')
        .map((item) => item.trim());

  const seen = new Set();
  const out = [];
  for (const item of source) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function buildDefaultEquipmentMap(opId) {
  const preset = EQUIPMENT_DB[opId] || EQUIPMENT_DB.op1;
  const map = {};
  for (const item of preset.equipments) {
    map[item.tag] = VALID_STATES.has(item.defaultStatus) ? item.defaultStatus : 'RUNNING';
  }
  return map;
}

function buildAllDefaultOperators() {
  return {
    op1: buildDefaultEquipmentMap('op1'),
    op2: buildDefaultEquipmentMap('op2'),
    op3: buildDefaultEquipmentMap('op3')
  };
}

export function createDefaultSettings() {
  return {
    activeOperator: 'op1',
    theme: 'light',
    devMode: false,
    lastFilter: detectActiveShiftByHour(),
    autoDetectShift: LOCKED_CONFIG.autoDetectShift,
    autoShowAllRows: LOCKED_CONFIG.autoShowAllRows,
    skipRunningKeywords: ['Putar poros'],
    skipStandbyKeywords: ['Kelainan suara'],
    targetUrlPattern: LOCKED_CONFIG.targetUrlPattern,
    clickDelayMs: LOCKED_CONFIG.clickDelayMs,
    projectId: LOCKED_CONFIG.projectId,
    firestoreProjectId: LOCKED_CONFIG.projectId,
    autoPullOnOpen: LOCKED_CONFIG.autoPullOnOpen,
    lastSyncAt: '',
    lastPullAt: '',
    syncStatus: 'offline',
    syncMessage: '',
    operators: buildAllDefaultOperators()
  };
}

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && Boolean(chrome && chrome.storage && chrome.storage.local);
}

function hasLegacyKeys(raw) {
  if (!raw || typeof raw !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(raw, 'executionHistory') ||
    Object.prototype.hasOwnProperty.call(raw, 'includeEveryShift') ||
    Object.prototype.hasOwnProperty.call(raw, 'debugMode') ||
    Object.prototype.hasOwnProperty.call(raw, 'dbAutoPull') ||
    Object.prototype.hasOwnProperty.call(raw, 'dbLastSyncAt') ||
    Object.prototype.hasOwnProperty.call(raw, 'dbSyncStatus')
  );
}

function normalizeOperatorMap(sourceMap, fallbackOpId) {
  const merged = {};
  if (sourceMap && typeof sourceMap === 'object') {
    for (const [tag, st] of Object.entries(sourceMap)) {
      const cleanTag = String(tag || '').trim();
      if (!cleanTag) continue;
      merged[cleanTag] = VALID_STATES.has(st) ? st : 'RUNNING';
    }
  }
  if (Object.keys(merged).length === 0) {
    return buildDefaultEquipmentMap(fallbackOpId);
  }
  return merged;
}

export function normalizeState(raw) {
  const defaults = createDefaultSettings();
  const src = raw && typeof raw === 'object' ? raw : {};

  const activeOperator = VALID_OPERATOR_IDS.includes(src.activeOperator)
    ? src.activeOperator
    : defaults.activeOperator;

  const rawOps = src.operators && typeof src.operators === 'object' ? src.operators : null;
  const operators = {
    op1: normalizeOperatorMap(
      rawOps && rawOps.op1 ? rawOps.op1 : src.equipmentMap,
      'op1'
    ),
    op2: normalizeOperatorMap(rawOps && rawOps.op2, 'op2'),
    op3: normalizeOperatorMap(rawOps && rawOps.op3, 'op3')
  };

  const resolvedDevMode =
    typeof src.devMode === 'boolean'
      ? src.devMode
      : typeof src.debugMode === 'boolean'
        ? src.debugMode
        : false;

  const resolvedLastSyncAt =
    typeof src.lastSyncAt === 'string'
      ? src.lastSyncAt.trim()
      : typeof src.dbLastSyncAt === 'string'
        ? src.dbLastSyncAt.trim()
        : '';

  const rawSyncStatus = src.syncStatus || src.dbSyncStatus;
  const resolvedSyncStatus = VALID_SYNC_STATUSES.has(rawSyncStatus) ? rawSyncStatus : 'offline';

  return {
    activeOperator: activeOperator,
    theme: src.theme === 'dark' ? 'dark' : 'light',
    devMode: resolvedDevMode,
    lastFilter: VALID_FILTERS.has(src.lastFilter) ? src.lastFilter : defaults.lastFilter,
    autoDetectShift: LOCKED_CONFIG.autoDetectShift,
    autoShowAllRows: LOCKED_CONFIG.autoShowAllRows,
    skipRunningKeywords: normalizeKeywordArray(src.skipRunningKeywords, defaults.skipRunningKeywords),
    skipStandbyKeywords: normalizeKeywordArray(src.skipStandbyKeywords, defaults.skipStandbyKeywords),
    targetUrlPattern: LOCKED_CONFIG.targetUrlPattern,
    clickDelayMs: LOCKED_CONFIG.clickDelayMs,
    projectId: LOCKED_CONFIG.projectId,
    firestoreProjectId: LOCKED_CONFIG.projectId,
    autoPullOnOpen: LOCKED_CONFIG.autoPullOnOpen,
    lastSyncAt: resolvedLastSyncAt,
    lastPullAt: typeof src.lastPullAt === 'string' ? src.lastPullAt.trim() : '',
    syncStatus: resolvedSyncStatus,
    syncMessage: typeof src.syncMessage === 'string' ? src.syncMessage.trim() : '',
    operators: operators
  };
}

function readLocalFallback() {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    const parsed = JSON.parse(raw);
    const normalized = normalizeState(parsed);
    if (hasLegacyKeys(parsed)) {
      writeLocalFallback(normalized);
    }
    return normalized;
  } catch (err) {
    return createDefaultSettings();
  }
}

function writeLocalFallback(nextState) {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextState));
  } catch (err) {
    // ignore quota/sandbox errors
  }
}

export function getSettings() {
  return new Promise((resolve) => {
    if (hasChromeStorage()) {
      try {
        chrome.storage.local.get(STORAGE_KEY, function (res) {
          const existing = res && res[STORAGE_KEY];
          if (!existing) {
            const seeded = createDefaultSettings();
            chrome.storage.local.set({ [STORAGE_KEY]: seeded }, function () {
              resolve(seeded);
            });
            return;
          }
          const normalized = normalizeState(existing);
          if (hasLegacyKeys(existing)) {
            chrome.storage.local.set({ [STORAGE_KEY]: normalized }, function () {
              resolve(normalized);
            });
            return;
          }
          resolve(normalized);
        });
        return;
      } catch (err) {
        // fallback below
      }
    }

    const fallback = readLocalFallback();
    writeLocalFallback(fallback);
    resolve(fallback);
  });
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const nextOps = partial && partial.operators
    ? {
        op1: partial.operators.op1 || current.operators.op1,
        op2: partial.operators.op2 || current.operators.op2,
        op3: partial.operators.op3 || current.operators.op3
      }
    : current.operators;

  const merged = normalizeState({
    ...current,
    ...(partial || {}),
    operators: nextOps
  });

  return new Promise((resolve) => {
    if (hasChromeStorage()) {
      try {
        chrome.storage.local.set({ [STORAGE_KEY]: merged }, function () {
          resolve(merged);
        });
        return;
      } catch (err) {
        // fallback below
      }
    }
    writeLocalFallback(merged);
    resolve(merged);
  });
}

export async function saveOperatorMap(opId, nextMap) {
  const validId = VALID_OPERATOR_IDS.includes(opId) ? opId : 'op1';
  const current = await getSettings();
  return saveSettings({
    operators: {
      ...current.operators,
      [validId]: nextMap
    }
  });
}

function extractFirestoreStringArray(field) {
  const rawValues = field && field.arrayValue && Array.isArray(field.arrayValue.values)
    ? field.arrayValue.values
    : [];
  return rawValues
    .map((v) => (v && typeof v.stringValue === 'string' ? v.stringValue.trim() : ''))
    .filter(Boolean);
}

async function fetchAllEquipmentDocs(projectId, signal) {
  const docs = [];
  let pageToken = '';
  const baseUrl =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(projectId) +
    '/databases/(default)/documents/equipments?pageSize=200';

  do {
    const url = pageToken ? baseUrl + '&pageToken=' + encodeURIComponent(pageToken) : baseUrl;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: signal
    });
    if (!res.ok) {
      throw new Error('Gagal memuat data equipment (kode ' + res.status + ')');
    }
    const json = await res.json();
    if (Array.isArray(json && json.documents)) {
      docs.push(...json.documents);
    }
    pageToken = (json && json.nextPageToken) || '';
  } while (pageToken);

  return docs;
}

async function fetchTpmConfigDoc(projectId, signal) {
  const url =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(projectId) +
    '/databases/(default)/documents/config/tpm_settings';

  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    signal: signal
  });

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error('Gagal memuat pengaturan kata kunci (kode ' + res.status + ')');
  }
  return res.json();
}

export async function pullFromFirestore(options) {
  if (activePullPromise) {
    return activePullPromise;
  }

  const opts = options || {};
  const pullPromise = (async function () {
    const current = await getSettings();
    const projectId = LOCKED_CONFIG.projectId;
    const startEquipEpoch = equipmentMutationEpoch;
    const startKeywordEpoch = keywordMutationEpoch;

    let equipDocs;
    let configDoc;
    try {
      [equipDocs, configDoc] = await Promise.all([
        fetchAllEquipmentDocs(projectId, opts.signal),
        fetchTpmConfigDoc(projectId, opts.signal)
      ]);
    } catch (err) {
      if (!opts.silent) {
        await saveSettings({
          syncStatus: 'error',
          syncMessage: err && err.message ? err.message : 'Gagal terhubung ke server data.'
        });
      }
      throw new Error(
        err && err.name === 'AbortError'
          ? 'Koneksi ke server habis waktu (menggunakan data tersimpan).'
          : (err && err.message) || 'Gagal menarik data dari server.'
      );
    }

    const remoteStatusByTag = new Map();
    for (const doc of equipDocs || []) {
      const fields = (doc && doc.fields) || {};
      const nameTail = doc && typeof doc.name === 'string'
        ? decodeURIComponent(doc.name.split('/').pop() || '')
        : '';
      const tag = String((fields.tag && fields.tag.stringValue) || nameTail).trim();
      const status = String((fields.status && fields.status.stringValue) || '').trim().toUpperCase();
      if (!tag || !VALID_STATES.has(status)) continue;
      remoteStatusByTag.set(tag, status);
    }

    const latest = equipmentMutationEpoch !== startEquipEpoch || keywordMutationEpoch !== startKeywordEpoch
      ? await getSettings()
      : current;

    const nowMs = Date.now();
    for (const [pendingTag, meta] of pendingTagWrites.entries()) {
      if (meta && meta.inFlight) {
        remoteStatusByTag.set(pendingTag, meta.status);
      } else if (meta && meta.expiresAt > nowMs) {
        remoteStatusByTag.set(pendingTag, meta.status);
      } else {
        pendingTagWrites.delete(pendingTag);
      }
    }

    let mergedOperators = latest.operators;
    let equipmentUpdated = false;
    if (remoteStatusByTag.size > 0) {
      equipmentUpdated = true;
      mergedOperators = {
        op1: { ...(latest.operators && latest.operators.op1) },
        op2: { ...(latest.operators && latest.operators.op2) },
        op3: { ...(latest.operators && latest.operators.op3) }
      };
      for (const opId of VALID_OPERATOR_IDS) {
        const opMap = mergedOperators[opId];
        for (const tag of Object.keys(opMap)) {
          if (remoteStatusByTag.has(tag)) {
            opMap[tag] = remoteStatusByTag.get(tag);
          }
        }
      }
    }

    const configFields = configDoc && configDoc.fields ? configDoc.fields : null;
    const nestedSkipFields =
      configFields &&
      configFields.skipKeywords &&
      configFields.skipKeywords.mapValue &&
      configFields.skipKeywords.mapValue.fields
        ? configFields.skipKeywords.mapValue.fields
        : null;

    const preserveLocalKeywords = keywordMutationEpoch !== startKeywordEpoch;
    const nextSkipRunning = preserveLocalKeywords
      ? latest.skipRunningKeywords
      : configFields && configFields.skipRunningKeywords !== undefined
        ? extractFirestoreStringArray(configFields.skipRunningKeywords)
        : nestedSkipFields && nestedSkipFields.running !== undefined
          ? extractFirestoreStringArray(nestedSkipFields.running)
          : latest.skipRunningKeywords;
    const nextSkipStandby = preserveLocalKeywords
      ? latest.skipStandbyKeywords
      : configFields && configFields.skipStandbyKeywords !== undefined
        ? extractFirestoreStringArray(configFields.skipStandbyKeywords)
        : nestedSkipFields && nestedSkipFields.standby !== undefined
          ? extractFirestoreStringArray(nestedSkipFields.standby)
          : latest.skipStandbyKeywords;

    const syncedAt = new Date().toISOString();
    const nextSettings = await saveSettings({
      operators: mergedOperators,
      skipRunningKeywords: nextSkipRunning,
      skipStandbyKeywords: nextSkipStandby,
      lastSyncAt: syncedAt,
      // Only a pull that returned units proves local statuses came from the server.
      lastPullAt: equipmentUpdated ? syncedAt : latest.lastPullAt,
      syncStatus: 'synced',
      syncMessage: equipmentUpdated
        ? 'Data berhasil diperbarui (' + remoteStatusByTag.size + ' unit)'
        : 'Pembaruan selesai (0 unit dari server; data tersimpan dipertahankan)'
    });

    return {
      settings: nextSettings,
      remoteUnitCount: remoteStatusByTag.size,
      equipmentUpdated: equipmentUpdated,
      configFound: Boolean(configDoc)
    };
  })();

  activePullPromise = pullPromise;
  try {
    return await pullPromise;
  } finally {
    if (activePullPromise === pullPromise) {
      activePullPromise = null;
    }
  }
}

export async function pushKeywordsToFirestore(overrideKeywords) {
  keywordMutationEpoch++;
  const runWrite = async function () {
    const current = await getSettings();
    const projectId = LOCKED_CONFIG.projectId;
    const nowIso = new Date().toISOString();

    const skipRun = Array.isArray(overrideKeywords && overrideKeywords.skipRunningKeywords)
      ? overrideKeywords.skipRunningKeywords
      : Array.isArray(current.skipRunningKeywords)
        ? current.skipRunningKeywords
        : [];
    const skipStby = Array.isArray(overrideKeywords && overrideKeywords.skipStandbyKeywords)
      ? overrideKeywords.skipStandbyKeywords
      : Array.isArray(current.skipStandbyKeywords)
        ? current.skipStandbyKeywords
        : [];

    const configUrl =
      'https://firestore.googleapis.com/v1/projects/' +
      encodeURIComponent(projectId) +
      '/databases/(default)/documents/config/tpm_settings' +
      '?updateMask.fieldPaths=skipKeywords&updateMask.fieldPaths=skipRunningKeywords&updateMask.fieldPaths=skipStandbyKeywords&updateMask.fieldPaths=updatedAt';

    const cfgRes = await fetch(configUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          skipKeywords: {
            mapValue: {
              fields: {
                running: {
                  arrayValue: {
                    values: skipRun.map((s) => ({ stringValue: s }))
                  }
                },
                standby: {
                  arrayValue: {
                    values: skipStby.map((s) => ({ stringValue: s }))
                  }
                }
              }
            }
          },
          skipRunningKeywords: {
            arrayValue: {
              values: skipRun.map((s) => ({ stringValue: s }))
            }
          },
          skipStandbyKeywords: {
            arrayValue: {
              values: skipStby.map((s) => ({ stringValue: s }))
            }
          },
          updatedAt: { timestampValue: nowIso }
        }
      })
    });

    if (!cfgRes.ok) {
      await saveSettings({
        syncStatus: 'error',
        syncMessage: 'Gagal menyimpan kata kunci ke server (kode ' + cfgRes.status + ')'
      });
      throw new Error('Gagal menyimpan kata kunci ke server (kode ' + cfgRes.status + ')');
    }

    const nextSettings = await saveSettings({
      lastSyncAt: nowIso,
      syncStatus: 'synced',
      syncMessage: 'Kata kunci pengecualian tersimpan ke server'
    });

    return {
      ok: true,
      settings: nextSettings
    };
  };

  const chained = keywordPatchQueue.then(runWrite, runWrite);
  keywordPatchQueue = chained.catch(function () {});
  return chained;
}

async function patchSingleEquipmentDoc(projectId, tagId, status, nowIso, options) {
  const opts = options || {};
  const url =
    'https://firestore.googleapis.com/v1/projects/' +
    encodeURIComponent(projectId) +
    '/databases/(default)/documents/equipments/' +
    encodeURIComponent(tagId) +
    '?updateMask.fieldPaths=tag&updateMask.fieldPaths=status&updateMask.fieldPaths=updatedAt';

  const fetchOpts = {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        tag: { stringValue: tagId },
        status: { stringValue: status },
        updatedAt: { timestampValue: nowIso }
      }
    })
  };
  if (opts.signal) fetchOpts.signal = opts.signal;
  if (opts.keepalive) fetchOpts.keepalive = true;

  const res = await fetch(url, fetchOpts);
  if (!res.ok) {
    throw new Error('Gagal memperbarui status ' + tagId + ' (kode ' + res.status + ')');
  }
  return res.json().catch(function () {
    return null;
  });
}

function enqueueTagPatch(tagId, nextStatus, options) {
  const prevQueue = tagPatchQueues.get(tagId) || Promise.resolve();
  const projectId = LOCKED_CONFIG.projectId;
  const writeToken = ++equipmentMutationEpoch;

  pendingTagWrites.set(tagId, {
    status: nextStatus,
    inFlight: true,
    token: writeToken,
    expiresAt: Date.now() + 8000
  });

  const task = prevQueue.catch(function () {}).then(async function () {
    const nowIso = new Date().toISOString();
    try {
      await patchSingleEquipmentDoc(projectId, tagId, nextStatus, nowIso, options);
      const currentMeta = pendingTagWrites.get(tagId);
      if (currentMeta && currentMeta.token === writeToken) {
        pendingTagWrites.set(tagId, {
          status: nextStatus,
          inFlight: false,
          token: writeToken,
          expiresAt: Date.now() + 4000
        });
      }
      return { tagId: tagId, status: nextStatus, updatedAt: nowIso };
    } catch (err) {
      const currentMeta = pendingTagWrites.get(tagId);
      if (currentMeta && currentMeta.token === writeToken) {
        pendingTagWrites.delete(tagId);
      }
      throw err;
    }
  });

  tagPatchQueues.set(tagId, task);
  task.finally(function () {
    if (tagPatchQueues.get(tagId) === task) {
      tagPatchQueues.delete(tagId);
    }
  });
  return task;
}

export async function pushEquipmentStatusesToFirestore(updates, options) {
  const entriesRaw = updates instanceof Map
    ? Array.from(updates.entries())
    : Array.isArray(updates)
      ? updates
      : updates && typeof updates === 'object'
        ? Object.entries(updates)
        : [];

  if (entriesRaw.length === 0) {
    const current = await getSettings();
    return { ok: true, updatedCount: 0, settings: current };
  }

  const normalizedMap = new Map();
  for (const [rawTag, rawStatus] of entriesRaw) {
    const validated = validateEquipmentUpdate(rawTag, rawStatus);
    normalizedMap.set(validated.tagId, validated.status);
  }

  const validatedList = Array.from(normalizedMap.entries());
  const batchEpoch = equipmentMutationEpoch + validatedList.length;

  try {
    const results = await Promise.all(
      validatedList.map(([tagId, status]) => enqueueTagPatch(tagId, status, options))
    );

    const current = await getSettings();
    const nextOps = {
      op1: { ...(current.operators && current.operators.op1) },
      op2: { ...(current.operators && current.operators.op2) },
      op3: { ...(current.operators && current.operators.op3) }
    };

    for (const opId of VALID_OPERATOR_IDS) {
      const opMap = nextOps[opId];
      for (const [tagId, status] of validatedList) {
        if (Object.prototype.hasOwnProperty.call(opMap, tagId)) {
          const pendingMeta = pendingTagWrites.get(tagId);
          opMap[tagId] = pendingMeta ? pendingMeta.status : status;
        }
      }
    }

    const syncedAt = (results[0] && results[0].updatedAt) || new Date().toISOString();
    const nextSettings = await saveSettings({
      operators: nextOps,
      lastSyncAt: syncedAt,
      syncStatus: 'synced',
      syncMessage:
        validatedList.length === 1
          ? validatedList[0][0] + ' → ' + validatedList[0][1] + ' tersimpan ke server'
          : validatedList.length + ' unit tersimpan ke server'
    });

    return {
      ok: true,
      updatedCount: validatedList.length,
      superseded: equipmentMutationEpoch > batchEpoch,
      settings: nextSettings
    };
  } catch (err) {
    const message = err && err.message ? err.message : 'Gagal mengirim status unit ke server.';
    await saveSettings({
      syncStatus: 'error',
      syncMessage: message
    });
    throw err instanceof Error ? err : new Error(message);
  }
}

export async function pushEquipmentStatusToFirestore(tagId, nextStatus, options) {
  const validated = validateEquipmentUpdate(tagId, nextStatus);
  return pushEquipmentStatusesToFirestore([[validated.tagId, validated.status]], options);
}

export function onChanged(callback) {
  if (typeof callback !== 'function') return function () {};

  if (hasChromeStorage() && chrome.storage.onChanged) {
    const listener = function (changes, areaName) {
      if (areaName !== 'local' || !changes || !changes[STORAGE_KEY]) return;
      callback(normalizeState(changes[STORAGE_KEY].newValue));
    };
    chrome.storage.onChanged.addListener(listener);
    return function () {
      chrome.storage.onChanged.removeListener(listener);
    };
  }

  const storageListener = function (event) {
    if (event.key !== LOCAL_STORAGE_KEY) return;
    callback(readLocalFallback());
  };
  window.addEventListener('storage', storageListener);
  return function () {
    window.removeEventListener('storage', storageListener);
  };
}

export function countEquipmentStates(equipmentMap) {
  let running = 0;
  let standby = 0;
  let ignore = 0;
  const map = equipmentMap || {};
  for (const val of Object.values(map)) {
    if (val === 'RUNNING') running++;
    else if (val === 'STANDBY') standby++;
    else if (val === 'IGNORE') ignore++;
  }
  return {
    running: running,
    standby: standby,
    ignore: ignore,
    total: running + standby + ignore
  };
}

export function matchesUrlPattern(url, pattern) {
  const cleanPattern = String(pattern || '*').trim();
  if (!cleanPattern || cleanPattern === '*') return true;
  const target = String(url || '');
  if (!target) return false;
  const escaped = cleanPattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  try {
    return new RegExp('^' + escaped + '$', 'i').test(target);
  } catch (err) {
    return target.toLowerCase().includes(cleanPattern.toLowerCase());
  }
}

export function detectActiveShiftByHour(dateObj) {
  const d = dateObj instanceof Date ? dateObj : new Date();
  const hour = d.getHours();
  if (hour >= 7 && hour <= 14) return 'morning_shift';
  if (hour >= 15 && hour <= 22) return 'afternoon_shift';
  return 'night_shift';
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDateTime(iso) {
  const d = new Date(iso || '');
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return d.getDate() + ' ' + MONTH_LABELS[d.getMonth()] + ' ' + d.getFullYear() +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
}

export const TPMStorage = {
  STORAGE_KEY,
  DEFAULT_FIRESTORE_PROJECT_ID,
  RUNNING_STATUS_CHECKER_URL,
  LOCKED_CONFIG,
  MAX_EQUIPMENT_TAG_LENGTH,
  EQUIPMENT_DB,
  OPERATOR_PRESETS,
  KEYWORD_TEMPLATES,
  VALID_OPERATOR_IDS,
  validateEquipmentUpdate,
  normalizeKeywordArray,
  buildDefaultEquipmentMap,
  createDefaultSettings,
  normalizeState,
  getSettings,
  saveSettings,
  saveOperatorMap,
  pullFromFirestore,
  pushKeywordsToFirestore,
  pushEquipmentStatusToFirestore,
  pushEquipmentStatusesToFirestore,
  onChanged,
  countEquipmentStates,
  matchesUrlPattern,
  detectActiveShiftByHour,
  formatDateTime,
  applyTheme
};
