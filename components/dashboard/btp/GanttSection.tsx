'use client'

import { useState, useId } from 'react'
import { useTranslation, useLocale } from '@/lib/i18n/context'
import { useThemeVars } from '../useThemeVars'
import { usePlanningObras } from '@/hooks/dashboard/usePlanningObras'
import { useNouvelleTache } from '@/hooks/dashboard/useNouvelleTache'
import { MESSAGES_PERIODE, horaireAffiche, joursAffiches, type LigneDevisPlanifiable } from '@/lib/btp/gantt-taches-devis'
import { statutDeTache, type StatutTache } from '@/lib/btp/taches-gantt'
import { avancementSelonStatut, calendrierDeLaFiche, obraEnRetard } from '@/lib/btp/calendrier-obra'
import type { JourOuvre } from '@/lib/btp/equipe-par-jour'
import { jourLocal } from '@/lib/btp/accueil'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { paysOuLangue } from '@/lib/btp/pays-societe'

const S_LABEL = { display: 'block', fontSize: 11, fontWeight: 600, marginBottom: 4, color: '#666' } as const

type GanttRow = {
  id: string; nom: string; chantierId?: string; responsable: string
  debut: string; fin: string; avancement: number
  statut: StatutTache
  couleur: string; isChantier: boolean
  /** Sous-tâche : horaire de chaque jour et devis de sa ligne (absents pour une sous-tâche d'avant le 28/11/2026). */
  heureDebut?: string; heureFin?: string; devisNumero?: string
}

/**
 * Statut de la barre d'une obra. En retard : la règle d'Obras et de l'accueil (obraEnRetard), au moins un jour de
 * travail perdu après la fin ; avant le 30/11/2026, la barre passait en retard dès le matin du dernier jour (fin lue à
 * minuit UTC) et pendant un week-end chômé.
 */
function mapChantierStatut(statut: string, dateFin: string, aujourdhui: string, ouvre: JourOuvre): GanttRow['statut'] {
  if (statut === 'Terminé') return 'terminé'
  if (statut === 'En attente') return 'planifié'
  if (obraEnRetard(dateFin, aujourdhui, ouvre)) return 'en_retard'
  return 'en_cours'
}

// Exact HTML mockup colors
const PALETTE = ['#42A5F5', '#66BB6A', '#FFA726', '#FFCA28', '#AB47BC', '#EF5350', '#42A5F5']
function getChantierColor(index: number): string { return PALETTE[index % PALETTE.length] }


/** For a given row & month, return left/right % for the bar segment, or null if no overlap */
function getSegment(rowStart: number, rowEnd: number, mStart: number, mEnd: number) {
  if (rowEnd <= mStart || rowStart >= mEnd) return null
  const segStart = Math.max(rowStart, mStart)
  const segEnd = Math.min(rowEnd, mEnd)
  const span = mEnd - mStart
  return { left: ((segStart - mStart) / span) * 100, right: ((mEnd - segEnd) / span) * 100 }
}

// userId : fiche société (clés du navigateur, dont gantt_subtasks_) ; authUserId : compte, clé de cache commune aux
// écrans BTP (constat donnees-btp-15). devisParLeServeur : compte invité dans la société, dont la RLS ne rend aucun
// devis de l'entreprise (lus par /api/pro/documents/chantiers, comme la Météo et l'écran Obras). pays : celui de la fiche
// de la société, pour les fériés d'une obra dont le code postal ne dit pas le pays.
export function GanttSection({ userId, authUserId, orgRole, devisParLeServeur = false, pays }: {
  userId: string; authUserId?: string; orgRole?: string; devisParLeServeur?: boolean; pays?: PaysObra
}) {
  const { t } = useTranslation()
  const locale = useLocale()
  void orgRole
  const tv = useThemeVars(true)
  const dateLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const isPt = locale === 'pt'

  const { chantiers, loading, sousTaches, ajouter, avancer, supprimer } = usePlanningObras({ userId, authUserId })
  const [showForm, setShowForm] = useState(false)
  const nouvelle = useNouvelleTache({ userId, isPt, devisParLeServeur, sousTaches, ajouter })
  const { saisie: form, modifier, choisirObra, lignes: lignesObra, manque, erreur: erreurForm } = nouvelle
  // Jours non encore saisis : le bouton grisé suffit. Les autres incohérences se disent.
  const messagePeriode = erreurForm && erreurForm !== 'jours_manquants' ? MESSAGES_PERIODE[erreurForm][isPt ? 'pt' : 'fr'] : ''
  const idForm = useId()

  /** Première option de la liste des lignes : ce qu'il faut faire avant de pouvoir choisir. */
  const texteChoixLigne = (): string => {
    if (!form.chantierId) return isPt ? 'Escolha primeiro a obra' : 'Choisissez d’abord le chantier'
    if (nouvelle.enChargement) return isPt ? 'A carregar os orçamentos...' : 'Chargement des devis...'
    if (lignesObra.length > 0) return isPt ? 'Selecionar...' : 'Sélectionner...'
    return isPt ? 'Nenhuma linha disponível' : 'Aucune ligne disponible'
  }

  /** Pourquoi la liste des lignes est vide, une fois la lecture des devis de l'obra revenue. */
  const messageDevis = (): string => {
    if (manque === 'erreur') {
      return nouvelle.messageDuServeur ?? (isPt ? 'Não foi possível ler os orçamentos desta obra.' : 'Les devis de ce chantier n’ont pas pu être lus.')
    }
    if (manque === 'aucun_droit') {
      return isPt
        ? 'A sua função na empresa não dá acesso aos orçamentos: peça ao gerente para planear esta tarefa.'
        : 'Votre rôle dans l’entreprise ne donne pas accès aux devis : demandez au gérant de planifier cette tâche.'
    }
    if (manque === 'devis_sans_ligne') return isPt ? 'Os orçamentos desta obra não têm linhas.' : 'Les devis de ce chantier n’ont aucune ligne.'
    if (manque !== 'aucun_devis') return ''
    return isPt
      ? 'Esta obra não tem orçamento associado. Associe um orçamento a esta obra no módulo Obras para planear as suas linhas.'
      : 'Ce chantier n’a aucun devis lié. Liez un devis à ce chantier dans l’onglet Chantiers pour planifier ses lignes.'
  }
  const messageLignes = messageDevis()

  /** Désignation de la ligne (coupée à 100 caractères), sa quantité, et si elle est déjà planifiée sur cette obra. */
  const libelleLigne = (l: LigneDevisPlanifiable) => {
    const nom = l.description.length > 100 ? `${l.description.slice(0, 99)}…` : l.description
    const planifiee = nouvelle.dejaPlanifiee(l)
    return `${nom}${l.quantite ? ` (${l.quantite})` : ''}${planifiee ? (isPt ? ' · já planeada' : ' · déjà planifiée') : ''}`
  }

  const fermerFormulaire = () => {
    setShowForm(false)
    nouvelle.vider()
  }

  const addSousTache = () => { if (nouvelle.valider()) setShowForm(false) }

  // Build rows
  const active = chantiers.filter(c => c.dateDebut && c.dateFin && c.statut !== 'Terminé')
  const rows: GanttRow[] = []
  // Avancement et retard en jours de travail de chaque obra, comme dans Obras (30/11/2026).
  const aujourdhui = jourLocal(new Date())
  active.forEach((c, idx) => {
    const ouvre = calendrierDeLaFiche(c, paysOuLangue(pays, isPt))
    rows.push({
      id: c.id, nom: c.client || c.titre, responsable: c.equipe || c.client || '',
      debut: c.dateDebut, fin: c.dateFin, avancement: avancementSelonStatut(c.statut, c.dateDebut, c.dateFin, aujourdhui, ouvre),
      statut: mapChantierStatut(c.statut, c.dateFin, aujourdhui, ouvre), couleur: getChantierColor(idx), isChantier: true,
    })
    sousTaches.filter(st => st.chantierId === c.id).forEach(st => {
      rows.push({
        id: st.id, nom: st.nom, chantierId: c.id, responsable: st.responsable,
        debut: st.debut, fin: st.fin, avancement: st.avancement,
        statut: statutDeTache(st, new Date()),
        couleur: st.couleur, isChantier: false,
        heureDebut: st.heureDebut, heureFin: st.heureFin, devisNumero: st.devisNumero,
      })
    })
  })

  // Timeline months — pad 1 month before/after, minimum 7 months displayed
  const allDates = rows.flatMap(r => [new Date(r.debut), new Date(r.fin)]).filter(d => !isNaN(d.getTime()))
  const rawMin = allDates.length ? new Date(Math.min(...allDates.map(d => d.getTime()))) : new Date()
  const rawMax = allDates.length ? new Date(Math.max(...allDates.map(d => d.getTime()))) : new Date(Date.now() + 90 * 86400000)
  // Pad: 1 month before earliest, 1 month after latest
  const minDate = new Date(rawMin.getFullYear(), rawMin.getMonth() - 1, 1)
  const padMax = new Date(rawMax.getFullYear(), rawMax.getMonth() + 2, 0)
  // Ensure at least 7 months displayed
  const minMonths = 7
  let maxDate = padMax
  const diffMonths = (padMax.getFullYear() - minDate.getFullYear()) * 12 + padMax.getMonth() - minDate.getMonth() + 1
  if (diffMonths < minMonths) {
    maxDate = new Date(minDate.getFullYear(), minDate.getMonth() + minMonths - 1, 28)
  }

  const months: { label: string; start: Date; end: Date }[] = []
  if (rows.length > 0) {
    const d = new Date(minDate.getFullYear(), minDate.getMonth(), 1)
    while (d <= maxDate) {
      const start = new Date(d)
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59)
      months.push({ label: start.toLocaleDateString(dateLocale, { month: 'short' }).replace('.', '').toUpperCase(), start, end })
      d.setMonth(d.getMonth() + 1)
    }
  }

  /** Progress-line position: where the row's avancement % falls within a month cell, or null */
  const progressInMonth = (row: GanttRow, m: { start: Date; end: Date }) => {
    const rStart = new Date(row.debut).getTime()
    const rEnd = new Date(row.fin).getTime()
    const progressTime = rStart + (rEnd - rStart) * (row.avancement / 100)
    const ms = m.start.getTime(), me = m.end.getTime()
    if (progressTime < ms || progressTime > me) return null
    return ((progressTime - ms) / (me - ms)) * 100
  }

  const statusColor = (s: GanttRow['statut']) =>
    s === 'en_cours' ? '#42A5F5' : s === 'en_retard' ? '#EF5350' : s === 'terminé' ? '#BDBDBD' : '#AB47BC'

  const statLabels: Record<string, string> = {
    planifié: t('proDash.btp.gantt.planifie'),
    en_cours: t('proDash.btp.gantt.enCours'),
    terminé: t('proDash.btp.gantt.termine'),
    en_retard: t('proDash.btp.gantt.enRetard'),
  }

  const subTasks = rows.filter(r => !r.isChantier)

  /** Devis de la ligne planifiée, jours et horaire d'une tâche (vides pour une sous-tâche d'avant le 28/11/2026). */
  const refDevis = (row: GanttRow) => (row.devisNumero ? `${isPt ? 'Orçamento' : 'Devis'} ${row.devisNumero}` : '')
  const horaireTache = (row: GanttRow) => horaireAffiche(row.heureDebut, row.heureFin, isPt)
  const infoTache = (row: GanttRow) =>
    [row.nom, refDevis(row), [joursAffiches(row.debut, row.fin), horaireTache(row)].filter(Boolean).join(', ')].filter(Boolean).join('\n')

  // CSS-in-JS matching HTML mockup exactly
  const S = {
    gantt: { overflowX: 'auto' as const, border: '1px solid #E8E8E8', borderRadius: 6, background: '#fff' },
    grid: { display: 'grid' as const, gridTemplateColumns: `180px repeat(${months.length}, 1fr)`, minWidth: 900 },
    hdr: { display: 'contents' as const },
    hdrCell: { padding: '6px 8px', fontSize: 10, fontWeight: 700 as const, textTransform: 'uppercase' as const, color: 'var(--tv-text-secondary, #999)', background: 'var(--tv-card-bg, #FAFAFA)', borderBottom: '2px solid #E8E8E8', textAlign: 'center' as const },
    hdrFirst: { padding: '6px 8px', paddingLeft: 12, fontSize: 10, fontWeight: 700 as const, textTransform: 'uppercase' as const, color: 'var(--tv-text-mid, #999)', background: 'var(--tv-card-bg, #FAFAFA)', borderBottom: '2px solid #E8E8E8', textAlign: 'left' as const },
    row: { display: 'contents' as const },
    cell: { padding: '6px 4px', borderBottom: '1px solid #F0F0F0', fontSize: 11, position: 'relative' as const, height: 36 },
    nameCell: { padding: '6px 8px', paddingLeft: 12, borderBottom: '1px solid #F0F0F0', fontSize: 11, fontWeight: 600 as const, display: 'flex' as const, alignItems: 'center' as const, lineHeight: 1.3, overflow: 'hidden' as const, whiteSpace: 'nowrap' as const, textOverflow: 'ellipsis' as const },
    bar: { height: 18, borderRadius: 3, position: 'absolute' as const, top: '50%', transform: 'translateY(-50%)', minWidth: 4 },
    barLabel: { position: 'absolute' as const, top: '50%', transform: 'translateY(-50%)', left: 6, fontSize: 9, fontWeight: 600 as const, color: '#fff', whiteSpace: 'nowrap' as const },
    progressLine: { position: 'absolute' as const, top: 2, bottom: 2, width: 2, background: '#E53935', zIndex: 2, borderRadius: 1 },
    diamond: { width: 10, height: 10, background: 'var(--tv-primary-fill, #FFC107)', transform: 'rotate(45deg)', position: 'absolute' as const, top: '50%', marginTop: -5, zIndex: 3 },
  }

  return (
    <div>
      {/* Header */}
      <div className="v5-pg-t" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h1>{isPt ? 'Planeamento Gantt' : 'Planification Gantt'}</h1>
          <p>{isPt ? 'Vista geral das obras' : 'Vue d\'ensemble des chantiers'}{isPt ? (months.length >= 2 ? ': ' : '') : ' — '}{months.length >= 2 ? `${months[0].label} → ${months[months.length - 1].label} ${months[months.length - 1].start.getFullYear()}` : ''}</p>
        </div>
        {active.length > 0 && (
          <button className="v5-btn v5-btn-p" onClick={() => setShowForm(true)}>+ {isPt ? 'Tarefa' : 'Sous-tâche'}</button>
        )}
      </div>

      {/* Add sub-task form */}
      {showForm && (
        <div className="v5-card" style={{ marginBottom: '1.25rem' }}>
          <div className="v5-st">{isPt ? 'Nova tarefa' : 'Nouvelle sous-tâche'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: '.75rem' }}>
            <div>
              <label htmlFor={`${idForm}-obra`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Obra' : 'Chantier'}</label>
              <select id={`${idForm}-obra`} className="v5-fi" value={form.chantierId} onChange={e => choisirObra(e.target.value)}>
                <option value="">{isPt ? 'Selecionar...' : 'Sélectionner...'}</option>
                {active.map(c => <option key={c.id} value={c.id}>{c.titre}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
              <label htmlFor={`${idForm}-ligne`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Linha do orçamento' : 'Ligne du devis'}</label>
              <select
                id={`${idForm}-ligne`} className="v5-fi" style={{ width: '100%' }} value={form.ligne}
                disabled={lignesObra.length === 0} onChange={e => modifier({ ligne: e.target.value })}
              >
                <option value="">{texteChoixLigne()}</option>
                {nouvelle.devis.filter(d => d.lignes.length > 0).map(d => (
                  <optgroup key={d.id} label={`${isPt ? 'Orçamento' : 'Devis'} ${d.numero || (isPt ? 'sem número' : 'sans numéro')}`}>
                    {d.lignes.map(l => <option key={l.cle} value={l.cle}>{libelleLigne(l)}</option>)}
                  </optgroup>
                ))}
              </select>
              {messageLignes && (
                <div role="status" className="aide-champ" style={{ fontSize: 11, color: manque === 'erreur' ? 'var(--tv-red, #C62828)' : 'var(--tv-text-mid, #666)', marginTop: 4 }}>
                  {messageLignes}
                  {manque === 'erreur' && (
                    <button type="button" onClick={nouvelle.relireLesDevis}
                      className="gantt-reessayer" style={{ marginLeft: 6, background: 'none', border: 'none', padding: 0, color: 'var(--tv-text, #1565C0)', textDecoration: 'underline', cursor: 'pointer', fontSize: 11 }}>
                      {isPt ? 'Tentar de novo' : 'Réessayer'}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div>
              <label htmlFor={`${idForm}-debut`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Dia de início' : 'Jour de début'}</label>
              <input id={`${idForm}-debut`} type="date" className="v5-fi" value={form.debut} onChange={e => modifier({ debut: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${idForm}-fin`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Dia de fim' : 'Jour de fin'}</label>
              <input id={`${idForm}-fin`} type="date" className="v5-fi" min={form.debut || undefined} value={form.fin} onChange={e => modifier({ fin: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${idForm}-responsable`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Responsável' : 'Responsable'}</label>
              <input id={`${idForm}-responsable`} className="v5-fi" value={form.responsable} onChange={e => modifier({ responsable: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${idForm}-heure-debut`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Hora de início' : 'Heure de début'}</label>
              <input id={`${idForm}-heure-debut`} type="time" className="v5-fi" value={form.heureDebut} onChange={e => modifier({ heureDebut: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${idForm}-heure-fin`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Hora de fim' : 'Heure de fin'}</label>
              <input id={`${idForm}-heure-fin`} type="time" className="v5-fi" value={form.heureFin} onChange={e => modifier({ heureFin: e.target.value })} />
            </div>
            <div>
              <label htmlFor={`${idForm}-couleur`} className="libelle-champ" style={S_LABEL}>{isPt ? 'Cor' : 'Couleur'}</label>
              <input id={`${idForm}-couleur`} type="color" className="v5-fi" style={{ height: 34, padding: '2px 4px' }} value={form.couleur} onChange={e => modifier({ couleur: e.target.value })} />
            </div>
          </div>
          <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: '.5rem' }}>
            {isPt ? 'As horas aplicam-se a cada dia, do dia de início ao dia de fim.' : 'Les heures valent pour chaque jour, du jour de début au jour de fin.'}
          </div>
          {messagePeriode && <div role="alert" className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-red, #C62828)', marginBottom: '.5rem' }}>{messagePeriode}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="v5-btn v5-btn-p" onClick={addSousTache} disabled={!nouvelle.peutAjouter}>{isPt ? 'Adicionar' : 'Ajouter'}</button>
            <button className="v5-btn" style={{ background: 'none', border: '1px solid #E8E8E8' }} onClick={fermerFormulaire}>{isPt ? 'Cancelar' : 'Annuler'}</button>
          </div>
        </div>
      )}

      {/* Gantt Chart — exact HTML mockup structure */}
      {loading ? (
        <div style={{ ...S.gantt, padding: '48px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: '#999' }}>{isPt ? 'A carregar...' : 'Chargement...'}</div>
        </div>
      ) : rows.length === 0 ? (
        <div className="etat-vide gantt-cadre" style={{ ...S.gantt, padding: '48px 24px', textAlign: 'center' }}>
          <div className="etat-vide-ic" style={{ fontSize: 40, marginBottom: 12, opacity: 0.4 }}>📊</div>
          <div className="etat-vide-t" style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>{isPt ? 'Nenhuma obra com datas' : 'Aucun chantier avec des dates'}</div>
          <p style={{ fontSize: 12, color: '#999' }}>{isPt ? 'Crie obras com datas no módulo Obras' : 'Créez des chantiers avec dates dans l\'onglet Chantiers'}</p>
        </div>
      ) : (
        <>
          <div className="gantt-cadre" style={S.gantt}>
            <div style={S.grid}>
              {/* ── Header ── */}
              <div style={S.hdr}>
                <div className="gantt-col-titre" style={S.hdrFirst}>{isPt ? 'Obra' : 'Chantier'}</div>
                {months.map((m, i) => <div key={i} className="gantt-mois" style={S.hdrCell}>{m.label}</div>)}
              </div>

              {/* ── Rows ── */}
              {rows.map(row => {
                const color = row.isChantier ? row.couleur : (row.couleur || statusColor(row.statut))
                const isRetard = row.statut === 'en_retard'
                const isTermine = row.statut === 'terminé'
                const isPlanifie = row.statut === 'planifié'
                const rStart = new Date(row.debut).getTime()
                const rEnd = new Date(row.fin).getTime()

                // Find which month has the most bar coverage (for placing the % label)
                let labelIdx = -1, bestW = 0
                months.forEach((m, i) => {
                  const seg = getSegment(rStart, rEnd, m.start.getTime(), m.end.getTime())
                  if (seg) { const w = 100 - seg.left - seg.right; if (w > bestW) { bestW = w; labelIdx = i } }
                })

                return (
                  <div key={`${row.isChantier ? 'c' : 't'}-${row.id}`} style={S.row}>
                    {/* Name */}
                    <div title={row.isChantier ? undefined : infoTache(row)} style={{
                      ...S.nameCell,
                      ...(isTermine ? { color: 'var(--tv-text-mid, #999)', textDecoration: 'line-through' } : {}),
                      ...(isRetard ? { color: 'var(--tv-red, #C62828)' } : {}),
                      ...(!row.isChantier ? { paddingLeft: 24, fontWeight: 400 as const } : {}),
                    }}>
                      {row.nom}
                      {isTermine && row.isChantier && ' ✓'}
                      {isRetard && ' ⚠️'}
                      {!row.isChantier && (
                        <button onClick={() => supprimer(row.id)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#E53935', fontSize: 9, padding: '0 4px' }} title={isPt ? 'Eliminar' : 'Supprimer'}>✕</button>
                      )}
                    </div>

                    {/* Month cells */}
                    {months.map((m, mi) => {
                      const seg = getSegment(rStart, rEnd, m.start.getTime(), m.end.getTime())
                      const pp = progressInMonth(row, m)

                      return (
                        <div key={mi} style={S.cell}>
                          {seg && (
                            <div style={{
                              ...S.bar,
                              left: `${seg.left}%`,
                              right: `${seg.right}%`,
                              background: isTermine ? '#BDBDBD' : color,
                              opacity: isPlanifie ? 0.5 : 1,
                            }}>
                              {mi === labelIdx && (
                                <span className="gantt-etiquette" style={{ ...S.barLabel, color: color === '#FFCA28' ? '#333' : '#fff' }}>
                                  {row.avancement}%
                                </span>
                              )}
                            </div>
                          )}

                          {/* Progress line — per-row, positioned at avancement % within the bar */}
                          {row.isChantier && pp !== null && row.avancement > 0 && row.avancement < 100 && (
                            <div style={{ ...S.progressLine, left: `${pp}%` }} />
                          )}

                          {/* Diamond milestone at end of last segment */}
                          {row.isChantier && seg && mi < months.length - 1 && !getSegment(rStart, rEnd, months[mi + 1].start.getTime(), months[mi + 1].end.getTime()) && seg.right > 5 && (
                            <div style={{ ...S.diamond, right: `${Math.max(1, seg.right - 3)}%` }} />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Legend */}
          <div className="gantt-pied" style={{ marginTop: 8, fontSize: 10, color: 'var(--tv-text-mid, #999)' }}>
            🔴 {isPt ? 'Linha vermelha = avanço real da obra' : 'Ligne rouge = avancement réel du chantier'} &nbsp;&bull;&nbsp; 🔶 {isPt ? 'Losango = marco principal' : 'Losange = jalon clé'}
          </div>

          {/* Sub-task table */}
          {subTasks.length > 0 && (
            <div className="gantt-cadre" style={{ ...S.gantt, marginTop: 12 }}>
              <div className="gantt-titre" style={{ padding: '8px 12px', fontWeight: 700, fontSize: 11, color: '#333', borderBottom: '1px solid #E8E8E8', background: 'var(--tv-card-bg, #FAFAFA)' }}>
                {isPt ? 'Avanço das tarefas' : 'Avancement des tâches'}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {[isPt ? 'Tarefa' : 'Tâche', isPt ? 'Obra' : 'Chantier', isPt ? 'Dias e horário' : 'Jours et horaire', isPt ? 'Estado' : 'Statut', isPt ? 'Avanço' : 'Avancement'].map((h, i) => (
                      <th key={i} style={{ textAlign: 'left', padding: '6px 12px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-mid, #999)', background: 'var(--tv-card-bg, #FAFAFA)', borderBottom: '2px solid #E8E8E8' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {subTasks.map(row => {
                    const ch = chantiers.find(c => c.id === row.chantierId)
                    return (
                      <tr key={row.id}>
                        <td style={{ padding: '8px 12px', borderBottom: '1px solid #F0F0F0', fontSize: 11, fontWeight: 600 }}>
                          {row.nom}
                          {row.devisNumero && <div className="gantt-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{refDevis(row)}</div>}
                          {row.responsable && <div className="gantt-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', fontWeight: 400 }}>{row.responsable}</div>}
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid #F0F0F0', fontSize: 11 }}>{ch?.titre || '—'}</td>
                        <td style={{ padding: 8, borderBottom: '1px solid #F0F0F0', fontSize: 11, whiteSpace: 'nowrap' }}>
                          {joursAffiches(row.debut, row.fin) || '—'}
                          {horaireTache(row) && <div className="gantt-sous-info" style={{ fontSize: 10, color: 'var(--tv-text-mid, #666)' }}>{horaireTache(row)}</div>}
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid #F0F0F0', fontSize: 11 }}>
                          <span className="gantt-statut" style={{
                            display: 'inline-block', padding: '2px 8px', borderRadius: 3, fontSize: 10, fontWeight: 600,
                            background: row.statut === 'en_cours' ? 'var(--tv-info-bg, #E3F2FD)' : row.statut === 'terminé' ? 'var(--tv-green-light, #F5F5F5)' : row.statut === 'en_retard' ? 'var(--tv-red-bg, #FFEBEE)' : 'var(--tv-vio-bg, #F3E5F5)',
                            color: row.statut === 'en_cours' ? 'var(--tv-info, #1565C0)' : row.statut === 'terminé' ? 'var(--tv-green, #757575)' : row.statut === 'en_retard' ? 'var(--tv-red, #C62828)' : 'var(--tv-vio, #7B1FA2)',
                          }}>{statLabels[row.statut] || row.statut}</span>
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid #F0F0F0', fontSize: 11, minWidth: 160 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className="gantt-piste" style={{ flex: 1, height: 6, borderRadius: 3, background: '#E8E8E8' }}>
                              <div style={{ width: `${row.avancement}%`, height: '100%', borderRadius: 3, background: statusColor(row.statut) }} />
                            </div>
                            <span className="gantt-pct" style={{ fontSize: 10, fontWeight: 600, minWidth: 28 }}>{row.avancement}%</span>
                          </div>
                          <input type="range" min="0" max="100" value={row.avancement}
                            onChange={e => avancer(row.id, Number(e.target.value))}
                            style={{ width: '100%', accentColor: 'var(--tv-primary, #FFC107)', height: 4, marginTop: 4 }} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* KPI cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 12 }}>
            {(['planifié', 'en_cours', 'terminé', 'en_retard'] as const).map(s => (
              <div key={s} className="gantt-compteur" style={{ border: '1px solid #E8E8E8', borderRadius: 6, background: '#fff', padding: 12, textAlign: 'center' }}>
                <div className="gantt-intitule" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--tv-text-mid, #999)', marginBottom: 4 }}>{statLabels[s]}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: statusColor(s) }}>{rows.filter(r => r.statut === s).length}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
