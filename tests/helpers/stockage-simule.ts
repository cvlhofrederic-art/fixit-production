// tests/helpers/stockage-simule.ts — Supabase Storage simulé, pour l'effacement des fichiers d'un compte
// (lib/suppression-compte-fichiers.ts, appelé par DELETE /api/user/delete-account).
//
// Au plus près du serveur de stockage (supabase/storage) et de @supabase/storage-js 2.95.3, pour ce que le module utilise :
// - list(prefixe, { limit = 100, offset = 0, sortBy, search }) : un seul niveau, le serveur ajoute « / » au préfixe ;
//   un dossier revient avec id, updated_at, created_at et metadata nuls ; dossiers et fichiers mêlés, triés par nom
//   (défaut), updated_at ou created_at ; page coupée à `limit` SANS erreur ; seau jamais créé : liste vide (versions
//   récentes) ou « Bucket not found » (seauxIntrouvables : versions anciennes) ;
// - remove(chemins) : noms exacts (un dossier n'efface rien), absents ignorés en silence, plus de 1 000 noms refusés
//   (400) ; rend les objets effacés ;
// - download(chemin) : un objet { text } ; absent : comme storage-js 2.95.3, une StorageUnknownError de message « {} »,
//   sans status ni statusCode, la réponse du stockage dans originalError (400, corps d'un objet introuvable :
//   erreurTelechargementAbsentQr ; forme relevée avec la vraie bibliothèque le 28/11/2026). Seul list() rend
//   « Object not found » en clair.
// Chaque appel est noté, avec le nombre d'écritures de la base simulée faites à ce moment-là : preuve de l'ordre des
// phases de la route (tout listage avant la première écriture, tout effacement après la suppression du compte).
// Échecs programmables par opération, seau et préfixe ; un appel peut aussi lever (panne réseau).
// Aucune donnée réelle.
// Monté sur le client simulé des routes (tests/helpers/aj-signalement-invitation.ts, clientInvitationQr.storage) ;
// appeler reinitialiserStockageQr() dans le beforeEach.

import { baseQr } from './aj-signalement-base'

export interface ObjetStockageSimule {
  id: string
  created_at: string
  updated_at: string
  contenu: string
}

export type OperationStockage = 'list' | 'remove' | 'download'

export interface AppelStockageSimule {
  op: OperationStockage
  seau: string
  /** Préfixe listé, ou objet téléchargé. */
  chemin?: string
  /** Noms passés à remove. */
  chemins?: string[]
  options?: Record<string, unknown>
  /** Écritures de la base simulée (insert, update, delete) déjà faites au moment de l'appel. */
  ecrituresBase: number
}

export interface ErreurStockageSimulee {
  message: string
  status?: number
  statusCode?: string
  name?: string
  /** Réponse du stockage, que storage-js garde dans une StorageUnknownError. */
  originalError?: unknown
}

/**
 * Erreur de download() d'un objet absent avec storage-js 2.95.3 : StorageUnknownError, message « {} », la réponse du
 * stockage dans originalError (400 par défaut, corps d'un objet introuvable). Une réponse neuve à chaque appel : son
 * corps ne se lit qu'une fois. Autre statut ou autre corps : une autre erreur du stockage rendue sous la même forme.
 */
export const erreurTelechargementAbsentQr = (
  statut = 400,
  corps: Record<string, unknown> = { statusCode: '404', error: 'not_found', message: 'Object not found' },
): ErreurStockageSimulee => ({
  name: 'StorageUnknownError',
  message: '{}',
  originalError: new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } }),
})

export interface EchecStockageSimule {
  op: OperationStockage
  /** Absent : tout seau. */
  seau?: string
  /** Préfixe du chemin listé ou téléchargé, ou d'un des noms à effacer (absent : tout chemin). */
  prefixe?: string
  /** Chemin exact listé ou téléchargé, ou l'un des noms à effacer (absent : tout chemin). */
  chemin?: string
  /** Nombre d'appels mis en échec (absent : tous). */
  fois?: number
  /** Erreur rendue (absente : 500 « Erreur simulée du stockage »). */
  erreur?: ErreurStockageSimulee
  /** L'appel lève (panne réseau) au lieu de rendre une erreur. */
  lever?: boolean
}

export const stockageQr = {
  seaux: {} as Record<string, Map<string, ObjetStockageSimule>>,
  appels: [] as AppelStockageSimule[],
  echecs: [] as EchecStockageSimule[],
  /** Seaux absents qui répondent « Bucket not found » (ancienne version du stockage) au lieu d'une liste vide. */
  seauxIntrouvables: [] as string[],
}

let compteurObjets = 0

export function reinitialiserStockageQr(): void {
  stockageQr.seaux = {}
  stockageQr.appels = []
  stockageQr.echecs = []
  stockageQr.seauxIntrouvables = []
}

/** Pose un objet ; updated_at par défaut : maintenant. */
export function poserObjetQr(
  seau: string,
  chemin: string,
  options: { updated_at?: string; created_at?: string; contenu?: string } = {},
): void {
  compteurObjets += 1
  const maintenant = new Date().toISOString()
  stockageQr.seaux[seau] ??= new Map()
  stockageQr.seaux[seau].set(chemin, {
    id: `5e000000-0000-4000-8000-${String(compteurObjets).padStart(12, '0')}`,
    created_at: options.created_at ?? options.updated_at ?? maintenant,
    updated_at: options.updated_at ?? maintenant,
    contenu: options.contenu ?? '',
  })
}

/** Noms des objets d'un seau, triés. */
export const objetsQr = (seau: string): string[] => [...(stockageQr.seaux[seau]?.keys() ?? [])].sort((a, b) => a.localeCompare(b))

/** Appels au stockage, d'une opération ou de toutes, dans l'ordre. */
export const appelsStockageQr = (op?: OperationStockage): AppelStockageSimule[] =>
  stockageQr.appels.filter((a) => op === undefined || a.op === op)

function echecPour(op: OperationStockage, seau: string, chemins: readonly string[]): EchecStockageSimule | null {
  const echec = stockageQr.echecs.find((e) => e.op === op
    && (e.seau === undefined || e.seau === seau)
    && (e.prefixe === undefined || chemins.some((c) => c.startsWith(e.prefixe as string)))
    && (e.chemin === undefined || chemins.includes(e.chemin))
    && (e.fois === undefined || e.fois > 0))
  if (!echec) return null
  if (echec.fois !== undefined) echec.fois -= 1
  return echec
}

const erreurDe = (echec: EchecStockageSimule): ErreurStockageSimulee =>
  echec.erreur ?? { message: 'Erreur simulée du stockage', status: 500, statusCode: '500' }

type Entree = Record<string, unknown>

function lister(seau: string, prefixe: string, options: Record<string, unknown>): Entree[] {
  const objets = stockageQr.seaux[seau]
  if (!objets) return []
  const limite = typeof options.limit === 'number' ? options.limit : 100
  const debut = typeof options.offset === 'number' ? options.offset : 0
  const tri = (options.sortBy ?? {}) as { column?: string; order?: string }
  const base = prefixe === '' || prefixe.endsWith('/') ? prefixe : `${prefixe}/`
  const dossiers = new Set<string>()
  const fichiers: Entree[] = []
  for (const [chemin, objet] of objets) {
    if (!chemin.startsWith(base)) continue
    const reste = chemin.slice(base.length)
    const barre = reste.indexOf('/')
    if (barre >= 0) {
      dossiers.add(reste.slice(0, barre))
      continue
    }
    fichiers.push({
      name: reste, id: objet.id, updated_at: objet.updated_at, created_at: objet.created_at, last_accessed_at: objet.updated_at,
      metadata: { size: objet.contenu.length, mimetype: 'application/octet-stream' },
    })
  }
  let entrees: Entree[] = [
    ...[...dossiers].map((name) => ({ name, id: null, updated_at: null, created_at: null, last_accessed_at: null, metadata: null })),
    ...fichiers,
  ]
  if (typeof options.search === 'string' && options.search !== '') {
    const recherche = options.search
    entrees = entrees.filter((e) => String(e.name).startsWith(recherche))
  }
  const colonne = tri.column ?? 'name'
  const sens = tri.order === 'desc' ? -1 : 1
  entrees.sort((a, b) => {
    const x = String(a[colonne] ?? '')
    const y = String(b[colonne] ?? '')
    if (x === y) return 0
    return x < y ? -sens : sens
  })
  return entrees.slice(debut, debut + limite)
}

/** Client de stockage simulé : `storage` du client Supabase simulé des routes. */
export const clientStockageQr = {
  from(seau: string) {
    const noter = (appel: Omit<AppelStockageSimule, 'seau' | 'ecrituresBase'>) => {
      stockageQr.appels.push({ ...appel, seau, ecrituresBase: baseQr.etat.ecritures.length })
    }
    return {
      async list(prefixe = '', options: Record<string, unknown> = {}) {
        noter({ op: 'list', chemin: prefixe, options: { ...options } })
        const echec = echecPour('list', seau, [prefixe])
        if (echec?.lever) throw new TypeError('fetch failed')
        if (echec) return { data: null, error: erreurDe(echec) }
        if (stockageQr.seauxIntrouvables.includes(seau)) {
          return { data: null, error: { message: 'Bucket not found', status: 400, statusCode: '404' } }
        }
        return { data: lister(seau, prefixe, options), error: null }
      },
      async remove(chemins: string[]) {
        noter({ op: 'remove', chemins: [...chemins] })
        const echec = echecPour('remove', seau, chemins)
        if (echec?.lever) throw new TypeError('fetch failed')
        if (echec) return { data: null, error: erreurDe(echec) }
        if (chemins.length > 1000) {
          return { data: null, error: { message: 'Bulk object requests are limited to 1000 objects per request.', status: 400, statusCode: '400' } }
        }
        const objets = stockageQr.seaux[seau]
        const effaces: Entree[] = []
        for (const chemin of chemins) if (objets?.delete(chemin)) effaces.push({ name: chemin, bucket_id: seau })
        return { data: effaces, error: null }
      },
      async download(chemin: string) {
        noter({ op: 'download', chemin })
        const echec = echecPour('download', seau, [chemin])
        if (echec?.lever) throw new TypeError('fetch failed')
        if (echec) return { data: null, error: erreurDe(echec) }
        const objet = stockageQr.seaux[seau]?.get(chemin)
        if (!objet) return { data: null, error: erreurTelechargementAbsentQr() }
        const contenu = objet.contenu
        return { data: { text: async () => contenu }, error: null }
      },
    }
  },
}
