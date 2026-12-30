// VPDK Aija portāla konfigurācija.
// Aizpildi pēc Supabase projekta izveides (skat. docs/UZSTADISANA.md):
//   Supabase > Project Settings > API > Project URL un anon public key.
// anon key ir paredzēta frontend lietošanai — datus sargā Row Level Security.
// NEKAD šeit neliec service_role key!
window.VPDK_CONFIG = {
  SUPABASE_URL: "IEVIETO_SUPABASE_PROJECT_URL",
  SUPABASE_ANON_KEY: "IEVIETO_SUPABASE_ANON_KEY",
};
