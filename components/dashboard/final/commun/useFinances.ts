'use client'

import { useMemo } from 'react'
import { estLue, type DepensePainel, type ObraPainel } from '@/hooks/dashboard/usePainelBtp'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { totauxParMois, type Facturation, type FacturePainel, type Mouvement } from '@/lib/btp/painel'
import { mouvementsDesDepenses } from '@/lib/btp/recettes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { DroitsDuCompte } from './droits'
import { donneeOuManque, estManque, type Manque } from './manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from './useFacturation'

export interface EntreeFinances extends EntreeFacturation {
  droits: DroitsDuCompte
}

/** Chantier, avec le jour de sa création : son numéro affiché en dépend. */
export interface ObraDesFinances extends ObraPainel {
  created_at?: string | null
}

/** Ce que Recettes et Statistiques ont en commun. Une donnée absente dit pourquoi elle manque : jamais un faux zéro. */
export interface Finances {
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
  /** Chantiers rendus à ce compte ; `toutesLesObras` : ce sont tous ceux de la société. */
  obras: ObraDesFinances[]
  toutesLesObras: boolean | Manque
  /** Facturé et dépensé du mois en cours. */
  duMois: { facture: number | Manque; depenses: number | Manque }
}

/** Factures, dépenses et chantiers de la société. Rien ne s'écrit : l'import des anciennes données reste aux écrans qui les gèrent. */
export function useFinances(entree: EntreeFinances): Finances {
  const { artisan, droits: { ouvre, modifie } } = entree
  const documents = entree.documents as FacturePainel[]
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const patienceEpuisee = usePatienceEpuisee()

  const lecture = useFacturation(entree, patienceEpuisee)
  const facturation = donneeOuManque(ouvre('factures'), lecture.lues, lecture.facturation)

  const idSociete = artisan.user_id || artisan.id
  const societe = { artisanId: idSociete, userId: idSociete, orgRole: 'pro_societe', autoImport: false }
  const lectureObras = useBTPData<ObraDesFinances>({ ...societe, table: 'chantiers' })
  const lectureDepenses = useBTPData<DepensePainel>({ ...societe, table: 'depenses' })
  const { items } = lectureDepenses
  const mouvements = useMemo(() => mouvementsDesDepenses(items), [items])
  const depenses = donneeOuManque(modifie('compta_btp'), estLue(lectureDepenses), mouvements)

  const totalDuMois = (montants: readonly Mouvement[]): number => totauxParMois(montants, [aujourdhui])[0]
  return {
    pret: patienceEpuisee || (lecture.repondu && !lectureObras.loading && !lectureDepenses.loading),
    aujourdhui, documents, facturation, devis: donneeOuManque(ouvre('devis'), lecture.lues, documents), depenses,
    obras: lectureObras.items, toutesLesObras: donneeOuManque(modifie('chantiers'), estLue(lectureObras), true),
    duMois: {
      facture: estManque(facturation) ? facturation : totalDuMois(facturation.factures),
      depenses: estManque(depenses) ? depenses : totalDuMois(depenses),
    },
  }
}
