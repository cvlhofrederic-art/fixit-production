import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { logger } from '@/lib/logger'
import { DUREE_URL_DOCUMENT_S, SEAU_DOCUMENTS_SALARIES, cheminDeLaFiche, estUuid } from '@/lib/btp/documents-salaries'
import {
  erreurServeur,
  ficheDuSalarie,
  lireAccesDocuments,
  lireDocument,
  noterLecture,
  peutLireFiche,
  refus,
} from '@/lib/btp/documents-salaries-serveur'

// ── GET /api/btp/documents-salaries/[id] ─────────────────────────────────────
// Adresse signée (10 minutes) d'un document de salarié, demandée au moment où l'on clique sur « Ouvrir » ou
// « Télécharger » (?telecharger=1). Conditions vérifiées côté serveur : document de la société du compte, et compte en
// gestion (Complet sur Équipes) ou salarié dont c'est la fiche (document de l'entreprise : tout salarié de la société).
// Hors de ces conditions : 404, sans dire s'il existe.
// La première ouverture par le salarié lui-même est notée (consulte_le) : le gérant voit qu'il l'a reçu.

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(request)
  if (!user) return refus(401, 'non_authentifie')
  if (!(await checkRateLimit(`btp_docs_salaries_url_${user.id}`, 60, 60_000))) return rateLimitResponse()

  const { id } = await params
  if (!estUuid(id)) return refus(400, 'document_invalide')
  try {
    const acces = await lireAccesDocuments(user)
    if (acces instanceof NextResponse) return acces
    const document = await lireDocument(acces.societeId, id)
    if (document === 'table_absente') return refus(503, 'migration_requise')
    if (!document || !peutLireFiche(acces, document.membre_id)) return refus(404, 'introuvable')
    // Chemin relu en base : il doit être rangé sous cette société et cette fiche (ou l'entreprise), rien d'autre n'est signé.
    if (!cheminDeLaFiche(document.chemin, acces.societeId, document.membre_id)) {
      logger.error('[btp/documents-salaries] chemin de stockage refusé', { document: document.id })
      return refus(400, 'chemin_invalide')
    }

    const telecharger = request.nextUrl.searchParams.get('telecharger') === '1'
    const { data: signee, error } = await supabaseAdmin.storage
      .from(SEAU_DOCUMENTS_SALARIES)
      .createSignedUrl(document.chemin, DUREE_URL_DOCUMENT_S, telecharger ? { download: document.nom_fichier } : undefined)
    if (error || !signee?.signedUrl) throw new Error(`adresse signée : ${error?.message ?? 'vide'}`)

    // Accusé de lecture : seulement quand c'est le salarié lui-même qui ouvre SON document, la première fois.
    const membreId = document.membre_id
    if (membreId !== null && ficheDuSalarie(acces)?.id === membreId && !document.consulte_le) {
      await noterLecture(acces.societeId, membreId, [document.id])
    }

    return NextResponse.json(
      { url: signee.signedUrl, expiresInSeconds: DUREE_URL_DOCUMENT_S, nom: document.nom_fichier, typeMime: document.type_mime },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return erreurServeur('GET url', err)
  }
}
