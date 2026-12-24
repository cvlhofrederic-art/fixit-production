'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { estLue, usePainelBtp, type ObraPainel, type PainelBtp } from '@/hooks/dashboard/usePainelBtp'
import { useLectureDeLEcran, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { useRentabiliteObras } from '@/hooks/dashboard/useRentabiliteObras'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { demandesSansDevis, jourLocal, joursDeRetard } from '@/lib/btp/accueil'
import { EVENEMENT_AGENDA_MODIFIE, lireAgenda } from '@/lib/btp/agenda-client'
import { ajouterJours, clientDeReservation, joursDeLaSemaine, type ContexteAgenda } from '@/lib/btp/agenda-regles'
import { chiffrerEmployes, type EmployeChiffre, type FicheEmploye } from '@/lib/btp/cout-employes'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { numerosDesObras } from '@/lib/btp/numero-obra'
import {
  acomptesFactures, facturationDuPainel, semaineEnCours, seriesDuPainel, valeurDesObras,
  type EvenementSemaine, type Facturation, type FacturePainel, type SeriesDuPainel,
} from '@/lib/btp/painel'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import { lireAgendasMasques, rappelsDuJour } from '@/lib/btp/rappels-agenda'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { signalerChargementImpossible, useBTPData, useBTPSettings, type BTPSettings } from '@/lib/hooks/use-btp-data'
import type { Artisan, Booking, SavedDocument } from '@/lib/types'
import { donneeOuManque, type Manque } from '../commun/manque'
import { alertesDuTableauDeBord, clientOuPrestation, type LigneAlerte } from './alertes'

/** Ce que le compte connecté peut faire (matrice des droits de la société). */
export interface DroitsDuCompte {
  /** Cet écran s'ouvre pour ce compte. */
  ouvre: (ecran: string) => boolean
  /**
   * Ce compte modifie ce module. Le serveur ne rend la liste entière d'un module qu'à lui : avec un droit en lecture
   * seule, il n'en rend qu'une partie, sans montant ni client, ou rien (lib/btp/perimetre-compte.ts). Un total serait faux.
   */
  modifie: (module: string) => boolean
}

export interface EntreeTableauDeBord {
  artisan: Artisan
  isPt: boolean
  /** Réservations des clients : toutes, puis celles qui attendent une réponse. */
  reservations: Booking[]
  demandes: Booking[]
  lectureReservations: EtatLecture
  relireReservations: () => void
  /** Devis et factures chargés par la page, brouillons compris. */
  documents: SavedDocument[]
  lectureDocuments: EtatLecture
  relireDocuments: () => void
  messagesNonLus: number
  /** Noms de ceux qui ont écrit ces messages. */
  expediteurs: readonly string[]
  droits: DroitsDuCompte
}

/** Un chantier en cours, dans le tableau. */
export interface LigneChantier {
  id: string
  titre: string
  /** Chef d'équipe désigné sur le chantier. */
  chef: string | null
  /** Absent sans date de début ou de fin : rien à calculer. */
  avancement: number | null
  enRetard: boolean
  /** Jours de travail perdus depuis la fin prévue. */
  joursPerdus: number
  fin: Date | null
}

/** Un collaborateur actif, représenté par une pastille. */
export interface Collaborateur {
  id: string
  nom: string
  type: string
}

/** Tout ce que l'écran affiche. Une donnée absente dit pourquoi elle manque : jamais un faux zéro. */
export interface DonneesTableauDeBord {
  /** Le serveur a répondu à tout, ou il tarde trop : l'écran peut s'afficher. */
  pret: boolean
  aujourdhui: Date
  chantiers: { actifs: number; enAttente: number; total: number } | Manque
  /** Ce compte ne voit que les chantiers en cours où il est affecté, pas tous ceux de la société. */
  chantiersAffectes: boolean
  valeur: { total: number; acomptes: number } | Manque
  /** Moyenne nulle : aucun chantier chiffrable. */
  marge: { moyenne: number | null; objectif: number } | Manque
  collaborateurs: Collaborateur[] | Manque
  series: SeriesDuPainel
  facturation: Facturation | Manque
  enCours: LigneChantier[] | Manque
  semaine: EvenementSemaine[] | Manque
  alertes: LigneAlerte[] | Manque
  situations: { nombre: number; validees: number } | Manque
  depenses: { nombre: number; total: number } | Manque
  clients: { nombre: number; chantiers: number } | Manque
}

const LIGNES_AFFICHEES = { chantiers: 5, semaine: 6 }
const AUCUNE_RESERVATION: Booking[] = []
/** Passé ce délai, l'écran s'ouvre avec ce qui est lu ; le reste se dit « non chargé », puis arrive. */
const PATIENCE = 8000

// ── Lectures propres à cet écran ─────────────────────────────────────────────

/** Résultats gardés d'une visite à l'autre : au retour sur le tableau de bord, il s'affiche sans attendre. */
const lecturesGardees = new Map<string, unknown>()

interface Lecture<T> {
  /** `null` : pas encore lue, ou lecture en échec. */
  valeur: T | null
  /** Le serveur a répondu, même en échec : le lecteur a alors noté pourquoi dans la console. */
  repondu: boolean
}

/** Lit une donnée à l'ouverture de l'écran, puis à chaque événement `relireSur`. Clé nulle : rien à lire. */
function useLecture<T>(cle: string | null, lire: () => Promise<T | null>, relireSur?: string): Lecture<T> {
  const [resultat, setResultat] = useState<{ cle: string | null; valeur: T | null } | null>(null)
  useEffect(() => {
    if (cle === null) return
    let abandonne = false
    let demandes = 0
    let derniereLue = 0
    const relire = () => {
      const demande = ++demandes
      void lire().then((valeur) => {
        // Une réponse lente ne remplace pas celle d'une demande plus récente.
        if (abandonne || demande < derniereLue) return
        if (valeur !== null) {
          derniereLue = demande
          lecturesGardees.set(cle, valeur)
        }
        setResultat({ cle, valeur: valeur ?? (lecturesGardees.get(cle) as T | undefined) ?? null })
      })
    }
    relire()
    if (relireSur) window.addEventListener(relireSur, relire)
    return () => {
      abandonne = true
      if (relireSur) window.removeEventListener(relireSur, relire)
    }
  }, [cle, lire, relireSur])
  if (cle === null) return { valeur: null, repondu: true }
  if (resultat?.cle === cle) return { valeur: resultat.valeur, repondu: true }
  const gardee = lecturesGardees.get(cle) as T | undefined
  return { valeur: gardee ?? null, repondu: gardee !== undefined }
}

async function lireFichesEmployes(): Promise<FicheEmploye[] | null> {
  try {
    const reponse = await fetchAuthentifie('/api/btp?table=membres')
    if (!reponse.ok) throw new Error(`statut ${reponse.status}`)
    const corps = await reponse.json() as { membres?: FicheEmploye[] }
    return corps.membres ?? []
  } catch (erreur) {
    console.warn('[tableau de bord] fiches des employés non lues, marge moyenne non calculée :', erreur)
    return null
  }
}

/** Même objet tant que le contenu ne change pas : une liste relue à l'identique ne relance pas un long calcul. */
function useContenuStable<T>(valeur: T): T {
  const contenu = useMemo(() => JSON.stringify(valeur), [valeur])
  const [garde, setGarde] = useState({ valeur, contenu })
  if (garde.contenu === contenu) return garde.valeur
  setGarde({ valeur, contenu })
  return valeur
}

const AUCUN_EMPLOYE: EmployeChiffre[] = []

/** Employés de la société chiffrés par le moteur de paie, avec les réglages de la société. */
function useEmployesChiffres(cle: string | null, reglages: BTPSettings, reglagesLus: boolean): Lecture<EmployeChiffre[]> {
  const fiches = useLecture(cle, lireFichesEmployes)
  const [chiffres, setChiffres] = useState<{ de: FicheEmploye[]; employes: EmployeChiffre[] } | null>(null)
  const lues = fiches.valeur
  useEffect(() => {
    if (!lues || !reglagesLus) return
    let abandonne = false
    chiffrerEmployes(lues, reglages).then(
      (employes) => { if (!abandonne) setChiffres({ de: lues, employes }) },
      (erreur) => console.error('[tableau de bord] coût des employés non calculé', erreur),
    )
    return () => { abandonne = true }
  }, [lues, reglages, reglagesLus])
  return { valeur: chiffres?.employes ?? null, repondu: fiches.repondu && reglagesLus && (lues === null || chiffres !== null) }
}

/** Vrai une fois `PATIENCE` écoulée. */
function usePatienceEpuisee(): boolean {
  const [epuisee, setEpuisee] = useState(false)
  useEffect(() => {
    const minuteur = setTimeout(() => setEpuisee(true), PATIENCE)
    return () => clearTimeout(minuteur)
  }, [])
  return epuisee
}

/** Agenda de la société sur deux semaines : celle affichée, et de quoi couvrir un rappel posé une semaine avant. */
function useAgenda(cle: string | null, lundi: string): Lecture<ContexteAgenda> {
  const lire = useCallback(async () => {
    const lecture = await lireAgenda(lundi, ajouterJours(lundi, 14))
    if (lecture.ok) return lecture.valeur
    console.warn('[tableau de bord] agenda non lu :', lecture.code)
    signalerChargementImpossible()
    return null
  }, [lundi])
  return useLecture(cle, lire, EVENEMENT_AGENDA_MODIFIE)
}

/** Modules dont il faut la liste entière pour chiffrer une marge : employés, heures, dépenses et réglages. */
const MODULES_DE_LA_MARGE = ['chantiers', 'equipes', 'pointage', 'compta_btp', 'settings']

/** Objectif de marge d'une société qui a vidé ce réglage : celui que montre aussi la Comptabilité IA. */
const OBJECTIF_PAR_DEFAUT = 20

/** Marge moyenne des chantiers et objectif de la société. */
function useMarge(artisan: Artisan, permise: boolean, { obras, depenses, lues }: PainelBtp, pays: PaysObra) {
  const idSociete = artisan.user_id || artisan.id
  const pointages = useBTPData<Record<string, unknown>>({ table: 'pointages', artisanId: idSociete, userId: idSociete, autoImport: false })
  const { settings, loading, error } = useBTPSettings(artisan)
  const reglages = useContenuStable(settings)
  const employes = useEmployesChiffres(permise ? `employes:${idSociete}` : null, reglages, !loading)
  const { getRenta } = useRentabiliteObras({
    employes: useContenuStable(employes.valeur ?? AUCUN_EMPLOYE), reglages, depenses: useContenuStable(depenses),
    pointages: useContenuStable(pointages.items), paysSociete: pays,
  })
  const chantiers = useContenuStable(obras)
  const lue = lues.chantiers && lues.depenses && estLue(pointages) && !loading && !error && employes.valeur !== null
  // Le calcul parcourt chaque jour de chaque chantier : une seule fois, quand tout est lu.
  const calculable = permise && lue
  const moyenne = useMemo(() => {
    if (!calculable) return null
    const marges = chantiers.filter((o) => o.statut !== 'Annulé').map((o) => getRenta(o)?.margePrevuePct).filter((m) => m !== undefined)
    return marges.length === 0 ? null : marges.reduce((somme, m) => somme + m, 0) / marges.length
  }, [calculable, chantiers, getRenta])
  return { marge: donneeOuManque(permise, lue, { moyenne, objectif: reglages.objectif_marge_pct || OBJECTIF_PAR_DEFAUT }), repondu: !pointages.loading && employes.repondu }
}

/**
 * Facturation, d'après les devis et factures lus par la page. La copie gardée par ce navigateur peut être incomplète : elle
 * ne sert que si la base ne répond pas, et un message le dit. Un compte invité n'y garde que ses propres documents, et la
 * page lui donne elle-même la raison d'un refus.
 */
function useFacturation({ artisan, documents, lectureDocuments, relireDocuments }: EntreeTableauDeBord, patienceEpuisee: boolean) {
  const facturation = useMemo(() => facturationDuPainel(documents as FacturePainel[]), [documents])
  const lecture = useLectureDeLEcran(lectureDocuments, relireDocuments)
  const sansReponse = lecture === 'en échec' || (lecture === 'en cours' && patienceEpuisee)
  const surLaCopie = sansReponse && !estSousCompteSociete(artisan)
  useEffect(() => { if (surLaCopie) signalerChargementImpossible() }, [surLaCopie])
  return {
    facturation, repondu: lecture !== 'en cours',
    lues: lecture === 'faite' || (surLaCopie && facturation.factures.length > 0),
  }
}

// ── Calculs de l'écran ───────────────────────────────────────────────────────

/** Rendez-vous des clients et événements des agendas affichés sur cet appareil, par jour et par heure. */
function rendezVousDe(reservations: readonly Booking[], agenda: ContexteAgenda | null, masques: ReadonlySet<string>, isPt: boolean) {
  const desClients = reservations.filter((r) => r.booking_date && r.status !== 'cancelled').map((r) => ({
    jour: String(r.booking_date).slice(0, 10), heure: r.booking_time ?? '',
    titre: [r.services?.name || (isPt ? 'Marcação' : 'Rendez-vous'), clientDeReservation(r) ?? r.client_name].filter(Boolean).join(' · '),
  }))
  const desAgendas = (agenda?.evenements ?? []).filter((e) => e.statut !== 'annule' && !masques.has(e.agendaId)).map((e) => ({
    jour: e.date, heure: e.journeeEntiere ? '' : e.heureDebut ?? '', titre: e.titre,
  }))
  return [...desClients, ...desAgendas].sort((a, b) => a.heure.localeCompare(b.heure))
}

/** Rendez-vous et demandes des clients : la page les lit, l'écran les attend et prévient s'ils manquent. */
function useReservations({ lectureReservations, relireReservations }: EntreeTableauDeBord): { lues: boolean; repondu: boolean } {
  const lecture = useLectureDeLEcran(lectureReservations, relireReservations)
  useEffect(() => { if (lecture === 'en échec') signalerChargementImpossible() }, [lecture])
  return { lues: lecture === 'faite', repondu: lecture !== 'en cours' }
}

/** Rien ne manque : tout est lu, ou ce compte n'y a pas accès. */
const rienNeManque = (ouvert: boolean, ...lectures: boolean[]): boolean => !ouvert || lectures.every(Boolean)

/** Directeurs, puis chefs d'équipe, puis tous les autres. */
const rangDuMetier = (type: string): number => ({ conducteur_travaux: 0, chef_chantier: 1 })[type] ?? 2
const nomDe = ({ prenom, nom }: { prenom: string; nom: string }): string => `${prenom} ${nom}`.trim()

/** Données du Tableau de bord final d'une société BTP, prêtes à afficher. */
export function useTableauDeBord(entree: EntreeTableauDeBord): DonneesTableauDeBord {
  const { artisan, isPt, reservations, demandes, documents, messagesNonLus, expediteurs, droits: { ouvre, modifie } } = entree
  const voitLesChantiers = ouvre('chantiers')
  const voitTousLesChantiers = modifie('chantiers')
  const voitLAgenda = ouvre('calendar')

  const pays: PaysObra = paysFicheBtp(artisan) ?? (isPt ? 'PT' : 'FR')
  const jour = jourLocal(new Date())
  const aujourdhui = useMemo(() => dateDeCle(jour), [jour])
  const [lundi] = joursDeLaSemaine(jour)

  const patienceEpuisee = usePatienceEpuisee()
  const painel = usePainelBtp({ artisan, orgRole: 'pro_societe', demandes, documents, pays })
  const { obras, membresActifs, enRetard, avancement, lues } = painel
  const { marge, repondu: margeRepondue } = useMarge(artisan, MODULES_DE_LA_MARGE.every(modifie), painel, pays)
  const { facturation, lues: facturesLues, repondu: facturesRepondues } = useFacturation(entree, patienceEpuisee)
  const { valeur: agenda, repondu: agendaRepondu } = useAgenda(voitLAgenda ? `agenda:${artisan.user_id || artisan.id}:${lundi}` : null, lundi)
  const { lues: reservationsLues, repondu: reservationsRepondues } = useReservations(entree)

  const valeurs = useMemo(() => valeurDesObras(obras, documents as FacturePainel[]), [obras, documents])
  const series = useMemo(() => seriesDuPainel(facturation, obras, valeurs, aujourdhui), [facturation, obras, valeurs, aujourdhui])
  const valeurTotale = series.valeur[series.valeur.length - 1] ?? 0
  const acomptes = useMemo(() => acomptesFactures(documents as FacturePainel[], obras), [documents, obras])
  const clients = useMemo(() => new Set(obras.map((o) => (o.client ?? '').trim().toLowerCase()).filter(Boolean)), [obras])

  const collaborateurs = useMemo(
    () => membresActifs.map((m) => ({ id: m.id, nom: nomDe(m), type: m.type_compte })).sort((a, b) => rangDuMetier(a.type) - rangDuMetier(b.type)),
    [membresActifs],
  )
  const enCours = useMemo(() => painel.obrasEnCours.slice(0, LIGNES_AFFICHEES.chantiers).map((o: ObraPainel): LigneChantier => {
    const chef = (o.membres_ids ?? []).map((id) => membresActifs.find((m) => m.id === id)).find((m) => m?.type_compte === 'chef_chantier')
    const [debut, fin] = [o.dateDebut?.slice(0, 10) ?? '', o.dateFin?.slice(0, 10) ?? '']
    return {
      id: o.id, titre: o.titre, chef: chef ? nomDe(chef) : null, avancement: dateValide(debut) && dateValide(fin) ? avancement(o) : null,
      enRetard: enRetard(o), joursPerdus: joursDeRetard(o, aujourdhui, pays), fin: dateValide(fin) ? dateDeCle(fin) : null,
    }
  }), [painel.obrasEnCours, membresActifs, avancement, enRetard, aujourdhui, pays])

  const visites = voitLAgenda ? reservations : AUCUNE_RESERVATION
  const { semaine, rappels } = useMemo(() => {
    const masques = lireAgendasMasques(artisan.id)
    return {
      semaine: semaineEnCours(obras, rendezVousDe(visites, agenda, masques, isPt), aujourdhui).slice(0, LIGNES_AFFICHEES.semaine),
      rappels: agenda ? rappelsDuJour({ ...agenda, agendasMasques: masques }, aujourdhui) : [],
    }
  }, [artisan.id, obras, visites, agenda, isPt, aujourdhui])

  const { alertes: relevees, contexteSeguros: seguros } = painel
  const alertes = useMemo(() => {
    // Sans les documents, « facture non envoyée » et « devis à faire » ne seraient que des suppositions.
    const releve = facturesLues
      ? { ...relevees, demandesSansDevis: demandesSansDevis(relevees.demandesSansDevis, documents, clientOuPrestation) }
      : { ...relevees, terminesSansFacture: [], demandesSansDevis: [] }
    return alertesDuTableauDeBord({
      aujourdhui, pays, messages: { nombre: messagesNonLus, de: expediteurs }, rappels, numeros: numerosDesObras(obras), releve, seguros, ouvre,
    }, isPt)
  }, [aujourdhui, pays, messagesNonLus, expediteurs, rappels, obras, documents, facturesLues, relevees, seguros, ouvre, isPt])

  // « Semaine libre » et « Aucune alerte » demandent d'avoir tout lu ; une ligne connue, elle, s'affiche toujours.
  const chantiersEtAgendaConnus = rienNeManque(voitLesChantiers, lues.chantiers) && rienNeManque(voitLAgenda, agenda !== null, reservationsLues)
  return {
    pret: patienceEpuisee || (!painel.enLecture && margeRepondue && facturesRepondues && agendaRepondu && reservationsRepondues),
    aujourdhui, series, marge, chantiersAffectes: !voitTousLesChantiers,
    chantiers: donneeOuManque(voitLesChantiers, lues.chantiers, {
      actifs: painel.obrasEnCours.length, enAttente: painel.obrasEnAttente.length, total: obras.length,
    }),
    enCours: donneeOuManque(voitLesChantiers, lues.chantiers, enCours),
    valeur: donneeOuManque(voitTousLesChantiers && ouvre('factures'), lues.chantiers && facturesLues, { total: valeurTotale, acomptes }),
    clients: donneeOuManque(voitTousLesChantiers, lues.chantiers, { nombre: clients.size, chantiers: obras.length }),
    collaborateurs: donneeOuManque(modifie('equipes'), lues.membres, collaborateurs),
    facturation: donneeOuManque(ouvre('factures'), facturesLues, facturation),
    situations: donneeOuManque(modifie('situations'), lues.situations, { nombre: painel.situations.length, validees: painel.situationsValidees }),
    depenses: donneeOuManque(modifie('compta_btp'), lues.depenses, { nombre: painel.depenses.length, total: painel.totalDepenses }),
    semaine: donneeOuManque(voitLesChantiers || voitLAgenda, semaine.length > 0 || chantiersEtAgendaConnus, semaine),
    alertes: donneeOuManque(true, alertes.length > 0 || (chantiersEtAgendaConnus && facturesLues && reservationsLues), alertes),
  }
}
