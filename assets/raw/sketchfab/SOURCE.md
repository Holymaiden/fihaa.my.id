# Sketchfab (CC BY 4.0)

Diunduh manual oleh pemilik dari Sketchfab (format glTF) pada 2026-10-26, dan naga pada 2026-12-22. Setiap folder menyimpan `license.txt` asli dari zip. Atribusi wajib (judul, pembuat, sumber, lisensi) tampil di panel kredit `/world` lewat `content/world-assets.json`.

| Folder | Karya | Pembuat | Sumber | Dipakai sebagai |
|---|---|---|---|---|
| `fantastic_castle/` | "Fantastic castle" | lepkarepka | https://sketchfab.com/3d-models/fantastic-castle-08a018e4e7b3486dbec7b0341be3aeb4 | kastil utama (`castle_fantastic`), alas tanah dibuang, **warna atap diubah menjadi teal** (di shader, `castle-roof.ts`) |
| `3_medieval_towers/` | "3 medieval towers" | KattyLi | https://sketchfab.com/3d-models/3-medieval-towers-8b509574fc8a442fa88ed85506bcb416 | dua menara (`tower_archer`, `tower_crystal`), dipisah dari satu berkas |
| `the_drunk_troll_tavern/` | "The Drunk Troll" Tavern | mrrobot | https://sketchfab.com/3d-models/the-drunk-troll-tavern-6cdc0bdee2df457ebf9ac06a3a9910b8 | tavern di stasiun Contact, alas tanah dibuang |
| `european_dragon/` | "European Dragon" | Regina Cachoa (di `license.txt` masih memakai nama akun lama, Nonexistent 101) | https://sketchfab.com/3d-models/european-dragon-82f393a2e6c048ad80c171ce3b3a7b87 | naga penjaga hidden vault (`dragon_european`, kit `dragon`) |

Perubahan dari aslinya (diizinkan CC BY 4.0): tekstur diperkecil ke 1024 px, tekstur tanpa transparansi disimpan sebagai JPEG (uri di `scene.gltf` disesuaikan), node alas dibuang, model dipusatkan dan diskalakan saat `yarn world:assets`.

Perubahan khusus naga: **warna badan dan sayap diubah menjadi merah** (kecerahan tekstur dipetakan ke gradasi merah oleh opsi `recolor`), tekstur mata dan gigi diperkecil ke 256 px, segitiga dikurangi (`simplify`), animasi Run tidak dipakai.
