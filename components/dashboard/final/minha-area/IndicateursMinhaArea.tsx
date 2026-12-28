import type { ReactNode } from 'react'
import { BriefcaseBusiness, Clock, FileText, Receipt } from 'lucide-react'
import { dateCourte } from '@/components/dashboard/btp/espace-salarie/ListeDocuments'
import type { MesPointagesLus } from '@/hooks/dashboard/useMinhaArea'
import { dateDeCle } from '@/lib/agenda/dates'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import { ABSENT, compte, INSECABLE, moisEtAnnee, nomDuMois, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import { heuresEcrites, jourAbrege } from '../pointage/lignes'
import { contratDe, dernierContrat, documentsRecus, type EspaceRelie } from './fiche'
import { heuresParJour, pointagesRecents } from './pointages'

interface IndicateursProps {
  espace: EspaceRelie
  nouveaux: number
  pointages: MesPointagesLus
  aujourdhui: string
  isPt: boolean
}

export default function IndicateursMinhaArea({ espace, nouveaux, pointages, aujourdhui, isPt }: Readonly<IndicateursProps>) {
  const recus = documentsRecus(espace.documents)
  const nonLus = espace.documentsDisponibles ? null : indicateurAbsent('non lue', isPt)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Resumo da minha área' : 'Résumé de mon espace'}>
      <Indicateur icone={FileText} libelle={isPt ? 'Por consultar' : 'À consulter'} {...(nonLus ?? aConsulter(recus, nouveaux, isPt))} />
      <Indicateur icone={Clock} libelle={isPt ? 'Horas registadas' : 'Heures enregistrées'} {...heuresRecentes(pointages, aujourdhui, isPt)} />
      <Indicateur icone={BriefcaseBusiness} libelle={isPt ? 'Contrato' : 'Contrat'} {...contrat(espace, aujourdhui, isPt)} />
      <Indicateur icone={Receipt} libelle={isPt ? 'Último recibo' : 'Dernier bulletin'} {...(nonLus ?? dernierBulletin(recus, aujourdhui, isPt))} />
    </RangeeIndicateurs>
  )
}

/** Infobulle : « Novembre · ajouté le 28/11/2030 ». */
const bulle = (nom: string, valeur: ReactNode) => <>{nom}{POINT}{valeur}</>

function aConsulter(recus: readonly DocumentSalarieEcran[], nouveaux: number, isPt: boolean): Chiffres {
  // Rien reçu n'est pas « tout est consulté » : en gris, comme dans Équipes.
  if (recus.length === 0) return { ton: 'n', valeur: 0, legende: isPt ? 'sem documentos' : 'aucun document' }
  const total = compte(recus.length, isPt ? 'documento' : 'document', isPt ? 'documentos' : 'documents', isPt)
  return {
    ton: nouveaux > 0 ? 'warn' : 'ok', valeur: nouveaux, legende: `${isPt ? 'de' : 'sur'} ${total}`,
    graphique: { type: 'pastilles', elements: recus.map(({ titre, consulteLe }) => ({ couleur: consulteLe ? 'n' : 'a', bulle: <b>{titre}</b> })) },
  }
}

function heuresRecentes(pointages: MesPointagesLus, aujourdhui: string, isPt: boolean): Chiffres {
  if (pointages.enEchec) return indicateurAbsent('non lue', isPt)
  const recents = pointagesRecents(pointages, aujourdhui)
  if (!recents) return { valeur: ABSENT, absent: true, legende: isPt ? 'A carregar…' : 'Chargement…' }
  if (recents.coupes) return indicateurAbsent('incomplète', isPt)
  const jours = heuresParJour(recents, aujourdhui)
  return {
    valeur: heuresEcrites(recents.heures), legende: isPt ? 'últimos 14 dias' : '14 derniers jours',
    graphique: {
      type: 'barres', valeurs: jours.map(({ heures }) => heures),
      bulle: (rang) => bulle(jourAbrege(jours[rang].jour, isPt).replace(' ', INSECABLE), <b>{heuresEcrites(jours[rang].heures)}</b>),
    },
  }
}

const anneeDe = (jour: string): number => dateDeCle(jour).getFullYear()

/** Le logiciel sait quand le contrat a été ajouté, pas quand il a commencé : ni « depuis le », ni ancienneté. */
function contrat(espace: EspaceRelie, aujourdhui: string, isPt: boolean): Chiffres {
  const nom = contratDe(espace, isPt)
  const document = dernierContrat(espace.documents)
  const ajoute = document && dateCourte(document.creeLe, isPt)
  const chiffres = nom ? { valeur: nom } : { valeur: ABSENT, absent: true }
  if (!document || !ajoute) return { ...chiffres, legende: !nom && (isPt ? 'Não indicado' : 'Non indiqué') }
  const ajout = `${isPt ? 'contrato adicionado a' : 'contrat ajouté le'} ${ajoute}`
  const premiere = new Date(document.creeLe).getFullYear()
  const annees = Array.from({ length: Math.max(1, anneeDe(aujourdhui) - premiere + 1) }, (_, rang) => premiere + rang)
  return {
    ...chiffres, legende: ajout,
    graphique: {
      type: 'cases',
      elements: annees.map((annee) => ({ texte: String(annee).slice(2), couleur: 'y', bulle: bulle(String(annee), <b>{annee === premiere ? ajout : enPlace(isPt)}</b>) })),
    },
  }
}

const enPlace = (isPt: boolean): string => (isPt ? 'contrato na sua área' : 'contrat dans votre espace')

const MOIS_MONTRES = 6
/** Mois de paie, « AAAA-MM » ; sans mois enregistré, celui de l'ajout. */
const moisDe = ({ periode, creeLe }: DocumentSalarieEcran): string => (periode ?? creeLe).slice(0, 7)

function dernierBulletin(recus: readonly DocumentSalarieEcran[], aujourdhui: string, isPt: boolean): Chiffres {
  const bulletins = recus.filter(({ categorie }) => categorie === 'fiche_paie')
  const parMois = new Map(bulletins.map((bulletin) => [moisDe(bulletin), bulletin]))
  const ajout = ({ creeLe }: DocumentSalarieEcran) => `${isPt ? 'adicionado a' : 'ajouté le'} ${dateCourte(creeLe, isPt)}`
  const duJour = dateDeCle(aujourdhui)
  const mois = Array.from({ length: MOIS_MONTRES }, (_, rang) => new Date(duJour.getFullYear(), duJour.getMonth() + rang + 1 - MOIS_MONTRES, 1))
  const graphique: Chiffres['graphique'] = {
    type: 'cases',
    elements: mois.map((date) => {
      const bulletin = parMois.get(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
      return {
        texte: nomDuMois(date, isPt).slice(0, 1), couleur: bulletin && 'y',
        bulle: bulle(nomDuMois(date, isPt), bulletin ? <b>{ajout(bulletin)}</b> : aucunBulletin(isPt)),
      }
    }),
  }
  const dernier = parMois.get([...parMois.keys()].sort((a, b) => b.localeCompare(a))[0])
  if (!dernier) return { valeur: ABSENT, absent: true, legende: aucunBulletin(isPt), graphique }
  const date = dateDeCle(`${moisDe(dernier)}-01`)
  const nom = date.getFullYear() === duJour.getFullYear() ? nomDuMois(date, isPt) : moisEtAnnee(date, isPt)
  return { valeur: nom, legende: ajout(dernier), graphique }
}

const aucunBulletin = (isPt: boolean): string => (isPt ? 'sem recibo' : 'aucun bulletin')
