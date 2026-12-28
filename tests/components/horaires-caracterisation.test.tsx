/**
 * Écran Horaires actuel, partagé par l'artisan (deux plages par jour) et la société BTP (une plage, des lots par jour) :
 * ce qu'il affiche et ce qu'il demande à useAvailability, avant que ses règles sortent dans lib/agenda/horaires.ts.
 * Aucune donnée réelle.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HorairesSection from '@/components/dashboard/HorairesSection'
import { LanguageProvider } from '@/lib/i18n/context'

type Props = Parameters<typeof HorairesSection>[0]

const JOURS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
const creneau = (jour: number, plus: Record<string, unknown> = {}) =>
  ({ id: `c${jour}`, artisan_id: 'f', day_of_week: jour, slot_type: 'rdv', is_available: true, start_time: '09:00:00', end_time: '12:30:00', ...plus })
const prestation = (id: string, plus: Record<string, unknown> = {}) => ({ id, artisan_id: 'f', name: `Lot ${id}`, active: true, ...plus })

function monter({ availability = [], services = [], ...plus }: { availability?: unknown[]; services?: unknown[] } & Omit<Partial<Props>, 'availability' | 'services'> = {}, locale: 'fr' | 'pt' = 'fr') {
  const gestes = { toggleAutoAccept: vi.fn(), toggleDayAvailability: vi.fn(), updateAvailabilityTime: vi.fn(), toggleDayService: vi.fn() }
  const { container } = render(
    <LanguageProvider initialLocale={locale}>
      <HorairesSection
        artisan={{} as Props['artisan']} dayServices={{}} autoAccept={false} savingAvail={false} DAY_NAMES={JOURS} orgRole="pro_societe" {...gestes}
        availability={availability as Props['availability']} services={services as Props['services']} {...plus}
      />
    </LanguageProvider>,
  )
  return { container, ...gestes }
}

const heures = (ligne: Element) => [...ligne.querySelectorAll<HTMLInputElement>('input[type=time]')]
const interrupteur = (ligne: Element) => ligne.querySelector<HTMLInputElement>('input[type=checkbox]')!
/** « Lun 09:00-12:30 ouvert », une ligne par plage affichée. */
const etat = (ligne: Element, nom: string) => `${nom} ${heures(ligne).map((h) => h.value).join('-')} ${interrupteur(ligne).checked ? 'ouvert' : 'fermé'}`
const semaineBtp = (container: HTMLElement) => [...container.querySelectorAll('.h-row')].map((l) => etat(l, l.querySelector('.h-day')!.textContent!))
const semaineArtisan = (container: HTMLElement) => [...container.querySelectorAll('.h2-day')].flatMap((jour) =>
  [...jour.querySelectorAll('.h2-slot')].map((l) => etat(l, `${jour.querySelector('.h2-day-label')!.textContent} ${l.classList.contains('h2-slot-rdv') ? 'rdv' : 'visite'}`)))

afterEach(() => vi.useRealTimers())

describe('société BTP : une plage par jour', () => {
  it('rien d’enregistré : lundi à vendredi de 08:00 à 17:30, champs du week-end bloqués', () => {
    const { container } = monter()
    expect(semaineBtp(container)).toEqual([
      ...['Lun', 'Mar', 'Mer', 'Jeu', 'Ven'].map((j) => `${j} 08:00-17:30 ouvert`), 'Sam 08:00-17:30 fermé', 'Dim 08:00-17:30 fermé',
    ])
    expect([...container.querySelectorAll('.h-row')].map((l) => heures(l).every((h) => h.disabled))).toEqual([false, false, false, false, false, true, true])
    expect(container.querySelector('.h-badge')).toHaveTextContent('✓ 5 jours actifs')
  })

  it('créneaux lus sans leurs secondes ; sans type, c’est la plage des rendez-vous ; celle des visites est ignorée', () => {
    const { container } = monter({
      availability: [creneau(1, { slot_type: 'visite', start_time: '14:00:00' }), creneau(1, { slot_type: null }), creneau(2, { is_available: false }), creneau(3, { slot_type: 'visite' }), creneau(6, { end_time: null })],
    }, 'pt')
    expect(semaineBtp(container)).toEqual([
      'Lun 09:00-12:30 ouvert', 'Mar 09:00-12:30 fermé', 'Mer 08:00-17:30 ouvert', 'Jeu 08:00-17:30 ouvert', 'Ven 08:00-17:30 ouvert', 'Sam 09:00-17:30 ouvert', 'Dim 08:00-17:30 fermé',
    ])
    expect(container.querySelector('.h-badge')).toHaveTextContent('✓ 5 dias ativos')
  })

  it.each([
    ['fr', ['1 lot', '2 lots', 'Tous les lots'], 'Aucun lot coché = tous disponibles'],
    ['pt', ['1 lote', '2 lotes', 'Todos os lotes'], 'Nenhum lote selecionado = todos disponíveis'],
  ] as const)('%s : lots des jours ouverts, un par prestation active', (locale, etiquettes, aide) => {
    const services = [prestation('a'), prestation('b', { active: false }), prestation('c'), prestation('d', { active: undefined })]
    const { container } = monter({ services, dayServices: { 1: ['a'], 2: ['a', 'disparue'], 6: ['a'] } }, locale)
    const pastilles = [...container.querySelectorAll('.h-pill')]
    expect(pastilles.map((p) => p.textContent)).toEqual([...etiquettes, etiquettes[2], etiquettes[2]])
    expect(pastilles.map((p) => p.classList.contains('is-set'))).toEqual([true, true, false, false, false])
    const panneaux = [...container.querySelectorAll<HTMLElement>('.h-svc-panel')]
    expect(panneaux.map((p) => within(p).getAllByRole<HTMLInputElement>('checkbox').map((c) => `${c.parentElement!.textContent} ${c.checked}`))).toEqual([
      ['Lot a true', 'Lot c false'], ['Lot a true', 'Lot c false'], ...Array.from({ length: 3 }, () => ['Lot a false', 'Lot c false']),
    ])
    expect(screen.getAllByText(aide)).toHaveLength(3)
  })

  it('sans prestation active : ni lots, ni étiquette', () => {
    const { container } = monter({ services: [prestation('a', { active: false })], dayServices: { 1: ['a'] } })
    expect(container.querySelectorAll('.h-pill, .h-svc-panel')).toHaveLength(0)
  })

  it('chaque geste demande son enregistrement, avec le jour et la valeur', () => {
    const { container, ...gestes } = monter({ services: [prestation('a')] })
    const [lundi, , , , , samedi] = [...container.querySelectorAll('.h-row')]
    fireEvent.click(interrupteur(samedi))
    fireEvent.change(heures(lundi)[0], { target: { value: '07:15' } })
    fireEvent.change(heures(lundi)[1], { target: { value: '06:00' } })
    fireEvent.click(screen.getAllByLabelText('Lot a')[1])
    fireEvent.click(screen.getByRole('button'))
    expect(gestes.toggleDayAvailability.mock.calls).toEqual([[6]])
    // Une heure de fin avant le début part aussi : cet écran ne la refuse pas.
    expect(gestes.updateAvailabilityTime.mock.calls).toEqual([[1, 'start_time', '07:15'], [1, 'end_time', '06:00']])
    expect(gestes.toggleDayService.mock.calls).toEqual([[2, 'a']])
    expect(gestes.toggleAutoAccept).toHaveBeenCalledOnce()
  })

  it.each([
    ['fr', true, '✅ Acceptation automatique des demandes de devis', '🟢 Automatique', 'Sauvegarde...'],
    ['fr', false, '⏳ Validation manuelle par le responsable', '🟡 Manuel', null],
    ['pt', true, '✅ Aceitação automática dos pedidos de orçamento', '🟢 Automático', 'A guardar...'],
    ['pt', false, '⏳ Validação manual pelo responsável', '🟡 Manual', null],
  ] as const)('%s, acceptation automatique %s : phrase, bouton, bande d’enregistrement', (locale, autoAccept, phrase, bouton, bande) => {
    const { container } = monter({ autoAccept, savingAvail: autoAccept }, locale)
    expect(screen.getByText(phrase)).toBeVisible()
    expect(screen.getByRole('button')).toHaveTextContent(bouton)
    expect(container.querySelector('.h-saving')?.textContent ?? null).toBe(bande)
  })

  it.each(['pro_gestionnaire', 'pro_conciergerie', undefined] as const)('métier %s : le même écran', (orgRole) => {
    expect(monter({ orgRole }).container.querySelectorAll('.h-row')).toHaveLength(7)
  })
})

describe('artisan : deux plages par jour', () => {
  it('rien d’enregistré : rendez-vous du lundi au vendredi, visites fermées', () => {
    const { container } = monter({ orgRole: 'artisan' })
    const semaine = semaineArtisan(container)
    expect(semaine.slice(0, 2)).toEqual(['Lun rdv 08:00-17:30 ouvert', 'Lun visite 14:00-17:30 fermé'])
    expect(semaine.slice(10)).toEqual(['Sam rdv 08:00-17:30 fermé', 'Sam visite 14:00-17:30 fermé', 'Dim rdv 08:00-17:30 fermé', 'Dim visite 14:00-17:30 fermé'])
    expect(container.querySelector('.h2-badge')).toHaveTextContent('5 plages actives')
    expect(container.querySelector('.h2-foot-l')).toHaveTextContent('5 plages actives47h30 / semaine')
  })

  it('durée de la semaine : les deux plages ouvertes, zéro pour une fin avant le début', () => {
    const { container } = monter({
      orgRole: 'artisan',
      availability: [
        ...[2, 3, 4, 5].map((j) => creneau(j, { is_available: false })), creneau(1), creneau(1, { slot_type: 'visite', start_time: '14:05', end_time: '15:10' }),
        creneau(0, { slot_type: undefined, start_time: '18:00', end_time: '08:00' }),
      ],
    }, 'pt')
    expect(container.querySelector('.h2-foot-l')).toHaveTextContent('3 períodos ativos4h35 / semana')
    expect(semaineArtisan(container).slice(12)).toEqual(['Dim rdv 18:00-08:00 ouvert', 'Dim visite 14:00-17:30 fermé'])
  })

  it('prestations comptées par mode ; chaque geste dit sa plage', () => {
    const { container, ...gestes } = monter({
      orgRole: 'artisan', services: [prestation('a'), prestation('b', { active: undefined }), prestation('c', { active: false }), prestation('d', { validation_auto: false })],
    })
    const [rdv, visite] = [...container.querySelectorAll('.h2-slot')]
    expect([rdv, visite].map((l) => l.querySelector('.h2-motif-chip')!.textContent)).toEqual(['2 motifs', '1 motifs'])
    fireEvent.click(interrupteur(visite))
    fireEvent.change(heures(rdv)[1], { target: { value: '18:00' } })
    expect(gestes.toggleDayAvailability.mock.calls).toEqual([[1, 'visite']])
    expect(gestes.updateAvailabilityTime.mock.calls).toEqual([[1, 'end_time', '18:00', 'rdv']])
  })

  it.each([
    ['enregistré', true, '✓ Sauvegardé'], ['sans réponse claire', undefined, '✓ Sauvegardé'], ['refusé', false, 'Sauvegarder'],
  ])('« Sauvegarder », %s', async (_cas, rendu, apres) => {
    vi.useFakeTimers()
    const saveAllDayServices = vi.fn(async () => rendu)
    monter({ orgRole: 'artisan', saveAllDayServices })
    const bouton = screen.getByRole('button')
    await act(async () => { fireEvent.click(bouton) })
    expect(saveAllDayServices).toHaveBeenCalledOnce()
    expect(bouton).toHaveTextContent(apres)
    act(() => { vi.advanceTimersByTime(1800) })
    expect(bouton).toHaveTextContent(/^Sauvegarder$/)
  })
})
