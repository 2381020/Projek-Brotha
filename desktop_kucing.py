import ctypes
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import math
import os
import queue
import random
import re
import socket
import sys
import threading
import time
import tkinter as tk

try:
    from PIL import Image, ImageTk

    HAS_PIL = True
except ImportError:
    HAS_PIL = False

# Kunci 1 instance agar proses tidak menumpuk di latar belakang.
# Jika masih ada instance lama (bebek/kucing), minta dia berhenti dulu (/quit) lalu ambil alih.
def _acquire_lock():
    for attempt in range(8):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind(("127.0.0.1", 54333))
            return s
        except OSError as _e:
            s.close()
            if attempt == 0:
                print(f"[desktop_pet] Gagal bind port kunci 54330: {_e}", file=sys.stderr, flush=True)
                try:
                    import urllib.request

                    urllib.request.urlopen("http://127.0.0.1:8772/quit", timeout=1).read()
                except Exception:
                    pass
            time.sleep(0.5)
    return None


_LOCK = _acquire_lock()
if _LOCK is None:
    print("[desktop_pet] Instance lama masih berjalan dan tidak mau berhenti. "
          "Matikan proses python lama (Task Manager) lalu coba lagi.", file=sys.stderr)
    sys.exit(0)

TRANSPARENT_KEY = "#010203"
TRANSPARENT_RGB = (1, 2, 3)
BRIDGE_PORT = 8772

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_pet_config():
    """Muat konfigurasi dari pet_config.json (dibuat oleh pet_launcher.py)."""
    path = os.environ.get("PET_CONFIG_FILE") or os.path.join(BASE_DIR, "pet_config.json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}

_BEBEK_PATTERN = re.compile(r"^(?:kucing|cat)[_ -]?([1-8])\.[^.]+$", re.IGNORECASE)
_IMG_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif")


def _dir_has_bebek_photos(folder):
    try:
        for f in os.listdir(folder):
            if f.lower().endswith(_IMG_EXTS) and _BEBEK_PATTERN.match(f):
                return True
    except OSError:
        pass
    return False


def _find_asset_dir():
    """Cari folder aset (img / FOTO) yang berisi Bebek1-Bebek8 dan Seed.png."""
    search_roots = [BASE_DIR, os.getcwd(), os.path.dirname(BASE_DIR)]
    seen = set()
    preferred_names = ("img", "foto", "images", "assets")

    for root_dir in search_roots:
        if not root_dir or not os.path.isdir(root_dir):
            continue
        norm_root = os.path.normcase(os.path.abspath(root_dir))
        if norm_root in seen:
            continue
        seen.add(norm_root)

        if _dir_has_bebek_photos(root_dir):
            return root_dir

        try:
            for entry in os.listdir(root_dir):
                full = os.path.join(root_dir, entry)
                if os.path.isdir(full) and entry.strip().lower() in preferred_names:
                    if _dir_has_bebek_photos(full):
                        return full
        except OSError:
            pass

    for root_dir in (BASE_DIR, os.getcwd()):
        if not os.path.isdir(root_dir):
            continue
        for cur, dirs, _files in os.walk(root_dir):
            dirs[:] = [
                d
                for d in dirs
                if not d.startswith(".") and d.lower() not in ("node_modules", "venv", "__pycache__", ".git")
            ]
            if _dir_has_bebek_photos(cur):
                return cur

    return os.path.join(BASE_DIR, "img")


PHOTO_DIR = _find_asset_dir()

# Scan ketat: HANYA Bebek1 sampai Bebek8 (file monyet, banner, Regis, Seed diabaikan)
ANGRY_PHOTOS = []
CHILL_PHOTOS = []
SEED_IMAGE_PATH = None

if os.path.isdir(PHOTO_DIR):
    for _fname in sorted(os.listdir(PHOTO_DIR)):
        _low = _fname.lower()
        if not _low.endswith(_IMG_EXTS):
            continue

        # Deteksi file gambar benih (Seed.png / benih.png)
        if os.path.splitext(_low)[0] in ("fish", "ikan"):
            SEED_IMAGE_PATH = os.path.join(PHOTO_DIR, _fname)
            continue

        # Hanya terima Bebek1 sampai Bebek8
        _m = _BEBEK_PATTERN.match(_fname)
        if _m:
            _num = int(_m.group(1))
            if _num in (1, 3, 8):
                ANGRY_PHOTOS.append(_fname)
            else:
                CHILL_PHOTOS.append(_fname)

_ALL_PHOTOS = ANGRY_PHOTOS + CHILL_PHOTOS
if not ANGRY_PHOTOS:   # kalau salah satu kelompok kosong, pakai foto kucing yang ada
    ANGRY_PHOTOS = list(_ALL_PHOTOS) or ["Kucing1.png", "Kucing3.png", "Kucing8.png"]
if not CHILL_PHOTOS:
    CHILL_PHOTOS = list(_ALL_PHOTOS) or ["Kucing2.png", "Kucing4.png", "Kucing5.png", "Kucing6.png", "Kucing7.png"]

_SEED_BASE_IMG = None
_SEED_IS_PIXEL_ART = True
_SEED_IMG_LOADED = False


def get_seed_base_image():
    """Muat Seed.png dengan transparansi bersih dan ketajaman pixel-art."""
    global _SEED_BASE_IMG, _SEED_IS_PIXEL_ART, _SEED_IMG_LOADED
    if _SEED_IMG_LOADED:
        return _SEED_BASE_IMG
    _SEED_IMG_LOADED = True

    if not HAS_PIL or not SEED_IMAGE_PATH or not os.path.exists(SEED_IMAGE_PATH):
        return None

    try:
        img = Image.open(SEED_IMAGE_PATH).convert("RGBA")
        orig_w, orig_h = img.size
        _SEED_IS_PIXEL_ART = orig_w <= 64 and orig_h <= 64

        px = img.load()

        def is_opaque_white(r, g, b, a):
            return a > 220 and r >= 235 and g >= 235 and b >= 235

        # Jika gambar memiliki latar putih solid di sudut, hapus latar putih luarnya
        corners = [
            px[0, 0],
            px[orig_w - 1, 0],
            px[0, orig_h - 1],
            px[orig_w - 1, orig_h - 1],
        ]
        if any(is_opaque_white(*c) for c in corners):
            visited = bytearray(orig_w * orig_h)
            stack = [(0, 0), (orig_w - 1, 0), (0, orig_h - 1), (orig_w - 1, orig_h - 1)]
            while stack:
                cx, cy = stack.pop()
                idx = cy * orig_w + cx
                if visited[idx]:
                    continue
                visited[idx] = 1
                if not is_opaque_white(*px[cx, cy]):
                    continue
                px[cx, cy] = (0, 0, 0, 0)
                if cx > 0:
                    stack.append((cx - 1, cy))
                if cx < orig_w - 1:
                    stack.append((cx + 1, cy))
                if cy > 0:
                    stack.append((cx, cy - 1))
                if cy < orig_h - 1:
                    stack.append((cx, cy + 1))

        # Pangkas ruang kosong di sekitar benih agar ukurannya proporsional
        alpha_mask = img.split()[3].point(lambda a: 255 if a >= 80 else 0)
        bbox = alpha_mask.getbbox()
        if bbox:
            img = img.crop(bbox)

        resample_mode = (
            getattr(Image, "Resampling", Image).NEAREST
            if _SEED_IS_PIXEL_ART
            else getattr(Image, "Resampling", Image).LANCZOS
        )
        img = img.resize((36, 36), resample_mode)
        _SEED_BASE_IMG = img
    except Exception:
        _SEED_BASE_IMG = None

    return _SEED_BASE_IMG


def set_os_cursor_pos(x, y):
    """Memindahkan posisi kursor sistem Windows saat bebek membajak kursor."""
    try:
        ctypes.windll.user32.SetCursorPos(int(round(x)), int(round(y)))
    except Exception:
        pass


# =============================================================================
# GENERATOR SOAL MATEMATIKA SESUAI UMUR (6 THN / KELAS 1 SD - 19+ THN / KULIAH)
# =============================================================================
def get_age_level_label(age):
    if age <= 7:
        return "Grade 1 Elementary"
    if age <= 9:
        return "Grade 2-3 Elementary"
    if age <= 12:
        return "Grade 4-6 Elementary"
    if age <= 15:
        return "Middle School"
    if age <= 18:
        return "High School"
    return "University"


def _make_wrong_int(correct, min_val=None, offsets=(-4, -3, -2, -1, 1, 2, 3, 4)):
    cands = []
    for off in offsets:
        val = correct + off
        if val != correct and (min_val is None or val >= min_val):
            cands.append(val)
    return random.choice(cands) if cands else correct + 1


def generate_math_question(age):
    """Menghasilkan soal matematika bahasa Inggris + 2 pilihan A/B sesuai umur."""
    age = max(6, min(99, int(age)))
    level = get_age_level_label(age)

    if age <= 7:
        # Kelas 1 SD: Penjumlahan & pengurangan sederhana (1-20)
        if random.random() < 0.55:
            a = random.randint(1, 10)
            b = random.randint(1, 9)
            ans = a + b
            q = f"What is:\n{a} + {b} = ?"
        else:
            a = random.randint(6, 16)
            b = random.randint(1, a - 1)
            ans = a - b
            q = f"What is:\n{a} - {b} = ?"
        wrong = _make_wrong_int(ans, min_val=0, offsets=(-3, -2, -1, 1, 2, 3))

    elif age <= 9:
        # Kelas 2-3 SD: Tambah/kurang puluhan, perkalian dasar, pembagian bulat
        kind = random.choice(["add", "sub", "mul", "div"])
        if kind == "add":
            a = random.randint(14, 65)
            b = random.randint(12, 34)
            ans = a + b
            q = f"Calculate:\n{a} + {b} = ?"
            wrong = _make_wrong_int(ans, min_val=1, offsets=(-10, -2, -1, 1, 2, 10))
        elif kind == "sub":
            a = random.randint(35, 95)
            b = random.randint(12, a - 5)
            ans = a - b
            q = f"Calculate:\n{a} - {b} = ?"
            wrong = _make_wrong_int(ans, min_val=1, offsets=(-10, -2, -1, 1, 2, 10))
        elif kind == "mul":
            a = random.randint(2, 9)
            b = random.randint(2, 9)
            ans = a * b
            q = f"Multiply:\n{a} × {b} = ?"
            wrong = _make_wrong_int(ans, min_val=2, offsets=(-a, -2, 2, a))
        else:
            b = random.randint(2, 9)
            ans = random.randint(2, 9)
            a = b * ans
            q = f"Divide:\n{a} ÷ {b} = ?"
            wrong = _make_wrong_int(ans, min_val=1, offsets=(-2, -1, 1, 2))

    elif age <= 12:
        # Kelas 4-6 SD: Operasi campuran, persen, luas, kuadrat
        kind = random.choice(["order", "percent", "area", "square"])
        if kind == "order":
            a = random.randint(4, 15)
            b = random.randint(2, 8)
            c = random.randint(2, 7)
            ans = a + b * c
            q = f"Order of operations:\n{a} + {b} × {c} = ?"
            alt = (a + b) * c
            wrong = alt if alt != ans else ans + b
        elif kind == "percent":
            p = random.choice([10, 20, 25, 50])
            base = random.randint(2, 12) * 20
            ans = (p * base) // 100
            q = f"Find the percentage:\n{p}% of {base} = ?"
            wrong = _make_wrong_int(ans, min_val=1, offsets=(-10, -5, 5, 10))
        elif kind == "area":
            w = random.randint(4, 14)
            h = random.randint(3, 12)
            ans = w * h
            q = f"Area of a rectangle\nwith width {w} & height {h}?"
            perim = 2 * (w + h)
            wrong = perim if perim != ans else ans + w
        else:
            n = random.randint(6, 15)
            ans = n * n
            q = f"Compute the square:\n{n}² = ?"
            wrong = _make_wrong_int(ans, min_val=10, offsets=(-n, -4, 4, n))

    elif age <= 15:
        # SMP: Persamaan linear, bilangan negatif, akar kuadrat, Pythagoras
        kind = random.choice(["linear", "neg", "sqrt", "pythag"])
        if kind == "linear":
            a = random.randint(2, 7)
            ans = random.randint(2, 12)
            b = random.randint(3, 15)
            c = a * ans + b
            q = f"Solve for x:\n{a}x + {b} = {c}"
            wrong = _make_wrong_int(ans, offsets=(-3, -2, -1, 1, 2, 3))
        elif kind == "neg":
            a = random.randint(3, 9)
            b = random.randint(2, 6)
            c = random.randint(5, 20)
            ans = (-a) * b + c
            q = f"Evaluate:\n(-{a}) × {b} + {c} = ?"
            wrong = a * b + c if (a * b + c) != ans else ans + 6
        elif kind == "sqrt":
            a = random.randint(4, 12)
            b = random.randint(3, 9)
            ans = a + b
            q = f"Evaluate:\n√{a * a} + √{b * b} = ?"
            wrong = _make_wrong_int(ans, min_val=2, offsets=(-3, -2, 2, 3))
        else:
            a, b, ans = random.choice([(3, 4, 5), (6, 8, 10), (5, 12, 13), (9, 12, 15), (8, 15, 17)])
            q = f"Right triangle legs\nare {a} and {b}.\nHypotenuse = ?"
            wrong = _make_wrong_int(ans, min_val=3, offsets=(-2, -1, 1, 2))

    elif age <= 18:
        # SMA: Turunan dasar, logaritma, trigonometri, kombinatorika
        kind = random.choice(["deriv", "log", "trig", "comb"])
        if kind == "deriv":
            a = random.randint(2, 5)
            b = random.randint(1, 7)
            k = random.randint(1, 4)
            ans = 2 * a * k + b
            q = f"If f(x) = {a}x² + {b}x,\nfind f'({k}) = ?"
            wrong = a * k * k + b * k
            if wrong == ans:
                wrong = ans + a
        elif kind == "log":
            base, exp = random.choice([(2, 3), (2, 4), (2, 5), (2, 6), (3, 2), (3, 3), (3, 4), (5, 2), (5, 3), (10, 3)])
            val = base**exp
            ans = exp
            q = f"Evaluate logarithm:\nlog_{base}({val}) = ?"
            wrong = _make_wrong_int(ans, min_val=1, offsets=(-2, -1, 1, 2))
        elif kind == "trig":
            q, ans, wrong = random.choice(
                [
                    ("Evaluate:\nsin(30°) + cos(60°) = ?", 1, 2),
                    ("Evaluate:\n2·sin(30°) + tan(45°) = ?", 2, 3),
                    ("Evaluate:\ncos(0°) + sin(90°) = ?", 2, 1),
                    ("Evaluate:\n4·cos(60°) + 1 = ?", 3, 5),
                    ("Evaluate:\n3·tan(45°) - cos(0°) = ?", 2, 4),
                ]
            )
        else:
            n = random.randint(5, 9)
            ans = (n * (n - 1)) // 2
            q = f"Combinations:\nC({n}, 2) = ?"
            wrong = _make_wrong_int(ans, min_val=3, offsets=(-n, -3, 3, n))

    else:
        # Kuliah: Integral tentu, determinan matriks 2x2, limit, dot product, turunan eksponen
        kind = random.choice(["integral", "det", "limit", "dot", "exp_deriv"])
        if kind == "integral":
            if random.random() < 0.5:
                b = random.randint(2, 4)
                ans = b**3
                q = f"Definite integral:\n∫[0 to {b}] 3x² dx = ?"
                wrong = 3 * b * b
                if wrong == ans:
                    wrong = ans + b
            else:
                a = random.choice([2, 4, 6])
                b = random.randint(2, 5)
                ans = (a * b * b) // 2
                q = f"Definite integral:\n∫[0 to {b}] {a}x dx = ?"
                wrong = a * b
                if wrong == ans:
                    wrong = ans + a
        elif kind == "det":
            a = random.randint(1, 6)
            b = random.randint(1, 5)
            c = random.randint(1, 5)
            d = random.randint(1, 6)
            ans = a * d - b * c
            q = f"Matrix determinant:\ndet([[{a}, {b}], [{c}, {d}]]) = ?"
            wrong = a * d + b * c if (a * d + b * c) != ans else ans + 2
        elif kind == "limit":
            k = random.randint(2, 9)
            ans = 2 * k
            q = f"Evaluate limit:\nlim(x→{k}) (x² - {k * k}) / (x - {k})"
            wrong = k * k if k * k != ans else ans + 2
        elif kind == "dot":
            v1 = (random.randint(1, 4), random.randint(-2, 4), random.randint(1, 3))
            v2 = (random.randint(1, 4), random.randint(1, 4), random.randint(-2, 3))
            ans = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]
            q = f"Vector dot product:\n{v1} · {v2} = ?"
            wrong = _make_wrong_int(ans, offsets=(-4, -2, 2, 4))
        else:
            a = random.randint(2, 6)
            k = random.randint(2, 5)
            ans = a * k
            q = f"Find derivative at x = 0:\nd/dx [ {a}·e^({k}x) ] = ?"
            wrong = a + k if (a + k) != ans else ans + 2

    ans_str = str(ans)
    wrong_str = str(wrong)
    if wrong_str == ans_str:
        wrong_str = str(ans + 1)

    if random.random() < 0.5:
        opt_a, opt_b, correct_key = ans_str, wrong_str, "A"
    else:
        opt_a, opt_b, correct_key = wrong_str, ans_str, "B"

    return {
        "level": level,
        "age": age,
        "question": q,
        "A": opt_a,
        "B": opt_b,
        "correct": correct_key,
    }


# 16 English Notepad Jokes (Tall Vertical, Wide Horizontal, & Medium)
ENGLISH_JOKES = [
    {
        "title": "Cat Joke - Notepad",
        "w": 182,
        "h": 305,
        "text": "WHY DO CATS\nKNOCK THINGS\nOFF THE DESK?\n--------------\n\nTo check if\ngravity still\nworks.\n\n...\n\nYour cup was\njust a test.\n\nMeow!",
    },
    {
        "title": "Coder Prayer - Notepad",
        "w": 186,
        "h": 318,
        "text": "PROGRAMMER\nPRAYER\n--------------\n\nDear compiler,\nif my code\ncrashes again,\n\nplease tell me\nthe real line\nnumber...\n\ndon't say\n'Syntax Error'\non line 999\nwhen I only\nwrote 12 lines.",
    },
    {
        "title": "Quick Riddle - Notepad",
        "w": 180,
        "h": 295,
        "text": "WHAT KIND OF\nFISH CAN STOP\nTIME?\n--------------\n\n\n\n\n\n\nA pause-fish.\n\n(Sorry for the\nbad pun, just\ntake a breath!)",
    },
    {
        "title": "Task Status - Notepad",
        "w": 188,
        "h": 310,
        "text": "DAILY PROGRESS\n--------------\n\nMotivation:\n100%\n\nOpen Laptop:\n100%\n\nOpen VS Code:\n100%\n\nWatch random\nvideos for\n2 hours:\n1000%",
    },
    {
        "title": "Scarecrow Award - Notepad",
        "w": 425,
        "h": 116,
        "text": "Why did the scarecrow win a Nobel Prize? Because he was outstanding in his field.",
    },
    {
        "title": "WiFi Tragedy - Notepad",
        "w": 415,
        "h": 120,
        "text": "My relationship with my neighbor's WiFi is tragic: so close, yet we can never connect.",
    },
    {
        "title": "Fridge Logic - Notepad",
        "w": 430,
        "h": 118,
        "text": "Opening the fridge 5 times in 10 minutes isn't hunger—it's checking if new snacks spawned.",
    },
    {
        "title": "Deadline Energy - Notepad",
        "w": 410,
        "h": 122,
        "text": "Procrastination isn't laziness; it's a live stress test to see how fast your brain overclocks.",
    },
    {
        "title": "Coffee Logic - Notepad",
        "w": 245,
        "h": 165,
        "text": "COFFEE PARADOX\n-----------------\nDrinks coffee to stay\nawake. Heart starts\nracing at 200 BPM,\nbut eyes stay closed.",
    },
    {
        "title": "Math Book - Notepad",
        "w": 255,
        "h": 160,
        "text": "WHY WAS THE MATH BOOK\nALWAYS SO SAD?\n-----------------------\nBecause it had way too\nmany problems to solve.",
    },
    {
        "title": "Cat Hacker - Notepad",
        "w": 225,
        "h": 150,
        "text": "What do you call a cat\nthat steals your mouse?\n\nA certified\npurr-hacker!",
    },
    {
        "title": "Wallet Check - Notepad",
        "w": 265,
        "h": 170,
        "text": "SMALL BUT HEAVY\n-------------------\nMy wallet at the end\nof the month: nothing\ninside except old\nreceipts and coupons.",
    },
    {
        "title": "Bed Gravity - Notepad",
        "w": 240,
        "h": 155,
        "text": "The strongest gravity\non Earth isn't at the\npoles—it's your bed at\n6:00 AM on a Monday.",
    },
    {
        "title": "Laptop Fan - Notepad",
        "w": 275,
        "h": 168,
        "text": "JET ENGINE MODE\n---------------------\nOpens 2 browser tabs.\nLaptop fan immediately\nprepares for takeoff.",
    },
    {
        "title": "Desktop Cat - Notepad",
        "w": 225,
        "h": 145,
        "text": "Why did the cat cross\nyour desktop?\n\nTo sit on your\nkeyboard instead!",
    },
    {
        "title": "Battery Math - Notepad",
        "w": 260,
        "h": 162,
        "text": "PHONE BATTERY LOGIC\n-----------------\n1% lasts 45 minutes.\n100% down to 20%:\nvanishes in 3 blinks.",
    },
]

# Profil kepribadian kucing
KEPRIBADIAN_BEBEK = {
    "Lazy Cat": {
        "speed": 0.88,
        "weights": {"sit": 0.52, "run": 0.10, "hop": 0.18, "fly": 0.20},
        "pull_styles": ["walk", "walk", "fly"],
        "base_prank": 0.06,
    },
    "Zoomies Cat": {
        "speed": 1.14,
        "weights": {"sit": 0.12, "run": 0.43, "hop": 0.30, "fly": 0.15},
        "pull_styles": ["run", "hop", "walk"],
        "base_prank": 0.10,
    },
    "Leaper Cat": {
        "speed": 1.04,
        "weights": {"sit": 0.15, "run": 0.15, "hop": 0.20, "fly": 0.50},
        "pull_styles": ["fly", "fly", "hop"],
        "base_prank": 0.08,
    },
    "Sly Cat": {
        "speed": 1.08,
        "weights": {"sit": 0.16, "run": 0.34, "hop": 0.25, "fly": 0.25},
        "pull_styles": ["fly", "run", "hop"],
        "base_prank": 0.16,
    },
}


class WindowMover:
    """Selalu memakai format '+{ix}+{iy}' agar koordinat negatif tetap di luar sisi kiri/atas."""

    def __init__(self, win, w, h):
        self.win = win
        self.w = int(w)
        self.h = int(h)
        self.last_pos = None

    def move(self, x, y, force=False):
        ix = int(round(x))
        iy = int(round(y))
        if not force and self.last_pos == (ix, iy):
            return
        self.last_pos = (ix, iy)
        self.win.geometry(f"{self.w}x{self.h}+{ix}+{iy}")


class NotepadNote:
    """Jendela Notepad candaan berbahasa Inggris."""

    def __init__(self, parent, x, y, note_idx, spec, on_close):
        self.note_idx = note_idx
        self.w = int(spec["w"])
        self.h = int(spec["h"])
        self.x = float(x)
        self.y = float(y)
        self.title = spec["title"]
        self.text = spec["text"]
        self.on_close = on_close

        self.win = tk.Toplevel(parent)
        self.win.withdraw()
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.win.configure(bg="#cbd5e1")
        self.mover = WindowMover(self.win, self.w, self.h)
        self.mover.move(self.x, self.y, force=True)

        self.canvas = tk.Canvas(
            self.win,
            width=self.w,
            height=self.h,
            bg="#ffffff",
            highlightthickness=1,
            highlightbackground="#64748b",
        )
        self.canvas.pack(fill="both", expand=True)

        self.canvas.create_rectangle(0, 0, self.w, 28, fill="#f1f5f9", outline="")
        self.canvas.create_rectangle(8, 7, 20, 21, fill="#38bdf8", outline="#0284c7", width=1)
        self.canvas.create_line(10, 11, 18, 11, fill="#ffffff", width=1)
        self.canvas.create_line(10, 15, 18, 15, fill="#ffffff", width=1)
        self.canvas.create_text(
            27, 14, text=self.title, fill="#0f172a", font=("Segoe UI", 9), anchor="w"
        )
        self.canvas.create_text(
            self.w - 15, 14, text="✕", fill="#334155", font=("Segoe UI", 9, "bold")
        )

        self.canvas.create_text(
            10, 38, text="File    Edit    Format    View", fill="#475569", font=("Segoe UI", 8), anchor="w"
        )
        self.canvas.create_line(0, 48, self.w, 48, fill="#e2e8f0", width=1)

        self.canvas.create_text(
            12,
            56,
            text=self.text,
            fill="#1e293b",
            font=("Consolas", 9),
            anchor="nw",
            width=self.w - 24,
        )

        self.drag_offset = (0, 0)
        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)

        self.win.update_idletasks()
        self.mover.move(self.x, self.y, force=True)
        self.win.deiconify()
        self.mover.move(self.x, self.y, force=True)

    def get_rect(self, pad=0):
        return (self.x - pad, self.y - pad, self.x + self.w + pad, self.y + self.h + pad)

    def set_pos(self, x, y):
        self.x = float(x)
        self.y = float(y)
        self.mover.move(self.x, self.y)

    def _on_press(self, event):
        if self.w - 32 <= event.x <= self.w and 0 <= event.y <= 28:
            self.close()
            return
        self.drag_offset = (event.x_root - self.x, event.y_root - self.y)

    def _on_drag(self, event):
        self.set_pos(event.x_root - self.drag_offset[0], event.y_root - self.drag_offset[1])

    def close(self):
        if self.on_close:
            self.on_close(self)
        try:
            self.win.destroy()
        except Exception:
            pass


class MathNotepad:
    """Notepad Matematika terkunci: tidak punya tombol X, hanya bisa hilang dengan jawaban A/B benar.
    Jika salah, bebek langsung marah otomatis!"""

    def __init__(self, parent, x, y, age, owner_duck, on_close, on_wrong):
        self.w = 278
        self.h = 205
        self.x = float(x)
        self.y = float(y)
        self.age = age
        self.owner_duck = owner_duck
        self.on_close = on_close
        self.on_wrong = on_wrong
        self.locked_input = False
        self.feedback_text = ""
        self.feedback_color = "#64748b"
        self.hover_btn = None

        self.q_data = generate_math_question(self.age)

        self.win = tk.Toplevel(parent)
        self.win.withdraw()
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.win.configure(bg="#6366f1")
        self.win.protocol("WM_DELETE_WINDOW", self._on_blocked_close)

        self.mover = WindowMover(self.win, self.w, self.h)
        self.mover.move(self.x, self.y, force=True)

        self.canvas = tk.Canvas(
            self.win,
            width=self.w,
            height=self.h,
            bg="#ffffff",
            highlightthickness=2,
            highlightbackground="#4f46e5",
        )
        self.canvas.pack(fill="both", expand=True)

        self.btn_a_rect = (16, 134, 132, 174)
        self.btn_b_rect = (146, 134, 262, 174)

        self.drag_offset = (0, 0)
        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<Motion>", self._on_motion)
        self.canvas.bind("<Leave>", self._on_leave)
        self.canvas.bind("<Button-3>", self._on_blocked_close)

        self._render()
        self.win.update_idletasks()
        self.mover.move(self.x, self.y, force=True)
        self.win.deiconify()
        self.mover.move(self.x, self.y, force=True)

    def _on_blocked_close(self, event=None):
        if self.locked_input:
            return
        self.feedback_text = "🔒 Solve A or B to close!"
        self.feedback_color = "#ea580c"
        self._render()

    def _hit_rect(self, x, y, r):
        return r[0] <= x <= r[2] and r[1] <= y <= r[3]

    def _on_motion(self, event):
        old = self.hover_btn
        if self._hit_rect(event.x, event.y, self.btn_a_rect):
            self.hover_btn = "A"
        elif self._hit_rect(event.x, event.y, self.btn_b_rect):
            self.hover_btn = "B"
        else:
            self.hover_btn = None
        if old != self.hover_btn:
            self._render()

    def _on_leave(self, event):
        if self.hover_btn is not None:
            self.hover_btn = None
            self._render()

    def _on_press(self, event):
        if not self.locked_input:
            if self._hit_rect(event.x, event.y, self.btn_a_rect):
                self._check_answer("A")
                return
            if self._hit_rect(event.x, event.y, self.btn_b_rect):
                self._check_answer("B")
                return
            if self.w - 30 <= event.x <= self.w and 0 <= event.y <= 28:
                self._on_blocked_close()
                return
        self.drag_offset = (event.x_root - self.x, event.y_root - self.y)

    def _on_drag(self, event):
        self.set_pos(event.x_root - self.drag_offset[0], event.y_root - self.drag_offset[1])

    def _check_answer(self, choice):
        self.locked_input = True
        if choice == self.q_data["correct"]:
            self.feedback_text = "✅ Correct! Closing..."
            self.feedback_color = "#16a34a"
            self.canvas.configure(highlightbackground="#16a34a")
            self._render()
            if self.owner_duck:
                self.owner_duck.add_anger(-10.0)
            self.win.after(420, self.force_close)
        else:
            self.feedback_text = "❌ Wrong! Cat is angry!"
            self.feedback_color = "#dc2626"
            self.canvas.configure(highlightbackground="#dc2626")
            self._render()
            if self.on_wrong:
                self.on_wrong(self.owner_duck)
            self.win.after(850, self._next_question_after_wrong)

    def _next_question_after_wrong(self):
        try:
            self.q_data = generate_math_question(self.age)
            self.locked_input = False
            self.feedback_text = "Try this one! (A or B)"
            self.feedback_color = "#dc2626"
            self.canvas.configure(highlightbackground="#4f46e5")
            self._render()
        except Exception:
            pass

    def _render(self):
        self.canvas.delete("all")
        w = self.w

        self.canvas.create_rectangle(0, 0, w, 28, fill="#eef2ff", outline="")
        self.canvas.create_text(
            10,
            14,
            text=f"Math Quiz - Notepad (Age {self.q_data['age']})",
            fill="#1e1b4b",
            font=("Segoe UI", 9, "bold"),
            anchor="w",
        )
        self.canvas.create_text(w - 16, 14, text="🔒", fill="#4338ca", font=("Segoe UI", 9))

        self.canvas.create_text(
            10,
            40,
            text=f"Level: {self.q_data['level']}  |  Answer A or B only",
            fill="#4f46e5",
            font=("Segoe UI", 8),
            anchor="w",
        )
        self.canvas.create_line(0, 50, w, 50, fill="#e2e8f0", width=1)

        self.canvas.create_text(
            w * 0.5,
            90,
            text=self.q_data["question"],
            fill="#0f172a",
            font=("Consolas", 11, "bold"),
            justify="center",
            width=w - 24,
        )

        for key, rect in (("A", self.btn_a_rect), ("B", self.btn_b_rect)):
            is_hov = self.hover_btn == key and not self.locked_input
            fill_bg = "#4f46e5" if is_hov else "#f1f5f9"
            txt_col = "#ffffff" if is_hov else "#0f172a"
            out_col = "#4338ca" if is_hov else "#94a3b8"
            self.canvas.create_rectangle(
                rect[0], rect[1], rect[2], rect[3], fill=fill_bg, outline=out_col, width=2
            )
            self.canvas.create_text(
                (rect[0] + rect[2]) * 0.5,
                (rect[1] + rect[3]) * 0.5,
                text=f"{key}.  {self.q_data[key]}",
                fill=txt_col,
                font=("Segoe UI", 10, "bold"),
            )

        msg = self.feedback_text or "Wrong answer = Angry Cat!"
        self.canvas.create_text(
            w * 0.5, 190, text=msg, fill=self.feedback_color, font=("Segoe UI", 8, "bold")
        )

    def get_rect(self, pad=0):
        return (self.x - pad, self.y - pad, self.x + self.w + pad, self.y + self.h + pad)

    def set_pos(self, x, y):
        self.x = float(x)
        self.y = float(y)
        self.mover.move(self.x, self.y)

    def force_close(self):
        if self.on_close:
            self.on_close(self)
        try:
            self.win.destroy()
        except Exception:
            pass


class PhotoCard:
    """Jendela Foto khusus Bebek1-Bebek8 yang ditarik bebek (mood santai atau mood marah)."""

    def __init__(self, parent, x, y, filename, is_angry_photo, card_w, card_h, on_close):
        self.filename = filename
        self.is_angry_photo = is_angry_photo
        self.w = int(card_w)
        self.h = int(card_h)
        self.x = float(x)
        self.y = float(y)
        self.on_close = on_close
        self.tk_img = None

        border_col = "#ef4444" if is_angry_photo else "#38bdf8"
        header_bg = "#fee2e2" if is_angry_photo else "#e0f2fe"
        title_fg = "#991b1b" if is_angry_photo else "#075985"
        title_text = f"💢 Angry Snap - {filename}" if is_angry_photo else f"🐶 Chill Snap - {filename}"

        self.win = tk.Toplevel(parent)
        self.win.withdraw()
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.win.configure(bg=border_col)
        self.mover = WindowMover(self.win, self.w, self.h)
        self.mover.move(self.x, self.y, force=True)

        self.canvas = tk.Canvas(
            self.win,
            width=self.w,
            height=self.h,
            bg="#ffffff",
            highlightthickness=2,
            highlightbackground=border_col,
        )
        self.canvas.pack(fill="both", expand=True)

        self.canvas.create_rectangle(0, 0, self.w, 28, fill=header_bg, outline="")
        self.canvas.create_text(
            10, 14, text=title_text, fill=title_fg, font=("Segoe UI", 8, "bold"), anchor="w"
        )
        self.canvas.create_text(
            self.w - 15, 14, text="✕", fill=title_fg, font=("Segoe UI", 9, "bold")
        )

        img_path = os.path.join(PHOTO_DIR, filename)
        if HAS_PIL and os.path.exists(img_path):
            try:
                img = Image.open(img_path)
                resample = getattr(Image, "Resampling", Image).LANCZOS
                img.thumbnail((self.w - 16, self.h - 44), resample)
                self.tk_img = ImageTk.PhotoImage(img)
                self.canvas.create_image(
                    self.w * 0.5, 28 + (self.h - 28) * 0.5, image=self.tk_img, anchor="center"
                )
            except Exception as err:
                self.canvas.create_text(
                    self.w * 0.5,
                    self.h * 0.55,
                    text=f"Failed to load:\n{filename}\n({err})",
                    fill="#dc2626",
                    font=("Segoe UI", 8),
                    width=self.w - 20,
                )
        else:
            msg = (
                "Install Pillow first:\npip install pillow"
                if not HAS_PIL
                else f"File not found:\n{filename}"
            )
            self.canvas.create_text(
                self.w * 0.5,
                self.h * 0.55,
                text=msg,
                fill="#dc2626",
                font=("Segoe UI", 9, "bold"),
                justify="center",
                width=self.w - 20,
            )

        self.drag_offset = (0, 0)
        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)

        self.win.update_idletasks()
        self.mover.move(self.x, self.y, force=True)
        self.win.deiconify()
        self.mover.move(self.x, self.y, force=True)

    def get_rect(self, pad=0):
        return (self.x - pad, self.y - pad, self.x + self.w + pad, self.y + self.h + pad)

    def set_pos(self, x, y):
        self.x = float(x)
        self.y = float(y)
        self.mover.move(self.x, self.y)

    def _on_press(self, event):
        if self.w - 32 <= event.x <= self.w and 0 <= event.y <= 28:
            self.close()
            return
        self.drag_offset = (event.x_root - self.x, event.y_root - self.y)

    def _on_drag(self, event):
        self.set_pos(event.x_root - self.drag_offset[0], event.y_root - self.drag_offset[1])

    def close(self):
        if self.on_close:
            self.on_close(self)
        try:
            self.win.destroy()
        except Exception:
            pass


class SeedItem:
    """Benih jatuh memakai img/Seed.png dengan animasi putar, pantul, dan mengecil saat dimakan."""

    def __init__(self, manager):
        self.mgr = manager
        self.sw = manager.sw
        self.sh = manager.sh
        self.w = 64
        self.h = 64
        self.cx = 32.0
        self.cy = 32.0

        self.x = float(random.randint(90, max(160, self.sw - 150)))
        self.y = -56.0
        self.land_y = float(random.randint(int(self.sh * 0.48), max(int(self.sh * 0.55), self.sh - 125)))

        self.vx = 0.0
        self.vy = 2.6
        self.fall_phase = random.uniform(0, 6.28)
        self.spin_angle = 0.0
        self.glow_phase = 0.0
        self.scale = 1.0

        self._base_img = get_seed_base_image()
        self._tk_img = None
        self._last_img_key = None

        # falling | ground | held | thrown | being_eaten
        self.state = "falling"
        self.spotted_by_duck = False
        self.unnoticed_timer = 155
        self.was_player_handled = False
        self.eater_duck = None
        self.alive = True
        self.drag_history = []

        self.win = tk.Toplevel(manager.root)
        self.win.withdraw()
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.win.attributes("-transparentcolor", TRANSPARENT_KEY)
        self.win.configure(bg=TRANSPARENT_KEY)

        self.mover = WindowMover(self.win, self.w, self.h)
        self.mover.move(self.x, self.y, force=True)

        self.canvas = tk.Canvas(
            self.win, width=self.w, height=self.h, bg=TRANSPARENT_KEY, highlightthickness=0, cursor="hand2"
        )
        self.canvas.pack()

        self.canvas.bind("<ButtonPress-1>", self._on_press)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._on_release)

        self.draw()
        self.win.update_idletasks()
        self.mover.move(self.x, self.y, force=True)
        self.win.deiconify()
        self.mover.move(self.x, self.y, force=True)

    def center_world(self):
        return (self.x + self.cx, self.y + self.cy)

    def _on_press(self, event):
        if not self.alive or self.state == "being_eaten":
            return
        self.state = "held"
        self.was_player_handled = True
        self.spotted_by_duck = True
        self.vx = 0.0
        self.vy = 0.0
        now = time.perf_counter()
        self.drag_history = [(event.x_root, event.y_root, now)]
        self.x = event.x_root - self.cx
        self.y = event.y_root - self.cy
        self.mover.move(self.x, self.y)
        self.win.lift()
        self.mgr.alert_ducks_for_seed(self)

    def _on_drag(self, event):
        if not self.alive or self.state != "held":
            return
        now = time.perf_counter()
        self.drag_history.append((event.x_root, event.y_root, now))
        if len(self.drag_history) > 6:
            self.drag_history.pop(0)
        self.x = event.x_root - self.cx
        self.y = event.y_root - self.cy
        self.spin_angle += 0.12
        self.mover.move(self.x, self.y)

    def _on_release(self, event):
        if not self.alive or self.state != "held":
            return
        vx, vy = 0.0, 0.0
        if len(self.drag_history) >= 2:
            x0, y0, t0 = self.drag_history[0]
            x1, y1, t1 = self.drag_history[-1]
            dt = max(0.016, t1 - t0)
            vx = ((x1 - x0) / dt) * 0.042
            vy = ((y1 - y0) / dt) * 0.042

        speed = math.hypot(vx, vy)
        max_v = 32.0
        if speed > max_v:
            sc = max_v / speed
            vx *= sc
            vy *= sc

        self.vx = vx
        self.vy = vy
        self.land_y = float(
            max(120, min(self.sh - 95, self.y + (90 if speed < 4 else 140)))
        )
        self.state = "thrown"
        self.spotted_by_duck = True
        self.mgr.alert_ducks_for_seed(self)

    def update(self):
        if not self.alive:
            return
        self.glow_phase += 0.20

        if self.state == "falling":
            self.fall_phase += 0.14
            self.x += math.sin(self.fall_phase) * 1.4
            self.y += self.vy
            self.spin_angle = math.sin(self.fall_phase) * 0.35
            if self.y >= self.land_y:
                self.y = self.land_y
                self.vy = -4.2
                self.state = "thrown"
                self.vx = random.uniform(-1.0, 1.0)
            self.mover.move(self.x, self.y)

        elif self.state == "thrown":
            self.x += self.vx
            self.y += self.vy
            self.vx *= 0.96
            self.vy += 0.68
            self.spin_angle += 0.28 if self.vx >= 0 else -0.28

            if self.x < 12:
                self.x = 12
                self.vx = abs(self.vx) * 0.72
            elif self.x > self.sw - self.w - 12:
                self.x = self.sw - self.w - 12
                self.vx = -abs(self.vx) * 0.72

            if self.y < 12:
                self.y = 12
                self.vy = abs(self.vy) * 0.65

            floor_y = self.land_y if not self.was_player_handled else float(self.sh - 92)
            if self.y >= floor_y:
                self.y = floor_y
                if abs(self.vy) > 2.4:
                    self.vy = -self.vy * 0.52
                    self.vx *= 0.80
                else:
                    self.vy = 0.0
                    self.vx *= 0.78
                    if abs(self.vx) < 0.4:
                        self.vx = 0.0
                        self.state = "ground"

            self.mover.move(self.x, self.y)

        elif self.state == "ground":
            if not self.spotted_by_duck:
                self.unnoticed_timer -= 1
                if self.unnoticed_timer <= 0:
                    self.spotted_by_duck = True
                    self.mgr.alert_ducks_for_seed(self)

        elif self.state == "being_eaten":
            self.scale = max(0.0, self.scale - 0.032)
            if self.scale <= 0.02:
                self.destroy()

    def _update_seed_sprite(self, sc):
        deg = (int(round(math.degrees(-self.spin_angle) / 8.0)) * 8) % 360
        sc_q = max(0.12, round(sc, 2))
        key = (deg, sc_q)
        if key == self._last_img_key and self._tk_img is not None:
            return

        res_filter = (
            getattr(Image, "Resampling", Image).NEAREST
            if _SEED_IS_PIXEL_ART
            else getattr(Image, "Resampling", Image).BICUBIC
        )
        im = self._base_img.rotate(deg, expand=True, resample=res_filter)
        if sc_q < 0.99:
            nw = max(4, int(round(im.width * sc_q)))
            nh = max(4, int(round(im.height * sc_q)))
            im = im.resize((nw, nh), res_filter)

        # Kompositkan alpha ke warna TRANSPARENT_KEY (#010203) agar tepi pixel bersih tanpa halo gelap
        bg = Image.new("RGBA", im.size, (*TRANSPARENT_RGB, 255))
        r, g, b, a = im.split()
        mask = a.point(lambda p: 255 if p >= 128 else 0)
        bg.paste(im, (0, 0), mask)
        self._tk_img = ImageTk.PhotoImage(bg.convert("RGB"))
        self._last_img_key = key

    def draw(self):
        if not self.alive:
            return
        self.canvas.delete("all")
        cx, cy = self.cx, self.cy
        sc = self.scale

        if self.state in ("ground", "being_eaten"):
            self.canvas.create_oval(
                cx - 13 * sc, cy + 12 * sc, cx + 13 * sc, cy + 20 * sc, fill="#94a3b8", outline=""
            )

        pulse = (math.sin(self.glow_phase) + 1.0) * 0.5
        if self.state in ("falling", "ground", "held"):
            r_glow = (19 + pulse * 4) * sc
            self.canvas.create_oval(
                cx - r_glow, cy - r_glow, cx + r_glow, cy + r_glow, outline="#fbbf24", width=1.5
            )

        if self._base_img is not None:
            self._update_seed_sprite(sc)
            if self._tk_img is not None:
                self.canvas.create_image(cx, cy, image=self._tk_img, anchor="center")
        else:
            # Fallback jika Seed.png tidak ditemukan
            ang = self.spin_angle
            ca, sa = math.cos(ang), math.sin(ang)

            def rot(px, py):
                return cx + (px * ca - py * sa) * sc, cy + (px * sa + py * ca) * sc

            body = []
            for px, py in ((-12, 0), (-6, -6.5), (4, -6.5), (12, 0), (4, 6.5), (-6, 6.5)):
                body.extend(rot(px, py))
            tail = []
            for px, py in ((-10, 0), (-19, -7), (-19, 7)):
                tail.extend(rot(px, py))
            self.canvas.create_polygon(tail, fill="#3b82f6", outline="#1d4ed8", width=1.5)
            self.canvas.create_polygon(body, fill="#60a5fa", outline="#1d4ed8", width=1.5, smooth=True)
            ex, ey = rot(7, -1.5)
            r = 1.6 * sc
            self.canvas.create_oval(ex - r, ey - r, ex + r, ey + r, fill="#0f172a", outline="")

        if self.state in ("held", "thrown") and int(self.glow_phase * 2) % 2 == 0:
            self.canvas.create_text(
                cx + 18 * sc, cy - 16 * sc, text="✦", fill="#86efac", font=("Segoe UI", 9, "bold")
            )

    def destroy(self):
        self.alive = False
        if self in self.mgr.seeds:
            self.mgr.seeds.remove(self)
        try:
            self.win.destroy()
        except Exception:
            pass


class DuckAgent:
    """Bebek 360° dengan sistem marah progresif, tarik 33/33/33 (Foto/Joke/Math), & kejar/makan benih."""

    def __init__(self, manager, win, is_primary=False, spawn_side="left"):
        self.mgr = manager
        self.win = win
        self.is_primary = is_primary
        self.sw = manager.sw
        self.sh = manager.sh

        self.win_w = 132
        self.win_h = 132
        self.cx = 66.0
        self.cy = 92.0

        self.win.withdraw()
        self.win.overrideredirect(True)
        self.win.attributes("-topmost", True)
        self.win.attributes("-transparentcolor", TRANSPARENT_KEY)
        self.win.configure(bg=TRANSPARENT_KEY)

        self.persona_name = random.choice(list(KEPRIBADIAN_BEBEK.keys()))
        self.persona = KEPRIBADIAN_BEBEK[self.persona_name]
        self.speed_factor = self.persona["speed"] * random.uniform(0.95, 1.05)

        if spawn_side == "left":
            self.x = -142.0
            self.y = random.uniform(95, max(165, self.sh - 205))
            self.target_x = random.uniform(90, max(160, self.sw * 0.34))
            self.target_y = self.y + random.uniform(-35, 35)
            self.angle = 0.0
        elif spawn_side == "right":
            self.x = float(self.sw + 14)
            self.y = random.uniform(95, max(165, self.sh - 205))
            self.target_x = random.uniform(min(self.sw * 0.62, self.sw - 230), self.sw - 180)
            self.target_y = self.y + random.uniform(-35, 35)
            self.angle = math.pi
        elif spawn_side == "top":
            self.x = random.uniform(110, max(180, self.sw - 230))
            self.y = -142.0
            self.target_x = self.x + random.uniform(-45, 45)
            self.target_y = random.uniform(85, max(150, self.sh * 0.34))
            self.angle = math.pi * 0.5
        else:
            self.x = random.uniform(110, max(180, self.sw - 230))
            self.y = float(self.sh + 14)
            self.target_x = self.x + random.uniform(-45, 45)
            self.target_y = random.uniform(min(self.sh * 0.58, self.sh - 230), self.sh - 175)
            self.angle = -math.pi * 0.5

        self.mover = WindowMover(self.win, self.win_w, self.win_h)
        self.mover.move(self.x, self.y, force=True)

        self.canvas = tk.Canvas(
            self.win, width=self.win_w, height=self.win_h, bg=TRANSPARENT_KEY, highlightthickness=0
        )
        self.canvas.pack()

        # Variabel animasi
        self.walk_phase = random.uniform(0, math.pi * 2)
        self.pull_phase = 0.0
        self.wiggle_phase = 0.0
        self.wing_phase = 0.0
        self.wing_open = 0.0
        self.sit_amount = 0.0
        self.lift_z = 0.0
        self.sway_x = 0.0
        self.sway_vel = 0.0
        self.mouth_open = 0.0
        self.peck_phase = 0.0
        self.happy_timer = 0
        self.heart_particles = []

        # State perilaku
        self.state = "enter"
        self.pause_frames = 0
        self.activity_timer = 0
        self.hop_progress = 0.0
        self.hop_vx = 0.0
        self.hop_vy = 0.0
        self.paused = False

        # Sistem Marah Progresif (0-100)
        self.anger = random.uniform(0.0, 15.0)
        self.angry_pulse = 0.0

        # Fisika Lempar
        self.throw_vx = 0.0
        self.throw_vy = 0.0
        self.throw_vz = 0.0
        self.throw_bounces = 0
        self.drag_history = []
        self.last_mouse_x = 0

        # Bajak Kursor
        self.hijack_timer = 0
        self.hijack_vx = 0.0
        self.hijack_vy = 0.0
        self.hijack_fly = False
        self.hijack_pause_timer = 0
        self.hijack_cooldown = random.randint(140, 280)

        # Target Benih (Seed)
        self.target_seed = None
        self.eat_timer = 0
        self.eat_calm_per_frame = 0.0

        # Tarik Foto / Joke Notepad / Math Notepad (33% / 33% / 33%)
        self.pull_kind = "photo"
        self.edge_side = "left"
        self.pull_style = "walk"
        self.drop_x = 140.0
        self.drop_y = 140
        self.pending_spec = None
        self.pending_idx = -1
        self.pending_photo = None
        self.pending_photo_angry = False
        self.reserved_rect = None
        self.active_item = None
        self.offscreen_grab_wait = 0
        self.next_pull_timer = random.randint(360, 720)

        self.canvas.bind("<ButtonPress-1>", self.on_grab_start)
        self.canvas.bind("<B1-Motion>", self.on_grab_move)
        self.canvas.bind("<ButtonRelease-1>", self.on_grab_end)
        self.canvas.bind("<Button-3>", lambda e: self.mgr.show_menu(e, self))

        self.draw()
        self.win.update_idletasks()
        self.mover.move(self.x, self.y, force=True)
        self.win.deiconify()
        self.mover.move(self.x, self.y, force=True)

    @property
    def is_annoyed(self):
        return self.anger >= 35.0

    @property
    def is_furious(self):
        return self.anger >= 70.0

    def mood_label(self):
        if self.anger >= 70.0:
            return "Furious"
        if self.anger >= 35.0:
            return "Angry"
        return "Peaceful"

    def add_anger(self, amount):
        self.anger = max(0.0, min(100.0, self.anger + amount))
        if amount > 10:
            self.mouth_open = 3.6

    def _pick_waypoint(self):
        self.target_x = random.uniform(50, max(120, self.sw - self.win_w - 50))
        self.target_y = random.uniform(60, max(150, self.sh - self.win_h - 60))

    def _turn_toward(self, target_angle, max_step=0.16):
        diff = (target_angle - self.angle + math.pi) % (2 * math.pi) - math.pi
        if abs(diff) <= max_step:
            self.angle = target_angle
        else:
            self.angle += max_step if diff > 0 else -max_step

    def notice_seed(self, seed):
        """Dipanggil ketika user mengambil/melempar benih atau bebek melihat benih di tanah."""
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "eat_seed"):
            return
        self.target_seed = seed
        self.state = "chase_seed"
        self.mouth_open = 2.8
        self.win.lift()

    def _pilih_aktivitas_karakter(self):
        prank_prob = min(0.85, self.persona["base_prank"] + (self.anger / 100.0) * 0.72)
        if self.hijack_cooldown <= 0 and not self.mgr.is_cursor_hijacked() and random.random() < prank_prob:
            self.start_cursor_chase()
            return

        weights = dict(self.persona["weights"])
        if self.is_furious:
            weights["sit"] = 0.02
            weights["run"] += 0.35
            weights["fly"] += 0.20
        elif self.is_annoyed:
            weights["sit"] *= 0.35
            weights["run"] += 0.18
        else:
            weights["sit"] += 0.18

        opsi = list(weights.keys())
        bobot = list(weights.values())
        pilihan = random.choices(opsi, weights=bobot, k=1)[0]

        if pilihan == "sit":
            self.start_sit()
        elif pilihan == "run":
            self.start_run()
        elif pilihan == "hop":
            self.start_hop()
        elif pilihan == "fly":
            self.start_fly()

    def start_sit(self):
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "steal_cursor", "eat_seed"):
            return
        self.state = "sit"
        self.activity_timer = random.randint(90, 190)

    def start_run(self):
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "steal_cursor", "eat_seed"):
            return
        self.state = "run"
        self._pick_waypoint()
        self.activity_timer = random.randint(60, 115)

    def start_hop(self):
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "hop", "steal_cursor", "eat_seed"):
            return
        self.state = "hop"
        self.hop_progress = 0.0
        self._pick_waypoint()
        ang = math.atan2(self.target_y - self.y, self.target_x - self.x)
        self.angle = ang
        self.hop_vx = math.cos(ang) * 3.8
        self.hop_vy = math.sin(ang) * 3.8
        self.mouth_open = 2.6

    def start_fly(self):
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "steal_cursor", "eat_seed"):
            return
        self.state = "fly"
        self._pick_waypoint()
        self.activity_timer = random.randint(95, 175)

    def start_cursor_chase(self):
        if self.state in ("grabbed", "thrown", "go_to_edge", "grab_offscreen", "drag_in", "steal_cursor", "eat_seed"):
            return
        self.state = "chase_cursor"
        self.activity_timer = 180
        self.hijack_fly = random.random() < (0.60 if self.is_annoyed else 0.40)

    def release_pull_task(self):
        self.active_item = None
        self.reserved_rect = None
        self.pending_spec = None
        self.pending_photo = None

    def start_pull_sequence(self, kind=None):
        if self.state in ("go_to_edge", "grab_offscreen", "drag_in", "grabbed", "thrown", "steal_cursor", "eat_seed"):
            return

        # Peluang seimbang: 33.3% Foto, 33.3% English Joke Notepad, 33.3% Math Notepad
        if kind is None:
            kind = random.choice(["photo", "note", "math"])

        if kind == "photo":
            is_angry_pic = self.is_annoyed
            filename = self.mgr.ambil_foto_sesuai_mood(is_angry=is_angry_pic)
            w, h = self.mgr.get_photo_card_size(filename)
            slot = self.mgr.cari_slot_layar(w, h)
            if slot is None:
                return
            drop_x, drop_y, side = slot
            self.pull_kind = "photo"
            self.pending_photo = filename
            self.pending_photo_angry = is_angry_pic
            self.pending_idx = -1
            self.pending_spec = {"w": w, "h": h}
        elif kind == "math":
            w, h = 278, 205
            slot = self.mgr.cari_slot_layar(w, h)
            if slot is None:
                return
            drop_x, drop_y, side = slot
            self.pull_kind = "math"
            self.pending_photo = None
            self.pending_idx = -1
            self.pending_spec = {"w": w, "h": h}
        else:
            idx, spec = self.mgr.ambil_joke_unik()
            slot = self.mgr.cari_slot_layar(spec["w"], spec["h"])
            if slot is None:
                return
            drop_x, drop_y, side = slot
            self.pull_kind = "note"
            self.pending_photo = None
            self.pending_idx = idx
            self.pending_spec = spec

        self.drop_x = float(drop_x)
        self.drop_y = int(drop_y)
        self.edge_side = side

        if self.is_furious:
            self.pull_style = random.choice(["run", "fly", "run"])
        elif self.is_annoyed:
            self.pull_style = random.choice(["run", "fly", "hop"])
        else:
            self.pull_style = random.choice(self.persona["pull_styles"])

        self.reserved_rect = (
            float(drop_x),
            float(drop_y),
            float(drop_x + self.pending_spec["w"]),
            float(drop_y + self.pending_spec["h"]),
        )

        self.state = "go_to_edge"
        self.pause_frames = 0

        if side == "left":
            self.target_x = -126.0
            self.target_y = float(drop_y - 16)
        elif side == "right":
            self.target_x = float(self.sw + 10)
            self.target_y = float(drop_y - 16)
        elif side == "top":
            self.target_x = float(drop_x + self.pending_spec["w"] * 0.5 - self.cx)
            self.target_y = -126.0
        else:
            self.target_x = float(drop_x + self.pending_spec["w"] * 0.5 - self.cx)
            self.target_y = float(self.sh + 10)

    # =========================================================================
    # MEKANIK PEGANG, GOYANG, & LEMPAR
    # =========================================================================
    def on_grab_start(self, event):
        self.release_pull_task()
        self.target_seed = None
        self.state = "grabbed"
        self.last_mouse_x = event.x_root
        self.sway_vel = 0.0
        self.add_anger(12.0)
        now = time.perf_counter()
        self.drag_history = [(event.x_root, event.y_root, now)]
        self.win.lift()
        self.x = event.x_root - self.cx
        self.y = event.y_root - 54
        self.mover.move(self.x, self.y)

    def on_grab_move(self, event):
        if self.state != "grabbed":
            return
        dx = event.x_root - self.last_mouse_x
        self.last_mouse_x = event.x_root

        if abs(dx) > 6:
            self.add_anger(0.75)

        now = time.perf_counter()
        self.drag_history.append((event.x_root, event.y_root, now))
        if len(self.drag_history) > 6:
            self.drag_history.pop(0)

        self.sway_vel = max(-14.0, min(14.0, self.sway_vel - dx * 0.45))
        if abs(dx) > 1.5:
            self._turn_toward(0.0 if dx > 0 else math.pi, 0.14)

        self.x = event.x_root - self.cx
        self.y = event.y_root - 54
        self.mover.move(self.x, self.y)

    def on_grab_end(self, event):
        if self.state != "grabbed":
            return

        vx, vy = 0.0, 0.0
        if len(self.drag_history) >= 2:
            x0, y0, t0 = self.drag_history[0]
            x1, y1, t1 = self.drag_history[-1]
            dt = max(0.016, t1 - t0)
            vx = ((x1 - x0) / dt) * 0.04
            vy = ((y1 - y0) / dt) * 0.04

        speed = math.hypot(vx, vy)
        if speed > 6.5:
            max_v = 34.0
            if speed > max_v:
                scale = max_v / speed
                vx *= scale
                vy *= scale
            self.throw_vx = vx
            self.throw_vy = vy
            self.throw_vz = min(12.0, speed * 0.35)
            self.throw_bounces = 0
            self.state = "thrown"
            self.mouth_open = 4.0
            self.add_anger(22.0 + min(24.0, speed * 0.8))
        else:
            self.state = "landing"
            self._pick_waypoint()

    # =========================================================================
    # UPDATE AI, KEJAR BENIH, ANIMASI MAKAN, TARIK 33/33/33
    # =========================================================================
    def update(self):
        if self.paused:
            return

        if self.hijack_cooldown > 0:
            self.hijack_cooldown -= 1

        if self.happy_timer > 0:
            self.happy_timer -= 1

        new_particles = []
        for p in self.heart_particles:
            p["x"] += p["vx"]
            p["y"] += p["vy"]
            p["life"] -= 1
            if p["life"] > 0:
                new_particles.append(p)
        self.heart_particles = new_particles

        if self.is_annoyed:
            self.angry_pulse += 0.25 + (self.anger / 100.0) * 0.18

        if self.state == "sit":
            self.anger = max(0.0, self.anger - 0.14)
        elif self.state in ("wander", "fly", "hop", "enter"):
            self.anger = max(0.0, self.anger - 0.045)

        target_sit = 1.0 if self.state == "sit" else 0.0
        self.sit_amount += (target_sit - self.sit_amount) * 0.18

        if self.state == "chase_seed":
            seed = self.target_seed
            if not seed or not seed.alive or (seed.state == "being_eaten" and seed.eater_duck is not self):
                self.target_seed = None
                self.state = "wander"
                self._pick_waypoint()
                return

            sx, sy = seed.center_world()
            beak_x = self.x + self.cx + math.cos(self.angle) * 20
            beak_y = self.y + self.cy - 10
            dx = sx - beak_x
            dy = sy - beak_y
            dist = math.hypot(dx, dy)

            self._turn_toward(math.atan2(dy, dx), 0.26)
            self.wing_open += (0.55 - self.wing_open) * 0.25
            self.wing_phase += 0.65
            self.mouth_open = 2.6

            if seed.state == "held":
                if dist > 42:
                    spd = 6.0 * self.speed_factor
                    self.x += (dx / dist) * spd
                    self.y += (dy / dist) * spd
                    self.walk_phase += 0.78
                    self.lift_z = abs(math.sin(self.walk_phase * 0.5)) * 8.0
                else:
                    self.walk_phase += 0.45
                    self.lift_z = abs(math.sin(self.walk_phase)) * 12.0
            else:
                if dist < 34:
                    seed.state = "being_eaten"
                    seed.eater_duck = self
                    self.state = "eat_seed"
                    self.eat_timer = 34
                    self.peck_phase = 0.0
                    self.lift_z = 0.0
                    self.wing_open = 0.0
                    total_calm = 48.0 if seed.was_player_handled else 22.0
                    self.eat_calm_per_frame = total_calm / float(self.eat_timer)
                    self.happy_timer = 75
                    return

                spd = 6.4 * self.speed_factor
                self.x += (dx / max(1.0, dist)) * spd
                self.y += (dy / max(1.0, dist)) * spd
                self.walk_phase += 0.80
                self.lift_z *= 0.7

            self.mover.move(self.x, self.y)
            return

        if self.state == "eat_seed":
            self.peck_phase += 0.65
            self.lift_z = 0.0
            self.wing_open = 0.25 + abs(math.sin(self.peck_phase * 0.5)) * 0.35
            self.wing_phase += 0.55
            self.mouth_open = 1.2 + abs(math.sin(self.peck_phase)) * 2.4

            self.anger = max(0.0, self.anger - self.eat_calm_per_frame)

            if self.eat_timer % 5 == 0:
                self.heart_particles.append(
                    {
                        "kind": "crumb",
                        "x": self.cx + math.cos(self.angle) * 26 + random.uniform(-4, 4),
                        "y": self.cy - 4,
                        "vx": random.uniform(-1.8, 1.8),
                        "vy": random.uniform(-2.6, -1.0),
                        "life": 16,
                    }
                )
            if self.eat_timer % 8 == 0:
                self.heart_particles.append(
                    {
                        "kind": "heart",
                        "x": self.cx + random.uniform(-12, 12),
                        "y": self.cy - 40,
                        "vx": random.uniform(-0.4, 0.4),
                        "vy": -1.4,
                        "life": 26,
                    }
                )

            self.eat_timer -= 1
            if self.eat_timer <= 0:
                self.target_seed = None
                self.peck_phase = 0.0
                self.mouth_open = 0.0
                self.state = "sit" if self.anger < 35.0 else "wander"
                self.activity_timer = random.randint(65, 110)
            return

        if self.state == "grabbed":
            self.add_anger(0.18)
            self.lift_z += (22.0 - self.lift_z) * 0.30
            self.wing_open += (1.0 - self.wing_open) * 0.35
            self.wing_phase += 0.95
            self.wiggle_phase += 0.60
            self.sway_vel += -self.sway_x * 0.24
            self.sway_vel *= 0.80
            self.sway_x += self.sway_vel
            self.mouth_open = 2.4 + abs(math.sin(self.wiggle_phase * 0.6)) * 1.6
            return

        if self.state == "thrown":
            self.wing_open = 1.0
            self.wing_phase += 1.05
            self.wiggle_phase += 0.75
            self.angle += 0.32 if self.throw_vx >= 0 else -0.32

            self.x += self.throw_vx
            self.y += self.throw_vy
            self.throw_vx *= 0.97
            self.throw_vy = self.throw_vy * 0.97 + 0.55

            self.lift_z = max(0.0, self.lift_z + self.throw_vz)
            self.throw_vz -= 0.85
            if self.lift_z <= 0.0 and self.throw_vz < 0:
                self.lift_z = 0.0
                if abs(self.throw_vz) > 2.5:
                    self.throw_vz = -self.throw_vz * 0.45
                else:
                    self.throw_vz = 0.0

            min_x, max_x = 4.0, float(self.sw - self.win_w - 4)
            min_y, max_y = 4.0, float(self.sh - self.win_h - 4)
            bounced = False
            if self.x < min_x:
                self.x = min_x
                self.throw_vx = abs(self.throw_vx) * 0.72
                bounced = True
            elif self.x > max_x:
                self.x = max_x
                self.throw_vx = -abs(self.throw_vx) * 0.72
                bounced = True

            if self.y < min_y:
                self.y = min_y
                self.throw_vy = abs(self.throw_vy) * 0.72
                bounced = True
            elif self.y > max_y:
                self.y = max_y
                self.throw_vy = -abs(self.throw_vy) * 0.65
                self.throw_vx *= 0.85
                bounced = True

            if bounced:
                self.throw_bounces += 1
                self.add_anger(6.0)
                self.mouth_open = 3.8

            self.mover.move(self.x, self.y)

            if (
                math.hypot(self.throw_vx, self.throw_vy) < 2.2
                and self.lift_z <= 0.5
                or self.throw_bounces >= 5
            ):
                self.state = "landing"
                self._pick_waypoint()
            return

        if self.state == "landing":
            self.lift_z *= 0.72
            self.wing_open *= 0.78
            self.wing_phase += 0.45
            self.sway_x *= 0.70
            self.mouth_open *= 0.75
            if self.lift_z < 0.8:
                self.lift_z = 0.0
                self.wing_open = 0.0
                self.sway_x = 0.0
                self.mouth_open = 0.0
                self.x = max(10.0, min(float(self.sw - self.win_w - 10), self.x))
                self.y = max(10.0, min(float(self.sh - self.win_h - 10), self.y))
                self.state = "wander"
                if self.is_furious and not self.mgr.is_cursor_hijacked() and random.random() < 0.65:
                    self.start_cursor_chase()
            self.mover.move(self.x, self.y)
            return

        if self.state == "chase_cursor":
            try:
                px, py = self.mgr.root.winfo_pointerxy()
            except Exception:
                self.state = "wander"
                return

            beak_x = self.x + self.cx + math.cos(self.angle) * 24
            beak_y = self.y + self.cy - 28 - self.lift_z
            dx = px - beak_x
            dy = py - beak_y
            dist = math.hypot(dx, dy)

            if self.hijack_fly:
                self.lift_z += (24.0 - self.lift_z) * 0.2
                self.wing_open += (1.0 - self.wing_open) * 0.25
                self.wing_phase += 0.65
            else:
                self.lift_z *= 0.75
                self.wing_open += (0.4 - self.wing_open) * 0.2
                self.wing_phase += 0.5

            if dist < 26:
                self.state = "steal_cursor"
                anger_ratio = self.anger / 100.0
                min_hold = int(80 + anger_ratio * 140)
                max_hold = int(200 + anger_ratio * 320)
                self.hijack_timer = random.randint(min_hold, max_hold)
                self.hijack_pause_timer = 0
                self.hijack_cooldown = int(random.randint(280, 500) * (1.1 - anger_ratio * 0.65))
                self.mouth_open = 1.6
                esc_ang = random.uniform(0, math.pi * 2)
                spd = 3.8 + anger_ratio * 3.0
                self.hijack_vx = math.cos(esc_ang) * spd
                self.hijack_vy = math.sin(esc_ang) * spd
                self.win.lift()
                return

            self._turn_toward(math.atan2(dy, dx), 0.24)
            chase_speed = 4.8 + (self.anger / 100.0) * 2.8
            self.x += (dx / max(1.0, dist)) * chase_speed
            self.y += (dy / max(1.0, dist)) * chase_speed
            self.walk_phase += 0.70
            self.mouth_open = 3.2

            self.activity_timer -= 1
            if self.activity_timer <= 0:
                self.hijack_cooldown = 180
                self.state = "wander"
                self._pick_waypoint()

            self.mover.move(self.x, self.y)
            return

        if self.state == "steal_cursor":
            if self.hijack_fly:
                self.lift_z += (26.0 - self.lift_z) * 0.2
                self.wing_open = 1.0
                self.wing_phase += 0.72
            else:
                self.lift_z *= 0.75

            if self.hijack_pause_timer > 0:
                self.hijack_pause_timer -= 1
                if random.random() < 0.05:
                    self._turn_toward(self.angle + random.uniform(-0.8, 0.8), 0.15)
            else:
                if not self.hijack_fly:
                    self.walk_phase += 0.62
                self.x += self.hijack_vx
                self.y += self.hijack_vy

                if self.x < 45 or self.x > self.sw - self.win_w - 45:
                    self.hijack_vx = -self.hijack_vx
                if self.y < 45 or self.y > self.sh - self.win_h - 45:
                    self.hijack_vy = -self.hijack_vy

                if random.random() < 0.025:
                    ang = random.uniform(0, math.pi * 2)
                    spd = 3.8 + (self.anger / 100.0) * 2.8
                    self.hijack_vx = math.cos(ang) * spd
                    self.hijack_vy = math.sin(ang) * spd
                elif random.random() < 0.015:
                    self.hijack_pause_timer = random.randint(25, 65)

                self._turn_toward(math.atan2(self.hijack_vy, self.hijack_vx), 0.22)

            self.mover.move(self.x, self.y)

            beak_world_x = max(15, min(self.sw - 15, self.x + self.cx + math.cos(self.angle) * 25))
            beak_world_y = max(15, min(self.sh - 15, self.y + self.cy - 28 - self.lift_z))
            set_os_cursor_pos(beak_world_x, beak_world_y)

            self.hijack_timer -= 1
            if self.hijack_timer <= 0:
                self.anger = max(0.0, self.anger - 12.0)
                self.mouth_open = 3.5
                self.state = "landing" if self.hijack_fly else "wander"
                self._pick_waypoint()
            return

        if self.state == "enter":
            self.lift_z *= 0.75
            self.wing_open *= 0.8
            dx = self.target_x - self.x
            dy = self.target_y - self.y
            dist = math.hypot(dx, dy)
            if dist < 10:
                self.state = "wander"
                self.pause_frames = random.randint(15, 35)
                self._pick_waypoint()
                return
            self._turn_toward(math.atan2(dy, dx), 0.16)
            speed = 2.25 * self.speed_factor
            self.x += (dx / dist) * speed
            self.y += (dy / dist) * speed
            self.walk_phase += 0.34

        elif self.state == "wander":
            self.lift_z *= 0.75
            self.wing_open *= 0.82
            self.sway_x *= 0.75
            self.mouth_open *= 0.82

            total_windows = len(self.mgr.notes) + len(self.mgr.photos) + len(self.mgr.math_notes)
            if total_windows < self.mgr.max_items_on_screen:
                if self.next_pull_timer > 0:
                    self.next_pull_timer -= 1
                else:
                    cooldown_scale = 0.65 if self.is_furious else (0.85 if self.is_annoyed else 1.0)
                    self.next_pull_timer = int(random.randint(600, 1150) * cooldown_scale)
                    self.start_pull_sequence(kind=None)
                    return

            if self.pause_frames > 0:
                self.pause_frames -= 1
                if self.pause_frames == 0:
                    if random.random() < 0.68:
                        self._pilih_aktivitas_karakter()
                        return
                    self._pick_waypoint()
                return

            dx = self.target_x - self.x
            dy = self.target_y - self.y
            dist = math.hypot(dx, dy)
            if dist < 12:
                self.pause_frames = random.randint(25, 65)
                return

            self._turn_toward(math.atan2(dy, dx), 0.15)
            anger_boost = (self.anger / 100.0) * 1.6
            speed = (2.6 + anger_boost) * self.speed_factor
            self.x += math.cos(self.angle) * speed
            self.y += math.sin(self.angle) * speed
            self.walk_phase += 0.36 + (self.anger / 100.0) * 0.22

        elif self.state == "sit":
            self.lift_z *= 0.75
            self.wing_open *= 0.80
            self.mouth_open *= 0.80
            if random.random() < 0.03:
                self._turn_toward(self.angle + random.uniform(-0.9, 0.9), 0.12)
            self.activity_timer -= 1
            if self.activity_timer <= 0 or self.is_furious:
                self.state = "wander"
                self._pick_waypoint()

        elif self.state == "run":
            self.lift_z *= 0.75
            self.wing_open += (0.35 - self.wing_open) * 0.2
            self.wing_phase += 0.45
            dx = self.target_x - self.x
            dy = self.target_y - self.y
            dist = math.hypot(dx, dy)
            if dist < 16:
                self._pick_waypoint()
            else:
                self._turn_toward(math.atan2(dy, dx), 0.22)
                speed = (5.4 + (self.anger / 100.0) * 1.2) * self.speed_factor
                self.x += math.cos(self.angle) * speed
                self.y += math.sin(self.angle) * speed
                self.walk_phase += 0.75

            self.activity_timer -= 1
            if self.activity_timer <= 0:
                self.state = "wander"
                self.pause_frames = 20

        elif self.state == "hop":
            self.hop_progress += 0.055
            if self.hop_progress >= 1.0:
                self.hop_progress = 0.0
                self.lift_z = 0.0
                self.wing_open = 0.0
                self.mouth_open = 0.0
                if self.persona_name == "Zoomies Cat" and random.random() < 0.45:
                    self.start_hop()
                else:
                    self.state = "wander"
                    self.pause_frames = 18
                return

            arc = math.sin(self.hop_progress * math.pi)
            self.lift_z = arc * 26.0
            self.wing_open = arc * 0.75
            self.wing_phase += 0.55
            self.x = max(10.0, min(float(self.sw - self.win_w - 10), self.x + self.hop_vx))
            self.y = max(10.0, min(float(self.sh - self.win_h - 10), self.y + self.hop_vy))

        elif self.state == "fly":
            self.lift_z += (26.0 - self.lift_z) * 0.14
            self.wing_open += (1.0 - self.wing_open) * 0.25
            self.wing_phase += 0.62

            dx = self.target_x - self.x
            dy = self.target_y - self.y
            dist = math.hypot(dx, dy)
            if dist < 24:
                self._pick_waypoint()
            else:
                self._turn_toward(math.atan2(dy, dx), 0.12)
                speed = 4.4 * self.speed_factor
                self.x += math.cos(self.angle) * speed
                self.y += math.sin(self.angle) * speed

            self.activity_timer -= 1
            if self.activity_timer <= 0:
                self.state = "landing"
                self._pick_waypoint()

        elif self.state == "go_to_edge":
            if self.pull_style == "fly":
                self.lift_z += (28.0 - self.lift_z) * 0.18
                self.wing_open += (1.0 - self.wing_open) * 0.25
                self.wing_phase += 0.65
                speed = 4.6 * self.speed_factor
            elif self.pull_style == "run":
                self.lift_z *= 0.75
                self.wing_open += (0.35 - self.wing_open) * 0.2
                self.wing_phase += 0.50
                speed = 5.0 * self.speed_factor
            elif self.pull_style == "hop":
                self.pull_phase += 0.28
                self.lift_z = abs(math.sin(self.pull_phase)) * 20.0
                self.wing_open = 0.65
                self.wing_phase += 0.55
                speed = 4.0 * self.speed_factor
            else:
                self.lift_z *= 0.75
                self.wing_open *= 0.80
                speed = 3.2 * self.speed_factor

            dx = self.target_x - self.x
            dy = self.target_y - self.y
            dist = math.hypot(dx, dy)

            if dist < 8:
                self.x = self.target_x
                self.y = self.target_y
                self.mover.move(self.x, self.y)
                self.offscreen_grab_wait = 8
                self.state = "grab_offscreen"
                return

            self._turn_toward(math.atan2(dy, dx), 0.22)
            self.x += (dx / dist) * speed
            self.y += (dy / dist) * speed
            self.walk_phase += 0.48

        elif self.state == "grab_offscreen":
            self.offscreen_grab_wait -= 1
            if self.offscreen_grab_wait > 0:
                return

            spec = self.pending_spec
            if not spec:
                self.release_pull_task()
                self.state = "wander"
                return

            obj_w, obj_h = spec["w"], spec["h"]
            obj_x = self.drop_x
            obj_y = self.drop_y

            if self.edge_side == "left":
                self.angle = math.pi
                start_x = (self.x + 36) - obj_w
                start_y = obj_y
            elif self.edge_side == "right":
                self.angle = 0.0
                start_x = self.x + 96
                start_y = obj_y
            elif self.edge_side == "top":
                self.angle = -math.pi * 0.5
                start_x = obj_x
                start_y = (self.y + 46) - obj_h
            else:
                self.angle = math.pi * 0.5
                start_x = obj_x
                start_y = self.y + 84

            if self.pull_kind == "photo":
                card = PhotoCard(
                    self.mgr.root,
                    start_x,
                    start_y,
                    self.pending_photo,
                    self.pending_photo_angry,
                    obj_w,
                    obj_h,
                    self.mgr.on_photo_closed,
                )
                self.mgr.photos.append(card)
                self.active_item = card
            elif self.pull_kind == "math":
                m_note = MathNotepad(
                    self.mgr.root,
                    start_x,
                    start_y,
                    self.mgr.user_age,
                    self,
                    self.mgr.on_math_closed,
                    self.mgr.on_math_wrong,
                )
                self.mgr.math_notes.append(m_note)
                self.active_item = m_note
            else:
                note = NotepadNote(
                    self.mgr.root, start_x, start_y, self.pending_idx, spec, self.mgr.on_note_closed
                )
                self.mgr.notes.append(note)
                self.active_item = note

            self.pull_phase = 0.0
            self.state = "drag_in"
            self.win.lift()
            return

        elif self.state == "drag_in":
            self.pull_phase += 0.25
            self.mouth_open = 2.0

            if self.pull_style == "fly":
                self.lift_z += (24.0 - self.lift_z) * 0.2
                self.wing_open = 1.0
                self.wing_phase += 0.68
                tug_pulse = 2.7 + math.sin(self.pull_phase) * 0.6
            elif self.pull_style == "hop":
                self.lift_z = abs(math.sin(self.pull_phase * 1.2)) * 18.0
                self.wing_open = 0.65
                self.wing_phase += 0.55
                tug_pulse = 1.7 + abs(math.sin(self.pull_phase * 1.2)) * 2.5
            elif self.pull_style == "run":
                self.lift_z *= 0.75
                self.wing_open = 0.35
                self.wing_phase += 0.50
                tug_pulse = 3.0 + max(0.0, math.sin(self.pull_phase)) * 1.7
            else:
                self.lift_z *= 0.75
                self.wing_open = 0.25
                tug_pulse = 1.8 + max(0.0, math.sin(self.pull_phase)) * 2.1

            pulled_obj = self.active_item

            if self.edge_side == "left":
                self.angle = math.pi
                self.x += tug_pulse
                self.walk_phase -= 0.40
                if pulled_obj:
                    beak_tip_x = self.x + 36
                    new_nx = beak_tip_x - pulled_obj.w
                    pulled_obj.set_pos(new_nx, pulled_obj.y)
                    reached = new_nx >= self.drop_x
                else:
                    reached = True
            elif self.edge_side == "right":
                self.angle = 0.0
                self.x -= tug_pulse
                self.walk_phase -= 0.40
                if pulled_obj:
                    beak_tip_x = self.x + 96
                    pulled_obj.set_pos(beak_tip_x, pulled_obj.y)
                    reached = beak_tip_x <= self.drop_x
                else:
                    reached = True
            elif self.edge_side == "top":
                self.angle = -math.pi * 0.5
                self.y += tug_pulse
                self.walk_phase -= 0.40
                if pulled_obj:
                    beak_tip_y = self.y + 46
                    new_ny = beak_tip_y - pulled_obj.h
                    pulled_obj.set_pos(pulled_obj.x, new_ny)
                    reached = new_ny >= self.drop_y
                else:
                    reached = True
            else:
                self.angle = math.pi * 0.5
                self.y -= tug_pulse
                self.walk_phase -= 0.40
                if pulled_obj:
                    beak_tip_y = self.y + 84
                    pulled_obj.set_pos(pulled_obj.x, beak_tip_y)
                    reached = beak_tip_y <= self.drop_y
                else:
                    reached = True

            if reached:
                was_flying = self.lift_z > 4.0
                self.release_pull_task()
                self.mouth_open = 3.2
                self.state = "landing" if was_flying else "wander"
                self._pick_waypoint()

        self.mover.move(self.x, self.y)

    # =========================================================================
    # RENDER BEBEK 360° + ANIMASI MATUK BENIH + EKSPRESI SENANG & MARAH
    # =========================================================================
    def _proj(self, fwd, right, z, fx, fy, rx, ry, body_sway):
        sx = self.cx + fwd * fx + right * rx + body_sway
        sy = self.cy + (fwd * fy + right * ry) * 0.58 - z
        return sx, sy

    def _oval(self, x, y, rx, ry, fill, outline="", width=0):
        self.canvas.create_oval(x - rx, y - ry, x + rx, y + ry, fill=fill, outline=outline, width=width)

    def draw(self):
        self.canvas.delete("all")

        fx = math.cos(self.angle)
        fy = math.sin(self.angle)
        rx = -math.sin(self.angle)
        ry = math.cos(self.angle)

        is_grabbed = self.state in ("grabbed", "thrown")
        is_pulling = self.state == "drag_in"
        is_eating = self.state == "eat_seed"
        is_chasing_seed = self.state == "chase_seed"
        is_running = self.state in ("run", "chase_cursor", "chase_seed") or (
            self.state in ("go_to_edge", "drag_in") and self.pull_style == "run"
        )
        is_flying = self.lift_z > 5.0
        is_moving = (not self.paused) and (
            (self.state in ("enter", "run", "go_to_edge", "drag_in", "chase_cursor", "steal_cursor", "chase_seed"))
            or (self.state == "wander" and self.pause_frames == 0)
        )
        happy = is_eating or self.happy_timer > 0

        if is_grabbed:
            wiggle = math.sin(self.wiggle_phase) * 5.5 + self.sway_x * 0.65
            bob = math.cos(self.wiggle_phase * 2.0) * 1.4
            tug_lean = 0.0
        else:
            wiggle = 0.0
            bob = abs(math.sin(self.walk_phase)) * (2.6 if is_running else 1.6) if is_moving else 0.0
            if is_pulling:
                tug_lean = -3.2 * max(0.0, math.sin(self.pull_phase))
            elif is_running:
                tug_lean = 2.6
            else:
                tug_lean = 0.0

        sit = self.sit_amount
        z_base = max(0.0, self.lift_z + bob - sit * 8.0)

        # Palet warna bulu kucing oranye tabby (berubah sesuai mood)
        if self.is_furious:
            fur, fur_dark, belly, edge = "#f2893a", "#b45309", "#fde6cf", "#dc2626"
        elif self.is_annoyed:
            fur, fur_dark, belly, edge = "#f19a45", "#b9651b", "#fdebd0", "#f97316"
        else:
            fur, fur_dark, belly, edge = "#f0a54a", "#c2701f", "#fff3dc", "#8a4b14"
        puff = 1.14 if self.is_furious else 1.0  # bulu mengembang saat murka

        sh_scale = max(0.45, 1.0 - self.lift_z / 65.0)
        self._oval(self.cx, self.cy + 6, 18 * sh_scale, 7 * sh_scale, fill="#94a3b8")

        if is_running and not is_flying and int(self.walk_phase * 2) % 2 == 0:
            dx_p, dy_p = self._proj(-20, random.uniform(-4, 4), 2, fx, fy, rx, ry, 0.0)
            self._oval(dx_p, dy_p, 3.0, 2.0, fill="#cbd5e1")

        # ---- 4 kaki (gerak diagonal) ----
        for off, side, ph in ((9.0, -1, 0.0), (9.0, 1, math.pi), (-9.0, -1, math.pi), (-9.0, 1, 0.0)):
            is_front = off > 0
            hip = self._proj(off, side * 4.4, z_base + 9, fx, fy, rx, ry, wiggle * 0.8)
            if is_grabbed:
                kick = math.sin(self.wiggle_phase * 1.55 + ph) * 8.0
                foot = (
                    hip[0] + kick * 0.5 + wiggle * 0.3,
                    hip[1] + 11 + math.cos(self.wiggle_phase * 1.55 + ph) * 3.0,
                )
            elif is_flying:
                foot = self._proj(off + (9 if is_front else -9), side * 4.4, max(2.0, z_base - 1), fx, fy, rx, ry, 0.0)
            elif sit > 0.5 and not is_front:
                foot = self._proj(off + 7, side * 6.5, 0.5, fx, fy, rx, ry, 0.0)
            else:
                amp = 7.5 if is_running else 5.5
                stride = math.sin(self.walk_phase + ph) * amp if is_moving else 0.0
                step_z = (
                    max(0.0, math.cos(self.walk_phase + ph)) * (5.0 if is_running else 3.2) if is_moving else 0.0
                )
                foot = self._proj(off + stride, side * 4.8, step_z, fx, fy, rx, ry, 0.0)
            self.canvas.create_line(hip[0], hip[1], foot[0], foot[1], fill=fur_dark, width=4.5, capstyle=tk.ROUND)
            self._oval(foot[0], foot[1], 3.6, 2.6, fill=belly, outline=fur_dark, width=1)

        # ---- titik-titik tubuh ----
        peck_dip = (math.sin(self.peck_phase) * 0.5 + 0.5) * 14.0 if is_eating else 0.0
        peck_fwd = (math.sin(self.peck_phase) * 0.5 + 0.5) * 6.0 if is_eating else 0.0

        rump = self._proj(-10 + tug_lean, 0, z_base + 13, fx, fy, rx, ry, wiggle)
        mid = self._proj(0 + tug_lean, 0, z_base + 13.5, fx, fy, rx, ry, wiggle * 0.85)
        chest = self._proj(9.5 + tug_lean * 0.7, 0, z_base + 14.5, fx, fy, rx, ry, wiggle * 0.65)
        neck = self._proj(
            12 + tug_lean * 0.4 + peck_fwd * 0.4, 0, z_base + 19 - peck_dip * 0.3, fx, fy, rx, ry, wiggle * 0.45
        )

        head_fwd = (19.0 if is_pulling else (18.0 if is_running else 17.0)) + peck_fwd
        head_z = ((z_base + 25) if is_pulling else (z_base + 27)) - peck_dip
        head_sway = wiggle * 0.25 if is_grabbed else 0.0
        head_pt = self._proj(head_fwd, 0, head_z, fx, fy, rx, ry, head_sway)
        snout_pt = self._proj(head_fwd + 6.5, 0, head_z - 3.0 - peck_dip * 0.1, fx, fy, rx, ry, head_sway)
        nose_pt = self._proj(head_fwd + 10.5, 0, head_z - 1.4 - peck_dip * 0.1, fx, fy, rx, ry, head_sway)

        def draw_tail():
            t = time.time()
            if self.is_furious:
                amp, spd, up = 2.0, 30.0, 12.0   # ekor tegak mengembang
            elif self.is_annoyed:
                amp, spd, up = 9.0, 16.0, 6.0    # ekor menyabet cepat
            elif happy:
                amp, spd, up = 5.0, 9.0, 14.0    # ekor tegak melengkung santai
            else:
                amp, spd, up = 7.0, (7.0 if is_moving else 3.5), 6.0
            if sit > 0.5:
                up -= 12.0
            base = self._proj(-14 + tug_lean, 0, z_base + 14, fx, fy, rx, ry, wiggle * 1.1)
            p1 = self._proj(-21 + tug_lean, math.sin(t * spd) * amp * 0.5, z_base + 17 + up * 0.5, fx, fy, rx, ry, wiggle * 1.15)
            p2 = self._proj(-25 + tug_lean, math.sin(t * spd - 0.8) * amp * 0.9, z_base + 23 + up, fx, fy, rx, ry, wiggle * 1.2)
            p3 = self._proj(-24 + tug_lean, math.sin(t * spd - 1.6) * amp * 1.2, z_base + 30 + up * 1.2, fx, fy, rx, ry, wiggle * 1.2)
            pts = [base[0], base[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]]
            w_out, w_in = (12, 9) if self.is_furious else (8, 5.5)
            self.canvas.create_line(*pts, fill=edge, width=w_out, capstyle=tk.ROUND, smooth=True)
            self.canvas.create_line(*pts, fill=fur, width=w_in, capstyle=tk.ROUND, smooth=True)
            self._oval(p3[0], p3[1], w_in * 0.5, w_in * 0.5, fill=fur_dark)

        def draw_body():
            for p, ox, oy in ((rump, 12.5, 10.5), (mid, 13.5, 11.0), (chest, 11.5, 10.2)):
                self._oval(p[0], p[1], ox * puff + 1.4, oy * puff + 1.4, fill=edge)
            self.canvas.create_line(neck[0], neck[1], head_pt[0], head_pt[1], fill=edge, width=15, capstyle=tk.ROUND)
            for p, ox, oy in ((rump, 12.5, 10.5), (mid, 13.5, 11.0), (chest, 11.5, 10.2)):
                self._oval(p[0], p[1], ox * puff, oy * puff, fill=fur)
            self._oval(mid[0], mid[1] + 5.5, 8.0, 3.4, fill=belly)
            self.canvas.create_line(neck[0], neck[1], head_pt[0], head_pt[1], fill=fur, width=12, capstyle=tk.ROUND)
            # garis-garis tabby di punggung
            for sp, dx in ((rump, -2), (mid, 0), (chest, 2)):
                self.canvas.create_line(sp[0] + dx - 3, sp[1] - 9, sp[0] + dx + 3, sp[1] - 6, fill=fur_dark, width=2, capstyle=tk.ROUND)
            # kalung toska + lonceng emas
            c1 = self._proj(11.0, -5.5, z_base + 17.5 - peck_dip * 0.3, fx, fy, rx, ry, wiggle * 0.45)
            c2 = self._proj(11.0, 5.5, z_base + 17.5 - peck_dip * 0.3, fx, fy, rx, ry, wiggle * 0.45)
            self.canvas.create_line(c1[0], c1[1], c2[0], c2[1], fill="#14b8a6", width=4, capstyle=tk.ROUND)
            bell = self._proj(12.0, 0, z_base + 13.5 - peck_dip * 0.3, fx, fy, rx, ry, wiggle * 0.45)
            self._oval(bell[0], bell[1], 2.6, 2.6, fill="#fbbf24", outline="#b45309", width=1)

        def draw_head_base():
            self._oval(head_pt[0], head_pt[1], 11.6, 10.4, fill=edge)
            self._oval(head_pt[0], head_pt[1], 10.2, 9.0, fill=fur)
            # garis tabby di dahi
            for dxs in (-3, 0, 3):
                self.canvas.create_line(head_pt[0] + dxs, head_pt[1] - 8.6, head_pt[0] + dxs, head_pt[1] - 5.6, fill=fur_dark, width=1.6)
            self._oval(snout_pt[0], snout_pt[1], 5.4, 4.2, fill=belly)
            if self.mouth_open > 0.6 or happy:
                mo = max(self.mouth_open, 1.5)
                self._oval(snout_pt[0], snout_pt[1] + 2.8 + mo * 0.3, 3.2, 1.4 + mo * 0.4, fill="#7f1d1d")
            else:
                self.canvas.create_line(snout_pt[0] - 3, snout_pt[1] + 3, snout_pt[0], snout_pt[1] + 4.2, snout_pt[0] + 3, snout_pt[1] + 3, fill=edge, width=1.2, smooth=True)
            if self.is_furious and not happy:
                for sd in (-1, 1):
                    fang = self._proj(head_fwd + 8.5, sd * 2.6, head_z - 5.0, fx, fy, rx, ry, head_sway)
                    self.canvas.create_polygon(
                        fang[0] - 1.2, fang[1], fang[0] + 1.2, fang[1], fang[0], fang[1] + 3.8,
                        fill="#ffffff", outline="#9ca3af",
                    )
            # hidung pink segitiga kecil
            self.canvas.create_polygon(
                nose_pt[0] - 2.6, nose_pt[1] - 1.6, nose_pt[0] + 2.6, nose_pt[1] - 1.6, nose_pt[0], nose_pt[1] + 1.8,
                fill="#f472b6", outline="#be185d",
            )
            # kumis
            for sd in (-1, 1):
                for k, dz in enumerate((-1.0, 1.2, 3.4)):
                    w0 = self._proj(head_fwd + 8.0, sd * 3.0, head_z - 2.2 + dz * 0.4, fx, fy, rx, ry, head_sway)
                    w1 = self._proj(head_fwd + 13.0 - k * 2.0, sd * 14.0, head_z - 3.5 + dz * 1.3, fx, fy, rx, ry, head_sway)
                    self.canvas.create_line(w0[0], w0[1], w1[0], w1[1], fill="#f1f5f9", width=1)

        def draw_ears():
            for side in (-1, 1):
                b1 = self._proj(head_fwd + 1.0, side * 3.0, head_z + 8.0, fx, fy, rx, ry, head_sway)
                b2 = self._proj(head_fwd - 8.0, side * 8.5, head_z + 5.0, fx, fy, rx, ry, head_sway)
                if self.is_furious:
                    tip = self._proj(head_fwd - 9.0, side * 17.0, head_z + 4.0, fx, fy, rx, ry, head_sway)   # telinga rata ke belakang
                elif self.is_annoyed:
                    tip = self._proj(head_fwd - 5.0, side * 11.5, head_z + 14.0, fx, fy, rx, ry, head_sway)
                else:
                    twitch = math.sin(time.time() * 9.0 + side) * 1.2 if (not is_moving and sit < 0.5) else 0.0
                    tip = self._proj(head_fwd - 3.5, side * 7.0 + twitch, head_z + 18.0, fx, fy, rx, ry, head_sway)
                self.canvas.create_polygon(b1[0], b1[1], b2[0], b2[1], tip[0], tip[1], fill=fur, outline=edge, width=2)
                m1 = ((b1[0] + tip[0]) / 2, (b1[1] + tip[1]) / 2)
                m2 = ((b2[0] + tip[0]) / 2, (b2[1] + tip[1]) / 2)
                mb = ((b1[0] + b2[0]) / 2, (b1[1] + b2[1]) / 2 + 1.0)
                self.canvas.create_polygon(m1[0], m1[1], m2[0], m2[1], mb[0], mb[1], fill="#fbcfe8", outline="")

        def draw_eyes():
            for side in (-1, 1):
                depth = 2.5 * fy + (side * 4.8) * ry
                if depth <= -0.6:
                    continue
                ex, ey = self._proj(head_fwd + 4.6, side * 4.6, head_z + 2.6, fx, fy, rx, ry, head_sway)
                if happy:
                    self.canvas.create_arc(
                        ex - 3.0, ey - 2.4, ex + 3.0, ey + 2.6,
                        start=15, extent=150, style=tk.ARC, outline="#0f172a", width=2,
                    )
                else:
                    iris = "#fb923c" if self.is_furious else "#a3e635"
                    self._oval(ex, ey, 3.3, 3.5, fill=iris, outline="#0f172a", width=1)
                    slit = 0.7 if self.is_annoyed else 1.1
                    self._oval(ex, ey, slit, 3.1, fill="#0f172a")
                    self._oval(ex - 1.0, ey - 1.3, 0.8, 0.8, fill="#ffffff")
                    if self.is_annoyed and not is_chasing_seed:
                        bx1, by1 = self._proj(head_fwd + 2.5, side * 7.5, head_z + 7.0, fx, fy, rx, ry, head_sway)
                        bx2, by2 = self._proj(head_fwd + 7.0, side * 3.0, head_z + 5.2, fx, fy, rx, ry, head_sway)
                        self.canvas.create_line(bx1, by1, bx2, by2, fill="#dc2626", width=2)

        if fy < -0.25:
            draw_head_base()
            draw_body()
            draw_tail()
            draw_ears()
            draw_eyes()
        else:
            draw_tail()
            draw_body()
            draw_head_base()
            draw_ears()
            draw_eyes()

        if is_chasing_seed:
            self.canvas.create_text(
                head_pt[0], head_pt[1] - 20, text="!", fill="#f59e0b", font=("Segoe UI", 12, "bold")
            )

        if self.is_annoyed and not is_eating and not is_chasing_seed:
            pulse = math.sin(self.angry_pulse) * 1.6
            ax = head_pt[0] - fx * 8 + 6
            ay = head_pt[1] - 15 + pulse
            col = "#dc2626" if self.is_furious else "#ea580c"
            self.canvas.create_line(ax - 3, ay - 3, ax - 1, ay - 1, fill=col, width=2)
            self.canvas.create_line(ax + 3, ay - 3, ax + 1, ay - 1, fill=col, width=2)
            self.canvas.create_line(ax - 3, ay + 3, ax - 1, ay + 1, fill=col, width=2)
            self.canvas.create_line(ax + 3, ay + 3, ax + 1, ay + 1, fill=col, width=2)
            if self.is_furious:
                puff_off = (self.angry_pulse * 4.0) % 14.0
                self._oval(
                    head_pt[0] - 6, head_pt[1] - 16 - puff_off,
                    2.6 + puff_off * 0.12, 2.2 + puff_off * 0.1, fill="#fecaca",
                )

        for p in self.heart_particles:
            if p["kind"] == "heart":
                self.canvas.create_text(p["x"], p["y"], text="♥", fill="#ec4899", font=("Segoe UI", 11, "bold"))
            else:
                self._oval(p["x"], p["y"], 2.3, 2.3, fill="#e7e5e4")

    def destroy(self):
        self.release_pull_task()
        if not self.is_primary:
            try:
                self.win.destroy()
            except Exception:
                pass


class DuckSwarmManager:
    """Mengelola kawanan bebek, tarikan 33/33/33 (Foto, Joke, Math), Benih 5 menit sekali, & timer overtime."""

    def __init__(self, root):
        self.root = root
        self.sw = root.winfo_screenwidth()
        self.sh = root.winfo_screenheight()

        screen_area = self.sw * self.sh
        self.max_items_on_screen = max(10, min(22, int(screen_area / 95000)))
        self.max_ducks = 10

        self.user_age = 15
        self.pet_config = _load_pet_config()
        try:
            if self.pet_config.get("age"):
                self.user_age = max(6, min(99, int(self.pet_config["age"])))
        except Exception:
            pass

        self.notes = []
        self.photos = []
        self.math_notes = []
        self.seeds = []

        # Benih jatuh otomatis 1 kali setiap 5 menit (300 detik)
        self.seed_spawn_interval = 300.0
        self.next_seed_spawn_ts = time.time() + self.seed_spawn_interval

        self.joke_deck = []
        self.last_joke_idx = -1
        self.angry_photo_deck = []
        self.chill_photo_deck = []
        self.photo_size_cache = {}

        self.ducks = []
        self.selected_duck = None
        self.age_win = None
        self.cmd_queue = queue.Queue()

        self.timer_mode = "idle"
        self.timer_end_ts = 0.0
        self.overtime_started_ts = 0.0
        self.last_overtime_spawn_ts = 0.0
        self.overtime_spawn_interval = 12.0

        self.root.bind("<Escape>", lambda e: self.quit_all())
        self._build_menu()
        self._start_bridge_server()

        primary = DuckAgent(self, self.root, is_primary=True, spawn_side="left")
        self.ducks.append(primary)

        self._tick()

    def _build_menu(self):
        self.menu = tk.Menu(
            self.root,
            tearoff=0,
            bg="#1e293b",
            fg="#f8fafc",
            activebackground="#f97316",
            activeforeground="#ffffff",
        )
        self.menu.add_command(label="Status: ...", state="disabled")
        self.menu.add_separator()
        self.menu.add_command(
            label="Pull Random (33% Photo / 33% Joke / 33% Math)", command=lambda: self._trigger_pull(None)
        )
        self.menu.add_command(label="Pull Photo Now (Cat 1-8 Mood)", command=lambda: self._trigger_pull("photo"))
        self.menu.add_command(label="Pull English Joke Notepad", command=lambda: self._trigger_pull("note"))
        self.menu.add_command(label="Pull Math Notepad (A/B Quiz)", command=lambda: self._trigger_pull("math"))
        self.menu.add_command(label="Set Math Age...", command=self.open_age_dialog)
        self.menu.add_separator()
        self.menu.add_command(label="🐟 Drop Fish Now (Auto: 5 min)", command=self.drop_seed_now)
        self.menu.add_command(label="Mood: Make Angrier (+40%)", command=lambda: self._cmd_duck("anger_up"))
        self.menu.add_command(label="Mood: Calm Down (0% Peaceful)", command=lambda: self._cmd_duck("calm"))
        self.menu.add_command(label="Action: Steal Cursor Now", command=lambda: self._cmd_duck("steal"))
        self.menu.add_separator()
        self.menu.add_command(label="Activity: Leap", command=lambda: self._cmd_duck("fly"))
        self.menu.add_command(label="Activity: Hop", command=lambda: self._cmd_duck("hop"))
        self.menu.add_command(label="Activity: Run", command=lambda: self._cmd_duck("run"))
        self.menu.add_command(label="Activity: Sit & Chill", command=lambda: self._cmd_duck("sit"))
        self.menu.add_separator()
        self.menu.add_command(label="Spawn 1 New Cat (from Outside)", command=self.spawn_duck_from_outside)
        self.menu.add_command(label="Overtime Timer: 10s Demo", command=lambda: self.start_timer(10))
        self.menu.add_command(label="Reset Timer & Extra Cats", command=self.reset_timer_and_extra_ducks)
        self.menu.add_separator()
        self.menu.add_command(label="Close Photos & Joke Notepads", command=self.close_non_math_items)
        self.menu.add_command(label="Quit All Cats (Esc)", command=self.quit_all)

    def show_menu(self, event, duck=None):
        self.selected_duck = duck
        target = duck or (self.ducks[0] if self.ducks else None)
        if target:
            status = (
                f"{target.persona_name} | Anger: {int(target.anger)}% ({target.mood_label()}) "
                f"| Age: {self.user_age}"
            )
            self.menu.entryconfigure(0, label=status)
        self.menu.entryconfigure(
            6, label=f"Set Math Age (Now: {self.user_age} yrs • {get_age_level_label(self.user_age)})"
        )
        self.menu.tk_popup(event.x_root, event.y_root)

    def open_age_dialog(self):
        if self.age_win is not None:
            try:
                self.age_win.lift()
                return
            except Exception:
                self.age_win = None

        win = tk.Toplevel(self.root)
        win.title("Set Math Quiz Age")
        win.geometry("310x200")
        win.resizable(False, False)
        win.attributes("-topmost", True)
        win.configure(bg="#0f172a")
        self.age_win = win

        def on_close():
            self.age_win = None
            win.destroy()

        win.protocol("WM_DELETE_WINDOW", on_close)

        tk.Label(
            win,
            text="Select User Age (Math Difficulty)",
            bg="#0f172a",
            fg="#f8fafc",
            font=("Segoe UI", 10, "bold"),
        ).pack(pady=(12, 6))

        age_var = tk.IntVar(value=self.user_age)
        lvl_lbl = tk.Label(
            win,
            text=f"{self.user_age} yrs • {get_age_level_label(self.user_age)}",
            bg="#0f172a",
            fg="#38bdf8",
            font=("Segoe UI", 9, "bold"),
        )
        lvl_lbl.pack(pady=(0, 8))

        def on_slide(val):
            a = int(float(val))
            lvl_lbl.config(text=f"{a} yrs • {get_age_level_label(a)}")

        tk.Scale(
            win,
            from_=6,
            to=25,
            orient="horizontal",
            variable=age_var,
            command=on_slide,
            bg="#1e293b",
            fg="#f8fafc",
            highlightthickness=0,
            troughcolor="#334155",
            length=240,
        ).pack(pady=4)

        def save_age():
            self.user_age = int(age_var.get())
            on_close()

        tk.Button(
            win,
            text="Save Age",
            command=save_age,
            bg="#4f46e5",
            fg="#ffffff",
            activebackground="#4338ca",
            activeforeground="#ffffff",
            relief="flat",
            font=("Segoe UI", 9, "bold"),
            padx=20,
            pady=6,
            cursor="hand2",
        ).pack(pady=(12, 6))

    def _cmd_duck(self, action):
        target = self.selected_duck or (self.ducks[0] if self.ducks else None)
        if not target:
            return
        if action == "fly":
            target.start_fly()
        elif action == "hop":
            target.start_hop()
        elif action == "run":
            target.start_run()
        elif action == "sit":
            target.start_sit()
        elif action == "anger_up":
            target.add_anger(40.0)
        elif action == "calm":
            target.anger = 0.0
        elif action == "steal":
            target.start_cursor_chase()

    def is_cursor_hijacked(self):
        return any(d.state in ("chase_cursor", "steal_cursor") for d in self.ducks)

    # =========================================================================
    # MEKANIK BENIH JATUH (DROP & ALERT DUCKS)
    # =========================================================================
    def drop_seed_now(self):
        if len(self.seeds) >= 2:
            return
        seed = SeedItem(self)
        self.seeds.append(seed)
        self.next_seed_spawn_ts = time.time() + self.seed_spawn_interval

    def alert_ducks_for_seed(self, seed):
        for d in self.ducks:
            d.notice_seed(seed)

    # =========================================================================
    # BRIDGE HTTP LOKAL (HALAMAN3.HTML)
    # =========================================================================
    def _start_bridge_server(self):
        cmd_q = self.cmd_queue

        class BridgeHandler(BaseHTTPRequestHandler):
            def _send_ok(self, payload):
                body = json.dumps(payload).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_OPTIONS(self):
                self._send_ok({"ok": True})

            def do_GET(self):
                if self.path.startswith("/overtime"):
                    cmd_q.put(("overtime", None))
                elif self.path.startswith("/spawn"):
                    cmd_q.put(("spawn", None))
                elif self.path.startswith("/reset"):
                    cmd_q.put(("reset", None))
                elif self.path.startswith("/drop_seed"):
                    cmd_q.put(("drop_seed", None))
                elif self.path.startswith("/quit"):
                    cmd_q.put(("quit", None))
                self._send_ok({"ok": True})

            def do_POST(self):
                length = int(self.headers.get("Content-Length", 0))
                raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
                try:
                    data = json.loads(raw)
                except Exception:
                    data = {}
                if self.path.startswith("/overtime"):
                    cmd_q.put(("overtime", data))
                elif self.path.startswith("/start_timer"):
                    cmd_q.put(("start_timer", data))
                elif self.path.startswith("/set_age"):
                    cmd_q.put(("set_age", data))
                elif self.path.startswith("/drop_seed"):
                    cmd_q.put(("drop_seed", data))
                elif self.path.startswith("/reset"):
                    cmd_q.put(("reset", data))
                self._send_ok({"ok": True})

            def log_message(self, format, *args):
                pass

        def run_server():
            try:
                srv = HTTPServer(("127.0.0.1", BRIDGE_PORT), BridgeHandler)
                srv.serve_forever()
            except Exception:
                pass

        t = threading.Thread(target=run_server, daemon=True)
        t.start()

    # =========================================================================
    # TIMER OVERTIME & SPAWN BEBEK
    # =========================================================================
    def start_timer(self, seconds):
        now = time.time()
        self.timer_mode = "countdown"
        self.timer_end_ts = now + max(1, float(seconds))
        self.overtime_started_ts = 0.0
        self.last_overtime_spawn_ts = 0.0

    def trigger_overtime_mode(self):
        now = time.time()
        if self.timer_mode != "overtime":
            self.timer_mode = "overtime"
            self.overtime_started_ts = now
            self.last_overtime_spawn_ts = now
            for d in self.ducks:
                d.add_anger(35.0)
            self.spawn_duck_from_outside()

    def reset_timer_and_extra_ducks(self):
        self.timer_mode = "idle"
        for d in list(self.ducks[1:]):
            d.destroy()
        self.ducks = self.ducks[:1]
        if self.ducks:
            self.ducks[0].anger = 0.0

    def spawn_duck_from_outside(self):
        if len(self.ducks) >= self.max_ducks:
            return
        sisi = random.choice(["left", "right", "top", "bottom"])
        win = tk.Toplevel(self.root)
        duck = DuckAgent(self, win, is_primary=False, spawn_side=sisi)
        if self.timer_mode == "overtime":
            duck.anger = random.uniform(45.0, 80.0)
        self.ducks.append(duck)

    def _trigger_pull(self, kind):
        busy = ("go_to_edge", "grab_offscreen", "drag_in", "grabbed", "thrown", "steal_cursor", "eat_seed")
        target = self.selected_duck
        if target and target.state not in busy:
            target.start_pull_sequence(kind=kind)
            return
        idle_ducks = [d for d in self.ducks if d.state not in busy]
        if idle_ducks:
            random.choice(idle_ducks).start_pull_sequence(kind=kind)

    # =========================================================================
    # PEMILIHAN FOTO (KHUSUS BEBEK 1-8), JOKE, & PENEMPATAN ANTI-TABRAKAN
    # =========================================================================
    def get_photo_card_size(self, filename):
        if filename in self.photo_size_cache:
            return self.photo_size_cache[filename]

        w, h = 236, 240
        img_path = os.path.join(PHOTO_DIR, filename)
        if HAS_PIL and os.path.exists(img_path):
            try:
                with Image.open(img_path) as im:
                    iw, ih = im.size
                    scale = min(220.0 / max(1, iw), 220.0 / max(1, ih), 1.0)
                    w = max(165, int(round(iw * scale)) + 16)
                    h = max(135, int(round(ih * scale)) + 44)
            except Exception:
                pass

        self.photo_size_cache[filename] = (w, h)
        return w, h

    def ambil_foto_sesuai_mood(self, is_angry=False):
        pool = ANGRY_PHOTOS if is_angry else CHILL_PHOTOS
        deck = self.angry_photo_deck if is_angry else self.chill_photo_deck
        open_files = {p.filename for p in self.photos}

        deck[:] = [f for f in deck if f not in open_files]
        if not deck:
            kandidat = [f for f in pool if f not in open_files] or list(pool)
            random.shuffle(kandidat)
            deck.extend(kandidat)

        return deck.pop(0)

    def ambil_joke_unik(self):
        aktif_idx = {n.note_idx for n in self.notes}
        self.joke_deck = [i for i in self.joke_deck if i not in aktif_idx]

        if not self.joke_deck:
            kandidat = [i for i in range(len(ENGLISH_JOKES)) if i not in aktif_idx and i != self.last_joke_idx]
            if not kandidat:
                kandidat = [i for i in range(len(ENGLISH_JOKES)) if i not in aktif_idx] or list(
                    range(len(ENGLISH_JOKES))
                )
            random.shuffle(kandidat)
            self.joke_deck = kandidat

        idx = self.joke_deck.pop(0)
        self.last_joke_idx = idx
        return idx, ENGLISH_JOKES[idx]

    @staticmethod
    def _overlap_area(r1, r2):
        ix1 = max(r1[0], r2[0])
        iy1 = max(r1[1], r2[1])
        ix2 = min(r1[2], r2[2])
        iy2 = min(r1[3], r2[3])
        if ix2 <= ix1 or iy2 <= iy1:
            return 0.0
        return (ix2 - ix1) * (iy2 - iy1)

    def cari_slot_layar(self, obj_w, obj_h):
        margin_x = 34
        margin_y = 42
        max_x = max(margin_x + 10, self.sw - obj_w - margin_x)
        max_y = max(margin_y + 10, self.sh - obj_h - 56)

        occupied = [n.get_rect(pad=16) for n in self.notes]
        occupied.extend(p.get_rect(pad=16) for p in self.photos)
        occupied.extend(m.get_rect(pad=16) for m in self.math_notes)
        for d in self.ducks:
            if d.reserved_rect is not None:
                rx1, ry1, rx2, ry2 = d.reserved_rect
                occupied.append((rx1 - 16, ry1 - 16, rx2 + 16, ry2 + 16))

        best_candidate = None
        best_score = float("inf")

        for _ in range(150):
            cx = random.randint(margin_x, max_x)
            cy = random.randint(margin_y, max_y)
            cand = (cx, cy, cx + obj_w, cy + obj_h)
            ov_dest = sum(self._overlap_area(cand, occ) for occ in occupied)
            if ov_dest > 0:
                continue

            corridors = {
                "left": (0, cy, cx + obj_w, cy + obj_h),
                "right": (cx, cy, self.sw, cy + obj_h),
                "top": (cx, 0, cx + obj_w, cy + obj_h),
                "bottom": (cx, cy, cx + obj_w, self.sh),
            }
            distances = {
                "left": cx,
                "right": self.sw - (cx + obj_w),
                "top": cy,
                "bottom": self.sh - (cy + obj_h),
            }

            for side, corr in corridors.items():
                ov_path = sum(self._overlap_area(corr, occ) for occ in occupied)
                score = ov_path * 100.0 + distances[side] * 0.25
                if score < best_score:
                    best_score = score
                    best_candidate = (cx, cy, side)

            if best_candidate and best_score < 120:
                break

        if best_candidate is not None:
            return best_candidate

        cx = random.randint(margin_x, max_x)
        cy = random.randint(margin_y, max_y)
        side = "left" if cx < self.sw * 0.5 else "right"
        return cx, cy, side

    def on_note_closed(self, note):
        if note in self.notes:
            self.notes.remove(note)
        for d in self.ducks:
            if d.active_item is note:
                d.release_pull_task()
                d.state = "wander"
                d._pick_waypoint()

    def on_photo_closed(self, photo):
        if photo in self.photos:
            self.photos.remove(photo)
        for d in self.ducks:
            if d.active_item is photo:
                d.release_pull_task()
                d.state = "wander"
                d._pick_waypoint()

    def on_math_closed(self, m_note):
        if m_note in self.math_notes:
            self.math_notes.remove(m_note)
        for d in self.ducks:
            if d.active_item is m_note:
                d.release_pull_task()
                d.state = "wander"
                d._pick_waypoint()

    def on_math_wrong(self, owner_duck):
        targets = [owner_duck] if (owner_duck in self.ducks) else self.ducks
        for d in targets:
            d.anger = max(d.anger + 38.0, 62.0)
            d.anger = min(100.0, d.anger)
            d.mouth_open = 4.0
            if d.state == "sit":
                d.state = "wander"

    def close_non_math_items(self):
        for d in self.ducks:
            if d.pull_kind != "math":
                d.release_pull_task()
                if d.state in ("go_to_edge", "grab_offscreen", "drag_in"):
                    d.state = "wander"
                    d._pick_waypoint()
        for n in list(self.notes):
            n.close()
        self.notes.clear()
        for p in list(self.photos):
            p.close()
        self.photos.clear()

    def quit_all(self):
        self.close_non_math_items()
        for m in list(self.math_notes):
            m.force_close()
        self.math_notes.clear()
        for s in list(self.seeds):
            s.destroy()
        self.seeds.clear()
        for d in list(self.ducks):
            d.destroy()
        self.root.destroy()

    def _process_bridge_commands(self):
        while not self.cmd_queue.empty():
            cmd, payload = self.cmd_queue.get_nowait()
            if cmd == "overtime":
                self.trigger_overtime_mode()
            elif cmd == "spawn":
                self.spawn_duck_from_outside()
            elif cmd == "drop_seed":
                self.drop_seed_now()
            elif cmd == "set_age" and isinstance(payload, dict):
                try:
                    self.user_age = max(6, min(99, int(payload.get("age", self.user_age))))
                except Exception:
                    pass
            elif cmd == "start_timer" and isinstance(payload, dict):
                self.start_timer(payload.get("seconds", 60))
            elif cmd == "reset":
                self.reset_timer_and_extra_ducks()
            elif cmd == "quit":
                self._quitting = True
                self.quit_all()

    def _update_timer(self):
        now = time.time()
        if self.timer_mode == "countdown":
            if now >= self.timer_end_ts:
                self.trigger_overtime_mode()
        elif self.timer_mode == "overtime":
            if now - self.last_overtime_spawn_ts >= self.overtime_spawn_interval:
                self.last_overtime_spawn_ts = now
                self.spawn_duck_from_outside()

    def _tick(self):
        try:
            self._process_bridge_commands()
            if getattr(self, "_quitting", False):
                return
            self._update_timer()

            # Jadwalkan benih jatuh otomatis 1 kali setiap 5 menit (300 detik)
            now_ts = time.time()
            if len(self.seeds) == 0 and now_ts >= self.next_seed_spawn_ts:
                self.drop_seed_now()
            elif len(self.seeds) > 0:
                self.next_seed_spawn_ts = max(self.next_seed_spawn_ts, now_ts + self.seed_spawn_interval)

            for s in list(self.seeds):
                s.update()
                s.draw()

            for d in self.ducks:
                d.update()
                d.draw()
        except Exception:
            import traceback

            _msg = traceback.format_exc()
            if _msg != getattr(self, "_last_tick_err", None):
                self._last_tick_err = _msg
                print("[desktop_pet] Error di _tick:\n" + _msg, file=sys.stderr, flush=True)
        if getattr(self, "_quitting", False):
            return
        self.root.after(40, self._tick)


if __name__ == "__main__":
    root = tk.Tk()
    app = DuckSwarmManager(root)
    try:
        _cfg = _load_pet_config()
        _detik = {"30 Menit": 1800, "1 Jam": 3600, "2 Jam": 7200, "3 Jam": 10800}.get(_cfg.get("dailyLimit"))
        if _detik:
            app.start_timer(_detik)
    except Exception:
        pass
    root.mainloop()