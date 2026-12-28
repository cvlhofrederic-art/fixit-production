'use client'

import { CircleCheck, Gauge, Hourglass, Ruler } from 'lucide-react'
import type { BilanSituations, ChantierSitue, SituationChiffree } from '@/lib/btp/situations'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, compteInsecable, euros, INSECABLE, nombre, nomCourt, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { numeroDe } from './etapes'

type Numeros = ReadonlyMap<string, string>
interface Contexte { bilan: BilanSituations; numeros: Numeros; isPt: boolean }

/** Facturé, payé, attendu, et avancement des contrats. Un brouillon n'est compté nulle part. */
export function IndicateursSituations({ bilan, numeros }: Readonly<{ bilan: BilanSituations | Manque; numeros: Numeros }>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (contexte: Contexte) => Chiffres): Chiffres =>
    (estManque(bilan) ? indicateurAbsent(bilan, isPt) : calculer({ bilan, numeros, isPt }))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Ruler} libelle={isPt ? 'Faturado por autos' : 'Facturé par situations'} {...chiffres(facture)} />
      <Indicateur icone={CircleCheck} ton="ok" libelle={isPt ? 'Pago' : 'Payé'} {...chiffres(paye)} />
      <Indicateur icone={Hourglass} ton="warn" libelle={isPt ? 'À espera' : 'En attente'} {...chiffres(attendu)} />
      <Indicateur icone={Gauge} ton="info" libelle={isPt ? 'Avanço médio' : 'Avancement moyen'} {...chiffres(avancement)} />
    </RangeeIndicateurs>
  )
}

/** Un chantier dans une infobulle : son numéro, sinon son nom. */
const repereDuChantier = (numeros: Numeros, { obra, nom }: Pick<ChantierSitue, 'obra' | 'nom'>): string => numeros.get(obra) ?? (nomCourt(nom) || ABSENT)
const repereDe = (numeros: Numeros, { chantier_id: obra = '', chantier: nom }: SituationChiffree): string => repereDuChantier(numeros, { obra, nom })
const bulle = (nom: string, valeur: string) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

function facture({ bilan: { emis, emises }, numeros, isPt }: Contexte): Chiffres {
  return {
    valeur: euros(emis),
    legende: compteInsecable(emises.length, isPt ? 'auto emitido' : 'situation émise', isPt ? 'autos emitidos' : 'situations émises', isPt),
    graphique: { type: 'barres', valeurs: emises.map(({ total }) => total), bulle: (i) => bulle(repereDe(numeros, emises[i]), euros(emises[i].total)) },
  }
}

function paye({ bilan, isPt }: Contexte): Chiffres {
  const part = bilan.partPayee === null ? ABSENT : pourcent(bilan.partPayee)
  return {
    valeur: euros(bilan.paye),
    legende: `${part} ${isPt ? 'do emitido' : "de l'émis"}`,
    graphique: {
      type: 'graduations', pourcentage: bilan.partPayee ?? 0, couleur: 'g',
      bulle: compteInsecable(bilan.payees.length, isPt ? 'auto pago' : 'situation payée', isPt ? 'autos pagos' : 'situations payées', isPt),
    },
  }
}

function attendu({ bilan, numeros, isPt }: Contexte): Chiffres {
  const { validees, envoyees } = bilan
  const compter = (n: number, [un, plusieurs]: readonly [string, string]) => compte(n, un, plusieurs, isPt)
  return {
    valeur: euros(bilan.attendu),
    legende: `${compter(validees.length, isPt ? ['validado', 'validados'] : ['validée', 'validées'])}, ${compter(envoyees.length, isPt ? ['enviado', 'enviados'] : ['envoyée', 'envoyées'])}`,
    graphique: {
      type: 'parts',
      elements: bilan.emises.filter(({ statut }) => statut !== 'payée').map((situation) => ({
        valeur: situation.total, couleur: situation.statut === 'validée' ? 'y' : 'b',
        bulle: bulle(`${repereDe(numeros, situation)} · ${numeroDe(situation.numero, isPt)}`, euros(situation.total)),
      })),
    },
  }
}

function avancement({ bilan: { avancementMoyen, avancements }, numeros, isPt }: Contexte): Chiffres {
  return {
    valeur: avancementMoyen === null ? ABSENT : `${nombre(avancementMoyen)}${INSECABLE}%`, absent: avancementMoyen === null,
    legende: `${isPt ? 'em' : 'sur'} ${compte(avancements.length, isPt ? 'contrato' : 'contrat', isPt ? 'contratos' : 'contrats', isPt)}`,
    graphique: {
      type: 'barres', valeurs: avancements.map(({ part }) => part),
      bulle: (i) => bulle(repereDuChantier(numeros, avancements[i].chantier), pourcent(avancements[i].part)),
    },
  }
}
