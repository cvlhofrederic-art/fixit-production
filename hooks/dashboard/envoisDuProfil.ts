/** Envois partis et pas encore finis. Hors de l'écran : ils continuent quand on le quitte. */
const enCours = new Map<string, Promise<unknown>>()

/** Retient un envoi le temps qu'il dure. */
export async function suivreLEnvoi<T>(cle: string, envoi: Promise<T>): Promise<T> {
  enCours.set(cle, envoi)
  try {
    return await envoi
  } finally {
    if (enCours.get(cle) === envoi) enCours.delete(cle)
  }
}

/** Vrai tant qu'un envoi n'a pas sa réponse. */
export const envoiEnCours = (cle: string): boolean => enCours.has(cle)

/**
 * Un écran rouvert pendant un envoi relirait l'ancienne valeur, puis la remettrait au prochain « Enregistrer » : la lecture
 * attend. Un envoi qui échoue l'a déjà dit de son côté.
 */
export async function apresLEnvoi(cle: string): Promise<void> {
  await enCours.get(cle)?.catch(() => undefined)
}
