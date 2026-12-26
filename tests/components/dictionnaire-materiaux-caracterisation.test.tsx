// Écran actuel du Dictionnaire matériaux, partagé par l'artisan et la société : comportements que ses autres essais ne
// disent pas, relevés avant de sortir la logique dans hooks/dashboard/useDictionnaireMateriaux.ts.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Dictionnaire } from '@/lib/dictionnaire-materiaux'
import { TAILLE_MAX_PHOTO } from '@/lib/dictionnaire-materiaux/ia/photos'
import { DICO_ESSAI } from '../dictionnaire-materiaux/dictionnaire-essai'

const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(32).fill(3)]).toString('base64')}`

const h = vi.hoisted(() => ({ dico: null as unknown, appel: vi.fn(), redimensionner: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'pt' }))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: h.appel }))
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: h.redimensionner }))
vi.mock('sonner', () => ({ toast: h.toast }))
vi.mock('@/lib/dictionnaire-materiaux', async (orig) => ({ ...(await orig<typeof import('@/lib/dictionnaire-materiaux')>()), dictionnairePour: () => h.dico }))

const { default: DictionnaireMateriauxSection } = await import('@/components/dashboard/DictionnaireMateriauxSection')

const VIDE = { resume: '', situations: [], etapes: [], conseils: [], attention: [], questions: [], horsCatalogue: [] }
const repondre = (analyse: object) => new Response(JSON.stringify({ analyse }), { status: 200, headers: { 'content-type': 'application/json' } })
const corpsEnvoye = (n: number) => JSON.parse(String((h.appel.mock.calls[n][1] as RequestInit).body)) as { description: string; photos: string[]; historique: { texte: string }[] }
const bouton = (name: string | RegExp) => screen.getByRole('button', { name })
const champ = () => screen.getByRole('textbox', { name: 'Descrição da situação' })
const decrire = (texte: string) => fireEvent.change(champ(), { target: { value: texte } })
const chercher = (texte: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: texte } })
const image = (nom: string) => new File([new Uint8Array([1])], nom, { type: 'image/jpeg' })

function ouvrirLIA() {
  const { container } = render(<DictionnaireMateriauxSection />)
  fireEvent.click(bouton('Descrever a situação (IA)'))
  return (...fichiers: File[]) => fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: fichiers } })
}

beforeEach(() => {
  h.dico = DICO_ESSAI
  h.appel.mockReset().mockImplementation(async () => repondre({ ...VIDE, resume: 'Resumo.' }))
  h.redimensionner.mockReset().mockResolvedValue({ dataUrl: JPEG, redimensionnee: true })
  Object.values(h.toast).forEach((f) => f.mockClear())
})

describe('Dictionnaire matériaux, écran actuel : recherche et fiches', () => {
  it('un seul type de travaux ouvert à la fois ; les catégories s’ouvrent à part', () => {
    render(<DictionnaireMateriauxSection />)
    const [fachadas, banho, silicones] = [bouton(/^🧱|Fachadas/), bouton(/Casas de banho/), bouton(/Silicones/)]
    fireEvent.click(silicones)
    fireEvent.click(fachadas)
    fireEvent.click(banho)
    expect([fachadas, banho, silicones].map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'true'])
  })

  it('montre au plus douze situations et vingt-quatre matériaux', () => {
    const [situation, materiau] = [DICO_ESSAI.situations[0], DICO_ESSAI.materiaux[0]]
    h.dico = {
      ...DICO_ESSAI,
      situations: Array.from({ length: 20 }, (_, i) => ({ ...situation, id: `s${i}`, titre: `Zorba ${i}` })),
      materiaux: Array.from({ length: 40 }, (_, i) => ({ ...materiau, id: `m${i}`, nom: `Zorba material ${i}` })),
    } satisfies Dictionnaire
    render(<DictionnaireMateriauxSection />)
    chercher('zorba')
    expect(screen.getByText('Situações · 12')).toBeInTheDocument()
    expect(screen.getByText('Materiais · 24')).toBeInTheDocument()
  })

  it('un clic sur le fond ferme toutes les fiches ; un clic dans la fiche, non', () => {
    render(<DictionnaireMateriauxSection />)
    chercher('infiltração fachada')
    fireEvent.click(bouton(/^Infiltração em fachada/))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Argamassa de reparação' }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('searchbox')).toHaveValue('infiltração fachada')
  })
})

describe('Dictionnaire matériaux, écran actuel : description à l’IA', () => {
  it('ne montre aucun matériau ni aucune fiche absents du dictionnaire', async () => {
    ouvrirLIA()
    h.appel.mockResolvedValueOnce(repondre({
      ...VIDE, resume: 'Resumo.', situations: ['inventada'],
      etapes: [{ titre: 'Inventada', materiaux: [{ id: 'cola-magica', raison: 'x' }] }, { titre: 'Reparação', materiaux: [{ id: 'argamassa-reparacao', raison: '' }, { id: 'outra', raison: '' }] }],
    }))
    decrire('Fachada com fissuras.')
    fireEvent.click(bouton('Analisar'))
    await screen.findByText('Resumo.')
    expect(screen.getByRole('heading', { level: 4, name: /^Reparação\s*1$/ })).toBeInTheDocument()
    expect(screen.queryByText(/Inventada|cola-magica|inventada|outra/)).toBeNull()
    expect(screen.queryByText('Fichas do dicionário')).toBeNull()
  })

  it('envoie au plus les huit derniers messages, le texte débarrassé de ses espaces', async () => {
    ouvrirLIA()
    for (let i = 1; i <= 6; i++) {
      decrire(`  Pergunta ${i}  `)
      fireEvent.click(bouton('Analisar'))
      await waitFor(() => expect(screen.getAllByText('Resumo.')).toHaveLength(i))
    }
    const { description, historique } = corpsEnvoye(5)
    expect(description).toBe('Pergunta 6')
    expect(historique).toHaveLength(8)
    expect(historique[0].texte).toBe('Pergunta 2')
  })

  it('Entrée seule passe à la ligne, Cmd + Entrée envoie', async () => {
    ouvrirLIA()
    decrire('Fachada com fissuras.')
    fireEvent.keyDown(champ(), { key: 'Enter' })
    expect(h.appel).not.toHaveBeenCalled()
    fireEvent.keyDown(champ(), { key: 'Enter', metaKey: true })
    await screen.findByText('Resumo.')
    expect(h.appel).toHaveBeenCalledTimes(1)
  })

  it('une photo trop lourde ou illisible est refusée avec sa raison, les suivantes restent', async () => {
    const joindre = ouvrirLIA()
    const lourde = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(TAILLE_MAX_PHOTO + 10)]).toString('base64')}`
    h.redimensionner.mockResolvedValueOnce({ dataUrl: lourde, redimensionnee: true }).mockRejectedValueOnce(new Error('illisible'))
    joindre(image('a.jpg'), image('b.jpg'), image('c.jpg'))
    expect(await screen.findByRole('img', { name: 'Foto 1' })).toBeInTheDocument()
    expect(h.toast.error.mock.calls).toEqual([['Uma das fotos é demasiado pesada.'], ['Não foi possível ler esta imagem. Use uma fotografia JPEG ou PNG.']])
    await waitFor(() => expect(bouton(/Juntar fotos \(1\/4\)/)).toBeEnabled())
  })

  it('un échec garde les photos ; « Nova conversa » efface tout, le message d’erreur aussi', async () => {
    const joindre = ouvrirLIA()
    decrire('Primeira.')
    fireEvent.click(bouton('Analisar'))
    await screen.findByText('Resumo.')
    joindre(image('a.jpg'))
    await screen.findByRole('img', { name: 'Foto 1' })
    h.appel.mockRejectedValueOnce(new Error('coupé'))
    decrire('Segunda.')
    fireEvent.click(bouton('Analisar'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Foto 1' })).toBeInTheDocument()
    fireEvent.click(bouton('Nova conversa'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
    expect(champ()).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Nova conversa' })).toBeNull()
  })
})
