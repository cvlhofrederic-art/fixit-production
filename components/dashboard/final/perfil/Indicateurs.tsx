'use client'

import { Banknote, CalendarClock, MapPin, UserCheck } from 'lucide-react'
import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import type { PaiementDuPro } from '@/hooks/dashboard/useModesDePaiement'
import type { ZonesDuPro } from '@/hooks/dashboard/useZonesIntervention'
import { rubriquesManquantes, type RubriqueDuProfil } from '@/lib/btp/profil-societe'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { disponibilite } from '../commun/conditions'
import { INSECABLE, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import { motsDesZones, nomDeLaZone, toutesLesZones } from './lieux'
import { modeDecrit } from './modes'

interface IndicateursProps {
  artisan: Artisan
  pays: Country
  paiement: PaiementDuPro
  zones: ZonesDuPro
  conditions: ConditionsDuPro
  /** Un compte en lecture seule ne reçoit pas toute la fiche : ce qui manque ne se compte pas. */
  ficheEntiere: boolean
}

/** Ce que la fiche porte aujourd'hui : les valeurs enregistrées, jamais celles que l'on est en train de taper. */
export default function Indicateurs({ artisan, pays, paiement, zones, conditions, ficheEntiere }: Readonly<IndicateursProps>) {
  const isPt = useLocale() === 'pt'
  const lus = ficheEntiere && paiement.enregistres && zones.enregistrees && conditions.pret
    && { paiement: paiement.enregistres, zones: zones.enregistrees, conditions: conditions.enregistrees }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores do perfil' : 'Indicateurs du profil'}>
      <Indicateur icone={UserCheck} libelle={isPt ? 'Perfil preenchido' : 'Profil complété'} {...(lus ? remplissage(rubriquesManquantes(artisan, lus), isPt) : indicateurAbsent('non lue', isPt))} />
      <Indicateur icone={MapPin} libelle={isPt ? 'Zonas de intervenção' : "Zones d'intervention"} {...zonesEnBref(zones, pays, isPt)} />
      <Indicateur icone={Banknote} ton="ok" libelle={isPt ? 'Meios de pagamento' : 'Moyens de paiement'} {...moyensActifs(paiement, isPt)} />
      <Indicateur icone={CalendarClock} ton="info" libelle={isPt ? 'Disponível a partir de' : 'Disponible dès le'} {...disponibilite(conditions, isPt)} />
    </RangeeIndicateurs>
  )
}

const NOMBRE_DE_RUBRIQUES = 12
/** À partir de là, il ne manque presque rien. */
const PRESQUE_COMPLET = 90

const RUBRIQUES: Readonly<Record<RubriqueDuProfil, { fr: string; pt: string }>> = {
  email: { fr: 'E-mail', pt: 'Email' }, telephone: { fr: 'Téléphone', pt: 'Telefone' }, presentation: { fr: 'Description', pt: 'Descrição' },
  registre: { fr: 'Registre du commerce', pt: 'Registo comercial' }, activite: { fr: "Code d'activité", pt: 'CAE' }, capital: { fr: 'Capital social', pt: 'Capital social' },
  taxe: { fr: 'TVA intracommunautaire', pt: 'IVA intracomunitário' }, police: { fr: 'Assurance', pt: 'Seguro' }, mediateur: { fr: 'Médiateur', pt: 'Resolução de litígios' },
  iban: { fr: 'IBAN', pt: 'IBAN' }, zones: { fr: "Zones d'intervention", pt: 'Zonas' }, conditions: { fr: "Conditions d'intervention", pt: 'Condições' },
}

function remplissage(manquantes: readonly RubriqueDuProfil[], isPt: boolean): Chiffres {
  const remplies = NOMBRE_DE_RUBRIQUES - manquantes.length
  const part = Math.round((remplies / NOMBRE_DE_RUBRIQUES) * 100)
  const complet = part >= PRESQUE_COMPLET
  const premieres = manquantes.slice(0, 2).map((rubrique) => RUBRIQUES[rubrique][isPt ? 'pt' : 'fr']).join(', ')
  const reste = isPt ? `falta: ${premieres}` : `manque : ${premieres}`
  const toutRempli = isPt ? 'tudo preenchido' : 'tout est rempli'
  return {
    ton: complet ? 'ok' : 'warn', valeur: pourcent(part, INSECABLE), legende: premieres ? reste : toutRempli,
    graphique: {
      type: 'graduations', pourcentage: part, couleur: complet ? 'g' : 'a',
      bulle: <><b>{remplies}</b> {isPt ? `de ${NOMBRE_DE_RUBRIQUES} campos` : `sur ${NOMBRE_DE_RUBRIQUES} rubriques`}</>,
    },
  }
}

const bulle = (nom: string, valeur: string) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

/** Au-delà, les pastilles ne tiendraient pas dans la carte. */
const PASTILLES = 24

function zonesEnBref({ enregistrees }: ZonesDuPro, pays: Country, isPt: boolean): Chiffres {
  if (!enregistrees) return indicateurAbsent('non lue', isPt)
  const { noms } = motsDesZones(pays, isPt)
  const toutes = toutesLesZones(enregistrees).map(({ genre, zone }) => ({ genre, nom: nomDeLaZone(genre, zone) }))
  return {
    valeur: nombre(toutes.length), legende: toutes.slice(0, 3).map(({ nom }) => nom).join(', ') || (isPt ? 'nenhuma zona escolhida' : 'aucune zone choisie'),
    graphique: { type: 'pastilles', elements: toutes.slice(0, PASTILLES).map(({ genre, nom }) => ({ couleur: 'y', bulle: bulle(nom, noms[genre]) })) },
  }
}

function moyensActifs({ enregistres }: PaiementDuPro, isPt: boolean): Chiffres {
  if (!enregistres) return indicateurAbsent('non lue', isPt)
  const moyens = enregistres.paiement_modes.flatMap(({ type, actif }) => {
    const decrit = modeDecrit(type)
    return decrit ? [{ nom: decrit.court[isPt ? 'pt' : 'fr'], actif: Boolean(actif) }] : []
  })
  const actifs = moyens.filter(({ actif }) => actif)
  const eteint = isPt ? 'não ativo' : 'non actif'
  const allume = isPt ? 'ativo' : 'actif'
  return {
    ton: actifs.length > 0 ? 'ok' : 'warn', valeur: nombre(actifs.length), complement: <small className="kpi-de">{`/${moyens.length}`}</small>,
    legende: actifs.map(({ nom }) => nom).join(', ') || (isPt ? 'nenhum meio ativo' : 'aucun moyen actif'),
    graphique: { type: 'pastilles', elements: moyens.map(({ nom, actif }) => ({ couleur: actif ? 'g' : 'n', bulle: bulle(nom, actif ? allume : eteint) })) },
  }
}
