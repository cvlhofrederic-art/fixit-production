import type { ReactNode } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import type { ConcursoLu } from '@/lib/btp/concursos'
import { compte, INSECABLE, jourCourt, jourMois, POINT } from '../commun/formats'
import type { Chiffres } from '../commun/Indicateurs'

/** « dans 5 jours », « aujourd'hui ». */
export function dansNJours(jours: number, isPt: boolean): string {
  if (jours === 0) return isPt ? 'hoje' : "aujourd'hui"
  return `${isPt ? 'daqui a' : 'dans'} ${compte(jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)}`
}

/** Le délai d'un appel d'offres encore à préparer, en toutes lettres ; rien pour les autres : leur date n'engage plus. */
export function delaiEnMots({ jours, statut }: ConcursoLu, isPt: boolean): string | undefined {
  if (jours === null || statut !== 'en_cours') return undefined
  if (jours >= 0) return dansNJours(jours, isPt)
  return `${isPt ? 'prazo ultrapassado há' : 'délai dépassé depuis'} ${compte(-jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)}`
}

/** Aujourd'hui et les neuf jours qui suivent ; ceux d'une remise sont en couleur. */
export function dixJours(remises: readonly ConcursoLu[], nomDe: (concurso: ConcursoLu) => string, isPt: boolean): Chiffres['graphique'] {
  const depart = new Date()
  return {
    type: 'cases',
    elements: Array.from({ length: 10 }, (_, i) => {
      const jour = new Date(depart.getFullYear(), depart.getMonth(), depart.getDate() + i)
      const cle = cleDate(jour)
      const duJour = remises.filter(({ dateRemise }) => dateRemise === cle)
      const aucune = isPt ? 'nada previsto' : 'rien de prévu'
      const bulle: ReactNode = <>{`${jourCourt(jour, isPt)}${INSECABLE}${jourMois(jour)}${POINT}`}{duJour.length > 0 ? <b>{duJour.map(nomDe).join(', ')}</b> : aucune}</>
      return { texte: jourCourt(jour, isPt)[0], couleur: duJour.length > 0 ? 'a' : undefined, bulle }
    }),
  }
}
