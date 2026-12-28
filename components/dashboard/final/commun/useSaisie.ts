import { useRef, useState, type ChangeEvent } from 'react'
import { toast } from 'sonner'

type Zone = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

export interface Faute<S> {
  champ: keyof S
  message: string
}

/** Change la saisie à partir de la dernière connue. */
export type ChangerSaisie<S> = (changer: (avant: S) => S) => void

/**
 * Formulaire posé dans la page, sans fenêtre pour le contrôler : relie chaque champ à la saisie par son nom, et montre
 * celui qui est à corriger.
 */
export function useSaisie<S extends Record<keyof S, string>>(saisie: S, setSaisie: ChangerSaisie<S>) {
  const formulaire = useRef<HTMLFormElement>(null)
  const [enFaute, setEnFaute] = useState<keyof S>()
  const zones = () => Array.from(formulaire.current?.elements ?? []) as Zone[]

  const champ = (nom: keyof S & string) => ({
    name: nom, value: saisie[nom], enErreur: enFaute === nom,
    onChange: (e: ChangeEvent<Zone>) => {
      const { value } = e.target
      setEnFaute(undefined)
      setSaisie((avant) => ({ ...avant, [nom]: value }))
    },
  })
  /** Un nombre ou une date mal tapés (« 12e ») arrivent vides : le navigateur, lui, le sait. */
  const illisible = (nom: keyof S): boolean => zones().some(({ name, validity }) => name === nom && validity.badInput)
  const refuser = ({ champ: nom, message }: Faute<S>) => {
    setEnFaute(nom)
    toast.warning(message)
    zones().find(({ name }) => name === nom)?.focus()
  }
  return { formulaire, champ, illisible, refuser }
}
