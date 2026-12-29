'use client'

import { useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { useThemeVars } from './useThemeVars'
import { toast } from 'sonner'
import {
  type AccessLevel,
  type ProTeamRole,
  PRO_TEAM_ROLES,
  ROLE_LABELS,
  MODULE_LABELS,
  ALL_PRO_MODULES,
  getDefaultPermissionsForRole,
} from '@/lib/permissions'
import type { Artisan } from '@/lib/types'
import { CATEGORIES_PROPOSEES, LONGUEUR_MAX_CATEGORIE } from '@/lib/equipe/categorie-professionnelle'
import { texteCorrespond } from '@/lib/recherche/texte-correspond'
import { adresseInvitee, MESSAGES_EQUIPE, type CompteEquipe, type ReponseEquipe } from '@/lib/btp/comptes-equipe'
import { useAutorisationsCompte } from '@/hooks/dashboard/useAutorisationsCompte'
import { useComptesEquipe } from '@/hooks/dashboard/useComptesEquipe'

type ContractType = 'cdi' | 'cdd' | 'sous_traitant' | 'interim' | 'stagiaire' | 'apprenti'

type TeamMember = CompteEquipe & { contract_type?: ContractType | null }

// Chips colorés par type de contrat (FR/PT)
const CONTRACT_LABELS: Record<ContractType, { fr: string; pt: string; bg: string; color: string }> = {
  cdi:           { fr: 'CDI',          pt: 'Sem termo',   bg: '#DCFCE7', color: '#15803D' }, // vert
  cdd:           { fr: 'CDD',          pt: 'A termo',     bg: '#FEF3C7', color: '#B45309' }, // ambre
  sous_traitant: { fr: 'Sous-traitant', pt: 'Subempreiteiro', bg: '#DBEAFE', color: '#1D4ED8' }, // bleu
  interim:       { fr: 'Intérim',       pt: 'Temporário',  bg: '#EDE9FE', color: '#6D28D9' }, // violet
  stagiaire:     { fr: 'Stagiaire',     pt: 'Estagiário',  bg: '#F3F4F6', color: '#4B5563' }, // gris
  apprenti:      { fr: 'Apprenti',      pt: 'Aprendiz',    bg: '#FFE4E6', color: '#BE123C' }, // rose
}

interface Props {
  artisan: Artisan
  isGerant?: boolean
}

const FORMULAIRE_VIDE = {
  email: '',
  full_name: '',
  phone: '',
  memberRole: 'CONDUCTEUR_TRAVAUX' as ProTeamRole,
  job_title: '',
}

const ID_LISTE_CATEGORIES = 'categories-professionnelles-equipe'

/** Message à afficher pour une réponse en échec : code connu traduit, sinon le message par défaut de l'écran. */
function messageDErreur(data: ReponseEquipe['corps'], isPt: boolean, defaut: { pt: string; fr: string }): string {
  const connu = data.code ? MESSAGES_EQUIPE[data.code] : undefined
  if (connu) return isPt ? connu.pt : connu.fr
  // Les autres messages du serveur sont en français : sur l'écran portugais, le message par défaut.
  return isPt ? defaut.pt : (data.error || defaut.fr)
}

const ERREUR = { pt: 'Erro. Tente novamente.', fr: 'Erreur. Réessayez.' }
/** Refus de l'enregistrement d'un membre : 400 = catégorie ou permissions que le serveur ne reconnaît pas. */
const ERREUR_ENREGISTREMENT = { pt: 'Erro ao guardar. Tente novamente.', fr: "Erreur lors de l'enregistrement" }
const SAISIE_REFUSEE = {
  pt: `Categoria ou permissões inválidas (máximo ${LONGUEUR_MAX_CATEGORIE} caracteres, sem caracteres especiais).`,
  fr: ERREUR_ENREGISTREMENT.fr,
}

export default function CompteUtilisateursSection({ isGerant = false }: Props) {
  const { locale } = useTranslation()
  const isPt = locale === 'pt'
  const dans = (pt: string, fr: string) => (isPt ? pt : fr)
  const tv = useThemeVars(true)

  const { comptes, enLecture: loading, inviter, activer, supprimer, modifier } = useComptesEquipe({ isPt })
  const members: TeamMember[] = comptes
  const {
    compte: showPermsModal, niveaux: editPerms, categorie: editCategorie, setCategorie: setEditCategorie,
    ouvrir: ouvrirAutorisations, fermer: fermerAutorisations, regler, retablir, modifications,
  } = useAutorisationsCompte()
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteForm, setInviteForm] = useState(FORMULAIRE_VIDE)
  const [inviting, setInviting] = useState(false)
  const [saving, setSaving] = useState(false)
  // Champ « Rechercher un utilisateur » : il ne filtrait rien (défaut du 06/12/2026).
  const [recherche, setRecherche] = useState('')

  const erreurSansReponse = isPt ? 'Erro' : 'Erreur'
  /** Annonce une écriture. Sans ce message, un refus (ligne d'un gérant, sa propre ligne) laissait croire que le bouton ne faisait rien. */
  const annoncer = (reponse: ReponseEquipe, succes: string, defaut = ERREUR) => {
    if (reponse.reussi) toast.success(succes)
    else toast.error(reponse.statut === 0 ? erreurSansReponse : messageDErreur(reponse.corps, isPt, defaut))
  }

  /** Message écrit ici, dans la langue de l'écran : celui du serveur est toujours en français. */
  const annoncerInvitation = (reponse: ReponseEquipe) => {
    const email = adresseInvitee(reponse, inviteForm.email)
    if (reponse.corps.email_sent !== false) {
      toast.success(isPt ? `Convite enviado por e-mail para ${email}` : `Invitation envoyée par email à ${email}`)
      return
    }
    // L'écran n'a pas de bouton « renvoyer » : la seule voie est de supprimer l'invitation puis d'inviter de nouveau.
    toast.warning(isPt
      ? `O convite para ${email} foi criado, mas o e-mail não pôde ser enviado. Verifique o endereço. Para o enviar de novo, elimine este convite e convide outra vez.`
      : `L'invitation pour ${email} est créée, mais l'e-mail n'a pas pu être envoyé. Vérifiez l'adresse. Pour la renvoyer, supprimez cette invitation puis invitez de nouveau.`)
  }

  const handleInvite = async () => {
    if (!inviteForm.email || !inviteForm.full_name) {
      toast.error(isPt ? 'Preencha o e-mail e o nome' : 'Remplissez email et nom')
      return
    }
    setInviting(true)
    const reponse = await inviter(inviteForm)
    if (reponse.reussi) {
      annoncerInvitation(reponse)
      setShowInviteModal(false)
      setInviteForm(FORMULAIRE_VIDE)
    } else {
      toast.error(reponse.statut === 0 ? dans('Erro de rede', 'Erreur réseau') : messageDErreur(reponse.corps, isPt, ERREUR))
    }
    setInviting(false)
  }

  const handleToggleActive = async (member: TeamMember) => {
    annoncer(await activer(member, !member.is_active), member.is_active
      ? dans('Conta desativada', 'Compte désactivé')
      : dans('Conta reativada', 'Compte réactivé'))
  }

  const handleDelete = async (member: TeamMember) => {
    const confirmMsg = isPt
      ? `Tem a certeza que deseja eliminar ${member.full_name}?`
      : `Supprimer ${member.full_name} de l'équipe ?`
    if (!confirm(confirmMsg)) return
    annoncer(await supprimer(member), isPt ? 'Membro eliminado' : 'Membre supprimé')
  }

  const handleSavePerms = async () => {
    if (!showPermsModal) return
    const aEnvoyer = modifications()
    if (!aEnvoyer) {
      fermerAutorisations()
      return
    }
    setSaving(true)
    const reponse = await modifier(showPermsModal, aEnvoyer)
    annoncer(reponse, isPt ? 'Alterações guardadas' : 'Modifications enregistrées', reponse.statut === 400 ? SAISIE_REFUSEE : ERREUR_ENREGISTREMENT)
    if (reponse.reussi) fermerAutorisations()
    setSaving(false)
  }

  const getRoleLabel = (role: ProTeamRole) => ROLE_LABELS[role][isPt ? 'pt' : 'fr']
  /** Contrat tel que l'affiche la colonne « Contrat » (le gérant a un statut de dirigeant, pas de contrat salarié). */
  const libelleContrat = (member: TeamMember) => {
    if (member.role === 'GERANT') return isPt ? 'Sócio-gerente' : 'Dirigeant'
    const meta = CONTRACT_LABELS[member.contract_type || 'cdi'] ?? CONTRACT_LABELS.cdi
    return isPt ? meta.pt : meta.fr
  }
  /** Le membre correspond-il à la recherche (nom, e-mail, téléphone, catégorie professionnelle, rôle ou contrat) ? */
  const correspondALaRecherche = (member: TeamMember) => texteCorrespond(recherche, [
    member.full_name, member.email, member.phone, member.job_title, ROLE_LABELS[member.role]?.[isPt ? 'pt' : 'fr'],
    libelleContrat(member),
  ])
  const membresAffiches = members.filter(correspondALaRecherche)
  const getModuleLabel = (moduleId: string) => {
    const labels = MODULE_LABELS[moduleId]
    return labels ? labels[isPt ? 'pt' : 'fr'] : moduleId
  }
  // Séparateur entre un rôle et sa description : pas d'espace avant « : » en portugais.
  const separateurRole = isPt ? ': ' : ' : '
  // Droits par défaut des trois rôles de terrain (lib/permissions.ts, décisions des 25 et 26/11/2026).
  const droitsTerrain = isPt
    ? 'por defeito, só as suas obras (consulta), a meteorologia, o registo de horas, as suas contas e o dicionário de materiais.'
    : 'par défaut, seulement ses chantiers (consultation), la météo, le pointage, ses notes de frais et le dictionnaire de matériaux.'
  // Le responsable de chantier vérifie en plus l'outillage de ses chantiers chaque vendredi (26/11/2026).
  const droitsResponsable = isPt
    ? 'por defeito, só as suas obras (consulta), a meteorologia, o registo de horas, as suas contas, o dicionário de materiais e a verificação das ferramentas e viaturas à sexta-feira.'
    : 'par défaut, seulement ses chantiers (consultation), la météo, le pointage, ses notes de frais, le dictionnaire de matériaux et la vérification de l’outillage et des véhicules le vendredi.'

  // Tous les modules sont réglables, compte par compte (24/11/2026). `settings` l'était resté « par rôle », donc
  // figé : la secrétaire, à qui les valeurs par défaut donnent FULL, lisait et modifiait les réglages de la société —
  // salaire du gérant, taux de cotisations, taux d'IS, objectif de marge — sans que le gérant puisse le lui retirer.
  const editableModules = ALL_PRO_MODULES

  // Role badge colors matching HTML v5 template
  const ROLE_BADGE: Record<string, { bg: string; color: string }> = {
    GERANT: { bg: 'var(--tv-pending-bg, #FFF8E1)', color: 'var(--tv-text, #F57F17)' },
    CONDUCTEUR_TRAVAUX: { bg: 'var(--tv-info-bg, #E3F2FD)', color: 'var(--tv-info, #1565C0)' },
    CHEF_CHANTIER: { bg: 'var(--tv-info-bg, #E3F2FD)', color: 'var(--tv-info, #1565C0)' },
    SECRETAIRE: { bg: 'var(--tv-vio-bg, #F3E5F5)', color: 'var(--tv-vio, #7B1FA2)' },
    COMPTABLE: { bg: 'var(--tv-green-light, #E8F5E9)', color: 'var(--tv-green, #2E7D32)' },
    OUVRIER: { bg: 'var(--tv-avatar-bg, #F5F5F5)', color: 'var(--tv-text-secondary, #757575)' },
  }
  const AVATAR_COLORS = ['#F57C00', '#42A5F5', '#66BB6A', '#FFA726', '#AB47BC', '#4CAF50', '#EF5350', '#26C6DA']

  const getRelativeLogin = (dateStr: string | null) => {
    if (!dateStr) return '—'
    const diff = Date.now() - new Date(dateStr).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 60) return isPt ? 'Agora' : "Aujourd'hui"
    const hours = Math.floor(mins / 60)
    if (hours < 24) return isPt ? `Hoje ${new Date(dateStr).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : `Aujourd'hui ${new Date(dateStr).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    const days = Math.floor(hours / 24)
    if (days === 1) return isPt ? 'Ontem' : 'Hier'
    return new Date(dateStr).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { day: 'numeric', month: 'short' })
  }

  if (loading) {
    return (
      <div className="v5-fade">
        <div className="v5-pg-t"><h1>{isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'}</h1></div>
        <div style={{ textAlign: 'center', padding: '4rem', color: '#999', fontSize: 12 }}>{isPt ? 'A carregar...' : 'Chargement...'}</div>
      </div>
    )
  }

  return (
    <div className="v5-fade">
      {/* Header */}
      <div className="v5-pg-t">
          <h1>{isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'}</h1>
          <p>{isPt
            ? `Acessos da equipa: ${members.length} ${members.length === 1 ? 'conta ativa' : 'contas ativas'} / 20 no máximo`
            : `Accès équipe : ${members.length} comptes actifs / 20 max`}</p>
      </div>

      {/* Search + Create */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.75rem', flexWrap: 'wrap', gap: '.5rem' }}>
        <input className="v5-search-in" placeholder={isPt ? 'Pesquisar um utilizador...' : 'Rechercher un utilisateur...'} aria-label={isPt ? 'Pesquisar um utilizador' : 'Rechercher un utilisateur'} autoComplete="off" style={{ maxWidth: 300 }} value={recherche} onChange={e => setRecherche(e.target.value)} />
        {isGerant && (
          <button onClick={() => setShowInviteModal(true)} className="v5-btn v5-btn-p">
            + {isPt ? 'Criar uma conta' : 'Créer un compte'}
          </button>
        )}
      </div>

      {/* Members Table */}
      <div className="v5-card" style={{ overflowX: 'auto', marginBottom: '1rem' }}>
        <table className="v5-dt">
          <thead>
            <tr>
              <th>{isPt ? 'Utilizador' : 'Utilisateur'}</th>
              <th>{isPt ? 'E-mail' : 'Email'}</th>
              <th>{isPt ? 'Papel' : 'Rôle'}</th>
              <th>{isPt ? 'Contrato' : 'Contrat'}</th>
              <th>{isPt ? 'Estado' : 'Statut'}</th>
              <th>{isPt ? 'Último acesso' : 'Dernière connexion'}</th>
              <th>{isPt ? 'Ações' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {members.length === 0 && (
              <tr><td className="etat-vide etat-vide-t" colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#999' }}>{isPt ? 'Nenhum membro na equipa' : 'Aucun membre dans l\'équipe'}</td></tr>
            )}
            {members.length > 0 && membresAffiches.length === 0 && (
              <tr><td className="etat-vide etat-vide-t" colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#999' }}>{isPt ? 'Nenhum utilizador corresponde à pesquisa' : 'Aucun utilisateur ne correspond à la recherche'}</td></tr>
            )}
            {members.map((member, idx) => {
              // Recherche : le membre est masqué, sa couleur d'avatar (rang dans l'équipe) ne change pas.
              if (!correspondALaRecherche(member)) return null
              const initials = member.full_name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
              const badgeStyle = ROLE_BADGE[member.role] || ROLE_BADGE.OUVRIER
              const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length]
              return (
                <tr key={member.id} style={{ opacity: member.is_active ? 1 : 0.5 }}>
                  <td style={{ fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="comptes-avatar" style={{ width: 28, height: 28, borderRadius: '50%', background: `var(--tv-avatar-bg, ${avatarColor})`, color: 'var(--tv-avatar-text, #fff)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{initials}</div>
                      {member.full_name}
                    </div>
                  </td>
                  <td>{member.email}</td>
                  <td>
                    {/* La catégorie professionnelle, quand elle est saisie, est le titre affiché ; le rôle, qui fixe
                        les droits, passe alors en dessous. */}
                    <span className="comptes-pastille" style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 600, background: badgeStyle.bg, color: badgeStyle.color }}>{member.job_title || getRoleLabel(member.role) || member.role}</span>
                    {member.job_title && (
                      <div className="comptes-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-secondary, #666)', marginTop: 3 }}>
                        {isPt ? 'Permissões' : 'Droits'}{separateurRole}{getRoleLabel(member.role) || member.role}
                      </div>
                    )}
                  </td>
                  <td>
                    {(() => {
                      // Gérant = statut dirigeant (pas de chip contrat salarié classique)
                      if (member.role === 'GERANT') {
                        return <span className="comptes-sous-info" style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', fontStyle: 'italic' }}>{libelleContrat(member)}</span>
                      }
                      const ct = member.contract_type || 'cdi'
                      const meta = CONTRACT_LABELS[ct] ?? CONTRACT_LABELS.cdi
                      return (
                        <span className="comptes-pastille" style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 600, background: meta.bg, color: meta.color }}>
                          {libelleContrat(member)}
                        </span>
                      )
                    })()}
                  </td>
                  <td><span className={`v5-badge ${member.is_active ? 'v5-badge-green' : 'v5-badge-gray'}`}>{member.is_active ? (isPt ? 'Ativo' : 'Actif') : (isPt ? 'Inativo' : 'Inactif')}</span></td>
                  <td>{getRelativeLogin(member.last_login_at || member.accepted_at)}</td>
                  <td>
                    {!isGerant ? '—' : (
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button className="v5-btn v5-btn-sm" onClick={() => ouvrirAutorisations(member)}>{isPt ? 'Editar' : 'Modifier'}</button>
                        <button className="v5-btn v5-btn-sm v5-btn-d" onClick={() => handleToggleActive(member)}>{member.is_active ? (isPt ? 'Desativar' : 'Désactiver') : (isPt ? 'Ativar' : 'Activer')}</button>
                        <button className="v5-btn v5-btn-sm" style={{ color: '#dc2626', borderColor: '#fca5a5' }} onClick={() => handleDelete(member)}>{isPt ? 'Eliminar' : 'Supprimer'}</button>
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Roles & Permissions description */}
      <div className="v5-card">
        <div className="v5-st">{isPt ? 'Papéis & permissões' : 'Rôles & permissions'}</div>
        <div className="aide-texte" style={{ fontSize: 11, color: '#666', lineHeight: 1.6 }}>
          <strong>{ROLE_LABELS.GERANT[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{isPt ? 'acesso total e gestão das contas. Só o gerente titular cria ou retira gerentes.' : 'accès complet et gestion des comptes. Seul le gérant titulaire crée ou retire un gérant.'}<br/>
          <strong>{ROLE_LABELS.CONDUCTEUR_TRAVAUX[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{droitsResponsable}<br/>
          <strong>{ROLE_LABELS.CHEF_CHANTIER[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{droitsResponsable}<br/>
          <strong>{ROLE_LABELS.SECRETAIRE[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{isPt ? 'todas as permissões, exceto a gestão de contas.' : 'tous les droits, sauf la gestion des comptes.'}<br/>
          <strong>{ROLE_LABELS.COMPTABLE[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{isPt ? 'contabilidade, rentabilidade, faturas, autos de medição, retenções, receitas, dicionário de materiais.' : 'compta, rentabilité, factures, situations, retenues, revenus, dictionnaire de matériaux.'}<br/>
          <strong>{ROLE_LABELS.OUVRIER[isPt ? 'pt' : 'fr']}</strong>{separateurRole}{droitsTerrain}
          <div style={{ marginTop: 6 }}>
            {isPt
              ? 'Estes são os acessos por defeito: o botão « Editar » de cada membro abre ou fecha outros módulos.'
              : 'Ce sont les droits par défaut : le bouton « Modifier » de chaque membre ouvre ou ferme d’autres modules.'}
          </div>
        </div>
      </div>
      {/* Propositions communes aux deux champs « Catégorie professionnelle » ; la saisie reste libre. */}
      <datalist id={ID_LISTE_CATEGORIES}>
        {CATEGORIES_PROPOSEES[isPt ? 'pt' : 'fr'].map(c => <option key={c} value={c} />)}
      </datalist>
      {/* ═══ INVITE MODAL ═══ */}
      {showInviteModal && (
        <>
          <div className="v22-modal-overlay" onClick={() => setShowInviteModal(false)}>
            <div className="v22-modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
              <div className="v22-modal-head">
                <div className="v22-modal-title"><span className="emoji-retro emoji-titre">👷</span> {isPt ? 'Convidar membro' : 'Inviter un membre'}</div>
                <button onClick={() => setShowInviteModal(false)} className="v22-modal-close">✕</button>
              </div>
              <div className="v22-modal-body">
                <div className="v22-form-group">
                  <label className="v22-form-label">{isPt ? 'Nome completo' : 'Nom complet'} *</label>
                  <input type="text" value={inviteForm.full_name} onChange={e => setInviteForm(f => ({ ...f, full_name: e.target.value }))} className="v22-form-input" placeholder={isPt ? 'João Silva' : 'Jean Dupont'} />
                </div>
                <div className="v22-form-group">
                  <label className="v22-form-label">{isPt ? 'E-mail *' : 'Email *'}</label>
                  <input type="email" value={inviteForm.email} onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))} className="v22-form-input" placeholder={isPt ? 'joao@empresa.pt' : 'jean@entreprise.fr'} />
                </div>
                <div className="v22-form-group">
                  <label className="v22-form-label">{isPt ? 'Telemóvel' : 'Téléphone'}</label>
                  <input type="tel" value={inviteForm.phone} onChange={e => setInviteForm(f => ({ ...f, phone: e.target.value }))} className="v22-form-input" placeholder={isPt ? '+351 912 345 678' : '+33 6 12 34 56 78'} />
                </div>
                <div className="v22-form-group">
                  <label className="v22-form-label">{isPt ? 'Papel' : 'Rôle'} *</label>
                  <select value={inviteForm.memberRole} onChange={e => setInviteForm(f => ({ ...f, memberRole: e.target.value as ProTeamRole }))} className="v22-form-input">
                    {PRO_TEAM_ROLES.map(r => (
                      <option key={r} value={r}>{getRoleLabel(r)}</option>
                    ))}
                  </select>
                  <p className="aide-champ" style={{ marginTop: 4, fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>
                    {isPt
                      ? 'As permissões predefinidas são aplicadas de acordo com o papel. Poderá personalizá-las depois da criação.'
                      : 'Les permissions par défaut sont appliquées selon le rôle. Personnalisable après création.'}
                  </p>
                </div>
                <div className="v22-form-group">
                  <label className="v22-form-label" htmlFor="categorie-invitation">{isPt ? 'Categoria profissional' : 'Catégorie professionnelle'}</label>
                  <input id="categorie-invitation" type="text" list={ID_LISTE_CATEGORIES} maxLength={LONGUEUR_MAX_CATEGORIE} value={inviteForm.job_title} onChange={e => setInviteForm(f => ({ ...f, job_title: e.target.value }))} className="v22-form-input" placeholder={isPt ? 'Ex.: Encarregado geral' : 'Ex. : Chef de chantier'} aria-describedby="categorie-invitation-aide" />
                  <p id="categorie-invitation-aide" className="aide-champ" style={{ marginTop: 4, fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>
                    {isPt ? 'Título apresentado na lista. Não altera as permissões.' : 'Titre affiché dans la liste. Ne change pas les permissions.'}
                  </p>
                </div>
              </div>
              <div className="v22-modal-foot">
                <button onClick={() => setShowInviteModal(false)} className="v22-btn">{isPt ? 'Cancelar' : 'Annuler'}</button>
                <button onClick={handleInvite} disabled={inviting} className="v22-btn v22-btn-primary">
                  {inviting ? (isPt ? 'A enviar...' : 'Envoi...') : (isPt ? 'Enviar convite' : 'Envoyer l\'invitation')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ═══ PERMISSIONS MODAL ═══ */}
      {showPermsModal && (
        <div className="v22-modal-overlay" role="presentation" onClick={fermerAutorisations}>
          <div className="v22-modal" style={{ maxWidth: 640, maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div className="v22-modal-head">
              <div>
                <h3 className="fen-rapide-titre" style={{ fontSize: 14, fontWeight: 700 }}>
                  <span className="emoji-retro emoji-titre">🔐</span> {isPt ? 'Permissões' : 'Permissions'}{isPt ? ': ' : ' — '}{showPermsModal.full_name}
                </h3>
                <p className="comptes-aide" style={{ fontSize: 10, marginTop: 4, color: tv.textMuted }}>
                  {isPt ? 'Papel' : 'Rôle'}: {getRoleLabel(showPermsModal.role)}
                </p>
              </div>
            </div>
            <div className="v22-modal-body" style={{ overflowY: 'auto', flex: 1 }}>
              <div className="v22-form-group" style={{ marginBottom: 12 }}>
                <label className="v22-form-label" htmlFor="categorie-membre">{isPt ? 'Categoria profissional' : 'Catégorie professionnelle'}</label>
                <input id="categorie-membre" type="text" list={ID_LISTE_CATEGORIES} maxLength={LONGUEUR_MAX_CATEGORIE} value={editCategorie} onChange={e => setEditCategorie(e.target.value)} className="v22-form-input" placeholder={isPt ? 'Ex.: Encarregado geral' : 'Ex. : Chef de chantier'} aria-describedby="categorie-membre-aide" />
                <p id="categorie-membre-aide" className="comptes-aide" style={{ marginTop: 4, fontSize: 10, color: tv.textMuted }}>
                  {isPt ? 'Título apresentado na lista. Não altera as permissões.' : 'Titre affiché dans la liste. Ne change pas les permissions.'}
                </p>
              </div>
              <div style={{ marginBottom: 12 }}>
                <button
                  onClick={retablir}
                  className="v22-btn comptes-restaurer"
                  style={{ fontSize: 10, padding: '4px 12px' }}
                >
                  {isPt ? 'Repor predefinições' : 'Restaurer les défauts'}
                </button>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="v22-dt" style={{ width: '100%', fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '8px 12px' }}>{isPt ? 'Módulo' : 'Module'}</th>
                      <th style={{ textAlign: 'center', padding: '8px 12px', color: '#16a34a', width: 90 }}>{isPt ? 'Completo' : 'Complet'}</th>
                      <th style={{ textAlign: 'center', padding: '8px 12px', color: '#f59e0b', width: 90 }}>{isPt ? 'Leitura' : 'Lecture'}</th>
                      <th style={{ textAlign: 'center', padding: '8px 12px', color: '#dc2626', width: 90 }}>{isPt ? 'Nenhum' : 'Aucun'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {editableModules.map(moduleId => {
                      const defaultLevel = getDefaultPermissionsForRole(showPermsModal.role)[moduleId] || 'NONE'
                      const currentLevel = editPerms[moduleId] || 'NONE'
                      const isOverridden = currentLevel !== defaultLevel

                      return (
                        <tr key={moduleId} style={{
                          background: isOverridden ? 'rgba(250, 204, 21, 0.04)' : 'transparent',
                        }}>
                          <td style={{ padding: '8px 12px' }}>
                            {getModuleLabel(moduleId)}
                            {isOverridden && <span style={{ marginLeft: 4, fontSize: 9, color: tv.primary }}>●</span>}
                          </td>
                          {(['FULL', 'READ', 'NONE'] as AccessLevel[]).map(level => (
                            <td key={level} style={{ textAlign: 'center', padding: '8px 12px' }}>
                              <input
                                type="radio"
                                name={`perm_${moduleId}`}
                                checked={currentLevel === level}
                                onChange={() => regler(moduleId, level)}
                                style={{ width: 14, height: 14, cursor: 'pointer', accentColor: level === 'FULL' ? '#16a34a' : level === 'READ' ? '#f59e0b' : '#dc2626' }}
                              />
                            </td>
                          ))}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="v22-modal-foot">
              <button onClick={fermerAutorisations} className="v22-btn">
                {isPt ? 'Cancelar' : 'Annuler'}
              </button>
              <button
                onClick={handleSavePerms}
                disabled={saving}
                className="v22-btn v22-btn-primary"
              >
                {saving
                  ? (isPt ? 'A guardar...' : 'Enregistrement...')
                  : (isPt ? 'Guardar permissões' : 'Enregistrer les permissions')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
