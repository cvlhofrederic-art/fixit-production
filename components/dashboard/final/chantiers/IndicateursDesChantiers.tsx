'use client'

import type { ReactNode } from 'react'
import { ClockAlert, Euro, Flag, Gauge, HardHat } from 'lucide-react'
import { cleDate } from '@/lib/agenda/dates'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { somme } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { nomNormalise, type CaParChantier } from '@/lib/rentabilite/ca-chantier'
import type { ContenuBulle } from '../commun/Bulle'
import { urgenceDe } from '../commun/Etiquettes'
import { ficheDuChantier, joursPerdusEnBref } from '../commun/ficheDuChantier'
import { ABSENT, euros, INSECABLE, jourCourt, jourMois, nombre, nomCourt, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { montantDe, type LigneChantier } from './lignes'

/** Jours montrés par « Fins sous 10 jours », aujourd'hui compris. */
const HORIZON = 10

interface IndicateursProps {
  chantiers: readonly LigneChantier[] | Manque
  facture: CaParChantier | Manque
  aujourdhui: Date
  /** Montre un chantier dans la liste. */
  voir: (id: string) => void
}

/** Les chantiers qui courent : combien, pour combien, où ils en sont et lesquels finissent bientôt. */
export default function IndicateursDesChantiers({ chantiers, facture, aujourdhui, voir }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const manque = estManque(chantiers) && indicateurAbsent(chantiers, isPt)
  const actifs = estManque(chantiers) ? [] : chantiers.filter(({ actif }) => actif).sort(parFin)
  const enCours = actifs.filter(({ statut }) => statut === 'En cours')
  const enAttente = actifs.filter(({ statut }) => statut === 'En attente')
  const parStatut = [...enCours, ...enAttente]
  const parMontant = [...enCours].sort((a, b) => montantDe(b) - montantDe(a))
  const enRetard = actifs.filter((chantier) => chantier.enRetard)
  const bientot = actifs.filter(({ fin, joursRestants }) => fin && joursRestants >= 0 && joursRestants < HORIZON)
  const jours = Array.from({ length: HORIZON }, (_, i) => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + i))
  const finissentLe = (jour: Date) => bientot.filter(({ fin }) => fin && cleDate(fin) === cleDate(jour))

  const fiches = (liste: readonly LigneChantier[]) => liste.map((chantier) => ficheDuChantier(chantier, { isPt, voir }))
  const contenu = (liste: readonly LigneChantier[], titre: string): ContenuBulle | undefined => (liste.length > 0 ? { fiches: fiches(liste), titre } : undefined)
  // Avant les jours, une case « ! » quand des chantiers sont en retard.
  const contenuDuJour = (rang: number) => {
    if (enRetard.length > 0 && rang === 0) return contenu(enRetard, isPt ? 'Em atraso' : 'En retard')
    const jour = jours[enRetard.length > 0 ? rang - 1 : rang]
    return contenu(finissentLe(jour), jourEnBref(jour, isPt))
  }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={HardHat} ton="y" libelle={libelleStatut('En cours', isPt)} fiches={fiches(parStatut)}
        contenuDe={(rang) => contenu(parStatut.slice(rang, rang + 1), nomDe(parStatut[rang]))}
        {...(manque || combien(parStatut, enCours.length, isPt))}
      />
      <Indicateur icone={Euro} ton="ok" libelle={isPt ? 'Valor em curso' : 'Montant en cours'} {...(manque || montant(parMontant, facture, isPt))} />
      <Indicateur icone={Gauge} ton="info" libelle={isPt ? 'Avanço médio' : 'Avancement moyen'} {...(manque || avancementMoyen(enCours, isPt))} />
      <Indicateur
        icone={enRetard.length > 0 ? ClockAlert : Flag} libelle={isPt ? 'Fins em 10 dias' : 'Fins sous 10 jours'}
        fiches={fiches([...enRetard, ...bientot])} contenuDe={contenuDuJour}
        {...(manque || finsProches(enRetard, bientot.length, jours.map((jour) => ({ jour, chantiers: finissentLe(jour) })), isPt))}
      />
    </RangeeIndicateurs>
  )
}

const parFin = (a: LigneChantier, b: LigneChantier): number => (a.fin?.getTime() ?? Infinity) - (b.fin?.getTime() ?? Infinity) || 0
/** « CH-001 » ; sur une liste sans numéros, le nom du chantier. */
const nomDe = ({ numero, titre }: LigneChantier): string => numero ?? nomCourt(titre)
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
/** « Lun 28/12 » */
const jourEnBref = (jour: Date, isPt: boolean): string => `${jourCourt(jour, isPt)}${INSECABLE}${jourMois(jour)}`

function couleurDe({ statut, enRetard, fin, joursRestants }: LigneChantier): string {
  if (statut === 'En attente') return 'n'
  if (enRetard) return 'r'
  return fin && urgenceDe(joursRestants, false) === 'soon' ? 'a' : 'y'
}

/** Où en est un chantier : « en attente », « 3 j ouvrés de retard », « fin le 01/02 ». */
function delaiEnBref(chantier: LigneChantier, isPt: boolean): string {
  if (chantier.statut === 'En attente') return isPt ? 'em espera' : 'en attente'
  if (chantier.enRetard) return `${joursPerdusEnBref(chantier, isPt)} ${isPt ? 'de atraso' : 'de retard'}`
  if (!chantier.fin) return isPt ? 'sem data de fim' : 'sans date de fin'
  return `${isPt ? 'fim a' : 'fin le'} ${jourMois(chantier.fin)}`
}

function combien(chantiers: readonly LigneChantier[], enCours: number, isPt: boolean): Chiffres {
  const enAttente = chantiers.length - enCours
  return {
    valeur: nombre(enCours), legende: `${enAttente} ${isPt ? 'em espera' : 'en attente'}`,
    graphique: {
      type: 'pastilles',
      elements: chantiers.map((chantier) => {
        const delai = delaiEnBref(chantier, isPt)
        return { couleur: couleurDe(chantier), bulle: bulle(nomDe(chantier), delai), ouvre: `${nomDe(chantier)} · ${delai}` }
      }),
    },
  }
}

/** Facturé sur les chantiers en cours ; « au moins » quand une facture ne dit pas auquel des chantiers de son client elle va. */
function dejaFacture(chantiers: readonly LigneChantier[], facture: CaParChantier, isPt: boolean): string {
  const total = euros(somme(chantiers.map(({ id }) => facture.parChantier.get(id) ?? 0)))
  const auMoins = chantiers.some(({ client }) => facture.clientsAmbigus.has(nomNormalise(client)))
  if (isPt) return auMoins ? `pelo menos ${total} faturados` : `${total} já faturados`
  return auMoins ? `au moins ${total} facturés` : `${total} déjà facturés`
}

function montant(chantiers: readonly LigneChantier[], facture: CaParChantier | Manque, isPt: boolean): Chiffres {
  const valeurs = chantiers.map(montantDe)
  return {
    valeur: euros(somme(valeurs)), legende: estManque(facture) ? undefined : dejaFacture(chantiers, facture, isPt),
    graphique: { type: 'barres', valeurs, bulle: (rang) => bulle(nomDe(chantiers[rang]), euros(valeurs[rang])) },
  }
}

function avancementMoyen(chantiers: readonly LigneChantier[], isPt: boolean): Chiffres {
  const connus = chantiers.flatMap(({ avancement }) => (avancement === null ? [] : [avancement]))
  if (connus.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhuma obra em curso' : 'aucun chantier en cours' }
  const moyenne = connus.reduce((total, avancement) => total + avancement, 0) / connus.length
  return {
    valeur: `${nombre(moyenne)}${INSECABLE}%`, legende: isPt ? 'obras em curso' : 'chantiers en cours',
    graphique: { type: 'graduations', pourcentage: moyenne, couleur: 'b', bulle: <><b>{pourcent(moyenne)}</b> {isPt ? 'em média' : 'en moyenne'}</> },
  }
}

interface FinsDuJour { jour: Date; chantiers: readonly LigneChantier[] }

function finsProches(enRetard: readonly LigneChantier[], proches: number, jours: readonly FinsDuJour[], isPt: boolean): Chiffres {
  const noms = (chantiers: readonly LigneChantier[]) => chantiers.map(nomDe).join(', ')
  const nomDuRetard = isPt ? 'Em atraso' : 'En retard'
  const retards = enRetard.length > 0
    ? [{ couleur: 'r', texte: '!', bulle: bulle(nomDuRetard, noms(enRetard)), ouvre: `${nomDuRetard} · ${noms(enRetard)}` }]
    : []
  const graphique: DonneesMiniGraphique = {
    type: 'cases',
    elements: [...retards, ...jours.map(({ jour, chantiers }) => {
      const nom = jourEnBref(jour, isPt)
      const texte = jourCourt(jour, isPt).charAt(0)
      if (chantiers.length === 0) return { texte, bulle: bulle(nom, isPt ? 'nada previsto' : 'rien de prévu') }
      return { texte, couleur: 'a', bulle: bulle(nom, noms(chantiers)), ouvre: `${nom} · ${noms(chantiers)}` }
    })],
  }
  if (enRetard.length > 0) return { ton: 'bad', valeur: nombre(proches), legende: `${enRetard.length} ${isPt ? 'em atraso' : 'en retard'}`, graphique }
  return { ton: proches > 0 ? 'warn' : 'ok', valeur: nombre(proches), legende: isPt ? 'nenhum atraso' : 'aucun retard', graphique }
}
