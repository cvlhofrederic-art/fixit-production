'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useDemandesDePrix, type RefusDeDemande } from '@/hooks/dashboard/useDemandesDePrix'
import { bilanDesDemandes, lireDemandes, type OffreLue } from '@/lib/btp/bilan-demandes-de-prix'
import type { Decision } from '@/lib/btp/demandes-de-prix'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { phraseDuManque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useRetourFerme } from '../commun/useRetourFerme'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { annoncerLaDecision, annoncerLEnvoi } from './annonces'
import { Comparatif } from './Comparatif'
import { DetailDeLaDemande } from './DetailDeLaDemande'
import { IndicateursRfq } from './IndicateursRfq'
import { ListeDesDemandes, type Retour } from './ListeDesDemandes'
import NouvelleDemande from './NouvelleDemande'
import { dire, ENVOI_PRECEDENT, estIncertain, raisonDeLEchec, raisonDuRefus } from './textes'

/** Le serveur ne rend pas plus de lignes que cela : des totaux faits sur une liste coupée seraient faux. */
const DEMANDES_AU_PLUS = 1000

/** Écran Devis fournisseurs du design final : les demandes de prix, puis le détail de celle qu'on ouvre. */
export default function RfqFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const { demandes, enLecture, lue, echecDeLecture, relire, envoyer, decider, enDecision, ...redaction } = useDemandesDePrix({ pays })
  const pret = useUneFoisVrai(usePatienceEpuisee() || !enLecture)
  const [creation, setCreation] = useState(false)
  const [ouverteId, setOuverteId] = useState<string | null>(null)
  const [retour, setRetour] = useState<Retour | null>(null)
  // Ce que l'écran montre quand le serveur répond : la fenêtre a pu être rouverte, ou l'écran quitté par le Retour du navigateur.
  const fenetreOuverte = useRef(false)
  const montrerLaFenetre = (ouverte: boolean) => {
    fenetreOuverte.current = ouverte
    setCreation(ouverte)
  }
  const quitte = useRef(false)
  useEffect(() => {
    quitte.current = false
    return () => { quitte.current = true }
  }, [])

  const lues = useMemo(() => lireDemandes(demandes), [demandes])
  const bilan = useMemo(() => bilanDesDemandes(lues), [lues])
  const ouverte = lues.find(({ id }) => id === ouverteId)
  const fermer = () => {
    if (!ouverteId) return
    setRetour((depart) => ({ id: ouverteId, hauteur: depart?.id === ouverteId ? depart.hauteur : 0 }))
    setOuverteId(null)
  }
  useRetourFerme(ouverte !== undefined, fermer)
  const modifiable = droits.modifie('rfq_btp')

  /** Pourquoi le geste a échoué. Sans réponse sûre, la liste est relue : elle seule dira ce qui a été enregistré. */
  const expliquer = (refus: RefusDeDemande, geste: 'envoi' | 'decision'): string => {
    if (estIncertain(refus) || refus.statut === 404 || refus.statut === 409) void relire()
    return raisonDuRefus(refus, geste, isPt)
  }
  const envoyerLaDemande = async (): Promise<string | undefined> => {
    let nouvelle: string | undefined
    const echec = await envoyer((reponse) => {
      nouvelle = reponse.rfq?.id
      annoncerLEnvoi(reponse, isPt)
      montrerLaFenetre(false)
    })
    if (echec === 'en cours') return dire(ENVOI_PRECEDENT, isPt)
    if (echec) {
      const raison = expliquer(echec === 'sans session' ? { statut: 401 } : echec, 'envoi')
      // Plus de fenêtre pour la montrer : sans ce message, on croirait la demande partie.
      if (quitte.current) toast.error(raison)
      return raison
    }
    // Sauf si, pendant la relecture, on a ouvert une autre demande ou commencé la suivante.
    if (!fenetreOuverte.current) setOuverteId((actuelle) => actuelle ?? nouvelle ?? null)
    return undefined
  }
  const deciderDeLOffre = async (offre: OffreLue, decision: Decision) => {
    const echec = await decider(offre.id, decision, () => annoncerLaDecision(offre, decision, ouverte?.offres.length === 1, isPt))
    if (echec && echec !== 'en cours') toast.error(expliquer(echec, 'decision'))
  }

  if (ouverte) {
    return (
      <DetailDeLaDemande
        key={ouverte.id} demande={ouverte} retour={fermer} rubrique={rubrique} aller={aller} modifiable={modifiable} enDecision={enDecision}
        decider={(offre, decision) => void deciderDeLOffre(offre, decision)}
      />
    )
  }
  const contenu = () => (
    <>
      {!lue && <IndicateursRfq bilan="non lue" />}
      {lue && lues.length > 0 && <IndicateursRfq bilan={demandes.length < DEMANDES_AU_PLUS ? bilan : 'incomplète'} />}
      {(!lue || echecDeLecture) && (
        <EtatVide carte titre={lue ? phraseDeLaRelecture(isPt) : phraseDuManque('non lue', isPt)} phrase={raisonDeLEchec(echecDeLecture, isPt)}>
          {/* Une première lecture sans réponse ne grise pas le bouton : il ne servirait plus à rien. */}
          <button type="button" className="btn btn-y" disabled={enLecture && echecDeLecture !== null} onClick={() => void relire()}>
            <RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}
          </button>
        </EtatVide>
      )}
      {lue && <ListeDesDemandes demandes={lues} retour={retour} onOuvrir={(id, hauteur) => { setRetour({ id, hauteur }); setOuverteId(id) }} />}
      {lue && <Comparatif comparees={bilan.comparees} />}
    </>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Orçamentos de fornecedores (pedidos de cotação)' : 'Devis fournisseurs (demandes de prix)'} rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={modifiable && (
          <button type="button" className="btn btn-y" onClick={() => montrerLaFenetre(true)}>
            <Plus className="i" aria-hidden="true" />{isPt ? 'Novo pedido de cotação' : 'Nouvelle demande de prix'}
          </button>
        )}
      />
      {pret ? contenu() : <EnLecture />}
      {creation && <NouvelleDemande {...redaction} pays={pays} envoyer={envoyerLaDemande} fermer={() => montrerLaFenetre(false)} />}
    </EcranFinal>
  )
}

const phraseDeLaRelecture = (isPt: boolean) => (isPt ? 'A lista pode não estar atualizada.' : "La liste n'est peut-être plus à jour.")
