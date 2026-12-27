import type { ReactNode } from 'react'
import { ArrowRight, Copy } from 'lucide-react'
import type { AgentBtp } from '@/lib/btp/agents/agents'
import { apostropheDroite } from '../commun/formats'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { BoutonAction } from '../commun/Etiquettes'
import { copier } from './copier'
import { ecransCites, type EcranDuMenu } from './ecransCites'
import { lireReponse, texteACopier, type Morceau } from './reponse'
import { Lignes, tientEnUnParagraphe, TexteDeLAgent } from './TexteDeLAgent'

interface ReponseProps {
  agent: AgentBtp
  texte: string
  /** Écrans que ce compte ouvre, seuls proposés sous la réponse. */
  ecrans: readonly EcranDuMenu[]
  aller: Aller
  isPt: boolean
  /** Carte de Fixy, avant le bouton de copie. */
  children?: ReactNode
}

/** Une réponse : son texte, ce qui se copie à part, les écrans qu'elle cite, et la note fixe de Léa. */
export function Reponse({ agent, texte, ecrans, aller, isPt, children }: Readonly<ReponseProps>) {
  const morceaux = lireReponse(apostropheDroite(texte), agent === 'max')
  // L'avertissement qui finit la réponse reste en dernier, sous les boutons.
  const finale = morceaux.findIndex(({ genre }, i) => genre === 'à vérifier' && i === morceaux.length - 1)
  const corps = finale < 0 ? morceaux : morceaux.slice(0, finale)
  const copieAPart = morceaux.some(({ genre }) => genre === 'e-mail' || genre === 'document')
  return (
    <>
      {corps.map((morceau, i) => <MorceauDeReponse key={`${i}-${morceau.genre}`} morceau={morceau} isPt={isPt} />)}
      {ecransCites(texte, ecrans).map(({ vers, noms }) => (
        <LienEcran key={vers} className="agt-go" vers={vers} aller={aller}><ArrowRight className="i" aria-hidden="true" />{noms[0]}</LienEcran>
      ))}
      {finale >= 0 && <MorceauDeReponse morceau={morceaux[finale]} isPt={isPt} />}
      {agent === 'lea' && <NoteDeLea isPt={isPt} />}
      {children}
      {!copieAPart && (
        <div className="agt-cb">
          <BoutonAction icone={Copy} libelle={isPt ? 'Copiar a resposta' : 'Copier la réponse'} onClick={() => { void copier(morceaux.map(texteDuMorceau).join('\n\n'), isPt) }} />
        </div>
      )}
    </>
  )
}

const texteDuMorceau = (morceau: Morceau): string => texteACopier(morceau)

function MorceauDeReponse({ morceau, isPt }: Readonly<{ morceau: Morceau; isPt: boolean }>): ReactNode {
  const bouton = (
    <button type="button" className="btn btn-sm" onClick={() => { void copier(texteACopier(morceau), isPt) }}>
      <Copy className="i" aria-hidden="true" />{isPt ? 'Copiar' : 'Copier'}
    </button>
  )
  switch (morceau.genre) {
    case 'texte': return <TexteDeLAgent texte={morceau.texte} isPt={isPt} />
    case 'à vérifier': return tientEnUnParagraphe(morceau.texte)
      ? <p className="agt-ver"><b>{morceau.mot}</b> · <Lignes lignes={morceau.texte.split('\n')} /></p>
      : <div className="agt-ver"><b>{morceau.mot}</b><TexteDeLAgent texte={morceau.texte} isPt={isPt} /></div>
    case 'e-mail': return (
      <div className="agt-mail">
        <p className="agt-ass"><b>{morceau.objet}</b></p>
        <pre>{morceau.corps}</pre>
        {bouton}
      </div>
    )
    case 'document': return (
      <div className="agt-doc">
        <div className="agt-doc-h"><b>{morceau.titre || (isPt ? 'Documento' : 'Document')}</b>{bouton}</div>
        <pre>{morceau.corps}</pre>
      </div>
    )
  }
}

/** Écrite par l'écran, pas par l'IA : elle est là même quand Léa l'oublie. */
function NoteDeLea({ isPt }: Readonly<{ isPt: boolean }>) {
  return (
    <p className="agt-ver">
      <b>{isPt ? 'Nota' : 'Note'}</b> · {isPt ? 'valide estes números com o seu contabilista certificado.' : 'validez ces chiffres avec votre expert-comptable.'}
    </p>
  )
}
