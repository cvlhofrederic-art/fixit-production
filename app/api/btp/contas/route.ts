import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { controlerFichierConta, deposerFichiersConta, type FichierControle } from '@/lib/storage/contas-btp'
import {
  DUREE_URL_FICHIER_CONTA_S,
  MAX_FICHIERS_PAR_CONTA,
  PLAFOND_CONTAS_LECTURE,
  SEAU_CONTAS,
  TABLE_CONTAS,
  TAILLE_MAX_ENVOI_CONTA,
  bornesDuMois,
  cheminDeLaConta,
  comparerContas,
  contaSchema,
  dateAuPlusTard,
  dateDuJour,
  dateValide,
  estUuidConta,
  moisValide,
  type ContaSaisie,
  type LigneConta,
} from '@/lib/btp/contas'
import {
  MigrationRequise,
  SANS_CACHE,
  chantierDeLaSociete,
  contasPourEcran,
  erreurContas,
  ficheDuCompte,
  filtreVisibilite,
  lireAccesContas,
  lireChantiersOuverts,
  lireConta,
  lireFichiers,
  lireMembres,
  lireNifSociete,
  nomDeLaFiche,
  nomDuCompte,
  refusConcurrent,
  refusSiNonModifiable,
  refusSiNonRetirable,
  peutVoir,
  refusContas,
  refusTailleEnvoi,
  retirerDuSeau,
  colonneNifAbsente,
  tableAbsente,
  type AccesContas,
} from '@/lib/btp/contas-serveur'
import type { MembreEspace } from '@/lib/btp/documents-salaries-serveur'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/contas — contas d'une société BTP : talões, faturas et recibos des dépenses de l'équipe (04/12/2026)
//   GET    ?mois=AAAA-MM        : les contas du mois que le compte voit (gestion : toute la société ; employé : les
//                                 siennes), avec leurs justificatifs ; gestion : les employés et les obras ouvertes (pour
//                                 le formulaire). &liens=1 : chaque justificatif avec son adresse signée (archive du mois).
//          ?annee=AAAA          : les totaux des douze mois (date et valeur seulement, lues page par page).
//   POST   multipart            : nouvelle conta — champs date, categorie, valeur, fournisseur?, description?,
//                                 chantierId?, payePar, membreId? (gestion seulement), nifEmpresa? (« false » : talão
//                                 sans le NIF de la société ; migration 20261206c), et 0 à 6 fichiers « fichier ».
//   PATCH  JSON                 : { id, action: 'modifier', conta } · { id, action: 'rembourser', date? } ·
//                                 { id, action: 'annuler_remboursement' } (ces deux-là : gestion seulement).
//   DELETE ?id=                 : retrait d'une conta et de ses justificatifs.
// Justificatifs d'une conta existante (ouvrir, ajouter, retirer) : /api/btp/contas/[id]/fichiers.
// Règles d'accès : lib/btp/contas-serveur.ts. Sans la migration 20261204c : GET `disponible: false`, écritures 503
// `migration_requise`. Un employé ne modifie ni ne retire une conta remboursée entre-temps : la condition est posée sur
// l'écriture elle-même (409), pas seulement sur la lecture qui la précède.
// ═══════════════════════════════════════════════════════════════════════════════

/** PostgREST rend 1000 lignes au plus par requête (max-rows) : totaux de l'année lus par pages, 20 au plus. */
const PAGES_ANNEE_MAX = 20

const nomsDesMembres = (membres: readonly MembreEspace[]) => membres
  .filter(m => m.actif !== false)
  .map(m => ({ id: m.id, nom: nomDeLaFiche(m) }))
  .filter(m => m.nom)
  .sort((a, b) => a.nom.localeCompare(b.nom))

const indisponible = (acces: AccesContas) =>
  NextResponse.json({ disponible: false, gestion: acces.gestion, contas: [] }, { headers: SANS_CACHE })

/** Les contas que le compte voit (filtreVisibilite), entre deux dates. */
function requeteVisible(acces: AccesContas, visibilite: string | null, colonnes: string, de: string, a: string) {
  const requete = supabaseAdmin.from(TABLE_CONTAS).select(colonnes)
    .eq('owner_id', acces.societeId).gte('date_depense', de).lte('date_depense', a)
  return visibilite ? requete.or(visibilite) : requete
}

async function reponseMois(acces: AccesContas, mois: string, liens: boolean): Promise<NextResponse> {
  // NIF de la société à donner en caisse : rappelé dans le formulaire (case « Fatura com o NIF da empresa »).
  const [membres, nifSociete] = await Promise.all([lireMembres(acces.societeId), lireNifSociete(acces.societeId)])
  const visibilite = filtreVisibilite(acces, ficheDuCompte(acces, membres))
  const { de, a } = bornesDuMois(mois)
  const { data, error } = await requeteVisible(acces, visibilite, '*', de, a)
    .order('date_depense', { ascending: false }).order('created_at', { ascending: false }).limit(PLAFOND_CONTAS_LECTURE)
  if (tableAbsente(error)) return indisponible(acces)
  if (error) throw new Error(`contas illisibles : ${error.message}`)
  const lignes = (data ?? []) as unknown as LigneConta[]
  const contas = (await contasPourEcran(acces, lignes)).sort(comparerContas)
  const corps: Record<string, unknown> = {
    disponible: true, gestion: acces.gestion, contas, plafondAtteint: lignes.length >= PLAFOND_CONTAS_LECTURE, nifSociete,
  }
  if (acces.gestion) {
    corps.membres = nomsDesMembres(membres)
    corps.chantiers = await lireChantiersOuverts(acces.societeId)
  }
  if (liens) corps.liens = await liensDuMois(acces, lignes)
  return NextResponse.json(corps, { headers: SANS_CACHE })
}

async function reponseAnnee(acces: AccesContas, annee: string): Promise<NextResponse> {
  const visibilite = filtreVisibilite(acces, ficheDuCompte(acces, await lireMembres(acces.societeId)))
  const totaux = Array.from({ length: 12 }, () => 0)
  const parPage = PLAFOND_CONTAS_LECTURE
  for (let page = 0; page < PAGES_ANNEE_MAX; page += 1) {
    // Ordre complet (date puis identifiant) : chaque page reprend exactement où la précédente s'arrête.
    const { data, error } = await requeteVisible(acces, visibilite, 'date_depense, valeur', `${annee}-01-01`, `${annee}-12-31`)
      .order('date_depense', { ascending: true }).order('id', { ascending: true }).range(page * parPage, (page + 1) * parPage - 1)
    if (tableAbsente(error)) return indisponible(acces)
    if (error) throw new Error(`contas illisibles : ${error.message}`)
    const lignes = (data ?? []) as unknown as Array<{ date_depense: string; valeur: number | string }>
    for (const l of lignes) totaux[Number(String(l.date_depense).slice(5, 7)) - 1] += Number(l.valeur) || 0
    if (lignes.length < parPage) {
      return NextResponse.json({ disponible: true, totaux: totaux.map(t => Math.round(t * 100) / 100), plafondAtteint: false }, { headers: SANS_CACHE })
    }
  }
  return NextResponse.json({ disponible: true, totaux: totaux.map(t => Math.round(t * 100) / 100), plafondAtteint: true }, { headers: SANS_CACHE })
}

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_get_${user.id}`, 60, 60_000))) return rateLimitResponse()

  const params = request.nextUrl.searchParams
  const mois = params.get('mois')
  const annee = params.get('annee')
  const anneeValide = annee !== null && /^\d{4}$/.test(annee) && Number(annee) >= 2000
  if (mois === null ? !anneeValide : !moisValide(mois)) return refusContas(400, 'periode_invalide')
  const liens = mois !== null && params.get('liens') === '1'
  if (liens && !(await checkRateLimit(`btp_contas_liens_${user.id}`, 10, 60_000))) return rateLimitResponse()

  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    return mois === null ? await reponseAnnee(acces, String(annee)) : await reponseMois(acces, mois, liens)
  } catch (err) {
    if (err instanceof MigrationRequise) return NextResponse.json({ disponible: false, contas: [] }, { headers: SANS_CACHE })
    return erreurContas('GET', err)
  }
}

/** Adresse signée (10 minutes) de chaque justificatif des contas lues, par identifiant de fichier. */
async function liensDuMois(acces: AccesContas, lignes: readonly LigneConta[]): Promise<Record<string, string>> {
  const fichiers = [...(await lireFichiers(acces.societeId, lignes.map(l => l.id))).values()].flat()
    .filter(f => cheminDeLaConta(f.chemin, acces.societeId, f.conta_id))
  const urls: Record<string, string> = {}
  if (fichiers.length === 0) return urls
  const { data, error } = await supabaseAdmin.storage.from(SEAU_CONTAS)
    .createSignedUrls(fichiers.map(f => f.chemin), DUREE_URL_FICHIER_CONTA_S)
  if (error) throw new Error(`adresses signées : ${error.message}`)
  const idParChemin = new Map(fichiers.map(f => [f.chemin, f.id]))
  for (const signee of data ?? []) {
    const id = signee.path ? idParChemin.get(signee.path) : undefined
    if (id && signee.signedUrl && !signee.error) urls[id] = signee.signedUrl
  }
  return urls
}

/**
 * Personne qui a fait la dépense. La gestion peut désigner la fiche d'un employé de la société ; un employé, jamais une
 * autre fiche que la sienne. Sans fiche désignée : celle du compte connecté (relié par son e-mail), sinon son nom.
 */
function personneDeLaConta(acces: AccesContas, membres: readonly MembreEspace[], membreId: string | null):
  { membre_id: string | null; nom_employe: string } | NextResponse {
  const fiche = ficheDuCompte(acces, membres)
  if (membreId !== null && membreId !== fiche?.id) {
    if (!acces.gestion) return refusContas(403, 'employe_reserve')
    const choisie = membres.find(m => m.id === membreId)
    if (!choisie) return refusContas(422, 'employe_inconnu')
    return { membre_id: choisie.id, nom_employe: nomDeLaFiche(choisie) || nomDuCompte(acces.user) }
  }
  if (fiche) return { membre_id: fiche.id, nom_employe: nomDeLaFiche(fiche) || nomDuCompte(acces.user) }
  return { membre_id: null, nom_employe: nomDuCompte(acces.user) }
}

/** Contrôles communs à la création et à la modification : date pas dans l'avenir, obra de la société. */
async function refusDeLaSaisie(acces: AccesContas, saisie: ContaSaisie): Promise<NextResponse | null> {
  if (saisie.date > dateAuPlusTard()) return refusContas(400, 'date_future')
  if (saisie.chantierId && !(await chantierDeLaSociete(acces.societeId, saisie.chantierId))) return refusContas(422, 'chantier_inconnu')
  return null
}

const colonnesDeLaSaisie = (saisie: ContaSaisie) => ({
  date_depense: saisie.date, categorie: saisie.categorie, valeur: saisie.valeur, fournisseur: saisie.fournisseur,
  description: saisie.description, chantier_id: saisie.chantierId, paye_par: saisie.payePar,
})

/**
 * nif_empresa, seulement quand la saisie change la valeur actuelle (`avant` : vrai pour une nouvelle conta, comme la
 * colonne par défaut) : tant que la migration 20261206c n'est pas appliquée, une conta « avec NIF » s'enregistre sans
 * nommer la colonne ; seule une case décochée la nomme, et le refus dit alors ce qui manque (nif_indisponible).
 */
const colonneNif = (saisie: ContaSaisie, avant: boolean) => (saisie.nifEmpresa === avant ? {} : { nif_empresa: saisie.nifEmpresa })

/** La modification dit-elle la case ? Absente, nulle ou vide, le schéma la lirait « avec NIF ». */
const caseNifEnvoyee = (brute: Record<string, unknown>) => brute.nifEmpresa !== undefined && brute.nifEmpresa !== null && brute.nifEmpresa !== ''

/** Champs et justificatifs d'une nouvelle conta, contrôlés ; ou la réponse de refus. */
async function lireEnvoi(request: NextRequest): Promise<{ saisie: ContaSaisie; fichiers: FichierControle[] } | NextResponse> {
  let formulaire: FormData
  try {
    formulaire = await request.formData()
  } catch {
    return refusContas(400, 'formulaire_invalide')
  }
  const champ = (nom: string) => {
    const valeur = formulaire.get(nom)
    return typeof valeur === 'string' ? valeur : undefined
  }
  const saisie = contaSchema.safeParse({
    date: champ('date'), categorie: champ('categorie'), valeur: champ('valeur'), fournisseur: champ('fournisseur'),
    description: champ('description'), chantierId: champ('chantierId'), payePar: champ('payePar'), membreId: champ('membreId'),
    nifEmpresa: champ('nifEmpresa'),
  })
  if (!saisie.success) return refusContas(400, 'saisie_invalide')

  const envoyes = formulaire.getAll('fichier').filter((f): f is File => f instanceof File)
  if (envoyes.length > MAX_FICHIERS_PAR_CONTA) return refusContas(400, 'trop_de_fichiers')
  const fichiers: FichierControle[] = []
  for (const f of envoyes) {
    const controle = await controlerFichierConta(f)
    if (controle instanceof NextResponse) return controle
    fichiers.push(controle)
  }
  return { saisie: saisie.data, fichiers }
}

/** Enregistre la conta puis ses justificatifs ; sans eux, la conta est retirée (l'employé recommence avec ses photos). */
async function enregistrerConta(acces: AccesContas, saisie: ContaSaisie, fichiers: readonly FichierControle[]): Promise<NextResponse> {
  const refusSaisie = await refusDeLaSaisie(acces, saisie)
  if (refusSaisie) return refusSaisie
  const personne = personneDeLaConta(acces, await lireMembres(acces.societeId), saisie.membreId)
  if (personne instanceof NextResponse) return personne

  const id = crypto.randomUUID()
  const { data, error } = await supabaseAdmin.from(TABLE_CONTAS)
    .insert({ id, owner_id: acces.societeId, auteur_id: acces.user.id, ...personne, ...colonnesDeLaSaisie(saisie), ...colonneNif(saisie, true) })
    .select('*').single()
  if (tableAbsente(error)) return refusContas(503, 'migration_requise')
  if (colonneNifAbsente(error)) return refusContas(503, 'nif_indisponible')
  if (error) throw new Error(`enregistrement de la conta : ${error.message}`)
  try {
    await deposerFichiersConta(acces.societeId, id, fichiers)
  } catch (err) {
    const { error: erreurRetrait } = await supabaseAdmin.from(TABLE_CONTAS).delete().eq('owner_id', acces.societeId).eq('id', id)
    if (erreurRetrait) throw new Error(`conta sans justificatifs, non retirée : ${erreurRetrait.message}`)
    throw err
  }
  const [conta] = await contasPourEcran(acces, [data as LigneConta])
  return NextResponse.json({ conta }, { status: 201, headers: SANS_CACHE })
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_post_${user.id}`, 20, 60_000))) return rateLimitResponse()
  // Avant de lire l'envoi : un compte qui n'est pas d'une société BTP ne fait pas lire ses fichiers au serveur.
  if (getUserRole(user) !== 'pro_societe') return refusContas(403, 'reserve_btp')
  const tropLourd = refusTailleEnvoi(request, TAILLE_MAX_ENVOI_CONTA)
  if (tropLourd) return tropLourd

  const envoi = await lireEnvoi(request)
  if (envoi instanceof NextResponse) return envoi
  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    return await enregistrerConta(acces, envoi.saisie, envoi.fichiers)
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('POST', err)
  }
}

const patchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('modifier'), id: z.string(), conta: z.record(z.string(), z.unknown()) }),
  z.object({ action: z.literal('rembourser'), id: z.string(), date: z.string().optional() }),
  z.object({ action: z.literal('annuler_remboursement'), id: z.string() }),
])
type DemandePatch = z.infer<typeof patchSchema>

/** Les colonnes à écrire changent-elles ce qu'un remboursement paie : le montant, la date ou la personne remboursée ? */
function changeCeQuiEstRembourse(conta: LigneConta, colonnes: Record<string, unknown>): boolean {
  return Math.round(Number(colonnes.valeur) * 100) !== Math.round(Number(conta.valeur) * 100)
    || colonnes.date_depense !== conta.date_depense
    || ('membre_id' in colonnes && colonnes.membre_id !== conta.membre_id)
}

/** Colonnes à écrire pour « modifier » ; ou la réponse de refus. */
async function modificationsDeLaSaisie(acces: AccesContas, conta: LigneConta, brute: Record<string, unknown>): Promise<Record<string, unknown> | NextResponse> {
  const refus = refusSiNonModifiable(acces, conta, 'modification_refusee')
  if (refus) return refus
  const saisie = contaSchema.safeParse(brute)
  if (!saisie.success) return refusContas(400, 'saisie_invalide')
  const refusSaisie = await refusDeLaSaisie(acces, saisie.data)
  if (refusSaisie) return refusSaisie
  // Conta remboursée passée « payée par la société » : sa date de remboursement s'effacerait sans trace et la conta
  // redeviendrait supprimable (décision du 06/12/2026 : le remboursement garde sa trace). Annuler d'abord le
  // remboursement, comme pour un retrait.
  if (conta.rembourse_le && saisie.data.payePar === 'societe') return refusContas(409, 'rembourse_paye_societe')
  // La personne ne change que par la gestion ; un employé garde celle de la conta.
  const personne = acces.gestion && saisie.data.membreId !== conta.membre_id
    ? personneDeLaConta(acces, await lireMembres(acces.societeId), saisie.data.membreId)
    : null
  if (personne instanceof NextResponse) return personne
  const colonnes = { ...colonnesDeLaSaisie(saisie.data), ...(personne ?? {}) }
  // Conta remboursée (décision du 06/12/2026, « méthode pro ») : le remboursement payé fixe son montant, sa date et la
  // personne remboursée. La gestion peut encore la reclasser (catégorie, obra, fournisseur, note, NIF), pas les changer.
  if (conta.rembourse_le && changeCeQuiEstRembourse(conta, colonnes)) return refusContas(409, 'rembourse_montant_fige')
  return {
    ...colonnes,
    // Envoi sans la case (écran d'avant le 06/12/2026, encore ouvert) : la valeur en base est gardée, jamais remise à vrai.
    ...(caseNifEnvoyee(brute) ? colonneNif(saisie.data, conta.nif_empresa !== false) : {}),
    // Payée par la société : plus rien à rembourser.
    ...(saisie.data.payePar === 'societe' ? { rembourse_le: null } : {}),
  }
}

/** Colonnes à écrire pour un remboursement (marqué ou annulé, gestion seulement) ; ou la réponse de refus. */
function modificationsDuRemboursement(acces: AccesContas, conta: LigneConta, demande: Exclude<DemandePatch, { action: 'modifier' }>): Record<string, unknown> | NextResponse {
  if (!acces.gestion) return refusContas(403, 'remboursement_reserve')
  if (demande.action === 'annuler_remboursement') return { rembourse_le: null }
  if (conta.paye_par !== 'employe') return refusContas(409, 'rien_a_rembourser')
  // Date du téléphone de la gestion ; à défaut, le jour UTC du serveur.
  const date = demande.date ?? dateDuJour(new Date(), true)
  if (!dateValide(date) || date > dateAuPlusTard()) return refusContas(400, 'date_invalide')
  return { rembourse_le: date }
}

/** Ce que l'écriture refusée voulait faire, pour dire pourquoi (refusConcurrent). */
function raisonDuRefus(demande: DemandePatch, passeSociete: boolean, changeLeRembourse: boolean): string {
  if (passeSociete) return 'passer_societe'
  if (changeLeRembourse) return 'montant_fige'
  return demande.action
}

/** Écrit les colonnes modifiées sous les conditions de la lecture ; rend la ligne écrite, ou la réponse de refus. */
async function ecrireModification(acces: AccesContas, conta: LigneConta, demande: DemandePatch, modifications: Record<string, unknown>): Promise<LigneConta | NextResponse> {
  let requete = supabaseAdmin.from(TABLE_CONTAS)
    .update({ ...modifications, updated_at: new Date().toISOString() })
    .eq('owner_id', acces.societeId).eq('id', conta.id)
  const passeSociete = demande.action === 'modifier' && 'rembourse_le' in modifications
  const changeLeRembourse = demande.action === 'modifier' && changeCeQuiEstRembourse(conta, modifications)
  // Remboursée entre la lecture et l'écriture : l'employé ne la modifie plus, et la gestion ne la passe pas « payée
  // par la société » (la date de remboursement s'effacerait) ni ne change ce que le remboursement a payé (montant,
  // date, personne : remboursement marqué depuis un autre poste pendant la modification).
  if (!acces.gestion) requete = requete.eq('auteur_id', acces.user.id).is('rembourse_le', null)
  else if (passeSociete || changeLeRembourse) requete = requete.is('rembourse_le', null)
  if (demande.action === 'rembourser') requete = requete.eq('paye_par', 'employe')
  const { data, error } = await requete.select('*').maybeSingle()
  if (colonneNifAbsente(error)) return refusContas(503, 'nif_indisponible')
  if (error) throw new Error(`modification de la conta : ${error.message}`)
  if (!data) return refusConcurrent(acces, conta.id, raisonDuRefus(demande, passeSociete, changeLeRembourse))
  return data as LigneConta
}

export async function PATCH(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_patch_${user.id}`, 60, 60_000))) return rateLimitResponse()

  const corps = patchSchema.safeParse(await request.json().catch(() => null))
  if (!corps.success || !estUuidConta(corps.data.id)) return refusContas(400, 'saisie_invalide')
  const demande = corps.data
  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    const conta = await lireConta(acces.societeId, demande.id)
    // Une conta d'un autre employé répond comme une conta inexistante.
    if (!conta || !peutVoir(acces, ficheDuCompte(acces, await lireMembres(acces.societeId)), conta)) return refusContas(404, 'introuvable')

    const modifications = demande.action === 'modifier'
      ? await modificationsDeLaSaisie(acces, conta, demande.conta)
      : modificationsDuRemboursement(acces, conta, demande)
    if (modifications instanceof NextResponse) return modifications

    const ecrite = await ecrireModification(acces, conta, demande, modifications)
    if (ecrite instanceof NextResponse) return ecrite
    const [ecran] = await contasPourEcran(acces, [ecrite])
    return NextResponse.json({ conta: ecran }, { headers: SANS_CACHE })
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('PATCH', err)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_delete_${user.id}`, 30, 60_000))) return rateLimitResponse()

  const id = request.nextUrl.searchParams.get('id')
  if (!estUuidConta(id)) return refusContas(400, 'conta_invalide')
  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    const fiche = ficheDuCompte(acces, await lireMembres(acces.societeId))
    const conta = await lireConta(acces.societeId, id)
    if (!conta || !peutVoir(acces, fiche, conta)) return refusContas(404, 'introuvable')
    // Jamais une conta remboursée, pas même par la gestion : elle annule d'abord le remboursement (peutRetirer).
    const refus = refusSiNonRetirable(acces, conta, 'retrait_refuse')
    if (refus) return refus

    const chemins = (await lireFichiers(acces.societeId, [conta.id])).get(conta.id)?.map(f => f.chemin) ?? []
    // La ligne d'abord (ses justificatifs suivent par cascade) : c'est elle qui ouvre l'accès aux fichiers.
    let requete = supabaseAdmin.from(TABLE_CONTAS).delete().eq('owner_id', acces.societeId).eq('id', conta.id)
    if (!acces.gestion) requete = requete.eq('auteur_id', acces.user.id)
    // Remboursée entre la lecture et le retrait : la conta reste, pour tous.
    requete = requete.is('rembourse_le', null)
    const { data, error } = await requete.select('id')
    if (error) throw new Error(`retrait de la conta : ${error.message}`)
    if (!data?.length) return await refusConcurrent(acces, conta.id, 'retirer')
    await retirerDuSeau(acces.societeId, conta.id, chemins)
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE })
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('DELETE', err)
  }
}
