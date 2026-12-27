'use client'

import type { LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { enregistrementEnCours } from './messages'

interface BoutonEnregistrerProps {
  libelle: string
  icone?: LucideIcon
  enCours: boolean
  /** Formulaire que le bouton envoie, quand il est posé hors de lui. */
  form?: string
  /** Sans formulaire. */
  onClick?: () => void
}

/** Garde le clavier pendant l'envoi : `disabled` lui ferait perdre sa place. L'envoi, lui, ne repart pas deux fois. */
export function BoutonEnregistrer({ libelle, icone: Icone, enCours, form, onClick }: Readonly<BoutonEnregistrerProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <button className="btn btn-y" type={onClick ? 'button' : 'submit'} form={form} aria-disabled={enCours} aria-busy={enCours} onClick={onClick}>
      {Icone && <Icone className="i" aria-hidden="true" />}{enCours ? enregistrementEnCours(isPt) : libelle}
    </button>
  )
}

/** Enregistrer des valeurs par défaut effacerait celles que l'on n'a pas pu lire : la carte reste fermée. */
export function NonLu({ texte, relire }: Readonly<{ texte: string; relire: () => void }>) {
  const isPt = useLocale() === 'pt'
  return (
    <>
      <p className="cap bad" role="alert">{texte}</p>
      <div><button type="button" className="btn" onClick={relire}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button></div>
    </>
  )
}
