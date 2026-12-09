import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GenerationActeModal } from '@/components/administrateur-judiciaire/modules/mandat/composants/GenerationActeModal'
import { Modal, ModalBody, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { MODELES_ACTES_EXPRESS, type CleActeExpress } from '@/lib/administrateur-judiciaire/domain/actes/actes-express'
import { feuillesALargeur, retirerFeuilles } from './regles-a-largeur'

/**
 * Décision du 02/12/2026, point #918 · 3, réponse A du référent métier : la fenêtre « État de frais & honoraires »
 * (génération express d'actes, tableau de bord et cockpit) sortait de l'écran sur téléphone, de 104 px à droite à
 * 375 px (159 px à 320 px), mesuré dans Chrome : croix de fermeture invisible, fin des lignes de l'acte et bouton
 * « Générer & envoyer » coupés. Cause : le filet de 58 « ─ » de l'en-tête et les lignes de pointillés de l'acte ne se
 * coupent pas (texte en pre-wrap) ; la fenêtre s'élargissait à leur mesure (455 px). Sous 769 px, le texte de l'acte
 * passe à la ligne n'importe où quand une ligne ne tient pas : la fenêtre garde la largeur de l'écran, son corps défile
 * comme celui des autres fenêtres du module. Réponses du référent métier du 07/12/2026, #956 · c1 A : la même correction
 * vaut pour les cinq autres actes express, ouverts dans cette même fenêtre et qui débordaient de la même façon
 * (« Convocation AG élective », « Notification d'ordonnance », « Mise en demeure (impayés) », « Requête en
 * prorogation », « Procès-verbal d'AG »). Rien ne change à partir de 769 px, ni dans les autres fenêtres du module (la
 * règle ne vise que le texte de l'acte). jsdom ne calcule pas la mise en page : ces tests vérifient les déclarations qui
 * s'appliquent à chaque largeur ; la mise en page a été mesurée dans Chrome (320, 375, 414, 540, 768, 769, 1024 et
 * 1440 px ; les cinq autres actes, correction simulée, à 320, 375 et 414 px).
 */

let racine: HTMLElement | null = null

afterEach(() => {
  cleanup()
  racine?.remove()
  racine = null
  retirerFeuilles()
})

/** Monte le cadre du module (#aj-root, cible du portail des fenêtres) et y rend l'élément. */
async function rendreDansLeModule(element: ReactElement): Promise<void> {
  racine = document.createElement('div')
  racine.id = 'aj-root'
  racine.lang = 'fr'
  document.body.appendChild(racine)
  await act(async () => {
    render(<ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>{element}</ToastContext.Provider>, {
      container: racine as HTMLElement,
    })
  })
}

/** Rend la fenêtre de l'acte express demandé et renvoie la zone qui porte le texte de l'acte. */
async function zoneDuTexte(cle: CleActeExpress, code: string): Promise<HTMLElement> {
  await rendreDansLeModule(<GenerationActeModal open tplKey={cle} initialCode={code} onClose={() => undefined} />)
  const dialogue = screen.getByRole('dialog')
  expect(dialogue.closest('#aj-root')).not.toBeNull()
  const zone = Array.from(dialogue.querySelectorAll<HTMLElement>('div')).find((element) =>
    Array.from(element.childNodes).some(
      (noeud) => noeud.nodeType === Node.TEXT_NODE && (noeud.textContent ?? '').includes('─'.repeat(58)),
    ),
  )
  expect(zone, 'zone du texte de l’acte introuvable').toBeDefined()
  return zone as HTMLElement
}

/** Démonte la fenêtre rendue, pour en rendre une autre dans le même essai. */
function demonter(): void {
  cleanup()
  racine?.remove()
  racine = null
}

/** Les cinq actes express autres que l'état de frais, ouverts dans la même fenêtre. */
const AUTRES_ACTES = (Object.keys(MODELES_ACTES_EXPRESS) as CleActeExpress[]).filter((cle) => cle !== 'etatfrais')

describe('fenêtre « État de frais & honoraires » sur téléphone : l’acte passe à la ligne (#918 · 3 A)', () => {
  for (const largeur of [320, 375, 768])
    it(`à ${largeur} px : une ligne trop longue (filet, pointillés) se coupe, la fenêtre tient`, async () => {
      feuillesALargeur(largeur)
      const zone = await zoneDuTexte('etatfrais', 'LM')
      expect(getComputedStyle(zone).overflowWrap).toBe('anywhere')
      // Le texte garde ses retours à la ligne et ses indentations ; il défile toujours dans sa zone.
      expect(getComputedStyle(zone).whiteSpace).toBe('pre-wrap')
      expect(getComputedStyle(zone).overflow).toBe('auto')
    })

  for (const largeur of [769, 1024, 1440])
    it(`à ${largeur} px : rien ne change (aucune coupure dans les mots)`, async () => {
      feuillesALargeur(largeur)
      const zone = await zoneDuTexte('etatfrais', 'LM')
      expect(getComputedStyle(zone).overflowWrap).not.toBe('anywhere')
    })

  it('à 375 px : les autres fenêtres du module ne changent pas', async () => {
    feuillesALargeur(375)
    await rendreDansLeModule(
      <Modal open onClose={() => undefined} size="lg" labelledBy="autre-t">
        <ModalHeader id="autre-t" title="Autre fenêtre" onClose={() => undefined} />
        <ModalBody>
          <div style={{ whiteSpace: 'pre-wrap', maxHeight: 380, overflow: 'auto' }}>{'─'.repeat(58)}</div>
        </ModalBody>
      </Modal>,
    )
    const dialogue = screen.getByRole('dialog')
    for (const element of [dialogue, ...Array.from(dialogue.querySelectorAll<HTMLElement>('*'))])
      expect(getComputedStyle(element).overflowWrap).not.toBe('anywhere')
  })
})

describe('les cinq autres actes express sur téléphone : même correction (réponses du référent métier du 07/12/2026, #956 · c1 A)', () => {
  it('ce sont bien les cinq autres actes du panneau', () => {
    expect(AUTRES_ACTES).toEqual(['convocation', 'notification', 'misedemeure', 'requete', 'pv'])
  })

  for (const largeur of [320, 375, 768])
    it(`à ${largeur} px : le texte de chacun passe à la ligne comme l’état de frais, la fenêtre tient`, async () => {
      feuillesALargeur(largeur)
      for (const cle of AUTRES_ACTES) {
        const zone = await zoneDuTexte(cle, MODELES_ACTES_EXPRESS[cle].code)
        expect(getComputedStyle(zone).overflowWrap, cle).toBe('anywhere')
        expect(getComputedStyle(zone).whiteSpace, cle).toBe('pre-wrap')
        expect(getComputedStyle(zone).overflow, cle).toBe('auto')
        demonter()
      }
    })

  for (const largeur of [769, 1024, 1440])
    it(`à ${largeur} px : rien ne change pour eux (aucune coupure dans les mots)`, async () => {
      feuillesALargeur(largeur)
      for (const cle of AUTRES_ACTES) {
        const zone = await zoneDuTexte(cle, MODELES_ACTES_EXPRESS[cle].code)
        expect(getComputedStyle(zone).overflowWrap, cle).not.toBe('anywhere')
        demonter()
      }
    })
})
