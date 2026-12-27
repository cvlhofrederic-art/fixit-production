import { CalendarDays, FileText, HardHat, Receipt, type LucideIcon } from 'lucide-react'
import { historiqueDuClient, type RendezVousDuClient } from '@/lib/base-clients'
import { dateDeCle } from '@/lib/agenda/dates'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { clientDe, jourDe, travauxDe, type FacturePainel } from '@/lib/btp/painel'
import { aNumeroDefinitif, estDuType, numeroDe, sousTypeDe } from '@/lib/documents/liste-effective'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { TONS_DES_STATUTS, type StatutChantier } from '../commun/chantier'
import { etatDuDocument } from '../commun/etatsDesDocuments'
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
  const genre = isPt ? 'Obra' : 'Chantier'
  const jour = jourDe(obra.dateDebut) ?? ''
  return {
    cle: `obra-${obra.id}`, icone: HardHat, teinte: 'a', titre: joindre([numeros.get(obra.id), nomCourt(obra.titre || '')]) || genre,
    detail: detailDe(genre, jour), etat: libelleStatut(obra.statut, isPt), ton: TONS_DES_STATUTS[obra.statut as StatutChantier] ?? 'mute', jour,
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

function faitDuDocument(doc: FacturePainel, rang: number, isPt: boolean): Fait {
  const devis = estDuType(doc, 'devis')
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
