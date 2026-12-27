'use client'

import { History, Sparkles, SunMedium, type LucideIcon } from 'lucide-react'
import { useChoixDuDesign } from '@/hooks/dashboard/useChoixDuDesign'
import type { DesignPro } from '@/lib/design-pro/preference'
import { useLocale } from '@/lib/i18n/context'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { apostropheDroite } from '../commun/formats'
import { quitterLEcran } from '../commun/sortieGardee'

const REPERES: Readonly<Record<DesignPro, readonly [LucideIcon, TeinteTuile]>> = { nouveau: [SunMedium, 'y'], retro: [History, 'm'], final: [Sparkles, 'v'] }

/** Design du tableau de bord : le changer quitte cet écran, qui prévient d'abord d'une saisie à enregistrer. */
export default function Design({ finalPermis }: Readonly<{ finalPermis: boolean }>) {
  const isPt = useLocale() === 'pt'
  const { design, choix, choisir } = useChoixDuDesign(isPt, finalPermis)
  return (
    <article className="card pf-card">
      <h2 className="oc-h">Design</h2>
      <div role="radiogroup" aria-label={isPt ? 'Aspeto do painel' : 'Apparence du tableau de bord'}>
        {choix.map(({ valeur, nom, description }) => {
          const [icone, teinte] = REPERES[valeur]
          return (
            <div className="pf-pm" key={valeur}>
              <label className="ck-c pf-l">
                <input type="radio" name="design-du-tableau-de-bord" value={valeur} checked={design === valeur} onChange={() => quitterLEcran(() => choisir(valeur))} />
                <Tuile icone={icone} teinte={teinte} />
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
