import { useCallback, useEffect, useState } from 'react'
import type { DocumentEnregistre } from '@/components/dashboard/messagerie/documents-enregistres'
import { useMessagerie, type Conversation, type Message } from '@/hooks/dashboard/useMessagerie'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import type { Booking } from '@/lib/types'
import type { EntreeEcran } from '../commun/EcranFinal'
import type { GestesDesOrdres } from './morceaux'
import type { EtapeSuivie, Ordre } from './ordre'
import { useBrouillons } from './useBrouillons'
import { useClientsVitfix, type ClientVitfix } from './useClientsVitfix'
import { useCreneaux, type EntreeAgenda } from './useCreneaux'
import { useDefilementDesVues } from './useDefilement'
import { cleDuContact, useEcritures, type Contact } from './useEcritures'
import { useGestes } from './useGestes'
import { useOrdres } from './useOrdres'
import { useVues } from './useVues'

/** Ce que l'éditeur de devis ou de factures reprend d'un ordre de service. */
interface MissionAChiffrer {
  titre: string
  description: string
  adresse: string
  date_souhaitee: string
  contactName: string
}

export interface EntreeMessages extends EntreeEcran, EntreeAgenda {
  /** Relit le compteur de messages du menu. */
  onConversationRead: () => void
  documentsEnregistres: DocumentEnregistre[] | undefined
  relireReservations: () => void
  /** Ouvre la fenêtre des messages d'un rendez-vous. */
  ouvrirMessagesDuRendezVous: (rendezVous: Booking) => void
  /** Pixels que le bouton de Fixy laisse libres en bas de l'écran. */
  degagerLeBas: (hauteur: number) => void
  proposerDevis: (mission: MissionAChiffrer) => void
  facturer: (mission: MissionAChiffrer) => void
}

export type FenetreOuverte =
  | { genre: 'accepter'; ordre: Ordre; autreHeure: boolean }
  | { genre: 'nouvelle' }
  | { genre: 'document'; contact: Contact }
  | { genre: 'photo'; url: string; titre: string }

/** Les refus se disent dans `useGestes` ; ceux du hook partagé sont pour l'ancien écran. */
const SANS_AVIS = () => undefined

const enMission = ({ titre, description, adresse, date, client }: Ordre): MissionAChiffrer => ({ titre, description, adresse, date_souhaitee: date, contactName: client })
const contactDe = ({ id, contact_id, contact_type, contact_name }: Conversation): Contact => ({ id, contact_id, contact_type, contact_name })
const donneurDOrdre = ({ conversationId, contactId, client }: Ordre): Contact => ({ id: conversationId, contact_id: contactId, contact_type: 'pro', contact_name: client })

/** Une conversation trop ancienne pour la liste s'ouvre quand même, depuis son ordre de service. */
const conversationDe = ({ contact_id, contact_type, contact_name }: Contact, id: string, compte: string): Conversation => ({
  id, artisan_id: compte, contact_id, contact_type, contact_name, contact_avatar: '', last_message_at: '', last_message_preview: '', unread_count: 0, created_at: '',
})

/** Conversations, ordres de service et ce qui est ouvert à droite. */
function useDonnees({ artisan, onConversationRead }: Readonly<EntreeMessages>, isPt: boolean) {
  const { user_id: compte } = artisan
  const pays = paysDeLaSociete(artisan, isPt)
  const ordres = useOrdres(compte, pays, isPt)
  const { relire: relireOrdres } = ordres
  const surTempsReel = useCallback(({ type, metadata }: Message) => {
    if (type === 'ordre_mission' || metadata?.ordre_message_id) void relireOrdres()
  }, [relireOrdres])
  const messagerie = useMessagerie({ artisan, onConversationRead, signaler: SANS_AVIS, surTempsReel, filStrict: true })
  const vues = useVues()
  useDefilementDesVues(vues.actuelle)

  const contact = vues.actuelle?.genre === 'conversation' ? vues.actuelle.contact : undefined
  const { ouvrir, conversations } = messagerie
  const { nommer } = vues
  // Il a écrit pendant qu'on préparait le premier message : sa conversation s'ouvre avec ce qu'il dit.
  useEffect(() => {
    const nee = contact && !contact.id && conversations.find((une) => cleDuContact(une) === cleDuContact(contact))
    if (nee) nommer(contact, nee.id)
  }, [contact, conversations, nommer])
  // Le hook relit la conversation ouverte ; cachée par une fiche ou refermée, elle ne se marque plus « lue ».
  useEffect(() => {
    const id = contact?.id
    ouvrir((avant) => {
      if (!id) return null
      return avant?.id === id ? avant : conversations.find((une) => une.id === id) ?? conversationDe(contact, id, compte)
    })
  }, [contact, conversations, compte, ouvrir])
  return { compte, pays, ordres, messagerie, vues }
}

/** Tout ce que l'écran montre et sait faire. */
export function useEcranDesMessages(entree: Readonly<EntreeMessages>, isPt: boolean) {
  const { artisan, droits, aller, reservations, relireReservations, ouvrirMessagesDuRendezVous, proposerDevis, facturer } = entree
  const { compte, pays, ordres, messagerie, vues } = useDonnees(entree, isPt)
  const ecritures = useEcritures({ artisan, messagerie, ordres })
  const brouillons = useBrouillons(compte)
  const envois = useGestes({ ecritures, brouillons, nommer: vues.nommer, relireReservations, isPt })
  const [fenetre, setFenetre] = useState<FenetreOuverte>()
  const fermer = useCallback(() => setFenetre(undefined), [])
  const [filtre, setFiltre] = useState<EtapeSuivie>()
  const [heuresChoisies, setHeuresChoisies] = useState<Readonly<Record<string, string>>>({})

  const { conversations } = messagerie
  const { actuelle } = vues
  const aJour = (ordre: Ordre): Ordre => ordres.ordres.find(({ id }) => id === ordre.id) ?? ordre
  const enFiche = actuelle?.genre === 'fiche' ? aJour(actuelle.ordre) : undefined
  const aAccepter = fenetre?.genre === 'accepter' ? aJour(fenetre.ordre) : undefined

  const agendaLisible = !estSousCompteSociete(artisan)
  const creneaux = useCreneaux(aAccepter ?? enFiche, ordres.ordres, agendaLisible ? artisan.id : '', entree)
  const heureDe = ({ id }: Ordre): string => {
    const choisie = heuresChoisies[id]
    return creneaux.heures.includes(choisie) ? choisie : creneaux.heures[0] ?? ''
  }
  const voitLesClients = droits.ouvre('clients')
  const clients = useClientsVitfix(artisan.id, voitLesClients && (enFiche !== undefined || fenetre?.genre === 'nouvelle'))

  const ouvrirConversation = (conversation: Conversation) => vues.remplacer({ genre: 'conversation', contact: contactDe(conversation) })
  const conversationDeLOrdre = (ordre: Ordre): Contact => {
    const connue = conversations.find(({ id }) => id === ordre.conversationId)
    return connue ? contactDe(connue) : donneurDOrdre(ordre)
  }
  /**
   * Un ordre de service crée un rendez-vous au nom du donneur d'ordre, que le serveur rend donc parmi les clients. Il ne lit que
   * sa conversation professionnelle : comme particulier, il ne recevrait rien.
   */
  const ordreDuClient = ({ rendezVous }: ClientVitfix): Ordre | undefined => {
    const siens = rendezVous.map((id) => ordres.ordres.find(({ rendezVousId }) => rendezVousId === id))
    return siens.includes(undefined) ? undefined : siens[0]
  }
  /** La conversation existe déjà, ou naîtra du premier message. */
  const ecrireAuClient = (client: ClientVitfix) => {
    const { id, nom, ville } = client
    fermer()
    const ordre = ordreDuClient(client)
    const existante = conversations.find(({ contact_id: contact, contact_type: type }) => contact === id && type === 'particulier')
    if (ordre) vues.remplacer({ genre: 'conversation', contact: conversationDeLOrdre(ordre) })
    else if (existante) ouvrirConversation(existante)
    else vues.remplacer({ genre: 'conversation', contact: { contact_id: id, contact_type: 'particulier', contact_name: nom }, ville })
  }
  const gestes: GestesDesOrdres = {
    enCours: envois.enCours,
    agir: envois.agir,
    montrer: (ordre) => vues.ouvrir({ genre: 'fiche', ordre }),
    accepter: (ordre, autreHeure = false) => setFenetre({ genre: 'accepter', ordre, autreHeure }),
    converser: (ordre) => vues.ouvrir({ genre: 'conversation', contact: conversationDeLOrdre(ordre) }),
    chiffrer: droits.modifie('devis') ? (ordre) => proposerDevis(enMission(ordre)) : undefined,
    facturer: droits.modifie('factures') ? (ordre) => facturer(enMission(ordre)) : undefined,
  }
  const voirRendezVous = (id: string) => {
    const rendezVous = reservations.find((une) => une.id === id)
    if (rendezVous) ouvrirMessagesDuRendezVous(rendezVous)
    else aller('calendar')
  }

  return {
    isPt, compte, pays, ordres, messagerie, vues, brouillons, envois, gestes, fenetre, ouvrirFenetre: setFenetre, fermer, filtre, filtrer: setFiltre,
    lectureSeule: !droits.modifie('messages'), enFiche, aAccepter, creneaux, heureDe, ouvrirConversation, ecrireAuClient,
    estPro: (client: ClientVitfix) => ordreDuClient(client) !== undefined,
    choisirHeure: (ordre: Ordre, heure: string) => setHeuresChoisies((avant) => ({ ...avant, [ordre.id]: heure })),
    clients: voitLesClients ? clients : undefined,
    // Ces messages se lisent avec le compte du gérant seulement.
    voirRendezVous: agendaLisible && droits.ouvre('calendar') ? voirRendezVous : undefined,
  }
}

export type EcranDesMessages = ReturnType<typeof useEcranDesMessages>
