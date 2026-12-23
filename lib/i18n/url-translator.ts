// ─── URL Translator across locales ───
//
// Politique stricte (méthode pro 2026) : les marchés FR / PT / EN / NL / ES
// sont indépendants. Le drapeau ne doit s'afficher QUE si la page actuelle
// possède un équivalent traduit dans la locale cible. Sinon il est caché
// dans le LanguageSwitcher (cf. components/common/LanguageSwitcher.tsx).
//
// Règle métier :
//   - Pages globales (CGU/Termos/Terms, à propos, blog index…) : équivalent
//     direct dans chaque langue → map explicite. Drapeau visible.
//   - Pages SEO Porto multilingues (audience investisseurs étrangers FR/EN/PT) :
//     même contenu décliné. Drapeau visible entre ces 3 locales.
//   - Pages SEO Marseille (FR-only) ou PT-only (Tâmega e Sousa) : pas
//     d'équivalent → drapeaux des AUTRES locales cachés. Aucun fallback
//     home (les marchés ne sont pas reliés).
//
// `translateUrl` retourne `string | null` :
//   - `string` : l'URL équivalente dans la locale cible
//   - `null`  : aucun équivalent connu → drapeau caché côté UI

import type { Locale } from './config'

type RouteEquivalent = Partial<Record<Locale, string>>

// Liste des équivalences de routes connues, langue par langue.
// Une entrée = un même contenu décliné dans plusieurs locales.
const ROUTE_EQUIVALENTS: RouteEquivalent[] = [
  // ── Home ──
  { fr: '/fr/', pt: '/pt/', en: '/en/', nl: '/nl/', es: '/es/' },

  // ── Pages globales statiques (FR/PT/EN) ──
  { fr: '/fr/a-propos', pt: '/pt/sobre' },
  { fr: '/fr/cgu', pt: '/pt/termos', en: '/en/terms' },
  { fr: '/fr/mentions-legales', pt: '/pt/avisos-legais', en: '/en/legal-notices' },
  { fr: '/fr/confidentialite', pt: '/pt/privacidade', en: '/en/privacy' },
  { fr: '/fr/confidentialite/mes-donnees', pt: '/pt/privacidade/meus-dados', en: '/en/privacy/my-data' },
  { fr: '/fr/cookies', pt: '/pt/politica-cookies', en: '/en/cookie-policy' },
  { fr: '/fr/comment-ca-marche', pt: '/pt/como-funciona' },
  { fr: '/fr/tarifs', pt: '/pt/precos' },
  { fr: '/fr/plan-du-site', pt: '/pt/mapa-do-site' },
  { fr: '/fr/marches/publier', pt: '/pt/mercados/publicar' },
  { fr: '/fr/marches/gerer', pt: '/pt/mercados/gerir' },
  { fr: '/fr/devenir-partenaire', pt: '/pt/torne-se-parceiro' },
  { fr: '/fr/artisans-verifies', pt: '/pt/profissionais-verificados' },
  { fr: '/fr/recherche', pt: '/pt/pesquisar' },
  { fr: '/fr/blog', pt: '/pt/blog' },
  { fr: '/fr/simulateur-devis', pt: '/pt/simulador-orcamento' },
  { fr: '/fr/urgence', pt: '/pt/urgencia' },

  // ── Pages SEO Porto (audience multilingue : investisseurs étrangers) ──
  // Même service à Porto, langue différente. FR existe en route standalone.
  {
    fr: '/fr/plombier-porto',
    pt: '/pt/servicos/canalizador-porto',
    en: '/en/plumber-porto',
  },
  {
    fr: '/fr/electricien-porto',
    pt: '/pt/servicos/eletricista-porto',
    en: '/en/electrician-porto',
  },
  {
    fr: '/fr/entretien-appartement-porto',
    pt: '/pt/servicos/faz-tudo-porto',
    en: '/en/property-maintenance-porto',
  },
  {
    fr: '/fr/travaux-appartement-porto',
    pt: '/pt/servicos/obras-remodelacao-porto',
    en: '/en/apartment-renovation-porto',
  },
  // EN-only Porto pages : pas d'équivalent FR/PT existant côté routes.
  { en: '/en/emergency-home-repair-porto' },
  { en: '/en/handyman-porto' },
  { en: '/en/home-repair-porto' },
  { en: '/en/emergency-plumber-porto' },
  // Pages pour anglophones : le drapeau PT mène où mène leur lien « português » (ptEquivalentSlug de
  // lib/data/en-services-data.ts). Depuis la page PT, le drapeau EN reste celui du groupe plus haut (premier trouvé).
  { en: '/en/english-speaking-plumber-porto', pt: '/pt/servicos/canalizador-porto' },
  { en: '/en/english-speaking-electrician-porto', pt: '/pt/servicos/eletricista-porto' },
]

function normalize(path: string): string {
  // Trailing slash retiré sauf pour la racine et les racines locales (`/fr/`).
  if (path === '/' || /^\/[a-z]{2}\/$/.test(path)) return path
  return path.replace(/\/+$/, '')
}

/**
 * Traduit l'URL courante vers la locale cible.
 *
 * Retourne `string` si un équivalent existe dans la locale cible.
 * Retourne `null` si aucun équivalent — le drapeau correspondant doit
 * être CACHÉ dans le LanguageSwitcher (FR / PT strictement séparés).
 */
export function translateUrl(currentPath: string, targetLocale: Locale): string | null {
  const normalized = normalize(currentPath)

  for (const entry of ROUTE_EQUIVALENTS) {
    const matchedLocale = (Object.keys(entry) as Locale[]).find(
      (loc) => normalize(entry[loc]!) === normalized,
    )
    if (matchedLocale) {
      const target = entry[targetLocale]
      return target ?? null
    }
  }

  return null
}

/**
 * Renvoie l'ensemble des URLs équivalentes pour une page donnée, toutes locales confondues.
 * Sert à générer les `<link rel="alternate" hreflang>`.
 */
export function getAlternateUrls(currentPath: string): Partial<Record<Locale, string>> | null {
  const normalized = normalize(currentPath)
  for (const entry of ROUTE_EQUIVALENTS) {
    const match = (Object.keys(entry) as Locale[]).some(
      (loc) => normalize(entry[loc]!) === normalized,
    )
    if (match) return entry
  }
  return null
}
