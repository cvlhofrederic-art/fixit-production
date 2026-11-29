// tests/components/btp-outillage-emplacements-ecran.test.tsx — écran « Ferramentas e viaturas » (28/11/2026) : onglets
// Ferramentas, Viaturas et Locais séparés, ferramentas rangées dans une viatura, pontos de obra nommés, déplacement
// d'une sélection (vers l'armazém…), et la vérification du vendredi qui compte les ferramentas de la viatura de l'obra.
// Serveur simulé : fetch remplacé, réponses de /api/btp/outillage écrites ici. Données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContexteOutillage, OutilEcran } from '@/lib/btp/outillage-regles'

const etat = vi.hoisted(() => ({ locale: 'pt' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import { OutillageSection } from '@/components/dashboard/btp/OutillageSection'
import { nomObra, triObras } from '@/components/dashboard/btp/outillage/emplacements'
import { libellesMembres } from '@/components/dashboard/btp/outillage/textes'

const VILLA = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a01'
const CARRINHA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e01'
const BERBEQUIM = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e11'
const BETONEIRA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e13'
const ESCADOTE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e14'
const MARTELO = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e15'
const AGUEDA = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f01'
const MEMBRE_ANA = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f21'
const MEMBRE_RUI = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f22'

const el = (id: string, type: 'outil' | 'vehicule', nom: string, ou: Partial<Pick<OutilEcran, 'chantierId' | 'pointId' | 'viaturaId'>>): OutilEcran => ({
  id, type, categorie: type === 'outil' ? 'main' : null, nom, reference: type === 'vehicule' ? 'AA-00-BB' : null, quantite: 1,
  chantierId: null, pointId: null, viaturaId: null, responsableId: null, ...ou, etat: 'ok', notes: null, surPlaceDepuis: '2026-11-20',
})

const contexteGerente = (): ContexteOutillage => ({
  disponible: true, gestion: true, rattachement: 'aucun', aujourdhui: '2026-11-27', vendredi: '2026-11-27',
  chantiers: [{ id: VILLA, titre: 'Moradia Gaia', adresse: 'Rua A, Gaia', etat: 'a_faire', derniere: null }],
  lieux: [{ id: VILLA, titre: 'Moradia Gaia', statut: 'En cours', client: '' }],
  points: [{ id: AGUEDA, nom: 'Armazém Águeda', adresse: 'Rua Exemplo 1, Águeda' }],
  pointsDisponibles: true,
  membres: [{ id: MEMBRE_ANA, nom: 'Ana Exemplo', poste: 'ouvrier' }, { id: MEMBRE_RUI, nom: 'Rui Exemplo', poste: 'chef_chantier' }],
  outils: [
    el(CARRINHA, 'vehicule', 'Carrinha Master', { chantierId: VILLA }),
    el(BERBEQUIM, 'outil', 'Berbequim', { viaturaId: CARRINHA }),
    el(BETONEIRA, 'outil', 'Betoneira', { chantierId: VILLA }),
    el(ESCADOTE, 'outil', 'Escadote', { pointId: AGUEDA }),
    el(MARTELO, 'outil', 'Martelo', {}),
  ],
  verifications: [],
})

let reponses: { get: ContexteOutillage; post: { status: number; corps: Record<string, unknown> } }
let envois: Array<Record<string, unknown>>

beforeEach(() => {
  etat.locale = 'pt'
  envois = []
  reponses = { get: contexteGerente(), post: { status: 200, corps: {} } }
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      envois.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify(reponses.post.corps), { status: reponses.post.status })
    }
    return new Response(JSON.stringify(reponses.get), { status: 200 })
  }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

const ouvrir = async (onglet: string) => {
  render(<OutillageSection />)
  fireEvent.click(await screen.findByRole('button', { name: onglet }))
}
const ligneDe = (texte: string) => screen.getAllByRole('row').find(r => r.textContent?.includes(texte)) as HTMLElement

describe('onglets séparés', () => {
  it('le gérant a Ferramentas, Viaturas et Locais ; l’encarregado ne les a pas', async () => {
    render(<OutillageSection />)
    for (const nom of ['Ferramentas', 'Viaturas', 'Locais']) expect(await screen.findByRole('button', { name: nom })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Inventário' })).toBeNull()
  })

  it('l’encarregado (sans gestion) ne voit ni Ferramentas, ni Viaturas, ni Locais', async () => {
    reponses.get = { ...contexteGerente(), gestion: false, rattachement: 'relie', lieux: [], points: [], pointsDisponibles: false }
    render(<OutillageSection />)
    expect(await screen.findByRole('button', { name: 'Verificação de sexta-feira' })).toBeTruthy()
    for (const nom of ['Ferramentas', 'Viaturas', 'Locais']) expect(screen.queryByRole('button', { name: nom })).toBeNull()
  })
})

describe('Ferramentas', () => {
  it('sans les viaturas ; dit où est chaque ferramenta (viatura et son obra, ponto de obra, armazém)', async () => {
    await ouvrir('Ferramentas')
    expect(screen.queryByText('Carrinha Master', { selector: 'div' })).toBeNull()
    expect(within(ligneDe('Berbequim')).getByText('🚐 Carrinha Master · Moradia Gaia')).toBeTruthy()
    expect(within(ligneDe('Escadote')).getByText('📍 Armazém Águeda')).toBeTruthy()
    expect(within(ligneDe('Martelo')).getByText('Armazém')).toBeTruthy()
  })

  it('le filtre d’une obra montre aussi les ferramentas de la viatura qui y est', async () => {
    await ouvrir('Ferramentas')
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por localização' }), { target: { value: `chantier:${VILLA}` } })
    const noms = screen.getAllByRole('row').map(r => r.textContent ?? '')
    expect(noms.some(t => t.includes('Berbequim'))).toBe(true)
    expect(noms.some(t => t.includes('Betoneira'))).toBe(true)
    expect(noms.some(t => t.includes('Escadote'))).toBe(false)
  })

  it('déjà à destination : le message le dit au lieu d’annoncer un déplacement', async () => {
    await ouvrir('Ferramentas')
    reponses.post = { status: 200, corps: { deplaces: 0 } }
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Martelo' }))
    fireEvent.click(within(screen.getByRole('region', { name: 'Deslocar a seleção' })).getByRole('button', { name: 'Deslocar' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Já estava tudo em « Armazém ».'))
  })

  it('sélectionner plusieurs ferramentas et les deslocar d’un coup vers l’armazém', async () => {
    await ouvrir('Ferramentas')
    reponses.post = { status: 200, corps: { deplaces: 2 } }
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Berbequim' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar Escadote' }))
    const barre = screen.getByRole('region', { name: 'Deslocar a seleção' })
    expect(within(barre).getByText('2 selecionados')).toBeTruthy()
    fireEvent.click(within(barre).getByRole('button', { name: 'Deslocar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toEqual({ action: 'deplacer', ids: [BERBEQUIM, ESCADOTE], chantierId: null, pointId: null, viaturaId: null })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 elementos deslocados para « Armazém ».'))
  })

  it('« Selecionar todas » puis deslocar dans un ponto de obra', async () => {
    await ouvrir('Ferramentas')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas as ferramentas mostradas' }))
    const barre = screen.getByRole('region', { name: 'Deslocar a seleção' })
    fireEvent.change(within(barre).getByRole('combobox'), { target: { value: `point:${AGUEDA}` } })
    fireEvent.click(within(barre).getByRole('button', { name: 'Deslocar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ action: 'deplacer', chantierId: null, pointId: AGUEDA, viaturaId: null })
    expect((envois[0].ids as string[]).sort()).toEqual([BERBEQUIM, BETONEIRA, ESCADOTE, MARTELO].sort())
  })

  it('modifier une ferramenta : la localização propose armazém, obras, pontos de obra et viaturas', async () => {
    await ouvrir('Ferramentas')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    const local = screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement
    expect([...local.querySelectorAll('optgroup')].map(g => g.label)).toEqual(['Obras', 'Pontos de obra', 'Viaturas'])
    fireEvent.change(local, { target: { value: `viatura:${CARRINHA}` } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ action: 'modifier', id: MARTELO, outil: { type: 'outil', chantierId: null, pointId: null, viaturaId: CARRINHA } })
  })

  it('sans la migration 20261128e : ni pontos de obra ni viaturas dans la liste des localizações', async () => {
    reponses.get = { ...contexteGerente(), pointsDisponibles: false, points: [] }
    await ouvrir('Ferramentas')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    const local = screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement
    expect([...local.querySelectorAll('optgroup')].map(g => g.label)).toEqual(['Obras'])
  })
})

describe('Localizações : obras par client, groupes vides (29/11/2026)', () => {
  it('une obra se lit par son client, dans la liste et dans la colonne Localização', async () => {
    reponses.get = { ...contexteGerente(), lieux: [{ id: VILLA, titre: 'Moradia Gaia', statut: 'En cours', client: 'Sr. Silva' }] }
    await ouvrir('Ferramentas')
    expect(within(ligneDe('Betoneira')).getByText('Sr. Silva · Moradia Gaia')).toBeTruthy()
    expect(within(ligneDe('Berbequim')).getByText('🚐 Carrinha Master · Sr. Silva · Moradia Gaia')).toBeTruthy()
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    const local = screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement
    expect([...local.options].map(o => o.text)).toContain('Sr. Silva · Moradia Gaia')
  })

  it('sans obra, ponto ni viatura : les groupes restent visibles, grisés, et disent où les créer', async () => {
    reponses.get = { ...contexteGerente(), lieux: [], points: [], outils: [el(MARTELO, 'outil', 'Martelo', {})] }
    await ouvrir('Ferramentas')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    const local = screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement
    expect([...local.querySelectorAll('optgroup')].map(g => g.label)).toEqual(['Obras', 'Pontos de obra', 'Viaturas'])
    const grises = [...local.options].filter(o => o.disabled).map(o => o.text)
    expect(grises).toEqual(['Nenhuma obra em curso: crie-a em Obras', 'Nenhum ponto de obra: crie-o em Locais', 'Nenhuma viatura: adicione-a em Viaturas'])
    // Le filtre, lui, ne montre que ce qui existe.
    const filtre = screen.getByRole('combobox', { name: 'Filtrar por localização' }) as HTMLSelectElement
    expect(filtre.querySelectorAll('optgroup')).toHaveLength(0)
  })
})

describe('Localizações : libellés, tri, viatura seule', () => {
  it('nom d’une obra : client puis titre ; titre seul s’il contient déjà le client (majuscules ignorées)', () => {
    expect(nomObra({ titre: 'Moradia Gaia', client: 'Sr. Silva' })).toBe('Sr. Silva · Moradia Gaia')
    expect(nomObra({ titre: 'Moradia sr. silva', client: 'Sr. Silva' })).toBe('Moradia sr. silva')
    expect(nomObra({ titre: 'Sr.  Silva', client: 'sr. silva' })).toBe('Sr.  Silva')
    expect(nomObra({ titre: '', client: 'Sr. Silva' })).toBe('Sr. Silva')
    expect(nomObra({ titre: '  ', client: '' })).toBe('—')
    expect(['—', 'Zé · Casa', 'Ana · Loja'].sort(triObras)).toEqual(['Ana · Loja', 'Zé · Casa', '—'])
  })

  it('obras triées par client dans la liste, une obra sans nom en dernier', async () => {
    const lieux = [
      { id: '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a09', titre: '', statut: 'En cours', client: '' },
      { id: VILLA, titre: 'Moradia Gaia', statut: 'En cours', client: 'Zé Costa' },
      { id: '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6a08', titre: 'Loja', statut: 'En cours', client: 'Ana Lopes' },
    ]
    reponses.get = { ...contexteGerente(), lieux }
    await ouvrir('Ferramentas')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    const obras = [...(screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement).querySelectorAll('optgroup')][0]
    expect([...obras.querySelectorAll('option')].map(o => o.textContent)).toEqual(['Ana Lopes · Loja', 'Zé Costa · Moradia Gaia', '—'])
  })

  it('la carte de la seule viatura : « Deslocar para » sans groupe Viaturas, pas de « Nenhuma viatura » trompeur', async () => {
    await ouvrir('Viaturas')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas (para descarregar)' }))
    const choix = within(screen.getByRole('region', { name: 'Deslocar a seleção' })).getByRole('combobox') as HTMLSelectElement
    expect([...choix.querySelectorAll('optgroup')].map(g => g.label)).not.toContain('Viaturas')
    expect([...choix.options].map(o => o.text)).not.toContain('Nenhuma viatura: adicione-a em Viaturas')
  })

  it('onglet Locais : les obras avec du matériel se lisent par leur client', async () => {
    reponses.get = { ...contexteGerente(), lieux: [{ id: VILLA, titre: 'Moradia Gaia', statut: 'En cours', client: 'Sr. Silva' }] }
    await ouvrir('Locais')
    expect(screen.getByText('Sr. Silva · Moradia Gaia')).toBeTruthy()
  })
})

describe('Viaturas', () => {
  it('chaque viatura dit où elle est et ce qu’elle contient ; descarregar tout vers l’armazém', async () => {
    await ouvrir('Viaturas')
    expect(screen.getByText('Localização: Moradia Gaia')).toBeTruthy()
    expect(screen.getByText('Ferramentas nesta viatura (1)')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar todas (para descarregar)' }))
    const barre = screen.getByRole('region', { name: 'Deslocar a seleção' })
    // Pas la viatura elle-même parmi les destinations.
    expect(within(barre).queryByRole('option', { name: /Carrinha Master/ })).toBeNull()
    fireEvent.click(within(barre).getByRole('button', { name: 'Deslocar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toEqual({ action: 'deplacer', ids: [BERBEQUIM], chantierId: null, pointId: null, viaturaId: null })
  })

  it('carregar une ferramenta dans la viatura', async () => {
    await ouvrir('Viaturas')
    fireEvent.change(screen.getByRole('combobox', { name: 'Ferramenta a carregar em Carrinha Master' }), { target: { value: MARTELO } })
    fireEvent.click(screen.getByRole('button', { name: 'Carregar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toEqual({ action: 'deplacer', ids: [MARTELO], chantierId: null, pointId: null, viaturaId: CARRINHA })
  })

  it('retirar : prévient que ses ferramentas restent là où elle est', async () => {
    await ouvrir('Viaturas')
    fireEvent.click(screen.getByRole('button', { name: 'Retirar' }))
    expect(screen.getByText(/A ferramenta que está nela fica em « Moradia Gaia »/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sim' }))
    await waitFor(() => expect(envois).toEqual([{ action: 'retirer', id: CARRINHA }]))
  })

  it('nouvelle viatura : ni catégorie ni quantité, jamais dans une autre viatura', async () => {
    await ouvrir('Viaturas')
    fireEvent.click(screen.getByRole('button', { name: '+ Adicionar viatura' }))
    expect(screen.queryByRole('combobox', { name: /Categoria/ })).toBeNull()
    const local = screen.getByRole('combobox', { name: /Localização/ }) as HTMLSelectElement
    expect([...local.querySelectorAll('optgroup')].map(g => g.label)).toEqual(['Obras', 'Pontos de obra'])
  })
})

describe('Responsável : homónimos (29/11/2026)', () => {
  const ANA_2 = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f23'
  it('nom seul s’il est unique ; nom et fonction pour des homonymes ; un numéro s’ils se confondent encore', () => {
    const libelles = libellesMembres([
      { id: 'a', nom: 'Ana Exemplo', poste: 'ouvrier' },
      { id: 'b', nom: 'ana  exemplo', poste: 'Pedreira' },
      { id: 'c', nom: 'Rui Exemplo', poste: 'chef_chantier' },
      { id: 'd', nom: 'Zé', poste: '' },
      { id: 'e', nom: 'Zé', poste: '' },
    ], true)
    expect(Object.fromEntries(libelles)).toEqual({
      a: 'Ana Exemplo (Operário)', b: 'ana exemplo (Pedreira)', c: 'Rui Exemplo', d: 'Zé (sem função, 1)', e: 'Zé (sem função, 2)',
    })
    expect(libellesMembres([{ id: 'a', nom: 'Ana', poste: 'gerant' }, { id: 'b', nom: 'Ana', poste: 'ouvrier' }], false).get('a')).toBe('Ana (Gérant / Patron)')
  })

  it('espaces et majuscules ne font pas deux libellés identiques ; une fonction « constructor » reste un texte', () => {
    const libelles = libellesMembres([
      { id: 'a', nom: 'Ana Exemplo', poste: 'Pedreiro' },
      { id: 'b', nom: 'Ana  Exemplo', poste: 'pedreiro' },
      { id: 'c', nom: 'Rui', poste: 'constructor' },
      { id: 'd', nom: 'Rui', poste: 'toString' },
    ], true)
    expect(Object.fromEntries(libelles)).toEqual({
      a: 'Ana Exemplo (Pedreiro, 1)', b: 'Ana Exemplo (pedreiro, 2)', c: 'Rui (constructor)', d: 'Rui (toString)',
    })
  })

  it('dans la liste « Responsável » et sur la carte, deux Ana se distinguent', async () => {
    const membres = [...contexteGerente().membres, { id: ANA_2, nom: 'Ana Exemplo', poste: 'Pedreira' }]
    reponses.get = { ...contexteGerente(), membres, outils: contexteGerente().outils.map(o => (o.id === CARRINHA ? { ...o, responsableId: ANA_2 } : o)) }
    await ouvrir('Viaturas')
    expect(screen.getByText('Responsável: Ana Exemplo (Pedreira)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const choix = screen.getByRole('combobox', { name: /Responsável/ }) as HTMLSelectElement
    expect([...choix.options].map(o => o.text)).toEqual(['Sem responsável', 'Ana Exemplo (Operário)', 'Rui Exemplo', 'Ana Exemplo (Pedreira)'])
  })
})

describe('Viaturas : responsável (29/11/2026)', () => {
  it('la carte dit qui est responsable ; personne par défaut', async () => {
    reponses.get = { ...contexteGerente(), outils: contexteGerente().outils.map(o => (o.id === CARRINHA ? { ...o, responsableId: MEMBRE_RUI } : o)) }
    await ouvrir('Viaturas')
    expect(screen.getByText('Responsável: Rui Exemplo')).toBeTruthy()
  })

  it('choisir le responsable dans le formulaire de la viatura : il part avec l’enregistrement', async () => {
    await ouvrir('Viaturas')
    expect(screen.getByText('Responsável: ninguém')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const choix = screen.getByRole('combobox', { name: /Responsável/ }) as HTMLSelectElement
    expect([...choix.options].map(o => o.text)).toEqual(['Sem responsável', 'Ana Exemplo', 'Rui Exemplo'])
    fireEvent.change(choix, { target: { value: MEMBRE_ANA } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ action: 'modifier', id: CARRINHA, outil: { type: 'vehicule', responsableId: MEMBRE_ANA } })
  })

  it('un responsable dont la fiche n’est plus active reste choisi tant qu’on ne le change pas', async () => {
    const PARTI = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f29'
    reponses.get = { ...contexteGerente(), outils: contexteGerente().outils.map(o => (o.id === CARRINHA ? { ...o, responsableId: PARTI } : o)) }
    await ouvrir('Viaturas')
    expect(screen.getByText('Responsável: colaborador já não ativo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect((screen.getByRole('combobox', { name: /Responsável/ }) as HTMLSelectElement).value).toBe(PARTI)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({ outil: { responsableId: PARTI } })
  })

  it('une ferramenta n’a pas de responsable dans son formulaire et n’en envoie pas', async () => {
    await ouvrir('Ferramentas')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Editar' }))
    expect(screen.queryByRole('combobox', { name: /Responsável/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect((envois[0].outil as Record<string, unknown>).responsableId).toBeUndefined()
  })
})

describe('Locais', () => {
  it('crée un ponto de obra au nom et à la morada libres', async () => {
    await ouvrir('Locais')
    reponses.post = { status: 201, corps: { point: {} } }
    fireEvent.click(screen.getByRole('button', { name: '+ Novo ponto de obra' }))
    fireEvent.change(screen.getByRole('textbox', { name: /Nome/ }), { target: { value: ' Estaleiro do Porto ' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Morada/ }), { target: { value: 'Rua X, Porto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toEqual({ action: 'creer_point', point: { nom: 'Estaleiro do Porto', adresse: 'Rua X, Porto' } })
  })

  it('compte ce qui est à chaque endroit, et apagar prévient du retour à l’armazém', async () => {
    reponses.get = { ...contexteGerente(), outils: [...contexteGerente().outils, el('7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e16', 'outil', 'Nível', { pointId: AGUEDA })] }
    await ouvrir('Locais')
    // Armazém : le martelo ; Moradia Gaia : carrinha, berbequim (dans la carrinha), betoneira.
    expect(screen.getByText('1 elemento')).toBeTruthy()
    expect(screen.getByText('3 elementos')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    expect(screen.getByText(/Apagar « Armazém Águeda »\? Os 2 elementos que lá estão voltam para o Armazém\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => expect(envois).toEqual([{ action: 'supprimer_point', id: AGUEDA }]))
  })

  it('sans la migration 20261128e : le dit, sans bouton de création', async () => {
    reponses.get = { ...contexteGerente(), pointsDisponibles: false, points: [] }
    await ouvrir('Locais')
    expect(screen.getByText(/migração de 28\/11\/2026/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+ Novo ponto de obra' })).toBeNull()
  })
})

describe('Verificação de sexta : la viatura de l’obra et ses ferramentas', () => {
  it('chaque ferramenta dit dans quelle viatura elle est, et part avec la vérification', async () => {
    reponses.get = { ...contexteGerente(), outils: contexteGerente().outils.filter(o => o.id !== ESCADOTE && o.id !== MARTELO) }
    reponses.post = { status: 201, corps: { verification: null } }
    render(<OutillageSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Verificar agora' }))
    expect(screen.getByText('Na viatura Carrinha Master')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar tudo presente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Validar a verificação' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect((envois[0].lignes as Array<{ outilId: string }>).map(l => l.outilId).sort()).toEqual([BERBEQUIM, BETONEIRA, CARRINHA].sort())
  })
})
