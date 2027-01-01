# KALTECH Workspace

Aplikasi web internal untuk PT Kalimantan Teknik Prima (Kaltech): dashboard eksekutif real-time untuk **C.E.O** dan halaman isian register untuk **Crew** sales — mencakup 12 area: Executive Dashboard, Daily Sales Activity, Customer Database, Opportunity Pipeline, Quotation & Tender, Sales Order (PO), Delivery & Project, Invoice & Collection, Product Performance, Salesman Performance, Sales Forecast & Business Alert, dan Master Data.

- Tanpa dependency eksternal (tidak perlu `npm install`)
- Backend: Node.js (`node:http` + `node:sqlite` untuk akun & sesi login)
- **Database utama: Google Spreadsheet** lewat Apps Script Web App (`sheets.js`) — karyawan mengisi sheet, web membacanya tiap 5 detik; isian dari web langsung ditulis ke sheet
- **Integrasi Google** (lewat Apps Script yang sama): lampiran Google Drive dari form register, sinkron Google Calendar, email ringkasan harian via Gmail, dan backup spreadsheet otomatis ke Drive
- Frontend: HTML + CSS + JavaScript murni (tanpa framework, tanpa library grafik)
- Update **real-time** ke semua layar yang terbuka lewat Server-Sent Events (SSE)

## Cara menjalankan

1. Pastikan Node.js terpasang — versi **22.13 atau lebih baru** (dites pada v24.18.0).
2. **Klik dua kali `start.bat`** — server berjalan dan browser terbuka otomatis di `http://localhost:3210`.
3. Atau lewat terminal:

   ```
   node server.js
   ```

   Port bisa diganti: `set PORT=4000 && node server.js` (Windows CMD).

Tutup jendela `start.bat` (atau `Ctrl+C` di terminal) untuk menghentikan server.
Server butuh koneksi internet karena seluruh data register disimpan di Google Spreadsheet.

### Tampilkan dashboard di layar kedua (fullscreen)

**Klik dua kali `layar2.bat`** — dashboard C.E.O otomatis terbuka **fullscreen** di monitor kedua (1600×900), login otomatis memakai akun default, dan server dinyalakan bila belum jalan.
- Biarkan jendela `layar2.bat` tetap terbuka (boleh diminimalkan) selama dashboard layar kedua dipakai; menutup jendela itu melepas jendela layar kedua dari mode penuh.
- Jika memakai password C.E.O selain default, login manual sekali di jendela layar kedua (sesi tersimpan di profil `.chrome-layar2`).
- Jendela layar kedua memakai profil Chrome terpisah (`.chrome-layar2`) sehingga tidak mengganggu Chrome yang sedang dipakai di layar utama.

## Database Google Sheet

Spreadsheet yang dipakai adalah database aplikasi ini. Lembar (sheet/tab) yang dibaca & ditulis:

| Tab sheet | Menu | Isi |
|-----------|------|-----|
| `Daily Activity` | 02 Daily Sales Activity | Customer Visit, Customer Meeting, Technical Discussion, Follow Up, New Customer, New Opportunity, Site Survey, Presentation |
| `Customer Master` | 03 Customer Database | master customer & site (dibagi bersama semua Crew) |
| `Opportunity Pipeline` | 04 Opportunity Pipeline | peluang: New Opportunity → Quotation Submitted → Negotiation → Verbal Commitment → Won/Lost |
| `Quotation Register` | 05 Quotation & Tender | penawaran: New RFQ, Under Preparation, Submitted, Follow Up, Technical Clarification, Commercial Negotiation, Won, Lost, Cancelled |
| `PO Register` | 06 Sales Order (PO) | PO + Segmen Produk + Biaya Pokok/HPP (untuk Gross Profit) |
| `Delivery & Project` | 07 Delivery & Project | pengiriman/pekerjaan: PO Received, Order Processing, Material Delivery, Installation, BAST, Completed, Cancelled + progress % |
| `Invoice Register` | 08 Invoice & Collection | invoice, due date, nilai dibayar, status pembayaran (Unpaid/Partial/Paid/Overdue/Disputed) |
| `Master Data` | 12 Master Data | target penjualan tahunan per sales / total perusahaan (hanya C.E.O yang bisa mengisi) |
| `Karyawan` | — | daftar akun — dibuat ulang otomatis setiap ada tambah/ubah/hapus pengguna di web |

Enam register (Daily Activity, Opportunity Pipeline, Quotation Register, PO Register, Delivery & Project, Invoice Register) memiliki kolom tambahan **Lampiran (Link Drive)** di ujung kanan sheet, terisi otomatis dari form web.

Cara kerjanya:
- **Sheet → web**: server membaca seluruh isi sheet saat start lalu tiap **5 detik** (`SHEETS_POLL_MS`, minimal 1500 ms). Perubahan yang diketik langsung oleh karyawan di Google Sheet (baris baru, edit nilai, hapus baris) otomatis muncul di dashboard C.E.O dan daftar Crew paling lambat ±5 detik, disertai notifikasi *"Data Google Sheet diperbarui"*.
- **Web → sheet**: setiap tambah/ubah/hapus dari web ditulis langsung ke baris yang sama di sheet, lalu tampilan diperbarui seketika.
- **Kolom dicocokkan lewat judul header**, jadi urutan kolom boleh diubah karyawan. Kolom ID permanen (`ID`) dipakai agar baris tetap dikenali walau baris lain dihapus/diurutkan ulang.
- **Format angka & tanggal dari sheet** dinormalisasi otomatis: `Rp 1.500.000`, `1.500.000,50`, `1,5%`, `25/12/2026`, `2026-12-25`, dsb. Pilihan dropdown dicocokkan tanpa membedakan huruf besar/kecil.
- **Kepemilikan data**: baris milik Crew ditentukan dari kolom **Sales** (untuk Customer Master: **Sales PIC**) yang sama dengan nama pengguna — jadi baris yang diisi karyawan langsung di sheet tetap terlihat oleh sales yang bersangkutan.
- **Ganti alamat Web App**: variabel lingkungan `SHEETS_URL` (default sudah menunjuk ke Web App Apps Script proyek ini).
- **Status koneksi**: bila sheet gagal dihubungi, dashboard menampilkan banner peringatan dan data terakhir yang berhasil dibaca tetap ditampilkan; polling terus mencoba menyambung ulang otomatis.
- **Kode Apps Script** ada di `apps-script/Kode.gs` (referensi). Setelah mengubah kode di editor Apps Script, lakukan **Deploy → Manage deployments → Edit → New version → Deploy** dan pastikan akses *Anyone*. Setelah menambah menu/kolom baru, buka sekali:
  `https://script.google.com/macros/s/<ID-DEPLOY>/exec?action=migrate` — membuat sheet baru, menambah header kolom yang belum ada, mengisi ID yang kosong, dan merapikan format (aman diulang berkali-kali). `?action=setup` melakukan hal serupa plus dropdown & format standar.

## Integrasi Google (Drive, Calendar, Email, Backup)

Semua integrasi berjalan dari **Akun Google pemilik script** (saat ini `a81597346@gmail.com`) melalui Apps Script Web App yang sama — tidak perlu login Google tambahan di sisi pengguna. Status dan tombol aksi ada di menu **C.E.O → 12 Master Data → kartu "Integrasi Google"**.

| Integrasi | Perilaku |
|-----------|----------|
| **Google Drive — Lampiran Register** | Form Tambah/Edit di 6 register punya kolom **Lampiran (Link Drive)**. Saat disimpan, file diunggah server ke folder `KALTECH Workspace/Lampiran/<nama sheet>` di Drive, diberi izin *view* via link, lalu URL-nya ditulis ke kolom Lampiran di sheet dan tampil sebagai chip **Lampiran** di tabel (C.E.O & Crew bisa membukanya). Format: PDF, PNG/JPG/WEBP, DOCX, XLSX — maks. **6 MB** per file. Hanya akun **Crew** yang bisa mengunggah/mengganti lampiran; C.E.O mode pantau. Di modal edit, tombol **Hapus** pada lampiran mengosongkan link (file di Drive tidak dihapus otomatis). |
| **Google Calendar** | Kalender **"KALTECH Workspace"** otomatis diisi event sepanjang hari: *follow-up* penawaran (`next_follow_up` quotation aktif), *target closing* quotation & opportunity terbuka, *follow-up* aktivitas (`follow_up_date`, kecuali status Selesai/Cancelled), dan *target selesai* delivery/project (kecuali BAST/Completed/Cancelled). Event memuat ringkasan (customer, sales, nilai, status) di deskripsi. Sinkron otomatis **tiap 15 menit** dan ±4 detik setelah data berubah (web atau sheet); jika tanggal diubah, event lama dihapus dan event baru dibuat; jika data ditutup/dihapus, event ikut dihapus. Jendela sinkron: 14 hari ke belakang s.d. 90 hari ke depan. Tombol **Sinkron sekarang** menjalankan sinkron manual. |
| **Backup Spreadsheet ke Drive** | Salinan penuh spreadsheet dibuat otomatis **tiap 24 jam** ke folder `KALTECH Workspace/Backup` dengan nama `KALTECH Workspace DB - yyyy-MM-dd HH.mm.ss`; hanya **14 versi terakhir** yang disimpan (yang lebih lama dibuang ke sampah). Jika server sempat mati, backup dikejar saat start berikutnya. Tombol **Backup sekarang** untuk membuat salinan manual kapan pun. |
| **Email Ringkasan Harian** | Setiap hari (setelah pukul 07.00 waktu lokal server, sekali per hari; dikejar saat start bila terlewat) dikirim email ke alamat pemilik Google (`a81597346@gmail.com`, bisa diubah lewat `DIGEST_TO`) berisi: KPI tahun berjalan (target, actual, achievement, pipeline), invoice overdue, quotation belum di-follow-up, opportunity & tender yang mendekati closing, project berisiko terlambat, dan aktivitas terbaru. Tombol **Kirim sekarang** untuk mengirim ulang seketika. Kuota Gmail harian gratis ±100 email/hari. |

Pengaturan integrasi (alamat Google yang terhubung, waktu & hasil terakhir backup/kalender/email) disimpan di tabel SQLite `settings` (`data/kaltech.db`), jadi tidak hilang saat server restart. Bila Google Sheet sedang tidak tersambung, sinkron kalender dilewati otomatis dan akan dikejar setelah koneksi pulih.

Variabel lingkungan opsional:

| Variabel | Default | Fungsi |
|----------|---------|--------|
| `BACKUP_KEEP` | `14` | Jumlah versi backup yang disimpan di Drive (1–60) |
| `BACKUP_INTERVAL_MIN` | `1440` | Interval backup otomatis (menit) |
| `CALENDAR_SYNC_MIN` | `15` | Interval sinkron kalender otomatis (menit) |
| `DIGEST_HOUR` | `7` | Jam (0–23) pengiriman email ringkasan harian |
| `DIGEST_TO` | pemilik script | Alamat email tujuan ringkasan harian |

Aksi Apps Script terkait integrasi (dipanggil server, format POST JSON): `uploadAttachment`, `backup`, `sendMail`, `syncCalendar`, dan `trashFiles` (maintenance: membuang ke sampah Drive file yang berada di dalam folder `KALTECH Workspace` saja — dipakai untuk membersihkan file uji). Izin Google yang diminta script: Drive (file & folder), Calendar, kirim email (Gmail), dan profil dasar (email).

## Akun

| Username | Password     | Role | Keterangan |
|----------|--------------|------|------------|
| `ceo`    | `kaltech123` | C.E.O | akun utama |

Segera ganti password lewat menu **Manajemen Pengguna** setelah login pertama. Akun percobaan (`crew`, `rizky`) sudah dihapus — akun Crew baru dibuat dari menu **Manajemen Pengguna** (role Crew) dan langsung bisa login tanpa menyentuh program.

Halaman login memakai kartu split gelap: panel kiri gambar bintang (`public/assets/login-design.avif`) dengan merek Kaltech, panel kanan form username/password (tombol mata untuk melihat password); username terakhir diingat browser sehingga kunjungan berikutnya tinggal mengisi password. Aset login disalin dari folder bahan ke `public/assets/` (`login-design.avif`, `login-hero.jpg` untuk latar ambient).

## Peran

### C.E.O (pemantau + khusus Master Data)

Sidebar C.E.O sengaja dibuat **simpel**: 3 menu utama di atas, sisanya dilipat dalam dua grup sehingga tampilan tidak penuh. Menu register (02–08) dibuka dalam **mode pantau (hanya baca)** — C.E.O bisa melihat seluruh data semua sales, tetapi pengisian tetap dilakukan Crew di akunnya masing-masing.

| Menu | Isi |
|------|-----|
| **Ringkasan** (`#/dashboard`) | Dashboard simpel: 4 kartu KPI utama (Actual Sales, Achievement, Jumlah PO, Open Pipeline), progress bar Sales Achievement, **kartu Kinerja Karyawan** (klik satu kartu → detail karyawan itu saja), 2 grafik bulanan (Penjualan per Bulan, Kunjungan) |
| **Kinerja Karyawan** (`#/employees`) | **Cek kinerja per akun, satu per satu** — pilih satu karyawan lewat kartu atau dropdown, yang tampil hanya milik karyawan itu: 8 KPI (Target, Actual, Achievement, Pipeline, Kunjungan, Customer Baru, Quotation, Invoice), rincian 6 komponen skor KPI, grafik penjualan bulanan, dan tabel 6 register (Aktivitas, Opportunity, Penawaran, PO, Delivery, Invoice) yang hanya memuat baris dengan kolom Sales atas nama karyawan tersebut. Kartu "Tanpa akun" = nama sales di data yang belum punya akun login. Endpoint: `GET /api/employees?year=` dan `GET /api/employees/detail?year=&name=` (khusus C.E.O, Crew → 403) |
| **Laporan Bulanan** (`#/reports`) | Presentasi VFX + workbook Excel bergrafik per bulan dari Google Drive (lihat bagian *Laporan Bulanan*) |
| **Data Register** (grup lipat, 7 menu) | 02 Daily Sales Activity (+ monitoring per jenis aktivitas), 03 Customer Database, 04 Opportunity Pipeline, 05 Quotation & Tender, 06 Sales Order (PO), 07 Delivery & Project, 08 Invoice & Collection — semuanya mode pantau seluruh sales |
| **Analisis & Master** (grup lipat, 4 menu) | 09 **Product Performance** (nilai PO & penawaran per segmen), 10 **Salesman Performance** (tabel skor KPI semua sales), 11 **Sales Forecast** (forecast bulan depan + 7 kartu peringatan dini), 12 **Master Data** (target tahunan per perusahaan/per sales, kategori, status, bobot KPI, integrasi Google) |
| **Manajemen Pengguna** | tambah pengguna, ubah nama/role/status, reset password, nonaktifkan/hapus akun. Tidak bisa menurunkan/menonaktifkan/menghapus akunnya sendiri; selalu minimal 1 C.E.O aktif |

### Crew
Crew adalah **pengisi data** — dashboard C.E.O hanya memantau hasil isiannya. Setiap Crew login, halaman yang langsung terbuka adalah **halaman isian** `02 Daily Sales Activity` (`#/data/activities`) dengan tombol **Tambah Aktivitas**; sidebar Crew berisi 7 register isian bernomor 02–08 (register yang sama dengan sheet tempat karyawan mengisi). Setiap tambah/ubah/hapus dari form langsung ditulis ke baris yang sama di Google Sheet dan tampil di dashboard C.E.O.

Crew mengisi, mengubah, dan menghapus data miliknya di 7 register:
1. **Daily Sales Activity** — kunjungan, meeting, technical discussion, follow up, new customer, new opportunity, site survey, presentasi.
2. **Customer Database** — data pelanggan & site (dibagi bersama semua Crew).
3. **Opportunity Pipeline** — peluang penjualan per tahap.
4. **Quotation & Tender** — nomor penawaran, segmen, nilai, probabilitas, status, target closing, follow-up.
5. **Sales Order (PO)** — nomor PO, segmen produk, nilai, HPP, status & target delivery.
6. **Delivery & Project** — tahapan pengiriman/pekerjaan & progress %.
7. **Invoice & Collection** — nominal invoice, dibayar, due date, status pembayaran.

Crew hanya melihat dan mengubah data miliknya sendiri, kecuali Customer Database yang bisa diakses semua Crew. Kolom **Sales** pada form Crew terkunci otomatis ke nama akun (server juga menetapkan nama sendiri saat menyimpan, jadi Crew tidak bisa mengatasnamakan sales lain). Karena kepemilikan terikat pada nama, mengganti **Nama** akun Crew yang sudah memiliki data ditolak — nonaktifkan akun lama dan buat akun baru bila perlu. Crew tidak dapat membuka menu C.E.O maupun Master Data (server menolak dengan 403). Crew juga dapat melampirkan file (PDF/gambar/Word/Excel, maks. 6 MB) pada 6 register — file otomatis masuk Google Drive dan link-nya tersimpan di kolom Lampiran.

**Tampilan Crew sengaja dibuat ringkas untuk pekerja lapangan** (diatur lewat `crewColumns` di `config.js`): tabel daftar hanya menampilkan 4–5 kolom utama, panel *Daily Sales Activity Monitoring* hanya muncul di akun C.E.O (tampilan C.E.O tidak berubah), dan form isian Crew hanya menampilkan kolom wajib + catatan *"Tersimpan atas nama …"*. Kolom opsional (Kontak/PIC, Next Action, Catatan, Lampiran, dst.) dilipat di bagian **Detail lainnya** dan otomatis terbuka saat mengedit data yang sudah berisi kolom opsional — semua data tetap tersimpan lengkap seperti sebelumnya.

**Semua kolom di form Crew diisi dengan mengetik manual** — tidak ada dropdown pilihan dan tidak ada daftar saran Customer (kecuali kolom Tanggal yang memakai pemilih tanggal). Kolom seperti Jenis Aktivitas, Status, Tahap, Segmen, dan Status Pembayaran berupa kotak teks biasa; contoh istilah resmi hanya tampil sebagai *placeholder* abu-abu di dalam kotak. Saat disimpan, server menyeragamkan ketikan yang sama dengan istilah resmi tanpa peduli huruf besar/kecil, spasi ganda, atau tanda hubung — misalnya `customer visit` → **Customer Visit**, `SELESAI` → **Selesai**, `technical   discussion` → **Technical Discussion** — sehingga tetap terhitung di grafik dan KPI dashboard. Ketikan di luar daftar istilah resmi disimpan apa adanya (maks. 120 karakter) dan tampil dengan lencana abu-abu; istilah seperti itu tidak ikut hitungan kategori resmi, tetapi tetap tercatat sebagai aktivitas. Kolom Customer bebas diketik nama apa pun dan disimpan persis seperti ketikan Crew (tidak dicocokkan ke Customer Database).

## Definisi perhitungan dashboard

Semua angka mengikuti **tahun** yang dipilih di pojok kanan atas (default: tahun berjalan). **Actual Sales** = total Nilai PO dengan Tanggal PO di tahun terpilih, tidak termasuk status *Cancelled*.

### Executive Dashboard (01)
| KPI | Rumus |
|-----|-------|
| Sales Target | Baris Master Data tahun terpilih dengan kolom Sales kosong (target total perusahaan). Bila tidak ada, jumlahkan target per sales |
| Actual Sales | Σ Nilai PO valid (lihat di atas) |
| Achievement | Actual ÷ Target × 100% |
| Open Pipeline | Σ nilai Quotation berstatus aktif (bukan Won/Lost/Cancelled) + Σ nilai Opportunity yang masih terbuka (New Opportunity, Quotation Submitted, Negotiation, Verbal Commitment) |
| Jumlah PO | Banyak PO valid (tanpa Cancelled) |
| Open Quotation | Banyak Quotation berstatus aktif |
| Sales Growth | (Actual tahun ini − Actual tahun lalu) ÷ Actual tahun lalu × 100% |
| Average Sales | Actual ÷ jumlah sales yang punya PO valid |
| Gross Profit | Σ (Nilai PO − HPP) untuk PO valid yang kolom HPP-nya terisi |
| Gross Margin | Gross Profit ÷ Σ Nilai PO yang ber-HPP × 100% |

Grafik bulanan:
| Grafik | Sumber |
|--------|--------|
| **Invoice** | Nilai invoice per bulan (Tanggal Invoice); kartu: jumlah invoice, dibayar, outstanding (nilai − dibayar) |
| **Kunjungan** | Jumlah aktivitas berjenis **Customer Visit** per bulan (data lama "Visit" ikut dihitung) |
| **PO Open** | PO dengan Status Delivery *Not Started / In Progress / Partial*, per Tanggal PO |
| **PO Closed** | PO dengan Status Delivery *Delivered / Cancelled*, per Tanggal PO |

Funnel **Sales Pipeline & Opportunity**: jumlah & nilai peluang per tahap Opportunity Pipeline + weighted (nilai × probabilitas), ditambah ringkasan Won/Lost.
**Product & Business Segment**: nilai PO per Segmen Produk (dari PO Register).
**Sales Order & Invoice Monitoring** — setiap PO valid tahun terpilih dipetakan ke tahapan terjauhnya (8 tahapan, nilai & jumlah PO):

| Tahapan | Ditentukan dari |
|---------|-----------------|
| 1 PO Received | PO valid (tanpa Cancelled) yang belum punya Delivery maupun Invoice; atau Status Delivery PO *Not Started* |
| 2 Order Processing | Delivery ber-stage Order Processing, atau Status Delivery PO *In Progress* |
| 3 Material Delivery | Delivery ber-stage Material Delivery, atau Status Delivery PO *Delivered* / *Partial* |
| 4 Installation | Delivery ber-stage Installation |
| 5 BAST | Delivery ber-stage BAST atau Completed |
| 6 Invoice Submitted | Ada Invoice untuk No. PO tsb, masih bersaldo, dan belum lewat due date |
| 7 Payment | Semua Invoice untuk No. PO tsb sudah lunas (sisa tagihan ≤ 0) |
| 8 Outstanding | Masih ada Invoice bersaldo yang berstatus *Overdue* atau melewati due date |

Pencocokan Delivery & Invoice ke PO memakai **No. PO** (tanpa membedakan huruf besar/kecil & spasi). Invoice yang sudah ada menggantikan tahapan Delivery (tahap 6–8 lebih jauh dari BAST).
**Business Alert** pada dashboard: ringkasan 7 peringatan di menu Forecast.

### Salesman Performance (10)
Skor akhir = Σ (bobot × skor komponen), tiap komponen berskala 0–100:

| Komponen | Bobot | Skor 100 bila |
|----------|-------|----------------|
| Sales Achievement | 40% | Achievement ≥ 100% (proporsional bila kurang) |
| New Customer Acquisition | 15% | ≥ 4 customer baru per tahun (aktivitas "New Customer" dengan customer unik) |
| Quotation Conversion | 15% | Persentase Won ÷ (Won + Lost) dari quotation sales tsb |
| Customer Visit & Activity | 10% | ≥ 8 kunjungan per bulan berjalan |
| Pipeline Development | 10% | Pipeline aktif ≥ 3× target penjualan sales |
| Collection Support | 10% | ≥ 90% nilai invoice tahun ini sudah tertagih (0 bila tidak ada invoice) |

Target tiap sales diambil dari Master Data: target per sales bila ada; bila tidak, target total perusahaan dibagi rata ke sales yang punya PO valid; bila tidak ada target sama sekali, komponen Sales Achievement = 0.

### Sales Forecast & Business Alert (11)
- **Forecast bulan depan** = Σ (nilai × probabilitas) Quotation aktif & Opportunity terbuka yang Target Closing-nya jatuh di bulan berikutnya; **Optimistic** = Σ nilai tanpa pembobotan.
- **Rata-rata Omzet Bulanan** = Actual Sales ÷ 12; **Target Bulanan** = target tahunan ÷ 12.
- **7 Peringatan**:
  1. *Invoice Overdue* — outstanding > 0, status belum Paid, dan (status Overdue atau Due Date sudah lewat).
  2. *Quotation Belum Di-follow-up* — quotation aktif tanpa Next Follow-up atau tanggalnya sudah lewat.
  3. *Opportunity Berpotensi Closing* — opportunity terbuka dengan Target Closing ≤ 60 hari lagi (termasuk yang sudah lewat).
  4. *Tender Akan Datang* — quotation berstatus New RFQ / Under Preparation / Submitted dengan Target Closing ≤ 45 hari lagi.
  5. *Customer Belum Dikunjungi* — customer berstatus Active/Potential yang kunjungan terakhirnya > 60 hari lalu atau belum pernah.
  6. *Salesman di Bawah Target* — Achievement sales < proporsi waktu berjalan (bulan berjalan ÷ 12).
  7. *Project Berisiko Terlambat* — Delivery yang belum BAST/Completed/Cancelled dan sudah lewat Target Date, atau ≤ 14 hari lagi dengan progress < 70%.

## Laporan Bulanan (khusus C.E.O)

Setiap bulan seluruh data register otomatis dirangkum menjadi **dua berkas laporan resmi** lalu diunggah ke penyimpanan Google Drive (Apps Script `AKfycbw…`):

1. **Presentasi VFX** — `KALTECH_Laporan_Bulanan_<periode>_Presentasi.html`: 11 slide layar penuh (sampul, ringkasan KPI, tren bulanan, penjualan per sales, segmen produk, pipeline penawaran, invoice & piutang, aktivitas, delivery, peluang terbesar, penutup) dengan animasi partikel, aurora, grafik SVG, dan angka berjalan. Diputar langsung di dalam aplikasi (tombol **Putar Presentasi**), kontrol panah / `P` / `F` / `Esc`.
2. **Workbook Excel bergrafik** — `KALTECH_Laporan_Bulanan_<periode>.xlsx`: 9 sheet, 12 grafik native Excel (bar, garis tren, pie, doughnut, batang horizontal), + sheet `Data Grafik` sebagai sumber data grafik.

- **Jadwal otomatis**: setiap tanggal **1 pukul 07.00 WITA** (dapat diubah lewat `REPORT_DAY` / `REPORT_HOUR` di `reports.js`) laporan bulan sebelumnya dibuat dan disimpan. Jika gagal, dicoba ulang otomatis tiap 45 menit. Status dan jadwal tampil di menu **Laporan Bulanan** dan kartu Integrasi Google.
- **Akses C.E.O saja**: menu hanya muncul untuk C.E.O; semua endpoint `/api/reports*` menolak akun Crew dengan `403`.
- **Buat manual / ulang**: menu **13 Laporan Bulanan** → pilih periode → **Buat Laporan Bulanan**. Berkas lama periode yang sama di Drive diganti berkas baru (Drive tidak mendukung penimpaan isi berkas).
- **Drive**: berkas ditandai pada deskripsi `kaltech-report|period=YYYY-MM|kind=xlsx|html|generatedAt=…`, sehingga daftar laporan dibaca langsung dari Drive (hanya berkas bertag yang ditampilkan).
- **API**: `GET /api/reports` (daftar + status), `POST /api/reports/generate` `{period}`, `GET /api/reports/<YYYY-MM>/excel` (unduh `.xlsx`), `GET /api/reports/<YYYY-MM>/presentation` (inline HTML untuk diputar).

## Real-time

Setiap perubahan data oleh Crew langsung dikirim ke semua layar yang sedang terbuka (indikator hijau **"Terhubung real-time"** di kanan atas). Dashboard C.E.O dan daftar register Crew memperbarui diri secara otomatis tanpa reload, disertai notifikasi siapa yang mengubah apa.

## Daftar file

```
server.js        Backend: HTTP server, API, SSE, autentikasi, validasi, dashboard dari cache sheet
sheets.js        Klien Google Apps Script Web App: polling, cache, tulis baris, sinkron Karyawan
db.js            SQLite: akun pengguna, sesi login, pengaturan integrasi (tabel settings), akun CEO default
config.js        Definisi register, kolom input, pilihan dropdown, bobot KPI & parameter skor
reports.js       Laporan bulanan: rangkum data, jadwal otomatis, unggah/daftar/unduh dari Google Drive
report-workbook.js  Isi & tata letak workbook Excel laporan (9 sheet, data grafik, ringkasan KPI)
report-xlsx.js   Penulis berkas .xlsx zero-dependency (ZIP + SpreadsheetML + grafik DrawingML)
report-presentation.js  Generator presentasi HTML bergaya VFX (11 slide, animasi CSS/SVG/kanvas)
start.bat        Peluncur cepat server (klik dua kali)
layar2.bat       Peluncur dashboard fullscreen di layar kedua (klik dua kali)
tools/
  layar2.js      Skrip pembuka & pengatur jendela layar kedua
apps-script/
  Kode.gs        Kode Apps Script Web App yang menyambungkan web dengan Google Spreadsheet
public/
  index.html     Halaman utama
  styles.css     Tema gelap Kaltech (biru/oranye)
  app.js         SPA: login, dashboard, grafik SVG, analisis, master data, form register, manajemen pengguna
  assets/logo.jpeg
data/
  kaltech.db     Database SQLite akun & sesi (dibuat otomatis saat pertama dijalankan)
.chrome-layar2/  Profil Chrome khusus layar kedua (dibuat otomatis oleh layar2.bat)
```

## Data & cadangan

- Data register ada di **Google Spreadsheet** — salinan backup otomatis dibuat tiap 24 jam ke folder Drive `KALTECH Workspace/Backup` (14 versi terakhir); bisa juga *File → Make a copy* di Google Sheets.
- Lampiran dari form tersimpan di folder Drive `KALTECH Workspace/Lampiran/<nama sheet>`.
- Pengaturan integrasi (email Google terhubung, hasil terakhir backup/kalender/email) ada di tabel `settings` pada `data/kaltech.db`.
- Akun pengguna & sesi login ada di `data/kaltech.db`. Untuk mengatur ulang akun: hentikan server, hapus `data/kaltech.db*`, jalankan lagi — akun `ceo / kaltech123` dibuat ulang otomatis (data sheet tidak terpengaruh).

## Keamanan

- Password di-hash dengan `scrypt` (garam acak per pengguna).
- Sesi login disimpan di cookie `HttpOnly` + `SameSite=Lax`, berlaku 7 hari.
- Hak akses diperiksa di server untuk setiap permintaan API (bukan hanya disembunyikan di tampilan); Master Data hanya bisa dibaca/ditulis oleh C.E.O.
