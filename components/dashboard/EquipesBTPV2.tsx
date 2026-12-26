'use client'

import { useEffect, useState } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { useEquipesBtp } from '@/hooks/dashboard/useEquipesBtp'
import { useMembresBtp } from '@/hooks/dashboard/useMembresBtp'
import {
  chefOuPremier, contratPermis, contratsPossibles, coutHoraireCharge, coutMoyenReel, libelleMetier, membresCites, metiersDEquipe, nomDuContrat,
  type EquipeBTP, type Membre, type TypeCompte, type TypeContrat,
} from '@/lib/btp/equipes'
import {
  alertesDeSaisie, changerBrut, changerChargesPatronales, changerChargesSalariales, changerCoutHoraire, changerHeures, changerNet,
  changerTypeCompte, champManquant, coutDeLaSaisie, decompositionDuSalaire,
} from '@/lib/btp/fiche-membre'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { partDuCapitalDemandee, statutDuGerant } from '@/lib/btp/statut-gerant'
import { Pencil, Trash2, Users, HardHat, Clock, FileText, BarChart3, Wrench, DollarSign, Phone, Mail, Check, Minus, AlertTriangle } from 'lucide-react'
import { DocumentsSalarieModal, type MembreDocuments } from '@/components/dashboard/btp/espace-salarie/DocumentsSalarieModal'

/* ══════════════════════════════════════════════════════════
   ÉQUIPES BTP V2 — Supabase + Champs financiers
   Membres individuels · Coûts détaillés · Équipes
   Logique : useMembresBtp, useEquipesBtp, partagés avec le design final
══════════════════════════════════════════════════════════ */

const TYPE_LABELS_FR: Record<TypeCompte, string> = {
  ouvrier: 'Ouvrier',
  chef_chantier: 'Chef de chantier',
  conducteur_travaux: 'Conducteur de travaux',
  secretaire: 'Secrétaire',
  gerant: 'Gérant / Patron',
}
const TYPE_LABELS_PT: Record<TypeCompte, string> = {
  ouvrier: 'Operário',
  chef_chantier: 'Encarregado',
  conducteur_travaux: 'Diretor de obra',
  secretaire: 'Administrativo(a)',
  gerant: 'Gerente',
}
function getTypeLabels(isPt: boolean): Record<TypeCompte, string> {
  return isPt ? TYPE_LABELS_PT : TYPE_LABELS_FR
}

const TYPE_COLORS_V5: Record<TypeCompte, string> = {
  ouvrier: 'v5-badge v5-badge-gray',
  chef_chantier: 'v5-badge v5-badge-orange',
  conducteur_travaux: 'v5-badge v5-badge-yellow',
  secretaire: 'v5-badge v5-badge-green',
  gerant: 'v5-badge v5-badge-red',
}

const TYPE_COLORS_V22: Record<TypeCompte, string> = {
  ouvrier: 'v22-tag v22-tag-gray',
  chef_chantier: 'v22-tag v22-tag-orange',
  conducteur_travaux: 'v22-tag v22-tag-yellow',
  secretaire: 'v22-tag v22-tag-green',
  gerant: 'v22-tag v22-tag-red',
}

export default function EquipesBTPV2({ artisan, orgRole, creationDemandee = false, creationServie }: {
  artisan: import('@/lib/types').Artisan
  orgRole?: string
  /**
   * « Nova equipa » de la recherche rapide (nouveau design, 06/12/2026) : onglet Équipes et fiche vierge, comme le
   * bouton « + Équipe » (une fenêtre de l'écran déjà ouverte reste telle quelle). creationServie prévient le tableau de
   * bord que la demande est prise (ou sans objet : fenêtre déjà ouverte).
   */
  creationDemandee?: boolean
  creationServie?: () => void
}) {
  const locale = useLocale()
  const isPt = locale === 'pt'
  const isV5 = orgRole === 'pro_societe'
  const TYPE_COLORS = isV5 ? TYPE_COLORS_V5 : TYPE_COLORS_V22
  const TYPE_LABELS = getTypeLabels(isPt)

  const { settings } = useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined) // société BTP : pays et forme de sa fiche
  // Semaine proposée à une nouvelle fiche : celle du pays de la société, sinon de la langue de l'écran.
  const paysDesHeures = paysDeLaSociete(orgRole === 'pro_societe' ? artisan : undefined, isPt)
  const {
    membres, actifs: activeMembres, inactifs: inactiveMembres, enLecture: loadM, societe, propositions,
    membreOuvert: editingMembre, saisie: mForm, setSaisie: setMForm, modeCalcul: calcMode, setModeCalcul: setCalcMode, ...fiche
  } = useMembresBtp({ artisan, reglages: settings, paysDesHeures })
  const { equipes, enLecture: loadE, equipeOuverte: editingEquipe, saisie: eForm, setSaisie: setEForm, ...ficheEquipe } = useEquipesBtp({ artisan })
  // Un seul envoi à la fois, membre ou équipe.
  const saving = fiche.enEnregistrement || ficheEquipe.enEnregistrement

  const [tab, setTab] = useState<'membres' | 'equipes'>('membres')
  const [showMembreModal, setShowMembreModal] = useState(false)
  const [showEquipeModal, setShowEquipeModal] = useState(false)
  const [showFinance, setShowFinance] = useState(false) // toggle finance section in modal
  const [confirmDelete, setConfirmDelete] = useState<{type: string, id: string} | null>(null)
  const fermerMembre = () => { setShowMembreModal(false); fiche.fermerFiche(); setShowFinance(false) }
  const fermerEquipe = () => { setShowEquipeModal(false); ficheEquipe.fermerEquipe() }
  // Échap ferme chaque fenêtre comme sa croix.
  useFermetureParEchap(showMembreModal, fermerMembre)
  useFermetureParEchap(showEquipeModal, fermerEquipe)
  useFermetureParEchap(confirmDelete !== null, () => setConfirmDelete(null))
  // Société BTP : fiches de paie, contrat et attestations d'un salarié, qu'il retrouve dans « Mon espace salarié » (04/12/2026).
  const [documentsDe, setDocumentsDe] = useState<MembreDocuments | null>(null)
  // Documents de l'entreprise (règlement intérieur, sécurité…), lus par tous les salariés dans leur espace.
  const [documentsEntreprise, setDocumentsEntreprise] = useState(false)

  /** Fiche d'une équipe, ou vierge pour null (bouton de l'onglet Équipes et « Nova equipa » de la recherche rapide). */
  const ouvrirFicheEquipe = (equipe: EquipeBTP | null) => {
    ficheEquipe.ouvrirEquipe(equipe)
    setShowEquipeModal(true)
  }
  // Ctrl K marche par-dessus les fenêtres de l'écran : une fenêtre ouverte reste telle quelle, onglet compris (vider une
  // fiche perdrait ce qui n'est pas enregistré ; la fiche d'équipe resterait cachée sous Documents ou une confirmation,
  // qui viennent après dans la page).
  // La demande est servie pendant le rendu où elle arrive (état ajusté sur changement de prop, sans effet qui rendrait
  // l'écran deux fois) ; le tableau de bord est prévenu ensuite que la demande est prise.
  const [creationVue, setCreationVue] = useState(false)
  if (creationDemandee !== creationVue) {
    setCreationVue(creationDemandee)
    const fenetreOuverte = showEquipeModal || showMembreModal || documentsDe !== null || documentsEntreprise || confirmDelete !== null
    if (creationDemandee && !fenetreOuverte) {
      setTab('equipes')
      ouvrirFicheEquipe(null)
    }
  }
  useEffect(() => {
    if (creationDemandee) creationServie?.()
  }, [creationDemandee, creationServie])
  // Écran ouvert par « Nova equipa » : pas de fondu d'entrée. Son décalage (transform) ferait de l'écran le repère de la
  // fiche (position fixed), affichée 0,3 s dans le cadre de l'écran puis recentrée d'un saut sur la fenêtre.
  const [fondu] = useState(() => !creationDemandee)

  const totalActifs = activeMembres.length
  const nbEquipes = equipes.length
  const coutMoyenH = coutMoyenReel(activeMembres)

  // En cas d'échec, useBTPData affiche la raison ; la fenêtre et la saisie restent pour réessayer (rien n'est perdu).
  const submitMembre = async () => {
    const { ok } = await fiche.enregistrer()
    if (!ok) return
    setShowMembreModal(false)
    setShowFinance(false)
  }

  const submitEquipe = async () => {
    const { ok } = await ficheEquipe.enregistrer()
    if (ok) setShowEquipeModal(false)
  }

  const ouvrirFicheMembre = (membre: Membre | null) => {
    fiche.ouvrirFiche(membre)
    setShowFinance(membre !== null) // les données financières ne sont dépliées que pour une fiche existante
    setShowMembreModal(true)
  }

  const deleteMembre = (id: string) => {
    setConfirmDelete({ type: 'membre', id })
  }

  const deleteEquipe = (id: string) => {
    setConfirmDelete({ type: 'equipe', id })
  }

  if (loadM || loadE) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: '#999' }}>{isPt ? 'A carregar...' : 'Chargement...'}</p>
      </div>
    )
  }

  return (
    <div className={isV5 && fondu ? 'v5-fade' : ''}>
      {/* Header */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'} style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1>{isPt ? 'Equipas e colaboradores' : 'Équipes & Collaborateurs'}</h1>
          <p>{isPt ? 'Membros, equipas e custos detalhados' : 'Membres, équipes et coûts détaillés'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {isV5 && tab === 'membres' && (
            <button type="button" className="v5-btn" onClick={() => setDocumentsEntreprise(true)}
              title={isPt ? 'Regulamento interno, segurança, comunicações internas: para todos os trabalhadores' : 'Règlement intérieur, sécurité, notes de service : pour tous les salariés'}>
              <FileText size={13} /> {isPt ? 'Documentos da empresa' : 'Documents de l’entreprise'}
            </button>
          )}
          {tab === 'membres' && (
            <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} onClick={() => ouvrirFicheMembre(null)}>
              + {isPt ? 'Membro' : 'Membre'}
            </button>
          )}
          {tab === 'equipes' && (
            <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} onClick={() => ouvrirFicheEquipe(null)}>
              + {isPt ? 'Equipa' : 'Équipe'}
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className={isV5 ? 'v5-sc3' : 'v22-stats'} style={{ marginBottom: '1.25rem' }}>
        <div className={isV5 ? 'v5-kpi' : 'v22-stat'} style={{ textAlign: 'center' }}>
          <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Ativos' : 'Actifs'}</div>
          <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'}>{totalActifs}</div>
        </div>
        <div className={isV5 ? 'v5-kpi' : 'v22-stat'} style={{ textAlign: 'center' }}>
          <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Equipas' : 'Équipes'}</div>
          <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'}>{nbEquipes}</div>
        </div>
        <div className={isV5 ? 'v5-kpi hl' : 'v22-stat v22-stat-yellow'} style={{ textAlign: 'center' }}>
          <div className={isV5 ? 'v5-kpi-l' : 'v22-stat-label'}>{isPt ? 'Custo médio real' : 'Coût moyen réel'}</div>
          <div className={isV5 ? 'v5-kpi-v' : 'v22-stat-val'}>{coutMoyenH}{isPt ? ' €/h' : '€/h'}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className={isV5 ? 'v5-tabs' : 'v22-tabs'}>
        {(['membres', 'equipes'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={isV5 ? `v5-tab-b${tab === t ? ' active' : ''}` : `v22-tab${tab === t ? ' active' : ''}`}>
            {t === 'membres' ? (isPt ? 'Membros' : 'Membres') : (isPt ? 'Equipas' : 'Équipes')}
          </button>
        ))}
      </div>

      <div>

        {/* ── TAB MEMBRES ── */}
        {tab === 'membres' && (
          <>
            {activeMembres.length === 0 && inactiveMembres.length === 0 ? (
              <div className={isV5 ? 'v5-card etat-vide' : 'v22-card'} style={{ padding: 40, textAlign: 'center' }}>
                <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center' }}><Users size={40} color="#BBB" className="etat-vide-ic" /></div>
                <div className="etat-vide-t" style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{isPt ? 'Nenhum colaborador' : 'Aucun collaborateur'}</div>
                <p style={{ fontSize: 12, color: '#999', marginBottom: 16 }}>{isPt ? 'Adicione os membros da sua empresa com os seus custos' : 'Ajoutez les membres de votre entreprise avec leurs coûts'}</p>
                <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} onClick={() => setShowMembreModal(true)}>+ {isPt ? 'Adicionar' : 'Ajouter'}</button>
              </div>
            ) : (
              <>
                {/* Active members table */}
                <div className={isV5 ? 'v5-card carte-tableau' : 'v22-card'} style={{ marginBottom: inactiveMembres.length > 0 ? 20 : 0, padding: 0 }}>
                  <div className="carte-entete" style={{ padding: '.75rem 1.25rem', borderBottom: '1px solid var(--tv-border, #E8E8E8)' }}>
                    <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ marginBottom: 0 }}>{isPt ? 'Colaboradores ativos' : 'Collaborateurs actifs'} ({activeMembres.length})</div>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className={isV5 ? 'v5-dt' : ''} style={isV5 ? undefined : { width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr>
                          <th>{isPt ? 'Nome' : 'Nom'}</th>
                          <th>{isPt ? 'Tipo' : 'Type'}</th>
                          <th>{isPt ? 'Contrato' : 'Contrat'}</th>
                          <th style={{ textAlign: 'right' }}>{isPt ? 'Custo/h' : 'Coût/h'}</th>
                          <th style={{ textAlign: 'right' }}>{isPt ? 'Custo real/h' : 'Coût réel/h'}</th>
                          <th style={{ textAlign: 'right' }}>{isPt ? 'Custo real/dia' : 'Coût réel/jour'}</th>
                          <th style={{ textAlign: 'right' }}>{isPt ? 'Subsídios' : 'Indemnités'}</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeMembres.map(m => {
                          const equipe = equipes.find(e => e.membreIds?.includes(m.id))
                          return (
                            <tr key={m.id}>
                              <td>
                                <div style={{ fontWeight: 600 }}>{m.prenom} {m.nom}</div>
                                {m.rolePerso && <div className="eq-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>{m.rolePerso}</div>}
                                {equipe && <div className="eq-sous-info" style={{ fontSize: 10, color: 'var(--v5-primary-yellow-dark)', display: 'flex', alignItems: 'center', gap: 3 }}><HardHat size={10} /> {equipe.nom}</div>}
                              </td>
                              <td>
                                <span className={TYPE_COLORS[m.typeCompte]}>{TYPE_LABELS[m.typeCompte]}</span>
                              </td>
                              <td>
                                <span style={{ fontSize: 12 }}>{nomDuContrat(contratPermis(m.typeCompte, m.type_contrat), isPt)}</span>
                                <div className="eq-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>{m.heures_hebdo || 35}{isPt ? ' h/sem.' : 'h/sem'}</div>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 600 }}>{m.coutHoraire || 25}{isPt ? ' €' : '€'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--v5-primary-yellow-dark)' }}>{m.coutReelH}{isPt ? ' €' : '€'}</td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>{m.coutReelJour}{isPt ? ' €' : '€'}</td>
                              <td style={{ textAlign: 'right', fontSize: 11 }}>
                                {(m.panier_repas_jour || 0) > 0 && <div>{m.panier_repas_jour}{isPt ? ' € refeição' : '€ repas'}</div>}
                                {(m.indemnite_trajet_jour || 0) > 0 && <div>{m.indemnite_trajet_jour}{isPt ? ' € deslocação' : '€ trajet'}</div>}
                                {(m.panier_repas_jour || 0) === 0 && (m.indemnite_trajet_jour || 0) === 0 && <span style={{ color: 'var(--tv-text-mid, #BBB)' }}>—</span>}
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => ouvrirFicheMembre(m)} title={isPt ? 'Editar' : 'Modifier'} aria-label={isPt ? 'Editar' : 'Modifier'}><Pencil size={12} /></button>
                                  {isV5 && (
                                    <button className="v5-btn v5-btn-sm" onClick={() => setDocumentsDe({ id: m.id, prenom: m.prenom, nom: m.nom, email: m.email || '' })}
                                      title={isPt ? 'Documentos (recibos, contrato…)' : 'Documents (fiches de paie, contrat…)'} aria-label={`${isPt ? 'Documentos de' : 'Documents de'} ${m.prenom} ${m.nom}`}><FileText size={12} /></button>
                                  )}
                                  <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => { void fiche.changerActif(m) }} title={isPt ? 'Desativar' : 'Désactiver'}
                                    style={{ background: 'var(--tv-warn-bg, #FFF3E0)', color: 'var(--tv-warn, #EF6C00)' }} aria-label={isPt ? 'Desativar' : 'Désactiver'}><Minus size={12} /></button>
                                  <button className={isV5 ? 'v5-btn v5-btn-sm v5-btn-d' : 'v22-btn v22-btn-sm v22-btn-danger'} onClick={() => deleteMembre(m.id)} title={isPt ? 'Remover' : 'Supprimer'}
                                    aria-label={isPt ? 'Remover' : 'Supprimer'}><Trash2 size={12} /></button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Inactive members */}
                {inactiveMembres.length > 0 && (
                  <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ opacity: 0.7 }}>
                    <div style={isV5 ? undefined : { marginBottom: '.5rem' }}>
                      <div className={isV5 ? 'v5-st' : 'v22-card-title'} style={{ color: 'var(--tv-text-secondary, #999)' }}>{isPt ? 'Inativos' : 'Inactifs'} ({inactiveMembres.length})</div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {inactiveMembres.map(m => (
                        <div key={m.id} className="pastille-ronde eq-inactif" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 10px', background: 'var(--tv-avatar-bg, #F5F5F5)', borderRadius: 10, fontSize: 12 }}>
                          <span>{m.prenom} {m.nom}</span>
                          <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => { void fiche.changerActif(m) }}
                            title={isPt ? 'Reativar' : 'Réactiver'}><Check size={12} /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ── TAB ÉQUIPES ── */}
        {tab === 'equipes' && (
          equipes.length === 0 ? (
            <div className={isV5 ? 'v5-card etat-vide' : 'v22-card'} style={{ padding: 40, textAlign: 'center' }}>
              <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center' }}><HardHat size={40} color="#BBB" className="etat-vide-ic" /></div>
              <div className="etat-vide-t" style={{ fontWeight: 700, fontSize: 16, marginBottom: 8 }}>{isPt ? 'Nenhuma equipa' : 'Aucune équipe'}</div>
              <p style={{ fontSize: 12, color: '#999', marginBottom: 16 }}>{isPt ? 'Crie equipas e atribua-as às suas obras' : 'Créez des équipes et affectez-les à vos chantiers'}</p>
              <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} onClick={() => setShowEquipeModal(true)}>+ {isPt ? 'Criar equipa' : 'Créer une équipe'}</button>
            </div>
          ) : (
            <div className={isV5 ? 'v5-sg2' : ''} style={isV5 ? undefined : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
              {equipes.map((eq, idx) => {
                const eqMembres = membresCites(eq, membres)
                const eqCost = coutHoraireCharge(eqMembres)
                const avatarColors = ['#42A5F5', '#66BB6A', '#FFA726', '#AB47BC', '#EF5350', '#26C6DA']
                const initials = eq.nom.split(' ').slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('')
                const chef = chefOuPremier(eqMembres)
                return (
                  <div key={eq.id} className={isV5 ? 'v5-card' : 'v22-card'} style={{ cursor: 'pointer' }} role="presentation" onClick={() => ouvrirFicheEquipe(eq)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '.6rem' }}>
                      <div className={isV5 ? 'v5-hdr-avatar' : ''} style={{ background: `var(--tv-avatar-bg, ${avatarColors[idx % avatarColors.length]})`, width: 36, height: 36, fontSize: 12, flexShrink: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tv-avatar-text, #fff)', fontWeight: 700 }}>{initials}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{eq.nom}</div>
                        <div className="eq-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>
                          {chef ? `${chef.prenom} ${chef.nom}, ${isPt ? 'encarregado' : 'chef'}` : ''}{eqMembres.length > 0 ? `${isPt ? ' · ' : ' — '}${eqMembres.length} ${isPt ? 'membros' : 'personnes'}` : ''}
                        </div>
                      </div>
                    </div>
                    {eq.metier && <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: '.4rem' }}>{libelleMetier(eq.metier, isPt)}</div>}
                    {eqCost > 0 && <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', marginBottom: '.4rem' }}>{isPt ? 'Custo/h:' : 'Coût/h :'} <strong style={{ color: 'var(--v5-primary-yellow-dark)' }}>{Math.round(eqCost * 100) / 100}{isPt ? ' €' : '€'}</strong></div>}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className={isV5 ? `v5-badge ${eqMembres.length > 0 ? 'v5-badge-green' : 'v5-badge-orange'}` : `v22-tag ${eqMembres.length > 0 ? 'v22-tag-green' : 'v22-tag-orange'}`}>{eqMembres.length > 0 ? (isPt ? 'Operacional' : 'Déployée') : (isPt ? 'Em repouso' : 'En repos')}</span>
                      <button className={isV5 ? 'v5-btn v5-btn-sm v5-btn-d' : 'v22-btn v22-btn-sm v22-btn-danger'} onClick={(e) => { e.stopPropagation(); deleteEquipe(eq.id) }} aria-label={isPt ? 'Remover' : 'Supprimer'}><Trash2 size={12} /></button>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}
      </div>

      {/* ── MODAL MEMBRE ── */}
      {showMembreModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          role="dialog" aria-modal="true" aria-label={editingMembre ? (isPt ? 'Editar membro' : 'Modifier le membre') : (isPt ? 'Novo colaborador' : 'Nouveau collaborateur')}>
          <div className={isV5 ? 'v5-card fen-carte' : 'v22-card'} style={{ width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', padding: 0 }}>
            <div style={{ padding: '.75rem 1.25rem', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 14 }}>{editingMembre ? (isPt ? 'Editar membro' : 'Modifier le membre') : (isPt ? 'Novo colaborador' : 'Nouveau collaborateur')}</span>
              <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={fermerMembre}>✕</button>
            </div>
            <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Identité */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Primeiro nome *' : 'Prénom *'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.prenom} onChange={e => setMForm({ ...mForm, prenom: e.target.value })} placeholder={isPt ? 'João' : 'Jean'} />
                </div>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Apelido *' : 'Nom *'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.nom} onChange={e => setMForm({ ...mForm, nom: e.target.value })} placeholder={isPt ? 'Silva' : 'Dupont'} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Tipo de conta' : 'Type de compte'}</label>
                  <select className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.typeCompte} onChange={e => setMForm(changerTypeCompte(mForm, e.target.value as TypeCompte, societe))}>
                    {(Object.entries(TYPE_LABELS) as [TypeCompte, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Contrato' : 'Type de contrat'}</label>
                  <select
                    className={isV5 ? 'v5-fi' : 'v22-form-input'}
                    value={mForm.type_contrat}
                    disabled={mForm.typeCompte === 'gerant'}
                    style={mForm.typeCompte === 'gerant' ? { opacity: 0.6, cursor: 'not-allowed' } : {}}
                    onChange={e => setMForm({ ...mForm, type_contrat: e.target.value as TypeContrat })}
                  >
                    {contratsPossibles(mForm.typeCompte).map(k => (
                      <option key={k} value={k}>
                        {k === 'independant' && !isPt ? 'Indépendant / TNS' : nomDuContrat(k, isPt)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Bloc gérant — classification juridique (TNS vs assimilé salarié) */}
              {mForm.typeCompte === 'gerant' && (() => {
                const classification = statutDuGerant(societe, mForm.detention_capital_percent)
                const statutColor = classification.statut === 'tns' || classification.statut === 'independant_pt'
                  ? { bg: 'var(--tv-pending-bg, #FFF8E1)', border: 'var(--tv-pending, #FFD54F)', text: 'var(--tv-warn, #E65100)' }
                  : { bg: 'var(--tv-green-light, #E8F5E9)', border: 'var(--tv-av-g, #66BB6A)', text: 'var(--tv-green, #1B5E20)' }
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, background: statutColor.bg, borderRadius: 10, border: `1px solid ${statutColor.border}` }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: statutColor.text }}>
                      <span className="emoji-retro emoji-titre">⚖️</span> {isPt ? 'Estatuto social do gerente' : 'Statut social du gérant'}
                    </div>

                    {/* % capital — seulement pertinent en FR pour SARL/EURL */}
                    {partDuCapitalDemandee(societe) && (
                      <div>
                        <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ color: statutColor.text }}>
                          {isPt ? '% capital detido' : '% de capital détenu'}
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="number"
                            className={isV5 ? 'v5-fi' : 'v22-form-input'}
                            min={0} max={100} step={1}
                            style={{ width: 90 }}
                            value={mForm.detention_capital_percent}
                            onChange={e => setMForm({ ...mForm, detention_capital_percent: Math.min(100, Math.max(0, parseInt(e.target.value) || 0)) })}
                          />
                          <span style={{ fontSize: 13, color: 'var(--tv-text-mid, #999)' }}>%</span>
                          <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>
                            {isPt ? '(> 50% = maioritário = independente)' : '(> 50% = majoritaire = TNS)'}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Badge statut calculé */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: statutColor.text }}>
                        {isPt ? classification.label_pt : classification.label_fr}
                      </span>
                      <span className="pastille-ronde" style={{ fontSize: 12, background: statutColor.border, color: '#fff', borderRadius: 6, padding: '2px 8px', fontWeight: 600 }}>
                        {isPt ? `Encargos ~${classification.charges_estimees}` : `Charges ~${classification.charges_estimees}`}
                      </span>
                      {!classification.fiche_de_paie && (
                        <span className="pastille-ronde" style={{ fontSize: 11, color: 'var(--tv-red, #B71C1C)', background: 'var(--tv-red-bg, #FFEBEE)', borderRadius: 6, padding: '2px 8px' }}>
                          {isPt ? 'Sem recibo de vencimento' : 'Pas de fiche de paie'}
                        </span>
                      )}
                    </div>

                    {/* Alerte légale */}
                    {(classification.alerte || classification.alerte_pt) && (
                      <div className="encadre-doux" style={{ fontSize: 12, color: 'var(--tv-red, #B71C1C)', background: 'var(--tv-red-bg, #FFEBEE)', borderRadius: 6, padding: '8px 10px', display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                        <span>{isPt ? classification.alerte_pt : classification.alerte}</span>
                      </div>
                    )}
                  </div>
                )
              })()}

              <div>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Função / Especialidade' : 'Rôle / Spécialité'}</label>
                <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.rolePerso} onChange={e => setMForm({ ...mForm, rolePerso: e.target.value })} placeholder={isPt ? 'ex: Pedreiro, Canalizador...' : 'ex: Maçon, Carreleur...'} />
              </div>

              <div>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Equipa' : 'Équipe'}</label>
                <select className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.equipeId} onChange={e => setMForm({ ...mForm, equipeId: e.target.value })}>
                  <option value="">{isPt ? 'Sem equipa' : '— Sans équipe'}</option>
                  {equipes.map(e => <option key={e.id} value={e.id}>{e.nom}</option>)}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Phone size={14} /> {isPt ? 'Telefone' : 'Téléphone'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.telephone} onChange={e => setMForm({ ...mForm, telephone: e.target.value })} placeholder={isPt ? '912 345 678' : '06 12 34 56 78'} />
                </div>
                <div>
                  <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Mail size={14} /> {isPt ? 'E-mail' : 'Email'}</label>
                  <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={mForm.email} onChange={e => setMForm({ ...mForm, email: e.target.value })} placeholder={isPt ? 'joao@exemplo.com' : 'jean@example.com'} />
                </div>
              </div>

              {/* Toggle finance section */}
              <button
                className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'}
                style={{ alignSelf: 'flex-start', background: showFinance ? 'var(--v5-primary-yellow)' : '#fff', fontWeight: showFinance ? 700 : 400 }}
                onClick={() => setShowFinance(!showFinance)}
              >
                {isPt ? 'Dados financeiros' : 'Données financières'} {showFinance ? '▲' : '▼'}
              </button>

              {/* Financial fields — smart auto-calculation */}
              {showFinance && (
                <div className="eq-finances" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, background: 'var(--tv-card-bg, #FAFAFA)', borderRadius: 10 }}>

                  {/* Mode toggle: Auto / Manuel */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div className="eq-rubrique" style={{ fontSize: 13, fontWeight: 700, color: 'var(--tv-text, #999)' }}>
                      <DollarSign size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> {isPt ? 'Salário e custos' : 'Salaire et coûts'}
                    </div>
                    <div className={isV5 ? 'v5-tabs' : 'v22-tabs'} style={{ marginBottom: 0, border: 'none' }}>
                      <button
                        onClick={() => setCalcMode('auto')}
                        className={isV5 ? `v5-tab-b${calcMode === 'auto' ? ' active' : ''}` : `v22-tab${calcMode === 'auto' ? ' active' : ''}`}>
                        Auto
                      </button>
                      <button
                        onClick={() => setCalcMode('manuel')}
                        className={isV5 ? `v5-tab-b${calcMode === 'manuel' ? ' active' : ''}` : `v22-tab${calcMode === 'manuel' ? ' active' : ''}`}>
                        {isPt ? 'Manual' : 'Manuel'}
                      </button>
                    </div>
                  </div>

                  {calcMode === 'auto' && (
                    <div className="encadre-doux aide-champ eq-mode-calcul" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: -8, padding: '6px 10px', background: '#FFFDE7', borderRadius: 6, border: '1px solid #FFF9C4' }}>
                      {isPt
                        ? 'Modo automático: preencha o LÍQUIDO ou o BRUTO; tudo o resto é calculado automaticamente.'
                        : 'Mode auto : remplissez le NET ou le BRUT, tout le reste se calcule tout seul.'}
                    </div>
                  )}
                  {calcMode === 'manuel' && (
                    <div className="encadre-doux aide-champ eq-mode-calcul" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', marginTop: -8, padding: '6px 10px', background: '#fff', borderRadius: 6, border: '1px solid #E8E8E8' }}>
                      {isPt
                        ? 'Modo manual: preencha cada campo livremente, sem cálculo automático.'
                        : 'Mode manuel : remplissez chaque champ librement, aucun calcul automatique.'}
                    </div>
                  )}

                  {/* Heures + charges (paramètres de calcul) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Horas/semana' : 'Heures/semaine'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="1" max="60" step="0.5" value={mForm.heures_hebdo}
                        onChange={e => setMForm(changerHeures(mForm, e.target.value, calcMode, propositions.heures))} />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Encargos salariais (%)' : 'Charges salariales (%)'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" max="50" step="1" value={mForm.charges_salariales_pct}
                        onChange={e => setMForm(changerChargesSalariales(mForm, e.target.value, calcMode))} />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Encargos patronais (%)' : 'Charges patronales (%)'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" max="80" step="1" value={mForm.charges_patronales_pct}
                        onChange={e => setMForm(changerChargesPatronales(mForm, e.target.value))} />
                    </div>
                  </div>

                  {/* Salaire NET / BRUT / Horaire */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isPt ? 'Salário líquido (€)' : 'Salaire NET (€)'}
                        {calcMode === 'auto' && mForm._lastEdited === 'net' && <span className="eq-source" style={{ fontSize: 9, background: 'var(--v5-primary-yellow)', color: '#0D1B2E', padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>{isPt ? 'fonte' : 'source'}</span>}
                      </label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="50"
                        value={mForm.salaire_net_mensuel}
                        style={{
                          borderColor: calcMode === 'auto' && mForm._lastEdited === 'net' ? 'var(--v5-primary-yellow)' : undefined,
                          fontWeight: calcMode === 'auto' && mForm._lastEdited === 'net' ? 700 : 400,
                        }}
                        onChange={e => setMForm(changerNet(mForm, e.target.value, calcMode))}
                        placeholder="ex: 1700" />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isPt ? 'Salário bruto (€)' : 'Salaire BRUT (€)'}
                        {calcMode === 'auto' && mForm._lastEdited === 'brut' && <span className="eq-source" style={{ fontSize: 9, background: 'var(--v5-primary-yellow)', color: '#0D1B2E', padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>{isPt ? 'fonte' : 'source'}</span>}
                      </label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="50"
                        value={mForm.salaire_brut_mensuel}
                        style={{
                          borderColor: calcMode === 'auto' && mForm._lastEdited === 'brut' ? 'var(--v5-primary-yellow)' : undefined,
                          fontWeight: calcMode === 'auto' && mForm._lastEdited === 'brut' ? 700 : 400,
                        }}
                        onChange={e => setMForm(changerBrut(mForm, e.target.value, calcMode))}
                        placeholder="ex: 2180" />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isPt ? 'Custo horário (€)' : 'Coût horaire (€)'}
                        {calcMode === 'auto' && mForm._lastEdited === 'horaire' && <span className="eq-source" style={{ fontSize: 9, background: 'var(--v5-primary-yellow)', color: '#0D1B2E', padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>{isPt ? 'fonte' : 'source'}</span>}
                      </label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="0.5"
                        value={mForm.coutHoraire}
                        style={{
                          borderColor: calcMode === 'auto' && mForm._lastEdited === 'horaire' ? 'var(--v5-primary-yellow)' : undefined,
                          fontWeight: calcMode === 'auto' && mForm._lastEdited === 'horaire' ? 700 : 400,
                        }}
                        onChange={e => setMForm(changerCoutHoraire(mForm, e.target.value, calcMode))} />
                    </div>
                  </div>

                  {/* ⚠️ Cross-validation warnings (always active, both modes) */}
                  {(() => {
                    const warnings = alertesDeSaisie(mForm, societe.pays, isPt)
                    if (warnings.length === 0) return null
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {warnings.map((w, i) => (
                          <div key={i} className="encadre-doux" style={{ fontSize: 12, padding: '6px 10px', background: 'var(--tv-warn-bg, #FFF3CD)', color: 'var(--tv-warn-ink, #856404)', borderRadius: 6, border: '1px solid var(--tv-warn-bg, #FFEEBA)' }}>{w}</div>
                        ))}
                      </div>
                    )
                  })()}

                  {/* Arrow flow visualization — uses payroll engine */}
                  {(parseFloat(mForm.salaire_net_mensuel) || parseFloat(mForm.salaire_brut_mensuel) || 0) > 0 && (
                    <div className="encadre-doux eq-decomposition" style={{ padding: 10, background: 'var(--tv-bg, #fff)', borderRadius: 8, border: '1px solid #E8E8E8', fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontWeight: 700 }}>{isPt ? 'Decomposição salarial' : 'Décomposition salariale'}</span>
                        <span className={isV5 ? 'v5-badge v5-badge-gray' : 'v22-tag v22-tag-gray'}>{isPt ? societe.config.label_pt : societe.config.label_fr}</span>
                      </div>
                      {(() => {
                        const decomposition = decompositionDuSalaire(mForm, calcMode, societe)
                        if (!decomposition) return null
                        const { cout: preview, alertes: warnings } = decomposition
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--tv-text-secondary, #999)' }}>{isPt ? 'Líquido (o que recebe)' : 'Net (ce qu\'il reçoit)'}</span>
                              <span style={{ fontWeight: 700, color: 'var(--tv-green, #2E7D32)' }}>{preview.net_salary}{isPt ? ' €' : '€'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--tv-text-secondary, #999)' }}>+ {isPt ? 'Encargos salariais' : 'Charges salariales'} ({Math.round(preview.employee_charge_rate * 100)}%)</span>
                              <span style={{ color: 'var(--tv-red, #C0392B)' }}>+{preview.employee_charges}{isPt ? ' €' : '€'}</span>
                            </div>
                            <div style={{ borderTop: '1px dashed #E8E8E8', paddingTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ fontWeight: 600 }}>{isPt ? '= Bruto' : '= Brut'}</span>
                              <span style={{ fontWeight: 700 }}>{preview.gross_salary}{isPt ? ' €' : '€'}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--tv-text-secondary, #999)' }}>+ {isPt ? 'Encargos patronais' : 'Charges patronales'} ({Math.round(preview.employer_charge_rate * 100)}%)</span>
                              <span style={{ color: 'var(--tv-red, #C0392B)' }}>+{preview.employer_charges}{isPt ? ' €' : '€'}</span>
                            </div>
                            {/* BTP-specific cost lines */}
                            {preview.btp_lines.map(line => (
                              <div key={line.key} style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--tv-warn-ink, #8B6914)' }}>+ {isPt ? line.label_pt : line.label_fr} ({(line.rate * 100).toFixed(2)}%)</span>
                                <span style={{ color: 'var(--tv-red, #C0392B)' }}>+{line.amount}{isPt ? ' €' : '€'}</span>
                              </div>
                            ))}
                            {preview.prime_mensuelle > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: 'var(--tv-text-secondary, #999)' }}>+ {isPt ? 'Prémio mensal' : 'Prime mensuelle'}</span>
                                <span style={{ color: 'var(--tv-red, #C0392B)' }}>+{preview.prime_mensuelle}{isPt ? ' €' : '€'}</span>
                              </div>
                            )}
                            <div style={{ borderTop: '2px solid var(--v5-primary-yellow)', paddingTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ fontWeight: 700 }}>= {isPt ? 'Custo total empregador' : 'Coût total employeur'}</span>
                              <span style={{ fontWeight: 700, color: 'var(--tv-text, var(--v5-primary-yellow))', fontSize: 14 }}>{preview.total_employer_cost_mensuel}{isPt ? ' €/mês' : '€/mois'}</span>
                            </div>
                            {/* Engine warnings */}
                            {warnings.length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                                {warnings.map((w, i) => (
                                  <div key={i} className="encadre-doux" style={{ fontSize: 11, padding: '4px 8px', background: w.type === 'error' ? 'var(--tv-red-bg, #FFF0F0)' : 'var(--tv-warn-bg, #FFF3CD)', color: w.type === 'error' ? 'var(--tv-red, #C0392B)' : 'var(--tv-warn-ink, #856404)', borderRadius: 4 }}>
                                    <AlertTriangle size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />{isPt ? w.message_pt : w.message_fr}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </div>
                  )}

                  <div className="eq-rubrique" style={{ fontSize: 13, fontWeight: 700, color: 'var(--tv-text, #999)', marginTop: 4, marginBottom: 2, display: 'flex', alignItems: 'center', gap: 4 }}><FileText size={14} /> {isPt ? 'Subsídios diários' : 'Indemnités journalières'}</div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Subsídio de refeição/dia (€)' : 'Panier repas/jour (€)'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="0.5" value={mForm.panier_repas_jour}
                        onChange={e => setMForm({ ...mForm, panier_repas_jour: parseFloat(e.target.value) || 0 })} />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Deslocação/dia (€)' : 'Indemnité trajet/jour (€)'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="0.5" value={mForm.indemnite_trajet_jour}
                        onChange={e => setMForm({ ...mForm, indemnite_trajet_jour: parseFloat(e.target.value) || 0 })} />
                    </div>
                    <div>
                      <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Prémio mensal (€)' : 'Prime mensuelle (€)'}</label>
                      <input className={isV5 ? 'v5-fi' : 'v22-form-input'} type="number" min="0" step="10" value={mForm.prime_mensuelle}
                        onChange={e => setMForm({ ...mForm, prime_mensuelle: parseFloat(e.target.value) || 0 })} />
                    </div>
                  </div>

                  {/* Live cost summary — payroll engine */}
                  <div className="encadre-doux" style={{ marginTop: 4, padding: 12, background: '#fff', borderRadius: 8, border: '2px solid var(--v5-primary-yellow)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 4 }}><BarChart3 size={14} /> {isPt ? 'Custo real para a empresa' : 'Coût réel pour l\'entreprise'}</div>
                    {(() => {
                      const p = coutDeLaSaisie(mForm, calcMode, societe)
                      if (!p) {
                        return <div className="aide-champ" style={{ fontSize: 12, color: 'var(--tv-text-mid, #999)', fontStyle: 'italic' }}>{isPt ? 'Preencha o salário para ver os custos' : 'Renseignez un salaire pour voir les coûts'}</div>
                      }
                      return (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12 }}>
                          <div>{isPt ? 'Custo/hora (total):' : 'Coût/heure (total) :'}</div>
                          <div style={{ fontWeight: 700, textAlign: 'right', color: 'var(--tv-text, var(--v5-primary-yellow))' }}>{p.cost_per_hour}{isPt ? ' €' : '€'}</div>
                          <div>{isPt ? 'Custo/dia:' : 'Coût/jour :'}</div>
                          <div style={{ fontWeight: 700, textAlign: 'right' }}>{p.cost_per_day}{isPt ? ' €' : '€'}</div>
                          {p.indemnites_jour > 0 && <>
                            <div className="eq-sous-info" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>  {isPt ? 'dos quais subsídios:' : 'dont indemnités :'}</div>
                            <div className="eq-sous-info" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', textAlign: 'right' }}>{p.indemnites_jour}{isPt ? ' €/dia' : '€/jour'}</div>
                          </>}
                          {p.btp_total > 0 && <>
                            <div className="eq-sous-info" style={{ fontSize: 11, color: 'var(--tv-warn-ink, #8B6914)' }}>  {isPt ? 'dos quais encargos específicos da construção:' : 'dont BTP spécifique :'}</div>
                            <div className="eq-sous-info" style={{ fontSize: 11, color: 'var(--tv-warn-ink, #8B6914)', textAlign: 'right' }}>{p.btp_total}{isPt ? ' €/mês' : '€/mois'}</div>
                          </>}
                          <div style={{ borderTop: '1px solid #E8E8E8', paddingTop: 4, fontWeight: 600 }}>{isPt ? 'Custo mensal:' : 'Coût mensuel :'}</div>
                          <div style={{ borderTop: '1px solid #E8E8E8', paddingTop: 4, fontWeight: 700, textAlign: 'right', fontSize: 14, color: 'var(--tv-text, var(--v5-primary-yellow))' }}>{p.cost_per_month}{isPt ? ' €' : '€'}</div>
                          <div>{isPt ? 'Custo anual:' : 'Coût annuel :'}</div>
                          <div style={{ fontWeight: 600, textAlign: 'right' }}>{p.cost_per_year.toLocaleString(isPt ? 'pt-PT' : 'fr-FR')}{isPt ? ' €' : '€'}</div>
                        </div>
                      )
                    })()}
                  </div>

                  {/* Actif toggle */}
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, marginTop: 4 }}>
                    <input type="checkbox" checked={mForm.actif} onChange={e => setMForm({ ...mForm, actif: e.target.checked })}
                      style={{ accentColor: 'var(--tv-text, #2E7D32)', width: 16, height: 16 }} />
                    <span>{isPt ? 'Membro ativo' : 'Membre actif'}</span>
                  </label>
                </div>
              )}
            </div>

            <div style={{ padding: '.75rem 1.25rem', borderTop: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', gap: 8 }}>
              <button className={isV5 ? 'v5-btn' : 'v22-btn'} style={{ flex: 1 }}
                onClick={fermerMembre}>{isPt ? 'Cancelar' : 'Annuler'}</button>
              <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ flex: 1 }}
                onClick={submitMembre} disabled={champManquant(mForm) !== null || saving}>
                {saving ? '...' : editingMembre ? (isPt ? 'Guardar' : 'Sauvegarder') : (isPt ? 'Adicionar' : 'Ajouter')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL ÉQUIPE ── */}
      {showEquipeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          role="dialog" aria-modal="true" aria-label={editingEquipe ? (isPt ? 'Editar equipa' : "Modifier l'équipe") : (isPt ? 'Nova equipa' : 'Nouvelle équipe')}>
          <div className={isV5 ? 'v5-card fen-carte' : 'v22-card'} style={{ width: '100%', maxWidth: 500, maxHeight: '90vh', overflowY: 'auto', padding: 0 }}>
            <div style={{ padding: '.75rem 1.25rem', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 14 }}>{editingEquipe ? (isPt ? 'Editar equipa' : "Modifier l'équipe") : (isPt ? 'Nova equipa' : 'Nouvelle équipe')}</span>
              <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={fermerEquipe}>✕</button>
            </div>
            <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Nome da equipa *' : "Nom de l'équipe *"}</label>
                <input className={isV5 ? 'v5-fi' : 'v22-form-input'} value={eForm.nom} onChange={e => setEForm({ ...eForm, nom: e.target.value })} placeholder={isPt ? 'ex: Equipa Alvenaria A' : 'ex: Équipe Maçonnerie A'} />
              </div>
              <div>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Especialidade' : 'Corps de métier'}</label>
                <select className={isV5 ? 'v5-fi' : 'v22-form-input'} value={eForm.metier} onChange={e => setEForm({ ...eForm, metier: e.target.value })}>
                  <option value="">—</option>
                  {metiersDEquipe(isPt).map(m => <option key={m} value={m}>{libelleMetier(m, isPt)}</option>)}
                </select>
              </div>
              <div>
                <label className={isV5 ? 'v5-fl' : 'v22-form-label'}>{isPt ? 'Membros da equipa' : "Membres de l'équipe"}</label>
                {membres.length === 0 ? (
                  <p className="vide-court" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Adicione colaboradores primeiro' : "Ajoutez des collaborateurs d'abord"}</p>
                ) : (
                  <div className="eq-choix-membres" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto', padding: '4px 0' }}>
                    {membres.filter(m => m.actif !== false).map(m => (
                      <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                        <input type="checkbox"
                          checked={eForm.membreIds.includes(m.id)}
                          onChange={e => ficheEquipe.cocherMembre(m.id, e.target.checked)}
                          style={{ accentColor: 'var(--tv-primary, #FFC107)', width: 14, height: 14 }}
                        />
                        <span>{m.prenom} {m.nom}</span>
                        <span className={TYPE_COLORS[m.typeCompte]} style={{ fontSize: 10 }}>{TYPE_LABELS[m.typeCompte]}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Cost preview */}
              {eForm.membreIds.length > 0 && (
                <div className="encadre-doux" style={{ padding: 10, background: 'var(--tv-primary-bg, #FAFAFA)', borderRadius: 8, fontSize: 12 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}><BarChart3 size={14} /> {isPt ? 'Custo da equipa' : "Coût de l'équipe"}</div>
                  {(() => {
                    const totalH = coutHoraireCharge(membres.filter(m => eForm.membreIds.includes(m.id)))
                    return <div>{isPt ? 'Custo real total/h:' : 'Total coût réel/h :'} <strong style={{ color: 'var(--v5-primary-yellow-dark)' }}>{Math.round(totalH * 100) / 100}{isPt ? ' €' : '€'}</strong></div>
                  })()}
                </div>
              )}
            </div>
            <div style={{ padding: '.75rem 1.25rem', borderTop: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', gap: 8 }}>
              <button className={isV5 ? 'v5-btn' : 'v22-btn'} style={{ flex: 1 }}
                onClick={fermerEquipe}>{isPt ? 'Cancelar' : 'Annuler'}</button>
              <button className={isV5 ? 'v5-btn v5-btn-p' : 'v22-btn v22-btn-primary'} style={{ flex: 1 }}
                onClick={submitEquipe} disabled={!eForm.nom.trim() || saving}>
                {saving ? '...' : editingEquipe ? (isPt ? 'Guardar' : 'Sauvegarder') : (isPt ? 'Criar' : 'Créer')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DOCUMENTS D'UN SALARIÉ (société BTP) ── */}
      {isV5 && documentsDe && (
        <DocumentsSalarieModal membre={documentsDe} isPt={isPt} onClose={() => setDocumentsDe(null)} />
      )}
      {isV5 && documentsEntreprise && (
        <DocumentsSalarieModal membre={null} isPt={isPt} onClose={() => setDocumentsEntreprise(false)} />
      )}

      {/* ── MODAL CONFIRMATION SUPPRESSION ── */}
      {confirmDelete && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setConfirmDelete(null)}>
          <div className={isV5 ? 'v5-card' : 'v22-card'} style={{ maxWidth: 400, padding: 0 }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '.75rem 1.25rem', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="fen-rapide-titre" style={{ fontWeight: 600, fontSize: 14 }}>{isPt ? 'Confirmar eliminação' : 'Confirmer la suppression'}</span>
              <button className={isV5 ? 'v5-btn v5-btn-sm' : 'v22-btn v22-btn-sm'} onClick={() => setConfirmDelete(null)}>✕</button>
            </div>
            <div style={{ padding: '1rem 1.25rem' }}>
              <p style={{ fontSize: 12 }}>{isPt ? 'Tem a certeza de que pretende eliminar?' : 'Êtes-vous sûr de vouloir supprimer ?'}</p>
            </div>
            <div style={{ padding: '.75rem 1.25rem', borderTop: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className={isV5 ? 'v5-btn' : 'v22-btn'} onClick={() => setConfirmDelete(null)}>{isPt ? 'Cancelar' : 'Annuler'}</button>
              <button className={isV5 ? 'v5-btn v5-btn-d' : 'v22-btn v22-btn-danger'} onClick={() => {
                if (confirmDelete.type === 'membre') void fiche.supprimer(confirmDelete.id)
                else if (confirmDelete.type === 'equipe') void ficheEquipe.supprimer(confirmDelete.id)
                setConfirmDelete(null)
              }}>{isPt ? 'Eliminar' : 'Supprimer'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Style helpers removed — using v5-dt table classes from dashboard-v5.css
