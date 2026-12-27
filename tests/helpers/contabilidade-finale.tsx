/**
 * Écran Contabilidade du design final monté avec ses vrais calculs, sur une société fictive. Chaque fichier d'essai simule
 * lui-même la langue et les lectures (contabilidade-lectures.ts), `sonner` et l'aperçu d'une facture.
 */
import { vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import ContabilidadeFinal from '@/components/dashboard/final/contabilidade/ContabilidadeFinal'
import { etat } from './contabilidade-lectures'
import { acompte, avoir, facture } from './documents-btp'
import { propre, toutOuvrir } from './ecran-final'

export type Props = Parameters<typeof ContabilidadeFinal>[0]

export { etat }

const taxe = (montant: number, taux: number) => ({ tvaEnabled: true, lines: [{ description: 'Trabalhos', qty: 1, priceHT: montant, totalHT: montant, tvaRate: taux }] })
/** Quatrième trimestre 2026 : 3 000 € hors taxe, 690 € de TVA ; un acompte déjà compris dans FT-3. */
export const DOCUMENTS = [
  facture('FT-1', 1000, { ...taxe(1000, 23), docDate: '2026-02-10', status: 'paid', paidAt: '2026-02-12' }),
  facture('FT-2', 1000, { ...taxe(1000, 23), docDate: '2026-10-08', status: 'paid', paidAt: '2026-11-05' }),
  facture('FT-3', 2500, { ...taxe(2500, 23), docDate: '2026-12-01', clientName: 'Cliente B' }),
  acompte('AD-1', 600, 'FT-3', { ...taxe(600, 23), docDate: '2026-12-02', clientName: 'Cliente B', status: 'paid', paidAt: '2026-12-03' }),
  avoir('NC-1', 500, 'FT-2', { ...taxe(-500, 23), docDate: '2026-12-15' }),
]
export const RESERVAS = [
  { id: 'r1', status: 'completed', booking_date: '2026-11-04', price_ttc: 123, service_id: 's1', notes: 'Client: Cliente C' },
  { id: 'r2', status: 'completed', booking_date: '2026-12-04', price_ttc: 246, services: { name: 'Pintura' }, notes: 'Client: Cliente D' },
  { id: 'r3', status: 'confirmed', booking_date: '2026-12-05', price_ttc: 999, services: { name: 'Pintura' }, notes: '' },
]
/** Une saisie ici : 246 € TVA comprise, 200 € hors taxe au Portugal. */
export const SAISIE = { id: '1', label: 'Areia', amount: 246, category: 'materiel', date: '2026-12-10', notes: 'Fatura 12' }
export const TABLES = {
  chantiers: [{ id: 'o1', titre: 'Telhado · Rua de Cima', client: 'Cliente A', statut: 'En cours', created_at: '2026-01-01T09:00:00Z' }],
  depenses: [
    { id: 'd1', label: 'Gasóleo', amount: 50, category: 'carburant', date: '2026-12-04', chantier_id: 'o1' },
    { id: 'd2', label: 'Portagem', amount: 8.5, category: 'peage', date: '2026-12-05', chantier_id: 'o1' },
    { id: 'd3', label: 'Areia', amount: 200, category: 'materiel', date: '2026-12-10', chantier_id: null },
  ],
}

let societe = 0
/** Clé des dépenses gardées par le navigateur, pour la société de l'essai. */
export const cleDesSaisies = () => `fixit_expenses_fiche-${societe}`
export const saisies = (): unknown => JSON.parse(localStorage.getItem(cleDesSaisies()) ?? 'null')

/** À appeler avant chaque essai : mercredi 23 décembre 2026, une dépense déjà saisie ici. */
export function preparer(): void {
  societe += 1
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  localStorage.clear()
  localStorage.setItem(cleDesSaisies(), JSON.stringify([SAISIE]))
  etat.locale = 'pt'
  etat.tables = { ...TABLES }
  etat.enEchec.clear()
  etat.coupees.clear()
  etat.relire.mockReset()
}

export function ouvrir(plus: Partial<Props> = {}) {
  const pays = plus.pays ?? 'PT'
  const props = {
    artisan: { id: `fiche-${societe}`, user_id: `compte-${societe}`, company_name: 'Sociedade Exemplo', legal_form: pays === 'PT' ? 'Lda' : 'SARL', language: pays === 'PT' ? 'pt' : 'fr', country: pays, siret: '500000000' },
    documents: DOCUMENTS, lectureDocuments: 'faite', relireDocuments: vi.fn(), bookings: RESERVAS, lectureReservations: 'faite', relireReservations: vi.fn(),
    services: [{ id: 's1', name: 'Muro de pedra' }], droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), ouvrirChantier: vi.fn(), pays, nouvelleFacture: vi.fn(), ...plus,
  } as unknown as Props
  const ecran = (autres: Partial<Props> = {}) => <div className="v5-ct"><ContabilidadeFinal {...props} {...autres} /></div>
  // Comme la page : l'écran est ouvert quand la base répond.
  const rendu = render(ecran({ lectureDocuments: 'en cours', lectureReservations: 'en cours' }))
  rendu.rerender(ecran())
  return { ...rendu, props, changer: (autres: Partial<Props>) => rendu.rerender(ecran(autres)) }
}

export const onglet = (nom: string | RegExp) => fireEvent.click(screen.getByRole('tab', { name: nom }))
export const cliquer = async (nom: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: nom }))
    await Promise.resolve()
  })
}
/** Lignes d'un tableau, une cellule après l'autre. */
export const lignesDe = (nom: string) => within(screen.getByRole('table', { name: nom })).getAllByRole('row').slice(1)
  .map((ligne) => [...ligne.children].map((cellule) => propre(cellule.textContent)))
