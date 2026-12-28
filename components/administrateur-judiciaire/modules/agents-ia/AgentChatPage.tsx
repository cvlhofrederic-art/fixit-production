'use client'

/* eslint-disable @next/next/no-img-element -- fidélité DOM : mascottes en <img> simples, comme dans la maquette */

import { useEffect, useRef, useState, type FormEvent } from 'react'
import MarkdownIA from '@/components/common/MarkdownIA'
import { useConfirmerNoms } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { ErreurIANonActivee, MESSAGE_IA_NON_ACTIVEE } from '@/components/administrateur-judiciaire/ia/niveau-ia-ouvert'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { AVATARS_AGENTS, type IdAgentAvatar } from '@/components/administrateur-judiciaire/ui/avatars'
import { optionsAvecNom, useNomCoproSuivi } from '@/components/administrateur-judiciaire/ui/copro-choisie'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { useAgentIA } from '@/components/administrateur-judiciaire/modules/agents-ia/useAgentIA'
import { EnvoiAnnule, messageEnvoiRefuse, type ChoixNom, type Confirmer } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { AGENT_PAR_DOMAINE } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

/** Domaine des réponses simulées (« ops » : onglet Assistant de Fixy, repris de la maquette 13_M1). */
export type DomaineAgent = 'juridique' | 'compta' | 'ops' | 'echeances'

/** Tranche de l'historique des conversations. */
export type TrancheConversation = 'hier' | 'cette-semaine' | 'plus-anciennes'

export interface ConversationAgent {
  id: string
  title: string
  bucket: TrancheConversation
}

export interface AlerteAgent {
  kind: string
  icon: string
  title: string
}

/**
 * Sélecteur de contexte (ex. copropriété) : la valeur choisie est transmise à l'agent IA. Il suit le sélecteur du haut
 * de page (useNomCoproSuivi) : la copropriété choisie est affichée (ajoutée aux options si elle n'y figure pas) et
 * transmise ; en choisir une sur la page la choisit partout. Sans copropriété choisie, choix local, comme avant.
 */
export interface SelecteurContexteAgent {
  label: string
  options: readonly string[]
}

export interface MessageAgent {
  role: 'me' | 'bot'
  text: string
  /** Réponse de l'agent en cours de rédaction. */
  enAttente?: boolean
  /**
   * Tour dont la question n'est pas partie (refus du contrôle final des noms) : affiché, jamais renvoyé avec les
   * questions suivantes, sinon le mot refusé ferait refuser toute la suite de la conversation.
   * De même pour une réponse simulée de la démonstration : elle peut citer un nom de la base.
   */
  horsHistorique?: boolean
}

export interface AgentChatPageProps {
  mascot: IdAgentAvatar
  name: string
  title: string
  intro: string
  introDetail?: string
  suggestions?: readonly string[]
  conversations?: readonly ConversationAgent[]
  alert?: AlerteAgent
  contextSelector?: SelecteurContexteAgent
  showDocsBtn?: boolean
  inputPlaceholder?: string
  domain?: DomaineAgent
  /** État d'écran de démonstration transmis à l'agent IA (ex. automatisations du Tableau de Tempo). */
  donneesEcran?: Record<string, unknown>
}

const TRANCHES_CONVERSATIONS: TrancheConversation[] = ['hier', 'cette-semaine', 'plus-anciennes']

const LIBELLES_TRANCHES: Record<TrancheConversation, string> = {
  hier: 'HIER',
  'cette-semaine': 'CETTE SEMAINE',
  'plus-anciennes': 'PLUS ANCIENNES',
}

/**
 * Réponse simulée d'un agent : mots-clés cherchés dans la question en minuscules, dans l'ordre (le premier trouvé
 * l'emporte), avec une réponse par défaut par domaine. `prenom` n'apparaît que dans la réponse juridique par défaut.
 */
export function repondreAgentSimule(domaine: DomaineAgent, question: string, prenom: string): string {
  const q = question.toLowerCase()
  if (domaine === 'compta') {
    if (q.includes('anomal'))
      return "J'ai relevé 3 points ce mois : un prélèvement EDF de 412\u00A0€ sans facture rattachée (Le Méridien), un double encaissement de 340\u00A0€ à régulariser (M. Bernard) et un écart de 1\u00A0800\u00A0€ sur le poste chauffage. Je propose les écritures de correction."
    if (q.includes('reddition'))
      return 'Pour la reddition des Tilleuls : annexes 1 à 5 (décret du 14 mars 2005) générées depuis le compte séparé. Solde rapproché au 31/05, charges réparties par tantièmes, fonds travaux isolé. Reste 2 factures à valider.'
    if (q.includes('fonds'))
      return 'Fonds de travaux (ALUR, 5 % du budget) : Le Méridien 14\u00A0200\u00A0€, Le Clos des Vignes 31\u00A0400\u00A0€, Les Tilleuls 2\u00A0100\u00A0€ (insuffisant), Villa Montaigne 6\u00A0300\u00A0€. Total 54\u00A0000\u00A0€.'
    if (q.includes('rapproch') || q.includes('appel') || q.includes('encaiss'))
      return 'Rapprochement T2 : 142\u00A0000\u00A0€ appelés, 133\u00A0540\u00A0€ encaissés sur le compte séparé (94 %). 4 copropriétaires en retard pour 8\u00A0460\u00A0€. Je prépare les relances.'
    return "Côté comptabilité, je m'appuie sur le compte bancaire séparé et le plan comptable du syndicat (décret du 14 mars 2005). Je contrôle les écritures, prépare la reddition et détecte les anomalies."
  }
  if (domaine === 'ops') {
    if (q.includes('attente') || q.includes('validation'))
      return '3 interventions en attente de validation : étanchéité toiture des Tilleuls (Couverture ÎdF, 18\u00A0400\u00A0€), dépannage ascenseur du Méridien (OTIS), éclairage du hall de Villa Montaigne (devis ELEC92 attendu).'
    if (q.includes('ordre') || q.includes('fuite') || q.includes('service'))
      return "Je prépare l'ordre de mission : copropriété, métier, localisation (étage), gardien à contacter, code d'accès et description. Il part au prestataire référencé et l'échange est tracé dans le Canal jusqu'à validation par l'artisan."
    if (q.includes('prestataire') || q.includes('plomb') || q.includes('référenc'))
      return 'Plomberie/chauffage : Atlantic Plomberie SARL (4,8, décennale à jour). Électricité : ELEC92 Services. Ascenseur : OTIS (contrat cadre). Couverture : Couverture Île-de-France.'
    if (q.includes('point') || q.includes('clos'))
      return 'Point opérationnel du Clos des Vignes : 48 lots, budget 198\u00A0000\u00A0€, 2 interventions en cours, fonds travaux 31\u00A0400\u00A0€. Aucune urgence technique ; AG à préparer pour juillet.'
    return 'Assistant opérationnel, je coordonne interventions, ordres de mission et prestataires. Que souhaitez-vous lancer ?'
  }
  if (domaine === 'echeances') {
    if (q.includes('automatis') || q.includes('active') || q.includes('cours'))
      return '7 automatisations configurées, 6 actives : sauvegarde hebdomadaire, relance des impayés (lundi 10 h), alerte échéance J-90, rapport mensuel au tribunal, notification des ordonnances, relance de la demande de fixation des honoraires. La convocation AG est en pause.'
    if (q.includes('échou') || q.includes('echou') || q.includes('échec') || q.includes('echec'))
      return 'Une exécution a échoué cette semaine : relance des quotas du 21 mai (e-mail invalide). Je peux la rejouer après correction du contact.'
    if (q.includes('rappel') || q.includes('programme') || q.includes('mensuel'))
      return "Je programme un rappel mensuel des échéances légales (le 1er à 8 h) : reddition, convocation AG, fixation des honoraires, obligations. Confirmez-vous l'activation ?"
    if (q.includes('pause') || q.includes('impay'))
      return "J'ai mis en pause les relances automatiques d'impayés. Les relances manuelles restent possibles depuis le module Impayés & recouvrement."
    return 'Je surveille vos échéances : fin de mission, convocation AG, reddition, fixation des honoraires, obligations. 6 automatisations actives, 90 exécutions ce mois.'
  }
  if (q.includes('majorit'))
    return "Le syndic est désigné à la majorité des voix de tous les copropriétaires (art. 25 de la loi du 10 juillet 1965) ; si elle n'est pas atteinte mais que le projet recueille au moins le tiers de ces voix, la même assemblée revote aussitôt à la majorité de l'article 24 (art. 25-1). Si l'assemblée convoquée à cet effet ne nomme pas de syndic, le président du tribunal judiciaire peut en désigner un sur requête (art. 17 de la loi, art. 46 du décret du 17 mars 1967)."
  if (q.includes('notif') || q.includes('ordonnance'))
    return "Cela dépend du mandat. Syndic désigné par le juge ou administrateur provisoire faute de syndic (art. 46 et 47 du décret du 17 mars 1967) : vous notifiez l'ordonnance à tous les copropriétaires dans le mois de son prononcé, par lettre recommandée électronique ou par le procédé d'un prestataire de services de confiance qualifié (art. 64), ou par lettre recommandée avec demande d'avis de réception à ceux qui ont demandé la voie postale (art. 64-1) ; ils peuvent en référer au président du tribunal judiciaire dans les quinze jours de la notification (art. 59). Administrateur provisoire de l'article 29-1 de la loi du 10 juillet 1965 : vous portez la décision à la connaissance des copropriétaires dans le mois de son prononcé, par remise contre émargement, par lettre recommandée avec demande d'avis de réception ou par voie électronique après accord du copropriétaire, avec la mention de recours exigée par l'art. 62-5. Mandataire ad hoc : sans délai, par remise contre émargement ou par lettre recommandée avec demande d'avis de réception, en reproduisant l'article du code de procédure civile indiqué à l'art. 61-9. Administrateur ad hoc (art. 49) : aucun texte du décret n'impose de notifier l'ordonnance à tous les copropriétaires."
  if (q.includes('honorair') || q.includes('taxation'))
    return "Le président du tribunal judiciaire qui vous a désigné fixe vos honoraires : pour l'art. 29-1 et le mandat ad hoc, selon le décret de 1967 (art. 61-1-5 et 61-1-4) et le barème de l'arrêté du 8 octobre 2015 sous 500 lots ; pour les autres mandats, sur justification de la mission accomplie (C. com. art. R. 814-27). Recours devant le premier président de la cour d'appel, dans le mois de la notification (CPC art. 714 à 718)."
  if (q.includes('délai') || q.includes('duree') || q.includes('durée') || q.includes('mission'))
    return "La durée dépend du mandat : l'ordonnance la fixe pour le syndic désigné par le juge, avec prorogation possible (art. 46 du décret du 17 mars 1967), et pour l'administrateur ad hoc, sauf mission limitée à un ou plusieurs objets (art. 49) ; pour l'administrateur provisoire de l'article 29-1 de la loi du 10 juillet 1965, la décision fixe une durée d'au moins douze mois, et le juge peut à tout moment modifier la mission, la prolonger ou y mettre fin. L'administrateur provisoire faute de syndic agit dans les délais fixés par l'ordonnance, et ses fonctions cessent dès que le syndic élu accepte son mandat (art. 47) ; le mandataire ad hoc remet son rapport dans les trois mois, délai renouvelable une fois (art. 29-1 B de la loi). Le délai de deux mois avant la fin ne vaut que pour le syndic désigné par le juge, qui doit convoquer l'assemblée chargée de désigner un syndic (art. 46) ; l'administrateur provisoire faute de syndic la convoque dans les délais de l'ordonnance (art. 47), et pour les autres mandats aucun texte n'impose cette assemblée avant la fin."
  return "Bonne question. En tant qu'assistant " + prenom + ", je m'appuie sur la loi du 10 juillet 1965 et le décret du 17 mars 1967."
}

/**
 * Page de conversation d'un agent IA (Fixy, Max, Léa, Tempo) : historique par tranche (masquable), en-tête, sélecteur de
 * contexte, suggestions (remplissent le champ sans envoyer) et réponses de l'agent IA (Claude, via
 * /api/administrateur-judiciaire/agent, avec les données de la base locale). Si l'IA ne répond pas, la réponse simulée
 * de la maquette prend le relais. La recherche de conversation n'est pas branchée (champ non contrôlé).
 */
export function AgentChatPage({
  mascot,
  name,
  title,
  intro,
  introDetail,
  suggestions = [],
  conversations = [],
  alert,
  contextSelector,
  showDocsBtn,
  inputPlaceholder = 'Posez une question…',
  domain = 'juridique',
  donneesEcran,
}: AgentChatPageProps) {
  const [question, setQuestion] = useState('')
  const [contexte, changerContexte] = useNomCoproSuivi(contextSelector?.options?.[0] || '')
  const [messages, setMessages] = useState<MessageAgent[]>([])
  const [panneauVisible, setPanneauVisible] = useState(true)
  const { push } = useToast()
  const champRef = useRef<HTMLInputElement>(null)
  const prenom = name.split('—')[0].trim().split(' ')[0]
  const appelerAgent = useAgentIA()
  const enAttente = messages.some((message) => message.enAttente)
  /** Requête en cours : annulée par « Nouvelle conversation », pour qu'une réponse n'arrive pas dans la suivante. */
  const requeteEnCours = useRef<AbortController | null>(null)
  const confirmerCoquille = useConfirmerNoms()
  /**
   * Choix « C'est un nom » / « Mot ordinaire » de la discussion en cours (décision du 23/12/2026) : en mémoire
   * seulement, oubliés à la nouvelle conversation ; un autre agent ou une page rechargée repart d'une discussion neuve.
   */
  const memoireNoms = useRef(new Map<string, ChoixNom>())
  // Écran quitté (autre écran de la coquille) : la requête en cours est annulée ; la fenêtre des mots douteux se ferme,
  // rien ne part (contrôle adverse du 23/12/2026).
  useEffect(() => () => requeteEnCours.current?.abort(), [])

  /**
   * Question envoyée à l'agent IA. En cas d'échec : réponse simulée de la maquette en démonstration (toast
   * d'information), simple message d'indisponibilité en mode réel (pas de chiffres fictifs). Annulation : null.
   * Question refusée par le contrôle final des noms : la discussion dit pourquoi, sans réponse type ni mention d'une
   * panne, et la question revient dans le champ (#795 · 9 A, 28/12/2026).
   * `horsHistorique` : tour à ne pas renvoyer avec les questions suivantes (question refusée, réponse simulée).
   * « Revenir au message » dans la fenêtre des mots douteux : null, rien n'est parti ; la question quitte la
   * conversation et revient dans le champ.
   * IA non activée pour le cabinet (décision du 18/12/2026, rien n'est envoyé) : même comportement, avec un texte qui
   * n'invite pas à réessayer (proposition à valider sur captures).
   */
  const demanderAgent = async (texte: string, historique: MessageAgent[], signal: AbortSignal): Promise<{ text: string; horsHistorique: boolean } | null> => {
    // Tant que la fenêtre est ouverte, la question est de nouveau dans le champ ; elle n'en part que si l'envoi est
    // confirmé. Sans fenêtre (hors de la coquille), le refus d'avant reste.
    const confirmer: Confirmer | undefined =
      confirmerCoquille &&
      (async (doutes, signalFenetre) => {
        setQuestion(texte)
        const choix = await confirmerCoquille(doutes, signalFenetre, true)
        if (choix !== null) setQuestion('')
        return choix
      })
    try {
      const text = await appelerAgent(AGENT_PAR_DOMAINE[domain], texte, {
        historique: historique.map((message) => ({ role: message.role === 'me' ? 'user' : 'assistant', content: message.text })),
        copropriete: contexte || contextSelector?.options?.[0] || '',
        donneesEcran,
        signal,
        confirmer,
        memoire: memoireNoms.current,
      })
      return { text, horsHistorique: false }
    } catch (erreur) {
      if (signal.aborted) return null
      if (erreur instanceof EnvoiAnnule) {
        setMessages((precedents) => precedents.filter((message, rang) => !message.enAttente && !precedents[rang + 1]?.enAttente))
        setQuestion(texte)
        champRef.current?.focus()
        return null
      }
      const messageRefus = messageEnvoiRefuse(erreur)
      if (messageRefus) {
        // Ce qui a été tapé pendant l'attente reste ; la question refusée se lit dans la discussion.
        setQuestion((saisie) => (saisie.trim() === '' ? texte : saisie))
        champRef.current?.focus()
        // Italique en astérisques : seule forme rendue par MarkdownIA.
        return { text: `*${messageRefus}*`, horsHistorique: true }
      }
      const nonActivee = erreur instanceof ErreurIANonActivee ? MESSAGE_IA_NON_ACTIVEE[erreur.niveau] : null
      if (MODE_ACTIF === 'reel') {
        const text = nonActivee ? `*${nonActivee}*` : `*${prenom} (IA) est momentanément indisponible. Réessayez dans un instant.*`
        return { text, horsHistorique: false }
      }
      push({
        kind: 'info',
        title: 'Réponse de démonstration',
        desc: nonActivee
          ? `${nonActivee.slice(0, -1)} : réponse type affichée.`
          : `${prenom} (IA) est momentanément indisponible : réponse type affichée.`,
      })
      return { text: repondreAgentSimule(domain, texte, prenom), horsHistorique: true }
    }
  }

  const envoyer = (evenement: FormEvent<HTMLFormElement>) => {
    evenement.preventDefault()
    const texte = question.trim()
    if (!texte || enAttente) return
    const historique = messages.filter((message) => !message.enAttente)
    setMessages([...historique, { role: 'me', text: texte }, { role: 'bot', text: '', enAttente: true }])
    setQuestion('')
    const controleur = new AbortController()
    requeteEnCours.current = controleur
    void demanderAgent(texte, historique.filter((message) => !message.horsHistorique), controleur.signal).then((reponse) => {
      if (reponse === null || controleur.signal.aborted) return
      setMessages((precedents) =>
        precedents.map((message, rang) => {
          if (message.enAttente) return { role: 'bot', text: reponse.text, horsHistorique: reponse.horsHistorique }
          // La question de ce tour est le message juste avant la réponse en attente.
          return reponse.horsHistorique && precedents[rang + 1]?.enAttente ? { ...message, horsHistorique: true } : message
        }),
      )
    })
  }

  const choisirSuggestion = (suggestion: string) => {
    setQuestion(suggestion)
    champRef.current?.focus()
  }

  const ouvrirDocuments = () =>
    push({
      kind: 'info',
      title: 'Documents de la copropriété',
      desc: 'Ouverture du coffre-fort documentaire',
    })

  const nouvelleConversation = () => {
    requeteEnCours.current?.abort()
    requeteEnCours.current = null
    memoireNoms.current = new Map()
    setMessages([])
    push({
      kind: 'success',
      title: 'Nouvelle conversation',
      desc: `Conversation démarrée avec ${prenom}`,
    })
  }

  const conversationsParTranche: Record<TrancheConversation, ConversationAgent[]> = {
    hier: [],
    'cette-semaine': [],
    'plus-anciennes': [],
  }
  conversations.forEach((conversation) =>
    (conversationsParTranche[conversation.bucket] || conversationsParTranche['plus-anciennes']).push(conversation),
  )

  return (
    <div
      className="agent-page"
      style={
        panneauVisible
          ? undefined
          : {
              gridTemplateColumns: 'minmax(0, 1fr)',
            }
      }
    >
      <aside
        className="agent-conv-side"
        aria-label="Historique des conversations"
        style={
          panneauVisible
            ? undefined
            : {
                display: 'none',
              }
        }
      >
        <div className="agent-conv-head">
          <h3>CONVERSATIONS</h3>
          <button
            type="button"
            className="btn-icon-only"
            aria-label="Masquer le panneau"
            title="Masquer"
            onClick={() => setPanneauVisible(false)}
          >
            <Icon name="chevron" />
          </button>
        </div>
        <button type="button" className="btn gold agent-newconv" onClick={nouvelleConversation}>
          + Nouvelle conversation
        </button>
        <div className="agent-conv-search">
          <Icon name="search" />
          <input type="text" aria-label="Rechercher une conversation" placeholder="Rechercher une conversation…" />
        </div>
        <div className="agent-conv-list">
          {conversations.length === 0 ? (
            <p
              style={{
                fontSize: 12,
                color: 'var(--navy-300)',
                textAlign: 'center',
                padding: '24px 12px',
                margin: 0,
              }}
            >
              Aucune conversation. Lancez-en une pour commencer.
            </p>
          ) : (
            TRANCHES_CONVERSATIONS.map(
              (tranche) =>
                conversationsParTranche[tranche].length > 0 && (
                  <section key={tranche}>
                    <div className="agent-conv-bucket">{LIBELLES_TRANCHES[tranche]}</div>
                    {conversationsParTranche[tranche].map((conversation) => (
                      <button
                        type="button"
                        className="agent-conv-item"
                        onClick={() =>
                          push({
                            kind: 'info',
                            title: 'Conversation chargée',
                            desc: conversation.title,
                          })
                        }
                        key={conversation.id}
                      >
                        <Icon name="chat" />
                        <span>{conversation.title}</span>
                      </button>
                    ))}
                  </section>
                ),
            )
          )}
        </div>
      </aside>
      <main className="agent-main">
        {!panneauVisible && (
          <button
            type="button"
            className="btn ghost sm"
            style={{
              alignSelf: 'flex-start',
            }}
            onClick={() => setPanneauVisible(true)}
          >
            <Icon name="chat" />
            Conversations
          </button>
        )}
        <div className="agent-head">
          <img className="agent-mascot-sm" src={AVATARS_AGENTS[mascot]} alt="" />
          <div
            style={{
              flex: 1,
              minWidth: 0,
            }}
          >
            <h2 className="agent-name">
              {name}
              <span className="agent-ia-badge">IA</span>
            </h2>
            <p className="agent-title">{title}</p>
          </div>
        </div>
        {(contextSelector || showDocsBtn) && (
          <div className="agent-context-row">
            {contextSelector && (
              <div className="agent-ctx-field">
                <label htmlFor="agent-ctx-sel">
                  {contextSelector.label}
                  {' :'}
                </label>
                <select
                  id="agent-ctx-sel"
                  aria-label="Contexte"
                  value={contexte}
                  onChange={(evenement) => changerContexte(evenement.target.value)}
                >
                  {optionsAvecNom(contextSelector.options, contexte).map((option) => (
                    <option value={option} key={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {showDocsBtn && (
              <button type="button" className="btn" onClick={ouvrirDocuments}>
                <Icon name="doc" />
                Documents
              </button>
            )}
          </div>
        )}
        {alert && <Alert kind={alert.kind} icon={alert.icon} title={alert.title} />}
        {messages.length === 0 ? (
          <>
            <div className="agent-welcome">
              <img className="agent-mascot-lg" src={AVATARS_AGENTS[mascot]} alt="" />
              <h3 className="agent-intro">{intro}</h3>
              {introDetail && <p className="agent-intro-detail">{introDetail}</p>}
            </div>
            {suggestions.length > 0 && (
              <div className="agent-suggestions">
                {suggestions.map((suggestion, index) => (
                  <button
                    type="button"
                    className="agent-suggestion"
                    onClick={() => choisirSuggestion(suggestion)}
                    key={index}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div
            className="chat-box"
            style={{
              margin: '8px 0 16px',
            }}
          >
            {messages.map((message, index) => (
              <div
                className={`chat-msg ${message.role === 'me' ? 'me' : ''}`}
                style={{
                  display: 'flex',
                  gap: 10,
                  marginBottom: 12,
                  flexDirection: message.role === 'me' ? 'row-reverse' : 'row',
                }}
                key={index}
              >
                {message.role === 'bot' && (
                  <img
                    src={AVATARS_AGENTS[mascot]}
                    alt=""
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      flexShrink: 0,
                    }}
                  />
                )}
                <div
                  // Présente avant la réponse : le texte qui remplace l'attente (réponse, refus) est annoncé.
                  aria-live={message.role === 'bot' ? 'polite' : undefined}
                  style={{
                    background: message.role === 'me' ? 'var(--navy-700)' : '#fff',
                    color: message.role === 'me' ? '#fff' : 'var(--ink)',
                    border: message.role === 'me' ? 'none' : '1px solid var(--line)',
                    borderRadius: 12,
                    padding: '10px 14px',
                    fontSize: 13,
                    maxWidth: '78%',
                    lineHeight: 1.5,
                  }}
                >
                  {message.enAttente ? (
                    <span>{prenom} rédige sa réponse…</span>
                  ) : message.role === 'bot' ? (
                    <MarkdownIA texte={message.text} />
                  ) : (
                    message.text
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <form className="agent-input-row" onSubmit={envoyer}>
          <input
            ref={champRef}
            type="text"
            className="agent-input"
            placeholder={inputPlaceholder}
            value={question}
            onChange={(evenement) => setQuestion(evenement.target.value)}
            aria-label={`Question à ${name}`}
          />
          <button type="submit" className="btn gold agent-send" disabled={!question.trim() || enAttente}>
            Envoyer
          </button>
        </form>
      </main>
    </div>
  )
}
