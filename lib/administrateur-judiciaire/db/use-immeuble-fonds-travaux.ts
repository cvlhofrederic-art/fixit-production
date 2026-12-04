'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { lireDonneesFondsTravauxDeLaCopropriete } from '@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux'
import {
  DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Lecture des données de l'immeuble lues par l'obligation du fonds de travaux (db/immeuble-fonds-travaux.ts), pour la
 * copropriété choisie. Comme useComptesBancaires : la table « immeubles » n'est pas chargée par le store (sa forme est
 * figée par l'oracle de la base locale), elle est lue ici, à l'affichage, puis relue après chaque enregistrement
 * (`relire`). Un échec de lecture est remonté par `erreur` et signalé à `signalerErreur` : les données restent alors
 * « non renseignées », et l'écran ne présente pas cette valeur comme lue.
 */

export interface ImmeubleFondsTravauxLu {
  /** Vrai tant que les données de cette copropriété n'ont pas été lues. */
  chargement: boolean
  erreur: string | null
  donnees: DonneesFondsTravauxImmeuble
  /** Relit la base (après un enregistrement). */
  relire: () => void
}

interface Lecture {
  coproprieteId: string | null
  donnees: DonneesFondsTravauxImmeuble
  erreur: string | null
}

export function useImmeubleFondsTravaux(
  coproprieteId: string | null,
  signalerErreur: (message: string) => void,
): ImmeubleFondsTravauxLu {
  const [version, setVersion] = useState(0)
  const [lecture, setLecture] = useState<Lecture | null>(null)
  // Dernière fonction reçue : la signaler ne relance pas la lecture (une nouvelle fonction à chaque rendu).
  const refSignaler = useRef(signalerErreur)
  useEffect(() => {
    refSignaler.current = signalerErreur
  })

  useEffect(() => {
    let abandonnee = false
    const lire = coproprieteId
      ? lireDonneesFondsTravauxDeLaCopropriete(coproprieteId)
      : Promise.resolve(DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES)
    lire.then(
      (donnees) => {
        if (!abandonnee) setLecture({ coproprieteId, donnees, erreur: null })
      },
      (erreur: unknown) => {
        if (abandonnee) return
        const message = erreur instanceof Error ? erreur.message : String(erreur)
        setLecture({ coproprieteId, donnees: DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES, erreur: message })
        refSignaler.current(message)
      },
    )
    return () => {
      abandonnee = true
    }
  }, [coproprieteId, version])

  const relire = useCallback(() => setVersion((precedente) => precedente + 1), [])
  // Lecture d'une autre copropriété (changement en cours) : rien n'est affiché de l'ancienne.
  const aJour = lecture !== null && lecture.coproprieteId === coproprieteId
  return {
    chargement: !aJour,
    erreur: aJour ? lecture.erreur : null,
    donnees: aJour ? lecture.donnees : DONNEES_FONDS_TRAVAUX_NON_RENSEIGNEES,
    relire,
  }
}
