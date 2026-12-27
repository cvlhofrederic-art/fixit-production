'use client'

import { useMemo } from 'react'
import { estLue, type DepensePainel } from '@/hooks/dashboard/usePainelBtp'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { totauxParMois, type Facturation, type FacturePainel, type Mouvement } from '@/lib/btp/painel'
import { mouvementsDesDepenses } from '@/lib/btp/recettes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { DroitsDuCompte } from './droits'
import { donneeOuManque, estManque, type Manque } from './manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from './useFacturation'
import { useObras, type ObrasLues } from './useObras'

export interface EntreeFinances extends EntreeFacturation {
  droits: DroitsDuCompte
}

/** Ce que Recettes et Statistiques ont en commun. Une donnée absente dit pourquoi elle manque : jamais un faux zéro. */
export interface Finances extends ObrasLues {
  /** Le serveur a répondu à tout, ou il tarde trop : l'écran peut s'afficher. */
  pret: boolean
  /** Ce jour, à minuit. */
  aujourdhui: Date
  /** Devis et factures de la page, brouillons compris. */
  documents: readonly FacturePainel[]
  facturation: Facturation | Manque
  /** Les mêmes documents, si ce compte a droit aux devis. */
  devis: readonly FacturePainel[] | Manque
  depenses: Mouvement[] | Manque
  /** Facturé et dépensé du mois en cours. */
  duMois: { facture: number | Manque; depenses: number | Manque }
}

const totalDuMois = (montants: readonly Mouvement[], mois: Date): number => totauxParMois(montants, [mois])[0]

/** Dépenses du mois. Une liste coupée garde les plus récentes : ce mois y est entier dès qu'elle remonte avant lui. */
function depensesDuMois(depenses: Mouvement[] | Manque, lues: readonly Mouvement[], aujourdhui: Date): number | Manque {
  const premierJour = cleDate(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 1))
  const moisEntier = depenses === 'incomplète' && lues.some(({ jour }) => jour !== null && jour < premierJour)
  return estManque(depenses) && !moisEntier ? depenses : totalDuMois(lues, aujourdhui)
}

/** Factures, dépenses et chantiers de la société. Rien ne s'écrit : l'import des anciennes données reste aux écrans qui les gèrent. */
export function useFinances(entree: EntreeFinances): Finances {
  const { artisan, droits: { ouvre, modifie } } = entree
  const { enLecture: obrasEnLecture, ...obrasLues } = useObras(entree)
  // La copie du navigateur peut porter une ligne vide.
  const documents = useMemo(() => (entree.documents as Array<FacturePainel | null>).filter((document) => document !== null), [entree.documents])
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const patienceEpuisee = usePatienceEpuisee()

  const lecture = useFacturation(entree, patienceEpuisee)
  const facturation = donneeOuManque(ouvre('factures'), lecture.lues, lecture.facturation)

  const idSociete = artisan.user_id || artisan.id
  const lectureDepenses = useBTPData<DepensePainel>({ table: 'depenses', artisanId: idSociete, userId: idSociete, orgRole: 'pro_societe', autoImport: false })
  const { items } = lectureDepenses
  const mouvements = useMemo(() => mouvementsDesDepenses(items), [items])
  const depenses = donneeOuManque(modifie('compta_btp'), estLue(lectureDepenses), mouvements, lectureDepenses.coupee)

  return {
    pret: patienceEpuisee || (lecture.repondu && !obrasEnLecture && !lectureDepenses.loading),
    aujourdhui, documents, facturation, devis: donneeOuManque(ouvre('devis'), lecture.lues, documents), depenses,
    ...obrasLues,
    duMois: {
      facture: estManque(facturation) ? facturation : totalDuMois(facturation.factures, aujourdhui),
      depenses: depensesDuMois(depenses, mouvements, aujourdhui),
    },
  }
}
