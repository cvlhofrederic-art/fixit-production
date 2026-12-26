'use client'

import { CalendarDays, Camera, FileText, Link } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { compte, compteInsecable, INSECABLE, jourMois, POINT, pourcent, rangDansLaSemaine } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { rendezVousPhotographies, type LignePhoto } from './lignes'

type Lignes = readonly LignePhoto[]

interface IndicateursDesPhotosProps {
  lignes: Lignes
  /** Le serveur a peut-être gardé des photos plus anciennes : tout total serait faux. */
  coupee: boolean
  /** Vrai si tous les rapports sont lus, sinon pourquoi ils ne le sont pas. */
  rapportsLus: true | Manque
}

/** Rangée d'indicateurs des photos. L'écran vide n'en a pas. */
export default function IndicateursDesPhotos({ lignes, coupee, rapportsLus }: Readonly<IndicateursDesPhotosProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (lignes: Lignes, isPt: boolean) => Chiffres): Chiffres => (coupee ? indicateurAbsent('incomplète', isPt) : calculer(lignes, isPt))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Camera} libelle={isPt ? 'Fotos' : 'Photos'} {...chiffres(total)} />
      <Indicateur icone={Link} libelle={isPt ? 'Associadas a marcações' : 'Liées à un rendez-vous'} {...chiffres(liees)} />
      <Indicateur
        icone={FileText} ton="info" libelle={isPt ? 'Num relatório' : 'Dans un rapport'}
        {...(estManque(rapportsLus) ? indicateurAbsent(rapportsLus, isPt) : chiffres(dansUnRapport))}
      />
      <Indicateur icone={CalendarDays} libelle={isPt ? 'Marcações fotografadas' : 'Rendez-vous photographiés'} {...chiffres(photographies)} />
    </RangeeIndicateurs>
  )
}

const SEMAINES = 6

/** Lundis des dernières semaines, celle en cours en dernier. */
function derniersLundis(): Date[] {
  const aujourdhui = new Date()
  const lundi = aujourdhui.getDate() - rangDansLaSemaine(aujourdhui)
  return Array.from({ length: SEMAINES }, (_, rang) => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), lundi + (rang - SEMAINES + 1) * 7))
}

function total(lignes: Lignes, isPt: boolean): Chiffres {
  const lundis = derniersLundis()
  const finDe = (lundi: Date) => new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 7)
  const valeurs = lundis.map((lundi) => lignes.filter(({ prise }) => prise && prise >= lundi && prise < finDe(lundi)).length)
  const derniere = lignes[0]?.prise
  return {
    valeur: lignes.length, legende: derniere && `${isPt ? 'última a' : 'dernière le'} ${jourMois(derniere)}`,
    graphique: {
      type: 'barres', valeurs, enCours: SEMAINES - 1,
      bulle: (i) => <>{`${isPt ? 'Semana de' : 'Semaine du'}${INSECABLE}${jourMois(lundis[i])}${POINT}`}<b>{valeurs[i]}</b></>,
    },
  }
}

const surLeTotal = (lignes: Lignes) => <small className="kpi-de">{`/${lignes.length}`}</small>

/** Au-delà, les pastilles prendraient plusieurs rangées : une barre de graduations dit la même part. */
const PASTILLES_AU_PLUS = 30

function liees(lignes: Lignes, isPt: boolean): Chiffres {
  const [avec, sans] = [lignes.filter(({ rendezVous }) => rendezVous), lignes.filter(({ rendezVous }) => !rendezVous)]
  const aAssocier = isPt ? 'por associar' : 'à associer'
  const toutLie = isPt ? 'tudo associado' : 'tout est lié'
  return {
    ton: sans.length > 0 ? 'warn' : 'ok', valeur: avec.length, complement: surLeTotal(lignes),
    legende: sans.length > 0 ? `${sans.length} ${aAssocier}` : toutLie,
    graphique: lignes.length > PASTILLES_AU_PLUS ? part(avec.length, lignes, 'g', isPt) : {
      type: 'pastilles',
      elements: [...avec, ...sans].map(({ titre, rendezVous }) => ({ couleur: rendezVous ? 'g' : 'a', bulle: <><b>{titre}</b>{POINT}<span>{rendezVous?.nom ?? aAssocier}</span></> })),
    },
  }
}

const part = (nombre: number, lignes: Lignes, couleur: 'b' | 'g', isPt: boolean): NonNullable<Chiffres['graphique']> => {
  const pourcentage = (nombre / lignes.length) * 100
  return { type: 'graduations', pourcentage, couleur, bulle: <><b>{pourcent(pourcentage)}</b> {isPt ? 'das fotos' : 'des photos'}</> }
}

function dansUnRapport(lignes: Lignes, isPt: boolean): Chiffres {
  const nombre = lignes.filter(({ rapport }) => rapport).length
  return {
    valeur: nombre, complement: surLeTotal(lignes), legende: `${lignes.length - nombre} ${isPt ? 'sem relatório' : 'sans rapport'}`,
    graphique: part(nombre, lignes, 'b', isPt),
  }
}

function photographies(lignes: Lignes, isPt: boolean): Chiffres {
  const tous = rendezVousPhotographies(lignes).sort((a, b) => b.photos - a.photos)
  const [premier] = tous
  const [une, plusieurs] = isPt ? ['foto', 'fotos'] : ['photo', 'photos']
  const jour = premier?.jour && `${compte(premier.photos, une, plusieurs, isPt)} ${isPt ? 'a' : 'le'} ${jourMois(premier.jour)}`
  const aucun = isPt ? 'nenhuma por agora' : "aucun pour l'instant"
  return {
    valeur: tous.length, legende: premier ? jour : aucun,
    graphique: {
      type: 'parts',
      elements: tous.map(({ nom, couleur, photos }) => ({ valeur: photos, teinte: couleur, bulle: <><b>{nom}</b>{POINT}<span>{compteInsecable(photos, une, plusieurs, isPt)}</span></> })),
    },
  }
}
