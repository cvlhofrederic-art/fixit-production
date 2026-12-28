/**
 * Fin d'une intervention dans l'appli des artisans (app/(commun)/pro/mobile/page.tsx), par la page entière : photos, note,
 * signature, puis demande du texte du rapport remis au client (28/12/2026). La langue de l'écran et le jour du téléphone
 * partent avec la note de l'artisan, sans les notes du rendez-vous ; l'écran n'attend pas la réponse.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'
import { dansLeFuseau } from '../helpers/fuseau'

const banc = creerBancEcranMobile()
const RDV = { id: 'rdv', booking_date: '2026-12-22', booking_time: '10:00:00', status: 'confirmed', notes: 'Client: Ana Exemplo | Tel: 900000000' }
/** L'accueil, réduit à l'ouverture de la fin d'intervention. */
const Accueil = ({ setProofBooking }: { setProofBooking?: (rdv: object) => void }) =>
  (setProofBooking ? <button onClick={() => setProofBooking(RDV)}>terminer</button> : null)
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(banc, Accueil))) vi.doMock(chemin, fabrique)

const demandes = vi.fn()
const suivant = (nom: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name: nom })
async function troisPhotos(nom: RegExp) {
  // L'appareil photo du téléphone rend une photo à la fois.
  for (const n of ['1', '2', '3']) {
    fireEvent.change(document.querySelector('input[capture]')!, { target: { files: [new File([n], `${n}.png`, { type: 'image/png' })] } })
  }
  await waitFor(() => expect(suivant(nom).disabled).toBe(false))
  fireEvent.click(suivant(nom))
}

async function terminer(note: string): Promise<void> {
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText('terminer', {}, { timeout: 10_000 }))
  await troisPhotos(/mob\.pow\.next/)
  fireEvent.click(suivant(/mob\.pow\.next/)) // photos pendant : facultatives
  fireEvent.change(document.querySelector('.z-50 textarea')!, { target: { value: note } })
  await troisPhotos(/mob\.pow\.clientSignature/)
  const cadre = document.querySelector('svg[height="160"]')!
  for (const clientX of [1, 2, 3]) { fireEvent.mouseDown(cadre, { clientX }); fireEvent.mouseUp(cadre) }
  fireEvent.click(suivant(/mob\.pow\.validateFinish/))
  await waitFor(() => expect(demandes).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(document.querySelector('svg[height="160"]')).toBeNull())
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T23:30:00Z') })
  vi.stubGlobal('innerWidth', 390)
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, options?: RequestInit) => {
    if (!String(adresse).endsWith('/api/rapport-ia')) return Response.json({ data: [] })
    demandes(JSON.parse(String(options?.body)))
    return new Promise(() => undefined) // jamais de réponse
  }))
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true, value: { getCurrentPosition: (trouve: (lieu: object) => void) => trouve({ coords: { latitude: 1, longitude: 1 } }) },
  })
  banc.reponseEcriture.mockResolvedValue({ data: [{ ...RDV, status: 'completed' }], error: null, status: 200 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'geolocation')
  localStorage.clear()
  demandes.mockClear()
})

describe('fin d’intervention : texte du rapport', () => {
  dansLeFuseau('Europe/Paris')

  it.each([['pt', 'pt'], ['fr', 'fr'], ['en', 'fr']])('écran %s : la note part avec la langue et le jour du téléphone', async (langue, attendue) => {
    banc.locale = langue
    await terminer('vedante substituído')
    // 0 h 30 à Paris : le jour du serveur est encore le 28.
    expect(demandes).toHaveBeenCalledWith({ booking_id: 'rdv', langue: attendue, jour: '2026-12-29', description: 'vedante substituído' })
  })

  it('sans note, le rapport est demandé quand même', async () => {
    banc.locale = 'fr'
    await terminer('')
    expect(demandes).toHaveBeenCalledWith({ booking_id: 'rdv', langue: 'fr', jour: '2026-12-29' })
  })
})
