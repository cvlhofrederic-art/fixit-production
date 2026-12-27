import type { ReactNode } from 'react'
import { BadgeCheck, CalendarClock, CheckCheck, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../commun/classes'
import { ABSENT, accorder, compteInsecable, ecartSigne, INSECABLE, pourcent, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { COULEURS } from '../commun/traces'
import { aRegler, enJours, libelleDe, type Etat, type LigneDocument } from './lignes'

interface IndicateursProps {
  lignes: readonly LigneDocument[]
  /** Documents où le nom ou le numéro fiscal de la société a été retrouvé depuis l'ouverture de l'application. */
  verifies: number
}

export default function IndicateursConformite({ lignes, verifies }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const reste = aReglerDabord(lignes)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={ShieldCheck} libelle={isPt ? 'Pontuação de conformidade' : 'Score de conformité'} {...score(lignes, isPt)} />
      <Indicateur icone={BadgeCheck} ton="ok" libelle={isPt ? 'Documentos válidos' : 'Documents valides'} {...valides(lignes, verifies, isPt)} />
      <Indicateur icone={CalendarClock} libelle={isPt ? 'Próxima validade' : 'Prochaine échéance'} {...prochaineEcheance(lignes, isPt)} />
      <Indicateur icone={reste.length > 0 ? TriangleAlert : CheckCheck} libelle={isPt ? 'Por tratar' : 'À régler'} {...aTraiter(reste, lignes, isPt)} />
    </RangeeIndicateurs>
  )
}

const OBJECTIF = 85
const A_SURVEILLER = 60
const TONS_DU_SCORE = { ok: 'g', warn: 'a', bad: 'r' } as const
const PASTILLES: Readonly<Record<Etat, 'g' | 'a' | 'r'>> = { valide: 'g', bientot: 'a', expire: 'r', manquant: 'r' }
const ORDRE: readonly Etat[] = ['valide', 'bientot', 'expire', 'manquant']

const dansLEtat = (lignes: readonly LigneDocument[], cherche: Etat) => lignes.filter(({ etat }) => etat === cherche)
/** « Kbis · Valide » */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
/** Un document hors liste porte le nom de son fichier : sans coupure, il sort de la carte sur téléphone. */
const legendeCoupee = (nom: string) => <span style={COUPER}>{nom}</span>
const pastille = ({ nom, etat }: LigneDocument, isPt: boolean) => ({ couleur: PASTILLES[etat], bulle: bulle(nom, libelleDe(etat, isPt)) })

function tonDuScore(part: number): keyof typeof TONS_DU_SCORE {
  if (part >= OBJECTIF) return 'ok'
  return part >= A_SURVEILLER ? 'warn' : 'bad'
}

/** Part des documents valides, comme dans l'écran actuel : un document qui expire bientôt n'y compte déjà plus. */
function score(lignes: readonly LigneDocument[], isPt: boolean): Chiffres {
  const part = Math.round((dansLEtat(lignes, 'valide').length / lignes.length) * 100)
  const ton = tonDuScore(part)
  const enJeu = lignes.some((ligne) => ligne.obligatoire && aRegler(ligne))
  const aJour = isPt ? 'obrigatórios em dia' : 'obligatoires à jour'
  const restants = isPt ? 'obrigatórios por tratar' : 'obligatoires à traiter'
  return {
    ton, valeur: pourcent(part, INSECABLE), legende: enJeu ? restants : aJour,
    graphique: {
      type: 'graduations', pourcentage: part, objectif: OBJECTIF, couleur: TONS_DU_SCORE[ton],
      bulle: (
        <>
          {isPt ? 'Objetivo' : 'Objectif'}{INSECABLE}<b>{pourcent(OBJECTIF, INSECABLE)}</b>{POINT}
          {isPt ? 'desvio' : 'écart'}{INSECABLE}<b>{ecartSigne(part - OBJECTIF)}{INSECABLE}{isPt ? 'p.p.' : 'pts'}</b>
        </>
      ),
    },
  }
}

/** Un document sans date passe pour valide : la légende le dit, sauf pour ceux qui n'expirent pas. */
function legendeDesValides(valides: readonly LigneDocument[], verifies: number, isPt: boolean): string | undefined {
  const sansDate = valides.filter(({ echeance, sansDuree }) => !echeance && !sansDuree).length
  if (sansDate > 0) return isPt ? `${sansDate} sem data de validade` : `dont ${sansDate} sans date de validité`
  if (verifies > 0) return `${verifies} ${accorder(verifies, isPt ? 'verificado' : 'vérifié', isPt ? 'verificados' : 'vérifiés', isPt)}`
  return undefined
}

function valides(lignes: readonly LigneDocument[], verifies: number, isPt: boolean): Chiffres {
  const valables = dansLEtat(lignes, 'valide')
  const bientot = dansLEtat(lignes, 'bientot').length
  const suite = bientot > 0 && compteInsecable(bientot, isPt ? 'expira em breve' : 'expire bientôt', isPt ? 'expiram em breve' : 'expirent bientôt', isPt)
  return {
    valeur: valables.length, complement: <small className="kpi-de">{`/${lignes.length}`}</small>,
    legende: legendeDesValides(valables, verifies, isPt) ?? suite,
    graphique: { type: 'pastilles', elements: ORDRE.flatMap((etat) => dansLEtat(lignes, etat)).map((ligne) => pastille(ligne, isPt)) },
  }
}

/** Dates à venir des documents déposés, la plus proche d'abord. Au-delà d'un an, une colonne ne grandit plus. */
function prochaineEcheance(lignes: readonly LigneDocument[], isPt: boolean): Chiffres {
  const aVenir = lignes.flatMap(({ fichier, jours, nom, etat }) => (fichier && jours !== undefined && jours >= 0 ? [{ jours, nom, etat }] : []))
    .sort((a, b) => a.jours - b.jours)
  if (aVenir.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhuma data registada' : 'aucune date enregistrée' }
  const [premier] = aVenir
  return {
    valeur: premier.jours === 0 ? aujourdhuiDit(isPt) : enJours(premier.jours, isPt), legende: legendeCoupee(premier.nom),
    graphique: {
      type: 'barres', valeurs: aVenir.map(({ jours }) => Math.min(365, jours)), couleurs: aVenir.map(({ etat }) => COULEURS[PASTILLES[etat]]),
      bulle: (i) => bulle(aVenir[i].nom, enJours(aVenir[i].jours, isPt)),
    },
  }
}
const aujourdhuiDit = (isPt: boolean) => (isPt ? 'hoje' : "aujourd'hui")

/** Obligatoires d'abord, ceux demandés à tous avant ceux qui dépendent du chantier ; à égalité, les expirés d'abord. */
function aReglerDabord(lignes: readonly LigneDocument[]): LigneDocument[] {
  const rang = ({ obligatoire, condition, etat }: LigneDocument) => {
    const obligation = condition ? 2 : 0
    return (obligatoire ? obligation : 4) + (etat === 'expire' ? 0 : 1)
  }
  return lignes.filter(aRegler).sort((a, b) => rang(a) - rang(b))
}

function aTraiter(reste: readonly LigneDocument[], lignes: readonly LigneDocument[], isPt: boolean): Chiffres {
  if (reste.length > 0) {
    return {
      ton: 'bad', valeur: reste.length, legende: legendeCoupee(reste[0].nom),
      graphique: { type: 'pastilles', elements: reste.map((ligne) => pastille(ligne, isPt)) },
    }
  }
  return {
    ton: 'ok', valeur: 0, legende: isPt ? 'nada em falta' : 'rien ne manque',
    graphique: { type: 'pastilles', elements: dansLEtat(lignes, 'valide').map((ligne) => pastille(ligne, isPt)) },
  }
}
