import { useCallback, useEffect, useRef, useState } from 'react'
import { listerDocuments } from '@/components/dashboard/btp/espace-salarie/api-documents'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'

/** Documents qu'une personne a reçus, et ceux qu'elle n'a pas encore ouverts. */
export interface DocumentsRecus {
  recus: number
  aConsulter: number
}

const compter = (documents: readonly DocumentSalarieEcran[]): DocumentsRecus => {
  const recus = documents.filter(({ deposeParSalarie }) => !deposeParSalarie)
  return { recus: recus.length, aConsulter: recus.filter(({ consulteLe }) => !consulteLe).length }
}

/** Au-delà, la lecture prendrait plus d'une minute : le compte n'est pas fait. */
export const PERSONNES_LUES = 60
/** Le serveur rend une personne à la fois, soixante par minute : passé la moitié, une pause en laisse aux fenêtres. */
const SANS_PAUSE = 30
const PAUSE = 1200

/** Rouvrir l'écran ne relit pas tout : un compte (jamais un document) sert pendant deux minutes, le temps d'épargner cette limite. */
const FRAICHEUR = 120_000
const dejaLus = new Map<string, { a: number; documents: DocumentsRecus }>()
const encoreFrais = (personnes: readonly string[]): Map<string, DocumentsRecus> => {
  const limite = Date.now() - FRAICHEUR
  return new Map(personnes.flatMap((id) => {
    const lu = dejaLus.get(id)
    return lu && lu.a > limite ? [[id, lu.documents] as const] : []
  }))
}

const attendre = (duree: number) => new Promise((fini) => { setTimeout(fini, duree) })

export interface DocumentsAConsulter {
  parPersonne: ReadonlyMap<string, DocumentsRecus>
  /** Un total n'est juste que « lu ». */
  etat: 'en lecture' | 'lu' | 'non lu' | 'trop de personnes'
  /** Range ce que la fenêtre d'une personne vient de lire ou de changer. */
  noter: (id: string, documents: readonly DocumentSalarieEcran[]) => void
}

/** Documents déposés que les salariés n'ont pas encore ouverts, lus un salarié après l'autre une fois l'écran affiché. */
export function useDocumentsAConsulter(personnes: readonly string[], commencer: boolean): DocumentsAConsulter {
  const [parPersonne, setParPersonne] = useState<ReadonlyMap<string, DocumentsRecus>>(() => new Map())
  const [enEchec, setEnEchec] = useState(false)
  const lues = useRef(new Set<string>())
  const ranger = useCallback((nouveaux: ReadonlyMap<string, DocumentsRecus>) => {
    for (const id of nouveaux.keys()) lues.current.add(id)
    setParPersonne((avant) => new Map([...avant, ...nouveaux]))
  }, [])
  const noter = useCallback((id: string, documents: readonly DocumentSalarieEcran[]) => {
    const compte = compter(documents)
    dejaLus.set(id, { a: Date.now(), documents: compte })
    ranger(new Map([[id, compte]]))
  }, [ranger])

  const tropDePersonnes = personnes.length > PERSONNES_LUES
  const cle = personnes.join('|')
  useEffect(() => {
    if (!commencer || tropDePersonnes || !cle) return
    let quitte = false
    const lire = async () => {
      const ids = cle.split('|')
      ranger(encoreFrais(ids.filter((personne) => !lues.current.has(personne))))
      for (const id of ids.filter((personne) => !lues.current.has(personne))) {
        const resultat = await listerDocuments(id)
        if (quitte) return
        if (!resultat.ok || !resultat.disponible) { setEnEchec(true); return }
        noter(id, resultat.documents)
        if (ids.length > SANS_PAUSE) await attendre(PAUSE)
        if (quitte) return
      }
      setEnEchec(false)
    }
    void lire()
    return () => { quitte = true }
  }, [cle, commencer, tropDePersonnes, noter, ranger])

  const etat = (): DocumentsAConsulter['etat'] => {
    if (tropDePersonnes) return 'trop de personnes'
    if (personnes.every((id) => parPersonne.has(id))) return 'lu'
    return enEchec ? 'non lu' : 'en lecture'
  }
  return { parPersonne, etat: etat(), noter }
}
