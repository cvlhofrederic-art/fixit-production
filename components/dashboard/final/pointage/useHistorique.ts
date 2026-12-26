'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { exporterPointages } from '@/components/dashboard/btp/pointage/useSaisiePointage'
import { dateDeCle } from '@/lib/agenda/dates'
import { ajouterJours } from '@/lib/btp/agenda-regles'
import type { PointageLu } from '@/lib/btp/pointages-historique'
import { heuresDe, periodeLue, type PointageSuivi } from '@/lib/btp/pointages-indicateurs'
import { compteInsecable, jourMoisAnnee, POINT } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { heuresEcrites } from './lignes'
import type { SuiviDesHeures } from './useSuiviDesHeures'

export interface FiltresHistorique {
  /** AAAA-MM-JJ, '' sans filtre, comme les deux autres. */
  date: string
  personne: string
  methode: '' | 'automatique' | 'manuelle'
}
const SANS_FILTRE: FiltresHistorique = { date: '', personne: '', methode: '' }

/** Sans filtre, l'onglet s'ouvre sur les sept derniers jours. */
const JOURS_MONTRES = 7

const convient = ({ date, personne, methode }: FiltresHistorique) => (pointage: PointageSuivi): boolean =>
  (!date || pointage.date === date) && (!personne || pointage.personne === personne)
  && (!methode || (methode === 'manuelle') === (pointage.methode === 'manuel'))

/** Pointages montrés dans l'historique, leur total et leur export. */
export function useHistorique(suivi: SuiviDesHeures, isPt: boolean) {
  const { pointages, brut, depuis, aujourdhui, relire } = suivi
  const [choisis, setFiltres] = useState(SANS_FILTRE)
  const [tout, setTout] = useState(false)
  // Les salariés pointent pendant que cet écran est ouvert : l'onglet montre toujours une lecture fraîche.
  useEffect(() => { void relire() }, [relire])

  const personnes = useMemo(() => {
    const noms = new Map(pointages.map(({ personne, nom }) => [personne, nom] as const))
    return [...noms].map(([cle, nom]) => ({ cle, nom })).filter(({ nom }) => nom).sort((a, b) => a.nom.localeCompare(b.nom))
  }, [pointages])
  // La personne filtrée n'a plus de pointage : la liste resterait vide sans dire pourquoi.
  const filtres = personnes.some(({ cle }) => cle === choisis.personne) ? choisis : { ...choisis, personne: '' }
  const filtree = filtres.date !== '' || filtres.personne !== '' || filtres.methode !== ''
  const debut = ajouterJours(aujourdhui, 1 - JOURS_MONTRES)
  const derniersJours = !filtree && !tout
  const lignes = pointages.filter(derniersJours ? ({ date }) => date >= debut : convient(filtres))

  const premierJour = derniersJours ? debut : filtres.date
  const incomplete = depuis !== null && (premierJour === '' || !periodeLue(premierJour, depuis))
  const manquants = depuis !== null && jourMoisAnnee(dateDeCle(ajouterJours(depuis, 1)))

  const exporter = () => {
    const parId = new Map(brut.map((ligne) => [String(ligne.id), ligne]))
    exporterPointages(lignes.map(({ id }) => parId.get(id)).filter((ligne): ligne is PointageLu => ligne !== undefined), filtres.date || aujourdhui, isPt)
    if (!incomplete) return
    toast.warning(isPt ? `Exportação incompleta: faltam registos anteriores a ${manquants}.` : `Export incomplet : des pointages d'avant le ${manquants} y manquent.`)
  }
  return {
    lignes, filtres, personnes,
    filtrer: (changements: Partial<FiltresHistorique>) => {
      setTout(false)
      setFiltres({ ...filtres, ...changements })
    },
    voirTout: () => {
      setTout(true)
      setFiltres(SANS_FILTRE)
    },
    exporter,
    bilan: [
      !filtree && titreDeLaPeriode(tout, isPt),
      compteInsecable(lignes.length, isPt ? 'registo' : 'pointage', isPt ? 'registos' : 'pointages', isPt),
      incomplete ? phraseDuManque('incomplète', isPt) : heuresEcrites(heuresDe(lignes)),
    ].filter(Boolean).join(POINT),
    /** Ce qui choisit les lignes : le tableau repart de sa première page quand il change. */
    cleDuFiltre: [filtres.date, filtres.personne, filtres.methode, tout].join('|'),
  }
}

function titreDeLaPeriode(tout: boolean, isPt: boolean): string {
  if (tout) return isPt ? 'Todos os registos' : 'Tous les pointages'
  return isPt ? `Últimos ${JOURS_MONTRES} dias` : `${JOURS_MONTRES} derniers jours`
}

export type EtatHistorique = ReturnType<typeof useHistorique>
