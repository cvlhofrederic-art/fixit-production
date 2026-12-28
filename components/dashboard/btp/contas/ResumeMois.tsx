'use client'

import {
  LIBELLES_CATEGORIE_CONTA,
  type CategorieConta,
  type FiltresContas,
  type ResumeContas,
} from '@/lib/btp/contas'
import type { Country } from '@/lib/config/companyTypes'
import { euros } from './ListeContas'
import { textesContas } from './textes'

// Résumé d'un mois : total, ce qui reste à rembourser, contas sans justificatif ; puis la répartition par catégorie
// (chaque catégorie filtre la liste) et, pour la gestion, par employé. Bandeau de l'année : le total de chaque mois.

interface Props {
  resume: ResumeContas
  isPt: boolean
  /** Pays de la fiche de la société (NIF ou facture à son nom) ; absent : celui de la langue. */
  pays?: Country
  gestion: boolean
  filtres: FiltresContas
  onFiltres: (filtres: FiltresContas) => void
}

export function ResumeMois({ resume, isPt, pays, gestion, filtres, onFiltres }: Readonly<Props>) {
  const T = textesContas(isPt, pays)
  const langue = isPt ? 'pt' : 'fr'
  const basculerCategorie = (c: CategorieConta) => onFiltres({ ...filtres, categorie: filtres.categorie === c ? null : c })
  return (
    <>
      <div className="v5-kpi-g" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="v5-kpi hl">
          <div className="v5-kpi-l">{T.total}</div>
          <div className="v5-kpi-v" style={{ fontSize: 24 }}>{euros(resume.total, isPt)}</div>
          <div className="v5-kpi-s">{T.contas(resume.nombre)}</div>
        </div>
        <button type="button" className="v5-kpi" aria-pressed={filtres.aRembourserSeulement} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
          onClick={() => onFiltres({ ...filtres, aRembourserSeulement: !filtres.aRembourserSeulement })}>
          <div className="v5-kpi-l">{T.aRembourser}</div>
          <div className="v5-kpi-v" style={{ fontSize: 24, color: resume.aRembourser > 0 ? 'var(--tv-warn, #C2410C)' : undefined }}>{euros(resume.aRembourser, isPt)}</div>
          <div className="v5-kpi-s">{filtres.aRembourserSeulement ? '✓ ' : ''}{T.filtreARembourser}</div>
        </button>
        <button type="button" className="v5-kpi" aria-pressed={filtres.sansJustificatifSeulement} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
          onClick={() => onFiltres({ ...filtres, sansJustificatifSeulement: !filtres.sansJustificatifSeulement })}>
          <div className="v5-kpi-l">{T.sansJustificatif}</div>
          <div className="v5-kpi-v" style={{ fontSize: 24, color: resume.sansJustificatif > 0 ? 'var(--tv-red, #DC2626)' : undefined }}>{resume.sansJustificatif}</div>
          <div className="v5-kpi-s">{filtres.sansJustificatifSeulement ? '✓ ' : ''}{T.filtreSansJustificatif}</div>
        </button>
        {/* Talões sans le NIF de la société : seulement s'il y en a (ou si le filtre est posé). */}
        {(resume.sansNif > 0 || filtres.sansNifSeulement) && (
          <button type="button" className="v5-kpi" aria-pressed={filtres.sansNifSeulement} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
            onClick={() => onFiltres({ ...filtres, sansNifSeulement: !filtres.sansNifSeulement })}>
            <div className="v5-kpi-l">{T.sansNif}</div>
            <div className="v5-kpi-v" style={{ fontSize: 24, color: resume.sansNif > 0 ? 'var(--tv-warn, #C2410C)' : undefined }}>{resume.sansNif}</div>
            <div className="v5-kpi-s">{filtres.sansNifSeulement ? '✓ ' : ''}{T.filtreSansNif}</div>
          </button>
        )}
      </div>

      {resume.parCategorie.length > 0 && (
        <div className="v5-card" style={{ padding: '10px 14px', marginBottom: 12 }}>
          <div className="v5-st" style={{ marginBottom: 8 }}>{T.parCategorie}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="v5-btn v5-btn-sm" aria-pressed={filtres.categorie === null}
              style={filtres.categorie === null ? { background: 'var(--tv-primary-bg, #FFF8E1)', borderColor: 'var(--tv-primary, #FFC107)' } : undefined}
              onClick={() => onFiltres({ ...filtres, categorie: null })}>{T.toutes}</button>
            {resume.parCategorie.map(({ categorie, total, nombre }) => (
              <button key={categorie} type="button" className="v5-btn v5-btn-sm" aria-pressed={filtres.categorie === categorie}
                style={filtres.categorie === categorie ? { background: 'var(--tv-primary-bg, #FFF8E1)', borderColor: 'var(--tv-primary, #FFC107)', fontWeight: 600 } : undefined}
                onClick={() => basculerCategorie(categorie)}>
                <span aria-hidden="true">{LIBELLES_CATEGORIE_CONTA[categorie].icone}</span> {LIBELLES_CATEGORIE_CONTA[categorie][langue]} · {euros(total, isPt)} ({nombre})
              </button>
            ))}
          </div>
        </div>
      )}

      {gestion && resume.parEmploye.length > 0 && (
        <div className="v5-card" style={{ padding: '10px 14px', marginBottom: 12, overflowX: 'auto' }}>
          <div className="v5-st" style={{ marginBottom: 8 }}>{T.parEmploye}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#888' }}>
                <th scope="col" style={{ padding: '4px 6px' }}>{T.employe}</th>
                <th scope="col" style={{ padding: '4px 6px', textAlign: 'right' }}>{T.total}</th>
                <th scope="col" style={{ padding: '4px 6px', textAlign: 'right' }}>{T.aRembourser}</th>
              </tr>
            </thead>
            <tbody>
              {resume.parEmploye.map(p => (
                <tr key={p.cle} style={{ borderTop: '1px solid #F0F0F0' }}>
                  <td style={{ padding: '4px 6px' }}>
                    <button type="button" className="v5-btn v5-btn-sm" aria-pressed={filtres.employe === p.cle}
                      style={filtres.employe === p.cle ? { background: 'var(--tv-primary-bg, #FFF8E1)', borderColor: 'var(--tv-primary, #FFC107)' } : undefined}
                      onClick={() => onFiltres({ ...filtres, employe: filtres.employe === p.cle ? null : p.cle })}>
                      {p.nom} ({p.nombre})
                    </button>
                  </td>
                  <td style={{ padding: '4px 6px', textAlign: 'right', fontWeight: 600 }}>{euros(p.total, isPt)}</td>
                  <td style={{ padding: '4px 6px', textAlign: 'right', color: p.aRembourser > 0 ? 'var(--tv-warn, #C2410C)' : 'var(--tv-text-mid, #999)' }}>{euros(p.aRembourser, isPt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Total de chaque mois de l'année ; le mois affiché est marqué, un clic ouvre un autre mois. */
export function BandeauAnnee({ annee, totaux, moisActif, isPt, onMois }: Readonly<{
  annee: number
  totaux: readonly number[]
  moisActif: string
  isPt: boolean
  onMois: (mois: string) => void
}>) {
  const T = textesContas(isPt)
  const max = Math.max(...totaux, 0)
  return (
    <div className="v5-card" style={{ padding: '10px 14px', marginBottom: 12 }}>
      <div className="v5-st" style={{ marginBottom: 8 }}>{T.annee(annee)} · {euros(totaux.reduce((s, t) => s + t, 0), isPt)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4, alignItems: 'end' }}>
        {totaux.map((total, i) => {
          const mois = `${annee}-${String(i + 1).padStart(2, '0')}`
          const nom = new Date(Date.UTC(annee, i, 15)).toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { month: 'short', timeZone: 'UTC' })
          const actif = mois === moisActif
          let couleur = total > 0 ? 'var(--tv-primary-fill, #FCD34D)' : 'var(--tv-border, #E5E7EB)'
          if (actif) couleur = 'var(--tv-primary, #F59E0B)'
          return (
            <button key={mois} type="button" onClick={() => onMois(mois)} aria-current={actif ? 'date' : undefined}
              aria-label={`${nom} ${annee} : ${euros(total, isPt)}`} title={euros(total, isPt)}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, border: 'none', background: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>
              <span aria-hidden="true" style={{ width: '70%', minWidth: 6, height: Math.max(2, max > 0 ? Math.round((total / max) * 48) : 0), borderRadius: 3,
                background: couleur }} />
              <span className="ndf-mois" style={{ fontSize: 10, color: actif ? '#1a1a1a' : 'var(--tv-text-mid, #888)', fontWeight: actif ? 700 : 400, textTransform: 'capitalize' }}>{nom.replace('.', '')}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
