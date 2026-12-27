'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, type LucideIcon } from 'lucide-react'
import { garderLeFocusDans } from '@/components/dashboard/nouveau/garder-le-focus'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from './classes'
import type { TeinteTuile } from './Etiquettes'
import { rendreLeFocus } from './focus'

/** Devant le titre : la tuile de couleur du sujet, ou la pastille aux initiales d'une personne (`.av.dlg-av`). */
type Repere =
  | { icone: LucideIcon; couleur: TeinteTuile; avatar?: undefined }
  | { avatar: ReactNode; icone?: undefined; couleur?: undefined }

type FenetreProps = Repere & {
  titre: ReactNode
  /** Nom de l'écran, en petit au-dessus du titre. */
  ecran: string
  /** 940 px au lieu de 520, pour un formulaire sur plusieurs colonnes. */
  large?: boolean
  /** Bouton principal, le seul en couleur. Absent : fenêtre à consulter. */
  action?: string
  /** Faux : bouton principal grisé, la saisie ne suffit pas encore. */
  pret?: boolean
  avecAnnuler?: boolean
  /** Geste sans retour : bouton principal rouge, qui a le focus à l'ouverture. */
  suppression?: boolean
  /** Un appui à côté ne ferme pas : la fenêtre tient des photos ou un texte qu'on ne retrouverait pas sans la rouvrir. */
  gardeAuVoile?: boolean
  /** Message au-dessus des boutons, annoncé par les lecteurs d'écran. */
  erreur?: string
  fermer: () => void
  /**
   * Appelé par le bouton principal ou la touche Entrée ; les boutons attendent sa fin. La fenêtre ne se ferme pas
   * d'elle-même : l'écran appelle `fermer` quand c'est enregistré, sinon il marque les champs à corriger (`enErreur`)
   * ou remplit `erreur`. Une promesse rejetée affiche un message neutre. Absent : le bouton principal ferme la fenêtre.
   */
  valider?: () => void | Promise<void>
  children: ReactNode
}

/** Donne le focus au premier élément qui l'accepte : un champ grisé ou masqué ne le prend pas. */
function viser(cibles: ReadonlyArray<HTMLElement | null>): void {
  for (const cible of cibles) {
    cible?.focus()
    if (cible && cible === document.activeElement) return
  }
}

let ouverte = false

/**
 * Fenêtre du design final, une seule à la fois, montée seulement quand elle est ouverte. Elle est posée dans `body`,
 * hors de la zone qui défile, avec les deux classes dont partent les règles de la feuille. Dans l'écran, elle se rend
 * hors de tout élément cliquable : React lui ferait suivre les clics et les touches de la fenêtre.
 */
export function Fenetre({
  icone: Icone, couleur, avatar, titre, ecran, large = false, action, pret = true, avecAnnuler = false, suppression = false,
  gardeAuVoile = false, erreur, fermer, valider, children,
}: Readonly<FenetreProps>) {
  const isPt = useLocale() === 'pt'
  const id = useId()
  const voile = useRef<HTMLDivElement>(null)
  const corps = useRef<HTMLDivElement>(null)
  const croix = useRef<HTMLButtonElement>(null)
  const principal = useRef<HTMLButtonElement>(null)
  const [enCours, setEnCours] = useState(false)
  const [echec, setEchec] = useState(false)
  const [incomplet, setIncomplet] = useState(false)
  const [essais, setEssais] = useState(0)

  useFermetureParEchap(!enCours, fermer)

  // Le focus va au premier champ, sinon au bouton principal ou à la croix, et revient à l'élément de départ à la
  // fermeture. Derrière, la page ne défile pas.
  useLayoutEffect(() => {
    // Avec deux fenêtres, Échap fermerait les deux, et la page resterait bloquée.
    if (ouverte && process.env.NODE_ENV !== 'production') throw new Error('Une autre Fenetre est déjà ouverte.')
    ouverte = true
    // Lu ici et non au rendu : une fenêtre qui en remplace une autre trouve le focus déjà rendu à l'élément de départ.
    const depart = document.activeElement
    // Une recherche n'est pas un champ à remplir ; au téléphone, son clavier cacherait la liste.
    const champs = suppression ? [] : voile.current?.querySelectorAll<HTMLElement>('.dlg-b :is(input:not([type="search"]), select, textarea)') ?? []
    viser([...champs, principal.current, croix.current])
    // Un texte plus long que son champ se lit depuis le début, le curseur restant à la fin.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.scrollLeft = 0
    const defilement = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      ouverte = false
      document.body.style.overflow = defilement
      rendreLeFocus(depart)
    }
  }, [suppression])

  // Un texte plus long que la fenêtre se lit aussi au clavier : sans commande dedans, il devient une étape de Tab.
  useEffect(() => {
    const zone = corps.current
    if (!zone || typeof ResizeObserver !== 'function') return
    const observateur = new ResizeObserver(() => {
      if (zone.scrollHeight > zone.clientHeight && !zone.querySelector('a[href], button, input, select, textarea')) zone.tabIndex = 0
      else zone.removeAttribute('tabindex')
    })
    observateur.observe(zone)
    return () => observateur.disconnect()
  }, [children])

  // Fenêtre encore ouverte après un envoi : le focus va au premier champ à corriger. Sans champ en cause, le bouton
  // principal reprend le focus qu'il a cédé en étant grisé.
  useEffect(() => {
    if (essais === 0 || !voile.current) return
    const aCorriger = voile.current.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (aCorriger) aCorriger.focus()
    else if (document.activeElement === voile.current || !voile.current.contains(document.activeElement)) viser([principal.current, croix.current])
  }, [essais])

  const envoyer = async () => {
    if (!action || !pret || enCours) return
    // « 12e » ou une date à moitié tapée : le navigateur rend un champ vide, que l'écran croirait laissé vide.
    const malRempli = Array.from(voile.current?.querySelectorAll('input') ?? []).find(({ validity }) => validity.badInput)
    setIncomplet(malRempli !== undefined)
    if (malRempli) {
      // Le champ, prévenu, se met en rouge.
      malRempli.checkValidity()
      setEssais((n) => n + 1)
      return
    }
    setEnCours(true)
    setEchec(false)
    // Un bouton grisé perd le focus : Tab parcourrait la page derrière.
    if (document.activeElement === principal.current) voile.current?.focus()
    try {
      await (valider ?? fermer)()
    } catch (raison) {
      console.error('[fenêtre] envoi en échec :', raison)
      setEchec(true)
    } finally {
      setEnCours(false)
      setEssais((n) => n + 1)
    }
  }

  // Le voile ferme dès l'appui, pas au relâchement : un texte sélectionné jusque sur le voile ne ferme rien. Sans
  // preventDefault, le navigateur retirerait aussitôt le focus rendu à l'élément de départ.
  // Second appui du double clic qui vient d'ouvrir la fenêtre : il la refermerait aussitôt.
  const fermerAuClic = (e: MouseEvent) => { if (e.detail <= 1) fermer() }

  const surVoile = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    e.preventDefault()
    if (!enCours && !gardeAuVoile) fermerAuClic(e)
  }

  const presser = (e: KeyboardEvent<HTMLDivElement>) => {
    garderLeFocusDans(e)
    // Entrée restée enfoncée, depuis le bouton d'ouverture ou dans un champ, n'envoie qu'une fois.
    if (e.key === 'Enter' && e.repeat && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault()
  }

  const messageEchec = isPt ? 'Ocorreu um erro. Tente novamente.' : 'Une erreur est survenue. Réessayez.'
  const messageIncomplet = isPt ? 'Verifique o campo assinalado: o valor está incompleto.' : 'Vérifiez le champ signalé : la valeur est incomplète.'
  const message = incomplet ? messageIncomplet : erreur || (echec && messageEchec)

  return createPortal(
    <div className="vfx">
      {/*
        * tabIndex -1 : un clic hors des champs garde le focus, donc Tab, dans la fenêtre. Au téléphone, l'appui sur le
        * voile lui parvient : il n'irait pas à un élément qui ne réagit pas lui-même (React écoute depuis `body`).
        */}
      <div
        className={large ? 'dlg-wrap vfx-dlg wide' : 'dlg-wrap vfx-dlg'} role="presentation" tabIndex={-1} ref={voile}
        onMouseDown={surVoile} onKeyDown={presser} onInput={() => setIncomplet(false)}
      >
        <form
          className="dlg" role={suppression ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={`${id}-titre`}
          aria-describedby={suppression ? `${id}-corps` : undefined} noValidate
          onSubmit={(e) => {
            e.preventDefault()
            // Dans React, l'envoi remonterait jusqu'au formulaire de l'écran qui contient la fenêtre.
            e.stopPropagation()
            void envoyer()
          }}
        >
          <div className="dlg-h">
            {Icone ? <span className={`svc-ic gr tom tom-${couleur} dlg-ic`}><Icone className="i" aria-hidden="true" /></span> : avatar}
            <div className="dlg-tt">
              <small className="dlg-k">{ecran}</small>
              <h2 id={`${id}-titre`} style={typeof titre === 'string' ? couperUnMotLong(titre) : undefined}>{titre}</h2>
            </div>
            <button type="button" className="icon-btn sm" aria-label={isPt ? 'Fechar' : 'Fermer'} disabled={enCours} ref={croix} onClick={fermerAuClic}>
              <X className="i" aria-hidden="true" />
            </button>
          </div>
          <div className="dlg-b" id={`${id}-corps`} ref={corps}>{children}</div>
          {/* key : un même message après un nouvel essai est annoncé de nouveau. */}
          {message && <p className="dlg-err" role="alert" key={essais}>{message}</p>}
          {(avecAnnuler || action) && (
            <div className="dlg-f">
              {avecAnnuler && <button type="button" className="btn" disabled={enCours} onClick={fermerAuClic}>{isPt ? 'Cancelar' : 'Annuler'}</button>}
              {/* id : la feuille ne grise que #dlgOk. */}
              {action && (
                <button
                  type="submit" id="dlgOk" className={suppression ? 'btn btn-del' : 'btn btn-y'} disabled={enCours || !pret} ref={principal}
                  // Second clic du double clic qui vient d'ouvrir la fenêtre, tombé sur ce bouton : il enverrait sans qu'on ait rien lu.
                  onClick={(e) => { if (e.detail > 1) e.preventDefault() }}
                >
                  {action}
                </button>
              )}
            </div>
          )}
        </form>
      </div>
    </div>,
    document.body,
  )
}
