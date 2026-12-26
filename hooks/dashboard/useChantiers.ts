'use client'

/**
 * Chantiers d'une société BTP : liste et état de sa lecture, filtre et recherche, avancement et retard, statut, prolongation,
 * suppression, rentabilité, dépenses, documents rattachés et employés. Partagé par l'écran actuel
 * (components/dashboard/ChantiersBTPV2.tsx) et par celui du design final, qui ne gardent que leur rendu. La fiche (création et
 * modification) est dans useFicheChantier, la ligne d'ajout d'une dépense dans useSaisieDepenseObra.
 */

import { useMemo, useState } from 'react'
import { avancementSelonStatut, obraEnRetard } from '@/lib/btp/calendrier-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { compterChantiers, filtrerChantiers, type FiltreChantiers, type NombresDeChantiers } from '@/lib/btp/liste-chantiers'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import { dateFinProlongee, type DepenseObra } from '@/lib/btp/rentabilite-obra'
import { aujourdhuiLocal, type ChantierLu } from '@/lib/btp/saisie-chantier'
import type { DepenseSaisie } from '@/lib/btp/saisie-depense-obra'
import { useBTPData, useBTPSettings, type BTPSettings } from '@/lib/hooks/use-btp-data'
import type { Artisan } from '@/lib/types'
import { useDocumentsEtEmployes, type DocumentsEtEmployes } from './useDocumentsEtEmployes'
import { useRentabiliteObras, type RentabiliteDesObras } from './useRentabiliteObras'

export interface EntreeChantiers {
  artisan: Artisan
  orgRole?: string
  isPt: boolean
  /** Pays de la fiche de la société ; sans lui, celui de la langue de l'écran. */
  pays?: PaysObra
}

export interface DepensesDesChantiers {
  /** Dépenses de toutes les obras, contas de l'équipe comprises : depensesDeLObra en donne celles d'un chantier. */
  toutes: readonly DepenseObra[]
  /** Dernière lecture ou écriture en échec : les montants ne sont pas sûrs. */
  erreur: string | null
  /** Dernière lecture réussie : faux avant la première réponse, inchangé par une écriture refusée. */
  lues: boolean
  /** Le serveur a coupé la liste : des dépenses manquent, un total serait faux. */
  coupees: boolean
  /** Rend vrai une fois enregistrée, faux en cas d'échec (raison déjà affichée). */
  ajouter: (chantierId: string, depense: DepenseSaisie) => Promise<boolean>
  supprimer: (id: string) => Promise<boolean>
}

export interface Chantiers {
  /** Tous les chantiers rendus à ce compte, dans l'ordre du serveur. */
  chantiers: ChantierLu[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux avant la première réponse, et quand la dernière lecture a échoué sans chantier à montrer : la liste est inconnue, pas vide. */
  lue: boolean
  /** Le serveur a coupé la liste : des chantiers manquent. */
  coupee: boolean
  /** Relit la liste (« Réessayer » après une lecture en échec). Rend vrai si elle a été lue. */
  relire: () => Promise<boolean>
  reglages: BTPSettings
  /** Pays de la société, pour les adresses et les fériés d'une obra dont le code postal ne dit pas le pays. */
  paysSociete: PaysObra
  /** Pays des réglages : taux et règles d'IVA de ses dépenses. */
  paysIva: PaysObra
  filtre: FiltreChantiers
  filtrer: (filtre: FiltreChantiers) => void
  recherche: string
  rechercher: (texte: string) => void
  /** Chantiers du filtre et de la recherche. */
  visibles: ChantierLu[]
  /** Nombres sur toute la liste. */
  nombres: NombresDeChantiers
  /** Avancement en % des jours de travail prévus. Même règle que le Gantt et l'accueil. */
  avancement: (chantier: ChantierLu) => number
  /** En cours, et un jour de travail au moins perdu depuis sa fin. */
  enRetard: (chantier: ChantierLu) => boolean
  // Écritures : vrai une fois enregistré, faux en cas d'échec (raison déjà affichée par useBTPData).
  changerStatut: (id: string, statut: string) => Promise<boolean>
  /** Fin repoussée de `jours` jours de travail de l'obra, depuis sa fin ou depuis aujourd'hui si elle est passée. */
  finProlongee: (chantier: ChantierLu, jours: number) => string
  prolonger: (chantier: ChantierLu, jours: number) => Promise<boolean>
  /** Le serveur refuse un chantier retenu par une facture (effetDeLaSuppression le dit d'avance) ou par une autre fiche. */
  supprimer: (id: string) => Promise<boolean>
  /** Crée un chantier et rend sa ligne, ou null. */
  creer: (saisie: Partial<ChantierLu>) => Promise<ChantierLu | null>
  modifier: (id: string, champs: Partial<ChantierLu>) => Promise<boolean>
  /** Coûts, marge, pointages et calendrier de chaque obra. */
  rentabilite: RentabiliteDesObras
  depenses: DepensesDesChantiers
  documents: DocumentsEtEmployes
}

/** Texte que useBTPData garde quand la lecture échoue ; une écriture refusée en laisse un autre. */
const LECTURE_EN_ECHEC = 'Erreur de chargement'

/** Une liste du compte. Résultat de la lecture gardé à part : une écriture refusée remplace l'erreur de lecture. */
function useListe<T>(options: Parameters<typeof useBTPData>[0]) {
  const liste = useBTPData<T>(options)
  const { loading, error, coupee } = liste
  const [lectureReussie, setLectureReussie] = useState(false)
  if (!lectureReussie && !loading && !error) setLectureReussie(true)
  if (lectureReussie && error === LECTURE_EN_ECHEC) setLectureReussie(false)
  return { ...liste, lectureReussie, coupee: coupee === true }
}

export function useChantiers({ artisan, orgRole, isPt, pays }: EntreeChantiers): Chantiers {
  const compte = { artisanId: artisan?.id || '', userId: artisan?.user_id || '' }
  const paysSociete = paysOuLangue(pays, isPt)
  const {
    items: chantiers, loading: enLecture, lectureReussie, coupee, refresh, add: creer, update: modifier, remove: supprimer,
  } = useListe<ChantierLu>({ table: 'chantiers', ...compte })
  const { settings: reglages } = useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined) // société BTP : pays et forme de sa fiche
  // Achats de matériaux des obras (dépenses de catégorie « materiaux », montants hors IVA). Pas de reprise des anciennes
  // dépenses du navigateur depuis cet écran : l'accueil s'en charge déjà.
  const {
    items: depenses, error: erreurDepenses, lectureReussie: depensesLues, coupee: depensesCoupees, add: ajouterDepense, remove: supprimerDepense,
  } = useListe<DepenseObra>({ table: 'depenses', ...compte, autoImport: false })
  // Pointages de la société (les plus récents) : un jour passé pointé sur une obra compte ses heures réelles.
  const { items: pointages } = useBTPData<Record<string, unknown>>({ table: 'pointages', ...compte, autoImport: false })
  const documents = useDocumentsEtEmployes({ artisan, isPt, reglages })
  // Hors IVA, équipe jour par jour, matériaux saisis (lib/btp/rentabilite-obra.ts).
  const rentabilite = useRentabiliteObras({ employes: documents.employes, reglages, depenses, pointages, paysSociete })
  const { ouvreDeLaFiche } = rentabilite

  const [filtre, filtrer] = useState<FiltreChantiers>('Tous')
  const [recherche, rechercher] = useState('')
  const visibles = useMemo(() => filtrerChantiers(chantiers, filtre, recherche), [chantiers, filtre, recherche])

  const finProlongee = (c: ChantierLu, jours: number) => dateFinProlongee(c.dateFin, jours, aujourdhuiLocal(), ouvreDeLaFiche(c))

  return {
    chantiers, enLecture, lue: lectureReussie || chantiers.length > 0, coupee,
    relire: async () => (await refresh()) !== null,
    reglages, paysSociete,
    paysIva: reglages.country === 'PT' || reglages.country === 'FR' ? reglages.country : paysSociete,
    filtre, filtrer, recherche, rechercher, visibles,
    nombres: compterChantiers(chantiers),
    avancement: c => avancementSelonStatut(c.statut, c.dateDebut, c.dateFin, aujourdhuiLocal(), ouvreDeLaFiche(c)),
    enRetard: c => c.statut === 'En cours' && obraEnRetard(c.dateFin, aujourdhuiLocal(), ouvreDeLaFiche(c)),
    changerStatut: (id, statut) => modifier(id, { statut }),
    finProlongee,
    prolonger: (c, jours) => modifier(c.id, { dateFin: finProlongee(c, jours) }),
    supprimer, creer, modifier, rentabilite,
    depenses: {
      toutes: depenses,
      erreur: erreurDepenses,
      lues: depensesLues,
      coupees: depensesCoupees,
      ajouter: async (chantierId, depense) => (await ajouterDepense({ ...depense, chantierId })) !== null,
      supprimer: supprimerDepense,
    },
    documents,
  }
}
