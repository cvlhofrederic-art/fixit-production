import { Fragment } from 'react'
import { Clock, HardHat, Receipt, Sun, type LucideIcon } from 'lucide-react'
import type { DroitsDuPays, RubriqueDroits } from '@/lib/btp/droits-salaries'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { apostropheDroite, INSECABLE } from '../commun/formats'
import { NonLu } from './Avis'

/** Même ordre dans les deux pays : temps de travail, congés, paie et contrat, santé et sécurité. */
const TUILES: readonly { icone: LucideIcon; teinte: TeinteTuile }[] = [
  { icone: Clock, teinte: 'b' }, { icone: Sun, teinte: 'a' }, { icone: Receipt, teinte: 'g' }, { icone: HardHat, teinte: 'y' },
]

interface OngletDroitsProps {
  droits: DroitsDuPays
  /** Pays de la société ; `null` s'il n'a pas pu être lu : aucune loi n'est montrée au hasard. */
  pays: 'PT' | 'FR' | null
  relire: () => Promise<void>
  isPt: boolean
}

/** Règles du droit du travail du pays de la société, dans la langue de ce pays, chacune avec son article. */
export default function OngletDroits({ droits: { rubriques, avertissement, contactTitre, liens }, pays, relire, isPt }: Readonly<OngletDroitsProps>) {
  const titre = isPt ? 'Direitos do trabalhador' : 'Droits du salarié'
  return (
    <article className="card ma-c">
      <h2 className="oc-h">{titre}</h2>
      {pays ? (
        <div lang={pays.toLowerCase()}>
          <ul className="ma-dir">
            {rubriques.map((rubrique, rang) => <Rubrique key={rubrique.titre} rubrique={rubrique} {...TUILES[rang % TUILES.length]} />)}
          </ul>
          <p className="cap">{apostropheDroite(avertissement)}</p>
          <p className="cap"><b>{contactTitre}</b></p>
          <div className="gps-l">
            {liens.map(({ libelle, url }) => <a key={url} className="dm-lk" href={url} target="_blank" rel="noopener noreferrer">{libelle}</a>)}
          </div>
        </div>
      ) : (
        <NonLu relire={relire} isPt={isPt}>
          {isPt ? 'Não foi possível ler o país da sua empresa: os direitos dependem dele.' : `Le pays de votre société n'a pas pu être lu${INSECABLE}: vos droits en dépendent.`}
        </NonLu>
      )}
    </article>
  )
}

function Rubrique({ rubrique: { titre, regles }, icone, teinte }: Readonly<{ rubrique: RubriqueDroits; icone: LucideIcon; teinte: TeinteTuile }>) {
  return (
    <li>
      <Tuile icone={icone} teinte={teinte} grande />
      <div>
        <b>{titre}</b>
        {regles.map(({ texte, source }) => (
          <Fragment key={texte}><span>{apostropheDroite(texte)}</span><small>{apostropheDroite(source)}</small></Fragment>
        ))}
      </div>
    </li>
  )
}
