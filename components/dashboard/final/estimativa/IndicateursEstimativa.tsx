'use client'

import { ListChecks, Package, Percent, ShoppingCart } from 'lucide-react'
import type { ProjectItem, Trade } from '@/lib/btp/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, compteInsecable, INSECABLE, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import type { CalculLu } from './calcul'
import { couleursDesMetiers, nomDuMetier } from './metiers'
import { dire, MATERIAUX, OUVRAGES, PHASES } from './textes'

interface IndicateursEstimativaProps {
  ouvrages: readonly ProjectItem[]
  /** Absent avant le calcul, ou dès qu'un ouvrage ou un réglage a changé depuis. */
  calcul: CalculLu | null
}

/** Ce que le chantier contient, et ce qu'il y aura à commander une fois calculé. */
export function IndicateursEstimativa({ ouvrages, calcul }: Readonly<IndicateursEstimativaProps>) {
  const isPt = useLocale() === 'pt'
  const attente = ouvrages.length > 0 ? aCalculer(isPt) : sansOuvrage(isPt)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Package} libelle={isPt ? 'Trabalhos da obra' : 'Ouvrages du chantier'} {...ouvragesParMetier(ouvrages, isPt)} />
      <Indicateur icone={ListChecks} ton="ok" libelle={isPt ? 'Opções a verificar' : 'Options à vérifier'} {...(calcul ? options(calcul, isPt) : attente)} legende={isPt ? 'a levar consoante a condição' : 'à prendre selon leur condition'} />
      <Indicateur icone={ShoppingCart} libelle={isPt ? 'Materiais a encomendar' : 'Matériaux à commander'} {...(calcul ? aCommander(calcul, isPt) : attente)} />
      <Indicateur icone={Percent} ton="warn" libelle={isPt ? 'Perdas médias' : 'Pertes moyennes'} {...(calcul ? pertes(calcul, isPt) : attente)} legende={isPt ? 'segundo as definições avançadas' : 'selon les paramètres avancés'} />
    </RangeeIndicateurs>
  )
}

/** Graduations toutes éteintes : rien n'est encore compté. */
const enAttente = (phrase: string): Chiffres => (
  { valeur: ABSENT, absent: true, legende: phrase, graphique: { type: 'graduations', pourcentage: 0, maximum: 20, couleur: 'a', bulle: phrase } })
const sansOuvrage = (isPt: boolean) => enAttente(isPt ? 'Sem trabalhos' : 'Aucun ouvrage')
const aCalculer = (isPt: boolean) => enAttente(isPt ? 'por calcular' : 'à calculer')

const bulle = (nom: string, precision: string) => <><b>{nom}</b>{POINT}<span>{precision}</span></>

function ouvragesParMetier(ouvrages: readonly ProjectItem[], isPt: boolean): Chiffres {
  if (ouvrages.length === 0) return { ...sansOuvrage(isPt), valeur: 0, absent: false }
  const parMetier = new Map<Trade, number>()
  for (const { recipeTrade } of ouvrages) parMetier.set(recipeTrade, (parMetier.get(recipeTrade) ?? 0) + 1)
  const metiers = [...parMetier].sort(([, a], [, b]) => b - a)
  const couleurs = couleursDesMetiers(metiers.map(([metier]) => metier))
  const [un, plusieurs] = OUVRAGES[isPt ? 'pt' : 'fr']
  return {
    valeur: ouvrages.length,
    legende: isPt ? `em ${compte(metiers.length, 'especialidade', 'especialidades', isPt)}` : `dans ${metiers.length} corps d'état`,
    graphique: { type: 'parts', elements: metiers.map(([metier, total]) => ({ valeur: total, teinte: couleurs.get(metier), bulle: bulle(nomDuMetier(metier, isPt), compte(total, un, plusieurs, isPt)) })) },
  }
}

function options({ options: total, aCommander: requis }: CalculLu, isPt: boolean): Chiffres {
  const [un, plusieurs] = MATERIAUX[isPt ? 'pt' : 'fr']
  const part = (valeur: number, couleur: string, nom: string) => ({ valeur, couleur, bulle: bulle(nom, compte(valeur, un, plusieurs, isPt)) })
  return {
    valeur: total,
    graphique: { type: 'parts', elements: [part(requis, 'd', isPt ? 'A encomendar' : 'À commander'), part(total, 'g', isPt ? 'Em opção' : 'En option')].filter(({ valeur }) => valeur > 0) },
  }
}

function aCommander({ aCommander: total, conditionnements, phases }: CalculLu, isPt: boolean): Chiffres {
  const requises = phases.filter(({ phase }) => phase !== 'options')
  const [un, plusieurs] = MATERIAUX[isPt ? 'pt' : 'fr']
  return {
    valeur: total,
    legende: isPt ? compteInsecable(conditionnements, 'embalagem', 'embalagens', isPt) : compteInsecable(conditionnements, 'conditionnement', 'conditionnements', isPt),
    graphique: { type: 'barres', valeurs: requises.map(({ lignes }) => lignes.length), bulle: (i) => bulle(dire(PHASES[requises[i].phase], isPt), compte(requises[i].lignes.length, un, plusieurs, isPt)) },
  }
}

function pertes({ pertesMoyennes }: CalculLu, isPt: boolean): Chiffres {
  const taux = `${nombre(pertesMoyennes, 1)}${INSECABLE}%`
  return {
    valeur: taux,
    graphique: { type: 'graduations', pourcentage: pertesMoyennes, maximum: 20, couleur: 'a', bulle: <><b>{taux}</b> {isPt ? 'de perdas em média' : 'de pertes en moyenne'}</> },
  }
}
