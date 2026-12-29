'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSegurosAccueil } from '@/components/dashboard/btp/seguros/useSegurosAccueil'
import {
  alertesChantiers, chantierEnRetard, demandesSansDevis, documentsAExpirer, jourLocal, messagesNonLus,
  type AlertesChantiers, type ConversationGardee, type DocumentAExpirer, type DocumentsAccueil, type MessagesNonLus,
} from '@/lib/btp/accueil'
import { avancementSelonStatut, calendrierDeLaFiche } from '@/lib/btp/calendrier-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import type { ContexteSeguros } from '@/lib/btp/seguros-regles'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { Artisan, Booking } from '@/lib/types'

/** Montant d'une fiche : un nombre, le texte d'un formulaire (« 45000 »), ou rien. */
type MontantDeFiche = number | string | null

/** Obra, telle que useBTPData la rend (champs lus par le tableau de bord). */
export interface ObraPainel {
  id: string
  titre: string
  client: string
  statut: string
  /** Texte de formulaire (« 45000 »), '' sans valeur. */
  budget: number | string
  montant_facture?: MontantDeFiche
  acompte_recu?: MontantDeFiche
  marge_prevue_pct?: MontantDeFiche
  dateDebut: string
  dateFin: string
  adresse?: string
  ville?: string
  codePostal?: string
  joursTravail?: unknown
  /** Ancienne fiche : nombre d'ouvriers. */
  equipe: string
  membres_ids?: string[]
  equipe_par_jour?: unknown
}

export interface MembrePainel {
  id: string
  prenom: string
  nom: string
  type_compte: string
  actif: boolean
}

export interface DepensePainel {
  id: string
  amount: number
  date: string
  label: string
  category: string
  chantierId?: string
}

export interface SituationPainel {
  id: string
  statut: string
}

/** Ce que le tableau de bord signale ; chaque écran en tire ses propres textes. */
export interface AlertesPainel extends AlertesChantiers {
  /** Relevé dans les conversations gardées par ce navigateur (le design final prend le compte lu par la page). */
  messages: MessagesNonLus | null
  demandesSansDevis: Booking[]
  conformite: DocumentAExpirer[]
}

const AUCUNE_ALERTE: AlertesPainel = {
  messages: null, enRetard: [], terminesSansFacture: [], devisBrouillon: [], demandesSansDevis: [], conformite: [],
}

export interface EntreePainelBtp {
  artisan: Artisan
  orgRole: string
  /** Demandes de rendez-vous en attente. */
  demandes: Booking[]
  /** Devis et factures chargés par la page (navigateur et base), brouillons compris. */
  documents: DocumentsAccueil | undefined
  /** Pays des fériés quand le code postal d'une obra ne le dit pas. */
  pays: PaysObra
}

/** Listes que le tableau de bord demande au serveur. */
export type ListePainel = 'chantiers' | 'membres' | 'depenses' | 'situations'

export interface PainelBtp {
  obras: ObraPainel[]
  depenses: DepensePainel[]
  situations: SituationPainel[]
  /** Le serveur n'a pas encore répondu pour une des listes. */
  enLecture: boolean
  /** Listes rendues par le serveur, à l'instant ou à une visite précédente. Une liste non lue n'est pas une liste vide. */
  lues: Readonly<Record<ListePainel, boolean>>
  /** Listes dont le serveur n'a rendu que les lignes les plus récentes : un total ou un nombre tiré d'elles serait faux. */
  coupees: Readonly<Record<ListePainel, boolean>>
  contexteSeguros: ContexteSeguros | null
  alertes: AlertesPainel
  obrasEnCours: ObraPainel[]
  obrasEnAttente: ObraPainel[]
  membresActifs: MembrePainel[]
  totalDepenses: number
  situationsValidees: number
  nombreDeClients: number
  /** Avancement en jours de travail de l'obra, la règle d'Obras et du Gantt. */
  avancement: (obra: ObraPainel) => number
  enRetard: (obra: ObraPainel) => boolean
}

/** Donnée JSON gardée dans ce navigateur ; null si elle est absente ou illisible. */
function lireDuNavigateur<T>(cle: string): T | null {
  try {
    const brut = localStorage.getItem(cle)
    return brut ? JSON.parse(brut) as T : null
  } catch (erreur) {
    console.warn(`[accueil BTP] ${cle} illisible`, erreur)
    return null
  }
}

/** Un défaut de calcul est journalisé ; les autres alertes restent affichées au lieu de faire tomber tout l'écran. */
function calculer(quoi: string, calcul: () => void): void {
  try {
    calcul()
  } catch (erreur) {
    console.error(`[accueil BTP] ${quoi}`, erreur)
  }
}

/** Liste rendue par useBTPData : lue, ou en échec avec les lignes d'une visite précédente. */
export const estLue = ({ items, loading, error }: { items: readonly unknown[]; loading: boolean; error?: string | null }): boolean =>
  !loading && (!error || items.length > 0)

/**
 * Données et calculs du tableau de bord d'une société BTP, partagés par l'écran actuel (HomeSection) et par celui du
 * design final. Appelé pour tous les rôles par HomeSection : hors société, les listes sont lues comme avant et rien
 * d'autre n'est calculé.
 */
export function usePainelBtp({ artisan, orgRole, demandes, documents, pays }: EntreePainelBtp): PainelBtp {
  const societe = orgRole === 'pro_societe'
  const idFiche = artisan?.id
  const userId = artisan?.user_id || artisan?.id || ''
  // orgRole : un chargement en échec n'est annoncé qu'au BTP pro ; l'accueil de l'artisan reste celui d'avant.
  const lectureObras = useBTPData<ObraPainel>({ table: 'chantiers', artisanId: userId, userId, orgRole })
  const lectureMembres = useBTPData<MembrePainel>({ table: 'membres', artisanId: userId, userId, orgRole })
  const lectureDepenses = useBTPData<DepensePainel>({ table: 'depenses', artisanId: userId, userId, orgRole })
  const lectureSituations = useBTPData<SituationPainel>({ table: 'situations', artisanId: userId, userId, orgRole })
  const { items: obras } = lectureObras
  const { items: membres } = lectureMembres
  const { items: depenses } = lectureDepenses
  const { items: situations } = lectureSituations
  // Assurances (module Seguros) : BTP pro seulement, l'accueil de l'artisan ne lit rien de plus.
  const contexteSeguros = useSegurosAccueil(societe)

  const [alertes, setAlertes] = useState<AlertesPainel>(AUCUNE_ALERTE)
  useEffect(() => {
    if (!societe || !idFiche) return
    const maintenant = new Date()
    const releve: AlertesPainel = { ...AUCUNE_ALERTE }
    calculer('alertes des messages non calculées', () => {
      const conversations = lireDuNavigateur<ConversationGardee[]>(`fixit_messagerie_convs_${idFiche}`)
      if (Array.isArray(conversations)) releve.messages = messagesNonLus(conversations)
    })
    calculer('alertes de la conformité non calculées', () => {
      const coffre = lireDuNavigateur<Record<string, { expiryDate?: string }>>(`fixit_wallet_${idFiche}`)
      if (coffre) releve.conformite = documentsAExpirer(coffre, maintenant)
    })
    calculer('alertes chantiers et documents non calculées', () => {
      // Retard en jours de travail de chaque obra (fériés de son pays), comme Obras.
      Object.assign(releve, alertesChantiers(obras, documents ?? [], maintenant, pays))
      releve.demandesSansDevis = demandesSansDevis(demandes, documents ?? [])
    })
    setAlertes(releve)
  }, [societe, idFiche, obras, demandes, documents, pays])

  const avancement = useCallback(
    (o: ObraPainel) => avancementSelonStatut(o.statut, o.dateDebut, o.dateFin, jourLocal(new Date()), calendrierDeLaFiche(o, pays)),
    [pays],
  )
  const enRetard = useCallback((o: ObraPainel) => chantierEnRetard(o, new Date(), pays), [pays])
  const chiffres = useMemo(() => ({
    obrasEnCours: societe ? obras.filter(o => o.statut === 'En cours') : [],
    obrasEnAttente: societe ? obras.filter(o => o.statut === 'En attente') : [],
    membresActifs: societe ? membres.filter(m => m.actif !== false) : [],
    totalDepenses: societe ? depenses.reduce((somme, d) => somme + (Number(d.amount) || 0), 0) : 0,
    situationsValidees: situations.filter(s => s.statut === 'validée' || s.statut === 'payée').length,
    nombreDeClients: new Set(obras.map(o => o.client)).size,
  }), [societe, obras, membres, depenses, situations])

  return {
    obras, depenses, situations, contexteSeguros, alertes, avancement, enRetard, ...chiffres,
    enLecture: Boolean(lectureObras.loading || lectureMembres.loading || lectureDepenses.loading || lectureSituations.loading),
    lues: {
      chantiers: estLue(lectureObras), membres: estLue(lectureMembres), depenses: estLue(lectureDepenses), situations: estLue(lectureSituations),
    },
    coupees: {
      chantiers: lectureObras.coupee, membres: lectureMembres.coupee, depenses: lectureDepenses.coupee, situations: lectureSituations.coupee,
    },
  }
}
