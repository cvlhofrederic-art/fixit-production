// tests/components/btp-contas-ecran.test.tsx — écran « Contas » d'une société BTP (04/12/2026) : ce que voit l'employé
// (ses contas du mois, par jour ; la photo du talão), ce qu'il envoie, ce que fait le bureau (remboursement, export),
// et l'écran tant que la migration n'est pas appliquée. Serveur simulé : fetch remplacé, réponses de /api/btp/contas
// écrites ici. Données inventées.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContaEcran } from '@/lib/btp/contas'

const etat = vi.hoisted(() => ({
  locale: 'pt',
  app: false,
  // Réduction d'une photo (canvas absent de jsdom) : par défaut, image non décodée, le fichier part tel quel.
  redim: (_f: Blob): { dataUrl: string; redimensionnee: boolean; blob?: Blob } => ({ dataUrl: '', redimensionnee: false }),
  // Appels à oublierDepensesBTP : la copie en mémoire des dépenses (qui comptent les contas d'obra) est oubliée.
  depensesOubliees: 0,
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  oublierDepensesBTP: () => { etat.depensesOubliees += 1 },
  useBTPData: () => ({ items: [
    { id: 'b1f0c2d3-0000-4000-8000-000000000001', titre: 'Moradia Gaia', statut: 'En cours' },
    { id: 'b1f0c2d3-0000-4000-8000-000000000002', titre: 'Armazém Maia', statut: 'Terminé' },
  ] }),
}))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async (f: Blob) => etat.redim(f) }))
vi.mock('@/lib/app-mobile', async (io) => ({ ...(await io<typeof import('@/lib/app-mobile')>()), estAppMobile: () => etat.app }))

import { toast } from 'sonner'
import { ContasSection } from '@/components/dashboard/btp/ContasSection'

const OBRA = 'b1f0c2d3-0000-4000-8000-000000000001'

let rang = 0
const conta = (champs: Partial<ContaEcran> = {}): ContaEcran => {
  rang += 1
  return {
    id: `c0ffee00-0000-4000-8000-${String(rang).padStart(12, '0')}`, date: '2026-12-03', categorie: 'peage', valeur: 12.4,
    fournisseur: 'Brisa A1', description: null, chantierId: null, chantierTitre: null, payePar: 'societe', rembourseLe: null,
    nifEmpresa: true, nomEmploye: 'João Silva', membreId: null, propre: true, modifiable: true, retirable: true,
    fichiers: [{ id: `f${rang}`, nom: 'talao.jpg', type: 'image/jpeg', taille: 2000 }], creeLe: `2026-12-03T10:00:0${rang % 10}Z`, ...champs,
  }
}

interface Appel { methode: string; url: string; corps: FormData | Record<string, unknown> | null }
let appels: Appel[]
let mois: Record<string, unknown>
let reponseEcriture: { status: number; corps: Record<string, unknown> }
let statutMois: number

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
  etat.locale = 'pt'
  etat.app = false
  etat.redim = () => ({ dataUrl: '', redimensionnee: false })
  etat.depensesOubliees = 0
  statutMois = 200
  appels = []
  mois = {
    disponible: true, gestion: false, plafondAtteint: false,
    contas: [conta(), conta({ categorie: 'carburant', valeur: 45.9, fournisseur: 'Galp', payePar: 'employe' }), conta({ date: '2026-12-01', categorie: 'repas', valeur: 9.5, fichiers: [] })],
  }
  reponseEcriture = { status: 201, corps: {} }
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }))
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const methode = init?.method ?? 'GET'
    let corps: Appel['corps'] = null
    if (init?.body instanceof FormData) corps = init.body
    else if (typeof init?.body === 'string') corps = JSON.parse(init.body)
    appels.push({ methode, url, corps })
    // CSP de production : connect-src sans data:, fetch(data:…) échoue.
    if (url.startsWith('data:')) throw new TypeError('Failed to fetch')
    if (methode === 'POST' && url.endsWith('/fichiers')) {
      const f = (corps as FormData).get('fichier') as File
      return new Response(JSON.stringify({ fichier: { id: `f-${appels.length}`, nom: f.name, type: f.type, taille: f.size } }), { status: 201 })
    }
    if (methode !== 'GET') return new Response(JSON.stringify(reponseEcriture.corps), { status: reponseEcriture.status })
    if (url.includes('annee=')) return new Response(JSON.stringify({ disponible: true, totaux: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 120, 67.8] }), { status: 200 })
    if (statutMois !== 200) return new Response(JSON.stringify({ error: 'Too many requests, please slow down' }), { status: statutMois })
    return new Response(JSON.stringify(mois), { status: 200 })
  }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks() })

describe('Contas — o colaborador', () => {
  it('vê as suas contas do mês, por dia, com o total e o que falta reembolsar', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    expect(await screen.findByText('Galp')).toBeTruthy()
    expect(appels[0].url).toContain('/api/btp/contas?mois=2026-12')
    expect(screen.getByText(/dezembro de 2026/i)).toBeTruthy()
    // Deux jours : le 3 (2 contas) avant le 1er (1 conta).
    const jours = screen.getAllByRole('region').map(r => r.getAttribute('aria-label') ?? '')
    expect(jours).toEqual([expect.stringMatching(/3 de dezembro/), expect.stringMatching(/1 de dezembro/)])
    expect(within(screen.getAllByRole('region')[0]).getByText('Galp')).toBeTruthy()
    expect(screen.getAllByText(/67,80\s€/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/45,90\s€/).length).toBeGreaterThan(0)
    // Ni export ni archive pour un employé.
    expect(screen.queryByRole('button', { name: 'Exportar (CSV)' })).toBeNull()
    // Mois futur fermé.
    expect((screen.getByRole('button', { name: 'Mês seguinte' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('« Nova conta » : fotografia pelo telemóvel, categoria, valor à portuguesa → enviada ao servidor', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    // Câmara traseira do telemóvel, imagens apenas ; nenhum campo « colaborador » para um empregado.
    const camara = dialogo.querySelector('input[capture]') as HTMLInputElement
    expect(camara.getAttribute('capture')).toBe('environment')
    expect(camara.accept).toBe('image/*')
    expect(within(dialogo).queryByLabelText('Colaborador')).toBeNull()
    // Obras terminadas fora da lista.
    expect(within(dialogo).queryByRole('option', { name: 'Armazém Maia' })).toBeNull()

    const talao = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'talao.jpg', { type: 'image/jpeg' })
    fireEvent.change(camara, { target: { files: [talao] } })
    expect(await within(dialogo).findByAltText('talao.jpg')).toBeTruthy()
    fireEvent.click(within(dialogo).getByRole('radio', { name: /Combustível/ }))
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '45,90' } })
    fireEvent.change(within(dialogo).getByLabelText('Obra (opcional)'), { target: { value: OBRA } })
    fireEvent.click(within(dialogo).getByLabelText(/Pago pelo colaborador/))

    reponseEcriture = { status: 201, corps: { conta: conta({ categorie: 'carburant', valeur: 45.9, fournisseur: 'Repsol', chantierTitre: 'Moradia Gaia' }) } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Conta guardada.'))
    const envoi = appels.find(a => a.methode === 'POST')!
    const formulaire = envoi.corps as FormData
    expect(envoi.url).toBe('/api/btp/contas')
    expect(Object.fromEntries([...formulaire.entries()].filter(([, v]) => typeof v === 'string'))).toMatchObject({
      date: '2026-12-04', categorie: 'carburant', valeur: '45.9', chantierId: OBRA, payePar: 'employe', membreId: '',
    })
    expect((formulaire.getAll('fichier') as File[]).map(f => f.name)).toEqual(['talao.jpg'])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByText(/Repsol/)).toBeTruthy()
    // Les dépenses de l'obra (Obras, Rentabilidade, Contabilidade) seront relues : la conta y compte tout de suite.
    expect(etat.depensesOubliees).toBe(1)
  })

  it('valor ilegível : nada é enviado', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: 'doze' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Indique o valor pago (por exemplo 12,50).'))
    expect(appels.some(a => a.methode === 'POST')).toBe(false)
  })

  it('fotografia reduzida : o JPEG reduzido é enviado, sem nenhum fetch de data: (bloqueado pela CSP)', async () => {
    const reduzida = new Blob([new Uint8Array(500)], { type: 'image/jpeg' })
    etat.redim = () => ({ dataUrl: 'data:image/jpeg;base64,AAAA', redimensionnee: true, blob: reduzida })
    const enviados = await enviarFotografia(new File([new Uint8Array(5000)], 'grande.png', { type: 'image/png' }))
    expect(enviados.map(f => [f.name, f.type, f.size])).toEqual([['grande.jpg', 'image/jpeg', 500]])
    expect(appels.some(a => a.url.startsWith('data:'))).toBe(false)
  })

  it('fotografia HEIC do iPhone : convertida em JPEG, mesmo mais pesada (o servidor só aceita JPEG, PNG, WebP e PDF)', async () => {
    etat.redim = () => ({ dataUrl: 'data:image/jpeg;base64,AAAA', redimensionnee: true, blob: new Blob([new Uint8Array(900)], { type: 'image/jpeg' }) })
    const enviados = await enviarFotografia(new File([new Uint8Array(300)], 'IMG_7.heic', { type: 'image/heic' }))
    expect(enviados.map(f => [f.name, f.type, f.size])).toEqual([['IMG_7.jpg', 'image/jpeg', 900]])
  })

  it('três PDF de 4 MB : a conta parte com os dois primeiros, o terceiro a seguir (um ficheiro cheio por pedido)', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    const pdf = (nome: string) => new File([new Uint8Array(4 * 1024 * 1024)], nome, { type: 'application/pdf' })
    fireEvent.change(dialogo.querySelector('input[multiple]') as HTMLInputElement, { target: { files: [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')] } })
    expect(await within(dialogo).findByText(/c\.pdf/)).toBeTruthy()
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '10' } })
    reponseEcriture = { status: 201, corps: { conta: conta({ id: 'c0ffee00-0000-4000-8000-0000000000aa', fichiers: [] }) } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Conta guardada.'))
    const envios = appels.filter(a => a.methode === 'POST')
    expect(envios.map(a => [a.url, ((a.corps as FormData).getAll('fichier') as File[]).map(f => f.name)])).toEqual([
      ['/api/btp/contas', ['a.pdf', 'b.pdf']],
      ['/api/btp/contas/c0ffee00-0000-4000-8000-0000000000aa/fichiers', ['c.pdf']],
    ])
  })

  it('demasiados pedidos (429) : mensagem clara e « Tentar novamente »', async () => {
    statutMois = 429
    render(<ContasSection userId="fiche" authUserId="compte" />)
    expect(await screen.findByText('Demasiados pedidos: aguarde um minuto.')).toBeTruthy()
    statutMois = 200
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(await screen.findByText('Galp')).toBeTruthy()
  })
})

// Envoi d'une photo par la câmara, valeur 10 € : rend les fichiers partis au serveur.
async function enviarFotografia(fotografia: File): Promise<File[]> {
  render(<ContasSection userId="fiche" authUserId="compte" />)
  await screen.findByText('Galp')
  fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
  const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
  fireEvent.change(dialogo.querySelector('input[capture]') as HTMLInputElement, { target: { files: [fotografia] } })
  const nome = fotografia.name.replace(/\.[^.]+$/, '.jpg')
  expect(await within(dialogo).findByAltText(nome)).toBeTruthy()
  fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '10' } })
  reponseEcriture = { status: 201, corps: { conta: conta() } }
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Conta guardada.'))
  return (appels.find(a => a.methode === 'POST')!.corps as FormData).getAll('fichier') as File[]
}

describe('Contas — o escritório', () => {
  it('marca um reembolso, exporta o mês e escolhe o colaborador de uma conta', async () => {
    mois = { ...mois, gestion: true, membres: [{ id: 'a0000000-0000-4000-8000-000000000001', nom: 'Rui Costa' }] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    expect(screen.getByRole('button', { name: 'Exportar (CSV)' })).toBeTruthy()
    const [avancee] = (mois.contas as ContaEcran[]).filter(c => c.payePar === 'employe')
    reponseEcriture = { status: 200, corps: { conta: { ...avancee, rembourseLe: '2026-12-04' } } }
    fireEvent.click(screen.getByRole('button', { name: /Marcar como reembolsado/ }))
    // Conta com comprovativo : reembolso direto, sem confirmação.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Marcada como reembolsada.'))
    // Date du jour de l'écran (Lisbonne ou Paris), pas celle du serveur en UTC.
    expect(appels.find(a => a.methode === 'PATCH')?.corps).toEqual({ id: avancee.id, action: 'rembourser', date: '2026-12-04' })
    expect(await screen.findByText(/Reembolsado a/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const escolha = within(screen.getByRole('dialog')).getByLabelText('Colaborador') as HTMLSelectElement
    expect([...escolha.options].map(o => o.text)).toEqual(['Eu próprio(a)', 'Rui Costa'])
  })

  it('obras do formulário : a lista do servidor (o contabilista não tem o módulo Obras)', async () => {
    mois = { ...mois, gestion: true, membres: [], chantiers: [{ id: 'b1f0c2d3-0000-4000-8000-000000000009', nom: 'Obra do servidor' }] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const obra = within(screen.getByRole('dialog')).getByLabelText('Obra (opcional)') as HTMLSelectElement
    expect([...obra.options].map(o => o.text).filter(Boolean)).toEqual(['Sem obra', 'Obra do servidor'])
    expect([...obra.options].some(o => o.text === 'Moradia Gaia')).toBe(false)
  })

  it('na aplicação móvel : nem CSV nem ZIP (sem descarregamentos no Capacitor)', async () => {
    etat.app = true
    mois = { ...mois, gestion: true, membres: [] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    expect(screen.queryByRole('button', { name: 'Exportar (CSV)' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Descarregar o mês/ })).toBeNull()
  })

  it('conta reembolsada : nem « Apagar » nem retirar um comprovativo, mesmo para o escritório (anular primeiro o reembolso)', async () => {
    const reembolsada = conta({
      fournisseur: 'Hotel Aveiro', categorie: 'hebergement', valeur: 60, payePar: 'employe', rembourseLe: '2026-12-02',
      propre: false, retirable: false,
    })
    mois = { ...mois, gestion: true, membres: [], contas: [reembolsada] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Hotel Aveiro')
    expect(screen.getByRole('button', { name: 'Anular reembolso' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Editar/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apagar' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByRole('button', { name: /talao\.jpg/ })).toBeTruthy()
    expect(within(dialogo).queryByRole('button', { name: /^Retirar/ })).toBeNull()
    expect(within(dialogo).getByText(/os comprovativos ficam guardados/)).toBeTruthy()
  })

  it('mês passado : a nova conta propõe o último dia desse mês', async () => {
    mois = { ...mois, gestion: true, membres: [] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(await screen.findByText(/novembro de 2026/i)).toBeTruthy()
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog')
    expect((within(dialogo).getByLabelText(/Data da despesa/) as HTMLInputElement).value).toBe('2026-11-30')
  })

  it('conta guardada com a data de outro mês : o ecrã passa para esse mês (a conta não desaparece)', async () => {
    mois = { ...mois, gestion: true, membres: [] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog')
    expect((within(dialogo).getByLabelText(/Data da despesa/) as HTMLInputElement).value).toBe('2026-12-04')
    fireEvent.change(within(dialogo).getByLabelText(/Data da despesa/), { target: { value: '2026-11-15' } })
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '7,50' } })
    reponseEcriture = { status: 201, corps: { conta: conta({ date: '2026-11-15', valeur: 7.5, fournisseur: 'Parque Trindade' }) } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/novembro de 2026/i)).toBeTruthy()
    await waitFor(() => expect(appels.some(a => a.methode === 'GET' && a.url.includes('mois=2026-11'))).toBe(true))
  })

  it('base de dados por atualizar : aviso, e nenhuma conta nova possível', async () => {
    mois = { disponible: false }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    expect(await screen.findByText(/ainda não está ativado/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Nova conta/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Contas — fatura com o NIF da empresa (decisão de 06/12/2026)', () => {
  it('o formulário lembra o NIF a indicar na caixa ; desmarcada, a conta segue « sem NIF » e o aviso aparece', async () => {
    mois = { ...mois, nifSociete: '508123453' }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    expect(within(dialogo).getByText('NIF a indicar na caixa: 508 123 453')).toBeTruthy()
    const caixa = within(dialogo).getByLabelText('Fatura com o NIF da empresa') as HTMLInputElement
    expect(caixa.checked).toBe(true)
    expect(within(dialogo).queryByText(/o IVA não se recupera/)).toBeNull()
    fireEvent.click(caixa)
    expect(within(dialogo).getByText(/o IVA não se recupera/)).toBeTruthy()
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '12,40' } })
    reponseEcriture = { status: 201, corps: { conta: conta({ nifEmpresa: false }) } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Conta guardada.'))
    expect((appels.find(a => a.methode === 'POST')!.corps as FormData).get('nifEmpresa')).toBe('false')
  })

  it('caixa marcada por omissão : « true » enviado ; sem NIF conhecido, nenhum número inventado', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    expect(within(dialogo).queryByText(/NIF a indicar na caixa/)).toBeNull()
    fireEvent.change(within(dialogo).getByLabelText(/Valor pago/), { target: { value: '12,40' } })
    reponseEcriture = { status: 201, corps: { conta: conta() } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Conta guardada.'))
    expect((appels.find(a => a.methode === 'POST')!.corps as FormData).get('nifEmpresa')).toBe('true')
  })

  it('conta « sem NIF » reaberta : a caixa vem desmarcada, o aviso aparece e « false » é reenviado', async () => {
    mois = { ...mois, contas: [conta({ fournisseur: 'Café Central', categorie: 'repas', nifEmpresa: false })] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText(/Café Central/)
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialogo = screen.getByRole('dialog')
    expect((within(dialogo).getByLabelText('Fatura com o NIF da empresa') as HTMLInputElement).checked).toBe(false)
    expect(within(dialogo).getByText(/o IVA não se recupera/)).toBeTruthy()
    reponseEcriture = { status: 200, corps: { conta: conta({ fournisseur: 'Café Central', categorie: 'repas', nifEmpresa: false }) } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(appels.some(a => a.methode === 'PATCH')).toBe(true))
    expect(appels.find(a => a.methode === 'PATCH')!.corps).toMatchObject({ action: 'modifier', conta: { nifEmpresa: 'false' } })
  })

  it('refeições e transportes : o subsídio diário fica na ficha do colaborador, não numa conta', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Nova conta' })
    expect(within(dialogo).queryByText(/subsídio de refeição diário/)).toBeNull()
    fireEvent.click(within(dialogo).getByRole('radio', { name: /Refeições/ }))
    expect(within(dialogo).getByText(/subsídio de refeição diário está na ficha do colaborador/)).toBeTruthy()
    fireEvent.click(within(dialogo).getByRole('radio', { name: /Transportes/ }))
    expect(within(dialogo).getByText(/deslocação diária fixa está na ficha do colaborador/)).toBeTruthy()
    fireEvent.click(within(dialogo).getByRole('radio', { name: /Portagens/ }))
    expect(within(dialogo).queryByText(/na ficha do colaborador/)).toBeNull()
  })

  it('o escritório vê as contas sem NIF : marca na lista e contador que filtra (só quando há)', async () => {
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    expect(screen.queryByText('Sem NIF da empresa')).toBeNull()
    cleanup()
    mois = { ...mois, contas: [...(mois.contas as ContaEcran[]), conta({ fournisseur: 'Café Central', categorie: 'repas', nifEmpresa: false })] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText(/Café Central/)
    // Marca na conta e contador no resumo.
    expect(screen.getAllByText('Sem NIF da empresa')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /Só sem NIF da empresa/ }))
    expect(screen.queryByText('Galp')).toBeNull()
    expect(screen.getByText(/Café Central/)).toBeTruthy()
  })
})

describe('Contas — reembolso e confirmações (decisões de 06/12/2026)', () => {
  const RUI = 'a0000000-0000-4000-8000-000000000001'
  const campos = (dialogo: HTMLElement) => ({
    valor: within(dialogo).getByLabelText(/Valor pago/) as HTMLInputElement,
    data: within(dialogo).getByLabelText(/Data da despesa/) as HTMLInputElement,
    colaborador: within(dialogo).getByLabelText('Colaborador') as HTMLSelectElement,
    quemPagou: [...dialogo.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
  })

  it('conta reembolsada aberta : valor, data, quem pagou e colaborador bloqueados ; a reclassificação é enviada tal como está', async () => {
    const reembolsada = conta({
      fournisseur: 'Hotel Aveiro', categorie: 'hebergement', valeur: 60, date: '2026-12-02', payePar: 'employe', rembourseLe: '2026-12-02',
      membreId: RUI, nomEmploye: 'Rui Costa', propre: false, retirable: false,
    })
    mois = { ...mois, gestion: true, membres: [{ id: RUI, nom: 'Rui Costa' }], contas: [reembolsada] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Hotel Aveiro')
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialogo = screen.getByRole('dialog')
    const { valor, data, colaborador, quemPagou } = campos(dialogo)
    expect([valor.disabled, data.disabled, colaborador.disabled]).toEqual([true, true, true])
    expect(quemPagou).toHaveLength(2)
    expect(quemPagou.every(r => r.disabled)).toBe(true)
    expect(within(dialogo).getByText(/ficam bloqueados/)).toBeTruthy()
    // A categoria continua a mudar.
    fireEvent.click(within(dialogo).getByRole('radio', { name: /Portagens/ }))
    reponseEcriture = { status: 200, corps: { conta: { ...reembolsada, categorie: 'peage' } } }
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(appels.some(a => a.methode === 'PATCH')).toBe(true))
    expect(appels.find(a => a.methode === 'PATCH')?.corps).toMatchObject({
      id: reembolsada.id, action: 'modifier', conta: { categorie: 'peage', valeur: '60', date: '2026-12-02', payePar: 'employe', membreId: RUI },
    })
  })

  it('conta por reembolsar aberta : nada bloqueado', async () => {
    mois = { ...mois, gestion: true, membres: [{ id: RUI, nom: 'Rui Costa' }] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    fireEvent.click(screen.getAllByRole('button', { name: /Editar/ })[0])
    const dialogo = screen.getByRole('dialog')
    const { valor, data, colaborador, quemPagou } = campos(dialogo)
    expect([valor.disabled, data.disabled, colaborador.disabled, ...quemPagou.map(r => r.disabled)]).toEqual([false, false, false, false, false])
    expect(within(dialogo).queryByText(/ficam bloqueados/)).toBeNull()
  })

  it('reembolso de uma conta sem comprovativo : confirmado primeiro ; « Cancelar » e Échap não enviam nada', async () => {
    const semTalao = conta({ fournisseur: 'Bomba Repsol', categorie: 'carburant', valeur: 30, payePar: 'employe', fichiers: [] })
    mois = { ...mois, gestion: true, membres: [], contas: [semTalao] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Bomba Repsol')
    const marcar = () => fireEvent.click(screen.getByRole('button', { name: /Marcar como reembolsado/ }))

    marcar()
    const confirmacao = screen.getByRole('alertdialog')
    expect(within(confirmacao).getByText(/não tem comprovativo/)).toBeTruthy()
    // Foco em « Cancelar » (escolha sem efeito) ; a mensagem é lida pelos leitores de ecrã.
    expect(document.activeElement).toBe(within(confirmacao).getByRole('button', { name: 'Cancelar' }))
    expect(document.getElementById(confirmacao.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/não tem comprovativo/)
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    marcar()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(appels.filter(a => a.methode === 'PATCH')).toHaveLength(0)

    marcar()
    reponseEcriture = { status: 200, corps: { conta: { ...semTalao, rembourseLe: '2026-12-04' } } }
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reembolsar mesmo assim' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Marcada como reembolsada.'))
    expect(appels.filter(a => a.methode === 'PATCH').map(a => a.corps)).toEqual([{ id: semTalao.id, action: 'rembourser', date: '2026-12-04' }])
  })

  it('conta reembolsada noutro posto durante a edição : recusa, formulário fechado e mês relido (« Anular reembolso » aparece)', async () => {
    const porReembolsar = conta({ fournisseur: 'Hotel Aveiro', categorie: 'hebergement', valeur: 60, payePar: 'employe' })
    mois = { ...mois, gestion: true, membres: [], contas: [porReembolsar] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Hotel Aveiro')
    const leiturasDoMes = () => appels.filter(a => a.methode === 'GET' && a.url.includes('mois=')).length
    const antes = leiturasDoMes()
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText(/Valor pago/), { target: { value: '75' } })
    reponseEcriture = { status: 409, corps: { error: 'rembourse_montant_fige' } }
    mois = { ...mois, contas: [{ ...porReembolsar, rembourseLe: '2026-12-04', retirable: false }] }
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Conta já reembolsada/)))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(leiturasDoMes()).toBe(antes + 1)
    expect(await screen.findByRole('button', { name: 'Anular reembolso' })).toBeTruthy()
  })

  it('recusa sem relação com outro posto (valor recusado) : o formulário fica aberto, o mês não é relido', async () => {
    mois = { ...mois, gestion: true, membres: [] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Galp')
    const leiturasDoMes = () => appels.filter(a => a.methode === 'GET' && a.url.includes('mois=')).length
    const antes = leiturasDoMes()
    fireEvent.click(screen.getAllByRole('button', { name: /Editar/ })[0])
    reponseEcriture = { status: 400, corps: { error: 'saisie_invalide' } }
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(leiturasDoMes()).toBe(antes)
  })

  it('uma só confirmação de cada vez : « Apagar » com a do reembolso aberta substitui-a', async () => {
    const semTalao = conta({ fournisseur: 'Bomba Repsol', categorie: 'carburant', valeur: 30, payePar: 'employe', fichiers: [] })
    mois = { ...mois, gestion: true, membres: [], contas: [semTalao] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Bomba Repsol')
    fireEvent.click(screen.getByRole('button', { name: /Marcar como reembolsado/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Apagar' })[0])
    expect(screen.getAllByRole('alertdialog').map(d => d.getAttribute('aria-label'))).toEqual(['Apagar'])
    fireEvent.click(screen.getByRole('button', { name: /Marcar como reembolsado/ }))
    expect(screen.getAllByRole('alertdialog').map(d => d.getAttribute('aria-label'))).toEqual(['Marcar como reembolsado'])
  })

  it('anular o reembolso de uma conta sem comprovativo : sem confirmação', async () => {
    const semTalao = conta({ fournisseur: 'Bomba Repsol', categorie: 'carburant', payePar: 'employe', rembourseLe: '2026-12-03', fichiers: [], retirable: false })
    mois = { ...mois, gestion: true, membres: [], contas: [semTalao] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Bomba Repsol')
    reponseEcriture = { status: 200, corps: { conta: { ...semTalao, rembourseLe: null } } }
    fireEvent.click(screen.getByRole('button', { name: 'Anular reembolso' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(appels.find(a => a.methode === 'PATCH')?.corps).toEqual({ id: semTalao.id, action: 'annuler_remboursement' }))
  })

  it('apagar uma conta : confirmação ; « Cancelar » não apaga, « Apagar » sim', async () => {
    mois = { ...mois, contas: [conta({ fournisseur: 'Brisa A1' })] }
    render(<ContasSection userId="fiche" authUserId="compte" />)
    await screen.findByText('Brisa A1')
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    const confirmacao = screen.getByRole('alertdialog', { name: 'Apagar' })
    expect(within(confirmacao).getByText('Apagar esta conta e os seus comprovativos?')).toBeTruthy()
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Cancelar' }))
    expect(appels.filter(a => a.methode === 'DELETE')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Apagar' }))
    await waitFor(() => expect(appels.filter(a => a.methode === 'DELETE')).toHaveLength(1))
  })
})
