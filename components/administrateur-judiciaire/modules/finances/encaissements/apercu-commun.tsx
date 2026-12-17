'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { LigneEncaissementVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { ModalFooter } from '@/components/administrateur-judiciaire/ui/Modal'
import { dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
import type { PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Ce que les trois fenêtres de l'écran « Encaissements » ont en commun (saisie, rejet de la banque, annulation pour
 * erreur de saisie) : un aperçu avant toute écriture, lié aux champs qui l'ont produit, puis l'écriture, une seule fois.
 */

export const eur = (centimes: number): string => formatEurosCentimes(centimes / 100)
export const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))
export const STYLE_TEXTE = { margin: 0, fontSize: 13 } as const
export const STYLE_NOTE = { margin: '0 0 12px', fontSize: 12.5 } as const

/** Date lisible, au plus tard aujourd'hui : une date à venir est refusée quel que soit l'exercice (aucun exercice à ouvrir). */
export const dateDejaPassee = (date: string): boolean => estDateIsoValide(date) && date <= AUJOURDHUI_ISO

const designation = (ligne: LigneEncaissementVue): string => `Encaissement du ${dateIsoVersFr(ligne.date)}${ligne.pieceNumero === null ? '' : `, pièce n° ${ligne.pieceNumero}`}`

/** « Encaissement du 15/01/2027, pièce n° 3 », depuis les lignes du tableau de l'écran. */
export function libelleEncaissement(lignes: readonly LigneEncaissementVue[], id: string): string {
  const ligne = lignes.find((l) => l.id === id)
  return ligne ? designation(ligne) : 'Encaissement'
}

/**
 * « Provisions T1 2027 · lot 12 » : un poste par appel ET par lot (imputation-encaissements), le numéro du lot distingue
 * les postes d'un même appel pour un compte qui a plusieurs lots. Sans lot connu (dette sans appel) : le libellé seul.
 */
export function libellePoste(poste: Pick<PosteDette, 'libelle' | 'lotId'>, lots: readonly { id: string; numero: string }[]): string {
  const lot = poste.lotId ? lots.find((l) => l.id === poste.lotId) : undefined
  return lot ? `${poste.libelle} · lot ${lot.numero}` : poste.libelle
}

/** L'encaissement sur lequel porte une fenêtre, en une ligne. */
export const resumeEncaissement = (ligne: LigneEncaissementVue): string =>
  [designation(ligne), ligne.serie, ligne.libelleCompte, ligne.mode, ...(ligne.numero ? [ligne.numero] : []), eur(ligne.montantCentimes)].join(' · ')

/** `local` : refus de la fenêtre elle-même (saisie illisible), sans appel à la couche de données. */
type Etat<R> = { cle: string; resultat: R; refus?: undefined } | { cle: string; refus: string; local: boolean; resultat?: undefined }

/**
 * Aperçu puis écriture d'une fenêtre. `cle` : les champs de la fenêtre, en texte. Un aperçu ou un refus ne vaut que pour
 * la clé qui l'a produit : un champ changé le masque et désactive « Valider » (l'écriture ne peut pas porter sur autre
 * chose que ce qui a été montré). Garde contre le double clic : une écriture à la fois, la seconde demande est ignorée.
 * `refVoir` : à poser sur « Voir l'aperçu » (PiedApercu). Après `oublier` (exercice ouvert depuis la fenêtre du dessus),
 * le bouton « Ouvrir l'exercice » d'où l'on venait a disparu avec le refus : le focus est rendu à « Voir l'aperçu », jamais
 * laissé sur la page derrière (ui/Modal.tsx, réponses du 07/12/2026).
 */
export function useApercuPuisEcriture<R>(cle: string) {
  const [etat, setEtat] = useState<Etat<R> | null>(null)
  const [confirme, setConfirme] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const enCours = useRef(false)
  const refVoir = useRef<HTMLButtonElement>(null)
  const [retours, setRetours] = useState(0)
  // Après les effets de fermeture de la fenêtre du dessus (qui rend le focus à un bouton disparu).
  useEffect(() => {
    if (retours > 0) refVoir.current?.focus()
  }, [retours])
  const courant = etat?.cle === cle ? etat : null
  const refuser = (message: string, local = true) => setEtat({ cle, refus: message, local })
  const seul = async (action: () => Promise<void>) => {
    if (enCours.current) return
    enCours.current = true
    setOccupe(true)
    try {
      await action()
    } catch (erreur) {
      refuser(messageErreur(erreur), false)
    } finally {
      enCours.current = false
      setOccupe(false)
    }
  }
  return {
    resultat: courant?.resultat ?? null,
    refus: courant?.refus ?? null,
    /** Le refus affiché vient de la couche de données (aperçu ou écriture), pas d'un contrôle de la fenêtre. */
    refusDesDonnees: courant?.refus !== undefined && !courant.local,
    refVoir,
    confirme,
    setConfirme,
    occupe,
    /** Refus de la fenêtre elle-même, sans appel à la couche de données. */
    refuser: (message: string) => refuser(message),
    /** Efface le refus ou l'aperçu affiché (après l'ouverture d'un exercice : le refus n'a plus lieu d'être). */
    oublier: () => {
      setEtat(null)
      setRetours((n) => n + 1)
    },
    /** Demande l'aperçu ; un refus de la couche de données s'affiche tel quel. */
    voir: (apercu: () => Promise<R>) =>
      seul(async () => {
        setConfirme(false)
        setEtat({ cle, resultat: await apercu() })
      }),
    /** Écrit ; un refus de la couche de données remplace l'aperçu. */
    ecrire: seul,
  }
}

/**
 * Zone du refus et de l'aperçu, toujours présente dans la fenêtre : ce qui y paraît après « Voir l'aperçu » ou
 * « Valider » est annoncé aux lecteurs d'écran (même procédé que tresorerie/CompteBancaireModal.tsx). Balise sans style.
 */
export function ZoneApercu({ children }: Readonly<{ children?: ReactNode }>) {
  return <div aria-live="polite">{children}</div>
}

/** Refus de l'aperçu ou de l'écriture, mot pour mot ; `onOuvrirExercice` : un exercice à ouvrir le lèverait. */
export function RefusAffiche({ titre, refus, onOuvrirExercice }: Readonly<{ titre: string; refus: string | null; onOuvrirExercice: (() => void) | null }>) {
  if (refus === null) return null
  return (
    <>
      <Alert kind="rust" title={titre}>
        {refus}
      </Alert>
      {onOuvrirExercice && (
        <button type="button" className="btn ghost sm" onClick={onOuvrirExercice}>
          <Icon name="calendar" />
          Ouvrir l’exercice
        </button>
      )}
    </>
  )
}

/** Pied des trois fenêtres : « Annuler », « Voir l'aperçu », « Valider » (actif seulement sur un aperçu accepté, confirmé s'il le faut). */
export function PiedApercu({
  onClose,
  onVoir,
  onValider,
  validable,
  occupe,
  refVoir,
  children,
}: Readonly<{
  onClose: () => void
  onVoir: () => void
  onValider: () => void
  validable: boolean
  occupe: boolean
  refVoir: RefObject<HTMLButtonElement | null>
  children?: ReactNode
}>) {
  return (
    <ModalFooter>
      <button type="button" className="btn ghost" onClick={onClose}>
        Annuler
      </button>
      {children}
      <button type="button" className="btn ghost" ref={refVoir} onClick={onVoir} disabled={occupe}>
        <Icon name="eye" />
        Voir l’aperçu
      </button>
      <button type="button" className="btn gold" onClick={onValider} disabled={!validable || occupe}>
        <Icon name="check" />
        Valider
      </button>
    </ModalFooter>
  )
}
