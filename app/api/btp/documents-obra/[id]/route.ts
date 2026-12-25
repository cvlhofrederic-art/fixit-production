import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { DUREE_URL_DOCUMENT_OBRA_S, SEAU_DOCUMENTS_OBRA, cheminDeLObra, estUuidObra, type LienDocumentObra } from '@/lib/btp/documents-obra'
import { SANS_CACHE, documentOuvrable, erreurServeur, refus, tropDeDemandes } from '@/lib/btp/documents-obra-serveur'

// ── GET /api/btp/documents-obra/[id]?fuseau=…&telecharger=1 ───────────────────
// Adresse signée (10 minutes) d'un document d'obra, demandée au moment où l'on ouvre le document. Conditions vérifiées
// côté serveur : document de la société du compte, et compte en gestion (il modifie les obras) ou salarié à qui l'obra
// est affectée ce jour-là, dans le fuseau de son téléphone (la règle de l'onglet Obras de l'appli Vitfix Equipa).
// Hors de ces conditions : 404, sans dire s'il existe.

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_obra_url_${user.id}`, 60, 60_000))) return tropDeDemandes()

  const { id } = await params
  if (!estUuidObra(id)) return refus(400, 'document_invalide')
  try {
    const document = await documentOuvrable(user, request.nextUrl.searchParams.get('fuseau'), id)
    if (document instanceof NextResponse) return document
    // Chemin relu en base : il doit être rangé sous cette société et cette obra, rien d'autre n'est signé.
    if (!cheminDeLObra(document.chemin, document.owner_id, document.chantier_id)) {
      logger.error('[btp/documents-obra] chemin de stockage refusé', { document: document.id })
      return refus(400, 'chemin_invalide')
    }

    const telecharger = request.nextUrl.searchParams.get('telecharger') === '1'
    const { data: signee, error } = await supabaseAdmin.storage
      .from(SEAU_DOCUMENTS_OBRA)
      .createSignedUrl(document.chemin, DUREE_URL_DOCUMENT_OBRA_S, telecharger ? { download: document.nom_fichier } : undefined)
    if (error || !signee?.signedUrl) throw new Error(`adresse signée : ${error?.message ?? 'vide'}`)

    const lien: LienDocumentObra = {
      url: signee.signedUrl, expiresInSeconds: DUREE_URL_DOCUMENT_OBRA_S, nom: document.nom_fichier, typeMime: document.type_mime,
    }
    return NextResponse.json(lien, { headers: SANS_CACHE })
  } catch (err) {
    return erreurServeur('GET url', err)
  }
}
