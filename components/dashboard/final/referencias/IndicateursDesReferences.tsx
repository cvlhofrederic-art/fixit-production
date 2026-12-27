'use client'

import { CalendarClock, Camera, Euro, Images } from 'lucide-react'
import type { ConditionsDuPro } from '@/hooks/dashboard/useConditionsIntervention'
import { formaterDelaiVisite, formaterPrixVisite, type ConditionsIntervention } from '@/lib/conditions-intervention'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, euros, INSECABLE, jourCourt, jourMois, jourMoisAnnee, joursEntre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import { debutDesTravaux, type LigneReference } from './lignes'

type Lignes = readonly LigneReference[]

interface IndicateursDesReferencesProps {
  lignes: Lignes
  conditions: Pick<ConditionsDuPro, 'pret' | 'enregistrees' | 'aujourdhui'>
}

/** Rangée d'indicateurs des références. L'écran vide n'en a pas. */
export default function IndicateursDesReferences({ lignes, conditions }: Readonly<IndicateursDesReferencesProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Images} libelle={isPt ? 'Projetos mostrados' : 'Projets présentés'} {...projets(lignes, isPt)} />
      <Indicateur icone={Euro} ton="ok" libelle={isPt ? 'Valor realizado' : 'Montant réalisé'} {...montantRealise(lignes, isPt)} />
      <Indicateur icone={Camera} ton="ok" libelle={isPt ? 'Fotografias reais' : 'Photos réelles'} {...photosReelles(lignes, isPt)} />
      <Indicateur icone={CalendarClock} ton="info" libelle={isPt ? 'Disponível a partir de' : 'Disponible dès le'} {...disponibilite(conditions, isPt)} />
    </RangeeIndicateurs>
  )
}

/** Au-delà, une part, une barre ou une pastille ne se distingue plus de sa voisine. */
const ELEMENTS_AU_PLUS = 24

function projets(lignes: Lignes, isPt: boolean): Chiffres {
  const categories = new Set(lignes.map(({ categorie }) => categorie)).size
  return {
    valeur: lignes.length, legende: `${isPt ? 'em' : 'dans'} ${compte(categories, isPt ? 'categoria' : 'catégorie', isPt ? 'categorias' : 'catégories', isPt)}`,
    graphique: { type: 'parts', elements: lignes.slice(0, ELEMENTS_AU_PLUS).map(({ titre, teinte }) => ({ valeur: 1, couleur: `${teinte}x`, bulle: <b>{titre}</b> })) },
  }
}

function montantRealise(lignes: Lignes, isPt: boolean): Chiffres {
  const chiffrees = lignes.map(({ titre, montant = 0 }) => ({ titre, montant })).filter(({ montant }) => montant > 0).sort((a, b) => b.montant - a.montant)
  if (chiffrees.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhum valor indicado' : 'aucun montant indiqué' }
  const total = chiffrees.reduce((somme, { montant }) => somme + montant, 0)
  const surCombien = compte(chiffrees.length, isPt ? 'projeto' : 'projet', isPt ? 'projetos' : 'projets', isPt)
  const montrees = chiffrees.slice(0, ELEMENTS_AU_PLUS)
  return {
    valeur: euros(total), legende: isPt ? `sem IVA, em ${surCombien}` : `HT, sur ${surCombien}`,
    graphique: { type: 'barres', valeurs: montrees.map(({ montant }) => montant), bulle: (i) => <><b>{montrees[i].titre}</b>{POINT}<span>{euros(montrees[i].montant)}</span></> },
  }
}

/** Une référence ne se crée pas sans sa photo : une seule sans adresse est une liste abîmée. */
function photosReelles(lignes: Lignes, isPt: boolean): Chiffres {
  const avecPhoto = lignes.filter(({ url }) => url).length
  const complet = avecPhoto === lignes.length
  const sansPhoto = compte(lignes.length - avecPhoto, isPt ? 'fotografia' : 'photo', isPt ? 'fotografias' : 'photos', isPt)
  const reste = isPt ? `${sansPhoto} em falta` : `${sansPhoto} à remplacer`
  return {
    ton: complet ? 'ok' : 'warn', valeur: avecPhoto, complement: <small className="kpi-de">{`/${lignes.length}`}</small>,
    legende: complet ? completEnMots(isPt) : reste,
    graphique: {
      type: 'pastilles',
      elements: lignes.slice(0, ELEMENTS_AU_PLUS).map(({ titre, url }) => ({ couleur: url ? 'g' : 'a', bulle: <><b>{titre}</b>{POINT}<span>{nomDeLaPhoto(!!url, isPt)}</span></> })),
    },
  }
}

const completEnMots = (isPt: boolean): string => (isPt ? 'portefólio completo' : 'portfolio complet')

function nomDeLaPhoto(presente: boolean, isPt: boolean): string {
  if (presente) return isPt ? 'fotografia' : 'photo'
  return isPt ? 'sem fotografia' : 'sans photo'
}

function disponibilite({ pret, enregistrees, aujourdhui }: IndicateursDesReferencesProps['conditions'], isPt: boolean): Chiffres {
  if (!pret) return indicateurAbsent('non lue', isPt)
  const debut = enregistrees ? debutDesTravaux(enregistrees, aujourdhui) : undefined
  const legende = enregistrees ? visiteEnBref(enregistrees, isPt) : undefined
  if (!debut) return { valeur: isPt ? 'Não indicado' : 'Non indiqué', absent: true, legende }
  if (debut === 'immédiat') return { valeur: isPt ? 'De imediato' : 'Dès maintenant', legende, graphique: joursAVenir(new Date(), isPt) }
  // À plus d'un an, le jour et le mois seuls tromperaient d'année.
  return { valeur: joursEntre(new Date(), debut) < 365 ? jourMois(debut) : jourMoisAnnee(debut), legende, graphique: joursAVenir(debut, isPt) }
}

/** « visite sous 48 h, gratuite » : ce que le pro a renseigné, et rien d'autre. */
function visiteEnBref({ delai_visite: delai, visite, visite_prix_ttc: prix }: ConditionsIntervention, isPt: boolean): string | undefined {
  const nom = isPt ? 'visita' : 'visite'
  const tarif = visite && (visite === 'gratuite' ? gratuite(isPt) : payante(prix, isPt))
  if (!delai) return tarif ? `${nom} ${tarif}` : undefined
  const sousDelai = `${nom} ${isPt ? 'em' : 'sous'} ${formaterDelaiVisite(delai, isPt ? 'pt' : 'fr')}`
  return tarif ? `${sousDelai}, ${tarif}` : sousDelai
}

const gratuite = (isPt: boolean): string => (isPt ? 'gratuita' : 'gratuite')
const payante = (prix: number | null, isPt: boolean): string => (isPt ? 'paga' : 'payante') + (prix === null ? '' : ` (${formaterPrixVisite(prix)})`)

const JOURS = 14

/** Les quatorze prochains jours ; celui du début des travaux est marqué de son initiale. */
function joursAVenir(debut: Date, isPt: boolean): NonNullable<Chiffres['graphique']> {
  const aujourdhui = new Date()
  const elements = Array.from({ length: JOURS }, (_, rang) => {
    const jour = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + rang)
    const nom = jourCourt(jour, isPt)
    const libre = joursEntre(jour, debut) === 0
    return {
      couleur: libre ? 'b' : undefined, texte: libre ? nom.slice(0, 1) : undefined,
      bulle: <>{`${nom}${INSECABLE}${jourMois(jour)}`}{libre && <>{POINT}<b>{isPt ? 'disponível' : 'disponible'}</b></>}</>,
    }
  })
  return { type: 'cases', elements }
}
