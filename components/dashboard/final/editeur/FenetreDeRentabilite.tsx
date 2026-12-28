import { useEffect, useRef, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { useAnalyseRentabilite, type AnalyseRentabilite, type ReglagesLus } from '@/hooks/dashboard/useAnalyseRentabilite'
import { lignesApresRemiseGlobale } from '@/lib/remise-commerciale'
import { Fenetre } from '../commun/Fenetre'
import { Note } from '../equipes/Note'
import { mot } from './chiffres'
import { Reglages } from './rentabilite/Reglages'
import { Resultat } from './rentabilite/Resultat'
import {
  direLEchec, estLisible, illisible, reglagesDeLaSociete, reglagesDeLEnvoi, refusDeLaSaisie, SAISIE_DE_DEPART, valeursLues, type ChampDeLAnalyse, type Refus, type SaisieDeLAnalyse,
} from './rentabilite/textes'

/** Main-d'œuvre chiffrée : la seule que l'analyse regarde. */
export const lignesAAnalyser = ({ lines }: Pick<EditeurDevisBtp, 'lines'>) => lines.filter(({ priceHT, qty }) => priceHT > 0 && qty > 0)

/**
 * Analyse de rentabilité du document, sur le prix vraiment facturé : la remise du total est répartie sur les lignes. Les choix
 * et le dernier résultat restent ici : fermer la fenêtre pour corriger une ligne ne les perd pas.
 */
export function FenetreDeRentabilite({ ed }: Readonly<{ ed: EditeurDevisBtp }>) {
  const { totaux, showRentaModal, paysTva, statutJuridique } = ed
  const items = lignesApresRemiseGlobale(lignesAAnalyser(ed), totaux.remise, totaux.baseRemise)
  // Le pays est celui de la fiche de la société, comme pour ses taxes ; la langue ne donne que les mots.
  const corriger = (lus: ReglagesLus | null) => reglagesDeLaSociete(lus, paysTva === 'pt' ? 'PT' : 'FR', statutJuridique)
  const analyse = useAnalyseRentabilite({ items, ouverte: showRentaModal, corriger })
  const [saisie, setSaisie] = useState(SAISIE_DE_DEPART)
  if (!showRentaModal) return null
  return <Analyse ed={ed} analyse={analyse} lignes={items.length} saisie={saisie} saisir={setSaisie} />
}

interface AnalyseProps {
  ed: EditeurDevisBtp
  analyse: AnalyseRentabilite
  lignes: number
  saisie: SaisieDeLAnalyse
  saisir: (saisie: SaisieDeLAnalyse) => void
}

function Analyse({ ed, analyse, lignes, saisie, saisir }: Readonly<AnalyseProps>) {
  const isPt = ed.locale === 'pt'
  const [refus, setRefus] = useState<Refus | null>(null)
  const [arrivees, setArrivees] = useState(0)
  const cible = useRef<HTMLElement>(null)
  const lues = valeursLues(analyse)
  const reglages = reglagesDeLEnvoi(saisie, lues)
  const resultat = estLisible(analyse.result) ? analyse.result : null
  const aJour = resultat !== null && analyse.estAJour(reglages)

  // Le résultat vient d'arriver : il se montre en haut de la fenêtre et prend le clavier, sans faire défiler la page.
  useEffect(() => {
    const zone = cible.current?.closest('.dlg-b')
    if (arrivees === 0 || !cible.current || !zone) return
    cible.current.focus({ preventScroll: true })
    zone.scrollTop += cible.current.getBoundingClientRect().top - zone.getBoundingClientRect().top
  }, [arrivees])

  const changer = (champ: ChampDeLAnalyse, texte: string) => {
    setRefus(null)
    saisir({ ...saisie, [champ]: texte })
  }
  const valider = async () => {
    const manque = refusDeLaSaisie(saisie, lues, analyse, lignes, isPt)
    setRefus(manque)
    if (manque) return
    const reponse = await analyse.analyser(reglages)
    if (!reponse.ok) setRefus({ message: direLEchec(reponse, isPt), champs: [] })
    else if (estLisible(reponse.resultat)) setArrivees((n) => n + 1)
    else setRefus({ message: illisible(isPt), champs: [] })
  }
  const titre = ed.docType === 'devis' ? mot(isPt, 'Rentabilidade do orçamento', 'Rentabilité du devis') : mot(isPt, 'Rentabilidade da fatura', 'Rentabilité de la facture')
  const editeur = ed.docType === 'devis' ? mot(isPt, 'Orçamento', 'Devis') : mot(isPt, 'Fatura', 'Facture')
  return (
    <Fenetre
      icone={TrendingUp} couleur="y" ecran={editeur} titre={titre} large action={resultat ? mot(isPt, 'Analisar de novo', 'Analyser de nouveau') : mot(isPt, 'Analisar', 'Analyser')}
      erreur={refus?.message} fermer={() => ed.setShowRentaModal(false)} valider={valider}
    >
      <div className="dlg-fields">
        <Reglages analyse={analyse} lues={lues} saisie={saisie} changer={changer} refus={refus} corriger={() => setRefus(null)} isPt={isPt} />
        {resultat && !aJour && (
          <Note alerte>
            {mot(isPt, 'As escolhas ou o documento mudaram desde a análise: analise de novo.', "Vos choix ou le document ont changé depuis l'analyse : analysez de nouveau.")}
          </Note>
        )}
        {resultat && aJour && <Resultat ed={ed} resultat={resultat} jours={reglages.joursChantier} cible={cible} />}
      </div>
    </Fenetre>
  )
}
