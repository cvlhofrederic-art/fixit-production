// lib/coproprietaire/invitation.ts
//
// Invitation d'un résident (propriétaire ou locataire d'un lot) à ouvrir son espace, côté serveur (23/12/2026).
// Le syndic l'envoie depuis son écran Extranet (POST /api/syndic/coproprios/[id]/acces) ; le résident l'accepte sur
// /{fr|pt}/coproprietaire/invitation/ (/api/coproprietaire/invitation) : il choisit son mot de passe, ou tape celui du
// compte qu'il a déjà, et entre aussitôt. L'accès et le rôle ne sont donnés qu'à ce moment-là.
//
// Avant, c'était l'invitation de Supabase Auth (inviteUserByEmail), sans issue : son lien rend la session dans l'ancre de
// l'adresse, que le client du navigateur (PKCE) refuse, et le compte n'avait pas de mot de passe.
//
// Lien : `<fiche>.<p|l>.<fin de validité, en secondes>.<signature>`, sans table ni donnée personnelle. La signature couvre
// aussi le cabinet et l'e-mail de la fiche : un e-mail changé annule les liens envoyés à l'ancien.
//
// Colonnes invitation_portail_expire_le et invitation_portail_locataire_expire_le (migration 20261223) : facultatives,
// reconnues à leur présence dans la fiche lue (select('*')). Elles gardent « Invitation envoyée » à l'écran du syndic, et
// un lien déjà utilisé ne rouvre pas un accès fermé depuis. Sans elles, l'invitation marche de la même façon.

import { supabaseAdmin } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { templateInvitationResident } from '@/lib/email'
import { emailNormalise, type FicheCoproprio } from '@/lib/coproprietaire/acces'
import type { RoleOccupant } from '@/lib/coproprietaire/types'
import { contenuSigne, signerContenu } from '@/lib/equipe/lien-invitation'
import { envoyerEmailInvitation, trouverCompteParEmail } from '@/lib/equipe/invitation-serveur'
import { defautsMotDePasseNeuf } from '@/lib/equipe/mot-de-passe-invitation'
import { verifierMotDePasseDuCompte } from '@/lib/equipe/session-invite'
import { strictEmail } from '@/lib/validation'

const JOURNAL = '[RESIDENT_INVITE]'
const VALIDITE_S = 7 * 24 * 60 * 60

/** Rôle donné et colonnes de la fiche, selon l'occupant invité. */
const OCCUPANTS = {
  proprietaire: {
    code: 'p',
    role: 'coproprio',
    prenom: 'prenom_proprietaire',
    nom: 'nom_proprietaire',
    email: 'email_proprietaire',
    acces: 'acces_portail',
    invitation: 'invitation_portail_expire_le',
  },
  locataire: {
    code: 'l',
    role: 'locataire',
    prenom: 'prenom_locataire',
    nom: 'nom_locataire',
    email: 'email_locataire',
    acces: 'acces_portail_locataire',
    invitation: 'invitation_portail_locataire_expire_le',
  },
} as const satisfies Record<RoleOccupant, Record<string, string>>

/** Réponse à renvoyer telle quelle par la route. */
export interface Reponse {
  status: number
  corps: Record<string, unknown>
}

const refus = (status: number, error: string): Reponse => ({ status, corps: { error } })

/** Invitation désignée par un lien encore valable. */
export interface Invitation {
  fiche: FicheCoproprio
  occupant: RoleOccupant
  email: string
  nom: string
}

function resident(fiche: FicheCoproprio, occupant: RoleOccupant): Invitation {
  const c = OCCUPANTS[occupant]
  return {
    fiche,
    occupant,
    email: emailNormalise(fiche[c.email]),
    nom: [fiche[c.prenom], fiche[c.nom]].filter(Boolean).join(' ').trim(),
  }
}

// ── Compte du résident ───────────────────────────────────────────────────────

type CompteResident =
  | { etat: 'aucun' }
  | { etat: 'illisible' }
  /** Compte d'un autre espace (syndic, artisan, client confirmé, admin…) : jamais converti. */
  | { etat: 'autre_espace' }
  /** Adresse jamais confirmée : personne n'a prouvé que ce compte était à lui, et il n'a jamais pu servir. */
  | { etat: 'jamais_confirme'; id: string; appMetadata: Record<string, unknown>; userMetadata: Record<string, unknown> }
  | { etat: 'existant'; id: string; appMetadata: Record<string, unknown> }

export async function compteDuResident(email: string): Promise<CompteResident> {
  const compte = await trouverCompteParEmail(email)
  if (compte === 'erreur') return { etat: 'illisible' }
  if (!compte) return { etat: 'aucun' }
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(compte.id)
  if (error || !data?.user) return { etat: 'illisible' }
  const { app_metadata, user_metadata, email_confirmed_at } = data.user
  const appMetadata: Record<string, unknown> = app_metadata ?? {}
  const etat = email_confirmed_at ? 'existant' : 'jamais_confirme'
  // Le rôle d'un artisan peut n'être que dans user_metadata (middleware.ts) : modifiable par son titulaire, il ne sert
  // ici qu'à refuser. Un compte client jamais confirmé n'a jamais servi : il peut devenir celui du résident.
  const role = appMetadata.role || user_metadata?.role || ''
  const admis = ['', 'coproprio', 'locataire', ...(etat === 'jamais_confirme' ? ['client'] : [])]
  return admis.includes(role) ? { etat, id: compte.id, appMetadata, userMetadata: user_metadata ?? {} } : { etat: 'autre_espace' }
}

/** Nom du cabinet présenté au résident ; vide s'il n'en a pas (les textes disent alors « votre syndic »). */
export async function nomDuCabinet(cabinetId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from('syndic_cabinets').select('nom').or(`id.eq.${cabinetId},user_id.eq.${cabinetId}`).limit(1)
  if (error) logger.error(`${JOURNAL} nom du cabinet illisible:`, error)
  const nom = (data as { nom: string | null }[] | null)?.[0]?.nom?.trim()
  if (nom) return nom
  const { data: compte } = await supabaseAdmin.auth.admin.getUserById(cabinetId)
  const meta = compte?.user?.user_metadata
  const noms: unknown[] = [meta?.cabinet_name, meta?.company_name, meta?.full_name]
  return noms.find((n): n is string => typeof n === 'string' && n.trim() !== '')?.trim() ?? ''
}

// ── Lien ─────────────────────────────────────────────────────────────────────

const FORMAT_JETON = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([pl])\.(\d{10})\.([0-9a-f]{64})$/

const contenuDuLien = ({ fiche, occupant, email }: Invitation, finS: number) =>
  ['v1', 'residents', fiche.id, fiche.cabinet_id, occupant, email, finS]

export type LectureInvitation =
  | { ok: true; invitation: Invitation }
  | { ok: false; status: 404 | 409 | 410 | 500; code: 'invalide' | 'deja_utilisee' | 'expiree' | 'erreur' }

/**
 * Invitation désignée par le jeton d'un lien. 404 générique si le lien est mal formé, inconnu, ou ne correspond plus à la
 * fiche ; 409 si l'accès est déjà ouvert, 410 si le lien a plus de 7 jours.
 */
export async function lireInvitation(jeton: string): Promise<LectureInvitation> {
  const parties = FORMAT_JETON.exec(jeton)
  if (!parties) return { ok: false, status: 404, code: 'invalide' }
  const [, ficheId, code, fin, signature] = parties
  const occupant: RoleOccupant = code === 'p' ? 'proprietaire' : 'locataire'

  const { data, error } = await supabaseAdmin.from('syndic_coproprios').select('*').eq('id', ficheId).maybeSingle()
  if (error) {
    logger.error(`${JOURNAL} lecture de la fiche échouée:`, error)
    return { ok: false, status: 500, code: 'erreur' }
  }
  if (!data) return { ok: false, status: 404, code: 'invalide' }
  const invitation = resident(data as FicheCoproprio, occupant)
  const { fiche } = invitation
  if (!(await contenuSigne(contenuDuLien(invitation, Number(fin)), signature))) return { ok: false, status: 404, code: 'invalide' }

  const c = OCCUPANTS[occupant]
  if (fiche[c.acces] === true) return { ok: false, status: 409, code: 'deja_utilisee' }
  if (Number(fin) * 1000 <= Date.now()) return { ok: false, status: 410, code: 'expiree' }
  // Accès fermé par le syndic depuis l'acceptation : ce lien ne le rouvre pas, il en faut un nouveau.
  if (c.invitation in fiche && !fiche[c.invitation]) return { ok: false, status: 404, code: 'invalide' }
  return { ok: true, invitation }
}

// ── Envoi par le syndic ──────────────────────────────────────────────────────

/** Fin de validité de l'invitation, notée sur la fiche quand la colonne existe ; faux si l'écriture a échoué. */
async function noterInvitation({ fiche, occupant }: Invitation, expireLe: string | null): Promise<boolean> {
  const colonne = OCCUPANTS[occupant].invitation
  if (!(colonne in fiche)) return true
  const { error } = await supabaseAdmin
    .from('syndic_coproprios')
    .update({ [colonne]: expireLe })
    .eq('id', fiche.id)
    .eq('cabinet_id', fiche.cabinet_id)
  if (error) logger.error(`${JOURNAL} invitation non notée sur la fiche ${fiche.id}:`, error)
  return !error
}

/** Envoie, ou renvoie, l'invitation de l'occupant d'un lot. Rien d'autre ne change : ni compte, ni rôle, ni accès. */
export async function inviterResident(fiche: FicheCoproprio, occupant: RoleOccupant, langue: 'fr' | 'pt'): Promise<Reponse> {
  const c = OCCUPANTS[occupant]
  const invitation = resident(fiche, occupant)
  const { email, nom } = invitation
  if (!email) return refus(400, 'email_manquant')
  if (!strictEmail.safeParse(email).success) return refus(400, 'email_invalide')
  // Colonne du locataire absente (migration 20261017 non appliquée) : son accès ne pourrait pas être ouvert.
  if (!(c.acces in fiche)) return refus(409, 'migration_requise')
  if (fiche[c.acces] === true) return refus(409, 'deja_actif')
  const compte = await compteDuResident(email)
  if (compte.etat === 'illisible') return refus(500, 'compte_illisible')
  if (compte.etat === 'autre_espace') return refus(409, 'compte_autre_role')

  const finS = Math.floor(Date.now() / 1000) + VALIDITE_S
  const jeton = `${fiche.id}.${c.code}.${finS}.${await signerContenu(contenuDuLien(invitation, finS))}`
  const modele = templateInvitationResident({
    residentName: nom,
    cabinetName: await nomDuCabinet(fiche.cabinet_id),
    buildingName: fiche.immeuble ?? '',
    inviteUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'https://vitfix.io'}/${langue}/coproprietaire/invitation/?token=${jeton}`,
    locale: langue,
  })

  // Notée avant l'envoi : un lien dont l'invitation n'est pas notée est refusé. Si l'e-mail ne part pas, l'état d'avant
  // est remis : l'écran n'annonce jamais une invitation qui n'est pas partie.
  if (!(await noterInvitation(invitation, new Date(finS * 1000).toISOString()))) return refus(500, 'db_update_failed')
  if (!(await envoyerEmailInvitation(email, modele, [{ name: 'type', value: 'resident_invite' }], JOURNAL))) {
    await noterInvitation(invitation, fiche[c.invitation] ?? null)
    return refus(502, 'email_non_envoye')
  }
  return { status: 200, corps: { ok: true, email } }
}

// ── Acceptation par le résident ──────────────────────────────────────────────

/** Un propriétaire invité comme locataire d'un autre lot reste propriétaire : il perdrait sinon ses propres lots. */
const roleAccorde = (actuel: unknown, occupant: RoleOccupant) => actuel === 'coproprio' ? 'coproprio' : OCCUPANTS[occupant].role

/**
 * Adresse sans compte, ou au compte jamais confirmé : le mot de passe choisi devient le sien. Le lien n'a été remis qu'à
 * cette boîte mail, l'adresse est donc confirmée.
 */
async function ouvrirCompte(
  compte: Extract<CompteResident, { etat: 'aucun' | 'jamais_confirme' }>,
  { email, nom, occupant }: Invitation,
  motDePasse: string,
): Promise<Reponse | null> {
  if (defautsMotDePasseNeuf(motDePasse).length > 0) return refus(400, 'mot_de_passe_refuse')
  const connexion = { password: motDePasse, email_confirm: true }
  const identite = nom ? { full_name: nom } : {}
  const { error } = compte.etat === 'aucun'
    ? await supabaseAdmin.auth.admin.createUser({
      ...connexion,
      email,
      app_metadata: { role: OCCUPANTS[occupant].role },
      user_metadata: identite,
    })
    : await supabaseAdmin.auth.admin.updateUserById(compte.id, {
      ...connexion,
      app_metadata: { ...compte.appMetadata, role: roleAccorde(compte.appMetadata.role, occupant) },
      // Nom, téléphone, adresse… peut-être écrits par quelqu'un d'autre : Supabase Auth retire une clé mise à null.
      user_metadata: { ...Object.fromEntries(Object.keys(compte.userMetadata).map((cle) => [cle, null])), ...identite },
    })
  if (!error) return null
  // Refus de Supabase Auth : politique du projet (weak_password), ou plus de 72 caractères (validation_failed).
  if (error.code === 'weak_password' || error.code === 'validation_failed') return refus(400, 'mot_de_passe_refuse')
  logger.error(`${JOURNAL} ouverture du compte impossible:`, error)
  return refus(500, 'erreur')
}

/** Compte existant : son mot de passe prouve qu'il est au résident, puis il reçoit le rôle s'il ne l'a pas. */
async function rattacherCompte(
  { id, appMetadata }: Extract<CompteResident, { etat: 'existant' }>,
  { email, occupant }: Invitation,
  motDePasse: string,
): Promise<Reponse | null> {
  const verdict = await verifierMotDePasseDuCompte(email, motDePasse)
  if (verdict === 'refuse') return refus(401, 'mot_de_passe_incorrect')
  if (verdict !== 'valide') return refus(503, 'erreur')

  const role = roleAccorde(appMetadata.role, occupant)
  if (appMetadata.role === role) return null
  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { app_metadata: { ...appMetadata, role } })
  if (!error) return null
  logger.error(`${JOURNAL} attribution du rôle échouée:`, error)
  return refus(500, 'erreur')
}

/**
 * Accepte une invitation lue par lireInvitation. Un échec en chemin se rejoue avec le même mot de passe : le compte créé
 * est alors reconnu et vérifié, puis l'accès est ouvert.
 */
export async function accepterInvitation(invitation: Invitation, motDePasse: string): Promise<Reponse> {
  const { fiche, occupant, email } = invitation
  const c = OCCUPANTS[occupant]
  const compte = await compteDuResident(email)
  if (compte.etat === 'illisible') return refus(503, 'erreur')
  if (compte.etat === 'autre_espace') return refus(409, 'autre_espace')

  const echec = compte.etat === 'existant'
    ? await rattacherCompte(compte, invitation, motDePasse)
    : await ouvrirCompte(compte, invitation, motDePasse)
  if (echec) return echec

  const { error } = await supabaseAdmin
    .from('syndic_coproprios')
    .update({ [c.acces]: true, ...(c.invitation in fiche ? { [c.invitation]: null } : {}) })
    .eq('id', fiche.id)
    .eq('cabinet_id', fiche.cabinet_id)
  if (error) {
    logger.error(`${JOURNAL} accès non ouvert sur la fiche ${fiche.id}:`, error)
    return refus(500, 'erreur')
  }
  logger.info(`${JOURNAL} espace ouvert`, { cabinetId: fiche.cabinet_id, coproprioId: fiche.id, occupant })
  return { status: 200, corps: { ok: true } }
}
