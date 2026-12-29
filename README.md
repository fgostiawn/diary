<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/67190f27-898e-4e3e-bcc3-18a1aec7bce9

## Run Locally

**Prerequisites:**  [Android Studio](https://developer.android.com/studio)


1. Open Android Studio
2. Select **Open** and choose the directory containing this project
3. Allow Android Studio to fix any incompatibilities as it imports the project.
4. Create a file named `.env` in the project directory and set `GEMINI_API_KEY` in that file to your Gemini API key (see `.env.example` for an example)
5. Remove this line from the app's `build.gradle.kts` file: `signingConfig = signingConfigs.getByName("debugConfig")`
6. Run the app on an emulator or physical device

## Pita (pemutar musik offline)

Pemutar musik minimalis dengan kartu sampul dan piringan 3D (atau kaset) di `scrapbook/musik/`, terbuka di alamat `/musik/`. Tanpa framework dan tanpa langkah build.

- Lagu dari perangkat (MP3, M4A, FLAC, WAV, OGG, tergantung dukungan browser) disimpan di IndexedDB browser dan tidak diunggah ke mana pun. Berkas `.lrc` yang namanya sama dengan lagu otomatis jadi liriknya.
- Setelah dibuka sekali lewat HTTPS (atau `localhost`), service worker membuatnya jalan tanpa internet dan bisa dipasang ke layar utama. Membuka `index.html` langsung dari folder tidak cukup: lagu bawaan dan mode offline butuh server.
- **Setiap kali mengubah berkas di `musik/`, naikkan `VERSI` di `sw.js`**, kalau tidak perangkat tetap memakai versi lama.
- Tampilan 3D (`scene.js`) memakai Three.js r170 yang disimpan di `lib/`, jadi tidak perlu internet. Tanpa WebGL, pemutar tetap jalan dengan gambar datar.
- Berkas: `app.js` (tampilan dan antrean), `audio.js` (crossfade, equalizer, efek), `tags.js` (info lagu), `video.js` (ambil audio dari video), `demo.js` (daftar lagu bawaan). Lagu bawaan dirakit ulang dengan `node scrapbook/src/musik/buat-lagu.js`, sampulnya dengan `buat-sampul.js`.

## Absensi Moora Ground

Aplikasi absensi karyawan (waiters, kitchen, barista) dalam satu berkas `scrapbook/absensi/index.html`, terbuka di alamat `/absensi/`. Isinya absensi harian, rekap bulanan (CSV dan cetak), dan daftar karyawan. Data disimpan di `localStorage` browser, jadi tidak tersinkron antar perangkat; pindahkan lewat tombol cadangan di tab Karyawan.

## Zine Kita (scrapbook digital)

Scrapbook digital siap cetak A4 yang berjalan langsung di browser, tanpa instalasi.

1. Buka `scrapbook/index.html` lalu pilih desain. Kategori bisa disaring di bagian atas.
   - **Blue Bloom**: 24 halaman A4 potret bernuansa biru-putih dengan latar bunga biru (kalender, Our Story, kolase hati, surat renda, Little Moments, Mini Quiz, Bucket List, tanya jawab, Photobooth, 10 Silent Thanks, tempat yang pernah dikunjungi, Our Next Chapter, playlist, moodboard).
   - **Zine Merah**: 20 halaman, cocok dicetak A4 lanskap lalu dilipat jadi zine.
2. **Mode edit**: klik tulisan untuk mengubah. Tulisan di antara bintang, misalnya `*kata*`, dicetak tebal. Ketuk bingkai foto untuk membuka menu: **Pilih dari galeri**, **Ambil dengan kamera**, **Atur posisi foto**, atau **Hapus foto**. **Isi banyak foto** mengisi semua bingkai kosong sekaligus dari galeri HP. Di laptop, foto juga bisa diseret ke bingkai atau ditempel dengan Ctrl/Cmd+V. Foto HEIC dari iPhone dikonversi otomatis (butuh internet).
3. **Navigasi:** pil di bawah layar menampilkan halaman yang sedang dibaca. Tombol panah pindah antar lembar, dan mengetuk angkanya membuka daftar untuk loncat ke halaman mana pun. Di laptop, tombol panah kiri/kanan (atau J/K) juga bisa dipakai. Garis tipis di bawah toolbar menunjukkan progres gulir. Desain yang sudah diisi ditandai "Sedang dikerjakan" di menu.
4. Di mode edit, tiap halaman punya tombol **+ Halaman** (menambah salinan halaman mana pun setelahnya) dan **Hapus** (klik dua kali). Hasil isian tersimpan otomatis di browser, terpisah untuk tiap desain.
5. **Unduh PDF** (disarankan, sama di iPhone, Android, dan laptop): tiap halaman "difoto" dengan mesin render browser sendiri, lalu dirakit menjadi PDF A4 (potret 1 halaman per lembar, atau lanskap 2 halaman per lembar mengikuti tombol Lanskap/Potret). Hasilnya sama dengan tampilan di layar apa pun browsernya. Selama proses ada pratinjau lembar; setelah selesai ada tombol Simpan/bagikan dan **Buka PDF untuk dicetak**, beserta petunjuk cetak sesuai perangkat (iPhone: Bagikan, Cetak; Android: titik tiga, Cetak; laptop: Ctrl+P; semuanya kertas A4 skala 100%). Cetak dari berkas PDF selalu tepat A4 karena ukuran halaman ada di dalam berkasnya, tidak ditentukan mesin cetak browser. Bila tampilan kurang sesuai di Safari ada tombol **mode kompatibel** (menunggu huruf dan gambar lebih lama). Pilihan lain: **gambar JPG per halaman** (iPhone: Simpan Gambar; laptop: ZIP). Teks di dalam PDF berupa gambar (sekitar 190 dpi), jadi tidak bisa diseleksi.
6. **Cetak**:
   - Di Chrome/Edge/Firefox (laptop dan Android), memakai fitur cetak browser langsung: lembar penuh A4 tanpa margin, teks tetap tajam dan bisa diseleksi.
   - **Semua browser di iPhone/iPad (Safari, Chrome, Brave, Edge, dll.) memakai mesin WebKit milik Apple**, jadi hasil cetaknya sama dengan Safari walau dibuka dari Chrome atau Brave. Di Android dan laptop, Chrome dan Brave memakai Chromium sehingga cetak langsung aman.
   - Di **Safari/iPhone/iPad** (mesin WebKit), cetak langsung menyimpang dari layar: margin ditambah sendiri dan `@page` diabaikan (24 halaman bisa jadi 48), gradasi transparan dan beberapa latar digambar salah (misalnya batang binder jadi balok hitam-putih). Karena itu tombol Cetak di sana memotret tiap lembar seperti Unduh PDF, lalu mencetak **gambar lembar** itu lewat jendela cetak, diperkecil (70% / 80% / 85%, pilih di dialog) supaya muat di area cetak. Sebelum dicetak muncul pratinjau lembar 1 dan baris info teknis (jumlah huruf tertanam, percobaan gambar), lalu ketuk **Cetak sekarang**. Gambar dibuang otomatis bila isi berubah, jadi tidak pernah mencetak versi lama.
7. **Bagikan file**: mengunduh satu file HTML berisi semua foto dan tulisan. Penerima cukup membukanya di browser.

### Gerak

Gerak sengaja punya tujuan dan terasa berpegas (sedikit memantul lalu mengendap, memakai kurva `linear()` CSS dengan cadangan `cubic-bezier` di browser lama). Gulir antar halaman memakai animasi sendiri yang melambat di awal dan akhir, dan berhenti begitu pengguna menyentuh layar atau memutar roda. Gerak punya tujuan: satu momen utama (judul menu ditulis, kartu naik berurutan, lembar "dijatuhkan" ke meja saat desain dibuka), selebihnya umpan balik singkat (tekan, hover, ganti mode kertas, foto "dicetak" saat masuk, halaman muncul/hilang). Semuanya memakai transform/opacity dan mati otomatis bila perangkat memakai *Kurangi gerakan* (`prefers-reduced-motion`). Perpindahan antar halaman memakai View Transitions di browser yang mendukung, dan tetap berfungsi biasa di browser lain.

### Animasi pembuka

Saat menu dibuka pertama kali dalam satu kunjungan, sampul buku suede merah turun ke meja, bingkainya tergambar, judul "Zine Kita" ditulis, lalu sampulnya terbuka dan menyingkap menu (sekitar 3 detik). Ketuk layar, tekan Esc/Enter, atau tombol "Lewati" untuk melewatinya. Animasi ini tidak diputar ulang saat kembali dari halaman desain, dan dilewati otomatis bila perangkat memakai *Kurangi gerakan*. Untuk memutarnya lagi, ketuk judul "Zine Kita" di menu atau buka alamat dengan `?intro`.

### Menambah halaman ke desain yang sudah ada

Tambahkan `<section class="page ..." data-id="..." data-label="..." data-new>` di `pages.html`. Atribut `data-new` membuat halaman itu otomatis disisipkan (sekali) ke pekerjaan yang sudah tersimpan di perangkat pengguna, tepat setelah halaman pendahulunya, tanpa menghapus isian mereka. Jangan pakai `data-new` untuk halaman yang sudah ada sejak awal.

### Menambah desain baru

Setiap desain ada di `scrapbook/src/designs/<id>/` (`meta.json`, `style.css`, `pages.html`). Mesin bersama (foto, edit, cetak, bagikan) ada di `scrapbook/src/engine.css` dan `engine.js`. Gambar di `src/designs/<id>/assets/` bisa dipakai di CSS sebagai `url("asset:nama.jpg")` dan otomatis ditanam sekali ke file (dirujuk lewat variabel CSS, jadi tidak dobel). Jalankan `python3 scrapbook/build.py` untuk merakit `scrapbook/desain/<id>.html`, simpan pratinjau di `scrapbook/preview/<id>.jpg`, lalu tambahkan entri di daftar `DESIGNS` pada `scrapbook/index.html`.
