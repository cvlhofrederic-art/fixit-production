// ⚠️ NE PAS migrer vers la convention `proxy.ts` malgré le warning de dépréciation
// de Next 16. Vérifié 2026-06-11 (audit P1, BLD-03) : proxy.ts compile en
// middleware Node.js OBLIGATOIRE, et @opennextjs/cloudflare (y compris dernière
// version) sort en process.exit(1) sur le middleware Node → le deploy casserait.
// Suivre github.com/opennextjs/opennextjs-cloudflare issues #1277 / #617 avant
// toute migration. middleware.ts en edge est le seul état fonctionnel.
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import {
  aiguillageGestionnaireQr, redirectionEspaceCabinetQr, redirectionEspaceQr, viseEspaceQr,
} from '@/lib/vitfixsignal/acces-espace'
import { redirectionAncienneAdresseQr } from '@/lib/vitfixsignal/ancien-nom'
import { cheminEspaceCabinetQr, cheminPublicCabinetQr, cheminSuiviCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'
import { estPostUnClicDesinscriptionQr } from '@/lib/vitfixsignal/chemin-desinscription'
import { pageAppliSocieteBtp } from '@/lib/auth/destination-par-role'
import { CHEMIN_CRM, ROLE_SECRETARIAT } from '@/lib/crm/types'
import { POLITIQUE_CSP } from '@/lib/securite/csp'
import { destinoConsolidado } from '@/lib/seo/pt-consolidacao'
import { isSeoPublicRoute } from '@/lib/seo/routes-publiques'

// ─── i18n constants (duplicated from lib/i18n/config to avoid import issues in middleware) ───
const SUPPORTED_LOCALES = ['fr', 'pt', 'en', 'nl', 'es']
const DEFAULT_LOCALE = 'fr'
// Langues sous lesquelles next.config.ts réécrit les pages communes de app/(commun)/ (connexion, tableaux de bord,
// espaces syndic et copropriétaire). EN, NL et ES n'en ont pas : leurs redirections vers ces pages visent /pt/, comme
// une adresse sans langue (invitation d'une équipe, bouton d'un e-mail, lien de gestion d'une annonce de travaux :
// /marches/, en FR et PT aussi), qui répondait 404 sous /en/, /nl/ et /es/.
const LANGUES_PAGES_COMMUNES = ['fr', 'pt']
const PAGE_COMMUNE = /^\/(?:auth|pro|client|syndic|coproprietaire|administrateur-judiciaire|vitfixsignal|confirmation|marches)(?:\/|$)/
const langueDePageCommune = (locale: string) => (LANGUES_PAGES_COMMUNES.includes(locale) ? locale : 'pt')

function getLocaleFromPath(pathname: string): string | null {
  for (const locale of SUPPORTED_LOCALES) {
    if (pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)) {
      return locale
    }
  }
  return null
}

function stripLocalePrefix(pathname: string, locale: string): string {
  if (pathname === `/${locale}`) return '/'
  if (pathname.startsWith(`/${locale}/`)) return pathname.slice(locale.length + 1)
  return pathname
}

// Francophone countries — auto-detect FR
const FRANCOPHONE_COUNTRIES = [
  'FR','BE','CH','LU','MC','CA','SN','CI','ML','BF','NE','TG','BJ','GN',
  'CG','CD','CM','GA','TD','CF','DJ','KM','MG','RE','GP','MQ','GF','YT','NC','PF','WF',
]
// Lusophone countries — auto-detect PT
const LUSOPHONE_COUNTRIES = ['PT','BR','AO','MZ','CV','GW','TL','ST']

// ── SEO public routes — Cache-Control public (1h + SWR 24h) et cache HTML du Worker (worker/).
// Ces préfixes correspondent au contenu programmatique SEO quasi-statique (services, villes, blog, urgence,
// perto-de-mim). La liste est partagée avec le Worker Cloudflare : lib/seo/routes-publiques.ts.
// Couplé avec Vary: Cookie + skip si Set-Cookie sensible (ci-dessous).

// Cookies considérés comme contenant de la session sensible (Supabase auth).
// Si un de ces cookies est posé en Set-Cookie sur la réponse, on REFUSE
// d'appliquer Cache-Control: public — risque cache poisoning / cookie leak.
const SENSITIVE_COOKIE_PREFIXES = ['sb-', 'supabase-auth']

function responseHasSensitiveCookie(response: NextResponse): boolean {
  const setCookieHeaders = response.headers.getSetCookie?.() ?? []
  return setCookieHeaders.some((c) => {
    const lower = c.toLowerCase()
    return SENSITIVE_COOKIE_PREFIXES.some((prefix) => lower.startsWith(prefix.toLowerCase()))
  })
}

// Pages qu'aucun cache partagé ne doit garder, comme quand tout le site était rendu à la demande :
// - chemins needsAuth (accueils /{locale}/, connexion, tableaux de bord…) : la réponse dépend de la session
//   (redirection d'un utilisateur connecté vers son espace, jeton rafraîchi) ;
// - pages hors préfixes SEO (EN, NL, ES, simulateur FR, pages éditoriales…) : politique de la review #138 ci-dessus.
// Pré-rendues depuis les layouts statiques par langue, ces pages recevraient de Next `s-maxage=31536000`. Le service
// depuis le cache des pages pré-rendues (x-nextjs-cache: HIT) ne dépend pas de cet en-tête. Il prime sur celui de Next :
// next start ne remplace pas un Cache-Control existant, et OpenNext donne la priorité aux en-têtes du middleware.
const CACHE_CONTROL_PRIVE = 'private, no-cache, no-store, max-age=0, must-revalidate'

function detectPreferredLocale(request: NextRequest): string {
  // 1. Cookie (user's explicit choice always wins)
  const cookieLocale = request.cookies.get('locale')?.value
  if (cookieLocale && SUPPORTED_LOCALES.includes(cookieLocale)) return cookieLocale
  // 2. Cloudflare géoloc — header `cf-ipcountry` injecté automatiquement
  // par tous les Workers Cloudflare (ISO 3166-1 alpha-2 ou "XX" si inconnu).
  // Remplace l'ancien `request.geo` Vercel-only, déprécié + non pertinent
  // depuis la migration Cloudflare Workers (cf. project_deploy_cloudflare_only).
  // Référence : developers.cloudflare.com/workers/runtime-apis/headers/
  const country = request.headers.get('cf-ipcountry')
  if (country && country !== 'XX') {
    if (LUSOPHONE_COUNTRIES.includes(country)) return 'pt'
    if (FRANCOPHONE_COUNTRIES.includes(country)) return 'fr'
  }
  // 3. Accept-Language header (check pt and en before falling back to fr)
  const acceptLang = request.headers.get('accept-language') || ''
  if (acceptLang.toLowerCase().includes('pt')) return 'pt'
  if (acceptLang.toLowerCase().includes('en')) return 'en'
  if (acceptLang.toLowerCase().includes('nl')) return 'nl'
  if (acceptLang.toLowerCase().includes('es')) return 'es'
  // 4. Default
  return DEFAULT_LOCALE
}

// Cookie de langue (1 an), posé sur une navigation de document seulement, jamais sur les fetch() du routeur Next, dont
// le préchargement d'un <Link> entré à l'écran ou survolé : ce n'est pas une visite. Sinon un lien d'une autre langue
// seulement vu à l'écran (liens /pt/ de l'en-tête et du pied des pages EN, NL et ES) changeait la langue retenue, donc
// la redirection de « / » et l'ouverture de la PWA (start_url « / »).
// Next retire ses propres en-têtes (RSC, Next-Router-Prefetch…) avant d'appeler le middleware (FLIGHT_HEADERS,
// next/dist/server/web/adapter.js) : seul Sec-Fetch-Dest, posé par le navigateur, distingue un document (« document »)
// d'un fetch (« empty »). Sans cet en-tête (robots, anciens navigateurs) : posé, comme avant.
function poserCookieLangue(request: NextRequest, response: NextResponse, locale: string) {
  const destination = request.headers.get('sec-fetch-dest')
  if (destination !== null && destination !== 'document') return
  response.cookies.set('locale', locale, { path: '/', maxAge: 365 * 24 * 60 * 60, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
}

// ── Pages supprimées sans équivalent (phase 1 SEO PT, point 1.2) ──
// Anciens articles du blog PT : 410 Gone plutôt qu'une redirection vers l'index /pt/blog/ (soft 404
// pour Google) ou un 404 (Google réessaie plus longtemps). Liste à ne jamais réduire sans décision.
const CHEMINS_SUPPRIMES_PT = new Set([
  '/pt/blog/poupar-agua-casa',
  '/pt/blog/certificacao-eletrica',
  '/pt/blog/seguranca-eletrica-casa',
  '/pt/blog/paineis-solares-portugal',
  '/pt/blog/como-escolher-tinta',
  '/pt/blog/preparar-paredes-pintura',
])

// ── Espaces privés (succursale Administrateur Judiciaire, espace Vitfix Signal) : outils métier, jamais indexables ──
// next.config.ts headers() pose X-Robots-Tag sur leurs pages rendues, mais OpenNext renvoie les réponses 3xx du middleware
// sans y ajouter les en-têtes de la config (@opennextjs/aws core/routingHandler.js). Les redirections qui en partent le
// portent donc ici (page de connexion de l'espace Vitfix Signal comprise). Même critère que le contrôle d'accès plus bas
// (chemin sans préfixe de langue) ; l'espace Vitfix Signal est comparé au segment exact (jamais la page publique
// /signalement/<jeton>/). Les chemins d'un cabinet client (pages publiques et espace du cabinet, PR 2) sont traités avant
// la langue et portent l'en-tête eux-mêmes (enTetesEspacePrive) ; ils sont nommés ici aussi, par prudence.
const X_ROBOTS_ESPACE_PRIVE = 'noindex, nofollow, noarchive'

function viseEspacePrive(cheminSansLangue: string): boolean {
  return cheminSansLangue.startsWith('/administrateur-judiciaire') || viseEspaceQr(cheminSansLangue)
    || cheminPublicCabinetQr(cheminSansLangue) !== null || cheminEspaceCabinetQr(cheminSansLangue) !== null
}

/** En-têtes d'une réponse d'un espace privé servie ou redirigée par le middleware : CSP, cache privé, jamais indexée. */
function enTetesEspacePrive(reponse: NextResponse): NextResponse {
  reponse.headers.set('Content-Security-Policy', POLITIQUE_CSP)
  reponse.headers.set('Cache-Control', CACHE_CONTROL_PRIVE)
  reponse.headers.set('X-Robots-Tag', X_ROBOTS_ESPACE_PRIVE)
  return reponse
}

/**
 * Client Supabase du middleware (patron officiel @supabase/ssr) : cookies lus sur la requête, cookies rafraîchis écrits
 * UNIQUEMENT sur la réponse donnée. L'appelant appelle getUser() juste après, sans aucun code entre les deux.
 */
function clientSupabaseMiddleware(request: NextRequest, reponse: NextResponse) {
  return createServerClient(
    // Fallback placeholder (cohérent avec lib/supabase.ts + lib/supabase-server-component.ts) :
    // sans env (ex. CI E2E où le secret est absent), createServerClient throw « URL and Key
    // required » à CHAQUE requête → tout le SSR casse. En prod l'env est défini → aucun effet.
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key-for-build',
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // ✅ Pattern officiel Supabase : écrire UNIQUEMENT sur la réponse existante
          // ❌ NE PAS recréer NextResponse.next() ici (détruit les cookies précédents)
          // ❌ NE PAS écrire sur request.cookies (cause des bugs avec Next.js)
          cookiesToSet.forEach(({ name, value, options }) => {
            reponse.cookies.set(name, value, options)
          })
        },
      },
    }
  )
}

/**
 * Compte de la session pour l'espace d'un cabinet (getUser : jeton vérifié et rafraîchi) ; Supabase injoignable : traité
 * comme sans session (la page de connexion du cabinet est servie, rien n'est ouvert), avec un avertissement sans donnée.
 * Le journal du serveur (lib/logger) n'est pas importé ici : il charge Sentry, absent du bundle edge du middleware.
 */
async function compteDeLaSessionQr(supabase: ReturnType<typeof clientSupabaseMiddleware>) {
  try {
    const { data } = await supabase.auth.getUser()
    return data.user
  } catch (erreur) {
    console.warn('[middleware] Vitfix Signal : session non vérifiée (Supabase injoignable)', erreur instanceof Error ? erreur.name : 'erreur inconnue')
    return null
  }
}

/**
 * Redirection temporaire (307) vers une adresse prise telle quelle, SANS ajout de langue (espace d'un cabinet, aiguillage
 * d'un gestionnaire, connexion du module judiciaire toujours en français) : requête d'origine vidée, cookies de session
 * rafraîchis recopiés avec leurs options, en-têtes d'un espace privé (OpenNext n'ajoute pas les headers() de
 * next.config.ts aux 3xx du middleware).
 */
/** Tableaux de bord des comptes (chemins sans langue) : un compte « secretariat » y est renvoyé vers le CRM. */
const TABLEAUX_DE_BORD = ['/client/dashboard', '/pro/dashboard', '/pro/mobile', '/artisan/dashboard', '/syndic/dashboard', '/coproprietaire/dashboard']

function redirectionSansLangue(request: NextRequest, chemin: string, reponseSupabase: NextResponse | null): NextResponse {
  const reponse = NextResponse.redirect(new URL(chemin, request.url), 307)
  reponseSupabase?.cookies.getAll().forEach((cookie) => {
    reponse.cookies.set(cookie)
  })
  return enTetesEspacePrive(reponse)
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // ── CSP header ──
  // Politique unique (lib/securite/csp.ts), posée ici sur toutes les réponses du middleware ; next.config.ts ne la
  // pose que sur les chemins exclus du matcher (jamais les deux : sur OpenNext elles s'additionneraient).
  const cspHeader = POLITIQUE_CSP

  if (CHEMINS_SUPPRIMES_PT.has(pathname.replace(/\/$/, ''))) {
    return new NextResponse('Esta página foi removida.', {
      status: 410,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': cspHeader },
    })
  }

  // ── Consolidation de la grille PT (phase 2 SEO PT) : 301 permanent, un seul saut, requête conservée ──
  const consolidado = destinoConsolidado(pathname)
  if (consolidado) {
    // URL construite à la main : `nextUrl.clone()` reprend l'absence de barre finale de la requête,
    // ce qui ajouterait un second saut (308 trailingSlash) sur la destination.
    const response = NextResponse.redirect(new URL(consolidado + request.nextUrl.search, request.url), 301)
    response.headers.set('Content-Security-Policy', cspHeader)
    return response
  }

  // ── Vitfix Signal : anciennes adresses des pages de l'espace (avant le renommage du produit, décision du 26/11/2026) ──
  // Redirection PERMANENTE (308) vers la même page sous le nouveau segment, avec ou sans langue, requête gardée (favoris,
  // liens des e-mails déjà reçus). Décidée ici, avant la langue, le cabinet et la session : une seule redirection
  // permanente, puis la nouvelle adresse suit son parcours habituel (302 de langue, contrôle d'accès). Dans le middleware
  // et non dans redirects() de next.config.ts : OpenNext renvoie les redirections de la configuration avec le seul
  // en-tête Location (@opennextjs/aws core/routing/matcher.js, handleRedirects), sans X-Robots-Tag ni Cache-Control ;
  // ici la réponse reste non indexable et n'est gardée par aucun cache (un 308 sans Cache-Control reste dans le
  // navigateur). Les anciennes routes d'API ne passent PAS ici : next.config.ts les réécrit (jamais de redirection).
  // Transition et condition de retrait : lib/vitfixsignal/ancien-nom.ts, bloc A.
  const nouvelleAdresse = redirectionAncienneAdresseQr(pathname)
  if (nouvelleAdresse) {
    return enTetesEspacePrive(NextResponse.redirect(new URL(nouvelleAdresse + request.nextUrl.search, request.url), 308))
  }

  // ── Vitfix Signal : chemin public d'un cabinet client (vitfix.io/<identifiant>/signalement/<jeton>/,
  // /<identifiant>/confirmation-adresse/, /<identifiant>/invitation/ depuis la PR 2, et /<identifiant>/desinscription/
  // depuis la PR 3 : publique SANS session, même si l'espace du cabinet est sous session ; choix du 10/11/2026).
  // Reconnu AVANT la langue (sinon 302 vers
  // /fr/<identifiant>/… puis 404) par un motif FIGÉ, sans liste ni base (lib/vitfixsignal/chemin-cabinet.ts) ; la
  // réécriture de next.config.ts mène ensuite à la page interne, qui vérifie que le jeton appartient au cabinet du chemin.
  // Ni Supabase, ni cookie de langue, ni redirection ; jamais indexé ni mis en cache partagé.
  const cheminCabinet = cheminPublicCabinetQr(pathname)
  if (cheminCabinet) {
    const entetesCabinet = new Headers(request.headers)
    entetesCabinet.set('x-locale', DEFAULT_LOCALE)
    const reponseCabinet = enTetesEspacePrive(NextResponse.next({ request: { headers: entetesCabinet } }))
    // Partie invitée d'un constat (audit du lot 2, décision 55) : le script de la page lit le jeton du fragment ; aucun
    // intermédiaire ne doit réécrire la page. Cet en-tête prime sur celui de next.config.ts, qui porte la même consigne.
    if (cheminCabinet.page === 'constat') reponseCabinet.headers.set('Cache-Control', `${CACHE_CONTROL_PRIVE}, no-transform`)
    return reponseCabinet
  }

  // ── Vitfix Signal : espace d'un cabinet client (vitfix.io/<identifiant>/, /connexion/, /suivi/ ; PR 2, lot 4) ──
  // Reconnu AVANT la langue, seulement pour un identifiant valable (jamais un nom réservé : /vitfixsignal/connexion/ et
  // les pages du site suivent leur parcours). Adresses sans langue, espace en français (x-locale: fr).
  // - /<identifiant>/ : 307 vers /<identifiant>/suivi/, sans Supabase ;
  // - connexion et suivi : session lue (patron officiel, rien entre createServerClient et getUser), puis décision pure
  //   (redirectionEspaceCabinetQr, plan § 1.5) ; chaque réponse, servie ou redirigée, recopie les cookies rafraîchis et
  //   porte noindex, CSP et cache privé. Ni cookie de langue ni requête reprise. Le middleware aiguille seulement : chaque
  //   route /api/vitfixsignal/* relit la fiche du gestionnaire.
  const espaceCabinet = cheminEspaceCabinetQr(pathname)
  if (espaceCabinet) {
    if (espaceCabinet.page === 'accueil') return redirectionSansLangue(request, cheminSuiviCabinetQr(espaceCabinet.identifiant), null)
    const entetesEspace = new Headers(request.headers)
    entetesEspace.set('x-locale', DEFAULT_LOCALE)
    const reponseEspace = NextResponse.next({ request: { headers: entetesEspace } })
    const compte = await compteDeLaSessionQr(clientSupabaseMiddleware(request, reponseEspace))
    const decision = redirectionEspaceCabinetQr(espaceCabinet, compte)
    if (decision) return redirectionSansLangue(request, decision, reponseEspace)
    return enTetesEspacePrive(reponseEspace)
  }

  // ── Skip locale logic for API routes, internal Next.js routes, and admin routes ──
  const isInternalRoute = pathname.startsWith('/api/') || pathname.startsWith('/_next/') || pathname.startsWith('/admin/')

  // ── CSRF Protection : vérifier Origin pour les requêtes mutantes sur /api/ ──
  // Seule exception (Vitfix Signal, PR 3, décision F3) : le POST « un clic » de désinscription (RFC 8058), envoyé par la
  // messagerie de la personne, qui peut porter un Origin étranger ou « null ». Effet borné par le jeton signé (une
  // opposition, idempotente), signature vérifiée par la route avant tout (lib/vitfixsignal/chemin-desinscription.ts).
  // Reconnu sous son adresse actuelle ET sous celle des messages envoyés avant le renommage du produit : le middleware
  // voit le chemin d'origine, la réécriture de next.config.ts vers la nouvelle route vient après lui.
  if (pathname.startsWith('/api/') && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method)
    && !estPostUnClicDesinscriptionQr(request.method, pathname)) {
    const origin = request.headers.get('origin')
    const allowedOrigins = [
      process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
      'https://vitfix.io',
      'https://www.vitfix.io',     // le Worker sert aussi www.vitfix.io (wrangler.toml, [[routes]])
      'capacitor://localhost',     // iOS Capacitor
      'https://localhost',         // F13: Android Capacitor (androidScheme: https)
    ]
    // Permettre les requêtes server-to-server (pas d'origin) et les requêtes valides
    const isOriginAllowed = (o: string): boolean => {
      try {
        const parsed = new URL(o)
        return allowedOrigins.some(allowed => {
          const allowedUrl = new URL(allowed)
          return parsed.protocol === allowedUrl.protocol && parsed.hostname === allowedUrl.hostname && parsed.port === allowedUrl.port
        })
      } catch {
        return false
      }
    }
    if (origin && !isOriginAllowed(origin)) {
      return new NextResponse(JSON.stringify({ error: 'CSRF: Origin non autorisé' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', 'Content-Security-Policy': cspHeader },
      })
    }
  }

  // ── LOCALE DETECTION & REDIRECT ──
  let locale: string = DEFAULT_LOCALE
  let strippedPathname = pathname

  if (!isInternalRoute) {
    const pathLocale = getLocaleFromPath(pathname)

    if (!pathLocale) {
      // No locale prefix → redirect to /{detected-locale}/...
      // Pro SEO 2026 (Google Search Central) : 302 (Temporary) + Vary:
      // Accept-Language. Le 307 par défaut de NextResponse.redirect dit à
      // Google "déplacement permanent, canonicalise vers la destination" →
      // Google fusionne `/` avec `/pt/` (ou `/fr/`) et ignore les autres
      // locales. Le 302 dit "contenu dynamique selon la requête, garde
      // toutes les variantes indexées séparément". Couplé avec hreflang
      // x-default sur le root, c'est la combinaison documentée Google pour
      // les sites multi-régions avec geo-redirect serveur.
      // Sources :
      //   developers.google.com/search/docs/specialty/international/managing-multi-regional-sites
      //   developers.google.com/search/blog/2013/04/x-default-hreflang-for-international-pages
      locale = detectPreferredLocale(request)
      const url = request.nextUrl.clone()
      url.pathname = `/${PAGE_COMMUNE.test(pathname) ? langueDePageCommune(locale) : locale}${pathname}`
      const response = NextResponse.redirect(url, 302)
      response.headers.set('Vary', 'Accept-Language')
      poserCookieLangue(request, response, locale)
      response.headers.set('Content-Security-Policy', cspHeader)
      if (viseEspacePrive(pathname)) response.headers.set('X-Robots-Tag', X_ROBOTS_ESPACE_PRIVE)
      return response
    }

    // Has locale prefix → extract and strip for auth route checks
    locale = pathLocale
    strippedPathname = stripLocalePrefix(pathname, locale)

    // Admin routes live outside locale folders — strip the prefix and redirect
    if (strippedPathname.startsWith('/admin/') || strippedPathname === '/admin') {
      const url = request.nextUrl.clone()
      url.pathname = strippedPathname
      const response = NextResponse.redirect(url)
      response.headers.set('Content-Security-Policy', cspHeader)
      return response
    }
  }

  // ── Inject locale into request headers so the app (layout.tsx) can read it ──
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-locale', locale)
  const supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } })

  // ── PERF: Skip auth for public routes that never need authentication ──
  // These are SEO pages, blog, static content — no auth check saves 50-200ms per request
  // /admin/ est une route interne (sans langue) mais protégée : seul /api/ et /_next/ restent sans contrôle.
  // Tableau de bord artisan : segment exact, pas un préfixe de chaîne — /{locale}/artisan/<slug> est la fiche SEO
  // publique, et un slug tiré du nom de l'entreprise peut commencer par « dashboard » (ex. dashboard-plomberie).
  const estDashboardArtisan = strippedPathname === '/artisan/dashboard' || strippedPathname.startsWith('/artisan/dashboard/')
  const needsAuth = (!isInternalRoute || pathname.startsWith('/admin/')) && (
    strippedPathname === '' || strippedPathname === '/' || strippedPathname === '/auth/login' ||
    strippedPathname.startsWith('/client/dashboard') ||
    strippedPathname.startsWith('/pro/dashboard') ||
    estDashboardArtisan ||
    strippedPathname.startsWith('/pro/mobile') ||
    strippedPathname.startsWith('/pro/login') ||
    strippedPathname.startsWith('/pro/espace-pro') ||
    strippedPathname.startsWith('/syndic/') ||
    strippedPathname.startsWith('/administrateur-judiciaire') ||
    viseEspaceQr(strippedPathname) ||
    strippedPathname.startsWith('/admin/') ||
    strippedPathname.startsWith('/coproprietaire/')
  )

  if (!needsAuth) {
    if (!isInternalRoute) {
      // Skip locale cookie set si déjà correct côté client (réduit bruit Set-Cookie
      // et permet au CDN de cacher sans Vary obligatoire).
      const existingLocaleCookie = request.cookies.get('locale')?.value
      if (existingLocaleCookie !== locale) {
        poserCookieLangue(request, supabaseResponse, locale)
      }
    }
    supabaseResponse.headers.set('X-API-Version', '1.0.0')
    supabaseResponse.headers.set('Content-Security-Policy', cspHeader)
    // Cache CDN agressif sur les routes SEO publiques GET/HEAD (pages programmatiques).
    // Sécurité (review #138) :
    //  - GET ou HEAD uniquement (jamais POST/etc.) — HEAD inclus pour que les bots SEO
    //    (Googlebot, Bingbot, GPTBot) qui font des HEAD de fraîcheur voient le même
    //    Cache-Control que les GET. Diverger casse leur logique de cache.
    //  - Préfixe whitelist explicite (isSeoPublicRoute)
    //  - REFUSE si la réponse contient un Set-Cookie sensible (Supabase auth)
    //    pour éviter de mettre en cache une session utilisateur.
    //  - Vary: Cookie pour signaler aux CDN intermédiaires de varier sur cookies.
    if ((request.method === 'GET' || request.method === 'HEAD') && isSeoPublicRoute(pathname) && !responseHasSensitiveCookie(supabaseResponse)) {
      supabaseResponse.headers.set('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
      supabaseResponse.headers.set('Vary', 'Cookie, Accept-Language')
    } else if (!isInternalRoute) {
      // Autres pages : `private, no-store` (voir CACHE_CONTROL_PRIVE). Les routes internes (/api/, /_next/) gardent le leur.
      supabaseResponse.headers.set('Cache-Control', CACHE_CONTROL_PRIVE)
    }
    return supabaseResponse
  }

  // ── SUPABASE AUTH (pattern officiel @supabase/ssr — NE PAS recréer NextResponse dans setAll, clientSupabaseMiddleware) ──
  const supabase = clientSupabaseMiddleware(request, supabaseResponse)

  // IMPORTANT: DO NOT remove this line — it refreshes the auth token
  // DO NOT add any code between createServerClient and getUser()
  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user'] = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data.user
  } catch {
    // Supabase unreachable — treat as unauthenticated and continue
  }

  // Helper: check if role is a syndic role
  const isSyndicRole = (role: string | undefined) =>
    role === 'syndic' || (typeof role === 'string' && role.startsWith('syndic_'))

  // SÉCURITÉ : uniquement app_metadata (server-only, non forgeable)
  const role = user?.app_metadata?.role as string | undefined

  // Helper: create a redirect with locale prefix — ALWAYS copies refreshed auth cookies
  // Depuis /en/, /nl/ ou /es/ (compte connecté sur l'accueil, espace d'un autre rôle, page protégée sans session), la
  // page visée est sous /pt/, comme « My space » (lib/i18n/liens-entete-pied.ts) : /en/artisan/dashboard/… répondait 404.
  // Requête de la redirection, dans cet ordre : celle écrite dans le chemin (« /pro/dashboard/?p=pointage ») si elle
  // y est — elle prime, `viderRequete` compris, car l'appelant l'a écrite exprès ; sinon aucune si `viderRequete` ;
  // sinon celle de l'adresse visitée, gardée telle quelle (`viderRequete` sert à l'espace Vitfix Signal, qui ne
  // reprend pas la requête d'origine). Aucun appelant ne combine les deux aujourd'hui : l'ordre
  // est écrit ici pour que le prochain n'ait pas à le deviner.
  const localeRedirect = (path: string, viderRequete = false) => {
    const url = request.nextUrl.clone()
    const separateur = path.indexOf('?')
    const chemin = separateur === -1 ? path : path.slice(0, separateur)
    const requete = separateur === -1 ? null : path.slice(separateur + 1)
    url.pathname = isInternalRoute ? chemin : `/${langueDePageCommune(locale)}${chemin}`
    if (requete !== null) url.search = requete
    else if (viderRequete) url.search = ''
    const resp = NextResponse.redirect(url)
    if (!isInternalRoute) {
      poserCookieLangue(request, resp, locale)
    }
    // Propager les cookies Supabase rafraîchis vers le browser
    supabaseResponse.cookies.getAll().forEach(cookie => {
      resp.cookies.set(cookie.name, cookie.value, { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
    })
    resp.headers.set('Content-Security-Policy', cspHeader)
    if (viseEspacePrive(strippedPathname)) resp.headers.set('X-Robots-Tag', X_ROBOTS_ESPACE_PRIVE)
    return resp
  }

  // Vitfix Signal (PR 2, lot 4) : un gestionnaire d'un cabinet client n'a qu'un espace, celui de SON cabinet (repère de
  // routage app_metadata.vitfixsignal_cabinet, posé par le serveur à l'acceptation, sans aucun droit). Il y est aiguillé
  // depuis l'accueil, la connexion générale, les tableaux de bord et l'espace global (connexion comprise), AVANT la
  // décision de l'espace global, la sortie du super admin et les redirections par rôle ; adresse sans langue (jamais
  // /pt/<identifiant>/). Sans repère : accueil et connexion générale → connexion de l'espace global (message neutre).
  const versEspaceCabinet = aiguillageGestionnaireQr(strippedPathname, user?.app_metadata)
  if (versEspaceCabinet) return redirectionSansLangue(request, versEspaceCabinet, supabaseResponse)

  // Espace Vitfix Signal : la fonction pure (lib/vitfixsignal/acces-espace.ts) est seule juge, avant la sortie du
  // super_admin ci-dessous, pour que la « vue en tant que » (_original_role) suive la même règle que l'API et le client.
  // Sans compte ou sans accès → page de connexion professionnelle de l'espace (message neutre pour un compte sans accès ;
  // elle-même servie, jamais redirigée vers elle-même) ; compte admis sur cette page → l'espace ; depuis /en/, /nl/ ou
  // /es/ (aucune page dans ces langues) → même destination sous /pt/. Requête d'origine vidée.
  const versEspaceQr = redirectionEspaceQr(strippedPathname, locale, user)
  if (versEspaceQr) return localeRedirect(versEspaceQr, true)

  // Super admin : accès libre à toutes les routes (pas de redirection forcée)
  if (role === 'super_admin') {
    // Routes internes (/admin/) : pas de langue dans l'URL, on ne réécrit pas le cookie avec la langue par défaut.
    if (!isInternalRoute) {
      poserCookieLangue(request, supabaseResponse, locale)
    }
    supabaseResponse.headers.set('X-API-Version', '1.0.0')
    supabaseResponse.headers.set('Content-Security-Policy', cspHeader)
    supabaseResponse.headers.set('Cache-Control', CACHE_CONTROL_PRIVE)
    return supabaseResponse
  }

  // Authenticated user on landing/login pages → redirect to their dashboard
  const isLandingOrLogin = strippedPathname === '' || strippedPathname === '/' || strippedPathname === '/auth/login'
  if (user && isLandingOrLogin) {
    // CRM du secrétariat : route interne sans langue (lib/crm/types.ts), comme destinationApresConnexion.
    if (role === ROLE_SECRETARIAT) return redirectionSansLangue(request, CHEMIN_CRM, supabaseResponse)
    if (role === 'artisan') return localeRedirect('/artisan/dashboard')
    if (['pro_societe', 'pro_conciergerie', 'pro_gestionnaire'].includes(role || '')) return localeRedirect('/pro/dashboard')
    if (isSyndicRole(role)) return localeRedirect('/syndic/dashboard')
    if (role === 'coproprio' || role === 'locataire') return localeRedirect('/coproprietaire/dashboard')
    return localeRedirect('/client/dashboard')
  }

  // Succursale Administrateur Judiciaire : réservée aux comptes syndic (super_admin déjà servi plus haut).
  // Non connecté → connexion syndic, en français depuis toute langue et sans requête, comme le layout du module (module en
  // France seulement, décision du 28/11/2026) ; autre rôle → /auth/login, qui renvoie vers son propre espace.
  if (strippedPathname.startsWith('/administrateur-judiciaire')) {
    if (!user) return redirectionSansLangue(request, '/fr/syndic/login/', supabaseResponse)
    if (!isSyndicRole(role)) return localeRedirect('/auth/login')
  }

  // Protected routes: redirect to login if not authenticated
  if (!user && (
    strippedPathname.startsWith('/client/dashboard') ||
    strippedPathname.startsWith('/pro/dashboard') ||
    strippedPathname.startsWith('/pro/mobile') ||
    strippedPathname.startsWith('/artisan/dashboard') ||
    strippedPathname.startsWith('/syndic/dashboard') ||
    strippedPathname.startsWith('/admin/dashboard') ||
    strippedPathname.startsWith('/coproprietaire/dashboard')
  )) {
    if (strippedPathname.startsWith('/pro/') || strippedPathname.startsWith('/artisan/')) {
      return localeRedirect('/auth/login')
    } else if (strippedPathname.startsWith('/syndic/')) {
      return localeRedirect('/syndic/login')
    } else if (strippedPathname.startsWith('/admin/')) {
      return localeRedirect('/admin/login')
    } else {
      return localeRedirect('/auth/login')
    }
  }

  // Role-based access control
  if (user) {
    // CRM du secrétariat : le compte « secretariat » n'a aucun autre espace ; tout tableau de bord le ramène au CRM.
    if (role === ROLE_SECRETARIAT && TABLEAUX_DE_BORD.some((prefixe) => strippedPathname.startsWith(prefixe))) {
      return redirectionSansLangue(request, CHEMIN_CRM, supabaseResponse)
    }

    // Syndic users: redirect away from non-syndic dashboards
    if (isSyndicRole(role)) {
      if (
        strippedPathname.startsWith('/client/dashboard') ||
        strippedPathname.startsWith('/pro/dashboard') ||
        strippedPathname.startsWith('/pro/mobile') ||
        strippedPathname.startsWith('/artisan/dashboard')
      ) {
        return localeRedirect('/syndic/dashboard')
      }
    }

    // Artisan: URL dédiée /artisan/dashboard — redirige /pro/dashboard vers /artisan/dashboard
    if (role === 'artisan') {
      if (strippedPathname.startsWith('/client/dashboard') || strippedPathname.startsWith('/syndic/dashboard')) {
        return localeRedirect('/artisan/dashboard')
      }
      if (strippedPathname.startsWith('/pro/dashboard')) {
        return localeRedirect('/artisan/dashboard')
      }
    }

    // Pro roles (societe, conciergerie, gestionnaire) — restent sur /pro/dashboard
    const isProRole = ['pro_societe', 'pro_conciergerie', 'pro_gestionnaire'].includes(role || '')
    if (isProRole) {
      if (strippedPathname.startsWith('/client/dashboard') || strippedPathname.startsWith('/syndic/dashboard')) {
        return localeRedirect('/pro/dashboard')
      }
      if (strippedPathname.startsWith('/artisan/dashboard')) {
        return localeRedirect('/pro/dashboard')
      }
      // /pro/mobile : espace mobile des seuls artisans (règle n° 1 artisan / BTP). Une société BTP a aussi une fiche
      // profiles_artisan, la seule chose que la page vérifie : elle y verrait et modifierait l'espace artisan.
      // C'est aussi le départ de l'appli Vitfix Pro (capacitor.config.ts, appStartPath) : à chaque ouverture, un compte
      // de société BTP passe donc ici. Un salarié de terrain part sur le pointage, son poste de travail (23/11/2026) ;
      // le gérant et les postes de bureau sur le tableau de bord, comme avant. Décision partagée avec la connexion
      // (lib/auth/destination-par-role), pour que les deux chemins d'entrée dans l'appli ouvrent le même écran.
      // Le middleware ne peut PAS distinguer l'appli d'un navigateur (estAppMobile ne vit que côté navigateur) : la
      // règle vaut pour toute visite de /pro/mobile, d'où qu'elle vienne. Hors de l'appli rien n'y mène, aucun écran
      // du site ne porte ce lien ; et un salarié qui s'identifie dans un navigateur ordinaire garde, lui, le tableau
      // de bord (destinationApresConnexion sans appMobile).
      if (strippedPathname.startsWith('/pro/mobile')) {
        const vers = role === 'pro_societe' ? pageAppliSocieteBtp(user?.app_metadata?.pro_team_role) : '/pro/dashboard'
        return localeRedirect(vers)
      }
    }

    // Coproprietaire / Locataire: redirect away from pro and syndic dashboards
    const isCoproRole = role === 'coproprio' || role === 'locataire'
    if (isCoproRole) {
      if (strippedPathname.startsWith('/pro/dashboard') || strippedPathname.startsWith('/pro/mobile') || strippedPathname.startsWith('/artisan/dashboard') || strippedPathname.startsWith('/syndic/dashboard')) {
        return localeRedirect('/coproprietaire/dashboard')
      }
    }

    // Client (particulier): can't access pro or syndic dashboard
    // Sauf rôle absent sur /artisan/dashboard : un artisan peut ne pas avoir app_metadata.role (init-role appelé sans
    // session quand la confirmation e-mail est active ; /auth/confirmed l'envoie ici via user_metadata.role) et la page
    // le traite comme artisan. Elle renvoie elle-même vers /auth/login un compte sans profil artisan.
    const artisanSansRole = !role && estDashboardArtisan
    if (!isSyndicRole(role) && role !== 'artisan' && !isProRole && !isCoproRole && !artisanSansRole) {
      if (strippedPathname.startsWith('/pro/dashboard') || strippedPathname.startsWith('/pro/mobile') || strippedPathname.startsWith('/artisan/dashboard')) {
        return localeRedirect('/client/dashboard')
      }
      if (strippedPathname.startsWith('/syndic/dashboard')) {
        return localeRedirect('/auth/login')
      }
    }
  }

  // Set locale cookie on all responses (navigations de document seulement, voir poserCookieLangue)
  if (!isInternalRoute) {
    poserCookieLangue(request, supabaseResponse, locale)
  }

  supabaseResponse.headers.set('X-API-Version', '1.0.0')
  supabaseResponse.headers.set('Content-Security-Policy', cspHeader)
  supabaseResponse.headers.set('Cache-Control', CACHE_CONTROL_PRIVE)

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, etc.)
     * - robots.txt, sitemap.xml, manifest, .well-known (static metadata)
     * - modeles/ (fichiers statiques de public/modeles/, ex. le modèle du constat dégât des eaux : sans cette
     *   exclusion, next dev et next start répondaient 302 vers /fr/modeles/…, qui n'existe pas ; le dossier seul,
     *   pas l'extension .pdf : la liste des extensions reste celle de lib/securite/csp.ts)
     */
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|manifest.json|\\.well-known|modeles/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|woff2|woff|ico|mp4|xml|txt|webmanifest)$).*)',
  ],
}
