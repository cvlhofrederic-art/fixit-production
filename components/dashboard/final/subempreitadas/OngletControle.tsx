'use client'

import type { Dispatch, SetStateAction } from 'react'
import { BadgeCheck, Euro, FileText, Send, type LucideIcon } from 'lucide-react'
import { caseDe, listeDeControle, type RubriqueDeControle } from '@/lib/btp/reponse-appel-offres'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Compteur, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { INSECABLE, nombre } from '../commun/formats'
import { FAMILLES } from '../commun/metiers'
import { Onglets } from '../commun/Onglets'
import { COULEURS } from '../commun/traces'
import { nomDuPays } from './statuts'

/** Chaque liste a quatre rubriques, dans cet ordre : pièces de l'entreprise, technique, prix, dépôt. */
const HABILLAGE: readonly { icone: LucideIcon; teinte: Exclude<TeinteTuile, 'r'> }[] = [
  { icone: BadgeCheck, teinte: 'b' }, { icone: FileText, teinte: 'v' }, { icone: Euro, teinte: 'y' }, { icone: Send, teinte: 'g' },
]

interface OngletControleProps {
  /** Pays de l'appel d'offres. */
  pays: Country
  setPays: (pays: Country) => void
  societe: Country
  coches: ReadonlySet<string>
  setCoches: Dispatch<SetStateAction<ReadonlySet<string>>>
  lectureSeule: boolean
}

/** Pièces à vérifier avant de déposer une offre, selon le pays. */
export function OngletControle({ pays, setPays, societe, coches, setCoches, lectureSeule }: Readonly<OngletControleProps>) {
  const isPt = useLocale() === 'pt'
  const rubriques = listeDeControle(pays, societe, isPt)
  const total = rubriques.reduce((somme, { items }) => somme + items.length, 0)
  const faits = rubriques.reduce((somme, rubrique) => somme + cochesDe(rubrique, coches), 0)
  const cocher = (cle: string, cochee: boolean) => setCoches((avant) => {
    const apres = new Set(avant)
    if (cochee) apres.add(cle)
    else apres.delete(cle)
    return apres
  })
  return (
    <>
      <Onglets
        classe="se-sub" libelle={isPt ? 'País' : 'Pays'} actif={pays} onChoisir={setPays}
        choix={[{ id: 'FR', libelle: nomDuPays('FR', isPt) }, { id: 'PT', libelle: nomDuPays('PT', isPt) }]}
      />
      <article className="card chk-g">
        <div className="chk-top"><b>{isPt ? 'Progresso global' : 'Avancement global'} {nombre(faits / total * 100)}{INSECABLE}%</b><span className="cap">{faits}/{total}</span></div>
        <div className="oc-bar"><i className="ok" style={{ width: `${faits / total * 100}%` }} /></div>
        <p className="cap">{isPt ? 'As verificações não são guardadas: desaparecem quando sai deste ecrã.' : 'Les cases cochées ne sont pas enregistrées : elles se vident quand vous quittez cet écran.'}</p>
      </article>
      <div className="chk-grid">
        {rubriques.map((rubrique, i) => {
          const { cat, items } = rubrique
          const nombreFait = cochesDe(rubrique, coches)
          const { icone, teinte } = HABILLAGE[i % HABILLAGE.length]
          const couleur = nombreFait === items.length ? COULEURS.g : FAMILLES[teinte].couleur
          return (
            <article key={cat} className="card chk-c">
              <h3 aria-level={2}><Tuile icone={icone} teinte={teinte} />{cat}<Compteur>{nombreFait}/{items.length}</Compteur></h3>
              <span className="chk-b"><i style={{ width: `${nombreFait / items.length * 100}%`, background: couleur }} /></span>
              {items.map((item, rang) => {
                const cle = caseDe(cat, rang)
                return (
                  <label key={cle} className="oc-chk">
                    <input type="checkbox" checked={coches.has(cle)} disabled={lectureSeule} onChange={(e) => cocher(cle, e.target.checked)} />{' '}{item}
                  </label>
                )
              })}
            </article>
          )
        })}
      </div>
    </>
  )
}

const cochesDe = ({ cat, items }: RubriqueDeControle, coches: ReadonlySet<string>): number => items.filter((_, rang) => coches.has(caseDe(cat, rang))).length
