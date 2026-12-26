import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync(new URL('../tpm-smart-checklist/popup.html', import.meta.url), 'utf8');
const TAG = 'B-02-U-GA101A';
const PULLED_AT = '2026-12-17T01:00:00.000Z';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { TPMStorage: Storage } = await import('../tpm-smart-checklist/storage.js');

const serverReply = (status) => async (url) =>
  String(url).includes('/config/')
    ? { ok: false, status: 404 }
    : {
        ok: true,
        status: 200,
        json: async () => (status
          ? { documents: [{ name: 'x/equipments/' + TAG, fields: { tag: { stringValue: TAG }, status: { stringValue: status } } }] }
          : {})
      };

function installChrome(store, sent = []) {
  globalThis.chrome = {
    storage: {
      local: {
        get: (key, cb) => cb(structuredClone({ [key]: store[key] })),
        set: (obj, cb) => { Object.assign(store, structuredClone(obj)); cb(); }
      }
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }), sendMessage() {}, onMessage: { addListener() {} } },
    scripting: { executeScript: (_, cb) => cb([]) },
    tabs: {
      query: (_, cb) => cb([{ id: 1, url: 'https://tpm.test/' }]),
      sendMessage: (_, msg, cb) => {
        sent.push(msg);
        cb(msg.action === 'GET_PAGE_CONTEXT'
          ? { isValidPage: true, operatorKey: 'op1', operatorLabel: 'Operator 1', isExecuting: false }
          : { ok: true, isExecuting: false });
      }
    }
  };
}

let loadCount = 0;
async function openPopup({ stored, fetchImpl }) {
  const { window } = new JSDOM(html, { url: 'https://popup.test/' });
  const store = stored ? { tpmConfig: stored } : {};
  const sent = [];
  window.close = () => {};
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.fetch = fetchImpl;
  installChrome(store, sent);
  await import('../tpm-smart-checklist/popup.js?load=' + ++loadCount);
  await wait(20);
  const el = (id) => window.document.getElementById(id);
  return { el, store, workflow: () => sent.find((m) => m.action === 'SCR_START_WORKFLOW') };
}

const synced = (extra) => ({ ...Storage.createDefaultSettings(), lastPullAt: PULLED_AT, ...extra });
const offline = async () => { throw new TypeError('Failed to fetch'); };

test('Execute terkunci jika perangkat belum pernah mengambil data', async () => {
  const p = await openPopup({ fetchImpl: offline });
  assert.equal(p.el('execute-btn').disabled, true);
  assert.equal(p.el('ctx-sync-val').textContent, 'Belum pernah sync');
  assert.match(p.el('execute-guard-hint').textContent, /Belum ada data/);
  assert.equal(p.el('running-count-chip').textContent, '0 RUNNING');
});

test('Execute terbuka setelah pengambilan data pertama berhasil', async () => {
  const p = await openPopup({ fetchImpl: serverReply('STANDBY') });
  assert.equal(p.el('execute-btn').disabled, false);
  assert.equal(p.el('standby-count-chip').textContent, '1 STANDBY');
});

test('gagal sync tetap bisa Execute dengan data lama dan diberi tanda', async () => {
  const p = await openPopup({ stored: synced(), fetchImpl: offline });
  assert.match(p.el('ctx-sync-val').textContent, /^Gagal sync, data 17 Des 2026/);
  p.el('execute-btn').click();
  await wait(20);
  assert.equal(p.workflow().payload.dataStale, true);
});

test('tombol merespons saat sync berjalan dan Execute menunggu data terbaru', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const reply = serverReply('STANDBY');
  const p = await openPopup({ stored: synced(), fetchImpl: async (url) => { await gate; return reply(url); } });

  p.el('theme-toggle-btn').click();
  await wait(20);
  assert.equal(p.store.tpmConfig.theme, 'dark');

  p.el('execute-btn').click();
  await wait(20);
  assert.equal(p.workflow(), undefined, 'belum dikirim sebelum data tiba');
  release();
  await wait(50);
  assert.equal(p.workflow().payload.equipmentMap[TAG], 'STANDBY');
  assert.equal(p.workflow().payload.dataStale, false);
});

test('popup hanya mengambil data satu kali (tanpa polling)', async () => {
  let calls = 0;
  const reply = serverReply('RUNNING');
  await openPopup({ stored: synced(), fetchImpl: (url) => { calls++; return reply(url); } });
  await wait(1500);
  assert.equal(calls, 2, 'satu untuk equipments, satu untuk config');
});

test('lastPullAt tidak terisi oleh server kosong atau pengiriman status', async () => {
  const store = {};
  installChrome(store);
  globalThis.fetch = serverReply(null);
  await Storage.pullFromFirestore({ silent: true });
  assert.equal(store.tpmConfig.lastPullAt, '');
  globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
  await Storage.pushEquipmentStatusToFirestore(TAG, 'STANDBY');
  assert.equal(store.tpmConfig.lastPullAt, '');
  assert.notEqual(store.tpmConfig.lastSyncAt, '');
});
