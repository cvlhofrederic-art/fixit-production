/**
 * Écran Pointage du design final monté avec sa vraie logique : seul le réseau est simulé (serveur-chantiers pour les tables
 * de la société, et ici le contexte du compte). L'appelant simule `sonner` et `@/lib/supabase`. Données fictives.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import PointageFinal from '@/components/dashboard/final/pointage/PointageFinal'
import type { ContextePointage } from '@/lib/btp/pointage-regles'
import { LanguageProvider } from '@/lib/i18n/context'
import { contexteRelie } from './banc-pointage'
import { toutOuvrir } from './ecran-final'
import { etat, repondre } from './serveur-chantiers'

type Props = Parameters<typeof PointageFinal>[0]
type Ligne = Record<string, unknown>

/** Lignes telles que le serveur les rend. */
export const chantier = (id: string, titre: string, autres: Ligne = {}): Ligne => ({
  id, titre, statut: 'En cours', adresse: '1 rue des Essais', ville: 'Ville-Essai', latitude: 41.2, longitude: -8.5, geo_rayon_m: 150, membres_ids: [], date_debut: '2026-11-02', ...autres,
})
export const membre = (id: string, prenom: string, nom: string, autres: Ligne = {}): Ligne => ({
  id, prenom, nom, type_compte: 'ouvrier', role_perso: '', actif: true, cout_horaire: 20, salaire_net_mensuel: 2000, charges_salariales_pct: 11, charges_patronales_pct: 24, heures_hebdo: 40, ...autres,
})
/** Huit heures sur le chantier A, pointées par le téléphone. */
export const pointage = (id: string, date: string, qui: readonly [id: string | null, nom: string], autres: Ligne = {}): Ligne => ({
  id, date, membre_id: qui[0], employe: qui[1], chantier_id: 'c-a', chantier_nom: 'Chantier A', heure_arrivee: '08:00:00', heure_depart: '17:00:00',
  pause_minutes: 60, heures_travaillees: 8, mode: 'geo_auto', notes: null, ...autres,
})

export const serveur = {
  contexte: {} as ContextePointage | null,
  /** Code et statut du refus du contexte. */
  statut: 200,
  /** Corps reçus par /api/btp/pointage. */
  envois: [] as Ligne[],
}

async function serveurDuPointage(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!String(url).includes('/api/btp/pointage')) return repondre(url, init)
  if (init?.method !== 'POST') return Response.json(serveur.contexte ?? { error: 'erreur' }, { status: serveur.statut })
  serveur.envois.push(JSON.parse(String(init.body)) as Ligne)
  return Response.json({ ok: true })
}

/** Le gérant, sans fiche à lui : il suit les heures, il ne pointe pas. */
export const contexteDuGerant = (surcharge: Partial<ContextePointage> = {}): ContextePointage => contexteRelie({
  gerant: true, rattachement: 'aucun', moi: null, chantiers: [], comptes: {}, affectationIndividuelle: true, ...surcharge,
})

let essais = 0

/** À appeler avant chaque essai : mercredi 23 décembre 2026. Dix minutes de plus à chaque fois : les listes gardées en mémoire quelques minutes ne passent pas d'un essai à l'autre. */
export function demarrerLeServeur(): void {
  essais += 1
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 8, essais * 10) })
  localStorage.clear()
  Object.assign(etat, { base: {}, coupees: [], clients: [], ecritures: [], refus: null, attente: null })
  Object.assign(serveur, { contexte: contexteDuGerant(), statut: 200, envois: [] })
  vi.stubGlobal('fetch', vi.fn(serveurDuPointage))
}

export const attendre = (duree = 0) => act(async () => { await vi.advanceTimersByTimeAsync(duree) })

const SOCIETE_PORTUGAISE: Ligne = { language: 'pt', legal_form: 'lda' }
export async function ouvrir(langue: 'fr' | 'pt' = 'fr', plus: Partial<Props> = {}, societe: Ligne = SOCIETE_PORTUGAISE) {
  const props: Props = {
    artisan: { id: `fiche-${essais}-${langue}`, user_id: `compte-${essais}-${langue}`, company_name: 'Société Exemple', ...societe } as unknown as Props['artisan'],
    droits: toutOuvrir, documents: [], rubrique: 'Rubrique', aller: vi.fn(), ...plus,
  }
  const ecran = (autres: Partial<Props> = {}) => <LanguageProvider initialLocale={langue}><PointageFinal {...props} {...autres} /></LanguageProvider>
  const rendu = render(ecran())
  await attendre(100)
  return { ...rendu, revoir: async (autres: Partial<Props>) => { rendu.rerender(ecran(autres)); await attendre() } }
}

export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
export const cliquer = async (nom: string | RegExp | HTMLElement) => {
  fireEvent.click(nom instanceof HTMLElement ? nom : bouton(nom))
  await attendre()
}
export const champ = (nom: string | RegExp) => screen.getByLabelText<HTMLInputElement>(nom)
export const remplir = (nom: string | RegExp, valeur: string) => fireEvent.change(champ(nom), { target: { value: valeur } })
/** Écritures reçues par les tables de la société. */
export const ecritures = () => etat.ecritures
export { etat }
