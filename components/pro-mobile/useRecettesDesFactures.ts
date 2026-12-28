'use client'

import { useEffect, useMemo, useState } from 'react'
import { dedupeDocsByIdentity } from '@/lib/devis-utils'
import { fetchDocumentsFromSupabase } from '@/lib/document-sync'
import { documentsPourSynthese, estDocumentEmis } from '@/lib/documents/liste-effective'
import { recettesDesFactures, type FactureDatee, type RecettesDesFactures } from '@/lib/documents/recettes-factures'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'

/** Des documents ont pu arriver sur cet appareil : remis par le miroir du serveur, ou écrits par un autre onglet. */
const ARRIVEES = [EVENEMENT_STOCKAGE_RESTAURE, 'storage']

/** Tant que la base n'a pas répondu, ne trouver aucune facture ne veut pas dire qu'il n'y en a pas. */
export type LectureDesFactures = 'en cours' | 'faite' | 'en échec'

const lireLaCopie = (idFiche: string | undefined) => ({ idFiche, documents: documentsPourSynthese<FactureDatee>(undefined, idFiche, false) })

/**
 * Factures de l'artisan pour l'accueil de l'appli : la copie de cet appareil (`fixit_documents_<fiche>`), complétée par
 * la base, qui prime, comme au tableau de bord. Lecture seule : rien n'est écrit, ni sur l'appareil, ni en base.
 */
export function useRecettesDesFactures(idFiche: string | undefined): { recettes: RecettesDesFactures | null; lecture: LectureDesFactures } {
  const [copie, setCopie] = useState(() => lireLaCopie(idFiche))
  // La fiche n'arrive qu'après le premier rendu : sa copie se lit aussitôt, sans un « — » entre les deux.
  if (copie.idFiche !== idFiche) setCopie(lireLaCopie(idFiche))
  const [base, setBase] = useState<FactureDatee[]>([])
  const [lecture, setLecture] = useState<LectureDesFactures>('en cours')

  useEffect(() => {
    const relire = () => setCopie(lireLaCopie(idFiche))
    ARRIVEES.forEach((arrivee) => globalThis.addEventListener(arrivee, relire))
    return () => ARRIVEES.forEach((arrivee) => globalThis.removeEventListener(arrivee, relire))
  }, [idFiche])

  useEffect(() => {
    if (!idFiche) return
    let affiche = true
    const lire = async () => {
      let issue: LectureDesFactures = 'faite'
      try {
        const lus = await fetchDocumentsFromSupabase(undefined, () => { issue = 'en échec' })
        if (affiche) setBase(lus as FactureDatee[])
      } catch (erreur) {
        console.warn('[pro/mobile] factures non lues :', erreur)
        issue = 'en échec'
      }
      if (affiche) setLecture(issue)
    }
    void lire()
    return () => { affiche = false }
  }, [idFiche])

  const recettes = useMemo(
    () => recettesDesFactures(dedupeDocsByIdentity(copie.documents, base).filter(estDocumentEmis)),
    [copie, base],
  )
  return { recettes, lecture }
}
