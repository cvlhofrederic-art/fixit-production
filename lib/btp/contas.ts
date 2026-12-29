// ═══════════════════════════════════════════════════════════════════════════════
// CONTAS (société BTP), 04/12/2026 — demande de Frédéric : « tous les tickets de péage, factures : quand mes employés
// vont acheter, il faut qu'ils puissent mettre les photos (facture, reçu, péage…), par catégorie, et qu'on sache quel
// jour, quel mois ça a été fait ».
//
// Une « conta » est une dépense faite par un employé (ou par le bureau) : la date, la catégorie, la valeur payée (TTC,
// telle qu'imprimée sur le talão), qui l'a payée (la société, ou l'employé de sa poche : à rembourser), l'obra si elle
// en relève, et les photos ou PDF des justificatifs. Règles partagées par le navigateur et le serveur ; le serveur
// (app/api/btp/contas, lib/btp/contas-serveur.ts) refait tous les contrôles.
//
// Accès (module `contas` de lib/permissions.ts) :
//   - Complet (FULL : gérant, co-gérant, secrétaire, comptable) : toutes les contas de la société, et l'enregistrement
//     d'une conta au nom d'un employé ; marque une conta « remboursée ».
//   - Lecture (READ : par défaut les salariés de terrain) : SES contas seulement — celles qu'il a enregistrées, et celles
//     que le bureau a enregistrées à son nom. Il en ajoute, et corrige ou retire les siennes tant qu'elles ne sont pas
//     remboursées. Comme le pointage, « Lecture » donne ici un espace personnel, pas la liste de la société.
// Tables contas_btp et contas_btp_fichiers, seau privé contas-btp (migration 20261204c).
// ═══════════════════════════════════════════════════════════════════════════════

import { z } from 'zod'
import type { Country } from '@/lib/config/companyTypes'
import { paysOuLangue } from './pays-societe'
import { celluleCsv } from './pointage-regles'

export const TABLE_CONTAS = 'contas_btp'
export const TABLE_FICHIERS_CONTAS = 'contas_btp_fichiers'
export const SEAU_CONTAS = 'contas-btp'

/** 10 Mio par fichier : une photo de téléphone est réduite avant l'envoi (FormulaireConta), un PDF passe tel quel. */
export const TAILLE_MAX_FICHIER_CONTA = 10 * 1024 * 1024
/** Justificatifs par conta (une fatura de plusieurs pages, le talão et le reçu de la carte…). */
export const MAX_FICHIERS_PAR_CONTA = 6
/**
 * Corps d'une création : un fichier plein au plus, plus les champs. OpenNext (convertisseur edge) lit tout le corps en
 * mémoire avant la route, puis formData() et chaque fichier le recopient : six fichiers de 10 Mio dépasseraient les
 * 128 Mo d'un Worker. Le navigateur envoie donc les premiers justificatifs avec la conta (premierEnvoiConta), les
 * suivants un par un.
 */
export const TAILLE_MAX_ENVOI_CONTA = TAILLE_MAX_FICHIER_CONTA + 1024 * 1024

/**
 * Nombre de justificatifs qui partent avec la création : les premiers, tant que leur total tient dans un fichier plein
 * (au moins un, chacun étant déjà borné à TAILLE_MAX_FICHIER_CONTA). Les suivants partent par /api/btp/contas/[id]/fichiers.
 */
export function premierEnvoiConta(tailles: readonly number[]): number {
  let total = 0
  let nombre = 0
  for (const taille of tailles) {
    if (nombre > 0 && total + taille > TAILLE_MAX_FICHIER_CONTA) break
    total += taille
    nombre += 1
  }
  return nombre
}
/** Durée des adresses signées d'un justificatif. */
export const DUREE_URL_FICHIER_CONTA_S = 600
/** Contas rendues par une lecture (un mois d'une grande équipe tient largement dedans). */
export const PLAFOND_CONTAS_LECTURE = 1000
/** Table ou seau absents : la migration 20261204c n'est pas appliquée. */
export const CODES_TABLE_ABSENTE: ReadonlySet<string> = new Set(['42P01', 'PGRST205'])
/** Valeur maximale d'une conta (colonne numeric(10,2)). */
export const VALEUR_MAX_CONTA = 99_999_999.99

/** Types acceptés (lus dans les premiers octets du fichier) et extension de rangement. */
export const TYPES_FICHIER_CONTA: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

// ── Catégories ──────────────────────────────────────────────────────────────────
// Les clés communes avec les dépenses d'une obra (depenses_btp, lib/btp/rentabilite-obra.ts) gardent la même orthographe
// (peage, carburant, materiaux, transport, autre) : une conta rattachée à une obra compte dans ses dépenses sans
// traduction (lib/btp/contas-obra.ts, 06/12/2026).

export const CATEGORIES_CONTA = [
  'peage', 'carburant', 'materiaux', 'outillage', 'repas', 'hebergement', 'stationnement', 'entretien_vehicule',
  'transport', 'autre',
] as const
export type CategorieConta = typeof CATEGORIES_CONTA[number]

export const LIBELLES_CATEGORIE_CONTA: Readonly<Record<CategorieConta, { fr: string; pt: string; icone: string }>> = {
  peage: { fr: 'Péages', pt: 'Portagens', icone: '🛣️' },
  carburant: { fr: 'Carburant', pt: 'Combustível', icone: '⛽' },
  materiaux: { fr: 'Matériaux', pt: 'Materiais', icone: '🧱' },
  outillage: { fr: 'Outillage et petit matériel', pt: 'Ferramentas e equipamento', icone: '🔧' },
  repas: { fr: 'Repas', pt: 'Refeições', icone: '🍽️' },
  hebergement: { fr: 'Hébergement', pt: 'Alojamento', icone: '🛏️' },
  stationnement: { fr: 'Stationnement', pt: 'Estacionamento', icone: '🅿️' },
  entretien_vehicule: { fr: 'Entretien des véhicules', pt: 'Manutenção de viaturas', icone: '🚐' },
  transport: { fr: 'Transports', pt: 'Transportes', icone: '🚆' },
  autre: { fr: 'Autres', pt: 'Outros', icone: '📎' },
}

export const estCategorieConta = (valeur: unknown): valeur is CategorieConta =>
  typeof valeur === 'string' && (CATEGORIES_CONTA as readonly string[]).includes(valeur)

/** Qui a payé : la société (carte, Via Verde, compte du fournisseur) ou l'employé, de sa poche (à lui rembourser). */
export const PAYEURS_CONTA = ['societe', 'employe'] as const
export type PayeurConta = typeof PAYEURS_CONTA[number]

export const LIBELLES_PAYEUR_CONTA: Readonly<Record<PayeurConta, { fr: string; pt: string }>> = {
  societe: { fr: 'Payé par la société', pt: 'Pago pela empresa' },
  employe: { fr: 'Avancé par l’employé (à rembourser)', pt: 'Pago pelo colaborador (a reembolsar)' },
}

/** Obra à laquelle une dépense peut encore être rattachée : ni terminée ni annulée. */
export const estChantierOuvert = (statut: unknown): boolean => !/^(termin|annul)/i.test(typeof statut === 'string' ? statut : '')

// ── Lignes et écran ─────────────────────────────────────────────────────────────

/** Ligne de contas_btp (lue par le serveur seul). */
export interface LigneConta {
  id: string
  owner_id: string
  auteur_id: string
  membre_id: string | null
  nom_employe: string
  date_depense: string
  categorie: string
  valeur: number | string
  fournisseur: string | null
  description: string | null
  chantier_id: string | null
  paye_par: string
  rembourse_le: string | null
  /** Fatura au NIF de la société ; absente avant la migration 20261206c (alors : avec NIF). */
  nif_empresa?: boolean | null
  created_at: string
  updated_at?: string | null
}

/** Ligne de contas_btp_fichiers. */
export interface LigneFichierConta {
  id: string
  conta_id: string
  owner_id: string
  chemin: string
  nom_fichier: string
  type_mime: string
  taille: number
  created_at: string
}

export interface FichierContaEcran {
  id: string
  nom: string
  type: string
  taille: number
}

/** Conta telle que l'écran la reçoit : jamais le chemin de stockage ni l'identifiant de la société. */
export interface ContaEcran {
  id: string
  date: string
  categorie: CategorieConta
  valeur: number
  fournisseur: string | null
  description: string | null
  chantierId: string | null
  chantierTitre: string | null
  payePar: PayeurConta
  rembourseLe: string | null
  /** Justificatif = fatura au NIF de la société (sinon l'IVA n'est pas récupérée). */
  nifEmpresa: boolean
  nomEmploye: string
  membreId: string | null
  /** Enregistrée par le compte connecté. */
  propre: boolean
  /** Le compte connecté peut la modifier. */
  modifiable: boolean
  /** Le compte connecté peut la retirer, ou retirer l'un de ses justificatifs (jamais une conta remboursée). */
  retirable: boolean
  fichiers: FichierContaEcran[]
  creeLe: string
}

const arrondi2 = (n: number) => Math.round(n * 100) / 100

export function contaPourEcran(
  ligne: LigneConta,
  options: { fichiers: readonly LigneFichierConta[]; chantierTitre: string | null; propre: boolean; modifiable: boolean; retirable: boolean },
): ContaEcran {
  const valeur = Number(ligne.valeur)
  return {
    id: ligne.id,
    date: String(ligne.date_depense).slice(0, 10),
    categorie: estCategorieConta(ligne.categorie) ? ligne.categorie : 'autre',
    valeur: Number.isFinite(valeur) ? arrondi2(valeur) : 0,
    fournisseur: ligne.fournisseur ?? null,
    description: ligne.description ?? null,
    chantierId: ligne.chantier_id ?? null,
    chantierTitre: options.chantierTitre,
    payePar: ligne.paye_par === 'employe' ? 'employe' : 'societe',
    rembourseLe: ligne.rembourse_le ? String(ligne.rembourse_le).slice(0, 10) : null,
    nifEmpresa: ligne.nif_empresa !== false,
    nomEmploye: ligne.nom_employe,
    membreId: ligne.membre_id ?? null,
    propre: options.propre,
    modifiable: options.modifiable,
    retirable: options.retirable,
    fichiers: options.fichiers.map(f => ({ id: f.id, nom: f.nom_fichier, type: f.type_mime, taille: f.taille })),
    creeLe: ligne.created_at,
  }
}

/** Plus récente d'abord : date de la dépense, puis ordre d'enregistrement. */
export function comparerContas(a: Pick<ContaEcran, 'date' | 'creeLe'>, b: Pick<ContaEcran, 'date' | 'creeLe'>): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  if (a.creeLe === b.creeLe) return 0
  return a.creeLe < b.creeLe ? 1 : -1
}

// ── Dates et mois ───────────────────────────────────────────────────────────────

const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const RE_MOIS = /^(\d{4})-(\d{2})$/

/** Date « AAAA-MM-JJ » réelle (pas de 31 février). */
export function dateValide(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false
  const m = RE_DATE.exec(valeur)
  if (!m) return false
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(annee, mois - 1, jour))
  return annee >= 2000 && d.getUTCFullYear() === annee && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour
}

/** Date du jour « AAAA-MM-JJ » dans le fuseau de l'appareil (écran) ou en UTC (serveur, `utc`). */
export function dateDuJour(maintenant: Date = new Date(), utc = false): string {
  const [a, m, j] = utc
    ? [maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, maintenant.getUTCDate()]
    : [maintenant.getFullYear(), maintenant.getMonth() + 1, maintenant.getDate()]
  return `${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`
}

/**
 * Une dépense ne se date pas dans l'avenir. Le serveur compte en UTC : un jour de marge pour un employé dont la journée
 * a déjà commencé (ou pas encore fini) ailleurs.
 */
export function dateAuPlusTard(maintenant: Date = new Date()): string {
  return dateDuJour(new Date(maintenant.getTime() + 24 * 3600 * 1000), true)
}

export const moisValide = (valeur: unknown): valeur is string => {
  if (typeof valeur !== 'string') return false
  const m = RE_MOIS.exec(valeur)
  return !!m && Number(m[1]) >= 2000 && Number(m[2]) >= 1 && Number(m[2]) <= 12
}

/** Mois « AAAA-MM » de la date. */
export const moisDe = (date: string): string => date.slice(0, 7)

/** Premier et dernier jour d'un mois « AAAA-MM ». */
export function bornesDuMois(mois: string): { de: string; a: string } {
  const [annee, m] = mois.split('-').map(Number)
  const dernier = new Date(Date.UTC(annee, m, 0)).getUTCDate()
  return { de: `${mois}-01`, a: `${mois}-${String(dernier).padStart(2, '0')}` }
}

/**
 * Date proposée pour une nouvelle conta (décision du 06/12/2026, « méthode pro ») : aujourd'hui quand l'écran montre le
 * mois en cours ; le dernier jour du mois affiché quand c'est un mois passé — on y range un talão oublié, la conta reste
 * dans le mois que l'on regarde, et il ne reste qu'à corriger le jour. Mois illisible ou à venir : aujourd'hui.
 */
export function dateParDefautConta(moisAffiche: string, aujourdhui: string = dateDuJour()): string {
  if (!moisValide(moisAffiche) || moisAffiche >= moisDe(aujourdhui)) return aujourdhui
  return bornesDuMois(moisAffiche).a
}

/** Mois voisin (`pas` = -1 : le précédent, +1 : le suivant). */
export function moisVoisin(mois: string, pas: number): string {
  const [annee, m] = mois.split('-').map(Number)
  const d = new Date(Date.UTC(annee, m - 1 + pas, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** « dezembro de 2026 » / « décembre 2026 ». */
export function nomDuMois(mois: string, isPt: boolean): string {
  const [annee, m] = mois.split('-').map(Number)
  return new Date(Date.UTC(annee, m - 1, 15)).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** « quinta-feira, 3 de dezembro » / « jeudi 3 décembre ». */
export function nomDuJour(date: string, isPt: boolean): string {
  const [annee, m, j] = date.split('-').map(Number)
  return new Date(Date.UTC(annee, m - 1, j, 12)).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
}

// ── Saisie ──────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const estUuidConta = (valeur: unknown): valeur is string => typeof valeur === 'string' && UUID.test(valeur)

/**
 * Montant saisi : « 12,50 », « 12.50 », « 1 234,56 € », « 1.234,56 » ; null s'il n'est pas lisible. Deux décimales au
 * plus : « 1.234 » (mille deux cent trente-quatre à la portugaise, ou 1,234 ?) et « 0,004 » sont refusés plutôt
 * qu'arrondis en silence.
 */
export function lireMontant(valeur: unknown): number | null {
  if (typeof valeur === 'number') return Number.isFinite(valeur) && Number.isInteger(Math.round(valeur * 1e6) / 1e4) ? valeur : null
  if (typeof valeur !== 'string') return null
  let texte = valeur.replace(/[\s\u00a0\u202f€]/g, '')
  if (!texte) return null
  // « 1.234,56 » : le point sépare les milliers ; « 1,234.56 » : la virgule.
  if (texte.includes(',') && texte.includes('.')) {
    texte = texte.lastIndexOf(',') > texte.lastIndexOf('.') ? texte.replace(/\./g, '').replace(',', '.') : texte.replace(/,/g, '')
  } else {
    texte = texte.replace(',', '.')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(texte)) return null
  const n = Number(texte)
  return Number.isFinite(n) ? n : null
}

/**
 * Case « Fatura com o NIF da empresa » : true ou false, aussi écrits « true » / « false » (formulaire multipart) ;
 * absente (écran d'avant la case), vraie, comme la colonne. Toute autre valeur est refusée.
 */
function lireOuiNon(valeur: unknown): unknown {
  if (valeur === undefined || valeur === null || valeur === '' || valeur === 'true') return true
  if (valeur === 'false') return false
  return valeur
}

const texteFacultatif = (max: number) => z.preprocess(
  v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v),
  z.string().max(max).optional().nullable(),
).transform(v => (v ? v : null))

/** Champs d'une conta, à la création comme à la modification. */
export const contaSchema = z.object({
  date: z.string().refine(dateValide),
  categorie: z.enum(CATEGORIES_CONTA),
  valeur: z.preprocess(lireMontant, z.number().positive().max(VALEUR_MAX_CONTA)).transform(arrondi2),
  fournisseur: texteFacultatif(120),
  description: texteFacultatif(500),
  chantierId: z.preprocess(v => (v === '' ? null : v), z.string().regex(UUID).nullable().optional()).transform(v => v ?? null),
  payePar: z.enum(PAYEURS_CONTA),
  /** Fiche de l'employé qui a fait la dépense : la gestion seule la choisit (sinon, celle du compte connecté). */
  membreId: z.preprocess(v => (v === '' ? null : v), z.string().regex(UUID).nullable().optional()).transform(v => v ?? null),
  /** Fatura au NIF de la société (décision du 06/12/2026). */
  nifEmpresa: z.preprocess(lireOuiNon, z.boolean()),
})
export type ContaSaisie = z.infer<typeof contaSchema>

// ── Stockage ────────────────────────────────────────────────────────────────────

/**
 * Chemin d'un justificatif : `{société}/{conta}_{fichier}.{ext}`, à plat dans le dossier de la société. La suppression
 * d'un compte liste ce dossier par pages de 100 objets dans un budget d'appels commun (lib/suppression-compte-fichiers.ts) :
 * un sous-dossier par conta coûterait un appel par conta, et des justificatifs resteraient au-delà de quelques centaines.
 */
export function cheminDuFichier(societeId: string, contaId: string, fichierId: string, extension: string): string {
  if (![societeId, contaId, fichierId].every(estUuidConta)) throw new Error('identifiant de chemin invalide')
  if (!Object.values(TYPES_FICHIER_CONTA).includes(extension)) throw new Error('extension invalide')
  return `${societeId}/${contaId}_${fichierId}.${extension}`
}

/** Le chemin est-il bien rangé sous cette société et cette conta ? (Contrôlé avant toute signature ou tout retrait.) */
export function cheminDeLaConta(chemin: string, societeId: string, contaId: string): boolean {
  const morceaux = chemin.split('/')
  if (morceaux.length !== 2 || morceaux[0] !== societeId || !estUuidConta(contaId)) return false
  const [conta, reste, ...trop] = morceaux[1].split('_')
  return trop.length === 0 && conta === contaId && /^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(reste ?? '')
}

// ── Résumé du mois ──────────────────────────────────────────────────────────────

export interface ResumeContas {
  total: number
  nombre: number
  parCategorie: Array<{ categorie: CategorieConta; total: number; nombre: number }>
  /** Avancé par les employés et pas encore remboursé. */
  aRembourser: number
  /** Par personne : dépensé, et ce qui lui reste dû. */
  parEmploye: Array<{ cle: string; nom: string; total: number; aRembourser: number; nombre: number }>
  /** Contas sans aucune photo ni PDF. */
  sansJustificatif: number
  /** Contas dont le justificatif n'est pas une fatura au NIF de la société. */
  sansNif: number
}

/** Une personne : sa fiche employé si la conta en porte une, sinon son nom. */
const cleEmploye = (c: Pick<ContaEcran, 'membreId' | 'nomEmploye'>) =>
  c.membreId ? `m:${c.membreId}` : `n:${c.nomEmploye.trim().toLowerCase()}`

export const aRembourser = (c: Pick<ContaEcran, 'payePar' | 'rembourseLe'>) => c.payePar === 'employe' && !c.rembourseLe

export function resumeDesContas(contas: readonly ContaEcran[]): ResumeContas {
  const parCategorie = new Map<CategorieConta, { total: number; nombre: number }>()
  const parEmploye = new Map<string, { nom: string; total: number; aRembourser: number; nombre: number }>()
  let total = 0
  let du = 0
  let sansJustificatif = 0
  let sansNif = 0
  for (const c of contas) {
    total += c.valeur
    if (aRembourser(c)) du += c.valeur
    if (c.fichiers.length === 0) sansJustificatif += 1
    if (!c.nifEmpresa) sansNif += 1
    const cat = parCategorie.get(c.categorie) ?? { total: 0, nombre: 0 }
    parCategorie.set(c.categorie, { total: cat.total + c.valeur, nombre: cat.nombre + 1 })
    const cle = cleEmploye(c)
    const pers = parEmploye.get(cle) ?? { nom: c.nomEmploye, total: 0, aRembourser: 0, nombre: 0 }
    parEmploye.set(cle, {
      nom: pers.nom, total: pers.total + c.valeur, aRembourser: pers.aRembourser + (aRembourser(c) ? c.valeur : 0), nombre: pers.nombre + 1,
    })
  }
  return {
    total: arrondi2(total),
    nombre: contas.length,
    parCategorie: CATEGORIES_CONTA.filter(cat => parCategorie.has(cat))
      .map(cat => ({ categorie: cat, total: arrondi2(parCategorie.get(cat)!.total), nombre: parCategorie.get(cat)!.nombre }))
      .sort((a, b) => b.total - a.total),
    aRembourser: arrondi2(du),
    parEmploye: [...parEmploye.entries()]
      .map(([cle, p]) => ({ cle, nom: p.nom, total: arrondi2(p.total), aRembourser: arrondi2(p.aRembourser), nombre: p.nombre }))
      .sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom)),
    sansJustificatif,
    sansNif,
  }
}

/** Totaux des douze mois d'une année (index 0 : janvier). */
export function totauxParMois(contas: ReadonlyArray<Pick<ContaEcran, 'date' | 'valeur'>>, annee: number): number[] {
  const totaux = Array.from({ length: 12 }, () => 0)
  for (const c of contas) {
    if (Number(c.date.slice(0, 4)) !== annee) continue
    const mois = Number(c.date.slice(5, 7)) - 1
    if (mois >= 0 && mois < 12) totaux[mois] += c.valeur
  }
  return totaux.map(arrondi2)
}

// ── Filtres de l'écran ──────────────────────────────────────────────────────────

export interface FiltresContas {
  categorie: CategorieConta | null
  /** Clé de cleEmploye, ou null : tout le monde. */
  employe: string | null
  /** Seulement ce qui reste à rembourser. */
  aRembourserSeulement: boolean
  sansJustificatifSeulement: boolean
  /** Seulement les contas sans fatura au NIF de la société. */
  sansNifSeulement: boolean
}

export const FILTRES_VIDES: FiltresContas = {
  categorie: null, employe: null, aRembourserSeulement: false, sansJustificatifSeulement: false, sansNifSeulement: false,
}

export function filtrerContas(contas: readonly ContaEcran[], filtres: FiltresContas): ContaEcran[] {
  return contas.filter(c => (!filtres.categorie || c.categorie === filtres.categorie)
    && (!filtres.employe || cleEmploye(c) === filtres.employe)
    && (!filtres.aRembourserSeulement || aRembourser(c))
    && (!filtres.sansJustificatifSeulement || c.fichiers.length === 0)
    && (!filtres.sansNifSeulement || !c.nifEmpresa))
}

export { cleEmploye }

/** Contas regroupées par jour, du plus récent au plus ancien, avec le total de chaque jour. */
export function contasParJour(contas: readonly ContaEcran[]): Array<{ date: string; total: number; contas: ContaEcran[] }> {
  const jours = new Map<string, ContaEcran[]>()
  for (const c of [...contas].sort(comparerContas)) jours.set(c.date, [...(jours.get(c.date) ?? []), c])
  return [...jours.entries()].map(([date, liste]) => ({ date, total: arrondi2(liste.reduce((s, c) => s + c.valeur, 0)), contas: liste }))
}

// ── Export pour le comptable ─────────────────────────────────────────────────────

const PAYEUR_CSV: Readonly<Record<PayeurConta, { pt: string; fr: string }>> = {
  societe: { pt: 'Empresa', fr: 'Société' },
  employe: { pt: 'Colaborador', fr: 'Employé' },
}

/** Ce qui rend la TVA récupérable : le NIF de la société au Portugal, son nom en France. */
const ENTETE_FACTURE_CSV: Readonly<Record<Country, Readonly<Record<'pt' | 'fr', string>>>> = {
  PT: { pt: 'Fatura com NIF da empresa', fr: 'Facture avec le NIF de la société' },
  FR: { pt: 'Fatura em nome da empresa', fr: 'Facture au nom de la société' },
}

const OUI_NON_CSV = { pt: ['Sim', 'Não'], fr: ['Oui', 'Non'] } as const

/** Montant au format du tableur du pays (virgule décimale en France comme au Portugal). */
const montantCsv = (n: number) => n.toFixed(2).replace('.', ',')

/**
 * Tableau des contas pour le comptable (CSV au point-virgule, virgule décimale, ouvert tel quel par Excel en France et
 * au Portugal ; BOM UTF-8 pour les accents). Une ligne par conta, du plus ancien au plus récent. Cellules de
 * celluleCsv (pointage) : un fournisseur saisi « =HYPERLINK(…) » par un employé ne devient pas une formule.
 * `pays` : celui de la société (la dernière colonne dit NIF ou nom de la société) ; absent, celui de la langue.
 */
export function csvDesContas(contas: readonly ContaEcran[], isPt: boolean, pays?: Country): string {
  const langue = isPt ? 'pt' : 'fr'
  const facture = ENTETE_FACTURE_CSV[paysOuLangue(pays, isPt)][langue]
  const entetes = isPt
    ? ['Data', 'Categoria', 'Valor (EUR)', 'Fornecedor', 'Obra', 'Colaborador', 'Pago por', 'Reembolsado em', 'Descrição', 'Comprovativos', facture]
    : ['Date', 'Catégorie', 'Montant (EUR)', 'Fournisseur', 'Chantier', 'Employé', 'Payé par', 'Remboursé le', 'Description', 'Justificatifs', facture]
  const lignes = [...contas].sort((a, b) => -comparerContas(a, b)).map(c => [
    c.date,
    LIBELLES_CATEGORIE_CONTA[c.categorie][langue],
    montantCsv(c.valeur),
    c.fournisseur ?? '',
    c.chantierTitre ?? '',
    c.nomEmploye,
    PAYEUR_CSV[c.payePar][langue],
    c.rembourseLe ?? '',
    c.description ?? '',
    String(c.fichiers.length),
    OUI_NON_CSV[langue][c.nifEmpresa ? 0 : 1],
  ].map(celluleCsv).join(';'))
  return `\ufeff${[entetes.join(';'), ...lignes].join('\r\n')}\r\n`
}

/** Nom d'un justificatif dans l'archive du mois : `2026-12-03_portagens_12,40_1.jpg`, sans caractère interdit. */
export function nomDansArchiveConta(conta: Pick<ContaEcran, 'date' | 'categorie' | 'valeur'>, rang: number, extension: string, isPt: boolean): string {
  const categorie = LIBELLES_CATEGORIE_CONTA[conta.categorie][isPt ? 'pt' : 'fr']
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${conta.date}_${categorie}_${montantCsv(conta.valeur)}_${rang}.${extension}`
}
