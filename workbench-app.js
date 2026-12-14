(function () {
  'use strict';

  const sims = window.__WORKBENCH_SIMS__;
  if (!sims) {
    throw new Error('workbench-simulators.js harus dimuat sebelum workbench-app.js');
  }

  const {
    INTERNAL_TARGET_URL,
    INTERNAL_TARGET_ALIASES,
    NEWTAB_URL,
    escapeHtml,
    getExtensionId,
    buildNewTabHtml,
    buildTargetWebHtml,
    buildInjectedExtensionHtml
  } = sims;

  const state = {
    folder: 'tpm-smart-checklist',
    manifest: null,
    loadGeneration: 0,
    nextTabId: 1,
    nextWinId: 2,
    tabs: [],
    activeTabId: null,
    logs: [],
    popupOpen: false,
    sidePanelOpen: false,
    sidePanelConfig: { path: '', enabled: true },
    devtoolsOpen: true,
    devtoolsTab: 'console',
    filePickerGuardUntil: 0,
    popupOpenGuardUntil: 0,
    actionState: {
      badgeText: '',
      badgeColor: '#10b981',
      badgeTextColor: '#ffffff',
      title: ''
    },
    sessionStorageMap: {},
    permissionsGranted: new Set(),
    alarms: new Map(),
    alarmListeners: new Set(),
    notifications: new Map(),
    notificationListeners: new Set(),
    storageListeners: new Set(),
    runtimeMessageListeners: new Set(),
    tabMessageListeners: new Set(),
    miniWindows: new Map(),
    workerInfo: { active: false, path: '', status: 'Tidak ada service worker' },
    i18nMessages: null,
    popupObserverTeardown: null,
    popupLoadSeq: 0,
    popupLastQuerySig: '',
    localMemoryFallback: new Map()
  };

  // DOM References
  const elTabsList = document.getElementById('tabs-list');
  const elNewTabBtn = document.getElementById('new-tab-btn');
  const elFolderForm = document.getElementById('folder-form');
  const elFolderInput = document.getElementById('folder-input');
  const elManifestPill = document.getElementById('manifest-pill');

  const elExtIconBtn = document.getElementById('ext-icon-btn');
  const elExtIconSlot = document.getElementById('ext-icon-slot');
  const elExtActionBadge = document.getElementById('ext-action-badge');

  const elNavBackBtn = document.getElementById('nav-back-btn');
  const elNavForwardBtn = document.getElementById('nav-forward-btn');
  const elNavReloadBtn = document.getElementById('nav-reload-btn');
  const elOmniboxForm = document.getElementById('omnibox-form');
  const elOmniboxLock = document.getElementById('omnibox-lock');
  const elOmniboxInput = document.getElementById('omnibox-input');
  const elOmniboxMatchBadge = document.getElementById('omnibox-match-badge');

  const elToggleSidePanelBtn = document.getElementById('toggle-sidepanel-btn');
  const elToggleDevtoolsBtn = document.getElementById('toggle-devtools-btn');
  const elResetStorageBtn = document.getElementById('reset-storage-btn');

  const elViewportStage = document.getElementById('viewport-stage');
  const elSidePanelResizer = document.getElementById('side-panel-resizer');
  const elSidePanelDrawer = document.getElementById('side-panel-drawer');
  const elSidePanelTitleText = document.getElementById('side-panel-title-text');
  const elSidePanelFrame = document.getElementById('side-panel-frame');
  const elSidePanelEmpty = document.getElementById('side-panel-empty');
  const elCloseSidePanelBtn = document.getElementById('close-sidepanel-btn');

  const elPopupPopover = document.getElementById('popup-popover');
  const elPopupTitleMeta = document.getElementById('popup-title-meta');
  const elPopupDims = document.getElementById('popup-dims');
  const elPopupFrame = document.getElementById('popup-frame');
  const elPopupErrorBox = document.getElementById('popup-error-box');
  const elPopupErrorText = document.getElementById('popup-error-text');
  const elDragShield = document.getElementById('drag-shield');
  const elNotificationsStack = document.getElementById('notifications-stack');

  const elDevtoolsResizer = document.getElementById('devtools-resizer');
  const elDevtoolsDrawer = document.getElementById('devtools-drawer');
  const elCloseDevtoolsBtn = document.getElementById('close-devtools-btn');
  const elDtTabConsole = document.getElementById('dt-tab-console');
  const elDtTabStorage = document.getElementById('dt-tab-storage');
  const elDtTabManifest = document.getElementById('dt-tab-manifest');
  const elDtPaneConsole = document.getElementById('dt-pane-console');
  const elDtPaneStorage = document.getElementById('dt-pane-storage');
  const elDtPaneManifest = document.getElementById('dt-pane-manifest');
  const elDevtoolsCount = document.getElementById('devtools-count');
  const elCopyAllLogsBtn = document.getElementById('copy-all-logs-btn');
  const elClearLogsBtn = document.getElementById('clear-logs-btn');
  const elLogEmpty = document.getElementById('log-empty');
  const elLogList = document.getElementById('log-list');

  const elStorageLocalCount = document.getElementById('storage-local-count');
  const elStorageSessionCount = document.getElementById('storage-session-count');
  const elStorageLocalList = document.getElementById('storage-local-list');
  const elStorageSessionList = document.getElementById('storage-session-list');

  const elPreflightBadge = document.getElementById('preflight-badge');
  const elPreflightList = document.getElementById('preflight-list');
  const elWorkerStatusBadge = document.getElementById('worker-status-badge');
  const elWorkerDetails = document.getElementById('worker-details');
  const elManifestJsonView = document.getElementById('manifest-json-view');

  /* ==================== HELPERS ==================== */
  function sanitizeFolder(raw) {
    return String(raw || '')
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '') || 'tpm-smart-checklist';
  }

  function getLocalStoreKey(folder) {
    return 'chrome_ext_sim::' + folder + '::local';
  }

  function readLocalStore(folder) {
    const key = getLocalStoreKey(folder);
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          state.localMemoryFallback.set(key, parsed);
          return cloneVal(parsed);
        }
      }
    } catch (err) {
      // fallback to memory store when localStorage is unavailable
    }
    const mem = state.localMemoryFallback.get(key);
    return mem && typeof mem === 'object' ? cloneVal(mem) : {};
  }

  function writeLocalStore(folder, obj) {
    const key = getLocalStoreKey(folder);
    const safeObj = obj && typeof obj === 'object' ? cloneVal(obj) : {};
    state.localMemoryFallback.set(key, safeObj);
    try {
      window.localStorage.setItem(key, JSON.stringify(safeObj));
    } catch (err) {
      // ignore storage quota/security errors in restricted sandboxes
    }
    try {
      renderStorageInspector();
    } catch (err) {
      // never let inspector rendering break chrome.storage.local.set
    }
  }

  function cloneVal(val) {
    if (val === undefined) return undefined;
    try {
      return JSON.parse(JSON.stringify(val));
    } catch (err) {
      return val;
    }
  }

  function formatTime(date) {
    return [
      String(date.getHours()).padStart(2, '0'),
      String(date.getMinutes()).padStart(2, '0'),
      String(date.getSeconds()).padStart(2, '0')
    ].join(':');
  }

  function safeJsonStringify(val) {
    try {
      return JSON.stringify(val, null, 2);
    } catch (err) {
      return String(val);
    }
  }

  function addLog(level, tag, summary, payload) {
    state.logs.unshift({
      time: formatTime(new Date()),
      level: level,
      tag: tag,
      summary: summary,
      payload: payload
    });
    if (state.logs.length > 180) {
      state.logs.length = 180;
    }
    renderLogs();
  }

  const copyFeedbackTimers = new WeakMap();

  async function copyTextSafe(text) {
    const str = String(text || '');
    if (!str) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (err) {
      // fallback to textarea execCommand below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, str.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (err2) {
      return false;
    }
  }

  function setTempCopyFeedback(btn, tempLabel, restoreLabel, markCopied) {
    if (!btn) return;
    const prevTimer = copyFeedbackTimers.get(btn);
    if (prevTimer) clearTimeout(prevTimer);
    btn.textContent = tempLabel;
    btn.classList.toggle('is-copied', Boolean(markCopied));
    const t = setTimeout(function () {
      btn.textContent = restoreLabel;
      btn.classList.remove('is-copied');
      copyFeedbackTimers.delete(btn);
    }, 1450);
    copyFeedbackTimers.set(btn, t);
  }

  function formatLogsForCopy() {
    return state.logs.map(function (item) {
      const head = '[' + item.time + '] [' + item.tag + '] ' + item.summary;
      if (item.payload !== undefined) {
        return head + '\n' + safeJsonStringify(item.payload);
      }
      return head;
    }).join('\n\n');
  }

  function renderLogs() {
    elDevtoolsCount.textContent = state.logs.length + ' event';
    if (state.logs.length === 0) {
      elLogEmpty.style.display = 'block';
      elLogList.innerHTML = '';
      return;
    }
    elLogEmpty.style.display = 'none';
    elLogList.innerHTML = state.logs.map(function (item, idx) {
      const payloadHtml = item.payload !== undefined
        ? '<div class="log-payload-wrap">' +
            '<div class="log-payload-head">' +
              '<span class="log-payload-label">Payload</span>' +
              '<button type="button" class="log-copy-btn" data-copy-log-idx="' + idx + '" title="Salin payload log">Copy</button>' +
            '</div>' +
            '<pre class="log-payload">' + escapeHtml(safeJsonStringify(item.payload)) + '</pre>' +
          '</div>'
        : '';
      return (
        '<div class="log-entry">' +
          '<span class="log-time">' + escapeHtml(item.time) + '</span>' +
          '<span class="log-tag lvl-' + escapeHtml(item.level) + '">' + escapeHtml(item.tag) + '</span>' +
          '<div class="log-main">' +
            '<div class="log-summary">' + escapeHtml(item.summary) + '</div>' +
            payloadHtml +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderStorageMapRows(containerEl, countEl, mapObj, emptyText) {
    const keys = Object.keys(mapObj || {});
    countEl.textContent = keys.length + ' key';
    if (keys.length === 0) {
      containerEl.innerHTML = '<div class="log-empty" style="padding:12px;">' + escapeHtml(emptyText) + '</div>';
      return;
    }
    containerEl.innerHTML = keys.map(function (k) {
      return (
        '<div class="storage-row">' +
          '<div class="storage-key">' + escapeHtml(k) + '</div>' +
          '<div class="storage-val">' + escapeHtml(safeJsonStringify(mapObj[k])) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderStorageInspector() {
    renderStorageMapRows(elStorageLocalList, elStorageLocalCount, readLocalStore(state.folder), 'Kosong');
    renderStorageMapRows(elStorageSessionList, elStorageSessionCount, state.sessionStorageMap, 'Kosong');
  }

  /* ==================== URL MATCHER & CONTENT_SCRIPTS ==================== */
  function matchChromePattern(pattern, targetUrl) {
    const pat = String(pattern || '').trim();
    const url = String(targetUrl || '').trim();
    if (!pat || !url) return false;
    if (pat === '<all_urls>') {
      return /^(https?|file|ftp):\/\//i.test(url);
    }
    const m = /^(\*|https?|file|ftp):\/\/([^/]*)(\/.*)$/i.exec(pat);
    if (!m) {
      try {
        const esc = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
        return new RegExp('^' + esc + '$', 'i').test(url);
      } catch (err) {
        return false;
      }
    }
    const scheme = m[1].toLowerCase();
    const hostPat = m[2].toLowerCase();
    const pathPat = m[3];
    let parsed;
    try {
      parsed = new URL(url);
    } catch (err) {
      return false;
    }
    const uScheme = parsed.protocol.replace(/:$/, '').toLowerCase();
    if (scheme === '*') {
      if (uScheme !== 'http' && uScheme !== 'https') return false;
    } else if (scheme !== uScheme) {
      return false;
    }

    const uHost = parsed.hostname.toLowerCase();
    if (hostPat !== '*') {
      if (hostPat.startsWith('*.')) {
        const baseHost = hostPat.slice(2);
        if (uHost !== baseHost && !uHost.endsWith('.' + baseHost)) return false;
      } else if (uHost !== hostPat) {
        return false;
      }
    }

    const fullPath = parsed.pathname + parsed.search;
    const pathRegexStr = '^' + pathPat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
    try {
      return new RegExp(pathRegexStr, 'i').test(fullPath);
    } catch (err) {
      return false;
    }
  }

  function urlMatchesAnyContentScript(url) {
    const list = state.manifest && Array.isArray(state.manifest.content_scripts)
      ? state.manifest.content_scripts
      : [];
    for (const cs of list) {
      const matches = Array.isArray(cs.matches) ? cs.matches : [];
      if (matches.some((p) => matchChromePattern(p, url))) {
        return true;
      }
    }
    return false;
  }

  function normalizeInputUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return NEWTAB_URL;
    if (val === 'newtab' || val.toLowerCase() === 'chrome://newtab') return NEWTAB_URL;
    if (/^chrome-extension:\/\//i.test(val)) return val;
    if (/^[a-zA-Z0-9_-]+\.html(\?.*)?$/i.test(val)) {
      return 'chrome-extension://' + getExtensionId(state.folder) + '/' + val;
    }
    if (/^https?:\/\//i.test(val)) return val;
    if (/^(localhost|checklist\.internal\.local)(\/|:|$)/i.test(val)) {
      return 'https://' + val;
    }
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/i.test(val)) {
      return 'https://' + val;
    }
    return 'https://' + val;
  }

  function classifyUrl(url) {
    const clean = String(url || '').trim();
    if (!clean || clean === NEWTAB_URL) {
      return { kind: 'newtab', title: 'Tab Baru' };
    }
    const extPrefix = 'chrome-extension://' + getExtensionId(state.folder) + '/';
    if (clean.startsWith(extPrefix) || clean.startsWith('chrome-extension://')) {
      const rel = clean.replace(/^chrome-extension:\/\/[^/]+\//i, '');
      const baseName = rel.split('?')[0].split('#')[0] || 'options.html';
      return {
        kind: 'extension',
        filePath: baseName,
        query: rel.includes('?') ? '?' + rel.split('?')[1].split('#')[0] : '',
        title: (state.manifest && state.manifest.name ? state.manifest.name + ' — ' : '') + baseName
      };
    }
    if (INTERNAL_TARGET_ALIASES.some((a) => clean.toLowerCase().startsWith(a))) {
      return { kind: 'target-web', title: 'Target Web Simulator — TPM' };
    }
    // Any non-real local/test hostname matched in manifest.content_scripts routes to Target Web Simulator
    try {
      const u = new URL(clean);
      if ((u.hostname === 'localhost' || u.hostname.endsWith('.local') || u.hostname.endsWith('.test')) &&
          (u.pathname.includes('target') || urlMatchesAnyContentScript(clean))) {
        return { kind: 'target-web', title: 'Target Web Simulator — TPM' };
      }
    } catch (err) {
      // ignore
    }
    return { kind: 'external', title: clean.replace(/^https?:\/\//i, '').slice(0, 32) || 'Eksternal' };
  }

  function isListenerWinAlive(win) {
    if (!win) return false;
    if (win === window) return true;
    try {
      if (win.closed || !win.document) return false;
      if (win.frameElement && !win.frameElement.isConnected) return false;
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ==================== CHROME API SHIM FACTORY ==================== */
  function createChromeApi(folder, contextType, iframeWin, ownerTabId, ownerLoadGen) {
    const extId = getExtensionId(folder);
    let currentLastError = null;

    function invokeCallbackWithError(callback, errMsg) {
      if (typeof callback !== 'function') return;
      currentLastError = { message: String(errMsg || 'Terjadi kesalahan API Chrome.') };
      try {
        callback(undefined);
      } finally {
        currentLastError = null;
      }
    }

    function wrapAsync(executor, callback) {
      const promise = new Promise(function (resolve, reject) {
        try {
          resolve(executor());
        } catch (err) {
          reject(err);
        }
      });
      if (typeof callback === 'function') {
        return promise.then(
          function (res) {
            currentLastError = null;
            try {
              callback(res);
            } catch (cbErr) {
              addLog('error', contextType, 'Callback error: ' + (cbErr && cbErr.message ? cbErr.message : String(cbErr)));
              throw cbErr;
            }
            return res;
          },
          function (err) {
            const msg = err && err.message ? err.message : String(err);
            invokeCallbackWithError(callback, msg);
            return undefined;
          }
        );
      }
      return promise;
    }

    function broadcastStorage(changes, areaName) {
      if (!changes || Object.keys(changes).length === 0) return;
      for (const entry of Array.from(state.storageListeners)) {
        try {
          if (!isListenerWinAlive(entry.win)) {
            state.storageListeners.delete(entry);
            continue;
          }
          if (entry.folder === folder && entry.loadGen === state.loadGeneration) {
            entry.fn(changes, areaName);
          }
        } catch (err) {
          addLog('error', contextType, 'storage.onChanged listener error: ' + (err && err.message ? err.message : String(err)));
          state.storageListeners.delete(entry);
        }
      }
    }

    function makeStorageArea(areaName) {
      return {
        get: function (keys, callback) {
          if (typeof keys === 'function') {
            callback = keys;
            keys = null;
          }
          return wrapAsync(function () {
            const store = areaName === 'session' ? state.sessionStorageMap : readLocalStore(folder);
            const result = {};
            if (keys === null || keys === undefined) {
              for (const k of Object.keys(store)) result[k] = cloneVal(store[k]);
            } else if (typeof keys === 'string') {
              if (Object.prototype.hasOwnProperty.call(store, keys)) result[keys] = cloneVal(store[keys]);
            } else if (Array.isArray(keys)) {
              for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(store, k)) result[k] = cloneVal(store[k]);
              }
            } else if (typeof keys === 'object') {
              for (const k of Object.keys(keys)) {
                result[k] = Object.prototype.hasOwnProperty.call(store, k) ? cloneVal(store[k]) : cloneVal(keys[k]);
              }
            }
            if (contextType === 'popup' && areaName === 'local') {
              addLog('storage', 'popup.storage.get', 'Popup membaca storage.local', {
                keys: keys,
                hasTpmConfig: Boolean(result && result.tpmConfig)
              });
            }
            return result;
          }, callback);
        },
        set: function (items, callback) {
          return wrapAsync(function () {
            const store = areaName === 'session' ? state.sessionStorageMap : readLocalStore(folder);
            const changes = {};
            if (items && typeof items === 'object') {
              for (const k of Object.keys(items)) {
                const oldVal = Object.prototype.hasOwnProperty.call(store, k) ? cloneVal(store[k]) : undefined;
                const newVal = cloneVal(items[k]);
                store[k] = newVal;
                changes[k] = { oldValue: oldVal, newValue: newVal };
              }
            }
            if (areaName === 'session') {
              renderStorageInspector();
            } else {
              writeLocalStore(folder, store);
            }
            addLog('storage', 'storage.' + areaName + '.set', 'Menyimpan data dari ' + contextType, items);
            broadcastStorage(changes, areaName);
          }, callback);
        },
        remove: function (keys, callback) {
          return wrapAsync(function () {
            const store = areaName === 'session' ? state.sessionStorageMap : readLocalStore(folder);
            const list = Array.isArray(keys) ? keys : [keys];
            const changes = {};
            for (const k of list) {
              if (Object.prototype.hasOwnProperty.call(store, k)) {
                changes[k] = { oldValue: cloneVal(store[k]) };
                delete store[k];
              }
            }
            if (areaName === 'session') renderStorageInspector();
            else writeLocalStore(folder, store);
            addLog('storage', 'storage.' + areaName + '.remove', 'Menghapus key dari ' + contextType, list);
            broadcastStorage(changes, areaName);
          }, callback);
        },
        clear: function (callback) {
          return wrapAsync(function () {
            const store = areaName === 'session' ? state.sessionStorageMap : readLocalStore(folder);
            const changes = {};
            for (const k of Object.keys(store)) {
              changes[k] = { oldValue: cloneVal(store[k]) };
            }
            if (areaName === 'session') {
              state.sessionStorageMap = {};
              renderStorageInspector();
            } else {
              writeLocalStore(folder, {});
            }
            addLog('storage', 'storage.' + areaName + '.clear', 'Membersihkan storage ' + areaName + ' dari ' + contextType);
            broadcastStorage(changes, areaName);
          }, callback);
        }
      };
    }

    const storageLocal = makeStorageArea('local');
    const storageSession = makeStorageArea('session');

    function broadcastRuntime(message, sender) {
      let responseSent = false;
      let lastResponse;
      for (const entry of Array.from(state.runtimeMessageListeners)) {
        try {
          if (entry.loadGen !== state.loadGeneration || !isListenerWinAlive(entry.win)) {
            state.runtimeMessageListeners.delete(entry);
            continue;
          }
          if (entry.folder === folder) {
            entry.fn(message, sender, function (res) {
              responseSent = true;
              lastResponse = res;
            });
          }
        } catch (err) {
          addLog('error', contextType, 'runtime.onMessage listener error: ' + (err && err.message ? err.message : String(err)));
          state.runtimeMessageListeners.delete(entry);
        }
      }
      return { responseSent: responseSent, lastResponse: lastResponse };
    }

    function mapTabObject(t) {
      return {
        id: t.id,
        index: state.tabs.indexOf(t),
        windowId: 1,
        active: t.id === state.activeTabId,
        highlighted: t.id === state.activeTabId,
        status: 'complete',
        title: t.title || t.url,
        url: t.url
      };
    }

    const api = {
      runtime: {
        id: extId,
        get lastError() {
          return currentLastError;
        },
        set lastError(val) {
          currentLastError = val;
        },
        getURL: function (path) {
          const clean = String(path || '').replace(/^\/+/, '');
          return 'chrome-extension://' + extId + '/' + clean;
        },
        getManifest: function () {
          return state.manifest ? cloneVal(state.manifest) : {
            manifest_version: 3,
            name: folder,
            version: '1.0.0'
          };
        },
        openOptionsPage: function (callback) {
          return wrapAsync(function () {
            const optsFile = (state.manifest && state.manifest.options_page) || 'options.html';
            addLog('tabs', 'openOptionsPage', 'Membuka halaman options dari ' + contextType);
            openExtensionPageTab(optsFile);
            closePopup();
          }, callback);
        },
        sendMessage: function (message, responseCallback) {
          return wrapAsync(function () {
            const sender = { id: extId, origin: contextType };
            addLog('message', 'runtime.sendMessage', 'Pesan runtime dari ' + contextType, message);
            const res = broadcastRuntime(message, sender);
            return res.responseSent ? res.lastResponse : { ok: true };
          }, responseCallback);
        },
        onMessage: {
          addListener: function (fn) {
            if (typeof fn !== 'function') return;
            state.runtimeMessageListeners.add({
              win: iframeWin,
              folder: folder,
              loadGen: ownerLoadGen,
              fn: fn
            });
          },
          removeListener: function (fn) {
            for (const entry of Array.from(state.runtimeMessageListeners)) {
              if (entry.win === iframeWin && entry.fn === fn) state.runtimeMessageListeners.delete(entry);
            }
          },
          hasListener: function (fn) {
            for (const entry of state.runtimeMessageListeners) {
              if (entry.win === iframeWin && entry.fn === fn) return true;
            }
            return false;
          }
        },
        onInstalled: {
          addListener: function () {}
        }
      },

      storage: {
        local: storageLocal,
        sync: storageLocal,
        session: storageSession,
        onChanged: {
          addListener: function (fn) {
            if (typeof fn !== 'function') return;
            state.storageListeners.add({ win: iframeWin, folder: folder, loadGen: ownerLoadGen, fn: fn });
            if (contextType === 'popup') {
              addLog('storage', 'popup.storage.onChanged', 'Popup listener storage.onChanged terdaftar');
            }
          },
          removeListener: function (fn) {
            for (const entry of Array.from(state.storageListeners)) {
              if (entry.win === iframeWin && entry.fn === fn) state.storageListeners.delete(entry);
            }
          },
          hasListener: function (fn) {
            for (const entry of state.storageListeners) {
              if (entry.win === iframeWin && entry.fn === fn) return true;
            }
            return false;
          }
        }
      },

      tabs: {
        query: function (queryInfo, callback) {
          if (typeof queryInfo === 'function') {
            callback = queryInfo;
            queryInfo = {};
          }
          return wrapAsync(function () {
            const qi = queryInfo || {};
            let list = state.tabs.slice();
            if (qi.active === true) {
              list = list.filter((t) => t.id === state.activeTabId);
            } else if (qi.active === false) {
              list = list.filter((t) => t.id !== state.activeTabId);
            }
            if (typeof qi.url === 'string') {
              list = list.filter((t) => matchChromePattern(qi.url, t.url));
            } else if (Array.isArray(qi.url)) {
              list = list.filter((t) => qi.url.some((pat) => matchChromePattern(pat, t.url)));
            }
            const mapped = list.map(mapTabObject);
            if (contextType === 'popup') {
              const sig = JSON.stringify({
                qi: qi,
                tabs: mapped.map((t) => [t.id, t.url, t.active])
              });
              if (state.popupLastQuerySig !== sig) {
                state.popupLastQuerySig = sig;
                addLog(
                  'tabs',
                  'popup.tabs.query',
                  'chrome.tabs.query -> ' + mapped.length + ' tab' + (mapped[0] ? ' (#' + mapped[0].id + ' ' + mapped[0].url + ')' : ''),
                  mapped.map((t) => ({ id: t.id, active: t.active, title: t.title, url: t.url }))
                );
              }
            }
            return mapped;
          }, callback);
        },
        get: function (tabId, callback) {
          return wrapAsync(function () {
            const t = state.tabs.find((x) => x.id === tabId);
            return t ? mapTabObject(t) : null;
          }, callback);
        },
        create: function (createProps, callback) {
          return wrapAsync(function () {
            const url = createProps && createProps.url ? String(createProps.url) : NEWTAB_URL;
            const active = !createProps || createProps.active !== false;
            addLog('tabs', 'tabs.create', 'Membuka tab baru dari ' + contextType, { url: url });
            const newTab = createBrowserTab(url, active);
            if (active && state.popupOpen) {
              closePopup('tabs.create');
            }
            return mapTabObject(newTab);
          }, callback);
        },
        update: function (tabId, props, callback) {
          return wrapAsync(function () {
            const target = state.tabs.find((x) => x.id === (tabId || state.activeTabId));
            if (!target) return null;
            if (props && props.url) navigateTab(target.id, props.url, true);
            if (props && props.active) activateTab(target.id);
            return mapTabObject(target);
          }, callback);
        },
        remove: function (tabIds, callback) {
          return wrapAsync(function () {
            const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
            for (const id of ids) closeBrowserTab(id);
          }, callback);
        },
        reload: function (tabId, callback) {
          return wrapAsync(function () {
            const target = state.tabs.find((x) => x.id === (tabId || state.activeTabId));
            if (target) reloadSingleTab(target.id);
          }, callback);
        },
        sendMessage: function (tabId, message, options, responseCallback) {
          if (typeof options === 'function') {
            responseCallback = options;
            options = undefined;
          }
          return new Promise(function (resolve) {
            const targetTab = state.tabs.find((t) => t.id === tabId) || getActiveTab();
            const isPoll = message && message.action === 'GET_EXECUTION_STATE';
            if (!isPoll) {
              addLog('message', 'tabs.sendMessage', 'Kirim pesan ke Tab #' + (targetTab ? targetTab.id : tabId) + ' dari ' + contextType, message);
            }

            if (!targetTab) {
              const errRes = { ok: false, error: 'Tab tidak ditemukan.' };
              if (typeof responseCallback === 'function') {
                invokeCallbackWithError(responseCallback, errRes.error);
              }
              resolve(errRes);
              return;
            }

            const listeners = Array.from(state.tabMessageListeners).filter(function (entry) {
              return entry.folder === folder && entry.tabId === targetTab.id && entry.tabLoadGen === targetTab.loadGen;
            });

            if (listeners.length > 0) {
              let settled = false;
              const sender = { id: extId, tab: mapTabObject(targetTab) };
              const done = function (res) {
                if (settled) return;
                settled = true;
                if (!isPoll) {
                  addLog('message', 'content.response', 'Respons Tab #' + targetTab.id, res);
                }
                currentLastError = null;
                if (typeof responseCallback === 'function') {
                  try {
                    responseCallback(res);
                  } catch (cbErr) {
                    addLog('error', contextType, 'tabs.sendMessage callback error: ' + (cbErr && cbErr.message ? cbErr.message : String(cbErr)));
                  }
                }
                resolve(res);
              };

              let anyAsync = false;
              for (const entry of listeners) {
                try {
                  const isAsync = entry.fn(message, sender, done);
                  if (isAsync === true) anyAsync = true;
                } catch (err) {
                  done({ ok: false, error: err && err.message ? err.message : String(err) });
                }
              }
              if (!anyAsync && !settled) {
                window.setTimeout(function () {
                  if (!settled) done({ ok: true });
                }, 0);
              }
              return;
            }

            const fallback = { ok: false, error: 'Belum ada skrip penerima pesan pada tab aktif.' };
            if (typeof responseCallback === 'function') {
              try {
                responseCallback(fallback);
              } catch (cbErr) {
                addLog('error', contextType, 'tabs.sendMessage fallback callback error: ' + (cbErr && cbErr.message ? cbErr.message : String(cbErr)));
              }
            }
            resolve(fallback);
          });
        }
      },

      scripting: {
        executeScript: function (injection, callback) {
          const runPromise = (async function () {
            const targetTabId = injection && injection.target && injection.target.tabId
              ? injection.target.tabId
              : state.activeTabId;
            const targetTab = state.tabs.find((t) => t.id === targetTabId);
            if (!targetTab) {
              throw new Error('Tab target tidak ditemukan.');
            }

            if (targetTab.kind === 'target-web' || targetTab.kind === 'extension' || targetTab.kind === 'newtab') {
              await waitForTabIframeReady(targetTab, 1600);
            }

            let targetWin = null;
            try {
              targetWin = targetTab.iframeEl && targetTab.iframeEl.contentWindow;
              if (!targetWin || !targetWin.document) {
                throw new Error('Tidak dapat mengakses halaman lintas-origin atau halaman terproteksi.');
              }
            } catch (err) {
              throw new Error('Halaman tab aktif tidak mengizinkan injeksi skrip.');
            }

            const files = Array.isArray(injection && injection.files) ? injection.files : [];
            const fn = injection && typeof injection.func === 'function' ? injection.func : null;
            const args = Array.isArray(injection && injection.args) ? injection.args : [];
            const results = [];

            const tabChrome = createTabContentChrome(folder, targetTab);

            if (files.length > 0) {
              addLog('tabs', 'scripting.executeScript', 'Menyuntikkan skrip ke Tab #' + targetTab.id, { files: files });
              for (const file of files) {
                const cleanFile = String(file).replace(/^\/+/, '');
                const res = await fetch('./' + folder + '/' + cleanFile + '?_ts=' + Date.now(), { cache: 'no-store' });
                if (!res.ok) {
                  throw new Error('Gagal memuat ' + cleanFile + ' (HTTP ' + res.status + ')');
                }
                const code = await res.text();
                const runner = new targetWin.Function('window', 'document', 'chrome', code);
                runner.call(targetWin, targetWin, targetWin.document, tabChrome);
                results.push({ frameId: 0, result: null });
              }
            }

            if (fn) {
              addLog('tabs', 'scripting.executeScript', 'Menjalankan fungsi pada Tab #' + targetTab.id);
              const fnRunner = new targetWin.Function('args', 'return (' + fn.toString() + ').apply(window, args);');
              const out = fnRunner.call(targetWin, args);
              results.push({ frameId: 0, result: out });
            }

            return results;
          })();

          if (typeof callback === 'function') {
            return runPromise.then(
              function (results) {
                currentLastError = null;
                callback(results);
                return results;
              },
              function (err) {
                const msg = err && err.message ? err.message : String(err);
                addLog('warn', 'scripting.executeScript', msg);
                invokeCallbackWithError(callback, msg);
                return undefined;
              }
            );
          }
          return runPromise;
        },

        insertCSS: function (injection, callback) {
          const runPromise = (async function () {
            const targetTabId = injection && injection.target && injection.target.tabId
              ? injection.target.tabId
              : state.activeTabId;
            const targetTab = state.tabs.find((t) => t.id === targetTabId);
            if (!targetTab || !targetTab.iframeEl) throw new Error('Tab target tidak ditemukan.');
            let doc = null;
            try {
              doc = targetTab.iframeEl.contentDocument;
              if (!doc) throw new Error('Dokumen tidak tersedia.');
            } catch (err) {
              throw new Error('Tidak dapat menyuntikkan CSS ke halaman eksternal.');
            }
            let cssText = injection.css || '';
            if (Array.isArray(injection.files)) {
              const parts = [];
              for (const file of injection.files) {
                const cleanFile = String(file).replace(/^\/+/, '');
                const res = await fetch('./' + folder + '/' + cleanFile + '?_ts=' + Date.now(), { cache: 'no-store' });
                if (res.ok) parts.push(await res.text());
              }
              cssText += '\n' + parts.join('\n');
            }
            const style = doc.createElement('style');
            style.setAttribute('data-ext-css-folder', folder);
            style.textContent = cssText;
            (doc.head || doc.documentElement).appendChild(style);
            addLog('tabs', 'scripting.insertCSS', 'Menyuntikkan CSS ke Tab #' + targetTab.id);
          })();

          if (typeof callback === 'function') {
            return runPromise.then(
              function () {
                currentLastError = null;
                callback();
              },
              function (err) {
                const msg = err && err.message ? err.message : String(err);
                addLog('warn', 'scripting.insertCSS', msg);
                invokeCallbackWithError(callback, msg);
              }
            );
          }
          return runPromise;
        },

        removeCSS: function (injection, callback) {
          return wrapAsync(function () {
            const targetTabId = injection && injection.target && injection.target.tabId
              ? injection.target.tabId
              : state.activeTabId;
            const targetTab = state.tabs.find((t) => t.id === targetTabId);
            if (!targetTab || !targetTab.iframeEl) return;
            try {
              const doc = targetTab.iframeEl.contentDocument;
              const nodes = doc.querySelectorAll('style[data-ext-css-folder="' + folder + '"]');
              nodes.forEach((n) => n.remove());
              addLog('tabs', 'scripting.removeCSS', 'Menghapus CSS suntikan pada Tab #' + targetTab.id);
            } catch (err) {
              // ignore cross-origin
            }
          }, callback);
        }
      },

      action: {
        setBadgeText: function (details, callback) {
          return wrapAsync(function () {
            state.actionState.badgeText = String((details && details.text) || '');
            renderActionButton();
            addLog('tabs', 'action.setBadgeText', 'Badge diubah: "' + state.actionState.badgeText + '"');
          }, callback);
        },
        setBadgeBackgroundColor: function (details, callback) {
          return wrapAsync(function () {
            state.actionState.badgeColor = (details && details.color) || '#10b981';
            renderActionButton();
          }, callback);
        },
        setBadgeTextColor: function (details, callback) {
          return wrapAsync(function () {
            state.actionState.badgeTextColor = (details && details.color) || '#ffffff';
            renderActionButton();
          }, callback);
        },
        setTitle: function (details, callback) {
          return wrapAsync(function () {
            state.actionState.title = String((details && details.title) || '');
            renderActionButton();
          }, callback);
        },
        setPopup: function (details, callback) {
          return wrapAsync(function () {
            if (state.manifest) {
              state.manifest.action = state.manifest.action || {};
              state.manifest.action.default_popup = String((details && details.popup) || '');
            }
          }, callback);
        },
        setIcon: function (details, callback) {
          return wrapAsync(function () {
            if (details && typeof details.path === 'string') {
              renderActionIconFromPath('./' + folder + '/' + details.path.replace(/^\/+/, ''));
            }
          }, callback);
        }
      },

      sidePanel: {
        open: function (options, callback) {
          return wrapAsync(function () {
            if (options && options.path) state.sidePanelConfig.path = options.path;
            setSidePanelOpen(true);
            addLog('tabs', 'sidePanel.open', 'Membuka Side Panel');
          }, callback);
        },
        setOptions: function (options, callback) {
          return wrapAsync(function () {
            if (options && typeof options.path === 'string') state.sidePanelConfig.path = options.path;
            if (options && typeof options.enabled === 'boolean') state.sidePanelConfig.enabled = options.enabled;
            if (state.sidePanelOpen) loadSidePanelContent();
          }, callback);
        },
        setPanelBehavior: function (behavior, callback) {
          return wrapAsync(function () {
            addLog('tabs', 'sidePanel.setPanelBehavior', 'Konfigurasi perilaku Side Panel', behavior);
          }, callback);
        }
      },

      windows: {
        create: function (createData, callback) {
          return wrapAsync(function () {
            const win = createMiniWindow(createData || {}, folder);
            addLog('tabs', 'windows.create', 'Membuka Floating Mini Window', { url: createData && createData.url });
            return win;
          }, callback);
        },
        remove: function (winId, callback) {
          return wrapAsync(function () {
            closeMiniWindow(winId);
          }, callback);
        },
        getAll: function (callback) {
          return wrapAsync(function () {
            return [{ id: 1, focused: true, type: 'normal' }].concat(
              Array.from(state.miniWindows.values()).map((w) => ({ id: w.id, focused: true, type: 'popup' }))
            );
          }, callback);
        }
      },

      downloads: {
        download: function (options, callback) {
          return wrapAsync(function () {
            const opts = options || {};
            const url = String(opts.url || '');
            const filename = String(opts.filename || 'download.txt');
            if (url) {
              const a = document.createElement('a');
              a.href = url;
              a.download = filename;
              a.rel = 'noopener noreferrer';
              document.body.appendChild(a);
              a.click();
              a.remove();
            }
            addLog('tabs', 'downloads.download', 'Mengunduh file: ' + filename, { url: url.slice(0, 80) });
            return Date.now();
          }, callback);
        }
      },

      permissions: {
        getAll: function (callback) {
          return wrapAsync(function () {
            return {
              permissions: Array.from(state.permissionsGranted),
              origins: state.manifest && Array.isArray(state.manifest.host_permissions)
                ? state.manifest.host_permissions.slice()
                : []
            };
          }, callback);
        },
        contains: function (perms, callback) {
          return wrapAsync(function () {
            const list = (perms && perms.permissions) || [];
            return list.every((p) => state.permissionsGranted.has(p));
          }, callback);
        },
        request: function (perms, callback) {
          return wrapAsync(function () {
            const list = (perms && perms.permissions) || [];
            list.forEach((p) => state.permissionsGranted.add(p));
            addLog('tabs', 'permissions.request', 'Izin diberikan', list);
            return true;
          }, callback);
        },
        remove: function (perms, callback) {
          return wrapAsync(function () {
            const list = (perms && perms.permissions) || [];
            list.forEach((p) => state.permissionsGranted.delete(p));
            return true;
          }, callback);
        }
      },

      i18n: {
        getUILanguage: function () {
          return navigator.language || 'id';
        },
        getMessage: function (key, subs) {
          if (!state.i18nMessages) return '';
          const entry = state.i18nMessages[key];
          if (!entry || typeof entry.message !== 'string') return '';
          let msg = entry.message;
          const arr = Array.isArray(subs) ? subs : subs ? [subs] : [];
          arr.forEach(function (val, idx) {
            msg = msg.replace(new RegExp('\\$' + (idx + 1), 'g'), String(val));
          });
          return msg;
        }
      },

      alarms: {
        create: function (name, info) {
          if (typeof name === 'object') {
            info = name;
            name = '';
          }
          const alarmName = String(name || 'default');
          const delayMs = info && info.delayInMinutes ? Math.max(250, info.delayInMinutes * 60000) :
                          info && info.periodInMinutes ? Math.max(250, info.periodInMinutes * 60000) : 1000;
          if (state.alarms.has(alarmName)) {
            const old = state.alarms.get(alarmName);
            clearTimeout(old.timerId);
            clearInterval(old.intervalId);
          }
          const gen = state.loadGeneration;
          const alarmObj = { name: alarmName, scheduledTime: Date.now() + delayMs, periodInMinutes: info && info.periodInMinutes };
          const fire = function () {
            if (gen !== state.loadGeneration) return;
            for (const fn of Array.from(state.alarmListeners)) {
              try { fn(alarmObj); } catch (e) {}
            }
          };
          const timerId = setTimeout(function () {
            fire();
            if (info && info.periodInMinutes) {
              alarmObj.intervalId = setInterval(fire, Math.max(250, info.periodInMinutes * 60000));
            } else {
              state.alarms.delete(alarmName);
            }
          }, delayMs);
          alarmObj.timerId = timerId;
          state.alarms.set(alarmName, alarmObj);
          addLog('tabs', 'alarms.create', 'Alarm terdaftar: ' + alarmName, info);
        },
        get: function (name, callback) {
          return wrapAsync(function () {
            return state.alarms.get(String(name || 'default')) || null;
          }, callback);
        },
        getAll: function (callback) {
          return wrapAsync(function () {
            return Array.from(state.alarms.values());
          }, callback);
        },
        clear: function (name, callback) {
          return wrapAsync(function () {
            const key = String(name || 'default');
            const a = state.alarms.get(key);
            if (a) {
              clearTimeout(a.timerId);
              clearInterval(a.intervalId);
              state.alarms.delete(key);
              return true;
            }
            return false;
          }, callback);
        },
        clearAll: function (callback) {
          return wrapAsync(function () {
            for (const a of state.alarms.values()) {
              clearTimeout(a.timerId);
              clearInterval(a.intervalId);
            }
            state.alarms.clear();
            return true;
          }, callback);
        },
        onAlarm: {
          addListener: function (fn) {
            if (typeof fn === 'function') state.alarmListeners.add(fn);
          },
          removeListener: function (fn) {
            state.alarmListeners.delete(fn);
          }
        }
      },

      notifications: {
        create: function (notifId, options, callback) {
          if (typeof notifId === 'object') {
            callback = options;
            options = notifId;
            notifId = 'notif_' + Date.now();
          }
          return wrapAsync(function () {
            const id = String(notifId || 'notif_' + Date.now());
            showChromeNotification(id, options || {});
            addLog('tabs', 'notifications.create', (options && options.title) || id, options);
            return id;
          }, callback);
        },
        clear: function (notifId, callback) {
          return wrapAsync(function () {
            const el = state.notifications.get(notifId);
            if (el && el.parentNode) el.remove();
            return state.notifications.delete(notifId);
          }, callback);
        },
        getAll: function (callback) {
          return wrapAsync(function () {
            const out = {};
            for (const k of state.notifications.keys()) out[k] = true;
            return out;
          }, callback);
        },
        onClicked: {
          addListener: function (fn) {
            if (typeof fn === 'function') state.notificationListeners.add(fn);
          }
        }
      }
    };

    return api;
  }

  function createTabContentChrome(folder, targetTab) {
    const extId = getExtensionId(folder);
    const tabWin = targetTab.iframeEl && targetTab.iframeEl.contentWindow;
    const baseApi = createChromeApi(folder, 'content_script#' + targetTab.id, tabWin, targetTab.id, state.loadGeneration);

    return {
      runtime: {
        id: extId,
        getURL: baseApi.runtime.getURL,
        getManifest: baseApi.runtime.getManifest,
        sendMessage: function (message, cb) {
          return baseApi.runtime.sendMessage(message, cb);
        },
        onMessage: {
          addListener: function (listenerFn) {
            if (typeof listenerFn === 'function') {
              state.tabMessageListeners.add({
                folder: folder,
                tabId: targetTab.id,
                tabLoadGen: targetTab.loadGen,
                fn: listenerFn
              });
            }
          },
          removeListener: function (listenerFn) {
            for (const entry of Array.from(state.tabMessageListeners)) {
              if (entry.tabId === targetTab.id && entry.fn === listenerFn) {
                state.tabMessageListeners.delete(entry);
              }
            }
          }
        }
      },
      storage: baseApi.storage,
      i18n: baseApi.i18n
    };
  }

  /* ==================== NOTIFICATIONS UI ==================== */
  function showChromeNotification(id, opts) {
    const toast = document.createElement('div');
    toast.className = 'chrome-notif-toast';
    const titleRow = document.createElement('div');
    titleRow.className = 'chrome-notif-title';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = opts.title || (state.manifest && state.manifest.name) || 'Notifikasi';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tab-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toast.remove();
      state.notifications.delete(id);
    });
    titleRow.appendChild(titleSpan);
    titleRow.appendChild(closeBtn);

    const msg = document.createElement('div');
    msg.className = 'chrome-notif-msg';
    msg.textContent = opts.message || '';

    toast.appendChild(titleRow);
    toast.appendChild(msg);
    toast.addEventListener('click', function () {
      for (const fn of Array.from(state.notificationListeners)) {
        try { fn(id); } catch (e) {}
      }
    });

    state.notifications.set(id, toast);
    elNotificationsStack.appendChild(toast);

    setTimeout(function () {
      if (toast.parentNode) toast.remove();
      state.notifications.delete(id);
    }, 4500);
  }

  /* ==================== TABS & NAVIGATION ENGINE ==================== */
  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function renderTabsStrip() {
    elTabsList.replaceChildren();
    for (const tab of state.tabs) {
      const isActive = tab.id === state.activeTabId;
      const btn = document.createElement('div');
      btn.className = 'chrome-tab' + (isActive ? ' is-active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(isActive));
      btn.title = (tab.title || 'Tab') + (tab.url ? ' — ' + tab.url : '');

      const fav = document.createElement('span');
      fav.className = 'tab-favicon';
      fav.innerHTML = tab.kind === 'target-web'
        ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/></svg>'
        : tab.kind === 'extension'
          ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4"/></svg>'
          : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/></svg>';

      const title = document.createElement('span');
      title.className = 'tab-title';
      title.textContent = tab.title || 'Tab';

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'tab-close';
      close.setAttribute('aria-label', 'Tutup tab ' + (tab.title || ''));
      close.textContent = '×';
      close.addEventListener('click', function (e) {
        e.stopPropagation();
        closeBrowserTab(tab.id);
      });

      btn.appendChild(fav);
      btn.appendChild(title);
      btn.appendChild(close);
      btn.addEventListener('click', function () {
        activateTab(tab.id);
      });

      elTabsList.appendChild(btn);
    }
  }

  function updateNavControls() {
    const active = getActiveTab();
    if (!active) {
      elNavBackBtn.disabled = true;
      elNavForwardBtn.disabled = true;
      elOmniboxInput.value = '';
      elOmniboxMatchBadge.classList.add('is-hidden');
      return;
    }
    elNavBackBtn.disabled = active.historyIdx <= 0;
    elNavForwardBtn.disabled = active.historyIdx >= active.history.length - 1;
    elOmniboxInput.value = active.url;

    const isInternal = active.kind === 'target-web' || active.kind === 'newtab' || active.kind === 'extension';
    elOmniboxLock.classList.toggle('is-internal', isInternal);
    elOmniboxLock.classList.toggle('is-secure', !isInternal && active.url.startsWith('https://'));

    const matched = urlMatchesAnyContentScript(active.url);
    elOmniboxMatchBadge.classList.toggle('is-hidden', !matched);
  }

  function pruneTabListeners(tabId) {
    for (const entry of Array.from(state.tabMessageListeners)) {
      if (entry.tabId === tabId) state.tabMessageListeners.delete(entry);
    }
    const tab = state.tabs.find((t) => t.id === tabId);
    let win = null;
    try {
      win = tab && tab.iframeEl ? tab.iframeEl.contentWindow : null;
    } catch (err) {
      win = null;
    }
    if (win) {
      for (const entry of Array.from(state.storageListeners)) {
        if (entry.win === win) state.storageListeners.delete(entry);
      }
      for (const entry of Array.from(state.runtimeMessageListeners)) {
        if (entry.win === win) state.runtimeMessageListeners.delete(entry);
      }
    }
  }

  async function autoInjectContentScriptsForTab(tab) {
    if (!state.manifest || !Array.isArray(state.manifest.content_scripts)) return;
    const matched = state.manifest.content_scripts.filter((cs) =>
      Array.isArray(cs.matches) && cs.matches.some((p) => matchChromePattern(p, tab.url))
    );
    if (matched.length === 0) return;

    let targetWin = null;
    try {
      targetWin = tab.iframeEl && tab.iframeEl.contentWindow;
      if (!targetWin || !targetWin.document) return;
    } catch (err) {
      return;
    }

    const expectedGen = tab.loadGen;
    const tabChrome = createTabContentChrome(state.folder, tab);

    for (const cs of matched) {
      if (Array.isArray(cs.css)) {
        for (const cssFile of cs.css) {
          const res = await fetch('./' + state.folder + '/' + cssFile.replace(/^\/+/, '') + '?_ts=' + Date.now(), { cache: 'no-store' });
          if (expectedGen !== tab.loadGen) return;
          if (res.ok) {
            const style = targetWin.document.createElement('style');
            style.setAttribute('data-ext-css-folder', state.folder);
            style.textContent = await res.text();
            (targetWin.document.head || targetWin.document.documentElement).appendChild(style);
          }
        }
      }
      if (Array.isArray(cs.js)) {
        for (const jsFile of cs.js) {
          const res = await fetch('./' + state.folder + '/' + jsFile.replace(/^\/+/, '') + '?_ts=' + Date.now(), { cache: 'no-store' });
          if (expectedGen !== tab.loadGen) return;
          if (res.ok) {
            const code = await res.text();
            const runner = new targetWin.Function('window', 'document', 'chrome', code);
            runner.call(targetWin, targetWin, targetWin.document, tabChrome);
          }
        }
      }
    }
    addLog('tabs', 'content_scripts', 'Auto-injeksi content_scripts pada Tab #' + tab.id);
  }

  function waitForTabIframeReady(tab, timeoutMs) {
    if (!tab || !tab.iframeEl) return Promise.resolve();
    try {
      const doc = tab.iframeEl.contentDocument;
      if (doc && (tab.iframeReady || doc.readyState === 'complete') && doc.readyState !== 'loading' && doc.body && doc.body.childElementCount > 0) {
        tab.iframeReady = true;
        return Promise.resolve();
      }
    } catch (err) {
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        tab.iframeEl.removeEventListener('load', onLoad);
        resolve();
      };
      const onLoad = function () {
        tab.iframeReady = true;
        finish();
      };
      tab.iframeEl.addEventListener('load', onLoad, { once: true });
      const timer = setTimeout(finish, timeoutMs || 1500);
    });
  }

  async function renderTabContent(tab) {
    if (!tab) return;
    pruneTabListeners(tab.id);
    tab.loadGen = (tab.loadGen || 0) + 1;
    tab.iframeReady = false;
    const myLoadGen = tab.loadGen;
    const info = classifyUrl(tab.url);
    tab.kind = info.kind;
    tab.title = info.title;

    renderTabsStrip();
    updateNavControls();

    // Reset overlays
    tab.bannerEl.classList.add('is-hidden');
    tab.blockedCardEl.classList.add('is-hidden');
    if (tab.embedCheckTimer) {
      clearTimeout(tab.embedCheckTimer);
      tab.embedCheckTimer = null;
    }

    if (info.kind === 'newtab') {
      tab.iframeEl.removeAttribute('src');
      tab.iframeEl.onload = function () {
        if (myLoadGen !== tab.loadGen) return;
        tab.iframeReady = true;
      };
      tab.iframeEl.srcdoc = buildNewTabHtml(state.folder, state.manifest);
      return;
    }

    if (info.kind === 'target-web') {
      tab.iframeEl.removeAttribute('src');
      tab.iframeEl.onload = function () {
        if (myLoadGen !== tab.loadGen) return;
        tab.iframeReady = true;
        autoInjectContentScriptsForTab(tab);
      };
      tab.iframeEl.srcdoc = buildTargetWebHtml();
      return;
    }

    if (info.kind === 'extension') {
      const relPath = info.filePath || 'options.html';
      const fetchUrl = './' + state.folder + '/' + relPath + '?_ts=' + Date.now();
      tab.iframeEl.removeAttribute('src');
      try {
        const res = await fetch(fetchUrl, { cache: 'no-store' });
        if (myLoadGen !== tab.loadGen) return;
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const rawHtml = await res.text();
        if (myLoadGen !== tab.loadGen) return;
        tab.iframeEl.onload = function () {
          if (myLoadGen !== tab.loadGen) return;
          tab.iframeReady = true;
        };
        tab.iframeEl.srcdoc = buildInjectedExtensionHtml(
          rawHtml,
          state.folder,
          'tab:' + relPath,
          tab.id,
          state.loadGeneration,
          relPath + (info.query || '')
        );
      } catch (err) {
        tab.iframeReady = true;
        tab.iframeEl.srcdoc =
          '<!doctype html><body style="margin:0;padding:24px;background:#0f1522;color:#fca5a5;font-family:system-ui,sans-serif;">' +
          '<h3>Gagal memuat ' + escapeHtml(relPath) + '</h3><p>' + escapeHtml(err.message) + '</p></body>';
        addLog('error', 'tab:' + tab.id, 'Gagal memuat halaman ekstensi: ' + relPath);
      }
      return;
    }

    // External URL (iframe.src) with safe Cross-Origin & Embed-Block Detection
    tab.bannerEl.classList.remove('is-hidden');
    tab.nativeLinkEl.href = tab.url;
    tab.blockedNativeLinkEl.href = tab.url;
    tab.blockedUrlEl.textContent = tab.url;

    let loadedOnce = false;
    tab.iframeEl.removeAttribute('srcdoc');
    tab.iframeEl.onload = function () {
      if (myLoadGen !== tab.loadGen) return;
      loadedOnce = true;
      if (tab.embedCheckTimer) {
        clearTimeout(tab.embedCheckTimer);
        tab.embedCheckTimer = null;
      }
      // Check safely without throwing uncaught SecurityError
      let accessibleEmpty = false;
      try {
        const doc = tab.iframeEl.contentDocument;
        if (doc) {
          const href = doc.location && doc.location.href;
          const bodyEmpty = doc.body && doc.body.childElementCount === 0 && !doc.body.textContent.trim();
          if ((href && href.indexOf('chrome-error://') === 0) || (href === 'about:blank') || bodyEmpty) {
            accessibleEmpty = true;
          }
        }
      } catch (secErr) {
        // SecurityError means the external cross-origin document actually loaded!
        accessibleEmpty = false;
      }
      if (accessibleEmpty) {
        tab.blockedCardEl.classList.remove('is-hidden');
        addLog('warn', 'embed', 'Halaman eksternal menolak embed frame: ' + tab.url);
      }
    };

    tab.embedCheckTimer = setTimeout(function () {
      if (myLoadGen !== tab.loadGen || loadedOnce) return;
      tab.blockedCardEl.classList.remove('is-hidden');
      addLog('warn', 'embed', 'Situs eksternal lambat atau memblokir embed (X-Frame-Options/CSP): ' + tab.url);
    }, 4500);

    tab.iframeEl.src = tab.url;
  }

  function createBrowserTab(rawUrl, makeActive) {
    const url = normalizeInputUrl(rawUrl);
    const tabId = state.nextTabId++;
    const info = classifyUrl(url);

    const paneEl = document.createElement('div');
    paneEl.className = 'tab-pane';

    const bannerEl = document.createElement('div');
    bannerEl.className = 'ext-cross-banner is-hidden';
    const bannerText = document.createElement('span');
    bannerText.textContent = 'Pratinjau Situs Eksternal (Cross-Origin) — Jika situs memblokir embed, buka di tab browser asli.';
    const nativeLinkEl = document.createElement('a');
    nativeLinkEl.className = 'ext-open-native-link';
    nativeLinkEl.target = '_blank';
    nativeLinkEl.rel = 'noopener noreferrer';
    nativeLinkEl.textContent = 'Buka di Tab Browser Asli';
    bannerEl.appendChild(bannerText);
    bannerEl.appendChild(nativeLinkEl);

    const wrapEl = document.createElement('div');
    wrapEl.className = 'tab-iframe-wrap';

    const iframeEl = document.createElement('iframe');
    iframeEl.className = 'tab-iframe';
    iframeEl.title = 'Tab #' + tabId;

    const blockedCardEl = document.createElement('div');
    blockedCardEl.className = 'embed-blocked-card is-hidden';
    const inner = document.createElement('div');
    inner.className = 'embed-blocked-inner';
    const title = document.createElement('h3');
    title.className = 'embed-blocked-title';
    title.textContent = 'Situs Memblokir Tampilan Embed';
    const desc = document.createElement('p');
    desc.className = 'embed-blocked-desc';
    desc.textContent = 'Situs tujuan menerapkan kebijakan X-Frame-Options atau CSP frame-ancestors sehingga tidak dapat dimuat di dalam frame simulator.';
    const blockedUrlEl = document.createElement('div');
    blockedUrlEl.className = 'embed-blocked-url';
    const actions = document.createElement('div');
    actions.className = 'embed-blocked-actions';
    const blockedNativeLinkEl = document.createElement('a');
    blockedNativeLinkEl.className = 'ext-open-native-link';
    blockedNativeLinkEl.target = '_blank';
    blockedNativeLinkEl.rel = 'noopener noreferrer';
    blockedNativeLinkEl.textContent = 'Buka di Tab Browser Asli';
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'tool-btn';
    dismissBtn.textContent = 'Tutup Peringatan';
    dismissBtn.addEventListener('click', function () {
      blockedCardEl.classList.add('is-hidden');
    });
    actions.appendChild(blockedNativeLinkEl);
    actions.appendChild(dismissBtn);
    inner.appendChild(title);
    inner.appendChild(desc);
    inner.appendChild(blockedUrlEl);
    inner.appendChild(actions);
    blockedCardEl.appendChild(inner);

    wrapEl.appendChild(iframeEl);
    wrapEl.appendChild(blockedCardEl);
    paneEl.appendChild(bannerEl);
    paneEl.appendChild(wrapEl);
    elViewportStage.appendChild(paneEl);

    const tab = {
      id: tabId,
      url: url,
      kind: info.kind,
      title: info.title,
      history: [url],
      historyIdx: 0,
      loadGen: 0,
      iframeReady: false,
      embedCheckTimer: null,
      paneEl: paneEl,
      bannerEl: bannerEl,
      nativeLinkEl: nativeLinkEl,
      iframeEl: iframeEl,
      blockedCardEl: blockedCardEl,
      blockedUrlEl: blockedUrlEl,
      blockedNativeLinkEl: blockedNativeLinkEl
    };

    state.tabs.push(tab);
    if (makeActive !== false || !state.activeTabId) {
      activateTab(tab.id);
    }
    renderTabContent(tab);
    return tab;
  }

  function activateTab(tabId) {
    state.activeTabId = tabId;
    for (const t of state.tabs) {
      t.paneEl.classList.toggle('is-active', t.id === tabId);
    }
    renderTabsStrip();
    updateNavControls();
  }

  function navigateTab(tabId, rawUrl, pushHistory) {
    const tab = state.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const nextUrl = normalizeInputUrl(rawUrl);
    if (pushHistory !== false) {
      tab.history = tab.history.slice(0, tab.historyIdx + 1);
      if (tab.history[tab.historyIdx] !== nextUrl) {
        tab.history.push(nextUrl);
        tab.historyIdx = tab.history.length - 1;
      }
    }
    tab.url = nextUrl;
    renderTabContent(tab);
  }

  function reloadSingleTab(tabId) {
    const tab = state.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    renderTabContent(tab);
  }

  function closeBrowserTab(tabId) {
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const tab = state.tabs[idx];
    if (tab.embedCheckTimer) clearTimeout(tab.embedCheckTimer);
    pruneTabListeners(tab.id);
    tab.paneEl.remove();
    state.tabs.splice(idx, 1);

    if (state.tabs.length === 0) {
      createBrowserTab(NEWTAB_URL, true);
      return;
    }
    if (state.activeTabId === tabId) {
      const nextTab = state.tabs[Math.max(0, idx - 1)] || state.tabs[0];
      activateTab(nextTab.id);
    } else {
      renderTabsStrip();
    }
  }

  function openExtensionPageTab(relPath) {
    const clean = String(relPath || 'options.html').replace(/^\/+/, '');
    const extUrl = 'chrome-extension://' + getExtensionId(state.folder) + '/' + clean;
    const baseClean = clean.split('?')[0];
    const existing = state.tabs.find((t) => t.kind === 'extension' && t.url.includes('/' + baseClean));
    if (existing) {
      activateTab(existing.id);
      if (existing.url !== extUrl) {
        navigateTab(existing.id, extUrl, true);
      }
      return existing;
    }
    return createBrowserTab(extUrl, true);
  }

  /* ==================== EXTENSION POPOVER & AUTO-SIZING ==================== */
  function clearPopupObservers() {
    if (typeof state.popupObserverTeardown === 'function') {
      state.popupObserverTeardown();
      state.popupObserverTeardown = null;
    }
  }

  function clampPopupSize(w, h) {
    const bodyContainer = elPopupPopover.parentElement;
    const availBodyH = bodyContainer && bodyContainer.clientHeight ? bodyContainer.clientHeight - 40 : window.innerHeight - 140;
    const maxAvailW = Math.min(800, Math.max(260, window.innerWidth - 28));
    const maxAvailH = Math.min(600, Math.max(120, availBodyH));
    return {
      w: Math.max(260, Math.min(maxAvailW, Math.round(w))),
      h: Math.max(120, Math.min(maxAvailH, Math.round(h)))
    };
  }

  function attachPopupAutoSizer() {
    clearPopupObservers();
    let doc = null;
    let win = null;
    try {
      doc = elPopupFrame.contentDocument;
      win = elPopupFrame.contentWindow;
    } catch (err) {
      return;
    }
    if (!doc || !doc.documentElement) return;

    let debounceTimer = null;
    let lastW = 0;
    let lastH = 0;
    let burstCount = 0;
    let burstResetTimer = null;
    let stoppedByCircuitBreaker = false;
    let isPointerDownInPopup = false;

    function onPopupPointerDown() {
      isPointerDownInPopup = true;
    }
    function onPopupPointerUp() {
      if (!isPointerDownInPopup) return;
      isPointerDownInPopup = false;
      scheduleMeasure();
    }
    function onPopupWinBlur() {
      onPopupPointerUp();
      setTimeout(function () {
        if (!state.popupOpen) return;
        if (Date.now() < state.filePickerGuardUntil || Date.now() < state.popupOpenGuardUntil) return;
        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'IFRAME' && activeEl !== elPopupFrame) {
          closePopup('outside-iframe-focus');
        }
      }, 0);
    }
    doc.addEventListener('pointerdown', onPopupPointerDown, { capture: true, passive: true });
    doc.addEventListener('pointerup', onPopupPointerUp, { capture: true, passive: true });
    doc.addEventListener('pointercancel', onPopupPointerUp, { capture: true, passive: true });
    if (win) win.addEventListener('blur', onPopupWinBlur);

    function measureAndApply() {
      if (stoppedByCircuitBreaker || !state.popupOpen || isPointerDownInPopup) return;
      try {
        if (!elPopupFrame.contentDocument || !elPopupFrame.contentDocument.body) return;
        const htmlEl = elPopupFrame.contentDocument.documentElement;
        const bodyEl = elPopupFrame.contentDocument.body;
        const rectW = Math.max(bodyEl.scrollWidth, htmlEl.scrollWidth, bodyEl.offsetWidth);
        const rectH = Math.max(bodyEl.scrollHeight, bodyEl.offsetHeight);
        const clamped = clampPopupSize(rectW || 340, rectH || 400);

        if (Math.abs(clamped.w - lastW) < 2 && Math.abs(clamped.h - lastH) < 2) {
          return;
        }

        burstCount++;
        if (burstCount > 18) {
          stoppedByCircuitBreaker = true;
          addLog('warn', 'popup.resize', 'Circuit breaker auto-sizing aktif (mencegah loop ukuran).');
          return;
        }
        if (!burstResetTimer) {
          burstResetTimer = setTimeout(function () {
            burstCount = 0;
            burstResetTimer = null;
          }, 800);
        }

        lastW = clamped.w;
        lastH = clamped.h;
        elPopupFrame.style.width = clamped.w + 'px';
        elPopupFrame.style.height = clamped.h + 'px';
        elPopupDims.textContent = clamped.w + ' × ' + clamped.h + ' px';
      } catch (err) {
        // ignore detached frame
      }
    }

    function scheduleMeasure() {
      if (stoppedByCircuitBreaker || isPointerDownInPopup) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        requestAnimationFrame(measureAndApply);
      }, 45);
    }

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleMeasure);
      ro.observe(doc.documentElement);
      if (doc.body) ro.observe(doc.body);
    }

    let mo = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(scheduleMeasure);
      mo.observe(doc.body || doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true
      });
    }

    if (win) {
      win.addEventListener('resize', scheduleMeasure);
    }

    scheduleMeasure();

    state.popupObserverTeardown = function () {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (burstResetTimer) clearTimeout(burstResetTimer);
      if (ro) ro.disconnect();
      if (mo) mo.disconnect();
      doc.removeEventListener('pointerdown', onPopupPointerDown, { capture: true });
      doc.removeEventListener('pointerup', onPopupPointerUp, { capture: true });
      doc.removeEventListener('pointercancel', onPopupPointerUp, { capture: true });
      if (win) {
        win.removeEventListener('resize', scheduleMeasure);
        win.removeEventListener('blur', onPopupWinBlur);
      }
    };
  }

  async function loadPopupContent() {
    clearPopupObservers();
    elPopupErrorBox.classList.add('is-hidden');
    elPopupFrame.style.display = 'block';
    elPopupFrame.style.width = '';
    elPopupFrame.style.height = '';
    elPopupDims.textContent = '340 × 410 px';

    try {
      if (elPopupFrame.contentWindow) {
        for (const e of Array.from(state.storageListeners)) {
          if (e.win === elPopupFrame.contentWindow) state.storageListeners.delete(e);
        }
        for (const e of Array.from(state.runtimeMessageListeners)) {
          if (e.win === elPopupFrame.contentWindow) state.runtimeMessageListeners.delete(e);
        }
      }
    } catch (err) {
      // ignore
    }

    const popupFile = (state.manifest && state.manifest.action && state.manifest.action.default_popup) || 'popup.html';
    const myGen = state.loadGeneration;
    const myPopupSeq = ++state.popupLoadSeq;
    const targetUrl = './' + state.folder + '/' + popupFile.replace(/^\/+/, '');
    elPopupTitleMeta.textContent = (state.manifest && state.manifest.name) || state.folder;

    try {
      const res = await fetch(targetUrl + '?_ts=' + Date.now(), { cache: 'no-store' });
      if (myGen !== state.loadGeneration || myPopupSeq !== state.popupLoadSeq || !state.popupOpen) return;
      if (!res.ok) throw new Error('HTTP ' + res.status + ' — file tidak ditemukan');
      const html = await res.text();
      if (myGen !== state.loadGeneration || myPopupSeq !== state.popupLoadSeq || !state.popupOpen) return;

      elPopupFrame.onload = function () {
        if (myGen !== state.loadGeneration || myPopupSeq !== state.popupLoadSeq || !state.popupOpen) return;
        attachPopupAutoSizer();
      };
      elPopupFrame.srcdoc = buildInjectedExtensionHtml(html, state.folder, 'popup', null, myGen, popupFile);
    } catch (err) {
      if (myPopupSeq !== state.popupLoadSeq) return;
      elPopupFrame.onload = null;
      elPopupFrame.srcdoc = '';
      elPopupFrame.style.display = 'none';
      elPopupErrorText.textContent = 'Pastikan ' + targetUrl + ' tersedia (' + err.message + ').';
      elPopupErrorBox.classList.remove('is-hidden');
      addLog('error', 'popup', 'Gagal memuat ' + targetUrl);
    }
  }

  function openPopup() {
    elDragShield.classList.remove('is-active');
    state.popupLastQuerySig = '';
    state.popupOpenGuardUntil = Date.now() + 180;
    state.popupOpen = true;
    elPopupPopover.classList.add('is-open');
    elExtIconBtn.classList.add('is-open');
    elExtIconBtn.setAttribute('aria-expanded', 'true');
    addLog('tabs', 'popup', 'Membuka popup ekstensi (' + state.folder + ')');
    loadPopupContent();
  }

  function closePopup(reason) {
    const wasOpen = state.popupOpen;
    state.popupOpen = false;
    state.popupOpenGuardUntil = 0;
    state.popupLoadSeq++;
    state.popupLastQuerySig = '';
    elPopupPopover.classList.remove('is-open');
    elExtIconBtn.classList.remove('is-open');
    elExtIconBtn.setAttribute('aria-expanded', 'false');
    clearPopupObservers();
    elPopupFrame.onload = null;
    try {
      if (elPopupFrame.contentWindow) {
        for (const e of Array.from(state.storageListeners)) {
          if (e.win === elPopupFrame.contentWindow) state.storageListeners.delete(e);
        }
        for (const e of Array.from(state.runtimeMessageListeners)) {
          if (e.win === elPopupFrame.contentWindow) state.runtimeMessageListeners.delete(e);
        }
      }
    } catch (err) {
      // ignore
    }
    elPopupFrame.srcdoc = '';
    elPopupFrame.style.width = '';
    elPopupFrame.style.height = '';
    if (wasOpen && reason) {
      addLog('tabs', 'popup', 'Popup ditutup (' + reason + ')');
    }
  }

  function togglePopup() {
    if (state.popupOpen) closePopup();
    else openPopup();
  }

  /* ==================== SIDE PANEL & FLOATING MINI WINDOW ==================== */
  async function loadSidePanelContent() {
    const panelPath =
      state.sidePanelConfig.path ||
      (state.manifest && state.manifest.side_panel && state.manifest.side_panel.default_path) ||
      '';

    if (!panelPath) {
      elSidePanelFrame.classList.add('is-hidden');
      elSidePanelFrame.style.display = 'none';
      elSidePanelEmpty.style.display = 'block';
      elSidePanelTitleText.textContent = 'Side Panel';
      return;
    }

    elSidePanelEmpty.style.display = 'none';
    elSidePanelFrame.classList.remove('is-hidden');
    elSidePanelFrame.style.display = 'block';
    const clean = panelPath.replace(/^\/+/, '');
    elSidePanelTitleText.textContent = ((state.manifest && state.manifest.name) || 'Side Panel') + ' — ' + clean;
    const myGen = state.loadGeneration;
    try {
      const res = await fetch('./' + state.folder + '/' + clean + '?_ts=' + Date.now(), { cache: 'no-store' });
      if (myGen !== state.loadGeneration) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      if (myGen !== state.loadGeneration) return;
      elSidePanelFrame.srcdoc = buildInjectedExtensionHtml(html, state.folder, 'side_panel', null, myGen, clean);
    } catch (err) {
      elSidePanelFrame.srcdoc = '<body style="padding:16px;font-family:sans-serif;color:#ef4444;">Gagal memuat ' + escapeHtml(clean) + '</body>';
    }
  }

  function setSidePanelOpen(open) {
    state.sidePanelOpen = Boolean(open);
    elSidePanelDrawer.classList.toggle('is-open', state.sidePanelOpen);
    elSidePanelResizer.classList.toggle('is-open', state.sidePanelOpen);
    elToggleSidePanelBtn.classList.toggle('is-active', state.sidePanelOpen);
    if (state.sidePanelOpen) {
      loadSidePanelContent();
    }
  }

  async function createMiniWindow(opts, folder) {
    const winId = state.nextWinId++;
    const rawUrl = String((opts && opts.url) || NEWTAB_URL);
    const w = Math.max(280, Math.min(720, Number(opts && opts.width) || 440));
    const h = Math.max(200, Math.min(620, Number(opts && opts.height) || 480));

    const box = document.createElement('div');
    box.className = 'mini-window';
    box.style.width = w + 'px';
    box.style.height = h + 'px';

    const vpRect = elViewportStage.getBoundingClientRect();
    const initLeft = Math.max(8, Math.min(Math.max(8, vpRect.width - w - 8), Number(opts && opts.left) || 48));
    const initTop = Math.max(8, Math.min(Math.max(8, vpRect.height - h - 8), Number(opts && opts.top) || 32));
    box.style.left = initLeft + 'px';
    box.style.top = initTop + 'px';

    const bar = document.createElement('div');
    bar.className = 'mini-win-bar';
    const title = document.createElement('span');
    title.className = 'mini-win-title';
    title.textContent = rawUrl;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tab-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeMiniWindow(winId);
    });
    bar.appendChild(title);
    bar.appendChild(closeBtn);

    const iframe = document.createElement('iframe');
    iframe.className = 'mini-win-iframe';
    iframe.title = 'Mini Window #' + winId;

    box.appendChild(bar);
    box.appendChild(iframe);
    elViewportStage.appendChild(box);

    // Draggable clamped inside viewport
    bar.addEventListener('mousedown', function (e) {
      if (e.target === closeBtn) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(box.style.left) || 0;
      const origTop = parseFloat(box.style.top) || 0;
      elDragShield.classList.add('is-active');

      function onMove(ev) {
        const rect = elViewportStage.getBoundingClientRect();
        const maxX = Math.max(8, rect.width - box.offsetWidth - 8);
        const maxY = Math.max(8, rect.height - box.offsetHeight - 8);
        const nx = Math.max(8, Math.min(maxX, origLeft + (ev.clientX - startX)));
        const ny = Math.max(8, Math.min(maxY, origTop + (ev.clientY - startY)));
        box.style.left = nx + 'px';
        box.style.top = ny + 'px';
      }

      function onUp() {
        elDragShield.classList.remove('is-active');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('blur', onUp);
      }

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      window.addEventListener('blur', onUp);
    });

    const winObj = { id: winId, el: box, iframe: iframe, url: rawUrl };
    state.miniWindows.set(winId, winObj);

    const info = classifyUrl(normalizeInputUrl(rawUrl));
    if (info.kind === 'extension') {
      try {
        const res = await fetch('./' + folder + '/' + info.filePath + '?_ts=' + Date.now(), { cache: 'no-store' });
        if (res.ok) {
          const html = await res.text();
          iframe.srcdoc = buildInjectedExtensionHtml(html, folder, 'mini_window', null, state.loadGeneration, info.filePath + (info.query || ''));
          title.textContent = info.title;
        }
      } catch (err) {
        iframe.srcdoc = '<body style="padding:16px;font-family:sans-serif;">Gagal memuat ' + escapeHtml(info.filePath) + '</body>';
      }
    } else if (info.kind === 'target-web') {
      iframe.srcdoc = buildTargetWebHtml();
    } else {
      iframe.src = normalizeInputUrl(rawUrl);
    }

    return { id: winId, type: 'popup', width: w, height: h };
  }

  function closeMiniWindow(winId) {
    const w = state.miniWindows.get(winId);
    if (!w) return;
    w.el.remove();
    state.miniWindows.delete(winId);
  }

  /* ==================== DEVTOOLS INSPECTOR & PRE-FLIGHT CHECK ==================== */
  function setDevtoolsOpen(open) {
    state.devtoolsOpen = Boolean(open);
    elDevtoolsDrawer.classList.toggle('is-open', state.devtoolsOpen);
    elDevtoolsResizer.classList.toggle('is-open', state.devtoolsOpen);
    elToggleDevtoolsBtn.classList.toggle('is-active', state.devtoolsOpen);
  }

  function setDevtoolsTab(tab) {
    state.devtoolsTab = tab;
    const map = {
      console: [elDtTabConsole, elDtPaneConsole],
      storage: [elDtTabStorage, elDtPaneStorage],
      manifest: [elDtTabManifest, elDtPaneManifest]
    };
    for (const [k, pair] of Object.entries(map)) {
      const active = k === tab;
      pair[0].classList.toggle('is-active', active);
      pair[0].setAttribute('aria-selected', String(active));
      pair[1].classList.toggle('is-active', active);
    }
    if (tab === 'storage') renderStorageInspector();
  }

  async function runPreFlightCspCheck(folder, manifest) {
    const items = [];
    if (!manifest) {
      items.push({ cls: 'is-fail', text: 'manifest.json gagal dimuat atau format JSON tidak valid.' });
      renderPreFlight(items);
      return;
    }

    if (manifest.manifest_version === 3) {
      items.push({ cls: 'is-pass', text: 'Manifest V3 valid (manifest_version: 3).' });
    } else {
      items.push({ cls: 'is-fail', text: 'Bukan Manifest V3 (terdeteksi MV' + (manifest.manifest_version || '?') + ').' });
    }

    const hostPerms = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
    if (hostPerms.includes('<all_urls>') || hostPerms.includes('*://*/*')) {
      items.push({ cls: 'is-warn', text: 'host_permissions mencakup semua URL (<all_urls> / *://*/*) — tinjau kebutuhan izin.' });
    } else if (hostPerms.length > 0) {
      items.push({ cls: 'is-pass', text: 'host_permissions spesifik: ' + hostPerms.join(', ') });
    } else {
      items.push({ cls: 'is-pass', text: 'Tidak ada host_permissions eksternal berisiko.' });
    }

    const htmlTargets = [];
    if (manifest.action && manifest.action.default_popup) htmlTargets.push(manifest.action.default_popup);
    if (manifest.options_page) htmlTargets.push(manifest.options_page);
    if (manifest.side_panel && manifest.side_panel.default_path) htmlTargets.push(manifest.side_panel.default_path);

    for (const htmlFile of htmlTargets) {
      const clean = String(htmlFile).replace(/^\/+/, '');
      try {
        const res = await fetch('./' + folder + '/' + clean + '?_ts=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) {
          items.push({ cls: 'is-fail', text: 'File ' + clean + ' tidak ditemukan (HTTP ' + res.status + ').' });
          continue;
        }
        const raw = await res.text();
        const hasInlineScript = /<script(?![^>]*\bsrc=)[^>]*>/i.test(raw);
        const hasInlineHandler = /\son[a-z]+\s*=/i.test(raw);
        if (hasInlineScript || hasInlineHandler) {
          items.push({ cls: 'is-fail', text: 'Pelanggaran CSP MV3 di ' + clean + ': ditemukan inline <script> atau atribut on*=.' });
        } else {
          items.push({ cls: 'is-pass', text: 'CSP MV3 bersih pada ' + clean + ' (tanpa inline script / on*=).' });
        }
      } catch (err) {
        items.push({ cls: 'is-fail', text: 'Gagal memeriksa ' + clean + ': ' + err.message });
      }
    }

    renderPreFlight(items);
  }

  function renderPreFlight(items) {
    const failCount = items.filter((i) => i.cls === 'is-fail').length;
    const warnCount = items.filter((i) => i.cls === 'is-warn').length;
    elPreflightBadge.textContent = failCount > 0 ? failCount + ' Fail' : warnCount > 0 ? warnCount + ' Warn' : 'CSP OK';
    elPreflightList.replaceChildren();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'preflight-item ' + item.cls;
      li.textContent = item.text;
      elPreflightList.appendChild(li);
    }
  }

  /* ==================== MANIFEST, ICON & SERVICE WORKER LOADER ==================== */
  function renderActionIconFromPath(src) {
    const img = document.createElement('img');
    img.className = 'ext-icon-img';
    img.alt = 'Extension Icon';
    img.src = src + '?_ts=' + Date.now();
    img.onerror = function () {
      renderFallbackPuzzleIcon();
    };
    elExtIconSlot.replaceChildren(img);
  }

  function renderFallbackPuzzleIcon() {
    elExtIconSlot.innerHTML =
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/>' +
      '</svg>';
  }

  function renderActionButton() {
    const name = (state.manifest && state.manifest.name) || state.folder;
    const ver = (state.manifest && state.manifest.version) ? ' v' + state.manifest.version : '';
    const customTitle = state.actionState.title || (state.manifest && state.manifest.action && state.manifest.action.default_title);
    elExtIconBtn.title = (customTitle || name) + ver + ' (Ctrl+Shift+E)';

    const badge = state.actionState.badgeText || '';
    elExtActionBadge.textContent = badge;
    elExtActionBadge.style.backgroundColor = state.actionState.badgeColor || '#10b981';
    elExtActionBadge.style.color = state.actionState.badgeTextColor || '#ffffff';
    elExtActionBadge.classList.toggle('is-hidden', !badge);
  }

  async function bootBackgroundServiceWorker(folder, manifest, myGen) {
    const swPath = manifest && manifest.background && manifest.background.service_worker;
    if (!swPath) {
      state.workerInfo = { active: false, path: '', status: 'Tidak ada service_worker di manifest.json' };
      elWorkerStatusBadge.textContent = 'None';
      elWorkerDetails.textContent = state.workerInfo.status;
      return;
    }
    const cleanSw = String(swPath).replace(/^\/+/, '');
    try {
      const res = await fetch('./' + folder + '/' + cleanSw + '?_ts=' + Date.now(), { cache: 'no-store' });
      if (myGen !== state.loadGeneration) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const code = await res.text();
      if (myGen !== state.loadGeneration) return;
      const swChrome = createChromeApi(folder, 'service_worker', window, null, myGen);
      const runner = new Function('chrome', 'self', code);
      runner(swChrome, window);
      state.workerInfo = { active: true, path: cleanSw, status: 'Aktif (' + cleanSw + ')' };
      elWorkerStatusBadge.textContent = 'Running';
      elWorkerDetails.textContent = 'Background Service Worker aktif: ' + cleanSw;
      addLog('tabs', 'service_worker', 'Service worker dimuat: ' + cleanSw);
    } catch (err) {
      state.workerInfo = { active: false, path: cleanSw, status: 'Gagal: ' + err.message };
      elWorkerStatusBadge.textContent = 'Error';
      elWorkerDetails.textContent = state.workerInfo.status;
      addLog('error', 'service_worker', 'Gagal memuat ' + cleanSw + ': ' + err.message);
    }
  }

  async function loadI18nMessages(folder, manifest, myGen) {
    const locale = (manifest && manifest.default_locale) || '';
    if (!locale) {
      state.i18nMessages = null;
      return;
    }
    try {
      const res = await fetch('./' + folder + '/_locales/' + locale + '/messages.json?_ts=' + Date.now(), { cache: 'no-store' });
      if (myGen !== state.loadGeneration) return;
      if (res.ok) state.i18nMessages = await res.json();
    } catch (err) {
      state.i18nMessages = null;
    }
  }

  function teardownExtensionRuntime() {
    state.loadGeneration++;
    for (const a of state.alarms.values()) {
      clearTimeout(a.timerId);
      clearInterval(a.intervalId);
    }
    state.alarms.clear();
    state.alarmListeners.clear();
    state.storageListeners.clear();
    state.runtimeMessageListeners.clear();
    state.tabMessageListeners.clear();
    state.notificationListeners.clear();
    state.actionState = { badgeText: '', badgeColor: '#10b981', badgeTextColor: '#ffffff', title: '' };
  }

  async function loadExtension(rawFolder) {
    const folder = sanitizeFolder(rawFolder);
    state.folder = folder;
    elFolderInput.value = folder;
    teardownExtensionRuntime();
    const myGen = state.loadGeneration;

    try {
      const res = await fetch('./' + folder + '/manifest.json?_ts=' + Date.now(), { cache: 'no-store' });
      if (myGen !== state.loadGeneration) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (myGen !== state.loadGeneration) return;
      state.manifest = json;

      const name = json.name || folder;
      const ver = json.version ? 'v' + json.version : 'MV' + (json.manifest_version || 3);
      elManifestPill.textContent = name + ' · ' + ver;
      elManifestPill.classList.remove('is-error');
      elManifestJsonView.textContent = safeJsonStringify(json);

      state.permissionsGranted = new Set(Array.isArray(json.permissions) ? json.permissions : []);

      const iconsObj = json.icons || (json.action && json.action.default_icon) || {};
      const iconPath = iconsObj['128'] || iconsObj['48'] || iconsObj['32'] || iconsObj['16'] || (typeof iconsObj === 'string' ? iconsObj : '');
      if (iconPath) {
        renderActionIconFromPath('./' + folder + '/' + String(iconPath).replace(/^\/+/, ''));
      } else {
        renderFallbackPuzzleIcon();
      }

      renderActionButton();
      runPreFlightCspCheck(folder, json);
      await loadI18nMessages(folder, json, myGen);
      await bootBackgroundServiceWorker(folder, json, myGen);
    } catch (err) {
      if (myGen !== state.loadGeneration) return;
      state.manifest = null;
      elManifestPill.textContent = 'manifest.json tidak ada';
      elManifestPill.classList.add('is-error');
      elManifestJsonView.textContent = '';
      renderFallbackPuzzleIcon();
      renderActionButton();
      runPreFlightCspCheck(folder, null);
      addLog('warn', 'manifest', 'Gagal membaca ./' + folder + '/manifest.json (' + err.message + ')');
    }

    renderStorageInspector();
    for (const tab of state.tabs) {
      reloadSingleTab(tab.id);
    }
    if (state.popupOpen) {
      loadPopupContent();
    }
    if (state.sidePanelOpen) {
      loadSidePanelContent();
    }
  }

  /* ==================== RESIZERS (SIDE PANEL & DEVTOOLS) WITH DRAG-SHIELD ==================== */
  function bindSidePanelResizer() {
    elSidePanelResizer.addEventListener('mousedown', function (e) {
      e.preventDefault();
      const startX = e.clientX;
      const startW = elSidePanelDrawer.offsetWidth;
      elSidePanelResizer.classList.add('is-dragging');
      elDragShield.style.cursor = 'col-resize';
      elDragShield.classList.add('is-active');

      function onMove(ev) {
        const nextW = Math.max(240, Math.min(560, startW - (ev.clientX - startX)));
        elSidePanelDrawer.style.width = nextW + 'px';
      }
      function onUp() {
        elSidePanelResizer.classList.remove('is-dragging');
        elDragShield.classList.remove('is-active');
        elDragShield.style.cursor = 'grabbing';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('blur', onUp);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      window.addEventListener('blur', onUp);
    });
  }

  function bindDevtoolsResizer() {
    elDevtoolsResizer.addEventListener('mousedown', function (e) {
      e.preventDefault();
      const startY = e.clientY;
      const startH = elDevtoolsDrawer.offsetHeight;
      elDevtoolsResizer.classList.add('is-dragging');
      elDragShield.style.cursor = 'row-resize';
      elDragShield.classList.add('is-active');

      function onMove(ev) {
        const maxH = Math.round(window.innerHeight * 0.6);
        const nextH = Math.max(120, Math.min(maxH, startH - (ev.clientY - startY)));
        elDevtoolsDrawer.style.height = nextH + 'px';
      }
      function onUp() {
        elDevtoolsResizer.classList.remove('is-dragging');
        elDragShield.classList.remove('is-active');
        elDragShield.style.cursor = 'grabbing';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('blur', onUp);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      window.addEventListener('blur', onUp);
    });
  }

  /* ==================== EXPOSED WORKBENCH BRIDGE ==================== */
  window.__CHROME_WORKBENCH__ = {
    createChromeApi: createChromeApi,
    navigateActiveTab: function (url) {
      const active = getActiveTab();
      if (active) navigateTab(active.id, url, true);
    },
    handleWindowOpen: function (url, folder) {
      const clean = String(url || '').trim();
      if (/^https?:\/\//i.test(clean) && !INTERNAL_TARGET_ALIASES.some((a) => clean.toLowerCase().startsWith(a))) {
        createBrowserTab(clean, true);
        return null;
      }
      createMiniWindow({ url: clean }, folder || state.folder);
      return null;
    },
    handleExtensionLinkClick: function (href, target) {
      const clean = String(href || '').trim();
      if (!clean) return false;
      if (/^https?:\/\//i.test(clean) && target === '_blank') {
        createBrowserTab(clean, true);
        return true;
      }
      const basePrefix = new URL('./' + state.folder + '/', window.location.href).href;
      const relClean = clean.indexOf(basePrefix) === 0 ? clean.slice(basePrefix.length) : clean.replace(/^\.?\//, '');
      if (relClean.includes('options.html')) {
        openExtensionPageTab(relClean);
        closePopup();
        return true;
      }
      if (relClean.includes('popup.html')) {
        openPopup();
        return true;
      }
      return false;
    },
    notifyFilePickerStart: function () {
      state.filePickerGuardUntil = Date.now() + 8000;
    },
    notifyOutsidePopupInteraction: function () {
      if (!state.popupOpen) return;
      if (Date.now() < state.filePickerGuardUntil) return;
      if (Date.now() < state.popupOpenGuardUntil) return;
      closePopup('klik di luar area popup');
    },
    closePopupOnEscape: function () {
      if (state.popupOpen) closePopup('tombol Escape');
    },
    reportPopupDiag: function (kind, data) {
      const cleanKind = String(kind || 'diag');
      let level = 'message';
      let summary;
      if (cleanKind === 'readyState') {
        summary = 'Popup lifecycle: ' + (data && data.phase ? data.phase : '?') + ' (readyState=' + (data && data.readyState ? data.readyState : '?') + ')';
      } else if (cleanKind.indexOf('fetch.') === 0) {
        if (cleanKind === 'fetch.timeout' || cleanKind === 'fetch.error') level = 'warn';
        summary = 'Popup ' + cleanKind + ': ' + (data && data.url ? data.url : '?') +
          (data && data.status ? ' [' + data.status + ']' : '') +
          (data && data.ms !== undefined ? ' (' + data.ms + 'ms)' : '');
      } else {
        summary = 'Popup ' + cleanKind + ': #' + (data && data.id ? data.id : '?') + (data && data.disabled ? ' [disabled]' : '');
      }
      addLog(level, 'popup.' + cleanKind, summary, data);
    },
    reportError: function (ctx, message, source) {
      addLog('error', String(ctx || 'extension'), String(message || 'Error'), source ? { source: source } : undefined);
    }
  };

  /* ==================== EVENT BINDINGS ==================== */
  elFolderForm.addEventListener('submit', function (e) {
    e.preventDefault();
    addLog('tabs', 'workbench', 'Memuat ekstensi dari ./' + sanitizeFolder(elFolderInput.value));
    loadExtension(elFolderInput.value);
  });

  elNewTabBtn.addEventListener('click', function () {
    createBrowserTab(NEWTAB_URL, true);
  });

  elNavBackBtn.addEventListener('click', function () {
    const active = getActiveTab();
    if (!active || active.historyIdx <= 0) return;
    active.historyIdx--;
    active.url = active.history[active.historyIdx];
    renderTabContent(active);
  });

  elNavForwardBtn.addEventListener('click', function () {
    const active = getActiveTab();
    if (!active || active.historyIdx >= active.history.length - 1) return;
    active.historyIdx++;
    active.url = active.history[active.historyIdx];
    renderTabContent(active);
  });

  // Unified Reload button: cleanly reloads extension + active tab without duplicate listeners
  elNavReloadBtn.addEventListener('click', function () {
    addLog('tabs', 'reload', 'Muat ulang terpadu tab aktif & ekstensi (gen #' + (state.loadGeneration + 1) + ')');
    loadExtension(state.folder);
  });

  elOmniboxForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const active = getActiveTab();
    if (active) navigateTab(active.id, elOmniboxInput.value, true);
  });

  elExtIconBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    togglePopup();
  });

  elToggleSidePanelBtn.addEventListener('click', function () {
    setSidePanelOpen(!state.sidePanelOpen);
  });

  elCloseSidePanelBtn.addEventListener('click', function () {
    setSidePanelOpen(false);
  });

  elToggleDevtoolsBtn.addEventListener('click', function () {
    setDevtoolsOpen(!state.devtoolsOpen);
  });

  elCloseDevtoolsBtn.addEventListener('click', function () {
    setDevtoolsOpen(false);
  });

  elDtTabConsole.addEventListener('click', function () { setDevtoolsTab('console'); });
  elDtTabStorage.addEventListener('click', function () { setDevtoolsTab('storage'); });
  elDtTabManifest.addEventListener('click', function () { setDevtoolsTab('manifest'); });

  elCopyAllLogsBtn.addEventListener('click', async function () {
    if (state.logs.length === 0) {
      setTempCopyFeedback(elCopyAllLogsBtn, 'Log Kosong', 'Copy All Log', false);
      return;
    }
    const ok = await copyTextSafe(formatLogsForCopy());
    setTempCopyFeedback(elCopyAllLogsBtn, ok ? 'Tersalin ✓' : 'Gagal Salin', 'Copy All Log', ok);
  });

  elLogList.addEventListener('click', async function (e) {
    const copyBtn = e.target && e.target.closest ? e.target.closest('button.log-copy-btn[data-copy-log-idx]') : null;
    if (!copyBtn) return;
    const idx = Number(copyBtn.getAttribute('data-copy-log-idx'));
    const entry = Number.isInteger(idx) && state.logs[idx];
    if (!entry || entry.payload === undefined) return;
    const ok = await copyTextSafe(safeJsonStringify(entry.payload));
    setTempCopyFeedback(copyBtn, ok ? 'Tersalin ✓' : 'Gagal', 'Copy', ok);
  });

  elClearLogsBtn.addEventListener('click', function () {
    state.logs = [];
    renderLogs();
  });

  elDragShield.addEventListener('mouseup', function () {
    elDragShield.classList.remove('is-active');
  });

  elResetStorageBtn.addEventListener('click', function () {
    state.localMemoryFallback.delete(getLocalStoreKey(state.folder));
    try {
      window.localStorage.removeItem(getLocalStoreKey(state.folder));
      window.localStorage.removeItem('tpm_smart_checklist_v1_state');
    } catch (err) {
      // ignore
    }
    state.sessionStorageMap = {};
    renderStorageInspector();
    addLog('storage', 'reset', 'Storage local & session untuk "' + state.folder + '" direset.');
    loadExtension(state.folder);
  });

  // OS File Picker Guard + Outside Click Dismissal (parent DOM + child iframes)
  window.addEventListener('focus', function () {
    if (state.filePickerGuardUntil > Date.now()) {
      state.filePickerGuardUntil = Date.now() + 900;
    }
  });

  window.addEventListener('blur', function () {
    setTimeout(function () {
      if (!state.popupOpen) return;
      if (Date.now() < state.filePickerGuardUntil) return;
      if (Date.now() < state.popupOpenGuardUntil) return;
      const activeEl = document.activeElement;
      if (activeEl && activeEl.tagName === 'IFRAME' && activeEl !== elPopupFrame) {
        closePopup('klik di dalam frame lain');
      }
    }, 0);
  });

  function handleParentOutsidePointer(e) {
    if (state.popupOpen) {
      if (Date.now() < state.filePickerGuardUntil) return;
      if (Date.now() < state.popupOpenGuardUntil) return;
      if (!elPopupPopover.contains(e.target) && !elExtIconBtn.contains(e.target)) {
        closePopup('klik di luar area popup');
      }
    }
  }

  document.addEventListener('pointerdown', handleParentOutsidePointer, true);
  document.addEventListener('mousedown', handleParentOutsidePointer, true);

  // Keyboard Shortcuts: Ctrl+Shift+E toggles Extension Popup, Escape closes Popup
  window.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && String(e.key).toLowerCase() === 'e') {
      e.preventDefault();
      togglePopup();
      return;
    }
    if (e.key === 'Escape') {
      if (state.popupOpen) closePopup('tombol Escape');
    }
  });

  bindSidePanelResizer();
  bindDevtoolsResizer();

  // Boot Workbench with Target Web Tab
  createBrowserTab(INTERNAL_TARGET_URL, true);
  renderLogs();
  loadExtension(elFolderInput.value);
})();
