'use client'

import { useId, useState } from 'react'
import { Ban, type LucideIcon } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Recherche } from '../commun/BarreOutils'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { enMots } from '../commun/metiers'

export interface Option {
  id: string
  nom: string
  detail?: string
  icone: LucideIcon
  teinte: TeinteTuile
}

interface ChoixUniqueProps {
  /** Nom du groupe, lu par un lecteur d'écran. */
  nom: string
  /** Première ligne, sans identifiant : la photo n'est reliée à rien. */
  aucun: string
  options: readonly Option[]
  /** Champ ajouté au-dessus d'une longue liste : son nom et son texte d'invite. */
  recherche: { libelle: string; invite: string }
  choisi: string
  onChoisir: (id: string) => void
}

/** Au-delà, la liste se cherche. */
const LISTE_COURTE = 12

/** Liste où une seule ligne se choisit, avec « aucun » en tête. La ligne choisie reste visible, quoi qu'on cherche. */
export function ChoixUnique({ nom, aucun, options, recherche, choisi, onChoisir }: Readonly<ChoixUniqueProps>) {
  const isPt = useLocale() === 'pt'
  const groupe = useId()
  const [frappe, setFrappe] = useState('')
  const lignes: readonly Option[] = [{ id: '', nom: aucun, icone: Ban, teinte: 'm' }, ...options]
  const cherches = enMots(frappe).trim().split(' ')
  const trouvees = lignes.filter(({ nom: titre, detail = '' }) => {
    const texte = enMots(`${titre} ${detail}`)
    return cherches.every((mot) => texte.includes(mot))
  })
  const montrees = lignes.filter((ligne) => ligne.id === choisi || trouvees.includes(ligne))
  return (
    <>
      {options.length > LISTE_COURTE && <BarreOutils><Recherche {...recherche} valeur={frappe} onChanger={setFrappe} /></BarreOutils>}
      <div className="fo-op" role="radiogroup" aria-label={nom}>
        {montrees.map(({ id, nom: titre, detail, icone, teinte }) => (
          <label className="ck-c jn-op" key={id}>
            <input type="radio" name={groupe} value={id} checked={id === choisi} onChange={() => onChoisir(id)} />
            <Tuile icone={icone} teinte={teinte} grande />
            {detail ? <span className="c2"><b>{titre}</b><small>{detail}</small></span> : <span><b>{titre}</b></span>}
          </label>
        ))}
      </div>
      {trouvees.length === 0 && <p className="vazio" role="status">{isPt ? 'Nenhum resultado.' : 'Aucun résultat.'}</p>}
    </>
  )
}
