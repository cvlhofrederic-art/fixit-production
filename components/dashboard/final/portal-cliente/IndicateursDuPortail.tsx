import type { ReactNode } from 'react'
import { Clock, FolderOpen, HardHat, MonitorSmartphone } from 'lucide-react'
import { ABSENT, compte, INSECABLE, jourCourt, jourMois, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import type { LigneClient } from './lignes'

interface IndicateursDuPortailProps {
  /** Les clients des chantiers, ou pourquoi on ne peut pas les compter. */
  clients: readonly LigneClient[] | Manque
  /** Chantiers en cours de la société, le même nombre que sur les autres écrans : l'un d'eux peut n'avoir aucun client. */
  chantiersEnCours: number
  aujourdhui: Date
  isPt: boolean
}

/**
 * Le portail n'est pas ouvert : aucun client n'a d'accès, aucun document ne se voit, aucune visite n'est notée. Ces trois
 * indicateurs disent cette vérité-là ; le deuxième vient des chantiers.
 */
export default function IndicateursDuPortail({ clients, chantiersEnCours, aujourdhui, isPt }: Readonly<IndicateursDuPortailProps>) {
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores do portal do cliente' : 'Indicateurs du portail du client'}>
      <Indicateur icone={MonitorSmartphone} ton="ok" libelle={isPt ? 'Portais ativos' : 'Portails actifs'} {...portailsActifs(clients, isPt)} />
      <Indicateur icone={HardHat} libelle={isPt ? 'Com obra em curso' : 'Avec un chantier en cours'} {...avecUnChantierEnCours(clients, chantiersEnCours, isPt)} />
      <Indicateur
        icone={FolderOpen} ton="info" libelle={isPt ? 'Documentos visíveis' : 'Documents visibles'}
        valeur={nombre(0)} legende={isPt ? 'nos portais ativos' : 'dans les portails actifs'}
      />
      <Indicateur icone={Clock} ton="n" libelle={isPt ? 'Última consulta' : 'Dernière consultation'} {...derniereConsultation(aujourdhui, isPt)} />
    </RangeeIndicateurs>
  )
}

const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
const numeros = ({ enCours }: LigneClient): string => enCours.map(({ numero, titre }) => numero ?? titre).join(', ')

function portailsActifs(clients: IndicateursDuPortailProps['clients'], isPt: boolean): Chiffres {
  if (estManque(clients)) return indicateurAbsent(clients, isPt)
  const parChantiers = [...clients].sort((a, b) => b.enCours.length - a.enCours.length)
  return {
    valeur: nombre(0), complement: clients.length > 0 && <small className="kpi-de">{`/${nombre(clients.length)}`}</small>,
    legende: isPt ? 'clientes com acesso' : 'clients avec un accès',
    graphique: { type: 'pastilles', elements: parChantiers.map(({ nom }) => ({ couleur: 'n', bulle: bulle(nom, isPt ? 'sem acesso' : 'sans accès') })) },
  }
}

function avecUnChantierEnCours(clients: IndicateursDuPortailProps['clients'], chantiersEnCours: number, isPt: boolean): Chiffres {
  if (estManque(clients)) return indicateurAbsent(clients, isPt)
  const servis = clients.filter(({ enCours }) => enCours.length > 0)
  return {
    valeur: nombre(servis.length),
    legende: compte(chantiersEnCours, isPt ? 'obra em curso' : 'chantier en cours', isPt ? 'obras em curso' : 'chantiers en cours', isPt),
    graphique: { type: 'pastilles', elements: servis.map((client) => ({ couleur: 'y', bulle: bulle(client.nom, numeros(client)) })) },
  }
}

function derniereConsultation(aujourdhui: Date, isPt: boolean): Chiffres {
  const aucune = isPt ? 'nenhuma' : 'aucune'
  const jours = Array.from({ length: 7 }, (_, rang) => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() - 6 + rang))
  return {
    valeur: ABSENT, legende: isPt ? 'nenhuma consulta' : 'aucune consultation',
    graphique: {
      type: 'cases',
      elements: jours.map((jour) => ({
        texte: jourCourt(jour, isPt).charAt(0), bulle: `${jourCourt(jour, isPt)}${INSECABLE}${jourMois(jour)}${POINT}${aucune}`,
      })),
    },
  }
}
