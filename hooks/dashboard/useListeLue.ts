import { useState } from 'react'

/** Texte que useBTPData garde quand la lecture échoue ; une écriture refusée en laisse un autre. */
const LECTURE_EN_ECHEC = 'Erreur de chargement'

/**
 * La liste rendue par useBTPData est-elle celle du serveur ? Faux avant la première réponse, et quand la dernière lecture
 * a échoué sans ligne à montrer : la liste est alors inconnue, pas vide.
 *
 * Gardé à part parce que useBTPData n'a qu'une erreur, qu'une écriture refusée remplace : elle ne doit ni faire passer une
 * liste vide pour non lue, ni cacher une lecture ratée.
 */
export function useListeLue({ items, loading, error }: { items: readonly unknown[]; loading: boolean; error: string | null }): boolean {
  const [lectureReussie, setLectureReussie] = useState(false)
  if (!lectureReussie && !loading && !error) setLectureReussie(true)
  if (lectureReussie && error === LECTURE_EN_ECHEC) setLectureReussie(false)
  return lectureReussie || items.length > 0
}
