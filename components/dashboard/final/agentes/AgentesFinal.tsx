'use client'

import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { PanelLeftClose, PanelLeftOpen, Send } from 'lucide-react'
import type { GroupeMenuNouveau } from '@/components/dashboard/nouveau/menu-nouveau'
import { LETTRES_D_UNE_QUESTION, useConversationAgentBtp } from '@/hooks/dashboard/useConversationAgentBtp'
import type { AgentBtp } from '@/lib/btp/agents/agents'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, type EntreeEcran } from '../commun/EcranFinal'
import { apostropheDroite } from '../commun/formats'
import { GRISE } from './CarteFixy'
import { Conversations } from './Conversations'
import type { EcranDuMenu } from './ecransCites'
import { AvatarAgent, Fil } from './Fil'
import { presenterAgent, questionTropLongue } from './textes'

interface AgentesFinalProps extends EntreeEcran {
  agent: AgentBtp
  /** Pays de la fiche de la société : les questions de Max parlent de son droit. */
  pays?: Country
  /** Menu de ce compte : ni écran fermé, ni module éteint. */
  menu: ReadonlyArray<Pick<GroupeMenuNouveau, 'entrees'>>
  /** Modules du logiciel, sous le nom que les agents leur donnent. */
  modules: ReadonlyArray<{ id: string; label: string }>
}

/** Écrans du menu, sous le nom qu'il montre puis sous l'ancien, que les agents emploient encore. Les agents n'en sont pas. */
const ecransDuMenu = (menu: AgentesFinalProps['menu'], modules: AgentesFinalProps['modules']): EcranDuMenu[] =>
  menu.flatMap(({ entrees }) => entrees).flatMap(({ id, section, libelle }) => {
    const connu = modules.find((module) => module.id === id)
    return connu ? [{ vers: section, noms: [...new Set([libelle, connu.label])].map((nom) => apostropheDroite(nom)) }] : []
  })

/** Écran des agents IA du design final : Fixy, Max Expert, Léa, Alfredo ou Tempo, une conversation à la fois. */
export default function AgentesFinal({ agent, pays, menu, modules, ...entree }: Readonly<AgentesFinalProps>) {
  const { artisan } = entree
  const isPt = useLocale() === 'pt'
  const langue = isPt ? 'pt' : 'fr'
  const idListe = useId()
  const champ = useRef<HTMLInputElement>(null)
  const [listeMasquee, setListeMasquee] = useState(false)
  const conversation = useConversationAgentBtp({ agent, langue, artisanId: artisan.id, userId: artisan.user_id || '' })
  const { fil, ouverte, poser, nouvelle, ouvrir } = conversation
  const presentation = presenterAgent(agent, langue, pays)
  const ecrans = useMemo(() => ecransDuMenu(menu, modules), [menu, modules])

  const ecrireLaSuite = () => {
    // Au doigt, le champ ouvrirait le clavier par-dessus la réponse attendue.
    if (!window.matchMedia?.('(pointer: coarse)').matches) champ.current?.focus({ preventScroll: true })
  }
  const demander = (question: string) => { if (poser(question)) ecrireLaSuite() }

  return (
    <EcranFinal vue={agent}>
      <div className="agt-page">
        {!listeMasquee && <Conversations id={idListe} fil={fil} ouverte={ouverte} ouvrir={ouvrir} nouvelle={() => { nouvelle(); ecrireLaSuite() }} isPt={isPt} />}
        <section className="card agt-main" style={listeMasquee ? TOUTE_LA_LARGEUR : undefined} aria-label={presentation.nom}>
          <header className="agt-head">
            <AvatarAgent agent={agent} />
            <div>
              <div className="agt-nm"><h1>{presentation.nom}</h1><span className="agt-ia">IA</span></div>
              <p className="sub">{presentation.titre}</p>
            </div>
            <BoutonDeLaListe idListe={idListe} masquee={listeMasquee} basculer={() => setListeMasquee(!listeMasquee)} isPt={isPt} />
          </header>
          {/* Neuf pour chaque agent : l'arrivée du nouvel écran joue déjà la sienne, le fil n'en ajoute pas une seconde. */}
          <Fil key={agent} {...entree} agent={agent} conversation={ouverte} presentation={presentation} ecrans={ecrans} poser={demander}
            corriger={conversation.corriger} confirmer={conversation.confirmer} ignorer={conversation.ignorer} isPt={isPt} />
          <Question conversation={conversation} champ={champ} isPt={isPt} />
        </section>
      </div>
    </EcranFinal>
  )
}

/** Sans la liste, la conversation prend les deux colonnes. */
const TOUTE_LA_LARGEUR = { gridColumn: '1 / -1' }

function BoutonDeLaListe({ idListe, masquee, basculer, isPt }: Readonly<{ idListe: string; masquee: boolean; basculer: () => void; isPt: boolean }>) {
  const Icone = masquee ? PanelLeftOpen : PanelLeftClose
  const [afficher, masquer] = isPt ? ['Mostrar as conversas', 'Ocultar as conversas'] : ['Afficher les conversations', 'Masquer les conversations']
  const nom = masquee ? afficher : masquer
  return (
    <button type="button" className="btn ax-btn" title={nom} aria-label={nom} aria-expanded={!masquee} aria-controls={masquee ? undefined : idListe} onClick={basculer}>
      <Icone className="i" aria-hidden="true" />
    </button>
  )
}

interface QuestionProps {
  conversation: ReturnType<typeof useConversationAgentBtp>
  champ: React.RefObject<HTMLInputElement | null>
  isPt: boolean
}

/** Où l'on écrit. La question reste dans le champ tant qu'elle n'est pas partie. */
function Question({ conversation: { fil, ouverte, poser, ecrire }, champ, isPt }: Readonly<QuestionProps>) {
  const idErreur = useId()
  const lettres = fil.brouillon.trim().length
  const tropLongue = lettres > LETTRES_D_UNE_QUESTION
  const ferme = tropLongue || ouverte.messages.some(({ enAttente }) => enAttente)
  const envoyer = (e: FormEvent) => {
    e.preventDefault()
    if (poser(fil.brouillon)) ecrire('')
    if (!lettres) champ.current?.focus()
  }
  return (
    <>
      {tropLongue && <p className="agt-err" id={idErreur} role="alert" style={AU_DESSUS_DU_CHAMP}>{questionTropLongue(lettres, isPt)}</p>}
      <form className="agt-in" onSubmit={envoyer}>
        <input
          id="ag-txt" type="text" placeholder={isPt ? 'Faça uma pergunta…' : 'Posez une question…'} autoComplete="off" aria-label={isPt ? 'Pergunta' : 'Question'}
          aria-invalid={tropLongue || undefined} aria-describedby={tropLongue ? idErreur : undefined}
          ref={champ} value={fil.brouillon} onChange={(e) => ecrire(e.target.value)}
        />
        <button className="btn btn-y" type="submit" aria-disabled={ferme} style={ferme ? GRISE : undefined}><Send className="i" aria-hidden="true" />{isPt ? 'Enviar' : 'Envoyer'}</button>
      </form>
    </>
  )
}

/** Aligné sur le champ, dont la rangée a la même marge. */
const AU_DESSUS_DU_CHAMP = { padding: '0 16px 8px' }
