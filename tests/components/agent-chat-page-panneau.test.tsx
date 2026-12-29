// tests/components/agent-chat-page-panneau.test.tsx
//
// Page d'un agent IA (AgentChatPage du syndic v54, montée aussi par le BTP pro, components/dashboard/btp/agents-ia/
// AgentsIaBtp.tsx, et par le syndic français, components/syndic-dashboard/v54-fr/modules/Mod*.tsx) : « Esconder
// painel » / « Masquer le panneau » ne faisait rien, et « Procurar conversas… » n'avait pas d'état (défaut constaté le
// 06/12/2026 sur origin/main). Désormais, sur toute page qui l'utilise, le panneau des conversations se masque et se
// réaffiche, et la recherche filtre les conversations par titre ; elle n'apparaît que s'il y a des conversations à
// chercher (le BTP pro et le syndic français n'en gardent pas encore : pas de champ inerte). L'administrateur
// judiciaire a sa propre page d'agent, non touchée.

import React, { type ComponentType } from 'react'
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
import { ToastProvider } from '@/components/syndic-dashboard/v54/primitives/toast'
import { RoleProvider } from '@/components/syndic-dashboard/v54-fr/lib/role-context'
import ModFixy from '@/components/syndic-dashboard/v54-fr/modules/ModFixy'
import ModMax from '@/components/syndic-dashboard/v54-fr/modules/ModMax'
import ModLea from '@/components/syndic-dashboard/v54-fr/modules/ModLea'
import ModAlfredo from '@/components/syndic-dashboard/v54-fr/modules/ModAlfredo'
import ModTempo from '@/components/syndic-dashboard/v54-fr/modules/ModTempo'

afterEach(() => cleanup())

const CONVERSAS: AgentConversation[] = [
  { id: 'c1', title: 'Orçamento da moradia em Gaia', bucket: 'ontem' },
  { id: 'c2', title: 'Retenção para garantia', bucket: 'esta-semana' },
  { id: 'c3', title: 'Prazo de pagamento do orçamento', bucket: 'mais-antigas' },
]
const panneau = () => document.querySelector('aside')
/** Titres des conversations listées dans le panneau. */
const titres = () => [...document.querySelectorAll('aside button span')].map(s => s.textContent)
const champ = (libelle: string) => screen.queryByRole('textbox', { name: libelle })
const chercher = (libelle: string, saisie: string) => fireEvent.change(screen.getByRole('textbox', { name: libelle }), { target: { value: saisie } })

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

  it('aucune conversation gardée : pas de champ de recherche inerte, le message d’accueil reste', () => {
    render(<AgentsIaBtp agent="fixy" isPt artisanId="fiche-1" userId="societe-1" />)
    expect(champ('Procurar conversas')).toBeNull()
    expect(screen.getByText('Nenhuma conversa ainda. Inicie a primeira para começar.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Nova conversa' })).toBeInTheDocument()
  })
})

describe('agents IA du syndic français (v54-fr) — panneau des conversations', () => {
  it.each<[string, ComponentType]>([
    ['ModFixy', ModFixy],
    ['ModMax', ModMax],
    ['ModLea', ModLea],
    ['ModAlfredo', ModAlfredo],
    ['ModTempo', ModTempo],
  ])('%s : « Masquer le panneau » puis « Afficher le panneau », en français ; pas de recherche sans conversation', (_nom, Agent) => {
    render(
      <ToastProvider>
        <RoleProvider role="Direction"><Agent /></RoleProvider>
      </ToastProvider>,
    )
    const panneauFr = () => document.querySelector('aside[aria-label="Historique des conversations"]')
    expect(panneauFr()).not.toBeNull()
    expect(champ('Rechercher une conversation')).toBeNull()
    expect(screen.getByText('Aucune conversation. Lancez-en une pour commencer.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le panneau' }))
    expect(panneauFr()).toBeNull()
    // Libellé français du bouton qui réaffiche le panneau, pas celui du portugais par défaut.
    expect(screen.queryByRole('button', { name: 'Mostrar painel' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le panneau' }))
    expect(panneauFr()).not.toBeNull()
  })
})

describe('page agent avec des conversations (syndic v54) — recherche et panneau', () => {
  it('filtre par titre sans tenir compte des accents ; rubriques vides masquées ; aucun résultat dit', () => {
    render(<AgentChatPage name="Fixy" intro="Olá" conversations={CONVERSAS} />)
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

  it('masquer puis réafficher le panneau garde la recherche saisie et la liste filtrée', () => {
    render(<AgentChatPage name="Fixy" intro="Olá" conversations={CONVERSAS} />)
    chercher('Procurar conversas', 'garantia')
    fireEvent.click(screen.getByRole('button', { name: 'Esconder painel' }))
    expect(panneau()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar painel' }))
    expect(champ('Procurar conversas')).toHaveValue('garantia')
    expect(titres()).toEqual(['Retenção para garantia'])
  })
})
