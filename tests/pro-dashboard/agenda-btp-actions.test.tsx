/**
 * Agenda de la société BTP : ce que l'écran envoie et quand il relit. Écrits le 26/12/2026 sur le code d'avant la sortie de
 * la logique dans `useAgendaBtp`, ils gardent ses gestes. Aujourd'hui = 16/12/2026 à Lisbonne. Données fictives.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import type { ContexteAgenda } from '@/lib/btp/agenda-regles'

const TZ_INITIAL = process.env.TZ
process.env.TZ = 'Europe/Lisbon'
afterAll(() => {
  if (TZ_INITIAL === undefined) delete process.env.TZ
  else process.env.TZ = TZ_INITIAL
})

const api = vi.hoisted(() => ({
  lireAgenda: vi.fn(), creerEvenement: vi.fn(), modifierEvenement: vi.fn(), changerStatutEvenement: vi.fn(), supprimerEvenement: vi.fn(),
  creerAgenda: vi.fn(), modifierAgenda: vi.fn(), retirerAgenda: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (k: string) => k }), useLocale: () => 'fr' }))
vi.mock('@/lib/app-mobile', () => ({ estAppMobile: () => false }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/btp/agenda-client', async (original) => ({ ...(await original<typeof import('@/lib/btp/agenda-client')>()), ...api }))

import AgendaBtpSection, { type AgendaBtpSectionProps } from '@/components/dashboard/btp/agenda/AgendaBtpSection'

const CONTEXTE: ContexteAgenda = {
  disponible: true,
  ecriture: true,
  agendas: [
    { id: 'a1', nom: 'Bureau', couleur: '#2563EB', membreId: 'm1', position: 0 },
    { id: 'a2', nom: 'Terrain', couleur: '#16A34A', membreId: null, position: 1 },
  ],
  evenements: [
    { id: 'e1', agendaId: 'a2', type: 'rdv_physique', titre: 'Visite', date: '2026-12-16', journeeEntiere: false, heureDebut: '10:00', heureFin: '11:30',
      interlocuteur: 'Mme Exemple', telephone: '000', adresse: '1 rue Exemple', chantierId: 'c1', notes: 'Portail', rappelMinutes: 45, statut: 'prevu' },
    { id: 'e2', agendaId: 'a1', type: 'reunion', titre: 'Point', date: '2026-12-17', journeeEntiere: true, heureDebut: null, heureFin: null,
      interlocuteur: null, telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: null, statut: 'fait' },
  ],
  chantiers: [{ chantierId: 'c1', titre: 'Maison Exemple', client: null, adresse: null, dateDebut: '2026-12-16', dateFin: '2026-12-18', statut: 'En cours' }],
}
const RESERVATION = { id: 'b1', artisan_id: 'f1', booking_date: '2026-12-16', booking_time: '15:00:00', status: 'pending', notes: 'Client: M. Test | Tél: 000', services: { name: 'Devis' } }
const ABSENT = { absent: true, reason: 'Conge', label: '', source: 'manual', id: 'x1' }
const PRESENT = { absent: false, reason: '', label: '', source: '', id: '' }

const props = (extra: Partial<AgendaBtpSectionProps> = {}): AgendaBtpSectionProps => ({
  artisan: { id: 'f1' } as never, bookings: [RESERVATION] as never, pendingBookings: [RESERVATION] as never,
  getCalendarHours: () => ['08:00', '09:00', '17:00'], availability: [], isDateAbsent: () => PRESENT, deleteAbsence: vi.fn(),
  showAbsenceModal: false, setShowAbsenceModal: vi.fn(), newAbsence: { start_date: '', end_date: '', reason: '', label: '' }, setNewAbsence: vi.fn(),
  createAbsence: vi.fn(), updateBookingStatus: vi.fn(), openDashMessages: vi.fn(), transformBookingToDevis: vi.fn(), onNavigate: vi.fn(),
  ...extra,
})

const reussi = { ok: true, valeur: null }
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T12:00:00'))
  localStorage.clear()
  Object.values(api).forEach((appel) => appel.mockReset().mockResolvedValue(reussi))
  api.lireAgenda.mockResolvedValue({ ok: true, valeur: CONTEXTE })
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.success).mockClear()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const bouton = (name: string | RegExp) => screen.getByRole('button', { name })
const ouvrir = async (name: RegExp) => {
  fireEvent.click(await screen.findByRole('button', { name }))
  return screen.getByRole('dialog')
}
const lectures = () => api.lireAgenda.mock.calls.length

describe('agenda de la société BTP : rendez-vous', () => {
  it('modifier renvoie la fiche entière, champs non touchés compris, puis relit', async () => {
    render(<AgendaBtpSection {...props()} />)
    const bulle = await ouvrir(/Mme Exemple/)
    fireEvent.click(within(bulle).getByRole('button', { name: 'Modifier' }))
    fireEvent.change(screen.getByLabelText('Titre *'), { target: { value: ' Visite 2 ' } })
    const avant = lectures()
    fireEvent.click(bouton('Enregistrer'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.modifierEvenement).toHaveBeenCalledWith('e1', {
      agendaId: 'a2', type: 'rdv_physique', titre: 'Visite 2', date: '2026-12-16', journeeEntiere: false, heureDebut: '10:00', heureFin: '11:30',
      interlocuteur: 'Mme Exemple', telephone: '000', adresse: '1 rue Exemple', chantierId: 'c1', notes: 'Portail', rappelMinutes: 45, statut: 'prevu',
    })
    expect(toast.success).toHaveBeenCalledWith('Événement enregistré')
    // La période affichée, et le jour même pour ses compteurs.
    await waitFor(() => expect(lectures()).toBe(avant + 2))
  })

  it('un refus du serveur garde la fenêtre ouverte avec la saisie', async () => {
    api.creerEvenement.mockResolvedValue({ ok: false, code: 'lecture_seule' })
    render(<AgendaBtpSection {...props()} />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Nouvel événement' }))
    fireEvent.change(screen.getByLabelText('Titre *'), { target: { value: 'Point' } })
    fireEvent.click(bouton('Créer'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Vous pouvez consulter l’agenda, pas le modifier.'))
    expect((screen.getByLabelText('Titre *') as HTMLInputElement).value).toBe('Point')
  })

  it('l’heure de la case vide touchée et le premier agenda affiché sont repris', async () => {
    localStorage.setItem('vitfix_btp_agendas_masques_f1', '["a1"]')
    render(<AgendaBtpSection {...props()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvel événement vendredi 18 décembre 09:00' }))
    fireEvent.change(screen.getByLabelText('Titre *'), { target: { value: 'Livraison' } })
    fireEvent.click(bouton('Créer'))
    await waitFor(() => expect(api.creerEvenement).toHaveBeenCalledTimes(1))
    expect(api.creerEvenement.mock.calls[0]).toEqual([expect.objectContaining({ date: '2026-12-18', heureDebut: '09:00', heureFin: null, agendaId: 'a2' }), false])
  })

  it('marquer fait, annuler, remettre prévu : le statut part seul, la bulle se ferme', async () => {
    render(<AgendaBtpSection {...props()} />)
    for (const [qui, geste, id, statut] of [[/Mme Exemple/, 'Fait', 'e1', 'fait'], [/Mme Exemple/, 'Annuler', 'e1', 'annule'], [/👥 Point/, 'Remettre prévu', 'e2', 'prevu']] as const) {
      fireEvent.click(within(await ouvrir(qui)).getByRole('button', { name: geste }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(api.changerStatutEvenement).toHaveBeenLastCalledWith(id, statut)
    }
  })

  it('supprimer demande confirmation, et un échec garde la bulle', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<AgendaBtpSection {...props()} />)
    const bulle = await ouvrir(/Mme Exemple/)
    fireEvent.click(within(bulle).getByRole('button', { name: 'Supprimer' }))
    expect(api.supprimerEvenement).not.toHaveBeenCalled()
    confirmer.mockReturnValue(true)
    api.supprimerEvenement.mockResolvedValue({ ok: false, code: 'evenement_introuvable' })
    fireEvent.click(within(bulle).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(api.supprimerEvenement).toHaveBeenCalledWith('e1')
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('agenda de la société BTP : lecture', () => {
  it('en échec, le dit et recommence ; en lecture seule, ne propose pas de créer', async () => {
    api.lireAgenda.mockResolvedValue({ ok: false, code: 'reseau' })
    render(<AgendaBtpSection {...props()} />)
    expect((await screen.findByRole('alert')).textContent).toContain('Connexion impossible')
    api.lireAgenda.mockResolvedValue({ ok: true, valeur: { ...CONTEXTE, ecriture: false } })
    fireEvent.click(bouton('Réessayer'))
    await screen.findByRole('button', { name: /Mme Exemple/ })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: /Nouvel événement/ })).toBeNull()
  })

  it('une réponse en retard ne remplace pas la période affichée', async () => {
    let repondre: (r: unknown) => void = () => {}
    render(<AgendaBtpSection {...props()} />)
    await screen.findByRole('button', { name: /Mme Exemple/ })
    api.lireAgenda.mockReturnValueOnce(new Promise((r) => { repondre = r }))
    fireEvent.click(bouton('Suivant'))
    expect(api.lireAgenda).toHaveBeenLastCalledWith('2026-12-21', '2026-12-27')
    fireEvent.click(bouton('Précédent'))
    await waitFor(() => expect(api.lireAgenda).toHaveBeenLastCalledWith('2026-12-14', '2026-12-20'))
    repondre({ ok: true, valeur: { ...CONTEXTE, evenements: [] } })
    await waitFor(() => expect(screen.getByRole('button', { name: /Mme Exemple/ })).toBeTruthy())
  })

  it('le compteur du jour reste celui d’aujourd’hui quand une autre semaine est affichée', async () => {
    render(<AgendaBtpSection {...props()} />)
    // Un rendez-vous, une réservation, un début de chantier.
    const carte = () => screen.getByText('Aujourd’hui', { selector: '.v5-kpi-l' }).parentElement?.textContent
    await waitFor(() => expect(carte()).toContain('3📞 0 · 📍 1 · 👥 0'))
    fireEvent.click(bouton('Suivant'))
    fireEvent.click(bouton('Suivant'))
    expect(carte()).toContain('3📞 0 · 📍 1 · 👥 0')
  })
})

describe('agenda de la société BTP : agendas, réservations et absences', () => {
  it('renommer un agenda garde son employé ; le retirer demande confirmation', async () => {
    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<AgendaBtpSection {...props()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Bureau' }))
    fireEvent.change(screen.getByLabelText('Nom *'), { target: { value: 'Bureau 2' } })
    fireEvent.click(bouton('Enregistrer'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.modifierAgenda).toHaveBeenCalledWith('a1', { nom: 'Bureau 2', couleur: '#2563EB', membreId: 'm1' })
    fireEvent.click(bouton('Modifier Terrain'))
    fireEvent.click(bouton('Retirer'))
    await waitFor(() => expect(api.retirerAgenda).toHaveBeenCalledWith('a2'))
    expect(confirmer).toHaveBeenCalledTimes(1)
  })

  it('un nouvel agenda prend la couleur suivante', async () => {
    render(<AgendaBtpSection {...props()} />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Agenda' }))
    fireEvent.change(screen.getByLabelText('Nom *'), { target: { value: 'Équipe' } })
    fireEvent.click(bouton('Créer'))
    await waitFor(() => expect(api.creerAgenda).toHaveBeenCalledWith({ nom: 'Équipe', couleur: '#9333EA', membreId: null }))
  })

  it('décocher un calque retire ses éléments et prévient les rappels', async () => {
    const prevenu = vi.fn()
    window.addEventListener('vitfix:agenda-btp-modifie', prevenu)
    render(<AgendaBtpSection {...props()} />)
    await screen.findByRole('button', { name: '🚧 Maison Exemple' })
    fireEvent.click(screen.getByRole('checkbox', { name: /Début et fin des chantiers/ }))
    expect(screen.queryByRole('button', { name: '🚧 Maison Exemple' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /Réservations clients/ }))
    expect(localStorage.getItem('vitfix_btp_agendas_masques_f1')).toBe('["__chantiers","__reservations"]')
    expect(prevenu).toHaveBeenCalled()
    window.removeEventListener('vitfix:agenda-btp-modifie', prevenu)
  })

  it('une réservation passe par les gestes de la page', async () => {
    const gestes = { updateBookingStatus: vi.fn(), openDashMessages: vi.fn(), transformBookingToDevis: vi.fn() }
    render(<AgendaBtpSection {...props(gestes)} />)
    await waitFor(() => expect(lectures()).toBe(2))
    for (const geste of ['Accepter', 'Refuser', 'Messages', 'Faire un devis']) {
      fireEvent.click(screen.getAllByRole('button', { name: /15:00 🧾 M\. Test/ })[0])
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: geste }))
    }
    expect(gestes.updateBookingStatus.mock.calls).toEqual([['b1', 'confirmed'], ['b1', 'cancelled']])
    expect(gestes.openDashMessages).toHaveBeenCalledWith(RESERVATION)
    expect(gestes.transformBookingToDevis).toHaveBeenCalledWith(RESERVATION)
  })

  it('un jour d’absence ne se remplit pas au clic, et son absence s’enlève en vue Jour', async () => {
    const deleteAbsence = vi.fn()
    render(<AgendaBtpSection {...props({ isDateAbsent: () => ABSENT, deleteAbsence })} />)
    await screen.findByRole('button', { name: /Mme Exemple/ })
    expect(screen.queryByRole('button', { name: /^Nouvel événement/ })).toBeNull()
    fireEvent.click(bouton('Jour'))
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer' }))
    expect(deleteAbsence).toHaveBeenCalledWith('x1')
  })
})
