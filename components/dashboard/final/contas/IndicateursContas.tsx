'use client'

import { FileWarning, FileX, HandCoins, Pencil, Receipt, type LucideIcon } from 'lucide-react'
import { aRembourser, resumeDesContas, type ContaEcran } from '@/lib/btp/contas'
import { moisDeLAnnee } from '@/lib/btp/recettes'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import type { FicheBulle } from '../commun/Bulle'
import { BulleDuMois } from '../commun/BullesDesMois'
import { ABSENT, compte, euros, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { COULEURS } from '../commun/traces'
import { EtatDeLaConta, jourDeLaConta } from './etats'
import { depensesEnMots, motsDesContas, nomDeLaCategorie, nomDeLaConta, TUILES } from './textes'

/** Au-delà, une pastille par dépense ferait un mur de points : le nombre suffit. */
const PASTILLES_AU_PLUS = 40

interface IndicateursProps {
  /** Toutes les dépenses du mois affiché, ou pourquoi elles manquent ; `null` pendant la lecture. */
  contas: readonly ContaEcran[] | Manque | null
  /** Rang du mois affiché dans son année. */
  annee: number
  mois: number
  /** Total de chaque mois de l'année ; null s'ils ne sont pas lus. */
  totaux: readonly number[] | null
  gestion: boolean
  pays: Country
  modifier: (conta: ContaEcran) => void
}

/** Le mois en quatre chiffres : dépensé, à rembourser, et ce qui manque aux justificatifs. */
export function IndicateursContas({ contas, annee, mois, totaux, gestion, pays, modifier }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const T = motsDesContas(isPt, pays)
  const absent = absenceDe(contas, isPt)
  const lues = contas === null || estManque(contas) ? [] : contas
  const dues = lues.filter(aRembourser)
  const sansJustificatif = lues.filter(({ fichiers }) => fichiers.length === 0)
  const sansFacture = lues.filter(({ nifEmpresa }) => !nifEmpresa)
  const fiches = (liste: readonly ContaEcran[]) => liste.map((conta) => ficheDe(conta, isPt, modifier))
  const surLesDepenses = (icone: LucideIcon, libelle: string, liste: readonly ContaEcran[], chiffres: Chiffres) => (
    <Indicateur
      icone={icone} libelle={libelle} fiches={fiches(liste)} {...(absent ?? chiffres)}
      contenuDe={(rang) => (liste[rang] ? { fiches: [ficheDe(liste[rang], isPt, modifier)] } : undefined)}
    />
  )
  const legendes = isPt
    ? { justifiees: 'todas têm comprovativo', facturees: pays === 'PT' ? 'todas com o NIF da empresa' : 'todas em nome da empresa' }
    : { justifiees: 'toutes ont leur justificatif', facturees: pays === 'PT' ? 'toutes avec le NIF' : 'toutes au nom de la société' }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Receipt} libelle={T.total} fiches={fiches(lues)} {...(absent ?? totalDuMois(lues, isPt))} graphique={douzeMois(totaux, annee, mois)} />
      {gestion
        ? <Indicateur icone={HandCoins} libelle={T.aRembourser} fiches={fiches(dues)} {...(absent ?? aRembourserParEmploye(dues, isPt))} />
        : surLesDepenses(HandCoins, T.aRembourser, dues, aRembourserParDepense(dues, isPt))}
      {surLesDepenses(FileX, T.sansJustificatif, sansJustificatif, incompletes(sansJustificatif, lues, { ton: 'bad', pastille: 'r', claire: legendes.justifiees }, isPt))}
      {surLesDepenses(FileWarning, T.sansNif, sansFacture, incompletes(sansFacture, lues, { ton: 'warn', pastille: 'a', claire: legendes.facturees }, isPt))}
    </RangeeIndicateurs>
  )
}

function absenceDe(contas: IndicateursProps['contas'], isPt: boolean): Chiffres | null {
  if (contas === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'A carregar…' : 'Chargement…' }
  return estManque(contas) ? indicateurAbsent(contas, isPt) : null
}

const totalDe = (contas: readonly ContaEcran[]): string => euros(resumeDesContas(contas).total)

const totalDuMois = (contas: readonly ContaEcran[], isPt: boolean): Chiffres => ({ valeur: totalDe(contas), legende: depensesEnMots(contas.length, isPt) })

function douzeMois(totaux: readonly number[] | null, annee: number, mois: number): DonneesMiniGraphique | null {
  if (!totaux?.some((total) => total > 0)) return null
  const jours = moisDeLAnnee(annee)
  return { type: 'barres', valeurs: totaux, enCours: mois, bulle: (rang) => <BulleDuMois mois={jours[rang]} valeur={euros(totaux[rang])} /> }
}

const rienADevoir = (isPt: boolean): Chiffres => ({ ton: 'ok', valeur: euros(0), legende: isPt ? 'nada a reembolsar' : 'rien à rembourser' })

/** Ce que la société doit, et à combien de personnes. */
function aRembourserParEmploye(dues: readonly ContaEcran[], isPt: boolean): Chiffres {
  if (dues.length === 0) return rienADevoir(isPt)
  const { parEmploye } = resumeDesContas(dues)
  return {
    ton: 'warn', valeur: totalDe(dues), legende: `${isPt ? 'a' : 'à'} ${compte(parEmploye.length, isPt ? 'colaborador' : 'employé', isPt ? 'colaboradores' : 'employés', isPt)}`,
    graphique: { type: 'parts', elements: parEmploye.map(({ nom, total }) => ({ valeur: total, bulle: <>{nom}{POINT}<b>{euros(total)}</b></> })) },
  }
}

/** Ce que la société doit, dépense par dépense. Le bureau a pu en mettre une au nom d'un collègue : l'employé ne lit pas qu'elle lui est due. */
function aRembourserParDepense(dues: readonly ContaEcran[], isPt: boolean): Chiffres {
  if (dues.length === 0) return rienADevoir(isPt)
  return {
    ton: 'warn', valeur: totalDe(dues), legende: depensesEnMots(dues.length, isPt),
    graphique: { type: 'parts', elements: dues.map((conta) => ({ valeur: conta.valeur, ...repereDe(conta, isPt) })) },
  }
}

interface Manquantes { ton: 'bad' | 'warn'; pastille: string; claire: string }

/** Dépenses à qui il manque un papier, sur toutes celles du mois. */
function incompletes(liste: readonly ContaEcran[], toutes: readonly ContaEcran[], { ton, pastille, claire }: Manquantes, isPt: boolean): Chiffres {
  if (liste.length === 0) return { ton: 'ok', valeur: nombre(0), legende: toutes.length > 0 ? claire : depensesEnMots(0, isPt) }
  return {
    ton, valeur: nombre(liste.length), complement: <small className="kpi-de">/{nombre(toutes.length)}</small>,
    legende: `${isPt ? 'no valor de' : 'pour'} ${totalDe(liste)}`,
    graphique: liste.length > PASTILLES_AU_PLUS ? null : { type: 'pastilles', elements: liste.map((conta) => ({ couleur: pastille, ...repereDe(conta, isPt) })) },
  }
}

const repereDe = (conta: ContaEcran, isPt: boolean) => {
  const nom = nomDeLaConta(conta, isPt)
  return { bulle: <>{nom}{POINT}<b>{euros(conta.valeur)}</b></>, ouvre: `${nom} · ${euros(conta.valeur)}` }
}

const couleurDe = (conta: ContaEcran): string => {
  if (conta.fichiers.length === 0) return COULEURS.r
  return aRembourser(conta) || !conta.nifEmpresa ? COULEURS.a : COULEURS.g
}

function ficheDe(conta: ContaEcran, isPt: boolean, modifier: (conta: ContaEcran) => void): FicheBulle {
  return {
    cle: conta.id, icone: TUILES[conta.categorie].icone, couleur: couleurDe(conta), titre: nomDeLaCategorie(conta.categorie, isPt), detail: conta.fournisseur,
    quand: <><b>{jourDeLaConta(conta.date)}</b><EtatDeLaConta conta={conta} isPt={isPt} /></>,
    informations: [
      { libelle: isPt ? 'Valor' : 'Montant', valeur: euros(conta.valeur) }, { libelle: isPt ? 'Colaborador' : 'Employé', valeur: conta.nomEmploye },
      { libelle: isPt ? 'Obra' : 'Chantier', valeur: conta.chantierTitre }, { libelle: isPt ? 'Nota' : 'Note', valeur: conta.description },
      { libelle: isPt ? 'Reembolsada a' : 'Remboursée le', valeur: conta.rembourseLe && jourDeLaConta(conta.rembourseLe) },
    ],
    actions: conta.modifiable && (
      <button type="button" className="btn" onClick={() => modifier(conta)}><Pencil className="i" aria-hidden="true" />{isPt ? 'Editar' : 'Modifier'}</button>
    ),
  }
}
