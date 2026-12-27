'use client'

import { ArrowRight, Bot, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { useGuideDemarrage, type EtatDeLEtape } from '@/hooks/dashboard/useGuideDemarrage'
import { lienDuSupport } from '@/lib/aide'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { CONTACT_EMAIL } from '@/lib/constants'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { EcranFinal, EnTeteEcran, LienEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Tuile } from '../commun/Etiquettes'
import { POINT } from '../commun/formats'
import type { EntreeFacturation } from '../commun/useFacturation'
import { etapesDuGuide } from './etapes'
import { questionsFrequentes } from './questions'

type Entree = EntreeEcran & EntreeFacturation

/** Écran Aide du design final : premiers pas, questions fréquentes et support. Il se lit sans attendre l'état des étapes. */
export default function AjudaFinal(entree: Readonly<Entree>) {
  const { artisan, droits, rubrique, aller } = entree
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const fixy = droits.ouvre('agent_fixy')
  return (
    <EcranFinal>
      <EnTeteEcran
        titre={isPt ? 'Ajuda' : 'Aide'} rubrique={rubrique} aller={aller}
        sousTitre={isPt ? 'Centro de assistência VITFIX para empresas de construção' : "Centre d'assistance VITFIX pour les entreprises du BTP"}
        actions={<DemandeDeSupport isPt={isPt} />}
      />
      <div className="aj-grid">
        <div className="aj-col">
          <Guide entree={entree} pays={pays} isPt={isPt} />
          <article className="card aj-card">
            <h2 className="oc-h">{isPt ? 'Perguntas frequentes' : 'Questions fréquentes'}</h2>
            <div className="aj-faq">
              {questionsFrequentes({ isPt, pays, fixy }).map(({ question, reponse }, rang) => (
                <details key={question} open={rang === 0}>
                  <summary>{question}</summary>
                  <p>{reponse}</p>
                </details>
              ))}
            </div>
          </article>
        </div>
        <div className="aj-col">
          <Contact fixy={fixy} aller={aller} isPt={isPt} />
        </div>
      </div>
    </EcranFinal>
  )
}

const MOTS_DES_ETATS = {
  fait: { ton: 'ok', pt: 'Feito', fr: 'Fait' },
  'à compléter': { ton: 'warn', pt: 'Por completar', fr: 'À compléter' },
} as const

/** Une étape dont l'état n'est pas connu n'en montre aucun : « à compléter » pourrait être faux. */
function EtatEcrit({ etat, isPt }: Readonly<{ etat: EtatDeLEtape; isPt: boolean }>) {
  if (etat === 'inconnu') return null
  const { ton, pt, fr } = MOTS_DES_ETATS[etat]
  return <> <span className={`st ${ton} aj-st`}>{isPt ? pt : fr}</span></>
}

function Guide({ entree, pays, isPt }: Readonly<{ entree: Entree; pays: Country; isPt: boolean }>) {
  const { droits, aller } = entree
  const etats = useGuideDemarrage(entree)
  return (
    <article className="card aj-card">
      <h2 className="oc-h">{isPt ? 'Guia de início rápido' : 'Guide de démarrage rapide'}</h2>
      <ol className="aj-passos">
        {etapesDuGuide(isPt, pays).map(({ cle, icone, teinte, titre, texte, ecran, lien }, rang) => (
          <li className="com-ic" key={cle}>
            <b className="aj-n">{rang + 1}</b>
            <Tuile icone={icone} teinte={teinte} />
            <div>
              <strong>{titre}</strong><EtatEcrit etat={etats[cle]} isPt={isPt} />
              <p>{texte}</p>
              {droits.ouvre(ecran) && <LienEcran className="aj-go" vers={ecran} aller={aller}>{lien} <ArrowRight className="i" aria-hidden="true" /></LienEcran>}
            </div>
          </li>
        ))}
      </ol>
    </article>
  )
}

/** Ouvre un e-mail prêt à écrire ; rien d'autre ne part. */
function DemandeDeSupport({ isPt, large = false }: Readonly<{ isPt: boolean; large?: boolean }>) {
  return (
    <a
      className={classes('btn btn-y', large && 'aj-full')} href={lienDuSupport(isPt, 'btp')} target="_blank" rel="noopener"
      onClick={() => { toast(isPt ? `A abrir o seu e-mail para ${CONTACT_EMAIL}` : `Ouverture de votre e-mail pour ${CONTACT_EMAIL}`) }}
    >
      <Mail className="i" aria-hidden="true" />{isPt ? 'Abrir pedido de suporte' : 'Ouvrir une demande de support'}
    </a>
  )
}

function Contact({ fixy, aller, isPt }: Readonly<{ fixy: boolean; aller: Entree['aller']; isPt: boolean }>) {
  return (
    <article className="card aj-card">
      <h2 className="oc-h">{isPt ? 'Contacto de suporte' : 'Contact support'}</h2>
      <div className="aj-ct">
        <span className="aj-ic"><Mail className="i" aria-hidden="true" /></span>
        <div>
          <small>{isPt ? 'E-mail do suporte' : 'E-mail du support'}</small>
          <a href={lienDuSupport(isPt, 'btp')} target="_blank" rel="noopener">{CONTACT_EMAIL}</a>
        </div>
      </div>
      <div className="aj-ct">
        <span className="aj-ic y"><Bot className="i" aria-hidden="true" /></span>
        <div>
          <small>{isPt ? 'Assistente IA' : 'Assistant IA'}</small>
          {fixy ? (
            <>
              <LienEcran vers="agent_fixy" aller={aller}>Chat Fixy 24/7</LienEcran>
              <small>{isPt ? 'Também no botão redondo, em baixo à direita' : 'Aussi dans le bouton rond, en bas à droite'}</small>
            </>
          ) : <span className="cap">Chat Fixy 24/7{POINT}{isPt ? 'não disponível para o seu perfil' : 'non disponible pour votre profil'}</span>}
        </div>
      </div>
      <DemandeDeSupport isPt={isPt} large />
    </article>
  )
}
