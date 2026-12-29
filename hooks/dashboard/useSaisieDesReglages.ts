import { useCallback, useEffect, useRef, useState } from 'react'
import type { BTPSettings } from '@/lib/hooks/use-btp-data'

/** Réglages en nombre que la société modifie dans sa comptabilité. */
export type ReglageChiffre = 'salaire_patron_mensuel' | 'taux_cotisations_patron' | 'amortissements_mensuels' | 'objectif_marge_pct' | 'taux_is'

/** Un nombre, `null` pour un réglage vidé, `undefined` si la saisie n'est pas acceptée. */
export function reglageSaisi(champ: ReglageChiffre, texte: string): number | null | undefined {
  if (texte.trim() === '') return null
  const valeur = Number(texte)
  const maximum = champ === 'objectif_marge_pct' || champ === 'taux_is' ? 100 : Number.POSITIVE_INFINITY
  return Number.isFinite(valeur) && valeur >= 0 && valeur <= maximum ? valeur : undefined
}

/** Le temps de finir un nombre : une écriture par saisie, pas une par touche. */
const PAUSE = 900

interface Entree {
  reglages: Partial<BTPSettings>
  /** Rend vrai une fois enregistré ; la raison d'un refus est déjà affichée. */
  enregistrer: (changements: Partial<BTPSettings>) => Promise<boolean>
}

/**
 * Envois pas encore finis. Un écran quitté termine les siens : rouvert, il attend son tour, sinon l'ancienne valeur d'un champ
 * arriverait au serveur après la neuve.
 */
let dernierTour: Promise<void> | undefined

/**
 * Réglages enregistrés dès qu'ils sont modifiés : après une pause, à la sortie du champ, ou quand l'écran se ferme. Un seul
 * envoi à la fois. Un refus garde la saisie et la signale ; elle repart à la prochaine sortie du champ.
 */
export function useSaisieDesReglages({ reglages, enregistrer }: Entree) {
  const [saisies, setSaisies] = useState<Partial<Record<ReglageChiffre, string>>>({})
  const [refuses, setRefuses] = useState<ReadonlySet<ReglageChiffre>>(new Set())
  const enAttente = useRef<Partial<BTPSettings>>({})
  /** Champs dont le texte affiché n'est pas accepté : la réponse à un envoi précédent ne les rend pas bons. */
  const illisibles = useRef(new Set<ReglageChiffre>())
  const enVol = useRef(false)
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined)
  const dernier = useRef(enregistrer)
  useEffect(() => { dernier.current = enregistrer })

  const vider = useCallback(async () => {
    // Une saisie reprise pendant l'envoi garde sa pause : le nombre à moitié tapé ne part pas.
    while (minuteur.current === undefined && Object.keys(enAttente.current).length > 0) {
      const partis = enAttente.current
      enAttente.current = {}
      const enregistres = await dernier.current(partis)
      const champs = Object.keys(partis) as ReglageChiffre[]
      const estPartie = (champ: ReglageChiffre, texte?: string) => texte !== undefined && champs.includes(champ) && reglageSaisi(champ, texte) === partis[champ]
      if (enregistres) setSaisies((avant) => Object.fromEntries(Object.entries(avant).filter(([champ, texte]) => !estPartie(champ as ReglageChiffre, texte))))
      const juges = champs.filter((champ) => !illisibles.current.has(champ))
      setRefuses((avant) => new Set([...avant].filter((champ) => !juges.includes(champ)).concat(enregistres ? [] : juges)))
      await new Promise((suite) => { setTimeout(suite) })
    }
    enVol.current = false
  }, [])
  const envoyer = useCallback(() => {
    clearTimeout(minuteur.current)
    minuteur.current = undefined
    if (enVol.current || Object.keys(enAttente.current).length === 0) return
    enVol.current = true
    const tour = (dernierTour ? dernierTour.then(vider) : vider()).finally(() => { if (dernierTour === tour) dernierTour = undefined })
    dernierTour = tour
  }, [vider])
  useEffect(() => envoyer, [envoyer])

  /** `illisible` : le navigateur n'a pas su lire le nombre tapé. */
  const saisir = (champ: ReglageChiffre, texte: string, illisible = false) => {
    clearTimeout(minuteur.current)
    setSaisies((avant) => ({ ...avant, [champ]: texte }))
    const valeur = illisible ? undefined : reglageSaisi(champ, texte)
    setRefuses((avant) => new Set([...avant].filter((autre) => autre !== champ).concat(valeur === undefined ? champ : [])))
    if (valeur === undefined) {
      illisibles.current.add(champ)
      delete enAttente.current[champ]
    } else {
      illisibles.current.delete(champ)
      // `null` vide la colonne ; le type des réglages ne le dit pas.
      enAttente.current = { ...enAttente.current, [champ]: valeur as number }
    }
    minuteur.current = setTimeout(() => { envoyer() }, PAUSE)
  }
  /** Sortie du champ : ce qu'il montre part tout de suite, et ce qui avait été refusé repart. */
  const quitter = (champ: ReglageChiffre, illisible = false) => {
    const texte = saisies[champ]
    const valeur = texte === undefined || illisible ? undefined : reglageSaisi(champ, texte)
    if (valeur !== undefined && refuses.has(champ)) enAttente.current = { ...enAttente.current, [champ]: valeur as number }
    envoyer()
  }
  /** Un choix dans une liste part tout de suite. */
  const choisir = (changements: Partial<BTPSettings>) => {
    enAttente.current = { ...enAttente.current, ...changements }
    envoyer()
  }
  const texteDe = (champ: ReglageChiffre): string => saisies[champ] ?? String(reglages[champ] ?? '')
  return { texteDe, saisir, quitter, choisir, refuse: (champ: ReglageChiffre) => refuses.has(champ) }
}
