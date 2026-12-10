import { createClient } from '@supabase/supabase-js';

// Clé « publishable » : conçue pour être publique. La sécurité repose sur la RLS (supabase/schema.sql).
export const SUPABASE_URL = 'https://zgzsfavsphyslorcfbhh.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_VBFOx3IZrQrPdajGzFWRVw_9YNg3Kv2';
export const SESSION_KEY = 'sb-zgzsfavsphyslorcfbhh-auth-token';

export const BASE = (function () {
  var m = location.pathname.match(/^(.*\/Cas-Clinique-Microbio\/)/);
  return m ? m[1] : '/';
})();

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
