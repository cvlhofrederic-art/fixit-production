/**
 * Écran Équipes du design final monté avec sa vraie logique : seul le réseau est simulé, par un petit serveur qui garde
 * les personnes, les équipes et les documents de l'essai. L'appelant simule `sonner` et `@/lib/supabase`.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import EquipesFinal from '@/components/dashboard/final/equipes/EquipesFinal'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { LanguageProvider } from '@/lib/i18n/context'
import { toutOuvrir } from './ecran-final'

type Props = Parameters<typeof EquipesFinal>[0]
type Ligne = Record<string, unknown>
interface Envoi { table: string; action: string; id?: string; data?: Ligne }

/** Personne : salaire net de 1 000 €, 40 h par semaine, taux portugais ronds. */
export const personne = (id: string, prenom: string, nom: string, autres: Ligne = {}): Ligne => ({
  id, prenom, nom, type_compte: 'ouvrier', type_contrat: 'cdi', role_perso: '', salaire_net_mensuel: 1000, cout_horaire: 10,
  charges_salariales_pct: 11, charges_patronales_pct: 24, heures_hebdo: 40, actif: true, email: `${id}@exemplo.example`, ...autres,
})
export const equipe = (id: string, nom: string, membreIds: string[] = [], autres: Ligne = {}): Ligne => ({ id, nom, metier: '', chantier_id: null, membreIds, ...autres })
export const documentDe = (membreId: string | null, titre: string, autres: Partial<DocumentSalarieEcran> = {}): DocumentSalarieEcran => ({
  id: `doc-${titre}`, membreId, categorie: 'contrat', titre, periode: null, nomFichier: 'ensaio.pdf', typeMime: 'application/pdf', taille: 2048,
  deposeParSalarie: false, consulteLe: null, creeLe: '2026-10-05T09:00:00Z', ...autres,
})

const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })

export const serveur = {
  membres: [] as unknown[],
  equipes: [] as unknown[],
  documents: {} as Record<string, unknown[]>,
  /** Listes coupées par le plafond de lecture. */
  plafonds: {} as Record<string, number>,
  /** Lectures refusées : « membres », « equipes », ou la cible d'un document. */
  enPanne: new Set<string>(),
  /** Réponse aux écritures ; sans elle, le serveur les applique. */
  refus: undefined as { status: number; error: string } | undefined,
  /** Écritures reçues sur les personnes et les équipes. */
  envois: [] as Envoi[],
  /** Demandes de documents : « GET ?membre=m-1 », « DELETE ?id=d-1 »… */
  demandes: [] as string[],
  /** Dépôts reçus. */
  depots: [] as Ligne[],
  /** Les écritures attendent cette promesse. */
  attente: undefined as Promise<void> | undefined,
  /** Les lectures des listes attendent cette promesse. */
  attenteLecture: undefined as Promise<void> | undefined,
}

function appliquer({ table, action, id, data }: Envoi): Response {
  const liste = table === 'membres_btp' ? 'membres' : 'equipes'
  const lignes = serveur[liste] as Ligne[]
  if (action === 'delete') serveur[liste] = lignes.filter((ligne) => ligne.id !== id)
  else if (action === 'insert') serveur[liste] = [...lignes, { ...data, id: `neuf-${lignes.length}` }]
  else serveur[liste] = lignes.map((ligne) => (ligne.id === id ? { ...ligne, ...data } : ligne))
  return reponse({ row: { ...data, id: id ?? 'neuf' } }, action === 'insert' ? 201 : 200)
}

const DOCUMENTS = '/api/btp/documents-salaries'

async function repondreAuxDocuments(url: URL, init?: RequestInit): Promise<Response> {
  const methode = init?.method ?? 'GET'
  serveur.demandes.push(`${methode} ${url.pathname.slice(DOCUMENTS.length).replace(/\/$/, '')}${url.search}`)
  const cible = url.searchParams.get('membre')
  if (methode === 'GET' && cible) {
    return serveur.enPanne.has(cible) ? reponse({ error: 'reseau' }, 503) : reponse({ ok: true, disponible: true, documents: serveur.documents[cible] ?? [] })
  }
  await serveur.attente
  if (serveur.refus) return reponse({ error: serveur.refus.error }, serveur.refus.status)
  if (methode !== 'POST') return reponse({ ok: true })
  const depot = Object.fromEntries(init?.body as FormData) as Record<string, string>
  serveur.depots.push(depot)
  return reponse({ ok: true, document: documentDe(depot.membreId, depot.titre ?? 'Sem título', { categorie: depot.categorie as DocumentSalarieEcran['categorie'], periode: depot.mois ? `${depot.mois}-01` : null }) })
}

async function repondre(adresse: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(adresse), 'http://essai.test')
  if (url.pathname.startsWith(DOCUMENTS)) return repondreAuxDocuments(url, init)
  if (init?.method === 'POST') {
    const envoi = JSON.parse(String(init.body)) as Envoi
    serveur.envois.push(envoi)
    await serveur.attente
    return serveur.refus ? reponse({ error: serveur.refus.error }, serveur.refus.status) : appliquer(envoi)
  }
  const table = url.searchParams.get('table') ?? ''
  await serveur.attenteLecture
  if (serveur.enPanne.has(table)) return reponse({}, 503)
  if (table === 'settings') return reponse({ settings: {} })
  return reponse({ [table]: serveur[table as 'membres' | 'equipes'], plafondsAtteints: serveur.plafonds })
}

let essais = 0

/**
 * À appeler avant chaque essai, le 23 décembre 2026. Chacun commence cinq minutes après le précédent : ce que l'écran
 * garde en mémoire quelques minutes ne passe pas d'un essai à l'autre.
 */
export function demarrerLeServeur(): void {
  essais += 1
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 8, essais * 5) })
  Object.assign(serveur, { membres: [], equipes: [], documents: {}, plafonds: {}, enPanne: new Set(), refus: undefined, envois: [], demandes: [], depots: [], attente: undefined, attenteLecture: undefined })
  vi.stubGlobal('fetch', vi.fn(repondre))
}

export const attendre = (duree = 0) => act(async () => { await vi.advanceTimersByTimeAsync(duree) })

/** Un compte par ouverture : les listes lues sont gardées en mémoire par compte. */
let comptes = 0

const SOCIETE_PORTUGAISE: Ligne = { language: 'pt', legal_form: 'lda' }
export async function ouvrir(langue: 'fr' | 'pt' = 'pt', plus: Partial<Props> = {}, societe: Ligne = SOCIETE_PORTUGAISE) {
  comptes += 1
  const props: Props = {
    artisan: { id: `fiche-${comptes}`, user_id: `compte-${comptes}`, company_name: 'Sociedade Exemplo', ...societe } as unknown as Props['artisan'],
    droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ...plus,
  }
  const ecran = (autres: Partial<Props> = {}) => <LanguageProvider initialLocale={langue}><EquipesFinal {...props} {...autres} /></LanguageProvider>
  const rendu = render(ecran())
  await attendre()
  return { ...rendu, revoir: (autres: Partial<Props>) => rendu.rerender(ecran(autres)) }
}

export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
export const cliquer = async (nom: string | RegExp | HTMLElement) => {
  fireEvent.click(nom instanceof HTMLElement ? nom : bouton(nom))
  await attendre()
}
export const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
export const remplir = (nom: string | RegExp, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
export const fenetre = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
export const ongletEquipes = () => cliquer(screen.getByRole('tab', { name: /^(Équipes|Equipas)$/ }))
