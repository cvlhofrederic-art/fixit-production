'use client'

import { History, Sparkles } from 'lucide-react'
import { useChoixDuDesign } from '@/hooks/dashboard/useChoixDuDesign'
import { useLocale } from '@/lib/i18n/context'
import { Tuile } from '../commun/Etiquettes'
import { apostropheDroite } from '../commun/formats'
import { quitterLEcran } from '../commun/sortieGardee'

/** Design du tableau de bord : le changer quitte cet écran, qui prévient d'abord d'une saisie à enregistrer. */
export default function Design() {
  const isPt = useLocale() === 'pt'
  const { design, choix, choisir, coche } = useChoixDuDesign(isPt, 'societe')
  return (
    <article className="card pf-card">
      <h2 className="oc-h">Design</h2>
      <div role="radiogroup" aria-label={isPt ? 'Aspeto do painel' : 'Apparence du tableau de bord'}>
        {choix.map(({ valeur, nom, description }) => {
          const retro = valeur === 'retro'
          return (
            <div className="pf-pm" key={valeur}>
              <label className="ck-c pf-l">
                <input
                  ref={design === valeur ? coche : undefined} type="radio" name="design-du-tableau-de-bord" value={valeur}
                  checked={design === valeur} onChange={() => quitterLEcran(() => choisir(valeur))}
                />
                <Tuile icone={retro ? History : Sparkles} teinte={retro ? 'm' : 'v'} />
                <span><b>{nom}</b><small>{apostropheDroite(description)}</small></span>
              </label>
            </div>
          )
        })}
      </div>
      <small className="cap">{isPt ? 'Esta escolha aplica-se à sua conta, em todos os seus dispositivos.' : 'Ce choix vaut pour votre compte, sur tous vos appareils.'}</small>
    </article>
  )
}
