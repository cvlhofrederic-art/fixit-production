'use client'

import { CalendarClock, Megaphone, Star, Users } from 'lucide-react'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import type { BilanCandidats, BilanOffres, OffreLue } from '@/lib/marches/offres-publiees'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { ABSENT, compteInsecable, INSECABLE, jourCourt, jourMois, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, phraseDuManque, type Manque } from '../commun/manque'
import { dire, STATUTS } from './textes'

interface IndicateursRecrutementProps {
  bilan: BilanOffres
  candidats: BilanCandidats | Manque
}

const bulle = (titre: string, valeur: string | number) => <><b>{titre || ABSENT}</b>{POINT}<span>{valeur}</span></>
const nomDuStatut = ({ statut }: OffreLue, isPt: boolean): string => (statut ? dire(STATUTS[statut].nom, isPt) : ABSENT)

/** Ce qui est ouvert, ce qu'il reste à étudier, la note des candidats et la prochaine date limite. */
export function IndicateursRecrutement({ bilan, candidats }: Readonly<IndicateursRecrutementProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Megaphone} ton="ok" libelle={isPt ? 'Anúncios abertos' : 'Annonces ouvertes'} {...ouvertes(bilan, isPt)} />
      <Indicateur icone={Users} ton="info" libelle={isPt ? 'Candidaturas' : 'Candidatures'} {...recues(bilan, candidats, isPt)} />
      <Indicateur icone={Star} libelle={isPt ? 'Nota dos candidatos' : 'Note des candidats'} {...(estManque(candidats) ? indicateurAbsent(candidats, isPt) : notes(candidats, isPt))} />
      <Indicateur icone={CalendarClock} ton="warn" libelle={isPt ? 'Próximo fecho' : 'Prochaine clôture'} {...cloture(bilan, isPt)} />
    </RangeeIndicateurs>
  )
}

function ouvertes({ parStatut, enCours, visibles }: BilanOffres, isPt: boolean): Chiffres {
  const enBourse = isPt ? `${compteInsecable(visibles, 'visível', 'visíveis', true)} na Bolsa` : `${compteInsecable(visibles, 'visible', 'visibles', false)} dans la Bourse`
  return {
    valeur: enCours, complement: <small className="kpi-de">{`/${parStatut.length}`}</small>, legende: enBourse,
    graphique: { type: 'pastilles', elements: parStatut.map((offre) => ({ couleur: offre.statut ? STATUTS[offre.statut].couleur : 'n', bulle: bulle(offre.titre, nomDuStatut(offre, isPt)) })) },
  }
}

function recues({ recues: total, avecCandidatures }: BilanOffres, candidats: BilanCandidats | Manque, isPt: boolean): Chiffres {
  const aEtudier = isPt ? 'por analisar' : 'à étudier'
  return {
    valeur: nombre(total), legende: estManque(candidats) ? phraseDuManque(candidats, isPt) : `${candidats.aEtudier} ${aEtudier}`,
    graphique: { type: 'barres', valeurs: avecCandidatures.map((offre) => offre.recues), bulle: (i) => bulle(avecCandidatures[i].titre, avecCandidatures[i].recues) },
  }
}

function notes({ note, meilleur }: BilanCandidats, isPt: boolean): Chiffres {
  if (note === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhuma avaliação' : 'aucun avis' }
  return {
    valeur: nombre(note, 1), complement: <small className="kpi-de">/5</small>,
    legende: <><span>{isPt ? 'melhor:' : `meilleur${INSECABLE}:`}</span> <span style={couperUnMotLong(meilleur)}>{meilleur || ABSENT}</span></>,
    graphique: { type: 'graduations', pourcentage: note, maximum: 5, couleur: 'y', bulle: <><b>{nombre(note, 1)}</b> {isPt ? 'em 5' : 'sur 5'}</> },
  }
}

const JOURS_MONTRES = 10

function cloture({ prochaines }: BilanOffres, isPt: boolean): Chiffres {
  const [prochaine] = prochaines
  const aucune = isPt ? 'nenhum prazo a decorrer' : 'aucun délai en cours'
  const jours = Array.from({ length: JOURS_MONTRES }, (_, i) => {
    const jour = new Date()
    jour.setDate(jour.getDate() + i)
    return jour
  })
  return {
    valeur: prochaine ? jourMois(dateDeCle(prochaine.limite)) : ABSENT, absent: !prochaine,
    legende: prochaine ? dansCombien(prochaine.jours ?? 0, isPt) : aucune,
    graphique: {
      type: 'cases',
      elements: jours.map((jour) => {
        const offre = prochaines.find(({ limite }) => limite === cleDate(jour))
        const nom = jourCourt(jour, isPt)
        const date = `${nom}${INSECABLE}${jourMois(jour)}`
        const rien = isPt ? 'nada previsto' : 'rien de prévu'
        return { texte: nom[0], couleur: offre ? 'a' : '', bulle: <>{date}{POINT}{offre ? <b>{offre.titre || ABSENT}</b> : rien}</> }
      }),
    },
  }
}

function dansCombien(jours: number, isPt: boolean): string {
  if (jours === 0) return isPt ? 'hoje' : "aujourd'hui"
  return isPt ? `daqui a ${compteInsecable(jours, 'dia', 'dias', true)}` : `dans ${compteInsecable(jours, 'jour', 'jours', false)}`
}
