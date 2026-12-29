'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { cleDate } from '@/lib/agenda/dates'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { estAutomatique, notesAffichees, postesProposes, remarqueDuServeur, resumeParEmploye, semaineDe, type PointageLu } from '@/lib/btp/pointages-historique'
import type { Artisan } from '@/lib/types'
import { formatHeures } from './textes'
import { exporterPointages, nomDuMembre, useSaisiePointage, type ChantierDeLaSaisie, type MembreDeLaSaisie } from './useSaisiePointage'

/** Texte secondaire : gris assez foncé pour un contraste lisible en petite taille. */
const GRIS = '#555'

// Onglet « Historique » (gérant) : tous les pointages de la société, saisie à la main, résumé de la semaine, export
// CSV. Reprend l'ancien onglet « Pointages » de l'écran ; la saisie garde désormais l'employé et le chantier choisis
// (membre_id, chantier_id), et un pointage sans heure de départ s'affiche « En cours ».

type FiltreMode = 'tous' | 'auto' | 'manuel'

const aujourdhui = () => cleDate(new Date())

/** Jours de la semaine affichés, lundi d'abord : [libellé FR, libellé PT, Date.getDay()]. */
const JOURS: ReadonlyArray<[string, string, number]> = [
  ['Lun', 'Seg', 1], ['Mar', 'Ter', 2], ['Mer', 'Qua', 3], ['Jeu', 'Qui', 4], ['Ven', 'Sex', 5], ['Sam', 'Sáb', 6], ['Dim', 'Dom', 0],
]

/** Départ : heure, « En cours » (aujourd'hui), « Départ non pointé » (jour précédent, encore ouvert). */
function celluleDepart(p: PointageLu, jour: string, isPt: boolean) {
  if (p.heureDepart) return p.heureDepart.slice(0, 5)
  if (p.date < jour) return <span className="v5-badge v5-badge-orange">{isPt ? 'Saída não registada' : 'Départ non pointé'}</span>
  return <span className="v5-badge v5-badge-green">{isPt ? 'Em curso' : 'En cours'}</span>
}

function badgeARegulariser(p: PointageLu, isPt: boolean) {
  const remarque = remarqueDuServeur(p)
  if (!remarque) return null
  const libelles = remarque === 'a_regulariser' ? ['À régulariser', 'A regularizar'] : ['À vérifier', 'A verificar']
  const couleur = remarque === 'a_regulariser' ? 'orange' : 'yellow'
  return <span className={`v5-badge v5-badge-${couleur}`} title={notesAffichees(p.notes ?? '', isPt)}>{libelles[isPt ? 1 : 0]}</span>
}

function badgeMode(p: PointageLu, isPt: boolean) {
  if (p.mode === 'geo_auto') return <span className="v5-badge v5-badge-blue">Auto (GPS)</span>
  if (p.mode === 'geo_confirme') return <span className="v5-badge v5-badge-green">{isPt ? 'No local' : 'Sur site'}</span>
  return <span className="v5-badge v5-badge-gray">{isPt ? 'Manual' : 'Manuel'}</span>
}

export function OngletHistorique({ artisan, isPt, saisieDemandee = false, saisieServie }: {
  artisan: Artisan
  isPt: boolean
  /** « Registar horas » de la recherche rapide : la saisie à la main s'ouvre, comme par « Pointer manuellement ». */
  saisieDemandee?: boolean
  saisieServie?: () => void
}) {
  const userId = artisan?.user_id || ''
  const langueDates = isPt ? 'pt-PT' : 'fr-FR'
  const pointagesBtp = useBTPData<PointageLu>({ table: 'pointages', artisanId: artisan?.id || '', userId })
  const chantiersBtp = useBTPData<ChantierDeLaSaisie>({ table: 'chantiers', artisanId: artisan?.id || '', userId })
  const membresBtp = useBTPData<MembreDeLaSaisie>({ table: 'membres', artisanId: artisan?.id || '', userId })

  const formulaire = useSaisiePointage({
    ajouter: pointagesBtp.add, chantiers: chantiersBtp.items, membres: membresBtp.items, saisieDemandee, saisieServie,
  })
  const { saisie: form, changer, chantiers: chantiersEnCours, membres } = formulaire
  const [filtreDate, setFiltreDate] = useState(aujourdhui())
  const [filtreEmploye, setFiltreEmploye] = useState('')
  const [filtreMode, setFiltreMode] = useState<FiltreMode>('tous')

  const pointages = pointagesBtp.items
  const jourCourant = aujourdhui()
  const postes = postesProposes(isPt)

  const employes = useMemo(() => [...new Set(pointages.map(p => p.employe))].filter(Boolean), [pointages])
  const filtres = pointages.filter(p =>
    (!filtreDate || p.date === filtreDate)
    && (!filtreEmploye || p.employe === filtreEmploye)
    && (filtreMode === 'tous' || estAutomatique(p) === (filtreMode === 'auto')),
  )
  const totalHeures = filtres.reduce((s, p) => s + (p.heuresTravaillees || 0), 0)

  const resumeSemaine = useMemo(() => resumeParEmploye(pointages, semaineDe(new Date())), [pointages])

  const enregistrer = async () => {
    if (!form.employe || await formulaire.enregistrer()) return
    toast.error(isPt ? 'O registo não foi guardado.' : 'Le pointage n’a pas été enregistré.')
  }

  if (pointagesBtp.loading) {
    return <div className="v5-card" style={{ textAlign: 'center', color: GRIS, fontSize: 13 }}>{isPt ? 'A carregar…' : 'Chargement…'}</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
      <div>
        <button type="button" className="v5-btn v5-btn-p" onClick={formulaire.ouvrir}>
          {isPt ? 'Registar manualmente' : 'Pointer manuellement'}
        </button>
      </div>

      {formulaire.ouverte && (
        <div className="v5-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.75rem' }}>
            <div className="v5-st" style={{ marginBottom: 0 }}>{isPt ? 'Novo registo' : 'Nouveau pointage'}</div>
            <button type="button" className="v5-btn v5-btn-sm" onClick={formulaire.fermer} aria-label={isPt ? 'Fechar' : 'Fermer'}>✕</button>
          </div>
          <div className="v5-fr" style={{ marginBottom: '.75rem' }}>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-employe">{isPt ? 'Colaborador' : 'Employé'}</label>
              {membres.length > 0 ? (
                <select id="pointage-employe" className="v5-fi" value={form.membreId} onChange={e => formulaire.choisirMembre(e.target.value)}>
                  <option value="">{isPt ? 'Selecionar' : 'Sélectionner'}</option>
                  {membres.map(m => <option key={m.id} value={m.id}>{nomDuMembre(m)}</option>)}
                </select>
              ) : (
                <input id="pointage-employe" className="v5-fi" value={form.employe} onChange={e => changer({ employe: e.target.value, membreId: '' })} />
              )}
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-poste">{isPt ? 'Função' : 'Poste'}</label>
              <select id="pointage-poste" className="v5-fi" value={form.poste} onChange={e => changer({ poste: e.target.value })}>
                <option value="">{isPt ? 'Selecionar' : 'Sélectionner'}</option>
                {postes.map(([valeur, libelle]) => <option key={valeur} value={valeur}>{libelle}</option>)}
              </select>
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-chantier">{isPt ? 'Obra' : 'Chantier'}</label>
              {chantiersEnCours.length > 0 ? (
                <select id="pointage-chantier" className="v5-fi" value={form.chantierId} onChange={e => formulaire.choisirChantier(e.target.value)}>
                  <option value="">{isPt ? 'Selecionar' : 'Sélectionner'}</option>
                  {chantiersEnCours.map(c => <option key={c.id} value={c.id}>{c.titre}</option>)}
                </select>
              ) : (
                <input id="pointage-chantier" className="v5-fi" value={form.chantier} onChange={e => changer({ chantier: e.target.value, chantierId: '' })} />
              )}
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-date">{isPt ? 'Data' : 'Date'}</label>
              <input id="pointage-date" type="date" className="v5-fi" value={form.date} onChange={e => changer({ date: e.target.value })} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-arrivee">{isPt ? 'Chegada' : 'Arrivée'}</label>
              <input id="pointage-arrivee" type="time" className="v5-fi" value={form.heureArrivee} onChange={e => changer({ heureArrivee: e.target.value })} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-depart">{isPt ? 'Saída' : 'Départ'}</label>
              <input id="pointage-depart" type="time" className="v5-fi" value={form.heureDepart} onChange={e => changer({ heureDepart: e.target.value })} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-pause">{isPt ? 'Pausa (min)' : 'Pause (min)'}</label>
              <input id="pointage-pause" type="number" min={0} className="v5-fi" value={form.pauseMinutes} onChange={e => changer({ pauseMinutes: Number(e.target.value) })} />
            </div>
            <div className="v5-fg">
              <label className="v5-fl" htmlFor="pointage-notes">{isPt ? 'Notas' : 'Notes'}</label>
              <input id="pointage-notes" className="v5-fi" value={form.notes} onChange={e => changer({ notes: e.target.value })} />
            </div>
          </div>
          <div className="v5-al info" style={{ marginBottom: 12 }}>
            {isPt ? 'Horas:' : 'Heures :'} <strong>{formatHeures(formulaire.heures)}</strong>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="v5-btn v5-btn-p" onClick={() => { void enregistrer() }} disabled={!form.employe}>
              {isPt ? 'Guardar' : 'Enregistrer'}
            </button>
            <button type="button" className="v5-btn" onClick={formulaire.fermer}>{isPt ? 'Cancelar' : 'Annuler'}</button>
          </div>
        </div>
      )}

      <div className="v5-card" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: '.65rem' }}>
          <div className="v5-st" style={{ marginBottom: 0 }}>
            {filtreDate
              ? new Date(`${filtreDate}T12:00:00`).toLocaleDateString(langueDates, { weekday: 'long', day: 'numeric', month: 'long' })
              : (isPt ? 'Todos os registos' : 'Tous les pointages')}
          </div>
          <div className="v5-search" style={{ marginBottom: 0 }}>
            <input type="date" aria-label={isPt ? 'Data' : 'Date'} className="v5-search-in" style={{ minWidth: 140, flex: 'none' }} value={filtreDate} onChange={e => setFiltreDate(e.target.value)} />
            <select aria-label={isPt ? 'Colaborador' : 'Employé'} className="v5-filter-sel" value={filtreEmploye} onChange={e => setFiltreEmploye(e.target.value)}>
              <option value="">{isPt ? 'Todos' : 'Tous'}</option>
              {employes.map(e => <option key={e} value={e}>{e}</option>)}
            </select>
            <select aria-label={isPt ? 'Método' : 'Méthode'} className="v5-filter-sel" value={filtreMode} onChange={e => setFiltreMode(e.target.value as FiltreMode)}>
              <option value="tous">{isPt ? 'Todos os métodos' : 'Toutes méthodes'}</option>
              <option value="auto">{isPt ? 'Automático (GPS)' : 'Automatique (GPS)'}</option>
              <option value="manuel">{isPt ? 'Manual' : 'Manuel'}</option>
            </select>
            <button type="button" className="v5-btn v5-btn-sm" onClick={() => setFiltreDate('')}>{isPt ? 'Ver tudo' : 'Voir tout'}</button>
          </div>
        </div>
        <table className="v5-dt">
          <thead>
            <tr>
              <th>{isPt ? 'Colaborador' : 'Employé'}</th>
              <th>{isPt ? 'Data' : 'Date'}</th>
              <th>{isPt ? 'Obra' : 'Chantier'}</th>
              <th>{isPt ? 'Chegada' : 'Arrivée'}</th>
              <th>{isPt ? 'Saída' : 'Départ'}</th>
              <th>{isPt ? 'Horas' : 'Heures'}</th>
              <th>{isPt ? 'Método' : 'Méthode'}</th>
              <th><span className="sr-only">{isPt ? 'Ações' : 'Actions'}</span></th>
            </tr>
          </thead>
          <tbody>
            {filtres.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: GRIS }}>{isPt ? 'Nenhum registo' : 'Aucun pointage'}</td></tr>
            ) : filtres.map(p => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{p.employe}</td>
                <td>{new Date(`${p.date}T12:00:00`).toLocaleDateString(langueDates, { day: '2-digit', month: 'short' })}</td>
                <td>{p.chantier || '—'}</td>
                <td>{(p.heureArrivee || '').slice(0, 5)}</td>
                <td>{celluleDepart(p, jourCourant, isPt)}</td>
                <td style={{ fontWeight: 600 }}>{p.heureDepart ? formatHeures(p.heuresTravaillees || 0) : '—'}</td>
                <td>{badgeMode(p, isPt)} {badgeARegulariser(p, isPt)}</td>
                <td>
                  <button
                    type="button"
                    className="v5-btn v5-btn-sm v5-btn-d"
                    aria-label={`${isPt ? 'Eliminar o registo de' : 'Supprimer le pointage de'} ${p.employe}`}
                    onClick={() => { void pointagesBtp.remove(p.id) }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 11, color: GRIS }}>
          <span>{filtres.length} {isPt ? 'registo(s)' : 'pointage(s)'}{isPt ? ' · ' : ' — '}<strong>{formatHeures(totalHeures)}</strong></span>
          <button type="button" className="v5-btn v5-btn-sm" onClick={() => exporterPointages(filtres, filtreDate || aujourdhui(), isPt)} disabled={filtres.length === 0}>
            {isPt ? 'Exportar CSV' : 'Exporter CSV'}
          </button>
        </div>
      </div>

      <div className="v5-card">
        <div className="v5-st">{isPt ? 'Resumo da semana' : 'Résumé de la semaine'}</div>
        <table className="v5-dt">
          <thead>
            <tr>
              <th>{isPt ? 'Colaborador' : 'Employé'}</th>
              {JOURS.map(([fr, pt]) => <th key={fr}>{isPt ? pt : fr}</th>)}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {resumeSemaine.length === 0 ? (
              <tr><td colSpan={JOURS.length + 2} style={{ textAlign: 'center', padding: 16, color: GRIS }}>{isPt ? 'Sem dados esta semana' : 'Aucune donnée cette semaine'}</td></tr>
            ) : resumeSemaine.map(ligne => (
              <tr key={ligne.employe}>
                <td style={{ fontWeight: 600 }}>{ligne.employe}</td>
                {JOURS.map(([fr, , jour]) => <td key={fr}>{ligne.parJour[jour] ? formatHeures(ligne.parJour[jour]) : '—'}</td>)}
                <td style={{ fontWeight: 600 }}>{formatHeures(ligne.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
