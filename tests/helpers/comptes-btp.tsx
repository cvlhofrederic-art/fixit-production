/**
 * Écran Comptes utilisateurs, actuel ou final, monté avec sa vraie logique : seul le réseau est simulé, par un petit
 * serveur qui garde les comptes et les fiches de l'équipe. L'appelant simule `sonner` et `@/lib/supabase`.
 */
import { act, fireEvent, screen } from '@testing-library/react'
import { vi } from 'vitest'

type Ligne = Record<string, unknown>
interface Envoi { methode: string; membre?: string; corps?: Ligne }

/** Compte accepté et actif, sans dernière connexion : le logiciel ne l'enregistre pas. */
export const compteDe = (id: string, nom: string, role: string, autres: Ligne = {}): Ligne => ({
  id, email: `${id}@exemplo.example`, full_name: nom, phone: '', role, job_title: null, assigned_chantiers: [], invite_sent_at: '2026-12-01T09:00:00Z',
  accepted_at: '2026-12-02T09:00:00Z', last_login_at: null, is_active: true, created_at: '2026-12-01T09:00:00Z', permission_overrides: [], ...autres,
})
/** Fiche de l'écran Équipes, reliée au compte par l'adresse e-mail. */
export const ficheDe = (id: string, contrat: string | null, autres: Ligne = {}): Ligne => ({
  id: `fiche-${id}`, prenom: 'Fiche', nom: id, email: `${id}@exemplo.example`, type_contrat: contrat, type_compte: 'ouvrier', actif: true, ...autres,
})

const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })

export const serveur = {
  comptes: [] as unknown,
  fiches: [] as unknown[],
  /** Réponse des lectures à la place de la liste des comptes. */
  panne: undefined as { status: number; corps: Ligne } | undefined,
  /** Lecture des fiches de l'équipe refusée. */
  fichesEnPanne: false,
  /** Réponse aux écritures ; sans elle, le serveur les applique. */
  refus: undefined as { status: number; corps: Ligne } | undefined,
  /** L'e-mail d'invitation ne part pas. */
  emailPerdu: false,
  /** Plus de réseau : toute demande lève une erreur. */
  coupe: false,
  /** Nombre de lectures de la liste. */
  lectures: 0,
  /** Écritures reçues. */
  envois: [] as Envoi[],
  /** Les écritures attendent cette promesse. */
  attente: undefined as Promise<void> | undefined,
}
/** Compte connecté, tel que la session le donne ; `societe` : celle d'un autre compte, où il a été invité. */
export const session = { jeton: 'jeton-essai' as string | null, email: 'titular@exemplo.example', societe: undefined as string | undefined }
export const lireLaSession = async () => {
  const user = { id: 'compte-connecte', email: session.email, app_metadata: { company_id: session.societe } }
  return { data: { session: session.jeton ? { access_token: session.jeton, user } : null } }
}

function appliquer({ methode, membre, corps = {} }: Envoi): Response {
  const comptes = serveur.comptes as Ligne[]
  if (methode === 'DELETE') serveur.comptes = comptes.filter((compte) => compte.id !== membre)
  if (methode === 'PATCH') {
    const { member_id: id, permissions, ...reste } = corps
    serveur.comptes = comptes.map((compte) => (compte.id === id ? { ...compte, ...reste, ...(permissions ? { permission_overrides: permissions } : {}) } : compte))
  }
  if (methode !== 'POST') return reponse({ success: true })
  const { memberRole, ...fiche } = corps
  const neuf = compteDe('neuf', String(fiche.full_name), String(memberRole), { ...fiche, email: String(fiche.email).trim().toLowerCase(), accepted_at: null })
  serveur.comptes = [...comptes, neuf]
  return reponse({ member: neuf, email_sent: !serveur.emailPerdu, message: 'Texte du serveur, en français' })
}

async function repondre(adresse: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (serveur.coupe) throw new Error('reseau')
  const url = new URL(String(adresse), 'http://essai.test')
  const methode = init?.method ?? 'GET'
  if (url.pathname === '/api/btp') {
    return serveur.fichesEnPanne ? reponse({}, 503) : reponse({ [url.searchParams.get('table') ?? '']: serveur.fiches, plafondsAtteints: {} })
  }
  if (url.pathname !== '/api/pro/team') return reponse({})
  if (methode === 'GET') {
    serveur.lectures += 1
    return serveur.panne ? reponse(serveur.panne.corps, serveur.panne.status) : reponse({ members: serveur.comptes })
  }
  const envoi: Envoi = { methode, ...(url.searchParams.has('member_id') ? { membre: url.searchParams.get('member_id')! } : {}), ...(init?.body ? { corps: JSON.parse(String(init.body)) as Ligne } : {}) }
  serveur.envois.push(envoi)
  await serveur.attente
  return serveur.refus ? reponse(serveur.refus.corps, serveur.refus.status) : appliquer(envoi)
}

/** Mémoire de la liste, gardée 30 secondes par l'écran. */
export const memoire = () => (window as unknown as { __team_members_cache?: { data: unknown; at: number } }).__team_members_cache

/** À appeler avant chaque essai, le 23 décembre 2026 à 15 h. */
export function demarrerLeServeur(): void {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 15) })
  delete (window as { __team_members_cache?: unknown }).__team_members_cache
  Object.assign(serveur, { comptes: [], fiches: [], panne: undefined, fichesEnPanne: false, refus: undefined, emailPerdu: false, coupe: false, lectures: 0, envois: [], attente: undefined })
  Object.assign(session, { jeton: 'jeton-essai', email: 'titular@exemplo.example', societe: undefined })
  vi.stubGlobal('fetch', vi.fn(repondre))
}

export const attendre = (duree = 0) => act(async () => { await vi.advanceTimersByTimeAsync(duree) })
export const cliquer = async (cible: string | RegExp | Element) => {
  fireEvent.click(cible instanceof Element ? cible : screen.getByRole('button', { name: cible }))
  await attendre()
}
