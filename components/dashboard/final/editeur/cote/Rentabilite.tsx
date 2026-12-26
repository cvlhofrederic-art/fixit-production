import { TrendingUp } from 'lucide-react'
import { Tuile } from '../../commun/Etiquettes'
import { useCadre } from '../cadre'
import { mot } from '../chiffres'
import { lignesAAnalyser } from '../FenetreDeRentabilite'
import { Carte } from './Carte'

/** Analyse de rentabilité du logiciel, à la demande : ses coûts viennent de l'équipe et des charges, pas du document. */
export function Rentabilite() {
  const { ed } = useCadre()
  const isPt = ed.locale === 'pt'
  const devis = ed.docType === 'devis'
  const titre = devis ? mot(isPt, 'Rentabilidade do orçamento', 'Rentabilité du devis') : mot(isPt, 'Rentabilidade da fatura', 'Rentabilité de la facture')
  const pret = lignesAAnalyser(ed).length > 0
  return (
    <Carte icone={TrendingUp} titre={titre}>
      <div className="rt-v">
        <Tuile icone={TrendingUp} teinte="m" grande />
        <p>
          {pret
            ? mot(isPt, "A análise só considera a mão de obra, nas linhas com preço.", "L'analyse ne prend que la main-d'œuvre, dans les lignes chiffrées.")
            : mot(isPt, 'Junte uma linha de mão de obra com preço para analisar a rentabilidade.', "Ajoutez une ligne de main-d'œuvre chiffrée pour analyser la rentabilité.")}
        </p>
      </div>
      {pret && (
        <button type="button" className="btn btn-sm" style={{ marginTop: 12 }} onClick={() => ed.setShowRentaModal(true)}>
          <TrendingUp className="i" aria-hidden="true" />{isPt ? 'Analisar a rentabilidade' : 'Analyser la rentabilité'}
        </button>
      )}
    </Carte>
  )
}
