'use client'

// Appels du navigateur aux routes des documents des salariés (app/api/btp/documents-salaries, app/api/btp/espace-salarie).
// Chaque fonction rend { ok: true, … } ou { ok: false, code } : le code se traduit par messageDocumentsSalaries.
//
// Télécharger en un clic (04/12/2026) : le fichier est lu par son adresse signée puis remis au navigateur par un lien
// `<a download>` cliqué par le code (telechargerParLien, comme les devis et factures) : aucune fenêtre à ouvrir, rien
// que le bloqueur de fenêtres puisse arrêter, sur ordinateur comme sur téléphone. « Ouvrir » réserve son onglet dès le
// clic, avant toute attente réseau (sinon Safari le bloque), et télécharge si l'onglet est refusé.
// Dans l'appli Vitfix Pro (Capacitor, Android et iPhone), la WebView ne gère ni le lien `<a download>` ni une nouvelle
// fenêtre : « Télécharger » et « Ouvrir » y passent la main au navigateur du téléphone (Browser.open, comme la connexion
// Google), qui affiche le document et l'enregistre ou le partage. « Tout télécharger » n'y est pas proposé.

import type { Zippable } from 'fflate'
import { enTetes } from '../pointage/useContextePointage'
import { estAppMobile } from '@/lib/app-mobile'
import { originesSupabase, toSafeUrl } from '@/lib/security/safe-url'
import { DELAI_REVOCATION_TELECHARGEMENT_MS, telechargerParLien } from '@/lib/pdf/apercu-pdf'
import {
  dossierDansArchive,
  nomDansArchive,
  type CategorieDocument,
  type DocumentSalarieEcran,
} from '@/lib/btp/documents-salaries'
import type { EspaceSalarie } from '@/lib/btp/espace-salarie'

export type Resultat<T> = ({ ok: true } & T) | { ok: false; code: string }

const URL_DOCUMENTS = '/api/btp/documents-salaries'

async function lire<T>(reponse: Response): Promise<Resultat<T>> {
  const corps = await reponse.json().catch(() => null) as (Record<string, unknown> | null)
  if (!reponse.ok) {
    // Les refus du périmètre portent un `code` (et un texte français dans `error`) ; les autres, leur code dans `error`.
    if (typeof corps?.code === 'string') return { ok: false, code: corps.code }
    return { ok: false, code: typeof corps?.error === 'string' ? corps.error : `http_${reponse.status}` }
  }
  return { ok: true, ...(corps ?? {}) } as Resultat<T>
}

export async function appeler<T>(url: string, init: RequestInit = {}): Promise<Resultat<T>> {
  try {
    const reponse = await fetch(url, { ...init, cache: 'no-store', headers: { ...(init.headers ?? {}), ...(await enTetes()) } })
    return await lire<T>(reponse)
  } catch (err) {
    console.warn('[btp/documents-salaries] appel impossible :', err instanceof Error ? err.message : err)
    return { ok: false, code: 'reseau' }
  }
}

export async function chargerEspaceSalarie(): Promise<Resultat<{ espace: EspaceSalarie }>> {
  const resultat = await appeler<Record<string, unknown>>('/api/btp/espace-salarie')
  if (!resultat.ok) return resultat
  const { ok: _ok, ...espace } = resultat
  return { ok: true, espace: espace as unknown as EspaceSalarie }
}

export async function compterNouveauxDocuments(): Promise<number> {
  const resultat = await appeler<{ nouveaux?: number }>('/api/btp/espace-salarie?resume=1')
  return resultat.ok && typeof resultat.nouveaux === 'number' ? resultat.nouveaux : 0
}

/** Documents d'une fiche, ou de l'entreprise (`cible` = « entreprise »). */
export async function listerDocuments(cible: string): Promise<Resultat<{ documents: DocumentSalarieEcran[]; disponible: boolean }>> {
  return appeler(`${URL_DOCUMENTS}?membre=${encodeURIComponent(cible)}`)
}

export interface Depot {
  /** Identifiant de la fiche, ou « entreprise » pour un document de l'entreprise. */
  membreId: string
  categorie: CategorieDocument
  fichier: File
  titre?: string
  /** AAAA-MM, pour une fiche de paie. */
  mois?: string
  isPt: boolean
}

export async function deposerDocument(depot: Depot): Promise<Resultat<{ document: DocumentSalarieEcran }>> {
  const formulaire = new FormData()
  formulaire.set('fichier', depot.fichier)
  formulaire.set('membreId', depot.membreId)
  formulaire.set('categorie', depot.categorie)
  if (depot.titre?.trim()) formulaire.set('titre', depot.titre.trim())
  if (depot.mois) formulaire.set('mois', depot.mois)
  formulaire.set('langue', depot.isPt ? 'pt' : 'fr')
  return appeler(URL_DOCUMENTS, { method: 'POST', body: formulaire })
}

export async function retirerDocument(id: string): Promise<Resultat<object>> {
  return appeler(`${URL_DOCUMENTS}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/**
 * Adresse signée d'un document, acceptée seulement si elle vient du stockage Supabase. `base` : la route des documents
 * (celle des salariés par défaut ; celle des documents d'obra pour l'équipe, 18/12/2026, rend la même réponse).
 */
async function adresseSignee(id: string, telecharger: boolean, base = URL_DOCUMENTS): Promise<Resultat<{ url: URL; nom: string }>> {
  const resultat = await appeler<{ url?: unknown; nom?: unknown }>(`${base}/${encodeURIComponent(id)}${telecharger ? '?telecharger=1' : ''}`)
  if (!resultat.ok) return resultat
  const url = toSafeUrl(resultat.url, { allowedOrigins: originesSupabase() })
  if (!url) {
    console.warn('[btp/documents-salaries] adresse de document refusée')
    return { ok: false, code: 'serveur' }
  }
  return { ok: true, url, nom: typeof resultat.nom === 'string' && resultat.nom ? resultat.nom : 'document' }
}

/** Contenu d'un fichier lu à son adresse signée, ou null (réseau, stockage). */
async function lireFichier(url: string): Promise<Blob | null> {
  try {
    const reponse = await fetch(url, { cache: 'no-store' })
    if (!reponse.ok) {
      console.warn('[btp/documents-salaries] fichier illisible :', reponse.status)
      return null
    }
    return await reponse.blob()
  } catch (err) {
    console.warn('[btp/documents-salaries] fichier illisible :', err instanceof Error ? err.message : err)
    return null
  }
}

function enregistrer(fichier: Blob, nom: string): void {
  const url = URL.createObjectURL(fichier)
  telechargerParLien(url, nom)
  setTimeout(() => URL.revokeObjectURL(url), DELAI_REVOCATION_TELECHARGEMENT_MS)
}

interface PluginNavigateur { open: (options: { url: string }) => Promise<void> }

/** Appli Vitfix Pro : le document s'ouvre dans le navigateur du téléphone, qui l'affiche et l'enregistre ou le partage. */
async function ouvrirDansLAppli(id: string, base = URL_DOCUMENTS): Promise<Resultat<object>> {
  const adresse = await adresseSignee(id, false, base)
  if (!adresse.ok) return adresse
  try {
    const { Browser } = (await import('@capacitor/browser')) as unknown as { Browser: PluginNavigateur }
    await Browser.open({ url: adresse.url.toString() })
    return { ok: true }
  } catch (err) {
    console.warn('[btp/documents-salaries] navigateur du téléphone indisponible :', err instanceof Error ? err.message : err)
    return { ok: false, code: 'telechargement_impossible' }
  }
}

/** « Tout télécharger » (archive ZIP) : pas dans l'appli, dont la WebView ne remet pas un fichier produit sur place. */
export const toutTelechargerDisponible = (): boolean => !estAppMobile()

/**
 * Télécharge un document en un clic. Le fichier est lu puis enregistré sous son nom ; si sa lecture échoue, le lien
 * signé lui-même est cliqué (le stockage l'envoie alors en pièce jointe, sous le même nom).
 */
export async function telechargerDocument(id: string, base = URL_DOCUMENTS): Promise<Resultat<object>> {
  if (estAppMobile()) return ouvrirDansLAppli(id, base)
  const adresse = await adresseSignee(id, true, base)
  if (!adresse.ok) return adresse
  const fichier = await lireFichier(adresse.url.toString())
  if (fichier) enregistrer(fichier, adresse.nom)
  else telechargerParLien(adresse.url.toString(), adresse.nom)
  return { ok: true }
}

/**
 * Ouvre un document dans un nouvel onglet. L'onglet est réservé dès le clic (avant l'attente réseau, sinon Safari et
 * les bloqueurs le refusent), puis reçoit l'adresse signée ; onglet refusé : le document est téléchargé à la place.
 */
export async function ouvrirDocument(id: string, base = URL_DOCUMENTS): Promise<Resultat<object>> {
  if (estAppMobile()) return ouvrirDansLAppli(id, base)
  let onglet: Window | null = null
  try {
    onglet = window.open('', '_blank')
  } catch (err) {
    console.warn('[btp/documents-salaries] onglet refusé :', err instanceof Error ? err.message : err)
  }
  const adresse = await adresseSignee(id, false, base)
  if (!adresse.ok) {
    onglet?.close()
    return adresse
  }
  if (!onglet || onglet.closed) return telechargerDocument(id, base)
  // L'onglet ne garde aucun lien vers le tableau de bord (comme noopener).
  onglet.opener = null
  onglet.location.replace(adresse.url.toString())
  return { ok: true }
}

type DocumentAvecLien = DocumentSalarieEcran & { url: string | null }
interface DocumentLu { document: DocumentSalarieEcran; fichier: Blob }

interface OptionsArchive {
  nomArchive: string
  isPt: boolean
  onProgression?: (faits: number, total: number) => void
}

export interface ResultatArchive {
  /** Documents rangés dans l'archive. */
  telecharges: number
  /** Titres des documents qui n'ont pas pu être lus. */
  echecs: string[]
}

/**
 * « Tout télécharger » : tous les documents des cibles (fiche, « entreprise ») dans une seule archive ZIP, rangés par
 * rubrique ; un seul document : lui seul, sans archive. Les fichiers sont lus l'un après l'autre (mémoire et réseau
 * des petits appareils) ; un fichier illisible n'arrête pas les autres.
 */
export async function telechargerTout(
  cibles: readonly string[],
  options: OptionsArchive,
): Promise<Resultat<ResultatArchive>> {
  const documents: DocumentAvecLien[] = []
  for (const cible of cibles) {
    const resultat = await appeler<{ documents?: DocumentAvecLien[]; disponible?: boolean }>(
      `${URL_DOCUMENTS}?membre=${encodeURIComponent(cible)}&liens=1`)
    if (!resultat.ok) return resultat
    if (resultat.disponible === false) return { ok: false, code: 'migration_requise' }
    documents.push(...(resultat.documents ?? []))
  }
  if (documents.length === 0) return { ok: true, telecharges: 0, echecs: [] }

  const origines = originesSupabase()
  const echecs: string[] = []
  const lus: DocumentLu[] = []
  for (const [rang, document] of documents.entries()) {
    const url = toSafeUrl(document.url, { allowedOrigins: origines })
    const fichier = url ? await lireFichier(url.toString()) : null
    if (fichier) lus.push({ document, fichier })
    else echecs.push(document.titre)
    options.onProgression?.(rang + 1, documents.length)
  }
  return remettre(lus, echecs, options)
}

/** Adresses signées que le serveur donne en une minute (60), moins celles des autres clics. */
const ADRESSES_PAR_MINUTE = 50
/** Moment de chacune des dernières demandes : deux rubriques prises ensemble, ou l'une après l'autre, partagent cette limite. */
const demandes: number[] = []

async function attendreSonTour(): Promise<void> {
  const maintenant = performance.now()
  const tour = demandes.length < ADRESSES_PAR_MINUTE ? maintenant : Math.max(maintenant, demandes[0] + 60_000)
  demandes.push(tour)
  if (demandes.length > ADRESSES_PAR_MINUTE) demandes.shift()
  if (tour > maintenant) await new Promise(suite => { setTimeout(suite, tour - maintenant) })
}

/**
 * Tous les documents d'une liste, demandés un par un : le serveur note comme ouvert chaque document dont il donne l'adresse,
 * alors que `telechargerTout` note d'un coup toute la fiche. `onDemande` suit chacun d'eux.
 */
export async function telechargerDocuments(
  documents: readonly DocumentSalarieEcran[],
  options: OptionsArchive & { onDemande?: (document: DocumentSalarieEcran) => void },
): Promise<Resultat<ResultatArchive>> {
  if (documents.length === 0) return { ok: true, telecharges: 0, echecs: [] }
  const echecs: string[] = []
  const lus: DocumentLu[] = []
  for (const [rang, document] of documents.entries()) {
    await attendreSonTour()
    const adresse = await adresseSignee(document.id, true)
    if (adresse.ok) options.onDemande?.(document)
    const fichier = adresse.ok ? await lireFichier(adresse.url.toString()) : null
    if (fichier) lus.push({ document, fichier })
    else echecs.push(document.titre)
    options.onProgression?.(rang + 1, documents.length)
  }
  return remettre(lus, echecs, options)
}

/** Remet au navigateur les fichiers lus : une archive rangée par rubrique, ou le fichier lui-même s'il est seul. */
async function remettre(lus: readonly DocumentLu[], echecs: string[], options: OptionsArchive): Promise<Resultat<ResultatArchive>> {
  if (lus.length === 0) return { ok: false, code: 'telechargement_impossible' }

  if (lus.length === 1) {
    const [{ document, fichier }] = lus
    enregistrer(fichier, nomDansArchive(document, new Set()))
    return { ok: true, telecharges: 1, echecs }
  }

  const entrees: Zippable = {}
  const nomsParDossier = new Map<string, Set<string>>()
  for (const { document, fichier } of lus) {
    const dossier = dossierDansArchive(document, options.isPt)
    const pris = nomsParDossier.get(dossier) ?? new Set<string>()
    nomsParDossier.set(dossier, pris)
    const contenu = (entrees[dossier] ?? {}) as Zippable
    // PDF et images sont déjà compressés : rangés tels quels (niveau 0), l'archive se construit vite sur un téléphone.
    contenu[nomDansArchive(document, pris)] = [new Uint8Array(await fichier.arrayBuffer()), { level: 0 }]
    entrees[dossier] = contenu
  }
  const { zipSync } = await import('fflate')
  const octets = zipSync(entrees) as Uint8Array<ArrayBuffer>
  enregistrer(new Blob([octets], { type: 'application/zip' }), `${options.nomArchive}.zip`)
  return { ok: true, telecharges: lus.length, echecs }
}
