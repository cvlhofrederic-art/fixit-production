'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { STATUTS_CHANTIER_CLOS } from '@/lib/btp/agenda-regles'
import { paysDeLAdresse, type Pays } from '@/lib/btp/geocodage'
import { ajouterLieuMeteo, PREFIXE_CARTE_DEVIS, type LieuMeteoDevis } from '@/lib/btp/lieu-devis'
import { carteDuLieu, chargerDevisAvecLieu, garderLieuxMeteo, lieuxGardes, type DevisChoix } from '@/lib/btp/meteo-lieux'
import { positionsPourMeteo, positionsUneParUne, type LieuDeMeteo } from '@/lib/btp/meteo-positions'
import { estUnEchec, lirePrevisions, type CarteMeteo, type EchecMeteo } from '@/lib/btp/meteo-previsions'
import { paysOuLangue } from '@/lib/btp/pays-societe'

/** Aucun lieu de devis : même tableau d'un rendu à l'autre, pour ne pas relancer les calculs qui en dépendent. */
const AUCUN_LIEU: LieuMeteoDevis[] = []
/** Un réseau de chantier peut ne jamais répondre : passé ce délai, la carte le dit et « Actualiser » se rouvre. */
const DELAI_DES_PREVISIONS_MS = 15_000
/** Avant le premier chargement : la liste des chantiers arrive souvent en deux fois, la copie gardée puis la base. */
const ATTENTE_DE_DEPART_MS = 300

interface EntreeMeteoObras<C extends LieuDeMeteo> {
  /** Chantiers lus par l'écran ; ceux qui sont terminés ou annulés s'écartent ici. */
  chantiers: readonly C[]
  chantiersEnLecture: boolean
  /** Compte connecté : un autre compte fait repartir le chargement. */
  compte: string
  ficheId: string
  /** Celui de la fiche d'une société BTP ; absent pour l'artisan, qui suit la langue. */
  pays?: Pays
  isPt: boolean
  /** Ce compte lit les devis ; sinon, ni import ni lieux gardés sur un appareil partagé. */
  importDevis: boolean
  /** Compte invité dans une société : ses devis sont ceux de l'entreprise, lus par le serveur. */
  devisParLeServeur: boolean
  /**
   * Suit la liste des chantiers après le premier chargement (chantier ajouté, adresse corrigée), et garde à l'écran les
   * prévisions déjà lues pendant une actualisation, ou quand elle échoue.
   */
  continu?: boolean
}

const aUnLieu = ({ ville, adresse }: LieuDeMeteo): boolean => Boolean(ville?.trim() || adresse?.trim())
/** Ce qui change les prévisions d'une carte : ce n'est pas le même lieu, elles sont à relire. */
const cleDuLieu = ({ id, latitude, longitude, adresse, codePostal, ville }: LieuDeMeteo): string => JSON.stringify([id, latitude ?? null, longitude ?? null, adresse, codePostal, ville])
const memeLieu = (a: LieuDeMeteo, b: LieuDeMeteo): boolean => cleDuLieu(a) === cleDuLieu(b)
const sansCeux = <T,>(parCarte: ReadonlyMap<string, T>, ids: ReadonlySet<string>): Map<string, T> => new Map([...parCarte].filter(([id]) => !ids.has(id)))

/**
 * Prévisions des chantiers en cours ou en attente, et des lieux de devis suivis sur cet appareil. Aucune position trouvée
 * ici ne s'écrit dans la fiche d'un chantier : elle y déclencherait le pointage des employés au mauvais endroit.
 */
export function useMeteoObras<C extends LieuDeMeteo>({
  chantiers, chantiersEnLecture, compte, ficheId, pays, isPt, importDevis, devisParLeServeur, continu = false,
}: EntreeMeteoObras<C>) {
  const paysSociete = paysOuLangue(pays, isPt)
  const actifs = chantiers.filter(({ statut }) => !STATUTS_CHANTIER_CLOS.has(statut))
  const suivis = actifs.filter(aUnLieu)
  const { lieux, cartesLieux, changerLieux } = useLieuxSuivis({ ficheId, paysSociete, isPt, importDevis })
  /** Tout ce dont la météo se charge : chantiers actifs localisés, puis lieux de devis. */
  const elements: LieuDeMeteo[] = [...suivis, ...cartesLieux]

  const [cartes, setCartes] = useState<CarteMeteo[]>([])
  /** Dernier essai sans prévisions, par carte. */
  const [echecs, setEchecs] = useState<ReadonlyMap<string, EchecMeteo>>(() => new Map())
  /** Échecs du dernier chargement qui en a eu, dans l'ordre d'arrivée des réponses. */
  const [derniersEchecs, setDerniersEchecs] = useState<readonly EchecMeteo[]>([])
  const [erreur, setErreur] = useState<{ raison: 'aucune prévision'; chantiers: number } | { raison: 'inattendue' }>()
  const [enChargement, setEnChargement] = useState(false)
  const dejaParti = useRef(false)
  const monte = useRef(true)
  useEffect(() => {
    monte.current = true
    return () => { monte.current = false }
  }, [])

  /** Rend le nombre de prévisions lues. `ajout` : elles s'ajoutent aux cartes affichées au lieu de les remplacer. */
  const charger = useCallback(async (lot: readonly LieuDeMeteo[], ajout = false): Promise<number> => {
    if (lot.length === 0) return 0
    const ids = new Set(lot.map(({ id }) => id))
    setEnChargement(true)
    if (!ajout) {
      setErreur(undefined)
      setDerniersEchecs([])
    }
    if (!continu) setEchecs((avant) => (ajout ? sansCeux(avant, ids) : new Map()))
    const noter = (rates: readonly EchecMeteo[]) => setEchecs((avant) => new Map([...sansCeux(avant, ids), ...rates.map((echec) => [echec.chantier.id, echec] as const)]))
    try {
      // Société : le pays du code postal d'abord. L'artisan (sans `pays`) garde celui de sa langue.
      const paysDuLieu = (lieu: LieuDeMeteo) => (pays ? paysDeLAdresse(lieu, pays) : paysSociete)
      const positions = await (continu ? positionsUneParUne(lot, paysDuLieu, () => monte.current) : positionsPourMeteo(lot, paysDuLieu))
      // L'écran est quitté : personne ne verrait ces prévisions.
      if (continu && !monte.current) return 0
      const rates: EchecMeteo[] = []
      const lectures = await Promise.all(lot.map(async (lieu) => {
        const lecture = await lirePrevisions(lieu, positions.get(lieu.id), continu ? DELAI_DES_PREVISIONS_MS : undefined)
        if (estUnEchec(lecture)) rates.push(lecture)
        return lecture
      }))
      const lues = lectures.filter((lecture): lecture is CarteMeteo => !estUnEchec(lecture))
      noter(rates)
      const remplacees = continu ? new Set(lues.map(({ chantier: { id } }) => id)) : ids
      setCartes((avant) => (ajout || continu ? [...avant.filter(({ chantier: { id } }) => !remplacees.has(id)), ...lues] : lues))
      if (lues.length === 0 && !ajout) setErreur({ raison: 'aucune prévision', chantiers: lot.length })
      else if (rates.length > 0) setDerniersEchecs(rates)
      return lues.length
    } catch (err) {
      console.warn('[MeteoChantier] prévisions non chargées :', err)
      noter(lot.map((chantier) => ({ chantier, raison: 'inattendu' })))
      setErreur({ raison: 'inattendue' })
      return 0
    } finally {
      setEnChargement(false)
    }
  }, [continu, pays, paysSociete])

  // Un autre compte : sa copie des chantiers arrive, elle compte comme un premier chargement.
  useEffect(() => { dejaParti.current = false }, [compte])

  const cleDesElements = elements.map((c) => `${c.id}:${c.ville || c.adresse}`).join(',')
  useEffect(() => {
    if (continu || chantiersEnLecture || elements.length === 0 || dejaParti.current) return
    dejaParti.current = true
    const minuteur = setTimeout(() => { void charger(elements) }, ATTENTE_DE_DEPART_MS)
    return () => clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- un seul départ : `elements` change à chaque rendu
  }, [chantiersEnLecture, cleDesElements])

  const lieuxConnus = new Set([...cartes, ...echecs.values()].map(({ chantier }) => cleDuLieu(chantier)))
  const manquants = continu && !chantiersEnLecture ? elements.filter((element) => !lieuxConnus.has(cleDuLieu(element))) : []
  const cleDesManquants = manquants.map(cleDuLieu).join()
  useEffect(() => {
    if (!cleDesManquants || enChargement) return
    // Les chantiers localisés n'attendent pas la recherche des autres adresses, une par seconde au plus.
    const localises = manquants.filter(({ latitude, longitude }) => latitude && longitude)
    const minuteur = setTimeout(() => { void charger(localises.length > 0 ? localises : manquants, true) }, ATTENTE_DE_DEPART_MS)
    return () => clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `manquants` change à chaque rendu, sa clé dit quand il diffère
  }, [cleDesManquants, enChargement])

  /** `viderAvant` : les cartes disparaissent le temps de relire. Rend le nombre de prévisions lues ; aucun si l'écran a été quitté. */
  const actualiser = async ({ viderAvant = false } = {}): Promise<number | undefined> => {
    dejaParti.current = true
    if (viderAvant) setCartes([])
    const lues = await charger(elements)
    return monte.current ? lues : undefined
  }
  /** Après une erreur ; une liste de chantiers changée depuis repartira aussi d'elle-même. */
  const reessayer = (): Promise<number> => {
    dejaParti.current = false
    return charger(elements)
  }

  const importer = (devis: DevisChoix): LieuMeteoDevis => {
    const nouveau: LieuMeteoDevis = {
      devisId: devis.id, numero: devis.numero ?? '', client: devis.client_name ?? '', lieu: devis.lieu.texte, source: devis.lieu.source,
    }
    // Un autre onglet a pu en importer aussi : son lieu ne se perd pas.
    changerLieux(ajouterLieuMeteo((continu && lieuxGardes(ficheId)) || lieux, nouveau))
    if (continu) oublierLEchec(devis.id)
    // Rien de chargé encore (page sans chantier localisé) : le chargement automatique part avec ce lieu ; sinon, seules
    // ses prévisions s'ajoutent.
    else if (dejaParti.current) void charger([carteDuLieu(nouveau, paysSociete, isPt)], true)
    return nouveau
  }
  /** Un devis importé de nouveau se cherche de nouveau, même à la même adresse. */
  const oublierLEchec = (devisId: string) => setEchecs((avant) => sansCeux(avant, new Set([`${PREFIXE_CARTE_DEVIS}${devisId}`])))

  const retirer = (devisId: string) => {
    changerLieux(((continu && lieuxGardes(ficheId)) || lieux).filter((lieu) => lieu.devisId !== devisId))
    setCartes((avant) => avant.filter(({ chantier: { id } }) => id !== `${PREFIXE_CARTE_DEVIS}${devisId}`))
    oublierLEchec(devisId)
  }

  return {
    paysSociete, actifs, suivis, sansLieu: actifs.filter((chantier) => !aUnLieu(chantier)), lieux, cartesLieux, elements,
    cartes, echecs, derniersEchecs, erreur, enChargement, enAttente: manquants.length > 0,
    carteDe: (lieu: LieuDeMeteo) => cartes.find(({ chantier }) => memeLieu(chantier, lieu)),
    echecDe: (lieu: LieuDeMeteo) => [...echecs.values()].find(({ chantier }) => memeLieu(chantier, lieu)),
    actualiser, reessayer, importer, retirer, ...useDevisAImporter(ficheId, devisParLeServeur, continu),
  }
}

interface EntreeLieuxSuivis { ficheId: string; paysSociete: Pays; isPt: boolean; importDevis: boolean }

/** Lieux de devis suivis : lus dès le premier rendu, pour que le premier chargement des prévisions les compte. */
function useLieuxSuivis({ ficheId, paysSociete, isPt, importDevis }: EntreeLieuxSuivis) {
  const lire = () => ({ fiche: ficheId, lieux: lieuxGardes(ficheId) ?? AUCUN_LIEU })
  const [etat, setEtat] = useState(lire)
  // Relus si la fiche change sans que la page soit démontée : ceux d'une fiche ne passent jamais sous une autre.
  if (etat.fiche !== ficheId) setEtat(lire())
  const lieux = importDevis ? etat.lieux : AUCUN_LIEU
  const cartesLieux = useMemo(() => lieux.map((lieu) => carteDuLieu(lieu, paysSociete, isPt)), [lieux, paysSociete, isPt])
  const changerLieux = (nouveaux: LieuMeteoDevis[]) => {
    setEtat({ fiche: ficheId, lieux: nouveaux })
    garderLieuxMeteo(ficheId, nouveaux)
  }
  return { lieux, cartesLieux, changerLieux }
}

/** Devis proposés à l'import, relus à chaque ouverture de la liste : l'un d'eux vient peut-être d'être créé. */
function useDevisAImporter(ficheId: string, parLeServeur: boolean, derniereSeule: boolean) {
  const [devis, setDevis] = useState<DevisChoix[] | null>(null)
  const [erreurDevis, setErreurDevis] = useState(false)
  const lecture = useRef(0)
  const lireDevis = () => {
    lecture.current += 1
    const { current: rang } = lecture
    const perimee = () => derniereSeule && lecture.current !== rang
    setDevis(null)
    setErreurDevis(false)
    chargerDevisAvecLieu(ficheId, parLeServeur)
      .then((lus) => { if (!perimee()) setDevis(lus) })
      .catch((err: unknown) => {
        if (perimee()) return
        console.warn('[MeteoChantier] devis non chargés :', err)
        setErreurDevis(true)
        setDevis([])
      })
  }
  return { devis, erreurDevis, lireDevis }
}
