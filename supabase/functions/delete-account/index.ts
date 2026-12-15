// =====================================================================
//  Clario AI — Edge Function « delete-account »
//  Supprime le compte Google du prof qui appelle, et tout ce qui lui appartient.
//
//  Sûreté :
//  - le compte supprimé est TOUJOURS celui du jeton de connexion (jamais un identifiant
//    envoyé par le navigateur) ;
//  - un compte d'essai (anonyme) est refusé : il n'a pas de « Mon compte » ;
//  - seulement POST (et OPTIONS pour la vérification CORS du navigateur) ;
//  - seulement depuis le site Clario ou le serveur de développement (ORIGINS) : toute autre
//    origine, ou une requête sans origine, est refusée avant de lire le jeton ;
//  - le corps doit contenir { "confirm": "SUPPRIMER-MON-COMPTE" }, envoyé par l'appli
//    seulement après la confirmation explicite du prof ;
//  - d'abord les données (fonction SQL delete_account_data, réservée à la clé service_role),
//    puis le compte lui-même (auth.admin.deleteUser). Si la 2e étape échoue, la 1re peut
//    être relancée sans casse : le prof réessaie et tout finit supprimé.
//  Gardé : le journal des analyses (analysis_log : ni nom, ni e-mail, ni texte de question).
//
//  Mise en place (à la mise en ligne, pas avant) : 1) coller migration-compte.sql ;
//  2) Supabase > Edge Functions > Deploy a new function > « delete-account », avec
//  « Verify JWT » activé.
//  Aucun secret à ajouter (SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

// Seules origines autorisées (pas de « * ») : le site en ligne et le serveur de développement
const ORIGINS = new Set(['https://clario-plum.vercel.app', 'http://localhost:5173'])

const CONFIRM = 'SUPPRIMER-MON-COMPTE'
const SERVER_ERROR = 'Erreur du serveur : rien n’a été supprimé, réessayez dans un instant.'

// En-têtes calculés pour chaque requête (jamais partagés entre deux requêtes simultanées)
function corsFor(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}
function json(status: number, body: unknown, headers: Record<string, string> = { 'Vary': 'Origin' }) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

Deno.serve(async (req) => {
  // ---- 0. Origine et méthode ----
  const origin = req.headers.get('Origin') ?? ''
  if (!ORIGINS.has(origin)) return json(403, { error: 'Origine non autorisée.' })
  const CORS = corsFor(origin)
  const fail = (status: number, error: string) => json(status, { error }, CORS)
  const internal = (publicMessage: string, detail: unknown) => {
    console.error('[delete-account]', detail)
    return fail(500, publicMessage)
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée : utilisez POST.' }, { ...CORS, 'Allow': 'POST, OPTIONS' })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceKey) return internal(SERVER_ERROR, 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY absent.')

    // ---- 1. Confirmation explicite ----
    let body: { confirm?: unknown } = {}
    try { body = await req.json() } catch { return fail(400, 'Corps de requête JSON invalide.') }
    if (body.confirm !== CONFIRM) return fail(400, 'Confirmation manquante : rien n’a été supprimé.')

    // ---- 2. Qui appelle ? (jeton de connexion) ----
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return fail(401, 'Non connecté : reconnectez-vous.')

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: userData, error: userError } = await admin.auth.getUser(token)
    if (userError || !userData?.user) return fail(401, 'Session invalide ou expirée : reconnectez-vous.')
    const user = userData.user
    if (user.is_anonymous !== false) {
      return fail(403, 'Un compte d’essai ne se supprime pas ici : il s’efface tout seul.')
    }

    // ---- 3. Données, puis compte ----
    const { data: removed, error: dataError } = await admin.rpc('delete_account_data', { p_user_id: user.id })
    if (dataError) return internal(SERVER_ERROR, dataError)

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)
    if (deleteError) {
      return internal('Vos salles sont supprimées, mais pas encore le compte : réessayez dans un instant.', deleteError)
    }

    return json(200, { ok: true, rooms: (removed as { rooms?: number } | null)?.rooms ?? 0 }, CORS)
  } catch (e) {
    return internal(SERVER_ERROR, e)
  }
})
