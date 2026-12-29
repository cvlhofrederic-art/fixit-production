import { NextResponse, type NextRequest } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody, devisSyncSchema, canTransition } from '@/lib/validation'
import { supabaseAdmin } from '@/lib/supabase-server'
import { computeDocumentTotalHtCents, buildDocumentLines } from '@/lib/devis-totals'
import { computeTva, type TvaRegime, type TvaLineInput } from '@/lib/tva-calculator'
import { toCents } from '@/lib/money'
import { logger } from '@/lib/logger'
import { buildHashChainFields, type CanonicalDocPayload } from '@/lib/document-integrity'
import { isStableDocId } from '@/lib/devis-utils'
import { aNumeroDefinitif } from '@/lib/documents/liste-effective'
import { renduComplet } from '@/lib/version-rendu'
import { lignesTvaCompletes, regimeTvaDocument } from '@/lib/totaux-artisan'
import { lirePerimetreBtp } from '@/lib/btp/perimetre-compte'
import { familleDuTypeSerie, peutEcrireDocuments, refusDuPerimetre, reponseRefusPerimetre } from '@/lib/btp/titulaire-documents'

export const maxDuration = 30

// Map localStorage status (FR) → DB status enum (EN). Doit rester en sync
// avec lib/document-sync.ts:mapStatus pour que la backfill produise les
// memes valeurs. Source de verite = ce fichier (server-side autoritaire).
function mapStatus(rawStatus: string, table: 'factures' | 'devis'): string {
  if (table === 'devis') {
    // Valid: draft | sent | signed | accepted | rejected | expired | cancelled (FR-V7)
    if (rawStatus === 'brouillon') return 'draft'
    if (rawStatus === 'envoye') return 'sent'
    if (rawStatus === 'signe') return 'signed'
    if (rawStatus === 'accepte') return 'accepted'
    if (rawStatus === 'refuse') return 'rejected'
    if (rawStatus === 'expire') return 'expired'
    if (rawStatus === 'annule') return 'cancelled'
    if (['draft', 'sent', 'signed', 'accepted', 'rejected', 'expired', 'cancelled'].includes(rawStatus)) return rawStatus
    return 'draft'
  }
  // factures : draft | pending | paid | overdue | cancelled | refunded
  // brouillon = 'draft' (pas de numéro, non hashé, hors agrégats financiers) ;
  // 'envoye' = émission → 'pending' (numéro légal + hash-chain attribués).
  if (rawStatus === 'brouillon') return 'draft'
  if (rawStatus === 'envoye') return 'pending'
  if (rawStatus === 'paye') return 'paid'
  if (rawStatus === 'en_retard') return 'overdue'
  if (rawStatus === 'annule') return 'cancelled'
  if (rawStatus === 'rembourse') return 'refunded'
  if (['draft', 'pending', 'paid', 'overdue', 'cancelled', 'refunded'].includes(rawStatus)) return rawStatus
  // Défaut conservateur : 'pending' (et non 'draft') pour ne pas rétrograder un
  // doc legacy au statut inconnu/vide. Seul 'brouillon' explicite → 'draft'.
  return 'pending'
}

// Refus d'un document dont le numéro est déjà porté par un autre document du compte (sociétés BTP). Le client garde
// le document tel quel (jamais renuméroté) et affiche un message (lib/document-sync.ts, kind numero-collision).
/**
 * Colonne `chantier_id` à écrire pour ce document — ou RIEN du tout.
 *
 * Deux règles, et la première est la correction d'un défaut qui vivait en production.
 *
 * 1. ON N'ÉCRIT QUE SI LE DOCUMENT PORTE LA CLÉ. L'upsert de cette route écrit la ligne ENTIÈRE : poser
 *    `chantier_id: doc.chantierId || null` sans condition, comme avant le 26/11/2026, effaçait donc toute
 *    liaison dès qu'un formulaire qui ignore ce champ réenregistrait le document. C'était le cas de
 *    `DevisFactureFormBTP`, dont le `buildPayload` est une liste explicite de champs : un devis rattaché
 *    depuis l'écran Chantiers (`linkDevis`) était délié SILENCIEUSEMENT à la première retouche. Un document
 *    qui ne parle pas du chantier laisse désormais la colonne telle qu'elle est.
 *
 * 2. LE CHANTIER DOIT APPARTENIR À LA SOCIÉTÉ. La clé étrangère de la migration 060 accepte n'importe quel
 *    `chantiers_btp.id`, et Zod n'exige qu'un UUID : rien ne vérifiait l'appartenance. Le contrôle suit le
 *    modèle de `chantierDeLaSociete` (app/api/btp/outillage/route.ts).
 *
 * UN SEUL CAS DÉLIE : la chaîne vide, que le formulaire envoie quand l'utilisateur choisit « Sélectionner un
 * chantier… ». Tout le reste laisse la colonne INTACTE, parce qu'une liaison détruite par accident n'a aucun moyen
 * d'être rattrapée : aucun écran ne sait délier, et la clé étrangère de la migration 060 étant sans ON DELETE, le
 * chantier devient même impossible à supprimer.
 *
 * En particulier, `null` NE DÉLIE PAS. `fetchDocumentsFromSupabase` normalise ce champ à `null` pour TOUT
 * document relu du cloud (lib/document-sync.ts) : sa présence ne dit donc rien de l'intention de l'utilisateur, et
 * la rafale de resynchronisation du démarrage (components/common/Providers.tsx) aurait effacé des liaisons posées
 * depuis un autre poste.
 *
 * Et un échec de LECTURE n'écrit rien : « je n'ai pas pu vérifier » n'est pas « ce chantier est refusé ». La
 * sauvegarde automatique du brouillon partant 1,5 s après la dernière frappe, un seul incident réseau aurait sinon
 * suffi à délier un document correctement rattaché, sans aucun signe à l'écran.
 *
 * Un chantier refusé ne donne pas 400 : cela ferait perdre l'enregistrement du document ENTIER pour un simple
 * lien, alors que la saisie du devis, elle, est valide.
 */
async function rattachementChantier(
  docRec: Record<string, unknown>,
  societeId: string,
): Promise<Record<string, string | null>> {
  if (!('chantierId' in docRec)) return {}
  const brut = docRec.chantierId
  if (typeof brut !== 'string') return {}
  const chantierId = brut.trim()
  if (chantierId === '') return { chantier_id: null }

  const { data, error } = await supabaseAdmin
    .from('chantiers_btp').select('id').eq('id', chantierId).eq('owner_id', societeId).maybeSingle()
  if (error) {
    logger.warn('[devis/sync] appartenance du chantier non vérifiable : la colonne reste inchangée', {
      chantierId, societeId, erreur: error.message,
    })
    return {}
  }
  if (data === null) {
    logger.warn('[devis/sync] chantier refusé : il n\'appartient pas à cette société', { chantierId, societeId })
    return {}
  }
  return { chantier_id: chantierId }
}

/**
 * Contenu à enregistrer pour une facture déjà payée en base : le document reçu, complété du jour de paiement
 * (`paidAt`) que la base porte déjà s'il n'en a pas. Lecture impossible : le document reçu tel quel.
 */
async function contenuAvecJourDePaiement(
  docRec: Record<string, unknown>,
  id: string,
  proprietaire: string,
): Promise<Record<string, unknown>> {
  if (typeof docRec.paidAt === 'string' && docRec.paidAt) return docRec
  const { data, error } = await supabaseAdmin
    .from('factures').select('raw_data').eq('id', id).eq('artisan_user_id', proprietaire).maybeSingle()
  if (error) {
    logger.warn('[devis/sync] jour de paiement illisible : contenu enregistré tel quel', { erreur: error.message })
    return docRec
  }
  const jour = (data as { raw_data?: { paidAt?: unknown } | null } | null)?.raw_data?.paidAt
  return typeof jour === 'string' && jour ? { ...docRec, paidAt: jour } : docRec
}

/**
 * Facture corrigée par un avoir : son identifiant en base, pour la colonne `avoir_de_facture_id`.
 *
 * Le lien ne vient jamais tel quel du navigateur. Le formulaire BTP ne transmettait pas `avoirDeFactureId` (la
 * préparation de l'avoir le posait, le formulaire le perdait) ; sans lien, la base refuse tout avoir de montant
 * négatif (CHECK factures_montants_non_negatifs_sauf_avoir) : chaque avoir BTP échouait en 500 et restait dans le
 * navigateur (constat du 09/12/2026 : deux avoirs d'une société absents de la base). Et l'identifiant reçu pouvait être
 * périmé (refus de la clé étrangère) ou désigner la facture d'un autre compte.
 *
 * Recherche, toujours parmi les factures du propriétaire : d'abord le numéro imprimé sur l'avoir (« AVOIR sur facture
 * … », `parentInvoiceNumber`, modifiable dans le formulaire), sinon l'identifiant reçu s'il est un UUID. La ligne
 * supprimée compte : son numéro reste pris, et l'avoir la corrige toujours. Une facture d'acompte compte aussi. Ne
 * compte jamais : un autre avoir (relié à une facture, ou de sous-type avoir), ni l'avoir lui-même — une faute de
 * frappe dans le champ du formulaire suffirait à les désigner.
 */
async function factureAnnuleeParAvoir(
  docRec: Record<string, unknown>,
  proprietaire: string,
  docId: string | null,
): Promise<{ id: string | null; numeroParent: string | null; erreur: boolean; estUnAvoir: boolean }> {
  const numeroParent = typeof docRec.parentInvoiceNumber === 'string' ? docRec.parentInvoiceNumber.trim() : ''
  const idRecu = typeof docRec.avoirDeFactureId === 'string' && isStableDocId(docRec.avoirDeFactureId)
    ? docRec.avoirDeFactureId
    : null
  const sans = { id: null, numeroParent: numeroParent || null, erreur: false, estUnAvoir: false }
  if (!numeroParent && !idRecu) return sans
  const requete = supabaseAdmin.from('factures').select('id, avoir_de_facture_id, raw_data').eq('artisan_user_id', proprietaire)
  const { data, error } = await (numeroParent ? requete.eq('numero', numeroParent) : requete.eq('id', idRecu)).limit(1)
  if (error) {
    logger.error('[devis-sync] facture de l\'avoir illisible', { erreur: error.message })
    Sentry.captureException(error, { tags: { agent_type: 'devis-sync', stage: 'avoir-facture-lookup', table: 'factures' } })
    return { ...sans, erreur: true }
  }
  const ligne = (data as Array<{ id?: unknown; avoir_de_facture_id?: unknown; raw_data?: { factureSubType?: unknown } | null }> | null)?.[0]
  if (!ligne || typeof ligne.id !== 'string') return sans
  const estUnAvoir = ligne.id === docId || ligne.avoir_de_facture_id != null || ligne.raw_data?.factureSubType === 'avoir'
  return estUnAvoir ? { ...sans, estUnAvoir: true } : { ...sans, id: ligne.id }
}

function reponseNumeroEnDouble(): NextResponse {
  return NextResponse.json({
    error: 'numero_collision',
    message: 'Ce numéro est déjà porté par un autre document de votre compte : ce document n\'a pas été enregistré sur le serveur. Le document qui porte déjà ce numéro n\'a pas été modifié.',
  }, { status: 409 })
}

// POST /api/devis/sync
// Auth Bearer → rate-limit → validate → upsert via service_role.
// onConflict: 'numero,artisan_user_id' (idempotency naturelle, pas de table dediee).
export async function POST(request: NextRequest) {
  // 1. Auth
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // 2. Rate limit (60 syncs / min / user — large car batch backfill)
  if (!(await checkRateLimit(`devis_sync_${user.id}`, 60, 60_000))) {
    return rateLimitResponse()
  }

  // 3. Parse + validate
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const v = validateBody(devisSyncSchema, raw)
  if (!v.success) {
    return NextResponse.json({ error: v.error }, { status: 400 })
  }

  const { docType, artisanId, doc, creationSeulement } = v.data

  // ── Propriétaire de la ligne : la société, pas l'auteur ──────────────────────────────────────────────────
  // Jusqu'au 25/11/2026 la ligne était enregistrée sous le compte qui l'écrivait (`artisan_user_id: user.id`),
  // alors que la société n'apparaissait que dans `artisan_id`. Or TOUTES les lectures filtrent sur
  // `artisan_user_id` : un document émis par un salarié invité restait invisible au gérant, et le contrôle de
  // collision de numéro ne le voyait pas non plus. Le propriétaire est donc la société, résolue côté serveur.
  //
  // Pour un artisan, un gérant ou un super_admin, la société résolue vaut son propre identifiant : la ligne
  // écrite est exactement celle d'avant (règle #1 — le côté artisan ne bouge pas).
  const perimetre = await lirePerimetreBtp(user, supabaseAdmin)

  // Panne de lecture du périmètre (503, à réessayer : le navigateur relance) ou société non résolue (409).
  const refusPerimetre = refusDuPerimetre(user, perimetre)
  if (refusPerimetre) {
    logger.warn('[devis-sync] périmètre refusé : enregistrement refusé', {
      compte: user.id.slice(0, 8),
      roleEquipe: perimetre.roleEquipe,
      code: refusPerimetre.code,
      rattachementAuJeton: typeof user.app_metadata?.company_id === 'string',
    })
    return reponseRefusPerimetre(refusPerimetre)
  }

  // Droit d'écrire ce type de document. Le contrôle d'appartenance ci-dessous (« path B ») autorise tout membre
  // actif de l'équipe sans consulter une seule permission : un OUVRIER ou un CHEF_CHANTIER (devis NONE,
  // factures NONE) pouvait donc enregistrer sous la société. Le niveau FULL est maintenant exigé.
  const familleDocument = familleDuTypeSerie(docType)
  if (!familleDocument || !peutEcrireDocuments(perimetre, familleDocument)) {
    return NextResponse.json(
      { error: "Votre rôle dans l'entreprise ne permet pas d'enregistrer ce document." },
      { status: 403 },
    )
  }

  /** Compte sous lequel la ligne est rangée et recherchée : la société du compte connecté. */
  const proprietaire = perimetre.societeId
  const table: 'devis' | 'factures' = docType === 'facture' ? 'factures' : 'devis'

  // Identité document (méthode pro Stripe) : `id` UUID stable si fourni
  // (brouillon / nouveau modèle), sinon `numero` (legacy émis dont le client
  // n'a pas encore adopté l'id canonique via le hydrate). Au moins une identité
  // non vide est requise. Un brouillon a un id mais numero = null (le numéro
  // légal n'est tiré de next_doc_number qu'à l'émission).
  //
  // `id` n'est retenu comme clé d'upsert QUE s'il est un UUID canonique
  // (isStableDocId). Les docs LEGACY portent un id horodaté Date.now()
  // (ex "1779539827817") : on les traite comme « sans id canonique » →
  // identité par `numero`, et on n'écrit jamais une valeur non-UUID dans la
  // colonne `uuid` (sinon Postgres 22P02). Cf. lib/devis-utils.isStableDocId.
  const docRec = doc as Record<string, unknown>
  const docId = isStableDocId(docRec.id) ? docRec.id : null
  const numeroIn = (typeof docRec.docNumber === 'string' && docRec.docNumber) ? docRec.docNumber : null
  if (!docId && !numeroIn) {
    return NextResponse.json({ error: 'doc.id or doc.docNumber required' }, { status: 400 })
  }

  // 3bis. Vérification ownership artisanId.
  //
  // Deux paths d'autorisation valides :
  //   A) Artisan solo / gérant BTP : profiles_artisan.user_id === user.id
  //      ET profiles_artisan.id === artisanId
  //   B) Membre d'équipe BTP : pro_team_members.user_id === user.id AND
  //      pro_team_members.is_active = true → on autorise le sync sous
  //      l'artisanId de la company (profiles_artisan.user_id === company_id)
  //
  // Hotfix audit 04/05/2026 : path B ajouté. Avant, les membres BTP
  // (COMPTABLE/SECRETAIRE) recevaient un 403 systématique car ils n'ont pas
  // de ligne profiles_artisan avec user_id = leur user_id.
  try {
    // Path A : profil artisan direct
    const { data: ownedProfiles, error: ownErr } = await supabaseAdmin
      .from('profiles_artisan')
      .select('id')
      .eq('user_id', user.id)
    if (ownErr) {
      logger.error('[devis-sync] ownership check (direct) failed', ownErr.message)
      return NextResponse.json({ error: 'Authorization check failed' }, { status: 500 })
    }
    let ownsArtisan = (ownedProfiles || []).some((p: { id: string }) => p.id === artisanId)

    // Path B : membre d'équipe BTP — résoudre via pro_team_members
    //
    // Ce chemin accepte la fiche de toute société dont le compte est membre actif, alors que `proprietaire`
    // n'en désigne qu'une. Deux appartenances actives sont pourtant déjà refusées en amont, avant d'arriver ici :
    // `resolveCompanyId` lit en `maybeSingle`, ce qui rend PGRST116 dès deux lignes, retombe donc sur le compte
    // lui-même, et `societeNonResolue` rend alors 409 (lib/btp/titulaire-documents.ts). Le propriétaire enregistré
    // reste `proprietaire` dans tous les cas : ce chemin n'autorise que le passage, il ne choisit rien.
    if (!ownsArtisan) {
      const { data: memberships, error: memErr } = await supabaseAdmin
        .from('pro_team_members')
        .select('company_id')
        .eq('user_id', user.id)
        .eq('is_active', true)
      if (memErr) {
        logger.error('[devis-sync] ownership check (team) failed', memErr.message)
        return NextResponse.json({ error: 'Authorization check failed' }, { status: 500 })
      }
      const companyIds = (memberships || []).map((m: { company_id: string }) => m.company_id).filter(Boolean)
      if (companyIds.length > 0) {
        const { data: companyProfiles, error: cpErr } = await supabaseAdmin
          .from('profiles_artisan')
          .select('id')
          .in('user_id', companyIds)
        if (cpErr) {
          logger.error('[devis-sync] ownership check (company profiles) failed', cpErr.message)
          return NextResponse.json({ error: 'Authorization check failed' }, { status: 500 })
        }
        ownsArtisan = (companyProfiles || []).some((p: { id: string }) => p.id === artisanId)
      }
    }

    if (!ownsArtisan) {
      logger.warn(`[devis-sync] forbidden artisanId=${artisanId} user=${user.id}`)
      return NextResponse.json({ error: 'Forbidden — artisanId does not belong to authenticated user or team' }, { status: 403 })
    }
  } catch (e) {
    logger.error('[devis-sync] ownership check exception', e)
    return NextResponse.json({ error: 'Authorization check failed' }, { status: 500 })
  }

  // 4. Build DB payload
  const totalHtCents = computeDocumentTotalHtCents(docRec)

  // Source unique de vérité : `buildDocumentLines` applique le filtrage
  // canonique des sections masquées (materialLinesEnabled/fraisLinesEnabled),
  // le fallback laborLines → lines, et l'aplatissement customTables avec
  // garde null-safe. Aucune sommation à la main ici — invariant garanti.
  const items = buildDocumentLines(docRec as Parameters<typeof buildDocumentLines>[0]) as unknown[]
  const fraisAnnexes =
    (docRec.fraisAnnexes as unknown[])?.length
      ? docRec.fraisAnnexes
      : (docRec.fraisLines as unknown[]) || []

  // 4bis. Régime TVA + calcul officiel (corrige bug antérieur total_tax_cents=0).
  // computeTva() force totalTVA=0 et totalTTC=totalHT en régime franchise/autoliq.
  // En classique, agrège la TVA par taux à partir des lignes (BOFiP §50).
  // Document artisan au rendu complet (lib/version-rendu.ts) : régime d'après `tvaEnabled` et taux des
  // frais annexes (`tva_applicable`) comptés, comme le formulaire, le PDF et la liste. Document d'avant
  // la correction : calcul d'origine, montants en base inchangés.
  const complet = renduComplet(docRec)
  const regimeTva: TvaRegime = complet
    ? regimeTvaDocument(docRec)
    : (docRec.regimeTva as TvaRegime) ?? 'classique'
  const tvaLines: TvaLineInput[] = complet ? lignesTvaCompletes(docRec) : items
    .filter((l): l is Record<string, unknown> => l != null && typeof l === 'object')
    .map(l => ({
      totalHT: Number(l.totalHT ?? l.total_ht ?? l.total ?? 0),
      tvaRate: Number(l.tvaRate ?? l.tva_rate ?? 0),
      horsRemise: l.horsRemise === true,
    }))
  // Remise globale du document (lib/remise-commerciale.ts) : même total que computeDocumentTotalHtCents.
  const tva = computeTva({ regime: regimeTva, lines: tvaLines, remiseGlobale: docRec.remiseGlobale })
  const totalTaxCents = toCents(tva.totalTVA)
  const totalTtcCents = toCents(tva.totalTTC)

  const incomingStatus = mapStatus((docRec.status as string) || '', table)

  // 4bis. Transition guard (FR-V1) — empêche les retours en arrière interdits
  // (`paid → pending`, `signed → draft`...). Migration 079 ajoute aussi un
  // trigger PG defense-in-depth, mais on rejette ici dès le 409 pour éviter
  // un round-trip DB inutile + retourner un message clair côté client.
  // FR-V1.1 : on récupère aussi content_hash pour permettre le rattrapage
  // de hash chain sur des docs émis avant que DOC_HASH_SECRET soit configuré.
  let currentStatus: string | null = null
  let existingContentHash: string | null = null
  // Propriétaire de la ligne existante (le cas échéant) — pour le contrôle IDOR
  // ci-dessous. On le récupère dans le même lookup pour éviter un round-trip.
  let existingOwner: string | null = null
  // Id de la ligne existante : sert à distinguer une vraie transition (même doc)
  // d'une COLLISION DE NUMÉRO entre deux documents différents (cf. plus bas).
  let existingId: string | null = null
  // Suppression douce de la ligne existante (brouillon supprimé ailleurs) : voir `emissionDuBrouillon` plus bas.
  let existingDeletedAt: string | null = null
  {
    const sel = supabaseAdmin.from(table).select('id, status, content_hash, artisan_user_id, deleted_at')
    const { data: existing, error: lookupErr } = await (
      docId ? sel.eq('id', docId) : sel.eq('numero', numeroIn as string).eq('artisan_user_id', proprietaire)
    ).maybeSingle()
    if (lookupErr) {
      // Fallback si la colonne content_hash n'existe pas (migration 081 non appliquée).
      // Ne JAMAIS swallow silently une vraie erreur DB : retour 500.
      if (/column .*content_hash.* does not exist/i.test(lookupErr.message || '')) {
        const selFb = supabaseAdmin.from(table).select('id, status, artisan_user_id, deleted_at')
        const fb = await (
          docId ? selFb.eq('id', docId) : selFb.eq('numero', numeroIn as string).eq('artisan_user_id', proprietaire)
        ).maybeSingle()
        if (fb.error) {
          logger.error(`[devis-sync] status lookup fallback failed ${docRec.docNumber}:`, fb.error.message)
          Sentry.captureException(fb.error, {
            tags: { agent_type: 'devis-sync', stage: 'status-lookup-fallback', table },
            extra: { numero: docRec.docNumber, artisan_id: artisanId },
          })
          return NextResponse.json({ error: 'Status lookup failed' }, { status: 500 })
        }
        currentStatus = (fb.data?.status as string) || null
        existingOwner = (fb.data?.artisan_user_id as string) || null
        existingId = (fb.data?.id as string) || null
        existingDeletedAt = (fb.data?.deleted_at as string) || null
      } else {
        logger.error(`[devis-sync] status lookup failed ${docRec.docNumber}:`, lookupErr.message)
        Sentry.captureException(lookupErr, {
          tags: { agent_type: 'devis-sync', stage: 'status-lookup', table },
          extra: { numero: docRec.docNumber, artisan_id: artisanId },
        })
        return NextResponse.json({ error: 'Status lookup failed' }, { status: 500 })
      }
    } else {
      currentStatus = (existing?.status as string) || null
      existingContentHash = (existing?.content_hash as string) || null
      existingOwner = (existing?.artisan_user_id as string) || null
      existingId = (existing?.id as string) || null
      existingDeletedAt = (existing?.deleted_at as string) || null
    }
  }

  // SÉCURITÉ (IDOR) — le chemin `docId` fait un upsert `onConflict='id'` (clé
  // GLOBALE, non scopée par propriétaire). La route est en `supabaseAdmin`
  // (service_role) → la RLS ne s'applique pas. Si une ligne existe déjà pour cet
  // `id` et appartient à un AUTRE artisan, refuser : sinon un attaquant
  // authentifié qui connaît le UUID d'un document d'autrui pourrait l'écraser et
  // se l'attribuer (artisan_user_id réassigné). Le chemin `numero` est déjà sûr
  // (lookup ET onConflict scopés par artisan_user_id).
  // Comparé à la SOCIÉTÉ, et non au compte qui écrit : un salarié invité modifie les documents de son entreprise,
  // et personne ne peut écrire sur ceux d'une autre. Comme toute ligne modifiable appartient déjà à cette même
  // société, le `artisan_user_id` écrit plus bas ne change jamais de valeur sur une ligne existante : la chaîne
  // d'inaltérabilité (content_hash, previous_hash) reste rattachée au même propriétaire.
  if (existingOwner && existingOwner !== proprietaire) {
    logger.warn(`[devis-sync] forbidden cross-owner write table=${table} docId=${docId} user=${user.id}`)
    Sentry.captureException(new Error('devis-sync cross-owner write blocked'), {
      tags: { agent_type: 'devis-sync', stage: 'idor-guard', table },
      extra: { docId, artisan_id: artisanId },
    })
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Renvoi en « création seulement » (avoirs restés dans le navigateur, lib/document-sync.ts) : la copie du navigateur,
  // peut-être ancienne, ne réécrit jamais un document déjà enregistré (contenu, totaux, empreinte). Seul un brouillon
  // passe à son état émis, comme à la validation. Document déjà là : réponse 200, rien d'écrit.
  if (creationSeulement && existingId && currentStatus !== 'draft') {
    return NextResponse.json({ id: existingId, numero: numeroIn, inchange: true })
  }

  // Numéro déjà porté par un AUTRE document du compte (sociétés BTP, audit du 11/11/2026, constat api-coeur-11).
  // Le document entrant est cherché par son identifiant : l'autre ligne au même numéro n'était jamais vue, et
  // l'enregistrement échouait sur la contrainte UNIQUE (numero, artisan_user_id) (erreur 500). Désormais le document
  // entrant est refusé avec un message clair ; celui qui porte déjà le numéro n'est ni écrasé ni renuméroté, et rien
  // n'est écrit. Artisan : comportement inchangé.
  const estSocieteBtp = user.app_metadata?.role === 'pro_societe'
  if (estSocieteBtp && docId && numeroIn) {
    const { data: autres, error: autresErr } = await supabaseAdmin
      .from(table)
      .select('id')
      .eq('numero', numeroIn)
      .eq('artisan_user_id', proprietaire)
      .neq('id', docId)
      .limit(1)
    if (autresErr) {
      logger.error(`[devis-sync] numero lookup failed ${table}:`, autresErr.message)
      Sentry.captureException(autresErr, {
        tags: { agent_type: 'devis-sync', stage: 'numero-lookup', table },
        extra: { artisan_id: artisanId },
      })
      return NextResponse.json({ error: 'Status lookup failed' }, { status: 500 })
    }
    if ((autres ?? []).length > 0) {
      logger.warn(`[devis-sync] numero_collision refusée table=${table} docId=${docId}`)
      return reponseNumeroEnDouble()
    }
  }

  const docTypeForGuard: 'devis' | 'facture' = docType
  if (currentStatus && !canTransition(currentStatus, incomingStatus, docTypeForGuard)) {
    // Discriminateur COLLISION DE NUMÉRO vs vraie transition.
    // Si la ligne existante (retrouvée par numéro ou par id) porte un id
    // DIFFÉRENT de l'id stable entrant, ce n'est PAS une transition arrière du
    // même document : ce sont DEUX documents distincts qui se disputent le même
    // numéro légal (typiquement après un fallback de numérotation localStorage
    // sur un device neuf — cause racine du bug « doc qui disparaît »). On le
    // signale par un corps distinct `numero_collision` : le client garde le doc
    // entrant tel quel (jamais renuméroté) et affiche un message.
    // Le cas même-id (existingId === docId, ou pas d'id stable des deux côtés)
    // reste un vrai conflit de transition → réponse inchangée.
    // NB : on exige docId NON-NULL (id canonique entrant). Un doc LEGACY (docId
    // null, retrouvé par numéro) qui resync SA PROPRE ligne ne doit JAMAIS être
    // vu comme une collision (sinon renumérotation à tort) → vrai conflit.
    const isNumberCollision =
      !!existingId && !!docId && existingId !== docId
    if (isNumberCollision) {
      logger.warn(`[devis-sync] numero collision ${docRec.docNumber} existing=${existingId} incoming=${docId ?? '(no-id)'}`)
      return NextResponse.json({ error: 'numero_collision' }, { status: 409 })
    }
    logger.warn(`[devis-sync] invalid transition ${currentStatus} -> ${incomingStatus} on ${docRec.docNumber}`)
    return NextResponse.json({
      error: 'Invalid status transition',
      current: currentStatus,
      incoming: incomingStatus,
    }, { status: 409 })
  }

  // Brouillon supprimé ailleurs (autre onglet, autre compte de la société), puis émis depuis un écran resté ouvert
  // (19/12/2026) : l'émission le rétablit. Le navigateur a tiré le numéro légal AVANT cet envoi ; un refus ne le
  // rendrait pas (trou dans la série) et laisserait un document émis hors de la base, ni listé ni annulable. Avant,
  // la ligne passait « émise » en restant supprimée : numéro consommé sans document visible, et hors des vues de
  // contrôle de la chaîne d'empreintes (migration 081). La suppression douce ne vise que les brouillons (migration
  // 078) ; le journal d'audit trace ce retour (« restore », migration 080). Enregistré comme brouillon, il reste supprimé.
  // - Seulement avec un numéro définitif : sans numéro (ou « BR-… »), rien n'a été consommé, et la ligne rétablie
  //   serait un document « envoyé » sans numéro, ni annulable ni supprimable. Elle reste supprimée, comme avant.
  // - Écrit à chaque émission d'un brouillon numéroté, pas seulement quand la lecture ci-dessus l'a vu supprimé : une
  //   suppression validée entre cette lecture et l'écriture ne cache pas non plus le document émis (aucune trace au
  //   journal quand la valeur est déjà vide).
  const emissionDuBrouillon = currentStatus === 'draft' && (incomingStatus === 'sent' || incomingStatus === 'pending')
    && aNumeroDefinitif({ docNumber: numeroIn })
  if (emissionDuBrouillon && existingDeletedAt) {
    logger.warn(`[devis-sync] brouillon supprimé puis émis : ligne rétablie table=${table} docId=${docId}`)
  }

  // Jour de paiement d'une facture (fenêtre « Payée » de la liste des factures, société BTP et artisan, 01/12/2026) :
  // il vit dans le contenu du document (raw_data.paidAt), que les formulaires ne connaissent pas. Une facture payée
  // enregistrée depuis le formulaire l'aurait effacé : il est repris de la base quand le document reçu n'en porte pas.
  const contenu = table === 'factures' && existingId && currentStatus === 'paid' && incomingStatus === 'paid'
    ? await contenuAvecJourDePaiement(docRec, existingId, proprietaire)
    : doc

  // Rattachement au chantier : présent seulement si le document entrant porte la clé, et seulement si le
  // chantier appartient à la société. Voir `rattachementChantier`.
  const rattachement = await rattachementChantier(docRec, proprietaire)

  const payload: Record<string, unknown> = {
    // id : identité stable → permet onConflict='id' (update in-place sur tout le
    // cycle brouillon→émis). Absent pour les docs legacy → onConflict tombe sur
    // numero+artisan_user_id. numero = null pour un brouillon (pas encore émis).
    ...(docId ? { id: docId } : {}),
    artisan_user_id: proprietaire,
    artisan_id: artisanId,
    numero: numeroIn,
    client_name: (docRec.clientName as string) || '',
    client_email: (docRec.clientEmail as string) || null,
    ...rattachement,
    total_ht_cents: totalHtCents,
    // Calculé par computeTva() selon le régime — source unique de vérité
    // (cf. lib/tva-calculator.ts). En franchise/autoliquidation : tax=0, ttc=ht.
    // En classique : agrégation par taux (BOFiP §50).
    total_tax_cents: totalTaxCents,
    total_ttc_cents: totalTtcCents,
    regime_tva: regimeTva,
    client_type: (docRec.clientType as string) || null,
    client_siren: (docRec.clientSiren as string) || null,
    tva_intra_emetteur: (docRec.tvaIntraEmetteur as string) || null,
    tva_intra_preneur: (docRec.tvaIntraPreneur as string) || null,
    frais_annexes: fraisAnnexes,
    items,
    status: incomingStatus,
    raw_data: contenu,
    ...(emissionDuBrouillon ? { deleted_at: null } : {}),
  }

  // Avoir : lien vers la facture qu'il corrige (factures uniquement, pas sur devis), cherchée parmi les factures du
  // propriétaire. Voir `factureAnnuleeParAvoir`.
  if (table === 'factures' && docRec.factureSubType === 'avoir') {
    const lien = await factureAnnuleeParAvoir(docRec, proprietaire, docId)
    if (lien.erreur) {
      return NextResponse.json({ error: 'Status lookup failed' }, { status: 500 })
    }
    if (lien.id) {
      payload.avoir_de_facture_id = lien.id
    } else if (totalHtCents < 0 || totalTaxCents < 0 || totalTtcCents < 0) {
      // Sans lien, la base refuse un montant négatif (contrainte factures_montants_non_negatifs_sauf_avoir) : on le dit
      // au lieu d'une erreur 500 anonyme. Le document reste dans le navigateur.
      logger.warn('[devis-sync] avoir sans facture enregistrée : refusé', { numero: numeroIn, parent: lien.numeroParent })
      let message = 'Renseignez la facture annulée par cet avoir : avoir non enregistré sur le serveur.'
      if (lien.estUnAvoir) {
        message = `${lien.numeroParent ?? 'Ce document'} est un avoir, pas une facture : avoir non enregistré sur le serveur.`
      } else if (lien.numeroParent) {
        message = `La facture ${lien.numeroParent} annulée par cet avoir n'est pas enregistrée sur le serveur : avoir non enregistré.`
      }
      return NextResponse.json({ error: message }, { status: 400 })
    }
  }

  // 4ter. Hash chain (FR-V1.1) — calcul si :
  //   1. doc en état émis (sent pour devis, pending pour facture)
  //   2. ET pas encore de content_hash en DB (premier hash OU rattrapage si
  //      DOC_HASH_SECRET vient d'être configuré sur des docs déjà émis).
  // Les documents brouillons (status draft) n'ont pas de hash.
  const inEmittedState =
    (table === 'devis' && incomingStatus === 'sent') ||
    (table === 'factures' && incomingStatus === 'pending')
  const isFirstIssuance = inEmittedState && !existingContentHash

  if (isFirstIssuance && process.env.DOC_HASH_SECRET) {
    try {
      const canonical: CanonicalDocPayload = {
        numero: numeroIn as string,
        // Le MÊME propriétaire que la ligne enregistrée. Avec le compte de l'auteur, le document d'un salarié
        // invité aurait été haché sur un identifiant que la ligne ne porte pas — vérification d'intégrité fausse —
        // et son `previous_hash` cherché dans une chaîne vide au lieu de celle de la société
        // (lib/document-integrity.ts : le dernier document signé est cherché par `artisan_user_id`).
        artisan_user_id: proprietaire,
        client_name: (docRec.clientName as string) || '',
        total_ht_cents: totalHtCents,
        total_tax_cents: totalTaxCents,
        total_ttc_cents: totalTtcCents,
        items,
        signed_at: new Date().toISOString(),
      }
      const chain = await buildHashChainFields(table, canonical)
      payload.content_hash = chain.content_hash
      payload.previous_hash = chain.previous_hash
      payload.chain_signature = chain.chain_signature
      payload.signed_at = chain.signed_at
    } catch (e) {
      logger.error('[devis-sync] hash chain build failed:', e)
      Sentry.captureException(e, {
        tags: { agent_type: 'devis-sync', stage: 'hash-chain', table },
        extra: { numero: docRec.docNumber, artisan_id: artisanId },
      })
      return NextResponse.json({ error: 'Document integrity build failed' }, { status: 500 })
    }
  } else if (isFirstIssuance) {
    // FR-V8 audit fix : escalation Sentry en prod. DOC_HASH_SECRET DOIT être
    // configuré en prod (cf. attestation éditeur opposable DGFiP). Si on tombe
    // ici en prod, l'inaltérabilité ISCA est cassée → exception critique.
    if (process.env.NODE_ENV !== 'production') {
      logger.warn('[devis-sync] DOC_HASH_SECRET not set — hash chain skipped (dev/test)')
    } else {
      logger.error(`[devis-sync] CRITICAL: DOC_HASH_SECRET missing in prod for ${docRec.docNumber}`)
      Sentry.captureMessage(
        'DOC_HASH_SECRET missing in production — hash chain skipped, ISCA broken',
        {
          level: 'error',
          tags: { agent_type: 'devis-sync', stage: 'hash-chain-missing-secret', table },
          extra: { numero: docRec.docNumber, artisan_id: artisanId },
        },
      )
    }
  }

  // 5. Upsert idempotent. Clé de conflit = `id` (identité stable, update in-place
  //    brouillon→émis) si fourni ; sinon `numero,artisan_user_id` (legacy émis).
  //    La contrainte UNIQUE(numero, artisan_user_id) reste un garde-fou contre
  //    deux numéros émis identiques même via le chemin id.
  const conflictTarget = docId ? 'id' : 'numero,artisan_user_id'
  const tryUpsert = async (p: Record<string, unknown>) =>
    supabaseAdmin.from(table).upsert(p, { onConflict: conflictTarget }).select('id').single()

  let result = await tryUpsert(payload)

  // Fallback si raw_data n'existe pas en DB (migration 074 pas appliquee).
  // Ce code de defense en profondeur reproduit le pattern lib/document-sync.ts.
  if (result.error && /column .*raw_data.* does not exist/i.test(result.error.message || '')) {
    const { raw_data: _omit, ...legacy } = payload
    result = await tryUpsert(legacy)
  }

  // Fallback si les colonnes régime TVA (migration 20260514) ne sont pas
  // encore appliquées en prod. On strip les nouveaux champs et on retente
  // pour ne pas bloquer le sync. Sentry capture le cas pour suivi.
  if (
    result.error &&
    /column .*(regime_tva|client_type|client_siren|tva_intra_emetteur|tva_intra_preneur|avoir_de_facture_id).* does not exist/i.test(
      result.error.message || '',
    )
  ) {
    Sentry.captureMessage('Migration 20260514_tva_regime_facturation non appliquée — sync en mode legacy', {
      level: 'warning',
      tags: { agent_type: 'devis-sync', stage: 'tva-regime-fallback', table },
    })
    const legacy = { ...payload }
    delete legacy.regime_tva
    delete legacy.client_type
    delete legacy.client_siren
    delete legacy.tva_intra_emetteur
    delete legacy.tva_intra_preneur
    delete legacy.avoir_de_facture_id
    result = await tryUpsert(legacy)
  }

  // Société BTP : deux envois au même numéro presque en même temps (le contrôle ci-dessus ne voyait pas encore
  // l'autre) ; la contrainte d'unicité refuse le second, qui reçoit la même réponse que le contrôle. Rien n'est écrit.
  if (result.error && estSocieteBtp && numeroIn && result.error.code === '23505' && /numero/i.test(result.error.message || '')) {
    logger.warn(`[devis-sync] numero_collision refusée par la contrainte table=${table} docId=${docId}`)
    return reponseNumeroEnDouble()
  }

  if (result.error) {
    logger.error(`[devis-sync] upsert ${table} ${payload.numero} failed:`, result.error.message)
    Sentry.captureException(result.error, {
      tags: { agent_type: 'devis-sync', stage: 'upsert', table, doc_type: docType },
      extra: { numero: payload.numero, artisan_id: artisanId, status: payload.status },
    })
    // Pas de leak du detail interne au client (lib/auth-helpers convention).
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 })
  }

  return NextResponse.json({
    id: (result.data as { id: string }).id,
    table,
    numero: payload.numero,
    syncedAt: new Date().toISOString(),
  })
}
