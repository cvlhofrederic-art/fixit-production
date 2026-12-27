'use client'

import { CalendarDays } from 'lucide-react'
import { libelleJoursTravail, lireJoursTravail, semaineParDefaut } from '@/lib/btp/calendrier-obra'
import {
  LIBELLES_POSTES_DEPENSE as POSTES, TAUX_MATERIAUX_ESTIME_PCT, type PosteDepense, type RepartitionDepenses, type ResultatRentabiliteObra,
} from '@/lib/btp/rentabilite-obra'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, euros, INSECABLE, pourcent } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { BONNE_MARGE } from '../commun/marge'
import { BarreDesPostes, LigneDePoste, type Poste } from '../commun/Postes'
import { semaineEnMots } from './lignes'

/** Ce qu'un chantier a coûté, par poste ; un poste non lu n'est pas un poste à zéro. */
export interface CoutsDuChantier {
  renta: ResultatRentabiliteObra
  /** Dépenses saisies, par famille ; ou pourquoi elles manquent. */
  depenses: RepartitionDepenses | Manque
  /** Les employés, et donc leur coût, n'ont pas pu être lus. */
  employes: true | Manque
}

/** « 40 jours, équipe estimée, coût par défaut », et en suite « dont 12 pointés ». */
function joursDeLaMainDoeuvre(renta: ResultatRentabiliteObra, isPt: boolean): Pick<Poste, 'precision' | 'suite'> {
  const { joursTravailles, joursPointes, equipeEstimee, coutsParDefaut } = renta
  const pointes = isPt ? `dos quais ${compte(joursPointes, 'registado', 'registados', true)}` : `dont ${compte(joursPointes, 'pointé', 'pointés', false)}`
  return {
    precision: [
      compte(joursTravailles, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt),
      equipeEstimee && (isPt ? 'equipa estimada' : 'équipe estimée'),
      coutsParDefaut && (isPt ? 'custo por defeito' : 'coût par défaut'),
    ].filter(Boolean).join(', '),
    suite: joursPointes > 0 ? pointes : undefined,
  }
}

function postesDe({ renta, depenses, employes }: CoutsDuChantier, isPt: boolean): Poste[] {
  const depense = (famille: PosteDepense) => ({ ...POSTES[famille], cout: estManque(depenses) ? depenses : depenses[famille] })
  const estimes = !estManque(depenses) && renta.materiauxEstimes && `(${isPt ? 'estimativa' : 'estimation'} ${TAUX_MATERIAUX_ESTIME_PCT}${isPt ? '' : INSECABLE}%)`
  return [
    {
      teinte: 'v', pt: 'Mão de obra', fr: "Main-d'œuvre", cout: estManque(employes) ? employes : renta.coutMOPrevu,
      ...(estManque(employes) ? {} : joursDeLaMainDoeuvre(renta, isPt)),
    },
    { teinte: 'a', ...POSTES.materiaux, cout: estManque(depenses) ? depenses : renta.materiauxHT, precision: estimes || undefined },
    { teinte: 'b', ...depense('carburant') },
    { teinte: 'p', ...depense('peages') },
    { teinte: 'm', ...depense('autres') },
  ]
}

/** Rouge en perte, vert à partir de la bonne marge, orange entre les deux. */
export function jugementDe({ beneficeActuel, margePrevuePct }: ResultatRentabiliteObra): { fond: string; ton: string } {
  if (beneficeActuel < 0) return { fond: 'neg', ton: 'bad' }
  return margePrevuePct >= BONNE_MARGE ? { fond: 'boa', ton: 'ok' } : { fond: 'baixa', ton: 'warn' }
}

interface RentabiliteProps { couts: CoutsDuChantier; joursTravail: unknown }

/** Ce que le chantier rapporte, hors taxes : sa valeur moins ses coûts, poste par poste. */
export default function RentabiliteDuChantier({ couts, joursTravail }: Readonly<RentabiliteProps>) {
  const isPt = useLocale() === 'pt'
  const { renta, depenses, employes } = couts
  // Un coût qui manque rendrait le bénéfice trop beau : il ne se dit pas.
  const manque = [depenses, employes].find(estManque)
  const { fond, ton } = manque ? { fond: undefined, ton: undefined } : jugementDe(renta)
  const postes = postesDe(couts, isPt)
  const semaine = semaineEnMots(lireJoursTravail(joursTravail).semaine, isPt)
  const duree = libelleJoursTravail(renta.joursOuvresPrevus, semaineParDefaut(joursTravail), isPt)
  return (
    <section className={fond ? `ob-rent ${fond}` : 'ob-rent'}>
      <div className="fr-t">
        <div><small>{isPt ? 'Lucro' : 'Bénéfice'}</small><b className={ton}>{manque ? ABSENT : euros(renta.beneficeActuel)}</b></div>
        <div><small>{isPt ? 'Valor' : 'Montant'}</small><b>{euros(renta.valeurHT)}</b></div>
        {manque
          ? <span className="st mute">{phraseDuManque(manque, isPt)}</span>
          : <span className={`st ${ton}`}><span>{isPt ? 'Margem' : 'Marge'}</span>{INSECABLE}{pourcent(renta.margePrevuePct)}</span>}
      </div>
      {!manque && <BarreDesPostes postes={postes} reference={renta.valeurHT} benefice={renta.beneficeActuel} />}
      <ul className="fr-l">{postes.map((poste) => <LigneDePoste key={poste.teinte} poste={poste} reference={renta.valeurHT} />)}</ul>
      <p className="fr-d">
        <CalendarDays className="i" aria-hidden="true" />
        <span>{isPt ? 'Dias de trabalho: ' : `Jours de travail${INSECABLE}: `}{semaine} · {duree}</span>
      </p>
    </section>
  )
}
