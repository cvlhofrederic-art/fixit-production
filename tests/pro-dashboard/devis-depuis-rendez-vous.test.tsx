// Devis prérempli depuis un rendez-vous (hooks/dashboard/useBookings.ts, transformBookingToDevis), hook partagé par
// l'artisan et la société BTP. Décision de Frédéric du 02/12/2026 : sur le devis d'une société BTP, la date est le début
// du chantier (« Início da obra ») ; la date d'un rendez-vous (souvent une visite) n'en est pas un. La page passe
// `dateDuRendezVous: false` pour une société (tests/pro-dashboard/coquille-btp.test.tsx). Données fictives.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { useBookings } from '@/hooks/dashboard/useBookings'
import { supabase } from '@/lib/supabase'
import { UNITE_VALUES } from '@/lib/devis-types'

const RENDEZ_VOUS = {
  id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', address: 'Rua do Exemplo 10, Porto',
  notes: 'Client: Cliente Exemplo | Tél: 900000000', services: { name: 'Visita técnica' }, price_ht: 0,
} as never

describe('devis prérempli depuis un rendez-vous', () => {
  /** Ligne du devis tiré d'un rendez-vous pour une prestation à cette unité et à cette fourchette. */
  function ligneDuDevis(unite: string, [min, max]: number[], rendezVous: object) {
    const prestation = { id: 's1', description: `[unit:${unite}|min:${min}|max:${max}]`, price_ht: min, price_ttc: max }
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [prestation], false))
    let devis: Record<string, unknown> = {}
    act(() => {
      devis = result.current.transformBookingToDevis({ ...(RENDEZ_VOUS as object), service_id: 's1', ...rendezVous } as never) as Record<string, unknown>
    })
    return (devis.lines as { unit: string }[])[0]
  }
  const demande = (price_ht: number, price_ttc: number) => ({ client_id: 'client-1', price_ht, price_ttc })

  // La fiche publique enregistre un total, ou 0 quand le client ne donne pas la quantité (22/12/2026) : le prix d'une
  // unité partait dans les deux cas.
  it.each([
    ['demande sans montant, prix unique au catalogue : ce prix', [25, 25], demande(0, 0), 'm2', 25],
    ['demande sans montant, fourchette au catalogue : à chiffrer', [25, 40], demande(0, 0), 'm2', 0],
    ['demande au total de 10 m² : son minimum, au forfait', [25, 40], demande(250, 400), 'f', 250],
    ['demande au total de 10 m², prestation au seul maximum : ce total, au forfait', [0, 50], demande(0, 500), 'f', 500],
    ['demande au prix de la prestation : son minimum, à l\'unité', [25, 40], demande(25, 40), 'm2', 25],
    ['rendez-vous saisi par le pro, tarif changé depuis : son prix, à l\'unité', [30, 30], { price_ht: 25, price_ttc: 25 }, 'm2', 25],
  ])('%s', (_cas, fourchette, rendezVous, unit, prix) => {
    expect(ligneDuDevis('m2', fourchette, rendezVous)).toMatchObject({ qty: 1, unit, priceHT: prix, totalHT: prix })
  })

  // Le devis annonçait un forfait pour un travail vendu à l'heure dès que le tarif avait changé (relecture du 23/12/2026).
  it.each([
    ['à l\'heure, tarif changé depuis', 'Services: Dépannage. Estimation: 60–60€. Client: Marie Exemple | Fuite, urgent', 60, 'h'],
    ['à l\'heure, au panier avec une autre', 'Services: Dépannage, Tonte (12.5 m²). Estimation: 160–160€. Client: Marie Exemple |', 160, 'f'],
  ])('demande %s : son montant, en « %s »', (_cas, notes, prix, unit) => {
    expect(ligneDuDevis('heure', [65, 65], { ...demande(prix, prix), notes })).toMatchObject({ qty: 1, unit, priceHT: prix, totalHT: prix })
  })

  // « m² » et « forfait » ne sont pas des choix du devis BTP : sa liste montrait la première unité à leur place.
  it.each([
    ['m²', 'm2'], ['m³', 'm3'], ['m3', 'm3'], ['ml', 'ml'], ['h', 'h'], ['heure', 'h'], ['jour', 'j'], ['semaine', 'sem'], ['t', 't'], ['tonne', 't'],
    ['u', 'u'], ['unite', 'u'], ['arbre', 'u'], ['sac', 'sac'], ['camion', 'camion'], ['forfait', 'f'],
  ])('prestation au « %s » : « %s » sur le devis', (unite, attendue) => {
    expect(ligneDuDevis(unite, [25, 40], demande(0, 0)).unit).toBe(attendue)
    expect(UNITE_VALUES).toContain(attendue)
  })

  // La lecture s'arrêtait au premier point : « marie@exemple », refusé à l'enregistrement et à l'envoi du devis (22/12/2026).
  describe('coordonnées du client données sur la fiche publique', () => {
    const demandeDe = (nom: string, email: string) => (
      { ...(RENDEZ_VOUS as object), status: 'pending', notes: `Services: Tonte. Client: ${nom} | Tel: 06.00.00.00.00 | Email: ${email} | Portail vert` }
    ) as never

    it.each([['marie.exemple@exemple.test', 'marie.exemple@exemple.test'], ['-', '']])('e-mail « %s » : « %s » sur le devis', (ecrit, clientEmail) => {
      const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], false))
      let devis: Record<string, unknown> = {}
      act(() => { devis = result.current.transformBookingToDevis(demandeDe('M. Jean Exemple', ecrit)) as Record<string, unknown> })
      expect(devis).toMatchObject({ clientName: 'M. Jean Exemple', clientPhone: '06.00.00.00.00', clientEmail })
      expect(devis.notes).toMatch(/^Demande du 16\/12\/2026 à 09:30 — Services: Tonte\.\s+Portail vert$/)
    })

    // « marie.exemple@… » et « marie.essai@… », ou deux clients sans e-mail (« - »), ne faisaient qu'une fiche.
    it('demandes acceptées : une fiche par client, adresse et numéro entiers', async () => {
      vi.mocked(supabase.from).mockReturnValue({ update: () => ({ eq: async () => ({}) }) } as never)
      const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], false))
      const clients = [['Marie Exemple', 'marie.exemple@exemple.test'], ['Marie Essai', 'marie.essai@exemple.test'], ['M. Jean Exemple', '-'], ['Mme Anne Essai', '-']]
      act(() => result.current.setBookings(clients.map(([nom, email]) => ({ ...(demandeDe(nom, email) as object), id: nom }))))
      for (const [nom] of clients) await act(() => result.current.updateBookingStatus(nom, 'confirmed'))
      const fiches = JSON.parse(localStorage.getItem('fixit_manual_clients_fiche-1') ?? '[]') as Record<string, string>[]
      expect(fiches.map(({ name, email, phone }) => [name, email, phone]).reverse())
        .toEqual(clients.map(([nom, email]) => [nom, email === '-' ? undefined : email, '06.00.00.00.00']))
    })
  })

  it('artisan (dateDuRendezVous: true, valeur passée par la page) et sans option : date du rendez-vous reprise, comme avant', () => {
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], false))
    let devis: Record<string, unknown> = {}
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS, { dateDuRendezVous: true }) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('2026-12-16')
    expect(result.current.convertingDevis.prestationDate).toBe('2026-12-16')
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('2026-12-16')
  })

  it('dateDuRendezVous: false : aucun début du chantier, la date du rendez-vous reste dans la note (langue de l\'écran sans langueDocument)', () => {
    const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], true))
    let devis: Record<string, unknown> = {}
    act(() => { devis = result.current.transformBookingToDevis(RENDEZ_VOUS, { dateDuRendezVous: false }) as Record<string, unknown> })
    expect(devis.prestationDate).toBe('')
    expect(result.current.convertingDevis.prestationDate).toBe('')
    expect(devis.notes).toContain('Pedido de 16/12/2026 às 09:30')
    expect(devis).toMatchObject({ docType: 'devis', clientName: 'Cliente Exemplo', interventionAddress: 'Rua do Exemplo 10, Porto' })
    expect(result.current.showDevisForm).toBe(true)
  })
})
