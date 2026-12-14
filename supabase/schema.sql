-- =============================================================================
-- Skema Supabase untuk Anti-Doomscrolling Pet
-- Jalankan di Supabase Dashboard > SQL Editor.
-- Aman dijalankan berulang (idempotent).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tabel profil (username per akun auth)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    username text not null,
    email text not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
    for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
    for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
    for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
    for delete using (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Tabel pengaturan hewan pendamping
-- ---------------------------------------------------------------------------
create table if not exists public.pet_profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    pet text not null default 'monyet'
        check (pet in ('monyet', 'kucing', 'anjing', 'bebek')),
    pet_name text not null default 'Brotha',
    daily_limit text not null default '1 Jam',
    strictness text not null default 'seimbang'
        check (strictness in ('santai', 'seimbang', 'galak')),
    focus_app text not null default 'Video Pendek',
    age_group text not null default 'remaja'
        check (age_group in ('anak', 'remaja', 'dewasa')),
    updated_at timestamptz not null default now()
);

alter table public.pet_profiles enable row level security;

drop policy if exists "pet_profiles_select_own" on public.pet_profiles;
create policy "pet_profiles_select_own" on public.pet_profiles
    for select using (auth.uid() = user_id);

drop policy if exists "pet_profiles_insert_own" on public.pet_profiles;
create policy "pet_profiles_insert_own" on public.pet_profiles
    for insert with check (auth.uid() = user_id);

drop policy if exists "pet_profiles_update_own" on public.pet_profiles;
create policy "pet_profiles_update_own" on public.pet_profiles
    for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "pet_profiles_delete_own" on public.pet_profiles;
create policy "pet_profiles_delete_own" on public.pet_profiles
    for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- (Opsional) Statistik sesi fokus
-- ---------------------------------------------------------------------------
create table if not exists public.focus_stats (
    user_id uuid primary key references auth.users(id) on delete cascade,
    sessions integer not null default 0,
    urges integer not null default 0,
    minutes integer not null default 0,
    updated_at timestamptz not null default now()
);

alter table public.focus_stats enable row level security;

drop policy if exists "focus_stats_select_own" on public.focus_stats;
create policy "focus_stats_select_own" on public.focus_stats
    for select using (auth.uid() = user_id);

drop policy if exists "focus_stats_insert_own" on public.focus_stats;
create policy "focus_stats_insert_own" on public.focus_stats
    for insert with check (auth.uid() = user_id);

drop policy if exists "focus_stats_update_own" on public.focus_stats;
create policy "focus_stats_update_own" on public.focus_stats
    for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Trigger updated_at otomatis
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated
    before update on public.profiles
    for each row execute function public.set_updated_at();

drop trigger if exists trg_pet_profiles_updated on public.pet_profiles;
create trigger trg_pet_profiles_updated
    before update on public.pet_profiles
    for each row execute function public.set_updated_at();

drop trigger if exists trg_focus_stats_updated on public.focus_stats;
create trigger trg_focus_stats_updated
    before update on public.focus_stats
    for each row execute function public.set_updated_at();
