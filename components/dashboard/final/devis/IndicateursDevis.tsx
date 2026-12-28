'use client'

import type { ReactNode } from 'react'
import { CircleCheck, CircleHelp, Percent, Send } from 'lucide-react'
import { accepteParMois, estGagne, type DevisSuivi } from '@/lib/btp/devis'
import { somme } from '@/lib/btp/painel'
import type { DevisALaFinDuMois } from '@/lib/btp/statistiques'
import { useLocale } from '@/lib/i18n/context'
import { BulleDuMois } from '../commun/BullesDesMois'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, accorder, euros, ilYA, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { lireMotif } from './motifs'
import type { Motifs } from './useMotifsDeRefus'

/** Un devis envoyé reste bleu pendant une semaine, puis passe à l'orange. */
const JOURS_SANS_RELANCE = 7

export interface ChiffresDesDevis {
  /** Tous les devis, quels que soient la recherche et le filtre. */
  devis: readonly DevisSuivi[]
  /** Devis émis et signés à ce jour : le calcul de Statistiques et du Pipeline. */
  bilan: DevisALaFinDuMois
  motifs: Motifs
  aujourdhui: Date
}

/** En attente de réponse, acceptés, taux d'acceptation et refusés. */
export function IndicateursDevis({ chiffres }: Readonly<{ chiffres: ChiffresDesDevis | Manque }>) {
  const isPt = useLocale() === 'pt'
  const de = (calculer: (chiffres: ChiffresDesDevis, isPt: boolean) => Chiffres): Chiffres =>
    (estManque(chiffres) ? indicateurAbsent(chiffres, isPt) : calculer(chiffres, isPt))
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'} classe="rg">
      <Indicateur icone={Send} ton="info" libelle={isPt ? 'À espera de resposta' : 'En attente de réponse'} {...de(enAttente)} />
      <Indicateur icone={CircleCheck} ton="ok" libelle={isPt ? 'Aceites' : 'Acceptés'} {...de(acceptes)} />
      <Indicateur icone={Percent} libelle={isPt ? 'Taxa de aceitação' : "Taux d'acceptation"} {...de(acceptation)} />
      <Indicateur icone={CircleHelp} ton="bad" libelle={isPt ? 'Recusados' : 'Refusés'} {...de(refuses)} />
    </RangeeIndicateurs>
  )
}

const bulleDe = (nom: string, valeur: ReactNode) => <><b>{nom || ABSENT}</b>{POINT}<span>{valeur}</span></>

const montantDe = (devis: readonly DevisSuivi[]): string => euros(somme(devis.map(({ montant }) => montant)))

function enAttente({ devis }: ChiffresDesDevis, isPt: boolean): Chiffres {
  // Le plus ancien d'abord, l'ordre inverse de la liste ; sans date, à la fin.
  const envoyes = devis.filter(({ etat }) => etat === 'envoye').reverse().sort((a, b) => (b.attente ?? -Infinity) - (a.attente ?? -Infinity) || 0)
  return {
    valeur: nombre(envoyes.length), legende: `${montantDe(envoyes)} ${isPt ? 'em jogo' : 'en jeu'}`,
    graphique: {
      type: 'pastilles',
      elements: envoyes.map(({ client, attente }) => ({
        couleur: (attente ?? 0) > JOURS_SANS_RELANCE ? 'a' : 'b', bulle: bulleDe(client, attente === null ? ABSENT : ilYA(attente, isPt)),
      })),
    },
  }
}

function acceptes({ devis, aujourdhui }: ChiffresDesDevis): Chiffres {
  const gagnes = devis.filter((un) => estGagne(un))
  const { mois, valeurs } = accepteParMois(gagnes, aujourdhui)
  return {
    valeur: nombre(gagnes.length), legende: montantDe(gagnes),
    graphique: { type: 'barres', valeurs, enCours: valeurs.length - 1, bulle: (i) => <BulleDuMois mois={mois[i]} valeur={euros(valeurs[i])} /> },
  }
}

function acceptation({ bilan: { emis, signes, conversion: taux } }: ChiffresDesDevis, isPt: boolean): Chiffres {
  const surTotal = isPt ? 'em' : 'sur'
  const legende = `${nombre(signes)} ${surTotal} ${nombre(emis)} ${accorder(emis, isPt ? 'emitido' : 'émis', isPt ? 'emitidos' : 'émis', isPt)}`
  if (taux === null) return { valeur: ABSENT, absent: true, legende }
  const acceptees = accorder(signes, isPt ? 'aceite' : 'accepté', isPt ? 'aceites' : 'acceptés', isPt)
  return {
    valeur: pourcent(taux), legende,
    graphique: { type: 'graduations', pourcentage: taux, couleur: 'y', bulle: <><b>{nombre(signes)}</b> {acceptees} {surTotal} <b>{nombre(emis)}</b></> },
  }
}

/** Un motif écrit à la main peut faire 500 lettres : l'indicateur et sa bulle en montrent le début, la liste le donne en entier. */
const LETTRES_D_UN_MOTIF = 60
const debutDe = (motif: string): string => (motif.length > LETTRES_D_UN_MOTIF ? `${motif.slice(0, LETTRES_D_UN_MOTIF).trimEnd()}…` : motif)

/** Refus par motif, du plus fréquent au plus rare ; ceux dont on ne sait rien à la fin. */
function parMotif(refus: readonly DevisSuivi[], motifs: Motifs, isPt: boolean): Array<readonly [motif: string, combien: number]> {
  const comptes = new Map<string, number>()
  let sansMotif = 0
  for (const { doc } of refus) {
    const enregistre = motifs.get(doc.docNumber ?? '')
    if (enregistre === undefined) sansMotif += 1
    else {
      const { famille } = lireMotif(enregistre, isPt)
      comptes.set(famille, (comptes.get(famille) ?? 0) + 1)
    }
  }
  const connus = [...comptes].sort((a, b) => b[1] - a[1])
  if (connus.length === 0 || sansMotif === 0) return connus
  return [...connus, [isPt ? 'Sem motivo' : 'Sans motif', sansMotif]]
}

function refuses({ devis, motifs }: ChiffresDesDevis, isPt: boolean): Chiffres {
  // Du plus ancien au plus récent : à nombre égal, le motif venu le premier passe devant.
  const refus = devis.filter(({ etat }) => etat === 'refuse').reverse()
  const parts = parMotif(refus, motifs, isPt).map(([motif, combien]) => ({ motif: debutDe(motif), combien }))
  if (parts.length === 0) return { valeur: nombre(refus.length) }
  const [{ motif: premier }] = parts
  return {
    valeur: nombre(refus.length), legende: <><span>{isPt ? '1.º motivo:' : '1er motif :'}</span> <span style={couperUnMotLong(premier)}>{premier}</span></>,
    graphique: { type: 'parts', elements: parts.map(({ motif, combien }) => ({ valeur: combien, bulle: bulleDe(motif, nombre(combien)) })) },
  }
}
