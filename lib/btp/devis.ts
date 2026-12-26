/**
 * Devis d'une société BTP, tels que les montrent les écrans du design final : leurs travaux et l'attente d'une réponse.
 * Logique pure : ni React, ni lecture, ni texte affiché.
 */

import { joursEntre } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { jourDe, travauxDe } from '@/lib/btp/painel'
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
