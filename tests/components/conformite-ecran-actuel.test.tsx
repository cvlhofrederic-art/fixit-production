/**
 * Conformité, écran actuel (components/dashboard/WalletConformiteSection.tsx), de l'artisan et de la société BTP : ce qu'il
 * envoie, écrit et affiche. Essais écrits sur le composant entier, avant de sortir sa logique dans useConformite, pour que ce
 * déplacement ne change rien. Voisins : conformite-echec-envoi, conformite-references-liens-frais, wallet-conformite-pt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }) } },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import WalletConformiteSection from '@/components/dashboard/WalletConformiteSection'
import { LanguageProvider } from '@/lib/i18n/context'

type Props = Parameters<typeof WalletConformiteSection>[0]
type Langue = 'fr' | 'pt'

const CLE = 'fixit_wallet_fiche-1'
const URL_DEPOSEE = 'https://projet.supabase.co/storage/v1/object/sign/artisan-documents/wallet/fiche-1/x.pdf?token=t'
const depose = (nom: string, plus: Record<string, unknown> = {}) => ({ url: `https://projet.supabase.co/${nom}`, uploadedAt: '2026-11-02T09:00:00.000Z', name: nom, ...plus })
const ranger = (documents: unknown) => localStorage.setItem(CLE, JSON.stringify(documents))
const ranges = () => JSON.parse(localStorage.getItem(CLE) ?? 'null') as Record<string, Record<string, unknown>> | null

const lecture = vi.fn()
const appels = (route: string) => vi.mocked(fetch).mock.calls.filter(([url]) => url === route).map(([, init]) => init!)
const corps = (route: string) => appels(route).map(({ body }) => JSON.parse(body as string) as unknown)

const ouvrir = async (langue: Langue = 'fr', plus: Partial<Props> = {}) => {
  const artisan = { id: 'fiche-1', company_name: 'Sociedade Exemplo', phone: '000 000 000', categories: ['plomberie'], ...plus.artisan }
  const vue = render(<LanguageProvider initialLocale={langue}><WalletConformiteSection orgRole="pro_societe" {...plus} artisan={artisan as unknown as Props['artisan']} /></LanguageProvider>)
  await act(async () => { await new Promise((fin) => setTimeout(fin, 0)) })
  return vue
}
const ligne = (nom: string) => [...document.querySelectorAll<HTMLElement>('.v5-w-doc')].find((une) => une.textContent?.includes(nom))!
const deposer = (nom: string, fichier: File) => act(async () => {
  fireEvent.change(ligne(nom).querySelector('input[type="file"]')!, { target: { files: [fichier] } })
})
const pdf = (nom = 'novo.pdf') => new File(['%PDF'], nom, { type: 'application/pdf' })
const bouton = (nom: string, signe: string) => [...ligne(nom).querySelectorAll('button')].find((un) => un.textContent === signe)!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00Z') })
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://projet.supabase.co')
  lecture.mockReturnValue({ docType: 'rc_pro', antiFraud: { suspicious: false } })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/upload') return Response.json({ url: URL_DEPOSEE })
    if (url === '/api/wallet-scan') return Response.json({ scan: lecture() })
    return Response.json({})
  }))
  vi.spyOn(window, 'open').mockReturnValue(null)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
})

describe('ce que l’écran lit et compte', () => {
  it('statuts, score et obligatoires manquants : 60 jours font la limite, sans date c’est valide', async () => {
    ranger({
      kbis: depose('a.pdf'), urssaf: depose('b.pdf', { expiryDate: '2027-02-21' }), rc_pro: depose('c.pdf', { expiryDate: '2027-02-22' }),
      decennale: depose('d.pdf', { expiryDate: '2026-12-22' }), attestation_fiscale: { expiryDate: '2028-01-01' },
    })
    await ouvrir()
    const statut = (nom: string) => ligne(nom).querySelector('.v5-badge')?.textContent
    expect(['Extrait Kbis', 'vigilance URSSAF', 'RC Professionnelle', 'Décennale', 'régularité fiscale'].map(statut))
      .toEqual(['Valide', 'Expire bientôt', 'Valide', 'Expiré', 'Manquant'])
    const total = document.querySelectorAll('.v5-w-doc').length
    expect(document.querySelector('.v5-w-pct')?.textContent).toBe(`${Math.round((2 / total) * 100)}%`)
    const manquants = [...document.querySelectorAll<HTMLElement>('.v5-w-doc')]
      .filter((une) => une.querySelector('.oblig') && ['Manquant', 'Expiré'].includes(une.querySelector('.v5-badge')?.textContent ?? '')).length
    expect(screen.getByText(`${manquants} obligatoires manquants`)).toBeInTheDocument()
    expect(ligne('RC Professionnelle').textContent).toContain('Expire : 22/02/2027')
  })

  it('anciennes clés reprises sans écrire ; stockage illisible : liste vide', async () => {
    ranger({ assurance_decennale: depose('antiga.pdf') })
    const { unmount } = await ouvrir()
    expect(ligne('Décennale').querySelector('.v5-badge')?.textContent).toBe('Valide')
    expect(ranges()).toEqual({ assurance_decennale: depose('antiga.pdf') })
    unmount()
    localStorage.setItem(CLE, '{oups')
    await ouvrir()
    expect(screen.getByText('📧 Envoyer le dossier')).toBeDisabled()
  })

  it.each([
    ['fr', 'FR', undefined, false], ['pt', 'FR', 'Outro documento carregado: a.pdf', false], ['fr', 'PT', 'Autre document déposé : a.pdf', true],
  ] as const)('document hors liste, écran %s, fiche %s : %s', async (langue, pays, attendu, portugais) => {
    ranger({ case_inconnue: depose('a.pdf') })
    await ouvrir(langue, { pays })
    expect(document.body.textContent?.includes(attendu ?? 'a.pdf')).toBe(attendu !== undefined)
    expect(document.body.textContent?.includes('IMPIC')).toBe(portugais)
  })
})

describe('dépôt et lecture du PDF', () => {
  it.each(['pro_societe', 'artisan'] as const)('%s : envoi, enregistrement, syndic, lecture, puis date lue et syndic encore', async (orgRole) => {
    lecture.mockReturnValue({ docType: 'rc_pro', extractedData: { validTo: '2027-06-30' }, antiFraud: { suspicious: false } })
    ranger({ kbis: depose('a.pdf') })
    await ouvrir('fr', { orgRole })
    await deposer('RC Professionnelle', pdf())
    await waitFor(() => expect(ligne('RC Professionnelle').textContent).toContain('Expire : 30/06/2027'))

    const [envoi] = appels('/api/upload')
    const formulaire = envoi.body as FormData
    expect([envoi.headers, formulaire.get('bucket'), formulaire.get('folder'), (formulaire.get('file') as File).name])
      .toEqual([{ Authorization: 'Bearer jeton' }, 'artisan-documents', 'wallet/fiche-1/rc_pro', 'novo.pdf'])
    expect(corps('/api/wallet-scan')).toEqual([{ fileBase64: btoa('%PDF'), fileName: 'novo.pdf', docKey: 'rc_pro', artisanId: 'fiche-1' }])
    expect(corps('/api/wallet-sync')).toEqual([
      { docKey: 'rc_pro', hasDocument: true, expiryDate: null }, { docKey: 'rc_pro', hasDocument: true, expiryDate: '2027-06-30' },
    ])
    expect(ranges()).toEqual({
      kbis: depose('a.pdf'), rc_pro: { url: URL_DEPOSEE, uploadedAt: '2026-12-23T15:00:00.000Z', name: 'novo.pdf', expiryDate: '2027-06-30' },
    })
  })

  it('remplacement : l’ancienne date reste, la date lue est ignorée ; un document suspect le dit', async () => {
    lecture.mockReturnValue({ extractedData: { validTo: '2027-06-30' }, antiFraud: { suspicious: true } })
    ranger({ rc_pro: depose('velho.pdf', { expiryDate: '2026-01-01' }) })
    await ouvrir()
    await deposer('RC Professionnelle', pdf())
    await waitFor(() => expect(ligne('RC Professionnelle').textContent).toContain('⚠️ Document suspect'))
    expect(ranges()?.rc_pro).toMatchObject({ name: 'novo.pdf', expiryDate: '2026-01-01' })
    expect(corps('/api/wallet-sync')).toEqual([{ docKey: 'rc_pro', hasDocument: true, expiryDate: '2026-01-01' }])
  })
})

describe('date, retrait, dossier', () => {
  it('la date s’enregistre en quittant le champ, et part au syndic seulement s’il y a un fichier', async () => {
    ranger({ rc_pro: depose('a.pdf') })
    await ouvrir()
    for (const nom of ['RC Professionnelle', 'Extrait Kbis']) {
      fireEvent.click(bouton(nom, '📅'))
      const champ = ligne(nom).querySelector<HTMLInputElement>('input[type="date"]')!
      fireEvent.change(champ, { target: { value: '2027-03-04' } })
      await act(async () => { fireEvent.blur(champ) })
      expect(ligne(nom).querySelector('input[type="date"]')).toBeNull()
    }
    expect(ranges()).toEqual({ rc_pro: depose('a.pdf', { expiryDate: '2027-03-04' }), kbis: { expiryDate: '2027-03-04' } })
    expect(corps('/api/wallet-sync')).toEqual([{ docKey: 'rc_pro', hasDocument: true, expiryDate: '2027-03-04' }])
  })

  it('la liste affichée est réécrite telle quelle : un document écrit ailleurs entre-temps se perd, comme avant', async () => {
    ranger({ rc_pro: depose('a.pdf'), urssaf: depose('b.pdf') })
    await ouvrir()
    ranger({ rc_pro: depose('a.pdf'), urssaf: depose('b.pdf'), kbis: depose('outro-separador.pdf') })
    await act(async () => { fireEvent.click(bouton('RC Professionnelle', '🗑️')) })
    expect(ranges()).toEqual({ urssaf: depose('b.pdf') })
  })

  it('✕ referme le champ', async () => {
    await ouvrir()
    fireEvent.click(bouton('Extrait Kbis', '📅'))
    await act(async () => { fireEvent.click(bouton('Extrait Kbis', '✕')) })
    expect(ligne('Extrait Kbis').querySelector('input[type="date"]')).toBeNull()
  })

  it('le retrait enlève la ligne enregistrée, sans question, et prévient le syndic', async () => {
    ranger({ rc_pro: depose('a.pdf'), kbis: depose('b.pdf') })
    await ouvrir()
    await act(async () => { fireEvent.click(bouton('RC Professionnelle', '🗑️')) })
    expect(ranges()).toEqual({ kbis: depose('b.pdf') })
    expect(corps('/api/wallet-sync')).toEqual([{ docKey: 'rc_pro', hasDocument: false, expiryDate: null }])
  })

  it.each([
    ['fr', 'Dossier de conformité — Sociedade Exemplo', 'Bonjour,\n\nVeuillez trouver ci-dessous les documents de conformité de Sociedade Exemplo :\n\nExtrait Kbis / RNE : https://projet.supabase.co/b.pdf\n\nCordialement,\nSociedade Exemplo\n000 000 000'],
    ['pt', 'Dossier de conformidade: Sociedade Exemplo', /^Olá,\n\n.* Sociedade Exemplo:\n\nCertidão permanente do registo comercial: https:\/\/projet\.supabase\.co\/b\.pdf\n\nCom os melhores cumprimentos,\nSociedade Exemplo\n000 000 000$/],
  ] as const)('dossier en %s : un e-mail prêt à relire', async (langue, sujet, texte) => {
    ranger({ kbis: depose('b.pdf') })
    await ouvrir(langue)
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: 'cliente@example.com' } })
    fireEvent.click(screen.getByText(/^📧/))
    const adresse = new URL(vi.mocked(window.open).mock.calls[0][0] as string)
    expect([decodeURIComponent(adresse.pathname), decodeURIComponent(/subject=([^&]*)/.exec(adresse.search)![1])]).toEqual(['cliente@example.com', sujet])
    const message = decodeURIComponent(/body=(.*)$/.exec(adresse.search)![1])
    expect(message).toMatch(typeof texte === 'string' ? new RegExp(`^${texte.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`)}$`) : texte)
  })
})
