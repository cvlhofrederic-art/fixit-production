import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { FormModal } from '@/components/administrateur-judiciaire/ui/FormModal'
import { ToastProvider, useToast, type OptionsToast } from '@/components/administrateur-judiciaire/ui/toast'
import { SELECTEUR_FOCUSABLES } from '@/components/administrateur-judiciaire/ui/clavier'
import { retirerLeFocusDesBoutonsGrises } from './focus-bouton-grise'

/**
 * Décision du 03/12/2026, point #934 · c4 (5), réponse A du référent métier : « La touche Tab n'atteint pas le × du refus,
 * fenêtre ouverte : à corriger dans une PR à part. » Option retenue, pour toutes les fenêtres du module (Modal) : avec une
 * fenêtre ouverte et un message affiché au-dessus d'elle, Tab et Maj+Tab atteignent le × du message, puis reviennent dans
 * la fenêtre ; Échap ferme toujours la fenêtre ; le focus ne part jamais sur la page derrière la fenêtre. Rien ne change à
 * l'écran.
 *
 * Le DOM suit celui du module : #aj-root contient l'écran et la zone des messages du ToastProvider, puis les fenêtres
 * (portails rendus dans #aj-root après elle).
 */

const TITRE_REFUS = 'Enregistrement impossible : Compte fictif'

const REFUS: OptionsToast = {
  kind: 'warn',
  title: TITRE_REFUS,
  desc: 'Le solde d’ouverture ne suit pas le dernier arrêté du compte clôturé.',
  duration: 0,
}

/**
 * Laisse passer les microtâches : la fenêtre suit la page par des MutationObserver, dont les rappels passent après le
 * changement (dans le navigateur, avant la touche suivante).
 */
const laisserPasser = () =>
  act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

/** Appui sur une touche depuis l'élément actif (l'événement remonte jusqu'à document). Renvoie false si empêché. */
const appuyer = (key: string, shiftKey = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey })

/**
 * Tab (ou Maj+Tab) avec l'avance du navigateur, que jsdom ne fait pas : si la fenêtre laisse passer la touche, le focus va à
 * l'élément focusable suivant (ou précédent) dans l'ordre du document, comme le navigateur sans tabindex positif (aucun dans
 * le module). Renvoie false si la fenêtre a déplacé le focus elle-même.
 */
const tabuler = (arriere = false) => {
  const laissePasser = appuyer('Tab', arriere)
  if (laissePasser) {
    const ordre = Array.from(document.querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES))
    const index = ordre.indexOf(document.activeElement as HTMLElement)
    if (index !== -1) ordre[index + (arriere ? -1 : 1)]?.focus()
  }
  return laissePasser
}

const dialogues = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]'))
/** Dialogue du dessus (le dernier rendu). */
const fenetre = () => dialogues().at(-1) as HTMLElement
/** Premier élément de la fenêtre qui reçoit le focus : son bouton « Fermer ». */
const premierDeLaFenetre = () => fenetre().querySelector<HTMLButtonElement>('.modal-close') as HTMLButtonElement
/** Boutons × des messages affichés, dans l'ordre d'affichage. */
const croixDesMessages = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.vfx-toast .vfx-toast__close'))
const titresDesMessages = () => Array.from(document.querySelectorAll('.vfx-toast__title')).map((titre) => titre.textContent)

/** Écran fictif : un bouton de la page avant et après, une fenêtre « Modifier le compte » dont « Enregistrer » refuse. */
function EcranAvecFenetre({ refus = [REFUS] }: { refus?: readonly OptionsToast[] }) {
  const { push } = useToast()
  const [ouvert, setOuvert] = useState(false)
  const fermer = () => setOuvert(false)
  return (
    <>
      <button type="button">Bouton de la page</button>
      <button type="button" onClick={() => setOuvert(true)}>
        Modifier le compte
      </button>
      <Modal open={ouvert} onClose={fermer} labelledBy="compte-t">
        <ModalHeader id="compte-t" title="Modifier le compte" onClose={fermer} />
        <ModalBody>
          <input aria-label="Libellé" />
        </ModalBody>
        <ModalFooter>
          <button type="button" onClick={fermer}>
            Annuler
          </button>
          <button type="button" onClick={() => refus.forEach((options) => push(options))}>
            Enregistrer
          </button>
        </ModalFooter>
      </Modal>
      <button type="button">Autre bouton de la page</button>
    </>
  )
}

/** Rend l'écran dans #aj-root, comme le module. */
function rendre(element: ReactElement) {
  const racine = document.createElement('div')
  racine.id = 'aj-root'
  document.body.appendChild(racine)
  return render(<ToastProvider>{element}</ToastProvider>, { container: racine })
}

/** Ouvre la fenêtre et clique sur « Enregistrer » : le refus s'affiche, le focus reste sur « Enregistrer ». */
function ouvrirEtRefuser() {
  const ouvrir = screen.getByRole('button', { name: 'Modifier le compte' })
  ouvrir.focus()
  fireEvent.click(ouvrir)
  const enregistrer = screen.getByRole('button', { name: 'Enregistrer' })
  enregistrer.focus()
  fireEvent.click(enregistrer)
  return { ouvrir, enregistrer }
}

beforeEach(() => {
  document.body.style.overflow = ''
})

afterEach(() => {
  document.getElementById('aj-root')?.remove()
})

describe('Fenêtre ouverte, message de refus affiché : Tab atteint le × du message (décision du 03/12/2026, point #934 · c4 (5))', () => {
  it('Tab depuis le dernier élément de la fenêtre : le × du refus ; Tab encore : le premier élément de la fenêtre', () => {
    rendre(<EcranAvecFenetre />)
    const { enregistrer } = ouvrirEtRefuser()
    expect(titresDesMessages()).toEqual([TITRE_REFUS])
    expect(document.activeElement).toBe(enregistrer)
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
  })

  it('Maj+Tab depuis le premier élément de la fenêtre : le × du refus ; Maj+Tab encore : le dernier élément de la fenêtre', () => {
    rendre(<EcranAvecFenetre />)
    const { enregistrer } = ouvrirEtRefuser()
    premierDeLaFenetre().focus()
    expect(appuyer('Tab', true)).toBe(false)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    expect(appuyer('Tab', true)).toBe(false)
    expect(document.activeElement).toBe(enregistrer)
  })

  it('deux messages : Tab, Tab, Tab depuis « Enregistrer » puis Maj+Tab, Maj+Tab, Maj+Tab ; de l’un à l’autre, le navigateur avance seul', () => {
    rendre(<EcranAvecFenetre refus={[REFUS, { ...REFUS, title: 'Enregistrement impossible : Compte de passage' }]} />)
    const { enregistrer } = ouvrirEtRefuser()
    const [premiere, seconde] = croixDesMessages()
    expect(tabuler()).toBe(false)
    expect(document.activeElement).toBe(premiere)
    // Les × se suivent dans la zone des messages : la fenêtre laisse la touche au navigateur, qui passe de l'un à l'autre.
    expect(tabuler()).toBe(true)
    expect(document.activeElement).toBe(seconde)
    expect(tabuler()).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
    expect(tabuler(true)).toBe(false)
    expect(document.activeElement).toBe(seconde)
    expect(tabuler(true)).toBe(true)
    expect(document.activeElement).toBe(premiere)
    expect(tabuler(true)).toBe(false)
    expect(document.activeElement).toBe(enregistrer)
  })

  it('Échap, focus sur le × du refus : la fenêtre se ferme comme avant, le refus reste affiché, le focus revient au bouton qui l’a ouverte', () => {
    rendre(<EcranAvecFenetre />)
    const { ouvrir } = ouvrirEtRefuser()
    appuyer('Tab')
    expect(document.activeElement).toBe(croixDesMessages()[0])
    appuyer('Escape')
    expect(dialogues()).toHaveLength(0)
    expect(titresDesMessages()).toEqual([TITRE_REFUS])
    expect(document.activeElement).toBe(ouvrir)
  })

  it('× du refus activé au clavier : le refus se ferme ; le focus revient tout de suite sur « Enregistrer », d’où l’on venait, jamais sur la page derrière (#957 · c3 B)', async () => {
    rendre(<EcranAvecFenetre />)
    const { enregistrer } = ouvrirEtRefuser()
    appuyer('Tab')
    expect(document.activeElement).toBe(croixDesMessages()[0])
    fireEvent.click(croixDesMessages()[0])
    await laisserPasser()
    expect(titresDesMessages()).toEqual([])
    expect(dialogues()).toHaveLength(1)
    expect(document.activeElement).toBe(enregistrer)
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
  })

  it('Maj+Tab depuis le × de la fenêtre, puis × du refus activé : le focus revient tout de suite sur le × de la fenêtre (#957 · c3 B)', async () => {
    rendre(<EcranAvecFenetre />)
    const { enregistrer } = ouvrirEtRefuser()
    premierDeLaFenetre().focus()
    appuyer('Tab', true)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    fireEvent.click(croixDesMessages()[0])
    await laisserPasser()
    expect(document.activeElement).toBe(premierDeLaFenetre())
    expect(appuyer('Tab', true)).toBe(false)
    expect(document.activeElement).toBe(enregistrer)
  })

  it('focus sur le document sans message fermé (clic sur un texte de la fenêtre) : Tab reste natif, comme avant', () => {
    rendre(<EcranAvecFenetre />)
    ouvrirEtRefuser()
    ;(document.activeElement as HTMLElement).blur()
    expect(document.activeElement).toBe(document.body)
    expect(appuyer('Tab')).toBe(true)
    expect(appuyer('Tab', true)).toBe(true)
  })

  it('sans message affiché : le piège de la fenêtre est inchangé', () => {
    rendre(<EcranAvecFenetre refus={[]} />)
    const { enregistrer } = ouvrirEtRefuser()
    expect(titresDesMessages()).toEqual([])
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
    expect(appuyer('Tab', true)).toBe(false)
    expect(document.activeElement).toBe(enregistrer)
    screen.getByLabelText('Libellé').focus()
    expect(appuyer('Tab')).toBe(true)
  })

  it('fenêtres empilées : seule celle du dessus passe par le × du message, puis le focus revient en elle', () => {
    function DeuxFenetres() {
      const { push } = useToast()
      const [piece, setPiece] = useState(false)
      return (
        <>
          <Modal open onClose={() => undefined} labelledBy="dossier-t">
            <ModalHeader id="dossier-t" title="Dossier" onClose={() => undefined} />
            <ModalBody>
              <button type="button" onClick={() => setPiece(true)}>
                Ouvrir la pièce
              </button>
            </ModalBody>
          </Modal>
          <Modal open={piece} onClose={() => setPiece(false)} labelledBy="piece-t">
            <ModalHeader id="piece-t" title="Pièce" onClose={() => setPiece(false)} />
            <ModalBody>
              <button type="button" onClick={() => push(REFUS)}>
                Enregistrer la pièce
              </button>
            </ModalBody>
          </Modal>
        </>
      )
    }
    rendre(<DeuxFenetres />)
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir la pièce' }))
    const enregistrerPiece = screen.getByRole('button', { name: 'Enregistrer la pièce' })
    enregistrerPiece.focus()
    fireEvent.click(enregistrerPiece)
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
    expect(fenetre().getAttribute('aria-labelledby')).toBe('piece-t')
  })

  it('fenêtre de saisie du module (FormModal) : Tab passe aussi par le × du message', () => {
    function EcranFormulaire() {
      const { push } = useToast()
      return (
        <>
          <button type="button" onClick={() => push(REFUS)}>
            Refuser
          </button>
          <FormModal
            open
            onClose={() => undefined}
            title="Nouvel ordre de service"
            fields={[{ label: 'Objet', name: 'objet' }]}
          />
        </>
      )
    }
    rendre(<EcranFormulaire />)
    fireEvent.click(screen.getByRole('button', { name: 'Refuser' }))
    const focusables = Array.from(fenetre().querySelectorAll<HTMLElement>('button:not([disabled]),input,select,textarea'))
    focusables.at(-1)?.focus()
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
  })
})

/** Promesse que le test résout lui-même : l'écriture dans la base, en attente pendant que le bouton est grisé. */
function differe() {
  let resoudre: () => void = () => undefined
  const promesse = new Promise<void>((fin) => {
    resoudre = fin
  })
  return { promesse, resoudre }
}

/**
 * Fenêtre bâtie comme les 9 relevées le 07/12/2026 (compte bancaire, clôture du compte, nouvel arrêté, abandon d'un arrêté,
 * trois fenêtres des appels de fonds, fiche sinistre, envoi au prestataire) : « Enregistrer » est grisé (disabled) pendant
 * l'écriture, puis la fenêtre reste ouverte et un refus s'affiche.
 */
function EcranEnregistrementGrise({ base, refus = [REFUS] }: { base: () => Promise<void>; refus?: readonly OptionsToast[] }) {
  const { push } = useToast()
  const [ouvert, setOuvert] = useState(false)
  const [enCours, setEnCours] = useState(false)
  const fermer = () => setOuvert(false)
  const enregistrer = async () => {
    setEnCours(true)
    await base()
    refus.forEach((options) => push(options))
    setEnCours(false)
  }
  return (
    <>
      <button type="button">Bouton de la page</button>
      <button type="button" onClick={() => setOuvert(true)}>
        Modifier le compte
      </button>
      <Modal open={ouvert} onClose={fermer} labelledBy="compte-t">
        <ModalHeader id="compte-t" title="Modifier le compte" onClose={fermer} />
        <ModalBody>
          <input aria-label="Libellé" />
        </ModalBody>
        <ModalFooter>
          <button type="button" onClick={fermer}>
            Annuler
          </button>
          <button type="button" onClick={() => void enregistrer()} disabled={enCours}>
            Enregistrer
          </button>
        </ModalFooter>
      </Modal>
    </>
  )
}

describe('Réponses du référent métier du 07/12/2026 : focus après un refus et après un message fermé (#957 · c1 A, c3 B)', () => {
  let chrome: ReturnType<typeof retirerLeFocusDesBoutonsGrises>

  beforeEach(() => {
    chrome = retirerLeFocusDesBoutonsGrises()
  })

  afterEach(() => {
    chrome.arreter()
    vi.useRealTimers()
  })

  /** Ouvre la fenêtre et active « Enregistrer » (Entrée ou clic) : le bouton se grise, l'écriture attend la base. */
  async function ouvrirEtEnregistrer() {
    const ouvrir = screen.getByRole('button', { name: 'Modifier le compte' })
    ouvrir.focus()
    fireEvent.click(ouvrir)
    const enregistrer = screen.getByRole('button', { name: 'Enregistrer' })
    enregistrer.focus()
    fireEvent.click(enregistrer)
    await laisserPasser()
    return enregistrer
  }

  it('c1 : « Enregistrer » grisé pendant l’enregistrement perd le focus (Chrome), puis refus : le focus revient sur « Enregistrer » ; Tab va au × du refus, puis au × de la fenêtre', async () => {
    const base = differe()
    rendre(<EcranEnregistrementGrise base={() => base.promesse} />)
    const enregistrer = await ouvrirEtEnregistrer()
    expect(enregistrer).toBeDisabled()
    expect(chrome.retraits()).toBe(1)
    expect(document.activeElement).toBe(document.body)
    await act(async () => {
      base.resoudre()
      await base.promesse
    })
    await laisserPasser()
    expect(titresDesMessages()).toEqual([TITRE_REFUS])
    expect(enregistrer).toBeEnabled()
    expect(document.activeElement).toBe(enregistrer)
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(croixDesMessages()[0])
    expect(appuyer('Tab')).toBe(false)
    expect(document.activeElement).toBe(premierDeLaFenetre())
  })

  it('c1 : focus posé sur un autre élément de la fenêtre pendant l’enregistrement (« Libellé ») : il y reste après le refus', async () => {
    const base = differe()
    rendre(<EcranEnregistrementGrise base={() => base.promesse} />)
    await ouvrirEtEnregistrer()
    const libelle = screen.getByLabelText('Libellé')
    libelle.focus()
    await act(async () => {
      base.resoudre()
      await base.promesse
    })
    await laisserPasser()
    expect(titresDesMessages()).toEqual([TITRE_REFUS])
    expect(document.activeElement).toBe(libelle)
  })

  it('c1 puis c3 : refus, Tab jusqu’au × du refus, Entrée : le refus se ferme, le focus revient tout de suite sur « Enregistrer »', async () => {
    const base = differe()
    rendre(<EcranEnregistrementGrise base={() => base.promesse} />)
    const enregistrer = await ouvrirEtEnregistrer()
    await act(async () => {
      base.resoudre()
      await base.promesse
    })
    await laisserPasser()
    appuyer('Tab')
    fireEvent.click(croixDesMessages()[0])
    await laisserPasser()
    expect(titresDesMessages()).toEqual([])
    expect(document.activeElement).toBe(enregistrer)
  })

  it('c3 : deux messages, second × atteint par Tab, Tab puis activé : le focus revient sur « Enregistrer » ; le premier message reste', async () => {
    rendre(<EcranAvecFenetre refus={[REFUS, { ...REFUS, title: 'Enregistrement impossible : Compte de passage' }]} />)
    const { enregistrer } = ouvrirEtRefuser()
    tabuler()
    tabuler()
    const seconde = croixDesMessages()[1]
    expect(document.activeElement).toBe(seconde)
    fireEvent.click(seconde)
    await laisserPasser()
    expect(titresDesMessages()).toEqual([TITRE_REFUS])
    expect(document.activeElement).toBe(enregistrer)
  })

  it('c3 : message court parti seul (6 s) pendant que son × a le focus : le focus revient tout de suite sur « Enregistrer »', async () => {
    vi.useFakeTimers()
    rendre(<EcranAvecFenetre refus={[{ kind: 'warn', title: 'Enregistrement impossible' }]} />)
    const { enregistrer } = ouvrirEtRefuser()
    appuyer('Tab')
    expect(document.activeElement).toBe(croixDesMessages()[0])
    act(() => {
      vi.advanceTimersByTime(6000)
    })
    await laisserPasser()
    expect(titresDesMessages()).toEqual([])
    expect(document.activeElement).toBe(enregistrer)
  })

  it('c3 : message court parti seul sans avoir le focus : le focus reste où il est (« Libellé »)', async () => {
    vi.useFakeTimers()
    rendre(<EcranAvecFenetre refus={[{ kind: 'warn', title: 'Enregistrement impossible' }]} />)
    ouvrirEtRefuser()
    const libelle = screen.getByLabelText('Libellé')
    libelle.focus()
    act(() => {
      vi.advanceTimersByTime(6000)
    })
    await laisserPasser()
    expect(titresDesMessages()).toEqual([])
    expect(document.activeElement).toBe(libelle)
  })

  it('c3 : élément d’où l’on venait retiré de la fenêtre entre-temps : le focus va au premier élément de la fenêtre, jamais sur la page derrière', async () => {
    function FenetreSansRetour() {
      const { push } = useToast()
      const [envoye, setEnvoye] = useState(false)
      return (
        <Modal open onClose={() => undefined} labelledBy="envoi-t">
          <ModalHeader id="envoi-t" title="Envoi" onClose={() => undefined} />
          <ModalBody>
            {!envoye && (
              <button
                type="button"
                onClick={() => {
                  push(REFUS)
                  setEnvoye(true)
                }}
              >
                Envoyer
              </button>
            )}
          </ModalBody>
        </Modal>
      )
    }
    rendre(<FenetreSansRetour />)
    const envoyer = screen.getByRole('button', { name: 'Envoyer' })
    envoyer.focus()
    fireEvent.click(envoyer)
    croixDesMessages()[0].focus()
    fireEvent.click(croixDesMessages()[0])
    await laisserPasser()
    expect(titresDesMessages()).toEqual([])
    expect(document.activeElement).toBe(premierDeLaFenetre())
  })
})
