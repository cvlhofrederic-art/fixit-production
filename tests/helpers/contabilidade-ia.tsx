/**
 * Comptabilité intelligente du design final montée avec sa vraie logique, pour ses essais : un serveur en mémoire, qui rend
 * les listes de la société fictive de compta-btp.ts et garde les écritures. L'horloge est arrêtée au mercredi 20 février 2030.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import type { FacturePainel } from '@/lib/btp/painel'
import { CHARGES, DEPENSES, LIGNES, MEMBRES, REGLAGES } from './compta-btp'

export type Langue = 'fr' | 'pt'
type Ecriture = { table: string; action: string; id?: string; data?: Record<string, unknown> }

export const MAINTENANT = new Date('2030-02-20T10:00:00Z')
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

/** Ce que rend le serveur : `extra` complète une réponse (`restreint`, `plafondsAtteints`), `refusees` la remplace par une panne. */
export const serveur = {
  tables: {} as Record<string, unknown>, extra: {} as Record<string, object>, refusees: new Set<string>(), ecritures: [] as Ecriture[],
  /** Réponse d'une écriture ; retenue ou refusée par un essai. */
  repondre: async (_ecriture: Ecriture): Promise<Response> => json({ success: true, row: { id: 'neuve' } }),
}
export const refus = () => json({ error: 'non' }, 500)

const fiches = LIGNES.map(({ chantier_id: id, titre, client, statut, budget, date_debut, date_fin }) => ({ id, titre, client, statut, budget, date_debut, date_fin, created_at: `2029-12-0${id.slice(-1)}T10:00:00Z` }))
/** Personnes de compta-btp.ts, avec un salaire pour la première seulement. */
export const EQUIPE = [{ ...MEMBRES[0], salaire_net_mensuel: 1500, heures_hebdo: 40 }, MEMBRES[1], { ...MEMBRES[1], id: 'm-3', prenom: 'Caro', nom: 'Trois', actif: true }]
/** Facture émise en janvier 2030 pour le premier chantier : 6 000 € hors taxes. */
export const FACTURE = {
  id: 'x-1', docType: 'facture', docNumber: 'FACT-2030-001', status: 'envoye', docDate: '2030-01-31', clientName: 'Client A', chantierId: 'c-1', chantier_id: 'c-1',
  lines: [{ id: 1, description: 'Travaux', qty: 1, priceHT: 6000, tvaRate: 20, totalHT: 6000 }],
} as unknown as FacturePainel

export function reinitialiser(): void {
  Object.assign(serveur, {
    tables: { rentabilite: LIGNES, chantiers: fiches, membres: EQUIPE, charges_fixes: CHARGES, depenses: DEPENSES, settings: REGLAGES }, extra: {}, refusees: new Set(), ecritures: [],
    repondre: async () => json({ success: true, row: { id: 'neuve' } }),
  })
  vi.useFakeTimers({ toFake: ['Date'], now: MAINTENANT })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') {
      const ecriture = JSON.parse(String(init.body)) as Ecriture
      serveur.ecritures.push(ecriture)
      return serveur.repondre(ecriture)
    }
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
    return serveur.refusees.has(table) ? json({ error: 'panne' }, 500) : json({ [table]: serveur.tables[table], ...serveur.extra[table] })
  })
}

const SOCIETES = {
  FR: { id: 'a-1', user_id: 'u-1', company_name: 'Société Une', language: 'fr', legal_form: 'SARL', siret: '000 000 000 00000' },
  PT: { id: 'a-2', user_id: 'u-2', company_name: 'Sociedade Duas', language: 'pt', legal_form: 'Sociedade por Quotas (Lda)', nif: '000 000 000' },
}
/** Modules fermés à un comptable, ou seulement lus. */
const FERMES_AU_COMPTABLE = new Set(['settings', 'chantiers', 'equipes'])
export const DROITS = {
  gerant: { ouvre: () => true, modifie: () => true },
  lecture: { ouvre: () => true, modifie: () => false },
  comptable: { ouvre: (ecran: string) => !FERMES_AU_COMPTABLE.has(ecran), modifie: (module: string) => !FERMES_AU_COMPTABLE.has(module) },
}

interface Ouverture { langue?: Langue; pays?: 'FR' | 'PT'; onglet?: string; compte?: keyof typeof DROITS; documents?: FacturePainel[]; fiche?: object; lecture?: 'faite' | 'en cours' | 'en échec' }

/** Le module est relu à chaque ouverture : les réglages et les listes y sont gardés d'un écran à l'autre. */
export async function ouvrirCompta({ langue = 'fr', pays = 'FR', onglet, compte = 'gerant', documents = [FACTURE], fiche, lecture = 'faite' }: Ouverture = {}) {
  vi.resetModules()
  const [{ default: Ecran }, { LanguageProvider }] = await Promise.all([import('@/components/dashboard/final/contabilidade-ia/ContabilidadeIaFinal'), import('@/lib/i18n/context')])
  type Props = Parameters<typeof Ecran>[0]
  const props = { artisan: { ...SOCIETES[pays], ...fiche }, documents, lectureDocuments: lecture, relireDocuments: vi.fn(), droits: DROITS[compte], rubrique: 'Finances', aller: vi.fn() } as unknown as Props
  const monter = async () => {
    const vue = render(<LanguageProvider initialLocale={langue}><div className="v5-ct"><Ecran {...props} /></div></LanguageProvider>)
    await waitFor(() => expect(vue.container.querySelector('.cia-fis')).not.toBeNull(), { timeout: 12_000 })
    if (onglet) fireEvent.click(screen.getByRole('tab', { name: onglet }))
    return vue
  }
  /** `rouvrir` : l'écran quitté puis repris, avec ce que l'application garde d'un écran à l'autre. */
  return { ...await monter(), props, rouvrir: monter }
}

/** Texte d'un élément, espaces insécables et fines ramenées à une espace. */
export const lu = (noeud: Element | null | undefined): string => (noeud?.textContent ?? '').replace(/\s+/g, ' ').trim()
export const tous = (vue: { container: HTMLElement }, selecteur: string): string[] => Array.from(vue.container.querySelectorAll(selecteur)).map(lu)
/** « Marge brute|10%|1 000 € · objectif 30 % » pour chaque indicateur. */
export const indicateurs = (vue: { container: HTMLElement }): string[] => Array.from(vue.container.querySelectorAll('.kpi'))
  .map((carte) => ['.kpi-l', '.kpi-v', '.cap'].map((partie) => lu(carte.querySelector(partie))).join('|'))
export const rangees = (): string[][] => within(screen.getByRole('table')).getAllByRole('row').slice(1).map((ligne) => within(ligne).getAllByRole('cell').map(lu))
/** Colonnes écrites par une saisie, dans l'ordre des envois. */
export const ecrits = (table: string): (Record<string, unknown> | undefined)[] => serveur.ecritures.filter((ecriture) => ecriture.table === table).map(({ data }) => data)
