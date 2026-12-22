import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { DUREE_CACHE_DEPOT } from '@/lib/storage/dossiers-depot'
import { typeDocument } from '@/lib/ai/relais'
import { nomFichierPropre } from '@/lib/btp/documents-salaries'
import { chantierDeLaSociete, refusTailleEnvoi } from '@/lib/btp/contas-serveur'
import {
  SEAU_DOCUMENTS_OBRA,
  TABLE_DOCUMENTS_OBRA,
  TAILLE_MAX_DOCUMENT_OBRA,
  cheminDeLObra,
  cheminDocumentObra,
  comparerDocumentsObra,
  documentObraPourEcran,
  estCategorieDocumentObra,
  estUuidObra,
  extensionDocumentObra,
  titreParDefautObra,
  titreSaisiObra,
  type LigneDocumentObra,
} from '@/lib/btp/documents-obra'
import {
  SANS_CACHE,
  erreurServeur,
  lireDocumentObra,
  lireDocumentsDeLObra,
  lireGestionObras,
  refus,
  tropDeDemandes,
} from '@/lib/btp/documents-obra-serveur'
import { TABLE_ABSENTE } from '@/lib/btp/pointage-serveur'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/documents-obra — documents d'une obra pour l'équipe (18/12/2026), gérés depuis l'écran Obras du site
//   GET    ?obra=<obra>  : documents de l'obra
//   POST   multipart     : dépôt d'un document — champs fichier, obra, categorie, titre?, langue?
//   DELETE ?id=<document> : retrait
// Réservé à la gestion (compte qui modifie les obras) : lib/btp/documents-obra-serveur.ts. Les salariés lisent ces
// documents dans l'appli Vitfix Equipa (/api/btp/equipa/obra) ; ouvrir un document : /api/btp/documents-obra/[id].
// ═══════════════════════════════════════════════════════════════════════════════

/** Envoi annoncé au-delà du fichier maximal et de ses champs : refusé avant d'être lu. */
const ENVOI_MAX = TAILLE_MAX_DOCUMENT_OBRA + 64 * 1024

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_obra_get_${user.id}`, 60, 60_000))) return tropDeDemandes()

  const obra = request.nextUrl.searchParams.get('obra')
  if (!estUuidObra(obra)) return refus(400, 'obra_invalide')
  try {
    const gestion = await lireGestionObras(user)
    if (gestion instanceof NextResponse) return gestion
    // Obra de la société seulement : une obra supprimée entre-temps (ou d'une autre société) se dit introuvable.
    if (!(await chantierDeLaSociete(gestion.societeId, obra))) return refus(404, 'obra_introuvable')
    const lignes = await lireDocumentsDeLObra(gestion.societeId, obra)
    if (lignes === null) return NextResponse.json({ documents: [], disponible: false }, { headers: SANS_CACHE })
    const documents = lignes.map(documentObraPourEcran).sort(comparerDocumentsObra)
    return NextResponse.json({ documents, disponible: true }, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('GET', err)
  }
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_obra_post_${user.id}`, 20, 60_000))) return tropDeDemandes()
  // Avant de lire le fichier : un compte qui n'est pas d'une société BTP ne fait pas lire son envoi au serveur.
  if (getUserRole(user) !== 'pro_societe') return refus(403, 'reserve_btp')
  const tropLourd = refusTailleEnvoi(request, ENVOI_MAX)
  if (tropLourd) return tropLourd

  let formulaire: FormData
  try {
    formulaire = await request.formData()
  } catch {
    return refus(400, 'formulaire_invalide')
  }
  const champ = (nom: string) => {
    const valeur = formulaire.get(nom)
    return typeof valeur === 'string' && valeur !== '' ? valeur : undefined
  }
  // En minuscules, comme la base relit chantier_id : le chemin de rangement doit le reprendre tel quel (cheminDeLObra).
  const obra = champ('obra')?.toLowerCase()
  const categorie = champ('categorie')
  const titreSaisi = titreSaisiObra(champ('titre'))
  if (!estUuidObra(obra) || !estCategorieDocumentObra(categorie) || titreSaisi === null) return refus(400, 'saisie_invalide')

  const fichier = formulaire.get('fichier')
  if (!(fichier instanceof File)) return refus(400, 'fichier_manquant')
  if (fichier.size === 0) return refus(400, 'fichier_vide')
  if (fichier.size > TAILLE_MAX_DOCUMENT_OBRA) return refus(413, 'fichier_trop_lourd')

  try {
    const gestion = await lireGestionObras(user)
    if (gestion instanceof NextResponse) return gestion
    // Seule une obra de la société reçoit un document (la base ne contrôle pas le propriétaire de l'obra).
    if (!(await chantierDeLaSociete(gestion.societeId, obra))) return refus(404, 'obra_introuvable')

    // Type réel d'après les premiers octets : le nom et le type annoncés par le navigateur peuvent mentir.
    const octets = new Uint8Array(await fichier.arrayBuffer())
    const type = typeDocument(octets.subarray(0, 16))
    const extension = type ? extensionDocumentObra(type) : undefined
    if (!type || !extension) return refus(415, 'type_refuse')

    const id = crypto.randomUUID()
    const chemin = cheminDocumentObra(gestion.societeId, obra, id, extension)
    const nomFichier = nomFichierPropre(fichier.name, extension)
    const titre = titreSaisi || titreParDefautObra(nomFichier, categorie, champ('langue') === 'pt')

    const { error: erreurDepot } = await supabaseAdmin.storage
      .from(SEAU_DOCUMENTS_OBRA)
      .upload(chemin, octets, { contentType: type, upsert: false, cacheControl: DUREE_CACHE_DEPOT })
    if (erreurDepot) {
      // Seau absent : la migration 20261218 n'est pas appliquée.
      if (/bucket not found/i.test(erreurDepot.message)) return refus(503, 'migration_requise')
      throw new Error(`dépôt du fichier : ${erreurDepot.message}`)
    }

    const ligne = {
      id, owner_id: gestion.societeId, chantier_id: obra, categorie, titre, chemin, nom_fichier: nomFichier,
      type_mime: type, taille: fichier.size, depose_par: user.id,
    }
    const { data, error } = await supabaseAdmin.from(TABLE_DOCUMENTS_OBRA).insert(ligne).select('*').single()
    if (error) {
      // Rien ne désigne le fichier : il est retiré, pour ne pas laisser d'orphelin dans le seau.
      const { error: erreurRetrait } = await supabaseAdmin.storage.from(SEAU_DOCUMENTS_OBRA).remove([chemin])
      if (erreurRetrait) logger.warn('[btp/documents-obra] fichier orphelin après un enregistrement refusé', { chemin })
      if (TABLE_ABSENTE.has(String(error.code))) return refus(503, 'migration_requise')
      throw new Error(`enregistrement du document : ${error.message}`)
    }
    return NextResponse.json({ document: documentObraPourEcran(data as LigneDocumentObra) }, { status: 201, headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('POST', err)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_obra_delete_${user.id}`, 30, 60_000))) return tropDeDemandes()

  const id = request.nextUrl.searchParams.get('id')
  if (!estUuidObra(id)) return refus(400, 'document_invalide')
  try {
    const gestion = await lireGestionObras(user)
    if (gestion instanceof NextResponse) return gestion
    const document = await lireDocumentObra(gestion.societeId, id)
    if (document === 'table_absente') return refus(503, 'migration_requise')
    if (!document) return refus(404, 'introuvable')

    // La ligne d'abord : c'est elle qui ouvre l'accès au fichier. Un fichier resté seul dans le seau privé n'est plus
    // désigné par rien ni servi à personne ; il est journalisé pour être retiré à la main.
    const { error } = await supabaseAdmin.from(TABLE_DOCUMENTS_OBRA).delete().eq('owner_id', gestion.societeId).eq('id', id)
    if (error) throw new Error(`retrait du document : ${error.message}`)
    // Seul un fichier rangé sous cette société et cette obra est retiré du seau.
    if (!cheminDeLObra(document.chemin, gestion.societeId, document.chantier_id)) {
      logger.error('[btp/documents-obra] chemin de stockage refusé au retrait', { document: document.id })
    } else {
      const { error: erreurRetrait } = await supabaseAdmin.storage.from(SEAU_DOCUMENTS_OBRA).remove([document.chemin])
      if (erreurRetrait) logger.warn('[btp/documents-obra] fichier non retiré du seau', { chemin: document.chemin, error: erreurRetrait.message })
    }
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('DELETE', err)
  }
}
