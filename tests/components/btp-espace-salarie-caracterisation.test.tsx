// « Mon espace salarié », écran d'origine : ce qu'il lit, ce qu'il range, ce qu'il renvoie au menu, ce que dit chaque état.
// Les documents eux-mêmes (envoi, ouverture, archive) : btp-documents-salarie-actions et btp-espace-salarie-telechargement.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import type { EspaceSalarie } from '@/lib/btp/espace-salarie'

const langue = vi.hoisted(() => ({ valeur: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => langue.valeur, LanguageProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/components/dashboard/btp/espace-salarie/api-documents', () => ({
  chargerEspaceSalarie: vi.fn(), retirerDocument: vi.fn(), deposerDocument: vi.fn(), telechargerDocument: vi.fn(), ouvrirDocument: vi.fn(),
  telechargerTout: vi.fn(), toutTelechargerDisponible: () => true,
}))

import { toast } from 'sonner'
import * as api from '@/components/dashboard/btp/espace-salarie/api-documents'
import EspaceSalarieSection from '@/components/dashboard/btp/EspaceSalarieSection'

const FICHE = 'fiche-1'
const doc = (id: string, titre: string, autres: Partial<DocumentSalarieEcran> = {}): DocumentSalarieEcran => ({
  id, membreId: FICHE, categorie: 'autre', titre, periode: null, nomFichier: `${id}.pdf`, typeMime: 'application/pdf', taille: 2048,
  deposeParSalarie: false, consulteLe: null, creeLe: '2026-10-01T09:00:00Z', ...autres,
})
const PAIE = doc('d-paie', 'Paie essai', { categorie: 'fiche_paie', periode: '2026-11-01' })
const CONTRAT = doc('d-contrat', 'Contrat essai', { categorie: 'contrat', consulteLe: '2026-10-02T09:00:00Z' })
const ENVOYE = doc('d-envoye', 'Arrêt essai', { categorie: 'justificatif', deposeParSalarie: true })
const REGLEMENT = doc('d-reglement', 'Règlement essai', { membreId: null, categorie: 'reglement' })
const ESPACE: EspaceSalarie = {
  rattachement: 'relie', email: 'ana@exemple.test', societe: { nom: 'Société essai', pays: 'FR' },
  fiche: { id: FICHE, prenom: 'Ana', nom: 'Costa', typeCompte: 'ouvrier', rolePerso: 'Peintre', typeContrat: 'cdd', heuresHebdo: 37.5, categorie: '' },
  documents: [PAIE, CONTRAT, ENVOYE], documentsEntreprise: [REGLEMENT], documentsDisponibles: true,
  heures: [{ mois: '2026-12', heures: 40.5, jours: 5, ouverts: 1 }, { mois: '2026-11', heures: 151, jours: 20, ouverts: 0 }],
}
const rendre = (espace: Partial<EspaceSalarie> = {}) => { vi.mocked(api.chargerEspaceSalarie).mockResolvedValue({ ok: true, espace: { ...ESPACE, ...espace } }) }
const onglet = (nom: RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
const carte = (titre: string) => screen.getByText(titre, { selector: '.v5-st' }).closest('.v5-card') as HTMLElement

beforeEach(() => {
  langue.valeur = 'fr'
  rendre()
  vi.mocked(api.telechargerDocument).mockResolvedValue({ ok: true })
  vi.mocked(api.ouvrirDocument).mockResolvedValue({ ok: true })
})
afterEach(() => { vi.clearAllMocks() })

describe('lecture', () => {
  it('en échec : la raison ; « Réessayer » relit et montre l’espace, sans rien annoncer au menu avant', async () => {
    vi.mocked(api.chargerEspaceSalarie).mockResolvedValueOnce({ ok: false, code: 'reseau' })
    const onNouveauxChange = vi.fn()
    render(<EspaceSalarieSection onNouveauxChange={onNouveauxChange} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
    expect(onNouveauxChange).not.toHaveBeenCalled()
    await screen.findByText('Paie essai')
    expect(api.chargerEspaceSalarie).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/Connexion impossible/)).toBeNull()
  })

  it('écran quitté avant la réponse : elle est ignorée', async () => {
    let repondre = (_r: Awaited<ReturnType<typeof api.chargerEspaceSalarie>>) => {}
    vi.mocked(api.chargerEspaceSalarie).mockReturnValue(new Promise(ok => { repondre = ok }))
    const onNouveauxChange = vi.fn()
    const { unmount } = render(<EspaceSalarieSection onNouveauxChange={onNouveauxChange} />)
    unmount()
    await act(async () => { repondre({ ok: true, espace: ESPACE }) })
    expect(onNouveauxChange).not.toHaveBeenCalled()
  })
})

describe('nouveaux documents', () => {
  it('ses justificatifs et les documents de l’entreprise n’en sont pas ; ouvrir en retire un, du menu aussi', async () => {
    const onNouveauxChange = vi.fn()
    render(<EspaceSalarieSection onNouveauxChange={onNouveauxChange} />)
    expect(await screen.findByRole('button', { name: 'Documents (1)' })).toBeInTheDocument()
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(1))
    expect(screen.getAllByText('Nouveau')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger Règlement essai' }))
    await waitFor(() => expect(api.telechargerDocument).toHaveBeenCalledWith('d-reglement'))
    expect(screen.getByText('Nouveau')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Paie essai' }))
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(0))
    expect(screen.queryByText('Nouveau')).toBeNull()
    expect(screen.getByRole('button', { name: 'Documents' })).toBeInTheDocument()
  })

  it('une ouverture refusée ne le marque pas ouvert', async () => {
    vi.mocked(api.ouvrirDocument).mockResolvedValue({ ok: false, code: 'introuvable' })
    render(<EspaceSalarieSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir Paie essai' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Nouveau')).toBeInTheDocument()
  })

  it('« Tout télécharger » : sa fiche et l’entreprise en une archive, tout devient ouvert', async () => {
    vi.mocked(api.telechargerTout).mockResolvedValue({ ok: true, telecharges: 4, echecs: [] })
    const onNouveauxChange = vi.fn()
    render(<EspaceSalarieSection onNouveauxChange={onNouveauxChange} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tout télécharger' }))
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(0))
    const [cibles, { nomArchive }] = vi.mocked(api.telechargerTout).mock.calls[0]
    expect(cibles).toEqual([FICHE, 'entreprise'])
    expect(nomArchive).toMatch(/^Mes_documents_Ana_Costa_\d{4}-\d{2}-\d{2}$/)
  })
})

describe('justificatifs', () => {
  it('le sien se retire tout de suite, en portugais aussi ; un refus le garde et dit pourquoi', async () => {
    langue.valeur = 'pt'
    vi.mocked(api.retirerDocument).mockResolvedValueOnce({ ok: false, code: 'retrait_refuse' }).mockResolvedValueOnce({ ok: true })
    render(<EspaceSalarieSection />)
    expect(await screen.findAllByRole('button', { name: /^Remover / })).toHaveLength(1)
    const retirer = () => fireEvent.click(screen.getByRole('button', { name: 'Remover Arrêt essai' }))
    retirer()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Este documento só pode ser removido pela entidade empregadora.'))
    retirer()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Justificativo removido.'))
    expect(vi.mocked(api.retirerDocument).mock.calls).toEqual([['d-envoye'], ['d-envoye']])
    expect(screen.queryByText('Justificativos enviados')).toBeNull()
  })

  it('envoyé, il se range avec les autres, le plus récent d’abord', async () => {
    const neuf = doc('d-neuf', 'Certificat essai', { categorie: 'justificatif', deposeParSalarie: true, creeLe: '2026-12-01T09:00:00Z' })
    vi.mocked(api.deposerDocument).mockResolvedValue({ ok: true, document: neuf })
    render(<EspaceSalarieSection />)
    fireEvent.change(await screen.findByLabelText(/^Fichier/), { target: { files: [new File(['x'], 'c.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    await screen.findByText('Certificat essai')
    expect(vi.mocked(api.deposerDocument).mock.calls[0][0]).toMatchObject({ membreId: FICHE, categorie: 'justificatif', mois: undefined, isPt: false })
    expect(within(carte('Justificatifs envoyés')).getAllByRole('listitem').map(li => li.querySelector('span:not([aria-hidden])')?.textContent)).toEqual(['Certificat essai', 'Arrêt essai'])
  })
})

describe('compte sans fiche', () => {
  it.each([
    ['aucun', 'pas encore relié'], ['ambigu', 'Deux fiches employé'],
  ] as const)('%s : quoi faire, son adresse, et les documents de l’entreprise seulement', async (rattachement, phrase) => {
    rendre({ rattachement, fiche: null, documents: [], heures: [] })
    vi.mocked(api.telechargerTout).mockResolvedValue({ ok: true, telecharges: 1, echecs: [] })
    render(<EspaceSalarieSection />)
    expect(await screen.findByText(new RegExp(phrase))).toHaveTextContent('ana@exemple.test')
    expect(screen.getByText('Règlement essai')).toBeInTheDocument()
    expect(screen.queryByText('Fiches de paie')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }))
    await waitFor(() => expect(vi.mocked(api.telechargerTout).mock.calls[0][0]).toEqual(['entreprise']))
    onglet(/^Mes heures/)
    expect(screen.getByText(new RegExp(phrase))).toBeInTheDocument()
  })

  it('documents pas encore en service : le dit, rien d’autre dans l’onglet', async () => {
    rendre({ documentsDisponibles: false })
    render(<EspaceSalarieSection />)
    expect(await screen.findByText(/pas encore activés/)).toBeInTheDocument()
    expect(screen.queryByText('Paie essai')).toBeNull()
  })
})

describe('contrat, heures et droits', () => {
  it('contrat : poste libre, type, heures par semaine ; heures : mois, jours et pointages ouverts', async () => {
    const { container } = render(<EspaceSalarieSection />)
    await screen.findByText('Paie essai')
    onglet(/^Mon contrat/)
    const lignes = [...container.querySelectorAll('.v5-card')][0]
    expect(lignes).toHaveTextContent('NomAna CostaEmployeurSociété essaiPostePeintreType de contratCDD (durée déterminée)Durée hebdomadaire37,5 heures par semaine')
    expect(within(carte('Contrat et avenants')).getByText('Contrat essai')).toBeInTheDocument()
    onglet(/^Mes heures/)
    expect(screen.getAllByRole('row').map(r => r.textContent)).toEqual(['MoisJours pointésHeures', 'décembre 2026540,5 h1 pointage(s) ouvert(s)', 'novembre 202620151 h'])
  })

  it.each([
    ['fr', 'PT', 'Férias e subsídios'], ['pt', 'FR', 'Congés payés'], ['pt', null, 'Férias e subsídios'], ['fr', null, 'Congés payés'],
  ] as const)('écran %s, société %s : « %s », la loi du pays de la société', async (ecran, pays, rubrique) => {
    langue.valeur = ecran
    rendre({ societe: { nom: 'Société essai', pays } })
    render(<EspaceSalarieSection />)
    await screen.findByText('Paie essai')
    onglet(/direitos|droits/)
    expect(screen.getByText(rubrique, { selector: '.v5-st' })).toBeInTheDocument()
  })
})
