/** Le navigateur n'a pas gardé ce qu'on lui demandait : rien n'a changé. */
export const NON_ENREGISTRE = {
  pt: 'Este navegador não conseguiu guardar (armazenamento cheio ou bloqueado): nada foi alterado.',
  fr: "Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : rien n'a été modifié.",
} as const

/**
 * Lance une écriture dans le stockage du navigateur ; faux s'il la refuse (plein, bloqué, copie illisible). Celles de ses
 * clés déjà écrites reprennent alors leur valeur : jamais une moitié enregistrée.
 */
export function ecrireOuRien(cles: readonly string[], ecrire: () => void): boolean {
  const avant: Array<readonly [cle: string, valeur: string | null]> = []
  try {
    for (const cle of cles) avant.push([cle, localStorage.getItem(cle)])
    ecrire()
    return true
  } catch (erreur) {
    console.error('[stockage] écriture refusée par le navigateur :', erreur)
    for (const [cle, valeur] of avant) {
      if (valeur !== null && localStorage.getItem(cle) !== valeur) localStorage.setItem(cle, valeur)
    }
    return false
  }
}
