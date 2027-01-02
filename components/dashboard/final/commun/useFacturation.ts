'use client'

import { useEffect, useMemo, useState } from 'react'
import { useLectureDeLEcran, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { facturationDuPainel, type Facturation, type FacturePainel } from '@/lib/btp/painel'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { signalerChargementImpossible } from '@/lib/hooks/use-btp-data'
import type { Artisan, SavedDocument } from '@/lib/types'

/** Passé ce délai, un écran s'ouvre avec ce qui est lu ; le reste se dit « non chargé », puis arrive. */
const PATIENCE = 8000

/** Vrai une fois ce délai écoulé (en ms). */
export function usePatienceEpuisee(delai = PATIENCE): boolean {
  const [epuisee, setEpuisee] = useState(false)
  useEffect(() => {
    const minuteur = setTimeout(() => setEpuisee(true), delai)
    return () => clearTimeout(minuteur)
  }, [delai])
  return epuisee
}

export interface EntreeFacturation {
  artisan: Artisan
  /** Devis et factures chargés par la page, brouillons compris. */
  documents: SavedDocument[]
  lectureDocuments: EtatLecture
  relireDocuments: () => void
}

interface FacturationLue {
  facturation: Facturation
  /** Le serveur a répondu, même en échec. */
  repondu: boolean
  /** Les documents sont là : ceux de la base, ou à défaut la copie de ce navigateur. */
  lues: boolean
  /** La base ne répond pas : les documents viennent de la copie de ce navigateur. */
  surLaCopie: boolean
}

/**
 * Facturation, d'après les devis et factures lus par la page. La copie gardée par ce navigateur peut être incomplète : elle
 * ne sert que si la base ne répond pas, et un message le dit. Un compte invité n'y garde que ses propres documents, et la
 * page lui donne elle-même la raison d'un refus.
 */
export function useFacturation({ artisan, documents, lectureDocuments, relireDocuments }: EntreeFacturation, patienceEpuisee: boolean): FacturationLue {
  const facturation = useMemo(() => facturationDuPainel(documents as FacturePainel[]), [documents])
  const lecture = useLectureDeLEcran(lectureDocuments, relireDocuments)
  const sansReponse = lecture === 'en échec' || (lecture === 'en cours' && patienceEpuisee)
  const surLaCopie = sansReponse && !estSousCompteSociete(artisan)
  useEffect(() => { if (surLaCopie) signalerChargementImpossible() }, [surLaCopie])
  return {
    facturation, repondu: lecture !== 'en cours', surLaCopie,
    lues: lecture === 'faite' || (surLaCopie && facturation.factures.length > 0),
  }
}
