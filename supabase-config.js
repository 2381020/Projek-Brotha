/**
 * Konfigurasi Supabase (frontend).
 *
 * Cara mengisi:
 * 1. Buat project di https://supabase.com
 * 2. Buka Project Settings > API
 * 3. Salin "Project URL" ke url, dan "anon public" key ke anonKey
 *
 * CATATAN KEAMANAN:
 * - anon key AMAN dipublikasikan karena akses data dilindungi Row Level Security (RLS).
 * - JANGAN pernah memakai "service_role" key di file frontend ini.
 *
 * Jika dibiarkan kosong, aplikasi otomatis berjalan dalam "Mode Lokal"
 * (data disimpan di localStorage dan chat memakai aturan lokal).
 */
window.SUPABASE_CONFIG = {
    url: "https://sufvdcmvuwpgsksfagxc.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1ZnZkY212dXdwZ3Nrc2ZhZ3hjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyMjMwOTIsImV4cCI6MjExMjc5OTA5Mn0.uYqy9wQUlXR2G14K2qSLSnouEQ0k_cxo3z--75odu8A"
};
