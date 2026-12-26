import { CalendarDays, FileText, HardHat, Receipt, type LucideIcon } from 'lucide-react'
import { historiqueDuClient, type RendezVousDuClient } from '@/lib/base-clients'
import { dateDeCle } from '@/lib/agenda/dates'
import { clientDe, jourDe, travauxDe, type FacturePainel } from '@/lib/btp/painel'
import { aNumeroDefinitif, estDocumentEmis, estDuType, numeroDe, sousTypeDe } from '@/lib/documents/liste-effective'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { TeinteTuile, TonStatut } from '../commun/Etiquettes'
import { euros, INSECABLE, jourMoisAnnee, nomCourt } from '../commun/formats'
import type { Manque } from '../commun/manque'
import type { Obra } from '../commun/useObras'
import type { LigneClient, Traduire } from './lignes'

/** Ce qui s'est passé avec un client : un chantier, un rendez-vous, un devis ou une facture. */
export interface Fait {
  cle: string
  icone: LucideIcon
  teinte: TeinteTuile
  titre: string
  /** « Facture · 01/02/2030 · 1 234 € HT ». */
  detail: string
  etat: string
  ton: TonStatut
  /** « AAAA-MM-JJ » ; vide si aucune date n'est enregistrée. */
  jour: string
}

interface Etat {
  pt: string
  fr: string
  ton: TonStatut
}

const ETATS_DES_OBRAS: Readonly<Record<string, Etat>> = {
  'En attente': { pt: 'Pendente', fr: 'En attente', ton: 'warn' },
  'En cours': { pt: 'Em curso', fr: 'En cours', ton: 'yel' },
  Terminé: { pt: 'Concluída', fr: 'Terminé', ton: 'ok' },
  Annulé: { pt: 'Anulada', fr: 'Annulé', ton: 'mute' },
}

const BROUILLON: Etat = { pt: 'Rascunho', fr: 'Brouillon', ton: 'mute' }
const DEVIS_ACCEPTE: Etat = { pt: 'Aceite', fr: 'Accepté', ton: 'ok' }
const DEVIS_SIGNE: Etat = { pt: 'Assinado', fr: 'Signé', ton: 'ok' }
const DEVIS_REFUSE: Etat = { pt: 'Recusado', fr: 'Refusé', ton: 'bad' }
const DEVIS_ANNULE: Etat = { pt: 'Anulado', fr: 'Annulé', ton: 'mute' }
const FACTURE_PAYEE: Etat = { pt: 'Paga', fr: 'Payée', ton: 'ok' }
const FACTURE_EN_RETARD: Etat = { pt: 'Em atraso', fr: 'En retard', ton: 'bad' }
const FACTURE_REMBOURSEE: Etat = { pt: 'Reembolsada', fr: 'Remboursée', ton: 'mute' }
const FACTURE_ANNULEE: Etat = { pt: 'Anulada', fr: 'Annulée', ton: 'mute' }

/** Statuts du navigateur et de la base. Un document émis au statut inconnu est seulement parti chez le client. */
const ETATS_DES_DEVIS: Readonly<Record<string, Etat>> = {
  accepte: DEVIS_ACCEPTE, accepted: DEVIS_ACCEPTE, signe: DEVIS_SIGNE, signed: DEVIS_SIGNE,
  refuse: DEVIS_REFUSE, rejected: DEVIS_REFUSE, annule: DEVIS_ANNULE, cancelled: DEVIS_ANNULE,
}
const ETATS_DES_FACTURES: Readonly<Record<string, Etat>> = {
  payee: FACTURE_PAYEE, paid: FACTURE_PAYEE, en_retard: FACTURE_EN_RETARD, overdue: FACTURE_EN_RETARD,
  rembourse: FACTURE_REMBOURSEE, refunded: FACTURE_REMBOURSEE, annule: FACTURE_ANNULEE, cancelled: FACTURE_ANNULEE,
}
const DEVIS_ENVOYE: Etat = { pt: 'Enviado', fr: 'Envoyé', ton: 'info' }
const FACTURE_EMISE: Etat = { pt: 'Emitida', fr: 'Émise', ton: 'info' }

const ETATS_DES_RENDEZ_VOUS: Readonly<Record<string, readonly [cle: string, ton: TonStatut]>> = {
  completed: ['termine', 'ok'], confirmed: ['confirme', 'info'], cancelled: ['annuleStat', 'mute'],
}

const GENRES_DE_FACTURE: Readonly<Record<string, readonly [pt: string, fr: string]>> = {
  acompte: ['Adiantamento', 'Acompte'], avoir: ['Nota de crédito', 'Avoir'], situation: ['Fatura de situação', 'Facture de situation'],
}

/** « IVA » ne passe pas seul à la ligne. */
const HT_PT = `s/${INSECABLE}IVA`
export const TTC_PT = `c/${INSECABLE}IVA`

const joindre = (morceaux: ReadonlyArray<string | false | undefined>): string => morceaux.filter(Boolean).join(' · ')
const detailDe = (genre: string, jour: string, montant?: string | false): string => joindre([genre, jour && jourMoisAnnee(dateDeCle(jour)), montant])

function faitDeLObra(obra: Obra, numeros: ReadonlyMap<string, string>, isPt: boolean): Fait {
  const etat = ETATS_DES_OBRAS[obra.statut]
  const genre = isPt ? 'Obra' : 'Chantier'
  const jour = jourDe(obra.dateDebut) ?? ''
  return {
    cle: `obra-${obra.id}`, icone: HardHat, teinte: 'a', titre: joindre([numeros.get(obra.id), nomCourt(obra.titre || '')]) || genre,
    detail: detailDe(genre, jour), etat: etat ? etat[isPt ? 'pt' : 'fr'] : obra.statut, ton: etat ? etat.ton : 'mute', jour,
  }
}

/** Le prix d'un rendez-vous est celui que paie le client, taxe comprise ; il n'est gagné qu'une fois le travail fait. */
function faitDuRendezVous(rendezVous: RendezVousDuClient, isPt: boolean, t: Traduire): Fait {
  const [cleEtat, ton] = ETATS_DES_RENDEZ_VOUS[rendezVous.status] ?? ['enAttente', 'warn']
  const genre = isPt ? 'Intervenção' : 'Intervention'
  const jour = jourDe(rendezVous.date) ?? ''
  const prix = rendezVous.status === 'completed' ? rendezVous.price || rendezVous.price_ttc || 0 : 0
  return {
    cle: `rdv-${rendezVous.id}`, icone: CalendarDays, teinte: 'v', titre: rendezVous.service || genre,
    detail: detailDe(genre, jour, prix > 0 && `${euros(prix)} ${isPt ? TTC_PT : 'TTC'}`), etat: t(`proDash.clients.${cleEtat}`), ton, jour,
  }
}

const estUnDevis = (doc: FacturePainel): boolean => estDuType(doc, 'devis')

function etatDuDocument(doc: FacturePainel): Etat {
  if (!estDocumentEmis(doc)) return BROUILLON
  const statut = doc.status ?? ''
  return estUnDevis(doc) ? ETATS_DES_DEVIS[statut] ?? DEVIS_ENVOYE : ETATS_DES_FACTURES[statut] ?? FACTURE_EMISE
}

function faitDuDocument(doc: FacturePainel, rang: number, isPt: boolean): Fait {
  const devis = estUnDevis(doc)
  const [pt, fr] = devis ? ['Orçamento', 'Devis'] : GENRES_DE_FACTURE[sousTypeDe(doc)] ?? ['Fatura', 'Facture']
  const genre = isPt ? pt : fr
  const jour = jourDe(doc.docDate) ?? ''
  const montant = docRevenueHT(doc)
  const etat = etatDuDocument(doc)
  return {
    // Le numéro peut manquer (brouillon) ou être porté deux fois.
    cle: `doc-${rang}`, icone: devis ? FileText : Receipt, teinte: devis ? 'b' : 'y',
    titre: joindre([aNumeroDefinitif(doc) && numeroDe(doc), nomCourt(travauxDe(doc))]) || genre,
    detail: detailDe(genre, jour, montant !== 0 && `${euros(montant)} ${isPt ? HT_PT : 'HT'}`), etat: etat[isPt ? 'pt' : 'fr'], ton: etat.ton, jour,
  }
}

/** Devis et factures au nom d'un client, brouillons et annulés compris. */
export const documentsDuClient = (documents: ReadonlyArray<FacturePainel | null | undefined>, { cle }: Pick<LigneClient, 'cle'>): FacturePainel[] =>
  documents.filter((doc): doc is FacturePainel => Boolean(doc) && cle !== '' && nomNormalise(clientDe(doc as FacturePainel)) === cle)

/** Histoire d'un client, le plus récent d'abord ; ce qui n'a pas de date vient en dernier. */
export function faitsDuClient(
  { fiche, obras }: Pick<LigneClient, 'fiche' | 'obras'>, documents: readonly FacturePainel[], numeros: ReadonlyMap<string, string>, isPt: boolean, t: Traduire,
): Fait[] {
  return [
    ...obras.map((obra) => faitDeLObra(obra, numeros, isPt)),
    ...historiqueDuClient(fiche).map((rendezVous) => faitDuRendezVous(rendezVous, isPt, t)),
    ...documents.map((doc, rang) => faitDuDocument(doc, rang, isPt)),
  ].sort((a, b) => b.jour.localeCompare(a.jour))
}

/** « lié » : un chantier, un devis ou une facture porte son nom. Un manque : rien trouvé, mais tout n'a pas pu être lu. */
export type Attaches = 'lié' | 'libre' | Manque

/** Ce qui retient un client dans la base. Une autre fiche du même nom garde le lien : l'une des deux peut partir. */
export function attachesDe(
  { id, cle }: LigneClient, lignes: readonly LigneClient[], obras: readonly Obra[], documents: readonly FacturePainel[], manques: readonly Manque[],
): Attaches {
  if (cle === '' || lignes.some((autre) => autre.id !== id && autre.cle === cle)) return 'libre'
  if (obras.some(({ client }) => nomNormalise(client) === cle) || documentsDuClient(documents, { cle }).length > 0) return 'lié'
  return manques.includes('non lue') ? 'non lue' : manques[0] ?? 'libre'
}
