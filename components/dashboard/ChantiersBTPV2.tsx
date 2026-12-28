'use client'

import { useState, useEffect, useEffectEvent } from 'react'
import { useLocale } from '@/lib/i18n/context'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { useChantiers } from '@/hooks/dashboard/useChantiers'
import { useFicheChantier } from '@/hooks/dashboard/useFicheChantier'
import { aideAlerteMeteo, noteAlerteSansPosition } from '@/lib/btp/fiche-chantier'
import { positionPourAlerte } from '@/lib/btp/alerte-meteo'
import { libelleChoixDevis } from '@/lib/btp/lieu-devis'
import type { Artisan } from '@/lib/types'
import { jourValide } from '@/lib/btp/equipe-par-jour'
import { TAUX_MATERIAUX_ESTIME_PCT, depensesDeLObra, repartitionDepensesObra } from '@/lib/btp/rentabilite-obra'
import { effetDeLaSuppression, statutDocumentPt, type DevisALier } from '@/lib/btp/documents-chantier'
import { STATUTS_CHANTIER, libelleStatut, premierEmploye, type FiltreChantiers } from '@/lib/btp/liste-chantiers'
import { dateLongue, type ChantierLu } from '@/lib/btp/saisie-chantier'
import type { PaysObra } from '@/lib/btp/jours-feries'
import {
  JOURS_SEMAINE, NOMS_JOURS, NOMS_JOURS_COURTS, joursDuMembre, joursOuvresEntre, libelleJoursTravail, lireJoursTravail, semaineParDefaut,
  uniteJoursTravail,
} from '@/lib/btp/calendrier-obra'
import { EquipeParJourEditeur } from '@/components/dashboard/btp/EquipeParJourEditeur'
import { DepensesObraEditeur } from '@/components/dashboard/btp/DepensesObraEditeur'
import { DocumentsObraModal, type ObraDocuments } from '@/components/dashboard/btp/documents-obra/DocumentsObraModal'
import {
  PlusCircle, Pencil, Trash2, HardHat, MapPin, Calendar,
  User, Euro, FileText, CheckCircle2, AlertTriangle, AlertCircle,
  Siren, Clock, Satellite, Loader2, Users,
} from 'lucide-react'

// ═══════════════════════════════════════════════════════════════════════════════
// CHANTIERS BTP V2 — Supabase + Géoloc + Devis import + Rentabilité
// Rendu et fenêtres de l'écran actuel. Sa logique est dans hooks/dashboard/{useChantiers,useDocumentsEtEmployes,
// useFicheChantier,useSaisieDepenseObra}.ts, partagée avec l'écran du design final.
// ═══════════════════════════════════════════════════════════════════════════════

function fmt(n: number, l: string) { return n.toLocaleString(l, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) }

/** Marque du pluriel en portugais : singulier pour 1 seulement (« 1 dia », « 0 dias ») — « 1 dias » vu en prod le 28/11/2026. */
const sPt = (n: number) => (n === 1 ? '' : 's')
/** Marque du pluriel en français : pluriel à partir de 2 (« 0 jour », « 1 jour », « 2 jours »). */
const sFr = (n: number) => (n >= 2 ? 's' : '')

/** Fonction par défaut d'un membre lu sans rôle (« Ouvrier »), affichée en portugais. */
const ROLE_PT: Record<string, string> = { Ouvrier: 'Operário' }

// ── Status badge mapping ──
const STATUS_BADGE: Record<string, string> = {
  'En cours': 'v5-badge v5-badge-blue',
  'Terminé': 'v5-badge v5-badge-green',
  'En attente': 'v5-badge v5-badge-yellow',
  'Annulé': 'v5-badge v5-badge-red',
}

// ── Progress bar color by advancement ──
function progressColor(pct: number, statut: string): string {
  if (statut === 'Terminé') return 'var(--tv-av-g, #4CAF50)'
  if (statut === 'Annulé') return 'var(--tv-text-muted, #9E9E9E)'
  if (pct >= 70) return 'var(--tv-av-g, #66BB6A)'
  if (pct >= 40) return 'var(--tv-av-b, #42A5F5)'
  if (pct >= 20) return 'var(--tv-av-o, #FFA726)'
  return 'var(--tv-av-y, #FFCA28)'
}

/**
 * Pastille de la liste : chantier soumis à l'alerte météo (26/11/2026). Grisée quand la position GPS manque : aucune
 * alerte ne part alors, ni notification ni e-mail.
 */
function PastilleAlerteMeteo({ latitude, longitude, isV5, isPt }: { latitude: unknown; longitude: unknown; isV5: boolean; isPt: boolean }) {
  const nom = isPt ? 'Meteorologia' : 'Météo'
  if (!positionPourAlerte(latitude, longitude)) {
    return (
      <span className={isV5 ? 'v5-badge v5-badge-gray chant-pastille' : 'v22-tag v22-tag-gray'} style={{ fontSize: 9 }}
        title={isPt ? 'Alerta meteorológico sem posição GPS: nenhum alerta é enviado' : 'Alerte météo sans position GPS : aucune alerte ne part'}>
        🔔 {nom} — {isPt ? 'sem GPS' : 'sans GPS'}
      </span>
    )
  }
  return (
    <span className={isV5 ? 'v5-badge v5-badge-orange chant-pastille' : 'v22-tag v22-tag-orange'} style={{ fontSize: 9 }}
      title={isPt ? 'Alerta meteorológico por notificação' : 'Alerte météo par notification'}>
      🔔 {nom}
    </span>
  )
}

/** Sous-titre de l'écran : « gestion » pour qui gère les chantiers, simple liste pour qui les consulte. */
function sousTitreChantiers(actifs: number, isPt: boolean, lectureSeule: boolean): string {
  if (lectureSeule) return isPt ? `As suas obras: ${actifs} ativa(s)` : `Vos chantiers — ${actifs} actif(s)`
  return isPt ? `Gestão das suas obras: ${actifs} ativa(s)` : `Gestion de vos chantiers — ${actifs} actif(s)`
}

/**
 * `lectureSeule` : salarié sans droit d'écriture sur les chantiers (ouvrier, chef de chantier, conducteur de travaux
 * par défaut, 25/11/2026). Il consulte les chantiers qui lui sont affectés — /api/btp ne lui rend que ceux-là, sans
 * client ni montant — sans aucun bouton de création, de modification, de statut, de suppression ni de liaison de
 * devis : le serveur les lui refuserait tous (403).
 */
export function ChantiersBTPV2({
  artisan, orgRole, lectureSeule = false, gestionMateriaux = !lectureSeule, depensesVisibles = true, creationDemandee = false,
  creationServie, pays,
}: {
  artisan: Artisan; orgRole?: string; lectureSeule?: boolean
  /** Pays de la fiche de la société : recherche d'adresse, et fériés d'une obra dont le code postal ne dit pas le pays. */
  pays?: PaysObra
  /**
   * « Nova obra » de la recherche rapide (nouveau design, 06/12/2026) : ouvrir la fiche vierge, comme le bouton
   * « + Nova obra » (une fenêtre de l'écran déjà ouverte reste telle quelle). creationServie prévient le tableau de bord
   * que la demande est prise (ou sans objet : lecture seule, fenêtre déjà ouverte).
   */
  creationDemandee?: boolean
  creationServie?: () => void
  /**
   * Le compte voit les dépenses des obras (module Comptabilité BTP en lecture). Sans ce droit, la ligne de chaque obra
   * ne montre ni gasolina ni portagens : 0 € y serait lu comme un vrai montant (relecture adverse du 29/11/2026).
   */
  depensesVisibles?: boolean
  /**
   * Saisie des achats de matériaux dans la fiche (28/11/2026). Ils s'enregistrent comme dépenses de l'obra, qui relèvent
   * du module Comptabilité BTP (lib/btp/perimetre-compte.ts) : le tableau de bord passe le droit d'écriture sur ce module.
   */
  gestionMateriaux?: boolean
}) {
  const isV5 = orgRole === 'pro_societe'
  const locale = useLocale()
  const isPt = locale === 'pt'
  const dl = isPt ? 'pt-PT' : 'fr-FR'
  const ecran = useChantiers({ artisan, orgRole, isPt, pays })
  const fiche = useFicheChantier({ isPt, chantiers: ecran })
  const { chantiers, visibles, nombres, depenses, documents, avancement, enRetard } = ecran
  const { getRenta, ouvreDeLaFiche } = ecran.rentabilite
  const { documentsLies, devis: devisList, employesActifs, enChargement: loadingDevis } = documents
  const { saisie: form, chantierId: editId, choixAdresseOuvert } = fiche
  /** Dépenses lues : sinon, gasolina et portagens ne s'affichent pas en 0 € (montant inconnu). */
  const depensesConnues = depensesVisibles && !depenses.erreur

  // Alerte fin de chantier
  const [prolongModal, setProlongModal] = useState<{ chantier: ChantierLu } | null>(null)
  const [prolongDays, setProlongDays] = useState(2)
  // Confirmation suppression
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  // Liaison devis
  const [showLinkModal, setShowLinkModal] = useState<string | null>(null)
  const [availableDevis, setAvailableDevis] = useState<DevisALier[]>([])
  // Documents d'une obra pour l'équipe (18/12/2026), lus par les salariés dans l'appli Vitfix Equipa.
  const [documentsEquipa, setDocumentsEquipa] = useState<ObraDocuments | null>(null)

  // Échap ferme chaque fenêtre comme sa croix.
  useFermetureParEchap(fiche.ouverte, fiche.fermer)
  useFermetureParEchap(prolongModal !== null, () => setProlongModal(null))
  useFermetureParEchap(deleteConfirm !== null, () => setDeleteConfirm(null))
  useFermetureParEchap(showLinkModal !== null, () => setShowLinkModal(null))

  // « Nova obra » de la recherche rapide : la fiche s'ouvre dès l'arrivée sur l'écran (jamais en lecture seule). Ctrl K
  // marche par-dessus les fenêtres de l'écran : une fenêtre ouverte reste telle quelle (vider une fiche perdrait ce qui
  // n'est pas enregistré ; une fiche ouverte dessous resterait cachée par « Lier un devis », qui vient après dans la page).
  const servirLaCreation = useEffectEvent(() => {
    const fenetreOuverte = fiche.ouverte || prolongModal !== null || deleteConfirm !== null || showLinkModal !== null || documentsEquipa !== null
    if (!lectureSeule && !fenetreOuverte) fiche.ouvrirCreation()
    creationServie?.()
  })
  useEffect(() => {
    if (creationDemandee) servirLaCreation()
  }, [creationDemandee])

  const handleDelete = async (id: string) => {
    await ecran.supprimer(id)
    setDeleteConfirm(null)
  }

  // Fenêtre gardée si la prolongation ou la clôture n'est pas enregistrée (le hook en affiche la raison).
  const handleProlong = async (chantier: ChantierLu) => {
    if (await ecran.prolonger(chantier, prolongDays)) setProlongModal(null)
  }
  const cloturer = async (id: string) => {
    if (await ecran.changerStatut(id, 'Terminé')) setProlongModal(null)
  }

  const openLinkModal = async (chantierId: string) => {
    setShowLinkModal(chantierId)
    const lecture = await documents.lireDevisALier()
    if (lecture) setAvailableDevis(lecture.devis)
  }
  const linkDevis = async (devisId: string, chantierId: string) => {
    if (await documents.lierDevis(devisId, chantierId)) setShowLinkModal(null)
  }

  // ── Format date short ──
  function fmtDate(d: string): string {
    if (!d) return '—'
    const dt = new Date(d)
    return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`
  }

  if (ecran.enLecture) return (
    <div style={{ padding: '1.25rem', textAlign: 'center' }}>
      <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
      <p style={{ fontSize: 12, color: '#999' }}>{isPt ? 'A carregar...' : 'Chargement...'}</p>
    </div>
  )

  return (
    <div>
      {/* ── Page header ── */}
      <div className={isV5 ? 'v5-pg-t' : 'v22-page-header'}>
        <h1>{isPt ? 'Obras' : 'Chantiers'}</h1>
        <p>{sousTitreChantiers(nombres.enCours, isPt, lectureSeule)}</p>
      </div>

      {/* ── Search bar ── */}
      <div className={isV5 ? "v5-search" : "v22-search"}>
        <input
          className={isV5 ? "v5-search-in" : "v22-search-in"}
          placeholder={isPt ? 'Pesquisar uma obra…' : 'Rechercher un chantier…'}
          value={ecran.recherche}
          onChange={e => ecran.rechercher(e.target.value)}
        />
        <select
          className={isV5 ? "v5-filter-sel" : "v22-filter-sel"}
          value={ecran.filtre}
          onChange={e => ecran.filtrer(e.target.value as FiltreChantiers)}
        >
          <option value="Tous">{isPt ? 'Todas' : 'Tous'} ({chantiers.length})</option>
          <option value="En cours">{isPt ? 'Em curso' : 'En cours'} ({nombres.enCours})</option>
          <option value="En attente">{isPt ? 'Pendentes' : 'En attente'} ({nombres.enAttente})</option>
          <option value="Terminés">{isPt ? 'Concluídas' : 'Terminés'} ({nombres.termines})</option>
        </select>
        {!lectureSeule && (
          <button
            className={isV5 ? "v5-btn v5-btn-p" : "v22-btn v22-btn-primary"}
            onClick={fiche.ouvrirCreation}
          >
            + {isPt ? 'Nova obra' : 'Nouveau chantier'}
          </button>
        )}
      </div>

      {/* ── Table ── */}
      {visibles.length === 0 ? (
        <div className={isV5 ? "v5-card etat-vide" : "v22-card"} style={{ padding: '1.25rem', textAlign: 'center' }}>
          <HardHat size={40} className="etat-vide-ic" style={{ margin: '0 auto 10px', color: '#BBB' }} />
          <div className="etat-vide-t" style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>
            {isPt ? 'Nenhuma obra' : 'Aucun chantier'}
          </div>
          {lectureSeule ? (
            <p style={{ fontSize: 12, color: '#999' }}>
              {isPt
                ? 'Não lhe está atribuída nenhuma obra em curso. Se achar que é um erro, avise o seu responsável.'
                : 'Aucun chantier en cours ne vous est affecté. Si vous pensez que c’est une erreur, prévenez votre responsable.'}
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12, color: '#999', marginBottom: 14 }}>
                {isPt ? 'Registe a sua primeira obra' : 'Créez votre premier chantier'}
              </p>
              <button
                className={isV5 ? "v5-btn v5-btn-p" : "v22-btn v22-btn-primary"}
                onClick={fiche.ouvrirCreation}
              >
                + {isPt ? 'Criar obra' : 'Créer un chantier'}
              </button>
            </>
          )}
        </div>
      ) : (
        <div className={isV5 ? "v5-card" : "v22-card"} style={{ overflowX: 'auto' }}>
          <table className={isV5 ? "v5-dt" : "v22-table"}>
            <thead>
              <tr>
                <th>{isPt ? 'Ref.' : 'Réf'}</th>
                <th>{isPt ? 'Obra' : 'Chantier'}</th>
                {!lectureSeule && <th>{isPt ? 'Cliente' : 'Client'}</th>}
                {/* Chef : lu dans les fiches employés, que le salarié ne reçoit pas (il n'y verrait que « — »). */}
                {!lectureSeule && <th>{isPt ? 'Encarregado' : 'Chef'}</th>}
                <th>{isPt ? 'Início' : 'Début'}</th>
                <th>{isPt ? 'Fim' : 'Fin'}</th>
                <th>{isPt ? 'Avanço' : 'Avanc.'}</th>
                <th>{isPt ? 'Estado' : 'Statut'}</th>
                {!lectureSeule && <th>{isPt ? 'Valor' : 'Budget'}</th>}
                {!lectureSeule && <th></th>}
              </tr>
            </thead>
            <tbody>
              {visibles.map((c, idx) => {
                const renta = getRenta(c)
                const pct = avancement(c)
                // Règle commune d'Obras, du Gantt, de l'accueil et de l'Agenda (lib/btp/calendrier-obra.ts) : une obra en cours
                // qui a perdu un jour de travail après sa fin, valeur saisie ou non (une vue sans budget a aussi son ⚠️).
                const isLate = enRetard(c)
                return (
                  <tr key={c.id}>
                    <td>CH-{String(idx + 1).padStart(3, '0')}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600, color: isLate ? 'var(--tv-red, #C62828)' : undefined }}>
                          {c.titre}{isLate ? ' ⚠️' : ''}
                        </span>
                        {c.latitude && <span className={isV5 ? "v5-badge v5-badge-green chant-pastille" : "v22-tag v22-tag-green"} style={{ fontSize: 9, display: 'inline-flex', alignItems: 'center', gap: 2 }}><MapPin size={9} /> GPS</span>}
                        {/* Pastille « Orçamento » : un devis rattaché à l'obra (devis.chantier_id ; chantiers_btp n'a pas de devis_id). */}
                        {(documentsLies[c.id] ?? []).some(d => d.type === 'devis') && <span className={isV5 ? "v5-badge v5-badge-blue chant-pastille" : "v22-tag v22-tag-blue"} style={{ fontSize: 9, display: 'inline-flex', alignItems: 'center', gap: 2 }}><FileText size={9} /> {isPt ? 'Orçamento' : 'Devis'}</span>}
                        {c.alerteMeteo && <PastilleAlerteMeteo latitude={c.latitude} longitude={c.longitude} isV5={isV5} isPt={isPt} />}
                      </div>
                      {c.adresse && (
                        <div className="chant-adresse" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 3 }}>
                          <MapPin size={9} /> {c.adresse}
                        </div>
                      )}
                    </td>
                    {!lectureSeule && <td>{c.client || '—'}</td>}
                    {!lectureSeule && <td>
                      <div>{premierEmploye(c.membres_ids, employesActifs)}</div>
                      {(c.membres_ids?.length ?? 0) > 1 && (
                        <div style={{ display: 'flex', gap: 3, marginTop: 3, flexWrap: 'wrap' }}>
                          {(c.membres_ids ?? []).slice(1).map(mid => {
                            const m = employesActifs.find(mm => mm.id === mid)
                            return m ? (
                              <span key={mid} className={isV5 ? "v5-badge v5-badge-gray chant-pastille" : "v22-tag v22-tag-gray"} style={{ fontSize: 9 }}>
                                {m.prenom.charAt(0)}. {m.nom}
                              </span>
                            ) : null
                          })}
                        </div>
                      )}
                    </td>}
                    <td>{fmtDate(c.dateDebut)}</td>
                    <td>{fmtDate(c.dateFin)}</td>
                    <td>
                      <div className={isV5 ? "v5-prog-row" : "v22-prog-row"}>
                        <div className={isV5 ? "v5-prog-bg" : "v22-prog-bg"}>
                          <div
                            className={isV5 ? "v5-prog-fill" : "v22-prog-fill"}
                            style={{ width: `${pct}%`, background: isLate ? 'var(--tv-red, #EF5350)' : progressColor(pct, c.statut || '') }}
                          />
                        </div>
                        <span className={isV5 ? "v5-prog-pct" : "v22-prog-pct"}>{pct}%</span>
                      </div>
                    </td>
                    <td>
                      {lectureSeule ? (
                        <span className="chant-statut-lu" data-statut={c.statut || 'En attente'} style={{ fontSize: 10, fontWeight: 600 }}>{libelleStatut(c.statut || 'En attente', isPt)}</span>
                      ) : (
                        <select
                          className={isV5 ? "v5-filter-sel chant-statut" : "v22-filter-sel"}
                          data-statut={c.statut || 'En attente'}
                          style={{ fontSize: 10, padding: '2px 6px', fontWeight: 600, minWidth: 90 }}
                          value={c.statut || 'En attente'}
                          onChange={e => { void ecran.changerStatut(c.id, e.target.value) }}
                        >
                          {STATUTS_CHANTIER.map(s => <option key={s} value={s}>{libelleStatut(s, isPt)}</option>)}
                        </select>
                      )}
                    </td>
                    {!lectureSeule && (
                      <td style={{ fontWeight: 600 }}>
                        {c.budget ? `${Number(c.budget).toLocaleString(dl)} €` : '—'}
                      </td>
                    )}
                    {!lectureSeule && (
                      <td>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={() => fiche.ouvrirModification(c)} aria-label={isPt ? 'Editar' : 'Modifier'}>
                            <Pencil size={12} />
                          </button>
                          <button className={isV5 ? "v5-btn v5-btn-sm v5-btn-d" : "v22-btn v22-btn-sm v22-btn-danger"} onClick={() => setDeleteConfirm(c.id)} aria-label={isPt ? 'Eliminar' : 'Supprimer'}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* ── Devis et factures liés (pas en lecture seule : ni devis lisibles, ni liaison permise) ── */}
          {!lectureSeule && <div style={{ marginTop: 12 }}>
            {visibles.map(c => {
              const docs = documentsLies[c.id] || []
              return (
                <div key={`linked-${c.id}`} className="encadre-doux chant-docs" style={{
                  marginBottom: 8, border: '1px solid var(--tv-border, #E0E0E0)', borderRadius: 6, overflow: 'hidden', fontSize: 11,
                }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '7px 12px', background: 'var(--tv-bg, #F5F5F5)', borderBottom: docs.length > 0 ? '1px solid var(--tv-border, #E0E0E0)' : undefined,
                  }}>
                    <span style={{ fontWeight: 600, color: '#444', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <FileText size={12} /> {c.titre}{isPt ? ': ' : ' — '}{isPt ? 'Documentos associados' : 'Devis et factures liés'}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className={isV5 ? "v5-btn v5-btn-sm chant-docs-btn" : "v22-btn v22-btn-sm"}
                        style={{ fontSize: 10 }}
                        onClick={() => setDocumentsEquipa({ id: c.id, titre: c.titre })}
                      >
                        {isPt ? 'Documentos para a equipa' : 'Documents pour l’équipe'}
                      </button>
                      <button
                        className={isV5 ? "v5-btn v5-btn-sm chant-docs-btn" : "v22-btn v22-btn-sm"}
                        style={{ fontSize: 10 }}
                        onClick={() => openLinkModal(c.id)}
                      >
                        + {isPt ? 'Associar orçamento' : 'Lier un devis'}
                      </button>
                    </div>
                  </div>
                  {docs.length === 0 ? (
                    <div className="chant-docs-vide" style={{ padding: '6px 12px', color: 'var(--tv-text-mid, #999)', fontStyle: 'italic' }}>
                      {isPt ? 'Nenhum documento associado' : 'Aucun document lié'}
                    </div>
                  ) : (
                    <div style={{ padding: '6px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {docs.map(doc => (
                        <div key={doc.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span>{doc.type === 'devis' ? '📋' : '🧾'}</span>
                          <span style={{ fontWeight: 600 }}>{doc.numero}</span>
                          <span style={{ color: 'var(--tv-text-secondary, #666)' }}>{doc.client_name}</span>
                          {doc.total_ht != null && (
                            <span style={{ color: '#333' }}>{doc.total_ht.toLocaleString(dl)} €</span>
                          )}
                          <span className="chant-etat" style={{
                            fontSize: 9, padding: '1px 6px', borderRadius: 10, fontWeight: 600,
                            background: doc.status === 'sent' || doc.status === 'accepted' ? 'var(--tv-green-light, #E8F5E9)' : doc.status === 'draft' ? 'var(--tv-pending-bg, #FFF8E1)' : 'var(--tv-info-bg, #E3F2FD)',
                            color: doc.status === 'sent' || doc.status === 'accepted' ? 'var(--tv-green, #2E7D32)' : doc.status === 'draft' ? 'var(--tv-text, #F57F17)' : 'var(--tv-info, #1565C0)',
                          }}>
                            {isPt ? statutDocumentPt(doc.status, doc.type) : doc.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>}

          {/* ── Rentabilité details below table (montants : jamais en lecture seule) ── */}
          {!lectureSeule && visibles.some(c => getRenta(c) !== null) && (
            <div style={{ marginTop: 12 }}>
              {visibles.map(c => {
                const renta = getRenta(c)
                if (!renta) return null
                // Gasolina et portagens montrées à part (29/11/2026) ; « autres » = location, transport, autres. Dépenses
                // non lues (droit, panne) : un tiret, pas 0 €.
                const postes = depensesConnues ? repartitionDepensesObra(depenses.toutes, c.id) : null
                const bgColor = renta.status === 'profit' ? 'var(--tv-green-light, #E8F5E9)' : renta.status === 'warning' ? 'var(--tv-pending-bg, #FFF8E1)' : 'var(--tv-red-bg, #FFEBEE)'
                const borderColor = renta.status === 'profit' ? 'var(--tv-green, #4CAF50)' : renta.status === 'warning' ? 'var(--tv-pending, #FFC107)' : 'var(--tv-red, #EF5350)'
                return (
                  <div key={`renta-${c.id}`} style={{
                    padding: '8px 12px', marginBottom: 6, borderRadius: 4,
                    background: bgColor, borderLeft: `3px solid ${borderColor}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8,
                    fontSize: 11,
                  }}
                    className="bande-etat"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, color: renta.beneficeActuel >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                        {renta.status === 'profit' ? <CheckCircle2 size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> : renta.status === 'warning' ? <AlertTriangle size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> : <AlertCircle size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />}
                        {' '}{c.titre}: {renta.beneficeActuel >= 0 ? '+' : ''}{fmt(renta.beneficeActuel, dl)} € {isPt ? 's/ IVA' : 'HT'}
                      </span>
                      <span style={{ color: 'var(--tv-text-secondary, #666)' }}>
                        ({isPt ? 'Margem' : 'Marge'}: {renta.margePrevuePct.toLocaleString(dl)}{isPt ? '%' : ' %'})
                      </span>
                      {/* Détail du calcul, tout hors IVA : valeur − matériaux − gasolina − portagens − autres dépenses − main-d'œuvre. */}
                      <span style={{ color: 'var(--tv-text-secondary, #666)' }}>
                        {isPt ? 'Valor' : 'Budget'} {fmt(renta.valeurHT, dl)} €
                        {' · '}{isPt ? 'Materiais' : 'Matériaux'} {fmt(renta.materiauxHT, dl)} €
                        {renta.materiauxEstimes && (isPt ? ` (estimativa ${TAUX_MATERIAUX_ESTIME_PCT}%)` : ` (estimation ${TAUX_MATERIAUX_ESTIME_PCT} %)`)}
                        {' · '}{isPt ? 'Gasolina' : 'Carburant'} {postes ? `${fmt(Math.round(postes.carburant), dl)} €` : '—'}
                        {' · '}{isPt ? 'Portagens' : 'Péages'} {postes ? `${fmt(Math.round(postes.peages), dl)} €` : '—'}
                        {postes && postes.autres > 0 && <>{' · '}{isPt ? 'Outras despesas' : 'Autres dépenses'} {fmt(Math.round(postes.autres), dl)} €</>}
                        {' · '}{isPt ? 'Mão de obra' : 'Main-d’œuvre'} {fmt(renta.coutMOPrevu, dl)} € ({renta.joursTravailles} {isPt ? `dia${sPt(renta.joursTravailles)} de trabalho` : `jour${sFr(renta.joursTravailles)} travaillé${sFr(renta.joursTravailles)}`}
                        {renta.joursPointes > 0 && (isPt ? `, dos quais ${renta.joursPointes} com registo de ponto` : `, dont ${renta.joursPointes} pointé${renta.joursPointes > 1 ? 's' : ''}`)}
                        {renta.equipeEstimee && (isPt ? ', equipa estimada' : ', équipe estimée')}
                        {renta.coutsParDefaut && (isPt ? ', custo por defeito' : ', coût par défaut')})
                      </span>
                    </div>

                    {/* Un week-end chômé après la fin n'est pas un jour de retard : rien à dire tant qu'aucun jour de travail n'est perdu. */}
                    {renta.enRetard && renta.joursRetard > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600, color: 'var(--tv-red, #C62828)' }}>
                          <Siren size={12} style={{ display: 'inline', verticalAlign: 'middle' }} /> {libelleJoursTravail(renta.joursRetard, semaineParDefaut(c.joursTravail), isPt)}{isPt ? ' de atraso' : ' de retard'} = -{fmt(renta.coutRetard, dl)} €
                        </span>
                        <span style={{ color: 'var(--tv-red, #E53935)' }}>
                          (-{fmt(renta.coutJourEquipe, dl)} €/{isPt ? 'dia' : 'jour'})
                        </span>
                      </div>
                    )}

                    {renta.finDepassee && (
                      <button
                        className={isV5 ? "v5-btn v5-btn-sm v5-btn-d" : "v22-btn v22-btn-sm v22-btn-danger"}
                        onClick={() => { setProlongModal({ chantier: c }); setProlongDays(2) }}
                      >
                        <Clock size={12} /> {isPt ? 'Prolongar' : 'Prolonger'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════ MODAL PROLONGATION ══════ */}
      {prolongModal && (() => {
        const c = prolongModal.chantier
        const renta = getRenta(c)
        // Même calcul avec la date de fin repoussée : l'équipe des jours ajoutés est celle de chaque jour (habituelle en
        // semaine, retouches comprises), et la main-d'œuvre compte les jours de retard déjà écoulés.
        // Jours ajoutés : des jours de travail de l'obra (un week-end chômé ne compte pas).
        const nouvelleFin = ecran.finProlongee(c, prolongDays)
        const newRenta = renta ? getRenta(c, nouvelleFin) : null
        const coutMO = (r: NonNullable<typeof renta>) => r.coutMOPrevu + r.coutRetard
        const parDefaut = semaineParDefaut(c.joursTravail)
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
            role="dialog" aria-modal="true" aria-label={isPt ? 'A sua obra terminou?' : 'Votre chantier est-il fini ?'}>
            <div className={isV5 ? "v5-card fen-carte" : "v22-card"} style={{ width: '100%', maxWidth: 480 }}>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="fen-rapide-titre" style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Clock size={14} /> {isPt ? 'A sua obra terminou?' : 'Votre chantier est-il fini ?'}
                </span>
                <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={() => setProlongModal(null)}>✕</button>
              </div>
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ textAlign: 'center', fontSize: 13 }}>
                  <strong>{c.titre}</strong>{isPt ? ' · ' : ' — '}{isPt ? 'Previsto: ' : 'Prévu : '}{libelleJoursTravail(renta?.joursOuvresPrevus ?? 0, parDefaut, isPt)}
                </div>

                {/* Option 1: Clôturer */}
                <button
                  className={isV5 ? "v5-btn v5-btn-s" : "v22-btn v22-btn-secondary"}
                  style={{ width: '100%', padding: '10px 14px', justifyContent: 'center' }}
                  onClick={() => { void cloturer(c.id) }}
                >
                  <CheckCircle2 size={14} /> {isPt ? 'Sim, encerrar a obra' : 'Oui, clôturer le chantier'}
                </button>

                {/* Option 2: Prolonger */}
                <div className="encadre-doux" style={{ background: 'var(--tv-pending-bg, #FFF8E1)', borderRadius: 6, padding: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tv-text, #F57F17)', marginBottom: 8 }}>
                    {isPt ? 'Não, estimar dias suplementares:' : 'Non, estimer les jours supplémentaires :'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <input
                      type="number" min={1} max={60} value={prolongDays}
                      onChange={e => setProlongDays(Math.max(1, Number(e.target.value)))}
                      className={isV5 ? "v5-fi" : "v22-input"}
                      style={{ width: 80, textAlign: 'center', fontWeight: 600, fontSize: 14 }}
                    />
                    <span style={{ fontSize: 12, color: 'var(--tv-text, #F57F17)' }}>
                      {uniteJoursTravail(parDefaut, isPt)}{isPt ? ` a mais: fim a ${dateLongue(nouvelleFin, dl)}` : ` de plus : fin le ${dateLongue(nouvelleFin, dl)}`}
                    </span>
                  </div>

                  {/* Nouveau calcul */}
                  {newRenta && renta && (
                    <div className={isV5 ? "v5-fr encadre-doux" : "v22-form-row"} style={{ marginTop: 10, padding: 10, background: '#fff', borderRadius: 6 }}>
                      <div>
                        <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Novo custo M.O.' : 'Nouveau coût M.O.'}</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tv-red, #C62828)' }}>{fmt(coutMO(newRenta), dl)} €</div>
                        <div className="chant-ecart" style={{ fontSize: 10, color: 'var(--tv-red, #C62828)' }}>+{fmt(coutMO(newRenta) - coutMO(renta), dl)} €</div>
                      </div>
                      <div>
                        <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Nova rentabilidade' : 'Nouvelle rentabilité'}</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: newRenta.beneficeActuel >= 0 ? 'var(--tv-green, #2E7D32)' : 'var(--tv-red, #C62828)' }}>
                          {newRenta.beneficeActuel >= 0 ? '+' : ''}{fmt(newRenta.beneficeActuel, dl)} € {isPt ? 's/ IVA' : 'HT'}
                        </div>
                        <div className="chant-ecart" style={{ fontSize: 10, color: newRenta.beneficeActuel < renta.beneficeActuel ? 'var(--tv-red, #C62828)' : 'var(--tv-text-mid, #999)' }}>
                          {fmt(newRenta.beneficeActuel - renta.beneficeActuel, dl)} €
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    className={isV5 ? "v5-btn v5-btn-p" : "v22-btn v22-btn-primary"}
                    style={{ width: '100%', marginTop: 10, padding: '8px 14px', justifyContent: 'center' }}
                    onClick={() => { void handleProlong(c) }}
                  >
                    <Calendar size={14} /> {isPt ? 'Prolongar por ' : 'Prolonger de '}{libelleJoursTravail(prolongDays, parDefaut, isPt)}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ══════ MODAL CONFIRMATION SUPPRESSION ══════ */}
      {deleteConfirm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          role="dialog" aria-modal="true" aria-label={isPt ? 'Confirmar eliminação' : 'Confirmer la suppression'}>
          <div className={isV5 ? "v5-card fen-carte" : "v22-card"} style={{ width: '100%', maxWidth: 400 }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="fen-rapide-titre" style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Trash2 size={14} /> {isPt ? 'Confirmar eliminação' : 'Confirmer la suppression'}
              </span>
              <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={() => setDeleteConfirm(null)}>✕</button>
            </div>
            <div style={{ padding: 16, textAlign: 'center' }}>
              <p style={{ fontSize: 13, marginBottom: 12 }}>
                {isPt ? 'Tem a certeza de que pretende eliminar esta obra?' : 'Voulez-vous vraiment supprimer ce chantier ?'}
              </p>
              {/* La suppression délie les devis de l'obra (app/api/btp, décision du 29/11/2026) : le dire avant. Une facture
                  liée la retient de toute façon (refus du serveur) : la phrase serait alors fausse. */}
              {effetDeLaSuppression(documentsLies[deleteConfirm]) === 'devis' && (
                <p style={{ fontSize: 12, color: 'var(--tv-text-secondary, #666)', marginBottom: 12 }}>
                  {isPt
                    ? 'Os orçamentos associados ficam desassociados desta obra (não são eliminados).'
                    : 'Les devis liés seront déliés de ce chantier (ils ne sont pas supprimés).'}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className={isV5 ? "v5-btn" : "v22-btn"} style={{ flex: 1 }} onClick={() => setDeleteConfirm(null)}>
                  {isPt ? 'Cancelar' : 'Annuler'}
                </button>
                <button className={isV5 ? "v5-btn v5-btn-d" : "v22-btn v22-btn-danger"} style={{ flex: 1, fontWeight: 600 }} onClick={() => handleDelete(deleteConfirm)}>
                  {isPt ? 'Eliminar' : 'Supprimer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════ MODAL CRÉATION/ÉDITION ══════ */}
      {fiche.ouverte && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          role="dialog" aria-modal="true" aria-label={editId ? (isPt ? 'Editar obra' : 'Modifier le chantier') : (isPt ? 'Nova obra' : 'Nouveau chantier')}>
          <div className={isV5 ? "v5-card fen-carte" : "v22-card"} style={{ width: '100%', maxWidth: 600, maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="fen-rapide-titre" style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <HardHat size={14} /> {editId ? (isPt ? 'Editar obra' : 'Modifier le chantier') : (isPt ? 'Nova obra' : 'Nouveau chantier')}
              </span>
              <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={fiche.fermer}>✕</button>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>

              {/* ── Import devis ── */}
              {!editId && (
                <div className="encadre-doux" style={{ background: 'var(--tv-info-bg, #E3F2FD)', borderRadius: 6, padding: 12, border: '1px solid var(--tv-info-bg, #90CAF9)' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tv-info, #1565C0)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <FileText size={12} /> {isPt ? 'Importar de um orçamento existente' : 'Importer depuis un devis existant'}
                  </div>
                  {loadingDevis ? (
                    <div style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Loader2 size={12} className="animate-spin" /> {isPt ? 'A carregar...' : 'Chargement...'}
                    </div>
                  ) : devisList.length === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--tv-text-secondary, #666)' }}>{isPt ? 'Nenhum orçamento encontrado' : 'Aucun devis trouvé'}</div>
                  ) : (
                    <select
                      className={isV5 ? "v5-filter-sel" : "v22-filter-sel"}
                      style={{ width: '100%', fontSize: 11 }}
                      value=""
                      onChange={e => {
                        const devis = devisList.find(d => d.id === e.target.value)
                        if (devis) fiche.importer(devis)
                      }}
                    >
                      <option value="">{isPt ? 'Selecionar um orçamento...' : '— Sélectionner un devis —'}</option>
                      {devisList.map(d => (
                        <option key={d.id} value={d.id}>
                          {/* « ?? '' » : une valeur absente ne s'écrit pas, comme avant dans le JSX d'origine. */}
                          {isPt
                            ? `${d.numero ?? ''} · ${d.client_name ?? ''} · ${(d.total_ht_cents / 100).toLocaleString(dl)} € (${statutDocumentPt(d.status ?? '', 'devis')})`
                            : `${d.numero ?? ''} — ${d.client_name ?? ''} — ${(d.total_ht_cents / 100).toLocaleString(dl)} € (${d.status ?? ''})`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Nome da obra *' : 'Titre du chantier *'}</label>
                <input className={isV5 ? "v5-fi" : "v22-input"} value={form.titre} onChange={e => fiche.changer({ titre: e.target.value })}
                  placeholder={isPt ? 'ex.: Edifício R/C+3, estrutura' : 'ex: Immeuble R+3 — Gros oeuvre'} />
              </div>

              <div className={isV5 ? "v5-fr" : "v22-form-row"}>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Cliente / Dono de obra' : 'Client / Maître d\'ouvrage'}</label>
                  <input className={isV5 ? "v5-fi" : "v22-input"} value={form.client} onChange={e => fiche.changer({ client: e.target.value })} />
                </div>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Valor s/ IVA (€)' : 'Budget HT (€)'}</label>
                  <input type="number" className={isV5 ? "v5-fi" : "v22-input"} value={form.budget} onChange={e => fiche.changer({ budget: e.target.value })} />
                </div>
              </div>

              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label htmlFor="chantier-adresse" className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Morada da obra' : 'Adresse du chantier'}</label>
                  <button type="button" className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={fiche.proposerAdresses}
                    disabled={loadingDevis} aria-expanded={choixAdresseOuvert}
                    title={isPt ? 'Local de intervenção do orçamento associado à obra, ou de outro orçamento' : 'Lieu d’intervention du devis rattaché au chantier, ou d’un autre devis'}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                    {loadingDevis ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
                    {isPt ? 'Importar morada de um orçamento' : 'Importer l’adresse depuis un devis'}
                  </button>
                </div>
                {choixAdresseOuvert && (
                  <select
                    aria-label={isPt ? 'Orçamento cuja morada importar' : 'Devis dont reprendre l’adresse'}
                    className={isV5 ? "v5-filter-sel" : "v22-filter-sel"}
                    style={{ width: '100%', fontSize: 11, margin: '4px 0 6px' }}
                    value=""
                    onChange={e => {
                      const devis = devisList.find(d => d.id === e.target.value)
                      if (devis) fiche.importerAdresse(devis)
                    }}
                  >
                    <option value="">{isPt ? 'Selecionar um orçamento...' : '— Sélectionner un devis —'}</option>
                    {fiche.choixAdresse().map(({ devis, lieu, rattache }) => (
                      <option key={devis.id} value={devis.id} title={lieu.texte}>
                        {rattache ? (isPt ? '★ Associado · ' : '★ Rattaché · ') : ''}{libelleChoixDevis(devis, lieu, isPt)}
                      </option>
                    ))}
                  </select>
                )}
                <input id="chantier-adresse" className={isV5 ? "v5-fi" : "v22-input"} value={form.adresse}
                  onChange={e => fiche.changerAdresse({ adresse: e.target.value })}
                  placeholder={isPt ? 'Rua, n.º...' : 'N°, rue...'} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Código postal' : 'Code postal'}</label>
                  <input className={isV5 ? "v5-fi" : "v22-input"} value={form.codePostal}
                    onChange={e => fiche.changerAdresse({ codePostal: e.target.value })}
                    placeholder={isPt ? '4000-123' : '13001'} maxLength={10} />
                </div>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Cidade *' : 'Ville *'}</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className={isV5 ? "v5-fi" : "v22-input"} style={{ flex: 1 }} value={form.ville}
                      onChange={e => fiche.changerAdresse({ ville: e.target.value })}
                      placeholder={isPt ? 'Porto, Lisboa...' : 'Marseille, Lyon...'} />
                    <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={fiche.localiser}
                      disabled={fiche.localisation || (!form.ville.trim() && !form.adresse.trim())}>
                      {fiche.localisation ? <Loader2 size={12} className="animate-spin" /> : <MapPin size={12} />}
                      {form.latitude ? <CheckCircle2 size={12} style={{ color: 'var(--tv-green, #2E7D32)' }} /> : ' GPS'}
                    </button>
                  </div>
                  {form.latitude && (
                    <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-green, #2E7D32)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                      <CheckCircle2 size={10} /> {isPt ? 'GPS:' : 'GPS :'} {form.latitude.toFixed(5)}, {form.longitude?.toFixed(5)}
                    </div>
                  )}
                </div>
              </div>

              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Raio do registo de ponto (GPS)' : 'Rayon pointage GPS'}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="range" min={25} max={500} step={25} value={form.geoRayonM}
                    onChange={e => fiche.changer({ geoRayonM: Number(e.target.value) })}
                    style={{ flex: 1 }} />
                  <span style={{ fontWeight: 600, fontSize: 12, minWidth: 45, textAlign: 'right' }}>{form.geoRayonM}{isPt ? ' m' : 'm'}</span>
                </div>
              </div>

              <div className={isV5 ? "v5-fr" : "v22-form-row"}>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label htmlFor="chantier-date-debut" className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Data de início' : 'Date de début'}</label>
                  <input id="chantier-date-debut" type="date" className={isV5 ? "v5-fi" : "v22-input"} value={form.dateDebut} onChange={e => fiche.changerDebut(e.target.value)} />
                </div>
                <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                  <label htmlFor="chantier-date-fin" className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Data de fim' : 'Date de fin'}</label>
                  <input id="chantier-date-fin" type="date" className={isV5 ? "v5-fi" : "v22-input"} value={form.dateFin} onChange={e => fiche.changerFin(e.target.value)} />
                </div>
              </div>

              {/* ── Jours de travail de l'obra et durée (29/11/2026, lib/btp/calendrier-obra.ts) : du lundi au vendredi par
                  défaut, samedi et dimanche au choix ; la durée se compte en jours de travail, jamais en jours de calendrier. */}
              {(() => {
                const langue = isPt ? 'pt' : 'fr'
                const semaine = lireJoursTravail(form.joursTravail).semaine
                const parDefaut = semaineParDefaut(form.joursTravail)
                const duree = joursOuvresEntre(form.dateDebut, form.dateFin, ouvreDeLaFiche(form))
                const sansDebut = !jourValide(form.dateDebut)
                return (
                  <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                    <span id="chantier-jours-travail-titre" className={isV5 ? "v5-fl" : "v22-form-label"}>
                      {isPt ? 'Dias de trabalho da obra' : 'Jours de travail du chantier'}
                    </span>
                    <div role="group" aria-labelledby="chantier-jours-travail-titre" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {JOURS_SEMAINE.map(j => {
                        const coche = semaine.includes(j)
                        return (
                          <label key={j} className="pastille-ronde" title={NOMS_JOURS[langue][j]} style={{
                            display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 7px', borderRadius: 4, cursor: 'pointer', fontSize: 11,
                            border: `1px solid ${coche ? 'var(--tv-green, #81C784)' : 'var(--tv-border, #E0E0E0)'}`, background: coche ? 'var(--tv-green-light, #E8F5E9)' : '#fff',
                          }}>
                            {/* Le dernier jour coché reste : une obra travaille au moins un jour par semaine. */}
                            <input type="checkbox" checked={coche} disabled={coche && semaine.length === 1}
                              aria-label={NOMS_JOURS[langue][j]} onChange={() => fiche.basculerJour(j)} />
                            {NOMS_JOURS_COURTS[langue][j]}
                          </label>
                        )
                      })}
                    </div>
                    <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginTop: 3 }}>
                      {isPt
                        ? 'De segunda a sexta-feira por defeito, sem os feriados nacionais. Marque o sábado ou o domingo se a obra também trabalha nesses dias; para um só dia, altere-o em «Equipa por dia».'
                        : 'Du lundi au vendredi par défaut, hors jours fériés. Cochez le samedi ou le dimanche si le chantier travaille aussi ces jours-là ; pour un seul jour, modifiez-le dans « Équipe par jour ».'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                      <label htmlFor="chantier-duree" style={{ fontSize: 12, fontWeight: 600 }}>{isPt ? 'Duração:' : 'Durée :'}</label>
                      <input id="chantier-duree" type="number" min={1} inputMode="numeric" className={isV5 ? "v5-fi" : "v22-input"}
                        style={{ width: 80 }} disabled={sansDebut} aria-describedby="chantier-duree-unite"
                        value={fiche.dureeSaisie ?? (duree > 0 ? String(duree) : '')}
                        onChange={e => fiche.changerDuree(e.target.value)} onBlur={fiche.finirDuree} />
                      <span id="chantier-duree-unite" style={{ fontSize: 12 }}>
                        {uniteJoursTravail(parDefaut, isPt)}
                        {sansDebut && (isPt ? ' (indique primeiro a data de início)' : ' (indiquez d’abord la date de début)')}
                      </span>
                    </div>
                  </div>
                )
              })()}

              {/* ── Équipe / Employés assignés ── */}
              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Colaboradores atribuídos' : 'Employés assignés'}</label>
                {employesActifs.length > 0 && (
                  <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: 3 }}>
                    {isPt
                      ? 'Marque quem trabalha na obra e, para cada um, os dias da semana em que vem.'
                      : 'Cochez qui travaille sur le chantier et, pour chacun, les jours de la semaine où il vient.'}
                  </div>
                )}
                {employesActifs.length === 0 && fiche.partis.length === 0 ? (
                  <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)', padding: 6 }}>
                    {isPt ? 'Nenhum colaborador. Adicione-os em "Equipas".' : 'Aucun employé. Ajoutez-en dans "Équipes".'}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 260, overflowY: 'auto', padding: 3 }}>
                    {employesActifs.map(m => {
                      const selected = (form.membres_ids || []).includes(m.id)
                      const langue = isPt ? 'pt' : 'fr'
                      const siens = joursDuMembre(form.joursTravail, m.id)
                      return (
                        <div key={m.id} className="encadre-doux" style={{
                          borderRadius: 4, background: selected ? 'var(--tv-green-light, #E8F5E9)' : '#fff', border: `1px solid ${selected ? 'var(--tv-green, #81C784)' : 'var(--tv-border, #E0E0E0)'}`,
                          fontSize: 12,
                        }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', cursor: 'pointer' }}>
                            <input type="checkbox" checked={selected} onChange={() => fiche.basculerEmploye(m.id)} />
                            <span style={{ fontWeight: 600 }}>{m.prenom} {m.nom}</span>
                            <span style={{ color: 'var(--tv-text-mid, #999)' }}>{isPt ? ROLE_PT[m.role] ?? m.role : m.role}</span>
                            <span style={{ color: 'var(--tv-red, #C62828)', marginLeft: 'auto' }}>{m.daily_cost.toFixed(0)} €/{isPt ? 'dia' : 'j'}</span>
                          </label>
                          {/* Jours de la semaine où il vient (29/11/2026) : tous les jours de travail de l'obra par défaut. */}
                          {selected && (
                            <div role="group" aria-label={isPt ? `Dias de ${m.prenom} ${m.nom} na obra` : `Jours de ${m.prenom} ${m.nom} sur le chantier`}
                              style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap', padding: '0 8px 5px 30px', fontSize: 11 }}>
                              <span style={{ color: 'var(--tv-text-secondary, #666)', marginRight: 2 }}>{isPt ? 'Vem:' : 'Vient :'}</span>
                              {lireJoursTravail(form.joursTravail).semaine.map(j => {
                                const vient = siens.includes(j)
                                return (
                                  <label key={j} className="pastille-ronde" title={NOMS_JOURS[langue][j]} style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 2, padding: '1px 5px', borderRadius: 4, cursor: 'pointer',
                                    border: `1px solid ${vient ? 'var(--tv-green, #81C784)' : 'var(--tv-border, #E0E0E0)'}`, background: '#fff', color: vient ? 'var(--tv-green, #1B5E20)' : 'var(--tv-text-mid, #999)',
                                  }}>
                                    <input type="checkbox" checked={vient} aria-label={NOMS_JOURS[langue][j]}
                                      onChange={() => fiche.basculerJourDEmploye(m.id, j)} />
                                    {NOMS_JOURS_COURTS[langue][j]}
                                  </label>
                                )
                              })}
                              {siens.length === 0 && (
                                <span style={{ color: 'var(--tv-warn, #BF360C)' }}>{isPt ? 'nenhum dia: desmarque-o se não vier' : 'aucun jour : décochez-le s’il ne vient pas'}</span>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {/* Employé désactivé ou supprimé resté dans l'équipe : visible pour pouvoir le retirer (il ne compte plus
                        à partir d'aujourd'hui ; ses jours passés restent). */}
                    {fiche.partis.map(({ id, employe: ancien }) => {
                      return (
                        <label key={id} className="encadre-doux" style={{
                          display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 4, cursor: 'pointer',
                          background: 'var(--tv-bg, #FAFAFA)', border: '1px dashed var(--tv-border-dark, #BDBDBD)', fontSize: 12, color: 'var(--tv-text-mid, #777)',
                        }}>
                          <input type="checkbox" checked onChange={() => fiche.basculerEmploye(id)} />
                          <span style={{ fontWeight: 600 }}>{ancien ? `${ancien.prenom} ${ancien.nom}` : (isPt ? 'Colaborador removido' : 'Employé supprimé')}</span>
                          <span>{ancien ? (isPt ? 'inativo' : 'inactif') : ''}</span>
                          <span style={{ marginLeft: 'auto', fontSize: 11 }}>{isPt ? 'desmarque para o retirar' : 'décochez pour le retirer'}</span>
                        </label>
                      )
                    })}
                  </div>
                )}
                {(form.membres_ids || []).length > 0 && (
                  <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-green, #2E7D32)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                    <CheckCircle2 size={10} /> {(form.membres_ids || []).length} {isPt ? 'colaborador(es) selecionado(s)' : 'employé(s) sélectionné(s)'}
                    {isPt ? ' · ' : '— '}{isPt ? 'Custo/dia' : 'Coût/j'}: {fmt(fiche.coutParJour, dl)} €
                  </div>
                )}
              </div>

              {/* ── Équipe jour par jour (28/11/2026) : l'équipe habituelle ci-dessus, retouchée un jour donné ── */}
              <EquipeParJourEditeur {...fiche.planning()} onChange={equipeParJour => fiche.changer({ equipe_par_jour: equipeParJour })} isPt={isPt} isV5={isV5} dl={dl} />

              {/* ── Dépenses de l'obra, hors IVA (28/11/2026) : enregistrées tout de suite comme dépenses de l'obra ── */}
              {gestionMateriaux && (editId ? (
                <DepensesObraEditeur
                  depenses={depensesDeLObra(depenses.toutes, editId)}
                  onAjouter={depense => depenses.ajouter(editId, depense)}
                  onRetirer={depenses.supprimer}
                  isPt={isPt} pays={ecran.paysIva} isV5={isV5} dl={dl}
                />
              ) : (
                <div className={isV5 ? "v5-fg aide-champ" : "v22-form-group"} style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>
                  {isPt
                    ? 'Despesas da obra: crie a obra e depois abra-a para registar materiais e outras despesas (valores s/ IVA).'
                    : 'Dépenses du chantier : créez le chantier, puis rouvrez-le pour saisir matériaux et autres dépenses (montants HT).'}
                </div>
              ))}

              {/* Alerte météo par notification (26/11/2026) : seulement pour un chantier exposé aux intempéries. Placée sous les
                  employés affectés, ceux qu'elle prévient. */}
              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <label htmlFor="chantier-alerte-meteo" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 12 }}>
                  {/* Nom accessible : le titre seul ; l'aide et la note GPS en description. */}
                  <input id="chantier-alerte-meteo" type="checkbox" checked={form.alerteMeteo}
                    aria-labelledby="chantier-alerte-meteo-titre" aria-describedby="chantier-alerte-meteo-aide chantier-alerte-meteo-gps"
                    onChange={e => fiche.changer({ alerteMeteo: e.target.checked })} style={{ marginTop: 2 }} />
                  <span>
                    <strong id="chantier-alerte-meteo-titre"><span className="emoji-retro emoji-titre">🔔</span> {isPt ? 'Alerta meteorológico por notificação' : 'Alerte météo par notification'}</strong>
                    <span id="chantier-alerte-meteo-aide" className="aide-champ" style={{ display: 'block', fontSize: 11, color: 'var(--tv-text-mid, #666)', marginTop: 2 }}>{aideAlerteMeteo(isPt)}</span>
                  </span>
                </label>
                {/* Zone toujours présente dont seul le contenu change : un lecteur d'écran annonce la note quand elle apparaît. */}
                <output id="chantier-alerte-meteo-gps" aria-live="polite">
                  {form.alerteMeteo && !positionPourAlerte(form.latitude, form.longitude) && (
                    <span style={{ display: 'block', fontSize: 11, color: 'var(--tv-warn, #BF360C)', marginTop: 4 }}>{noteAlerteSansPosition(isPt)}</span>
                  )}
                </output>
              </div>

              <div className={isV5 ? "v5-fg" : "v22-form-group"}>
                <label className={isV5 ? "v5-fl" : "v22-form-label"}>{isPt ? 'Descrição' : 'Description'}</label>
                <textarea className={isV5 ? "v5-fi" : "v22-input"} value={form.description} onChange={e => fiche.changer({ description: e.target.value })}
                  rows={3} style={{ resize: 'none' }} />
              </div>
            </div>

            <div style={{ padding: '10px 16px', borderTop: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', gap: 8 }}>
              <button className={isV5 ? "v5-btn" : "v22-btn"} style={{ flex: 1 }} onClick={fiche.fermer}>
                {isPt ? 'Cancelar' : 'Annuler'}
              </button>
              <button
                className={isV5 ? "v5-btn v5-btn-p" : "v22-btn v22-btn-primary"}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => { void fiche.enregistrer() }}
                disabled={!fiche.complete || fiche.enregistrement}
              >
                {fiche.enregistrement ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                {' '}{editId ? (isPt ? 'Guardar' : 'Enregistrer') : (isPt ? 'Criar obra' : 'Créer le chantier')}
              </button>
            </div>
          </div>
        </div>
      )}

      {documentsEquipa && <DocumentsObraModal obra={documentsEquipa} isPt={isPt} onClose={() => setDocumentsEquipa(null)} />}

      {/* ══════ MODAL LIAISON DEVIS ══════ */}
      {showLinkModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          role="dialog" aria-modal="true" aria-label={isPt ? 'Associar um orçamento a esta obra' : 'Lier un devis à ce chantier'}>
          <div className={isV5 ? "v5-card fen-carte" : "v22-card"} style={{ width: '100%', maxWidth: 480, maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--tv-border, #E8E8E8)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <span className="fen-rapide-titre" style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <FileText size={14} /> {isPt ? 'Associar um orçamento a esta obra' : 'Lier un devis à ce chantier'}
              </span>
              <button className={isV5 ? "v5-btn v5-btn-sm" : "v22-btn v22-btn-sm"} onClick={() => setShowLinkModal(null)}>✕</button>
            </div>
            <div style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
              {availableDevis.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--tv-text-mid, #999)', fontSize: 13, padding: '20px 0' }}>
                  {isPt ? 'Nenhum orçamento disponível (sem obra associada)' : 'Aucun devis disponible (non liés à un chantier)'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {availableDevis.map(d => (
                    <button
                      key={d.id}
                      className={isV5 ? "v5-btn" : "v22-btn"}
                      style={{ width: '100%', textAlign: 'left', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'flex-start' }}
                      onClick={() => linkDevis(d.id, showLinkModal)}
                    >
                      <span style={{ fontSize: 16 }}>📋</span>
                      <span style={{ fontWeight: 600, flex: '0 0 auto' }}>{d.numero}</span>
                      <span style={{ color: '#555', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.client_name}</span>
                      {d.total_ht != null && (
                        <span style={{ color: '#333', fontWeight: 600, flex: '0 0 auto' }}>{d.total_ht.toLocaleString(dl)} €</span>
                      )}
                      <span className="chant-etat" style={{
                        fontSize: 9, padding: '2px 7px', borderRadius: 10, fontWeight: 600, flex: '0 0 auto',
                        background: 'var(--tv-info-bg, #E3F2FD)', color: 'var(--tv-info, #1565C0)',
                      }}>
                        {isPt ? statutDocumentPt(d.status, 'devis') : d.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
