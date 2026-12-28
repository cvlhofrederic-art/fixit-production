/**
 * Devis d'une société BTP, tels que les montrent les écrans du design final : leurs travaux, leur état, l'attente d'une
 * réponse, et ce que compte leur liste.
 * Logique pure : ni React, ni lecture, ni texte affiché.
 */

import { joursEntre } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { estBrouillon, ordreDeLaListe } from '@/lib/btp/factures'
import { sansAccents } from '@/lib/btp/genre-facture'
import { clientDe, douzeDerniersMois, jourDe, totauxParMois, travauxDe } from '@/lib/btp/painel'
import type { DevisDocument } from '@/lib/documents/liste-devis'
import { docRevenueHT } from '@/lib/stats-doc-total'
import type { SavedDocument } from '@/lib/types'

/** D'anciens documents portent un nombre ou un objet là où l'écran attend un texte. */
export const texteDe = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

/** Les travaux que nomme le titre d'un document, sinon sa première ligne écrite ; vide s'il n'en nomme aucun. */
export function objetDuDocument(doc: SavedDocument): string {
  const { docTitle } = doc as { docTitle?: unknown }
  const lignes = Array.isArray(doc.lines) ? doc.lines.map((ligne) => ligne?.description) : []
  return [travauxDe({ docTitle: texteDe(docTitle) }), doc.title, doc.description, ...lignes].map(texteDe).find(Boolean) ?? ''
}

/** Jour de l'envoi, sinon la date du devis : d'anciens devis n'ont pas gardé leur envoi. */
function envoyeLe(doc: SavedDocument): string | null {
  const envoi = jourDe(doc.sentAt) === null ? null : new Date(String(doc.sentAt))
  return envoi === null || Number.isNaN(envoi.getTime()) ? jourDe(doc.docDate) : jourLocal(envoi)
}

/** Jours écoulés depuis l'envoi d'un devis ; null sans date. Le Pipeline et la liste des devis disent le même nombre. */
export function joursDAttente(doc: SavedDocument, aujourdhui: Date): number | null {
  const jour = envoyeLe(doc)
  return jour === null ? null : joursEntre(jour, jourLocal(aujourdhui))
}

// ── La liste des devis ──────────────────────────────────────────────────────

export type EtatDevis = 'brouillon' | 'envoye' | 'accepte' | 'signe' | 'refuse' | 'expire'

/** Statuts du navigateur et de la base, sans accents : d'anciennes lignes en portent. */
const ETATS: Readonly<Record<string, EtatDevis>> = {
  accepte: 'accepte', accepted: 'accepte', signe: 'signe', signed: 'signe',
  refuse: 'refuse', rejected: 'refuse', expire: 'expire', expired: 'expire',
}

/** Un devis émis au statut inconnu est seulement parti chez le client. */
export const etatDuDevis = (doc: DevisDocument): EtatDevis => (estBrouillon(doc) ? 'brouillon' : ETATS[sansAccents(doc.status)] ?? 'envoye')

export const estGagne = ({ etat }: Pick<DevisSuivi, 'etat'>): boolean => etat === 'accepte' || etat === 'signe'

/** Un devis de la liste, avec ce que ses lignes, ses filtres et ses indicateurs en disent. */
export interface DevisSuivi {
  doc: DevisDocument
  etat: EtatDevis
  client: string
  objet: string
  /** Hors taxes : celui de Statistiques et du Pipeline. */
  montant: number
  /** Date du devis, « 2030-01-31 » ; null si elle ne se lit pas. */
  jour: string | null
  /** Jours sans réponse d'un devis envoyé ; null sans date, ou s'il n'attend rien. */
  attente: number | null
}

/** Les devis d'une société, dans l'ordre de la liste. */
export function suivreDevis(devis: readonly DevisDocument[], aujourdhui: Date): DevisSuivi[] {
  return devis.map((doc): DevisSuivi => {
    const enregistre = doc as unknown as SavedDocument
    const etat = etatDuDevis(doc)
    return {
      doc, etat, client: texteDe(clientDe(enregistre)), objet: objetDuDocument(enregistre), montant: docRevenueHT(doc), jour: jourDe(doc.docDate),
      attente: etat === 'envoye' ? joursDAttente(enregistre, aujourdhui) : null,
    }
  }).sort(ordreDeLaListe)
}

const MOIS_MONTRES = 8
const MOIS_AU_MOINS = 4

/** Montant accepté par mois de la date du devis, depuis le premier mois qui en a un, sur quatre à huit mois. */
export function accepteParMois(devis: readonly DevisSuivi[], aujourdhui: Date): { mois: Date[]; valeurs: number[] } {
  const mois = douzeDerniersMois(aujourdhui).slice(-MOIS_MONTRES)
  const valeurs = totauxParMois(devis.filter(estGagne).map(({ jour, montant }) => ({ jour, montantHT: montant })), mois)
  const depuis = Math.min(MOIS_MONTRES - MOIS_AU_MOINS, Math.max(0, valeurs.findIndex((valeur) => valeur !== 0)))
  return { mois: mois.slice(depuis), valeurs: valeurs.slice(depuis) }
}
