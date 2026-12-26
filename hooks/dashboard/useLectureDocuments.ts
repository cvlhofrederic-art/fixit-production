'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { documentsDuNavigateur, documentsRelus, texteDuDocument } from '@/lib/documents/relecture-documents'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

/** Des documents ont pu arriver dans le navigateur : remis par le miroir du serveur, ou écrits par un autre onglet. */
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, 'storage']

/** Lecture en base d'une liste de la page. Tant qu'elle n'est pas faite, une liste vide ne veut pas dire qu'il n'y a rien. */
export type EtatLecture = 'en cours' | 'faite' | 'en échec'

/**
 * Suit la lecture des devis et factures lancée par la page, et la refait à la demande quand elle a échoué, sans toucher à
 * ce que l'utilisateur a enregistré entre-temps. `documents` : la liste de la page.
 */
export function useLectureDocuments<T>(documents: readonly T[]) {
  const [lectureDocuments, setLectureDocuments] = useState<EtatLecture>('en cours')
  const aRefaire = useRef<(() => void) | null>(null)
  const liste = useRef(documents)
  useEffect(() => { liste.current = documents }, [documents])
  const noterRemis = useRef<(() => void) | null>(null)
  useEffect(() => {
    const noter = () => noterRemis.current?.()
    ARRIVEES.forEach((arrivee) => globalThis.addEventListener(arrivee, noter))
    return () => ARRIVEES.forEach((arrivee) => globalThis.removeEventListener(arrivee, noter))
  }, [])

  /**
   * `compte` : clé de ses documents dans le navigateur (`fixit_documents_…`), que la page vient de mettre dans sa liste.
   * `lire` appelle `echec` si la base ne répond pas ou refuse ; une erreur vaut un échec.
   * `fusionner` met ce qui a été lu dans la liste de la page ; pas appelé si rien n'a été lu.
   */
  const lireDocuments = useCallback((compte: string, lire: (echec: () => void) => Promise<T[]>, fusionner: (lus: T[]) => void) => {
    let connus = documentsDuNavigateur<T>(compte)
    // Arrivés depuis dans le navigateur : reçus eux aussi, et non changés ici. Ce que la liste a déjà n'en est pas.
    const remis = new Set<string>()
    noterRemis.current = () => {
      const dejaLa = new Set(liste.current.map(texteDuDocument))
      documentsDuNavigateur<T>(compte).map(texteDuDocument).filter((texte) => !dejaLa.has(texte)).forEach((texte) => remis.add(texte))
    }
    const essayer = async (relecture = false) => {
      let issue: EtatLecture = 'faite'
      const echec = () => { issue = 'en échec' }
      aRefaire.current = null
      // Des documents déjà lus le restent pendant une nouvelle lecture.
      setLectureDocuments((avant) => (avant === 'faite' ? avant : 'en cours'))
      try {
        const lus = await lire(echec)
        if (lus.length > 0) fusionner(relecture ? documentsRelus(compte, liste.current, lus, connus, remis) : lus)
        connus = [...connus, ...lus]
      } catch (erreur) {
        console.warn('[tableau de bord] devis et factures non lus :', erreur)
        echec()
      }
      setLectureDocuments(issue)
      if (issue === 'faite') noterRemis.current = null
      else aRefaire.current = () => { void essayer(true) }
    }
    void essayer()
  }, [])

  /** Redemande les documents si la dernière lecture a échoué ; sinon, ne fait rien. */
  const relireDocuments = useCallback(() => aRefaire.current?.(), [])
  return { lectureDocuments, lireDocuments, relireDocuments }
}

/**
 * Lecture faite par la page, vue par un écran qui en a besoin : si elle a échoué avant son ouverture, il la fait refaire et
 * l'attend comme une première.
 */
export function useLectureDeLEcran(lecture: EtatLecture, relire: () => void): EtatLecture {
  const [ancienEchec, setAncienEchec] = useState(lecture === 'en échec')
  if (ancienEchec && lecture !== 'en échec') setAncienEchec(false)
  useEffect(() => { relire() }, [relire])
  return ancienEchec ? 'en cours' : lecture
}
