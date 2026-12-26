'use client'

import { useMemo, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { toast } from 'sonner'
import type { DecisionRecrutement } from '@/hooks/dashboard/useRecrutement'
import { useTelephonesPublics } from '@/hooks/dashboard/useTelephonesPublics'
import { useLocale } from '@/lib/i18n/context'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import { estVisible, peutSAttribuer, type CandidatLu, type OffreLue } from '@/lib/marches/offres-publiees'
import { couperUnMotLong } from '../commun/classes'
import { EnLecture } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { Fenetre } from '../commun/Fenetre'
import { rendreLeFocus } from '../commun/focus'
import { ABSENT, compte } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { deNom } from '../comptes/lignes'
import { CarteCandidat } from './CarteCandidat'
import { budgetEnMots, nomDeLEcran, nomDuCandidat, nomDuMetier } from './textes'

interface CandidaturesDeLOffreProps {
  offre: OffreLue
  /** `undefined` : pas encore lues. */
  candidats: readonly CandidatLu[] | Manque | undefined
  /** Candidats dont la réponse est en route. */
  enCours: ReadonlySet<string>
  /**
   * Enregistre la réponse ; rend la phrase du serveur s'il la refuse, `undefined` si une réponse est déjà en route.
   * Absent : ce compte ne répond pas.
   */
  repondre?: (candidat: CandidatLu, decision: DecisionRecrutement) => Promise<string | null | undefined>
}

/** Une annonce et ceux qui y répondent. */
export function CandidaturesDeLOffre(props: Readonly<CandidaturesDeLOffreProps>) {
  const { offre } = props
  const isPt = useLocale() === 'pt'
  const resume = resumeDe(offre, isPt)
  return (
    <>
      <div className="rc-sh">
        <div>
          <h2 className="ia-t" style={couperUnMotLong(offre.titre)}>{offre.titre || ABSENT}</h2>
          <p className="cap" style={couperUnMotLong(resume)}>{resume}</p>
        </div>
      </div>
      {contenu(props, isPt)}
    </>
  )
}

function resumeDe(offre: OffreLue, isPt: boolean): string {
  const { metier, ville, recues, personnes } = offre
  return [
    nomDuMetier(metier, isPt), ville, budgetEnMots(offre, isPt), compte(recues, isPt ? 'candidatura' : 'candidature', isPt ? 'candidaturas' : 'candidatures', isPt),
    personnes !== null && compte(personnes, isPt ? 'profissional pretendido' : 'professionnel souhaité', isPt ? 'profissionais pretendidos' : 'professionnels souhaités', isPt),
  ].filter(Boolean).join(' · ')
}

function contenu({ offre, candidats, enCours, repondre }: CandidaturesDeLOffreProps, isPt: boolean) {
  if (candidats === undefined) return <EnLecture />
  if (estManque(candidats)) return <div className="card"><p className="vazio">{phraseDuManque(candidats, isPt)}</p></div>
  if (candidats.length === 0) return <div className="rc-grid"><EtatVide carte titre={isPt ? 'Ainda sem candidaturas para esta oferta' : 'Pas encore de candidatures pour cette offre'} /></div>
  return <Candidats offre={offre} candidats={candidats} enCours={enCours} repondre={repondre} />
}

function Candidats({ offre, candidats, enCours, repondre }: Readonly<CandidaturesDeLOffreProps & { candidats: readonly CandidatLu[] }>) {
  const isPt = useLocale() === 'pt'
  const telephones = useTelephonesPublics(useMemo(() => candidats.map(({ ficheId }) => ficheId), [candidats]))
  const [choisiId, setChoisiId] = useState('')
  const attribuable = peutSAttribuer(offre, candidats)
  // Une relecture peut arriver fenêtre ouverte : on n'accepte ni un second candidat, ni celui qui s'est retiré.
  const choisi = attribuable && candidats.find(({ id, statut }) => id === choisiId && statut === 'attente')
  const refuser = async (candidat: CandidatLu, bouton: HTMLButtonElement, envoyer: NonNullable<typeof repondre>) => {
    const refus = await envoyer(candidat, 'rejected')
    if (refus === undefined) return
    if (refus !== null) {
      toast.error(erreurDeLaBourse(refus, isPt))
      // Grisé pendant l'envoi, le bouton a perdu le focus.
      requestAnimationFrame(() => { if (document.activeElement === document.body) rendreLeFocus(bouton) })
      return
    }
    const nom = nomDuCandidat(candidat, isPt)
    toast.success(isPt ? `Candidatura de ${nom} recusada` : `Candidature ${deNom(nom)} refusée`)
    // Les boutons de la carte sont partis.
    requestAnimationFrame(() => rendreLeFocus(null))
  }
  return (
    <div className="rc-grid">
      {candidats.map((candidat) => (
        <CarteCandidat
          key={candidat.id} candidat={candidat} telephone={telephones.get(candidat.ficheId)} enCours={enCours.has(candidat.id)}
          accepter={repondre && attribuable ? () => setChoisiId(candidat.id) : undefined}
          refuser={repondre && ((bouton) => void refuser(candidat, bouton, repondre))}
        />
      ))}
      {choisi && repondre && <ConfirmerLeChoix candidat={choisi} enBourse={estVisible(offre)} accepter={() => repondre(choisi, 'accepted')} fermer={() => setChoisiId('')} />}
    </div>
  )
}

interface ConfirmerLeChoixProps {
  candidat: CandidatLu
  /** L'annonce se voit encore dans la Bourse : elle va la quitter. */
  enBourse: boolean
  accepter: () => Promise<string | null | undefined>
  fermer: () => void
}

/** Accepter attribue la mission, et rien dans le logiciel ne permet de revenir en arrière : à dire avant. */
function ConfirmerLeChoix({ candidat, enBourse, accepter, fermer }: Readonly<ConfirmerLeChoixProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<string>()
  const nom = nomDuCandidat(candidat, isPt)
  const sortie = isPt ? ' e o anúncio sai da Bolsa de oportunidades' : " et l'annonce quitte la Bourse d'opportunités"
  const suite = enBourse ? sortie : ''
  const valider = async () => {
    const refus = await accepter()
    if (refus === undefined) return
    if (refus !== null) {
      setErreur(erreurDeLaBourse(refus, isPt))
      return
    }
    toast.success(isPt ? `Candidatura de ${nom} aceite` : `Candidature ${deNom(nom)} acceptée`)
    fermer()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Aceitar a candidatura' : 'Accepter la candidature'} icone={CircleCheck} couleur="g"
      action={isPt ? 'Aceitar' : 'Accepter'} avecAnnuler erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p" style={couperUnMotLong(nom)}>
        {isPt ? `A missão é adjudicada a ${nom}${suite}. Esta escolha é definitiva.` : `La mission est attribuée à ${nom}${suite}. Ce choix est définitif.`}
      </p>
    </Fenetre>
  )
}
