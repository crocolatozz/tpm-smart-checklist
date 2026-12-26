import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const source = fs.readFileSync(new URL('../tpm-smart-checklist/content.js', import.meta.url), 'utf8');
const RUN = 'B-02-U-GA101A';
const STOP = 'B-02-U-GA101B';
const IGNORED = 'B-02-U-GA102A';
const NEXT = { 'bg-dark': 'bg-success', 'bg-success': 'bg-danger', 'bg-danger': 'bg-dark' };

const rowHtml = ([tag, task, state = 'bg-dark', shift = 'morning_shift'], i) =>
  `<tr data-task-id="${i}_${shift}"><td>${tag}</td><td class="task-column"><div class="fw-bold">${task}</div></td>` +
  `<td><input type="checkbox" id="is_executed_${i}" class="${state}"></td></tr>`;

// onClick(checkbox, advance) lets a test replace how the web reacts to a click.
function openPage(rows, onClick = (box, advance) => advance(box)) {
  const { window } = new JSDOM(
    `<div class="card-header"><h4>TPM Execution LAPANGAN 1</h4></div><table>${rows.map(rowHtml).join('')}</table>`,
    { runScripts: 'outside-only' }
  );
  const { document } = window;
  window.CSS = { escape: (s) => s };
  let listener;
  window.chrome = { runtime: { sendMessage() {}, onMessage: { addListener: (f) => { listener = f; } } } };
  document.addEventListener('click', (e) => {
    if (e.target.matches('input[id^="is_executed_"]')) {
      onClick(e.target, (box) => { box.className = NEXT[box.className]; });
    }
  });
  window.eval(source);
  const send = (action, payload = {}) => new Promise((resolve) => listener({ action, payload }, {}, resolve));
  const states = () => [...document.querySelectorAll('input[id^="is_executed_"]')].map((b) => b.className);
  const modal = () => document.getElementById('tpm-smart-checklist-modal-host')?.shadowRoot.querySelector('.tpm-modal');
  return { window, document, send, states, modal };
}

const payload = {
  equipmentMap: { [RUN]: 'RUNNING', [STOP]: 'STANDBY', [IGNORED]: 'IGNORE' },
  skipRunningKeywords: ['Putar poros'],
  skipStandbyKeywords: ['Kelainan suara'],
  scheduleFilter: 'morning_shift',
  clickDelayMs: 0
};

async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail('kondisi tidak tercapai dalam 5 detik');
}

const clickButton = (modal, text) =>
  [...modal.querySelectorAll('button')].find((b) => b.textContent.includes(text)).click();

test('aturan Executed / Not Executed mengikuti status unit dan kata kunci', async () => {
  const page = openPage([
    [RUN, 'Oil cup'], [RUN, 'Putar poros'], [RUN, 'Kelainan suara'],
    [STOP, 'Oil cup'], [STOP, 'Putar poros'], [STOP, 'Kelainan suara'],
    [IGNORED, 'Oil cup'], [RUN, 'Oil cup', 'bg-dark', 'night_shift']
  ]);
  const res = await page.send('SCR_EXECUTE', payload);
  assert.deepEqual(page.states(), [
    'bg-success', 'bg-danger', 'bg-success',
    'bg-success', 'bg-success', 'bg-danger',
    'bg-dark', 'bg-dark'
  ]);
  assert.equal(res.setToExecuted, 4);
  assert.equal(res.setToNotExecuted, 2);
  assert.equal(res.failedCount, 0);
  assert.equal(res.unknownCount, 0);
});

test('isian lama disesuaikan dengan data status unit', async () => {
  const page = openPage([
    [RUN, 'Oil cup', 'bg-danger'], [RUN, 'Putar poros', 'bg-success'], [RUN, 'Oil cup', 'bg-success']
  ]);
  const res = await page.send('SCR_EXECUTE', payload);
  assert.deepEqual(page.states(), ['bg-success', 'bg-danger', 'bg-success']);
  assert.equal(res.alreadySet, 1);
});

test('dry run tidak mengubah checkbox', async () => {
  const page = openPage([[RUN, 'Oil cup'], [RUN, 'Putar poros']]);
  await page.send('SCR_DRY_RUN', payload);
  assert.deepEqual(page.states(), ['bg-dark', 'bg-dark']);
});

test('klik yang tidak berefek dilaporkan gagal, bukan sukses', async () => {
  const page = openPage([[RUN, 'Oil cup'], [STOP, 'Oil cup']], (box, advance) => {
    if (box.id !== 'is_executed_1') advance(box);
  });
  const res = await page.send('SCR_EXECUTE', payload);
  assert.equal(res.setToExecuted, 1);
  assert.equal(res.failedCount, 1);
  assert.deepEqual([...res.failedTags], [STOP]);
  assert.equal(res.remainingUnset, 0, 'baris gagal tidak dihitung dua kali');
});

test('web yang lambat memperbarui status tidak dianggap gagal', async () => {
  const page = openPage([[RUN, 'Oil cup']], (box, advance) => setTimeout(() => advance(box), 600));
  const res = await page.send('SCR_EXECUTE', payload);
  assert.equal(res.failedCount, 0);
  assert.equal(res.setToExecuted, 1);
});

test('tabel yang digambar ulang setelah klik tetap terisi benar', async () => {
  const page = openPage([[RUN, 'Putar poros'], [RUN, 'Oil cup']], (box, advance) => {
    advance(box);
    const table = box.closest('table');
    table.innerHTML = String(table.innerHTML);
  });
  const res = await page.send('SCR_EXECUTE', payload);
  assert.deepEqual(page.states(), ['bg-danger', 'bg-success']);
  assert.equal(res.failedCount, 0);
});

test('unit yang belum terdaftar disebutkan jika masih Unset', async () => {
  const page = openPage([['B-02-U-GA999X', 'Oil cup'], ['B-02-U-GA998X', 'Oil cup', 'bg-success']]);
  const res = await page.send('SCR_EXECUTE', payload);
  assert.equal(res.unknownCount, 1);
  assert.deepEqual([...res.unknownTags], ['B-02-U-GA999X']);
  assert.deepEqual(page.states(), ['bg-dark', 'bg-success']);
});

test('jendela hasil menyebut baris gagal dan unit belum terdaftar', async () => {
  const page = openPage([[RUN, 'Oil cup'], ['B-02-U-GA999X', 'Oil cup']], () => {});
  await page.send('SCR_START_WORKFLOW', { ...payload, dataSyncedLabel: '17 Des 2026 08:00', dataStale: true });
  assert.match(page.modal().textContent, /17 Des 2026 08:00/);
  assert.match(page.modal().textContent, /Gagal mengambil data terbaru/);
  clickButton(page.modal(), 'Ya, Jalankan');
  await until(() => /ada baris yang gagal/.test(page.modal().textContent));
  assert.match(page.modal().textContent, new RegExp('1 baris gagal diubah.*' + RUN));
  assert.match(page.modal().textContent, /di luar daftar Operator 1: B-02-U-GA999X/);
  assert.match(page.modal().textContent, /Loncat ke Sisa \(2\)/);
});

test('error di tengah proses tampil dan kunci Execute dilepas', async () => {
  const page = openPage([[RUN, 'Oil cup']]);
  await page.send('SCR_START_WORKFLOW', payload);
  const original = page.document.querySelectorAll.bind(page.document);
  page.document.querySelectorAll = (sel) => {
    if (sel === 'tr[data-task-id]') throw new Error('simulasi error');
    return original(sel);
  };
  clickButton(page.modal(), 'Ya, Jalankan');
  await until(() => /Smart Checklist terhenti/.test(page.modal().textContent));
  assert.match(page.modal().textContent, /simulasi error/);
  assert.equal((await page.send('GET_EXECUTION_STATE')).isExecuting, false);
  clickButton(page.modal(), 'Tutup');
  assert.equal(page.modal(), undefined);
});
