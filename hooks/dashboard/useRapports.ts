'use client'

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { toast } from 'sonner'
import { carteDocumentsLies, documentsALier, type DocumentALier, type DocumentLie } from '@/components/dashboard/rapports/document-lie'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { cleDate } from '@/lib/agenda/dates'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { fuzzyFind, normalizeForSearch } from '@/lib/fuzzy-match'
import { useLocale } from '@/lib/i18n/context'
import { modeleRapportSociete, prefixeNumeroRapport } from '@/lib/pdf/modeles-societes'
import { generateRapportPDF, type PhotoForPDF } from '@/lib/rapport-pdf'
import {
  cleRapports, completerParLaBase, estEnBase, ligneAvecIdLocal, ligneRapport, modifierRapportsDuStockage, numeroRapportSuivant,
  rapportDeLaBase, type LigneRapportEnBase, type RapportIntervention,
} from '@/lib/rapports-intervention'
import { avecListes } from '@/lib/rapports-listes'
import { supabase } from '@/lib/supabase'
import type { Artisan, Booking, Service } from '@/lib/types'

/** Rapport en cours de saisie. */
export type SaisieRapport = Partial<RapportIntervention>
/** Listes d'un rapport qui se remplissent ligne par ligne. */
export type ListeRapport = 'travaux' | 'materiaux'

export interface ClientConnu {
  name: string
  phone?: string
  email?: string
  address?: string
}

export interface MotifConnu {
  name: string
  id?: string
}

/** Photo de chantier, telle que la rend /api/artisan-photos (champs lus par la fenêtre et par le PDF). */
export interface PhotoRapport extends PhotoForPDF {
  taken_at: string
}

/** Mission reçue d'un syndic ou d'un gestionnaire, gardée dans ce navigateur. */
export interface MissionRapport {
  id: string
  source?: 'gestionnaire' | 'syndic'
  locataire?: string
  titre?: string
  immeuble?: string
  lot?: string
  type?: string
  description?: string
  dateIntervention?: string
  date?: string
  devis?: string
  priorite?: string
}

export interface EntreeRapports {
  artisan: Artisan | null
  /** Demandes et rendez-vous de la page : interventions à importer, clients connus. */
  bookings: Booking[]
  /** Prestations : motifs proposés. */
  services: Service[]
  orgRole?: string
  /**
   * Devis et factures chargés par la page, lus pour une société BTP seulement. Pour un salarié invité, ce sont ceux de la
   * société : son propre navigateur ne contient que ses brouillons.
   */
  documents?: readonly DocumentALier[]
  /** Appelé quand ce navigateur refuse de garder la liste (stockage plein). Sans lui, rien ne le dit, comme dans l'écran actuel. */
  surStockagePlein?: () => void
  /** Annonce les échecs dans la langue de l'écran. L'écran actuel, qui ne le demande pas, les garde en français. */
  echecsTraduits?: boolean
  /** Relit les rapports de ce navigateur avant de les réécrire : l'assistant a pu en ranger un depuis l'ouverture. */
  relireAvantEcriture?: boolean
}

export interface RapportEnregistre {
  /** Le rapport tel qu'il est gardé, sous l'identifiant de la base dès qu'elle l'a donné. */
  rapport: RapportIntervention
  /**
   * Gardé sur l'appareil et, pour une société BTP, dans sa copie en ligne s'il en a une. Un échec en ligne est déjà annoncé
   * par un message ; un stockage plein ne l'est que par `surStockagePlein`.
   */
  reussi: boolean
}

/** « incomplète » : la liste est rendue, mais le serveur l'a coupée à son nombre maximal de lignes. */
export type LectureRapports = EtatLecture | 'incomplète'

export interface RapportsDuCompte {
  /** Tous les rapports, dans leur ordre d'affichage : un rapport neuf se place en tête. */
  rapports: RapportIntervention[]
  /**
   * Lecture des rapports en ligne : ceux de l'appareil s'affichent sans l'attendre, et restent si elle échoue. Suivie pour
   * une société BTP seulement ; pour les autres comptes, elle reste « en cours ».
   */
  lecture: LectureRapports
  /** Devis et factures par identifiant, pour nommer le document lié à un rapport (libelleDocumentLie). */
  documentsParId: Map<string, DocumentLie>
  /** Société au gabarit Vitfix : son PDF et son courriel disent « relatório técnico ». */
  relatorioTecnico: boolean

  /** Fenêtre d'un rapport, neuf ou déjà enregistré. */
  formulaireOuvert: boolean
  /** Identifiant du rapport ouvert ; null pour un rapport neuf. */
  idModifie: string | null
  /** Saisie en cours. */
  formulaire: SaisieRapport
  /** Client, date et motif remplis : le rapport peut être enregistré. */
  formulaireComplet: boolean
  /** Ouvre la fenêtre sur un rapport neuf : numéro suivant, date du jour, coordonnées de la société. */
  ouvrirNouveau: () => void
  /** Ouvre la fenêtre sur un rapport de la liste. */
  ouvrirRapport: (rapport: RapportIntervention) => void
  /** Ferme la fenêtre ; la saisie non enregistrée est perdue à la prochaine ouverture. */
  fermerFormulaire: () => void
  /** Change des champs de la saisie. */
  saisir: (champs: SaisieRapport) => void
  /** Ajoute une ligne vide aux travaux ou aux matériaux. */
  ajouterLigne: (liste: ListeRapport) => void
  /** Écrit une ligne des travaux ou des matériaux. */
  modifierLigne: (liste: ListeRapport, rang: number, texte: string) => void
  /** Retire une ligne des travaux ou des matériaux. */
  retirerLigne: (liste: ListeRapport, rang: number) => void

  /** Clients des demandes et ceux ajoutés à la main dans ce navigateur, sans doublon de nom. */
  clientsConnus: ClientConnu[]
  /** Clients proposés sous le nom qui s'écrit. */
  suggestionsClient: ClientConnu[]
  /** Écrit le nom du client et propose ceux qui y ressemblent. */
  saisirClient: (nom: string) => void
  /** Importe un client connu : son nom, et les coordonnées qu'il a. */
  choisirClient: (client: ClientConnu) => void
  /** Retire les clients proposés. */
  fermerSuggestionsClient: () => void
  /** Motifs proposés : les prestations qui ont un nom. */
  motifsConnus: MotifConnu[]
  /** Prestations proposées sous le motif qui s'écrit. */
  suggestionsMotif: MotifConnu[]
  /** Écrit le motif et propose les prestations qui y ressemblent. */
  saisirMotif: (motif: string) => void
  /** Prend le nom d'une prestation pour motif. */
  choisirMotif: (motif: MotifConnu) => void
  /** Retire les prestations proposées. */
  fermerSuggestionsMotif: () => void

  /** Devis et factures à rattacher (`saisir({ refDevisFact })`), le dernier d'abord ; vide fenêtre fermée. */
  documentsProposes: DocumentALier[]
  /** Interventions à importer : les vingt premières confirmées ou terminées. */
  interventions: Booking[]
  /** Remplit la saisie depuis une intervention ('' : efface le client) ; vrai si elle a été importée. */
  importerIntervention: (id: string) => Promise<boolean>
  /** Coordonnées du client d'une intervention en cours de lecture. */
  importEnCours: boolean
  /** Missions de syndic ou de gestionnaire à importer. */
  missions: MissionRapport[]
  /** Remplit la saisie depuis une mission ('' : efface le client et le motif) ; vrai si elle a été importée. */
  importerMission: (id: string) => boolean

  /** Photos de chantier du compte, lues à l'ouverture de la fenêtre. */
  photos: PhotoRapport[]
  photosEnLecture: boolean
  /** Le serveur a rendu les photos : une liste vide dit alors qu'il n'y en a pas. */
  photosLues: boolean
  /** Relit les photos et les rend. */
  chargerPhotos: () => Promise<PhotoRapport[]>
  /** Identifiants des photos liées au rapport de la fenêtre. */
  photosLiees: string[]
  /** Lie une photo au rapport de la fenêtre, ou la retire. */
  basculerPhoto: (id: string) => void

  /**
   * Enregistre la saisie, en tête de liste si le rapport est neuf. La fenêtre reste à fermer (fermerFormulaire) : laissée
   * ouverte, elle porte sur le rapport enregistré. `corrections` : champs remis en forme au dernier moment, sans toucher à
   * ce que la fenêtre affiche.
   */
  enregistrer: (corrections?: SaisieRapport) => Promise<RapportEnregistre>
  /** Supprime un rapport, sans demander confirmation ; faux si la base l'a gardé (message affiché) ou si le stockage est plein. */
  supprimer: (id: string) => Promise<boolean>
  /** Marque un rapport envoyé, à l'instant ; même résultat que `reussi` d'un enregistrement. */
  marquerEnvoye: (id: string) => Promise<boolean>
  /** Télécharge le PDF d'un rapport, photos liées comprises ; faux s'il n'a pas pu être fait. */
  telechargerPdf: (rapport: RapportIntervention) => Promise<boolean>
  /** Identifiant du rapport dont le PDF se prépare ; null : aucun. */
  pdfEnCours: string | null
}

/** Fiche de la société rendue par /api/artisan-company (champs repris dans un rapport neuf). */
interface FicheSociete {
  name?: string
  address?: string
  phone?: string
  email?: string
  siret?: string
  insuranceName?: string
  insuranceNumber?: string
}

type Ecrire<T> = Dispatch<SetStateAction<T>>

// ── Appels au serveur ──

async function entetesAuth(): Promise<Record<string, string>> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.access_token) return { Authorization: `Bearer ${session.access_token}` }
  } catch { /* session illisible : la route refuse, chaque appel sait s'en passer */ }
  return {}
}

/** Rapports enregistrés en ligne, et si leur liste est coupée ; null si personne n'est connecté ou si le serveur refuse. */
async function lireRapportsEnLigne(): Promise<{ enLigne: RapportIntervention[]; coupee: boolean } | null> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) return null
  const res = await fetch('/api/btp?table=rapports', { headers: { Authorization: `Bearer ${session.access_token}` } })
  if (!res.ok) return null
  const json = await res.json() as { rapports?: LigneRapportEnBase[]; plafondsAtteints?: { rapports?: number } }
  return { enLigne: (json.rapports || []).map(rapportDeLaBase), coupee: json.plafondsAtteints?.rapports !== undefined }
}

/**
 * Artisan : tous ses rapports repartent vers la base à chaque enregistrement, sans en attendre l'issue ; le navigateur
 * reste sa référence.
 */
async function envoyerRapportsArtisan(rapports: RapportIntervention[]): Promise<void> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return
    for (const r of rapports) {
      const ligne = ligneRapport(r)
      if (!r.id || r.id.startsWith('rap_')) {
        // Rapport neuf : sans identifiant, la base donne le sien.
        void supabase.from('rapports_btp').insert(ligne).then(() => {})
      } else {
        void supabase.from('rapports_btp').upsert({ id: r.id, ...ligne }).then(() => {})
      }
    }
  } catch { /* envoi sans suivi : le navigateur garde tout */ }
}

// ── Écritures en ligne d'une société BTP ──
// Rapports du BTP pro enregistrés dans rapports_btp (constats donnees-btp-13, stockage-local-miroir-14 et
// base-de-donnees-7 de l'audit du 11/11/2026).
// L'écriture directe de la base, sans propriétaire, était refusée en silence (owner_id obligatoire sans valeur par
// défaut en production) : la table restait vide. Pour le BTP pro, un NOUVEAU rapport part désormais par /api/btp, qui
// pose le propriétaire ; l'identifiant renvoyé par la base remplace l'identifiant local, et ses modifications et sa
// suppression suivent. Les rapports déjà présents dans le navigateur (identifiant local) n'y sont ni envoyés ni
// modifiés. Le navigateur et son miroir restent la référence : au chargement, la copie en base ne remplace jamais un
// rapport présent sur l'appareil, elle n'ajoute que ceux qui y manquent.
const ECHECS = {
  fr: {
    creation: 'Rapport gardé sur cet appareil : sa copie en ligne n\'a pas pu être enregistrée.',
    miseAJour: 'Modification gardée sur cet appareil : la copie en ligne du rapport n\'a pas pu être mise à jour.',
    suppression: 'Le rapport n\'a pas été supprimé. Réessayez dans un instant.',
  },
  pt: {
    creation: 'Relatório guardado neste dispositivo: não foi possível guardar a cópia online.',
    miseAJour: 'Alteração guardada neste dispositivo: não foi possível atualizar a cópia online do relatório.',
    suppression: 'O relatório não foi eliminado. Tente novamente dentro de momentos.',
  },
} as const

type AnnoncerEchec = (echec: keyof typeof ECHECS.fr) => void

/** Un seul message affiché à la fois pour ces écritures. */
const annoncerEn = (langue: keyof typeof ECHECS): AnnoncerEchec => (echec) => { toast.error(ECHECS[langue][echec], { id: 'btp-ecriture-rapports' }) }

/**
 * Issue de la création en ligne d'un rapport : son identifiant en base, ou null. `peutEtreEnBase` : la réponse s'est
 * perdue (coupure réseau, réponse illisible), la base a pu l'enregistrer sans qu'on connaisse son identifiant.
 * `confirmee` : le serveur l'a acceptée.
 */
interface IssueCreation { idBase: string | null; peutEtreEnBase: boolean; confirmee: boolean }

/**
 * Créations du BTP pro de cette session, par clé du stockage et identifiant local (relecture adverse du 15/11/2026).
 * Un rapport supprimé ou modifié avant la réponse de sa création garde son identifiant local : la suppression ne visait
 * que l'appareil, sa ligne restait en base et revenait au chargement suivant ; la modification ne partait pas. Ils
 * attendent désormais l'issue de la création. Gardé au niveau du module : la page a pu être quittée entre-temps.
 */
const creationsDeLaSession = new Map<string, Promise<IssueCreation>>()

/** POST /api/btp sur rapports_btp (le serveur pose le propriétaire) ; null si la requête n'a pas pu partir. */
async function ecrireEnLigne(corps: Record<string, unknown>): Promise<Response | null> {
  try {
    return await fetch('/api/btp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await entetesAuth()) },
      body: JSON.stringify({ table: 'rapports_btp', ...corps }),
    })
  } catch (err) {
    console.error('[btp] rapport : écriture en ligne impossible :', err)
    return null
  }
}

/**
 * Ligne en base d'un rapport créé sur cet appareil, retrouvée par l'identifiant local gardé dans son contenu : son
 * identifiant, null si elle n'existe pas, undefined si la base n'a pas pu être lue.
 */
async function retrouverEnBase(idLocal: string): Promise<string | null | undefined> {
  try {
    const res = await fetch('/api/btp?table=rapports', { headers: await entetesAuth() })
    if (!res.ok) {
      console.error(`[btp] rapports : lecture en ligne refusée (${res.status})`)
      return undefined
    }
    const lignes = ((await res.json()) as { rapports?: Array<{ id?: unknown; contenu?: unknown }> }).rapports ?? []
    const ligne = lignes.find(l => typeof l.contenu === 'object' && l.contenu !== null && (l.contenu as { idLocal?: unknown }).idLocal === idLocal)
    return typeof ligne?.id === 'string' ? ligne.id : null
  } catch (err) {
    console.error('[btp] rapports : lecture en ligne impossible :', err)
    return undefined
  }
}

/** Écritures en ligne des rapports rangés sous `cle` : chacune annonce son échec et tient à jour la liste et le navigateur. */
function ecrituresEnLigne(
  cle: string, setRapports: Ecrire<RapportIntervention[]>, setIdModifie: Ecrire<string | null>, annoncerEchec: AnnoncerEchec,
) {
  const cleCreation = (idLocal: string) => `${cle}/${idLocal}`

  const retirerDeLAppareil = (ids: ReadonlyArray<string | undefined>) => {
    const retirer = (liste: RapportIntervention[]) => liste.filter(r => !ids.includes(r.id))
    setRapports(retirer)
    modifierRapportsDuStockage(cle, retirer)
  }

  /** Son identifiant en base remplace l'identifiant local, dans la liste, le navigateur et la fenêtre. */
  const envoyerNouveau = async (r: RapportIntervention): Promise<IssueCreation> => {
    // L'identifiant local, gardé en base, évite un doublon si la réponse du serveur se perd (completerParLaBase).
    const res = await ecrireEnLigne({ action: 'insert', data: ligneAvecIdLocal(r) })
    if (!res?.ok) {
      if (res) console.error(`[btp] rapport refusé (${res.status})`)
      annoncerEchec('creation')
      // Sans réponse du serveur, la base a pu l'enregistrer ; un refus ne crée rien.
      return { idBase: null, peutEtreEnBase: res === null, confirmee: false }
    }
    let idBase: unknown = null
    try {
      idBase = ((await res.json()) as { row?: { id?: unknown } }).row?.id
    } catch (err) {
      console.warn('[btp] rapport enregistré, réponse illisible : identifiant repris au prochain chargement', err)
    }
    if (typeof idBase !== 'string' || !estEnBase(idBase)) return { idBase: null, peutEtreEnBase: true, confirmee: true }
    const idEnregistre = idBase
    const remplacer = (liste: RapportIntervention[]) => liste.map(x => (x.id === r.id ? { ...x, id: idEnregistre } : x))
    setRapports(remplacer)
    modifierRapportsDuStockage(cle, remplacer)
    setIdModifie(courant => (courant === r.id ? idEnregistre : courant))
    return { idBase: idEnregistre, peutEtreEnBase: false, confirmee: true }
  }

  const creer = (r: RapportIntervention): Promise<IssueCreation> => {
    const creation = envoyerNouveau(r)
    creationsDeLaSession.set(cleCreation(r.id), creation)
    return creation
  }

  /**
   * Met à jour un rapport déjà en base, ou créé pendant cette session (sa création est attendue) ; rend l'identifiant qu'il
   * porte désormais. Un rapport d'avant l'enregistrement en ligne, ou dont la création a échoué, ne vit que sur l'appareil :
   * rien à envoyer, donc rien d'échoué.
   */
  const mettreAJour = async (r: RapportIntervention): Promise<{ id: string; reussi: boolean }> => {
    let id = r.id
    let ligne = ligneRapport(r)
    if (!estEnBase(id)) {
      const creation = await creationsDeLaSession.get(cleCreation(id))
      if (!creation?.idBase) return { id, reussi: true }
      id = creation.idBase
      // Encore sous son identifiant local sur l'appareil : la ligne en base garde le lien avec lui.
      ligne = ligneAvecIdLocal(r)
    }
    const res = await ecrireEnLigne({ action: 'update', id, data: ligne })
    if (res?.ok) return { id, reussi: true }
    if (res) console.error(`[btp] rapport refusé (${res.status})`)
    annoncerEchec('miseAJour')
    return { id, reussi: false }
  }

  // Un rapport en base n'est retiré de l'appareil qu'une fois supprimé en base (sinon il y resterait et reviendrait au
  // chargement suivant) ; un refus est annoncé et le rapport reste affiché. `idLocal` : identifiant local d'un rapport
  // créé pendant cette session, qui peut encore figurer sous cet identifiant sur l'appareil.
  const supprimerDeLaBase = async (id: string, idLocal?: string): Promise<boolean> => {
    const res = await ecrireEnLigne({ action: 'delete', id })
    if (!res?.ok) {
      if (res) console.error(`[btp] suppression du rapport refusée (${res.status})`)
      annoncerEchec('suppression')
      return false
    }
    if (idLocal) creationsDeLaSession.delete(cleCreation(idLocal))
    retirerDeLAppareil([id, idLocal])
    return true
  }

  /**
   * Rapport créé pendant cette session, encore sous son identifiant local. L'issue de sa création est attendue ; s'il est
   * en base (identifiant renvoyé, ou retrouvé par son identifiant local après une réponse perdue), il y est supprimé
   * avant d'être retiré de l'appareil.
   */
  const supprimerCree = async (idLocal: string, creation: Promise<IssueCreation>): Promise<boolean> => {
    const issue = await creation
    let idBase = issue.idBase
    if (!idBase && issue.peutEtreEnBase) {
      const retrouve = await retrouverEnBase(idLocal)
      if (retrouve === undefined) {
        annoncerEchec('suppression')
        return false
      }
      idBase = retrouve
    }
    if (idBase) return supprimerDeLaBase(idBase, idLocal)
    creationsDeLaSession.delete(cleCreation(idLocal))
    retirerDeLAppareil([idLocal])
    return true
  }

  /** null : rapport qui ne vit que sur l'appareil, rien à supprimer en ligne. */
  const supprimer = (id: string): Promise<boolean> | null => {
    if (estEnBase(id)) return supprimerDeLaBase(id)
    const creation = creationsDeLaSession.get(cleCreation(id))
    return creation ? supprimerCree(id, creation) : null
  }

  return { creer, mettreAJour, supprimer }
}

// ── Lectures à l'ouverture de l'écran ──

/** Artisan : la base passe devant et remplace, ce que l'appareil est seul à avoir suit ; le navigateur garde la fusion. */
function fusionnerArtisan(cle: string, locaux: RapportIntervention[], enLigne: RapportIntervention[]): RapportIntervention[] {
  const idsEnLigne = new Set(enLigne.map(r => r.id))
  const fusion = [...enLigne, ...locaux.filter(r => !idsEnLigne.has(r.id))]
  try { localStorage.setItem(cle, JSON.stringify(fusion)) } catch { /* stockage plein : la liste reste affichée */ }
  return fusion
}

/** Société BTP : l'appareil n'est jamais remplacé, la base n'ajoute que ce qui manque. */
function completerSociete(cle: string, enLigne: RapportIntervention[], setRapports: Ecrire<RapportIntervention[]>): void {
  setRapports(prev => completerParLaBase(prev, enLigne) ?? prev)
  modifierRapportsDuStockage(cle, liste => completerParLaBase(liste, enLigne) ?? liste)
}

/** Rapports du compte : ceux de l'appareil tout de suite, puis ceux de la base. */
function useListeRapports(idCompte: string | undefined, estSociete: boolean) {
  const [rapports, setRapports] = useState<RapportIntervention[]>([])
  const [lecture, setLecture] = useState<LectureRapports>('en cours')

  useEffect(() => {
    if (!idCompte) return
    const cle = cleRapports(idCompte)
    try {
      const gardes: unknown = JSON.parse(localStorage.getItem(cle) || '[]')
      if (Array.isArray(gardes)) setRapports(gardes.map(avecListes))
    } catch { /* stockage illisible : la base prend le relais */ }

    const lire = async (): Promise<LectureRapports> => {
      const lus = await lireRapportsEnLigne()
      if (!lus) return 'en échec'
      const { enLigne, coupee } = lus
      if (enLigne.length > 0 && estSociete) completerSociete(cle, enLigne, setRapports)
      else if (enLigne.length > 0) setRapports(prev => fusionnerArtisan(cle, prev, enLigne))
      return coupee ? 'incomplète' : 'faite'
    }
    // Lecture coupée ou illisible : les rapports de l'appareil sont déjà affichés. `lecture` n'est suivie que pour la
    // société : côté artisan, un affichage de plus changerait ce que React range dans le navigateur, écran quitté.
    void lire().catch((): LectureRapports => 'en échec').then(etat => { if (estSociete) setLecture(etat) })
  }, [idCompte, estSociete])

  return { rapports, setRapports, lecture }
}

/** Missions gardées dans ce navigateur sous `cle` ; aucune si elles sont illisibles. */
function lireMissions(cle: string, source: MissionRapport['source']): MissionRapport[] {
  try {
    const gardees = JSON.parse(localStorage.getItem(cle) || '[]') as MissionRapport[]
    return gardees.map(m => ({ ...m, source }))
  } catch {
    return []
  }
}

function useMissions(artisan: Artisan | null): MissionRapport[] {
  const idCompte = artisan?.id
  const [missions, setMissions] = useState<MissionRapport[]>([])
  useEffect(() => {
    if (!idCompte) return
    setMissions([
      ...lireMissions(`fixit_missions_gest_${idCompte}`, 'gestionnaire'),
      // Ordres de mission du syndic, rangés par identifiant : le nom de l'entreprise peut changer.
      ...lireMissions(`canal_artisan_${idCompte}`, 'syndic'),
    ])
  }, [idCompte, artisan?.company_name, artisan?.nom])
  return missions
}

/** Devis et factures de la page (société BTP) ou du navigateur (artisan) : ceux qu'un rapport nomme, ceux qu'on y rattache. */
function useDocuments(documents: EntreeRapports['documents'], idCompte: string | undefined, fenetreOuverte: boolean) {
  // Rangés une fois pour toute la liste, au lieu de relire les documents deux fois par ligne.
  const documentsParId = useMemo(() => carteDocumentsLies(documents, idCompte), [documents, idCompte])
  // Relus à chaque affichage de la fenêtre : un document enregistré entre-temps s'y ajoute.
  return { documentsParId, documentsProposes: fenetreOuverte ? documentsALier(documents, idCompte) : [] }
}

/** `idFiche` : fiche des documents, celle de la société pour un compte invité (idFicheDocuments). Vide si elle n'est pas lue. */
function useFicheSociete(idFiche: string | undefined): FicheSociete {
  const [fiche, setFiche] = useState<FicheSociete>({})
  useEffect(() => {
    if (!idFiche) return
    const lire = async () => {
      try {
        const headers = await entetesAuth()
        const res = await fetch(`/api/artisan-company?artisan_id=${idFiche}`, { headers })
        const json = await res.json() as { company?: FicheSociete }
        if (json.company) setFiche(json.company)
      } catch { /* fiche illisible : un rapport neuf prend les coordonnées du compte */ }
    }
    void lire()
  }, [idFiche])
  return fiche
}

// ── Aides à la saisie ──

/** Clients ajoutés à la main dans ce navigateur, confiés un à un à `ajouter`. */
function lireClientsAjoutes(idCompte: string | undefined, ajouter: (client: ClientConnu) => void): void {
  if (globalThis.window === undefined || !idCompte) return
  try {
    const ajoutes = JSON.parse(localStorage.getItem(`fixit_manual_clients_${idCompte}`) || '[]') as Array<Partial<ClientConnu> & { mainAddress?: string }>
    for (const c of ajoutes) {
      ajouter({ name: c.name || '', phone: c.phone || '', email: c.email || '', address: c.mainAddress || c.address || '' })
    }
  } catch { /* liste illisible : les clients des demandes suffisent */ }
}

/** Clients des demandes, puis ceux ajoutés à la main ; le premier de chaque nom est gardé. */
function listerClients(bookings: Booking[], idCompte: string | undefined): ClientConnu[] {
  const clients = new Map<string, ClientConnu>()
  const ajouter = (client: ClientConnu) => {
    if (client.name && !clients.has(normalizeForSearch(client.name))) clients.set(normalizeForSearch(client.name), client)
  }
  for (const b of bookings) {
    ajouter({
      name: b.client_name || b.name || '',
      phone: b.client_phone || b.phone || '',
      email: b.client_email || b.email || '',
      address: b.address || b.client_address || '',
    })
  }
  lireClientsAjoutes(idCompte, ajouter)
  return Array.from(clients.values())
}

const interventionsAImporter = (bookings: Booking[]): Booking[] =>
  bookings.filter(b => b.status === 'confirmed' || b.status === 'completed').slice(0, 20)

const AUCUNE_SUGGESTION: never[] = []

/** Cinq propositions au plus pour ce qui s'écrit, dès deux lettres ; sans correspondance, la plus proche. */
function proposer<T extends { name: string }>(ecrit: string, connus: T[], correspond: (nom: string, ecrit: string) => boolean): T[] {
  if (ecrit.length < 2 || connus.length === 0) return AUCUNE_SUGGESTION
  const cherche = normalizeForSearch(ecrit)
  const trouves = connus.filter(c => correspond(normalizeForSearch(c.name), cherche)).slice(0, 5)
  if (trouves.length > 0) return trouves
  const proche = fuzzyFind(ecrit, connus, c => c.name, 0.7)
  return proche ? [proche] : AUCUNE_SUGGESTION
}

const motifCorrespond = (nom: string, ecrit: string) => nom.includes(ecrit) || ecrit.includes(nom)
const clientCorrespond = (nom: string, ecrit: string) =>
  motifCorrespond(nom, ecrit) || nom.split(/\s+/).some(mot => mot.startsWith(ecrit)) || ecrit.split(/\s+/).some(mot => nom.includes(mot))

/**
 * Client écrit dans les notes d'une intervention, sous deux formes : « Client: … | Tel: … | Email: … | message »
 * (réservation d'un client) et « Client: …. description » (rendez-vous posé par le professionnel).
 */
function clientDesNotes(notes: string): Pick<SaisieRapport, 'clientName' | 'clientPhone' | 'clientEmail'> {
  const fin = notes.includes('|') ? '|' : '.'
  const lire = (libelle: string) => new RegExp(`${libelle}:\\s*([^${fin}\\n]+)`, 'i').exec(notes)?.[1].trim() ?? ''
  const email = lire('Email')
  return { clientName: lire('Client'), clientPhone: lire('Tel'), clientEmail: email === '-' ? '' : email }
}

/** Client et adresse effacés quand on revient à « aucune intervention » ou « aucune mission ». */
const SANS_CLIENT: SaisieRapport = { linkedBookingId: null, clientName: '', clientPhone: '', clientEmail: '', siteAddress: '' }

function lieuDeMission(m: MissionRapport): string {
  const lot = m.lot ? ` — Lot ${m.lot}` : ''
  return m.immeuble ? `${m.immeuble}${lot}` : ''
}

function saisieDepuisMission(saisie: SaisieRapport, m: MissionRapport): SaisieRapport {
  const lieu = lieuDeMission(m)
  return {
    ...saisie,
    linkedBookingId: null,
    clientName: m.locataire || m.titre || '',
    clientAddress: lieu,
    siteAddress: lieu || saisie.siteAddress || '',
    motif: m.type || m.titre || m.description || saisie.motif || '',
    interventionDate: m.dateIntervention || m.date || saisie.interventionDate,
    observations: m.description || '',
    refDevisFact: m.devis || saisie.refDevisFact || '',
  }
}

/** Rapport neuf : aujourd'hui à 9 h, au nom de la société (sa fiche d'abord, le compte à défaut). */
function rapportNeuf(numero: string, artisan: Artisan | null, fiche: FicheSociete): SaisieRapport {
  const compte: Partial<Artisan> & { company_address?: string; address?: string } = artisan ?? {}
  return {
    rapportNumber: numero,
    createdAt: new Date().toISOString(),
    linkedBookingId: null,
    linkedPhotoIds: [],
    refDevisFact: '',
    artisanName: fiche.name || compte.company_name || '',
    artisanAddress: fiche.address || compte.company_address || compte.address || '',
    artisanPhone: fiche.phone || compte.phone || '',
    artisanEmail: fiche.email || compte.email || '',
    artisanSiret: fiche.siret || compte.siret || '',
    artisanInsurance: fiche.insuranceName ? `${fiche.insuranceName} n°${fiche.insuranceNumber}` : '',
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    clientAddress: '',
    interventionDate: cleDate(new Date()),
    startTime: '09:00',
    endTime: '',
    siteAddress: '',
    motif: '',
    travaux: [''],
    materiaux: [''],
    observations: '',
    recommendations: '',
    status: 'termine',
    sentStatus: 'non_envoye',
  }
}

function usePhotos(artisan: Artisan | null) {
  const [photos, setPhotos] = useState<PhotoRapport[]>([])
  const [photosEnLecture, setPhotosEnLecture] = useState(false)
  const [photosLues, setPhotosLues] = useState(false)
  // Rend la liste lue : le PDF lancé juste après ne voit pas encore l'état.
  const chargerPhotos = async (): Promise<PhotoRapport[]> => {
    if (!artisan?.id) return []
    setPhotosEnLecture(true)
    let lues: PhotoRapport[] = []
    try {
      const headers = await entetesAuth()
      const res = await fetch(`/api/artisan-photos?artisan_id=${idFicheDocuments(artisan)}`, { headers })
      const json = await res.json() as { data?: PhotoRapport[] }
      if (json.data) {
        lues = json.data
        setPhotos(json.data)
        setPhotosLues(true)
      }
    } catch (e) {
      console.error('Error loading photos for rapport:', e)
    } finally {
      setPhotosEnLecture(false)
    }
    return lues
  }
  return { photos, photosEnLecture, photosLues, chargerPhotos }
}

// ── Le hook ──

/** Faux si le navigateur n'a pas gardé la liste (stockage plein). */
function rangerDansLeNavigateur(cle: string, liste: RapportIntervention[]): boolean {
  try {
    localStorage.setItem(cle, JSON.stringify(liste))
    return true
  } catch (e) {
    console.warn('[storage] saveRapports', e)
    return false
  }
}

/** Ces rapports, suivis de ceux que l'assistant ou un autre onglet a rangés depuis dans ce navigateur. */
function avecCeuxDuNavigateur(cle: string, rapports: RapportIntervention[]): RapportIntervention[] {
  try {
    const ranges: unknown = JSON.parse(localStorage.getItem(cle) || '[]')
    return (Array.isArray(ranges) && completerParLaBase(rapports, ranges)) || rapports
  } catch {
    return rapports
  }
}

/**
 * Ce qui dépend du compte. Règle n° 1 : les documents de la page, l'envoi en ligne par /api/btp et le gabarit propre à la
 * société ne visent que la société BTP (gérant et salarié invité) ; l'artisan garde ses lectures et ses écritures d'avant.
 */
function reglesDuCompte({ artisan, orgRole, documents }: EntreeRapports) {
  const estSociete = orgRole === 'pro_societe'
  return {
    estSociete,
    documents: estSociete ? documents : undefined,
    modele: estSociete ? modeleRapportSociete(idFicheDocuments(artisan)) : undefined,
  }
}

/**
 * Rapports d'intervention d'un artisan ou d'une société BTP : lecture, fenêtre, imports, écritures et PDF, partagés par
 * l'écran actuel (RapportsSection) et par celui du design final. Les actions partent de la liste du dernier affichage :
 * après un `await`, reprendre celles du rendu suivant pour en enchaîner une autre.
 */
export function useRapports(entree: EntreeRapports): RapportsDuCompte {
  const { artisan, bookings, services, orgRole } = entree
  const locale = useLocale()
  const idCompte = artisan?.id
  const cle = cleRapports(idCompte)
  const { estSociete, documents, modele } = reglesDuCompte(entree)

  const { rapports, setRapports, lecture } = useListeRapports(idCompte, estSociete)
  const missions = useMissions(artisan)
  const societe = useFicheSociete(idFicheDocuments(artisan))
  const { photos, photosEnLecture, photosLues, chargerPhotos } = usePhotos(artisan)

  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [idModifie, setIdModifie] = useState<string | null>(null)
  const [formulaire, setFormulaire] = useState<SaisieRapport>({})
  const [photosLiees, setPhotosLiees] = useState<string[]>([])
  const [importEnCours, setImportEnCours] = useState(false)
  const [pdfEnCours, setPdfEnCours] = useState<string | null>(null)
  const [suggestionsClient, setSuggestionsClient] = useState<ClientConnu[]>(AUCUNE_SUGGESTION)
  const [suggestionsMotif, setSuggestionsMotif] = useState<MotifConnu[]>(AUCUNE_SUGGESTION)

  const { documentsParId, documentsProposes } = useDocuments(documents, idCompte, formulaireOuvert)
  const clientsConnus = useMemo(() => listerClients(bookings, idCompte), [bookings, idCompte])
  const motifsConnus = useMemo(() => services.map((s): MotifConnu => ({ name: s.name || '', id: s.id })).filter(m => m.name), [services])
  const interventions = useMemo(() => interventionsAImporter(bookings), [bookings])

  // ── Fenêtre ──
  const saisir = (champs: SaisieRapport) => setFormulaire(p => ({ ...p, ...champs }))
  const ouvrir = (saisie: SaisieRapport, id: string | null) => {
    setIdModifie(id)
    setPhotosLiees(saisie.linkedPhotoIds || [])
    setFormulaire(saisie)
    void chargerPhotos()
    setFormulaireOuvert(true)
  }
  const ouvrirNouveau = () => ouvrir(rapportNeuf(numeroRapportSuivant(rapports, prefixeNumeroRapport(modele)), artisan, societe), null)
  const ouvrirRapport = (rapport: RapportIntervention) => ouvrir({ ...rapport }, rapport.id)

  const ajouterLigne = (liste: ListeRapport) => setFormulaire(p => ({ ...p, [liste]: [...(p[liste] || []), ''] }))
  const modifierLigne = (liste: ListeRapport, rang: number, texte: string) =>
    setFormulaire(p => ({ ...p, [liste]: (p[liste] || []).map((ligne, i) => (i === rang ? texte : ligne)) }))
  const retirerLigne = (liste: ListeRapport, rang: number) =>
    setFormulaire(p => ({ ...p, [liste]: (p[liste] || []).filter((_, i) => i !== rang) }))
  const basculerPhoto = (id: string) => setPhotosLiees(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))

  const saisirClient = (nom: string) => {
    saisir({ clientName: nom })
    setSuggestionsClient(proposer(nom, clientsConnus, clientCorrespond))
  }
  const choisirClient = (client: ClientConnu) => {
    setFormulaire(p => ({
      ...p,
      clientName: client.name,
      clientPhone: client.phone || p.clientPhone || '',
      clientEmail: client.email || p.clientEmail || '',
      clientAddress: client.address || p.clientAddress || '',
    }))
    setSuggestionsClient(AUCUNE_SUGGESTION)
  }
  const saisirMotif = (motif: string) => {
    saisir({ motif })
    setSuggestionsMotif(proposer(motif, motifsConnus, motifCorrespond))
  }
  const choisirMotif = (motif: MotifConnu) => {
    saisir({ motif: motif.name })
    setSuggestionsMotif(AUCUNE_SUGGESTION)
  }

  // ── Imports ──
  /** Coordonnées du compte du client, s'il en a un ; sinon, celles des notes restent. */
  const completerParLeCompte = async (idClient: string) => {
    try {
      const headers = await entetesAuth()
      const res = await fetch(`/api/artisan-clients?client_id=${idClient}`, { headers })
      if (!res.ok) return
      const compte = await res.json() as ClientConnu
      setFormulaire(p => ({
        ...p,
        clientName: compte.name || p.clientName,
        clientPhone: compte.phone || p.clientPhone,
        clientEmail: compte.email || p.clientEmail,
        clientAddress: compte.address || p.clientAddress,
      }))
    } catch { /* compte illisible : les notes ont déjà rempli la saisie */ }
  }
  const importerIntervention = async (id: string): Promise<boolean> => {
    if (!id) {
      saisir(SANS_CLIENT)
      return false
    }
    const b = bookings.find(x => x.id === id)
    if (!b) return false
    setImportEnCours(true)
    try {
      const client = clientDesNotes(b.notes || '')
      setFormulaire(p => ({
        ...p,
        linkedBookingId: id,
        ...client,
        siteAddress: b.address || '',
        interventionDate: b.booking_date || p.interventionDate,
        startTime: b.booking_time?.substring(0, 5) || p.startTime,
        motif: b.services?.name || p.motif || '',
      }))
      if (b.client_id) await completerParLeCompte(b.client_id)
    } finally {
      setImportEnCours(false)
    }
    return true
  }
  const importerMission = (id: string): boolean => {
    if (!id) {
      saisir({ ...SANS_CLIENT, motif: '' })
      return false
    }
    const mission = missions.find(m => m.id === id)
    if (!mission) return false
    setFormulaire(p => saisieDepuisMission(p, mission))
    return true
  }

  // ── Écritures ──
  const enLigne = ecrituresEnLigne(cle, setRapports, setIdModifie, annoncerEn(entree.echecsTraduits && locale === 'pt' ? 'pt' : 'fr'))
  /** Rapports à réécrire : ceux de l'écran, et ceux que ce navigateur a reçus depuis pour l'écran qui le demande. */
  const actuels = () => (entree.relireAvantEcriture ? avecCeuxDuNavigateur(cle, rapports) : rapports)
  /** Affiche et range la liste ; faux si le navigateur ne l'a pas gardée. */
  const garder = (liste: RapportIntervention[]): boolean => {
    setRapports(liste)
    const garde = rangerDansLeNavigateur(cle, liste)
    if (!garde) entree.surStockagePlein?.()
    // Société BTP : seul le rapport créé, modifié ou supprimé part en ligne (ecrituresEnLigne).
    if (!estSociete) void envoyerRapportsArtisan(liste)
    return garde
  }
  /** Range la liste où `change` est écrit, puis le met à jour en ligne pour une société BTP. Pas réussi si elle ne l'a plus. */
  const garderChange = async (liste: RapportIntervention[], change: RapportIntervention): Promise<RapportEnregistre> => {
    const garde = garder(liste) && liste.includes(change)
    if (!estSociete) return { rapport: change, reussi: garde }
    const { id, reussi } = await enLigne.mettreAJour(change)
    return { rapport: { ...change, id }, reussi: garde && reussi }
  }
  const garderNouveau = async (nouveau: RapportIntervention): Promise<RapportEnregistre> => {
    const garde = garder([nouveau, ...actuels()])
    setIdModifie(nouveau.id)
    if (!estSociete) return { rapport: nouveau, reussi: garde }
    const { idBase, confirmee } = await enLigne.creer(nouveau)
    return { rapport: { ...nouveau, id: idBase ?? nouveau.id }, reussi: garde && confirmee }
  }
  const enregistrer = (corrections?: SaisieRapport): Promise<RapportEnregistre> => {
    const saisie = { ...formulaire, ...corrections }
    const rapport = {
      ...saisie as RapportIntervention,
      travaux: (saisie.travaux || ['']).filter(t => t.trim()),
      materiaux: (saisie.materiaux || ['']).filter(m => m.trim()),
      linkedPhotoIds: photosLiees,
    }
    if (!idModifie) return garderNouveau({ ...rapport, id: `rap_${Date.now()}` })
    const modifie = { ...rapport, id: idModifie }
    return garderChange(actuels().map(r => (r.id === idModifie ? modifie : r)), modifie)
  }
  const marquerEnvoye = async (id: string): Promise<boolean> => {
    const sentAt = new Date().toISOString()
    const suivants = actuels().map(r => (r.id === id ? { ...r, sentStatus: 'envoye' as const, sentAt } : r))
    const envoye = suivants.find(r => r.id === id)
    return envoye ? (await garderChange(suivants, envoye)).reussi : false
  }
  const supprimer = async (id: string): Promise<boolean> => {
    const suppression = estSociete ? enLigne.supprimer(id) : null
    if (suppression) return suppression
    const garde = garder(actuels().filter(r => r.id !== id))
    // Artisan : ligne effacée de la base sans en attendre l'issue. Pour une société BTP, un rapport sans UUID n'y est pas.
    if (!estSociete && id && !id.startsWith('rap_')) void supabase.from('rapports_btp').delete().eq('id', id).then(() => {})
    return garde
  }

  const telechargerPdf = async (r: RapportIntervention): Promise<boolean> => {
    setPdfEnCours(r.id)
    try {
      // Photos lues ici quand l'écran ne les a pas encore : l'état de ce rendu resterait vide, et le PDF sortait sans elles.
      const lues = r.linkedPhotoIds?.length && photos.length === 0 ? await chargerPhotos() : photos
      await generateRapportPDF(r, lues, locale === 'pt' ? 'pt-PT' : 'fr-FR', orgRole, modele)
      return true
    } catch (e) {
      console.error('PDF error:', e)
      return false
    } finally {
      setPdfEnCours(null)
    }
  }

  return {
    rapports, lecture, documentsParId, relatorioTecnico: modele === 'vitfix-relatorio',
    formulaireOuvert, idModifie, formulaire, ouvrirNouveau, ouvrirRapport, saisir, ajouterLigne, modifierLigne, retirerLigne,
    formulaireComplet: Boolean(formulaire.clientName && formulaire.interventionDate && formulaire.motif),
    fermerFormulaire: () => setFormulaireOuvert(false),
    clientsConnus, suggestionsClient, saisirClient, choisirClient, motifsConnus, suggestionsMotif, saisirMotif, choisirMotif,
    fermerSuggestionsClient: () => setSuggestionsClient(AUCUNE_SUGGESTION),
    fermerSuggestionsMotif: () => setSuggestionsMotif(AUCUNE_SUGGESTION),
    documentsProposes, interventions, importerIntervention, importEnCours, missions, importerMission,
    photos, photosEnLecture, photosLues, chargerPhotos, photosLiees, basculerPhoto,
    enregistrer, supprimer, marquerEnvoye, telechargerPdf, pdfEnCours,
  }
}
