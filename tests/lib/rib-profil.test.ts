// tests/lib/rib-profil.test.ts
//
// RIB courant du profil pour les documents BTP émis sans formulaire (lib/rib-profil.ts) :
// la facture ou l'acompte émis en un clic depuis un devis ne doit pas recopier le RIB figé
// dans ce devis.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession } } }))

import { appliquerRibCourant, chargerRibProfil } from '../../lib/rib-profil'

const reponse = (corps: unknown, ok = true) => ({ ok, json: () => Promise.resolve(corps) }) as unknown as Response

describe('chargerRibProfil', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'jeton' } } })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('premier mode « virement » actif avec IBAN, espaces retirés', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reponse({
      paiement_modes: [
        { type: 'cheque', actif: true },
        { type: 'virement', actif: false, iban: 'FR76 INACTIF' },
        { type: 'virement', actif: true, iban: '  FR76 3000 4000 0312 3456 7890 143 ', bic: ' BNPAFRPP ' },
      ],
    }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await chargerRibProfil('facture')).toEqual({ iban: 'FR76 3000 4000 0312 3456 7890 143', bic: 'BNPAFRPP' })
    expect(fetchMock).toHaveBeenCalledWith('/api/artisan-payment-info', expect.objectContaining({ headers: { Authorization: 'Bearer jeton' } }))
  })

  // 26/12/2026 : les cases « Afficher sur les devis » et « Afficher sur les factures » de Mon profil étaient enregistrées,
  // mais aucun document ne les lisait : l'IBAN s'imprimait partout.
  it.each([
    [{ paiement_mention_devis: false, paiement_mention_facture: true }, false, true],
    [{ paiement_mention_devis: true, paiement_mention_facture: false }, true, false],
    [{ paiement_mention_devis: false, paiement_mention_facture: false }, false, false],
    [{ paiement_mention_devis: null }, true, true],
    [{}, true, true],
  ])('cases de Mon profil %o : sur un devis %s, sur une facture %s', async (cases, surDevis, surFacture) => {
    const rib = { iban: 'FR76 EXEMPLE', bic: 'BICEXEMPLE' }
    vi.stubGlobal('fetch', vi.fn(async () => reponse({ paiement_modes: [{ type: 'virement', actif: true, ...rib }], ...cases })))
    expect(await chargerRibProfil('devis')).toEqual(surDevis ? rib : null)
    expect(await chargerRibProfil('facture')).toEqual(surFacture ? rib : null)
  })

  it('aucun virement, réponse en erreur, session absente ou réseau coupé : null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse({ paiement_modes: [{ type: 'cheque' }] })))
    expect(await chargerRibProfil('facture')).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse({}, false)))
    expect(await chargerRibProfil('facture')).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('hors ligne')))
    expect(await chargerRibProfil('facture')).toBeNull()
    getSession.mockResolvedValue({ data: { session: null } })
    const sansSession = vi.fn()
    vi.stubGlobal('fetch', sansSession)
    expect(await chargerRibProfil('facture')).toBeNull()
    expect(sansSession).not.toHaveBeenCalled()
  })

  it('le délai borne toute la lecture, session comprise : l\'émission n\'attend jamais plus', async () => {
    vi.useFakeTimers()
    try {
      // Session qui ne répond pas (verrou, rafraîchissement du jeton sur réseau lent).
      getSession.mockReturnValue(new Promise(() => {}))
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)
      const lecture = chargerRibProfil('facture', 300)
      await vi.advanceTimersByTimeAsync(300)
      expect(await lecture).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()

      // Session lente mais dans le délai : le RIB est lu.
      getSession.mockReturnValue(new Promise((resolve) => setTimeout(() => resolve({ data: { session: { access_token: 'jeton' } } }), 200)))
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse({ paiement_modes: [{ type: 'virement', iban: 'FR76 OK', bic: 'BIC' }] })))
      const seconde = chargerRibProfil('facture', 300)
      await vi.advanceTimersByTimeAsync(200)
      expect(await seconde).toEqual({ iban: 'FR76 OK', bic: 'BIC' })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('appliquerRibCourant', () => {
  const facture = { docType: 'facture', clientName: 'Marie Dubois', iban: 'FR76 ANCIEN', bic: 'ANCIENBIC' }

  it('RIB lu : il remplace celui hérité du devis', () => {
    expect(appliquerRibCourant(facture, { iban: 'FR76 NOUVEAU', bic: 'NOUVEAUBIC' })).toEqual({ docType: 'facture', clientName: 'Marie Dubois', iban: 'FR76 NOUVEAU', bic: 'NOUVEAUBIC' })
  })

  it('RIB illisible : le RIB hérité est retiré (le téléchargement relit le profil), sans modifier l\'original', () => {
    expect(appliquerRibCourant(facture, null)).toEqual({ docType: 'facture', clientName: 'Marie Dubois' })
    expect(facture.iban).toBe('FR76 ANCIEN')
  })
})
