'use client'

import { useId, useState } from 'react'
import { Ban, Pencil, ReceiptText, Scale } from 'lucide-react'
import type { AvoirDemande } from '@/lib/documents/liste-factures'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'

/** Longueur d'un motif, sur un avoir comme sur une annulation. */
export const MOTIF = { minimum: 5, maximum: 500 } as const

interface FenetreAvoirProps {
  numero: string
  /** Ouvre l'éditeur sur l'avoir : rien n'est enregistré, aucun numéro n'est tiré ici. */
  preparer: (avoir: AvoirDemande) => void
  fermer: () => void
}

/** « Avoir » : annule tout ou partie d'une facture, avec son motif. */
export function FenetreAvoir({ numero, preparer, fermer }: Readonly<FenetreAvoirProps>) {
  const isPt = useLocale() === 'pt'
  const groupe = useId()
  const [type, setType] = useState<AvoirDemande['type']>('totale')
  const [motif, setMotif] = useState('')
  const [essaye, setEssaye] = useState(false)
  const tropCourt = motif.trim().length < MOTIF.minimum

  const valider = () => {
    setEssaye(true)
    if (tropCourt) return
    // Dans cet ordre : une préparation en échec laisse la fenêtre ouverte, avec le motif.
    preparer({ motif: motif.trim(), type })
    fermer()
  }
  const choix = [
    {
      id: 'totale', icone: Ban, teinte: 'r', titre: isPt ? 'Anulação total' : 'Annulation totale',
      detail: isPt ? 'Todas as linhas da fatura, em valores negativos' : 'Toutes les lignes de la facture, en valeurs négatives',
    },
    {
      id: 'partielle', icone: Scale, teinte: 'a', titre: isPt ? 'Anulação parcial' : 'Annulation partielle',
      detail: isPt ? 'As linhas são retomadas em negativo para ajustar no formulário' : 'Les lignes sont reprises en négatif pour ajustement dans le formulaire',
    },
  ] as const
  const refus = isPt ? `Indique o motivo da anulação (${MOTIF.minimum} caracteres no mínimo).` : `Indiquez le motif de l'annulation (${MOTIF.minimum} caractères minimum).`
  return (
    <Fenetre
      icone={ReceiptText} couleur="g" ecran={isPt ? 'Faturas' : 'Factures'} titre={<>{isPt ? 'Nota de crédito' : 'Avoir'} · <span className="nb">{numero}</span></>}
      action={isPt ? 'Preparar a nota de crédito' : "Préparer l'avoir"} erreur={essaye && tropCourt ? refus : undefined} fermer={fermer} valider={valider}
    >
      {choix.map(({ id, icone, teinte, titre, detail }) => (
        <label className="oc-opt jn-op" key={id}>
          <input type="radio" name={groupe} value={id} checked={type === id} onChange={() => setType(id)} />
          <Tuile icone={icone} teinte={teinte} grande />
          <span><b>{titre}</b><small>{detail}</small></span>
        </label>
      ))}
      <Champ
        libelle={isPt ? 'Motivo da anulação' : "Motif de l'annulation"} icone={Pencil} couleur="a" type="text" maxLength={MOTIF.maximum} required
        value={motif} enErreur={essaye && tropCourt} onChange={(e) => setMotif(e.target.value)}
      />
    </Fenetre>
  )
}
