'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { lireDonneesEncaissements, type DonneesEncaissementsLues } from '@/lib/administrateur-judiciaire/db/encaissements'

/**
 * Lecture des tables D2 d'un syndicat pour l'écran des encaissements, à brancher (db/encaissements.ts,
 * lireDonneesEncaissements), sur le modèle de use-appels-de-fonds.ts : lue à l'affichage, relue après chaque écriture de
 * l'écran (`relire`). Un échec de lecture est remonté par `erreur` et signalé à `signalerErreur`. Le mandat de l'écran
 * (`mandatId`, vide sans mandat) donne le mode de tenue des comptes (ap-03). Aucun écran ne l'utilise encore.
 */

export interface EncaissementsLus {
  /** Vrai tant que les données de ce syndicat n'ont pas été lues. */
  chargement: boolean
  erreur: string | null
  /** Données du syndicat ; null pendant le chargement, en erreur ou sans syndicat. */
  donnees: DonneesEncaissementsLues | null
  /** Relit la base (après une écriture). */
  relire: () => void
}

interface Lecture {
  coproprieteId: string | null
  mandatId: string | null
  donnees: DonneesEncaissementsLues | null
  erreur: string | null
}

export function useEncaissements(coproprieteId: string | null, mandatId: string | null, signalerErreur: (message: string) => void): EncaissementsLus {
  const [version, setVersion] = useState(0)
  const [lecture, setLecture] = useState<Lecture | null>(null)
  // Dernière fonction reçue : la signaler ne relance pas la lecture (une nouvelle fonction à chaque rendu).
  const refSignaler = useRef(signalerErreur)
  useEffect(() => {
    refSignaler.current = signalerErreur
  })

  useEffect(() => {
    let abandonnee = false
    const lire = coproprieteId ? lireDonneesEncaissements(coproprieteId, mandatId) : Promise.resolve(null)
    lire.then(
      (donnees) => {
        if (!abandonnee) setLecture({ coproprieteId, mandatId, donnees, erreur: null })
      },
      (erreur: unknown) => {
        if (abandonnee) return
        const message = erreur instanceof Error ? erreur.message : String(erreur)
        setLecture({ coproprieteId, mandatId, donnees: null, erreur: message })
        refSignaler.current(message)
      },
    )
    return () => {
      abandonnee = true
    }
  }, [coproprieteId, mandatId, version])

  const relire = useCallback(() => setVersion((precedente) => precedente + 1), [])
  // Lecture d'un autre syndicat ou d'un autre mandat (changement en cours) : rien n'est affiché de l'ancien.
  const aJour = lecture !== null && lecture.coproprieteId === coproprieteId && lecture.mandatId === mandatId
  return {
    chargement: !aJour,
    erreur: aJour ? lecture.erreur : null,
    donnees: aJour ? lecture.donnees : null,
    relire,
  }
}
