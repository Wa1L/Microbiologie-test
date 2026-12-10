import { createClient } from '@supabase/supabase-js';

// Clé « publishable » : conçue pour être publique. La sécurité repose sur la RLS (supabase/schema.sql).
export const SUPABASE_URL = 'https://zgzsfavsphyslorcfbhh.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_VBFOx3IZrQrPdajGzFWRVw_9YNg3Kv2';
export const SESSION_KEY = 'sb-zgzsfavsphyslorcfbhh-auth-token';

export const BASE = (document.documentElement.getAttribute('data-base') || '').replace(/\/$/, '') + '/';

// Identifiant stable de cet appareil (limite de 2 appareils par compte, vérifiée par le Worker).
export function deviceId() {
  let id = null;
  try { id = localStorage.getItem('mc_device'); } catch (e) {}
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
    try { localStorage.setItem('mc_device', id); } catch (e) {}
  }
  try { document.cookie = `mc_dev=${id}; Path=/; Max-Age=63072000; Secure; SameSite=Lax`; } catch (e) {}
  return id;
}

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// Cookie lu par le Worker Cloudflare pour vérifier l'abonnement (jeton d'accès Supabase, ~1 h).
export function setAccessCookie(session) {
  try {
    if (session && session.access_token) {
      deviceId();
      const maxAge = Math.max(60, (session.expires_at || 0) - Math.floor(Date.now() / 1000));
      document.cookie = `mc_at=${encodeURIComponent(session.access_token)}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`;
    } else {
      document.cookie = 'mc_at=; Path=/; Max-Age=0; Secure; SameSite=Lax';
    }
  } catch (e) {}
}
sb.auth.onAuthStateChange((_event, session) => setAccessCookie(session));
