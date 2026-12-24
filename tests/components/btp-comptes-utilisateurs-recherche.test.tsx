// tests/components/btp-comptes-utilisateurs-recherche.test.tsx
//
// Écran « Contas de utilizadores » / « Comptes utilisateurs » du tableau de bord BTP pro
// (components/dashboard/CompteUtilisateursSection.tsx, société BTP seulement) : le champ « Pesquisar um utilizador... »
// ne filtrait rien (défaut constaté le 06/12/2026 sur origin/main). Il filtre désormais la liste des membres par nom,
// e-mail, téléphone, catégorie professionnelle, rôle ou contrat affiché, sans tenir compte des accents ni de la casse ;
// le compte des accès en tête reste celui de toute l'équipe.
// Montage avec le vrai LanguageProvider ; réseau et Supabase simulés, données fictives.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, within } from '@testing-library/react'

vi.mock('@/lib/supabase', () => {
  const chaine: Record<string, unknown> = {}
  for (const m of ['select', 'update', 'eq', 'neq']) chaine[m] = () => chaine
  chaine.then = (resoudre: (v: unknown) => unknown) => resoudre({ data: [], error: null })
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }),
        getUser: async () => ({ data: { user: { id: 'u1' } } }),
      },
      from: () => chaine,
    },
  }
})
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { LanguageProvider } from '@/lib/i18n/context'
import CompteUtilisateursSection from '@/components/dashboard/CompteUtilisateursSection'

const membre = (id: string, nom: string, role: string, extra: Record<string, unknown> = {}) => ({
  id, email: `${id}@example.com`, full_name: nom, phone: '', role, contract_type: 'cdi', assigned_chantiers: [],
  invite_sent_at: null, accepted_at: '2026-02-01T00:00:00Z', last_login_at: '2026-11-16T10:00:00', is_active: true,
  created_at: '2026-02-01T00:00:00Z', permission_overrides: [], ...extra,
})
const MEMBROS = [
  membre('m1', 'Carlos Gerente', 'GERANT', { contract_type: null }),
  membre('m2', 'João Silva', 'CHEF_CHANTIER', { email: 'joao.silva@example.com', phone: '+351 912 345 678' }),
  membre('m3', 'Rita Sousa', 'OUVRIER', { job_title: 'Encarregado geral' }),
  membre('m4', 'Ana Costa', 'COMPTABLE'),
]

beforeEach(() => {
  delete (window as unknown as Record<string, unknown>).__team_members_cache
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (entree, init) =>
    new Response(JSON.stringify(String(entree) === '/api/pro/team' && !init?.method ? { members: MEMBROS } : {}), { status: 200 }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

async function monter(langue: 'fr' | 'pt') {
  const vue = render(
    <LanguageProvider initialLocale={langue}>
      <CompteUtilisateursSection artisan={{ id: 'art-1', user_id: 'u1' } as never} isGerant />
    </LanguageProvider>,
  )
  // Attend la liste chargée (réponse simulée de /api/pro/team), pas un délai fixe.
  await within(vue.container).findByText('Carlos Gerente')
  return vue.container
}

/** Première colonne de chaque ligne (nom du membre), ou le texte de la ligne unique d'un tableau vide. */
const lignes = (c: HTMLElement) => [...c.querySelectorAll('tbody tr')].map(tr => (tr.querySelector('td')?.textContent ?? '').trim())
/** Le champ se trouve par son nom accessible (aria-label). */
const chercher = (c: HTMLElement, saisie: string, nomDuChamp: string) => {
  fireEvent.change(within(c).getByRole('textbox', { name: nomDuChamp }), { target: { value: saisie } })
}

describe('Contas de utilizadores — recherche', () => {
  it('portugais : filtre par nom (sans accents), e-mail, téléphone, catégorie et rôle ; vide = toute l’équipe', async () => {
    const c = await monter('pt')
    const champ = 'Pesquisar um utilizador'
    // Initiales en tête de la cellule du nom.
    expect(lignes(c)).toEqual(['CGCarlos Gerente', 'JSJoão Silva', 'RSRita Sousa', 'ACAna Costa'])

    chercher(c, 'joao', champ)
    expect(lignes(c)).toEqual(['JSJoão Silva'])
    chercher(c, 'SILVA@exampl', champ)
    expect(lignes(c)).toEqual(['JSJoão Silva'])
    chercher(c, '912345', champ)
    expect(lignes(c)).toEqual(['JSJoão Silva'])
    chercher(c, 'geral', champ)
    expect(lignes(c)).toEqual(['RSRita Sousa'])
    // « Encarregado » : rôle de João (libellé portugais), catégorie professionnelle de Rita.
    chercher(c, 'encarregado', champ)
    expect(lignes(c)).toEqual(['JSJoão Silva', 'RSRita Sousa'])
    chercher(c, 'contabilista', champ)
    expect(lignes(c)).toEqual(['ACAna Costa'])
    // Contrat affiché : « Sem termo » pour les salariés, « Sócio-gerente » pour le gérant.
    chercher(c, 'sem termo', champ)
    expect(lignes(c)).toEqual(['JSJoão Silva', 'RSRita Sousa', 'ACAna Costa'])
    chercher(c, 'socio', champ)
    expect(lignes(c)).toEqual(['CGCarlos Gerente'])

    chercher(c, 'zzz', champ)
    expect(lignes(c)).toEqual(['Nenhum utilizador corresponde à pesquisa'])
    // Le compte des accès reste celui de toute l'équipe.
    expect(c.querySelector('.v5-pg-t p')?.textContent).toBe('Acessos da equipa: 4 contas ativas / 20 no máximo')

    chercher(c, '  ', champ)
    expect(lignes(c)).toHaveLength(4)
  })

  it('français : même filtre, message propre à la recherche sans résultat', async () => {
    const c = await monter('fr')
    const champ = 'Rechercher un utilisateur'
    chercher(c, 'rita', champ)
    expect(lignes(c)).toEqual(['RSRita Sousa'])
    chercher(c, 'comptable', champ)
    expect(lignes(c)).toEqual(['ACAna Costa'])
    chercher(c, 'personne', champ)
    expect(lignes(c)).toEqual(['Aucun utilisateur ne correspond à la recherche'])
  })
})
