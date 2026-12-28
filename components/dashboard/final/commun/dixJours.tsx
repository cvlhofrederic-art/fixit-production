import type { ReactNode } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import { INSECABLE, jourCourt, jourMois, POINT } from './formats'
import type { DonneesMiniGraphique } from './MiniGraphique'

export interface JourMarque {
  /** AAAA-MM-JJ. */
  jour: string
  nom: string
}

/** Aujourd'hui et les neuf jours qui suivent, pour le mini graphique d'une échéance ; ceux qui en ont une sont en couleur. */
export function dixJours(marques: readonly JourMarque[], isPt: boolean): DonneesMiniGraphique {
  const depart = new Date()
  return {
    type: 'cases',
    elements: Array.from({ length: 10 }, (_, i) => {
      const jour = new Date(depart.getFullYear(), depart.getMonth(), depart.getDate() + i)
      const cle = cleDate(jour)
      const duJour = marques.filter((marque) => marque.jour === cle)
      const aucune = isPt ? 'nada previsto' : 'rien de prévu'
      const bulle: ReactNode = <>{`${jourCourt(jour, isPt)}${INSECABLE}${jourMois(jour)}${POINT}`}{duJour.length > 0 ? <b>{duJour.map(({ nom }) => nom).join(', ')}</b> : aucune}</>
      return { texte: jourCourt(jour, isPt)[0], couleur: duJour.length > 0 ? 'a' : undefined, bulle }
    }),
  }
}
