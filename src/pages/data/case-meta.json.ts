// Métadonnées publiques des cas (germe, type, difficulté, session, titre) pour les filtres,
// les points faibles et la page d'accueil. Aucun contenu de corrigé n'est exposé.
import { caseMeta } from '../../lib/caseMeta';

export async function GET() {
  const m = await caseMeta();
  const out: Record<string, unknown> = {};
  for (const [stem, v] of Object.entries(m)) out[stem] = { g: v.germ, t: v.type, d: v.diff, s: v.session };
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
}
