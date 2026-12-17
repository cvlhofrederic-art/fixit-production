'use client'

import { useRef, useState, type ReactNode } from 'react'
import type { LigneEncaissementVue } from '@/components/administrateur-judiciaire/modules/finances/encaissements/encaissements-vue'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { ModalFooter } from '@/components/administrateur-judiciaire/ui/Modal'
import { dateIsoVersFr, estDateIsoValide } from '@/lib/administrateur-judiciaire/domain/dates'
import { formatEurosCentimes } from '@/lib/administrateur-judiciaire/domain/format'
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

/** L'encaissement sur lequel porte une fenêtre, en une ligne. */
export const resumeEncaissement = (ligne: LigneEncaissementVue): string =>
  [designation(ligne), ligne.serie, ligne.libelleCompte, ligne.mode, ...(ligne.numero ? [ligne.numero] : []), eur(ligne.montantCentimes)].join(' · ')

type Etat<R> = { cle: string; resultat: R; refus?: undefined } | { cle: string; refus: string; resultat?: undefined }

/**
 * Aperçu puis écriture d'une fenêtre. `cle` : les champs de la fenêtre, en texte. Un aperçu ou un refus ne vaut que pour
 * la clé qui l'a produit : un champ changé le masque et désactive « Valider » (l'écriture ne peut pas porter sur autre
 * chose que ce qui a été montré). Garde contre le double clic : une écriture à la fois, la seconde demande est ignorée.
 */
export function useApercuPuisEcriture<R>(cle: string) {
  const [etat, setEtat] = useState<Etat<R> | null>(null)
  const [confirme, setConfirme] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const enCours = useRef(false)
  const courant = etat?.cle === cle ? etat : null
  const refuser = (message: string) => setEtat({ cle, refus: message })
  const seul = async (action: () => Promise<void>) => {
    if (enCours.current) return
    enCours.current = true
    setOccupe(true)
    try {
      await action()
    } catch (erreur) {
      refuser(messageErreur(erreur))
    } finally {
      enCours.current = false
      setOccupe(false)
    }
  }
  return {
    resultat: courant?.resultat ?? null,
    refus: courant?.refus ?? null,
    confirme,
    setConfirme,
    occupe,
    refuser,
    /** Efface le refus ou l'aperçu affiché (après l'ouverture d'un exercice : le refus n'a plus lieu d'être). */
    oublier: () => setEtat(null),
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
  children,
}: Readonly<{ onClose: () => void; onVoir: () => void; onValider: () => void; validable: boolean; occupe: boolean; children?: ReactNode }>) {
  return (
    <ModalFooter>
      <button type="button" className="btn ghost" onClick={onClose}>
        Annuler
      </button>
      {children}
      <button type="button" className="btn ghost" onClick={onVoir} disabled={occupe}>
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
