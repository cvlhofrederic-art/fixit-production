'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { useCandidaturesRecues } from '@/hooks/dashboard/useCandidaturesRecues'
import { useRecrutement, type DecisionRecrutement } from '@/hooks/dashboard/useRecrutement'
import { cleDate } from '@/lib/agenda/dates'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { avecCandidatures, bilanDesCandidats, bilanDesOffres, lireCandidats, lireOffres, type BilanCandidats, type CandidatLu, type OffreLue } from '@/lib/marches/offres-publiees'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { Onglets, type Choix } from '../commun/Onglets'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { CandidaturesDeLOffre } from './CandidaturesDeLOffre'
import { CarteOffre } from './CarteOffre'
import { FormulaireOffre } from './FormulaireOffre'
import { IndicateursRecrutement } from './IndicateursRecrutement'
import { offreVide, type OffreEnSaisie } from './saisie'
import { nomDeLEcran, publierUneOffre } from './textes'
import { useEnvois } from './useEnvois'

type Onglet = 'annonces' | 'publier' | 'candidatures'

/** Clé de l'envoi d'une annonce ; celle d'une réponse est le candidat. */
const PUBLICATION = 'publication'

/** Écran Recruter des sous-traitants du design final : les annonces de la société, leurs candidats et la publication. */
export default function RecrutarFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const recrutement = useRecrutement({ artisan, isPt })
  const { offres, candidatsDe, candidats, lireCandidatures, marquer, enLecture } = useOffresLues(recrutement, isPt)
  const patienceEpuisee = usePatienceEpuisee()
  const pret = useUneFoisVrai(patienceEpuisee || (recrutement.lecture !== 'en-cours' && !enLecture))
  const [demande, setDemande] = useState<Onglet>('annonces')
  const [choisieId, setChoisieId] = useState('')
  // Une saisie quittée sans publier se retrouve au retour.
  const [saisie, setSaisie] = useState<OffreEnSaisie>(offreVide)
  const { enCours, envoyer } = useEnvois()

  const modifiable = droits.modifie('sous_traitance_offres')
  const choisie = offres.find(({ id }) => id === choisieId)
  // Une annonce qui n'est plus dans la liste relue ne laisse pas un onglet vide.
  const onglet = demande === 'candidatures' && !choisie ? 'annonces' : demande
  const voir = (offre: OffreLue) => {
    setChoisieId(offre.id)
    setDemande('candidatures')
    void lireCandidatures(offre.id)
    suivreLOnglet()
  }
  const publiee = async (envoyee: OffreEnSaisie) => {
    toast.success(isPt ? 'Anúncio publicado' : 'Annonce publiée')
    // Ce qui a été tapé pendant l'envoi est une autre annonce : elle reste.
    setSaisie((avant) => (avant === envoyee ? offreVide() : avant))
    setDemande((actuel) => (actuel === 'publier' ? 'annonces' : actuel))
    suivreLOnglet()
    if (await recrutement.loadOffers()) return
    toast.warning(isPt ? 'A lista não foi atualizada: volte a abrir o ecrã para ver o novo anúncio.' : "La liste n'a pas été relue : rouvrez l'écran pour voir la nouvelle annonce.")
  }
  const repondre = ({ id }: CandidatLu, decision: DecisionRecrutement) => envoyer(id, async () => {
    const refus = await recrutement.repondre(choisieId, id, decision)
    if (refus === null) {
      marquer(choisieId, id, decision)
      if (decision === 'accepted') recrutement.attribuer(choisieId)
      void recrutement.loadOffers()
    }
    return refus
  })

  const contenu = (): ReactNode => {
    if (onglet === 'annonces') return <Annonces offres={offres} lue={recrutement.lecture === 'ok'} voir={voir} />
    if (onglet === 'candidatures') return choisie && <CandidaturesDeLOffre key={choisie.id} offre={choisie} candidats={candidatsDe(choisie.id)} enCours={enCours} repondre={modifiable ? repondre : undefined} />
    if (!modifiable) return <EtatVide carte titre={isPt ? 'Consulta em modo de leitura' : 'Consultation en lecture seule'} />
    return (
      <FormulaireOffre
        saisie={saisie} setSaisie={setSaisie} enCours={enCours.has(PUBLICATION)} publier={(offre) => envoyer(PUBLICATION, () => recrutement.publier(offre, pays))} publiee={(envoyee) => void publiee(envoyee)}
        annuler={() => { setDemande('annonces'); suivreLOnglet() }} pays={pays}
      />
    )
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={nomDeLEcran(isPt)} sousTitre={isPt ? 'Publique missões e encontre subempreiteiros qualificados' : 'Publiez des missions et trouvez des sous-traitants qualifiés'}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={modifiable && (
          <button type="button" className="btn btn-y" onClick={() => setDemande('publier')}><Plus className="i" aria-hidden="true" />{publierUneOffre(isPt)}</button>
        )}
      />
      {pret && onglet === 'annonces' && offres.length > 0 && <IndicateursRecrutement bilan={bilanDesOffres(offres)} candidats={candidats} />}
      <Onglets genre="ecran" libelle={isPt ? 'Separadores' : 'Onglets'} choix={ongletsDe(recrutement.lecture === 'ok' ? offres.length : undefined, choisie, isPt)} actif={onglet} onChoisir={setDemande} />
      {pret ? contenu() : <EnLecture />}
    </EcranFinal>
  )
}

/** Le bouton qui vient de changer d'onglet a disparu avec son contenu : le focus va à l'onglet ouvert, et l'écran repart du haut. */
function suivreLOnglet(): void {
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return
    const onglet = document.querySelector<HTMLElement>('.vfx-main .se-tabs .on')
    onglet?.focus({ preventScroll: true })
    // Seule la zone de l'écran défile : la page derrière elle ne bouge pas.
    const zone = onglet?.closest('.v5-ct')
    if (zone) zone.scrollTop = 0
  })
}

/** Au-delà, le titre de l'annonce est coupé dans son onglet. */
const LETTRES_DE_L_ONGLET = 28

/** `nombre` absent : annonces pas lues, ce n'est pas zéro. */
function ongletsDe(nombre: number | undefined, choisie: OffreLue | undefined, isPt: boolean): Choix<Onglet>[] {
  const candidatures = isPt ? 'Candidaturas' : 'Candidatures'
  const titre = choisie?.titre ?? ''
  const aChoisir = isPt ? 'Escolha um anúncio' : 'Choisissez une annonce'
  const court = titre.length > LETTRES_DE_L_ONGLET ? `${titre.slice(0, LETTRES_DE_L_ONGLET)}…` : titre
  return [
    { id: 'annonces', libelle: <>{isPt ? 'Os meus anúncios' : 'Mes annonces'}{nombre !== undefined && <span className="cnt">{nombre}</span>}</> },
    { id: 'publier', libelle: publierUneOffre(isPt) },
    {
      id: 'candidatures', libelle: court ? `${candidatures} · ${court}` : candidatures,
      desactive: !choisie, titre: choisie ? undefined : aChoisir,
    },
  ]
}

interface AnnoncesProps {
  offres: readonly OffreLue[]
  lue: boolean
  voir: (offre: OffreLue) => void
}

function Annonces({ offres, lue, voir }: Readonly<AnnoncesProps>) {
  const isPt = useLocale() === 'pt'
  if (!lue) return <div className="card"><p className="vazio">{phraseDuManque('non lue', isPt)}</p></div>
  return (
    <div className="rc-grid">
      {offres.length === 0 && <EtatVide carte titre={isPt ? 'Ainda não publicou nenhuma oferta' : "Vous n'avez encore publié aucune offre"} />}
      {offres.map((offre) => <CarteOffre key={offre.id} offre={offre} voir={() => voir(offre)} />)}
    </div>
  )
}

/** Au plus autant de candidatures rendues pour une annonce : au-delà, le compteur de l'annonce en sait plus que la liste. */
const CANDIDATURES_RENDUES = 100

/** Annonces et candidats tels que l'écran les montre. */
function useOffresLues({ offers, lireCandidatures }: ReturnType<typeof useRecrutement>, isPt: boolean) {
  const aujourdhui = cleDate(new Date())
  const base = useMemo(() => lireOffres(offers, aujourdhui), [offers, aujourdhui])
  const { lues, lire, marquer, coupee, enLecture } = useCandidaturesRecues(base, lireCandidatures)
  const parOffre = useMemo(
    () => new Map([...lues].map(([id, recues]) => [id, Array.isArray(recues) ? lireCandidats(recues, isPt) : manqueDe(recues)] as const)),
    [lues, isPt],
  )
  const offres = useMemo(() => base.map((offre) => {
    const candidats = parOffre.get(offre.id)
    return Array.isArray(candidats) && candidats.length < CANDIDATURES_RENDUES ? { ...offre, recues: candidats.length } : offre
  }), [base, parOffre])
  const candidats = useMemo(() => bilanOuManque(offres, parOffre, coupee), [offres, parOffre, coupee])
  return { offres, candidats, enLecture, marquer, lireCandidatures: lire, candidatsDe: (id: string) => parOffre.get(id) }
}

const manqueDe = (lecture: 'refus' | 'echec'): Manque => (lecture === 'refus' ? 'ferme' : 'non lue')

function bilanOuManque(offres: readonly OffreLue[], parOffre: ReadonlyMap<string, CandidatLu[] | Manque>, coupee: boolean): BilanCandidats | Manque {
  if (coupee) return 'incomplète'
  const lus = avecCandidatures(offres).map((offre) => ({ offre, candidats: parOffre.get(offre.id) ?? ('non lue' as const) }))
  const manque = lus.map(({ candidats }) => candidats).find(estManque)
  return manque ?? bilanDesCandidats(lus.flatMap(({ offre, candidats }) => (estManque(candidats) ? [] : [{ offre, candidats }])))
}
