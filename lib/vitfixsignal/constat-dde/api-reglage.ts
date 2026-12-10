// ── Vitfix Signal — constat amiable dégât des eaux : appels du navigateur pour le réglage d'un cabinet ───────────
//
// Écran du super admin (fenêtre « Constat dégât des eaux » de la vue Cabinets) : lecture et écriture du réglage par
// GET et PUT /api/vitfixsignal/cabinets/[id]/constat-dde (cookies de session, jamais en cache). Un échec rend un code,
// jamais une exception ; une réponse dont la forme n'est pas celle attendue est un échec « serveur ».
// Ces appels sont ceux de l'ESPACE du cabinet. L'outil de constat de la page publique, lui, n'appelle jamais le serveur.

import { URL_API_QR, codeDepuisReponseQr, type CodeErreurQr } from '@/lib/vitfixsignal/api'
import { FORMAT_COULEUR_SIGNALEAU, type ReglageConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/reglage'

export type ResultatReglageConstatDdeQr =
  | { ok: true; reglage: ReglageConstatDdeQr; langue: 'fr' | 'pt'; modifie: boolean }
  | { ok: false; code: CodeErreurQr }

/** État complet demandé ; accordEcrit : l'accord écrit du cabinet est déclaré (exigé pour activer). */
export interface SaisieReglageConstatDdeQr {
  active: boolean
  logo: boolean
  adresse: string
  accordEcrit: boolean
}

const dateOuNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
/** Couleur de l'outil : « #rrggbb » ou null (couleur par défaut) ; rien d'autre n'atteint le style de l'écran. */
const couleurOuNull = (v: unknown): v is string | null => v === null || (typeof v === 'string' && FORMAT_COULEUR_SIGNALEAU.test(v))

function reglageDepuisCorps(v: unknown): ReglageConstatDdeQr | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  if (typeof r.active !== 'boolean' || typeof r.logo !== 'boolean' || typeof r.adresse !== 'string' || !dateOuNull(r.activeLe) || !dateOuNull(r.logoLe)) return null
  // Couleurs de l'outil et lien d'invitation (plan Signal'Eau du 09/12/2026, tâche 3).
  if (!couleurOuNull(r.couleurPrincipale) || !couleurOuNull(r.couleurAccent) || typeof r.lien !== 'boolean' || !dateOuNull(r.lienLe)) return null
  return {
    active: r.active, activeLe: r.activeLe, logo: r.logo, logoLe: r.logoLe, adresse: r.adresse,
    couleurPrincipale: r.couleurPrincipale, couleurAccent: r.couleurAccent, lien: r.lien, lienLe: r.lienLe,
  }
}

async function appeler(fetchImpl: typeof fetch, cabinetId: string, init: RequestInit): Promise<ResultatReglageConstatDdeQr> {
  let reponse: Response
  try {
    reponse = await fetchImpl(`${URL_API_QR}/cabinets/${encodeURIComponent(cabinetId)}/constat-dde`, { cache: 'no-store', credentials: 'same-origin', ...init })
  } catch {
    // Réseau coupé : l'écran l'annonce (message et toast), rien d'autre à dire ici.
    return { ok: false, code: 'reseau' }
  }
  const corps: unknown = await reponse.json().catch(() => null)
  if (!reponse.ok) return { ok: false, code: codeDepuisReponseQr(reponse.status, corps) }
  const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
  const reglage = reglageDepuisCorps(c.reglage)
  if (!reglage) return { ok: false, code: 'serveur' }
  return { ok: true, reglage, langue: c.langue === 'pt' ? 'pt' : 'fr', modifie: c.modifie === true }
}

/** Réglage d'un cabinet (super admin). 503 base_absente tant que la migration 20261207d manque. */
export const chargerReglageConstatDdeQr = (cabinetId: string, fetchImpl: typeof fetch = fetch): Promise<ResultatReglageConstatDdeQr> =>
  appeler(fetchImpl, cabinetId, { method: 'GET' })

/** Écrit l'état complet demandé (super admin). */
export const reglerConstatDdeQr = (cabinetId: string, saisie: Readonly<SaisieReglageConstatDdeQr>, fetchImpl: typeof fetch = fetch): Promise<ResultatReglageConstatDdeQr> =>
  appeler(fetchImpl, cabinetId, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saisie) })
