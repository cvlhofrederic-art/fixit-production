import { describe, expect, it, vi } from 'vitest'
import { chargerReglageConstatDdeQr, reglerConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/api-reglage'

// Appels du navigateur pour le réglage du constat d'un cabinet (écran du super admin) ; fetch injecté.
// Plan Signal'Eau du 09/12/2026, tâche 3 : le réglage rendu porte aussi les couleurs de l'outil et le lien d'invitation.

const K1 = 'ca000000-0000-4000-8000-000000000001'
const REGLAGE = {
  active: true, activeLe: '2026-12-07T10:00:00+00:00', logo: false, logoLe: null, adresse: '1 place Fictive, 75000 Paris',
  couleurPrincipale: '#1565c0', couleurAccent: null, lien: true, lienLe: '2026-12-09T10:00:00+00:00',
}
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } })

describe('réglage du constat dégât des eaux : appels du navigateur', () => {
  it('lecture : GET de la route du cabinet, cookies de session, jamais en cache', async () => {
    const f = vi.fn(async () => json({ reglage: REGLAGE, langue: 'pt' }))
    expect(await chargerReglageConstatDdeQr(K1, f as unknown as typeof fetch)).toEqual({ ok: true, reglage: REGLAGE, langue: 'pt', modifie: false })
    expect(f).toHaveBeenCalledWith(`/api/vitfixsignal/cabinets/${K1}/constat-dde`, { cache: 'no-store', credentials: 'same-origin', method: 'GET' })
  })

  it('écriture : PUT de l’état complet, couleurs et lien compris (tâche 8)', async () => {
    const f = vi.fn(async () => json({ reglage: REGLAGE, modifie: true }))
    const saisie = { active: true, logo: false, adresse: REGLAGE.adresse, accordEcrit: true, couleurPrincipale: '#1565c0', couleurAccent: null, lien: true }
    expect(await reglerConstatDdeQr(K1, saisie, f as unknown as typeof fetch)).toEqual({ ok: true, reglage: REGLAGE, langue: 'fr', modifie: true })
    expect(f).toHaveBeenCalledWith(`/api/vitfixsignal/cabinets/${K1}/constat-dde`, {
      cache: 'no-store', credentials: 'same-origin', method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saisie),
    })
  })

  it.each([
    [503, { error: 'base_absente' }, 'base_absente'],
    [403, { error: 'interdit' }, 'interdit'],
    [404, { error: 'introuvable' }, 'introuvable'],
    [400, { error: 'invalide', details: 'adresse' }, 'invalide'],
    [429, { error: 'trop_de_demandes' }, 'trop_de_demandes'],
    [500, { error: 'serveur' }, 'serveur'],
  ])('réponse %i : code %s', async (status, corps, code) => {
    expect(await chargerReglageConstatDdeQr(K1, (async () => json(corps, status)) as unknown as typeof fetch)).toEqual({ ok: false, code })
  })

  it.each([
    // Tâche 8 : couleur refusée par le contrôle du contraste du serveur ; fonction du 09/12/2026 absente.
    [400, { error: 'couleur_illisible' }, 'couleur_illisible'],
    [409, { error: 'migration_requise' }, 'migration_requise'],
    // Les autres réponses gardent leur code commun.
    [409, { error: 'a_reverifier' }, 'a_reverifier'],
    [400, { error: 'migration_requise' }, 'invalide'],
    [409, { error: 'couleur_illisible' }, 'invalide'],
  ])('écriture, réponse %i %j : code %s', async (status, corps, code) => {
    const saisie = { active: false, logo: false, adresse: '', accordEcrit: false, couleurPrincipale: '#ffff00', couleurAccent: null, lien: false }
    expect(await reglerConstatDdeQr(K1, saisie, (async () => json(corps, status)) as unknown as typeof fetch)).toEqual({ ok: false, code })
  })

  it('réseau coupé : code reseau, jamais d’exception ; réponse d’une autre forme : serveur', async () => {
    const coupe = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    expect(await chargerReglageConstatDdeQr(K1, coupe)).toEqual({ ok: false, code: 'reseau' })
    for (const corps of [
      null, {}, { reglage: { active: 'oui' } }, { reglage: { ...REGLAGE, activeLe: 3 } },
      { reglage: { ...REGLAGE, lien: undefined } }, { reglage: { ...REGLAGE, lienLe: 3 } }, { reglage: { ...REGLAGE, couleurAccent: undefined } },
      { reglage: { ...REGLAGE, couleurPrincipale: 'red;background:url(x)' } }, { reglage: { ...REGLAGE, couleurPrincipale: '#1565C0' } },
    ]) {
      expect(await chargerReglageConstatDdeQr(K1, (async () => json(corps)) as unknown as typeof fetch)).toEqual({ ok: false, code: 'serveur' })
    }
  })
})
