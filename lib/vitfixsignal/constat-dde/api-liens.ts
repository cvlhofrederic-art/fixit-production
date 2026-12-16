// ── Vitfix Signal — constat Signal'Eau : appels du navigateur pour le lien de l'autre partie et le devis ────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 13. Enveloppes fetch des routes publiques du constat, sans compte (aucun cookie
// envoyé), jamais en cache, sans en-tête Referer :
//   - creerLienConstat : POST /api/vitfixsignal/constat/liens (preuve de signalement, rôle, partie invitée, nom du
//     résident, instantané de ses réponses) → identifiant, jeton (voisin ; null pour le cabinet, invité par e-mail),
//     clé de suivi ;
//   - suivreLienConstat : POST /api/vitfixsignal/constat/suivi (identifiant, clé de suivi, action lire | reprise |
//     annuler) → état, et réponse de l'invité dans l'état « repondu » ; identifiant ou clé inconnus (404) : l'état
//     « introuvable », pas un échec ;
//   - demanderDevisConstat : POST /api/vitfixsignal/constat/devis ;
//   - lireLienConstat, envoyerReponseLienConstat : page de l'invité (tâche 14), le jeton dans le CORPS, jamais dans une
//     adresse, avec l'identifiant du cabinet lu dans le chemin de la page (le serveur ne sert le lien qu'à la page de son
//     cabinet : correction du tour 1).
// Aucune fonction ne lève : un échec rend un code (CodeLienConstatQr) que l'écran traduit par une phrase fixe, jamais le
// texte du serveur ; réponse d'une forme inattendue : « serveur ». Un texte qui porte une image embarquée (data URL)
// est refusé ici, sans requête (code image_refusee) : la limite par adresse IP n'est pas entamée par un envoi que le
// serveur refuserait. fetch injectable pour les tests.
// Chargé avec l'outil (fichier à part), jamais par la page du QR code elle-même.

import { cheminPublicCabinetQr, urlConstatCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'
import { URL_API_QR } from '@/lib/vitfixsignal/api'
import { FORMAT_JETON_LIEN_CONSTAT, reponseSignatureOuPhoto, type RoleLienConstatQr } from '@/lib/vitfixsignal/constat-dde/formes'
import {
  DUREE_LIEN_CONSTAT_JOURS, reponseLienSchema, valeursSignalEauSchema, type CreationLienQr, type ReponseLienQr, type SuiviLienQr,
} from '@/lib/vitfixsignal/constat-dde/liens'
import { contactCabinetDepuisLigneQr, couleurOuNullQr, type ContactCabinetQr, type HabillageSignalEauQr } from '@/lib/vitfixsignal/constat-dde/reglage'
import type { PartieSignalEau, ValeursSignalEau } from '@/lib/vitfixsignal/signaleau/modele'

/**
 * Codes d'échec rendus par les routes du constat, repris tels quels. « indisponible » (503) : demande de devis ou
 * invitation du cabinet quand le service ne peut pas garantir ses limites d'envoi (seconde vague de correction du
 * 10/12/2026). « reessayer », que les routes ne rendent plus (unicité de l'invitation du cabinet garantie par la base),
 * n'est plus un code connu (tâche 16).
 */
const CODES_ROUTES_CONSTAT = [
  'invalide', 'preuve_invalide', 'lien_inactif', 'role_refuse', 'trop_de_liens', 'plafond_liens', 'plafond_syndic',
  'syndic_deja_invite', 'syndic_injoignable', 'trop_lourd', 'envoi_impossible', 'plafond_devis',
  'migration_requise', 'introuvable', 'expire', 'annule', 'utilise', 'indisponible', 'serveur',
] as const

/**
 * Code d'échec : ceux des routes, plus image_refusee (texte qui porte une image embarquée), debit (limite par adresse
 * IP, 429 sans code) et reseau (aucune réponse).
 */
export type CodeLienConstatQr = (typeof CODES_ROUTES_CONSTAT)[number] | 'image_refusee' | 'debit' | 'reseau'
export type EchecLienConstatQr = { ok: false; code: CodeLienConstatQr }

/** États d'un lien pour le résident qui l'a créé (route de suivi). */
export const ETATS_SUIVI_LIEN_CONSTAT = ['en_attente', 'repondu', 'repris', 'expire', 'annule', 'introuvable'] as const
export type EtatSuiviLienConstatQr = (typeof ETATS_SUIVI_LIEN_CONSTAT)[number]

/** expireLe : l'échéance écrite par la route (ISO) ; null si la réponse ne la porte pas sous une forme lisible. */
export type ResultatCreationLien = { ok: true; id: string; jeton: string | null; suivi: string; expireLe: string | null } | EchecLienConstatQr
/** `reponse` : celle de l'invité, dans l'état « repondu » seulement ; null sinon. */
export type ResultatSuiviLien = { ok: true; etat: EtatSuiviLienConstatQr; reponse: ReponseLienQr | null } | EchecLienConstatQr
export type ResultatEnvoiConstat = { ok: true } | EchecLienConstatQr

/**
 * Ce que la page de l'invité reçoit d'un lien valable (route de lecture), rien d'autre. contact et politiqueUrl : ceux
 * du cabinet, pour l'information due à l'invité ; relus ici (la politique devient l'adresse d'un lien de la page).
 */
export interface LienConstatLuQr extends ContactCabinetQr {
  partie: PartieSignalEau
  role: RoleLienConstatQr
  createurNom: string
  instantane: ValeursSignalEau
  expireLe: string
  habillage: HabillageSignalEauQr
  cabinetNom: string
  logo: boolean
}
export type ResultatLectureLien = { ok: true; lien: LienConstatLuQr } | EchecLienConstatQr

/** Demande de devis telle que la route la reçoit (demandeDevisSchema) : la preuve et les champs du formulaire, rien d'autre. */
export interface DemandeDevisEnvoyeeQr {
  preuve: string
  nom: string
  telephone: string
  email?: string
  adresse: string
  dommages: string
  assureur?: string
}

type Fetch = typeof fetch
type Reponse = { status: number; corps: unknown }

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const estCodeRoute = (v: unknown): v is (typeof CODES_ROUTES_CONSTAT)[number] =>
  typeof v === 'string' && (CODES_ROUTES_CONSTAT as readonly string[]).includes(v)
const echec = (code: CodeLienConstatQr): EchecLienConstatQr => ({ ok: false, code })

/** Une valeur (ou une liste) porte-t-elle une image embarquée, ou une clé qui nomme une signature ou une photo ? */
const porteImage = (valeurs: Readonly<Record<string, unknown>>): boolean =>
  Object.entries(valeurs).some(([cle, valeur]) => reponseSignatureOuPhoto(cle, valeur))

/** Code d'une réponse en échec, d'après son statut et son champ `error` ; jamais le texte du serveur. */
function codeEchec({ status, corps }: Reponse): CodeLienConstatQr {
  const erreur = estObjet(corps) ? corps.error : undefined
  // Réponses de la partie qui portaient une signature ou une photo (schéma des réponses : « ni signature ni photo »).
  if (status === 400 && estObjet(corps) && typeof corps.details === 'string' && corps.details.includes('ni signature ni photo')) return 'image_refusee'
  if (estCodeRoute(erreur)) return erreur
  if (status === 429) return 'debit'
  if (status === 404) return 'introuvable'
  if (status === 410) return 'expire'
  if (status === 413) return 'trop_lourd'
  if (status >= 400 && status < 500) return 'invalide'
  return 'serveur'
}

/** POST JSON d'une route du constat ; null : réseau coupé (aucune réponse). Le corps illisible vaut null. */
async function poster(chemin: string, corps: unknown, fetchImpl: Fetch): Promise<Reponse | null> {
  let reponse: Response
  try {
    reponse = await fetchImpl(`${URL_API_QR}/constat/${chemin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    // Réseau coupé : l'écran l'annonce (code reseau), rien d'autre à dire ici.
    return null
  }
  const lu: unknown = await reponse.json().catch(() => null)
  return { status: reponse.status, corps: lu }
}

/**
 * Crée le lien qui invite l'autre partie. Réponse 201 relue : identifiant, clé de suivi (64 hex) et jeton (64 hex pour
 * le voisin ; null pour le cabinet, à qui le lien part par e-mail) ; toute autre forme : serveur. L'échéance est celle
 * de la route quand elle se lit comme une date ; sinon null, et l'écran l'estime (echeanceLienConstat).
 */
export async function creerLienConstat(entree: Readonly<CreationLienQr>, fetchImpl: Fetch = fetch): Promise<ResultatCreationLien> {
  if (porteImage(entree.instantane)) return echec('image_refusee')
  const r = await poster('liens', entree, fetchImpl)
  if (!r) return echec('reseau')
  if (r.status !== 201) return echec(codeEchec(r))
  const c = estObjet(r.corps) ? r.corps : {}
  const jetonBon = entree.role === 'syndic' ? c.jeton === null : typeof c.jeton === 'string' && FORMAT_JETON_LIEN_CONSTAT.test(c.jeton)
  if (typeof c.id !== 'string' || c.id === '' || typeof c.suivi !== 'string' || !FORMAT_JETON_LIEN_CONSTAT.test(c.suivi) || !jetonBon) {
    return echec('serveur')
  }
  const expire = typeof c.expireLe === 'string' ? Date.parse(c.expireLe) : Number.NaN
  return { ok: true, id: c.id, jeton: c.jeton as string | null, suivi: c.suivi, expireLe: Number.isFinite(expire) ? new Date(expire).toISOString() : null }
}

const estEtatSuivi = (v: unknown): v is EtatSuiviLienConstatQr =>
  typeof v === 'string' && (ETATS_SUIVI_LIEN_CONSTAT as readonly string[]).includes(v)

/**
 * Suivi d'un lien par le résident : lire son état (et la réponse de l'invité, relue par le schéma qui l'a admise),
 * confirmer la reprise (le serveur efface alors la réponse : à n'envoyer qu'après la création du PDF), ou l'annuler.
 */
export async function suivreLienConstat(
  id: string, suivi: string, action: SuiviLienQr['action'], fetchImpl: Fetch = fetch,
): Promise<ResultatSuiviLien> {
  const r = await poster('suivi', { id, suivi, action }, fetchImpl)
  if (!r) return echec('reseau')
  const etat = estObjet(r.corps) ? r.corps.etat : undefined
  if (r.status === 404 && etat === 'introuvable') return { ok: true, etat, reponse: null }
  if (r.status !== 200) return echec(codeEchec(r))
  if (!estEtatSuivi(etat)) return echec('serveur')
  if (etat !== 'repondu') return { ok: true, etat, reponse: null }
  const reponse = reponseLienSchema.safeParse(estObjet(r.corps) ? r.corps.reponse : undefined)
  return reponse.success ? { ok: true, etat, reponse: reponse.data } : echec('serveur')
}

/**
 * Demande de devis à Vitfix ; 201 → ok. 404 : le devis est éteint pour le service (interrupteur de la route), alors que
 * la page, ouverte avant, propose encore la carte : « indisponible », pas « introuvable » (phrase d'un lien).
 */
export async function demanderDevisConstat(demande: Readonly<DemandeDevisEnvoyeeQr>, fetchImpl: Fetch = fetch): Promise<ResultatEnvoiConstat> {
  if (porteImage({ ...demande, preuve: '' })) return echec('image_refusee')
  const r = await poster('devis', demande, fetchImpl)
  if (!r) return echec('reseau')
  if (r.status === 201) return { ok: true }
  return echec(r.status === 404 ? 'indisponible' : codeEchec(r))
}

/** Lecture d'un lien par l'invité, depuis la page de `identifiant` (son chemin) ; réponse d'une autre forme : serveur. */
export async function lireLienConstat(jeton: string, identifiant: string, fetchImpl: Fetch = fetch): Promise<ResultatLectureLien> {
  const r = await poster('liens/lire', { jeton, identifiant }, fetchImpl)
  if (!r) return echec('reseau')
  if (r.status !== 200) return echec(codeEchec(r))
  const c = estObjet(r.corps) ? r.corps : {}
  const instantane = valeursSignalEauSchema.safeParse(c.instantane)
  const h = estObjet(c.habillage) ? c.habillage : {}
  if (
    (c.partie !== 'A' && c.partie !== 'B') || (c.role !== 'voisin' && c.role !== 'syndic') || typeof c.createurNom !== 'string'
    || !instantane.success || typeof c.expireLe !== 'string' || !couleurOuNullQr(h.couleurPrincipale) || !couleurOuNullQr(h.couleurAccent)
    || typeof c.cabinetNom !== 'string' || typeof c.logo !== 'boolean'
  ) return echec('serveur')
  return {
    ok: true,
    lien: {
      partie: c.partie, role: c.role, createurNom: c.createurNom, instantane: instantane.data, expireLe: c.expireLe,
      habillage: { couleurPrincipale: h.couleurPrincipale, couleurAccent: h.couleurAccent }, cabinetNom: c.cabinetNom, logo: c.logo,
      ...contactCabinetDepuisLigneQr({ diffusion_contact_email: c.contact, diffusion_politique_url: c.politiqueUrl }),
    },
  }
}

/** Réponse de l'invité (sa partie et sa signature), une seule fois, depuis la page de `identifiant` ; 201 → ok. */
export async function envoyerReponseLienConstat(
  jeton: string, identifiant: string, reponse: Readonly<ReponseLienQr>, fetchImpl: Fetch = fetch,
): Promise<ResultatEnvoiConstat> {
  if (porteImage(reponse.valeurs)) return echec('image_refusee')
  const r = await poster('liens/reponse', { jeton, identifiant, reponse }, fetchImpl)
  if (!r) return echec('reseau')
  return r.status === 201 ? { ok: true } : echec(codeEchec(r))
}

// ── Adresse et échéance, côté navigateur ─────────────────────────────────────

/**
 * Adresse du lien à transmettre au voisin : /<identifiant>/constat/#<jeton> (urlConstatCabinetQr), l'identifiant du
 * cabinet lu dans l'adresse de la page du QR code (/<identifiant>/signalement/<jeton>/, la seule où l'outil est
 * proposé) ; null ailleurs.
 */
export function adresseLienConstat(jeton: string, emplacement: Pick<Location, 'origin' | 'pathname'> = window.location): string | null {
  const chemin = cheminPublicCabinetQr(emplacement.pathname)
  return chemin?.page === 'signalement' ? urlConstatCabinetQr(chemin.identifiant, jeton, emplacement.origin) : null
}

const HEURE_MS = 3_600_000
/**
 * Échéance estimée d'un lien créé à `creeLe` (millisecondes, horloge du téléphone) : 30 jours, moins une heure de
 * prudence. Repli seulement : la route rend l'échéance qu'elle pose (30 jours moins une minute, horloge du serveur) ;
 * sans elle, l'écran ne doit jamais annoncer une date plus tardive.
 */
export const echeanceLienConstat = (creeLe: number): string =>
  new Date(creeLe + DUREE_LIEN_CONSTAT_JOURS * 24 * HEURE_MS - HEURE_MS).toISOString()
