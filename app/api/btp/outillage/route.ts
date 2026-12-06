import { NextResponse, type NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { lirePerimetreBtp, niveauSur, visibiliteListe } from '@/lib/btp/perimetre-compte'
import { ENTETES_PERIMETRE_ILLISIBLE } from '@/lib/btp/titulaire-documents'
import { chantiersAffectes, fuseauValide, heureLocale, membreDuCompte, type ChantierBtp, type MembreBtp, type ResolutionMembre } from '@/lib/btp/pointage-regles'
import { TABLE_ABSENTE, lireDonneesSociete, type Ligne } from '@/lib/btp/pointage-serveur'
import {
  STATUT_CHANTIER_VERIFIE,
  decalerDate,
  etatVerification,
  lignesAEnregistrer,
  outilPourEcran,
  outilSchema,
  vendrediDeReference,
  verificationPourEcran,
  verificationSchema,
  type ChantierOutillage,
  type ContexteOutillage,
  type OutilEcran,
  type OutilSaisi,
  type VerificationEcran,
} from '@/lib/btp/outillage-regles'
import {
  LIMITES_POINT,
  MAX_DEPLACES,
  chantierReel,
  colonnesDe,
  enLots,
  emplacementDe,
  emplacementDemande,
  emplacementDesChamps,
  memeEmplacement,
  pointPourEcran,
  pointSchema,
  refusDestination,
  surLeChantier,
  type Emplacement,
  type PointOutillage,
  type PointSaisi,
} from '@/lib/btp/outillage-emplacements'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/outillage — outils et véhicules d'une société BTP, et vérification de chaque vendredi (26/11/2026).
//
// Deux usages, selon le niveau du compte sur le module `outillage` (lib/permissions.ts) :
//   - FULL (gérant, co-gérant, secrétaire, ou tout compte à qui le gérant l'a ouvert) : la « gestion » — tout le
//     répertoire, tous les chantiers en cours, l'historique de toutes les vérifications ; créer, modifier, déplacer,
//     retirer ; les points nommés (armazém, estaleiro, ponto de obra).
//   - READ (par défaut l'encarregado et le diretor de obra) : le responsable de chantier — les éléments de SES chantiers
//     en cours (affectés par Pointage › Affectations ou par son équipe, comme pour le pointage), outils rangés dans un
//     véhicule qui s'y trouve compris, leurs vérifications, et le droit de VALIDER la vérification de ces chantiers. Il
//     ne touche pas au répertoire. Comme le pointage, une validation n'est pas une écriture dans les données de la
//     société : elle ajoute un constat signé, rien d'autre.
//   - NONE (par défaut l'ouvrier et le comptable) : 403.
//
// GET  ?fuseau= : ContexteOutillage (lib/btp/outillage-regles.ts). Aucune écriture.
// POST (gestion) { action: 'creer' | 'modifier', outil } · { action: 'retirer', id } ·
//      { action: 'deplacer', ids, chantierId, pointId, viaturaId } ·
//      { action: 'creer_point', point } · { action: 'modifier_point', id, point } · { action: 'supprimer_point', id } ;
//      { action: 'valider', chantierId, lignes, observations } (gestion, ou responsable affecté au chantier).
//
// Toujours la société résolue côté serveur (lirePerimetreBtp), jamais une société désignée par l'écran : chantier,
// point et véhicule de destination sont relus sous la société du compte. Un outil retiré garde sa ligne (retire_le) ;
// une vérification n'est jamais réécrite : une seconde de la même semaine s'ajoute.
// Tables de la migration 20261126 ; sans elle, GET rend `disponible: false` et toute écriture 409 migration_requise.
// Catégorie d'un outil (28/11/2026) : colonne de la migration 20261128d ; sans elle, GET rend les outils sans
// catégorie et une écriture qui en porte une (ou un véhicule, dont elle est vidée) répond 409 migration_categorie.
// Points nommés et outils rangés dans un véhicule (28/11/2026) : migration 20261128e ; sans elle, GET rend
// `pointsDisponibles: false`, et ce qui en a besoin (point, véhicule) répond 409 migration_points ; le dépôt et les
// chantiers marchent comme avant.
// Responsable d'une viatura (29/11/2026) : colonne responsavel_id de la migration 20261129v, une fiche employé de la
// société (relue sous la société du compte) ; sans elle, en enregistrer un répond 409 migration_responsavel.
// ═══════════════════════════════════════════════════════════════════════════════

const SEMAINES_HISTORIQUE = 12
const MAX_OUTILS = 2000
const MAX_VERIFICATIONS = 300

const uuid = z.string().uuid()

const corpsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('creer'), outil: outilSchema }),
  z.object({ action: z.literal('modifier'), id: uuid, outil: outilSchema }),
  z.object({ action: z.literal('retirer'), id: uuid }),
  z.object({
    action: z.literal('deplacer'),
    ids: z.array(uuid).min(1).max(MAX_DEPLACES),
    chantierId: uuid.nullable(),
    pointId: uuid.nullable(),
    viaturaId: uuid.nullable(),
  }),
  z.object({ action: z.literal('creer_point'), point: pointSchema }),
  z.object({ action: z.literal('modifier_point'), id: uuid, point: pointSchema }),
  z.object({ action: z.literal('supprimer_point'), id: uuid }),
  verificationSchema.extend({ action: z.literal('valider'), fuseau: z.string().max(64).optional() }),
])
type Corps = z.infer<typeof corpsSchema>

const refus = (status: number, error: string) => NextResponse.json({ error }, { status })
const SANS_CACHE = { 'Cache-Control': 'private, no-store' }

type CodeMigration = 'migration_requise' | 'migration_categorie' | 'migration_points' | 'migration_responsavel'

class MigrationRequise extends Error {
  constructor(quoi: string, readonly code: CodeMigration = 'migration_requise') { super(quoi) }
}

/**
 * Colonne inconnue de la base (PostgREST, PostgreSQL). Seules les écritures en attendent une nouvelle : `categorie`
 * (migration 20261128d), `point_id` et `viatura_id` (migration 20261128e) ; toute autre est une panne comme une autre.
 */
const COLONNE_ABSENTE = new Set(['PGRST204', '42703'])
const COLONNES_20261128D = /categorie/
const COLONNES_20261128E = /point_id|viatura_id/
const COLONNES_20261129V = /responsavel_id/

/**
 * Erreur de lecture ou d'écriture : table ou colonne absente (migration non appliquée) ou autre panne. `siTableAbsente` :
 * la migration qui crée la table lue (20261126 par défaut, 20261128e pour les points). Une colonne absente se reconnaît
 * à son nom dans le message ; inconnue, c'est une panne.
 */
function echec(error: { code?: unknown; message?: string }, quoi: string, siTableAbsente: CodeMigration = 'migration_requise'): Error {
  if (TABLE_ABSENTE.has(String(error.code))) return new MigrationRequise(quoi, siTableAbsente)
  if (COLONNE_ABSENTE.has(String(error.code))) {
    const message = error.message ?? ''
    if (COLONNES_20261128E.test(message)) return new MigrationRequise(quoi, 'migration_points')
    if (COLONNES_20261129V.test(message)) return new MigrationRequise(quoi, 'migration_responsavel')
    if (COLONNES_20261128D.test(message)) return new MigrationRequise(quoi, 'migration_categorie')
  }
  return new Error(`${quoi} : ${error.message ?? 'erreur inconnue'}`)
}

interface Acces {
  user: User
  societeId: string
  /** Titulaire du compte de la société (son nom de compte vaut signature) ; faux pour tout sous-compte. */
  titulaire: boolean
  gestion: boolean
  resolution: ResolutionMembre
  /** Chantiers en cours que le compte vérifie : tous pour la gestion, ses chantiers affectés sinon. */
  verifiables: ChantierBtp[]
  /** Fiches employé de la société (responsable d'une viatura). */
  membres: MembreBtp[]
  /**
   * Le compte voit-il les chantiers en entier (titulaire, ou FULL sur le module chantiers) ? Sinon le nom du client ne
   * lui est jamais envoyé, même s'il a l'outillage en FULL : la vue restreinte des chantiers le retire exprès
   * (COLONNES_VUE_RESTREINTE de lib/btp/perimetre-compte.ts).
   */
  voitClients: boolean
}

/** Société, niveau et chantiers du compte ; une réponse de refus si le module lui est fermé. */
async function lireAcces(user: User): Promise<Acces | NextResponse> {
  const role = getUserRole(user)
  if (role !== 'pro_societe' && role !== 'super_admin') return refus(403, 'reserve_btp')
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)
  // Droits illisibles (panne) : à réessayer, jamais « vous n'avez pas accès à ce module » (28/11/2026).
  if (perimetre.illisible) {
    return NextResponse.json({ error: 'perimetre_illisible' }, { status: 503, headers: ENTETES_PERIMETRE_ILLISIBLE })
  }
  const niveau = niveauSur(perimetre, 'outillage')
  if (niveau === 'NONE') return refus(403, 'acces_refuse')
  const gestion = niveau === 'FULL'
  const donnees = await lireDonneesSociete(perimetre.societeId)
  const resolution = membreDuCompte(donnees.membres, user.email)
  const enCours = donnees.chantiersEnCours.filter(c => c.statut === STATUT_CHANTIER_VERIFIE)
  let verifiables: ChantierBtp[] = []
  if (gestion) verifiables = enCours
  else if (resolution.statut === 'relie') verifiables = chantiersAffectes(resolution.membre, enCours, donnees.equipes)
  return {
    user, societeId: perimetre.societeId, titulaire: perimetre.titulaire, gestion, resolution, verifiables,
    membres: donnees.membres, voitClients: visibiliteListe(perimetre, 'chantiers') === 'tout',
  }
}

/**
 * Ce que lit un responsable : les seuls chantiers donnés, filtrés par la base (avant les limites de lecture) ; une
 * liste vide ne lit rien, mais interroge tout de même la table, pour savoir si la migration est appliquée.
 */
function bornerAuxChantiers<T extends { in: (colonne: string, valeurs: string[]) => T; limit: (n: number) => T }>(
  requete: T, chantierIds: readonly string[] | null,
): T {
  if (chantierIds === null) return requete
  return chantierIds.length > 0 ? requete.in('chantier_id', [...chantierIds]) : requete.limit(0)
}

const versOutils = (data: unknown): OutilEcran[] =>
  ((data ?? []) as Ligne[]).map(outilPourEcran).filter((o): o is OutilEcran => o !== null)

/** Outils non retirés de la société ; ceux des chantiers donnés seulement si `chantierIds` n'est pas null. */
async function lireOutils(societeId: string, chantierIds: readonly string[] | null = null): Promise<OutilEcran[]> {
  const { data, error } = await bornerAuxChantiers(supabaseAdmin
    .from('outillage_btp').select('*').eq('owner_id', societeId).is('retire_le', null)
    .order('created_at', { ascending: true }).limit(MAX_OUTILS), chantierIds)
  if (error) throw echec(error, 'lecture de l’outillage')
  return versOutils(data)
}

/** Outils rangés dans les véhicules donnés ; aucun tant que la migration 20261128e manque (pas de colonne viatura_id). */
async function lireContenus(societeId: string, vehiculeIds: readonly string[]): Promise<OutilEcran[]> {
  if (vehiculeIds.length === 0) return []
  const { data, error } = await supabaseAdmin.from('outillage_btp').select('*').eq('owner_id', societeId).is('retire_le', null)
    .in('viatura_id', [...vehiculeIds]).order('created_at', { ascending: true }).limit(MAX_OUTILS)
  if (error && COLONNE_ABSENTE.has(String(error.code))) return []
  if (error) throw echec(error, 'lecture du contenu des véhicules')
  return versOutils(data)
}

/** Ce qui est sur les chantiers donnés : leurs éléments, et les outils rangés dans un véhicule qui s'y trouve. */
async function lireSurChantiers(societeId: string, chantierIds: readonly string[]): Promise<OutilEcran[]> {
  const directs = await lireOutils(societeId, chantierIds)
  const contenus = await lireContenus(societeId, directs.filter(o => o.type === 'vehicule').map(o => o.id))
  const vus = new Set(directs.map(o => o.id))
  return [...directs, ...contenus.filter(o => !vus.has(o.id))]
}

async function lireVerifications(societeId: string, depuis: string, chantierIds: readonly string[] | null): Promise<VerificationEcran[]> {
  const { data, error } = await bornerAuxChantiers(supabaseAdmin
    .from('verifications_outillage_btp').select('*').eq('owner_id', societeId).gte('vendredi', depuis)
    .order('vendredi', { ascending: false }).order('created_at', { ascending: false }).limit(MAX_VERIFICATIONS), chantierIds)
  if (error) throw echec(error, 'lecture des vérifications')
  return ((data ?? []) as Ligne[]).map(verificationPourEcran).filter((v): v is VerificationEcran => v !== null)
}

/** Tous les chantiers de la société (où se trouve un outil, où l'envoyer), pour la gestion. */
async function lireLieux(societeId: string, voitClients: boolean): Promise<ContexteOutillage['lieux']> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('*').eq('owner_id', societeId)
    .order('created_at', { ascending: false }).limit(1000)
  if (error) throw new Error(`lecture des chantiers : ${error.message}`)
  return ((data ?? []) as Ligne[]).flatMap(c => (typeof c.id === 'string'
    ? [{
        id: c.id,
        titre: typeof c.titre === 'string' ? c.titre : '',
        statut: typeof c.statut === 'string' ? c.statut : '',
        client: voitClients && typeof c.client === 'string' ? c.client : '',
      }]
    : []))
}

/** Points nommés de la société ; null tant que la migration 20261128e manque. */
async function lirePoints(societeId: string): Promise<PointOutillage[] | null> {
  const { data, error } = await supabaseAdmin.from('outillage_points_btp').select('*').eq('owner_id', societeId)
    .order('created_at', { ascending: true }).limit(LIMITES_POINT.parSociete)
  if (error && TABLE_ABSENTE.has(String(error.code))) return null
  if (error) throw echec(error, 'lecture des points', 'migration_points')
  return ((data ?? []) as Ligne[]).map(pointPourEcran).filter((p): p is PointOutillage => p !== null)
}

const aujourdhuiDans = (fuseau: unknown) => heureLocale(Date.now(), fuseauValide(fuseau)).date
const adresseDe = (c: ChantierBtp) => [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')

const contexteVide = (acces: Acces, aujourdhui: string, vendredi: string, disponible: boolean): ContexteOutillage => ({
  disponible, gestion: acces.gestion, rattachement: acces.resolution.statut, aujourdhui, vendredi,
  chantiers: [], lieux: [], points: [], pointsDisponibles: false, membres: [], outils: [], verifications: [],
})

/** Nom affiché d'une fiche employé : prénom et nom ; jamais l'adresse e-mail. */
const nomDuMembre = (m: MembreBtp) => [m.prenom, m.nom].filter(Boolean).join(' ').trim()

/** Fonction d'une fiche : sa fonction libre (role_perso, 60 caractères au plus), sinon le code de son type de compte. */
function posteDuMembre(m: MembreBtp): string {
  const perso = (m as MembreBtp & { role_perso?: unknown }).role_perso
  if (typeof perso === 'string' && perso.trim()) return perso.trim().slice(0, 60)
  return typeof m.type_compte === 'string' ? m.type_compte : ''
}

const cleDeNom = (nom: string) => nom.replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt')
const creeLe = (m: MembreBtp) => {
  const valeur = (m as MembreBtp & { created_at?: unknown }).created_at
  return typeof valeur === 'string' ? valeur : ''
}

/**
 * Fiches employé actives de la société, pour choisir le responsable d'une viatura : par nom (espaces et majuscules
 * ignorés), puis la plus ancienne d'abord (numéro stable entre deux homonymes). La fonction n'est envoyée que pour
 * départager des homonymes.
 */
function membresPourEcran(membres: readonly MembreBtp[]): ContexteOutillage['membres'] {
  const actives = membres
    .filter(m => typeof m.id === 'string' && m.actif !== false && nomDuMembre(m))
    .sort((a, b) => cleDeNom(nomDuMembre(a)).localeCompare(cleDeNom(nomDuMembre(b)), 'pt') || creeLe(a).localeCompare(creeLe(b)) || a.id.localeCompare(b.id))
  const parNom = new Map<string, number>()
  for (const m of actives) parNom.set(cleDeNom(nomDuMembre(m)), (parNom.get(cleDeNom(nomDuMembre(m))) ?? 0) + 1)
  return actives.map(m => ({
    id: m.id,
    nom: nomDuMembre(m),
    poste: (parNom.get(cleDeNom(nomDuMembre(m))) ?? 0) > 1 ? posteDuMembre(m) : '',
  }))
}

/** Second filet, si la base ignorait un filtre : jamais un élément ni une vérification d'un autre chantier. */
function bornerAuxSiens(siens: readonly string[], outils: OutilEcran[], verifications: VerificationEcran[]) {
  const ensemble = new Set(siens)
  const parId = new Map(outils.map(o => [o.id, o]))
  return {
    outils: outils.filter(o => {
      const chantier = chantierReel(o, parId)
      return chantier !== null && ensemble.has(chantier)
    }),
    verifications: verifications.filter(v => ensemble.has(v.chantierId)),
  }
}

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_outillage_get_${user.id}`, 60, 60_000))) return rateLimitResponse()

  try {
    const acces = await lireAcces(user)
    if (acces instanceof NextResponse) return acces
    const aujourdhui = aujourdhuiDans(request.nextUrl.searchParams.get('fuseau'))
    const vendredi = vendrediDeReference(aujourdhui)

    // Un responsable ne lit que ses chantiers : leurs éléments (outils de leurs véhicules compris) et leurs
    // vérifications, rien du dépôt, des points ni des autres chantiers.
    const siens = acces.gestion ? null : acces.verifiables.map(c => c.id)
    let outils: OutilEcran[]
    let verifications: VerificationEcran[]
    try {
      ;[outils, verifications] = await Promise.all([
        siens === null ? lireOutils(acces.societeId) : lireSurChantiers(acces.societeId, siens),
        lireVerifications(acces.societeId, decalerDate(vendredi, -7 * SEMAINES_HISTORIQUE), siens),
      ])
    } catch (err) {
      if (err instanceof MigrationRequise) return NextResponse.json(contexteVide(acces, aujourdhui, vendredi, false), { headers: SANS_CACHE })
      throw err
    }
    if (siens !== null) {
      const bornes = bornerAuxSiens(siens, outils, verifications)
      outils = bornes.outils
      verifications = bornes.verifications
    }

    const chantiers: ChantierOutillage[] = acces.verifiables.map(c => {
      const derniere = verifications.find(v => v.chantierId === c.id && v.vendredi === vendredi) ?? null
      return {
        id: c.id,
        titre: c.titre ?? '',
        adresse: adresseDe(c),
        etat: etatVerification({ aujourdhui, vendredi, faite: derniere !== null, outilsDuChantier: surLeChantier(outils, c.id) }),
        derniere,
      }
    })

    const [lieux, points]: [ContexteOutillage['lieux'], PointOutillage[] | null] = acces.gestion
      ? await Promise.all([lireLieux(acces.societeId, acces.voitClients), lirePoints(acces.societeId)])
      : [[], null]
    const corps: ContexteOutillage = {
      ...contexteVide(acces, aujourdhui, vendredi, true),
      chantiers,
      lieux,
      points: points ?? [],
      pointsDisponibles: points !== null,
      membres: acces.gestion ? membresPourEcran(acces.membres) : [],
      outils,
      verifications,
    }
    return NextResponse.json(corps, { headers: SANS_CACHE })
  } catch (err) {
    logger.error('[btp/outillage] GET', { error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}

// ── Emplacements : lectures et contrôles ─────────────────────────────────────

/** Le chantier désigné appartient-il à la société (quel que soit son statut) ? */
async function chantierDeLaSociete(societeId: string, chantierId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('chantiers_btp').select('id').eq('id', chantierId).eq('owner_id', societeId).maybeSingle()
  if (error) throw new Error(`lecture du chantier : ${error.message}`)
  return data !== null
}

/** Le point désigné appartient-il à la société ? */
async function pointDeLaSociete(societeId: string, pointId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('outillage_points_btp').select('id').eq('id', pointId).eq('owner_id', societeId).maybeSingle()
  if (error) throw echec(error, 'lecture du point', 'migration_points')
  return data !== null
}

/** Élément de la société encore au répertoire (ligne complète), ou null. */
async function elementDeLaSociete(societeId: string, id: string): Promise<Ligne | null> {
  const { data, error } = await supabaseAdmin.from('outillage_btp').select('*')
    .eq('id', id).eq('owner_id', societeId).is('retire_le', null).maybeSingle()
  if (error) throw echec(error, 'lecture de l’outil')
  return (data as Ligne | null) ?? null
}

const texteOuNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const emplacementDeLigne = (l: Ligne): Emplacement =>
  emplacementDe({ chantierId: texteOuNull(l.chantier_id), pointId: texteOuNull(l.point_id), viaturaId: texteOuNull(l.viatura_id) })
const typeDeLigne = (l: Ligne): 'outil' | 'vehicule' => (l.type === 'vehicule' ? 'vehicule' : 'outil')
/** La base a-t-elle les colonnes de la migration 20261128e ? (PostgREST rend toutes les colonnes d'un select('*').) */
const aLesColonnesPoints = (l: Ligne) => 'point_id' in l && 'viatura_id' in l

interface Refus { status: number; code: string }

/**
 * Destination refusée pour les éléments donnés, ou null : chantier et point de la société, véhicule de la société au
 * répertoire, jamais un véhicule dans un véhicule.
 */
async function refusDeLaDestination(societeId: string, destination: Emplacement, deplaces: ReadonlyArray<{ id: string; type: 'outil' | 'vehicule' }>): Promise<Refus | null> {
  if (destination.type === 'chantier') {
    return (await chantierDeLaSociete(societeId, destination.id)) ? null : { status: 422, code: 'chantier_inconnu' }
  }
  if (destination.type === 'point') {
    return (await pointDeLaSociete(societeId, destination.id)) ? null : { status: 422, code: 'point_introuvable' }
  }
  if (destination.type === 'viatura') {
    if (deplaces.some(d => d.type === 'vehicule')) return { status: 422, code: 'viatura_dans_viatura' }
    const ligne = await elementDeLaSociete(societeId, destination.id)
    const motif = refusDestination(destination, deplaces, ligne ? { id: String(ligne.id), type: typeDeLigne(ligne) } : null)
    return motif ? { status: 422, code: motif } : null
  }
  return null
}

/**
 * Colonnes d'emplacement à écrire. point_id et viatura_id (migration 20261128e) ne s'écrivent vides que si la base les
 * a : sans la migration, le dépôt et les chantiers marchent comme avant, et un point ou un véhicule échoue en
 * 409 migration_points (colonne absente).
 */
function colonnesEmplacement(e: Emplacement, baseAvecPoints: boolean): Ligne {
  const c = colonnesDe(e)
  if (baseAvecPoints) return c
  return { chantier_id: c.chantier_id, ...(c.point_id ? { point_id: c.point_id } : {}), ...(c.viatura_id ? { viatura_id: c.viatura_id } : {}) }
}

/**
 * Colonnes de l'élément hors emplacement. Catégorie (migration 20261128d) : vide pour un véhicule ; pour un outil,
 * absente du formulaire (écran chargé avant elle) = colonne laissée telle quelle, jamais effacée par mégarde.
 */
function colonnesOutil(outil: OutilSaisi): Ligne {
  let categorie: Ligne = {}
  if (outil.type === 'vehicule') categorie = { categorie: null }
  else if (outil.categorie !== undefined) categorie = { categorie: outil.categorie }
  return {
    type: outil.type, nom: outil.nom, reference: outil.reference, quantite: outil.quantite,
    etat: outil.etat, notes: outil.notes, ...categorie,
  }
}

/**
 * Colonne du responsable (migration 20261129v). Ferramenta : toujours vide. Viatura : celui du formulaire ; absent
 * (écran d'avant le 29/11/2026) = inchangé. Une valeur vide ne s'écrit que si la base a la colonne : sans la migration,
 * le reste s'enregistre comme avant.
 */
function colonnesResponsable(outil: OutilSaisi, actuel: Ligne | null): Ligne {
  const baseAvecColonne = actuel !== null && 'responsavel_id' in actuel
  if (outil.type === 'outil' || outil.responsableId === null) return baseAvecColonne ? { responsavel_id: null } : {}
  return outil.responsableId === undefined ? {} : { responsavel_id: outil.responsableId }
}

/**
 * Le responsable choisi est-il une fiche employé de la société ? Actif ou non ; et un responsable INCHANGÉ passe
 * toujours, même si sa fiche a été supprimée depuis : sinon la viatura ne s'enregistrerait plus du tout.
 */
function refusDuResponsable(acces: Acces, outil: OutilSaisi, actuel: Ligne | null): Refus | null {
  if (outil.type !== 'vehicule' || !outil.responsableId) return null
  if (actuel?.responsavel_id === outil.responsableId) return null
  return acces.membres.some(m => m.id === outil.responsableId) ? null : { status: 422, code: 'responsavel_inconnu' }
}

/** Refus d'une modification qui ferait d'un véhicule chargé un outil (ses outils seraient rangés dans un outil). */
async function refusDuChangementDeType(societeId: string, actuel: Ligne, outil: OutilSaisi): Promise<Refus | null> {
  if (typeDeLigne(actuel) !== 'vehicule' || outil.type !== 'outil') return null
  const contenus = await lireContenus(societeId, [String(actuel.id)])
  return contenus.length > 0 ? { status: 409, code: 'viatura_com_ferramentas' } : null
}

/**
 * Création ou modification d'un élément. Un changement d'emplacement remet à maintenant la date d'arrivée sur place
 * (chantier_depuis) : la vérification du chantier qu'il rejoint n'est pas « en retard » pour un vendredi où il n'y
 * était pas. L'emplacement n'est contrôlé que s'il change (un outil resté sur un chantier depuis supprimé se modifie).
 */
async function enregistrerOutil(acces: Acces, outil: OutilSaisi, id: string | null): Promise<NextResponse> {
  const actuel = id === null ? null : await elementDeLaSociete(acces.societeId, id)
  if (id !== null && !actuel) return refus(404, 'outil_introuvable')
  const avant = actuel ? emplacementDeLigne(actuel) : null
  const destination = avant ? emplacementDemande(outil, avant) : emplacementDesChamps(outil)
  if (destination === 'plusieurs') return refus(422, 'emplacement_multiple')
  if (outil.type === 'vehicule' && destination.type === 'viatura') return refus(422, 'viatura_dans_viatura')
  const deplace = avant === null || !memeEmplacement(avant, destination)
  const blocage = refusDuResponsable(acces, outil, actuel)
    ?? (deplace ? await refusDeLaDestination(acces.societeId, destination, [{ id: id ?? '', type: outil.type }]) : null)
    ?? (actuel ? await refusDuChangementDeType(acces.societeId, actuel, outil) : null)
  if (blocage) return refus(blocage.status, blocage.code)

  const colonnes = {
    ...colonnesOutil(outil),
    ...colonnesEmplacement(destination, actuel !== null && aLesColonnesPoints(actuel)),
    ...colonnesResponsable(outil, actuel),
  }
  let requete
  if (id === null) {
    requete = supabaseAdmin.from('outillage_btp').insert({ owner_id: acces.societeId, ...colonnes })
  } else {
    const maintenant = new Date().toISOString()
    requete = supabaseAdmin.from('outillage_btp').update({ ...colonnes, updated_at: maintenant, ...(deplace ? { chantier_depuis: maintenant } : {}) })
      .eq('id', id).eq('owner_id', acces.societeId).is('retire_le', null)
  }
  const { data, error } = await requete.select('*')
  if (error) throw echec(error, 'enregistrement de l’outil')
  const ligne = ((data ?? []) as Ligne[])[0]
  if (!ligne) return refus(404, 'outil_introuvable')
  return NextResponse.json({ outil: outilPourEcran(ligne) }, { status: id === null ? 201 : 200 })
}

/**
 * Déplacement groupé (« deslocar para o armazém ») : tous les éléments désignés, de la société et au répertoire, sinon
 * rien (404 : l'écran recharge). Ceux qui sont déjà à destination ne bougent pas (date d'arrivée gardée). Un véhicule
 * déplacé emmène ses outils (ils le suivent, rien à écrire pour eux). Lectures et écritures par lots de TAILLE_LOT
 * identifiants (URL bornée) ; une panne en cours de route laisse les lots déjà faits, et l'écran recharge.
 */
async function deplacer(acces: Acces, corps: Extract<Corps, { action: 'deplacer' }>): Promise<NextResponse> {
  const destination = emplacementDesChamps(corps)
  if (destination === 'plusieurs') return refus(422, 'emplacement_multiple')
  const ids = [...new Set(corps.ids)]
  const lignes: Ligne[] = []
  for (const lot of enLots(ids)) {
    const { data, error } = await supabaseAdmin.from('outillage_btp').select('*')
      .eq('owner_id', acces.societeId).is('retire_le', null).in('id', lot)
    if (error) throw echec(error, 'lecture des éléments à déplacer')
    lignes.push(...((data ?? []) as Ligne[]))
  }
  if (lignes.length !== ids.length) return refus(404, 'outil_introuvable')
  const blocage = await refusDeLaDestination(acces.societeId, destination, lignes.map(l => ({ id: String(l.id), type: typeDeLigne(l) })))
  if (blocage) return refus(blocage.status, blocage.code)

  const aDeplacer = lignes.filter(l => !memeEmplacement(emplacementDeLigne(l), destination)).map(l => String(l.id))
  if (aDeplacer.length === 0) return NextResponse.json({ deplaces: 0 })
  const maintenant = new Date().toISOString()
  const changements = { ...colonnesEmplacement(destination, lignes.every(aLesColonnesPoints)), chantier_depuis: maintenant, updated_at: maintenant }
  let deplaces = 0
  for (const lot of enLots(aDeplacer)) {
    const { data: faits, error: erreur } = await supabaseAdmin.from('outillage_btp').update(changements)
      .eq('owner_id', acces.societeId).is('retire_le', null).in('id', lot).select('id')
    if (erreur) throw echec(erreur, 'déplacement des éléments')
    deplaces += (faits ?? []).length
  }
  return NextResponse.json({ deplaces })
}

/**
 * Les outils d'un véhicule qu'on retire du répertoire restent là où il était (chantier, point ou dépôt) : aucun outil
 * ne disparaît avec lui. Ils y sont arrivés avec lui, ou depuis s'ils y ont été rangés après son arrivée.
 */
async function viderLeVehicule(societeId: string, vehicule: Ligne): Promise<number> {
  const contenus = await lireContenus(societeId, [String(vehicule.id)])
  if (contenus.length === 0) return 0
  const ou = colonnesDe(emplacementDeLigne({ ...vehicule, viatura_id: null }))
  const maintenant = new Date().toISOString()
  const arrivee = typeof vehicule.chantier_depuis === 'string' ? vehicule.chantier_depuis : maintenant
  const jourArrivee = arrivee.slice(0, 10)
  const avantLui = contenus.filter(o => o.surPlaceDepuis < jourArrivee).map(o => o.id)
  const apresLui = contenus.filter(o => o.surPlaceDepuis >= jourArrivee).map(o => o.id)
  for (const [ids, depuis] of [[avantLui, { chantier_depuis: arrivee }], [apresLui, {}]] as const) {
    if (ids.length === 0) continue
    const { error } = await supabaseAdmin.from('outillage_btp').update({ ...ou, ...depuis, updated_at: maintenant })
      .eq('owner_id', societeId).eq('viatura_id', String(vehicule.id)).is('retire_le', null).in('id', [...ids])
    if (error) throw echec(error, 'sortie des outils du véhicule')
  }
  return contenus.length
}

async function retirerOutil(acces: Acces, id: string): Promise<NextResponse> {
  const ligne = await elementDeLaSociete(acces.societeId, id)
  if (!ligne) return refus(404, 'outil_introuvable')
  const sortis = typeDeLigne(ligne) === 'vehicule' ? await viderLeVehicule(acces.societeId, ligne) : 0
  const maintenant = new Date().toISOString()
  const { data, error } = await supabaseAdmin.from('outillage_btp').update({ retire_le: maintenant, updated_at: maintenant })
    .eq('id', id).eq('owner_id', acces.societeId).is('retire_le', null).select('id')
  if (error) throw echec(error, 'retrait de l’outil')
  if ((data ?? []).length === 0) return refus(404, 'outil_introuvable')
  return NextResponse.json({ retire: id, sortis })
}

// ── Points nommés ──────────────────────────────────────────────────────────────

async function creerPoint(acces: Acces, point: PointSaisi): Promise<NextResponse> {
  const existants = await lirePoints(acces.societeId)
  if (existants === null) throw new MigrationRequise('création d’un point', 'migration_points')
  if (existants.length >= LIMITES_POINT.parSociete) return refus(422, 'trop_de_points')
  const { data, error } = await supabaseAdmin.from('outillage_points_btp')
    .insert({ owner_id: acces.societeId, nom: point.nom, adresse: point.adresse }).select('*')
  if (error) throw echec(error, 'création d’un point', 'migration_points')
  const ligne = ((data ?? []) as Ligne[])[0]
  return NextResponse.json({ point: ligne ? pointPourEcran(ligne) : null }, { status: 201 })
}

async function modifierPoint(acces: Acces, id: string, point: PointSaisi): Promise<NextResponse> {
  const { data, error } = await supabaseAdmin.from('outillage_points_btp')
    .update({ nom: point.nom, adresse: point.adresse, updated_at: new Date().toISOString() })
    .eq('id', id).eq('owner_id', acces.societeId).select('*')
  if (error) throw echec(error, 'modification d’un point', 'migration_points')
  const ligne = ((data ?? []) as Ligne[])[0]
  if (!ligne) return refus(404, 'point_introuvable')
  return NextResponse.json({ point: pointPourEcran(ligne) })
}

/**
 * Suppression d'un point, à tout moment : ce qui s'y trouvait revient d'abord au dépôt (arrivé maintenant), puis le
 * point disparaît. Les vérifications passées ne citent que des chantiers : rien d'autre à garder.
 */
async function supprimerPoint(acces: Acces, id: string): Promise<NextResponse> {
  if (!(await pointDeLaSociete(acces.societeId, id))) return refus(404, 'point_introuvable')
  const maintenant = new Date().toISOString()
  const { data: ramenes, error } = await supabaseAdmin.from('outillage_btp')
    .update({ point_id: null, chantier_depuis: maintenant, updated_at: maintenant })
    .eq('owner_id', acces.societeId).eq('point_id', id).is('retire_le', null).select('id')
  if (error) throw echec(error, 'retour au dépôt avant suppression du point', 'migration_points')
  const { error: erreur } = await supabaseAdmin.from('outillage_points_btp').delete().eq('id', id).eq('owner_id', acces.societeId)
  if (erreur) throw echec(erreur, 'suppression d’un point', 'migration_points')
  return NextResponse.json({ supprime: id, ramenes: (ramenes ?? []).length })
}

// ── Vérification du vendredi ─────────────────────────────────────────────────

/**
 * Nom qui signe la vérification, montré aux responsables : sa fiche employé, sinon le nom posé par le serveur à
 * l'invitation (pro_team_members), sinon, pour le seul titulaire, le nom de son compte. Jamais l'adresse e-mail, et
 * jamais le nom qu'un sous-compte peut changer lui-même (user_metadata) : valide_par garde de toute façon le compte.
 */
async function nomDuValidateur(acces: Acces): Promise<string> {
  if (acces.resolution.statut === 'relie') {
    const { prenom, nom } = acces.resolution.membre
    const complet = [prenom, nom].filter(Boolean).join(' ').trim()
    if (complet) return complet
  }
  const { data, error } = await supabaseAdmin.from('pro_team_members').select('full_name')
    .eq('company_id', acces.societeId).eq('user_id', acces.user.id).eq('is_active', true).limit(1)
  if (error) logger.warn('[btp/outillage] nom du compte illisible', { error: error.message })
  const nomEquipe = (data as Ligne[] | null)?.[0]?.full_name
  if (typeof nomEquipe === 'string' && nomEquipe.trim()) return nomEquipe.trim()
  const meta = acces.user.user_metadata as Record<string, unknown> | undefined
  return acces.titulaire && typeof meta?.full_name === 'string' ? meta.full_name.trim() : ''
}

async function valider(acces: Acces, corps: z.infer<typeof verificationSchema> & { fuseau?: string }): Promise<NextResponse> {
  // Un responsable sans fiche employé n'a aucun chantier affecté : le dire plutôt qu'un « chantier non affecté ».
  if (!acces.gestion && acces.resolution.statut !== 'relie') {
    return refus(409, acces.resolution.statut === 'ambigu' ? 'fiche_ambigue' : 'fiche_absente')
  }
  const chantier = acces.verifiables.find(c => c.id === corps.chantierId)
  if (!chantier) return refus(403, 'chantier_non_affecte')

  // La liste du chantier : ses éléments, et les outils rangés dans un véhicule qui s'y trouve.
  const surPlace = surLeChantier(await lireSurChantiers(acces.societeId, [chantier.id]), chantier.id)
  const resultat = lignesAEnregistrer(surPlace, corps.lignes, corps.observations)
  if ('refus' in resultat) return refus(resultat.refus === 'liste_changee' ? 409 : 422, resultat.refus)

  const { data, error } = await supabaseAdmin.from('verifications_outillage_btp').insert({
    owner_id: acces.societeId,
    chantier_id: chantier.id,
    chantier_titre: chantier.titre ?? '',
    vendredi: vendrediDeReference(aujourdhuiDans(corps.fuseau)),
    membre_id: acces.resolution.statut === 'relie' ? acces.resolution.membre.id : null,
    valide_par: acces.user.id,
    valide_par_nom: await nomDuValidateur(acces),
    lignes: resultat.lignes,
    manquants: resultat.manquants,
    en_panne: resultat.enPanne,
    observations: corps.observations,
  }).select('*')
  if (error) throw echec(error, 'enregistrement de la vérification')
  const ligne = ((data ?? []) as Ligne[])[0]
  return NextResponse.json({ verification: ligne ? verificationPourEcran(ligne) : null }, { status: 201 })
}

/** Action de gestion (tout sauf la validation). */
function executerGestion(acces: Acces, corps: Exclude<Corps, { action: 'valider' }>): Promise<NextResponse> {
  switch (corps.action) {
    case 'retirer': return retirerOutil(acces, corps.id)
    case 'deplacer': return deplacer(acces, corps)
    case 'creer_point': return creerPoint(acces, corps.point)
    case 'modifier_point': return modifierPoint(acces, corps.id, corps.point)
    case 'supprimer_point': return supprimerPoint(acces, corps.id)
    case 'modifier': return enregistrerOutil(acces, corps.outil, corps.id)
    default: return enregistrerOutil(acces, corps.outil, null)
  }
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'Non autorisé')
  if (!(await checkRateLimit(`btp_outillage_post_${user.id}`, 30, 60_000))) return rateLimitResponse()

  let brut: unknown
  try { brut = await request.json() } catch {
    return refus(400, 'Corps invalide')
  }
  const lu = corpsSchema.safeParse(brut)
  if (!lu.success) return refus(400, 'Données invalides')
  const corps = lu.data

  try {
    const acces = await lireAcces(user)
    if (acces instanceof NextResponse) return acces
    if (corps.action === 'valider') return await valider(acces, corps)
    if (!acces.gestion) return refus(403, 'reserve_a_la_gestion')
    return await executerGestion(acces, corps)
  } catch (err) {
    if (err instanceof MigrationRequise) return refus(409, err.code)
    logger.error('[btp/outillage] POST', { action: corps.action, error: err instanceof Error ? err.message : err })
    return refus(500, 'Erreur serveur')
  }
}
