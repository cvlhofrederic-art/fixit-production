'use client'

import { MapPin, Satellite } from 'lucide-react'
import { libelleMode, type PointageEcran } from '@/lib/btp/pointage-regles'
import { CarteTelephoneEnPoche } from './CarteTelephoneEnPoche'
import { formatDistance, formatHeures, libelleBoutonChantier, messageNonRelie, noticePointage } from './textes'
import { messageAucunChantierAffecte, messagePageOuverte, messagePointagesOublies, messageSansPositionGps } from './textesPointer'
import { usePointer, type EntreePointer } from './usePointer'

// Onglet « Pointer » de l'écran actuel. Le pointage lui-même : usePointer.ts.

/** Texte secondaire : gris assez foncé pour un contraste lisible en petite taille. */
const GRIS = '#555'

const hhmm = (heure: string | null | undefined): string => (heure ? heure.slice(0, 5) : '')

/** Cellule « Départ » d'un pointage : heure, « En cours » (aujourd'hui) ou « Départ non pointé » (jour précédent). */
function celluleDepart(p: PointageEcran, jour: string, isPt: boolean) {
  if (p.heureDepart) return hhmm(p.heureDepart)
  if (p.date < jour) return <span className="v5-badge v5-badge-orange">{isPt ? 'Saída não registada' : 'Départ non pointé'}</span>
  return <span className="v5-badge v5-badge-green">{isPt ? 'Em curso' : 'En cours'}</span>
}

export function OngletPointer(entree: Readonly<EntreePointer>) {
  const { contexte, isPt } = entree
  const {
    enCours, chrono, actionManuelle, pointerIci, terminer, situationDe, arrierePlan, auto, autoActif, autoProposee, autoPossible,
    texteAuto, annonces, jour, heuresJour, heuresSemaine,
  } = usePointer(entree)

  // Appli Android : le téléphone en poche en est retiré, l'information ne l'annonce pas.
  const notice = noticePointage(isPt, !arrierePlan.retireIci)

  if (contexte.rattachement !== 'relie') {
    return (
      <div className="v5-card">
        <div className="v5-st">{isPt ? 'Registar as minhas horas' : 'Pointer mes heures'}</div>
        <div className="v5-al warn">{messageNonRelie(contexte.rattachement, contexte.gerant, isPt)}</div>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
      <div className="v5-al info">
        <strong>{notice.titre}</strong>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {notice.points.map(point => <li key={point}>{point}</li>)}
        </ul>
      </div>

      {contexte.pointagesOublies.length > 0 && (
        <div className="v5-al warn">{messagePointagesOublies(contexte.pointagesOublies, isPt)}</div>
      )}

      {/* ── Pointage en cours ── */}
      <div className="v5-card">
        {enCours ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--tv-green, #4CAF50)', boxShadow: '0 0 0 4px var(--tv-green-light, rgba(76,175,80,.2))' }} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--tv-green, #2E7D32)' }}>
                {isPt ? 'Registo em curso' : 'Pointage en cours'}
              </div>
              <div style={{ fontWeight: 600, fontSize: 15 }}>{enCours.chantierNom || '—'}</div>
              <div style={{ fontSize: 12, color: GRIS }}>
                {isPt ? 'Chegada às' : 'Arrivée à'} {hhmm(enCours.heureArrivee)}{' · '}{libelleMode(enCours.mode, isPt)}
              </div>
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 22, fontWeight: 700 }}>{chrono}</div>
            <button
              type="button"
              className="v5-btn v5-btn-d"
              disabled={actionManuelle}
              onClick={terminer}
            >
              {isPt ? 'Terminar o registo' : 'Terminer le pointage'}
            </button>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: GRIS }}>{isPt ? 'Nenhum registo em curso.' : 'Aucun pointage en cours.'}</div>
        )}
      </div>

      {/* ── Pointage automatique ── */}
      <div className="v5-card">
        <div className="v5-st" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Satellite size={14} aria-hidden="true" /> {isPt ? 'Registo automático' : 'Pointage automatique'}
        </div>
        {autoProposee ? (
          <>
            <p style={{ fontSize: 13, margin: '0 0 10px' }}>{texteAuto}</p>
            {annonces.map(({ cle, ton, texte }) => <div key={cle} className={`v5-al ${ton}`} style={{ marginBottom: 10 }}>{texte}</div>)}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {autoActif ? (
                <button type="button" className="v5-btn v5-btn-s" onClick={auto.arreter}>
                  {isPt ? 'Parar o registo automático' : 'Arrêter le pointage automatique'}
                </button>
              ) : (
                <button
                  type="button"
                  className="v5-btn v5-btn-p"
                  onClick={auto.demarrer}
                  disabled={!autoPossible}
                >
                  {isPt ? 'Ativar o registo automático' : 'Activer le pointage automatique'}
                </button>
              )}
              {auto.envoiEnCours && <span style={{ fontSize: 12, color: GRIS }}>{isPt ? 'A registar…' : 'Enregistrement…'}</span>}
            </div>
            <p style={{ fontSize: 12, color: GRIS, margin: '10px 0 0' }}>
              {messagePageOuverte(isPt)}
            </p>
          </>
        ) : (
          <p style={{ fontSize: 13, margin: 0 }}>{texteAuto}</p>
        )}
      </div>

      <CarteTelephoneEnPoche arrierePlan={arrierePlan} isPt={isPt} />

      {/* ── Mes chantiers ── */}
      <div className="v5-card">
        <div className="v5-st" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <MapPin size={14} aria-hidden="true" /> {isPt ? 'As minhas obras em curso' : 'Mes chantiers en cours'}
        </div>
        {contexte.chantiers.length === 0 ? (
          <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>
            {messageAucunChantierAffecte(isPt)}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {contexte.chantiers.map(chantier => {
              const { localise, distance, surPlace, actif } = situationDe(chantier)
              const detail = localise ? `${isPt ? 'raio' : 'rayon'} ${chantier.rayonM} m` : messageSansPositionGps(isPt)
              const libelle = libelleBoutonChantier(actif, isPt)
              return (
                <div key={chantier.id} className="encadre-doux" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: `1px solid ${surPlace ? 'var(--tv-green, #4CAF50)' : '#E8E8E8'}`, borderRadius: 8, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {chantier.titre}{' '}
                      {actif && <span className="v5-badge v5-badge-green">{isPt ? 'Em curso' : 'En cours'}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: GRIS }}>{chantier.adresse || '—'} · {detail}</div>
                  </div>
                  {distance !== null && (
                    <span style={{ fontWeight: 700, fontSize: 13, color: surPlace ? 'var(--tv-green, #2E7D32)' : GRIS }}>{formatDistance(distance, isPt)}</span>
                  )}
                  <button
                    type="button"
                    className="v5-btn v5-btn-sm"
                    disabled={actif || actionManuelle}
                    aria-label={isPt ? `${libelle} (${chantier.titre})` : `${libelle} — ${chantier.titre}`}
                    onClick={() => pointerIci(chantier.id)}
                  >
                    {libelle}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Mes pointages ── */}
      <div className="v5-card">
        <div className="v5-st">{isPt ? 'Os meus registos (31 dias)' : 'Mes pointages (31 jours)'}</div>
        <div className="v5-kpi-g" style={{ marginBottom: 10 }}>
          <div className="v5-kpi">
            <div className="v5-kpi-l">{isPt ? 'Hoje' : 'Aujourd’hui'}</div>
            <div className="v5-kpi-v">{formatHeures(heuresJour)}</div>
          </div>
          <div className="v5-kpi">
            <div className="v5-kpi-l">{isPt ? 'Esta semana' : 'Cette semaine'}</div>
            <div className="v5-kpi-v">{formatHeures(heuresSemaine)}</div>
          </div>
        </div>
        {contexte.historique.length === 0 ? (
          <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>{isPt ? 'Nenhum registo.' : 'Aucun pointage.'}</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="v5-dt">
              <thead>
                <tr>
                  <th>{isPt ? 'Data' : 'Date'}</th>
                  <th>{isPt ? 'Obra' : 'Chantier'}</th>
                  <th>{isPt ? 'Chegada' : 'Arrivée'}</th>
                  <th>{isPt ? 'Saída' : 'Départ'}</th>
                  <th>{isPt ? 'Horas' : 'Heures'}</th>
                  <th>{isPt ? 'Método' : 'Méthode'}</th>
                </tr>
              </thead>
              <tbody>
                {contexte.historique.map(p => (
                  <tr key={p.id}>
                    <td>{new Date(`${p.date}T12:00:00`).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}</td>
                    <td>{p.chantierNom || '—'}</td>
                    <td>{hhmm(p.heureArrivee)}</td>
                    <td>{celluleDepart(p, jour, isPt)}</td>
                    <td>{p.heureDepart ? formatHeures(p.heuresTravaillees) : '—'}</td>
                    <td>{libelleMode(p.mode, isPt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
