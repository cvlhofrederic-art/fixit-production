/** Classes d'un élément, sans celles qui ne s'appliquent pas ; rien s'il n'en reste aucune. */
export const classes = (...noms: readonly (string | false | undefined)[]): string | undefined => noms.filter(Boolean).join(' ') || undefined

/** Style d'un nom : sans espace, il se coupe au lieu de sortir de sa carte ou d'élargir le tableau. */
export const COUPER = { overflowWrap: 'anywhere' } as const
