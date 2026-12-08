// ── Proposition du constat amiable dégât des eaux après un signalement « Vitfix Signal » ─────────────────────────
//
// BROUILLON à valider par Frédéric (demande du 08/12/2026) : quand le signalement parle d'un sinistre, d'un dégât des
// eaux ou d'une fuite, l'écran de confirmation propose de remplir le constat amiable dégât des eaux (formulaire
// officiel, application web vitfix.fr/app). Français seulement : le constat amiable dégât des eaux est un document
// français (convention IRSI), sans équivalent repris pour le Portugal.
// Détection volontairement simple : type « Plomberie », ou un mot de la liste dans la description (casse et accents
// ignorés). Le type seul ne suffit pas pour « Sinistre (dégât des eaux, incendie) » ni « Gros œuvre (…, infiltration) » :
// le constat amiable ne vaut que pour un dégât des eaux (un incendie se déclare à part, décision de Hugo du 08/12/2026),
// donc seule la description compte pour ces types. Rien n'est envoyé ni enregistré : c'est un lien proposé.

/** Adresse de l'application web du constat amiable dégât des eaux. */
export const ADRESSE_CONSTAT_DDE = 'https://vitfix.fr/app/'

/** Textes de la proposition (français seulement). */
export const TEXTES_CONSTAT_DDE = {
  titre: 'Dégât des eaux : pensez au constat amiable',
  texte:
    "Si la fuite touche un autre logement (voisin, étage du dessous ou du dessus), remplissez le constat amiable dégât des eaux avec l'autre occupant, puis envoyez-le à votre assureur.",
  bouton: 'Remplir le constat amiable',
} as const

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
