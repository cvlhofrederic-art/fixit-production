import type { ReactNode } from 'react'
import { Car, Euro, ShieldAlert, ShieldX } from 'lucide-react'
import type { VueDesSeguros } from '@/lib/btp/seguros-ecran'
import { coutAnnuel, etatSeguro, parEcheance, type ContexteSeguros, type EtatSeguro } from '@/lib/btp/seguros-regles'
import { dateCourte } from '@/lib/btp/seguros-textes'
import { ABSENT, compte, euros, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import { nomDuType } from './textes'

interface IndicateursProps {
  contexte: ContexteSeguros
  vue: VueDesSeguros
  /** Faux : le serveur n'a pas pu lire les véhicules, un compte serait faux. */
  repertoireLu: boolean
  isPt: boolean
}

export default function Indicateurs({ contexte, vue, repertoireLu, isPt }: Readonly<IndicateursProps>) {
  const { expires, aRenouveler } = vue.resume
  const legendeDesEchues = isPt ? 'a regularizar já' : 'à régulariser tout de suite'
  const aucune = isPt ? 'nenhum' : 'aucune'
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={ShieldX} ton={expires > 0 ? 'bad' : 'ok'} libelle={isPt ? 'Seguros vencidos' : 'Assurances échues'} valeur={expires}
        legende={expires > 0 ? legendeDesEchues : aucune} graphique={pastilles(contexte, 'expire', 'r', isPt)}
      />
      <Indicateur
        icone={ShieldAlert} ton={aRenouveler > 0 ? 'warn' : 'ok'} libelle={isPt ? 'A renovar' : 'À renouveler'} valeur={aRenouveler}
        legende={isPt ? 'nos próximos 30 dias' : 'dans les 30 prochains jours'} graphique={pastilles(contexte, 'a_renouveler', 'a', isPt)}
      />
      <Indicateur icone={Car} libelle={isPt ? 'Viaturas sem seguro' : 'Véhicules sans assurance'} {...(repertoireLu ? sansAssurance(vue, isPt) : indicateurAbsent('non lue', isPt))} />
      <Indicateur icone={Euro} libelle={isPt ? 'Custo anual' : 'Coût annuel'} {...cout(contexte, vue, isPt)} />
    </RangeeIndicateurs>
  )
}

/** Infobulle : « Tous risques · 01/02/2030 ». */
const bulle = (nom: string, valeur: string): ReactNode => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

/** Une pastille par assurance, dans l'ordre des échéances ; celles de l'état compté sont en couleur. */
const pastilles = ({ seguros, aujourdhui }: ContexteSeguros, etat: EtatSeguro, couleur: string, isPt: boolean): Chiffres['graphique'] => ({
  type: 'pastilles',
  elements: parEcheance(seguros).map(({ echeance, typeAssurance }) => ({
    couleur: etatSeguro(aujourdhui, echeance) === etat ? couleur : 'n', bulle: bulle(nomDuType(typeAssurance, isPt), dateCourte(echeance)),
  })),
})

function sansAssurance({ parViatura, sansSeguro }: VueDesSeguros, isPt: boolean): Chiffres {
  const total = parViatura.length
  const surLeTotal = `${isPt ? 'de' : 'sur'} ${compte(total, isPt ? 'viatura' : 'véhicule', isPt ? 'viaturas' : 'véhicules', isPt)}`
  const [sans, avec] = isPt ? ['sem seguro', 'segurada'] : ['sans assurance', 'assuré']
  return {
    valeur: sansSeguro.length, ton: sansSeguro.length > 0 ? 'bad' : 'ok', legende: surLeTotal,
    graphique: {
      type: 'pastilles',
      elements: parViatura.map(({ viatura, seguros }) => {
        const couverte = seguros.length > 0
        return { couleur: couverte ? 'n' : 'r', bulle: bulle(viatura.nom, couverte ? avec : sans) }
      }),
    },
  }
}

/** Somme des primes en vigueur, ramenées à l'année. La légende dit combien de polices y entrent, et combien manquent faute de prime. */
function cout({ seguros, aujourdhui }: ContexteSeguros, { resume }: VueDesSeguros, isPt: boolean): Chiffres {
  const enVigueur = seguros.filter(({ echeance }) => etatSeguro(aujourdhui, echeance) !== 'expire')
  const comptees = enVigueur.filter(({ prime }) => prime !== null)
  const sansPrime = enVigueur.length - comptees.length
  const polices = `${compte(enVigueur.length, isPt ? 'apólice' : 'police', isPt ? 'apólices' : 'polices', isPt)} ${isPt ? 'em vigor' : 'en vigueur'}`
  // Aucune prime saisie : « 0 € » ferait croire que les assurances sont gratuites.
  if (sansPrime > 0 && comptees.length === 0) {
    return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhum prémio indicado' : 'aucune prime indiquée' }
  }
  const sauf = `${comptees.length} ${isPt ? 'das' : 'des'} ${polices}${POINT}${sansPrime} ${isPt ? 'sem prémio' : 'sans prime'}`
  const parCout = comptees
    .map(({ typeAssurance, prime, periodicite }) => ({ nom: nomDuType(typeAssurance, isPt), parAn: coutAnnuel(prime, periodicite) }))
    .sort((a, b) => b.parAn - a.parAn)
  return {
    valeur: euros(resume.coutAnnuel),
    legende: sansPrime > 0 ? sauf : polices,
    graphique: { type: 'parts', elements: parCout.map(({ nom, parAn }) => ({ valeur: parAn, bulle: bulle(nom, euros(parAn)) })) },
  }
}
