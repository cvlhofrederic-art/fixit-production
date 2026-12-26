'use client'

import { Calendar, CalendarClock, CalendarDays, ClockAlert, Flag, HardHat, MapPin, Phone, Users, type LucideIcon } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { ajouterJours, type ElementAgenda } from '@/lib/btp/agenda-regles'
import { libelleJoursTravail } from '@/lib/btp/calendrier-obra'
import { useBulle, type ContenuBulle, type FicheBulle } from '../commun/Bulle'
import type { Chantier } from '../commun/chantier'
import { ficheDuChantier, joursPerdusEnBref } from '../commun/ficheDuChantier'
import { accorder, INSECABLE, jourCourt, jourMois, joursEntre, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { ficheDuRendezVous, type GestesDesBulles } from './bulles'
import { decrireRendezVous, estUnRendezVous, heureEnMots, jourEnBref, minutesDe, type RendezVous } from './lignes'
import { BoutonABulle } from './Ouvrable'
import type { DonneesAgenda } from './useDonneesAgenda'

/** Heures montrées par l'indicateur du jour ; un rendez-vous plus tôt ou plus tard en ajoute. */
const JOURNEE = { debut: 8, fin: 18 }
/** Jours où une fin de chantier est annoncée, aujourd'hui compris. */
const JOURS_PROCHES = 7

const bulle = (quand: string, quoi: string) => <><b>{quand}</b>{POINT}<span>{quoi}</span></>
const repere = ({ numero, titre }: Chantier): string => numero ?? titre

/** Ce qui se passe aujourd'hui, les demandes à valider, les chantiers qui finissent et ceux en retard. */
export default function IndicateursDeLAgenda({ donnees, gestes }: Readonly<{ donnees: DonneesAgenda; gestes: GestesDesBulles }>) {
  const { isPt, aujourdhui, enAttente, fins, finsCoupees } = donnees
  const fichesDesChantiers = (chantiers: readonly Chantier[]) => chantiers.map((chantier) => ficheDuChantier(chantier, { isPt, voir: gestes.voirChantier }))
  const fichesDesRendezVous = (liste: readonly RendezVous[]) => liste.map((un) => ficheDuRendezVous(un, donnees, gestes))
  const attendues = estManque(enAttente) ? [] : enAttente
  // Une liste coupée ne permet pas de compter : ses retards et ses fins seraient faux.
  const connus = finsCoupees && !estManque(fins) ? 'incomplète' : fins
  const chantiers = estManque(connus) ? [] : connus
  const joursAvant = ({ fin }: Chantier) => (fin ? joursEntre(dateDeCle(aujourdhui), fin) : -1)
  const proches = chantiers.filter((un) => joursAvant(un) >= 0 && joursAvant(un) <= JOURS_PROCHES)
  const enRetard = chantiers.filter((un) => un.enRetard)
  const finissentDans = (jours: number) => proches.filter((un) => joursAvant(un) === jours)
  const seule = (liste: readonly FicheBulle[], rang: number): ContenuBulle | undefined => (liste[rang] ? { fiches: [liste[rang]] } : undefined)
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Aujourdhui donnees={donnees} gestes={gestes} />
      <Indicateur
        icone={CalendarClock} ton="warn" libelle={isPt ? 'Reservas por validar' : 'Réservations à valider'} fiches={fichesDesRendezVous(attendues)}
        contenuDe={(rang) => seule(fichesDesRendezVous(attendues), rang)} {...aValider(enAttente, isPt)}
      />
      <Indicateur
        icone={Flag} ton="warn" libelle={isPt ? 'Fins de obra em 7 dias' : 'Fins de chantier dans les 7 jours'} fiches={fichesDesChantiers(proches)}
        contenuDe={(rang) => (finissentDans(rang).length > 0 ? { fiches: fichesDesChantiers(finissentDans(rang)), titre: jourEnBref(dateDeCle(ajouterJours(aujourdhui, rang)), isPt) } : undefined)}
        {...(estManque(connus) ? indicateurAbsent(connus, isPt) : finsProches(proches, finissentDans, aujourdhui, isPt))}
      />
      <Indicateur
        icone={ClockAlert} ton="bad" libelle={isPt ? 'Obras atrasadas' : 'Chantiers en retard'} fiches={fichesDesChantiers(enRetard)}
        contenuDe={(rang) => seule(fichesDesChantiers(chantiers), rang)} {...(estManque(connus) ? indicateurAbsent(connus, isPt) : retards(enRetard, chantiers, isPt))}
      />
    </RangeeIndicateurs>
  )
}

function aValider(enAttente: RendezVous[] | Manque, isPt: boolean): Chiffres {
  if (estManque(enAttente)) return indicateurAbsent(enAttente, isPt)
  const elements = enAttente.map(({ date, titre }) => {
    const quand = date ? jourMois(dateDeCle(date)) : '—'
    return { couleur: 'a', bulle: bulle(quand, titre), ouvre: `${quand} · ${titre}` }
  })
  return { valeur: nombre(enAttente.length), legende: isPt ? accorder(enAttente.length, 'pedido de cliente', 'pedidos de clientes', true) : accorder(enAttente.length, 'demande de client', 'demandes de clients', false), graphique: { type: 'pastilles', elements } }
}

function finsProches(proches: readonly Chantier[], finissentDans: (jours: number) => readonly Chantier[], aujourdhui: string, isPt: boolean): Chiffres {
  const aucune = isPt ? 'nenhuma' : 'aucune'
  return {
    valeur: nombre(proches.length), legende: proches.map(repere).join(' · ') || (isPt ? 'nenhum' : 'aucun'),
    graphique: {
      type: 'cases',
      elements: Array.from({ length: JOURS_PROCHES + 1 }, (_, jours) => {
        const jour = dateDeCle(ajouterJours(aujourdhui, jours))
        const quand = jourEnBref(jour, isPt)
        const texte = jourCourt(jour, isPt).charAt(0)
        const quoi = finissentDans(jours).map(repere).join(', ')
        return quoi ? { texte, couleur: 'a', bulle: bulle(quand, quoi), ouvre: `${quand} · ${quoi}` } : { texte, bulle: bulle(quand, aucune) }
      }),
    },
  }
}

function retards(enRetard: readonly Chantier[], chantiers: readonly Chantier[], isPt: boolean): Chiffres {
  const legende = enRetard.map((un) => `${repere(un)} (${libelleJoursTravail(un.joursPerdus, un.joursOuvres, isPt)})`).join(' · ')
  return {
    valeur: nombre(enRetard.length), legende: legende || (isPt ? 'em dias de trabalho perdidos' : 'en jours de travail perdus'),
    graphique: {
      type: 'pastilles',
      elements: chantiers.map((un) => {
        const quand = un.fin ? jourMois(un.fin) : ''
        const fin = isPt ? `fim a ${quand}` : `fin le ${quand}`
        const retard = `${joursPerdusEnBref(un, isPt)} ${isPt ? 'de atraso' : 'de retard'}`
        const quoi = un.enRetard ? retard : fin
        return { couleur: un.enRetard ? 'r' : 'n', bulle: bulle(repere(un), quoi), ouvre: `${repere(un)} · ${quoi}` }
      }),
    },
  }
}

// ── Aujourd'hui ──────────────────────────────────────────────────────────────

type Famille = 'rdv_telephone' | 'rdv_physique' | 'reunion' | 'autre' | 'reservation' | 'chantier'

/** Compteurs du jour. Les trois premiers sont toujours là ; les autres apparaissent quand il y en a, pour que le total se retrouve. */
const FAMILLES: readonly { famille: Famille; icone: LucideIcon; toujours?: boolean; pt: string; fr: string }[] = [
  { famille: 'rdv_telephone', icone: Phone, toujours: true, pt: 'Chamadas de hoje', fr: "Appels d'aujourd'hui" },
  { famille: 'rdv_physique', icone: MapPin, toujours: true, pt: 'No local, hoje', fr: "Sur place aujourd'hui" },
  { famille: 'reunion', icone: Users, toujours: true, pt: 'Reuniões de hoje', fr: "Réunions d'aujourd'hui" },
  { famille: 'autre', icone: CalendarDays, pt: 'Outras de hoje', fr: "Autres d'aujourd'hui" },
  { famille: 'reservation', icone: CalendarClock, pt: 'Marcações de clientes de hoje', fr: "Réservations d'aujourd'hui" },
  { famille: 'chantier', icone: HardHat, pt: 'Inícios e fins de obra de hoje', fr: "Débuts et fins de chantier d'aujourd'hui" },
]

function familleDe(element: ElementAgenda): Famille {
  if (element.genre === 'evenement') return element.evenement.type
  return element.genre === 'reservation' ? 'reservation' : 'chantier'
}

function Aujourdhui({ donnees, gestes }: Readonly<{ donnees: DonneesAgenda; gestes: GestesDesBulles }>) {
  const { isPt, duJour, chantierDe } = donnees
  const libelle = isPt ? 'Hoje' : "Aujourd'hui"
  const elements = estManque(duJour) ? [] : duJour
  const fichesDe = (liste: readonly ElementAgenda[]): FicheBulle[] => liste.flatMap((element) => {
    if (estUnRendezVous(element)) return [ficheDuRendezVous(decrireRendezVous(element, isPt), donnees, gestes)]
    const chantier = chantierDe(element.jalon.chantierId)
    return chantier ? [{ ...ficheDuChantier(chantier, { isPt, moment: element.genre === 'debut_chantier' ? 'debut' : 'fin', voir: gestes.voirChantier }), cle: element.cle }] : []
  })
  const compteurs = FAMILLES.map((famille) => ({ ...famille, liste: elements.filter((element) => familleDe(element) === famille.famille) }))
  const { ouverte, ouvrir, bulle: ouverteDuCompteur } = useBulle<Famille>((famille) => {
    const compteur = compteurs.find((un) => un.famille === famille)
    return compteur && { fiches: fichesDe(compteur.liste), titre: isPt ? compteur.pt : compteur.fr }
  })
  const heures = casesDesHeures(elements.filter(estUnRendezVous).map((element) => decrireRendezVous(element, isPt)))
  const jeton = ({ famille, icone: Icone, pt, fr, liste }: (typeof compteurs)[number]) => {
    const nom = `${isPt ? pt : fr}${isPt ? ':' : `${INSECABLE}:`} ${liste.length}`
    const contenu = <><Icone className="i" aria-hidden="true" />{liste.length}</>
    if (liste.length === 0) return <span key={famille} className="ax-tp" role="img" aria-label={nom}>{contenu}</span>
    return (
      <BoutonABulle key={famille} balise="span" className="ax-tp" ouverte={ouverte === famille} aria-label={nom} ouvrir={(ancre) => ouvrir(famille, ancre)}>
        {contenu}
      </BoutonABulle>
    )
  }
  const chiffres: Chiffres = estManque(duJour) ? indicateurAbsent(duJour, isPt) : {
    valeur: nombre(elements.length), legende: compteurs.filter(({ toujours }) => toujours).map(jeton),
    // À côté du total : sous les trois autres, au téléphone, ils prendraient leurs clics.
    complement: compteurs.filter(({ toujours, liste }) => !toujours && liste.length > 0).map(jeton),
    graphique: {
      type: 'cases',
      elements: heures.map(({ heure, liste }) => {
        const texte = String(heure)
        const [premier] = liste
        if (!premier) return { texte, bulle: bulle(`${texte.padStart(2, '0')}:00`, isPt ? 'livre' : 'libre') }
        const quand = heureEnMots(premier, isPt)
        const quoi = liste.map(({ titre }) => titre).join(', ')
        return { texte, couleur: 'y', bulle: bulle(quand, quoi), ouvre: `${quand} · ${quoi}` }
      }),
    },
  }
  return (
    <>
      <Indicateur
        icone={Calendar} ton="y" libelle={libelle} fiches={fichesDe(elements)}
        contenuDe={(rang) => ({ fiches: heures[rang].liste.map((un) => ficheDuRendezVous(un, donnees, gestes)), titre: `${heures[rang].heure}${INSECABLE}h` })} {...chiffres}
      />
      {ouverteDuCompteur}
    </>
  )
}

/** Une case par heure, avec ce qui y commence ; un rendez-vous sans heure ou d'une journée entière n'est dans aucune. */
function casesDesHeures(rendezVous: readonly RendezVous[]): { heure: number; liste: RendezVous[] }[] {
  const places = rendezVous.flatMap((un) => (un.heure ? [{ un, heure: Math.floor(minutesDe(un.heure) / 60) }] : []))
  const debut = Math.min(JOURNEE.debut, ...places.map(({ heure }) => heure))
  const fin = Math.max(JOURNEE.fin, ...places.map(({ heure }) => heure))
  return Array.from({ length: fin - debut + 1 }, (_, i) => ({ heure: debut + i, liste: places.filter(({ heure }) => heure === debut + i).map(({ un }) => un) }))
}
