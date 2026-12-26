import type { ReactNode } from 'react'
import { jourMoisAnnee } from '../commun/formats'
import { enPourcent, horaireDe, nomEntier, periode, periodeDe, repereDe, statutDe, tempsEcoule, type ChantierDate, type Tache } from './lignes'

/** Clé d'une barre de la frise : un chantier et une tâche peuvent porter le même identifiant. */
export const cleDuChantier = (id: string): string => `o:${id}`
export const cleDeLaTache = (id: string): string => `t:${id}`

function bulleDuChantier(chantier: ChantierDate, isPt: boolean): ReactNode {
  return (
    <>
      <b>{nomEntier(chantier)}</b><span>{`${jourMoisAnnee(chantier.debut)} → ${jourMoisAnnee(chantier.fin)}`}</span>
      <span>{`${tempsEcoule(chantier)}% ${isPt ? 'do tempo decorrido' : 'du temps écoulé'}`}</span>
    </>
  )
}

function bulleDeLaTache(tache: Tache, isPt: boolean): ReactNode {
  const { nom, chantier, devis, responsable, avancement } = tache
  const statut = statutDe(tache)
  const horaire = horaireDe(tache, isPt)
  return (
    <>
      <b>{nom}</b><span>{[repereDe(chantier), devis].filter(Boolean).join(' · ')}</span>
      <span>{[periodeDe(tache, isPt), horaire && (isPt ? horaire : `de ${horaire}`)].filter(Boolean).join(' · ')}</span>
      {responsable && <span>{isPt ? `Responsável: ${responsable}` : `Responsable : ${responsable}`}</span>}
      <span>{isPt ? `${statut.pt} · avanço ${avancement}%` : `${statut.fr} · avancement ${enPourcent(avancement)}`}</span>
    </>
  )
}

/** Ce que l'infobulle dit d'une barre ; rien si ce qu'elle montrait vient d'être supprimé. */
export function bulleDe(cle: string, chantiers: readonly ChantierDate[], taches: readonly Tache[], isPt: boolean): ReactNode {
  const chantier = chantiers.find(({ id }) => cleDuChantier(id) === cle)
  if (chantier) return bulleDuChantier(chantier, isPt)
  const tache = taches.find(({ id }) => cleDeLaTache(id) === cle)
  return tache && bulleDeLaTache(tache, isPt)
}

/** Nom d'une barre pour qui ne la voit pas : « CH-001 · Travaux · lieu : 01/02 → 05/02/2030, 40% du temps écoulé ». */
export function libelleDuChantier(chantier: ChantierDate, isPt: boolean): string {
  const part = `${tempsEcoule(chantier)}% ${isPt ? 'do tempo decorrido' : 'du temps écoulé'}`
  return `${nomEntier(chantier)}${isPt ? ': ' : ' : '}${periode(chantier.debut, chantier.fin)}, ${part}`
}
export function libelleDeLaTache(tache: Tache, isPt: boolean): string {
  const statut = statutDe(tache)
  return `${tache.nom}${isPt ? ': ' : ' : '}${periodeDe(tache, isPt)}, ${isPt ? statut.pt : statut.fr}, ${tache.avancement}%`
}

