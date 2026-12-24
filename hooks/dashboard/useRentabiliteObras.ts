'use client'

import { useCallback, useMemo } from 'react'
import { jourLocal } from '@/lib/btp/accueil'
import { calendrierObra, type FicheCalendrier } from '@/lib/btp/calendrier-obra'
import { coutJourParDefaut as coutJourDesReglages, type EmployeChiffre } from '@/lib/btp/cout-employes'
import { lireEquipeParJour, type JourOuvre } from '@/lib/btp/equipe-par-jour'
import { paysDuCodePostal, type PaysObra } from '@/lib/btp/jours-feries'
import { PLAFONDS_LECTURE_BTP } from '@/lib/btp/plafonds-lecture'
import {
  debutPointagesFiables, lirePointages, materiauxDeLObra, pointagesParJour, rentabiliteObra, totalAutresDepensesHT,
  type DepenseObra, type PointageObra, type PointesParJour, type ResultatRentabiliteObra,
} from '@/lib/btp/rentabilite-obra'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'

const aujourdhuiLocal = () => jourLocal(new Date())

/** Ce qu'une fiche d'obra porte d'utile à son calcul (champs de l'écran, tels que useBTPData les rend). */
export interface ObraAChiffrer {
  id: string
  budget?: unknown
  dateDebut: string
  dateFin: string
  statut?: string
  /** Équipe habituelle (identifiants des employés). */
  membres_ids?: string[]
  equipe_par_jour?: unknown
  /** Ancienne fiche sans employé désigné : nombre d'ouvriers. */
  equipe?: unknown
  codePostal?: unknown
  joursTravail?: unknown
}

export interface EntreeRentabiliteObras {
  /** Tous les employés chiffrés, anciens compris (lib/btp/cout-employes.ts) ; vide tant qu'ils ne sont pas lus. */
  employes: readonly EmployeChiffre[]
  reglages: BTPSettings
  depenses: readonly DepenseObra[]
  pointages: readonly Record<string, unknown>[]
  /** Pays retenu quand le code postal de l'obra ne le dit pas. */
  paysSociete: PaysObra
}

export interface RentabiliteDesObras {
  paysObra: (codePostal: unknown) => PaysObra
  ouvreDeLaFiche: (fiche: Pick<FicheCalendrier, 'codePostal' | 'joursTravail'>) => JourOuvre
  pointagesLus: PointageObra[]
  pointesSociete: PointesParJour
  pointesDeLObra: (chantierId: string) => PointesParJour
  getRenta: (obra: ObraAChiffrer, dateFin?: string) => ResultatRentabiliteObra | null
}

/**
 * Rentabilité par chantier (hors IVA, équipe jour par jour, matériaux saisis : lib/btp/rentabilite-obra.ts), pour l'écran
 * Chantiers et pour la « Marge moyenne » du Tableau de bord final (sans les chantiers annulés).
 */
export function useRentabiliteObras({ employes, reglages, depenses, pointages, paysSociete }: EntreeRentabiliteObras): RentabiliteDesObras {
  const coutJourParMembre = useMemo(() => new Map(employes.map(m => [m.id.toLowerCase(), m.daily_cost])), [employes])
  // Employés actifs, une fois les fiches chargées : un employé parti ne coûte plus rien à partir d'aujourd'hui.
  const actifs = useMemo(
    () => (employes.length > 0 ? new Set(employes.filter(m => m.actif).map(m => m.id.toLowerCase())) : undefined),
    [employes],
  )
  const coutHeureParMembre = useMemo(
    () => new Map(employes.filter(m => m.cout_heure > 0).map(m => [m.id.toLowerCase(), m.cout_heure])),
    [employes],
  )
  const indemniteJourParMembre = useMemo(
    () => new Map(employes.filter(m => m.indemnite_jour > 0).map(m => [m.id.toLowerCase(), m.indemnite_jour])),
    [employes],
  )
  /**
   * Pays de l'obra : son code postal le dit (4050-262, 13008), sinon celui donné par l'écran. Chantiers donne celui de la
   * langue affichée, comme la route qui fige le passé pour l'onglet Affectations (cookie « locale »), pour que les deux
   * appliquent les mêmes fériés ; le Tableau de bord final, celui de la fiche de la société.
   */
  const paysObra = useCallback((codePostal: unknown): PaysObra => paysDuCodePostal(codePostal) ?? paysSociete, [paysSociete])
  /**
   * Calendrier de l'obra (29/11/2026, lib/btp/calendrier-obra.ts) : sa semaine de travail (du lundi au vendredi par
   * défaut, samedi et dimanche au choix), sans les fériés de son pays ; avec un employé, les jours où il vient. Sert à
   * tout ce qui se compte en jours : durée, fin tirée du devis, prolongation, avancement, retard, main-d'œuvre.
   */
  const ouvreDeLaFiche = useCallback(
    (f: Pick<FicheCalendrier, 'codePostal' | 'joursTravail'>): JourOuvre => calendrierObra(paysObra(f.codePostal), f.joursTravail),
    [paysObra],
  )
  // Pointages de la société : une liste coupée par le plafond de lecture n'est fiable qu'après son jour le plus ancien.
  const pointagesLus = useMemo(() => lirePointages(pointages), [pointages])
  const pointagesDepuis = useMemo(
    () => debutPointagesFiables(pointagesLus, pointages.length >= PLAFONDS_LECTURE_BTP.pointages),
    [pointagesLus, pointages.length],
  )
  const pointesSociete = useMemo(
    () => pointagesParJour(pointagesLus, aujourdhuiLocal(), pointagesDepuis),
    [pointagesLus, pointagesDepuis],
  )
  const pointesDeLObra = useCallback(
    (chantierId: string) => pointagesParJour(pointagesLus.filter(p => p.chantierId === chantierId), aujourdhuiLocal(), pointagesDepuis),
    [pointagesLus, pointagesDepuis],
  )
  const coutJourParDefaut = coutJourDesReglages(reglages)
  const getRenta = useCallback((c: ObraAChiffrer, dateFin?: string) => rentabiliteObra({
    valeurHT: Number(c.budget) || 0,
    dateDebut: c.dateDebut,
    dateFin: dateFin ?? c.dateFin,
    statut: c.statut || '',
    membresIds: c.membres_ids || [],
    equipeParJour: lireEquipeParJour(c.equipe_par_jour),
    coutJourParMembre,
    coutJourParDefaut,
    nbEmployesSansEquipe: Number(c.equipe) || 1,
    // Achats saisis dans la fiche et achats de l'équipe par ses contas, à part (estimation de 15 % : le plus grand).
    ...materiauxDeLObra(depenses, c.id),
    autresDepensesHT: totalAutresDepensesHT(depenses, c.id),
    pointesIci: pointesDeLObra(c.id),
    pointesSociete,
    coutHeureParMembre,
    indemniteJourParMembre,
    ouvre: ouvreDeLaFiche(c),
    actifs,
    aujourdhui: aujourdhuiLocal(),
  }), [coutJourParMembre, coutHeureParMembre, indemniteJourParMembre, coutJourParDefaut, depenses, pointesDeLObra, pointesSociete, ouvreDeLaFiche, actifs])

  return { paysObra, ouvreDeLaFiche, pointagesLus, pointesSociete, pointesDeLObra, getRenta }
}
