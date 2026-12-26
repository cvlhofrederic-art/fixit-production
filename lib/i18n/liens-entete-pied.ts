import { getLocaleFromPathname, isValidLocale, type Locale } from './config'

// ─── Liens de l'en-tête et du pied de page publics, langue par langue ───
//
// Liens que components/common/Header.tsx et Footer.tsx rendent dans toutes les langues (ConditionalLayout les place sur
// les pages publiques, hors accueils), et LiensLegauxAccueil.tsx au bas des accueils EN, NL et ES. FR et PT : chemin de la
// langue, sans préfixe ; LocaleLink ajoute /fr ou /pt.
//
// Les sections EN, NL et ES n'ont que leur accueil, leurs pages de service et, en anglais, les pages légales ; les
// pages communes de app/(commun)/ (connexion, espace pro, tableaux de bord) ne sont réécrites que sous /fr/ et /pt/
// (next.config.ts). Un lien vers une page qu'elles n'ont pas vise donc une page qui existe, langue comprise
// (LocaleLink ne préfixe pas un chemin qui a déjà la sienne) :
// - versAccueil : l'accueil de la section, où mènent déjà /en/search/, /en/reviews/ et /en/contact/ (redirections de
//   next.config.ts) et le lien de recherche de la page 404 EN ;
// - versPagePt : la page PT, ces sections visant Porto ;
// - versPageLegale : la page légale EN en EN et en NL, dont l'accueil annonce une communication en anglais ; la page PT
//   en ES, le portugais étant plus proche de l'espagnol (choix du 22/12/2026).
// Jamais de chemin sans langue : le middleware le préfixerait d'après le cookie, pas d'après la page (/en/recherche/ : 404).
// Test : tests/seo/liens-entete-pied-langues.test.tsx.

type CheminsParLangue = Record<Locale, string>

const versAccueil = (fr: string, pt: string): CheminsParLangue => ({ fr, pt, en: '/en/', nl: '/nl/', es: '/es/' })
const versPagePt = (fr: string, pt: string): CheminsParLangue => ({ fr, pt, en: `/pt${pt}`, nl: `/pt${pt}`, es: `/pt${pt}` })
const versPageLegale = (fr: string, pt: string, en: string): CheminsParLangue => ({ fr, pt, en, nl: `/en${en}`, es: `/pt${pt}` })

export const LIENS_ENTETE_PIED = {
  // Particuliers
  recherche: versAccueil('/recherche', '/pesquisar'),
  simulateur: versPagePt('/simulateur-devis', '/simulador-orcamento'),
  tarifs: versPagePt('/tarifs', '/precos'),
  avis: versAccueil('/avis', '/avaliacoes'),
  // Professionnels et comptes
  connexion: versPagePt('/auth/login', '/auth/login'),
  devenirPartenaire: versPagePt('/pro/register', '/pro/register'),
  offresPro: versPagePt('/pro/tarifs', '/pro/tarifs'),
  faqPro: versPagePt('/pro/faq', '/pro/faq'),
  espaceArtisan: versPagePt('/artisan/dashboard', '/artisan/dashboard'),
  espacePro: versPagePt('/pro/dashboard', '/pro/dashboard'),
  espaceClient: versPagePt('/client/dashboard', '/client/dashboard'),
  espaceCopropriete: versPagePt('/coproprietaire/dashboard', '/coproprietaire/dashboard'),
  // Légal
  mentionsLegales: versPageLegale('/mentions-legales', '/avisos-legais', '/legal-notices'),
  cgu: versPageLegale('/cgu', '/termos', '/terms'),
  confidentialite: versPageLegale('/confidentialite', '/privacidade', '/privacy'),
  cookies: versPageLegale('/cookies', '/politica-cookies', '/cookie-policy'),
  contact: versAccueil('/contact', '/contacto'),
} satisfies Record<string, CheminsParLangue>

export type LienEntetePied = keyof typeof LIENS_ENTETE_PIED

/**
 * Chemin d'un lien pour la langue de la page. Langue hors liste (cookie ou x-locale bruts ; ne devrait plus arriver,
 * app/global-not-found.tsx et app/(commun)/layout.tsx la valident) : la page FR, préfixe compris, plutôt qu'une
 * exception qui fait tomber la page en 500.
 */
export function cheminEntetePied(lien: LienEntetePied, locale: string): string {
  const chemins: CheminsParLangue = LIENS_ENTETE_PIED[lien]
  return isValidLocale(locale) ? chemins[locale] : `/fr${chemins.fr}`
}

/** « (PT) » ou « (EN) » après le libellé d'un lien qui mène à une page dans une autre langue ; vide sinon. */
export function mentionLangue(lien: LienEntetePied, locale: string): string {
  const cible = getLocaleFromPathname(cheminEntetePied(lien, locale))
  return cible === null || cible === locale ? '' : ` (${cible.toUpperCase()})`
}
