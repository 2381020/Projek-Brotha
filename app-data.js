/**
 * Lapisan data aplikasi.
 *
 * - Jika Supabase dikonfigurasi (supabase-config.js terisi) -> memakai Supabase Auth + tabel.
 * - Jika tidak -> fallback ke localStorage supaya aplikasi tetap jalan offline.
 *
 * Semua fungsi async agar seragam dipakai dari Halaman1/2/3.
 */
(function () {
    "use strict";

    var cfg = window.SUPABASE_CONFIG || {};
    var lib = window.supabase;
    var configured = !!(cfg.url && cfg.anonKey && lib);

    var client = null;
    if (configured) {
        try {
            client = lib.createClient(cfg.url, cfg.anonKey);
        } catch (err) {
            configured = false;
            client = null;
        }
    }

    var PROFILE_KEY = "anti_doomscroll_profile";
    var STATS_KEY = "anti_doomscroll_stats";

    function bacaProfilLokal() {
        try {
            return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
        } catch (err) {
            return null;
        }
    }

    function simpanProfilLokal(profile) {
        try {
            localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
        } catch (err) {
            /* localStorage penuh / diblokir */
        }
    }

    async function penggunaSaatIni() {
        if (!client) return null;
        try {
            var res = await client.auth.getUser();
            return (res && res.data && res.data.user) || null;
        } catch (err) {
            return null;
        }
    }

    async function daftar(opts) {
        opts = opts || {};
        var username = String(opts.username || "").trim();
        var email = String(opts.email || "").trim();
        var password = String(opts.password || "");

        if (!configured) {
            return { offline: true, username: username, email: email };
        }

        var res = await client.auth.signUp({
            email: email,
            password: password,
            options: { data: { username: username } }
        });
        if (res.error) throw res.error;

        var user = res.data && res.data.user;
        var session = res.data && res.data.session;

        // Jika akun sudah ada / konfirmasi email aktif, signUp bisa tanpa sesi.
        // Coba login langsung supaya alur tetap mulus.
        if (!session) {
            var login = await client.auth.signInWithPassword({ email: email, password: password });
            if (login.error) {
                throw new Error(
                    "Akun dibuat tetapi belum login. Cek email untuk konfirmasi, atau matikan " +
                    "'Confirm email' di Supabase > Authentication > Providers > Email."
                );
            }
            user = login.data && login.data.user;
        }

        if (user) {
            try {
                await client.from("profiles").upsert(
                    { id: user.id, username: username, email: email },
                    { onConflict: "id" }
                );
            } catch (err) {
                /* RLS / konfirmasi email: abaikan, profil akan dibuat saat login */
            }
        }
        return { user: user, session: session };
    }

    async function masuk(opts) {
        opts = opts || {};
        var email = String(opts.email || "").trim();
        var password = String(opts.password || "");

        if (!configured) {
            return { offline: true };
        }

        var res = await client.auth.signInWithPassword({ email: email, password: password });
        if (res.error) throw res.error;

        var user = res.data && res.data.user;
        if (user) {
            var username = (user.user_metadata && user.user_metadata.username) || email.split("@")[0];
            try {
                await client.from("profiles").upsert(
                    { id: user.id, username: username, email: email },
                    { onConflict: "id" }
                );
            } catch (err) {
                /* abaikan */
            }
        }
        return { user: user };
    }

    async function keluar() {
        if (client) {
            try {
                await client.auth.signOut();
            } catch (err) {
                /* abaikan */
            }
        }
        try {
            localStorage.removeItem("pet_username");
            localStorage.removeItem("pet_email");
        } catch (err) {
            /* abaikan */
        }
    }

    async function simpanProfil(profile) {
        profile = profile || {};
        simpanProfilLokal(profile);

        if (!configured) return { offline: true };

        var user = await penggunaSaatIni();
        if (!user) return { offline: true };

        var row = {
            user_id: user.id,
            pet: profile.pet || "monyet",
            pet_name: profile.petName || "Brotha",
            daily_limit: profile.dailyLimit || "1 Jam",
            strictness: profile.strictness || "seimbang",
            focus_app: profile.focusApp || "Video Pendek",
            age_group: profile.ageGroup || "remaja",
            updated_at: new Date().toISOString()
        };

        var res = await client
            .from("pet_profiles")
            .upsert(row, { onConflict: "user_id" });
        if (res.error) throw res.error;
        return { ok: true };
    }

    async function muatProfil() {
        var lokal = bacaProfilLokal();
        if (!configured) return lokal;

        var user = await penggunaSaatIni();
        if (!user) return lokal;

        try {
            var res = await client
                .from("pet_profiles")
                .select("*")
                .eq("user_id", user.id)
                .maybeSingle();
            if (res.error || !res.data) return lokal;

            var d = res.data;
            return {
                username:
                    (user.user_metadata && user.user_metadata.username) ||
                    (lokal && lokal.username) ||
                    "Teman",
                email: user.email || "",
                pet: d.pet,
                petName: d.pet_name,
                dailyLimit: d.daily_limit,
                strictness: d.strictness,
                focusApp: d.focus_app,
                ageGroup: d.age_group
            };
        } catch (err) {
            return lokal;
        }
    }

    function suaraKhas(pet) {
        var map = {
            kucing: "Meow~",
            anjing: "Guk!",
            bebek: "Kwek~",
            monyet: "Uh-ah!"
        };
        return map[String(pet || "").toLowerCase()] || "Halo!";
    }

    /**
     * Chat pendamping berbasis aturan (dipindah dari Flask /chat-pet ke client).
     * Tetap async agar pemanggil lama tidak perlu diubah strukturnya.
     */
    async function chat(opts) {
        opts = opts || {};
        var pesan = String(opts.pesan || "").toLowerCase().trim();
        var username = opts.username || "Teman";
        var petName = opts.petName || "Pendamping";
        var suara = suaraKhas(opts.pet);

        function adaKata(kata) {
            return kata.some(function (k) {
                return pesan.indexOf(k) !== -1;
            });
        }

        if (adaKata(["capek", "lelah", "bosan", "ngantuk", "penat"])) {
            return {
                ekspresi: "info1",
                balasan:
                    suara + " Kalau mata sudah lelah " + username + ", istirahat 5 menit dari layar dulu ya. " +
                    petName + " jagain di sini!"
            };
        }
        if (adaKata(["scroll", "tiktok", "reels", "shorts", "ig", "youtube", "godaan"])) {
            return {
                ekspresi: "marah",
                balasan:
                    suara + " Eits, tahan dulu jarinya " + username + "! Ingat target fokusmu hari ini bersama " + petName + "."
            };
        }
        if (adaKata(["semangat", "berhasil", "selesai", "fokus", "mantap"])) {
            return {
                ekspresi: "senang",
                balasan:
                    suara + " Keren banget " + username + "! " + petName + " bangga kamu bisa pegang kendali layarmu sendiri."
            };
        }

        var pilihan = [
            suara + " " + petName + " siap menemani! Fokus satu hal dulu ya " + username + ".",
            suara + " Tarik napas sebentar " + username + ", kamu pasti bisa menuntaskan targetmu hari ini.",
            suara + " Jangan sampai waktu terbuang buat scroll tanpa arah ya " + username + "!"
        ];
        return {
            ekspresi: "cool",
            balasan: pilihan[Math.floor(Math.random() * pilihan.length)]
        };
    }

    function urlLauncherLokal() {
        return "http://127.0.0.1:5057/launch";
    }

    window.AppData = {
        isConfigured: configured,
        client: client,
        daftar: daftar,
        masuk: masuk,
        keluar: keluar,
        simpanProfil: simpanProfil,
        muatProfil: muatProfil,
        chat: chat,
        penggunaSaatIni: penggunaSaatIni,
        bacaProfilLokal: bacaProfilLokal,
        simpanProfilLokal: simpanProfilLokal,
        urlLauncherLokal: urlLauncherLokal,
        PROFILE_KEY: PROFILE_KEY,
        STATS_KEY: STATS_KEY
    };
})();
