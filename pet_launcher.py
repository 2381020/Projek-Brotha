"""Launcher lokal hewan desktop untuk Anti-Doomscrolling Pet.

Cara pakai:
    python pet_launcher.py

Lalu buka http://127.0.0.1:5057/Halaman1.html (opsional) atau tetap pakai web
yang sudah di-deploy (Vercel). Saat halaman fokus menekan tombol
"Munculkan <Pet>", web akan mengirim konfigurasi ke server kecil ini dan
launcher menjalankan script desktop_<hewan>.py yang sesuai.

Endpoint:
    GET  /health  -> status launcher
    POST /launch  -> simpan pet_config.json & jalankan hewan desktop
    GET  /<file>  -> menyajikan file web statis
"""

import json
import mimetypes
import os
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(BASE_DIR, "pet_config.json")
HOST = "127.0.0.1"
PORT = 5057

PET_SCRIPTS = {
    "monyet": "desktop_monyet.py",
    "kucing": "desktop_kucing.py",
    "anjing": "desktop_anjing.py",
    "bebek": "desktop_bebek.py",
}

AGE_GROUP_TO_AGE = {
    "anak": 10,
    "remaja": 15,
    "dewasa": 21,
}

_pet_process = None
_pet_code = None


def _normalisasi(payload):
    pet = str(payload.get("pet") or "monyet").lower()
    if pet not in PET_SCRIPTS:
        pet = "monyet"

    age_group = str(payload.get("ageGroup") or "remaja").lower()

    return {
        "username": str(payload.get("username") or "Teman"),
        "pet": pet,
        "petName": str(payload.get("petName") or "Brotha"),
        "dailyLimit": str(payload.get("dailyLimit") or "1 Jam"),
        "strictness": str(payload.get("strictness") or "seimbang"),
        "focusApp": str(payload.get("focusApp") or "Video Pendek"),
        "ageGroup": age_group,
        "age": AGE_GROUP_TO_AGE.get(age_group, 15),
    }


def jalankan_pet(payload):
    global _pet_process, _pet_code

    config = _normalisasi(payload)
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(config, f, ensure_ascii=False, indent=2)

    pet = config["pet"]
    script_path = os.path.join(BASE_DIR, PET_SCRIPTS[pet])
    if not os.path.exists(script_path):
        return False, f"Script tidak ditemukan: {PET_SCRIPTS[pet]}"

    if _pet_process is not None and _pet_process.poll() is None:
        try:
            _pet_process.terminate()
            _pet_process.wait(timeout=1.5)
        except Exception:
            pass

    try:
        env = dict(os.environ)
        env["PET_CONFIG_FILE"] = CONFIG_FILE
        _pet_process = subprocess.Popen([sys.executable, script_path], cwd=BASE_DIR, env=env)
        _pet_code = pet
    except Exception as e:
        return False, f"Gagal menjalankan {PET_SCRIPTS[pet]}: {e}"

    return True, pet


class Handler(BaseHTTPRequestHandler):
    server_version = "PetLauncher/1.0"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self._cors()
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path == "/health":
            self._json({"status": "ok", "running": _pet_code})
            return

        if path in ("/", ""):
            path = "/Halaman1.html"

        rel = os.path.normpath(path.lstrip("/"))
        base_abs = os.path.abspath(BASE_DIR)
        full = os.path.abspath(os.path.join(base_abs, rel))

        if not (full == base_abs or full.startswith(base_abs + os.sep)) or not os.path.isfile(full):
            self.send_error(404, "File tidak ditemukan")
            return

        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self._cors()
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = self.path.split("?", 1)[0]

        if path != "/launch":
            self.send_error(404, "Endpoint tidak ditemukan")
            return

        length = int(self.headers.get("Content-Length", 0) or 0)
        raw = self.rfile.read(length).decode("utf-8") if length else "{}"
        try:
            payload = json.loads(raw)
        except Exception:
            payload = {}

        ok, info = jalankan_pet(payload)
        self._json({"ok": ok, "pet": info if ok else None, "pesan": None if ok else info},
                   status=200 if ok else 500)

    def log_message(self, fmt, *args):
        pass


def main():
    print("====================================================")
    print(" Pet Launcher Lokal Aktif")
    print(f" Web lokal : http://{HOST}:{PORT}/Halaman1.html")
    print(f" Bridge pet: http://{HOST}:{PORT}/launch")
    print(" Tekan Ctrl+C untuk berhenti.")
    print("====================================================")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[launcher] Berhenti.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
