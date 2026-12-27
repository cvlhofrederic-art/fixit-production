// Accès d'un compte aux contas de sa société (lib/btp/contas.ts). Module serveur : client service role, jamais importé
// par un composant.
//
//   gestion (module `contas` en Complet : compte de la société, co-gérant, secrétaire, comptable, ou tout employé à qui
//            le gérant l'a ouvert) : toutes les contas de la société ; enregistre une conta au nom d'un employé ; marque
//            une conta remboursée ; modifie et retire toute conta.
//   employé (module `contas` en Lecture, le défaut des salariés de terrain) : ses contas — enregistrées par lui, ou par
//            le bureau au nom de SA fiche (reliée à son compte par l'adresse e-mail, membreDuCompte, la règle du
//            pointage) ; il en ajoute, corrige et retire les siennes tant qu'elles ne sont pas remboursées.
// Tout autre compte : 403. Droits illisibles (panne) : 503 « réessayez », jamais « aucune conta ».

import { NextResponse } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getUserRole } from '@/lib/auth-helpers'
import { logger } from '@/lib/logger'
import { validateNif } from '@/lib/nif-pt'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import { lirePerimetreBtp, niveauSur } from '@/lib/btp/perimetre-compte'
import { refusDuPerimetre, reponseRefusPerimetre } from '@/lib/btp/titulaire-documents'
import { membreDuCompte } from '@/lib/btp/pointage-regles'
import { membreEspace, type MembreEspace } from '@/lib/btp/documents-salaries-serveur'
import {
  CODES_TABLE_ABSENTE,
  SEAU_CONTAS,
  TABLE_CONTAS,
  TABLE_FICHIERS_CONTAS,
  cheminDeLaConta,
  contaPourEcran,
  estChantierOuvert,
  estUuidConta,
  type ContaEcran,
  type LigneConta,
  type LigneFichierConta,
} from '@/lib/btp/contas'

export { CODES_TABLE_ABSENTE }

export const SANS_CACHE = { 'Cache-Control': 'private, no-store' } as const

export const refusContas = (status: number, error: string): NextResponse =>
  NextResponse.json({ error }, { status, headers: SANS_CACHE })

/** Journalise une erreur serveur sans détail personnel et rend la réponse générique. */
export function erreurContas(contexte: string, err: unknown): NextResponse {
  logger.error(`[btp/contas] ${contexte}`, { error: err instanceof Error ? err.message : String(err) })
  return refusContas(500, 'erreur_serveur')
}

/**
 * Envoi annoncé plus lourd que la limite : refusé avant formData() et ses copies. Sur Cloudflare, OpenNext a déjà lu le
 * corps en mémoire à ce stade : c'est la petitesse de la limite (un fichier plein) qui protège les 128 Mo d'un Worker,
 * ce refus n'en évite que les copies. Sans en-tête Content-Length (envoi par morceaux), chaque fichier reste contrôlé.
 */
export function refusTailleEnvoi(request: Request, limite: number): NextResponse | null {
  const annonce = Number(request.headers.get('content-length'))
  return Number.isFinite(annonce) && annonce > limite ? refusContas(413, 'envoi_trop_lourd') : null
}

/** Lecture ou écriture refusée parce que la table n'existe pas encore. */
export class MigrationRequise extends Error {
  constructor() {
    super('migration 20261204c non appliquée')
  }
}

export const tableAbsente = (error: { code?: unknown } | null | undefined): boolean =>
  !!error && CODES_TABLE_ABSENTE.has(String(error.code))

/**
 * Écriture de nif_empresa refusée parce que la colonne n'existe pas encore (migration 20261206c) : PostgREST la dit
 * inconnue (PGRST204 à l'écriture, 42703 en base). Seule une case décochée l'écrit (la colonne vaut vrai par défaut).
 */
export const colonneNifAbsente = (error: { code?: unknown; message?: unknown } | null | undefined): boolean =>
  !!error && ['PGRST204', '42703'].includes(String(error.code)) && String(error.message ?? '').includes('nif_empresa')

/**
 * NIF (NIPC) de la société, rappelé à qui saisit une conta pour le donner en caisse : celui de sa fiche (colonne
 * siret, où le formulaire BTP range le NIPC), seulement pour une fiche portugaise (paysFicheBtp, comme le pays de
 * l'IVA des contas d'obra) et un NIF valide ; null sinon (société française, dont un SIREN de 9 chiffres peut passer
 * le contrôle modulo 11 ; fiche absente ou en double ; lecture en erreur : la case reste, sans numéro).
 * Exception voulue à « ni SIRET ou NIPC » pour l'ouvrier (lib/btp/titulaire-documents.ts) : sans ce numéro, il ne
 * peut pas demander en caisse la fatura qui rend l'IVA déductible.
 */
export async function lireNifSociete(societeId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.from('profiles_artisan').select('siret, language').eq('user_id', societeId).limit(2)
  if (error) {
    logger.warn('[btp/contas] NIF de la société illisible', { code: error.code })
    return null
  }
  const fiches = (data ?? []) as Array<{ siret?: unknown; language?: unknown }>
  if (fiches.length !== 1 || paysFicheBtp(fiches[0]) !== 'PT') return null
  const nif = String(fiches[0].siret ?? '').replace(/\D/g, '')
  return validateNif(nif) ? nif : null
}

export interface AccesContas {
  user: User
  societeId: string
  /** Complet sur le module : toutes les contas de la société. */
  gestion: boolean
}

/** Société et niveau du compte ; une réponse de refus s'il n'a rien à voir ici. */
export async function lireAccesContas(user: User): Promise<AccesContas | NextResponse> {
  if (getUserRole(user) !== 'pro_societe') return refusContas(403, 'reserve_btp')
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  const refusPerimetre = refusDuPerimetre(user, perimetre)
  if (refusPerimetre) return reponseRefusPerimetre(refusPerimetre)
  const niveau = niveauSur(perimetre, 'contas')
  if (niveau === 'NONE') return refusContas(403, 'acces_refuse')
  return { user, societeId: perimetre.societeId, gestion: niveau === 'FULL' }
}

/** Fiches employé de la société (liste blanche de membreEspace : jamais un salaire). */
export async function lireMembres(societeId: string): Promise<MembreEspace[]> {
  const { data, error } = await supabaseAdmin.from('membres_btp').select('*').eq('owner_id', societeId).limit(500)
  if (error) throw new Error(`fiches employé illisibles : ${error.message}`)
  return ((data ?? []) as Record<string, unknown>[]).map(membreEspace)
}

/** Fiche du compte connecté (un sous-compte relié par son adresse e-mail à une seule fiche active), ou null. */
export function ficheDuCompte(acces: AccesContas, membres: readonly MembreEspace[]): MembreEspace | null {
  if (acces.societeId === acces.user.id) return null
  const resolution = membreDuCompte(membres, acces.user.email)
  return resolution.statut === 'relie' ? (resolution.membre as MembreEspace) : null
}

/** Prénom et nom de la fiche, 120 caractères au plus (la base refuse au-delà). */
export const nomDeLaFiche = (m: Pick<MembreEspace, 'prenom' | 'nom'>): string =>
  [m.prenom, m.nom].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120).trim()

/** Nom de la personne qui a fait la dépense, quand ce n'est pas une fiche employé : le compte connecté. */
export function nomDuCompte(user: User): string {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  for (const cle of ['full_name', 'name', 'company_name']) {
    const valeur = meta[cle]
    if (typeof valeur === 'string' && valeur.trim()) return valeur.trim().slice(0, 120)
  }
  const email = typeof user.email === 'string' ? user.email.split('@')[0] : ''
  return email.slice(0, 120) || 'Vitfix'
}

/** Les contas que ce compte voit : toute la société (gestion), sinon les siennes et celles de sa fiche. */
export function filtreVisibilite(acces: AccesContas, fiche: MembreEspace | null): string | null {
  if (acces.gestion) return null
  // Identifiants vérifiés : rien d'autre qu'un uuid n'entre dans le filtre PostgREST.
  if (!estUuidConta(acces.user.id)) throw new Error('identifiant de compte invalide')
  return fiche && estUuidConta(fiche.id) ? `auteur_id.eq.${acces.user.id},membre_id.eq.${fiche.id}` : `auteur_id.eq.${acces.user.id}`
}

export function peutVoir(acces: AccesContas, fiche: MembreEspace | null, ligne: Pick<LigneConta, 'auteur_id' | 'membre_id'>): boolean {
  return acces.gestion || ligne.auteur_id === acces.user.id || (!!fiche && ligne.membre_id === fiche.id)
}

/** La gestion modifie toute conta ; un employé, celles qu'il a enregistrées, tant qu'elles ne sont pas remboursées. */
export function peutModifier(acces: AccesContas, ligne: Pick<LigneConta, 'auteur_id' | 'rembourse_le'>): boolean {
  return acces.gestion || (ligne.auteur_id === acces.user.id && !ligne.rembourse_le)
}

/**
 * Retirer la conta ou l'un de ses justificatifs (décision du 06/12/2026, « méthode pro ») : jamais une conta remboursée,
 * pas même par la gestion — le remboursement payé garde sa trace et sa pièce. La gestion annule d'abord le remboursement,
 * puis retire. Hors remboursement, la règle de la modification.
 */
export function peutRetirer(acces: AccesContas, ligne: Pick<LigneConta, 'auteur_id' | 'rembourse_le'>): boolean {
  return !ligne.rembourse_le && peutModifier(acces, ligne)
}

/** Refus d'un retrait (conta ou justificatif) : remboursée (la gestion doit annuler le remboursement), ou d'un autre auteur. */
export function refusSiNonRetirable(acces: AccesContas, ligne: Pick<LigneConta, 'auteur_id' | 'rembourse_le'>, code: string): NextResponse | null {
  if (peutRetirer(acces, ligne)) return null
  if (ligne.rembourse_le && acces.gestion) return refusContas(409, 'rembourse_annuler_avant')
  return refusContas(403, ligne.rembourse_le ? 'deja_rembourse' : code)
}

/** Refus d'une écriture que ce compte ne peut pas faire sur la conta (remboursée, ou d'un autre auteur) ; sinon null. */
export function refusSiNonModifiable(acces: AccesContas, ligne: Pick<LigneConta, 'auteur_id' | 'rembourse_le'>, code: string): NextResponse | null {
  if (peutModifier(acces, ligne)) return null
  return refusContas(403, ligne.rembourse_le ? 'deja_rembourse' : code)
}

/**
 * Aucune ligne écrite : la conta a changé entre la lecture et l'écriture. Relue pour dire pourquoi : retirée entre-temps
 * (404), remboursée (409 `deja_rembourse` ; pour la gestion, selon ce qu'elle voulait faire), ou plus une avance de
 * l'employé pour « rembourser » (409 `rien_a_rembourser`).
 */
export async function refusConcurrent(acces: AccesContas, contaId: string, action: string): Promise<NextResponse> {
  if (!(await lireConta(acces.societeId, contaId))) return refusContas(404, 'introuvable')
  if (action === 'rembourser') return refusContas(409, 'rien_a_rembourser')
  if (action === 'passer_societe' && acces.gestion) return refusContas(409, 'rembourse_paye_societe')
  if (action === 'montant_fige' && acces.gestion) return refusContas(409, 'rembourse_montant_fige')
  return refusContas(409, acces.gestion && action === 'retirer' ? 'rembourse_annuler_avant' : 'deja_rembourse')
}

/**
 * Marque la conta comme modifiée avant d'écrire un de ses justificatifs. Pour un employé, la condition (sa conta, non
 * remboursée) porte sur cette écriture même : remboursée entre la lecture et l'ajout ou le retrait d'une photo, la conta
 * ne bouge plus. Rend null si le justificatif peut suivre, sinon le refus.
 */
export async function reserverEcriture(acces: AccesContas, contaId: string, retrait = false): Promise<NextResponse | null> {
  let requete = supabaseAdmin.from(TABLE_CONTAS).update({ updated_at: new Date().toISOString() })
    .eq('owner_id', acces.societeId).eq('id', contaId)
  if (!acces.gestion) requete = requete.eq('auteur_id', acces.user.id)
  // Retrait d'un justificatif : pour tous, la conta ne doit pas avoir été remboursée entre-temps (peutRetirer).
  if (!acces.gestion || retrait) requete = requete.is('rembourse_le', null)
  const { data, error } = await requete.select('id')
  if (error) throw new Error(`date de modification de la conta : ${error.message}`)
  if (data?.length) return null
  return refusConcurrent(acces, contaId, retrait ? 'retirer' : 'modifier')
}

/** Une conta de la société, ou null ; MigrationRequise si la table n'existe pas. */
export async function lireConta(societeId: string, id: string): Promise<LigneConta | null> {
  const { data, error } = await supabaseAdmin.from(TABLE_CONTAS).select('*').eq('owner_id', societeId).eq('id', id).maybeSingle()
  if (tableAbsente(error)) throw new MigrationRequise()
  if (error) throw new Error(`conta illisible : ${error.message}`)
  return (data as LigneConta | null) ?? null
}

const LOT = 100

/** Lignes lues par lots d'identifiants (une liste `in` trop longue dépasserait la taille d'une adresse). */
async function parLots<T>(ids: readonly string[], lire: (lot: string[]) => PromiseLike<{ data: unknown; error: { message: string; code?: unknown } | null }>): Promise<T[]> {
  const lignes: T[] = []
  for (let i = 0; i < ids.length; i += LOT) {
    const { data, error } = await lire(ids.slice(i, i + LOT))
    if (tableAbsente(error)) throw new MigrationRequise()
    if (error) throw new Error(error.message)
    lignes.push(...((data ?? []) as T[]))
  }
  return lignes
}

/** Justificatifs des contas, par conta, dans l'ordre d'envoi. */
export async function lireFichiers(societeId: string, contaIds: readonly string[]): Promise<Map<string, LigneFichierConta[]>> {
  const lignes = await parLots<LigneFichierConta>(contaIds, lot => supabaseAdmin.from(TABLE_FICHIERS_CONTAS)
    .select('*').eq('owner_id', societeId).in('conta_id', lot).order('created_at', { ascending: true }))
  const parConta = new Map<string, LigneFichierConta[]>()
  for (const f of lignes) parConta.set(f.conta_id, [...(parConta.get(f.conta_id) ?? []), f])
  return parConta
}

/** Titres des obras de la société (une obra supprimée depuis n'a plus de titre). */
export async function lireTitresChantiers(societeId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids)]
  if (uniques.length === 0) return new Map()
  const lignes = await parLots<{ id: string; titre: string | null }>(uniques, lot => supabaseAdmin.from('chantiers_btp')
    .select('id, titre').eq('owner_id', societeId).in('id', lot))
  return new Map(lignes.map(c => [c.id, c.titre ?? '']))
}

/**
 * Obras ouvertes de la société, pour le formulaire de la gestion : le comptable (module Obras fermé) doit aussi pouvoir
 * rattacher une dépense à une obra. Titres seulement.
 */
export async function lireChantiersOuverts(societeId: string): Promise<Array<{ id: string; nom: string }>> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('id, titre, statut').eq('owner_id', societeId).limit(1000)
  if (error) throw new Error(`obras illisibles : ${error.message}`)
  return ((data ?? []) as Array<{ id: string; titre: string | null; statut: string | null }>)
    .filter(c => c.titre && estChantierOuvert(c.statut))
    .map(c => ({ id: c.id, nom: String(c.titre) }))
    .sort((a, b) => a.nom.localeCompare(b.nom))
}

/** L'obra appartient-elle à la société ? */
export async function chantierDeLaSociete(societeId: string, chantierId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('id').eq('owner_id', societeId).eq('id', chantierId).maybeSingle()
  if (error) throw new Error(`obra illisible : ${error.message}`)
  return !!data
}

/** Contas prêtes pour l'écran : justificatifs, titre de l'obra, droits du compte sur chacune. */
export async function contasPourEcran(acces: AccesContas, lignes: readonly LigneConta[]): Promise<ContaEcran[]> {
  const [fichiers, titres] = await Promise.all([
    lireFichiers(acces.societeId, lignes.map(l => l.id)),
    lireTitresChantiers(acces.societeId, lignes.flatMap(l => (l.chantier_id ? [l.chantier_id] : []))),
  ])
  return lignes.map(l => contaPourEcran(l, {
    fichiers: fichiers.get(l.id) ?? [],
    chantierTitre: l.chantier_id ? titres.get(l.chantier_id) ?? null : null,
    propre: l.auteur_id === acces.user.id,
    modifiable: peutModifier(acces, l),
    retirable: peutRetirer(acces, l),
  }))
}

/** Retire des fichiers du seau, seulement ceux rangés sous cette société et cette conta ; un échec est journalisé. */
export async function retirerDuSeau(societeId: string, contaId: string, chemins: readonly string[]): Promise<void> {
  const surs = chemins.filter(c => cheminDeLaConta(c, societeId, contaId))
  if (surs.length !== chemins.length) logger.error('[btp/contas] chemin de stockage refusé au retrait', { refuses: chemins.length - surs.length })
  if (surs.length === 0) return
  const { error } = await supabaseAdmin.storage.from(SEAU_CONTAS).remove(surs)
  // Chemins journalisés (des uuid seulement) : le support peut les retirer à la main.
  if (error) logger.warn('[btp/contas] fichiers non retirés du seau', { chemins: surs, error: error.message })
}
