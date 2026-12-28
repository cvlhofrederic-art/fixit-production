'use client'

import { CalendarDays, CheckCheck, ClipboardList, MailWarning, Send } from 'lucide-react'
import { cleDate } from '@/lib/agenda/dates'
import { douzeDerniersMois } from '@/lib/btp/painel'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import { useLocale } from '@/lib/i18n/context'
import { BulleDuMois } from '../commun/BullesDesMois'
import { compte, compteInsecable, INSECABLE, jourCourt, jourMois, POINT, pourcent, rangDansLaSemaine } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import type { LigneRapport } from './lignes'

type Lignes = readonly LigneRapport[]

interface IndicateursDesRapportsProps {
  lignes: Lignes
  /** D'autres rapports peuvent exister, que le serveur n'a pas rendus : tout total serait faux. */
  partiels: boolean
}

/** Rangée d'indicateurs des rapports. Sans aucun rapport, c'est qu'ils n'ont pas pu être lus : l'écran vide n'en a pas. */
export default function IndicateursDesRapports({ lignes, partiels }: Readonly<IndicateursDesRapportsProps>) {
  const isPt = useLocale() === 'pt'
  const aujourdhui = new Date()
  const manque = lignes.length === 0 ? 'non lue' : 'incomplète'
  const chiffres = (calculer: (lignes: Lignes, isPt: boolean, aujourdhui: Date) => Chiffres): Chiffres =>
    (partiels ? indicateurAbsent(manque, isPt) : calculer(lignes, isPt, aujourdhui))
  const envoi = chiffres(aEnvoyer)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={ClipboardList} libelle={isPt ? 'Total de relatórios' : 'Rapports'} {...chiffres(total)} />
      <Indicateur icone={Send} ton="ok" libelle={isPt ? 'Enviados ao cliente' : 'Envoyés au client'} {...chiffres(envoyes)} />
      <Indicateur icone={envoi.ton === 'ok' ? CheckCheck : MailWarning} libelle={isPt ? 'Por enviar' : 'À envoyer'} {...envoi} />
      <Indicateur icone={CalendarDays} ton="info" libelle={isPt ? 'Esta semana' : 'Cette semaine'} {...chiffres(cetteSemaine)} />
    </RangeeIndicateurs>
  )
}

/** Le graphique part du premier mois qui a un rapport, et montre au moins ces derniers mois. */
const MOIS_AU_MOINS = 4

function total(lignes: Lignes, isPt: boolean, aujourdhui: Date): Chiffres {
  const annee = douzeDerniersMois(aujourdhui)
  const parMois = annee.map((premier) => lignes.filter(({ jour }) => jour?.startsWith(cleDate(premier).slice(0, 7))).length)
  const depuis = Math.min(annee.length - MOIS_AU_MOINS, Math.max(0, parMois.findIndex(Boolean)))
  const [mois, valeurs] = [annee.slice(depuis), parMois.slice(depuis)]
  return {
    valeur: lignes.length,
    legende: compte(lignes.filter(({ termine }) => termine).length, isPt ? 'concluído' : 'terminé', isPt ? 'concluídos' : 'terminés', isPt),
    graphique: { type: 'barres', valeurs, enCours: valeurs.length - 1, bulle: (i) => <BulleDuMois mois={mois[i]} valeur={`${valeurs[i]}`} /> },
  }
}

function envoyes(lignes: Lignes, isPt: boolean): Chiffres {
  const nombre = lignes.filter(({ envoye }) => envoye).length
  const part = (nombre / lignes.length) * 100
  return {
    valeur: nombre, complement: <small className="kpi-de">{`/${lignes.length}`}</small>, legende: `${pourcent(part)} ${isPt ? 'do total' : 'du total'}`,
    graphique: { type: 'graduations', pourcentage: part, couleur: 'g', bulle: <><b>{nombre}</b> {isPt ? 'de' : 'sur'} <b>{lignes.length}</b></> },
  }
}

const DERNIERS = 10

/** Une pastille par rapport à envoyer, le plus ancien d'abord ; quand tout est parti, les derniers envoyés. */
function aEnvoyer(lignes: Lignes, isPt: boolean): Chiffres {
  const restants = lignes.filter(({ envoye }) => !envoye).reverse()
  const [premier] = restants
  const montres = premier ? restants : lignes.slice(0, DERNIERS).reverse()
  const toutEstParti = isPt ? 'tudo enviado' : 'tout est envoyé'
  return {
    ton: premier ? 'warn' : 'ok', valeur: restants.length, legende: premier ? <span>{premier.client || premier.nom}</span> : toutEstParti,
    graphique: {
      type: 'pastilles',
      elements: montres.map(({ reference, client, nom }) => ({ couleur: premier ? 'a' : 'g', bulle: <><b>{nom}</b>{reference && client && <>{POINT}<span>{client}</span></>}</> })),
    },
  }
}

/** Interventions du lundi au dimanche de la semaine en cours, et chez combien de clients. */
function cetteSemaine(lignes: Lignes, isPt: boolean, aujourdhui: Date): Chiffres {
  const jours = Array.from({ length: 7 }, (_, rang) => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() - rangDansLaSemaine(aujourdhui) + rang))
  const parJour = jours.map((date) => lignes.filter(({ jour }) => jour === cleDate(date)))
  const clients = new Set(parJour.flat().map(({ client }) => normalizeForSearch(client)).filter(Boolean)).size
  return {
    valeur: parJour.flat().length, legende: compte(clients, isPt ? 'cliente' : 'client', isPt ? 'clientes' : 'clients', isPt),
    graphique: {
      type: 'cases',
      elements: jours.map((date, rang) => {
        const nombre = parJour[rang].length
        const nom = jourCourt(date, isPt)
        const aucun = isPt ? 'nenhum' : 'aucun'
        const rapports = compteInsecable(nombre, isPt ? 'relatório' : 'rapport', isPt ? 'relatórios' : 'rapports', isPt)
        return { texte: nom[0], couleur: nombre > 0 ? 'b' : undefined, bulle: <>{`${nom}${INSECABLE}${jourMois(date)}${POINT}`}{nombre > 0 ? <b>{rapports}</b> : aucun}</> }
      }),
    },
  }
}
