import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser, getUserRole } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { DUREE_CACHE_DEPOT } from '@/lib/storage/dossiers-depot'
import { typeDocument } from '@/lib/ai/relais'
import {
  CATEGORIES_DU_SALARIE,
  CATEGORIES_ENTREPRISE,
  CATEGORIES_FICHE,
  DUREE_URL_DOCUMENT_S,
  SEAU_DOCUMENTS_SALARIES,
  TABLE_DOCUMENTS_SALARIES,
  TAILLE_MAX_DOCUMENT,
  TYPES_DOCUMENT,
  cheminDeLaFiche,
  cheminDuDocument,
  comparerDocuments,
  depotSchema,
  documentPourEcran,
  estCibleDocuments,
  estUuid,
  ficheDeLaCible,
  nomFichierPropre,
  periodeDuMois,
  peutRetirer,
  titreParDefaut,
  type LigneDocumentSalarie,
} from '@/lib/btp/documents-salaries'
import {
  TABLE_ABSENTE_CODES,
  erreurServeur,
  ficheDuSalarie,
  lireAccesDocuments,
  lireDocument,
  lireDocumentsDeLaFiche,
  noterLecture,
  peutLireFiche,
  refus,
} from '@/lib/btp/documents-salaries-serveur'

// ═══════════════════════════════════════════════════════════════════════════════
// /api/btp/documents-salaries — documents des salariés d'une société BTP (04/12/2026)
//   GET    ?membre=<fiche>  : documents d'une fiche (gestion : toute fiche de la société ; salarié : la sienne)
//          ?membre=entreprise : documents de l'entreprise, pour tous ses salariés (gestion et tout salarié)
//          &liens=1         : chaque document avec son adresse signée de 10 minutes (« Tout télécharger »)
//   POST   multipart        : dépôt d'un document (gestion : documents de la fiche de tout salarié, et documents de
//                             l'entreprise ; salarié : un justificatif, sur sa fiche) — champs fichier, membreId (ou
//                             « entreprise »), categorie, titre?, mois? (AAAA-MM), langue?
//   DELETE ?id=<document>   : retrait (gestion : tout document ; salarié : un justificatif qu'il a envoyé)
// Règles d'accès : lib/btp/documents-salaries-serveur.ts. Ouvrir un document : /api/btp/documents-salaries/[id].
// ═══════════════════════════════════════════════════════════════════════════════

const SANS_CACHE = { 'Cache-Control': 'private, no-store' }

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_salaries_get_${user.id}`, 60, 60_000))) return rateLimitResponse()

  const cible = request.nextUrl.searchParams.get('membre')
  if (!estCibleDocuments(cible)) return refus(400, 'membre_invalide')
  const membreId = ficheDeLaCible(cible)
  const liens = request.nextUrl.searchParams.get('liens') === '1'
  if (liens && !(await checkRateLimit(`btp_docs_salaries_liens_${user.id}`, 10, 60_000))) return rateLimitResponse()
  try {
    const acces = await lireAccesDocuments(user)
    if (acces instanceof NextResponse) return acces
    if (!peutLireFiche(acces, membreId)) return refus(404, 'introuvable')
    const lignes = await lireDocumentsDeLaFiche(acces.societeId, membreId)
    if (lignes === null) return NextResponse.json({ documents: [], disponible: false }, { headers: SANS_CACHE })
    const documents = lignes.map(documentPourEcran).sort(comparerDocuments)
    if (!liens) return NextResponse.json({ documents, disponible: true }, { headers: SANS_CACHE })

    // « Tout télécharger » : une adresse signée de 10 minutes par document, chemin contrôlé avant toute signature.
    const sures = lignes.filter(l => cheminDeLaFiche(l.chemin, acces.societeId, l.membre_id))
    if (sures.length !== lignes.length) logger.error('[btp/documents-salaries] chemin de stockage refusé', { refuses: lignes.length - sures.length })
    const urlParId = new Map<string, string>()
    if (sures.length > 0) {
      const { data: signees, error } = await supabaseAdmin.storage
        .from(SEAU_DOCUMENTS_SALARIES).createSignedUrls(sures.map(l => l.chemin), DUREE_URL_DOCUMENT_S)
      if (error) throw new Error(`adresses signées : ${error.message}`)
      const idParChemin = new Map(sures.map(l => [l.chemin, l.id]))
      for (const signee of signees ?? []) {
        const id = signee.path ? idParChemin.get(signee.path) : undefined
        if (id && signee.signedUrl && !signee.error) urlParId.set(id, signee.signedUrl)
      }
    }
    // Le salarié qui télécharge les documents de SA fiche les a reçus : accusé de lecture.
    if (membreId !== null && ficheDuSalarie(acces)?.id === membreId) await noterLecture(acces.societeId, membreId, [...urlParId.keys()])
    return NextResponse.json(
      { documents: documents.map(d => ({ ...d, url: urlParId.get(d.id) ?? null })), disponible: true, expiresInSeconds: DUREE_URL_DOCUMENT_S },
      { headers: SANS_CACHE },
    )
  } catch (err) {
    return erreurServeur('GET', err)
  }
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_salaries_post_${user.id}`, 20, 60_000))) return rateLimitResponse()
  // Avant de lire le fichier : un compte qui n'est pas d'une société BTP ne fait pas lire son envoi au serveur.
  if (getUserRole(user) !== 'pro_societe') return refus(403, 'reserve_btp')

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
  const saisie = depotSchema.safeParse({
    membreId: champ('membreId'), categorie: champ('categorie'), titre: champ('titre'), mois: champ('mois'),
  })
  if (!saisie.success) return refus(400, 'saisie_invalide')
  const { categorie } = saisie.data
  // Fiche visée ; null : document de l'entreprise, pour tous ses salariés.
  const membreId = ficheDeLaCible(saisie.data.membreId)

  const fichier = formulaire.get('fichier')
  if (!(fichier instanceof File)) return refus(400, 'fichier_manquant')
  if (fichier.size === 0) return refus(400, 'fichier_vide')
  if (fichier.size > TAILLE_MAX_DOCUMENT) return refus(413, 'fichier_trop_lourd')

  // Fiche de paie : le mois est obligatoire ; ailleurs, il n'est pas gardé.
  const periode = categorie === 'fiche_paie' ? periodeDuMois(saisie.data.mois) : null
  if (categorie === 'fiche_paie' && !periode) return refus(400, 'mois_requis')

  try {
    const acces = await lireAccesDocuments(user)
    if (acces instanceof NextResponse) return acces
    // Un salarié n'envoie qu'un justificatif, sur sa propre fiche — y compris un salarié qui a aussi la gestion
    // (secrétaire) : son envoi reste celui d'un salarié. La gestion dépose les documents de la fiche de tout salarié de
    // la société, et ceux de l'entreprise.
    const propre = ficheDuSalarie(acces)
    const envoiDuSalarie = membreId !== null && propre?.id === membreId && CATEGORIES_DU_SALARIE.has(categorie)
    if (membreId === null) {
      if (!acces.gestion) return refus(403, 'depot_reserve')
      if (!CATEGORIES_ENTREPRISE.includes(categorie)) return refus(400, 'saisie_invalide')
    } else if (!envoiDuSalarie) {
      if (acces.gestion) {
        if (!acces.membres.some(m => m.id === membreId)) return refus(404, 'introuvable')
        if (!CATEGORIES_FICHE.includes(categorie)) return refus(400, 'saisie_invalide')
      } else {
        if (!propre) return refus(409, 'fiche_non_reliee')
        if (propre.id !== membreId) return refus(404, 'introuvable')
        return refus(403, 'categorie_reservee')
      }
    }

    // Type réel d'après les premiers octets : le nom et le type annoncés par le navigateur peuvent mentir.
    const octets = new Uint8Array(await fichier.arrayBuffer())
    const type = typeDocument(octets.subarray(0, 16))
    const extension = type ? TYPES_DOCUMENT[type] : undefined
    if (!type || !extension) return refus(415, 'type_refuse')

    const id = crypto.randomUUID()
    const chemin = cheminDuDocument(acces.societeId, membreId, id, extension)
    const isPt = champ('langue') === 'pt'
    const titre = saisie.data.titre || titreParDefaut(categorie, periode, isPt)

    const { error: erreurDepot } = await supabaseAdmin.storage
      .from(SEAU_DOCUMENTS_SALARIES)
      .upload(chemin, octets, { contentType: type, upsert: false, cacheControl: DUREE_CACHE_DEPOT })
    if (erreurDepot) {
      // Seau absent : la migration 20261204 n'est pas appliquée.
      if (/bucket not found/i.test(erreurDepot.message)) return refus(503, 'migration_requise')
      throw new Error(`dépôt du fichier : ${erreurDepot.message}`)
    }

    const ligne = {
      id, owner_id: acces.societeId, membre_id: membreId, categorie, titre, periode, chemin,
      nom_fichier: nomFichierPropre(fichier.name, extension), type_mime: type, taille: fichier.size,
      depose_par: user.id, depose_par_salarie: envoiDuSalarie,
    }
    const { data, error } = await supabaseAdmin.from(TABLE_DOCUMENTS_SALARIES).insert(ligne).select('*').single()
    if (error) {
      // Rien ne désigne le fichier : il est retiré, pour ne pas laisser d'orphelin dans le seau.
      const { error: erreurRetrait } = await supabaseAdmin.storage.from(SEAU_DOCUMENTS_SALARIES).remove([chemin])
      if (erreurRetrait) logger.warn('[btp/documents-salaries] fichier orphelin après un enregistrement refusé', { chemin })
      if (TABLE_ABSENTE_CODES.has(String(error.code))) return refus(503, 'migration_requise')
      throw new Error(`enregistrement du document : ${error.message}`)
    }
    return NextResponse.json({ document: documentPourEcran(data as LigneDocumentSalarie) }, { status: 201, headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('POST', err)
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_salaries_delete_${user.id}`, 30, 60_000))) return rateLimitResponse()

  const id = request.nextUrl.searchParams.get('id')
  if (!estUuid(id)) return refus(400, 'document_invalide')
  try {
    const acces = await lireAccesDocuments(user)
    if (acces instanceof NextResponse) return acces
    const document = await lireDocument(acces.societeId, id)
    if (document === 'table_absente') return refus(503, 'migration_requise')
    // Un document d'une autre fiche que la sienne répond comme un document inexistant.
    if (!document || !peutLireFiche(acces, document.membre_id)) return refus(404, 'introuvable')
    if (!peutRetirer(document, { gestion: acces.gestion, userId: user.id })) return refus(403, 'retrait_refuse')

    // La ligne d'abord : c'est elle qui ouvre l'accès au fichier. Un fichier resté seul dans le seau privé n'est plus
    // désigné par rien ni servi à personne ; il est journalisé pour être retiré à la main.
    const { error } = await supabaseAdmin.from(TABLE_DOCUMENTS_SALARIES).delete().eq('owner_id', acces.societeId).eq('id', id)
    if (error) throw new Error(`retrait du document : ${error.message}`)
    // Seul un fichier rangé sous cette société et cette fiche (ou l'entreprise) est retiré du seau.
    if (!cheminDeLaFiche(document.chemin, acces.societeId, document.membre_id)) {
      logger.error('[btp/documents-salaries] chemin de stockage refusé au retrait', { document: document.id })
    } else {
      const { error: erreurRetrait } = await supabaseAdmin.storage.from(SEAU_DOCUMENTS_SALARIES).remove([document.chemin])
      if (erreurRetrait) logger.warn('[btp/documents-salaries] fichier non retiré du seau', { chemin: document.chemin, error: erreurRetrait.message })
    }
    return NextResponse.json({ ok: true }, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('DELETE', err)
  }
}
