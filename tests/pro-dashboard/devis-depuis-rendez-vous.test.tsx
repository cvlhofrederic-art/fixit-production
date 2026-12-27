// Devis prérempli depuis un rendez-vous (hooks/dashboard/useBookings.ts, transformBookingToDevis), hook partagé par
// l'artisan et la société BTP. Décision de Frédéric du 02/12/2026 : sur le devis d'une société BTP, la date est le début
// du chantier (« Início da obra ») ; la date d'un rendez-vous (souvent une visite) n'en est pas un. La page passe
// `dateDuRendezVous: false` pour une société (tests/pro-dashboard/coquille-btp.test.tsx). Données fictives.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn() } }))

import { useBookings } from '@/hooks/dashboard/useBookings'
import { supabase } from '@/lib/supabase'
import { lignesInitialesArtisan } from '@/lib/devis-prerempli'
import { UNITE_VALUES } from '@/lib/devis-types'

const RENDEZ_VOUS = {
  id: 'b1', booking_date: '2026-12-16', booking_time: '09:30:00', status: 'confirmed', address: 'Rua do Exemplo 10, Porto',
  notes: 'Client: Cliente Exemplo | Tél: 900000000', services: { name: 'Visita técnica' }, price_ht: 0,
} as never

describe('devis prérempli depuis un rendez-vous', () => {
  type Options = Parameters<ReturnType<typeof useBookings>['transformBookingToDevis']>[1]
  /** Ligne du devis tiré d'un rendez-vous pour une prestation à cette unité et à cette fourchette. */
  function ligneDuDevis(unite: string, [min, max]: number[], rendezVous: object, forme: object = {}, options?: Options) {
    const prestation = { id: 's1', description: `[unit:${unite}|min:${min}|max:${max}]`, price_ht: min, price_ttc: max }
    const { result } = renderHook(() => useBookings({ id: 'fiche-1', ...forme }, [prestation], false))
    let devis: Record<string, unknown> = {}
    act(() => {
      devis = result.current.transformBookingToDevis({ ...(RENDEZ_VOUS as object), service_id: 's1', ...rendezVous } as never, options) as Record<string, unknown>
    })
    return (devis.lines as { unit: string }[])[0]
  }
  /** La même ligne dans le formulaire de l'artisan, ouvert avec ou sans TVA. */
  const ligneOuverte = (tva: boolean, ...devis: Parameters<typeof ligneDuDevis>) => lignesInitialesArtisan([ligneDuDevis(...devis)], tva).lignes![0]
  const demande = (price_ht: number, price_ttc: number) => ({ client_id: 'client-1', price_ht, price_ttc })

  // La fiche publique enregistre un total, ou 0 quand le client ne donne pas la quantité (22/12/2026) : le prix d'une
  // unité partait dans les deux cas. Le montant d'une demande est celui que le client a lu, TVA comprise (23/12/2026,
  // lib/prix-client.ts) : il passait en prix hors taxe, et 120 € annoncés donnaient 132 € de devis.
  it.each([
    ['demande sans montant, prix unique au catalogue : ce prix', [25, 25], demande(0, 0), 'm2', 25, 25],
    ['demande sans montant, fourchette au catalogue : à chiffrer', [25, 40], demande(0, 0), 'm2', 0, 0],
    ['demande au total de 10 m² : son minimum, au forfait', [25, 40], demande(250, 400), 'f', 250, 208.33],
    ['demande au total de 10 m², prestation au seul maximum : ce total, au forfait', [0, 50], demande(0, 500), 'f', 500, 416.67],
    ['demande au prix de la prestation : son minimum, à l\'unité', [25, 40], demande(25, 40), 'm2', 25, 20.83],
    ['rendez-vous saisi par le pro, tarif changé depuis : son prix, à l\'unité', [30, 30], { price_ht: 25, price_ttc: 25 }, 'm2', 25, 20.83],
  ])('%s', (_cas, fourchette, rendezVous, unit, sansTva, horsTaxe) => {
    expect(ligneOuverte(false, 'm2', fourchette, rendezVous)).toMatchObject({ qty: 1, unit, priceHT: sansTva, tvaRate: 0, totalHT: sansTva })
    expect(ligneOuverte(true, 'm2', fourchette, rendezVous)).toMatchObject({ qty: 1, unit, priceHT: horsTaxe, tvaRate: 20, totalHT: horsTaxe })
  })

  // Catalogue saisi hors taxe : le client lit 30 à 48 € le m² pour 25 à 40 € HT.
  it.each([
    ['au prix d\'un m²', demande(30, 48), 'm2', 25],
    ['au total de 10 m²', demande(300, 480), 'f', 250],
  ])('artisan en société, demande %s : le prix de son catalogue, hors taxe', (_cas, rendezVous, unit, prix) => {
    expect(ligneOuverte(true, 'm2', [25, 40], rendezVous, { legal_form: 'SARL', language: 'fr' }))
      .toMatchObject({ unit, priceHT: prix, tvaRate: 20, totalHT: prix })
  })

  // Son formulaire applique toujours la TVA : la ligne lui arrive déjà ramenée au prix hors taxe, sans repère.
  it.each([
    ['fr' as const, 'SAS', demande(120, 180), 20],
    ['pt' as const, 'Sociedade por Quotas (Lda.)', demande(123, 184.5), 23],
  ])('société BTP, documents en « %s » : le prix de son catalogue, au taux normal du pays', (langueDocument, legal_form, rendezVous, tvaRate) => {
    const ligne = ligneDuDevis('forfait', [100, 150], rendezVous, { legal_form, language: langueDocument }, { dateDuRendezVous: false, langueDocument })
    expect(ligne).toEqual({ id: 1, description: 'Visita técnica', qty: 1, unit: 'f', priceHT: 100, tvaRate, totalHT: 100 })
  })

  // Le devis annonçait un forfait pour un travail vendu à l'heure dès que le tarif avait changé (relecture du 23/12/2026).
  it.each([
    ['à l\'heure, tarif changé depuis', 'Services: Dépannage. Estimation: 60–60€. Client: Marie Exemple | Fuite, urgent', 60, 'h'],
    ['à l\'heure, au panier avec une autre', 'Services: Dépannage, Tonte (12.5 m²). Estimation: 160–160€. Client: Marie Exemple |', 160, 'f'],
  ])('demande %s : son montant, en « %s »', (_cas, notes, prix, unit) => {
    expect(ligneOuverte(false, 'heure', [65, 65], { ...demande(prix, prix), notes })).toMatchObject({ qty: 1, unit, priceHT: prix, totalHT: prix })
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
      // Réponse d'une écriture enregistrée : la ligne touchée. Sans elle, le rendez-vous reste en attente.
      vi.mocked(supabase.from).mockReturnValue({ update: () => ({ eq: (_: string, id: string) => ({ select: async () => ({ data: [{ id }], error: null, status: 200 }) }) }) } as never)
      const { result } = renderHook(() => useBookings({ id: 'fiche-1' }, [], false))
      const clients = [['Marie Exemple', 'marie.exemple@exemple.test'], ['Marie Essai', 'marie.essai@exemple.test'], ['M. Jean Exemple', '-'], ['Mme Anne Essai', '-']]
      act(() => result.current.setBookings(clients.map(([nom, email]) => ({ ...(demandeDe(nom, email) as object), id: nom }))))
      for (const [nom] of clients) await act(() => result.current.updateBookingStatus(nom, 'confirmed'))
      const fiches = JSON.parse(localStorage.getItem('fixit_manual_clients_fiche-1') ?? '[]') as Record<string, string>[]
      expect(fiches.map(({ name, email, phone }) => [name, email, phone]).reverse())
        .toEqual(clients.map(([nom, email]) => [nom, email === '-' ? undefined : email, '06.00.00.00.00']))
    })
  })

  // Un rendez-vous garde ce que paie le client, comme une demande de la fiche publique : le devis en repart de la même façon.
  it.each([
    ['sans TVA', { legal_form: 'EI', language: 'fr' }, 100, 150],
    ['société en France', { legal_form: 'SARL', language: 'fr' }, 120, 180],
    ['société au Portugal', { legal_form: 'Lda', language: 'pt' }, 123, 184.5],
  ])('rendez-vous saisi dans l\'agenda, professionnel %s : le prix que lit le client', async (_cas, forme, price_ht, price_ttc) => {
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: { id: 'b2' }, error: null }) }) }))
    vi.mocked(supabase.from).mockReturnValue({ insert } as never)
    const prestation = { id: 's1', description: '[unit:forfait|min:100|max:150]', price_ht: 100, price_ttc: 150 }
    const { result } = renderHook(() => useBookings({ id: 'fiche-1', ...forme }, [prestation], false))
    act(() => result.current.setNewRdv((rdv) => ({ ...rdv, service_id: 's1', date: '2026-12-16', time: '09:30' })))
    await act(() => result.current.createRdvManual())
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ service_id: 's1', price_ht, price_ttc }))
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
