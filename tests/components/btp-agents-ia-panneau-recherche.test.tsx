// tests/components/btp-agents-ia-panneau-recherche.test.tsx
//
// Page d'un agent IA du BTP pro (components/dashboard/btp/agents-ia/AgentsIaBtp.tsx, montée sur la page agent du
// syndic v54, AgentChatPage) : « Esconder painel » / « Masquer le panneau » ne faisait rien, et « Procurar conversas… »
// n'avait pas d'état (défaut constaté le 06/12/2026 sur origin/main). Avec l'option `panneauInteractif` (BTP
// seulement), le panneau des conversations se masque et se réaffiche, et la recherche filtre les conversations par
// titre. Sans l'option (syndic v54, administrateur judiciaire) : rendu inchangé, prouvé ci-dessous et par leurs tests.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: vi.fn() }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: vi.fn(() => ({ add: vi.fn() })) }))

import AgentsIaBtp from '@/components/dashboard/btp/agents-ia/AgentsIaBtp'
import AgentChatPage, { type AgentConversation } from '@/components/syndic-dashboard/v54/primitives/agent-chat-page/AgentChatPage'

afterEach(() => cleanup())

const CONVERSAS: AgentConversation[] = [
  { id: 'c1', title: 'Orçamento da moradia em Gaia', bucket: 'ontem' },
  { id: 'c2', title: 'Retenção para garantia', bucket: 'esta-semana' },
  { id: 'c3', title: 'Prazo de pagamento do orçamento', bucket: 'mais-antigas' },
]
const panneau = () => document.querySelector('aside')
/** Titres des conversations listées dans le panneau. */
const titres = () => [...document.querySelectorAll('aside button span')].map(s => s.textContent)
const chercher = (libelle: string, saisie: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: saisie } })

describe('agents IA du BTP — panneau des conversations', () => {
  it('français : « Masquer le panneau » le masque, « Afficher le panneau » le rend, la conversation reste', () => {
    render(<AgentsIaBtp agent="max" isPt={false} artisanId="fiche-1" userId="societe-1" />)
    expect(panneau()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le panneau' }))
    expect(panneau()).toBeNull()
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeInTheDocument()
    // Le focus clavier suit : le bouton cliqué disparaît, l'autre le reçoit.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Afficher le panneau' }))
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le panneau' }))
    expect(panneau()).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Afficher le panneau' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Masquer le panneau' }))
  })

  it('portugais : « Esconder painel » puis « Mostrar painel »', () => {
    render(<AgentsIaBtp agent="fixy" isPt artisanId="fiche-1" userId="societe-1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Esconder painel' }))
    expect(panneau()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar painel' }))
    expect(panneau()).not.toBeNull()
  })
})

describe('page agent avec panneauInteractif — recherche des conversations', () => {
  it('filtre par titre sans tenir compte des accents ; rubriques vides masquées ; aucun résultat dit', () => {
    render(<AgentChatPage name="Fixy" intro="Olá" conversations={CONVERSAS} panneauInteractif />)
    expect(titres()).toEqual(CONVERSAS.map(c => c.title))
    chercher('Procurar conversas', 'ORCAMENTO')
    expect(titres()).toEqual(['Orçamento da moradia em Gaia', 'Prazo de pagamento do orçamento'])
    expect(screen.queryByText('ESTA SEMANA')).toBeNull()
    chercher('Procurar conversas', 'garantia')
    expect(titres()).toEqual(['Retenção para garantia'])
    chercher('Procurar conversas', 'licença')
    expect(titres()).toEqual([])
    expect(screen.getByText('Nenhuma conversa corresponde à pesquisa.')).toBeInTheDocument()
    chercher('Procurar conversas', '')
    expect(titres()).toHaveLength(3)
  })

  it('sans conversation : le message d’accueil du panneau reste celui d’avant', () => {
    render(<AgentChatPage name="Fixy" intro="Olá" panneauInteractif />)
    chercher('Procurar conversas', 'orçamento')
    expect(screen.getByText('Nenhuma conversa ainda. Inicie a primeira para começar.')).toBeInTheDocument()
  })
})

describe('page agent sans panneauInteractif (syndic v54, administrateur judiciaire) : inchangée', () => {
  it('le bouton de masquage et la recherche gardent leur comportement d’avant', () => {
    render(<AgentChatPage name="Fixy" intro="Olá" conversations={CONVERSAS} />)
    fireEvent.click(screen.getByRole('button', { name: 'Esconder painel' }))
    expect(panneau()).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Mostrar painel' })).toBeNull()
    chercher('Procurar conversas', 'garantia')
    expect(titres()).toEqual(CONVERSAS.map(c => c.title))
  })
})
