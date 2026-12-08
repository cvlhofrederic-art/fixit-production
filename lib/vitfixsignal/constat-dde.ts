// ── Proposition du constat amiable dégât des eaux après un signalement « Vitfix Signal » ─────────────────────────
//
// BROUILLON à valider par Frédéric (demande de Hugo du 08/12/2026) : quand le signalement parle d'un dégât des eaux ou
// d'une fuite, l'écran de confirmation propose de remplir le constat amiable dégât des eaux. La page du constat
// (public/constat-degat-des-eaux/, formulaire officiel rempli par pdf-lib) est servie par vitfix.io, même origine que
// la page de signalement : l'adresse, le nom, le téléphone, le numéro et la date du signalement lui sont passés par le
// stockage local du navigateur du déclarant (clé « cdde.prefill », lue puis effacée par la page), avec le logo du
// cabinet de la copropriété (chaque cabinet a le sien, sans autre changement).
// Français seulement : le constat amiable dégât des eaux est un document français (convention IRSI).
// Détection volontairement simple : type « Plomberie », ou un mot de la liste dans la description (casse et accents
// ignorés). Le type seul ne suffit pas pour « Sinistre (dégât des eaux, incendie) » ni « Gros œuvre (…, infiltration) » :
// le constat amiable ne vaut que pour un dégât des eaux (un incendie se déclare à part, décision de Hugo du 08/12/2026),
// donc seule la description compte pour ces types. Rien n'est envoyé ni enregistré : c'est un lien proposé.

/** Page du constat amiable dégât des eaux, servie par vitfix.io (public/constat-degat-des-eaux/). */
export const ADRESSE_CONSTAT_DDE = '/constat-degat-des-eaux/index.html'

/** Clé du stockage local lue par la page du constat (« Suite de votre signalement »). */
export const CLE_PREREMPLISSAGE_CONSTAT_DDE = 'cdde.prefill'

/**
 * Lien Google Play de l'application Android « Constat dégâts des eaux ». Vide tant que l'application est en test fermé :
 * la proposition d'installation reste cachée (décision de Hugo du 08/12/2026) ; la renseigner à la publication suffit.
 */
export const LIEN_APPLI_CONSTAT_DDE = ''

/** Textes de la proposition (français seulement). */
export const TEXTES_CONSTAT_DDE = {
  titre: 'Dégât des eaux : pensez au constat amiable',
  texte:
    "Si la fuite touche un autre logement (voisin, étage du dessous ou du dessus), remplissez le constat amiable dégât des eaux avec l'autre occupant, puis envoyez-le à votre assureur.",
  bouton: 'Remplir le constat amiable',
  appli: "Installer l'application « Constat dégâts des eaux »",
  appliNote: 'Pour vos prochains constats ; elle ne reprend pas ce signalement.',
} as const

/** Données passées à la page du constat (format attendu par la page, « from: 'signal' »). */
export interface PreremplissageConstatDde {
  from: 'signal'
  ts: number
  s_adr: string
  s_date: string
  nom: string
  tel: string
  ref: string
  logo: string
  logoAlt: string
}

/** Jour (AAAA-MM-JJ, heure de Paris) d'un horodatage ISO ; '' s'il est illisible. */
export function jourParisConstatDde(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

/** Préremplissage du constat d'après le signalement envoyé (seul le logo d'un cabinet, chemin de l'API, est repris). */
export function preremplissageConstatDde(entree: {
  adresse: string; dateIso: string; prenom: string; nom: string; telephone: string; numero: string
  logo?: { src: string; alt: string } | null; maintenant?: number
}): PreremplissageConstatDde {
  const logo = entree.logo && entree.logo.src.startsWith('/api/vitfixsignal/logo/') ? entree.logo : null
  return {
    from: 'signal',
    ts: entree.maintenant ?? Date.now(),
    s_adr: entree.adresse.trim(),
    s_date: jourParisConstatDde(entree.dateIso),
    nom: `${entree.prenom.trim()} ${entree.nom.trim()}`.trim(),
    tel: entree.telephone.trim(),
    ref: entree.numero.trim(),
    logo: logo?.src ?? '',
    logoAlt: logo?.alt ?? '',
  }
}

// Mots recherchés, sans accents ni majuscules ; « fuite » couvre « fuites », « degat » couvre « dégât(s) ».
// « sinistre » n'y est pas : un sinistre peut être un incendie.
const MOTS_DDE = ['fuite', 'degat des eaux', 'degats des eaux', "degat d'eau", "degats d'eau", 'infiltration', 'inondation', 'inonde', "venue d'eau", 'goutte']

function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
}

/** Vrai si le signalement (type choisi + description libre) relève d'un dégât des eaux. */
export function proposerConstatDdeQr({ type, description }: { type?: string | null; description?: string | null }): boolean {
  const typeNormalise = normaliser(type ?? '')
  if (typeNormalise.startsWith('plomberie')) return true
  const texte = normaliser(description ?? '')
  return MOTS_DDE.some((mot) => texte.includes(mot))
}
