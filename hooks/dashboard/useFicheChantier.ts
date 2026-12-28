'use client'

/**
 * Fiche d'un chantier, en création ou en modification : saisie, import d'un devis, adresse et position GPS, dates et durée,
 * équipe et équipe par jour, enregistrement. Partagée par l'écran actuel et par celui du design final. Règles pures :
 * lib/btp/{saisie-chantier,import-devis-chantier,fiche-chantier,equipe-par-jour}.ts.
 */

import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { confirmationRelocaliser } from '@/components/dashboard/btp/pointage/textes'
import type { JourSemaine } from '@/lib/btp/calendrier-obra'
import type { EmployeChiffre } from '@/lib/btp/cout-employes'
import { equipeDuJour, joursEntre, periodeTronquee } from '@/lib/btp/equipe-par-jour'
import {
  avertissementPositionGardee, champsModifies, porteLaPositionEnregistree, questionGarderPosition, questionPositionNecessaire,
  questionRetirerPosition,
} from '@/lib/btp/fiche-chantier'
import { adresseComplete, geocoderAdresse, paysDeLAdresse, type AdresseChantier } from '@/lib/btp/geocodage'
import {
  choixAdresseDevis, importerDevis, type ChoixAdresseDevis, type DevisAImporter,
} from '@/lib/btp/import-devis-chantier'
import type { PlanningParJour } from '@/lib/btp/journee-equipe'
import { nomFerie } from '@/lib/btp/jours-feries'
import { champsAdresseDuLieu, lieuDuDevis, messageAdresseImportee, type ChampsAdresse, type LieuDevis } from '@/lib/btp/lieu-devis'
import { compositionDuJour, nomsDesPointes } from '@/lib/btp/rentabilite-obra'
import {
  SAISIE_VIERGE, SANS_POSITION, aujourdhuiLocal, avecDebut, avecDuree, avecEmploye, avecJourDEmploye, avecJourDeSemaine,
  periodeDeLaFiche, saisieAEnregistrer, saisieDuChantier, type ChantierLu, type SaisieChantier,
} from '@/lib/btp/saisie-chantier'
import type { Chantiers } from './useChantiers'

export interface EntreeFicheChantier {
  isPt: boolean
  chantiers: Pick<Chantiers, 'paysSociete' | 'rentabilite' | 'documents' | 'creer' | 'modifier'>
  /**
   * Vrai : fermer sans enregistrer garde la saisie, rendue à la réouverture de la même fiche tant que l'écran est ouvert (pour
   * un chantier modifié, seulement les champs changés, posés sur la fiche du moment). Faux, comme dans l'écran actuel : elle est
   * perdue.
   */
  garderSaisies?: boolean
  /** Le chantier est créé et la fiche fermée : pour le montrer dans la liste. */
  surCreation?: (id: string) => void
}

export interface FicheChantier {
  ouverte: boolean
  /** Chantier modifié ; null pour une création. */
  chantierId: string | null
  saisie: SaisieChantier
  /** Champs sans règle à eux : titre, client, budget, rayon, alerte, description, équipe par jour… */
  changer: (champs: Partial<SaisieChantier>) => void
  /** Fiche vierge. Relit les devis et les employés, comme ouvrirModification. */
  ouvrirCreation: () => void
  ouvrirModification: (chantier: ChantierLu) => void
  fermer: () => void
  /** La saisie rendue vient d'une fiche fermée sans enregistrer (`garderSaisies`). */
  reprise: boolean
  /** Remet la fiche ouverte comme à sa première ouverture, et oublie ce qui était gardé. */
  recommencer: () => void
  /** Titre rempli : la fiche peut s'enregistrer. */
  complete: boolean
  enregistrement: boolean
  /**
   * Enregistre (chantier modifié : les champs changés seulement), puis ferme et vide la fiche. Rend faux si le titre manque, si
   * l'utilisateur renonce à une question sur la position, ou si le serveur refuse (raison déjà affichée ; la saisie reste).
   */
  enregistrer: () => Promise<boolean>

  /** Remplit la fiche d'après un devis ; les messages disent l'adresse et les dates reprises. */
  importer: (devis: DevisAImporter) => void
  /** Rue, code postal ou ville : la position calculée pendant la saisie part, celle déjà enregistrée reste. */
  changerAdresse: (champs: Partial<ChampsAdresse>) => void
  /** Bouton GPS. Remplacer la position enregistrée (peut-être posée sur place) se confirme d'abord. */
  localiser: () => void
  localisation: boolean
  /** Liste des devis ouverte sous l'adresse, et ces devis : ceux rattachés à la fiche en tête. */
  choixAdresseOuvert: boolean
  choixAdresse: () => ChoixAdresseDevis[]
  /** Un seul devis rattaché et une adresse vide : elle est reprise. Sinon la liste s'ouvre, ou se ferme. */
  proposerAdresses: () => void
  /** Reprend l'adresse d'un devis, rien d'autre. */
  importerAdresse: (devis: DevisAImporter) => void

  /** La fin suit, pour garder la durée en jours de travail. */
  changerDebut: (dateDebut: string) => void
  changerFin: (dateFin: string) => void
  /** Durée en cours de frappe ; null : celle des dates s'affiche. */
  dureeSaisie: string | null
  changerDuree: (texte: string) => void
  finirDuree: () => void
  basculerJour: (jour: JourSemaine) => void

  basculerEmploye: (id: string) => void
  basculerJourDEmploye: (id: string, jour: JourSemaine) => void
  /** Employés cochés qui ne sont plus actifs (désactivés ou supprimés), à montrer pour être retirés. */
  partis: Array<{ id: string; employe: EmployeChiffre | undefined }>
  /** Coût d'une journée des employés actifs cochés, au taux de leur fiche. */
  coutParJour: number
  /** Jours, fériés, pointages et équipe de la fiche, pour « Équipe par jour ». Calculés à l'appel. */
  planning: () => PlanningParJour
}

const MESSAGES_GPS = {
  imprecis: {
    fr: 'Adresse trop vague pour le GPS : indiquez le numéro, la rue et le code postal.',
    pt: 'Morada pouco precisa para o GPS: indique o número, a rua e o código postal.',
  },
  introuvable: {
    fr: 'Adresse introuvable (ou service indisponible) : position GPS non mise à jour.',
    pt: 'Morada não encontrada (ou serviço indisponível): posição GPS não atualizada.',
  },
}
const SANS_LIEU = {
  import: {
    fr: 'Ce devis n’a ni lieu d’intervention ni adresse du client : indiquez l’adresse du chantier.',
    pt: 'Este orçamento não tem local de intervenção nem morada do cliente: indique a morada da obra.',
  },
  aucun: {
    fr: 'Aucun devis avec un lieu d’intervention ou une adresse du client.',
    pt: 'Nenhum orçamento com local de intervenção ou morada do cliente.',
  },
}

/** Devis rattachés à la fiche ouverte : celui qui l'a créée (devis_id) et ceux liés au chantier (bouton Lier). */
function devisDeLaFiche(saisie: SaisieChantier, chantierId: string | null, { documentsLies }: Chantiers['documents']): Set<string> {
  const lies = chantierId ? documentsLies[chantierId] ?? [] : []
  return new Set([...(saisie.devis_id ? [saisie.devis_id] : []), ...lies.filter(d => d.type === 'devis').map(d => d.id)])
}

/**
 * Position GPS d'une adresse. Elle déclenche le pointage automatique des employés : seule une position précise de l'adresse
 * (numéro, rue, commune vérifiée) est retenue. Une adresse trop vague retire une position calculée plutôt que d'en garder une
 * ancienne ; la position enregistrée du chantier (peut-être placée sur place), elle, est gardée (`garderSiImprecis`).
 */
function useGeocodage(poser: (position: Pick<SaisieChantier, 'latitude' | 'longitude'>) => void, isPt: boolean, paysSociete: Chantiers['paysSociete']) {
  const langue = isPt ? 'pt' : 'fr'
  const [enCours, setEnCours] = useState(false)
  /** Numéro de la dernière demande : une réponse dépassée (adresse retouchée, autre fiche ouverte) est ignorée. */
  const derniere = useRef(0)
  const demander = async (adresse: AdresseChantier, garderSiImprecis = false) => {
    if (!adresseComplete(adresse)) return
    derniere.current += 1
    const demande = derniere.current
    setEnCours(true)
    try {
      const position = await geocoderAdresse(adresse, paysDeLAdresse(adresse, paysSociete))
      if (demande !== derniere.current) return
      if (!position) {
        toast.warning(MESSAGES_GPS.introuvable[langue])
      } else if (position.precise) {
        poser({ latitude: position.latitude, longitude: position.longitude })
      } else if (garderSiImprecis) {
        toast.warning(avertissementPositionGardee(isPt))
      } else {
        // Centre de la commune, rue d'une autre commune : le pointage automatique se déclencherait au mauvais endroit.
        poser(SANS_POSITION)
        toast.warning(MESSAGES_GPS.imprecis[langue])
      }
    } finally {
      if (demande === derniere.current) setEnCours(false)
    }
  }
  /** Géocodage en cours devenu sans objet (adresse retouchée, fiche ouverte ou rouverte) : sa réponse sera ignorée. */
  const oublier = () => { derniere.current += 1; setEnCours(false) }
  return { enCours, demander, oublier }
}

export function useFicheChantier({ isPt, chantiers, garderSaisies = false, surCreation }: EntreeFicheChantier): FicheChantier {
  const { paysSociete, rentabilite, documents, creer, modifier } = chantiers
  const { ouvreDeLaFiche: calendrierDe } = rentabilite
  const langue = isPt ? 'pt' : 'fr'
  const [ouverte, setOuverte] = useState(false)
  const [chantierId, setChantierId] = useState<string | null>(null)
  const [saisie, setSaisie] = useState(SAISIE_VIERGE)
  const [reprise, setReprise] = useState(false)
  const [enregistrement, setEnregistrement] = useState(false)
  const [dureeSaisie, setDureeSaisie] = useState<string | null>(null)
  const [choixAdresseOuvert, setChoixAdresseOuvert] = useState(false)
  /** Chantier tel qu'ouvert pour modification : repère des champs modifiés et de la position enregistrée. */
  const repere = useRef<SaisieChantier | null>(null)
  /** Saisie montrée à la première ouverture de la fiche, et champs gardés des fiches fermées sans enregistrer. */
  const origine = useRef(SAISIE_VIERGE)
  const gardees = useRef(new Map<string | null, Partial<SaisieChantier>>())
  /** Numéro de l'ouverture en cours : la réponse d'un enregistrement ne vide pas une fiche ouverte depuis. */
  const ouverture = useRef(0)
  /** Dernière durée lisible (en jours de travail) quand le début passe par une valeur vide pendant la frappe. */
  const dureeRetenue = useRef(0)
  /** Adresse posée par le dernier import d'un devis : retouchée depuis à la main, elle n'est plus celle du devis. */
  const adresseImportee = useRef<ChampsAdresse | null>(null)

  const changer = (champs: Partial<SaisieChantier>) => setSaisie(f => ({ ...f, ...champs }))
  const geocodage = useGeocodage(changer, isPt, paysSociete)

  const ouvrir = (id: string | null, vierge: SaisieChantier) => {
    geocodage.oublier()
    const gardee = garderSaisies ? gardees.current.get(id) : undefined
    ouverture.current += 1
    // Celle d'une autre fiche déplacerait la fin de celle-ci. L'écran actuel l'oublie seulement en modification : inchangé.
    if (garderSaisies) dureeRetenue.current = 0
    origine.current = vierge
    setChantierId(id)
    setSaisie({ ...vierge, ...gardee })
    setReprise(gardee !== undefined)
    setChoixAdresseOuvert(false)
    setOuverte(true)
    void documents.charger(true)
  }
  const ouvrirModification = (chantier: ChantierLu) => {
    const fiche = saisieDuChantier(chantier, calendrierDe)
    repere.current = fiche.repere
    dureeRetenue.current = 0
    ouvrir(chantier.id, fiche.saisie)
  }

  const fermer = () => {
    if (garderSaisies) {
      const champs = champsModifies(origine.current, saisie)
      if (Object.keys(champs).length > 0) gardees.current.set(chantierId, champs)
      else gardees.current.delete(chantierId)
    }
    setOuverte(false)
  }
  const recommencer = () => {
    geocodage.oublier()
    gardees.current.delete(chantierId)
    dureeRetenue.current = 0
    setSaisie(origine.current)
    setReprise(false)
  }

  // ── Import d'un devis, adresse et position ──
  const annoncerAdresse = (devis: DevisAImporter, lieu: LieuDevis, champs: ChampsAdresse) =>
    toast.success(messageAdresseImportee(devis.numero, lieu, champs, isPt))

  const importer = (devis: DevisAImporter) => {
    const { champs, adresseChangee, lieu, messageDates } = importerDevis({
      devis, fiche: saisie, adresseImportee: adresseImportee.current, paysSociete, calendrierDe, isPt,
    })
    if (adresseChangee) geocodage.oublier()
    adresseImportee.current = lieu?.champs ?? null
    dureeRetenue.current = 0
    changer(champs)
    if (messageDates) toast.info(messageDates)
    if (!lieu) { toast.warning(SANS_LIEU.import[langue]); return }
    annoncerAdresse(devis, lieu.origine, lieu.champs)
    // Géocoder le lieu d'intervention importé. L'adresse du client (peut-être un siège) ne l'est pas d'office : la
    // position déclenche le pointage ; le gérant la vérifie, puis utilise le bouton GPS.
    if (lieu.origine.source === 'intervention') void geocodage.demander(lieu.champs)
  }

  /** La fiche porte encore la position enregistrée du chantier (fiche ouverte pour modification seulement). */
  const portePosition = () => porteLaPositionEnregistree(chantierId ? repere.current : null, saisie)
  /**
   * L'adresse change : un géocodage en cours devient sans objet ; la position enregistrée reste (l'enregistrement demandera
   * quoi en faire), une position calculée pendant la saisie part.
   */
  const changerAdresse = (champs: Partial<ChampsAdresse>) => {
    geocodage.oublier()
    setSaisie({ ...saisie, ...(portePosition() ? {} : SANS_POSITION), ...champs })
  }
  /** Comme une saisie dans l'adresse, puis la position se recalcule pour un lieu d'intervention (voir importer). */
  const importerAdresse = (devis: DevisAImporter) => {
    const lieu = lieuDuDevis(devis)
    if (!lieu) return
    const champs = champsAdresseDuLieu(lieu.texte, paysSociete)
    changerAdresse(champs)
    adresseImportee.current = champs
    setChoixAdresseOuvert(false)
    annoncerAdresse(devis, lieu, champs)
    if (!portePosition() && lieu.source === 'intervention') void geocodage.demander(champs)
  }
  const localiser = () => {
    const garde = portePosition()
    if (garde && !window.confirm(confirmationRelocaliser(saisie.titre.trim() || '—', isPt))) return
    void geocodage.demander(saisie, garde)
  }

  const devisAvecLieu = useMemo(() => documents.devis.filter(d => lieuDuDevis(d)), [documents.devis])
  /**
   * Adresse vide et un seul devis rattaché à la fiche, avec un lieu : import direct. Sinon la liste des devis s'ouvre
   * (devis rattachés en tête) : une adresse déjà là ne se remplace pas sans choix, et un autre devis reste possible.
   */
  const proposerAdresses = () => {
    if (choixAdresseOuvert) { setChoixAdresseOuvert(false); return }
    const rattaches = devisDeLaFiche(saisie, chantierId, documents)
    const lies = devisAvecLieu.filter(d => rattaches.has(d.id))
    const adresseVide = [saisie.adresse, saisie.codePostal, saisie.ville].every(v => !(v ?? '').trim())
    if (adresseVide && lies.length === 1) { importerAdresse(lies[0]); return }
    if (devisAvecLieu.length === 0) { toast.warning(SANS_LIEU.aucun[langue]); return }
    setChoixAdresseOuvert(true)
  }

  // ── Équipe ──
  const contexte = { existant: chantierId !== null, calendrierDe }
  const equipe = saisie.membres_ids || []
  const actifs = documents.employesActifs

  const planning = (): PlanningParJour => {
    const { debut, fin } = periodeDeLaFiche(saisie)
    const pays = rentabilite.paysObra(saisie.codePostal)
    const ouvre = calendrierDe(saisie)
    const equipeParJour = saisie.equipe_par_jour ?? {}
    // Jours passés pointés sur l'obra ouverte : pointés à leurs heures, prévus sans pointage (même règle que le calcul).
    const pointes = chantierId ? rentabilite.pointesDeLObra(chantierId) : new Map<string, ReadonlyMap<string, number | null>>()
    return {
      jours: joursEntre(debut, fin), tronque: periodeTronquee(debut, fin), aujourdhui: aujourdhuiLocal(), ouvre,
      ferie: jour => nomFerie(jour, pays, isPt),
      compositions: new Map([...pointes].map(([jour, ici]) => [
        jour, compositionDuJour(equipeDuJour(jour, equipe, equipeParJour, ouvre), ici, rentabilite.pointesSociete.get(jour)),
      ])),
      noms: nomsDesPointes(rentabilite.pointagesLus),
      membres: actifs, membresTous: documents.employes, membresIds: equipe, equipeParJour,
    }
  }

  // ── Enregistrement ──
  /**
   * Adresse corrigée alors que la fiche porte la position enregistrée (peut-être placée sur le chantier) : la garder ? La
   * retirer demande un second OK ; fermer une boîte (Échap, Retour) ramène à la fiche sans rien enregistrer (null).
   */
  const positionDecidee = (ouverteDepuis: SaisieChantier | null): SaisieChantier | null => {
    if (!questionPositionNecessaire(ouverteDepuis, saisie) || window.confirm(questionGarderPosition(saisie.titre, isPt))) return saisie
    return window.confirm(questionRetirerPosition(saisie.titre, isPt)) ? { ...saisie, ...SANS_POSITION } : null
  }

  /**
   * Crée l'obra. Créée depuis un devis, le devis lui est rattaché (devis.chantier_id), comme par « Associar orçamento » :
   * chantiers_btp n'a pas de colonne devis_id, et sans ce rattachement l'obra ne connaissait pas son devis (Gantt,
   * documents liés, rentabilité).
   */
  const creerFiche = async (fiche: SaisieChantier): Promise<ChantierLu | null> => {
    const creee = await creer(fiche)
    if (fiche.devis_id && typeof creee?.id === 'string') await documents.rattacherDevisImporte(fiche.devis_id, creee.id)
    return creee
  }

  const enregistrer = async (): Promise<boolean> => {
    if (!saisie.titre.trim()) return false
    const ouverteDepuis = chantierId ? repere.current : null
    const decidee = positionDecidee(ouverteDepuis)
    if (!decidee) return false
    const fiche = saisieAEnregistrer(decidee, calendrierDe)
    const cetteOuverture = ouverture.current
    setEnregistrement(true)
    // En cas d'échec, useBTPData affiche la raison ; la fenêtre et la saisie restent pour réessayer (rien n'est perdu).
    let enregistre: boolean
    let creee: ChantierLu | null = null
    if (chantierId) {
      // Seuls les champs modifiés depuis l'ouverture : une fiche ouverte avant un changement fait ailleurs (position
      // placée sur place, rayon ou employés de l'onglet Affectations) ne le défait plus.
      // Rien de modifié : rien à envoyer, la fenêtre se ferme.
      const modifies = ouverteDepuis ? champsModifies(ouverteDepuis, fiche) : fiche
      enregistre = Object.keys(modifies).length === 0 || await modifier(chantierId, modifies)
    } else {
      creee = await creerFiche(fiche)
      enregistre = creee !== null
    }
    setEnregistrement(false)
    if (!enregistre) return false
    gardees.current.delete(chantierId)
    if (garderSaisies && ouverture.current !== cetteOuverture) return true
    setOuverte(false); setChantierId(null); setSaisie(SAISIE_VIERGE); setReprise(false)
    if (typeof creee?.id === 'string') surCreation?.(creee.id)
    return true
  }

  return {
    ouverte, chantierId, saisie, changer, ouvrirCreation: () => ouvrir(null, SAISIE_VIERGE), ouvrirModification, fermer, reprise, recommencer,
    complete: saisie.titre.trim() !== '', enregistrement, enregistrer,
    importer, changerAdresse, localiser, localisation: geocodage.enCours,
    choixAdresseOuvert, choixAdresse: () => choixAdresseDevis(devisAvecLieu, devisDeLaFiche(saisie, chantierId, documents)),
    proposerAdresses, importerAdresse,
    changerDebut: dateDebut => {
      const suite = avecDebut(saisie, dateDebut, dureeRetenue.current, calendrierDe)
      dureeRetenue.current = suite.dureeRetenue
      setSaisie(suite.saisie)
    },
    // Fin tapée à la main : elle fait foi ; une durée retenue pendant qu'on retape le début ne la remplace plus.
    changerFin: dateFin => { dureeRetenue.current = 0; changer({ dateFin }) },
    dureeSaisie,
    // Texte gardé tant que le champ a la main.
    changerDuree: texte => { setDureeSaisie(texte); setSaisie(avecDuree(saisie, texte, calendrierDe)) },
    finirDuree: () => setDureeSaisie(null),
    basculerJour: jour => setSaisie(avecJourDeSemaine(saisie, jour, contexte)),
    basculerEmploye: id => setSaisie(avecEmploye(saisie, id, contexte)),
    basculerJourDEmploye: (id, jour) => setSaisie(avecJourDEmploye(saisie, id, jour, contexte)),
    partis: equipe.filter(id => !actifs.some(m => m.id === id)).map(id => ({ id, employe: documents.employes.find(m => m.id === id) })),
    coutParJour: actifs.filter(m => equipe.includes(m.id)).reduce((s, m) => s + m.daily_cost, 0),
    planning,
  }
}
