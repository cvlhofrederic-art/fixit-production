'use client'

import { useMemo, useState } from 'react'
import { Plus, Ruler } from 'lucide-react'
import { useSituations } from '@/hooks/dashboard/useSituations'
import { bilanDesSituations, situationsParChantier } from '@/lib/btp/situations'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { donneeOuManque, estManque, phraseDuManque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import { DetailSituation } from './DetailSituation'
import { IndicateursSituations } from './IndicateursSituations'
import { ListeDesSituations } from './ListeDesSituations'
import NouvelleSituation, { SAISIE_VIDE } from './NouvelleSituation'

/** Au-dessus, la liste et le détail sont ouverts ensemble dès l'arrivée ; en dessous, l'écran commence par la liste. */
const LARGEUR_DETAIL_OUVERT = 1000

/** Écran Situations de travaux du design final : ce qui est facturé à l'avancement, chantier par chantier. */
export default function SituationsFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { enLecture: obrasEnLecture, ...chantiers } = useObras({ artisan, droits })
  const ecran = useSituations({ userId: artisan.id, authUserId: artisan.user_id, relireAvantEcriture: true })
  const patienceEpuisee = usePatienceEpuisee()
  const [creation, setCreation] = useState(false)
  const [saisie, setSaisie] = useState(SAISIE_VIDE)
  const [arrivee, setArrivee] = useState(true)

  const { situations, ouverte, ouvrir } = ecran
  const { obras, numeros } = chantiers
  const parChantier = useMemo(() => {
    // La situation ouverte porte déjà un changement enregistré que la liste, si sa relecture a échoué, n'a pas encore.
    // Elle y garde sa place : deux chantiers mesurés le même jour s'échangeraient sinon à chaque appui.
    const aJour = situations.map((situation) => (situation.id === ouverte?.id ? ouverte : situation))
    if (ouverte && !aJour.includes(ouverte)) aJour.unshift(ouverte)
    return situationsParChantier(aJour, new Map(obras.map((obra) => [obra.id, obra])))
  }, [situations, ouverte, obras])

  const modifiable = droits.modifie('situations')
  // Une liste coupée se montre quand même ; ce sont ses totaux qui seraient faux.
  const liste = donneeOuManque(modifiable, ecran.lue, parChantier)
  const pret = patienceEpuisee || !(ecran.enLecture || obrasEnLecture)
  const montrer = (id: string) => {
    // Celle déjà ouverte peut être plus à jour que la liste, ou ne pas y être encore.
    if (id !== ouverte?.id) ouvrir(situations.find((situation) => situation.id === id) ?? null)
  }
  if (arrivee && pret && ecran.lue) {
    setArrivee(false)
    const recente = parChantier[0]?.situations[0]
    if (recente && window.innerWidth > LARGEUR_DETAIL_OUVERT) montrer(recente.id)
  }
  const chantierOuvert = parChantier.find((chantier) => chantier.situations.some(({ id }) => id === ouverte?.id))

  const contenu = () => {
    if (estManque(liste)) {
      return (
        <>
          <IndicateursSituations bilan={liste} numeros={numeros} />
          <div className="card"><p className="vazio">{phraseDuManque(liste, isPt)}</p></div>
        </>
      )
    }
    return (
      <>
        {liste.length > 0 && <IndicateursSituations bilan={ecran.coupee ? 'incomplète' : bilanDesSituations(liste)} numeros={numeros} />}
        <div className="am-wrap">
          <ListeDesSituations
            chantiers={liste} numeros={numeros} coupee={ecran.coupee} ouverte={ouverte?.id}
            onOuvrir={montrer}
          />
          <div className="am-side">
            {ouverte && chantierOuvert ? (
              <DetailSituation
                key={ouverte.id} chantier={chantierOuvert} id={ouverte.id} numero={numeros.get(chantierOuvert.obra)} coupee={ecran.coupee} modifiable={modifiable}
                changerEtape={ecran.changerEtape} ajouterPoste={ecran.ajouterPoste}
              />
            ) : <EtatVide carte icone={Ruler} titre={isPt ? 'Selecione um auto de medição' : 'Sélectionnez une situation de travaux'} />}
          </div>
        </div>
      </>
    )
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Autos de medição' : 'Situations de travaux'}
        sousTitre={isPt ? 'Faturação progressiva pelo avanço dos trabalhos' : "Facturation progressive à l'avancement des travaux"}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        // Une situation se crée sur un chantier : sans accès aux chantiers, la fenêtre ne pourrait pas aboutir.
        actions={modifiable && droits.ouvre('chantiers') && (
          <button type="button" className="btn btn-y" onClick={() => setCreation(true)}>
            <Plus className="i" aria-hidden="true" />{isPt ? 'Novo auto de medição' : 'Nouvelle situation de travaux'}
          </button>
        )}
      />
      {pret ? contenu() : <EnLecture />}
      {creation && <NouvelleSituation chantiers={chantiers} saisie={saisie} setSaisie={setSaisie} creer={ecran.creer} fermer={() => setCreation(false)} />}
    </EcranFinal>
  )
}
