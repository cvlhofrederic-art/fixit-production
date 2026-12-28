'use client'

import { BadgeCheck, Gift, Hourglass, Users } from 'lucide-react'
import type { ReferralStats } from '@/hooks/dashboard/useParrainage'
import { useLocale } from '@/lib/i18n/context'
import { accorder, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import type { DonneesMiniGraphique } from '../commun/MiniGraphique'
import { ETATS, joursQuiManquent, moisGagnes, nombreRecu, type Etat, type Invitee } from './lignes'

/** Jours de vérification d'un abonnement avant que le mois soit gagné (lib/referral). */
const JOURS_DE_VERIFICATION = 7

interface IndicateursParrainageProps {
  /** Rien si les chiffres du serveur n'ont pas été lus. */
  chiffres: ReferralStats | null
  invitees: readonly Invitee[] | Manque
}

/** Compteurs du serveur ; les pastilles sont les entreprises de la liste, de la plus ancienne à la plus récente. */
export default function IndicateursParrainage({ chiffres, invitees }: Readonly<IndicateursParrainageProps>) {
  const isPt = useLocale() === 'pt'
  const connues = estManque(invitees) ? [] : invitees.toReversed()
  const compteur = (recu: unknown, decrire: (valeur: number, connues: readonly Invitee[], isPt: boolean) => Chiffres): Chiffres => {
    const valeur = nombreRecu(recu)
    return valeur === undefined ? indicateurAbsent('non lue', isPt) : decrire(valeur, connues, isPt)
  }
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={Users} libelle={isPt ? 'Empresas referenciadas' : 'Entreprises parrainées'}
        {...(estManque(invitees) ? indicateurAbsent(invitees, isPt) : parrainees(connues, isPt))}
      />
      <Indicateur icone={Gift} ton="ok" libelle={isPt ? 'Bónus acumulado' : 'Bonus cumulé'} {...compteur(chiffres?.credit_mois_gratuits, bonus)} />
      <Indicateur icone={BadgeCheck} ton="ok" libelle={isPt ? 'Validados' : 'Validés'} {...compteur(chiffres?.stats?.valides, valides)} />
      <Indicateur icone={Hourglass} ton="info" libelle={isPt ? 'Em verificação' : 'En vérification'} {...compteur(chiffres?.stats?.enVerification, enVerification)} />
    </RangeeIndicateurs>
  )
}

const bulle = (nom: string, precision: string) => <><b>{nom}</b>{POINT}<span>{precision}</span></>
const etatEnMots = (etat: Etat, isPt: boolean): string => ETATS[etat][isPt ? 'pt' : 'fr']

function parrainees(connues: readonly Invitee[], isPt: boolean): Chiffres {
  const n = connues.length
  return {
    valeur: n,
    legende: isPt ? `${accorder(n, 'inscrita', 'inscritas', true)} com o seu link` : `${accorder(n, 'inscrite', 'inscrites', false)} avec votre lien`,
    graphique: { type: 'pastilles', elements: connues.map(({ nom, etat }) => ({ couleur: ETATS[etat].pastille, bulle: bulle(nom, etatEnMots(etat, isPt)) })) },
  }
}

/** Les pastilles d'un compteur du serveur ne se montrent que si la liste dit le même nombre que lui. */
const siDAccord = (valeur: number, dansLaListe: number, graphique: DonneesMiniGraphique): DonneesMiniGraphique | null => (
  valeur > 0 && valeur === dansLaListe ? graphique : null)

function bonus(mois: number, connues: readonly Invitee[], isPt: boolean): Chiffres {
  const gagnants = connues.filter((invitee) => invitee.mois > 0)
  return {
    valeur: mois, legende: isPt ? `${accorder(mois, 'mês', 'meses', true)} em créditos` : 'mois en crédits',
    graphique: siDAccord(mois, gagnants.reduce((somme, invitee) => somme + invitee.mois, 0), {
      type: 'pastilles', elements: gagnants.map(({ nom, mois: gagnes }) => ({ couleur: 'g', bulle: bulle(nom, moisGagnes(gagnes, isPt)) })),
    }),
  }
}

function valides(n: number, connues: readonly Invitee[], isPt: boolean): Chiffres {
  return {
    valeur: n, legende: isPt ? accorder(n, 'subscritor confirmado', 'subscritores confirmados', true) : accorder(n, 'abonné confirmé', 'abonnés confirmés', false),
    graphique: siDAccord(n, connues.filter(({ etat }) => etat === 'validee').length, {
      type: 'pastilles', elements: connues.map(({ nom, etat }) => ({ couleur: etat === 'validee' ? 'g' : 'n', bulle: bulle(nom, etatEnMots(etat, isPt)) })),
    }),
  }
}

/** Les sept jours de vérification de l'entreprise la plus près de la fin : ils partent du paiement, pas de l'inscription. */
function enVerification(n: number, connues: readonly Invitee[], isPt: boolean): Chiffres {
  const enAttente = connues.filter(({ etat }) => etat === 'verification')
  const reste = Math.min(...enAttente.map(({ joursRestants }) => joursRestants ?? Infinity))
  const premiere = enAttente.find(({ joursRestants }) => joursRestants === reste)
  return {
    valeur: n, legende: isPt ? accorder(n, 'pendente', 'pendentes', true) : 'en attente',
    graphique: premiere ? siDAccord(n, enAttente.length, {
      type: 'cases', elements: Array.from({ length: JOURS_DE_VERIFICATION }, (_, jour) => ({
        texte: `${jour + 1}`, couleur: jour < JOURS_DE_VERIFICATION - reste ? 'b' : undefined,
        bulle: bulle(premiere.nom, joursQuiManquent(reste, isPt)),
      })),
    }) : null,
  }
}
