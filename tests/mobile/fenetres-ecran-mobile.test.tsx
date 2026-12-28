/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi) : ses fenêtres passent
 * devant la barre de navigation du bas (constat du 23/12/2026). Collées en bas de l'écran, elles finissent par leur
 * bouton de validation : « + Créer le RDV » et « + Créer le motif » étaient entièrement sous la barre.
 *
 * jsdom ne met rien en page : l'essai lit l'ordre d'empilement sur les classes. Les fenêtres et la barre sont des éléments
 * `fixed` du même contexte (la racine de la page n'en crée pas d'autre) : le plus grand z-index passe devant et, à
 * égalité, le dernier écrit. Les boutons eux-mêmes ont été vus et touchés au navigateur, à 360×640, 390×844 et 412×915.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

const RDV = { id: 'rdv-1', artisan_id: 'fiche-artisan', status: 'confirmed' }
const OUVERTURES: Record<string, unknown> = {
  setShowNewRdv: true, setMotifModal: true, setShowDevisModal: true, setShowComplianceModal: true,
  openArtisanMessages: RDV, setProofBooking: RDV,
}

// Section de l'onglet ouvert, réduite aux boutons qui ouvrent les fenêtres de la page.
function SectionReduite(props: Record<string, ((valeur: unknown) => void) | undefined>) {
  return Object.keys(OUVERTURES).filter((nom) => props[nom]).map((nom) => (
    <button key={nom} type="button" onClick={() => props[nom]?.(OUVERTURES[nom])}>{nom}</button>
  ))
}

const banc = creerBancEcranMobile()
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(banc, SectionReduite))) vi.doMock(chemin, fabrique)

const niveau = (element: Element) => Number(/\bz-\[?(\d+)/.exec(element.className)?.[1])
const passeDevant = (dessus: Element, dessous: Element) => niveau(dessus) > niveau(dessous)
  || (niveau(dessus) === niveau(dessous) && Boolean(dessous.compareDocumentPosition(dessus) & Node.DOCUMENT_POSITION_FOLLOWING))

async function ouvrirFenetre(onglet: string, ouverture: string): Promise<void> {
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText(onglet, {}, { timeout: 5000 }))
  fireEvent.click(screen.getByRole('button', { name: ouverture }))
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 390) // la preuve d'intervention refuse un grand écran
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
})
afterEach(() => vi.unstubAllGlobals())

it.each([
  ['nouveau rendez-vous', 'mob.nav.home', 'setShowNewRdv', '+ mob.createRdv'],
  ['nouveau motif', 'mob.nav.home', 'setMotifModal', '+ mob.createMotif'],
  ['devis rapide', 'mob.nav.home', 'setShowDevisModal', '✨ mob.quickQuote.generate'],
  ['messages d’un rendez-vous', 'mob.nav.home', 'openArtisanMessages', '➤'],
  ['preuve d’intervention', 'mob.nav.home', 'setProofBooking', 'mob.pow.next →'],
  ['document de conformité', 'mob.nav.docs', 'setShowComplianceModal', 'common.save'],
])('fenêtre « %s » : devant la barre du bas', async (_nom, onglet, ouverture, validation) => {
  await ouvrirFenetre(onglet, ouverture)
  const fenetre = (await screen.findByRole('button', { name: validation })).closest('.fixed.inset-0')!
  expect(passeDevant(fenetre, screen.getByRole('navigation'))).toBe(true)
})

// Un champ `flex-1` ne descend pas sous sa largeur d'origine sans `min-w-0` : à deux, « Max » sortait de l'écran à droite.
it('fenêtre « nouveau motif » : les prix « Min » et « Max » se partagent la largeur', async () => {
  await ouvrirFenetre('mob.nav.home', 'setMotifModal')
  for (const champ of ['Min', 'Max']) expect(screen.getByPlaceholderText(champ)).toHaveClass('flex-1', 'min-w-0')
})
