"""Server lokal Anti-Doomscrolling Pet (opsional, untuk pengembangan).

Untuk pemakaian sehari-hari yang cukup ringan, gunakan ``pet_launcher.py``.
Server ini berguna jika Anda ingin membuka web lewat Flask di localhost dan
menyimpan profil ke ``data_pengguna.json``.

Pada versi deploy (Vercel + Supabase), autentikasi & data ditangani Supabase,
sehingga server ini tidak dijalankan di produksi.
"""

import hashlib
import json
import os
import secrets
import subprocess
import sys
from datetime import datetime

from flask import Flask, jsonify, redirect, request, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(BASE_DIR, "data_pengguna.json")

PET_SCRIPTS = {
    "monyet": "desktop_monyet.py",
    "kucing": "desktop_kucing.py",
    "anjing": "desktop_anjing.py",
    "bebek": "desktop_bebek.py",
}

PBKDF2_ITERATIONS = 200_000

app = Flask(__name__, static_folder=BASE_DIR)
pet_process = None
pet_process_code = None


# =============================================================================
# PENYIMPANAN DATA
# =============================================================================
def baca_riwayat():
    if not os.path.exists(DATA_FILE):
        return []
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            isi = json.load(f)
        if isinstance(isi, list):
            return isi
        if isinstance(isi, dict):
            return [isi]
    except Exception:
        pass
    return []


def tulis_riwayat(riwayat):
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(riwayat, f, ensure_ascii=False, indent=2)


def _normalisasi(data):
    """Menyamakan nama field dari frontend lama/baru menjadi satu skema."""
    pet = str(data.get("pet") or data.get("hewan") or "monyet").lower()
    profil_pet = data.get("pengaturan_pet") if isinstance(data.get("pengaturan_pet"), dict) else {}

    return {
        "username": str(data.get("username") or data.get("nama") or "").strip(),
        "email": str(data.get("email") or "").strip().lower(),
        "pet": pet if pet in PET_SCRIPTS else "monyet",
        "petName": str(data.get("petName") or data.get("nama_pet") or profil_pet.get("nama_pet") or "Brotha").strip(),
        "dailyLimit": str(data.get("dailyLimit") or data.get("batas_waktu") or profil_pet.get("batas_waktu") or "1 Jam"),
        "strictness": str(data.get("strictness") or data.get("gaya_teguran") or profil_pet.get("gaya_teguran") or "seimbang"),
        "focusApp": str(data.get("focusApp") or data.get("fokus_aplikasi") or profil_pet.get("fokus_aplikasi") or "Video Pendek"),
        "ageGroup": str(data.get("ageGroup") or "remaja"),
    }


def _upsert_pengguna(data, password_hash=None):
    """Simpan/merge profil berdasarkan email (fallback: username)."""
    riwayat = baca_riwayat()
    email = data.get("email", "")
    username = data.get("username", "")

    indeks = None
    for i, row in enumerate(riwayat):
        if not isinstance(row, dict):
            continue
        if email and str(row.get("email", "")).lower() == email:
            indeks = i
            break
        if not email and username and row.get("username") == username:
            indeks = i
            break

    sekarang = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    catatan = dict(data)
    catatan["terakhir_diperbarui"] = sekarang

    if indeks is None:
        catatan["waktu_daftar"] = sekarang
        if password_hash:
            catatan["password_hash"] = password_hash
        riwayat.append(catatan)
    else:
        lama = riwayat[indeks] if isinstance(riwayat[indeks], dict) else {}
        lama.update(catatan)
        if password_hash:
            lama["password_hash"] = password_hash
        lama.setdefault("waktu_daftar", sekarang)
        riwayat[indeks] = lama
    tulis_riwayat(riwayat)
    return catatan


# =============================================================================
# HASH PASSWORD (PBKDF2-SHA256)
# =============================================================================
def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verifikasi_password(password, stored):
    try:
        algo, iters, salt, digest = str(stored).split("$")
        if algo != "pbkdf2_sha256":
            return False
        hitung = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt), int(iters)
        )
        return secrets.compare_digest(hitung.hex(), digest)
    except Exception:
        return False


# =============================================================================
# LAUNCHER DESKTOP PET (pilih script sesuai hewan)
# =============================================================================
def mulai_desktop_pet(pet_code="monyet", restart=False):
    global pet_process, pet_process_code

    pet_code = str(pet_code or "monyet").lower()
    script_name = PET_SCRIPTS.get(pet_code, PET_SCRIPTS["monyet"])
    script_path = os.path.join(BASE_DIR, script_name)
    if not os.path.exists(script_path):
        print(f"[launcher] Script tidak ditemukan: {script_path}")
        return False

    sedang_jalan = pet_process is not None and pet_process.poll() is None

    if sedang_jalan and pet_process_code == pet_code and not restart:
        return True

    if sedang_jalan:
        try:
            pet_process.terminate()
            pet_process.wait(timeout=1.5)
        except Exception:
            pass

    try:
        pet_process = subprocess.Popen([sys.executable, script_path], cwd=BASE_DIR)
        pet_process_code = pet_code
        return True
    except Exception as e:
        print(f"[launcher] Gagal menjalankan {script_name}: {e}")
        return False


# =============================================================================
# ROUTES
# =============================================================================
@app.route("/")
def index():
    if os.path.exists(os.path.join(BASE_DIR, "Halaman1.html")):
        return redirect("/Halaman1.html")
    return redirect("/Halaman2.html")


@app.route("/Halaman3.html")
def halaman_fokus():
    return send_from_directory(BASE_DIR, "Halaman3.html")


@app.route("/daftar", methods=["POST"])
def daftar():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not username or "@" not in email:
        return jsonify({"status": "error", "pesan": "Nama/email tidak valid"}), 400
    if len(password) < 6:
        return jsonify({"status": "error", "pesan": "Kata sandi minimal 6 karakter"}), 400

    profil = _normalisasi(data)
    catatan = _upsert_pengguna(profil, password_hash=hash_password(password))
    return jsonify({"status": "ok", "pengguna": {"username": catatan["username"], "email": catatan["email"]}})


@app.route("/simpan", methods=["POST"])
@app.route("/save", methods=["POST"])
@app.route("/simpan-profil", methods=["POST"])
@app.route("/simpan-opsi", methods=["POST"])
@app.route("/aktifkan-pet", methods=["POST"])
def simpan_dan_aktifkan():
    data = request.get_json(silent=True) or {}
    profil = _normalisasi(data)
    if profil.get("username") or profil.get("email"):
        _upsert_pengguna(profil)

    aktif = mulai_desktop_pet(profil.get("pet", "monyet"), restart=True)
    return jsonify({"status": "ok", "desktop_pet_aktif": aktif, "pet": profil.get("pet")})


@app.route("/chat-pet", methods=["POST"])
def chat_pet():
    data = request.get_json(silent=True) or {}
    pesan = str(data.get("pesan", "")).lower().strip()
    username = data.get("username", "Teman")
    pet_name = data.get("petName", "Pendamping")
    pet = str(data.get("pet", "monyet")).lower()

    suara_khas = {
        "kucing": "Meow~",
        "anjing": "Guk!",
        "bebek": "Kwek~",
        "monyet": "Uh-ah!",
    }.get(pet, "Halo!")

    if any(k in pesan for k in ["capek", "lelah", "bosan", "ngantuk", "penat"]):
        ekspresi = "info1"
        balasan = (
            f"{suara_khas} Kalau mata sudah lelah {username}, istirahat 5 menit dari layar dulu ya. "
            f"{pet_name} jagain di sini!"
        )
    elif any(k in pesan for k in ["scroll", "tiktok", "reels", "shorts", "ig", "youtube", "godaan"]):
        ekspresi = "marah"
        balasan = (
            f"{suara_khas} Eits, tahan dulu jarinya {username}! Ingat target fokusmu hari ini bersama {pet_name}."
        )
    elif any(k in pesan for k in ["semangat", "berhasil", "selesai", "fokus", "mantap"]):
        ekspresi = "senang"
        balasan = (
            f"{suara_khas} Keren banget {username}! {pet_name} bangga kamu bisa pegang kendali layarmu sendiri."
        )
    else:
        import random

        pilihan = [
            f"{suara_khas} {pet_name} siap menemani! Fokus satu hal dulu ya {username}.",
            f"{suara_khas} Tarik napas sebentar {username}, kamu pasti bisa menuntaskan targetmu hari ini.",
            f"{suara_khas} Jangan sampai waktu terbuang buat scroll tanpa arah ya {username}!",
        ]
        ekspresi = "cool"
        balasan = random.choice(pilihan)

    return jsonify({"balasan": balasan, "ekspresi": ekspresi})


@app.route("/health")
def health():
    return jsonify({"status": "ok", "pets": list(PET_SCRIPTS.keys())})


@app.route("/<path:filename>")
def serve_file(filename):
    return send_from_directory(BASE_DIR, filename)


if __name__ == "__main__":
    print("====================================================")
    print(" Server Anti-Doomscrolling Pet (lokal) Aktif!")
    print(" Buka di browser: http://127.0.0.1:5000/Halaman1.html")
    print("====================================================")
    app.run(host="127.0.0.1", port=5000, debug=False)
