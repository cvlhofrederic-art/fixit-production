// Fixy (components/chat/AiChatBot.tsx), réponse qui mêle des actions faites et une action à confirmer. Relevé du
// 23/12/2026 : « ferme le samedi et supprime le débouchage » fermait bien le samedi, mais la question empêchait la page de
// relire ses données : l'agenda montrait encore l'ancien horaire, même après « Annuler ».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ reponse: {} as Record<string, unknown>, locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle, locale: etat.locale }),
  useLocale: () => etat.locale,
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', () => ({
  fetchAuthentifie: vi.fn(async (url: string) => Response.json(url.startsWith('/api/fixy-ai') ? etat.reponse : { clients: [] })),
}))
vi.mock('@/lib/supabase-server', () => ({ supabaseAdmin: {} }))

import type { ComponentProps } from 'react'
import { TOOLS } from '@/app/api/fixy-ai/tools'
import AiChatBot from '@/components/chat/AiChatBot'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { Artisan } from '@/lib/types'

const SAMEDI_FERME = { tool: 'set_day_availability', result: 'success', detail: '' }
const PRIX_REFUSE = { tool: 'update_service', result: 'error', detail: '' }
const A_CONFIRMER = { tool: 'delete_service', params: {}, description: 'Supprimer le motif « Débouchage »', confirm_token: 'jeton' }

const onDataRefresh = vi.fn()
type Reservation = ComponentProps<typeof AiChatBot>['bookings'][number]

async function ouvrirFixy(bookings: Reservation[] = []) {
  const { container } = render(
    <AiChatBot
      artisan={{ id: 'art-fixy-confirmation', company_name: 'Jardins Exemple' } as unknown as Artisan}
      bookings={bookings} services={[]} availability={[]} dayServices={{}} absences={[]}
      onCreateRdv={vi.fn()} onCreateDevis={vi.fn()} onNavigate={vi.fn()} onDataRefresh={onDataRefresh}
    />,
  )
  await waitFor(() => expect(container.querySelector('[data-fixy-bulle]')).not.toBeNull())
  fireEvent.keyDown(container.querySelector('[data-fixy-bulle]')!, { key: 'Enter' })
}

async function dire(message: string, reponse: Record<string, unknown>) {
  etat.reponse = { success: true, ...reponse }
  const champ = screen.getByLabelText(/^(Message pour l'assistant|Mensagem para o assistente) IA$/)
  fireEvent.change(champ, { target: { value: message } })
  fireEvent.submit(champ.closest('form')!)
  await screen.findByText(String(reponse.response))
}

/** Dernière demande envoyée à la route de Fixy. */
function demandeEnvoyee(): { conversation_history: Array<{ role: string; content: string }>; context: { bookings: Array<Record<string, unknown>> } } {
  const [, options] = vi.mocked(fetchAuthentifie).mock.calls.filter(([url]) => url === '/api/fixy-ai').at(-1)!
  return JSON.parse(String((options as RequestInit).body))
}

beforeEach(() => {
  localStorage.clear()
  etat.locale = 'fr'
  onDataRefresh.mockClear()
  vi.mocked(fetchAuthentifie).mockClear()
  Element.prototype.scrollIntoView = vi.fn() // absent de jsdom (défilement du fil de messages)
})
afterEach(cleanup)

describe('Fixy : une action faite et une autre à confirmer', () => {
  it('la page relit ses données tout de suite, sans attendre la réponse à la question', async () => {
    await ouvrirFixy()
    await dire('ferme le samedi et supprime le débouchage', {
      response: 'Samedi fermé. Je supprime le débouchage ?', actions_executed: [SAMEDI_FERME],
      client_actions: [{ type: 'refresh_data' }], pending_confirmation: A_CONFIRMER,
    })
    expect(screen.getByRole('button', { name: '✓ Confirmer' })).toBeInTheDocument()
    expect(onDataRefresh).toHaveBeenCalledTimes(1)
  })

  it('rien de fait encore : rien à relire', async () => {
    await ouvrirFixy()
    await dire('supprime le débouchage', {
      response: 'Je supprime le débouchage ?', actions_executed: [], client_actions: [], pending_confirmation: A_CONFIRMER,
    })
    expect(onDataRefresh).not.toHaveBeenCalled()
  })

  // Une prestation supprimée sur le téléphone restait affichée ici, et Fixy la disait introuvable à chaque essai.
  it.each([
    ['supprimée ailleurs entre-temps', 'Service introuvable.', 1],
    ['base en panne', 'Erreur : statement timeout', 0],
  ])('confirmée, mais %s : relectures de la page', async (_cas, detail, relectures) => {
    await ouvrirFixy()
    await dire('supprime le débouchage', {
      response: 'Je supprime le débouchage ?', actions_executed: [], client_actions: [], pending_confirmation: A_CONFIRMER,
    })
    etat.reponse = { success: false, detail }
    fireEvent.click(screen.getByRole('button', { name: '✓ Confirmer' }))
    await screen.findByText(`❌ ${detail}`)
    expect(onDataRefresh).toHaveBeenCalledTimes(relectures)
  })
})

// « Réessaie » refaisait aussi ce qui avait abouti : la phrase d'échec, seule gardée, ne dit pas quoi.
describe('Fixy : ce que le modèle sait de sa réponse précédente', () => {
  const ECHEC = '❌ Ce qui est marqué ✗ n’a pas abouti.'

  it('après un échec : ce qui a abouti et ce qui a échoué, sans rien ajouter à l’écran', async () => {
    await ouvrirFixy()
    await dire('ferme le samedi et mets la plomberie à 80 €', { response: ECHEC, actions_executed: [SAMEDI_FERME, PRIX_REFUSE] })
    await dire('réessaie', { response: 'Prix changé ✅', actions_executed: [] })

    expect(demandeEnvoyee().conversation_history.map(m => m.content)).toEqual([
      'ferme le samedi et mets la plomberie à 80 €',
      `${ECHEC} (✓ set_day_availability, ✗ update_service)`,
      'réessaie',
    ])
    expect(screen.queryByText(/set_day_availability/)).toBeNull()
  })

  it.each([
    ['le samedi déjà fermé : dit, la question n’en parle pas', [SAMEDI_FERME], ' (✓ set_day_availability)'],
    ['rien de fait : la question seule', [], ''],
  ])('une question attend, %s', async (_cas, actions_executed, bilan) => {
    await ouvrirFixy()
    await dire('ferme le samedi et supprime le débouchage', {
      response: '⚠️ Supprimer le motif « Débouchage »', actions_executed, pending_confirmation: A_CONFIRMER,
    })
    await dire('et le dimanche ?', { response: 'Fermé aussi', actions_executed: [] })
    expect(demandeEnvoyee().conversation_history[1].content).toBe(`⚠️ Supprimer le motif « Débouchage »${bilan}`)
  })

  it('tout a abouti : la phrase telle quelle', async () => {
    await ouvrirFixy()
    await dire('ferme le samedi', { response: 'Samedi fermé ✅', actions_executed: [SAMEDI_FERME] })
    await dire('merci', { response: 'Avec plaisir', actions_executed: [] })
    expect(demandeEnvoyee().conversation_history[1].content).toBe('Samedi fermé ✅')
  })
})

// Elles citaient l'outil : « ✓ create rdv », « ✗ update service », en anglais pour les deux marchés.
describe('Fixy : pastilles de résultat, dans la langue de l’écran', () => {
  /** Pastilles affichées sous une réponse qui rend ces actions : leur texte, puis leur infobulle entre parenthèses. */
  async function pastilles(locale: string, actions_executed: Array<{ tool?: string; result: string; detail?: string }>) {
    etat.locale = locale
    await ouvrirFixy()
    await dire('fais-le', { response: 'Voici', actions_executed })
    const textes = Array.from(document.querySelectorAll<HTMLElement>('.bot-action'), p => p.textContent + (p.title && ` (${p.title})`))
    cleanup()
    return textes
  }

  it.each([
    ['fr', ['✓ Rendez-vous créé', '✓ Profil modifié', '✗ Rendez-vous non créé', '✗ Prestation non modifiée (80 €)']],
    ['pt', ['✓ Marcação criada', '✓ Perfil alterado', '✗ Marcação não criada', '✗ Serviço não alterado (80 €)']],
  ])('%s : ce qui est fait, et ce qui ne l’est pas', async (locale, attendues) => {
    expect(await pastilles(locale, [
      { tool: 'create_rdv', result: 'success' }, { tool: 'update_profile', result: 'success' },
      { tool: 'create_rdv', result: 'error' }, { tool: 'update_service', result: 'error', detail: '80 €' },
    ])).toEqual(attendues)
  })

  // Le modèle invente parfois une action, ou en oublie le nom (l'écran plantait) : la route les rend en échec, et son
  // détail cite le nom.
  it.each([
    ['fr', '✗ Action non effectuée'],
    ['pt', '✗ Ação não efetuada'],
  ])('%s : action inconnue ou sans nom, jamais son nom technique', async (locale, attendue) => {
    expect(await pastilles(locale, [{ tool: 'create_client', result: 'error', detail: 'Outil "create_client" inconnu' }])).toEqual([attendue])
    expect(await pastilles(locale, [{ result: 'error', detail: 'Outil "undefined" inconnu' }])).toEqual([attendue])
  })

  it('chaque action de tools.ts a son libellé, en français et en portugais', async () => {
    const outils = Object.keys(TOOLS)
    const actions = [...outils, 'sans_libelle'].map(tool => ({ tool, result: 'success' }))
    const fr = await pastilles('fr', actions)
    const pt = await pastilles('pt', actions)
    expect(outils.filter((_, i) => fr[i] === fr.at(-1) || pt[i] === pt.at(-1) || fr[i] === pt[i])).toEqual([])
  })
})

// La question avant une annulation reprend ces mots : « (Débouchage, M) » pour M. Exemple, « Intervention » en portugais.
describe('Fixy : les rendez-vous envoyés au modèle', () => {
  const rdv = (id: string, notes: string, prestation?: string) =>
    ({ id, booking_date: `2099-01-0${id}`, booking_time: '10:00:00', status: 'confirmed', notes, services: prestation ? { name: prestation } : null }) as unknown as Reservation

  it.each([
    ['fr', 'Intervention', 'Client'],
    ['pt', 'Intervenção', 'Cliente'],
  ])('%s : nom entier du client ; sans prestation ni nom, les mots de l’écran', async (locale, intervention, client) => {
    etat.locale = locale
    await ouvrirFixy([rdv('1', 'Client: M. Exemple | Tel: 0600000000', 'Débouchage'), rdv('2', '')])
    await dire('mes rendez-vous', { response: 'Voici', actions_executed: [] })
    expect(demandeEnvoyee().context.bookings.map(b => [b.service_name, b.client_name])).toEqual([
      ['Débouchage', 'M. Exemple'], [intervention, client],
    ])
  })
})
