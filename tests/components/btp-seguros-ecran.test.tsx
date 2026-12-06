// tests/components/btp-seguros-ecran.test.tsx — écran « Seguros » (société BTP, 04/12/2026) : les deux boutons
// Viaturas / Empresa, l'état de chaque assurance, l'alerte en tête, le formulaire, « Renovar », la lecture seule.
// Serveur simulé : fetch remplacé, réponses de /api/btp/seguros écrites ici. Données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ContexteSeguros } from '@/lib/btp/seguros-regles'

const etat = vi.hoisted(() => ({ locale: 'pt' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import { SegurosSection } from '@/components/dashboard/btp/SegurosSection'
import { AUTRE_VIATURA, brouillonDe, lireMontant, versSaisie } from '@/components/dashboard/btp/seguros/FormulaireSeguro'

const CARRINHA = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e01'
const CAMIAO = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e02'

const contexte = (autres: Partial<ContexteSeguros> = {}): ContexteSeguros => ({
  disponible: true, gestion: true, aujourdhui: '2026-12-04',
  viaturas: [
    { id: CARRINHA, nom: 'Carrinha Renault', reference: 'AA-00-BB', retiree: false },
    { id: CAMIAO, nom: 'Camião Iveco', reference: 'CC-11-DD', retiree: false },
  ],
  seguros: [
    { id: 's1', categorie: 'vehicule', viaturaId: CARRINHA, objet: null, typeAssurance: 'tiers', assureur: 'Fidelidade', numeroPolice: 'AU-1', dateDebut: null, echeance: '2026-12-20', prime: 412.5, periodicite: 'annuelle', intermediaire: null, notes: null, renouveleLe: null },
    { id: 's2', categorie: 'vehicule', viaturaId: null, objet: 'Kangoo EE-22-FF', typeAssurance: 'tiers', assureur: 'Zurich', numeroPolice: null, dateDebut: null, echeance: '2026-11-30', prime: null, periodicite: 'annuelle', intermediaire: null, notes: null, renouveleLe: null },
    { id: 's3', categorie: 'societe', viaturaId: null, objet: null, typeAssurance: 'accidents_travail', assureur: 'Allianz', numeroPolice: null, dateDebut: null, echeance: '2027-06-30', prime: 150, periodicite: 'mensuelle', intermediaire: 'Mediador Exemplo', notes: null, renouveleLe: null },
  ],
  ...autres,
})

let reponses: { get: ContexteSeguros | { status: number; error: string }; post: { status: number; corps: Record<string, unknown> } }
let envois: Array<Record<string, unknown>>

/** Serveur simulé : garde chaque POST et répond `reponses.post` ; au GET, le contexte ou le refus de `reponses.get`. */
function repondre(init?: RequestInit): Response {
  if (init?.method === 'POST') {
    envois.push(JSON.parse(String(init.body)))
    return Response.json(reponses.post.corps, { status: reponses.post.status })
  }
  const { get } = reponses
  return 'error' in get ? Response.json({ error: get.error }, { status: get.status }) : Response.json(get)
}

beforeEach(() => {
  etat.locale = 'pt'
  envois = []
  reponses = { get: contexte(), post: { status: 200, corps: {} } }
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => repondre(init)))
})
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

/** La carte d'une viatura, une fois l'écran chargé. */
const carte = (id: string) => waitFor(() => {
  const element = document.querySelector(`[data-viatura="${id}"]`)
  expect(element).not.toBeNull()
  return element as HTMLElement
})

describe('Seguros — os dois botões', () => {
  it('abre em Viaturas: cada viatura com os seus seguros, a viatura sem seguro assinalada, as outras viaturas à parte', async () => {
    render(<SegurosSection />)
    // Le titre est là dès le chargement : on attend les boutons, rendus une fois la liste reçue.
    expect(screen.getByRole('heading', { name: 'Seguros' })).toBeTruthy()
    const viaturas = await screen.findByRole('button', { name: /Viaturas/ })
    expect(viaturas.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /Empresa/ }).getAttribute('aria-pressed')).toBe('false')

    const carrinha = document.querySelector(`[data-viatura="${CARRINHA}"]`) as HTMLElement
    expect(within(carrinha).getByText('Carrinha Renault · AA-00-BB')).toBeTruthy()
    expect(within(carrinha).getByText('A renovar')).toBeTruthy()
    expect(within(carrinha).getByText('20/12/2026')).toBeTruthy()
    expect(within(carrinha).getByText('(daqui a 16 dias)')).toBeTruthy()
    const camiao = document.querySelector(`[data-viatura="${CAMIAO}"]`) as HTMLElement
    expect(within(camiao).getByText('Sem seguro registado')).toBeTruthy()
    expect(screen.getByText('Outras viaturas')).toBeTruthy()
    expect(screen.getByText('Kangoo EE-22-FF')).toBeTruthy()
    expect(screen.getByText('Vencido')).toBeTruthy()
    expect(screen.queryByText(/Acidentes de trabalho/)).toBeNull()
  })

  it('alerta em cima: vencidos, a renovar, viaturas sem seguro, e o custo anual', async () => {
    render(<SegurosSection />)
    const alerta = await screen.findByRole('status')
    expect(alerta.textContent).toContain('1 seguro vencido')
    expect(alerta.textContent).toContain('1 a renovar nos próximos 30 dias')
    expect(alerta.textContent).toContain('1 viatura sem seguro registado')
    // 412,50 € por ano + 150 € por mês = 2212,50 € por ano (pt-PT não agrupa os milhares abaixo de 10 000).
    expect(alerta.textContent?.replaceAll(/\s/g, ' ')).toMatch(/Custo anual dos seguros em vigor: 2.?212,50 €/)
  })

  it('« Empresa » mostra só os seguros da empresa', async () => {
    render(<SegurosSection />)
    fireEvent.click(await screen.findByRole('button', { name: /Empresa/ }))
    expect(screen.getByRole('button', { name: /Empresa/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Acidentes de trabalho')).toBeTruthy()
    expect(screen.getByText(/150,00 € \/ mês/)).toBeTruthy()
    expect(screen.getByText(/Mediador: Mediador Exemplo/)).toBeTruthy()
    expect(screen.getByText('Em dia')).toBeTruthy()
    expect(screen.queryByText('Carrinha Renault · AA-00-BB')).toBeNull()
    expect(screen.getByRole('button', { name: '+ Adicionar seguro da empresa' })).toBeTruthy()
  })

  it('em francês : Véhicules et Société', async () => {
    etat.locale = 'fr'
    render(<SegurosSection />)
    expect(screen.getByRole('heading', { name: 'Assurances' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: /Véhicules/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Société/ })).toBeTruthy()
    expect(screen.getByText('Aucune assurance enregistrée')).toBeTruthy()
  })
})

describe('Seguros — registar e renovar', () => {
  it('« + Seguro » na carta da viatura: o formulário já tem a viatura, e envia o seguro', async () => {
    render(<SegurosSection />)
    const camiao = await carte(CAMIAO)
    fireEvent.click(within(camiao).getByRole('button', { name: '+ Seguro' }))
    expect(screen.getByText('Novo seguro de viatura')).toBeTruthy()
    expect((screen.getByRole('combobox', { name: /Viatura/ }) as HTMLSelectElement).value).toBe(CAMIAO)

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(toast.error).toHaveBeenCalledWith('Indique a seguradora.')
    expect(envois).toEqual([])

    fireEvent.change(screen.getByRole('textbox', { name: /Seguradora/ }), { target: { value: 'Tranquilidade' } })
    fireEvent.change(screen.getByLabelText(/Data de renovação/), { target: { value: '2027-12-01' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Prémio/ }), { target: { value: '980,40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(envois[0]).toMatchObject({
      action: 'creer',
      seguro: { categorie: 'vehicule', viaturaId: CAMIAO, objet: null, typeAssurance: 'tiers', assureur: 'Tranquilidade', echeance: '2027-12-01', prime: 980.4, periodicite: 'annuelle' },
    })
    await waitFor(() => expect(screen.queryByText('Novo seguro de viatura')).toBeNull())
  })

  it('« Renovar » propõe a data seguinte (mais um ano) e o prémio atual', async () => {
    render(<SegurosSection />)
    const carrinha = await carte(CARRINHA)
    fireEvent.click(within(carrinha).getByRole('button', { name: 'Renovar' }))
    expect((within(carrinha).getByLabelText('Nova data de renovação') as HTMLInputElement).value).toBe('2027-12-20')
    expect((within(carrinha).getByRole('textbox', { name: 'Prémio (€)' }) as HTMLInputElement).value).toBe('412,50')
    fireEvent.change(within(carrinha).getByRole('textbox', { name: 'Prémio (€)' }), { target: { value: '430' } })
    fireEvent.click(within(carrinha).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(envois).toEqual([{ action: 'renouveler', id: 's1', echeance: '2027-12-20', prime: 430 }]))
    expect(toast.success).toHaveBeenCalledWith('Seguro renovado até 20/12/2027.')
  })

  it('« Renovar » de um seguro pago ao mês propõe o ano seguinte, não o mês seguinte; prémio desmedido recusado no ecrã', async () => {
    render(<SegurosSection />)
    fireEvent.click(await screen.findByRole('button', { name: /Empresa/ }))
    const linha = document.querySelector('[data-seguro="s3"]') as HTMLElement
    fireEvent.click(within(linha).getByRole('button', { name: 'Renovar' }))
    expect((within(linha).getByLabelText('Nova data de renovação') as HTMLInputElement).value).toBe('2028-06-30')
    fireEvent.change(within(linha).getByRole('textbox', { name: 'Prémio (€)' }), { target: { value: '10000000' } })
    fireEvent.click(within(linha).getByRole('button', { name: 'Confirmar' }))
    expect(toast.error).toHaveBeenCalledWith('Valor do prémio inválido (ex.: 350,00).')
    expect(envois).toEqual([])
  })

  it('« Renovar » de um seguro vencido propõe uma data futura', async () => {
    render(<SegurosSection />)
    await carte(CARRINHA)
    const linha = document.querySelector('[data-seguro="s2"]') as HTMLElement
    fireEvent.click(within(linha).getByRole('button', { name: 'Renovar' }))
    expect((within(linha).getByLabelText('Nova data de renovação') as HTMLInputElement).value).toBe('2027-11-30')
  })

  it('viatura citada mas ausente da lista (inventário ilegível): « Editar » não mostra outra viatura', async () => {
    reponses.get = contexte({ viaturas: [] })
    render(<SegurosSection />)
    const linha = await waitFor(() => {
      const element = document.querySelector('[data-seguro="s1"]')
      expect(element).not.toBeNull()
      return element as HTMLElement
    })
    fireEvent.click(within(linha).getByRole('button', { name: 'Editar' }))
    const lista = screen.getByRole('combobox', { name: /Viatura/ }) as HTMLSelectElement
    expect(lista.value).toBe(CARRINHA)
    expect(lista.selectedOptions[0].textContent).toBe('Viatura registada (nome indisponível)')
  })

  it('« Apagar » pede confirmação', async () => {
    render(<SegurosSection />)
    fireEvent.click(await screen.findByRole('button', { name: /Empresa/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    expect(screen.getByText('Apagar este seguro da lista?')).toBeTruthy()
    expect(envois).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Sim' }))
    await waitFor(() => expect(envois).toEqual([{ action: 'supprimer', id: 's3' }]))
  })

  it('gravado, mas a lista não recarrega: o ecrã avisa e permite tentar de novo', async () => {
    render(<SegurosSection />)
    fireEvent.click(await screen.findByRole('button', { name: /Empresa/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Apagar' }))
    reponses.get = { status: 500, error: 'erreur' }
    fireEvent.click(screen.getByRole('button', { name: 'Sim' }))
    expect(await screen.findByText('Não foi possível atualizar a lista: pode estar desatualizada.')).toBeTruthy()
    // A lista anterior continua à vista.
    expect(screen.getByText('Acidentes de trabalho')).toBeTruthy()
    reponses.get = contexte({ seguros: contexte().seguros.filter(s => s.id !== 's3') })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(screen.queryByText('Não foi possível atualizar a lista: pode estar desatualizada.')).toBeNull())
    expect(screen.queryByText('Acidentes de trabalho')).toBeNull()
  })

  it('em consulta (contabilista): nenhum botão de alteração', async () => {
    reponses.get = contexte({ gestion: false })
    render(<SegurosSection />)
    expect(await screen.findByText(/Consulta apenas/)).toBeTruthy()
    for (const nome of ['Renovar', 'Editar', 'Apagar', '+ Seguro', '+ Adicionar seguro de viatura']) {
      expect(screen.queryByRole('button', { name: nome })).toBeNull()
    }
  })

  it('sem a migração, o ecrã diz e não mostra nada; sem acesso, também', async () => {
    reponses.get = contexte({ disponible: false, seguros: [], viaturas: [] })
    const { unmount } = render(<SegurosSection />)
    expect(await screen.findByText('Disponível após a atualização da base de dados (migração de 04/12/2026).')).toBeTruthy()
    unmount()
    reponses.get = { status: 403, error: 'acces_refuse' }
    render(<SegurosSection />)
    expect(await screen.findByText('Não tem acesso a este módulo. Peça acesso ao seu gerente.')).toBeTruthy()
  })
})

describe('formulário — regras puras', () => {
  it('lireMontant: vírgula ou ponto, espaços e € tolerados', () => {
    expect(lireMontant('')).toBeNull()
    expect(lireMontant('980,40')).toBe(980.4)
    expect(lireMontant(' 1 200.5 € ')).toBe(1200.5)
    expect(lireMontant('1.200,50')).toBeNaN()
    expect(lireMontant('12,345')).toBeNaN()
    expect(lireMontant('-3')).toBeNaN()
  })

  it('versSaisie: outra viatura escrita por extenso; a empresa nunca leva viatura', () => {
    const b = { ...brouillonDe('vehicule', null), assureur: 'Zurich', echeance: '2027-01-01' }
    expect(versSaisie('vehicule', b)).toEqual({ refus: 'viatura' })
    expect(versSaisie('vehicule', { ...b, viatura: AUTRE_VIATURA })).toEqual({ refus: 'viatura' })
    const autre = versSaisie('vehicule', { ...b, viatura: AUTRE_VIATURA, objet: 'Kangoo EE-22-FF' })
    expect(autre).toMatchObject({ saisie: { viaturaId: null, objet: 'Kangoo EE-22-FF' } })
    // Uma viatura do inventário: o texto livre que ficou no campo não é enviado.
    expect(versSaisie('vehicule', { ...b, viatura: CARRINHA, objet: 'esquecido' })).toMatchObject({ saisie: { viaturaId: CARRINHA, objet: null } })
    const empresa = versSaisie('societe', { ...brouillonDe('societe', null), viatura: CARRINHA, assureur: 'Allianz', echeance: '2027-01-01' })
    expect(empresa).toMatchObject({ saisie: { categorie: 'societe', viaturaId: null, typeAssurance: 'accidents_travail' } })
    expect(versSaisie('societe', { ...brouillonDe('societe', null), assureur: 'Allianz', echeance: '2027-01-01', dateDebut: '2027-02-01' })).toEqual({ refus: 'dates' })
    expect(versSaisie('societe', { ...brouillonDe('societe', null), assureur: 'Allianz', echeance: '' })).toEqual({ refus: 'echeance' })
    expect(versSaisie('societe', { ...brouillonDe('societe', null), assureur: 'Allianz', echeance: '2027-01-01', prime: 'abc' })).toEqual({ refus: 'prime' })
    // Outro motivo de recusa (tipo que não é da empresa): mensagem geral, e não « Indique a seguradora ».
    expect(versSaisie('societe', { ...brouillonDe('societe', null), assureur: 'Allianz', echeance: '2027-01-01', typeAssurance: 'tiers' })).toEqual({ refus: 'saisie' })
  })
})
