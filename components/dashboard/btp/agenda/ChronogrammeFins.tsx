'use client'

/**
 * Chronogramme des fins de chantier (29/11/2026) : chaque chantier en attente ou en cours qui a une fin prévue, de la
 * fin la plus proche (ou la plus dépassée) à la plus lointaine. Une barre par chantier montre le temps écoulé entre
 * son début et sa fin prévue ; la pastille dit combien de jours il reste, ou le retard. Un clic ouvre la bulle du
 * chantier.
 */

import { chronogrammeFins, libelleEcheance, type JalonChantier } from '@/lib/btp/agenda-regles'
import { semaineParDefaut } from '@/lib/btp/calendrier-obra'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { dateLisible } from '@/lib/agenda/dates'

interface ChronogrammeFinsProps {
  chantiers: readonly JalonChantier[]
  aujourdhui: string
  isPt: boolean
  /** Pays de la société : fériés d'une obra dont le code postal ne dit pas le pays. */
  pays: PaysObra
  dateLocale: string
  onOuvrir: (jalon: JalonChantier, x: number, y: number) => void
}

const MAX_LIGNES = 12

function couleurEcheance(jours: number): { fond: string; texte: string; barre: string } {
  if (jours < 0) return { fond: 'var(--tv-red-bg, #FEE2E2)', texte: 'var(--tv-red, #B91C1C)', barre: 'var(--tv-red, #DC2626)' }
  if (jours <= 7) return { fond: 'var(--tv-warn-bg, #FEF3C7)', texte: 'var(--tv-warn, #92400E)', barre: 'var(--tv-av-o, #F59E0B)' }
  return { fond: 'var(--tv-green-light, #DCFCE7)', texte: 'var(--tv-green, #166534)', barre: 'var(--tv-av-g, #16A34A)' }
}

export default function ChronogrammeFins({ chantiers, aujourdhui, isPt, pays, dateLocale, onOuvrir }: ChronogrammeFinsProps) {
  // Retard et avancement en jours de travail de chaque obra (fériés de son pays, sinon de celui de la société).
  const lignes = chronogrammeFins(chantiers, aujourdhui, pays)
  const court = (cle: string) => dateLisible(cle, dateLocale, { day: 'numeric', month: 'short' })
  return (
    <div className="v5-card" style={{ marginBottom: 16 }}>
      <div className="carte-entete" style={{ padding: '16px 20px', borderBottom: '1px solid #E5E7EB', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="v5-st">{isPt ? 'Cronograma de fim das obras' : 'Chronogramme des fins de chantier'}</span>
        <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)' }}>
          {isPt ? 'Obras por iniciar ou em curso com data de fim prevista' : 'Chantiers en attente ou en cours ayant une fin prévue'}
        </span>
      </div>
      {lignes.length === 0 ? (
        <div style={{ padding: '16px 20px', fontSize: 12, color: 'var(--tv-text-mid, #666)' }}>
          {isPt ? 'Nenhuma obra em curso com data de fim prevista.' : 'Aucun chantier en cours avec une date de fin prévue.'}
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: '8px 20px 14px' }}>
          {lignes.slice(0, MAX_LIGNES).map(l => {
            const c = couleurEcheance(l.joursRestants)
            const pct = Math.round((l.avancement ?? 0) * 100)
            return (
              <li key={l.jalon.chantierId} style={{ padding: '8px 0', borderBottom: '1px solid #F3F4F6' }}>
                <button type="button" onClick={ev => { const r = ev.currentTarget.getBoundingClientRect(); onOuvrir(l.jalon, r.left + 40, r.top + 10) }}
                  style={{ all: 'unset', cursor: 'pointer', display: 'grid', gridTemplateColumns: 'minmax(140px, 1.2fr) 2fr auto', gap: 12, alignItems: 'center', width: '100%' }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#1a1a1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.jalon.titre}</span>
                    <span className="chrono-detail" style={{ display: 'block', fontSize: 11, color: 'var(--tv-text-mid, #666)' }}>
                      {l.jalon.dateDebut ? `${court(l.jalon.dateDebut)} → ` : ''}{court(l.jalon.dateFin as string)}
                      {l.jalon.client ? ` · ${l.jalon.client}` : ''}
                    </span>
                  </span>
                  <span aria-hidden="true" style={{ position: 'relative', height: 8, background: 'var(--tv-border, #F1F5F9)', borderRadius: 4, overflow: 'hidden' }}>
                    <span style={{ position: 'absolute', inset: 0, width: `${l.enRetard ? 100 : pct}%`, background: c.barre, borderRadius: 4 }} />
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: c.texte, background: c.fond, padding: '3px 8px', borderRadius: 10, whiteSpace: 'nowrap' }}>
                    {l.enRetard ? '⚠️ ' : <span className="emoji-retro emoji-titre">🏁 </span>}{libelleEcheance(l.joursRestants, isPt, { jours: l.joursRetard, parDefaut: semaineParDefaut(l.jalon.joursTravail) })}
                  </span>
                </button>
              </li>
            )
          })}
          {lignes.length > MAX_LIGNES && (
            <li className="aide-champ" style={{ paddingTop: 8, fontSize: 11, color: 'var(--tv-text-secondary, #666)' }}>
              {isPt ? `+ ${lignes.length - MAX_LIGNES} outras obras` : `+ ${lignes.length - MAX_LIGNES} autres chantiers`}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
