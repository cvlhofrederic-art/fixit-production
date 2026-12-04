import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import {
  DUREE_URL_FICHIER_CONTA_S,
  MAX_FICHIERS_PAR_CONTA,
  SEAU_CONTAS,
  TABLE_CONTAS,
  TABLE_FICHIERS_CONTAS,
  TAILLE_MAX_FICHIER_CONTA,
  cheminDeLaConta,
  estUuidConta,
  type LigneConta,
} from '@/lib/btp/contas'
import {
  MigrationRequise,
  SANS_CACHE,
  erreurContas,
  ficheDuCompte,
  lireAccesContas,
  lireConta,
  lireFichiers,
  lireMembres,
  peutModifier,
  peutVoir,
  refusContas,
  refusTailleEnvoi,
  retirerDuSeau,
  type AccesContas,
} from '@/lib/btp/contas-serveur'
import { controlerFichierConta, deposerFichiersConta } from '@/lib/storage/contas-btp'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/contas/[id]/fichiers — justificatifs d'une conta (photos, PDF), 04/12/2026
//   GET    ?f=<fichier>[&telecharger=1] : adresse signée de 10 minutes (ouvrir, ou télécharger sous son nom)
//   POST   multipart « fichier »         : un justificatif de plus (6 au plus par conta)
//   DELETE ?f=<fichier>                  : retrait d'un justificatif
// Conta d'une autre société, ou d'un autre employé pour un compte en Lecture : 404, sans dire si elle existe. Ajouter
// ou retirer : mêmes droits que modifier la conta (lib/btp/contas-serveur.ts, peutModifier).
// ═══════════════════════════════════════════════════════════════════════════════

type Contexte = { params: Promise<{ id: string }> }

/** La conta, si le compte la voit ; sinon la réponse de refus. */
async function contaVisible(acces: AccesContas, id: string): Promise<LigneConta | NextResponse> {
  const fiche = ficheDuCompte(acces, await lireMembres(acces.societeId))
  const conta = await lireConta(acces.societeId, id)
  if (!conta || !peutVoir(acces, fiche, conta)) return refusContas(404, 'introuvable')
  return conta
}

/** Marque la conta comme modifiée (ordre de la liste, relecture de l'écran). */
async function toucher(societeId: string, contaId: string): Promise<void> {
  const { error } = await supabaseAdmin.from(TABLE_CONTAS).update({ updated_at: new Date().toISOString() })
    .eq('owner_id', societeId).eq('id', contaId)
  if (error) logger.warn('[btp/contas] date de modification non posée', { error: error.message })
}

export async function GET(request: NextRequest, { params }: Contexte) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_url_${user.id}`, 120, 60_000))) return rateLimitResponse()

  const { id } = await params
  const fichierId = request.nextUrl.searchParams.get('f')
  if (!estUuidConta(id) || !estUuidConta(fichierId)) return refusContas(400, 'fichier_invalide')
  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    const conta = await contaVisible(acces, id)
    if (conta instanceof NextResponse) return conta
    const fichier = (await lireFichiers(acces.societeId, [conta.id])).get(conta.id)?.find(f => f.id === fichierId)
    if (!fichier) return refusContas(404, 'introuvable')
    // Chemin relu en base : il doit être rangé sous cette société et cette conta, rien d'autre n'est signé.
    if (!cheminDeLaConta(fichier.chemin, acces.societeId, conta.id)) {
      logger.error('[btp/contas] chemin de stockage refusé', { fichier: fichier.id })
      return refusContas(400, 'chemin_invalide')
    }
    const telecharger = request.nextUrl.searchParams.get('telecharger') === '1'
    const { data: signee, error } = await supabaseAdmin.storage
      .from(SEAU_CONTAS)
      .createSignedUrl(fichier.chemin, DUREE_URL_FICHIER_CONTA_S, telecharger ? { download: fichier.nom_fichier } : undefined)
    if (error || !signee?.signedUrl) throw new Error(`adresse signée : ${error?.message ?? 'vide'}`)
    return NextResponse.json(
      { url: signee.signedUrl, expiresInSeconds: DUREE_URL_FICHIER_CONTA_S, nom: fichier.nom_fichier, typeMime: fichier.type_mime },
      { headers: SANS_CACHE },
    )
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('GET fichier', err)
  }
}

export async function POST(request: NextRequest, { params }: Contexte) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_post_${user.id}`, 20, 60_000))) return rateLimitResponse()
  if (getUserRole(user) !== 'pro_societe') return refusContas(403, 'reserve_btp')

  const { id } = await params
  if (!estUuidConta(id)) return refusContas(400, 'conta_invalide')
  const tropLourd = refusTailleEnvoi(request, TAILLE_MAX_FICHIER_CONTA + 64 * 1024)
  if (tropLourd) return tropLourd
  let formulaire: FormData
  try {
    formulaire = await request.formData()
  } catch {
    return refusContas(400, 'formulaire_invalide')
  }
  const fichier = formulaire.get('fichier')
  if (!(fichier instanceof File)) return refusContas(400, 'fichier_manquant')
  const controle = await controlerFichierConta(fichier)
  if (controle instanceof NextResponse) return controle

  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    const conta = await contaVisible(acces, id)
    if (conta instanceof NextResponse) return conta
    if (!peutModifier(acces, conta)) return refusContas(403, conta.rembourse_le ? 'deja_rembourse' : 'modification_refusee')
    const existants = (await lireFichiers(acces.societeId, [conta.id])).get(conta.id) ?? []
    if (existants.length >= MAX_FICHIERS_PAR_CONTA) return refusContas(409, 'trop_de_fichiers')

    const [ligne] = await deposerFichiersConta(acces.societeId, conta.id, [controle])
    await toucher(acces.societeId, conta.id)
    return NextResponse.json(
      { fichier: { id: ligne.id, nom: ligne.nom_fichier, type: ligne.type_mime, taille: ligne.taille } },
      { status: 201, headers: SANS_CACHE },
    )
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('POST fichier', err)
  }
}

export async function DELETE(request: NextRequest, { params }: Contexte) {
  const user = await getAuthUser(request)
  if (!user) return refusContas(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_contas_delete_${user.id}`, 30, 60_000))) return rateLimitResponse()

  const { id } = await params
  const fichierId = request.nextUrl.searchParams.get('f')
  if (!estUuidConta(id) || !estUuidConta(fichierId)) return refusContas(400, 'fichier_invalide')
  try {
    const acces = await lireAccesContas(user)
    if (acces instanceof NextResponse) return acces
    const conta = await contaVisible(acces, id)
    if (conta instanceof NextResponse) return conta
    if (!peutModifier(acces, conta)) return refusContas(403, conta.rembourse_le ? 'deja_rembourse' : 'modification_refusee')
    const fichier = (await lireFichiers(acces.societeId, [conta.id])).get(conta.id)?.find(f => f.id === fichierId)
    if (!fichier) return refusContas(404, 'introuvable')

    // La ligne d'abord : c'est elle qui ouvre l'accès au fichier.
    const { error } = await supabaseAdmin.from(TABLE_FICHIERS_CONTAS).delete()
      .eq('owner_id', acces.societeId).eq('conta_id', conta.id).eq('id', fichier.id)
    if (error) throw new Error(`retrait du justificatif : ${error.message}`)
    await retirerDuSeau(acces.societeId, conta.id, [fichier.chemin])
    await toucher(acces.societeId, conta.id)
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE })
  } catch (err) {
    if (err instanceof MigrationRequise) return refusContas(503, 'migration_requise')
    return erreurContas('DELETE fichier', err)
  }
}
