# TPM Smart Checklist

Ekstensi Chrome (Manifest V3) yang mengisi checklist web TPM Urea 1B secara otomatis berdasarkan status unit dari web Running Status.

## Struktur
- `tpm-smart-checklist/`: ekstensi yang dipasang operator (Load unpacked). Gunakan path relatif saja di dalamnya.
- `tests/`: automated test (jsdom).
- `index.html`, `workbench-*`, `workbench.css`, `server.js`: simulator untuk uji visual, bukan bagian ekstensi. Jangan ditambah fitur atau diubah saat mengerjakan ekstensi.

## Perintah
- `npm install`, lalu `npm test` dan `npm run lint` sebelum commit.
- `npm run dev`: workbench di http://localhost:3000 (popup: `Ctrl+Shift+E`). Tabel TPM di sana tiruan, jadi perubahan pengisian tetap harus dicoba di web TPM asli.

## Aturan pengisian (jangan diubah tanpa diminta)
| Status unit | Task biasa | Task pengecualian (default) |
|---|---|---|
| RUNNING | Executed | "Putar poros" → Not Executed (poros sudah berputar) |
| STANDBY (stop) | Executed | "Kelainan suara" → Not Executed (tidak ada suara untuk dipantau) |
| IGNORE | Dilewati | Dilewati |

- Data status unit yang menentukan isian, jadi isian lama yang berbeda memang ditimpa. Unset adalah nilai awal.
- Operator tetap menekan Save sendiri di web TPM. Ekstensi tidak boleh menyimpan otomatis.

## Data
- Firestore `urea1b-project-database` dipakai bersama repo `crocolatozz/running-status`. Koleksi `equipments` (56 unit, field `tag`, `status`, `updatedAt`) dan dokumen `config/tpm_settings`. Perubahan format harus cocok di kedua repo.
- Daftar unit ada di `equipment-db.js` dan di `src/data/urea1bEquipments.ts` pada running-status. Keduanya harus sama.
- Firestore rules hanya menerima 56 unit terdaftar (fungsi `unitTerdaftar()`), field `tag`, `status`, `updatedAt`, dan maksimal 50 kata kunci per daftar. Unit baru wajib ditambahkan di 3 tempat: rules, `equipment-db.js`, dan `src/data/urea1bEquipments.ts` di running-status.
- Rules dipasang manual oleh pemilik di Firebase Console dan dipakai bersama app lain (DILOC, Kas Grup C, myShift). Selalu minta isi rules terbaru, ubah hanya blok `equipments` dan `config`, dan jangan simpan rules lengkap di repo publik ini.
- Tarik data hanya saat Popup atau Options dibuka. Jangan menambah polling atau listener real-time (hemat kuota).
- Tanpa akun login, sesuai keputusan pemilik.
- Jangan menulis ke Firestore asli saat test. Pakai stub atau blokir jaringan.
- `lastPullAt` hanya boleh terisi dari pengambilan data yang berhasil, karena menjadi kunci Execute.

## Standar kode
- Vanilla HTML, CSS, dan JavaScript. Tanpa framework, build step, atau CDN.
- CSP MV3: tanpa inline `<script>` atau atribut `on*`.
- Ikon lewat helper di `icons.js` (SVG garis, `currentColor`). Jangan mengubah `icon16/48/128.png`.
- Warna lewat CSS custom properties, dan harus rapi di Light maupun Dark Mode.
- Teks UI berbahasa Indonesia yang mudah dipahami operator. Istilah `Execute`, `RUNNING`, `STANDBY`, dan `IGNORE` dipertahankan.
- Footer `popup.html` dan `options.html`: `© 2026 — Developed by FIKRI`.

## Rilis
- `MAJOR` perubahan arsitektur, `MINOR` fitur atau desain ulang, `PATCH` perbaikan bug.
- Samakan versi di `manifest.json`, `popup.html`, `options.html`, `README.md`, dan `tpm-smart-checklist/README.txt`, lalu catat di `CHANGELOG.md`.
