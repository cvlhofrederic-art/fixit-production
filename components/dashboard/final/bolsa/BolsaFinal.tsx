'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { LIGNES_AU_PLUS, useBolsaOportunidades } from '@/hooks/dashboard/useBolsaOportunidades'
import { useEvaluationsMarches } from '@/hooks/dashboard/useEvaluationsMarches'
import { cleDate } from '@/lib/agenda/dates'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { bilanDeLaBourse, estNouvelle, lireAnnonce, lireTrouvee, reunir, type AnnonceLue, type BilanBourse } from '@/lib/marches/annonces'
import { candidatureParAnnonce, lireCandidatures, type CandidatureLue } from '@/lib/marches/candidatures'
import { CATEGORIES } from '@/lib/marches/categories'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import { annoncesDuMetier } from '@/lib/marches/metiers'
import type { EtatLecture } from '@/lib/marches/types'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { accorder } from '../commun/formats'
import { donneeOuManque, estManque, phraseDuManque, type Manque } from '../commun/manque'
import { Onglets, type Choix } from '../commun/Onglets'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { AnnoncesBolsa } from './AnnoncesBolsa'
import type { GestesDeLAnnonce } from './CarteAnnonce'
import { CandidaturesBolsa } from './CandidaturesBolsa'
import { ContratsGagnes } from './ContratsGagnes'
import { FenetreCandidater, offreVide, type SaisieDeLOffre } from './FenetreCandidater'
import { AVIS_VIDE, FenetreEvaluer, type SaisieDeLAvis } from './FenetreEvaluer'
import { FenetreMessages } from './FenetreMessages'
import { FicheAnnonce } from './FicheAnnonce'
import { IndicateursBolsa } from './IndicateursBolsa'
import { PreferencesBolsa, saisieDe, type SaisieDesPreferences } from './PreferencesBolsa'
import { nomDeLEcran } from './textes'
import { ZoneDesMarches } from './ZoneDesMarches'

type Onglet = 'annonces' | 'candidatures' | 'gagnes' | 'preferences'
type Ouverte =
  | { genre: 'fiche' | 'candidater'; annonce: AnnonceLue }
  | { genre: 'messages' | 'evaluer'; candidature: CandidatureLue }

const ongletsDe = (isPt: boolean): readonly Choix<Onglet>[] => [
  { id: 'annonces', libelle: isPt ? 'Concursos' : "Appels d'offres" },
  { id: 'candidatures', libelle: isPt ? 'Candidaturas' : 'Candidatures' },
  { id: 'gagnes', libelle: isPt ? 'Ganhos' : 'Gagnés' },
  { id: 'preferences', libelle: isPt ? 'Definições' : 'Paramètres' },
]

/** Écran Bourse d'opportunités du design final : annonces, candidatures, contrats gagnés et préférences. */
export default function BolsaFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const bourse = useBolsaOportunidades({ artisan, isSociete: true, isArtisan: false, isPt, pays, surPlace: true })
  const { annonces, candidatures, preferences, recherche, filtres, metiers, admises } = bourse
  const evaluations = useEvaluationsMarches(artisan.id, true)
  const patienceEpuisee = usePatienceEpuisee()
  const [onglet, setOnglet] = useState<Onglet>('annonces')
  const [ouverte, setOuverte] = useState<Ouverte | null>(null)
  // Une saisie quittée sans l'envoyer se retrouve, par annonce ou par candidature ; celle des préférences aussi, d'un onglet à l'autre.
  const [offres, setOffres] = useState<Readonly<Record<string, SaisieDeLOffre>>>({})
  const [avis, setAvis] = useState<Readonly<Record<string, SaisieDeLAvis>>>({})
  const [commences, setCommences] = useState<Readonly<Record<string, string>>>({})
  const [brouillon, setBrouillon] = useState<SaisieDesPreferences | null>(null)

  // Avis donnés pendant cette visite : pas de relecture pour si peu.
  const [evaluees, setEvaluees] = useState<ReadonlySet<string>>(new Set())
  const lues = useDonneesLues(bourse, evaluees, isPt)
  const lectureSeule = !droits.modifie('marches')
  // Le serveur n'accepte les offres que du titulaire de la fiche, seul à qui il rend ses candidatures.
  const candidate = !lectureSeule && candidatures.lecture !== 'refus'
  const gestes: GestesDeLAnnonce = {
    candidater: candidate ? (annonce) => setOuverte({ genre: 'candidater', annonce }) : undefined,
    ecrire: (candidature) => setOuverte({ genre: 'messages', candidature }),
  }
  const categories = CATEGORIES.map(({ id }) => id).filter((id) => !admises || admises.has(id))
  // Une catégorie retirée des préférences ne filtre plus : la liste resterait vide sans raison visible.
  if (filtres.filterCategory && !categories.includes(filtres.filterCategory)) filtres.setFilterCategory('')
  const { marchesPrefs, setMarchesPrefs, saveMarchesPrefs, lecture: lecturePrefs } = preferences
  const chercher = async () => {
    const trouves = await recherche.handleScanMarches()
    if (trouves !== null) toast.success(resultatDeLaRecherche(trouves, isPt))
  }

  const contenus: Readonly<Record<Onglet, () => ReactNode>> = {
    annonces: () => (
      <AnnoncesBolsa
        annonces={lues.annonces} manque={lues.manque} coupee={lues.coupee} candidatures={lues.reponses} bilan={recherche.scanMeta}
        activer={!lectureSeule && lecturePrefs === 'ok' && !marchesPrefs.marches_opt_in ? () => setOnglet('preferences') : undefined}
        gestes={gestes} ouvrir={(annonce) => setOuverte({ genre: 'fiche', annonce })}
        categories={categories} specialites={admises ? metiers.length : 0}
        categorie={filtres.filterCategory} choisirCategorie={filtres.setFilterCategory} type={filtres.filterMarcheType} choisirType={filtres.setFilterMarcheType}
        rechercher={lectureSeule ? undefined : () => void chercher()} enRecherche={recherche.scanning}
        echec={recherche.scanError && erreurDeLaBourse(recherche.scanError, isPt)} derniere={recherche.scanMeta?.scannedAt} ficheId={artisan.id}
      />
    ),
    candidatures: () => <CandidaturesBolsa candidatures={lues.candidatures} ecrire={gestes.ecrire} />,
    gagnes: () => (
      <ContratsGagnes
        candidatures={lues.candidatures} evaluations={evaluations.receivedEval} lireEvaluation={evaluations.loadReceivedEvaluation}
        evaluer={candidate ? (candidature) => setOuverte({ genre: 'evaluer', candidature }) : undefined}
      />
    ),
    preferences: () => (
      <>
        <PreferencesBolsa
          saisie={brouillon ?? saisieDe(marchesPrefs)} setSaisie={setBrouillon} manque={manqueDe(lecturePrefs)} lectureSeule={lectureSeule}
          enregistrer={async (choisies) => {
            const enregistrees = await saveMarchesPrefs(choisies)
            if (enregistrees) {
              setMarchesPrefs(choisies)
              // Ce qui a été changé pendant l'envoi n'est pas enregistré : il reste à l'écran.
              setBrouillon((actuel) => (actuel === brouillon ? null : actuel))
            }
            return enregistrees
          }}
        />
        {pays === 'FR' && !lectureSeule && <ZoneDesMarches filtres={filtres} />}
      </>
    ),
  }
  const pret = patienceEpuisee || [annonces.lecture, candidatures.lecture, lecturePrefs].every((lecture) => lecture !== 'en-cours')
  const fermer = () => setOuverte(null)
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran titre={nomDeLEcran(isPt)} sousTitre={pret ? disponiblesEnMots(lues.bilan, isPt) : undefined} rubrique={rubrique} aller={aller} lectureSeule={lectureSeule} />
      {pret ? (
        <>
          <IndicateursBolsa bilan={lues.bilan} candidatures={lues.comptees} candidatees={lues.candidatees} />
          <Onglets genre="partie" libelle={isPt ? 'Separadores' : 'Onglets'} choix={ongletsDe(isPt)} actif={onglet} onChoisir={setOnglet} />
          {contenus[onglet]()}
        </>
      ) : <EnLecture />}
      {ouverte?.genre === 'fiche' && (
        <FicheAnnonce
          annonce={ouverte.annonce} candidature={lues.reponses.get(ouverte.annonce.id)} nouvelle={estNouvelle(ouverte.annonce, lues.candidatees)} gestes={gestes} fermer={fermer}
        />
      )}
      {ouverte?.genre === 'candidater' && (
        <FenetreCandidater
          annonce={ouverte.annonce} ficheId={artisan.id} fermer={fermer}
          saisie={offres[ouverte.annonce.id] ?? offreVide(marchesPrefs.marches_description)}
          setSaisie={(saisie) => setOffres((autres) => ({ ...autres, [ouverte.annonce.id]: saisie }))}
          envoyee={() => { fermer(); void candidatures.fetchMyBids() }}
        />
      )}
      {ouverte?.genre === 'messages' && (
        <FenetreMessages
          candidature={ouverte.candidature} fiche={artisan} lectureSeule={!candidate} fermer={fermer}
          commence={commences[ouverte.candidature.id]} garder={(texte) => setCommences((autres) => ({ ...autres, [ouverte.candidature.id]: texte }))}
        />
      )}
      {ouverte?.genre === 'evaluer' && (
        <FenetreEvaluer
          saisie={avis[ouverte.candidature.id] ?? AVIS_VIDE} setSaisie={(saisie) => setAvis((autres) => ({ ...autres, [ouverte.candidature.id]: saisie }))}
          mission={ouverte.candidature} envoyer={evaluations.envoyerEvaluation} fermer={fermer}
          envoyee={() => { fermer(); setEvaluees((autres) => new Set(autres).add(ouverte.candidature.id)) }}
        />
      )}
    </EcranFinal>
  )
}

function manqueDe(lecture: EtatLecture): Manque | undefined {
  if (lecture === 'ok') return undefined
  return lecture === 'refus' ? 'ferme' : 'non lue'
}

function disponiblesEnMots(bilan: BilanBourse | Manque, isPt: boolean): string {
  if (estManque(bilan)) return phraseDuManque(bilan, isPt)
  const n = bilan.disponibles.length
  return `${n} ${isPt ? accorder(n, 'oportunidade disponível', 'oportunidades disponíveis', true) : accorder(n, 'opportunité disponible', 'opportunités disponibles', false)}`
}

function resultatDeLaRecherche(n: number, isPt: boolean): string {
  if (n === 0) return isPt ? 'Pesquisa concluída: nenhum concurso encontrado' : "Recherche terminée : aucun appel d'offres trouvé"
  if (isPt) return `${n} ${accorder(n, 'concurso público encontrado', 'concursos públicos encontrados', true)} nos últimos 30 dias`
  return `${n} ${accorder(n, "appel d'offres public trouvé", "appels d'offres publics trouvés", false)} sur les 30 derniers jours`
}

/** Annonces et candidatures telles que l'écran les montre. Les indicateurs ne se comptent pas sur une liste coupée. */
function useDonneesLues({ annonces, candidatures, recherche, admises }: ReturnType<typeof useBolsaOportunidades>, evaluees: ReadonlySet<string>, isPt: boolean) {
  const aujourdhui = cleDate(new Date())
  const { marches, lecture } = annonces
  const { myBids, lecture: lectureCandidatures } = candidatures
  const { scanResults } = recherche
  const base = useMemo(() => annoncesDuMetier(marches.filter(Boolean), admises).map((annonce) => lireAnnonce(annonce, aujourdhui)), [marches, admises, aujourdhui])
  const toutes = useMemo(() => reunir(base, scanResults.map((trouvee, rang) => lireTrouvee(trouvee, rang, aujourdhui))), [base, scanResults, aujourdhui])
  const offres = useMemo(
    () => lireCandidatures(myBids, base, isPt).map((offre) => (evaluees.has(offre.id) ? { ...offre, evaluee: true } : offre)),
    [myBids, base, evaluees, isPt],
  )
  const reponses = useMemo(() => candidatureParAnnonce(offres), [offres])
  const candidatees = useMemo(() => new Set(reponses.keys()), [reponses])
  const bilan = useMemo(() => bilanDeLaBourse(toutes, candidatees), [toutes, candidatees])
  const coupee = marches.length >= LIGNES_AU_PLUS
  const permise = lectureCandidatures !== 'refus'
  const lue = lectureCandidatures === 'ok'
  return {
    annonces: toutes, manque: manqueDe(lecture), coupee, reponses, candidatees,
    bilan: donneeOuManque(true, lecture === 'ok', bilan, coupee),
    candidatures: donneeOuManque(permise, lue, offres),
    comptees: donneeOuManque(permise, lue, offres, myBids.length >= LIGNES_AU_PLUS),
  }
}
