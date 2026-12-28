'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { avecCandidatures, type OffreLue } from '@/lib/marches/offres-publiees'
import type { CandidatureRecue } from '@/lib/marches/recrutement'
import type { DecisionRecrutement, LectureRatee, useRecrutement } from './useRecrutement'

/** Une lecture par annonce : au-delà, l'ouverture de l'écran userait à elle seule la limite de débit du serveur. */
export const OFFRES_LUES_AU_PLUS = 20

type Lues = CandidatureRecue[] | LectureRatee

function nouvelleDemande(demandes: Map<string, number>, id: string): number {
  const rang = (demandes.get(id) ?? 0) + 1
  demandes.set(id, rang)
  return rang
}

/** Candidatures reçues, annonce par annonce : lues d'avance pour les indicateurs, relues quand on ouvre une annonce. */
export function useCandidaturesRecues(offres: readonly OffreLue[], lireCandidatures: ReturnType<typeof useRecrutement>['lireCandidatures']) {
  const [lues, setLues] = useState<ReadonlyMap<string, Lues>>(new Map())
  // Seule la dernière demande d'une annonce compte : une réponse en retard remettrait un candidat accepté en attente.
  const demandes = useRef(new Map<string, number>())

  const lire = useCallback(async (id: string) => {
    const rang = nouvelleDemande(demandes.current, id)
    const recues = await lireCandidatures(id)
    if (demandes.current.get(id) !== rang) return
    // Une relecture ratée garde ce qui était lu.
    setLues((avant) => (!Array.isArray(recues) && Array.isArray(avant.get(id)) ? avant : new Map(avant).set(id, recues)))
  }, [lireCandidatures])

  const avec = useMemo(() => avecCandidatures(offres), [offres])
  const attendues = useMemo(() => avec.slice(0, OFFRES_LUES_AU_PLUS), [avec])
  // Le compteur à la dernière lecture : s'il change dans la liste relue, une candidature est arrivée.
  const compteurs = useRef(new Map<string, number>())
  useEffect(() => {
    for (const { id, recues } of attendues) {
      if (compteurs.current.get(id) === recues) continue
      compteurs.current.set(id, recues)
      void lire(id)
    }
  }, [attendues, lire])

  /** La réponse est enregistrée : pas de relecture pour si peu. */
  const marquer = (offreId: string, candidatureId: string, status: DecisionRecrutement) => {
    nouvelleDemande(demandes.current, offreId)
    setLues((avant) => {
      const recues = avant.get(offreId)
      if (!Array.isArray(recues)) return avant
      return new Map(avant).set(offreId, recues.map((candidature) => (candidature?.id === candidatureId ? { ...candidature, status } : candidature)))
    })
  }

  return {
    lues, lire, marquer,
    coupee: avec.length > OFFRES_LUES_AU_PLUS,
    enLecture: attendues.some(({ id }) => !lues.has(id)),
  }
}
