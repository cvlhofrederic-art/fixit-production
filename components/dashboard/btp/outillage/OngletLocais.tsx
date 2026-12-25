'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type { ContexteOutillage } from '@/lib/btp/outillage-regles'
import { DEPOT, LIMITES_POINT, type Emplacement, type PointOutillage } from '@/lib/btp/outillage-emplacements'
import type { EnvoyerOutillage } from './useOutillage'
import { estA, nomDepot, nomObra, triObras, useParId } from './emplacements'
import { messageErreurOutillage } from './textes'

// Onglet « Locais » (gestion, 28/11/2026) : où se trouve le matériel. L'armazém (fixe), les pontos de obra que la
// société nomme comme elle veut, avec leur morada (créés, modifiés, apagados à tout moment : ce qui s'y trouve revient
// alors à l'armazém), et les obras où il y a du matériel. Le nombre compte aussi les ferramentas rangées dans une
// viatura qui s'y trouve.

const GRIS = '#555'

interface Props {
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
}

const elements = (n: number, isPt: boolean) => (isPt ? `${n} elemento${n === 1 ? '' : 's'}` : `${n} élément${n > 1 ? 's' : ''}`)

function FormulairePoint({ point, isPt, envoyer, onFini }: Readonly<{
  point: PointOutillage | null
  isPt: boolean
  envoyer: EnvoyerOutillage
  onFini: (enregistre: boolean) => void
}>) {
  const [nom, setNom] = useState(point?.nom ?? '')
  const [adresse, setAdresse] = useState(point?.adresse ?? '')
  const [envoi, setEnvoi] = useState(false)

  async function enregistrer() {
    if (envoi) return
    if (!nom.trim()) {
      toast.error(isPt ? 'Indique o nome do ponto de obra.' : 'Indiquez le nom du point de chantier.')
      return
    }
    const saisi = { nom: nom.trim(), adresse: adresse.trim() || null }
    setEnvoi(true)
    const resultat = await envoyer(point ? { action: 'modifier_point', id: point.id, point: saisi } : { action: 'creer_point', point: saisi })
    setEnvoi(false)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${saisi.nom} » guardado.` : `« ${saisi.nom} » enregistré.`)
    onFini(true)
  }

  return (
    <div className="v5-card">
      <div className="v5-st">{point ? (isPt ? 'Editar o ponto de obra' : 'Modifier le point de chantier') : (isPt ? 'Novo ponto de obra' : 'Nouveau point de chantier')}</div>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <label className="v5-fl">{isPt ? 'Nome' : 'Nom'} *
          <input className="v5-fi" value={nom} maxLength={LIMITES_POINT.nom} onChange={e => setNom(e.target.value)}
            placeholder={isPt ? 'Ex.: Armazém de Águeda, Estaleiro do Porto' : 'Ex. : Dépôt d’Águeda, base de Porto'} />
        </label>
        <label className="v5-fl">{isPt ? 'Morada' : 'Adresse'}
          <input className="v5-fi" value={adresse} maxLength={LIMITES_POINT.adresse} onChange={e => setAdresse(e.target.value)}
            placeholder={isPt ? 'Rua, número, código postal, localidade' : 'Rue, numéro, code postal, ville'} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="v5-btn v5-btn-p" disabled={envoi} onClick={() => { void enregistrer() }}>{isPt ? 'Guardar' : 'Enregistrer'}</button>
        <button type="button" className="v5-btn" disabled={envoi} onClick={() => onFini(false)}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </div>
  )
}

export function OngletLocais({ contexte, isPt, envoyer, recharger }: Readonly<Props>) {
  const [edition, setEdition] = useState<{ point: PointOutillage | null } | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const parId = useParId(contexte.outils)
  const combien = (e: Emplacement) => contexte.outils.filter(o => estA(o, e, parId)).length
  const obrasOccupees = contexte.lieux
    .map(l => ({ ...l, n: combien({ type: 'chantier', id: l.id }) }))
    .filter(l => l.n > 0)
    .sort((a, b) => triObras(nomObra(a), nomObra(b)))

  async function supprimer(p: PointOutillage) {
    if (envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'supprimer_point', id: p.id })
    setEnvoi(false)
    setASupprimer(null)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${p.nom} » apagado.` : `« ${p.nom} » supprimé.`)
    await recharger()
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="v5-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 700 }}><span aria-hidden="true">🏠 </span>{nomDepot(isPt)}</div>
            <div style={{ fontSize: 12, color: GRIS }}>
              {isPt
                ? 'O armazém da empresa: tudo o que não está numa obra, num ponto de obra ou numa viatura.'
                : 'Le dépôt de la société : tout ce qui n’est ni sur un chantier, ni à un point de chantier, ni dans un véhicule.'}
            </div>
          </div>
          <span className="v5-badge v5-badge-gray">{elements(combien(DEPOT), isPt)}</span>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="v5-st" style={{ margin: 0 }}>{isPt ? 'Pontos de obra' : 'Points de chantier'}</div>
        {contexte.pointsDisponibles && (
          <button type="button" className="v5-btn v5-btn-p" disabled={edition !== null || contexte.points.length >= LIMITES_POINT.parSociete} onClick={() => setEdition({ point: null })}>
            {isPt ? '+ Novo ponto de obra' : '+ Nouveau point de chantier'}
          </button>
        )}
      </div>

      {!contexte.pointsDisponibles && <div className="v5-al warn">{messageErreurOutillage('migration_points', isPt)}</div>}

      {edition && (
        <FormulairePoint
          key={edition.point?.id ?? 'nouveau'} point={edition.point} isPt={isPt} envoyer={envoyer}
          onFini={(enregistre) => {
            setEdition(null)
            if (enregistre) void recharger()
          }}
        />
      )}

      {contexte.pointsDisponibles && contexte.points.length === 0 && !edition && (
        <div className="v5-card" style={{ fontSize: 13, color: GRIS }}>
          {isPt
            ? 'Nenhum ponto de obra. Crie os locais onde guarda material (outro armazém, um estaleiro, um ponto de apoio) com o nome e a morada que quiser: aparecem na lista das localizações.'
            : 'Aucun point de chantier. Créez les lieux où vous rangez du matériel (un autre dépôt, une base, un point d’appui) avec le nom et l’adresse de votre choix : ils apparaissent dans la liste des emplacements.'}
        </div>
      )}

      {contexte.points.map(p => {
        const n = combien({ type: 'point', id: p.id })
        return (
          <div key={p.id} className="v5-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 700 }}><span aria-hidden="true">📍 </span>{p.nom}</div>
                {p.adresse && <div style={{ fontSize: 12, color: GRIS }}>{p.adresse}</div>}
              </div>
              <span className="v5-badge v5-badge-gray">{elements(n, isPt)}</span>
            </div>
            <div style={{ marginTop: 8, fontSize: 13 }}>
              {aSupprimer === p.id ? (
                <>
                  <span style={{ marginRight: 6 }}>
                    {isPt
                      ? `Apagar « ${p.nom} »?${n > 0 ? ` ${n === 1 ? 'O elemento que lá está volta' : `Os ${n} elementos que lá estão voltam`} para o Armazém.` : ''}`
                      : `Supprimer « ${p.nom} » ?${n > 0 ? ` ${n === 1 ? 'L’élément qui s’y trouve revient' : `Les ${n} éléments qui s’y trouvent reviennent`} au dépôt.` : ''}`}
                  </span>
                  <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={envoi} onClick={() => { void supprimer(p) }}>{isPt ? 'Sim, apagar' : 'Oui, supprimer'}</button>{' '}
                  <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={() => setASupprimer(null)}>{isPt ? 'Não' : 'Non'}</button>
                </>
              ) : (
                <>
                  <button type="button" className="v5-btn v5-btn-sm" disabled={edition !== null} onClick={() => setEdition({ point: p })}>{isPt ? 'Editar' : 'Modifier'}</button>{' '}
                  <button type="button" className="v5-btn v5-btn-sm" onClick={() => setASupprimer(p.id)}>{isPt ? 'Apagar' : 'Supprimer'}</button>
                </>
              )}
            </div>
          </div>
        )
      })}

      {obrasOccupees.length > 0 && (
        <>
          <div className="v5-st" style={{ margin: 0 }}>{isPt ? 'Obras com material' : 'Chantiers avec du matériel'}</div>
          <div className="v5-card carte-tableau" style={{ padding: 0 }}>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {obrasOccupees.map(l => (
                <li key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: 8, borderBottom: '1px solid #f3f3f3', fontSize: 13 }}>
                  <span><span aria-hidden="true">🏗️ </span>{nomObra(l)}</span>
                  <span className="v5-badge v5-badge-gray">{elements(l.n, isPt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
