'use client'

import { CalendarClock, CircleCheck, Eye, Inbox, Store } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { demandesEnAttente, type AnnonceLue, type BilanDesAnnonces, type DemandeLue } from '@/lib/marketplace/annonces'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { nomDeLaCategorie, nomDeLaReponse, nomDuStatut, reperesDe, REPONSES } from './textes'

/** Le nom du demandeur, ou ce qu'il demande si sa fiche ne se lit pas. */
export type NommerLaDemande = (demande: DemandeLue) => string

interface IndicateursProps {
  bilan: BilanDesAnnonces | Manque
  demandes: readonly DemandeLue[] | Manque
  nommer: NommerLaDemande
}

const bulle = (titre: string, valeur: ReactNode) => <><b>{titre || ABSENT}</b>{POINT}<span>{valeur}</span></>
const ouAbsent = <T,>(donnee: T | Manque, chiffres: (donnee: T) => Chiffres, isPt: boolean): Chiffres => (estManque(donnee) ? indicateurAbsent(donnee, isPt) : chiffres(donnee))
/** Le total et sa part : « 7/10 », le second en petit. */
const surTotal = (total: number) => <small className="kpi-de">{`/${total}`}</small>

/** Ce que le Marketplace propose aujourd'hui, et ce que la société a reçu. */
export function IndicateursMarketplace({ bilan, demandes, nommer }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const aTraiter = estManque(demandes) ? 0 : demandesEnAttente(demandes)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Store} libelle={isPt ? 'Anúncios ativos' : 'Annonces en ligne'} {...ouAbsent(bilan, (b) => enLigne(b, isPt), isPt)} />
      <Indicateur icone={CalendarClock} ton="info" libelle={isPt ? 'Para alugar' : 'À louer'} {...ouAbsent(bilan, (b) => aLouer(b, isPt), isPt)} />
      <Indicateur icone={Inbox} ton={aTraiter > 0 ? 'warn' : 'ok'} libelle={isPt ? 'Pedidos recebidos' : 'Demandes reçues'} {...ouAbsent(demandes, (d) => recues(d, nommer, isPt), isPt)} />
      <Indicateur icone={Eye} ton="ok" libelle={isPt ? 'Visualizações' : 'Vues'} {...ouAbsent(bilan, (b) => vues(b, isPt), isPt)} />
    </RangeeIndicateurs>
  )
}

function enLigne({ total, miennes, parCategorie }: BilanDesAnnonces, isPt: boolean): Chiffres {
  return {
    valeur: nombre(total), legende: isPt ? `${miennes} da sua conta` : `dont ${miennes} de votre compte`,
    graphique: {
      type: 'parts',
      elements: parCategorie.map(({ categorie, nombre: n }) => ({ valeur: n, couleur: `${reperesDe(categorie).teinte}x`, bulle: bulle(nomDeLaCategorie(categorie, isPt), n) })),
    },
  }
}

function aLouer({ aLouer: louables, total }: BilanDesAnnonces, isPt: boolean): Chiffres {
  return {
    valeur: nombre(louables), complement: surTotal(total), legende: `${total - louables} ${isPt ? 'só para venda' : 'en vente seule'}`,
    graphique: { type: 'graduations', pourcentage: total > 0 ? (louables / total) * 100 : 0, couleur: 'b', bulle: <><b>{louables}</b> {isPt ? 'de' : 'sur'} <b>{total}</b></> },
  }
}

const pastillesDes = (demandes: readonly DemandeLue[], nommer: NommerLaDemande, isPt: boolean, enAttenteSeule = false): Chiffres['graphique'] => ({
  type: 'pastilles',
  elements: demandes.map((demande) => {
    const { statut } = demande
    const montree = statut && (!enAttenteSeule || statut === 'attente')
    return { couleur: montree ? REPONSES[statut].couleur : 'n', bulle: bulle(nommer(demande), nomDeLaReponse(statut, isPt)) }
  }),
})

const recues = (demandes: readonly DemandeLue[], nommer: NommerLaDemande, isPt: boolean): Chiffres => ({
  valeur: nombre(demandes.length), legende: `${demandesEnAttente(demandes)} ${isPt ? 'por responder' : 'à traiter'}`,
  graphique: pastillesDes(demandes, nommer, isPt),
})

const barresDesVues = (parVues: readonly AnnonceLue[]): Chiffres['graphique'] => ({
  type: 'barres', valeurs: parVues.map((annonce) => annonce.vues), bulle: (i) => bulle(parVues[i].titre, nombre(parVues[i].vues)),
})
export const aucuneVue = (isPt: boolean): string => (isPt ? 'Ainda sem visualizações contadas' : "Aucune vue comptée pour l'instant")

function vues({ vues: total, parVues }: BilanDesAnnonces, isPt: boolean): Chiffres {
  const [premiere] = parVues
  if (total === 0) return { valeur: nombre(0), legende: aucuneVue(isPt) }
  return { valeur: nombre(total), legende: <span style={couperUnMotLong(premiere.titre)}>{premiere.titre || ABSENT}</span>, graphique: barresDesVues(parVues) }
}

/** Indicateurs de l'onglet Statistiques : seulement les annonces de ce compte. */
export function IndicateursDuCompte({ bilan, demandes, nommer }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const annonces = (chiffres: (b: BilanDesAnnonces) => Chiffres) => ouAbsent(bilan, chiffres, isPt)
  const pastilles = (parVues: readonly AnnonceLue[], couleur: (annonce: AnnonceLue) => string): Chiffres['graphique'] => ({
    type: 'pastilles', elements: parVues.map((annonce) => ({ couleur: couleur(annonce), bulle: bulle(annonce.titre, nomDuStatut(annonce.statut, isPt)) })),
  })
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Store} libelle={isPt ? 'Total de anúncios' : 'Total des annonces'}
        {...annonces(({ total, parVues }) => ({ valeur: nombre(total), legende: isPt ? 'publicados por esta conta' : 'publiées depuis ce compte', graphique: pastilles(parVues, () => 'y') }))}
      />
      <Indicateur
        icone={CircleCheck} ton="ok" libelle={isPt ? 'Anúncios ativos' : 'Annonces actives'}
        {...annonces(({ actives, parVues }) => ({
          valeur: nombre(actives), legende: isPt ? 'visíveis no Explorar' : 'visibles dans Explorer', graphique: pastilles(parVues, ({ statut }) => (statut === 'active' ? 'g' : 'n')),
        }))}
      />
      <Indicateur
        icone={Eye} libelle={isPt ? 'Total de visualizações' : 'Total des vues'}
        {...annonces(({ vues: total, parVues }) => ({ valeur: nombre(total), legende: isPt ? 'em todos os anúncios' : 'sur toutes les annonces', graphique: total > 0 ? barresDesVues(parVues) : undefined }))}
      />
      <Indicateur
        icone={Inbox} ton="warn" libelle={isPt ? 'Pedidos pendentes' : 'Demandes en attente'}
        {...ouAbsent(demandes, (d) => ({ valeur: nombre(demandesEnAttente(d)), legende: isPt ? 'a responder' : 'à traiter', graphique: pastillesDes(d, nommer, isPt, true) }), isPt)}
      />
    </RangeeIndicateurs>
  )
}
