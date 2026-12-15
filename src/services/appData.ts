import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ChatResponse, FocusStats, PetCode, SessionRecord, StrictnessMode, UserProfile } from '../types/pet';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://sufvdcmvuwpgsksfagxc.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1ZnZkY212dXdwZ3Nrc2ZhZ3hjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyMjMwOTIsImV4cCI6MjExMjc5OTA5Mn0.uYqy9wQUlXR2G14K2qSLSnouEQ0k_cxo3z--75odu8A';

export const PROFILE_KEY = 'anti_doomscroll_profile';
export const STATS_KEY = 'anti_doomscroll_stats';
export const HISTORY_KEY = 'anti_doomscroll_history';
export const TREATS_KEY = 'anti_doomscroll_treats';
export const ROAMING_KEY = 'anti_doomscroll_roaming';

let supabaseClient: SupabaseClient | null = null;
let configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

if (configured) {
  try {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch {
    configured = false;
    supabaseClient = null;
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Ignore storage quota errors */
  }
}

export function getDefaultProfile(): UserProfile {
  return {
    username: localStorage.getItem('pet_username') || 'Friend',
    email: localStorage.getItem('pet_email') || '',
    pet: 'monyet',
    petName: 'Brotha',
    dailyLimit: '1 Jam',
    strictness: 'seimbang',
    focusApp: 'Video Pendek (TikTok / Reels / Shorts)',
    ageGroup: 'remaja',
    sessionDurationMin: 25,
    breakDurationMin: 5,
    dailyTargetSessions: 4,
  };
}

export function readLocalProfile(): UserProfile {
  const saved = readLocalJson<Partial<UserProfile> | null>(PROFILE_KEY, null);
  const defaults = getDefaultProfile();
  if (!saved) return defaults;
  return {
    ...defaults,
    ...saved,
    username: saved.username || defaults.username,
    email: saved.email || defaults.email,
    pet: (saved.pet as PetCode) || 'monyet',
    petName: saved.petName || 'Brotha',
    dailyLimit: saved.dailyLimit || '1 Jam',
    strictness: (saved.strictness as StrictnessMode) || 'seimbang',
    focusApp: saved.focusApp || defaults.focusApp,
    sessionDurationMin: Number(saved.sessionDurationMin) || 25,
    breakDurationMin: Number(saved.breakDurationMin) || 5,
    dailyTargetSessions: Number(saved.dailyTargetSessions) || 4,
  };
}

export function saveLocalProfile(profile: UserProfile): void {
  writeLocalJson(PROFILE_KEY, profile);
  try {
    if (profile.username) localStorage.setItem('pet_username', profile.username);
    if (profile.email) localStorage.setItem('pet_email', profile.email);
  } catch {
    /* ignore */
  }
}

export function readLocalStats(): FocusStats {
  const parsed = readLocalJson<Partial<FocusStats>>(STATS_KEY, {});
  return {
    sessions: Number(parsed.sessions) || 0,
    urges: Number(parsed.urges) || 0,
    minutes: Number(parsed.minutes) || 0,
  };
}

export function saveLocalStats(stats: FocusStats): void {
  writeLocalJson(STATS_KEY, stats);
}

export function readLocalHistory(): SessionRecord[] {
  const parsed = readLocalJson<unknown>(HISTORY_KEY, []);
  return Array.isArray(parsed) ? (parsed as SessionRecord[]) : [];
}

export function saveLocalHistory(history: SessionRecord[]): void {
  writeLocalJson(HISTORY_KEY, history.slice(0, 50));
}

export function readTreatCount(): number {
  return Number(localStorage.getItem(TREATS_KEY) || '0') || 0;
}

export function saveTreatCount(count: number): void {
  try {
    localStorage.setItem(TREATS_KEY, String(count));
  } catch {
    /* ignore */
  }
}

export function readRoamingEnabled(): boolean {
  return localStorage.getItem(ROAMING_KEY) !== 'false';
}

export function saveRoamingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ROAMING_KEY, enabled ? 'true' : 'false');
  } catch {
    /* ignore */
  }
}

function suaraKhas(pet?: string): string {
  const map: Record<string, string> = {
    kucing: 'Meow~',
    anjing: 'Woof!',
    bebek: 'Quack~',
    monyet: 'Ooh-ah!',
  };
  return map[String(pet || '').toLowerCase()] || 'Hi!';
}

export const AppData = {
  isConfigured: configured,
  client: supabaseClient,

  async currentUser() {
    if (!supabaseClient) return null;
    try {
      const res = await supabaseClient.auth.getUser();
      return res.data?.user || null;
    } catch {
      return null;
    }
  },

  async register(opts: { username: string; email: string; password: string }) {
    const username = opts.username.trim();
    const email = opts.email.trim();
    const password = opts.password;

    if (!configured || !supabaseClient) {
      return { offline: true, username, email };
    }

    const res = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { username } },
    });
    if (res.error) throw res.error;

    let user = res.data?.user || null;
    const session = res.data?.session || null;

    if (!session) {
      const login = await supabaseClient.auth.signInWithPassword({ email, password });
      if (login.error) {
        throw new Error(
          "Account created but not signed in yet. Check your email for confirmation, or disable 'Confirm email' in Supabase Auth settings."
        );
      }
      user = login.data?.user || null;
    }

    if (user) {
      try {
        await supabaseClient
          .from('profiles')
          .upsert({ id: user.id, username, email }, { onConflict: 'id' });
      } catch {
        /* ignore RLS timing */
      }
    }

    return { user, session };
  },

  async signIn(opts: { email: string; password: string }) {
    const email = opts.email.trim();
    const password = opts.password;

    if (!configured || !supabaseClient) {
      return { offline: true };
    }

    const res = await supabaseClient.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;

    const user = res.data?.user || null;
    if (user) {
      const username = (user.user_metadata?.username as string) || email.split('@')[0];
      try {
        await supabaseClient
          .from('profiles')
          .upsert({ id: user.id, username, email }, { onConflict: 'id' });
      } catch {
        /* ignore */
      }
    }
    return { user };
  },

  async signOut() {
    if (supabaseClient) {
      try {
        await supabaseClient.auth.signOut();
      } catch {
        /* ignore */
      }
    }
    try {
      localStorage.removeItem('pet_username');
      localStorage.removeItem('pet_email');
    } catch {
      /* ignore */
    }
  },

  async saveProfile(profile: UserProfile) {
    saveLocalProfile(profile);

    if (!configured || !supabaseClient) return { offline: true };

    const user = await this.currentUser();
    if (!user) return { offline: true };

    const row = {
      user_id: user.id,
      pet: profile.pet || 'monyet',
      pet_name: profile.petName || 'Brotha',
      daily_limit: profile.dailyLimit || '1 Jam',
      strictness: profile.strictness || 'seimbang',
      focus_app: profile.focusApp || 'Video Pendek (TikTok / Reels / Shorts)',
      age_group: profile.ageGroup || 'remaja',
      updated_at: new Date().toISOString(),
    };

    const res = await supabaseClient.from('pet_profiles').upsert(row, { onConflict: 'user_id' });
    if (res.error) throw res.error;
    return { ok: true };
  },

  async loadProfile(): Promise<UserProfile | null> {
    const lokal = readLocalJson<UserProfile | null>(PROFILE_KEY, null);
    if (!configured || !supabaseClient) return lokal;

    const user = await this.currentUser();
    if (!user) return lokal;

    try {
      const res = await supabaseClient
        .from('pet_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (res.error || !res.data) return lokal;

      const d = res.data as Record<string, string>;
      return {
        username: (user.user_metadata?.username as string) || lokal?.username || 'Friend',
        email: user.email || '',
        pet: (d.pet as PetCode) || 'monyet',
        petName: d.pet_name || 'Brotha',
        dailyLimit: d.daily_limit || '1 Jam',
        strictness: (d.strictness as StrictnessMode) || 'seimbang',
        focusApp: d.focus_app || 'Video Pendek (TikTok / Reels / Shorts)',
        ageGroup: d.age_group || 'remaja',
        sessionDurationMin: lokal?.sessionDurationMin || 25,
        breakDurationMin: lokal?.breakDurationMin || 5,
        dailyTargetSessions: lokal?.dailyTargetSessions || 4,
      };
    } catch {
      return lokal;
    }
  },

  async chat(opts: {
    pesan: string;
    username?: string;
    pet?: string;
    petName?: string;
  }): Promise<ChatResponse> {
    const pesan = String(opts.pesan || '').toLowerCase().trim();
    const username = opts.username || 'Friend';
    const petName = opts.petName || 'Companion';
    const suara = suaraKhas(opts.pet);

    const hasKeyword = (keywords: string[]) => keywords.some((k) => pesan.includes(k));

    if (hasKeyword(['capek', 'lelah', 'bosan', 'ngantuk', 'penat', 'tired', 'sleepy', 'bored'])) {
      return {
        ekspresi: 'info1',
        balasan: `${suara} If your eyes feel tired ${username}, step away from the screen for 5 minutes. ${petName} will keep watch here!`,
      };
    }
    if (hasKeyword(['scroll', 'tiktok', 'reels', 'shorts', 'ig', 'youtube', 'godaan', 'tempted'])) {
      return {
        ekspresi: 'marah',
        balasan: `${suara} Hold on ${username}! Keep your fingers off the scroll feed and remember today's goal with ${petName}.`,
      };
    }
    if (hasKeyword(['semangat', 'berhasil', 'selesai', 'fokus', 'mantap', 'finished', 'focus', 'done'])) {
      return {
        ekspresi: 'senang',
        balasan: `${suara} Awesome work ${username}! ${petName} is proud of how calmly you stayed in control.`,
      };
    }

    const choices = [
      `${suara} ${petName} is right beside you! Focus on one calm task at a time, ${username}.`,
      `${suara} Take one slow breath, ${username}—you can finish today's focus plan smoothly.`,
      `${suara} Stay present with ${petName} instead of drifting into endless feeds, ${username}!`,
    ];
    return {
      ekspresi: 'cool',
      balasan: choices[Math.floor(Math.random() * choices.length)],
    };
  },
};
