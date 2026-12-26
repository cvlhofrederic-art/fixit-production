/** Aides des essais de l'écran Outils et véhicules du design final. Les simulations (vi.mock) restent dans chaque fichier. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import OutillageFinal from '@/components/dashboard/final/outillage/OutillageFinal'
import { MEMBRE, OBRA_A, OBRA_B } from './outillage'
import { toutOuvrir } from './ecran-final'

type Props = Parameters<typeof OutillageFinal>[0]

/** Tables lues par le navigateur : chantiers de la société et fiches des employés. */
export const tablesDeLaSociete = () => ({
  chantiers: [
    { id: OBRA_A, titre: 'Obra Alfa', statut: 'En cours', membres_ids: ['m2', MEMBRE], created_at: '2026-01-02T09:00:00Z' },
    { id: OBRA_B, titre: 'Obra Beta', statut: 'En cours', membres_ids: null, created_at: '2026-01-03T09:00:00Z' },
  ] as Array<Record<string, unknown>>,
  membres: [
    { id: MEMBRE, prenom: 'Rui', nom: 'Exemplo', type_compte: 'chef_chantier', actif: true }, { id: 'm2', prenom: 'Ana', nom: 'Exemplo', type_compte: 'ouvrier', actif: true },
  ] as Array<Record<string, unknown>>,
  enLecture: false,
})
export type Tables = ReturnType<typeof tablesDeLaSociete>

export const lectureDesTables = (tables: Tables) => ({ table }: { table: 'chantiers' | 'membres' }) => (
  { items: tables[table] ?? [], loading: tables.enLecture, error: null, coupee: false })

export function monterEcran(plus: Partial<Props> = {}) {
  const artisan = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo' } as unknown as Props['artisan']
  return render(<OutillageFinal artisan={artisan} documents={[]} droits={toutOuvrir} rubrique="Rubrica" aller={vi.fn()} {...plus} />)
}

export async function ouvrirEcran(onglet?: string, plus: Partial<Props> = {}) {
  const rendu = monterEcran(plus)
  await waitFor(() => expect(rendu.container.querySelector('.kpi')).toBeTruthy())
  if (onglet) fireEvent.click(screen.getByRole('tab', { name: onglet }))
  return rendu
}

export const bouton = (name: string | RegExp) => screen.getByRole('button', { name })
export const clic = (name: string | RegExp) => fireEvent.click(bouton(name))
export const ecrire = (role: string, name: string | RegExp, value: string) => fireEvent.change(screen.getByRole(role, { name }), { target: { value } })
/** La fenêtre ouverte ; une suppression s'annonce comme une alerte. */
const fenetreOuverte = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
export const fenetre = () => {
  const ouverte = fenetreOuverte()
  if (!ouverte) throw new Error('aucune fenêtre ouverte')
  return ouverte
}
export const fenetreFermee = () => waitFor(() => expect(fenetreOuverte()).toBeNull())
/** Champ de la fenêtre : les filtres de l'écran portent parfois le même nom. */
export const remplir = (role: string, name: string | RegExp, value: string) => fireEvent.change(within(fenetre()).getByRole(role, { name }), { target: { value } })
export const carteDe = (titre: string) => screen.getByRole('heading', { name: titre }).closest('article') as HTMLElement
export const ligneDe = (texte: string) => screen.getAllByRole('row').find((ligne) => ligne.textContent?.includes(texte)) as HTMLElement
/** Le bouton jaune d'une fenêtre, son nom exact. */
export const valider = (name: string) => fireEvent.click(within(fenetre()).getByRole('button', { name }))
