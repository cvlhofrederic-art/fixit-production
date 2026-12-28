import type { ConcursoLu } from '@/lib/btp/concursos'
import { compte } from '../commun/formats'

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
