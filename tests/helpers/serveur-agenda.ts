/** Serveur simulé de l'agenda de la société : garde ce qu'on lui écrit et le rend à la lecture suivante. */
import type { EvenementAEnvoyer, ResultatAgenda } from '@/lib/btp/agenda-client'
import type { AgendaEcran, AgendaSaisi, ContexteAgenda, EvenementEcran, JalonChantier, StatutEvenement } from '@/lib/btp/agenda-regles'

export const etat = {
  disponible: true,
  ecriture: true,
  agendas: [] as AgendaEcran[],
  evenements: [] as EvenementEcran[],
  chantiers: [] as JalonChantier[],
  /** Code d'une lecture qui échoue, d'après sa période ; rien : elle réussit. */
  panne: (_du: string, _au: string): string | null => null,
  /** Refus des écritures. */
  refus: null as string | null,
  /** Retient la réponse aux écritures. */
  attente: null as Promise<void> | null,
  lectures: [] as string[],
  gestes: [] as unknown[][],
}

export const evenement = (id: string, plus: Partial<EvenementEcran> = {}): EvenementEcran => ({
  id, agendaId: 'a-1', type: 'reunion', titre: `Rendez-vous ${id}`, date: '2026-12-02', journeeEntiere: false, heureDebut: '10:00', heureFin: '11:00',
  interlocuteur: null, telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: null, statut: 'prevu', ...plus,
})

async function lireAgenda(du: string, au: string): Promise<ResultatAgenda<ContexteAgenda>> {
  etat.lectures.push(`${du} ${au}`)
  const code = etat.panne(du, au)
  if (code) return { ok: false, code }
  const { disponible, ecriture, agendas, evenements, chantiers } = etat
  return { ok: true, valeur: { disponible, ecriture, agendas, evenements: evenements.filter(({ date }) => date >= du && date <= au), chantiers } }
}

async function ecrire<T>(geste: unknown[], appliquer: () => T): Promise<ResultatAgenda<T>> {
  etat.gestes.push(geste)
  await etat.attente
  return etat.refus ? { ok: false, code: etat.refus } : { ok: true, valeur: appliquer() }
}

const remplacer = <T extends { id: string }>(liste: T[], id: string, plus: Partial<T>): T[] => liste.map((un) => (un.id === id ? { ...un, ...plus } : un))

/** Module `@/lib/btp/agenda-client`, dont seuls les appels au serveur sont simulés. */
export const clientSimule = (vrai: object) => ({
  ...vrai, lireAgenda,
  creerEvenement: (e: EvenementAEnvoyer) => ecrire(['creer', e], () => { etat.evenements = [...etat.evenements, { ...e, id: `neuf-${etat.gestes.length}`, agendaId: e.agendaId ?? 'a-neuf' }] }),
  modifierEvenement: (id: string, e: EvenementAEnvoyer) => ecrire(['modifier', id, e], () => { etat.evenements = remplacer(etat.evenements, id, { ...e, agendaId: e.agendaId ?? 'a-1' }) }),
  changerStatutEvenement: (id: string, statut: StatutEvenement) => ecrire(['statut', id, statut], () => { etat.evenements = remplacer(etat.evenements, id, { statut }) }),
  supprimerEvenement: (id: string) => ecrire(['supprimer', id], () => { etat.evenements = etat.evenements.filter((un) => un.id !== id) }),
  creerAgenda: (a: AgendaSaisi) => ecrire(['creer agenda', a], () => { etat.agendas = [...etat.agendas, { ...a, id: `agenda-${etat.gestes.length}`, position: etat.agendas.length }] }),
  modifierAgenda: (id: string, a: AgendaSaisi) => ecrire(['modifier agenda', id, a], () => { etat.agendas = remplacer(etat.agendas, id, a) }),
  retirerAgenda: (id: string) => ecrire(['retirer agenda', id], () => { etat.agendas = etat.agendas.filter((un) => un.id !== id) }),
})
