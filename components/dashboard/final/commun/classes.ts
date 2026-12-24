/** Classes d'un élément, sans celles qui ne s'appliquent pas ; rien s'il n'en reste aucune. */
export const classes = (...noms: readonly (string | false | undefined)[]): string | undefined => noms.filter(Boolean).join(' ') || undefined
