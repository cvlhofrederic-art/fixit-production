'use client'

import { useMemo } from 'react'
import { impotDeLaSociete, tauxNormal } from '@/hooks/dashboard/useComptabilite'
import { useLectureDeLEcran, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { estLue } from '@/hooks/dashboard/usePainelBtp'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import {
  deLaPeriode, depensesDesChantiers, depensesHT, depensesSaisies, interventionsTerminees, totalDesVentes, ventesDe,
  type DepenseComptable, type Intervention, type Vente,
} from '@/lib/btp/contabilidade'
import type { PeriodeCompta } from '@/lib/btp/depenses-par-obra'
import type { Facture } from '@/lib/btp/factures'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import type { Country } from '@/lib/config/companyTypes'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { auCentime } from '@/lib/money'
import { tauxTvaCatalogue } from '@/lib/prix-client'
import type { Booking, Service } from '@/lib/types'
import type { EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque, type Manque } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useDepensesDuNavigateur, type DepensesDuNavigateur } from './useDepensesDuNavigateur'
import { useTitresDesChantiers, type TitresDesChantiers } from './useTitresDesChantiers'

export interface EntreeContabilidade extends EntreeEcran, EntreeFacturation {
  bookings: Booking[]
  lectureReservations: EtatLecture
  relireReservations: () => void
  services: Service[]
  /** Pays de la fiche : il décide de l'impôt, du taux normal et des échéances. */
  pays: Country
  /** Ouvre le formulaire d'une nouvelle facture. */
  nouvelleFacture: () => void
}

/** Chiffres de la société, sans ce que l'on ne connaît pas : un total ne se fait jamais sur une liste absente ou coupée. */
export interface Contabilidade extends TitresDesChantiers {
  /** Le serveur a répondu à tout, ou il tarde trop : l'écran peut s'afficher. */
  pret: boolean
  pays: Country
  /** Ce jour, à minuit. */
  aujourdhui: Date
  ventes: Vente[] | Manque
  interventions: Intervention[] | Manque
  /** Taux de TVA compris dans le prix des prestations, en % ; 0 si la fiche n'en facture pas. */
  tauxDesPrestations: number
  navigateur: DepensesDuNavigateur
  /** Dépenses lues, même si d'autres manquent. */
  depensesLues: readonly DepenseComptable[]
  /** Dépenses de la période, si toutes sont lues. */
  depensesDe: (periode: PeriodeCompta) => DepenseComptable[] | Manque
  /** Dépenses des chantiers de la période, telles que la base les rend. */
  chantiersDe: (periode: PeriodeCompta) => readonly DepenseObra[] | Manque
  relire: () => void
}

const premierJour = ({ annee, mois, trimestre }: PeriodeCompta): string => cleDate(new Date(annee, mois ?? (trimestre ?? 0) * 3, 1))

/** Dépenses des chantiers. Une liste coupée garde les plus récentes : une période y est entière dès qu'elle remonte avant elle. */
function useDepensesDesChantiers({ artisan, droits }: EntreeEcran) {
  const idSociete = artisan.user_id || artisan.id
  const lecture = useBTPData<DepenseObra>({ table: 'depenses', artisanId: idSociete, userId: idSociete, orgRole: 'pro_societe', autoImport: false })
  const { coupee, loading, refresh } = lecture
  const items = useMemo(() => (lecture.items as (DepenseObra | null)[]).filter((depense) => depense !== null), [lecture.items])
  const lues = estLue(lecture)
  const chantiersDe = (periode: PeriodeCompta): readonly DepenseObra[] | Manque => {
    const entiere = !coupee || items.some((depense) => depense.date && depense.date < premierJour(periode))
    return donneeOuManque(droits.modifie('compta_btp'), lues, items, !entiere)
  }
  return { items, enLecture: loading, chantiersDe, relire: refresh }
}

/** Ventes, dépenses et prestations de la société, lues sans rien écrire. */
export function useContabilidade(entree: EntreeContabilidade): Contabilidade {
  const { artisan, droits, pays, bookings, services } = entree
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const patienceEpuisee = usePatienceEpuisee()

  // La copie du navigateur peut porter une ligne vide.
  const documents = useMemo(() => (entree.documents as Array<Facture | null>).filter((document) => document !== null), [entree.documents])
  const factures = useFacturation(entree, patienceEpuisee)
  const { facturation } = factures
  const ventes = useMemo(() => ventesDe(documents, facturation, pays), [documents, facturation, pays])

  const lectureReservations = useLectureDeLEcran(entree.lectureReservations, entree.relireReservations)
  const interventions = useMemo(() => interventionsTerminees(bookings, services, artisan), [bookings, services, artisan])

  const titres = useTitresDesChantiers(entree)
  const chantiers = useDepensesDesChantiers(entree)
  const navigateur = useDepensesDuNavigateur(artisan.id)
  const { lignes } = navigateur
  const depensesLues = useMemo(
    () => [...depensesSaisies(lignes ?? [], tauxNormal(pays)), ...depensesDesChantiers(chantiers.items)],
    [lignes, chantiers.items, pays],
  )
  const depensesDe = (periode: PeriodeCompta): DepenseComptable[] | Manque => {
    const desChantiers = chantiers.chantiersDe(periode)
    if (estManque(desChantiers)) return desChantiers
    return lignes === null ? 'non lue' : deLaPeriode(depensesLues, periode)
  }
  const repondu = factures.repondu && !titres.enLecture && !chantiers.enLecture && lectureReservations !== 'en cours'

  return {
    ...titres, pret: patienceEpuisee || repondu, pays, aujourdhui, tauxDesPrestations: tauxTvaCatalogue(artisan), navigateur, depensesLues, depensesDe, chantiersDe: chantiers.chantiersDe,
    ventes: donneeOuManque(droits.ouvre('factures'), factures.lues, ventes),
    interventions: donneeOuManque(!estSousCompteSociete(artisan), lectureReservations === 'faite', interventions),
    relire: () => {
      entree.relireDocuments()
      entree.relireReservations()
      titres.relireLesChantiers()
      void chantiers.relire()
    },
  }
}

/** Résultat d'une année, hors taxe, et l'impôt estimé dessus : une perte reste une perte, sans impôt. */
export interface ResultatAnnuel {
  recettes: number
  depenses: number
  resultat: number
  impot: number
}

export function resultatAnnuel({ ventes, depensesDe, pays }: Contabilidade, annee: number): ResultatAnnuel | Manque {
  const depenses = depensesDe({ annee })
  if (estManque(ventes)) return ventes
  if (estManque(depenses)) return depenses
  const recettes = totalDesVentes(deLaPeriode(ventes, { annee })).ht
  const sorties = depensesHT(depenses)
  const resultat = auCentime(recettes - sorties)
  return { recettes, depenses: sorties, resultat, impot: auCentime(impotDeLaSociete(resultat, annee, pays)) }
}
