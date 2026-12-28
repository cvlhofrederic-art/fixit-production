import { vi } from 'vitest'
import { totauxParMois, type ContaEcran } from '@/lib/btp/contas'

export interface AppelConta {
  methode: string
  url: string
  corps: FormData | Record<string, unknown> | null
}
type Reponse = Response | Promise<Response> | undefined

export const enJson = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })

let rang = 0
/** Une dépense complète ; données inventées. */
export function uneConta(champs: Partial<ContaEcran> = {}): ContaEcran {
  rang += 1
  const numero = String(rang).padStart(4, '0')
  return {
    id: `conta-${numero}`, date: '2026-12-03', categorie: 'peage', valeur: 10, fournisseur: 'Fournisseur essai', description: null, chantierId: null, chantierTitre: null,
    payePar: 'societe', rembourseLe: null, nifEmpresa: true, nomEmploye: 'Employé essai', membreId: null, propre: true, modifiable: true, retirable: true,
    fichiers: [{ id: `fichier-${numero}`, nom: `ticket-${numero}.jpg`, type: 'image/jpeg', taille: 2000 }], creeLe: `2026-12-03T10:00:00.${numero}Z`, ...champs,
  }
}

const lireCorps = (corps: RequestInit['body']): AppelConta['corps'] => {
  if (corps instanceof FormData) return corps
  return typeof corps === 'string' ? JSON.parse(corps) as Record<string, unknown> : null
}

/** Réponses de /api/btp/contas, tenues en mémoire : une écriture se retrouve à la lecture suivante. */
export function installerServeurContas(contas: ContaEcran[], reglages: Record<string, unknown> = {}) {
  const serveur = {
    contas,
    /** Ajouté à la réponse d'un mois : gestion, membres, chantiers, nifSociete, plafondAtteint… */
    reglages,
    appels: [] as AppelConta[],
    /** Répond à la place du serveur ; `undefined` le laisse répondre. */
    detourner: undefined as ((appel: AppelConta) => Reponse) | undefined,
    ecritures: () => serveur.appels.filter(({ methode }) => methode !== 'GET'),
  }
  const joindre = (fichier: File) => ({ id: `joint-${serveur.appels.length}-${fichier.name}`, nom: fichier.name, type: fichier.type, taille: fichier.size })
  const saisie = (champ: (cle: string) => unknown): Partial<ContaEcran> => ({
    date: String(champ('date')), categorie: champ('categorie') as ContaEcran['categorie'], valeur: Number(champ('valeur')), fournisseur: String(champ('fournisseur') ?? '') || null,
    description: String(champ('description') ?? '') || null, chantierId: String(champ('chantierId') ?? '') || null, payePar: champ('payePar') as ContaEcran['payePar'],
    membreId: String(champ('membreId') ?? '') || null, nifEmpresa: champ('nifEmpresa') !== 'false',
  })
  const changer = (id: string, champs: Partial<ContaEcran>): Response => {
    const conta = serveur.contas.find((c) => c.id === id)
    if (!conta) return enJson({ error: 'introuvable' }, 404)
    const changee = { ...conta, ...champs }
    serveur.contas = serveur.contas.map((c) => (c.id === id ? changee : c))
    return enJson({ conta: changee })
  }
  const lire = (params: URLSearchParams): Response => {
    const annee = params.get('annee')
    if (annee) return enJson({ disponible: true, totaux: totauxParMois(serveur.contas, Number(annee)) })
    const mois = params.get('mois') ?? ''
    return enJson({ disponible: true, gestion: false, plafondAtteint: false, contas: serveur.contas.filter(({ date }) => date.startsWith(mois)), ...serveur.reglages })
  }
  const modifier = ({ id, action, date, conta }: Record<string, unknown>): Response => {
    if (action === 'rembourser') return changer(String(id), { rembourseLe: String(date), retirable: false })
    if (action === 'annuler_remboursement') return changer(String(id), { rembourseLe: null, retirable: true })
    return changer(String(id), saisie((cle) => (conta as Record<string, unknown>)[cle]))
  }
  const deposer = (id: string, formulaire: FormData): Response => {
    const joints = formulaire.getAll('fichier').map((fichier) => joindre(fichier as File))
    if (!id) {
      const creee = uneConta({ ...saisie((cle) => formulaire.get(cle)), fichiers: joints })
      serveur.contas = [creee, ...serveur.contas]
      return enJson({ conta: creee }, 201)
    }
    const conta = serveur.contas.find((c) => c.id === id)
    changer(id, { fichiers: [...(conta?.fichiers ?? []), ...joints] })
    return enJson({ fichier: joints[0] }, 201)
  }
  const retirer = (id: string, params: URLSearchParams): Response => {
    if (id) return changer(id, { fichiers: serveur.contas.find((c) => c.id === id)?.fichiers.filter((f) => f.id !== params.get('f')) ?? [] })
    serveur.contas = serveur.contas.filter((c) => c.id !== params.get('id'))
    return enJson({})
  }
  const repondre = (appel: AppelConta): Response => {
    const { pathname, searchParams } = new URL(appel.url, 'https://essai.test')
    const id = pathname.split('/')[4] ?? ''
    if (appel.methode === 'GET') return lire(searchParams)
    if (appel.methode === 'PATCH') return modifier(appel.corps as Record<string, unknown>)
    return appel.methode === 'POST' ? deposer(id, appel.corps as FormData) : retirer(id, searchParams)
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const appel: AppelConta = { methode: init?.method ?? 'GET', url, corps: lireCorps(init?.body) }
    serveur.appels.push(appel)
    return (await serveur.detourner?.(appel)) ?? repondre(appel)
  }))
  return serveur
}

/** Une réponse qui attend qu'on la laisse partir. */
export function enSuspens() {
  let partir: (reponse: Response) => void = () => {}
  const reponse = new Promise<Response>((resolve) => { partir = resolve })
  return { reponse, partir }
}
