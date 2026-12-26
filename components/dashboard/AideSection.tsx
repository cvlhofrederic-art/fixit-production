'use client'

import { useState } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { CONTACT_EMAIL } from '@/lib/constants'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import { useThemeVars } from './useThemeVars'

type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

interface AideSectionProps {
  navigateTo: (page: string) => void
  orgRole?: OrgRole
  /** Pays de la fiche d'une société BTP (le DC4 et le SIRET sont français) ; absent : celui de la langue. */
  pays?: Country
}

// Autres rôles (conciergerie, gestionnaire : design V22) : questions de l'ancienne aide de l'artisan, gardées telles
// quelles. L'artisan a les siennes en design V5, plus bas.
const FAQ_ITEMS_AUTRES_ROLES_FR = [
  { q: 'Comment créer un devis ?', a: 'Depuis la sidebar, cliquez sur Devis puis + Nouveau devis. Renseignez le client, la prestation et le montant HT. Le devis est généré automatiquement et peut être envoyé par email.' },
  { q: 'Comment valider un ordre de mission ?', a: "Rendez-vous dans Ordres de mission (Communication), cliquez sur l'ordre concerné. Dans le panel Actions, cliquez sur Valider la mission. Vous pouvez saisir votre heure d'arrivée et associer des documents." },
  { q: 'Comment renouveler un document de conformité ?', a: "Dans Wallet Conformité (Profil Pro), les documents proches de l'expiration sont mis en évidence. Cliquez sur Renouveler à côté du document concerné." },
  { q: 'Comment activer ou désactiver un module ?', a: 'Dans Modules (Conta), vous pouvez activer ou désactiver chaque module via le toggle ON/OFF. Les modules désactivés disparaissent de votre sidebar.' },
  { q: 'Mon lien de réservation est-il personnalisable ?', a: 'Votre lien est automatiquement généré depuis votre nom de profil. Pour le modifier, changez votre nom dans Paramètres → Profil et sauvegardez.' },
  { q: 'Comment exporter mes données ?', a: 'Depuis Statistiques ou le tableau de bord, cliquez sur Exporter. Choisissez le format (PDF, Excel, CSV) et la période souhaitée.' },
]
const FAQ_ITEMS_AUTRES_ROLES_PT = [
  { q: 'Como criar um orçamento?', a: 'Na barra lateral, clique em Orçamentos e depois em + Novo orçamento. Preencha o cliente, o serviço e o valor sem IVA. O orçamento é gerado automaticamente e pode ser enviado por e-mail.' },
  { q: 'Como validar uma ordem de serviço?', a: 'Vá a Ordens de serviço (Comunicação), clique na ordem em questão. No painel Ações, clique em Validar a missão. Pode registar a hora de chegada e associar documentos.' },
  { q: 'Como renovar um documento de conformidade?', a: 'Em Conformidade (Perfil Pro), os documentos próximos do prazo de validade são destacados. Clique em Renovar ao lado do documento em causa.' },
  { q: 'Como ativar ou desativar um módulo?', a: 'Em Módulos (Conta), pode ativar ou desativar cada módulo através do botão ON/OFF. Os módulos desativados desaparecem da sua barra lateral.' },
  { q: 'O meu link de reserva é personalizável?', a: 'O seu link é gerado automaticamente a partir do seu nome de perfil. Para o alterar, mude o nome em Definições → Perfil e guarde.' },
  { q: 'Como exportar os meus dados?', a: 'Em Estatísticas ou no painel, clique em Exportar. Escolha o formato (PDF, Excel, CSV) e o período pretendido.' },
]

// Société BTP (design V5). Réponse « contacter le support » : l'adresse de contact du site (lib/constants.ts), sans le
// numéro d'exemple d'avant (audit du 11/11/2026).
const FAQ_ITEMS_SOCIETE_FR = [
  { q: 'Comment créer une situation de travaux ?', a: 'Allez dans "Situations de travaux", cliquez sur "Émettre situation". Sélectionnez le chantier, renseignez l\'avancement par lot, la retenue de garantie est calculée automatiquement (5%).' },
  { q: 'Comment fonctionne le pointage GPS ?', a: "Chaque employé pointe via l'app mobile. Le GPS vérifie qu'il est bien sur le chantier assigné. Vert = sur site, Orange = zone tampon (500m), Rouge = hors zone." },
  { q: 'Comment remplir un formulaire DC4 ?', a: 'Dans "Sous-traitance DC4", cliquez "+ Nouveau DC4". Renseignez le sous-traitant, le chantier, le montant et le pourcentage. Le formulaire respecte le format réglementaire des marchés publics.' },
  { q: "Comment suivre la rentabilité d'un chantier ?", a: 'Section "Rentabilité Chantier" : comparaison budget prévu vs réalisé, ventilation par poste (MO, matériaux, sous-traitance). Alertes automatiques en cas de dépassement.' },
  { q: 'Comment contacter le support ?', a: `Email : ${CONTACT_EMAIL} • Chat Fixy 24/7 (bouton jaune en bas à droite).` },
]
const FAQ_ITEMS_SOCIETE_PT = [
  { q: 'Como criar um auto de medição?', a: 'Vá a "Autos de medição", clique em "Emitir auto de medição". Selecione a obra e preencha o avanço por lote: a retenção para garantia é calculada automaticamente (5%).' },
  { q: 'Como funciona o registo de presenças por GPS?', a: 'Cada colaborador regista a presença via app móvel. O GPS verifica se está na obra atribuída. Verde = no local, Laranja = zona tampão (500 m), Vermelho = fora da zona.' },
  { q: 'Como preencher um formulário de subempreitada?', a: 'Em "Subempreitadas", crie um novo contrato de subempreitada e preencha o subempreiteiro, a obra, o valor e a percentagem.' },
  { q: 'Como acompanhar a rentabilidade de uma obra?', a: 'Secção "Rentabilidade": comparação do orçamento previsto vs. realizado, repartição por rubrica (mão de obra, materiais, subempreitada). Alertas automáticos em caso de desvio.' },
  { q: 'Como contactar o suporte?', a: `E-mail: ${CONTACT_EMAIL} • Chat Fixy 24/7 (botão amarelo em baixo à direita).` },
]

// Design V5 de l'artisan (06/12/2026) : il voyait l'aide de la société BTP (DC4, situations de travaux, pointage GPS).
// Ces réponses suivent son menu (rubrique entre parenthèses) et ce que ses écrans font réellement.
const FAQ_ITEMS_ARTISAN_V5_FR = [
  { q: 'Comment créer un devis ?', a: 'Dans Devis (Commercial), cliquez sur + Créer un devis, puis renseignez le client et les prestations.' },
  { q: 'Comment activer ou désactiver un module ?', a: 'Dans Modules (Compte), activez ou désactivez chaque module avec son interrupteur.' },
  { q: 'Comment suivre mes documents de conformité ?', a: 'Dans Conformité (Profil Pro), chaque document affiche sa date d’expiration une fois renseignée ; ceux qui expirent bientôt ou qui ont expiré sont signalés.' },
  { q: 'Où voir mes rendez-vous ?', a: 'Dans Agenda (Principal) ; les demandes en attente sont signalées par une pastille.' },
  { q: 'Comment contacter le support ?', a: `Email : ${CONTACT_EMAIL} • Chat Fixy 24/7 (bouton jaune en bas à droite).` },
]
const FAQ_ITEMS_ARTISAN_V5_PT = [
  { q: 'Como criar um orçamento?', a: 'Em Orçamentos (Comercial), clique em + Criar um orçamento e preencha o cliente e os serviços.' },
  { q: 'Como ativar ou desativar um módulo?', a: 'Em Módulos (Conta), ative ou desative cada módulo com o respetivo interruptor.' },
  { q: 'Como acompanhar os meus documentos de conformidade?', a: 'Em Conformidade (Perfil Pro), cada documento mostra a data de validade, quando indicada; os que expiram em breve ou já expiraram são assinalados.' },
  { q: 'Onde vejo as minhas marcações?', a: 'Na Agenda (Principal); os pedidos pendentes são assinalados com um número.' },
  { q: 'Como contactar o suporte?', a: `E-mail: ${CONTACT_EMAIL} • Chat Fixy 24/7 (botão amarelo em baixo à direita).` },
]

/** Société portugaise, écran en français : son écran Sous-traitance n'a pas de DC4 (formulaire français). */
const QUESTION_SOUS_TRAITANCE_PT_EN_FRANCAIS = {
  q: 'Comment enregistrer un sous-traitant ?',
  a: 'Dans "Sous-traitance", cliquez "+ Nouveau sous-traitant". Renseignez l\'entreprise, le chantier, le lot et le montant. Une fois le sous-traitant accepté, vous pouvez générer sa fiche de sous-traitance.',
}
const FAQ_ITEMS_SOCIETE_PT_EN_FRANCAIS = FAQ_ITEMS_SOCIETE_FR.map(item => (item.q.includes('DC4') ? QUESTION_SOUS_TRAITANCE_PT_EN_FRANCAIS : item))

/** Numéro de la société dans le guide de démarrage : celui de son pays, sinon celui de la langue. */
const NUMERO_SOCIETE: Readonly<Record<Country, string>> = { FR: 'SIRET', PT: 'NIF/NIPC' }

/** Questions fréquentes selon le rôle : société BTP, artisan (design V5) ou autres rôles (design V22). */
function questionsDuRole(orgRole: OrgRole, isPt: boolean, pays: Country) {
  if (orgRole === 'pro_societe' && !isPt && pays === 'PT') return FAQ_ITEMS_SOCIETE_PT_EN_FRANCAIS
  if (orgRole === 'pro_societe') return isPt ? FAQ_ITEMS_SOCIETE_PT : FAQ_ITEMS_SOCIETE_FR
  if (orgRole === 'artisan') return isPt ? FAQ_ITEMS_ARTISAN_V5_PT : FAQ_ITEMS_ARTISAN_V5_FR
  return isPt ? FAQ_ITEMS_AUTRES_ROLES_PT : FAQ_ITEMS_AUTRES_ROLES_FR
}

/** Sous-titre de la page en design V5, selon le côté et la langue. */
const SOUS_TITRE_AIDE_V5 = {
  btp: { pt: 'Centro de assistência VITFIX para empresas de construção', fr: 'Centre d\'assistance VITFIX — Société BTP' },
  artisan: { pt: 'Centro de assistência VITFIX para profissionais', fr: 'Centre d\'assistance VITFIX — Artisan' },
} as const

/** Guide de démarrage rapide du design V5, selon le côté et la langue. */
function GuideDemarrage({ estBtp, isPt, pays }: Readonly<{ estBtp: boolean; isPt: boolean; pays: Country }>) {
  if (estBtp) {
    return isPt ? <>
      1. Complete o seu <strong>perfil de empresa</strong>{` (${NUMERO_SOCIETE[pays]}, certificações, colaboradores)`}<br />
      2. Crie as suas <strong>obras</strong> e atribua as suas <strong>equipas</strong><br />
      3. Configure os seus <strong>lotes/serviços</strong> com preços unitários<br />
      4. Carregue os seus <strong>documentos de conformidade</strong><br />
      5. Comece a emitir <strong>autos de medição</strong> e <strong>faturas</strong>!
    </> : <>
      1. Complétez votre <strong>profil entreprise</strong>{` (${NUMERO_SOCIETE[pays]}, certifications, effectif)`}<br />
      2. Créez vos <strong>chantiers</strong> et assignez vos <strong>équipes</strong><br />
      3. Configurez vos <strong>lots/prestations</strong> avec prix unitaires<br />
      4. Uploadez vos <strong>documents de conformité</strong><br />
      5. Commencez à émettre des <strong>situations de travaux</strong> et <strong>factures</strong> !
    </>
  }
  return isPt ? <>
    1. Complete <strong>O meu perfil</strong> (contactos da sua empresa)<br />
    2. Indique os seus <strong>serviços</strong> e <strong>horários</strong><br />
    3. Carregue os seus <strong>documentos de conformidade</strong> (Perfil Pro → Conformidade)<br />
    4. Acompanhe as suas marcações na <strong>Agenda</strong><br />
    5. Crie os seus <strong>orçamentos</strong> e <strong>faturas</strong>!
  </> : <>
    1. Complétez <strong>Mon profil</strong> (coordonnées de votre entreprise)<br />
    2. Renseignez vos <strong>prestations</strong> et vos <strong>horaires</strong><br />
    3. Déposez vos <strong>documents de conformité</strong> (Profil Pro → Conformité)<br />
    4. Suivez vos rendez-vous dans l’<strong>Agenda</strong><br />
    5. Créez vos <strong>devis</strong> et vos <strong>factures</strong> !
  </>
}

/** Objet de l'e-mail au support, selon le côté (société BTP, artisan, autres rôles) et la langue. */
const OBJET_DEMANDE_SUPPORT = {
  btp: { pt: 'Pedido de assistência: empresa de construção', fr: 'Demande d’assistance — Société BTP' },
  artisan: { pt: 'Pedido de assistência: profissional', fr: 'Demande d’assistance — Artisan' },
  autre: { pt: 'Pedido de assistência', fr: 'Demande d’assistance' },
} as const

/**
 * « Ouvrir un ticket » ouvre un e-mail vers l'adresse de contact du site, au lieu d'un faux accusé de réception
 * (« Ticket créé — réponse sous 24h » sans rien transmettre) : société BTP et artisan (design V5), autres rôles (V22).
 */
function ecrireAuSupport(isPt: boolean, cote: keyof typeof OBJET_DEMANDE_SUPPORT) {
  const objet = OBJET_DEMANDE_SUPPORT[cote][isPt ? 'pt' : 'fr']
  window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(objet)}`
}

export default function AideSection({ navigateTo, orgRole = 'artisan', pays }: AideSectionProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(null)
  const locale = useLocale()
  const isPt = locale === 'pt'
  const isSociete = orgRole === 'pro_societe' || orgRole === 'artisan'
  const estBtp = orgRole === 'pro_societe'
  const isV5 = isSociete
  const paysSociete = paysOuLangue(pays, isPt)
  const tv = useThemeVars(isV5)
  const FAQ_ITEMS = questionsDuRole(orgRole, isPt, paysSociete)

  // ═══════════════════════════════════════════════════════
  // V5 RENDER — société BTP et artisan, contenus propres à chacun
  // ═══════════════════════════════════════════════════════
  if (isSociete) {
    return (
      <div className="v5-fade">
        <div className="v5-pg-t">
          <h1>{isPt ? 'Ajuda' : 'Aide'}</h1>
          <p>{SOUS_TITRE_AIDE_V5[estBtp ? 'btp' : 'artisan'][isPt ? 'pt' : 'fr']}</p>
        </div>

        {/* Getting started card */}
        <div className="v5-card" style={{ marginBottom: '1rem' }}>
          <div className="v5-st">{isPt ? 'Guia de início rápido' : 'Guide de démarrage rapide'}</div>
          <div className="aide-texte" style={{ fontSize: 12, color: '#666', lineHeight: 1.6 }}>
            <GuideDemarrage estBtp={estBtp} isPt={isPt} pays={paysSociete} />
          </div>
        </div>

        {/* FAQ accordion */}
        <div className="v5-st" style={{ marginBottom: '.5rem' }}>{isPt ? 'Perguntas frequentes' : 'Questions fréquentes'}</div>
        {FAQ_ITEMS.map((item, i) => (
          <div key={i} className={`v5-faq-i${openFaq === i ? ' open' : ''}`}>
            <div className="v5-faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
              <span>{item.q}</span>
              <span className="v5-faq-arr">{openFaq === i ? '\u25B2' : '\u25BC'}</span>
            </div>
            {openFaq === i && (
              <div className="v5-faq-a">{item.a}</div>
            )}
          </div>
        ))}

        {/* Contact */}
        <div className="v5-card" style={{ marginTop: '1rem' }}>
          <div className="v5-st">{isPt ? 'Contacto de suporte' : 'Contact support'}</div>
          <div className="aide-texte" style={{ fontSize: 12, color: '#666', lineHeight: 1.6 }}>
            {isPt ? 'E-mail:' : 'Email :'} <strong>{CONTACT_EMAIL}</strong><br />
            {isPt ? 'Chat Fixy 24/7 (botão amarelo em baixo à direita)' : 'Chat Fixy 24/7 (bouton jaune en bas à droite)'}
          </div>
          <button className="v5-btn v5-btn-p" style={{ marginTop: 10 }} onClick={() => ecrireAuSupport(isPt, estBtp ? 'btp' : 'artisan')}>{isPt ? 'Abrir pedido de suporte' : 'Ouvrir un ticket'}</button>
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════
  // V22 RENDER — autres rôles (conciergerie, gestionnaire)
  // ═══════════════════════════════════════════════════════
  return (
    <div className="animate-fadeIn">
      <div className="v22-page-header">
        <div className="v22-page-title">{isPt ? 'Ajuda' : 'Aide'}</div>
        <div className="v22-page-sub">Documentation & support</div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ alignItems: 'start' }}>
        {/* FAQ */}
        <div className="v22-card">
          <div className="v22-card-head">
            <div className="v22-card-title">{isPt ? 'Perguntas frequentes' : 'Questions fréquentes'}</div>
          </div>
          {FAQ_ITEMS.map((item, i) => (
            <div key={i} style={{ borderBottom: i < FAQ_ITEMS.length - 1 ? `1px solid ${tv.border}` : 'none' }}>
              <div
                className="flex items-center justify-between cursor-pointer select-none"
                style={{ padding: '12px 14px', fontSize: '12px', fontWeight: 500, color: tv.text }}
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
              >
                <span>{item.q}</span>
                <span className="v22-mono" style={{ fontSize: '16px', color: tv.textMuted, transition: 'transform 0.2s', transform: openFaq === i ? 'rotate(45deg)' : 'none' }}>+</span>
              </div>
              {openFaq === i && (
                <div style={{ padding: '0 14px 12px', fontSize: '12px', color: tv.textMid, lineHeight: 1.7, borderTop: `1px solid ${tv.border}`, paddingTop: '10px', background: tv.bg }}>
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4">
          {/* Contact support */}
          <div className="v22-card">
            <div className="v22-card-head">
              <div className="v22-card-title">{isPt ? 'Contacto de suporte' : 'Contact support'}</div>
            </div>
            <div className="v22-card-body">
              <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${tv.bg}`, fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>Email</span>
                <span className="v22-mono font-medium" style={{ color: tv.text }}>{CONTACT_EMAIL}</span>
              </div>
              <div className="flex justify-between py-2" style={{ fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>{isPt ? 'Horário' : 'Horaires'}</span>
                <span className="v22-mono font-medium" style={{ color: tv.text }}>{isPt ? 'Seg. a sex. · 9h-18h' : 'Lun – Ven · 9h – 18h'}</span>
              </div>
              <button className="v22-btn v22-btn-primary w-full mt-3" onClick={() => ecrireAuSupport(isPt, 'autre')}>{isPt ? 'Abrir pedido de suporte' : 'Ouvrir un ticket'}</button>
            </div>
          </div>

          {/* Version */}
          <div className="v22-card">
            <div className="v22-card-head">
              <div className="v22-card-title">Version</div>
            </div>
            <div className="v22-card-body">
              <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${tv.bg}`, fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>Application</span>
                <span className="v22-mono font-medium">VITFIX Pro</span>
              </div>
              <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${tv.bg}`, fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>Version</span>
                <span className="v22-mono font-medium">v2.2.0</span>
              </div>
              <div className="flex justify-between py-2" style={{ borderBottom: `1px solid ${tv.bg}`, fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>{isPt ? 'Atualização' : 'Mise à jour'}</span>
                <span className="v22-mono font-medium">{isPt ? 'Março 2026' : 'Mars 2026'}</span>
              </div>
              <div className="flex justify-between py-2" style={{ fontSize: '12px' }}>
                <span style={{ color: tv.textMid }}>{isPt ? 'Estado' : 'Statut'}</span>
                <span className="v22-tag v22-tag-green">Stable</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
