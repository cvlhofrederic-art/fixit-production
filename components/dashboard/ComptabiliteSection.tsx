'use client'

import { useState, useEffect, useRef } from 'react'
import { LeaAvatar } from '@/components/common/RobotAvatars'
import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import { useThemeVars } from './useThemeVars'
import { useLocale } from '@/lib/i18n/context'
import { safeMarkdownToHTML } from '@/lib/sanitize'
import { assainirHtml } from '@/lib/security/assainir-html'
// DeclarationSocialeSection removed — IS estimation is now inline in Declaration tab
import { getTvaStatus, type TvaCountry, type TvaStatusResult } from '@/lib/tva-thresholds'
import { lireDateLocale } from '@/lib/agenda/dates'
import { calendrierFiscalPt, prochaineDeclarationIvaPt } from '@/lib/fiscalite-pt'
import type { Country } from '@/lib/config/companyTypes'
import { CATEGORIES_DE_DEPENSE, nomDeCategorie, QUESTIONS_AUTRE_LANGUE, TEXTES_DECLARATION, textesSociete, TVA_DE_L_ARTISAN } from './comptabilite-textes-fiscaux'
import { DepensesParObra } from '@/components/dashboard/btp/DepensesParObra'
import type { EtatVente, VenteComptable } from '@/lib/documents/ventes-comptables'
import { useAgentComptable, useContexteFinancier, useQuestionsExternes } from '@/hooks/dashboard/useAgentComptable'
import { chargesEstimees, impotDeLaSociete, MOIS, useComptabilite, type DocumentsDeLaPage, type Expense } from '@/hooks/dashboard/useComptabilite'

/** État d'une vente dans les deux tableaux ; un rendez-vous terminé est toujours « Encaissé ». */
const ETATS_DES_VENTES: Readonly<Record<EtatVente, { fr: string; pt: string; badge: string }>> = {
  encaissee: { fr: 'Encaissé', pt: 'Recebido', badge: 'badge-green' },
  aEncaisser: { fr: 'À encaisser', pt: 'Por receber', badge: 'badge-yellow' },
  soldee: { fr: 'Soldé par avoir', pt: 'Anulado por nota de crédito', badge: 'badge-gray' },
  deduite: { fr: 'Avoir', pt: 'Nota de crédito', badge: 'badge-gray' },
}

/** Facture à encaisser dont un acompte est déjà payé. */
const EN_PARTIE_PAYEE = { fr: 'En partie payée', pt: 'Paga em parte' } as const

/** Mots des ventes de l'écran : des factures ou, s'il n'y en a aucune, des rendez-vous terminés. */
const MOTS_DES_VENTES = {
  factures: {
    fr: { nom: 'Facture', nombre: 'facture(s)', colonne: 'Facture', vide: 'Aucune facture émise sur cette période' },
    pt: { nom: 'Fatura', nombre: 'fatura(s)', colonne: 'Fatura', vide: 'Nenhuma fatura emitida neste período' },
  },
  rendezVous: {
    fr: { nom: 'Intervention', nombre: 'intervention(s)', colonne: 'Service', vide: 'Aucune intervention terminée sur cette période' },
    pt: { nom: 'Intervenção', nombre: 'intervenção(ões)', colonne: 'Serviço', vide: 'Nenhuma intervenção concluída neste período' },
  },
} as const

/** « 3 facture(s), 1 avoir(s) » : un avoir n'est pas une facture de plus. */
function facturesEtAvoirs(ventes: readonly VenteComptable[], isPt: boolean): string {
  const avoirs = ventes.filter(({ etat }) => etat === 'deduite').length
  const factures = `${ventes.length - avoirs} ${MOTS_DES_VENTES.factures[isPt ? 'pt' : 'fr'].nombre}`
  return avoirs === 0 ? factures : `${factures}, ${avoirs} ${isPt ? 'nota(s) de crédito' : 'avoir(s)'}`
}

/** « 2 (F-7, F-8) » : combien, et lesquelles, cinq au plus. */
function combienEtLesquelles(ventes: readonly VenteComptable[]): string {
  const numeros = ventes.map(({ piece }) => piece).filter(Boolean)
  return numeros.length === 0 ? `${ventes.length}` : `${ventes.length} (${numeros.slice(0, 5).join(', ')}${numeros.length > 5 ? '…' : ''})`
}

/** Encadré « Assujetti à la TVA », sans seuil : une société, ou un artisan qui la facture. */
const assujettiALaTva = (titre: string, message: string, pays: TvaCountry, caHT: number): TvaStatusResult => ({
  status: 'exceeded', percent: 100, caHT,
  seuil: 0, taux: pays === 'PT' ? 0.23 : 0.20,
  color: '#3b82f6', bgColor: 'rgba(59,130,246,0.08)',
  badge: { fr: 'ASSUJETTI TVA', pt: 'SUJEITO A IVA' },
  title: { fr: titre, pt: titre },
  message: { fr: message, pt: message },
})

/* ══════════ AGENT COMPTABLE LÉA ══════════ */

function AgentComptable({ bookings, factures, artisan, services, expenses, annualHT, annualCA, totalExpenses, horsTva, quarterData, currentMonth, currentYear, formatEur, orgRole, paysFiscal }: {
  bookings: import('@/lib/types').Booking[]
  /** Factures émises, si l'écran compte sur elles ; absentes, il compte sur les rendez-vous. */
  factures?: readonly VenteComptable[]
  artisan: import('@/lib/types').Artisan; services: import('@/lib/types').Service[]; expenses: Expense[]; annualHT: number; annualCA: number; totalExpenses: number; quarterData: number[]; currentMonth: number; currentYear: number; formatEur: (v: number) => string; orgRole?: string
  /** La TVA récupérée est retirée des dépenses de l'année. */
  horsTva: boolean
  /** Pays dont Léa applique les règles : celui de la société, ou de la langue de l'écran pour l'artisan. */
  paysFiscal: Country
}) {
  const locale = useLocale()
  const isPt = locale === 'pt'
  const tv = useThemeVars(true)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const financialContext = useContexteFinancier({ bookings, factures, artisan, services, expenses, annualHT, annualCA, totalExpenses, quarterData, currentMonth, currentYear, orgRole, paysFiscal, locale })
  const { messages, inputValue, setInputValue, isLoading, chatStarted, sendMessage, viderLaConversation } = useAgentComptable({ financialContext, locale, apresReponse: () => inputRef.current?.focus() })
  useQuestionsExternes(sendMessage)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const isEntreprise = orgRole === 'pro_societe'
  // Avatar de Léa : celui du BTP Pro pour une société (30/11/2026), l'habituel pour l'artisan.
  const avatarLea = isEntreprise ? AVATARS_AGENTS_BTP.lea : undefined

  const textesPays = TEXTES_DECLARATION[paysFiscal][isPt ? 'pt' : 'fr']
  const { cotisations } = textesPays
  // Une société paie l'IS ou l'IRC sur son résultat (onglet Déclaration) ; un artisan, des cotisations sur son chiffre d'affaires.
  const resultat = annualHT - totalExpenses
  const { cotisationsSociales, impotRevenu } = chargesEstimees(isEntreprise, isPt, impotDeLaSociete(resultat, currentYear, paysFiscal), annualHT)
  // Le net d'un artisan français retire aussi l'impôt payé avec les cotisations ; l'IRS portugais se paie à part.
  const prelevement = isEntreprise
    ? { libelle: textesSociete(paysFiscal, isPt, currentYear, new Date()).estime, montant: impotRevenu, net: resultat - impotRevenu }
    : { libelle: cotisations.libelle, montant: cotisationsSociales, net: resultat - cotisationsSociales - (isPt ? 0 : impotRevenu) }
  const interventions = bookings.filter(b => b.status === 'completed').length
  const ventesConnues = factures ? facturesEtAvoirs(factures, isPt) : `${interventions} ${isPt ? 'intervenções' : 'interventions'}`
  const questionsDeLaLangue = isPt ? [
    { label: '🔧 Materiais vs mão de obra', q: 'Dá-me o total gasto em materiais e em mão de obra separadamente desde o início do ano, com o detalhe linha a linha.' },
    { label: '💳 Contribuições Seg. Social', q: 'Quanto vou pagar à Segurança Social este trimestre e no ano inteiro? Detalha por trimestre.' },
    { label: '📊 Resultado líquido real', q: 'Qual é o meu resultado líquido real depois de todas as despesas, contribuições SS e IRS? Faz o cálculo completo.' },
    { label: '📅 Análise do mês', q: 'Analisa as minhas receitas e despesas do mês passado: quanto faturei, gastei, e qual é o meu resultado líquido?' },
    { label: '⚠️ Regime Simplificado', q: 'Estou próximo do limite do Regime Simplificado? A que ritmo chegarei ao limite de 200.000 €?' },
    { label: '🚗 Despesas de deslocação', q: 'Quanto gastei em transporte e deslocações? Há despesas quilométricas a otimizar?' },
    { label: '🏗️ Despesas dedutíveis', q: 'Quais são todas as despesas dedutíveis específicas da construção e serviços que posso registar?' },
    { label: '📋 Preparar declaração SS/IRS', q: 'Prepara um resumo completo dos meus dados para a próxima declaração SS e Mod. 3 IRS.' },
  ] : isEntreprise ? [
    { label: '🔧 Matériaux vs main d\'œuvre', q: 'Donne-moi le total dépensé en matériaux et en main d\'œuvre séparément depuis le début de l\'année, avec le détail ligne par ligne.' },
    { label: '💳 IS et charges', q: 'Calcule mon IS estimé (15% + 25%) et mes charges sociales dirigeant pour cette année. Détaille le calcul.' },
    { label: '📊 Bénéfice net réel', q: 'Quel est mon bénéfice net réel après charges d\'exploitation, IS et charges dirigeant ? Fais le calcul complet.' },
    { label: '📅 Analyse du mois', q: `Analyse mes revenus et dépenses du mois dernier : combien j'ai facturé, dépensé, et quel est mon résultat net ?` },
    { label: '📈 Marge par chantier', q: 'Analyse la rentabilité de chaque chantier : CA facturé vs charges engagées, et identifie les plus et moins rentables.' },
    { label: '🚗 Frais de déplacement', q: 'Combien j\'ai dépensé en transport et déplacements ? Y a-t-il des frais kilométriques à optimiser ?' },
    { label: '🏗️ Charges déductibles BTP', q: 'Quelles sont toutes les charges déductibles spécifiques au BTP que je peux enregistrer ? Amortissements, provisions, sous-traitance.' },
    { label: '📋 Préparer liasse fiscale', q: 'Prépare un récapitulatif de mes données pour la liasse fiscale : résultat, charges, TVA collectée/déductible.' },
  ] : [
    { label: '🔧 Matériaux vs main d\'œuvre', q: 'Donne-moi le total dépensé en matériaux et en main d\'œuvre séparément depuis le début de l\'année, avec le détail ligne par ligne.' },
    { label: '💳 Cotisations URSSAF', q: 'Combien vais-je payer à l\'URSSAF ce trimestre et sur l\'année entière ? Détaille par trimestre.' },
    { label: '📊 Bénéfice net réel', q: 'Quel est mon bénéfice net réel après toutes les charges, cotisations URSSAF et impôt ? Fais le calcul complet.' },
    { label: '📅 Analyse du mois', q: `Analyse mes revenus et dépenses du mois dernier : combien j'ai encaissé, dépensé, et quel est mon résultat net ?` },
    { label: '⚠️ Plafond micro', q: 'Suis-je proche du plafond micro-entrepreneur ? À quel rythme je l\'atteindrai ?' },
    { label: '🚗 Frais de déplacement', q: 'Combien j\'ai dépensé en transport et déplacements ? Y a-t-il des frais kilométriques à optimiser ?' },
    { label: '🏗️ Charges déductibles BTP', q: 'Quelles sont toutes les charges déductibles spécifiques au BTP que je peux enregistrer ?' },
    { label: '📋 Préparer ma déclaration', q: 'Prépare un récapitulatif complet de mes données pour ma prochaine déclaration URSSAF.' },
  ]

  // Écran dans une autre langue que celle du pays de la société : les impôts cités sont ceux de son pays.
  const QUICK_QUESTIONS = isEntreprise && (paysFiscal === 'PT') !== isPt ? QUESTIONS_AUTRE_LANGUE[paysFiscal] : questionsDeLaLangue

  const formatMessage = (text: string) => assainirHtml(safeMarkdownToHTML(text))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Header Léa */}
      <div className="v22-card lea-entete" style={{ background: 'linear-gradient(135deg, #1a1a2e, #16213e)', color: '#fff', position: 'relative', overflow: 'hidden', padding: '20px' }}>
        <div className="lea-halo" style={{ position: 'absolute', top: 0, right: 0, width: 160, height: 160, background: 'rgba(255,193,7,0.1)', borderRadius: '50%', transform: 'translate(50%,-50%)' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '10px', position: 'relative' }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: '#fff', border: '1px solid #E8E8E8', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <LeaAvatar size={36} src={avatarLea} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{isPt ? 'Léa, a sua contabilista IA' : 'Léa — Votre Agent Comptable IA'}</div>
            <div style={{ fontSize: 12, color: '#ccc' }}>{isPt ? 'Especializada em construção e serviços · Sempre disponível' : 'Spécialisée micro-entreprise · Toujours disponible'}</div>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ade80', animation: 'pulse 2s infinite' }} />
            <span style={{ fontSize: 11, color: '#86efac', fontWeight: 500 }}>{isPt ? 'Online' : 'En ligne'}</span>
          </div>
        </div>
        <p style={{ fontSize: 12, color: '#ccc', position: 'relative', margin: 0, lineHeight: 1.5 }}>
          {isPt
            ? 'Coloque-me todas as suas questões de contabilidade, fiscalidade e gestão. Analiso os seus dados financeiros reais para lhe dar respostas precisas e personalizadas.'
            : 'Posez-moi toutes vos questions de comptabilité, fiscalité et gestion. J\'analyse vos données financières réelles pour vous donner des réponses précises et personnalisées.'}
        </p>
      </div>

      {/* Financial snapshot */}
      <div className="v22-stats">
        {(isPt ? [
          { label: 'Faturação anual c/IVA', value: formatEur(annualCA), icon: '💰', variant: 'green' },
          { label: horsTva ? 'Despesas deduzidas s/IVA' : 'Despesas deduzidas', value: formatEur(totalExpenses), icon: '🧾', variant: 'red' },
          { label: prelevement.libelle, value: formatEur(prelevement.montant), icon: '🏛️', variant: '' },
          { label: cotisations.net, value: formatEur(prelevement.net), icon: '📈', variant: 'yellow' },
        ] : [
          { label: 'CA TTC annuel', value: formatEur(annualCA), icon: '💰', variant: 'green' },
          { label: horsTva ? 'Charges déduites HT' : 'Charges déduites', value: formatEur(totalExpenses), icon: '🧾', variant: 'red' },
          { label: prelevement.libelle, value: formatEur(prelevement.montant), icon: '🏛️', variant: '' },
          { label: cotisations.net, value: formatEur(prelevement.net), icon: '📈', variant: 'yellow' },
        ]).map((stat, i) => (
          <div key={i} className={`v22-stat ${stat.variant === 'yellow' ? 'v22-stat-yellow' : ''}`}
            style={stat.variant === 'green' ? { background: tv.greenLight } : stat.variant === 'red' ? { background: tv.redBg } : undefined}>
            <div className="emoji-retro" style={{ fontSize: 18, marginBottom: 2 }}>{stat.icon}</div>
            <div className="v22-stat-val" style={stat.variant === 'green' ? { color: tv.green } : stat.variant === 'red' ? { color: tv.red } : undefined}>{stat.value}</div>
            <div className="v22-stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Chat area */}
      <div className="v22-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 500, padding: 0 }}>

        {/* Chat header */}
        <div style={{ borderBottom: `1px solid ${tv.border}`, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10, background: tv.bg }}>
          <div style={{ width: 30, height: 30, borderRadius: 10, background: '#fff', border: '1px solid #E8E8E8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}><LeaAvatar size={22} src={avatarLea} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: tv.text }}>{isPt ? 'Léa, contabilista IA' : 'Léa — Agent Comptable IA'}</div>
            <div style={{ fontSize: 11, color: tv.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {isPt ? (
                <>Acesso a <strong style={{ color: tv.textMid }}>{ventesConnues}</strong> · <strong style={{ color: tv.textMid }}>{expenses.length} despesas</strong> · cálculos em qualquer período</>
              ) : (
                <>Accès à <strong style={{ color: tv.textMid }}>{ventesConnues}</strong> · <strong style={{ color: tv.textMid }}>{expenses.length} dépenses</strong> · calculs sur toute période</>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ade80', animation: 'pulse 2s infinite' }} />
              <span style={{ fontSize: 11, color: tv.green, fontWeight: 500 }}>{isPt ? 'Online' : 'En ligne'}</span>
            </div>
            {messages.length > 0 && (
              <button onClick={viderLaConversation}
                className="v22-btn v22-btn-sm">
                {isPt ? '↺ Nova conversa' : '↺ Nouveau'}
              </button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 16, maxHeight: 420, minHeight: 320, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!chatStarted ? (
            <div style={{ paddingTop: 12 }}>
              {/* Welcome */}
              <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
                <div style={{ width: 32, height: 32, borderRadius: 10, background: '#fff', border: '1px solid #E8E8E8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}><LeaAvatar size={26} src={avatarLea} /></div>
                <div style={{ background: tv.bg, borderRadius: '14px 14px 14px 4px', padding: '10px 14px', maxWidth: '82%' }}>
                  <p style={{ fontSize: 13, color: tv.text, lineHeight: 1.6, margin: 0 }}>
                    {isPt ? (
                      <>Olá! Sou a <strong>Léa</strong>, a sua contabilista IA especializada em construção e serviços.<br /><br />
                      Tenho acesso em tempo real a <strong>todos os seus dados</strong>: {factures ? 'cada fatura' : 'cada intervenção'}, cada despesa com a data e categoria exatas.<br /><br />
                      Pode perguntar-me qualquer cálculo em qualquer período — por exemplo <em>&ldquo;quanto gastei em materiais de 1 de janeiro a 15 de março&rdquo;</em> e farei o cálculo linha a linha.</>
                    ) : (
                      <>Bonjour ! Je suis <strong>Léa</strong>, votre agent comptable IA spécialisée BTP.<br /><br />
                      J&apos;ai accès en temps réel à <strong>toutes vos données</strong> : {factures ? 'chaque facture' : 'chaque intervention'}, chaque dépense avec leur date et catégorie exactes.<br /><br />
                      Vous pouvez me demander n&apos;importe quel calcul sur n&apos;importe quelle période — par exemple <em>&ldquo;combien j&apos;ai dépensé en matériaux du 1er janvier au 15 mars&rdquo;</em> et je ferai le calcul ligne par ligne.</>
                    )}
                  </p>
                </div>
              </div>

              {/* Quick question grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {QUICK_QUESTIONS.map((q, i) => (
                  <button key={i} onClick={() => sendMessage(q.q)}
                    className="v22-btn lea-question" style={{ textAlign: 'left', fontSize: 11, background: tv.primaryLight, border: `1px solid ${tv.primaryBorder}`, color: 'var(--tv-text, #7A6000)', padding: '8px 12px', lineHeight: 1.4, fontWeight: 500 }}>
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, flexDirection: msg.role === 'user' ? 'row-reverse' : 'row' }}>
                  <div className={msg.role === 'user' ? 'lea-avatar-utilisateur' : undefined} style={{
                    width: 32, height: 32, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, flexShrink: 0,
                    background: msg.role === 'assistant' ? 'linear-gradient(135deg, var(--tv-primary-fill, #FFC107), var(--tv-primary-fill, #FFD54F))' : '#2C3E50',
                    color: msg.role === 'user' ? '#fff' : undefined,
                  }}>
                    {msg.role === 'assistant' ? <LeaAvatar size={20} src={avatarLea} /> : '👤'}
                  </div>
                  <div style={{
                    maxWidth: '80%', padding: '10px 14px', fontSize: 13, lineHeight: 1.6,
                    borderRadius: msg.role === 'user' ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
                    background: msg.role === 'user' ? tv.primaryFill : tv.bg,
                    color: tv.text,
                  }}>
                    <div dangerouslySetInnerHTML={{ __html: formatMessage(msg.content) }} />
                  </div>
                </div>
              ))}

              {isLoading && (
                <div style={{ display: 'flex', gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: '#fff', border: '1px solid #E8E8E8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}><LeaAvatar size={26} src={avatarLea} /></div>
                  <div style={{ background: tv.bg, borderRadius: '4px 14px 14px 14px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 11, color: tv.textMuted, marginRight: 4 }}>{isPt ? 'Léa está a analisar os seus dados' : 'Léa analyse vos données'}</span>
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: tv.textMuted, animation: 'bounce 1s infinite', animationDelay: '0ms' }} />
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: tv.textMuted, animation: 'bounce 1s infinite', animationDelay: '150ms' }} />
                    <div style={{ width: 5, height: 5, borderRadius: '50%', background: tv.textMuted, animation: 'bounce 1s infinite', animationDelay: '300ms' }} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Suggestions rapides pendant le chat */}
        {chatStarted && (
          <div style={{ padding: '8px 14px', display: 'flex', gap: 8, overflowX: 'auto', borderTop: `1px solid ${tv.border}` }}>
            {(isPt ? [
              { label: '🔧 Materiais', q: 'Total gasto em materiais este ano, detalhe linha a linha?' },
              { label: '👷 Mão de obra', q: 'Total gasto em mão de obra e subempreiteiros este ano?' },
              { label: '📆 Este mês', q: 'Resultado líquido do mês em curso: receitas menos despesas menos contribuições?' },
              { label: '💳 SS trimestre atual', q: 'Quanto devo pagar à Segurança Social no trimestre atual?' },
              factures
                ? { label: '👥 Por cliente', q: 'Qual é a minha faturação por cliente este ano?' }
                : { label: '📊 Por serviço', q: 'Qual é a minha faturação por tipo de intervenção este ano?' },
              { label: '🧾 Top despesas', q: 'Quais são as minhas 5 maiores despesas do ano?' },
            ] : [
              { label: '🔧 Matériaux', q: 'Total dépensé en matériaux cette année, détail ligne par ligne ?' },
              { label: '👷 Main d\'œuvre', q: 'Total dépensé en main d\'œuvre et sous-traitance cette année ?' },
              { label: '📆 Ce mois', q: 'Résultat net du mois en cours : revenus moins charges moins cotisations ?' },
              { label: '💳 URSSAF T en cours', q: 'Combien je dois payer à l\'URSSAF pour le trimestre en cours ?' },
              factures
                ? { label: '👥 Par client', q: 'Quel est mon chiffre d\'affaires par client cette année ?' }
                : { label: '📊 Par service', q: 'Quel est mon chiffre d\'affaires par type d\'intervention cette année ?' },
              { label: '🧾 Top dépenses', q: 'Quelles sont mes 5 plus grosses dépenses de l\'année ?' },
            ]).map((s, i) => (
              <button key={i} onClick={() => sendMessage(s.q)}
                className="v22-btn v22-btn-sm lea-question" style={{ flexShrink: 0, background: tv.primaryLight, border: `1px solid ${tv.primaryBorder}`, color: 'var(--tv-text, #7A6000)', whiteSpace: 'nowrap', fontWeight: 500 }}>
                {s.label}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div style={{ borderTop: `1px solid ${tv.border}`, padding: 14, display: 'flex', gap: 10, alignItems: 'flex-end' }}>
          <textarea
            ref={inputRef as any}
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                sendMessage(inputValue)
              }
            }}
            placeholder={isPt
              ? 'Coloque a sua questão à Léa...\nEx: "Quanto gastei em materiais de janeiro a março?"\nEx: "Qual é o meu resultado líquido no 2.º trimestre?"'
              : 'Posez votre question à Léa...\nEx: "Combien j\'ai dépensé en matériaux de janvier à mars ?"\nEx: "Quel est mon bénéfice net sur le 2e trimestre ?"'}
            rows={3}
            className="v22-form-input"
            style={{ flex: 1, resize: 'none' }}
            disabled={isLoading}
          />
          <button
            onClick={() => sendMessage(inputValue)}
            disabled={!inputValue.trim() || isLoading}
            className="v22-btn v22-btn-primary"
            style={{ padding: '10px 18px', fontWeight: 700, fontSize: 13, flexShrink: 0, alignSelf: 'flex-end', opacity: (!inputValue.trim() || isLoading) ? 0.4 : 1 }}
          >
            {isLoading ? '⏳' : isPt ? '↑ Enviar' : '↑ Envoyer'}
          </button>
        </div>
        <div className="compta-lea-aide" style={{ padding: '0 14px 10px', fontSize: 10, color: tv.textMuted, textAlign: 'center' }}>
          {isPt ? 'Enter = enviar · Shift+Enter = nova linha' : 'Entrée = envoyer · Maj+Entrée = saut de ligne'}
        </div>
      </div>

      {/* Disclaimer */}
      <div className="v22-card" style={{ padding: 10, textAlign: 'center', fontSize: 11, color: tv.textMuted }}>
        {textesPays.avertissement}
      </div>
    </div>
  )
}

/* ══════════ COMPTABILITÉ SECTION ══════════ */

interface ComptabiliteSectionProps extends DocumentsDeLaPage {
  bookings: import('@/lib/types').Booking[]
  artisan: import('@/lib/types').Artisan
  services: import('@/lib/types').Service[]
  orgRole?: string
  navigateTo?: (page: string) => void
  /** Pays de la fiche d'une société BTP (lib/btp/pays-societe.ts) ; absent (artisan) : celui de la langue de l'écran. */
  pays?: Country
}

export default function ComptabiliteSection({ services, navigateTo, ...entree }: Readonly<ComptabiliteSectionProps>) {
  const { bookings, artisan, orgRole, relireDocuments } = entree
  const locale = useLocale()
  const isPt = locale === 'pt'
  const dateFmtLocale = isPt ? 'pt-PT' : 'fr-FR'
  const [activeComptaTab, setActiveComptaTab] = useState<'dashboard' | 'revenus' | 'depenses' | 'declaration' | 'assistant'>('dashboard')
  const {
    currentYear, currentMonth, isEntreprise, paysFiscal, tvaCountry,
    selectedYear, setSelectedYear, selectedPeriod, setSelectedPeriod, selectedMonth, setSelectedMonthC, getQuarter, periodeChoisie,
    expenses, showAddExpense, setShowAddExpense, expenseForm, setExpenseForm, saveExpense, deleteExpense, filteredExpenses, totalExpenses, totalDeLaCategorie,
    lecture, parFactures, ventes, ventesDeLaPeriode, ventesDeLAnnee,
    chiffreAffaires, chiffreAffairesHT, tvaCollectee, resultatNet, caParMois, annualHT, resultatFiscal,
    cotisationsSociales, impotRevenu, tvaDeductible, tvaCreditDebit, telechargerLaTva,
    tvaAutoActivate, tvaTogglingLoading, toggleTvaAutoActivate,
    revenusSearch, setRevenusSearch, revenusFilter, setRevenusFilter, filteredRevenus,
    depensesSearch, setDepensesSearch, depensesFilter, setDepensesFilter, searchedExpenses,
    annualHTDeLAnnee, annualCA, depensesDeLAnnee, horsTvaCetteAnnee, depensesPourLea, trimestresDeLAnnee, tvaFacturee, tvaFactureeSurLaPeriode,
  } = useComptabilite({ ...entree, isPt })
  const textesPays = TEXTES_DECLARATION[paysFiscal][isPt ? 'pt' : 'fr']

  const MONTH_NAMES = isPt
    ? ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    : ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc']
  const MONTH_FULL = MOIS[isPt ? 'pt' : 'fr']
  const EXPENSE_CATEGORIES = CATEGORIES_DE_DEPENSE.map(({ key, icon }) => ({ key, label: nomDeCategorie(key, isPt, textesPays), icon }))

  // Monthly revenue for chart
  const monthlyRevenue = caParMois.map((ca, m) => ({ month: MONTH_NAMES[m], ca }))

  const maxCA = Math.max(...monthlyRevenue.map(m => m.ca), 1)

  // Expense breakdown by category
  const expenseByCategory = EXPENSE_CATEGORIES.map(cat => ({ ...cat, total: totalDeLaCategorie(cat.key) }))
    .filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  // Declaration data
  const quarterLabels = isPt
    ? ['T1 (Jan-Mar)', 'T2 (Abr-Jun)', 'T3 (Jul-Set)', 'T4 (Out-Dez)']
    : ['T1 (Jan-Mars)', 'T2 (Avr-Juin)', 'T3 (Juil-Sept)', 'T4 (Oct-Déc)']
  // Micro-entrepreneur : seuil BTP (vente/fourniture) = 188 700 € ; services = 77 700 € (2024+)
  // Pour les artisans BTP, le seuil applicable est celui du commerce (art. 293B CGI)
  const seuilMicroFR = 188700 // Seuil BTP (activités mixtes vente + prestation)
  const isAutoEntrepreneur = !isEntreprise && (isPt ? annualHT < 200000 : annualHT < seuilMicroFR)

  const textesFiscaux = textesSociete(paysFiscal, isPt, selectedYear, new Date())
  const calendrierArtisan = isPt ? calendrierFiscalPt(false) : null
  const calendrierFiscal = isEntreprise ? textesFiscaux.calendrier : calendrierArtisan

  const formatEur = (v: number) => new Intl.NumberFormat(dateFmtLocale, { style: 'currency', currency: 'EUR' }).format(v)

  // ── Ventes : ce que les deux tableaux écrivent d'une facture, ou d'un rendez-vous s'il n'y a aucune facture ──
  const motsDesVentes = MOTS_DES_VENTES[parFactures ? 'factures' : 'rendezVous'][isPt ? 'pt' : 'fr']
  const etatEnMots = (etat: EtatVente) => ETATS_DES_VENTES[etat][isPt ? 'pt' : 'fr']
  const jourDe = ({ jour }: VenteComptable) => lireDateLocale(jour).toLocaleDateString(dateFmtLocale, { day: 'numeric', month: 'short' })
  const clientDe = ({ client }: VenteComptable) => client || (isPt ? 'Cliente' : 'Client')
  const travauxDe = ({ travaux, etat }: VenteComptable) => travaux || (etat === 'deduite' ? etatEnMots(etat) : motsDesVentes.nom)
  const etatDe = ({ etat, reste }: VenteComptable) => (
    <span className={`badge ${ETATS_DES_VENTES[etat].badge}`}>{reste === undefined ? etatEnMots(etat) : EN_PARTIE_PAYEE[isPt ? 'pt' : 'fr']}</span>
  )
  const etatsProposes: readonly EtatVente[] = parFactures ? ['encaissee', 'aEncaisser', 'soldee', 'deduite'] : ['encaissee']

  // Un chiffre incomplet le dit : il passerait sinon pour le bon dans une déclaration.
  const lectureEnCours = lecture === 'en cours'
  const sansDate = ventes.filter(({ jour }) => jour === '')
  // Sans détail : celles des montants de l'onglet ouvert. Le tableau de bord en a de toute l'année choisie, Léa de l'année en cours.
  const montrees = {
    dashboard: ventesDeLAnnee(selectedYear), assistant: ventesDeLAnnee(currentYear), revenus: ventesDeLaPeriode, declaration: ventesDeLaPeriode, depenses: [],
  }[activeComptaTab]
  const sansDetail = montrees.filter(({ tvaInconnue }) => tvaInconnue)
  const avis = [
    lectureEnCours && (isPt ? 'A ler as faturas…' : 'Lecture des factures en cours…'),
    lecture === 'en échec' && (isPt
      ? 'Não foi possível ler as faturas: estes valores podem estar incompletos.'
      : "Les factures n'ont pas pu être lues : ces chiffres peuvent être incomplets."),
    sansDate.length > 0 && (isPt
      ? `Faturas sem data, não incluídas nestes valores: ${combienEtLesquelles(sansDate)}.`
      : `Factures sans date, absentes de ces chiffres : ${combienEtLesquelles(sansDate)}.`),
    sansDetail.length > 0 && (isPt
      ? `Faturas sem detalhe, IVA não contabilizado: ${combienEtLesquelles(sansDetail)}.`
      : `Factures sans détail, TVA non comptée : ${combienEtLesquelles(sansDetail)}.`),
  ].filter(Boolean)

  // ── TVA : calcul status en temps réel ────────────────────────────────────
  // Sociétés au régime réel : toujours assujetties à la TVA (pas de franchise art. 293B). Un artisan qui la facture n'a plus de seuil.
  const tvaDeLArtisan = TVA_DE_L_ARTISAN[isPt ? 'pt' : 'fr']
  const artisanAvecTva = !isEntreprise && tvaFacturee
  const statutDeTva = (): TvaStatusResult => {
    if (isEntreprise) return assujettiALaTva(textesFiscaux.assujetti, textesFiscaux.message, tvaCountry, annualHT)
    if (artisanAvecTva) return assujettiALaTva(tvaDeLArtisan.titre, tvaDeLArtisan.message, tvaCountry, annualHT)
    return getTvaStatus(Math.max(annualHT, 0), tvaCountry)
  }
  const tvaStatus = statutDeTva()
  // Les titres (lib/tva-thresholds.ts et ci-dessus) commencent par un émoji suivi d'une espace : le nouveau design le
  // masque (.emoji-retro), le Rétro le garde.
  const titreTva = isPt ? tvaStatus.title.pt : tvaStatus.title.fr
  const finEmojiTva = (titreTva.codePointAt(0) ?? 0) >= 0x2190 ? titreTva.indexOf(' ') + 1 : 0

  const tv = useThemeVars(true)

  // (tabStyle and pillStyle removed — now using cpta-* CSS classes)


  return (
    <div>
      {/* ═══ Page Header ═══ */}
      <div className="v5-pg-t" style={{ display: 'flex', flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h1>{isPt ? 'Contabilidade & Fiscalidade' : 'Comptabilité & Fiscalité'}</h1>
          <p>{isPt ? 'Gestão contabil\u00edstica e agente IA Léa' : 'Gestion comptable et agent IA Léa'}</p>
        </div>
      </div>

      {/* ═══ Period Controls ═══ */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.65rem', marginBottom: '.85rem' }}>
        <div className="cpta-period-bar" style={{ margin: 0 }}>
          <div className="cpta-yr">
            <select value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))}>
              {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <span style={{ fontSize: 10, color: '#CCC' }}>{'\u25BE'}</span>
          </div>
        </div>
        <div className="cpta-vues" style={{ display: 'flex', gap: '.3rem' }}>
          {(['mois', 'trimestre', 'annee'] as const).map(p => (
            <button
              key={p}
              className={`cpta-view-btn${selectedPeriod === p ? ' active' : ''}`}
              onClick={() => setSelectedPeriod(p)}
            >
              {isPt
                ? (p === 'mois' ? 'M\u00eas' : p === 'trimestre' ? 'Trimestre' : 'Ano')
                : (p === 'mois' ? 'Mois' : p === 'trimestre' ? 'Trimestre' : 'Année')}
            </button>
          ))}
        </div>
      </div>

      {/* ═══ Month Bar ═══ */}
      {selectedPeriod === 'mois' && (
        <div className="cpta-month-bar">
          {MONTH_NAMES.map((m, i) => (
            <button
              key={i}
              className={`cpta-month${selectedMonth === i ? ' active' : ''}`}
              onClick={() => setSelectedMonthC(i)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      {selectedPeriod === 'trimestre' && (
        <div className="cpta-month-bar">
          {[0, 1, 2, 3].map(q => (
            <button
              key={q}
              className={`cpta-month${getQuarter() === q ? ' active' : ''}`}
              onClick={() => setSelectedMonthC(q * 3)}
              style={{ flex: 1 }}
            >
              {quarterLabels[q]}
            </button>
          ))}
        </div>
      )}

      {/* ═══ Tabs Bar ═══ */}
      <div className="cpta-tabs">
        {([
          { key: 'dashboard' as const, label: isPt ? 'Painel' : 'Tableau de bord' },
          { key: 'revenus' as const, label: isPt ? 'Receitas' : 'Revenus' },
          { key: 'depenses' as const, label: isPt ? 'Despesas' : 'Dépenses' },
          { key: 'declaration' as const, label: isPt ? 'Declara\u00e7ão' : 'Déclaration' },
          { key: 'assistant' as const, label: isPt ? 'Assistente IA' : 'Assistant IA' },
        ]).map(t => (
          <button
            key={t.key}
            className={`cpta-tab${activeComptaTab === t.key ? ' active' : ''}`}
            onClick={() => setActiveComptaTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {avis.length > 0 && activeComptaTab !== 'depenses' && (
        <output className="encadre-doux" style={{ background: 'var(--tv-pending-bg, #FFF8E1)', border: '1px solid var(--tv-pending-bg, #FFE082)', borderRadius: 5, padding: '.65rem .75rem', marginBottom: '.85rem', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span>{avis.join(' ')}</span>
          {lecture === 'en échec' && relireDocuments && (
            <button type="button" className="v5-btn v5-btn-sm" onClick={relireDocuments}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
          )}
        </output>
      )}

      {/* ══════════════════════════════════════════════════════════════
           TAB 1: TABLEAU DE BORD
         ══════════════════════════════════════════════════════════════ */}
      {activeComptaTab === 'dashboard' && (
        <div>
          {/* KPI Grid */}
          <div className="cpta-kpi-g">
            <div className="cpta-kpi">
              <div className="cpta-kpi-lbl">{isPt ? 'Fatura\u00e7ão c/IVA' : "Chiffre d'affaires TTC"}</div>
              <div className="cpta-kpi-val green">{formatEur(chiffreAffaires)}</div>
              <div className="cpta-kpi-sub">{parFactures ? facturesEtAvoirs(ventesDeLaPeriode, isPt) : `${ventesDeLaPeriode.length} ${motsDesVentes.nombre}`}</div>
            </div>
            <div className="cpta-kpi">
              <div className="cpta-kpi-lbl">{isPt ? 'Fatura\u00e7ão s/IVA' : 'CA Hors Taxes'}</div>
              <div className="cpta-kpi-val orange">{formatEur(chiffreAffairesHT)}</div>
              <div className="cpta-kpi-sub">{isPt ? 'IVA:' : 'TVA :'} {formatEur(tvaCollectee)}</div>
            </div>
            <div className="cpta-kpi">
              <div className="cpta-kpi-lbl">{isPt ? 'Despesas dedut\u00edveis' : 'Charges déductibles'}</div>
              <div className="cpta-kpi-val red">{formatEur(totalExpenses)}</div>
              <div className="cpta-kpi-sub">{filteredExpenses.length} {isPt ? 'despesa(s)' : 'dépense(s)'}{tvaDeductible > 0 && (isPt ? ', sem IVA' : ', hors TVA')}</div>
            </div>
            <div className="cpta-kpi">
              <div className="cpta-kpi-lbl">{isPt ? 'Resultado l\u00edquido' : 'Résultat net'}</div>
              <div className={`cpta-kpi-val ${resultatNet >= 0 ? 'green' : 'red neg'}`}>{formatEur(resultatNet)}</div>
              <div className="cpta-kpi-sub">{isPt ? 'antes de impostos' : 'avant imp\u00f4ts'}</div>
            </div>
          </div>

          {/* TVA Banner */}
          <div className="cpta-tva-banner">
            <div className="cpta-tva-top">
              <div className="cpta-tva-left">
                <span className="emoji-retro" style={{ fontSize: 14 }}>{'\uD83D\uDCCA'}</span>
                <span className="cpta-tva-title">{finEmojiTva > 0 && <span className="emoji-retro emoji-titre">{titreTva.slice(0, finEmojiTva)}</span>}{titreTva.slice(finEmojiTva)}</span>
                <span className="cpta-tva-badge">{isPt ? tvaStatus.badge.pt : tvaStatus.badge.fr}</span>
              </div>
              <span className="cpta-tva-link" onClick={() => setActiveComptaTab('declaration')}>
                {isPt ? 'Ver detalhes \u2192' : 'Voir détails \u2192'}
              </span>
            </div>
            <div className="cpta-tva-desc">{isPt ? tvaStatus.message.pt : tvaStatus.message.fr}</div>
            {!artisanAvecTva && (
              <div className="cpta-tva-prog">
                <span style={{ fontSize: 10, color: '#999' }}>0</span>
                <div className="cpta-tva-prog-bg">
                  <div className="cpta-tva-prog-fill" style={{ width: `${Math.min(tvaStatus.percent, 100)}%` }} />
                </div>
                <span className="cpta-tva-prog-label">{tvaStatus.percent}% {isPt ? 'do limite' : 'du seuil'}</span>
                <span style={{ fontSize: 10, color: '#999' }}>
                  {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(tvaStatus.seuil)}
                </span>
              </div>
            )}
          </div>

          {/* CA Chart */}
          <div className="cpta-chart-card">
            <div className="cpta-chart-title"><span className="emoji-retro emoji-titre">{'\uD83D\uDCC8'} </span>{isPt ? `Evolu\u00e7ão da fatura\u00e7ão mensal ${selectedYear}` : `\u00c9volution du CA mensuel ${selectedYear}`}</div>
            <div className="cpta-bars">
              {monthlyRevenue.map((m, i) => (
                <div key={i} className="cpta-bar-col">
                  <div
                    className={`cpta-bar ${m.ca > 0 ? 'filled' : 'empty'}`}
                    style={{ height: `${Math.max(4, (m.ca / maxCA) * 100)}%` }}
                    title={`${m.month}: ${formatEur(m.ca)}`}
                    onClick={() => setSelectedMonthC(i)}
                  />
                </div>
              ))}
            </div>
            <div className="cpta-bar-months">
              {monthlyRevenue.map((m, i) => (
                <button
                  key={i}
                  className={`cpta-bar-lbl${selectedMonth === i ? ' active' : ''}`}
                  onClick={() => setSelectedMonthC(i)}
                >
                  {m.month}
                </button>
              ))}
            </div>
          </div>

          {/* Bottom Stats */}
          <div className="cpta-bottom-g">
            <div className="cpta-stat-card">
              <div className="cpta-stat-icon">{'\u2705'}</div>
              <div className="cpta-stat-title">{isPt ? 'Estatuto fiscal' : 'Statut fiscal'}</div>
              <div className="cpta-stat-val" style={{ fontSize: 14 }}>
                {isEntreprise
                  ? textesFiscaux.statut
                  : isPt
                    ? (isAutoEntrepreneur ? 'Regime Simplificado' : 'Ultrapassou o limite!')
                    : (isAutoEntrepreneur ? 'Micro-entrepreneur' : 'Dépassement plafond !')}
              </div>
              <div className="cpta-stat-sub">
                {isEntreprise
                  ? textesFiscaux.taux
                  : isPt
                    ? 'Regime Simplificado (Recibos Verdes)'
                    : (artisanAvecTva ? 'Assujetti à la TVA' : 'Franchise en base TVA')}
              </div>
            </div>
            <div className="cpta-stat-card">
              <div className="cpta-stat-icon">{'\uD83E\uDDFE'}</div>
              <div className="cpta-stat-title">{isEntreprise ? textesFiscaux.estime : (isPt ? 'Contrib. estimadas' : 'Cotisations estimées')}</div>
              <div className="cpta-stat-val" style={{ color: 'var(--tv-text, #43A047)' }}>{formatEur(isEntreprise ? impotRevenu : cotisationsSociales)}</div>
              <div className="cpta-stat-sub">
                {isEntreprise
                  ? textesFiscaux.surResultat
                  : isPt ? '21,4% SS sobre rend. relevante' : '21,2% du CA HT annuel'}
              </div>
            </div>
            <div className="cpta-stat-card">
              <div className="cpta-stat-icon">{'\uD83D\uDCC5'}</div>
              <div className="cpta-stat-title">{isPt ? 'Pr\u00f3xima declara\u00e7ão' : 'Prochaine déclaration'}</div>
              <div className="cpta-stat-val" style={{ fontSize: 15 }}>
                {isEntreprise ? textesFiscaux.prochaineDeclaration : isPt ? prochaineDeclarationIvaPt(new Date()) : (() => {
                  // Un trimestre se déclare à l'URSSAF jusqu'à la fin du mois qui le suit : en janvier, l'échéance est le 31 janvier.
                  const q = Math.ceil(currentMonth / 3) % 4
                  const dates = ['31 Jan', '30 Avril', '31 Juillet', '31 Oct']
                  return dates[q] || 'Voir calendrier'
                })()}
              </div>
              <div className="cpta-stat-sub">
                {isEntreprise
                  ? textesFiscaux.declaration
                  : (isPt ? 'Declara\u00e7ão Peri\u00f3dica IVA' : 'Déclaration URSSAF trimestrielle')}
              </div>
            </div>
          </div>

          {/* Journal de ventes */}
          <div className="v5-card" style={{ marginBottom: '1rem' }}>
            <div className="v5-st">
              {isPt
                ? `Jornal de vendas: ${periodeChoisie}`
                : `Journal de ventes — ${periodeChoisie}`}
            </div>
            {ventesDeLaPeriode.length === 0 ? (
              <div className="etat-vide etat-vide-t" style={{ padding: 30, textAlign: 'center', color: '#999', fontSize: 12 }}>
                {motsDesVentes.vide}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="v5-dt">
                  <thead>
                    <tr>
                      <th>{isPt ? 'Data' : 'Date'}</th>
                      <th>{isPt ? 'Pe\u00e7a' : 'Pi\u00e8ce'}</th>
                      <th>{isPt ? 'Descri\u00e7ão' : 'Libellé'}</th>
                      <th>{isPt ? 'Débito' : 'Débit'}</th>
                      <th>{isPt ? 'Crédito' : 'Crédit'}</th>
                      <th>{isPt ? 'Estado' : 'Statut'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Un avoir s'écrit à l'envers, au débit. Un rendez-vous n'a pas de numéro de facture. */}
                    {ventesDeLaPeriode.map(vente => (
                      <tr key={vente.cle}>
                        <td>{jourDe(vente)}</td>
                        <td style={{ fontWeight: 600 }}>{vente.piece || '—'}</td>
                        <td>{clientDe(vente)} — {travauxDe(vente)}</td>
                        <td style={vente.ttc < 0 ? { fontWeight: 600 } : undefined}>{vente.ttc < 0 ? formatEur(-vente.ttc) : '—'}</td>
                        <td style={vente.ttc < 0 ? undefined : { fontWeight: 600, color: 'var(--tv-green, #2E7D32)' }}>{vente.ttc < 0 ? '—' : formatEur(vente.ttc)}</td>
                        <td>{etatDe(vente)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
           TAB 2: REVENUS
         ══════════════════════════════════════════════════════════════ */}
      {activeComptaTab === 'revenus' && (
        <div>
          {/* Search bar */}
          <div style={{ display: 'flex', gap: 8, marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="v5-fi"
              placeholder={isPt ? 'Pesquisar uma fatura, um cliente\u2026' : 'Rechercher une facture, un client\u2026'}
              value={revenusSearch}
              onChange={e => setRevenusSearch(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            />
            <select
              className="v5-filter-sel"
              value={revenusFilter}
              onChange={e => setRevenusFilter(e.target.value)}
            >
              <option value="all">{isPt ? 'Todos os estados' : 'Tous statuts'}</option>
              {etatsProposes.map(etat => <option key={etat} value={etat}>{etatEnMots(etat)}</option>)}
            </select>
            <button
              className="v5-btn v5-btn-p"
              onClick={() => navigateTo?.('factures')}
              title={isPt ? 'Abrir o módulo Faturas' : 'Ouvrir le module Factures'}
            >
              + {isPt ? 'Nova fatura' : 'Nouvelle facture'}
            </button>
          </div>

          {/* Revenue table */}
          <div className="v5-card carte-tableau" style={{ overflow: 'hidden', padding: 0 }}>
            {filteredRevenus.length === 0 ? (
              <div className="etat-vide etat-vide-t" style={{ padding: 40, textAlign: 'center', color: '#999', fontSize: 12 }}>
                {isPt ? 'Nenhuma receita encontrada' : 'Aucun revenu trouvé'}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="v5-dt">
                  <thead>
                    <tr>
                      <th>{isPt ? 'Data' : 'Date'}</th>
                      <th>{motsDesVentes.colonne}</th>
                      <th>{isPt ? 'Cliente' : 'Client'}</th>
                      <th>{isPt ? 's/IVA' : 'HT'}</th>
                      <th>{isPt ? 'c/IVA' : 'TTC'}</th>
                      <th>{isPt ? 'Estado' : 'Statut'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRevenus.map(vente => (
                      <tr key={vente.cle}>
                        <td>{jourDe(vente)}</td>
                        <td style={{ fontWeight: 600 }}>{[vente.piece, travauxDe(vente)].filter(Boolean).join(' · ')}</td>
                        <td>{clientDe(vente)}</td>
                        <td>{formatEur(vente.ht)}</td>
                        <td style={{ fontWeight: 600 }}>{formatEur(vente.ttc)}</td>
                        <td>{etatDe(vente)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
           TAB 3: DEPENSES
         ══════════════════════════════════════════════════════════════ */}
      {activeComptaTab === 'depenses' && (
        <div>
          {/* Société BTP seulement (règle n° 1) : dépenses saisies dans chaque obra — matériaux, gasolina, portagens —
              en lecture seule, pour la période choisie (29/11/2026). */}
          {isEntreprise && (
            <DepensesParObra
              isPt={isPt}
              periode={{
                annee: selectedYear,
                mois: selectedPeriod === 'mois' ? selectedMonth : undefined,
                trimestre: selectedPeriod === 'trimestre' ? getQuarter() : undefined,
              }}
              onOuvrirObras={navigateTo ? () => navigateTo('chantiers') : undefined}
            />
          )}
          {/* Search bar */}
          <div style={{ display: 'flex', gap: 8, marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="v5-fi"
              placeholder={isPt ? 'Pesquisar uma despesa, um fornecedor\u2026' : 'Rechercher une charge, un fournisseur\u2026'}
              value={depensesSearch}
              onChange={e => setDepensesSearch(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            />
            <select
              className="v5-filter-sel"
              value={depensesFilter}
              onChange={e => setDepensesFilter(e.target.value)}
            >
              <option value="all">{isPt ? 'Todas as categorias' : 'Toutes catégories'}</option>
              {EXPENSE_CATEGORIES.map(c => (
                <option key={c.key} value={c.key}>{c.icon} {c.label}</option>
              ))}
            </select>
            <button className="v5-btn v5-btn-p" onClick={() => setShowAddExpense(true)}>
              + {isPt ? 'Adicionar despesa' : 'Ajouter une charge'}
            </button>
          </div>

          {/* Add expense form */}
          {showAddExpense && (
            <div className="v5-card" style={{ marginBottom: '1rem', border: '2px solid var(--tv-primary-border, #FFC107)' }}>
              <div className="v5-st">{isPt ? 'Nova despesa dedut\u00edvel' : 'Nouvelle charge déductible'}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Descri\u00e7ão *' : 'Libellé *'}</label>
                  <input value={expenseForm.label} onChange={e => setExpenseForm(p => ({ ...p, label: e.target.value }))}
                    placeholder={isPt ? 'Ex: Compra de parafusos e buchas' : 'Ex: Achat vis et boulons'} className="v5-fi" />
                </div>
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Montante c/IVA (\u20ac) *' : 'Montant TTC (\u20ac) *'}</label>
                  <input type="number" value={expenseForm.amount} onChange={e => setExpenseForm(p => ({ ...p, amount: e.target.value }))}
                    placeholder="0.00" className="v5-fi" />
                </div>
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Categoria' : 'Catégorie'}</label>
                  <select value={expenseForm.category} onChange={e => setExpenseForm(p => ({ ...p, category: e.target.value }))} className="v5-fi">
                    {EXPENSE_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.icon} {c.label}</option>)}
                  </select>
                </div>
                <div className="v5-fg">
                  <label className="v5-fl">{isPt ? 'Data' : 'Date'}</label>
                  <input type="date" value={expenseForm.date} onChange={e => setExpenseForm(p => ({ ...p, date: e.target.value }))} className="v5-fi" />
                </div>
                <div className="v5-fg" style={{ gridColumn: 'span 2' }}>
                  <label className="v5-fl">{isPt ? 'Notas (opcional)' : 'Notes (optionnel)'}</label>
                  <input value={expenseForm.notes} onChange={e => setExpenseForm(p => ({ ...p, notes: e.target.value }))}
                    placeholder={isPt ? 'N\u00famero de fatura, fornecedor...' : 'Numéro de facture, fournisseur...'} className="v5-fi" />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setShowAddExpense(false)} className="v5-btn" style={{ flex: 1 }}>{isPt ? 'Cancelar' : 'Annuler'}</button>
                <button onClick={saveExpense} disabled={!expenseForm.label || !expenseForm.amount}
                  className="v5-btn v5-btn-p" style={{ flex: 1, opacity: (!expenseForm.label || !expenseForm.amount) ? 0.5 : 1 }}>
                  {isPt ? 'Guardar' : 'Enregistrer'}
                </button>
              </div>
            </div>
          )}

          {/* Expense KPI by top 4 categories */}
          {expenseByCategory.length > 0 && (
            <div className="cpta-kpi-g" style={{ marginBottom: '1rem' }}>
              {expenseByCategory.slice(0, 4).map(c => {
                const colorMap: Record<string, string> = {
                  materiel: '#1565C0', mainoeuvre: '#7B1FA2', outillage: '#EF6C00',
                  transport: '#00838F', assurance: '#2E7D32', formation: '#4527A0',
                  logiciel: '#1565C0', telephone: '#00695C', comptable: '#5D4037',
                  publicite: '#AD1457', bureau: '#37474F', autre: '#555',
                }
                const count = expenses.filter(e => e.category === c.key && e.date && lireDateLocale(e.date).getFullYear() === selectedYear).length
                return (
                  <div key={c.key} className="cpta-kpi">
                    <div className="cpta-kpi-lbl">{c.label}</div>
                    <div className="cpta-kpi-val compta-charge-val" style={{ color: colorMap[c.key] || '#555', fontSize: 20 }}>{formatEur(c.total)}</div>
                    <div className="cpta-kpi-sub">{count} {isPt ? 'compra(s)' : 'achat(s)'}</div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Expenses table */}
          <div className="v5-card carte-tableau" style={{ overflow: 'hidden', padding: 0 }}>
            {searchedExpenses.length === 0 ? (
              <div className="etat-vide" style={{ padding: 40, textAlign: 'center', color: '#999' }}>
                <div className="etat-vide-ic" style={{ fontSize: 32, marginBottom: 10 }}>{'\uD83E\uDDFE'}</div>
                <div className="etat-vide-t" style={{ fontSize: 12 }}>{isPt ? 'Nenhuma despesa registada neste per\u00edodo' : 'Aucune charge enregistrée sur cette période'}</div>
                <button onClick={() => setShowAddExpense(true)} className="v5-btn v5-btn-sm" style={{ marginTop: 10 }}>
                  + {isPt ? 'Adicionar despesa' : 'Ajouter une charge'}
                </button>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="v5-dt">
                  <thead>
                    <tr>
                      <th>{isPt ? 'Data' : 'Date'}</th>
                      <th>{isPt ? 'Descri\u00e7ão' : 'Libellé'}</th>
                      <th>{isPt ? 'Categoria' : 'Catégorie'}</th>
                      <th>{isPt ? 'Montante' : 'Montant'}</th>
                      <th>{isPt ? 'Notas' : 'Notes'}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {searchedExpenses.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map(e => {
                      const cat = EXPENSE_CATEGORIES.find(c => c.key === e.category)
                      const badgeColor: Record<string, string> = {
                        materiel: 'badge-blue', mainoeuvre: 'badge-purple', outillage: 'badge-orange',
                        transport: 'badge-green', assurance: 'badge-green', formation: 'badge-blue',
                        logiciel: 'badge-blue', telephone: 'badge-gray', comptable: 'badge-gray',
                        publicite: 'badge-yellow', bureau: 'badge-gray', autre: 'badge-gray',
                      }
                      return (
                        <tr key={e.id}>
                          <td>{e.date ? lireDateLocale(e.date).toLocaleDateString(dateFmtLocale, { day: 'numeric', month: 'short' }) : '—'}</td>
                          <td style={{ fontWeight: 600 }}>{e.label}</td>
                          <td><span className={`badge ${badgeColor[e.category || 'autre'] || 'badge-gray'}`}>{cat?.label || e.category}</span></td>
                          <td style={{ fontWeight: 600 }}>{formatEur(parseFloat(String(e.amount ?? 0)))}</td>
                          <td className="aide-champ" style={{ color: 'var(--tv-text-mid, #888)', fontSize: 11 }}>{e.notes || '—'}</td>
                          <td>
                            <button
                              onClick={() => deleteExpense(e.id ?? '')}
                              className="v5-btn v5-btn-d v5-btn-sm"
                              title={isPt ? 'Eliminar' : 'Supprimer'}
                            >
                              {'\uD83D\uDDD1'}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
           TAB 4: DECLARATION
         ══════════════════════════════════════════════════════════════ */}
      {activeComptaTab === 'declaration' && (
        <div>
          {parFactures && (
            <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', margin: '0 0 .75rem' }}>
              {isPt ? 'Estes valores incluem todas as faturas emitidas, pagas ou não.' : 'Ces montants comprennent toutes les factures émises, payées ou non.'}
            </p>
          )}
          {!tvaFactureeSurLaPeriode && (
            <p className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #666)', margin: '0 0 .75rem' }}>{tvaDeLArtisan.pasFacturee}</p>
          )}
          {/* TVA + Calendar grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '.75rem', marginBottom: '1rem' }}>
            {/* TVA Declaration Card */}
            <div className="v5-card">
              <div className="v5-st">
                {textesPays.titre(periodeChoisie)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.5rem', marginBottom: '.75rem' }}>
                <div className="tuile-chiffre" style={{ background: 'var(--tv-bg, #F5F5F5)', borderRadius: 5, padding: '.75rem' }}>
                  <div style={{ fontSize: 10, color: '#999', marginBottom: 3, textTransform: 'uppercase', fontWeight: 600 }}>
                    {isPt ? 'IVA cobrado' : 'TVA collectée'}
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#1a1a1a' }}>{formatEur(tvaCollectee)}</div>
                </div>
                <div className="tuile-chiffre" style={{ background: 'var(--tv-bg, #F5F5F5)', borderRadius: 5, padding: '.75rem' }}>
                  <div style={{ fontSize: 10, color: '#999', marginBottom: 3, textTransform: 'uppercase', fontWeight: 600 }}>
                    {isPt ? 'IVA dedut\u00edvel' : 'TVA déductible'}
                  </div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#1a1a1a' }}>{formatEur(tvaDeductible)}</div>
                </div>
              </div>
              <div className="encadre-doux compta-tva-solde" style={{ background: tvaCreditDebit >= 0 ? 'var(--tv-pending-bg, #FFF8E1)' : 'var(--tv-green-light, #E8F5E9)', border: `1px solid ${tvaCreditDebit >= 0 ? 'var(--tv-pending-bg, #FFE082)' : 'var(--tv-green-light, #A5D6A7)'}`, borderRadius: 5, padding: '.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 10, color: tvaCreditDebit >= 0 ? 'var(--tv-text-secondary, #8B7D00)' : 'var(--tv-green, #2E7D32)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.2px' }}>
                    {tvaCreditDebit >= 0
                      ? (isPt ? 'IVA a pagar' : 'TVA \u00e0 payer')
                      : (isPt ? 'Crédito de IVA' : 'Crédit de TVA')}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', marginTop: 2 }}>
                    {tvaCreditDebit >= 0
                      ? (isPt ? 'Montante a entregar ao Estado' : 'Montant \u00e0 reverser')
                      : (isPt ? 'Montante recuper\u00e1vel na pr\u00f3xima declara\u00e7ão' : 'Montant récupérable sur prochaine déclaration')}
                  </div>
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: tvaCreditDebit >= 0 ? 'var(--tv-text, #F57C00)' : 'var(--tv-green, #2E7D32)' }}>
                  {tvaCreditDebit < 0 ? '\u2212' : ''}{formatEur(Math.abs(tvaCreditDebit))}
                </div>
              </div>
              <div style={{ marginTop: '.75rem', display: 'flex', gap: '.4rem' }}>
                <a
                  href={textesPays.portail}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="v5-btn v5-btn-p"
                  style={{ flex: 1, textDecoration: 'none', textAlign: 'center' }}
                >
                  {'\uD83D\uDCE4'} {textesPays.deposer}
                </a>
                <button
                  className="v5-btn"
                  onClick={telechargerLaTva}
                >
                  {'\uD83D\uDCE5'} {isPt ? 'Descarregar CSV' : 'Télécharger CSV'}
                </button>
              </div>
            </div>

            {/* Fiscal Calendar */}
            <div className="v5-card">
              <div className="v5-st">{isPt ? `Calend\u00e1rio fiscal ${selectedYear}` : `Calendrier fiscal ${selectedYear}`}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                {(calendrierFiscal ? calendrierFiscal.map((echeance, i) => ({
                  title: echeance.titre,
                  sub: echeance.detail,
                  badge: echeance.date,
                  badgeClass: ['badge-yellow', 'badge-blue', 'badge-orange', 'badge-gray'][i] ?? 'badge-gray',
                  highlight: i === 0,
                })) : [
                  { title: 'Déclaration URSSAF', sub: 'Trimestrielle', badge: '15 mai', badgeClass: 'badge-yellow', highlight: true },
                  { title: 'CFE — Cotisation fonci\u00e8re', sub: 'Avis d\'imposition', badge: '15 mars', badgeClass: 'badge-blue', highlight: false },
                  { title: 'Déclaration revenus', sub: 'Mod\u00e8le 2042-C-PRO', badge: `30 avr. \u26A0\uFE0F`, badgeClass: 'badge-orange', highlight: false },
                  { title: 'Déclaration TVA + acompte IS', sub: '2e versement', badge: '31 juil.', badgeClass: 'badge-gray', highlight: false },
                ]).map((item, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '.5rem .65rem', borderRadius: 4,
                    background: item.highlight ? 'var(--tv-primary-bg, #FFF8E1)' : 'var(--tv-bg, #F5F5F5)',
                    borderLeft: item.highlight ? '3px solid var(--tv-primary-border, #FFC107)' : 'none',
                  }}
                    className="bande-etat"
                  >
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 600 }}>{item.title}</div>
                      <div style={{ fontSize: 10, color: '#999' }}>{item.sub}</div>
                    </div>
                    <span className={`badge ${item.badgeClass}`}>{item.badge}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* IS Grid */}
          <div className="v5-card">
            <div className="v5-st">
              {isEntreprise
                ? textesFiscaux.titreImpot
                : (isPt ? `Impostos estimados ${selectedYear}` : `Imp\u00f4t estimé ${selectedYear}`)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '.75rem' }}>
              <div className="tuile-chiffre" style={{ textAlign: 'center', padding: '.75rem', background: 'var(--tv-bg, #F5F5F5)', borderRadius: 5 }}>
                <div style={{ fontSize: 10, color: '#999', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>
                  {isPt ? 'Resultado fiscal' : 'Résultat fiscal'}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: resultatFiscal >= 0 ? 'var(--tv-text, #1a1a1a)' : 'var(--tv-red, #E53935)' }}>
                  {formatEur(resultatFiscal)}
                </div>
              </div>
              <div className="tuile-chiffre" style={{ textAlign: 'center', padding: '.75rem', background: 'var(--tv-bg, #F5F5F5)', borderRadius: 5 }}>
                <div style={{ fontSize: 10, color: '#999', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>
                  {isEntreprise
                    ? textesFiscaux.tauxApplicable
                    : (isPt ? 'Taxa aplic\u00e1vel' : 'Taux applicable')}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tv-text, #1565C0)' }}>
                  {isEntreprise ? textesFiscaux.valeurTaux : isPt ? '21,4% SS' : '21,2% URSSAF'}
                </div>
              </div>
              <div className="tuile-chiffre" style={{ textAlign: 'center', padding: '.75rem', background: 'var(--tv-bg, #F5F5F5)', borderRadius: 5 }}>
                <div style={{ fontSize: 10, color: '#999', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>
                  {isEntreprise ? textesFiscaux.estime : (isPt ? 'Contribui\u00e7\u00f5es est.' : 'Cotisations est.')}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tv-green, #43A047)' }}>
                  {formatEur(isEntreprise ? impotRevenu : cotisationsSociales)}
                </div>
              </div>
              <div className="tuile-chiffre" style={{ textAlign: 'center', padding: '.75rem', background: 'var(--tv-primary-bg, #FFF8E1)', borderRadius: 5, border: '1px solid var(--tv-primary-border, #FFE082)' }}>
                <div style={{ fontSize: 10, color: 'var(--tv-text-secondary, #8B7D00)', textTransform: 'uppercase', fontWeight: 600, marginBottom: 4 }}>
                  {isPt ? 'Provisão aconselhada' : 'Provision conseillée'}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tv-primary, #F57C00)' }}>
                  {formatEur(Math.max(0, isEntreprise ? impotRevenu * 0.25 : cotisationsSociales / 4))}
                </div>
              </div>
            </div>
          </div>

          {/* TVA auto-activate toggle */}
          <div className="v5-card" style={{ marginTop: '.75rem' }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a', marginBottom: 2 }}>
                  {isPt
                    ? '\uD83D\uDD14 Ativar IVA automaticamente ao ultrapassar o limite'
                    : '\uD83D\uDD14 Activer la TVA automatiquement d\u00e8s dépassement du seuil'}
                </div>
                <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #888)' }}>
                  {isPt
                    ? 'Receba alertas imediatos e acompanhe a sua obriga\u00e7ão de registo no IVA'
                    : 'Recevez des alertes immédiates et suivez votre obligation de passage \u00e0 la TVA'}
                </div>
              </div>
              <button
                onClick={() => toggleTvaAutoActivate(!tvaAutoActivate)}
                disabled={tvaTogglingLoading}
                aria-pressed={tvaAutoActivate}
                style={{
                  flexShrink: 0, width: 44, height: 24, borderRadius: 12,
                  background: tvaAutoActivate ? 'var(--tv-toggle-on, #FFC107)' : 'var(--tv-toggle-off, #E0E0E0)',
                  border: 'none', cursor: tvaTogglingLoading ? 'not-allowed' : 'pointer',
                  position: 'relative', transition: 'background 0.2s',
                  opacity: tvaTogglingLoading ? 0.6 : 1,
                }}
              >
                <span style={{
                  position: 'absolute', top: 3, borderRadius: '50%',
                  width: 18, height: 18, background: '#fff',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                  left: tvaAutoActivate ? 23 : 3,
                  transition: 'left 0.2s',
                }} />
              </button>
            </div>
          </div>

        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
           TAB 5: ASSISTANT IA (design v7) — FAQ en chips haut + chat pleine largeur
         ══════════════════════════════════════════════════════════════ */}
      {/* Pendant la lecture des factures, aucune question ne part : Léa répondrait sur un compte vide. */}
      {activeComptaTab === 'assistant' && (
        <fieldset disabled={lectureEnCours} style={{ display: 'flex', flexDirection: 'column', gap: '.75rem', width: '100%', minWidth: 0, margin: 0, padding: 0, border: 0 }}>
          {/* FAQ chips — ribbon haut */}
          <div className="card" style={{ padding: '.65rem .9rem' }}>
            <div className="st" style={{ marginBottom: '.5rem' }}>{isPt ? 'Perguntas frequentes' : 'Questions fréquentes'}</div>
            <div className="puces-choix" style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
              {[
                isPt ? '💡 Qual é a minha taxa de IVA aplicável?' : '💡 Quel est mon taux de TVA applicable ?',
                isPt ? `📊 Resumo do mês de ${MONTH_FULL[currentMonth]} ${currentYear}` : `📊 Résumé du mois de ${MONTH_FULL[currentMonth]} ${currentYear}`,
                isPt ? '📅 Próximas obrigações fiscais?' : '📅 Prochaines obligations fiscales ?',
                isPt ? '🧾 Como otimizar as minhas despesas?' : '🧾 Comment optimiser mes charges ?',
                isPt ? `📈 Projeção do volume de negócios fim de ${currentYear}` : `📈 Projection CA fin d'année ${currentYear}`,
              ].map((q, i) => (
                <button
                  key={i}
                  className="btn"
                  style={{ padding: '.35rem .75rem', fontSize: '.85rem', lineHeight: 1.3, cursor: 'pointer', borderRadius: '16px' }}
                  onClick={() => window.dispatchEvent(new CustomEvent('lea-ask', { detail: q }))}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
          {/* Chat Léa — pleine largeur */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
            <AgentComptable
              bookings={bookings}
              factures={parFactures ? ventes : undefined}
              artisan={artisan}
              services={services}
              expenses={depensesPourLea}
              annualHT={annualHTDeLAnnee}
              annualCA={annualCA}
              totalExpenses={depensesDeLAnnee}
              horsTva={horsTvaCetteAnnee}
              quarterData={trimestresDeLAnnee}
              currentMonth={currentMonth}
              currentYear={currentYear}
              formatEur={formatEur}
              orgRole={orgRole}
              paysFiscal={paysFiscal}
            />
          </div>
        </fieldset>
      )}
    </div>
  )
}
