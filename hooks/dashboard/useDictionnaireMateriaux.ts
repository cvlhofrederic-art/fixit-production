// Dictionnaire matériaux : la logique de l'écran, sans son dessin. Trois hooks : l'écran (mode, fiches ouvertes), la
// recherche par mot-clé, et la conversation avec l'IA. Partagés par l'écran actuel (artisan et société) et par celui du
// design final (société).

import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { redimensionnerImage } from '@/lib/images/redimensionner-image'
import { dictionnairePour, paysDuDictionnaire, rechercher, type Dictionnaire, type Pays } from '@/lib/dictionnaire-materiaux'
import {
  DESCRIPTION_MIN,
  TOURS_HISTORIQUE_MAX,
  analyseEnTexte,
  type AnalyseIA,
  type TourHistorique,
} from '@/lib/dictionnaire-materiaux/ia/analyse'
import { COTE_MAX_PHOTO, PHOTOS_MAX, QUALITE_JPEG_PHOTO, verifierPhoto } from '@/lib/dictionnaire-materiaux/ia/photos'
import { libellesPour, type LibellesDictionnaire } from '@/lib/dictionnaire-materiaux/libelles'

export type Mode = 'manuel' | 'ia'
export type Fiche = { type: 'situation'; id: string } | { type: 'materiau'; id: string }

export async function copierListe(texte: string, libelles: LibellesDictionnaire) {
  try {
    await navigator.clipboard.writeText(texte)
    toast.success(libelles.copie)
  } catch {
    toast.error(libelles.copieImpossible)
  }
}

/** Écran : dictionnaire du pays, mode choisi, et pile des fiches ouvertes, pour revenir d'un matériau à sa situation. */
export function useDictionnaireMateriaux(pays?: Pays) {
  const langue = useLocale()
  const libelles = libellesPour(langue)
  const paysDico = paysDuDictionnaire(langue, pays)
  const dico = paysDico ? dictionnairePour(paysDico) : null
  const [mode, setMode] = useState<Mode>('manuel')
  const [pile, setPile] = useState<Fiche[]>([])

  const ouvrir = useCallback((fiche: Fiche) => setPile((p) => [...p, fiche]), [])
  const retour = useCallback(() => setPile((p) => p.slice(0, -1)), [])
  const fermer = useCallback(() => setPile([]), [])

  return { libelles, dico, mode, setMode, pile, ouvrir, retour, fermer }
}

/** Recherche par mot-clé, sans réseau. `toutes` : tous les résultats, au lieu des premiers. */
export function useRechercheDictionnaire(dico: Dictionnaire, libelles: LibellesDictionnaire, { toutes = false }: { toutes?: boolean } = {}) {
  const [saisie, setSaisie] = useState('')
  const requete = saisie.trim()
  const resultats = useMemo(
    () => rechercher(dico, requete, toutes ? { limiteSituations: dico.situations.length, limiteMateriaux: dico.materiaux.length } : {}),
    [dico, requete, toutes],
  )
  const rienTrouve = requete !== '' && resultats.situations.length === 0 && resultats.materiaux.length === 0
  // Annonce des lecteurs d'écran : une zone présente dès l'affichage (une zone créée déjà remplie n'est pas lue),
  // avec le seul nombre de résultats plutôt que toute la liste à chaque lettre.
  let annonce = ''
  if (rienTrouve) annonce = libelles.aucunResultat(requete)
  else if (requete !== '') {
    annonce = `${libelles.nombreSituations(resultats.situations.length)}, ${libelles.nombreMateriaux(resultats.materiaux.length)}`
  }
  return { saisie, setSaisie, requete, resultats, rienTrouve, annonce }
}

export interface Tour {
  cle: number
  description: string
  photos: string[]
  analyse: AnalyseIA
}

function codeErreur(statut: number, corps: unknown): string {
  if (statut === 401) return 'non_connecte'
  if (statut === 429) return 'trop_de_demandes'
  const code = corps && typeof corps === 'object' ? (corps as { error?: unknown }).error : null
  return typeof code === 'string' ? code : 'defaut'
}

/** L'analyse rendue par la route, si elle en a bien la forme (une réponse d'un autre genre ne doit pas casser l'écran). */
function analyseDe(corps: unknown): AnalyseIA | null {
  const analyse = corps && typeof corps === 'object' ? (corps as { analyse?: unknown }).analyse : null
  if (!analyse || typeof analyse !== 'object') return null
  const a = analyse as Record<string, unknown>
  const listes = [a.situations, a.etapes, a.conseils, a.attention, a.questions, a.horsCatalogue]
  return typeof a.resume === 'string' && listes.every(Array.isArray) ? (analyse as AnalyseIA) : null
}

/** Conversation avec l'IA : description, photos, envoi et réponses déjà reçues. */
export function useAnalyseDuDictionnaire(dico: Dictionnaire, libelles: LibellesDictionnaire) {
  const [tours, setTours] = useState<Tour[]>([])
  const [brouillon, setBrouillon] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  /** Photos choisies encore en préparation (redimensionnement) : tant qu'il en reste, rien ne part. */
  const [enPreparation, setEnPreparation] = useState(0)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  /** Texte lu par les lecteurs d'écran : analyse en cours, puis réponse reçue. */
  const [annonce, setAnnonce] = useState('')
  const prochaineCle = useRef(1)

  // Une photo à la fois, ajoutée dès qu'elle est prête. Pendant la préparation, « Juntar fotos » et « Analisar »
  // restent inactifs : une photo encore en cours ne peut ni partir sans le message, ni dépasser le maximum.
  const ajouterPhotos = useCallback(async (fichiers: File[]) => {
    const places = PHOTOS_MAX - photos.length
    if (fichiers.length > places) toast.info(libelles.photosMax(PHOTOS_MAX))
    const retenus = fichiers.slice(0, Math.max(0, places))
    if (retenus.length === 0) return
    // L'annonce précédente (« Resposta recebida. ») ne doit pas revenir une fois les photos prêtes.
    setAnnonce('')
    setEnPreparation(retenus.length)
    for (const fichier of retenus) {
      try {
        // JPEG, 1568 px au plus : lisible par le modèle, léger sur le réseau d'un chantier.
        const { dataUrl } = await redimensionnerImage(fichier, COTE_MAX_PHOTO, undefined, { type: 'image/jpeg', qualite: QUALITE_JPEG_PHOTO })
        const controle = verifierPhoto(dataUrl)
        if (controle.ok) setPhotos((p) => [...p, dataUrl].slice(0, PHOTOS_MAX))
        else toast.error(controle.raison === 'taille' ? libelles.erreurs.photo_trop_volumineuse : libelles.photoIllisible)
      } catch {
        // Image que le navigateur ne sait pas lire (format inconnu, fichier abîmé) : on le dit, les autres suivent.
        toast.error(libelles.photoIllisible)
      }
      setEnPreparation((n) => n - 1)
    }
  }, [photos.length, libelles])

  const retirerPhoto = (rang: number) => setPhotos((p) => p.filter((_, j) => j !== rang))

  const envoyer = async () => {
    if (enCours || enPreparation > 0) return
    const envoyees = photos
    // Des photos sans un mot : la question va de soi sur un chantier.
    const description = brouillon.trim() || (envoyees.length > 0 ? libelles.descriptionPhotosSeules : '')
    if (description.length < DESCRIPTION_MIN) {
      setErreur(libelles.descriptionTropCourte)
      return
    }
    const historique: TourHistorique[] = tours
      .flatMap((tour): TourHistorique[] => [
        { role: 'user', texte: tour.description },
        { role: 'assistant', texte: analyseEnTexte(tour.analyse, dico) },
      ])
      .slice(-TOURS_HISTORIQUE_MAX)
    setEnCours(true)
    setErreur(null)
    setAnnonce(libelles.analyseEnCours)
    // Une erreur s'annonce d'elle-même (role="alert") : l'annonce ne parle que d'une réponse reçue.
    let annonceFinale = ''
    try {
      const reponse = await fetchAuthentifie('/api/dictionnaire-materiaux/analyse', {
        method: 'POST',
        body: JSON.stringify({ pays: dico.pays, description, photos: envoyees, historique }),
      })
      const corps: unknown = await reponse.json().catch(() => null)
      if (!reponse.ok) {
        const code = codeErreur(reponse.status, corps)
        setErreur(libelles.erreurs[code] ?? libelles.erreurs.defaut)
        return
      }
      const analyse = analyseDe(corps)
      if (!analyse) {
        setErreur(libelles.erreurs.reponse_invalide)
        return
      }
      const cle = prochaineCle.current++
      setTours((t) => [...t, { cle, description, photos: envoyees, analyse }])
      // Un texte changé pendant l'analyse n'est pas parti : il reste.
      setBrouillon((texte) => (texte === brouillon ? '' : texte))
      setPhotos((p) => p.filter((photo) => !envoyees.includes(photo)))
      annonceFinale = libelles.reponseRecue
    } catch {
      setErreur(libelles.erreurs.reseau)
    } finally {
      setEnCours(false)
      setAnnonce(annonceFinale)
    }
  }

  const recommencer = () => {
    setTours([])
    setBrouillon('')
    setPhotos([])
    setErreur(null)
    setAnnonce('')
  }

  const rienAEnvoyer = brouillon.trim() === '' && photos.length === 0

  return {
    tours, brouillon, setBrouillon, photos, ajouterPhotos, retirerPhoto, enPreparation, enCours, erreur, annonce, rienAEnvoyer, envoyer, recommencer,
  }
}

export type AnalyseDuDictionnaire = ReturnType<typeof useAnalyseDuDictionnaire>
