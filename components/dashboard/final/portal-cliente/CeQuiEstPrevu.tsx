import { Camera, FileText, MessagesSquare, TrendingUp, type LucideIcon } from 'lucide-react'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'

const CE_QUE_VERRA_LE_CLIENT: ReadonlyArray<{ icone: LucideIcon; teinte: TeinteTuile; pt: string; fr: string }> = [
  {
    icone: TrendingUp, teinte: 'y',
    pt: 'O avanço da obra e as próximas etapas do planeamento.', fr: "L'avancement du chantier et les prochaines étapes du planning.",
  },
  { icone: Camera, teinte: 'p', pt: 'As fotos de obra que decidir partilhar.', fr: 'Les photos de chantier que vous décidez de partager.' },
  {
    icone: FileText, teinte: 'b',
    pt: 'Os orçamentos, autos de medição e faturas que lhe dizem respeito.', fr: 'Les devis, situations de travaux et factures qui le concernent.',
  },
  { icone: MessagesSquare, teinte: 'g', pt: 'Uma forma simples de lhe enviar mensagens.', fr: 'Un moyen simple de vous envoyer des messages.' },
]

// Au futur : au présent, on chercherait dans la liste un bouton qui n'y est pas.
const COMMENT_CA_MARCHERA: ReadonlyArray<{ pt: string; fr: string }> = [
  { pt: 'Vai ativar o portal do cliente na lista abaixo.', fr: 'Vous activerez le portail client dans la liste ci-dessous.' },
  { pt: 'Vai enviar-lhe o convite ou copiar o link de acesso.', fr: "Vous lui enverrez l'invitation ou copierez le lien d'accès." },
  {
    pt: 'O cliente vai consultar a obra sem criar conta, no telemóvel ou no computador.',
    fr: 'Le client consultera le chantier sans créer de compte, sur mobile ou sur ordinateur.',
  },
]

/** Ce que le portail apportera une fois ouvert : rien n'en est encore proposé. */
export default function CeQuiEstPrevu({ isPt }: Readonly<{ isPt: boolean }>) {
  return (
    <div className="pt-txt">
      <article className="card">
        <h2 className="oc-h">{isPt ? 'O QUE O CLIENTE VERÁ' : 'CE QUE VERRA LE CLIENT'}</h2>
        <ul>{CE_QUE_VERRA_LE_CLIENT.map(({ icone, teinte, pt, fr }) => <li key={fr}><Tuile icone={icone} teinte={teinte} /><p>{isPt ? pt : fr}</p></li>)}</ul>
      </article>
      <article className="card">
        <h2 className="oc-h">{isPt ? 'COMO VAI FUNCIONAR' : 'COMMENT ÇA MARCHERA'}</h2>
        <ol>{COMMENT_CA_MARCHERA.map(({ pt, fr }, rang) => <li key={fr}><b className="pt-n" aria-hidden="true">{rang + 1}</b><p>{isPt ? pt : fr}</p></li>)}</ol>
      </article>
    </div>
  )
}
