/** Mise en place des essais de l'écran Notes de frais du design final : un mois rempli, le rendu, la fenêtre de saisie. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ContasFinal from '@/components/dashboard/final/contas/ContasFinal'
import type { EntreeEcran } from '@/components/dashboard/final/commun/EcranFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import type { ContaEcran } from '@/lib/btp/contas'
import { toutOuvrir } from './ecran-final'
import { installerServeurContas, uneConta } from './serveur-contas'

export type Langue = 'fr' | 'pt'
export const GESTION = {
  gestion: true, nifSociete: '500100200', membres: [{ id: 'm1', nom: 'Alba Um' }, { id: 'm2', nom: 'Bento Dois' }], chantiers: [{ id: 'c1', nom: 'Chantier essai' }],
}

/** Quatre dépenses de décembre 2026 : payée, à rembourser, remboursée, et une sans justificatif ni NIF. */
export const uneListe = (): ContaEcran[] => [
  uneConta({ fournisseur: 'Alfa', valeur: 12, date: '2026-12-02', membreId: 'm1', nomEmploye: 'Alba Um', chantierId: 'c1', chantierTitre: 'Chantier essai' }),
  uneConta({ fournisseur: 'Beta', valeur: 30.5, date: '2026-12-04', categorie: 'carburant', payePar: 'employe', membreId: 'm2', nomEmploye: 'Bento Dois', description: 'plein' }),
  uneConta({ fournisseur: 'Gama', valeur: 20, date: '2026-12-03', categorie: 'materiaux', payePar: 'employe', rembourseLe: '2026-12-04', retirable: false, membreId: 'm2', nomEmploye: 'Bento Dois' }),
  uneConta({ fournisseur: 'Delta', valeur: 8, date: '2026-12-04', categorie: 'repas', payePar: 'employe', membreId: 'm1', nomEmploye: 'Alba Um', fichiers: [], nifEmpresa: false }),
]

interface Reglages {
  langue?: Langue
  /** Langue de la fiche : elle dit le pays. */
  fiche?: Langue
  reglages?: Record<string, unknown>
  droits?: EntreeEcran['droits']
  /** Compte connecté, à la place du gérant. */
  identite?: Partial<EntreeEcran['artisan']>
}

export async function montrer(contas: ContaEcran[] = uneListe(), { langue = 'fr', fiche = langue, reglages = GESTION, droits = toutOuvrir as EntreeEcran['droits'], identite }: Reglages = {}) {
  const serveur = installerServeurContas(contas, reglages)
  const entree = { artisan: { id: 'fiche', user_id: 'compte', language: fiche, ...identite }, droits, rubrique: 'Rubrique', aller: () => {} } as unknown as EntreeEcran
  const rendu = render(<LanguageProvider initialLocale={langue}><ContasFinal {...entree} /></LanguageProvider>)
  await waitFor(() => { if (serveur.appels.length < 2) throw new Error('mois et année pas encore lus') })
  await act(async () => { await new Promise((r) => { setTimeout(r, 0) }) })
  return { ...rendu, serveur }
}

export const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
/** Fait le geste, et laisse arriver les réponses qu'il déclenche. */
const agir = (geste: () => void) => act(() => { geste(); return Promise.resolve() })
export const cliquer = (element: Element) => agir(() => { fireEvent.click(element, { detail: 1 }) })

/** Ouvre la fenêtre par ce bouton et la rend. */
export async function ouvrirFenetre(nom: string | RegExp): Promise<HTMLElement> {
  await cliquer(bouton(nom))
  return screen.getByRole('dialog')
}
export const ecrire = (fenetre: HTMLElement, nom: RegExp, value: string) => fireEvent.change(within(fenetre).getByLabelText(nom), { target: { value } })
export const photo = (nom: string, taille = 10, type = 'image/jpeg') => new File([new Uint8Array(taille)], nom, { type })
export const choisir = (fenetre: HTMLElement, ...files: File[]) =>
  agir(() => { fireEvent.change(fenetre.querySelector('input[multiple]') as HTMLInputElement, { target: { files } }) })
