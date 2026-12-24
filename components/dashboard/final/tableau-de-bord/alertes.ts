import {
  Bell, CalendarX, FilePlus, FileText, MessagesSquare, ReceiptText, Shield, ShieldAlert, type LucideIcon,
} from 'lucide-react'
import type { AlertesPainel } from '@/hooks/dashboard/usePainelBtp'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { joursDeRetard, type DocumentAccueil } from '@/lib/btp/accueil'
import { clientDeReservation, libelleRappel, type EvenementEcran } from '@/lib/btp/agenda-regles'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { hhmm, type RappelAgenda } from '@/lib/btp/rappels-agenda'
import { etatSeguro, parEcheance, type ContexteSeguros } from '@/lib/btp/seguros-regles'
import { nomDuSeguro } from '@/lib/btp/seguros-textes'
import type { Booking } from '@/lib/types'
import { nomDocumentFr } from '@/lib/walletConformite'
import { nomDocumentPt, nomDocumentPtEnFrancais } from '@/lib/wallet-conformite-pt'
import { compte, INSECABLE, jourCourt, jourMois, jourMoisAnnee, joursEntre } from '../commun/formats'

/** Une ligne de la carte « Alertes chantier ». */
export interface LigneAlerte {
  cle: string
  /** Nature du signalement : chacune a sa place parmi les lignes affichées. */
  genre: 'messages' | 'rappel' | 'retard' | 'a-facturer' | 'brouillon' | 'devis-a-faire' | 'conformite' | 'assurance'
  /** Rouge : retard ou date dépassée ; orange : à faire ; bleu : information. */
  couleur: 'red' | 'orange' | 'blue'
  icone: LucideIcon
  titre: string
  detail: string
  /** Écran où régler la question. */
  vers: string
}

export interface EntreeAlertes {
  aujourdhui: Date
  /** Pays des fériés quand le code postal d'un chantier ne le dit pas. */
  pays: PaysObra
  /** Messages non lus et noms de ceux qui les ont écrits. */
  messages: { nombre: number; de: readonly string[] }
  /** Rappels de l'agenda à la date du jour. */
  rappels: readonly RappelAgenda[]
  /** Numéros affichés des chantiers (« CH-001 »), par identifiant. */
  numeros: ReadonlyMap<string, string>
  releve: AlertesPainel
  seguros: ContexteSeguros | null
  /** Cet écran s'ouvre pour ce compte : une alerte qu'il ne peut pas traiter ne lui est pas montrée. */
  ouvre: (ecran: string) => boolean
}

const MAXIMUM = 6
/** Tant que la place manque, une sorte d'alerte ne montre que ses deux premières : aucune n'en chasse une autre. */
const PLACES_PAR_GENRE = 2

const minuscule = (texte: string): string => texte.charAt(0).toLowerCase() + texte.slice(1)
/** Les morceaux connus, séparés par un point : « Client · Ville ». */
const enLigne = (...morceaux: readonly (string | null | undefined)[]): string => morceaux.filter(Boolean).join(' · ')

/** Ce que l'événement demande de faire. Un événement d'un autre type n'a que son titre. */
const DESCRIPTIONS: Partial<Record<EvenementEcran['type'], (e: EvenementEcran, isPt: boolean) => string>> = {
  rdv_telephone: ({ interlocuteur, telephone }, isPt) => {
    const appel = isPt ? `chamada telefónica para ${interlocuteur || 'contacto por indicar'}` : `appel téléphonique à ${interlocuteur || 'contact à indiquer'}`
    return telephone ? `${appel} (${telephone})` : appel
  },
  rdv_physique: ({ interlocuteur, adresse }, isPt) => enLigne(
    isPt ? `reunião presencial, ${adresse || 'morada por indicar'}` : `réunion sur place, ${adresse || 'adresse à indiquer'}`,
    interlocuteur && `${isPt ? 'com' : 'avec'} ${interlocuteur}`,
  ),
  reunion: ({ interlocuteur }, isPt) =>
    (isPt ? `reunião com ${interlocuteur || 'participantes por indicar'}` : `réunion avec ${interlocuteur || 'participants à indiquer'}`),
}

function ligneDuRappel(rappel: RappelAgenda, numeros: ReadonlyMap<string, string>, isPt: boolean): LigneAlerte {
  const commun = { genre: 'rappel', couleur: 'blue', icone: Bell, vers: 'calendar' } as const
  const quand = `${isPt ? 'Lembrete' : 'Rappel'} ${hhmm(rappel.a)}`
  if (rappel.genre === 'evenement') {
    const e = rappel.evenement
    const description = DESCRIPTIONS[e.type]?.(e, isPt)
    return {
      ...commun, cle: `rappel:${e.id}`,
      titre: enLigne(quand, e.journeeEntiere ? null : e.heureDebut, description ?? e.titre),
      detail: enLigne(description && e.titre, `${isPt ? 'aviso' : 'alerte'} ${minuscule(libelleRappel(e.rappelMinutes, isPt))}`),
    }
  }
  const { chantier, jours } = rappel
  const veille = isPt ? 'Fim da obra amanhã:' : `Fin du chantier demain${INSECABLE}:`
  const avant = isPt ? `Fim da obra daqui a ${jours} dias:` : `Fin du chantier dans ${jours} jours${INSECABLE}:`
  const fin = chantier.dateFin ? jourMoisAnnee(dateDeCle(chantier.dateFin)) : ''
  const reference = enLigne(numeros.get(chantier.chantierId), chantier.client)
  return {
    ...commun, cle: `rappel:${chantier.chantierId}:${jours}`,
    titre: enLigne(quand, `${jours === 1 ? veille : avant} ${reference || chantier.titre}`),
    detail: enLigne(reference && chantier.titre, `${isPt ? 'termina a' : 'se termine le'} ${fin}`),
  }
}

/** Champs d'un devis en brouillon que l'accueil actuel ne lit pas. */
interface DevisEnBrouillon extends DocumentAccueil {
  docTitle?: string
  clientCity?: string
}

function ligneDuBrouillon(devis: DevisEnBrouillon, rang: number, isPt: boolean): LigneAlerte {
  const titre = devis.docTitle?.trim()
  return {
    cle: `brouillon:${devis.id ?? rang}`, genre: 'brouillon', couleur: 'orange', icone: FileText, vers: 'devis',
    titre: isPt
      ? `Orçamento em rascunho, por enviar: ${titre || 'sem título'}`
      : `Devis en brouillon, à envoyer${INSECABLE}: ${titre || 'sans titre'}`,
    detail: enLigne(devis.clientName || devis.client_name || devis.client, devis.clientCity),
  }
}

/** Jours du calendrier avant une date enregistrée (AAAA-MM-JJ, ou une date complète). */
function echeanceDe(valeur: string, aujourdhui: Date): { le: string; jours: number } {
  const cle = valeur.slice(0, 10)
  const date = dateValide(cle) ? dateDeCle(cle) : new Date(valeur)
  return { le: jourMoisAnnee(date), jours: joursEntre(aujourdhui, date) }
}

const dansNJours = (jours: number, isPt: boolean): string =>
  isPt ? `dentro de ${compte(jours, 'dia', 'dias', true)}` : `dans ${compte(jours, 'jour', 'jours', false)}`

/** Un papier porte le nom du pays de la société, dans la langue de l'écran s'il en a un ; à défaut, celui de l'autre pays. */
function nomDuDocument(cle: string, pays: PaysObra, isPt: boolean): string {
  const portugais = isPt ? nomDocumentPt(cle) : nomDocumentPtEnFrancais(cle)
  const noms = pays === 'PT' ? [portugais, nomDocumentFr(cle)] : [nomDocumentFr(cle), portugais]
  return noms.find((nom) => nom !== null) ?? cle.replaceAll('_', ' ')
}

function lignesDeLaConformite(documents: AlertesPainel['conformite'], aujourdhui: Date, pays: PaysObra, isPt: boolean): LigneAlerte[] {
  return documents.map(({ cle, echeance }) => {
    const { le, jours } = echeanceDe(echeance, aujourdhui)
    let detail = isPt ? `Expira a ${le}, ${dansNJours(jours, isPt)}` : `Expire le ${le}, ${dansNJours(jours, isPt)}`
    if (jours === 0) detail = isPt ? 'Expira hoje' : "Expire aujourd'hui"
    if (jours < 0) detail = isPt ? `Expirou a ${le}` : `Expiré le ${le}`
    return {
      cle: `conformite:${cle}`, genre: 'conformite', couleur: jours < 0 ? 'red' : 'orange', icone: ShieldAlert, vers: 'wallet',
      titre: nomDuDocument(cle, pays, isPt), detail,
    }
  })
}

/** Une seule assurance, plusieurs, et la première de plusieurs. */
type TextesAssurances = readonly [une: string, plusieurs: string, laPremiere: (nom: string, quand: string) => string]

const TEXTES_ASSURANCES: Readonly<Record<'expire' | 'a_renouveler', { pt: TextesAssurances; fr: TextesAssurances }>> = {
  expire: {
    pt: ['Seguro vencido a', 'seguros vencidos', (nom, quand) => `entre eles ${nom}, vencido a ${quand}`],
    fr: ['Assurance échue le', 'assurances échues', (nom, quand) => `dont ${nom}, échue le ${quand}`],
  },
  a_renouveler: {
    pt: ['Seguro a renovar até', 'seguros a renovar', (nom, quand) => `o próximo: ${nom}, até ${quand}`],
    fr: ['Assurance à renouveler avant le', 'assurances à renouveler', (nom, quand) => `la prochaine${INSECABLE}: ${nom}, avant le ${quand}`],
  },
}

/**
 * Assurances échues, puis à renouveler dans les 30 jours (règle du module Assurances) : une ligne par état, comme sur
 * l'accueil actuel. Seule, l'assurance est nommée avec son assureur ; à plusieurs, leur nombre puis la première échéance.
 */
function lignesDesAssurances(contexte: ContexteSeguros | null, isPt: boolean): LigneAlerte[] {
  if (!contexte) return []
  const { aujourdhui, viaturas } = contexte
  const parDate = parEcheance(contexte.seguros)
  return (['expire', 'a_renouveler'] as const).flatMap((etat): LigneAlerte[] => {
    const assurances = parDate.filter((s) => etatSeguro(aujourdhui, s.echeance) === etat)
    if (assurances.length === 0) return []
    const [premiere] = assurances
    const nom = nomDuSeguro(premiere, viaturas, isPt)
    const { le, jours } = echeanceDe(premiere.echeance, dateDeCle(aujourdhui))
    const quand = jours > 0 ? `${le}, ${dansNJours(jours, isPt)}` : le
    const [une, plusieurs, laPremiere] = isPt ? TEXTES_ASSURANCES[etat].pt : TEXTES_ASSURANCES[etat].fr
    const commun = { cle: `assurance:${etat}`, genre: 'assurance', couleur: etat === 'expire' ? 'red' : 'orange', icone: Shield, vers: 'seguros' } as const
    return [assurances.length === 1
      ? { ...commun, titre: nom, detail: enLigne(`${une} ${quand}`, premiere.assureur) }
      : { ...commun, titre: `${assurances.length} ${plusieurs}`, detail: laPremiere(nom, quand) }]
  })
}

/** Nom entier du client d'une demande (« M. Exemple », pas « M »), à défaut la prestation demandée. */
export const clientOuPrestation = (demande: Booking): string =>
  clientDeReservation(demande) ?? (demande.client_name || demande.services?.name || '')

/** Assurances juste après les messages, comme sur l'accueil actuel : des chantiers en retard ne doivent pas les chasser. */
const TOUJOURS_EN_TETE: readonly LigneAlerte['genre'][] = ['messages', 'assurance']

const priorite = ({ couleur, genre }: LigneAlerte): number => {
  if (couleur === 'red' || TOUJOURS_EN_TETE.includes(genre)) return 0
  return couleur === 'orange' ? 1 : 2
}

/** Les six lignes affichées : les plus urgentes d'abord, sans qu'une sorte d'alerte prenne toute la place. */
function choisir(lignes: readonly LigneAlerte[]): LigneAlerte[] {
  const triees = [...lignes].sort((a, b) => priorite(a) - priorite(b))
  const retenues = new Set<LigneAlerte>()
  for (const places of [PLACES_PAR_GENRE, MAXIMUM]) {
    for (const ligne of triees) {
      const duMemeGenre = [...retenues].filter((r) => r.genre === ligne.genre).length
      if (retenues.size < MAXIMUM && duMemeGenre < places) retenues.add(ligne)
    }
  }
  return triees.filter((ligne) => retenues.has(ligne))
}

/** Ce que la société a à traiter, dans l'ordre de la maquette ; chaque ligne ouvre l'écran où le faire. */
export function alertesDuTableauDeBord(
  { aujourdhui, pays, messages, rappels, numeros, releve, seguros, ouvre }: EntreeAlertes, isPt: boolean,
): LigneAlerte[] {
  const lignes: LigneAlerte[] = []
  if (messages.nombre > 0) {
    lignes.push({
      cle: 'messages', genre: 'messages', couleur: 'blue', icone: MessagesSquare, vers: 'messages',
      titre: isPt
        ? compte(messages.nombre, 'mensagem não lida', 'mensagens não lidas', isPt)
        : compte(messages.nombre, 'message non lu', 'messages non lus', isPt),
      detail: enLigne(...messages.de),
    })
  }
  lignes.push(...lignesDesAssurances(seguros, isPt))
  lignes.push(...rappels.map((rappel) => ligneDuRappel(rappel, numeros, isPt)))
  lignes.push(...releve.enRetard.map((obra): LigneAlerte => {
    const jours = joursDeRetard(obra, aujourdhui, pays)
    return {
      cle: `retard:${obra.id}`, genre: 'retard', couleur: 'red', icone: CalendarX, vers: 'chantiers', titre: obra.titre ?? '',
      detail: isPt
        ? `Atrasada ${compte(jours, 'dia útil', 'dias úteis', isPt)}: validar como «Terminado» ou prolongar`
        : `En retard de ${compte(jours, 'jour ouvré', 'jours ouvrés', isPt)}${INSECABLE}: à valider comme « Terminé » ou à prolonger`,
    }
  }))
  lignes.push(...releve.terminesSansFacture.map((obra): LigneAlerte => ({
    cle: `a-facturer:${obra.id}`, genre: 'a-facturer', couleur: 'orange', icone: ReceiptText, vers: 'factures', titre: obra.titre ?? '',
    detail: isPt ? 'obra terminada, fatura não enviada' : 'chantier terminé, facture non envoyée',
  })))
  lignes.push(...releve.devisBrouillon.map((devis, rang) => ligneDuBrouillon(devis, rang, isPt)))
  lignes.push(...releve.demandesSansDevis.map((demande): LigneAlerte => {
    const jour = demande.booking_date?.slice(0, 10) ?? ''
    const date = dateValide(jour) ? dateDeCle(jour) : null
    const [service, client] = [demande.services?.name, clientOuPrestation(demande)]
    return {
      cle: `devis-a-faire:${demande.id}`, genre: 'devis-a-faire', couleur: 'blue', icone: FilePlus, vers: 'devis',
      titre: isPt ? 'Orçamento a fazer' : 'Devis à faire',
      detail: enLigne(service, client === service ? null : client, date && `${jourCourt(date, isPt)} ${jourMois(date)}`),
    }
  }))
  lignes.push(...lignesDeLaConformite(releve.conformite, aujourdhui, pays, isPt))
  return choisir(lignes.filter(({ vers }) => ouvre(vers)))
}
