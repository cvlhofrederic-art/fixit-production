'use client'

// Appels du navigateur aux routes des contas (app/api/btp/contas). Chaque fonction rend { ok: true, … } ou
// { ok: false, code } : le code se traduit par messageContas (./textes).
// Ouvrir un justificatif : onglet réservé au clic (sinon Safari le bloque), puis adresse signée. Dans l'appli Vitfix Pro
// (Capacitor), le navigateur du téléphone l'affiche (Browser.open), comme les documents de « Mon espace salarié ».

import type { Zippable } from 'fflate'
import { enTetes } from '../pointage/useContextePointage'
import { estAppMobile } from '@/lib/app-mobile'
import { originesSupabase, toSafeUrl } from '@/lib/security/safe-url'
import { DELAI_REVOCATION_TELECHARGEMENT_MS, telechargerParLien } from '@/lib/pdf/apercu-pdf'
import { redimensionnerImage } from '@/lib/images/redimensionner-image'
import {
  LIBELLES_CATEGORIE_CONTA,
  TYPES_FICHIER_CONTA,
  csvDesContas,
  dateDuJour,
  nomDansArchiveConta,
  premierEnvoiConta,
  type ContaEcran,
  type FichierContaEcran,
  type PayeurConta,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'

export type ReponseContas<T> = ({ ok: true } & T) | { ok: false; code: string }

const BASE = '/api/btp/contas'

/** De combien l'appareil avance sur le serveur, d'après sa dernière réponse. */
const horloge = { avance: 0 }

/** L'heure du serveur, même sur un appareil mal réglé. */
export const heureDuServeur = (): number => Date.now() - horloge.avance

/** `coupee` : code d'un accord dont le contenu s'est perdu en route ; null, quand l'accord dit tout. */
async function requete<T>(adresse: string, options: RequestInit = {}, coupee: string | null = 'reseau'): Promise<ReponseContas<T>> {
  let reponse: Response
  try {
    reponse = await fetch(adresse, { ...options, cache: 'no-store', headers: { ...(options.headers ?? {}), ...(await enTetes()) } })
  } catch (err) {
    console.warn('[btp/contas] serveur injoignable :', err instanceof Error ? err.message : err)
    return { ok: false, code: 'reseau' }
  }
  const dite = Date.parse(reponse.headers.get('date') ?? '')
  if (Number.isFinite(dite)) horloge.avance = Date.now() - dite
  // Trop de demandes : la limite de débit répond par une phrase, pas par un code.
  if (reponse.status === 429) return { ok: false, code: 'http_429' }
  const corps = (await reponse.json().catch(() => null)) as Record<string, unknown> | null
  if (reponse.ok) return corps || coupee === null ? { ok: true, ...corps } as ReponseContas<T> : { ok: false, code: coupee }
  // Refus du périmètre : `code` ; autres refus : leur code dans `error`.
  const code = [corps?.code, corps?.error].find((v): v is string => typeof v === 'string') ?? `http_${reponse.status}`
  return { ok: false, code }
}

const json = (methode: string, corps: unknown): RequestInit => ({
  method: methode, body: JSON.stringify(corps), headers: { 'Content-Type': 'application/json' },
})

export interface MoisContas {
  disponible: boolean
  gestion: boolean
  contas: ContaEcran[]
  membres?: Array<{ id: string; nom: string }>
  /** Obras ouvertes de la société (gestion seulement : le comptable n'a pas le module Obras). */
  chantiers?: Array<{ id: string; nom: string }>
  plafondAtteint?: boolean
  /** NIF (NIPC) de la société à donner en caisse ; null s'il n'est pas connu. */
  nifSociete?: string | null
}

export const chargerMois = (mois: string) => requete<MoisContas>(`${BASE}?mois=${encodeURIComponent(mois)}`)

export const chargerAnnee = (annee: number) => requete<{ disponible: boolean; totaux: number[] }>(`${BASE}?annee=${annee}`)

/** Champs envoyés à la création et à la modification. */
export interface SaisieConta {
  date: string
  categorie: string
  valeur: string
  fournisseur: string
  description: string
  chantierId: string
  payePar: PayeurConta
  membreId: string
  /** Case « Fatura com o NIF da empresa ». */
  nifEmpresa: 'true' | 'false'
}

/**
 * Crée la conta avec ses premiers justificatifs (un fichier plein au plus par requête : TAILLE_MAX_ENVOI_CONTA), puis
 * envoie les suivants un par un. `nonEnvoyes` : justificatifs refusés après la création ; la conta existe, ils se
 * rajoutent en la modifiant.
 */
export async function creerConta(saisie: SaisieConta, fichiers: readonly File[]): Promise<ReponseContas<{ conta: ContaEcran; nonEnvoyes: File[] }>> {
  const premiers = premierEnvoiConta(fichiers.map(f => f.size))
  const formulaire = new FormData()
  for (const [cle, valeur] of Object.entries(saisie)) formulaire.set(cle, valeur)
  for (const fichier of fichiers.slice(0, premiers)) formulaire.append('fichier', fichier, fichier.name)
  const reponse = await requete<{ conta: ContaEcran }>(BASE, { method: 'POST', body: formulaire }, 'creee_sans_reponse')
  return reponse.ok ? { ok: true, ...await joindre(reponse.conta, fichiers.slice(premiers)) } : reponse
}

/** Joint des justificatifs à une conta enregistrée, un par un ; ceux que le serveur refuse sont rendus. */
export async function joindre(enregistree: ContaEcran, fichiers: readonly File[]): Promise<{ conta: ContaEcran; nonEnvoyes: File[] }> {
  let conta = enregistree
  const nonEnvoyes: File[] = []
  for (const fichier of fichiers) {
    const ajout = await ajouterFichier(conta.id, fichier)
    if (ajout.ok) conta = { ...conta, fichiers: [...conta.fichiers, ajout.fichier] }
    else nonEnvoyes.push(fichier)
  }
  return { conta, nonEnvoyes }
}

export const modifierConta = (id: string, saisie: SaisieConta) =>
  requete<{ conta: ContaEcran }>(BASE, json('PATCH', { id, action: 'modifier', conta: saisie }))

/** Remboursée aujourd'hui, à la date du téléphone (le serveur compte en UTC : la veille juste après minuit). */
export const marquerRembourse = (id: string, rembourse: boolean) =>
  requete<{ conta: ContaEcran }>(BASE, json('PATCH', rembourse ? { id, action: 'rembourser', date: dateDuJour() } : { id, action: 'annuler_remboursement' }))

export const supprimerConta = (id: string) => requete<object>(`${BASE}?id=${encodeURIComponent(id)}`, { method: 'DELETE' }, null)

export function ajouterFichier(contaId: string, fichier: File) {
  const formulaire = new FormData()
  formulaire.set('fichier', fichier, fichier.name)
  return requete<{ fichier: FichierContaEcran }>(`${BASE}/${encodeURIComponent(contaId)}/fichiers`, { method: 'POST', body: formulaire })
}

export const retirerFichier = (contaId: string, fichierId: string) =>
  requete<object>(`${BASE}/${encodeURIComponent(contaId)}/fichiers?f=${encodeURIComponent(fichierId)}`, { method: 'DELETE' }, null)

/** Adresse signée d'un justificatif, acceptée seulement si elle vient du stockage Supabase. */
export async function adresseFichier(contaId: string, fichierId: string, telecharger = false): Promise<ReponseContas<{ url: string; nom: string }>> {
  const reponse = await requete<{ url?: unknown; nom?: unknown }>(
    `${BASE}/${encodeURIComponent(contaId)}/fichiers?f=${encodeURIComponent(fichierId)}${telecharger ? '&telecharger=1' : ''}`)
  if (!reponse.ok) return reponse
  const url = toSafeUrl(reponse.url, { allowedOrigins: originesSupabase() })
  if (!url) return { ok: false, code: 'serveur' }
  return { ok: true, url: url.toString(), nom: typeof reponse.nom === 'string' ? reponse.nom : 'comprovativo' }
}

interface PluginNavigateur { open: (options: { url: string }) => Promise<void> }

/** Ouvre un justificatif dans un nouvel onglet (ou, dans l'appli, dans le navigateur du téléphone). */
export async function ouvrirFichier(contaId: string, fichierId: string): Promise<ReponseContas<object>> {
  if (estAppMobile()) {
    const adresse = await adresseFichier(contaId, fichierId)
    if (!adresse.ok) return adresse
    try {
      const { Browser } = (await import('@capacitor/browser')) as unknown as { Browser: PluginNavigateur }
      await Browser.open({ url: adresse.url })
      return { ok: true }
    } catch (err) {
      console.warn('[btp/contas] navigateur du téléphone indisponible :', err instanceof Error ? err.message : err)
      return { ok: false, code: 'telechargement_impossible' }
    }
  }
  let onglet: Window | null = null
  try {
    onglet = window.open('', '_blank')
  } catch (err) {
    console.warn('[btp/contas] onglet refusé :', err instanceof Error ? err.message : err)
  }
  const adresse = await adresseFichier(contaId, fichierId, !onglet)
  if (!adresse.ok) {
    onglet?.close()
    return adresse
  }
  if (!onglet || onglet.closed) {
    telechargerParLien(adresse.url, adresse.nom)
    return { ok: true }
  }
  onglet.opener = null
  onglet.location.replace(adresse.url)
  return { ok: true }
}

// ── Photos prises au téléphone ──────────────────────────────────────────────────

/** Plus grand côté d'une photo de justificatif : un talão reste lisible, le fichier passe de 3-8 Mo à 300-600 Ko. */
export const COTE_MAX_PHOTO_CONTA = 2000
const ENCODAGE_PHOTO = { type: 'image/jpeg', qualite: 0.82 } as const

/**
 * Photo réduite avant l'envoi (JPEG, 2000 px au plus), à partir de l'image écrite (`blob`) : jamais en relisant la data:
 * URL par fetch(), que la CSP refuse. Un PDF, une image que le navigateur ne sait pas décoder, ou une réduction plus
 * lourde qu'un original d'un type accepté : le fichier part tel quel (le serveur contrôle son type réel). Une photo d'un
 * type refusé par le serveur (HEIC d'un iPhone) part toujours dans sa version JPEG. Ne lève jamais.
 */
export async function preparerFichier(fichier: File): Promise<File> {
  if (!fichier.type.startsWith('image/')) return fichier
  try {
    const { blob } = await redimensionnerImage(fichier, COTE_MAX_PHOTO_CONTA, undefined, ENCODAGE_PHOTO)
    const typeAccepte = fichier.type in TYPES_FICHIER_CONTA
    if (!blob || (typeAccepte && blob.size >= fichier.size)) return fichier
    const base = fichier.name.replace(/\.[^.]+$/, '') || 'comprovativo'
    return new File([blob], `${base}.${TYPES_FICHIER_CONTA[blob.type] ?? 'jpg'}`, { type: blob.type })
  } catch (err) {
    console.warn('[btp/contas] photo non réduite :', err instanceof Error ? err.message : err)
    return fichier
  }
}

// ── Archive du mois (pour le comptable) ─────────────────────────────────────────

/** Export CSV et « Descarregar o mês » : pas dans l'appli, dont la WebView ne remet pas un fichier produit sur place. */
export const telechargementsDisponibles = (): boolean => !estAppMobile()

function enregistrer(contenu: Blob, nom: string): void {
  const url = URL.createObjectURL(contenu)
  telechargerParLien(url, nom)
  setTimeout(() => URL.revokeObjectURL(url), DELAI_REVOCATION_TELECHARGEMENT_MS)
}

export function telechargerCsv(contas: readonly ContaEcran[], mois: string, isPt: boolean, pays?: Country): void {
  enregistrer(new Blob([csvDesContas(contas, isPt, pays)], { type: 'text/csv;charset=utf-8' }), `${isPt ? 'contas' : 'notes-de-frais'}-${mois}.csv`)
}

/** Octets d'un justificatif à son adresse signée ; null s'il n'a pas pu être lu (compté en échec par l'archive). */
async function lireOctets(adresse: string): Promise<ArrayBuffer | null> {
  try {
    const reponse = await fetch(adresse, { cache: 'no-store' })
    if (reponse.ok) return await reponse.arrayBuffer()
    console.warn('[btp/contas] justificatif non lu :', reponse.status)
  } catch (err) {
    console.warn('[btp/contas] justificatif non lu :', err instanceof Error ? err.message : err)
  }
  return null
}

/**
 * Archive ZIP du mois : le tableau CSV et chaque justificatif, rangé par catégorie et nommé par sa date, sa catégorie et
 * sa valeur. Les fichiers sont lus l'un après l'autre (mémoire et réseau des petits appareils) ; un fichier illisible
 * n'arrête pas les autres.
 */
export async function telechargerArchiveMois(
  mois: string, isPt: boolean, pays: Country | undefined, onProgression?: (faits: number, total: number) => void,
): Promise<ReponseContas<{ telecharges: number; echecs: number }>> {
  const reponse = await requete<MoisContas & { liens?: Record<string, string> }>(`${BASE}?mois=${encodeURIComponent(mois)}&liens=1`)
  if (!reponse.ok) return reponse
  if (!reponse.disponible) return { ok: false, code: 'migration_requise' }
  const langue = isPt ? 'pt' : 'fr'
  const entrees: Zippable = { [`${isPt ? 'contas' : 'notes-de-frais'}-${mois}.csv`]: new TextEncoder().encode(csvDesContas(reponse.contas, isPt, pays)) }
  const aLire = reponse.contas.flatMap(c => c.fichiers.map((f, rang) => ({ conta: c, fichier: f, rang: rang + 1 })))
  const origines = originesSupabase()
  let telecharges = 0
  let echecs = 0
  for (const [i, { conta, fichier, rang }] of aLire.entries()) {
    const url = toSafeUrl(reponse.liens?.[fichier.id], { allowedOrigins: origines })
    const contenu = url ? await lireOctets(url.toString()) : null
    if (contenu) {
      const dossier = LIBELLES_CATEGORIE_CONTA[conta.categorie][langue]
      const rangee = (entrees[dossier] ?? {}) as Zippable
      const extension = TYPES_FICHIER_CONTA[fichier.type] ?? 'bin'
      // Deux contas du même jour, de même catégorie et de même valeur : le rang les distingue, l'identifiant en dernier recours.
      let nom = nomDansArchiveConta(conta, rang, extension, isPt)
      if (rangee[nom]) nom = nom.replace(`.${extension}`, `_${fichier.id.slice(0, 8)}.${extension}`)
      rangee[nom] = [new Uint8Array(contenu), { level: 0 }]
      entrees[dossier] = rangee
      telecharges += 1
    } else {
      echecs += 1
    }
    onProgression?.(i + 1, aLire.length)
  }
  const { zipSync } = await import('fflate')
  enregistrer(new Blob([zipSync(entrees) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${isPt ? 'contas' : 'notes-de-frais'}-${mois}.zip`)
  return { ok: true, telecharges, echecs }
}
