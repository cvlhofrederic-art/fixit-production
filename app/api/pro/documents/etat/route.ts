// POST /api/pro/documents/etat — « payée » (avec son jour de paiement) et suppression d'un brouillon, côté serveur.
//
// « Marquer payée » et la suppression d'un brouillon étaient écrites DEPUIS LE NAVIGATEUR, en comptant sur la RLS
// pour borner la ligne touchée. Pour un salarié invité, la RLS ne renvoie pas d'erreur : elle FILTRE. L'UPDATE
// touchait zéro ligne, `error` valait null, et l'écran annonçait « payée » avant de la retrouver impayée au
// rechargement. Un mensonge silencieux sur l'état d'une facture est le pire défaut possible pour une secrétaire.
//
// Ces écritures passent donc par ici : rôle vérifié, ligne bornée au propriétaire côté serveur, et un échec qui se
// voit. La suppression d'un brouillon ne sert qu'aux salariés invités d'une société. « Payée » sert, depuis le
// 01/12/2026, TOUT compte du tableau de bord pro (société, titulaire compris, et artisan, à la demande de Frédéric) :
// la fenêtre « Payée » de la liste des factures y envoie le jour du paiement, écrit dans le contenu du document
// (`raw_data`), qui ne se complète pas sans risque depuis le navigateur. Hors société, le propriétaire est le compte
// lui-même (proprietairePourEcriture) : exactement les lignes que la RLS `factures_owner_update` lui laissait écrire.
// Registre d'audit (déclencheur 080/085, `user_id = auth.uid()`) : pour le titulaire des factures (artisan, gérant),
// « payée » est écrit AU NOM de son compte (son jeton, clé publique) — l'auteur reste tracé, comme quand son
// navigateur écrivait lui-même (02/12/2026). Un compte rattaché à la société d'un autre (salarié invité, co-gérant
// invité), que la RLS ne laisse pas écrire, passe par la clé de service : sa ligne d'audit n'a pas d'auteur, comme
// avant ce lot.
//
// Deux refus de principe :
//   - cible désignée par son seul numéro : refusée. Une société BTP peut porter deux documents distincts au même
//     numéro (lib/devis-utils.ts, conserverIdsDistincts) ; viser par numéro marquerait payée la mauvaise facture.
//     Les documents d'un salarié viennent tous de la base, avec un identifiant stable.
//   - suppression d'un document ÉMIS : refusée. Un document émis s'ANNULE (/api/document-cancel), il ne se
//     supprime pas — la série légale ne doit pas perdre de numéro.

import { NextResponse, type NextRequest } from 'next/server'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { z } from 'zod'
import { getAuthUser, isProSocieteRole } from '@/lib/auth-helpers'
import { supabaseAdmin } from '@/lib/supabase-server'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { validateBody } from '@/lib/validation'
import { logger } from '@/lib/logger'
import { isStableDocId } from '@/lib/devis-utils'
import { proprietairePourEcriture, reponseRefusTitulaire } from '@/lib/btp/titulaire-documents'
import { colonneRawDataAbsente } from '@/lib/documents/champs-lecture'
import { messageRefusFr, type CodeRefusDocuments } from '@/lib/documents/messages-refus'
import { dateDePaiementValide, dernierJourAccepteServeur, horodatagePaiement } from '@/lib/documents/date-paiement'

export const maxDuration = 15

const schemaEtat = z.object({
  action: z.enum(['marquer_payee', 'supprimer_brouillon']),
  docType: z.enum(['devis', 'facture']),
  id: z.string().min(1).max(100),
  // « Payée » : jour du paiement (AAAA-MM-JJ), choisi dans la fenêtre « Payée » de la liste des factures
  // (01/12/2026). Absent : comportement d'avant, statut seul.
  // Forme contrôlée plus bas (dateDePaiementValide), pour un refus que l'écran traduit.
  datePaiement: z.string().max(40).optional(),
})

/**
 * Client qui écrit AU NOM du compte connecté (son jeton, la clé publique) : le déclencheur d'audit enregistre alors
 * son identifiant comme auteur. Null si le jeton ou la configuration manque : la clé de service prend le relais.
 */
function clientAuNomDuCompte(request: NextRequest): SupabaseClient | null {
  const jeton = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const cle = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!jeton || !url || !cle) return null
  return createClient(url, cle, {
    global: { headers: { Authorization: `Bearer ${jeton}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Statuts d'où une facture peut passer « payée » ; 'paid' : correction du jour de paiement. */
const STATUTS_PAYABLES = new Set(['pending', 'overdue', 'paid'])

const refusCode = (code: CodeRefusDocuments, status: number): NextResponse =>
  NextResponse.json({ error: messageRefusFr(code), code }, { status })

/** La base n'a pas (encore) la colonne `paid_at` : schéma de production différent des migrations du dépôt. */
const colonnePaidAtAbsente = (erreur: { code?: string; message?: string } | null): boolean =>
  !!erreur && /paid_at/.test(erreur.message || '') && (erreur.code === 'PGRST204' || erreur.code === '42703' || /does not exist|could not find/i.test(erreur.message || ''))

/** Suppression d'un brouillon. Un document émis s'ANNULE : sinon la série légale perdrait un numéro. */
async function supprimerBrouillon(
  table: 'devis' | 'factures',
  id: string,
  proprietaire: string,
  ligne: { statut: string | null; supprimee: boolean },
): Promise<NextResponse> {
  // Déjà supprimé (autre onglet, corbeille d'avant le 18/12/2026) : rien à faire, et rien à remettre à l'écran.
  if (ligne.supprimee) return NextResponse.json({ ok: true })
  if (ligne.statut !== 'draft') return refusCode('brouillon_deja_emis', 409)
  // Bornée à une ligne encore brouillon au moment d'écrire : émise entre la lecture et l'écriture, elle perdrait sinon
  // un numéro légal et sortirait de la vérification de la chaîne (vues *_chain_check, migration 081).
  const { data, error } = await supabaseAdmin
    .from(table)
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('artisan_user_id', proprietaire)
    .eq('status', 'draft')
    .select('id')
  if (error) {
    logger.error('[pro/documents/etat] suppression impossible', { table, error: error.message })
    return refusCode('suppression_impossible', 500)
  }
  if (!data?.length) return refusCode('brouillon_deja_emis', 409)
  return NextResponse.json({ ok: true })
}

/**
 * Écriture du passage en « payée ». Au nom du compte d'abord (`auteur`) : une ligne réellement touchée suffit. Si la
 * RLS ne laisse rien passer (zéro ligne) ou si le jeton est refusé, la clé de service écrit à la place : le paiement
 * est enregistré, seul l'auteur manque au registre. Une colonne absente remonte telle quelle (repli de l'appelant).
 */
async function ecrirePaiement(
  auteur: SupabaseClient | null,
  id: string,
  proprietaire: string,
  valeurs: Record<string, unknown>,
): Promise<{ error: { code?: string; message?: string } | null }> {
  if (auteur) {
    const r = await auteur.from('factures').update(valeurs).eq('id', id).eq('artisan_user_id', proprietaire).select('id')
    if (!r.error && (r.data?.length ?? 0) > 0) return { error: null }
    if (r.error && colonnePaidAtAbsente(r.error)) return { error: r.error }
    logger.warn('[pro/documents/etat] écriture au nom du compte sans effet : clé de service, auteur non tracé', {
      error: r.error?.message ?? null,
    })
  }
  const { error } = await supabaseAdmin.from('factures').update(valeurs).eq('id', id).eq('artisan_user_id', proprietaire)
  return { error }
}

/**
 * Passage en « payée », borné au propriétaire : c'est l'écriture que la RLS filtrait sans le dire.
 *
 * Avec un jour de paiement : il est écrit dans `paid_at` (midi UTC, lu par la déclaration sociale française, « CA
 * encaissé ») et dans le contenu du document (`raw_data.paidAt`), d'où l'écran le relit après un rechargement ou sur un
 * autre appareil, comme tout le reste du document (lib/document-sync.ts). Le reste du contenu est repris tel qu'il est
 * en base : seul `paidAt` change.
 */
async function marquerPayee(
  id: string,
  proprietaire: string,
  datePaiement: string | undefined,
  auteur: SupabaseClient | null,
): Promise<NextResponse> {
  const valeurs: Record<string, unknown> = { status: 'paid' }
  if (datePaiement) {
    valeurs.paid_at = horodatagePaiement(datePaiement)
    const { data: contenu, error: erreurContenu } = await supabaseAdmin
      .from('factures')
      .select('raw_data')
      .eq('id', id)
      .eq('artisan_user_id', proprietaire)
      .maybeSingle()
    if (erreurContenu && !colonneRawDataAbsente(erreurContenu.message)) {
      logger.error('[pro/documents/etat] contenu illisible avant paiement', { error: erreurContenu.message })
      return refusCode('paiement_non_enregistre', 500)
    }
    const brut = (contenu as { raw_data?: unknown } | null)?.raw_data
    if (brut && typeof brut === 'object' && !Array.isArray(brut)) {
      valeurs.raw_data = { ...(brut as Record<string, unknown>), paidAt: datePaiement }
    }
  }

  const ecrire = (v: Record<string, unknown>) => ecrirePaiement(auteur, id, proprietaire, v)

  let { error } = await ecrire(valeurs)
  if (error && 'paid_at' in valeurs && colonnePaidAtAbsente(error)) {
    // Base sans la colonne : le jour reste dans le contenu du document, que l'écran relit.
    logger.warn('[pro/documents/etat] colonne paid_at absente : jour de paiement gardé dans raw_data seulement')
    const { paid_at: _sansColonne, ...sansPaidAt } = valeurs
    ;({ error } = await ecrire(sansPaidAt))
  }
  if (error) {
    logger.error('[pro/documents/etat] passage en payée impossible', { error: error.message })
    return refusCode('paiement_non_enregistre', 500)
  }
  return NextResponse.json({ ok: true, ...(datePaiement ? { datePaiement } : {}) })
}

type DemandeEtat = z.infer<typeof schemaEtat>

/** Corps de la requête validé, ou la réponse 400 à rendre. */
async function lireDemande(request: NextRequest): Promise<{ ok: true; demande: DemandeEtat } | { ok: false; reponse: NextResponse }> {
  let brut: unknown
  try {
    brut = await request.json()
  } catch {
    return { ok: false, reponse: NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 }) }
  }
  const v = validateBody(schemaEtat, brut)
  if (!v.success) return { ok: false, reponse: NextResponse.json({ error: v.error }, { status: 400 }) }
  return { ok: true, demande: v.data }
}

/** Refus de principe, avant toute lecture en base ; null si la demande peut continuer. */
function refusDeLaDemande(user: User, demande: DemandeEtat): NextResponse | null {
  const { action, docType, id } = demande
  // « Payée » sert aussi l'artisan depuis le 01/12/2026 (même fenêtre, accord de Frédéric) : hors compte de société,
  // proprietairePourEcriture rend le compte lui-même, et la ligne reste bornée à ses propres factures, exactement ce
  // que la RLS laissait écrire depuis son navigateur. La suppression d'un brouillon reste réservée aux sociétés.
  if (action !== 'marquer_payee' && !isProSocieteRole(user)) {
    return NextResponse.json({ error: 'Réservé aux comptes de société' }, { status: 403 })
  }
  const datePaiement = action === 'marquer_payee' ? demande.datePaiement : undefined
  if (datePaiement !== undefined && !dateDePaiementValide(datePaiement, dernierJourAccepteServeur())) {
    return refusCode('date_paiement_invalide', 400)
  }
  if (!isStableDocId(id)) {
    return NextResponse.json(
      { error: 'Ce document n’a pas d’identifiant stable : rouvrez-le depuis la liste avant de le modifier.' },
      { status: 400 },
    )
  }
  if (action === 'marquer_payee' && docType !== 'facture') {
    return NextResponse.json({ error: 'Seule une facture peut être marquée payée.' }, { status: 400 })
  }
  return null
}

/**
 * Statut de la ligne, bornée au propriétaire (un identifiant connu d'ailleurs ne suffit pas à toucher le document
 * d'une autre société), ou la réponse d'échec à rendre.
 */
async function lireStatut(
  table: 'devis' | 'factures',
  id: string,
  proprietaire: string,
): Promise<{ ok: true; statut: string | null; supprimee: boolean } | { ok: false; reponse: NextResponse }> {
  const { data: existante, error } = await supabaseAdmin
    .from(table)
    .select('id, status, deleted_at')
    .eq('id', id)
    .eq('artisan_user_id', proprietaire)
    .maybeSingle()
  if (error) {
    logger.error('[pro/documents/etat] lecture impossible', { table, error: error.message })
    return { ok: false, reponse: NextResponse.json({ error: 'Document illisible. Réessayez dans un instant.' }, { status: 500 }) }
  }
  if (!existante) return { ok: false, reponse: refusCode('document_introuvable', 404) }
  const lue = existante as { status?: string | null; deleted_at?: string | null }
  return { ok: true, statut: lue.status ?? null, supprimee: !!lue.deleted_at }
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  if (!(await checkRateLimit(`pro_doc_etat_${user.id}`, 30, 60_000))) return rateLimitResponse()

  const lue = await lireDemande(request)
  if (!lue.ok) return lue.reponse
  const { demande } = lue
  const refus = refusDeLaDemande(user, demande)
  if (refus) return refus

  const { action, id } = demande
  const table: 'devis' | 'factures' = demande.docType === 'facture' ? 'factures' : 'devis'
  const datePaiement = action === 'marquer_payee' ? demande.datePaiement : undefined

  const acces = await proprietairePourEcriture(user, supabaseAdmin, table)
  // Rôle sans droit d'écriture (403 sans code) : codé ici, pour que l'écran l'affiche dans sa langue au lieu d'un
  // « réessayez » qui ne changerait rien. Même texte français qu'avant.
  if (!acces.ok) return reponseRefusTitulaire(acces.code || acces.status !== 403 ? acces : { ...acces, code: 'aucun_droit_modification' })

  const ligne = await lireStatut(table, id, acces.proprietaire)
  if (!ligne.ok) return ligne.reponse

  if (action === 'supprimer_brouillon') return supprimerBrouillon(table, id, acces.proprietaire, ligne)
  // Annulée, remboursée, brouillon : le déclencheur de la base refuserait le passage (migration 079) avec une erreur
  // 500 muette ; le motif est dit ici. Sans jour de paiement (appel d'avant le 01/12/2026), rien ne change.
  if (datePaiement && !STATUTS_PAYABLES.has(ligne.statut ?? '')) return refusCode('facture_non_payable', 409)
  // Titulaire des factures (artisan, gérant) : écriture à son nom, pour l'auteur du registre d'audit. Compte rattaché à
  // la société d'un autre (salarié, co-gérant invité) : clé de service, sans auteur.
  const auteur = acces.proprietaire === user.id ? clientAuNomDuCompte(request) : null
  return marquerPayee(id, acces.proprietaire, datePaiement, auteur)
}
