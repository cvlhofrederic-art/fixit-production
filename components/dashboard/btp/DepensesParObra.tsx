'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { signalerPlafondsAtteints } from '@/lib/hooks/use-btp-data'
import {
  LIBELLES_POSTES_DEPENSE, POSTES_DEPENSE, additionnerRepartitions, repartitionDepenses, type DepenseObra,
  type PosteDepense, type RepartitionDepenses,
} from '@/lib/btp/rentabilite-obra'

// ═══════════════════════════════════════════════════════════════════════════════
// DÉPENSES PAR OBRA — écran Contabilidade d'une société BTP (components/dashboard/ComptabiliteSection.tsx, branche
// pro_societe seulement), demande de Frédéric du 29/11/2026 : « despesas Gasolina, despesas materiais et portagens…
// comme ça on peut voir exactement où on a dépensé quoi par chantier ».
// Lecture seule : les dépenses se saisissent dans la fiche de chaque obra (Obras, components/dashboard/btp/
// DepensesObraEditeur.tsx) et sont enregistrées hors IVA récupérable (depenses_btp) ; les contas rattachées à une obra
// s'y ajoutent à la lecture, hors IVA récupérable elles aussi (lib/btp/contas-obra.ts, 06/12/2026). Elles ne sont PAS ajoutées aux
// charges de cet écran, qui a sa propre liste (stockage du navigateur) : les compter deux fois fausserait le résultat.
// Seules les dépenses rattachées à une obra figurent ici : les autres (frais généraux repris de cette même liste du
// navigateur, dépenses d'une obra supprimée) apparaîtraient deux fois sur l'onglet, sous un « s/ IVA » qu'elles n'ont
// pas forcément (relecture adverse du 29/11/2026).
// ═══════════════════════════════════════════════════════════════════════════════

/** Période affichée par l'écran Contabilidade : une année, et un mois (0-11) ou un trimestre (0-3) s'il en a choisi un. */
export interface PeriodeCompta { annee: number; mois?: number; trimestre?: number }

/** Jour « AAAA-MM-JJ » de la période (lu tel quel, sans fuseau horaire). */
export function dansLaPeriode(jour: string | null | undefined, p: PeriodeCompta): boolean {
  if (!jour || !/^\d{4}-\d{2}-\d{2}/.test(jour)) return false
  if (Number(jour.slice(0, 4)) !== p.annee) return false
  const mois = Number(jour.slice(5, 7)) - 1
  if (p.mois !== undefined) return mois === p.mois
  if (p.trimestre !== undefined) return Math.floor(mois / 3) === p.trimestre
  return true
}

/** Une ligne du tableau : une obra et la répartition de ses dépenses de la période. */
export interface LigneObra { cle: string; titre: string; postes: RepartitionDepenses }

/** Dépenses de la période rattachées à une obra, regroupées par obra, la plus dépensière d'abord. */
export function lignesParObra(depenses: readonly DepenseObra[], titres: ReadonlyMap<string, string>, periode: PeriodeCompta): LigneObra[] {
  const parObra = new Map<string, DepenseObra[]>()
  for (const d of depenses) {
    const cle = d.chantier_id || d.chantierId
    if (!cle || !dansLaPeriode(d.date, periode)) continue
    const liste = parObra.get(cle)
    if (liste) liste.push(d)
    else parObra.set(cle, [d])
  }
  return [...parObra.entries()]
    .map(([cle, liste]) => ({ cle, titre: titres.get(cle) ?? '—', postes: repartitionDepenses(liste) }))
    .filter(l => l.postes.total !== 0)
    .sort((a, b) => b.postes.total - a.postes.total)
}

/** Titres des obras d'une liste de lignes (id, ou chantier_id pour la vue de rentabilité). */
function titresDe(lignes: unknown, cleId: 'id' | 'chantier_id'): Array<[string, string]> {
  if (!Array.isArray(lignes)) return []
  return (lignes as Array<Record<string, unknown>>).flatMap(l => {
    const id = l[cleId]
    const titre = typeof l.titre === 'string' ? l.titre.trim() : ''
    return typeof id === 'string' && titre ? [[id, titre] as [string, string]] : []
  })
}

type Etat =
  | { phase: 'chargement' }
  | { phase: 'echec' }
  | { phase: 'masque' }
  | { phase: 'pret'; depenses: DepenseObra[]; titres: Map<string, string>; voitLesObras: boolean }

interface Props {
  isPt: boolean
  periode: PeriodeCompta
  /** Ouvre l'écran Obras, où les dépenses se saisissent (montré seulement à qui voit les obras). */
  onOuvrirObras?: () => void
}

export function DepensesParObra({ isPt, periode, onOuvrirObras }: Readonly<Props>) {
  const [etat, setEtat] = useState<Etat>({ phase: 'chargement' })
  const dl = isPt ? 'pt-PT' : 'fr-FR'
  const euros = (n: number) => `${n.toLocaleString(dl, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

  useEffect(() => {
    let actif = true
    async function charger() {
      try {
        const { data: sess } = await supabase.auth.getSession()
        const headers: Record<string, string> = {}
        if (sess?.session?.access_token) headers.Authorization = `Bearer ${sess.session.access_token}`
        const [depensesRes, chantiersRes] = await Promise.all([
          fetch('/api/btp?table=depenses', { headers }),
          fetch('/api/btp?table=chantiers', { headers }),
        ])
        if (!depensesRes.ok || !chantiersRes.ok) {
          console.warn('[btp] dépenses par obra non chargées :', depensesRes.status, chantiersRes.status)
          if (actif) setEtat({ phase: 'echec' })
          return
        }
        const jd = await depensesRes.json()
        const jc = await chantiersRes.json()
        signalerPlafondsAtteints(jd)
        const depenses: DepenseObra[] = Array.isArray(jd.depenses) ? jd.depenses : []
        // Compte sans droit sur les dépenses (liste vide et restreinte) : le bloc ne s'affiche pas.
        if (jd.restreint === true && depenses.length === 0) {
          if (actif) setEtat({ phase: 'masque' })
          return
        }
        const titres = new Map(titresDe(jc.chantiers, 'id'))
        // Compte qui ne voit pas les obras (le rôle Comptable, par défaut) : leurs titres viennent de la rentabilité,
        // dont relève aussi ce rôle ; et pas de bouton vers un écran qui lui serait refusé.
        const voitLesObras = !(jc.restreint === true && titres.size === 0)
        if (!voitLesObras) {
          const rentaRes = await fetch('/api/btp?table=rentabilite', { headers })
          if (rentaRes.ok) for (const [id, titre] of titresDe((await rentaRes.json()).rentabilite, 'chantier_id')) titres.set(id, titre)
          else console.warn('[btp] titres des obras non chargés (rentabilité) :', rentaRes.status)
        }
        if (actif) setEtat({ phase: 'pret', depenses, titres, voitLesObras })
      } catch (err) {
        console.warn('[btp] dépenses par obra non chargées :', err)
        if (actif) setEtat({ phase: 'echec' })
      }
    }
    void charger()
    return () => { actif = false }
  }, [])

  const lignes = useMemo(() => (etat.phase === 'pret' ? lignesParObra(etat.depenses, etat.titres, periode) : []), [etat, periode])
  const total = useMemo(() => additionnerRepartitions(lignes.map(l => l.postes)), [lignes])

  if (etat.phase === 'masque') return null
  const libelle = (p: PosteDepense) => (isPt ? LIBELLES_POSTES_DEPENSE[p].pt : LIBELLES_POSTES_DEPENSE[p].fr)
  const boutonObras = onOuvrirObras && etat.phase === 'pret' && etat.voitLesObras

  return (
    <div className="v5-card" style={{ marginBottom: '1rem' }}>
      <div className="v5-st" id="depenses-par-obra-titre">{isPt ? 'Despesas por obra (s/ IVA)' : 'Dépenses par chantier (HT)'}</div>
      <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)', marginBottom: 8 }}>
        {isPt
          ? 'Registadas na ficha de cada obra (Obras), com as contas da equipa ligadas a uma obra, sem o IVA dedutível. Não entram nos totais desta página.'
          : 'Saisies dans la fiche de chaque chantier (Obras), avec les notes de frais de l’équipe rattachées à un chantier, hors TVA récupérable. Elles ne comptent pas dans les totaux de cette page.'}
        {boutonObras && (
          <>
            {' '}
            <button type="button" className="v5-btn v5-btn-sm" onClick={onOuvrirObras}>{isPt ? 'Abrir Obras' : 'Ouvrir Chantiers'}</button>
          </>
        )}
      </div>
      {etat.phase === 'chargement' && <div style={{ fontSize: 12, color: '#999' }}>{isPt ? 'A carregar…' : 'Chargement…'}</div>}
      {etat.phase === 'echec' && (
        <div style={{ fontSize: 12, color: 'var(--tv-red, #C62828)' }}>
          {isPt ? 'Não foi possível carregar as despesas das obras. Tente novamente dentro de momentos.' : 'Les dépenses des chantiers n’ont pas pu être chargées. Réessayez dans un instant.'}
        </div>
      )}
      {etat.phase === 'pret' && lignes.length === 0 && (
        <div className="vide-court" style={{ fontSize: 12, color: 'var(--tv-text-mid, #999)' }}>{isPt ? 'Nenhuma despesa de obra neste período.' : 'Aucune dépense de chantier sur cette période.'}</div>
      )}
      {lignes.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="v5-dt" aria-labelledby="depenses-par-obra-titre">
            <thead>
              <tr>
                <th>{isPt ? 'Obra' : 'Chantier'}</th>
                {POSTES_DEPENSE.map(p => <th key={p} style={{ textAlign: 'right' }}>{libelle(p)}</th>)}
                <th style={{ textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map(l => (
                <tr key={l.cle}>
                  <td style={{ fontWeight: 600 }}>{l.titre}</td>
                  {POSTES_DEPENSE.map(p => <td key={p} style={{ textAlign: 'right' }}>{euros(l.postes[p])}</td>)}
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{euros(l.postes.total)}</td>
                </tr>
              ))}
              {lignes.length > 1 && (
                <tr style={{ fontWeight: 700 }}>
                  <td>Total</td>
                  {POSTES_DEPENSE.map(p => <td key={p} style={{ textAlign: 'right' }}>{euros(total[p])}</td>)}
                  <td style={{ textAlign: 'right' }}>{euros(total.total)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
