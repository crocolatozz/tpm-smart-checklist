# Chrome Extension Studio Template (MV3 Workbench)

Universal live-preview simulator bergaya browser Chrome native (**Universal Chrome Extension Workbench v1.3.0**) untuk merancang dan menguji Chrome/Edge Extension (**Manifest V3**) secara visual menggunakan **100% Vanilla HTML, CSS, dan JavaScript** tanpa bundler.

## Struktur Arsitektur Dua Lapis

    /
    ├── index.html             # Native Chrome Browser Workbench, Multi-Tab, Side Panel & Mock MV3 API
    ├── package.json           # Script dev, lint, dan test
    ├── CLAUDE.md              # Aturan dan konteks project untuk Claude Code
    ├── tests/                 # Automated test (`npm test`)
    ├── CHANGELOG.md           # Catatan riwayat perubahan ekstensi
    ├── README.md              # Dokumentasi utama repository
    └── tpm-smart-checklist/   # Folder inti ekstensi TPM Smart Checklist (v2.6.0, siap Load Unpacked ke Chrome)

## Fitur Utama Workbench (`index.html`)

1. **Jendela Browser Chrome Native Terpadu:** Tab Strip (termasuk `+` Tab Baru `chrome://newtab`), tombol ikon ekstensi + badge & menu konteks di sisi kiri Address Bar, tombol Back/Forward, tombol Reload (`↻`) terpadu dengan pembersihan `loadGeneration`, Omnibox URL, Side Panel resizable dengan drag-shield, Floating Mini Window, dan DevTools Drawer (Console, Storage `local` & `session`, serta Manifest & Pre-Flight CSP Inspector).
2. **Popover Auto-Sizing & Guard File Picker:** Popover popup (`Ctrl+Shift+E` atau klik ikon ekstensi) menyesuaikan ukuran secara dinamis (`260×120` s/d `800×600` px) dan tidak tertutup saat dialog file OS (`<input type="file">`) dibuka.
3. **Target Web Simulator & Browsing Eksternal:** Mendukung halaman simulasi internal (`https://localhost/target-web` dengan tabel checklist TPM, Nested Form, dan Open Shadow DOM) serta browsing URL eksternal dengan detektor blokir embed (`X-Frame-Options` / CSP) dan opsi buka di tab browser asli.
4. **Simulasi API MV3 Lengkap:** `chrome.storage.local` & `session`, `chrome.runtime`, `chrome.tabs`, `chrome.scripting` (`executeScript`, `insertCSS`, `removeCSS`), `content_scripts`, `background.service_worker`, `chrome.sidePanel`, `chrome.windows`, `chrome.downloads`, `chrome.permissions`, `chrome.i18n`, `chrome.alarms`, `chrome.notifications`, dan `chrome.action`.

## Cara Pasang ke Browser (Load Unpacked)

1. Unduh ZIP repository dari GitHub (**Code → Download ZIP**) lalu ekstrak.
2. Buka `chrome://extensions` atau `edge://extensions` dan aktifkan **Developer mode**.
3. Klik **Load unpacked** dan pilih **hanya subfolder `/tpm-smart-checklist/`** (jangan pilih folder root `/`).

---

© 2026 — Developed by FIKRI
