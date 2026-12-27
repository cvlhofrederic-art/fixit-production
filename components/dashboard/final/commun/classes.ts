/** Classes d'un élément, sans celles qui ne s'appliquent pas ; rien s'il n'en reste aucune. */
export const classes = (...noms: readonly (string | false | undefined)[]): string | undefined => noms.filter(Boolean).join(' ') || undefined

/** Style d'un nom : sans espace, il se coupe au lieu de sortir de sa carte ou d'élargir le tableau. */
export const COUPER = { overflowWrap: 'anywhere' } as const

/**
 * Case invisible dans son libellé : à sa place et à sa taille. La feuille la pose en absolu sans l'ancrer : elle restait en
 * place quand la fenêtre défile, large comme elle, et prenait les clics des champs passés dessous.
 */
export const LIBELLE_ANCRE = { position: 'relative' } as const
export const CASE_ANCREE = { top: 0, left: 0, width: '100%', height: '100%', margin: 0, cursor: 'inherit' } as const

const LETTRES_D_UN_MOT_LONG = 25

/** La même coupe, seulement pour un texte qui a un mot trop long : la donner aux autres changerait la largeur de leur colonne. */
export const couperUnMotLong = (texte: string) => (texte.split(/\s/).some((mot) => mot.length >= LETTRES_D_UN_MOT_LONG) ? COUPER : undefined)
