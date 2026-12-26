'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

type Valeur = string | boolean

interface Demande {
  voulue: Valeur
  finie: boolean
}

/** Temps pendant lequel « Enregistré » reste affiché. */
const DUREE_DU_MOT = 1400

/**
 * Suit des enregistrements qui ne rendent pas leur résultat (useAvailability dit lui-même un échec, et remet la valeur
 * d'avant). Un réglage est enregistré quand sa demande est finie et que l'écran a gardé la valeur voulue.
 * `actuelle` : la valeur que l'écran a pour ce réglage.
 */
export function useSuiviEnregistrements(actuelle: (reglage: string) => Valeur | undefined) {
  const [demandes, setDemandes] = useState<ReadonlyMap<string, Demande>>(new Map())
  const numeros = useRef(new Map<string, number>())

  const envoyer = useCallback((reglage: string, voulue: Valeur, enregistrer: () => unknown) => {
    const numero = (numeros.current.get(reglage) ?? 0) + 1
    numeros.current.set(reglage, numero)
    const noter = (finie: boolean) => setDemandes((avant) => new Map(avant).set(reglage, { voulue, finie }))
    noter(false)
    // Une demande plus récente sur le même réglage décide seule de sa fin.
    const finir = () => { if (numeros.current.get(reglage) === numero) noter(true) }
    void Promise.resolve(enregistrer()).then(finir, (erreur: unknown) => {
      console.error('[horaires] enregistrement interrompu :', reglage, erreur)
      finir()
    })
  }, [])

  const liste = [...demandes]
  const enCours = liste.some(([, { finie }]) => !finie)
  const reussi = liste.length > 0 && liste.every(([reglage, { voulue }]) => actuelle(reglage) === voulue)

  useEffect(() => {
    if (enCours || demandes.size === 0) return
    const minuteur = setTimeout(() => setDemandes(new Map()), DUREE_DU_MOT)
    return () => clearTimeout(minuteur)
  }, [demandes, enCours])

  let etat: 'en cours' | 'fait' | undefined
  if (enCours) etat = 'en cours'
  else if (reussi) etat = 'fait'
  return {
    envoyer, etat,
    /** Valeur demandée, tant que sa réponse n'est pas arrivée. */
    attendue: (reglage: string): Valeur | undefined => {
      const demande = demandes.get(reglage)
      return demande && !demande.finie ? demande.voulue : undefined
    },
  }
}
