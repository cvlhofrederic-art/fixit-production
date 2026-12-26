// tests/components/btp-documents-salarie-actions.test.tsx — fenêtre « Documents » d'un salarié ou de l'entreprise : lire,
// déposer, ouvrir, télécharger. Ce que chaque bouton demande, ce que dit chaque échec, ce qui reste saisi.
// Retrait et Échap : btp-documents-salarie-modal.test.tsx ; les appels eux-mêmes : btp-espace-salarie-telechargement.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/components/dashboard/btp/espace-salarie/api-documents', () => ({
  listerDocuments: vi.fn(), retirerDocument: vi.fn(), deposerDocument: vi.fn(), telechargerDocument: vi.fn(), ouvrirDocument: vi.fn(),
  telechargerTout: vi.fn(), toutTelechargerDisponible: () => true,
}))

import { toast } from 'sonner'
import * as api from '@/components/dashboard/btp/espace-salarie/api-documents'
import { DocumentsSalarieModal } from '@/components/dashboard/btp/espace-salarie/DocumentsSalarieModal'

const document_ = (id: string, titre: string, creeLe: string, autres: Partial<DocumentSalarieEcran> = {}): DocumentSalarieEcran => ({
  id, membreId: 'fiche-1', categorie: 'contrat', titre, periode: null, nomFichier: 'essai.pdf', typeMime: 'application/pdf', taille: 2048,
  deposeParSalarie: false, consulteLe: null, creeLe, ...autres,
})
const ANCIEN = document_('d-1', 'Contrat essai', '2026-10-01T09:00:00Z')
const RECENT = document_('d-2', 'Avenant essai', '2026-11-01T09:00:00Z', { categorie: 'avenant' })
const MEMBRE = { id: 'fiche-1', prenom: 'Ana', nom: 'Costa', email: 'ana@exemple.test' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') })
  vi.mocked(api.listerDocuments).mockResolvedValue({ ok: true, disponible: true, documents: [RECENT, ANCIEN] })
  vi.mocked(api.telechargerDocument).mockResolvedValue({ ok: true })
  vi.mocked(api.ouvrirDocument).mockResolvedValue({ ok: false, code: 'introuvable' })
})
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

const ouvrir = (membre: typeof MEMBRE | null = MEMBRE, isPt = false) =>
  render(<DocumentsSalarieModal membre={membre} isPt={isPt} onClose={vi.fn()} />)
const titres = (container: HTMLElement) => [...container.querySelectorAll('li')].map(li => li.querySelector(':scope > div span')?.textContent)
const fichier = (nom = 'essai.pdf', taille = 10) => {
  const f = new File(['x'], nom, { type: 'application/pdf' })
  Object.defineProperty(f, 'size', { value: taille })
  return f
}
const choisir = (libelle: RegExp, f: File) => fireEvent.change(screen.getByLabelText(libelle), { target: { files: [f] } })

describe('lecture', () => {
  it('en échec : la raison et « Réessayer », qui relit la même fiche', async () => {
    vi.mocked(api.listerDocuments).mockResolvedValueOnce({ ok: false, code: 'reseau' })
    const { container } = ouvrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
    await screen.findByText('Contrat essai')
    expect(vi.mocked(api.listerDocuments).mock.calls).toEqual([['fiche-1'], ['fiche-1']])
    expect(titres(container)).toEqual(['Avenant essai', 'Contrat essai'])
  })

  it('documents pas encore en service : le dit, sans « Réessayer »', async () => {
    vi.mocked(api.listerDocuments).mockResolvedValue({ ok: true, disponible: false, documents: [] })
    const { container } = ouvrir()
    await waitFor(() => expect(container.querySelector('.v5-al.warn')).not.toBeNull())
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })
})

describe('dépôt', () => {
  it('fiche de paie du mois écoulé proposée ; envoyée, elle entre dans la liste et le titre se vide', async () => {
    const neuf = document_('d-3', 'Bulletin', '2026-12-23T12:00:00Z', { categorie: 'fiche_paie', periode: '2026-11-01' })
    let repondre = (_r: Awaited<ReturnType<typeof api.deposerDocument>>) => {}
    vi.mocked(api.deposerDocument).mockReturnValue(new Promise(ok => { repondre = ok }))
    const { container } = ouvrir()
    await screen.findByText('Contrat essai')
    const envoyer = () => screen.getByRole('button', { name: /Envoyer au salarié|Envoi…/ })
    expect(envoyer()).toBeDisabled()
    expect(screen.getByLabelText('Mois')).toHaveValue('2026-11')
    const f = fichier()
    choisir(/^Fichier/, f)
    fireEvent.change(screen.getByLabelText('Titre (facultatif)'), { target: { value: 'Bulletin' } })
    fireEvent.click(envoyer())
    expect(envoyer()).toBeDisabled()
    fireEvent.click(envoyer())
    expect(vi.mocked(api.deposerDocument).mock.calls).toEqual([
      [{ membreId: 'fiche-1', categorie: 'fiche_paie', fichier: f, titre: 'Bulletin', mois: '2026-11', isPt: false }],
    ])
    await act(async () => { repondre({ ok: true, document: neuf }) })
    expect(toast.success).toHaveBeenCalledWith('Document envoyé.')
    expect(titres(container)).toEqual(['Bulletin', 'Avenant essai', 'Contrat essai'])
    expect(screen.getByLabelText('Titre (facultatif)')).toHaveValue('')
    expect(envoyer()).toBeDisabled()
  })

  it('refus du serveur : la raison, et la saisie reste ; fichier trop lourd ou mois vide : rien ne part', async () => {
    vi.mocked(api.deposerDocument).mockResolvedValue({ ok: false, code: 'serveur' })
    ouvrir()
    await screen.findByText('Contrat essai')
    choisir(/^Fichier/, fichier('lourd.pdf', 10 * 1024 * 1024 + 1))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer au salarié' }))
    fireEvent.change(screen.getByLabelText('Mois'), { target: { value: '' } })
    choisir(/^Fichier/, fichier())
    fireEvent.submit(screen.getByLabelText('Mois').closest('form')!)
    expect(toast.error).toHaveBeenCalledTimes(2)
    expect(api.deposerDocument).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Type de document'), { target: { value: 'contrat' } })
    fireEvent.change(screen.getByLabelText('Titre (facultatif)'), { target: { value: 'Contrat signé' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer au salarié' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(3))
    expect(vi.mocked(api.deposerDocument).mock.calls[0][0]).toMatchObject({ categorie: 'contrat', titre: 'Contrat signé', mois: undefined })
    expect(screen.getByLabelText('Titre (facultatif)')).toHaveValue('Contrat signé')
  })

  it('documents de l’entreprise : leur propre dossier et leurs propres catégories', async () => {
    vi.mocked(api.listerDocuments).mockResolvedValue({ ok: true, disponible: true, documents: [] })
    ouvrir(null, true)
    await screen.findByText('Ainda nenhum documento da empresa.')
    expect(api.listerDocuments).toHaveBeenCalledWith('entreprise')
    expect([...screen.getByLabelText('Tipo de documento').querySelectorAll('option')].map(o => o.value))
      .toEqual(['reglement', 'securite', 'note_service', 'convention', 'autre'])
  })
})

describe('ouvrir et télécharger', () => {
  it('chaque bouton agit sur son document ; un refus se dit', async () => {
    ouvrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Télécharger Contrat essai' }))
    await waitFor(() => expect(api.telechargerDocument).toHaveBeenCalledWith('d-1'))
    expect(toast.error).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir Avenant essai' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(api.ouvrirDocument).toHaveBeenCalledWith('d-2')
  })

  it.each([
    [{ ok: true as const, telecharges: 2, echecs: [] }, 'success', '2 document(s) téléchargé(s).'],
    [{ ok: true as const, telecharges: 1, echecs: ['Contrat essai'] }, 'warning', '1 document(s) téléchargé(s). Illisible(s) : Contrat essai.'],
    [{ ok: true as const, telecharges: 0, echecs: [] }, 'info', 'Aucun document à télécharger pour l’instant.'],
  ] as const)('« Tout télécharger » : archive au nom de la personne et du jour, puis son bilan (%#)', async (bilan, genre, message) => {
    vi.mocked(api.telechargerTout).mockImplementation(async (_cibles, { onProgression }) => {
      onProgression?.(1, 2)
      await screen.findByRole('button', { name: 'Téléchargement 1/2…' })
      return { ...bilan, echecs: [...bilan.echecs] }
    })
    ouvrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Tout télécharger' }))
    await waitFor(() => expect(toast[genre]).toHaveBeenCalledWith(message))
    const [cibles, options] = vi.mocked(api.telechargerTout).mock.calls[0]
    expect([cibles, options.nomArchive, options.isPt]).toEqual([['fiche-1'], 'Documents_Ana_Costa_2026-12-23', false])
    expect(screen.getByRole('button', { name: 'Tout télécharger' })).toBeEnabled()
  })
})
