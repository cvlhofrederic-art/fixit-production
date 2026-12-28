'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { useActionsOutillage, type EnvoyerOutillage } from '@/hooks/dashboard/useOutillage'
import { useParId } from '@/hooks/dashboard/useInventaireOutillage'
import type { ContexteOutillage } from '@/lib/btp/outillage-regles'
import { DEPOT, LIMITES_POINT, type PointOutillage } from '@/lib/btp/outillage-emplacements'
import { nomDepot, nombreA, obrasOccupees, saisieDuPoint } from '@/lib/btp/outillage-ecran'
import { messageErreurOutillage, retourAuDepot } from '@/lib/btp/outillage-textes'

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

function FormulairePoint({ point, isPt, envoyer, recharger, onFini }: Readonly<{
  point: PointOutillage | null
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
  onFini: () => void
}>) {
  const [nom, setNom] = useState(point?.nom ?? '')
  const [adresse, setAdresse] = useState(point?.adresse ?? '')
  const { envoi, enregistrerPoint } = useActionsOutillage({ envoyer, recharger })

  async function enregistrer() {
    if (envoi) return
    const saisi = saisieDuPoint(nom, adresse)
    if (!saisi) {
      toast.error(isPt ? 'Indique o nome do ponto de obra.' : 'Indiquez le nom du point de chantier.')
      return
    }
    const resultat = await enregistrerPoint(point, saisi)
    if (!resultat) return
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${saisi.nom} » guardado.` : `« ${saisi.nom} » enregistré.`)
    onFini()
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
        <button type="button" className="v5-btn" disabled={envoi} onClick={onFini}>{isPt ? 'Cancelar' : 'Annuler'}</button>
      </div>
    </div>
  )
}

export function OngletLocais({ contexte, isPt, envoyer, recharger }: Readonly<Props>) {
  const [edition, setEdition] = useState<{ point: PointOutillage | null } | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)
  const { envoi, supprimerPoint } = useActionsOutillage({ envoyer, recharger })
  const parId = useParId(contexte.outils)
  const obras = obrasOccupees(contexte, parId)

  async function supprimer(p: PointOutillage) {
    const resultat = await supprimerPoint(p.id)
    if (!resultat) return
    setASupprimer(null)
    if (resultat.ok) toast.success(isPt ? `« ${p.nom} » apagado.` : `« ${p.nom} » supprimé.`)
    else toast.error(messageErreurOutillage(resultat.code, isPt))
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
          <span className="v5-badge v5-badge-gray">{elements(nombreA(DEPOT, contexte.outils, parId), isPt)}</span>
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
          recharger={recharger} onFini={() => setEdition(null)}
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
        const n = nombreA({ type: 'point', id: p.id }, contexte.outils, parId)
        const retour = retourAuDepot(n, isPt)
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
                    {`${isPt ? `Apagar « ${p.nom} »?` : `Supprimer « ${p.nom} » ?`}${retour && ` ${retour}`}`}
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

      {obras.length > 0 && (
        <>
          <div className="v5-st" style={{ margin: 0 }}>{isPt ? 'Obras com material' : 'Chantiers avec du matériel'}</div>
          <div className="v5-card carte-tableau" style={{ padding: 0 }}>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {obras.map(l => (
                <li key={l.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: 8, borderBottom: '1px solid #f3f3f3', fontSize: 13 }}>
                  <span><span aria-hidden="true">🏗️ </span>{l.nom}</span>
                  <span className="v5-badge v5-badge-gray">{elements(l.nombre, isPt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
