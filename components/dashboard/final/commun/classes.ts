/** Classes d'un élément, sans celles qui ne s'appliquent pas ; rien s'il n'en reste aucune. */
export const classes = (...noms: readonly (string | false | undefined)[]): string | undefined => noms.filter(Boolean).join(' ') || undefined

/** Style d'un nom : sans espace, il se coupe au lieu de sortir de sa carte ou d'élargir le tableau. */
export const COUPER = { overflowWrap: 'anywhere' } as const

const LETTRES_D_UN_MOT_LONG = 25

/** La même coupe, seulement pour un texte qui a un mot trop long : la donner aux autres changerait la largeur de leur colonne. */
export const couperUnMotLong = (texte: string) => (texte.split(/\s/).some((mot) => mot.length >= LETTRES_D_UN_MOT_LONG) ? COUPER : undefined)
