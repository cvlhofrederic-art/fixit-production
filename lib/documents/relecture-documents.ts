// Devis et factures relus en base après un échec (design final) : ce qui est plus neuf ici n'est jamais écrasé.

/** Documents gardés par ce navigateur : émis, puis brouillons. Une liste illisible n'écarte pas l'autre. */
export function documentsDuNavigateur<T>(compte: string): T[] {
  return ['fixit_documents', 'fixit_drafts'].flatMap((cle): T[] => {
    try {
      const liste: unknown = JSON.parse(localStorage.getItem(`${cle}_${compte}`) || '[]')
      return Array.isArray(liste) ? liste : []
    } catch (erreur) {
      console.warn(`[documents] ${cle} illisible dans ce navigateur`, erreur)
      return []
    }
  })
}

/** Un document tel qu'il est rangé : deux textes égaux, rien n'a changé. */
export const texteDuDocument = (document: unknown): string => JSON.stringify(document)

/**
 * Documents à fusionner dans la liste après une relecture ; à identité égale, le dernier l'emporte. La base prime, comme à
 * la première lecture, sauf sur ce qui n'y est peut-être pas encore arrivé : un document créé, changé ou supprimé ici
 * depuis l'ouverture de la page, ou enregistré après la version de la base.
 * `connus` : les documents déjà reçus par la page, tels qu'elle les a reçus. `remis` : textes de ceux que le navigateur a
 * reçus depuis (miroir du serveur, autre onglet).
 */
export function documentsRelus<T>(
  compte: string, liste: readonly T[], base: readonly T[], connus: readonly T[], remis: Iterable<string> = [],
): T[] {
  const champ = (document: T, nom: 'id' | 'savedAt') => (document as { id?: string | null; savedAt?: string | null } | null)?.[nom] || ''
  const id = (document: T) => champ(document, 'id')
  const copie = documentsDuNavigateur<T>(compte)
  const dIci = [...liste, ...copie]
  const presents = new Set(dIci.map(id))
  const supprimes = new Set(connus.map(id).filter((connu) => !presents.has(connu)))
  const recus = new Set([...connus.map(texteDuDocument), ...remis])
  const dateEnBase = new Map(base.map((document) => [id(document), champ(document, 'savedAt')]))
  const plusNeuf = (document: T) => {
    const [date, enBase] = [champ(document, 'savedAt'), dateEnBase.get(id(document))]
    // Même date, ou aucune en base : seul le texte dit s'il a changé ici.
    return enBase && enBase !== date ? date > enBase : !recus.has(texteDuDocument(document))
  }
  return [...copie, ...base.filter((document) => !supprimes.has(id(document))), ...dIci.filter(plusNeuf)]
}
