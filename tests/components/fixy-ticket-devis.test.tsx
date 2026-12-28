/**
 * Ticket de caisse scanné avec Fixy (défaut trouvé le 28/12/2026) : Fixy annonçait les articles prêts dans les devis et
 * les rangeait dans le navigateur, sous une clé qu'aucun écran ne lisait. Société BTP : ils ouvrent un nouveau devis,
 * dans le tableau des matériaux, et la fenêtre du scan suit la langue de l'écran, refus du serveur compris.
 * Artisan : comportement d'origine gardé (règle artisan / BTP), le même défaut y reste, signalé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', reponse: (): Response => new Response('{}') }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
}))
vi.mock('sonner', async () => (await import('@/tests/helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (url: string) => (url.includes('/api/receipt-scan') ? etat.reponse() : new Response('{"clients":[]}', { status: 200 }))),
}))

import AiChatBot from '@/components/chat/AiChatBot'
import { OrgRoleProvider } from '@/lib/hooks/useOrgRoleContext'

const TICKET = {
  store: 'Matériaux du Banc', date: '2026-12-28', totalTTC: 106.7, confidence: 'haute',
  lines: [
    { name: 'Ciment', qty: 3, unit: 'sac', unitPrice: 10, totalPrice: 30 },
    { name: 'Membrane', qty: 12.5, unit: 'm²', unitPrice: 4, totalPrice: 50 },
    { name: 'Primaire', qty: 2, unit: 'l', unitPrice: 8, totalPrice: 16 },
    { name: 'Vis', qty: 2, unit: 'bte', unitPrice: 5.35, totalPrice: 10.7 },
  ],
}
const MOTS = {
  fr: { bulle: 'Fixy — votre assistant', scanner: 'Scanner un ticket de caisse', ajouter: 'Injecter 4 articles dans le devis', suite: /Un nouveau devis s'ouvre avec ces articles/ },
  pt: { bulle: 'Fixy, o seu assistente', scanner: 'Digitalizar um talão de compra', ajouter: 'Adicionar 4 artigos ao orçamento', suite: /Vai abrir-se um novo orçamento com estes artigos/ },
}
const CLE_D_ORIGINE = 'fixit_receipt_pending_fiche'
const json = (corps: unknown, status = 200) => () => new Response(JSON.stringify(corps), { status })

/** Ouvre Fixy, puis la fenêtre du scan, et y dépose une photo ; rend le rappel qui ouvre un devis. */
async function scanner(orgRole: 'pro_societe' | 'artisan', locale: 'fr' | 'pt') {
  etat.locale = locale
  const onCreateDevis = vi.fn()
  const { container } = render(
    <OrgRoleProvider orgRole={orgRole}>
      <AiChatBot
        artisan={{ id: 'fiche', company_name: 'Exemple' } as never} bookings={[]} services={[]} availability={[]} dayServices={{}} absences={[]}
        onCreateRdv={vi.fn()} onCreateDevis={onCreateDevis} onNavigate={vi.fn()}
      />
    </OrgRoleProvider>,
  )
  fireEvent.keyDown(await screen.findByTitle(MOTS[locale].bulle), { key: 'Enter' })
  fireEvent.click(screen.getByTitle(MOTS[locale].scanner))
  const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'ticket.jpg', { type: 'image/jpeg' })
  fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [photo] } })
  return onCreateDevis
}

beforeEach(() => {
  localStorage.clear()
  etat.reponse = json({ result: TICKET })
  vi.stubGlobal('fetch', vi.fn(async () => etat.reponse()))
  // jsdom n'a pas scrollIntoView (fil des messages de Fixy).
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Société BTP', () => {
  it.each([['fr', 20], ['pt', 23]] as const)('%s : les articles ouvrent un nouveau devis, aux matériaux, au prix montré dans la fenêtre', async (locale, tvaRate) => {
    const onCreateDevis = await scanner('pro_societe', locale)
    fireEvent.click(await screen.findByRole('button', { name: MOTS[locale].ajouter }))

    // Unités du formulaire : m² et l y sont m2 et L ; une unité qu'il ne connaît pas (boîte) devient « u ».
    const ligne = (id: number, description: string, qty: number, unit: string, priceHT: number, totalHT: number) =>
      ({ id, description, qty, unit, priceHT, tvaRate, totalHT, memePrixSansTva: true })
    expect(onCreateDevis.mock.calls).toEqual([[{
      docType: 'devis',
      materialLines: [
        ligne(1, 'Ciment', 3, 'sac', 11.5, 34.5), ligne(2, 'Membrane', 12.5, 'm2', 4.6, 57.5),
        ligne(3, 'Primaire', 2, 'L', 9.2, 18.4), ligne(4, 'Vis', 2, 'u', 6.15, 12.3),
      ],
    }]])
    expect(screen.getByText(MOTS[locale].suite)).toBeInTheDocument()
    expect(localStorage.getItem(CLE_D_ORIGINE)).toBeNull()
    // Fixy laisse voir le devis.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 })
  })

  it('en portugais, plus un mot de français dans la fenêtre', async () => {
    await scanner('pro_societe', 'pt')
    const fenetre = (await screen.findByText('Digitalizar talão de compra')).closest<HTMLElement>('.fixed') as HTMLElement
    await within(fenetre).findByRole('button', { name: MOTS.pt.ajouter })
    for (const texte of ['Fiabilidade alta', 'Margem de revenda', 'Desmarcar tudo', '4/4 artigos', 'Preço de compra', 'Preço de revenda (+15%)', 'Margem bruta', '3 saco x 10.00 EUR']) {
      expect(within(fenetre).getByText(texte)).toBeInTheDocument()
    }
    expect(fenetre.textContent).not.toMatch(/ticket|article|prix|marge\b|confiance|sélectionner|\bsac\b/i)
  })

  it.each([
    ['fr', json({ error: 'Unauthorized' }, 401), 'Votre session a expiré. Reconnectez-vous.'],
    ['pt', json({ error: 'Too many requests. Please wait before retrying.' }, 429), 'Demasiados pedidos. Aguarde um minuto e tente novamente.'],
    ['pt', json({ error: 'Une erreur interne est survenue' }, 500), 'Não foi possível ler o talão. Verifique a ligação e tente novamente.'],
    ['fr', () => { throw new TypeError('Failed to fetch') }, 'Lecture du ticket impossible. Vérifiez votre connexion, puis réessayez.'],
    // Lecture en panne : ticket vide et une erreur ; ticket illisible : ticket vide, sans erreur.
    ['pt', json({ result: { ...TICKET, lines: [] }, error: 'Analyse vision échouée' }), 'Análise indisponível de momento. Tente novamente mais tarde.'],
    ['pt', json({ result: { ...TICKET, lines: [] } }), 'Nenhum artigo encontrado no talão. Tente com uma fotografia mais nítida.'],
  ] as const)('%s : un refus se dit dans la langue de l’écran (%#)', async (locale, reponse, attendu) => {
    etat.reponse = reponse
    const onCreateDevis = await scanner('pro_societe', locale)
    expect(await screen.findByText(attendu)).toBeInTheDocument()
    expect(onCreateDevis).not.toHaveBeenCalled()
  })
})

describe('Artisan : comportement d’origine', () => {
  it('fenêtre en français, articles rangés dans le navigateur, aucun devis ouvert', async () => {
    const onCreateDevis = await scanner('artisan', 'pt')
    expect(screen.getByText('Scanner ticket de caisse')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: MOTS.fr.ajouter }))
    expect(screen.getByText(/Os 4 artigos foram preparados\. Encontra-os no separador Orçamentos\./)).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(CLE_D_ORIGINE) ?? '[]')).toHaveLength(1)
    expect(onCreateDevis).not.toHaveBeenCalled()
  })

  it('refus : le message du serveur, tel quel', async () => {
    etat.reponse = json({ error: 'Unauthorized' }, 401)
    await scanner('artisan', 'fr')
    expect(await screen.findByText('Unauthorized')).toBeInTheDocument()
  })
})
