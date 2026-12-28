/**
 * Écran Chantiers du design final monté avec sa vraie logique, pour ses essais : ses chantiers fictifs et son
 * ouverture. Chaque fichier d'essai simule lui-même `@/lib/supabase` (`baseSimulee`, serveur-chantiers.ts) et `sonner`.
 */
import { StrictMode } from 'react'
import { expect, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import ChantiersFinal from '@/components/dashboard/final/chantiers/ChantiersFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { facture } from './documents-btp'
import { toutOuvrir } from './ecran-final'
import { etat, repondre } from './serveur-chantiers'

export type Fiche = Record<string, unknown>

export type Props = Parameters<typeof ChantiersFinal>[0]
export type Langue = 'fr' | 'pt'

export const VILLA: Fiche = {
  id: 'c-villa', titre: 'Terraço · Casa Lilás, Porto', client: 'Cliente Alfa', adresse: 'Rua do Ensaio 1', ville: 'Porto', code_postal: '4000-001', created_at: '2026-01-05T09:00:00Z',
  date_debut: '2026-11-30', date_fin: '2026-12-04', budget: 10_000, statut: 'En cours', description: '', equipe: null, latitude: 41.15, longitude: -8.61, geo_rayon_m: 100,
  membres_ids: ['m-paul', 'm-jean'], alerte_meteo: true, equipe_par_jour: {}, jours_travail: {},
}
/** Fini le vendredi 27 novembre : deux jours de travail perdus au Portugal, où le 1er décembre est férié, trois en France. */
export const GARAGE: Fiche = {
  ...VILLA, id: 'c-garage', titre: 'Garagem', client: 'Cliente Beta', adresse: '', ville: '', code_postal: '', created_at: '2026-01-04T09:00:00Z', date_debut: '2026-11-23', date_fin: '2026-11-27',
  budget: 1_000, membres_ids: ['m-jean'], latitude: null, longitude: null, alerte_meteo: true,
}
export const CAVE: Fiche = { ...VILLA, id: 'c-cave', titre: 'Cave', client: '', created_at: '2026-01-03T09:00:00Z', statut: 'En attente', budget: null, date_debut: null, date_fin: null, membres_ids: [], alerte_meteo: false }
export const TOIT: Fiche = { ...VILLA, id: 'c-toit', titre: 'Telhado', client: 'Cliente Alfa', created_at: '2026-01-02T09:00:00Z', statut: 'Terminé', date_debut: '2026-10-05', date_fin: '2026-10-16', membres_ids: ['m-paul'], alerte_meteo: false }
export const MURO: Fiche = { ...VILLA, id: 'c-muro', titre: 'Muro', client: 'Cliente Gama', created_at: '2026-01-01T09:00:00Z', statut: 'Annulé', date_debut: '2026-10-05', date_fin: '2026-10-16', membres_ids: [], alerte_meteo: false }
export const MEMBRES = [
  { id: 'm-paul', prenom: 'Paulo', nom: 'Duarte', type_compte: 'ouvrier', cout_horaire: 20, charges_patronales_pct: 50, actif: true },
  { id: 'm-jean', prenom: 'João', nom: 'Peixoto', type_compte: 'chef_chantier', cout_horaire: 30, charges_patronales_pct: 50, actif: true },
]
export const DOCUMENTS = [facture('FT-7', 2_000, { id: 'f-1', chantierId: 'c-villa', clientName: 'Cliente Alfa', docTitle: 'Terraço', status: 'paid', docDate: '2026-12-01', clientPhone: '910 000 001' })]
export const LIES: Record<string, unknown[]> = {
  devis: [{ id: 'd-1', numero: 'ORC-3', client_name: 'Cliente Alfa', total_ht_cents: 1_000_000, status: 'accepted', chantier_id: 'c-villa' }],
  factures: [{ id: 'f-1', numero: 'FT-7', client_name: 'Cliente Alfa', total_ht_cents: 200_000, status: 'paid', chantier_id: 'c-villa' }],
}

// Le hook garde ses lectures en mémoire, compte par compte : un compte neuf à chaque essai.
let compte = 0
export const autreCompte = () => { compte += 1 }
/** La société du compte en cours. */
export const compteCourant = () => ({ id: `fiche-${compte}`, user_id: `soc-${compte}` })

/** À appeler avant chaque essai : nous sommes le mercredi 2 décembre 2026, tout répond et rien n'est encore écrit. */
export function preparer(): void {
  autreCompte()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 2, 10, 0, 0) })
  localStorage.clear()
  Object.assign(etat, {
    base: { chantiers: [VILLA, GARAGE, CAVE, TOIT, MURO], membres: MEMBRES, depenses: [], pointages: [], equipes: [] }, coupees: [], clients: [], documentsObra: [], ecritures: [], refus: null, attente: null,
    supabase: (requete: string) => (requete.includes('chantier_id","is",null') ? LIES[requete.split('.')[0]] : []),
  })
  for (const f of Object.values(toast)) vi.mocked(f).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(repondre)
  vi.stubGlobal('CSS', { escape: (texte: string) => texte })
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => undefined)
}
/** À appeler après chaque essai. */
export function ranger(): void {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

const proprietes = (langue: Langue, plus: Partial<Props>): Props => ({
  artisan: { ...compteCourant(), language: langue } as unknown as Props['artisan'],
  documents: DOCUMENTS as unknown as Props['documents'], lectureDocuments: 'faite', relireDocuments: vi.fn(), droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(),
  creationDemandee: false, creationServie: vi.fn(), chantierDemande: null, chantierServi: vi.fn(), ...plus,
})
export async function ouvrir(langue: Langue = 'pt', plus: Partial<Props> = {}) {
  const props = proprietes(langue, plus)
  const ecran = (autres: Partial<Props> = {}) => <StrictMode><LanguageProvider initialLocale={langue}><div className="v5-ct"><ChantiersFinal {...props} {...autres} /></div></LanguageProvider></StrictMode>
  const rendu = render(ecran())
  // Premier chargement du moteur de paie : plusieurs secondes sur un poste chargé.
  await waitFor(() => expect(rendu.container.querySelector('.card.list, .am-vazio')).not.toBeNull(), { timeout: 15_000 })
  await act(async () => undefined)
  return { ...rendu, props, changer: (autres: Partial<Props>) => act(async () => { rendu.rerender(ecran(autres)) }) }
}
export const cliquer = async (element: HTMLElement) => { await act(async () => { fireEvent.click(element) }) }
export const deplier = (reference: string) => cliquer(bouton(new RegExp(`(Detalhes de|Détails de) ${reference}`)))
export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
