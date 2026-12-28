'use client'

import type { SousTraitances } from '@/hooks/dashboard/useSousTraitance'
import { bilanDesSousTraitances, type SousTraitanceLue } from '@/lib/btp/sous-traitance'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { ObrasLues } from '../commun/useObras'
import { CartesSousTraitance } from './CartesSousTraitance'
import { FormulaireSousTraitant, type FormulaireSousTraitantProps } from './FormulaireSousTraitant'
import { IndicateursSousTraitance } from './IndicateursSousTraitance'
import { ListeDesSousTraitants } from './ListeDesSousTraitants'

interface OngletSousTraitantsProps extends Pick<SousTraitances, 'agreer' | 'genererFiche'>, Pick<FormulaireSousTraitantProps, 'envoi'> {
  contrats: readonly SousTraitanceLue[] | Manque
  /** Il manque les plus anciens. */
  coupee: boolean
  pays: Country
  chantiers: ObrasLues
  /** Absent : fermé. */
  formulaire: Omit<FormulaireSousTraitantProps, 'pays' | 'chantiers' | 'envoi'> | false
}

export function OngletSousTraitants({ contrats, coupee, pays, chantiers, envoi, formulaire, ...gestes }: Readonly<OngletSousTraitantsProps>) {
  const isPt = useLocale() === 'pt'
  const saisie = formulaire && <FormulaireSousTraitant {...formulaire} envoi={envoi} pays={pays} chantiers={chantiers} />
  if (estManque(contrats)) {
    return (
      <>
        <IndicateursSousTraitance bilan={contrats} contrats={[]} />
        {saisie}
        <div className="card"><p className="vazio">{phraseDuManque(contrats, isPt)}</p></div>
      </>
    )
  }
  const bilan = bilanDesSousTraitances(contrats)
  return (
    <>
      {contrats.length > 0 && <IndicateursSousTraitance bilan={coupee ? 'incomplète' : bilan} contrats={contrats} />}
      {saisie}
      <ListeDesSousTraitants contrats={contrats} coupee={coupee} pays={pays} chantiers={chantiers} {...gestes} />
      {/* Une liste coupée se montre quand même ; ce sont ses totaux qui seraient faux. */}
      {!coupee && bilan.montantRetenu > 0 && <CartesSousTraitance bilan={bilan} nombre={contrats.length} />}
    </>
  )
}
