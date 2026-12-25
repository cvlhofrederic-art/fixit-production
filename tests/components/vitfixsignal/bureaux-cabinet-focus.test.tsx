// @vitest-environment jsdom
// tests/components/vitfixsignal/bureaux-cabinet-focus.test.tsx
//
// Fenêtre « Bureaux » : focus sur le champ du nouveau nom quand « Renommer » est activé juste après l'affichage de la liste.
// Les minuteurs à 0 ms passent ici avant les effets différés de React, comme il arrive sur un serveur de contrôle chargé :
// l'effet de l'affichage précédent s'exécutait alors après le clic et consommait la demande de focus avant que le champ
// n'existe (échec vu le 25/12/2026 sur « champ prérempli » de bureaux-cabinet.test.tsx).

import { describe, it, expect, vi, afterEach } from 'vitest'

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TEXTES_GESTION_QR as G } from '@/lib/vitfixsignal/affichage-gestion'
import { remplir } from '@/lib/coproprietaire/textes'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const { default: BureauxCabinetQr } = await import('@/components/vitfixsignal/BureauxCabinetQr')

const B = G.bureaux.fenetre
const CABINET = { id: 'a0000000-0000-4000-8000-0000000000a1', nom: 'Cabinet Exemple' }
const NORD = {
  id: 'b0000000-0000-4000-8000-0000000000b1', nom: 'Nord', ferme: false, cabinetId: CABINET.id, fermeLe: null,
  creeLe: '2026-11-19T08:00:00+00:00', nbGestionnaires: 0, nbCoproprietes: 0,
}

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('fenêtre des bureaux : focus après un clic immédiat', () => {
  it('« Renommer » dès l’affichage de la liste : le focus arrive dans le champ', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ bureaux: [NORD] }), { status: 200, headers: { 'content-type': 'application/json' } })))
    const minuteur = globalThis.setTimeout
    vi.stubGlobal('setTimeout', ((suite: () => void, delai?: number) => (delai ? minuteur(suite, delai) : queueMicrotask(suite))) as unknown as typeof setTimeout)
    render(<BureauxCabinetQr cabinet={CABINET} onFermer={() => {}} onModifie={async () => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: remplir(B.renommerNomme, { nom: 'Nord' }) }))
    expect(document.activeElement).toBe(screen.getByLabelText(remplir(B.nouveauNom, { nom: 'Nord' })))
  })
})
