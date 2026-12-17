TPM Smart Checklist v2.5.0
==========================

Ekstensi Chrome untuk otomasi pengisian checklist web TPM pada Operator 1, Operator 2, dan Operator 3 dengan sinkronisasi data otomatis dua arah (`urea1b-project-database`), deteksi web otomatis, dan tampilan ringkas bertema Carbon Dark / Light Emerald.

Fitur Utama:
- Konfigurasi Terpusat Terkunci: Pengaturan server (`urea1b-project-database`), auto-sync otomatis saat dibuka + polling berkala 30 detik (jeda otomatis saat tab tersembunyi), deteksi shift otomatis, tampilan seluruh baris, dan jeda klik (`150ms`) dikelola otomatis di belakang layar tanpa tombol sync manual.
- Live Sync & Update Status Peralatan Dua Arah (`v2.5.0`): Indikator status `Live Sync` dengan ikon SVG di header Halaman Options menampilkan status koneksi real-time, serta perubahan status peralatan (`RUNNING`, `STANDBY`, `IGNORE`) maupun kata kunci pengecualian di Dev Mode langsung tersimpan ke Firestore `urea1b-project-database` secara aman.
- State Eksekusi Sinkron & Anti Double-Click (`v2.4.1`): Saat pengisian checklist berjalan di layar web, tombol Execute terkunci (abu-abu jelas di Dark Mode & Light Mode) dengan ikon spinner berputar serta teks `Executing...` yang halus tanpa lompatan lebar, dan tetap sinkron meski Popup ditutup lalu dibuka kembali.
- Bahasa Ramah Operator: Seluruh label dan pesan status (seperti `Lewati Kata Kunci Tugas saat RUNNING`, `Lewati Kata Kunci Tugas saat STANDBY`, dan pesan kendala) memakai bahasa Indonesia yang mudah dipahami operator sambil tetap mempertahankan istilah `Execute`, `Executing...`, `RUNNING`, `STOP`, `STANDBY`, `IGNORE`, dan `ALL`.
- Tema Visual Carbon Dark & Light Emerald: Dark Mode Carbon pekat (`#090a0b`, `#0f1412`, `#151d1a`, border `#1f2b26`) agar logo hijau-emas tetap menonjol, Light Mode putih bersih (`#ffffff`, `#f5f7f6`, `#dce5e0`) dengan aksen emerald kontras (`#10b981` / `#059669`), serta 4 tab filter (`ALL`, `RUNNING`, `STANDBY`, `IGNORE`) dengan warna indikator semantik.

Cara Pasang (Load Unpacked):
1. Buka chrome://extensions dan aktifkan Developer mode.
2. Klik "Load unpacked" lalu pilih folder "tpm-smart-checklist".
3. Status unit otomatis tersinkronkan dari server atau dapat dilihat melalui tombol "Buka Running Status" di Halaman Options.

© 2026 — Developed by FIKRI
