// tests/components/btp-contas-gestes.test.tsx — Notes de frais d'une société BTP : ce que l'écran fait d'un mois quitté, de
// ses filtres, de l'année, des exports et des justificatifs d'une dépense déjà enregistrée. En français ; le portugais est
// tenu par btp-contas-ecran.test.tsx. Serveur simulé (tests/helpers/serveur-contas.ts), données inventées.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContaEcran } from '@/lib/btp/contas'
import { enJson, enSuspens, installerServeurContas, uneConta } from '../helpers/serveur-contas'

const telecharges = vi.hoisted(() => [] as string[])
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ oublierDepensesBTP: vi.fn(), useBTPData: () => ({ items: [] }) }))
const reduction = vi.hoisted(() => ({ attendre: async () => {} }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => { await reduction.attendre(); return { dataUrl: '', redimensionnee: false } } }))
vi.mock('@/lib/app-mobile', async (io) => ({ ...(await io<typeof import('@/lib/app-mobile')>()), estAppMobile: () => false }))
vi.mock('@/lib/security/safe-url', () => ({ originesSupabase: () => ['https://fichiers.test'], toSafeUrl: (url?: string) => (url ? new URL(url) : null) }))
vi.mock('@/lib/pdf/apercu-pdf', () => ({ DELAI_REVOCATION_TELECHARGEMENT_MS: 0, telechargerParLien: (_url: string, nom: string) => { telecharges.push(nom) } }))

import { toast } from 'sonner'
import { ContasSection } from '@/components/dashboard/btp/ContasSection'

let serveur: ReturnType<typeof installerServeurContas>
const contas = () => [
  uneConta({ fournisseur: 'Alpha', valeur: 12, membreId: 'm1', nomEmploye: 'Premier' }),
  uneConta({ fournisseur: 'Bêta', valeur: 30, categorie: 'carburant', payePar: 'employe', membreId: 'm2', nomEmploye: 'Second' }),
  uneConta({ fournisseur: 'Gamma', valeur: 8, categorie: 'repas', membreId: 'm2', nomEmploye: 'Second', fichiers: [], date: '2026-12-01' }),
  uneConta({ fournisseur: 'Ancienne', valeur: 5, date: '2026-10-12' }),
]
const nomDuPremier = /^Alpha/
const ouvrir = async (liste: ContaEcran[] = contas(), reglages: Record<string, unknown> = { gestion: true, membres: [], chantiers: [] }) => {
  serveur = installerServeurContas(liste, reglages)
  const rendu = render(<ContasSection userId="fiche" authUserId="compte" pays="FR" />)
  await screen.findByText(nomDuPremier)
  return rendu
}
const montres = () => ['Alpha', 'Bêta', 'Gamma'].filter((nom) => screen.queryByText(nom))
const photo = (nom: string, taille = 10) => new File([new Uint8Array(taille)], nom, { type: 'image/jpeg' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
  telecharges.length = 0
  reduction.attendre = async () => {}
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks() })

describe('le mois et ses filtres', () => {
  it("la réponse d'un mois quitté n'est pas montrée sous un autre mois", async () => {
    await ouvrir()
    const novembre = enSuspens()
    serveur.detourner = ({ url }) => (url.includes('mois=2026-11') ? novembre.reponse : undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    expect(await screen.findByText('Ancienne')).toBeTruthy()
    novembre.partir(enJson({ disponible: true, gestion: true, contas: [uneConta({ fournisseur: 'En retard', date: '2026-11-02' })] }))
    await new Promise((r) => { setTimeout(r, 20) })
    expect(screen.queryByText('En retard')).toBeNull()
    expect(screen.getByText('Ancienne')).toBeTruthy()
  })

  it('catégorie et employé se combinent ; un autre mois repart sans filtre', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: /Second/ }))
    expect(montres()).toEqual(['Bêta', 'Gamma'])
    fireEvent.click(screen.getByRole('button', { name: /Repas/ }))
    expect(montres()).toEqual(['Gamma'])
    fireEvent.click(screen.getByRole('button', { name: /À rembourser seulement/ }))
    expect(screen.getByText('Aucune dépense ne correspond aux filtres.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }))
    expect(await screen.findByText('Aucune dépense ce mois-ci.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mois suivant' }))
    await screen.findByText('Alpha')
    expect(montres()).toEqual(['Alpha', 'Bêta', 'Gamma'])
  })

  it('une liste coupée à mille le dit', async () => {
    await ouvrir(contas(), { gestion: true, plafondAtteint: true })
    expect(screen.getByText('Seules les 1000 premières dépenses du mois sont affichées.')).toBeTruthy()
  })
})

describe("l'année", () => {
  it('un clic ouvre un mois passé, un mois à venir ne réagit pas ; elle se relit après une écriture', async () => {
    await ouvrir()
    const octobre = await screen.findByRole('button', { name: /^oct\. 2026/ })
    expect(screen.getByRole('button', { name: /^déc\. 2026/ }).getAttribute('aria-current')).toBe('date')
    const lecturesDeLAnnee = () => serveur.appels.filter(({ url }) => url.includes('annee=2026')).length
    expect(lecturesDeLAnnee()).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: /Marquer comme remboursé/ }))
    await waitFor(() => expect(lecturesDeLAnnee()).toBe(2))
    fireEvent.click(octobre)
    expect(await screen.findByText('Ancienne')).toBeTruthy()
  })
})

describe('les exports du bureau', () => {
  it('le tableau du mois porte le mois dans son nom', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Exporter (CSV)' }))
    expect(telecharges).toEqual(['notes-de-frais-2026-12.csv'])
  })

  it("l'archive annonce son avancement, puis ce qui n'a pas pu être lu", async () => {
    await ouvrir()
    const second = enSuspens()
    const liens = Object.fromEntries(serveur.contas.flatMap(({ fichiers }) => fichiers.map(({ id }) => [id, `https://fichiers.test/${id}`])))
    const lus: string[] = []
    serveur.detourner = ({ url }) => {
      if (url.includes('liens=1')) return enJson({ disponible: true, gestion: true, contas: serveur.contas.filter(({ date }) => date.startsWith('2026-12')), liens })
      if (!url.startsWith('https://fichiers.test/')) return undefined
      lus.push(url)
      return lus.length === 1 ? new Response(new Uint8Array(4)) : second.reponse
    }
    fireEvent.click(screen.getByRole('button', { name: /Télécharger le mois/ }))
    const bouton = await screen.findByRole('button', { name: /Téléchargement… 1\/2/ })
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    second.partir(enJson({}, 500))
    await waitFor(() => expect(telecharges).toEqual(['notes-de-frais-2026-12.zip']))
    expect(toast.warning).toHaveBeenCalledWith('Les justificatifs n’ont pas pu être téléchargés.')
    expect((screen.getByRole('button', { name: /Télécharger le mois/ }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe("les justificatifs d'une dépense déjà enregistrée", () => {
  const modifier = async (liste?: ContaEcran[]) => {
    await ouvrir(liste)
    fireEvent.click(screen.getAllByRole('button', { name: /Modifier/ })[0])
    return screen.getByRole('dialog', { name: 'Modifier la dépense' })
  }
  const choisir = (fenetre: HTMLElement, ...files: File[]) => fireEvent.change(fenetre.querySelector('input[multiple]') as HTMLInputElement, { target: { files } })

  it("partent tout de suite, l'un après l'autre ; au premier refus, ceux déjà partis restent", async () => {
    const fenetre = await modifier()
    let envois = 0
    serveur.detourner = ({ methode }) => {
      if (methode !== 'POST') return undefined
      envois += 1
      return envois === 2 ? enJson({ error: 'type_refuse' }, 415) : undefined
    }
    choisir(fenetre, photo('un.jpg'), photo('deux.jpg'), photo('trois.jpg'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Format refusé : photo (JPEG, PNG, WEBP) ou PDF.'))
    expect(await within(fenetre).findByRole('button', { name: /^📷 un\.jpg$/ })).toBeTruthy()
    expect(envois).toBe(2)
    expect(within(fenetre).queryByText(/deux\.jpg|trois\.jpg/)).toBeNull()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('se retirent tout de suite ; la liste derrière suit', async () => {
    const fenetre = await modifier()
    fireEvent.click(within(fenetre).getByRole('button', { name: /^Retirer ticket/ }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Justificatif retiré.'))
    expect(within(fenetre).queryByRole('button', { name: /^Retirer/ })).toBeNull()
    expect(screen.getAllByText('Sans justificatif', { selector: '.v5-badge' })).toHaveLength(2)
  })

  it('plus de six, ou plus de 10 Mo : aucun ne part', async () => {
    const fenetre = await modifier()
    choisir(fenetre, ...Array.from({ length: 6 }, (_, i) => photo(`${i}.jpg`)))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('6 justificatifs au maximum par dépense.'))
    choisir(fenetre, photo('lourde.jpg', 10 * 1024 * 1024 + 1))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Fichier trop lourd (10 Mo au maximum).'))
    expect(serveur.ecritures()).toEqual([])
  })

  it("un employé ou un chantier absents des listes restent choisis dans la fiche", async () => {
    const fenetre = await modifier([uneConta({ fournisseur: 'Alpha', membreId: 'parti', nomEmploye: 'Personne partie', chantierId: 'fini', chantierTitre: 'Chantier fini' })])
    expect(within(fenetre).getByRole<HTMLSelectElement>('combobox', { name: 'Employé' }).selectedOptions[0].text).toBe('Personne partie')
    expect(within(fenetre).getByRole<HTMLSelectElement>('combobox', { name: 'Chantier (facultatif)' }).selectedOptions[0].text).toBe('Chantier fini')
  })
})

describe('une nouvelle dépense', () => {
  const nouvelle = async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: /Nouvelle dépense/ }))
    const fenetre = screen.getByRole('dialog', { name: 'Nouvelle dépense' })
    fireEvent.change(within(fenetre).getByLabelText(/Montant payé/), { target: { value: '12,50' } })
    return fenetre
  }

  /** La réduction de la photo n'aboutit qu'à l'appel de ce qui est rendu. */
  const retenirLaPhoto = () => {
    let finir = () => {}
    const attente = new Promise<void>((r) => { finir = r })
    reduction.attendre = () => attente
    return finir
  }

  it('« Enregistrer » pendant qu’une photo se prépare : l’attente se voit, la fenêtre reste, la dépense part une fois avec sa photo', async () => {
    const fenetre = await nouvelle()
    const finir = retenirLaPhoto()
    fireEvent.change(fenetre.querySelector('input[capture]') as HTMLInputElement, { target: { files: [photo('lente.jpg')] } })
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    expect(within(fenetre).getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    for (const nom of ['Annuler', 'Fermer', 'Prendre une photo', 'Choisir un fichier']) expect(within(fenetre).getByRole('button', { name: nom })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBe(fenetre)
    expect(serveur.ecritures()).toEqual([])
    await act(async () => { finir() })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(serveur.ecritures()).toHaveLength(1)
    expect(serveur.contas.filter(({ valeur }) => valeur === 12.5).map(({ fichiers }) => fichiers.map(({ nom }) => nom))).toEqual([['lente.jpg']])
  })

  it('un montant à corriger pendant cette attente : rien ne part, et la fenêtre se rend', async () => {
    const fenetre = await nouvelle()
    const finir = retenirLaPhoto()
    fireEvent.change(fenetre.querySelector('input[capture]') as HTMLInputElement, { target: { files: [photo('lente.jpg')] } })
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    fireEvent.change(within(fenetre).getByLabelText(/Montant payé/), { target: { value: '' } })
    await act(async () => { finir() })
    await waitFor(() => expect(within(fenetre).getByRole('button', { name: 'Enregistrer' })).toBeEnabled())
    expect(within(fenetre).getByRole('button', { name: 'Annuler' })).toBeEnabled()
    expect(serveur.ecritures()).toEqual([])
  })

  it('enregistrée, mais la réponse arrive coupée : cela se dit, la fenêtre se ferme et le mois relu la montre', async () => {
    const fenetre = await nouvelle()
    serveur.detourner = ({ methode }) => {
      if (methode !== 'POST') return undefined
      serveur.contas = [uneConta({ fournisseur: 'Arrivée', valeur: 12.5 }), ...serveur.contas]
      return new Response('{"conta":{"id":', { status: 201 })
    }
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText(/^Arrivée/)).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(serveur.ecritures()).toHaveLength(1)
    expect(vi.mocked(toast.error).mock.calls).toEqual([['Dépense enregistrée, mais la réponse du serveur est arrivée incomplète : vérifiez la liste.']])
  })

  it('créée, mais un justificatif refusé ensuite : elle existe, et cela se dit', async () => {
    const fenetre = await nouvelle()
    const pdf = (nom: string) => new File([new Uint8Array(6 * 1024 * 1024)], nom, { type: 'application/pdf' })
    fireEvent.change(fenetre.querySelector('input[multiple]') as HTMLInputElement, { target: { files: [pdf('a.pdf'), pdf('b.pdf')] } })
    await within(fenetre).findByText(/b\.pdf/)
    serveur.detourner = ({ methode, url }) => (methode === 'POST' && url.endsWith('/fichiers') ? enJson({ error: 'type_refuse' }, 415) : undefined)
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/certains justificatifs n’ont pas été envoyés/)))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(serveur.contas.filter(({ valeur }) => valeur === 12.5)).toHaveLength(1)
  })

  it('refusée par le serveur : la fenêtre garde la saisie et ses photos ; fermée, elle libère les aperçus', async () => {
    const fenetre = await nouvelle()
    fireEvent.change(fenetre.querySelector('input[capture]') as HTMLInputElement, { target: { files: [photo('ticket.jpg')] } })
    await within(fenetre).findByAltText('ticket.jpg')
    serveur.detourner = ({ methode }) => (methode === 'POST' ? enJson({ error: 'date_future' }, 400) : undefined)
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('La date de la dépense ne peut pas être dans le futur.'))
    expect(within(fenetre).getByAltText('ticket.jpg')).toBeTruthy()
    expect(within(fenetre).getByLabelText<HTMLInputElement>(/Montant payé/).value).toBe('12,50')
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:apercu')
  })
})
