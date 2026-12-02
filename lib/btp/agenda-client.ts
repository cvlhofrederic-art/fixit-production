/**
 * Agendas BTP (29/11/2026) — appels de /api/btp/agenda depuis le navigateur, et messages d'échec traduits.
 * Après chaque écriture réussie, l'événement EVENEMENT_AGENDA_MODIFIE prévient les rappels (RappelsAgendaBtp) de
 * relire l'agenda.
 */

import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { AgendaEcran, AgendaSaisi, ContexteAgenda, EvenementEcran, StatutEvenement } from '@/lib/btp/agenda-regles'

export const EVENEMENT_AGENDA_MODIFIE = 'vitfix:agenda-btp-modifie'

export type ResultatAgenda<T> = { ok: true; valeur: T } | { ok: false; code: string }

/** Champs d'un événement tels que le formulaire les envoie (le serveur les valide de nouveau). */
export interface EvenementAEnvoyer {
  agendaId: string | null
  type: EvenementEcran['type']
  titre: string
  date: string
  journeeEntiere: boolean
  heureDebut: string | null
  heureFin: string | null
  interlocuteur: string | null
  telephone: string | null
  adresse: string | null
  chantierId: string | null
  notes: string | null
  rappelMinutes: number | null
  statut: StatutEvenement
}

async function lireCode(reponse: Response): Promise<string> {
  try {
    const corps = await reponse.json() as { error?: unknown }
    return typeof corps.error === 'string' ? corps.error : `http_${reponse.status}`
  } catch {
    return `http_${reponse.status}`
  }
}

export async function lireAgenda(du: string, au: string): Promise<ResultatAgenda<ContexteAgenda>> {
  try {
    const r = await fetchAuthentifie(`/api/btp/agenda?du=${encodeURIComponent(du)}&au=${encodeURIComponent(au)}`, { cache: 'no-store' })
    if (!r.ok) return { ok: false, code: await lireCode(r) }
    return { ok: true, valeur: await r.json() as ContexteAgenda }
  } catch (err) {
    console.warn('[agenda] lecture impossible :', err instanceof Error ? err.message : err)
    return { ok: false, code: 'reseau' }
  }
}

async function envoyer<T>(corps: Record<string, unknown>, cle: string): Promise<ResultatAgenda<T>> {
  try {
    const r = await fetchAuthentifie('/api/btp/agenda', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    })
    if (!r.ok) return { ok: false, code: await lireCode(r) }
    const donnees = await r.json() as Record<string, unknown>
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENEMENT_AGENDA_MODIFIE))
    return { ok: true, valeur: donnees[cle] as T }
  } catch (err) {
    console.warn('[agenda] enregistrement impossible :', err instanceof Error ? err.message : err)
    return { ok: false, code: 'reseau' }
  }
}

export const creerEvenement = (evenement: EvenementAEnvoyer, isPt: boolean) =>
  envoyer<EvenementEcran>({ action: 'creer', evenement, isPt }, 'evenement')
export const modifierEvenement = (id: string, evenement: EvenementAEnvoyer) =>
  envoyer<EvenementEcran>({ action: 'modifier', id, evenement }, 'evenement')
export const changerStatutEvenement = (id: string, statut: StatutEvenement) =>
  envoyer<EvenementEcran>({ action: 'statut', id, statut }, 'evenement')
export const supprimerEvenement = (id: string) => envoyer<string>({ action: 'supprimer', id }, 'supprime')
export const creerAgenda = (agenda: AgendaSaisi) => envoyer<AgendaEcran>({ action: 'creer_agenda', agenda }, 'agenda')
export const modifierAgenda = (id: string, agenda: AgendaSaisi) => envoyer<AgendaEcran>({ action: 'modifier_agenda', id, agenda }, 'agenda')
export const retirerAgenda = (id: string) => envoyer<string>({ action: 'retirer_agenda', id }, 'retire')

const MESSAGES: Record<string, { fr: string; pt: string }> = {
  migration_requise: {
    fr: 'Les agendas ne sont pas encore activés : la base de données doit être mise à jour.',
    pt: 'As agendas ainda não estão ativadas: a base de dados tem de ser atualizada.',
  },
  lecture_seule: { fr: 'Vous pouvez consulter l’agenda, pas le modifier.', pt: 'Pode consultar a agenda, mas não alterá-la.' },
  acces_refuse: { fr: 'L’agenda ne vous est pas ouvert.', pt: 'A agenda não lhe está aberta.' },
  equipe_illisible: { fr: 'Vos droits n’ont pas pu être lus. Réessayez dans quelques instants.', pt: 'Não foi possível ler as suas permissões. Tente novamente dentro de instantes.' },
  chantier_inconnu: { fr: 'Ce chantier n’existe plus.', pt: 'Esta obra já não existe.' },
  agenda_inconnu: { fr: 'Cet agenda n’existe plus. Rechargez la page.', pt: 'Esta agenda já não existe. Recarregue a página.' },
  agenda_introuvable: { fr: 'Cet agenda n’existe plus. Rechargez la page.', pt: 'Esta agenda já não existe. Recarregue a página.' },
  evenement_introuvable: { fr: 'Ce rendez-vous n’existe plus. Rechargez la page.', pt: 'Esta marcação já não existe. Recarregue a página.' },
  trop_d_agendas: { fr: 'Nombre maximal d’agendas atteint.', pt: 'Número máximo de agendas atingido.' },
  'Données invalides': { fr: 'Vérifiez les champs du formulaire.', pt: 'Verifique os campos do formulário.' },
  reseau: { fr: 'Connexion impossible. Vérifiez le réseau et réessayez.', pt: 'Sem ligação. Verifique a rede e tente novamente.' },
}

export function messageAgenda(code: string, isPt: boolean): string {
  const m = MESSAGES[code]
  if (m) return isPt ? m.pt : m.fr
  return isPt ? 'Não foi possível guardar. Tente novamente.' : 'Enregistrement impossible. Réessayez.'
}
