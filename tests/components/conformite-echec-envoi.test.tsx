// tests/components/conformite-echec-envoi.test.tsx
//
// Conformité (WalletConformiteSection), écran partagé : V5 de l'artisan et de la société BTP, ancien écran de la
// conciergerie et du gestionnaire. Un document déposé (bouton 📎 ou 🔄 de sa ligne) part à /api/upload. Un envoi en
// échec était muet : une réponse en erreur (session expirée, droits, limite de 20 envois par minute, format ou taille
// refusés, erreur serveur) passait sans un mot, une panne (réseau, réponse illisible comme une page 413 ou 502) ne
// laissait qu'une trace dans la console. Rien n'était enregistré et le pro croyait son document déposé ; pour un
// remplacement, l'ancien document restait en place, toujours « Valide ».
// Désormais : un message dans la langue de l'écran, jamais le texte brut du serveur (français, anglais pour la limite
// d'envois, parfois un détail interne). Rien n'est enregistré et le bouton de la ligne reste là pour un nouvel essai.
// Aucune fenêtre n'est ouverte pendant l'envoi : celle de « + Ajouter » (ancien écran) se referme dès le choix du
// document, avant celui du fichier. Un envoi réussi ne change pas, scan anti-fraude des PDF compris : un scan en panne
// reste sans message.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import WalletConformiteSection from '@/components/dashboard/WalletConformiteSection'

type Langue = 'fr' | 'pt'

const FICHE = { id: 'fiche-1', company_name: 'Construções Ribeiro, Lda', categories: [] } as unknown as Artisan
const CLE_STOCKAGE = 'fixit_wallet_fiche-1'
const DOSSIER = 'https://projet.supabase.co/storage/v1/object/sign/artisan-documents/wallet/fiche-1/rc_pro'
const URL_DEPOSEE = `${DOSSIER}/nouveau.pdf?token=t`
const ANCIEN = { url: `${DOSSIER}/ancien.pdf?token=t`, uploadedAt: '2026-11-02T09:00:00.000Z', name: 'rc-pro-2026.pdf' }

// Ligne visée : la responsabilité civile, présente pour tous les rôles, en français comme en portugais.
const DOCUMENT = { fr: 'RC Professionnelle', pt: 'Seguro de responsabilidade civil' } as const
const MESSAGE = { fr: 'Le document n\'a pas pu être envoyé', pt: 'Não foi possível enviar o documento' } as const
const STATUT = { fr: { manquant: 'Manquant', valide: 'Valide' }, pt: { manquant: 'Em falta', valide: 'Válido' } } as const

const pdf = () => new File(['%PDF-1.7'], 'rc-pro-2027.pdf', { type: 'application/pdf' })
const jpeg = () => new File(['x'], 'rc-pro-2027.jpg', { type: 'image/jpeg' })

const REPONSES_ENVOI = {
  reussi: () => new Response(JSON.stringify({ url: URL_DEPOSEE }), { status: 200 }),
  refus429: () => new Response(JSON.stringify({ error: 'Too many requests. Please wait before retrying.' }), { status: 429 }),
  erreur500: () => new Response(JSON.stringify({ error: 'Erreur upload: Bucket not found' }), { status: 500 }),
  pageIllisible: () => new Response('<html><body>413 Request Entity Too Large</body></html>', { status: 413 }),
  panneReseau: () => { throw new TypeError('Failed to fetch') },
}

function simulerReseau(envoi: keyof typeof REPONSES_ENVOI, scan: 'reussi' | 'panne' = 'reussi') {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/upload') return REPONSES_ENVOI[envoi]()
    if (url === '/api/wallet-scan') {
      if (scan === 'panne') throw new TypeError('Failed to fetch')
      return new Response(JSON.stringify({ scan: { docType: 'rc_pro', confidence: 0.92, antiFraud: { suspicious: false } } }))
    }
    return new Response('{}', { status: 404 })
  }))
}

const appels = (route: string) => vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === route)
const enregistres = () => JSON.parse(localStorage.getItem(CLE_STOCKAGE) ?? 'null')
const laisserPasser = () => act(async () => { await new Promise((fin) => setTimeout(fin, 30)) })

async function afficher(orgRole: 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire', locale: Langue) {
  render(<LanguageProvider initialLocale={locale}><WalletConformiteSection artisan={FICHE} orgRole={orgRole} /></LanguageProvider>)
  await laisserPasser()
}

/** Ligne du document : le plus proche parent de son nom qui porte le champ fichier (écran V5 comme ancien écran). */
function ligne(locale: Langue): HTMLElement {
  let element: HTMLElement | null = screen.getByText(DOCUMENT[locale])
  while (element && !element.querySelector('input[type="file"]')) element = element.parentElement
  return element!
}

async function deposer(locale: Langue, fichier: File) {
  const champ = ligne(locale).querySelector<HTMLInputElement>('input[type="file"]')!
  await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('Conformité : un dépôt réussi ne change pas', () => {
  it.each([
    { orgRole: 'artisan', locale: 'fr' },
    { orgRole: 'pro_societe', locale: 'pt' },
    { orgRole: 'pro_conciergerie', locale: 'fr' },
    { orgRole: 'pro_gestionnaire', locale: 'pt' },
  ] as const)('$orgRole, $locale : document enregistré, « valide », aucun message', async ({ orgRole, locale }) => {
    simulerReseau('reussi')
    await afficher(orgRole, locale)
    await deposer(locale, jpeg())
    await waitFor(() => expect(within(ligne(locale)).getByRole('button', { name: '🔄' })).toBeEnabled())

    expect(enregistres()).toEqual({ rc_pro: expect.objectContaining({ url: URL_DEPOSEE, name: 'rc-pro-2027.jpg' }) })
    expect(within(ligne(locale)).getByText(STATUT[locale].valide)).toBeInTheDocument()
    expect(appels('/api/upload')).toHaveLength(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('pro_societe, pt, PDF : document enregistré, puis scan anti-fraude comme avant', async () => {
    simulerReseau('reussi')
    await afficher('pro_societe', 'pt')
    await deposer('pt', pdf())
    await waitFor(() => expect(within(ligne('pt')).getByText('✅ Documento verificado')).toBeInTheDocument())

    expect(enregistres()?.rc_pro?.url).toBe(URL_DEPOSEE)
    expect(appels('/api/wallet-scan')).toHaveLength(1)
    expect(JSON.parse(String(appels('/api/wallet-scan')[0][1]?.body))).toMatchObject({ docKey: 'rc_pro', artisanId: 'fiche-1' })
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('artisan, fr, PDF, scan anti-fraude en panne : document enregistré, aucun message, comme avant', async () => {
    simulerReseau('reussi', 'panne')
    await afficher('artisan', 'fr')
    await deposer('fr', pdf())
    await waitFor(() => expect(within(ligne('fr')).getByRole('button', { name: '🔄' })).toBeEnabled())

    expect(appels('/api/wallet-scan')).toHaveLength(1)
    expect(enregistres()?.rc_pro?.url).toBe(URL_DEPOSEE)
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('Conformité : un dépôt en échec le dit et n\'enregistre rien', () => {
  it.each([
    { orgRole: 'artisan', locale: 'fr', envoi: 'refus429', fichier: pdf },
    { orgRole: 'pro_societe', locale: 'pt', envoi: 'panneReseau', fichier: pdf },
    { orgRole: 'pro_societe', locale: 'fr', envoi: 'pageIllisible', fichier: jpeg },
    { orgRole: 'pro_conciergerie', locale: 'fr', envoi: 'panneReseau', fichier: jpeg },
    { orgRole: 'pro_gestionnaire', locale: 'pt', envoi: 'refus429', fichier: jpeg },
  ] as const)('$orgRole, $locale, $envoi : message, rien d\'enregistré, bouton prêt pour un nouvel essai', async ({ orgRole, locale, envoi, fichier }) => {
    simulerReseau(envoi)
    await afficher(orgRole, locale)
    await deposer(locale, fichier())
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE[locale]))
    await waitFor(() => expect(within(ligne(locale)).getByRole('button', { name: '📎' })).toBeEnabled())

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(enregistres()).toBeNull()
    expect(within(ligne(locale)).getByText(STATUT[locale].manquant)).toBeInTheDocument()
    expect(appels('/api/wallet-scan')).toHaveLength(0)
  })

  it('pro_societe, fr, remplacement refusé (500) : message sans le détail du serveur, l\'ancien document reste', async () => {
    localStorage.setItem(CLE_STOCKAGE, JSON.stringify({ rc_pro: ANCIEN }))
    simulerReseau('erreur500')
    await afficher('pro_societe', 'fr')
    await deposer('fr', pdf())
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE.fr))
    await waitFor(() => expect(within(ligne('fr')).getByRole('button', { name: '🔄' })).toBeEnabled())

    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(enregistres()).toEqual({ rc_pro: ANCIEN })
    expect(within(ligne('fr')).getByText(STATUT.fr.valide)).toBeInTheDocument()
    expect(appels('/api/wallet-scan')).toHaveLength(0)
  })
})
