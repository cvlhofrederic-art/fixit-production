import { Camera, ClipboardList, FileText, Mic, type LucideIcon } from 'lucide-react'
import type { Conversation, Message } from '@/hooks/dashboard/useMessagerie'
import { INSECABLE, POINT } from '../commun/formats'
import type { Etape, Ordre } from './ordre'
import { creneauDeLOrdre } from './textes'

/** Dernier message d'une conversation, dans la liste. */
export interface Apercu {
  texte: string
  icone?: LucideIcon
  /** Un ordre de service est en orange, les pièces jointes en gris. */
  ordre?: boolean
}

/** Aperçus que la base écrit en français, quelle que soit la langue de la société. */
const ORDRE = 'Ordre de mission'
const PHOTOS: ReadonlySet<string> = new Set(['Photo', '📷 Photo'])
const VOCAUX: ReadonlySet<string> = new Set(['Message vocal', '🎤 Message vocal', '🎤 Vocal'])
/** Devis, rapport ou facture envoyé : l'icône de son résumé (lib/messagerie-pro.ts), que le design remplace par la sienne. */
const DOCUMENT = /^[📄📝🧾] /u
const PICTOGRAMME = /^\p{Extended_Pictographic}\uFE0F? /u

/** Un texte écrit par le logiciel avec une émoticône en tête : le design n'en a pas. */
const sansPictogramme = (texte: string): string => texte.replace(PICTOGRAMME, '')

const AVIS: Readonly<Record<Exclude<Etape, 'en_attente'>, { pt: string; fr: string }>> = {
  accepte: { pt: 'Ordem de serviço aceite', fr: 'Ordre de service accepté' },
  refuse: { pt: 'Ordem de serviço recusada', fr: 'Ordre de service refusé' },
  en_cours: { pt: 'Intervenção iniciada', fr: 'Intervention démarrée' },
  termine: { pt: 'Ordem de serviço concluída', fr: 'Ordre de service terminé' },
}

/** Ce qui vient d'arriver à un ordre, dans la langue de l'écran ; vide pour un statut inconnu. */
export function avisDeLOrdre(statut: unknown, isPt: boolean): string {
  const mots = Object.hasOwn(AVIS, String(statut)) ? AVIS[statut as keyof typeof AVIS] : undefined
  if (!mots) return ''
  return isPt ? mots.pt : mots.fr
}

/**
 * Le message automatique d'une étape est écrit en français par le serveur : son étape suffit à le dire autrement, et l'heure
 * et la durée promises viennent de l'ordre.
 */
export function texteAutomatique({ content, metadata }: Message, ordre: Ordre | undefined, isPt: boolean): string {
  const statut = metadata?.statut
  const avis = avisDeLOrdre(statut, isPt)
  if (!avis) return sansPictogramme(content)
  return [avis, statut === 'accepte' && ordre && creneauDeLOrdre(ordre, isPt)].filter(Boolean).join(POINT)
}

const DEVIS_SIGNE = /^✅ Devis signé(?: N°(.+))?$/u
/** Message que le serveur recopie en français quand le client signe un devis ; vide pour tout autre texte. */
export function devisSigne(texte: string, isPt: boolean): string {
  const lu = DEVIS_SIGNE.exec(texte)
  if (!lu) return ''
  const mots = isPt ? 'Orçamento assinado' : `Devis signé${INSECABLE}`
  return lu[1] ? `${mots}: ${lu[1]}` : mots.trim()
}

export function apercuDe({ id, last_message_preview: brut }: Conversation, ordres: readonly Ordre[], isPt: boolean): Apercu {
  const texte = brut?.trim() ?? ''
  if (texte === ORDRE) {
    const dernier = ordres.filter(({ conversationId }) => conversationId === id)
      .reduce<Ordre | undefined>((recent, un) => (recent && (recent.recu?.getTime() ?? 0) >= (un.recu?.getTime() ?? 0) ? recent : un), undefined)
    return { icone: ClipboardList, ordre: true, texte: dernier?.titre ?? (isPt ? 'Ordem de serviço' : 'Ordre de service') }
  }
  if (PHOTOS.has(texte)) return { icone: Camera, texte: isPt ? 'Fotografia' : 'Photo' }
  if (VOCAUX.has(texte)) return { icone: Mic, texte: isPt ? 'Mensagem de voz' : 'Message vocal' }
  if (DOCUMENT.test(texte)) return { icone: FileText, texte: sansPictogramme(texte) }
  return { texte: sansPictogramme(texte) }
}
