'use client'

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CLASSE_ZONE_MESSAGES, SELECTEUR_FOCUSABLES } from '@/components/administrateur-judiciaire/ui/clavier'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'

/**
 * Modales ouvertes, dans l'ordre d'ouverture : la dernière est celle « du dessus », seule à traiter Échap et Tab.
 * Écart assumé avec la maquette, où chaque modale réagissait à Échap : deux modales empilées se fermaient
 * ensemble et l'ordre des restitutions laissait body.style.overflow à « hidden » (page bloquée).
 */
const modalesOuvertes: object[] = []

/** Valeur de body.style.overflow relevée à l'ouverture de la première modale, restituée à la fermeture de la dernière. */
let debordementOrigine = ''

/** Enregistre une modale qui s'ouvre et bloque le défilement de la page (verrou compté). */
function enregistrerOuverture(jeton: object) {
  if (modalesOuvertes.length === 0) debordementOrigine = document.body.style.overflow
  modalesOuvertes.push(jeton)
  document.body.style.overflow = 'hidden'
}

/** Retire une modale qui se ferme ; la dernière fermeture restitue le défilement d'origine. */
function enregistrerFermeture(jeton: object) {
  const index = modalesOuvertes.lastIndexOf(jeton)
  if (index === -1) return
  modalesOuvertes.splice(index, 1)
  if (modalesOuvertes.length === 0) document.body.style.overflow = debordementOrigine
}

const estAuDessus = (jeton: object) => modalesOuvertes[modalesOuvertes.length - 1] === jeton

/** Zone des messages (toasts) du module, rendue dans la même racine que les fenêtres. */
const zoneDesMessages = () =>
  (document.getElementById('aj-root') ?? document.body).querySelector<HTMLElement>(`.${CLASSE_ZONE_MESSAGES}`)

/** Éléments focusables de la zone des messages (le × de chaque message affiché). */
function focusablesDesMessages(): HTMLElement[] {
  const zone = zoneDesMessages()
  return zone ? Array.from(zone.querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES)) : []
}

/** Plus rien n'a le focus : il est tombé sur le document (élément retiré de la page, ou bouton grisé dans Chrome). */
const focusSurLeDocument = () => document.activeElement === null || document.activeElement === document.body

/**
 * Élément où Tab (ou Maj+Tab, `arriere`) envoie le focus dans une fenêtre ouverte, ou null quand le navigateur avance seul.
 * Le cycle du focus suit les éléments de la fenêtre, puis ceux des messages affichés au-dessus d'elle, avant de revenir au
 * premier élément de la fenêtre (décision du 03/12/2026, point #934 · c4 (5) : Tab atteint le × d'un refus affiché pendant
 * que la fenêtre est ouverte ; réponses du référent métier du 07/12/2026, #957 · c2 A : tous les messages affichés, pas
 * seulement les longs refus). Aux bords des deux suites, le focus est déplacé ici : le navigateur l'enverrait sur la page
 * derrière la fenêtre. Au milieu d'une suite, ou focus hors du cycle, le navigateur avance seul, comme avant.
 */
function cibleDuTab(
  dialogue: readonly HTMLElement[],
  messages: readonly HTMLElement[],
  actif: Element | null,
  arriere: boolean,
): HTMLElement | null {
  const cycle = [...dialogue, ...messages]
  const index = cycle.indexOf(actif as HTMLElement)
  if (index === -1) return null
  const auBord = arriere
    ? index === 0 || index === dialogue.length
    : index === dialogue.length - 1 || index === cycle.length - 1
  if (!auBord) return null
  return cycle[(index + (arriere ? cycle.length - 1 : 1)) % cycle.length]
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  /** id du titre (aria-labelledby). */
  labelledBy?: string
  /** id du texte qui décrit la fenêtre (aria-describedby), facultatif. */
  describedBy?: string
  /** « md » par défaut, « lg » pour le visualiseur de documents. */
  size?: 'md' | 'lg'
  children?: ReactNode
}

/**
 * Boîte de dialogue modale : fond cliquable, Échap pour fermer, focus piégé, défilement de la page bloqué.
 * Le piège du focus laisse Tab et Maj+Tab passer par les messages affichés au-dessus de la fenêtre (× d'un refus), puis
 * revenir dans la fenêtre, jamais sur la page derrière (décision du 03/12/2026, point #934 · c4 (5) ; cibleDuTab).
 * Réponses du référent métier du 07/12/2026 (#957 · c1 A et c3 B) : un bouton grisé pendant l'enregistrement retrouve le
 * focus quand il redevient actif (après un refus, Tab va au × du refus) ; un message fermé au clavier, ou parti seul, avec
 * le focus rend tout de suite le focus à l'élément de la fenêtre d'où l'on venait.
 * Rendue dans #aj-root (portail) pour rester sous la feuille de style scopée. Rend null si fermée.
 * L'effet d'installation ne dépend que de [open] : le focus initial n'est pris qu'à l'ouverture, et un onClose
 * recréé à chaque rendu du parent ne le relance plus (dans la maquette, qui dépendait de [open, onClose],
 * chaque rendu du parent renvoyait le focus sur le bouton « Fermer » en pleine saisie).
 */
export function Modal({ open, onClose, labelledBy, describedBy, size = 'md', children }: ModalProps) {
  const refDialogue = useRef<HTMLDivElement>(null)
  // Dernier onClose reçu : Échap appelle toujours la version courante sans réinstaller l'effet d'ouverture.
  const refOnClose = useRef(onClose)

  useEffect(() => {
    refOnClose.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const jeton = {}
    const focusPrecedent = document.activeElement as HTMLElement | null
    // Recalculée à chaque appel : le contenu de la boîte peut changer tant qu'elle est ouverte.
    const focusablesDuDialogue = () => {
      const dialogue = refDialogue.current
      return dialogue ? dialogue.querySelectorAll<HTMLElement>(SELECTEUR_FOCUSABLES) : []
    }
    const focusablesInitiaux = focusablesDuDialogue()
    if (focusablesInitiaux[0]) focusablesInitiaux[0].focus()
    // Dernier élément de la fenêtre à avoir reçu le focus : celui « d'où l'on venait » avant d'aller sur un message.
    let dernierDeLaFenetre: HTMLElement | null = focusablesInitiaux[0] ?? null
    // Élément de la fenêtre grisé (disabled) pendant qu'il avait le focus, en attente de redevenir actif.
    let griseAvecLeFocus: HTMLElement | null = null
    // Dernier élément de la zone des messages à avoir reçu le focus.
    let focusDansLesMessages: Node | null = null
    const surFocus = (evenement: FocusEvent) => {
      const cible = evenement.target
      if (cible instanceof HTMLElement && refDialogue.current?.contains(cible)) {
        dernierDeLaFenetre = cible
        griseAvecLeFocus = null
      }
      focusDansLesMessages =
        cible instanceof Node && focusablesDesMessages().some((element) => element.contains(cible)) ? cible : null
    }
    /** Rend le focus à un élément de la fenêtre, seulement si plus rien ne l'a et si la fenêtre est celle du dessus. */
    const rendreLeFocus = (element: HTMLElement | null | undefined) => {
      if (element && estAuDessus(jeton) && focusSurLeDocument()) element.focus()
    }
    // Réponses du référent métier du 07/12/2026, #957 · c1 A : un bouton grisé pendant l'enregistrement (disabled) perd le
    // focus dans Chrome, qui tombe sur le document ; après un refus, plus rien n'avait le focus et Tab partait sur la page
    // derrière. Le bouton le retrouve dès qu'il redevient actif, si rien d'autre ne l'a pris entre-temps : Tab va alors au ×
    // du refus. Pour toutes les fenêtres du module, sans rien changer à l'écran (le bouton reste grisé pendant l'écriture).
    const observateurFenetre = new MutationObserver((changements) => {
      for (const { target } of changements) {
        if (!(target instanceof HTMLElement) || target !== dernierDeLaFenetre) continue
        if (target.hasAttribute('disabled')) {
          if (document.activeElement === target || focusSurLeDocument()) griseAvecLeFocus = target
        } else if (target === griseAvecLeFocus) {
          griseAvecLeFocus = null
          rendreLeFocus(target)
        }
      }
    })
    if (refDialogue.current) {
      observateurFenetre.observe(refDialogue.current, { attributes: true, attributeFilter: ['disabled'], subtree: true })
    }
    // Réponses du référent métier du 07/12/2026, #957 · c3 B : le message qui avait le focus est parti (× activé au
    // clavier, ou message court parti seul) : le focus revient tout de suite à l'élément de la fenêtre d'où l'on venait, ou
    // à son premier élément s'il n'y est plus, jamais sur la page derrière.
    const observateurMessages = new MutationObserver(() => {
      if (!focusDansLesMessages || focusDansLesMessages.isConnected) return
      focusDansLesMessages = null
      const origine = dernierDeLaFenetre
      const origineDisponible =
        origine !== null && refDialogue.current?.contains(origine) === true && origine.matches(SELECTEUR_FOCUSABLES)
      rendreLeFocus(origineDisponible ? origine : focusablesDuDialogue()[0])
    })
    const zone = zoneDesMessages()
    if (zone) observateurMessages.observe(zone, { childList: true, subtree: true })
    const surTouche = (evenement: KeyboardEvent) => {
      if (!estAuDessus(jeton)) return
      if (evenement.key === 'Escape') {
        evenement.stopPropagation()
        refOnClose.current()
        return
      }
      if (evenement.key === 'Tab') {
        const cible = cibleDuTab(
          Array.from(focusablesDuDialogue()),
          focusablesDesMessages(),
          document.activeElement,
          evenement.shiftKey,
        )
        if (!cible) return
        cible.focus()
        evenement.preventDefault()
      }
    }
    document.addEventListener('keydown', surTouche)
    document.addEventListener('focusin', surFocus)
    enregistrerOuverture(jeton)
    return () => {
      observateurFenetre.disconnect()
      observateurMessages.disconnect()
      document.removeEventListener('keydown', surTouche)
      document.removeEventListener('focusin', surFocus)
      enregistrerFermeture(jeton)
      if (focusPrecedent && focusPrecedent.focus) focusPrecedent.focus()
    }
  }, [open])

  if (!open) return null
  // Le fond n'est pas un contrôle (role="presentation") : l'équivalent clavier du clic sur le fond est Échap.
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(evenement: MouseEvent<HTMLDivElement>) => {
        if (evenement.target === evenement.currentTarget) onClose()
      }}
      role="presentation"
    >
      <div ref={refDialogue} className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy}>
        {children}
      </div>
    </div>,
    document.getElementById('aj-root') ?? document.body,
  )
}

export interface ModalHeaderProps {
  icon?: string
  title?: ReactNode
  /** Cible d'aria-labelledby de la modale. */
  id?: string
  onClose?: () => void
}

/** En-tête de modale : pictogramme facultatif, titre et bouton de fermeture « Fermer ». */
export function ModalHeader({ icon, title, id, onClose }: ModalHeaderProps) {
  return (
    <header className="modal-head">
      <h2 id={id} className="modal-title">
        {icon && <Icon name={icon} className="modal-title-ico" aria-hidden="true" />}
        <span>{title}</span>
      </h2>
      <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          width="18"
          height="18"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6l-6 6-6 6" />
        </svg>
      </button>
    </header>
  )
}

export function ModalBody({ children }: { children?: ReactNode }) {
  return <div className="modal-body">{children}</div>
}

export function ModalFooter({ children }: { children?: ReactNode }) {
  return <footer className="modal-foot">{children}</footer>
}
