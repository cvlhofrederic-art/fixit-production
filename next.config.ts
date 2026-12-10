import type { NextConfig } from "next";
// Chemin dédié à la configuration : l'import depuis « @sentry/nextjs » est déprécié depuis Sentry 10.73 et disparaît en v11.
import { withSentryConfig } from "@sentry/nextjs/config";
import { EXTENSIONS_HORS_MIDDLEWARE, POLITIQUE_CSP } from "./lib/securite/csp";
import { ANCIEN_CHEMIN_CRON_REPRISE_QR, ANCIEN_PREFIXE_API_QR } from "./lib/vitfixsignal/ancien-nom";
import { SOURCE_IDENTIFIANT_CABINET_QR } from "./lib/vitfixsignal/chemin-cabinet";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  trailingSlash: true,
  // Pas d'en-tête « x-powered-by: Next.js » : il annonce le framework sans rien apporter au visiteur. OpenNext lit la
  // même option pour son propre « x-opennext: 1 » (@opennextjs/aws core/routing/util.js, addOpenNextHeader).
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['sonner', 'recharts', 'jspdf', '@supabase/supabase-js', 'date-fns', 'lucide-react', 'pdf-lib', 'zod'],
    // 404 des URL sans route : app/global-not-found.tsx. Il n'y a plus de app/layout.tsx (un layout racine par langue,
    // plus app/(commun)/layout.tsx) : sans ce drapeau, /_not-found n'aurait que le layout intégré de Next (ni langue ni site).
    globalNotFound: true,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'ui-avatars.com' },
    ],
  },
  // Locale routing: PT pages live in app/pt/, FR pages in app/fr/
  // Rewrites only needed for shared pages at root (auth, pro, client, syndic, etc.)
  async rewrites() {
    return {
      beforeFiles: [
        // ── Vitfix Signal : chemin public d'un cabinet client (vitfix.io/<identifiant>/…, lib/vitfixsignal/chemin-cabinet.ts) ──
        // EN TÊTE de beforeFiles, avant toute règle de langue. `next start` et `next dev` (CI E2E, poste) appliquent TOUTES
        // les règles beforeFiles à la suite, chacune sur le chemin déjà réécrit par les précédentes ; OpenNext (production)
        // n'applique que la première qui correspond. Placées après les règles de langue, ces règles captaient sous next start
        // le chemin interne produit par l'une d'elles (/fr/vitfixsignal/connexion/ → /vitfixsignal/connexion →
        // /cabinet/vitfixsignal/connexion, 404). En tête, elles ne voient que le chemin d'origine, celui que le middleware a
        // reconnu, et leur destination /cabinet/<id>/… ne correspond à aucune règle suivante. Les deux familles sont
        // disjointes (toute autre source commence par une langue de 2 lettres, l'identifiant en compte 3 à 40) : en
        // production, la première règle qui correspond reste la même pour tout chemin. Garde :
        // tests/next-config-reecritures-enchainees.test.ts (les deux moteurs rejoués sur chaque page de app/).
        // Laissé sans langue par le middleware (même motif). Deux paramètres capturés : la destination est toujours compilée
        // par OpenNext (jamais littérale). Pages internes app/(commun)/cabinet/[identifiant]/…, joignables seulement ainsi.
        // Paire avec et sans barre finale pour la confirmation et l'ouverture de l'accès d'un gestionnaire (PR 2), comme
        // les règles exactes de langue plus bas ; jamais « :path* ».
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/signalement/:jeton([0-9a-f]{32})`, destination: '/cabinet/:identifiant/signalement/:jeton' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse`, destination: '/cabinet/:identifiant/confirmation-adresse' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse/`, destination: '/cabinet/:identifiant/confirmation-adresse/' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation`, destination: '/cabinet/:identifiant/invitation' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation/`, destination: '/cabinet/:identifiant/invitation/' },
        // Espace du cabinet (PR 2, lot 4) : connexion professionnelle et suivi du gestionnaire, mêmes paires exactes. Sur le
        // chemin d'origine, le middleware ne laisse arriver ici que les identifiants valables (jamais un nom réservé : la
        // connexion de l'espace global /vitfixsignal/connexion/ part en 302 de langue) et redirige lui-même /<id>/.
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion`, destination: '/cabinet/:identifiant/connexion' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion/`, destination: '/cabinet/:identifiant/connexion/' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi`, destination: '/cabinet/:identifiant/suivi' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi/`, destination: '/cabinet/:identifiant/suivi/' },
        // Désinscription des messages de diffusion (PR 3, lot 6) : page publique, SANS session, reconnue par le motif figé du
        // middleware ; même paire exacte. Sa page interne est rangée dans app/(sans-coquille)/cabinet/[identifiant]/… : même
        // adresse interne /cabinet/<id>/…, mais une mise en page racine propre, sans la coquille de VitFix (cahier § 7.5, F3).
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription`, destination: '/cabinet/:identifiant/desinscription' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription/`, destination: '/cabinet/:identifiant/desinscription/' },
        // Constat Signal'Eau (10/12/2026) : page de la partie invitée d'un constat amiable dégât des eaux, publique, SANS
        // session, reconnue par le motif figé du middleware ; même paire exacte. Le jeton du lien est après le « # » :
        // il n'arrive jamais jusqu'ici. Sa page interne (/cabinet/<id>/constat) vient avec les écrans du constat.
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat`, destination: '/cabinet/:identifiant/constat' },
        { source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat/`, destination: '/cabinet/:identifiant/constat/' },
        // ── Shared root pages accessible via /fr/ prefix ──
        { source: '/fr/auth/:path*', destination: '/auth/:path*' },
        { source: '/fr/pro/:path*', destination: '/pro/:path*' },
        // /fr/artisan/dashboard → dashboard (évite le conflit avec la route SEO /fr/artisan/[id])
        { source: '/fr/artisan/dashboard', destination: '/artisan/dashboard' },
        { source: '/fr/artisan/dashboard/', destination: '/artisan/dashboard/' },
        { source: '/fr/artisan/dashboard/:path*', destination: '/artisan/dashboard/:path*' },
        { source: '/fr/client/:path*', destination: '/client/:path*' },
        { source: '/fr/syndic/:path*', destination: '/syndic/:path*' },
        // Racine de la succursale en règles exactes : sur OpenNext/Cloudflare, `:path*` vide laisse la destination
        // non compilée (« /administrateur-judiciaire/:path* ») → 404. Les règles exactes doivent précéder `:path*`.
        { source: '/fr/administrateur-judiciaire', destination: '/administrateur-judiciaire' },
        { source: '/fr/administrateur-judiciaire/', destination: '/administrateur-judiciaire/' },
        { source: '/fr/administrateur-judiciaire/:path*', destination: '/administrateur-judiciaire/:path*' },
        { source: '/fr/admin/:path*', destination: '/admin/:path*' },
        { source: '/fr/coproprietaire/:path*', destination: '/coproprietaire/:path*' },
        // Espace Vitfix Signal (super admin) : l'espace (vues par ancre, #signalements…) et sa page de connexion
        // professionnelle, en règles exactes seulement. Une autre sous-page un jour (ex. /gestionnaires/) : ses deux
        // règles exactes, ou « :path* » APRÈS toutes ces règles exactes (OpenNext : « :path* » vide laisse la destination
        // littérale).
        { source: '/fr/vitfixsignal', destination: '/vitfixsignal' },
        { source: '/fr/vitfixsignal/', destination: '/vitfixsignal/' },
        { source: '/fr/vitfixsignal/connexion', destination: '/vitfixsignal/connexion' },
        { source: '/fr/vitfixsignal/connexion/', destination: '/vitfixsignal/connexion/' },
        { source: '/fr/contact', destination: '/contact' },
        { source: '/fr/contact/', destination: '/contact/' },
        { source: '/fr/confirmation', destination: '/confirmation' },
        { source: '/fr/confirmation/', destination: '/confirmation/' },
        { source: '/fr/confidentialite', destination: '/confidentialite' },
        { source: '/fr/confidentialite/', destination: '/confidentialite/' },
        { source: '/fr/confidentialite/mes-donnees', destination: '/confidentialite/mes-donnees' },
        { source: '/fr/confidentialite/mes-donnees/', destination: '/confidentialite/mes-donnees/' },
        // Page publique de suppression du compte Vitfix Pro (Google Play) ; jumelle PT : /pt/privacidade/eliminar-conta/.
        { source: '/fr/confidentialite/suppression-compte', destination: '/confidentialite/suppression-compte' },
        { source: '/fr/confidentialite/suppression-compte/', destination: '/confidentialite/suppression-compte/' },
        { source: '/fr/cookies', destination: '/cookies' },
        { source: '/fr/cookies/', destination: '/cookies/' },
        // Pages ouvertes par un lien e-mail ou SMS sans locale : le middleware les préfixe par la locale du visiteur (cookie,
        // pays, Accept-Language), donc /fr/ et /pt/ mais aussi /en/, /nl/, /es/ (règles en fin de liste). Sans réécriture : 404.
        // Suivi par « :token » et non « :path* » : sur OpenNext, « :path* » vide envoyait le littéral « /tracking/:path* »
        // à la route [token], servie en 200 sous /fr/tracking/. Parrainage : ${SITE_URL}/rejoindre?ref=CODE (lib/email-referral.ts) ;
        // réponse fournisseur BTP : ${BASE_URL}/rfq/repondre/<jeton> (lib/email-rfq.ts).
        { source: '/fr/tracking/:token', destination: '/tracking/:token' },
        { source: '/fr/rejoindre', destination: '/rejoindre' },
        { source: '/fr/rejoindre/', destination: '/rejoindre/' },
        { source: '/fr/rfq/repondre/:token', destination: '/rfq/repondre/:token' },
        // Vitfix Signal : page ouverte par le QR code d'une copropriété (lib/vitfixsignal/types.ts, urlSignalementQr).
        { source: '/fr/signalement/:jeton', destination: '/signalement/:jeton' },
        // ── Shared root pages accessible via /pt/ prefix ──
        { source: '/pt/auth/:path*', destination: '/auth/:path*' },
        { source: '/pt/pro/:path*', destination: '/pro/:path*' },
        { source: '/pt/artisan/dashboard', destination: '/artisan/dashboard' },
        { source: '/pt/artisan/dashboard/', destination: '/artisan/dashboard/' },
        { source: '/pt/artisan/dashboard/:path*', destination: '/artisan/dashboard/:path*' },
        { source: '/pt/client/:path*', destination: '/client/:path*' },
        { source: '/pt/syndic/:path*', destination: '/syndic/:path*' },
        { source: '/pt/administrateur-judiciaire', destination: '/administrateur-judiciaire' },
        { source: '/pt/administrateur-judiciaire/', destination: '/administrateur-judiciaire/' },
        { source: '/pt/administrateur-judiciaire/:path*', destination: '/administrateur-judiciaire/:path*' },
        { source: '/pt/admin/:path*', destination: '/admin/:path*' },
        { source: '/pt/coproprietaire/:path*', destination: '/coproprietaire/:path*' },
        { source: '/pt/vitfixsignal', destination: '/vitfixsignal' },
        { source: '/pt/vitfixsignal/', destination: '/vitfixsignal/' },
        { source: '/pt/vitfixsignal/connexion', destination: '/vitfixsignal/connexion' },
        { source: '/pt/vitfixsignal/connexion/', destination: '/vitfixsignal/connexion/' },
        // Slug PT du contact (phase 1 SEO PT, point 1.8) ; /pt/contact/ redirige vers /pt/contacto/.
        { source: '/pt/contacto', destination: '/contact' },
        { source: '/pt/contacto/', destination: '/contact/' },
        { source: '/pt/confirmation', destination: '/confirmation' },
        { source: '/pt/confirmation/', destination: '/confirmation/' },
        // PT legal pages now have dedicated routes: /pt/privacidade/, /pt/politica-cookies/
        { source: '/pt/tracking/:token', destination: '/tracking/:token' },
        { source: '/pt/rejoindre', destination: '/rejoindre' },
        { source: '/pt/rejoindre/', destination: '/rejoindre/' },
        { source: '/pt/rfq/repondre/:token', destination: '/rfq/repondre/:token' },
        { source: '/pt/signalement/:jeton', destination: '/signalement/:jeton' },
        // ── Mêmes liens e-mail suivis par un visiteur en/nl/es (pages partagées, contenu non traduit plutôt qu'un 404) ──
        { source: '/:locale(en|nl|es)/tracking/:token', destination: '/tracking/:token' },
        { source: '/:locale(en|nl|es)/rejoindre', destination: '/rejoindre' },
        { source: '/:locale(en|nl|es)/rejoindre/', destination: '/rejoindre/' },
        { source: '/:locale(en|nl|es)/rfq/repondre/:token', destination: '/rfq/repondre/:token' },
        { source: '/:locale(en|nl|es)/signalement/:jeton', destination: '/signalement/:jeton' },
        // Lien de l'e-mail Supabase « mot de passe oublié » : route app/(commun)/auth/confirm/,
        // qui renvoie elle-même vers /pt/ les visiteurs en/nl/es (docs/auth-liens-email.md).
        { source: '/:locale(en|nl|es)/auth/confirm', destination: '/auth/confirm' },
        { source: '/:locale(en|nl|es)/auth/confirm/', destination: '/auth/confirm/' },
        // ── Vitfix Signal : routes d'API d'avant le renommage du produit (décision du 26/11/2026) ──
        // RÉÉCRITES vers les nouvelles, jamais redirigées : le POST « un clic » de l'en-tête List-Unsubscribe (RFC 8058)
        // d'un message déjà envoyé vient d'une messagerie, qui ne suit pas une redirection ; une page restée ouverte
        // pendant le déploiement appelle encore les anciennes routes. Le middleware, qui passe avant, voit le chemin
        // d'origine (son exemption du contrôle d'Origin reconnaît les deux adresses un clic). « :path* » capture toujours
        // au moins un segment pour une route qui existe : la destination est compilée par OpenNext (la racine seule,
        // littérale, n'a pas de route : 404 comme avant). Le filet de reprise n'a aucun paramètre : paire exacte, avec et
        // sans barre finale. Placées en fin de liste : aucune autre règle ne commence par /api/, et leurs destinations ne
        // correspondent à aucune règle (next start les enchaîne). Les anciennes PAGES sont redirigées par le middleware.
        // Transition et condition de retrait : lib/vitfixsignal/ancien-nom.ts, bloc B.
        // Gardes : tests/next-config-routage-opennext.test.ts, tests/securite/acces-middleware-vitfixsignal.test.ts.
        { source: `${ANCIEN_PREFIXE_API_QR}/:path*`, destination: '/api/vitfixsignal/:path*' },
        { source: ANCIEN_CHEMIN_CRON_REPRISE_QR, destination: '/api/cron/vitfixsignal-diffusion-reprise' },
        { source: `${ANCIEN_CHEMIN_CRON_REPRISE_QR}/`, destination: '/api/cron/vitfixsignal-diffusion-reprise/' },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
  async redirects() {
    return [
      // Alternate spelling: electricista → eletricista (PT pages now under /pt/)
      { source: '/pt/servicos/electricista-:city/', destination: '/pt/servicos/eletricista-:city/', permanent: true },
      // Phase 2 SEO PT : directement vers servicos (un seul saut, la destination urgencia étant elle-même redirigée).
      { source: '/pt/urgencia/electricista-urgente-:city/', destination: '/pt/servicos/eletricista-:city/', permanent: true },
      { source: '/pt/perto-de-mim/electricista/', destination: '/pt/perto-de-mim/eletricista/', permanent: true },
      { source: '/pt/precos/electricista/', destination: '/pt/precos/eletricista/', permanent: true },
      // Northern PT variant: picheleiro → canalizador (phase 2 SEO PT : directement vers servicos, un seul saut)
      { source: '/pt/servicos/picheleiro-:city/', destination: '/pt/servicos/canalizador-:city/', permanent: true },
      { source: '/pt/urgencia/picheleiro-urgente-:city/', destination: '/pt/servicos/canalizador-:city/', permanent: true },
      { source: '/pt/precos/picheleiro/', destination: '/pt/precos/canalizador/', permanent: true },
      // Phase 2 SEO PT (point 2.1, DECISION PROPRIETAIRE 1 option A) : les 946 pages urgencia et perto-de-mim
      // métier x ville et le hub picheleiro répondent 301 vers servicos dans middleware.ts
      // (lib/seo/pt-consolidacao.ts) : `:metier-:ville` n'est pas exprimable ici sans que path-to-regexp
      // rejette les slugs à tirets. Table : data/seo/pt-redirects.csv (947 lignes, test T8).
      // Common misspelling: marido de aluguer → faz-tudo
      { source: '/pt/perto-de-mim/marido-de-aluguer/', destination: '/pt/perto-de-mim/faz-tudo/', permanent: true },
      // Legacy root PT paths → redirect to /pt/ prefix
      // Racine en règle exacte AVANT chaque `:path*` : sur OpenNext/Cloudflare, `:path*` vide laisse la destination
      // non compilée (« Location: /pt/servicos/:path* ») → 404. Vérifié par tests/next-config-routage-opennext.test.ts.
      // Destination `:path*/` avec barre finale (trailingSlash) : sinon chaque ancienne URL coûte un saut 308 de plus.
      { source: '/servicos/', destination: '/pt/servicos/', permanent: true },
      { source: '/servicos/:path*', destination: '/pt/servicos/:path*/', permanent: true },
      // Phase 2 SEO PT : « /urgencia/:path* » et « /perto-de-mim/:path* » sont traités par le middleware (un seul saut
      // vers /pt/servicos/ pour la grille, vers /pt/{modele}/… sinon) ; ici seules les racines exactes restent.
      { source: '/urgencia/', destination: '/pt/urgencia/', permanent: true },
      { source: '/cidade/', destination: '/pt/cidade/', permanent: true },
      { source: '/cidade/:path*', destination: '/pt/cidade/:path*/', permanent: true },
      { source: '/perto-de-mim/', destination: '/pt/perto-de-mim/', permanent: true },
      { source: '/precos/', destination: '/pt/precos/', permanent: true },
      { source: '/precos/:path*', destination: '/pt/precos/:path*/', permanent: true },
      { source: '/sobre/', destination: '/pt/sobre/', permanent: true },
      { source: '/como-funciona/', destination: '/pt/como-funciona/', permanent: true },
      { source: '/especialidades/', destination: '/pt/especialidades/', permanent: true },
      { source: '/profissionais-verificados/', destination: '/pt/profissionais-verificados/', permanent: true },
      // Pas de page racine /pt/profissional/ (seulement [id]) : racine → recherche, parent des fiches, en un seul saut.
      { source: '/profissional/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/pt/profissional/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/profissional/:path*', destination: '/pt/profissional/:path*/', permanent: true },
      { source: '/torne-se-parceiro/', destination: '/pt/torne-se-parceiro/', permanent: true },
      { source: '/pesquisar/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/condominio/', destination: '/pt/condominio/', permanent: true },
      { source: '/simulador-orcamento/', destination: '/pt/simulador-orcamento/', permanent: true },
      // Pro login pages removed — single auth entry point
      { source: '/pro/espace-pro/', destination: '/auth/login/', permanent: true },
      { source: '/pro/login/', destination: '/auth/login/', permanent: true },
      // Legacy root FR paths → redirect to /fr/ prefix
      { source: '/a-propos/', destination: '/fr/a-propos/', permanent: true },
      { source: '/recherche/', destination: '/fr/recherche/', permanent: true },
      { source: '/tarifs/', destination: '/fr/tarifs/', permanent: true },
      { source: '/cgu/', destination: '/fr/cgu/', permanent: true },
      { source: '/mentions-legales/', destination: '/fr/mentions-legales/', permanent: true },
      // Pas de page racine /fr/artisan/ (seulement [id] et le tableau de bord) : racine → recherche, en un seul saut.
      { source: '/artisan/', destination: '/fr/recherche/', permanent: true },
      { source: '/fr/artisan/', destination: '/fr/recherche/', permanent: true },
      { source: '/artisan/:path*', destination: '/fr/artisan/:path*/', permanent: true },
      { source: '/reserver/', destination: '/fr/reserver/', permanent: true },
      // French marketplace URLs → redirect to PT equivalents
      { source: '/pt/marches/publier/', destination: '/pt/mercados/publicar/', permanent: true },
      { source: '/pt/marches/gerer/', destination: '/pt/mercados/gerir/', permanent: true },
      // Pas de page racine /pt/mercados/ ni /fr/marches/ (seulement publier/publicar et gerer/gerir) : racine → publication.
      { source: '/pt/marches/', destination: '/pt/mercados/publicar/', permanent: true },
      { source: '/pt/mercados/', destination: '/pt/mercados/publicar/', permanent: true },
      { source: '/fr/marches/', destination: '/fr/marches/publier/', permanent: true },
      { source: '/pt/marches/:path*', destination: '/pt/mercados/:path*/', permanent: true },
      // Anciennes cibles littérales : avant les règles exactes ci-dessus, ces racines partaient en 308 vers « …/:path* »,
      // sans Cache-Control. Les navigateurs gardent ce 308 et retournent directement sur le littéral (« \\: » et « \\* » :
      // caractères littéraux dans la source) ; on les ramène là où mène la racine.
      { source: '/pt/servicos/\\:path\\*/', destination: '/pt/servicos/', permanent: true },
      { source: '/pt/urgencia/\\:path\\*/', destination: '/pt/urgencia/', permanent: true },
      { source: '/pt/cidade/\\:path\\*/', destination: '/pt/cidade/', permanent: true },
      { source: '/pt/perto-de-mim/\\:path\\*/', destination: '/pt/perto-de-mim/', permanent: true },
      { source: '/pt/precos/\\:path\\*/', destination: '/pt/precos/', permanent: true },
      { source: '/pt/profissional/\\:path\\*/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/fr/artisan/\\:path\\*/', destination: '/fr/recherche/', permanent: true },
      { source: '/pt/mercados/\\:path\\*/', destination: '/pt/mercados/publicar/', permanent: true },
      // French root routes → redirect PT users to PT equivalents
      // Legal & info pages
      { source: '/pt/confidentialite/', destination: '/pt/privacidade/', permanent: true },
      { source: '/pt/confidentialite/mes-donnees/', destination: '/pt/privacidade/meus-dados/', permanent: true },
      { source: '/pt/cgu/', destination: '/pt/termos/', permanent: true },
      { source: '/pt/mentions-legales/', destination: '/pt/avisos-legais/', permanent: true },
      { source: '/pt/cookies/', destination: '/pt/politica-cookies/', permanent: true },
      { source: '/pt/a-propos/', destination: '/pt/sobre/', permanent: true },
      { source: '/pt/tarifs/', destination: '/pt/precos/', permanent: true },
      // Aucune page /pt/reservar/ : la réservation se fait depuis la fiche, trouvée par la recherche.
      { source: '/pt/reserver/', destination: '/pt/pesquisar/', permanent: true },
      // Ancienne cible de /pt/reserver/ (308 gardé en cache par les navigateurs).
      { source: '/pt/reservar/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/pt/recherche/', destination: '/pt/pesquisar/', permanent: true },
      { source: '/pt/avis/', destination: '/pt/avaliacoes/', permanent: true },
      // Sauf « dashboard » : /pt/artisan/dashboard/ est réécrit vers le tableau de bord artisan (beforeFiles), et les
      // redirections passent avant les réécritures. Classes [Dd]… : OpenNext teste la regex du manifeste en respectant
      // la casse mais extrait les paramètres sans casse (« :slug » littéral pour /pt/artisan/DASHBOARD/ sinon).
      { source: '/pt/artisan/:slug((?![Dd][Aa][Ss][Hh][Bb][Oo][Aa][Rr][Dd]/)[^/]+)/', destination: '/pt/profissional/:slug/', permanent: true },
      // Navigateurs qui ont gardé en cache l'ancien 308 /pt/artisan/dashboard/ → /pt/profissional/dashboard/ (sans
      // Cache-Control) : retour temporaire, jamais mis en cache ; « ?retour=1 » donne une URL distincte de l'entrée en cache.
      { source: '/pt/profissional/dashboard/', destination: '/pt/artisan/dashboard/?retour=1', permanent: false },
      // Legacy Porto pages in French → redirect to PT equivalents
      { source: '/plombier-porto/', destination: '/pt/servicos/canalizador-porto/', permanent: true },
      { source: '/electricien-porto/', destination: '/pt/servicos/eletricista-porto/', permanent: true },
      { source: '/entretien-appartement-porto/', destination: '/pt/servicos/faz-tudo-porto/', permanent: true },
      { source: '/travaux-appartement-porto/', destination: '/pt/servicos/obras-remodelacao-porto/', permanent: true },
      // ─── GSC 404 cleanup (May 2026) ─────────────────────────────────────
      // FR services slug rename: noun → trade name (sitemap already emits new slugs)
      { source: '/fr/services/plomberie-:city/', destination: '/fr/services/plombier-:city/', permanent: true },
      { source: '/fr/services/electricite-:city/', destination: '/fr/services/electricien-:city/', permanent: true },
      { source: '/fr/services/peinture-:city/', destination: '/fr/services/peintre-:city/', permanent: true },
      // FR hub /pres-de-chez-moi/ has no root page (only [slug])
      { source: '/fr/pres-de-chez-moi/', destination: '/fr/', permanent: true },
      // EN routes that never existed (EN market is passive/SEO only)
      { source: '/en/search/', destination: '/en/', permanent: true },
      { source: '/en/contact/', destination: '/en/', permanent: true },
      { source: '/en/reviews/', destination: '/en/', permanent: true },
      // Blog PT (phase 1 SEO PT, point 1.2) : anciens slugs redirigés vers l'article réellement
      // équivalent ; les 6 articles sans équivalent répondent 410 dans middleware.ts (plus de
      // redirection vers l'index /pt/blog/, qui était un soft 404).
      { source: '/pt/blog/humidade-paredes-solucoes/', destination: '/pt/blog/humidade-parede-causas-reparacao/', permanent: true },
      { source: '/pt/blog/como-desentupir-canos/', destination: '/pt/blog/cano-entupido-como-resolver/', permanent: true },
      { source: '/pt/blog/sinais-fuga-agua/', destination: '/pt/blog/fuga-agua-como-agir/', permanent: true },
      { source: '/pt/blog/iva-6-remodelacao-portugal/', destination: '/pt/blog/iva-6-obras-remodelacao-portugal/', permanent: true },
      // Ancien slug du contact PT (phase 1 SEO PT, point 1.8)
      { source: '/pt/contact/', destination: '/pt/contacto/', permanent: true },
      // Orphan paths picked up by Google with no locale prefix
      { source: '/mois/', destination: '/fr/', permanent: true },
      // « /m%C3%AAs/ » : plus de redirection vers /pt/ (phase 1 SEO PT, point 1.2). Le chemin inconnu
      // suit le parcours normal du middleware (302 vers la locale) et finit en 404 noindex.
      // Simulateur devis: Toulon not in supported FR_CITIES → hub
      { source: '/fr/simulateur-devis/toulon/', destination: '/fr/simulateur-devis/', permanent: true },
    ]
  },
  async headers() {
    return [
      // Static assets: aggressive caching (images, fonts, icons)
      {
        source: '/(.*)\\.(png|jpg|jpeg|webp|avif|svg|ico|woff2|woff)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // Security headers on all routes
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          // Pas de Content-Security-Policy ici : sur OpenNext/Cloudflare, les en-têtes de cette config s'AJOUTENT à
          // ceux du middleware (clés de casse différente, toutes deux gardées) et le navigateur appliquait deux
          // politiques, la plus stricte bloquant GA4 et le repli SIRET. Voir les règles CSP ci-dessous.
        ],
      },
      // CSP des seules réponses que le middleware ne traite pas (chemins exclus de son matcher) : des routes
      // dynamiques y servent aussi du HTML (ex. /fr/artisan/foo.png). Même politique que le middleware
      // (lib/securite/csp.ts), jamais sur la même réponse. Test : tests/securite/csp-politique-unique.test.ts.
      {
        source: `/(.*)\\.(${EXTENSIONS_HORS_MIDDLEWARE})`,
        headers: [{ key: 'Content-Security-Policy', value: POLITIQUE_CSP }],
      },
      { source: '/manifest.json', headers: [{ key: 'Content-Security-Policy', value: POLITIQUE_CSP }] },
      { source: '/.well-known/:path*', headers: [{ key: 'Content-Security-Policy', value: POLITIQUE_CSP }] },
      // Fichiers statiques de public/modeles/ (modèle du constat dégât des eaux), hors du middleware : même
      // politique, et jamais indexés (en production, public/_headers le dit aussi pour les assets Cloudflare).
      {
        source: '/modeles/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: POLITIQUE_CSP },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
      // Syndic v54 dev sandbox : jamais indexable. Ceinture en plus du gate
      // hostname (404 hors localhost) et du <meta robots noindex>. Couvre le
      // cas où une URL preview/dev fuiterait à un crawler.
      {
        source: '/syndic/dev/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      {
        source: '/fr/syndic/dev/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      // Succursale Administrateur Judiciaire : outil métier, jamais indexable.
      {
        source: '/:locale(fr|pt)/administrateur-judiciaire/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      {
        source: '/administrateur-judiciaire/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      // Espace Vitfix Signal (super admin), page de connexion comprise : jamais indexable. Les redirections du middleware
      // portent le même en-tête (middleware.ts, viseEspacePrive).
      ...['/:locale(fr|pt)/vitfixsignal/:path*', '/vitfixsignal/:path*'].map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
      })),
      // Chemin public d'un cabinet client et ses pages internes : le jeton est l'adresse du formulaire, jamais indexée
      // (le middleware pose le même en-tête sur sa réponse).
      ...[
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/signalement/:path*`,
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/confirmation-adresse/:path*`,
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/invitation/:path*`,
        // Espace du cabinet (PR 2, lot 4).
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/connexion/:path*`,
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/suivi/:path*`,
        // Désinscription des messages de diffusion (PR 3, lot 6).
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/desinscription/:path*`,
        // Partie invitée d'un constat amiable dégât des eaux (constat Signal'Eau, 10/12/2026).
        `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat/:path*`,
        '/cabinet/:path*',
      ].map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
      })),
      // Page de la partie invitée d'un constat (plan Signal'Eau du 09/12/2026, tâche 14 ; audit du lot 1, I-3) : son jeton
      // est dans le fragment. Aucun cache, aucun en-tête Referer : règle placée après celle de tout le site, qu'elle
      // remplace pour ces clés (la dernière règle l'emporte). Le middleware pose aussi un Cache-Control privé.
      // « no-transform » (audit du lot 2, décision 55) : aucun intermédiaire ne réécrit la page, dont le script lit le jeton.
      {
        source: `/:identifiant(${SOURCE_IDENTIFIANT_CABINET_QR})/constat/:path*`,
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, no-transform' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
};

export default withSentryConfig(withBundleAnalyzer(nextConfig), {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },
  bundleSizeOptimizations: {
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});
