'use client'

import { useEffect, useState } from 'react'
import { useContextePointage } from './useContextePointage'

export type OngletPointage = 'pointer' | 'affectations' | 'historique'

export interface DemandeDeSaisie {
  /**
   * « Registar horas » de la recherche rapide (nouveau design, 06/12/2026) : le gérant arrive sur Historique, saisie à la
   * main ouverte ; un salarié sur son onglet Pointer. Le gérant qui a des affectations modifiées et pas encore
   * enregistrées reste sur Affectations, pour ne pas les perdre. saisieServie prévient le tableau de bord que la demande
   * est prise (ou sans objet : registo de horas illisible, affectations à enregistrer).
   */
  saisieDemandee?: boolean
  saisieServie?: () => void
}

/** Écran Pointage : contexte du compte, onglet ouvert et saisie demandée. Partagé par l'écran actuel et le design final. */
export function useEcranPointage({ saisieDemandee = false, saisieServie }: DemandeDeSaisie) {
  const { contexte, chargement, erreur, recharger, envoyer } = useContextePointage()
  const [onglet, setOnglet] = useState<OngletPointage>('pointer')
  // Saisie à la main demandée à l'onglet Historique (gérant), le temps qu'il l'ouvre.
  const [saisieHistorique, setSaisieHistorique] = useState(false)
  // Affectations modifiées mais pas enregistrées (signalées par l'onglet) : quitter l'onglet les perdrait.
  const [affectationsNonEnregistrees, setAffectationsNonEnregistrees] = useState(false)
  const gerant = contexte?.gerant === true

  // La demande est servie pendant le rendu où elle devient possible (état ajusté sur changement de prop, sans effet qui
  // rendrait l'écran deux fois). Elle attend la fin du chargement : on ne sait qu'alors si le compte est gérant.
  const saisiePrete = saisieDemandee && !chargement
  const [saisieVue, setSaisieVue] = useState(false)
  if (saisiePrete !== saisieVue) {
    setSaisieVue(saisiePrete)
    if (saisiePrete && contexte?.gerant === true) {
      if (onglet !== 'affectations' || !affectationsNonEnregistrees) {
        setOnglet('historique')
        setSaisieHistorique(true)
      }
    } else if (saisiePrete && contexte) {
      setOnglet('pointer')
    }
  }
  // Le tableau de bord est prévenu ensuite que la demande est prise (ou sans objet).
  useEffect(() => {
    if (saisiePrete) saisieServie?.()
  }, [saisiePrete, saisieServie])

  return {
    contexte, chargement, erreur, recharger, envoyer, gerant,
    onglet, setOnglet,
    saisieHistorique, saisieHistoriqueServie: () => setSaisieHistorique(false),
    affectationsNonEnregistrees, setAffectationsNonEnregistrees,
  }
}
