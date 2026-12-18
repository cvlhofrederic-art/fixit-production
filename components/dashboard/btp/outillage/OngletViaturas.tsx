'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { groupeDe, type ContexteOutillage, type OutilEcran } from '@/lib/btp/outillage-regles'
import { contenuDe, emplacementDe, valeurChoix } from '@/lib/btp/outillage-emplacements'
import type { EnvoyerOutillage } from './useOutillage'
import { BarreDeplacement, nomEmplacement, ouEst, useParId } from './emplacements'
import { FormulaireElement, brouillonNeuf } from './FormulaireElement'
import { BadgeMention } from './OngletRepertoire'
import { libelleGroupe, libellesMembres, messageErreurOutillage } from './textes'

// Onglet « Viaturas » (gestion, 28/11/2026) : les véhicules de la société, séparés des ferramentas. Pour chacun : où il
// est, son état, sa dernière vérification, et les ferramentas rangées dedans (elles le suivent : sur une obra, son
// encarregado les vérifie le vendredi avec lui). Charger une ferramenta dans la viatura, en sortir une sélection (vers
// l'armazém, une obra, un ponto de obra ou une autre viatura). Une viatura retirée laisse ses ferramentas là où elle était.
// Son responsable (29/11/2026) : la fiche employé choisie dans le formulaire, affichée sur la carte.

const GRIS = '#555'

interface Props {
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
}

function CarteViatura({ v, contexte, isPt, envoyer, recharger, onModifier, editionOuverte }: Readonly<Props & {
  v: OutilEcran
  onModifier: () => void
  editionOuverte: boolean
}>) {
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set())
  const [aCharger, setACharger] = useState('')
  const [aRetirer, setARetirer] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const parId = useParId(contexte.outils)
  const contenu = useMemo(() => contenuDe(contexte.outils, v.id).sort((a, b) => a.nom.localeCompare(b.nom, 'pt')), [contexte.outils, v.id])
  // Ce qu'on peut y charger : les ferramentas qui n'y sont pas déjà.
  const chargeables = useMemo(() => contexte.outils.filter(o => o.type === 'outil' && o.viaturaId !== v.id)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'pt')), [contexte.outils, v.id])
  const ou = nomEmplacement(emplacementDe(v), contexte, isPt, parId)
  let responsable = isPt ? 'ninguém' : 'personne'
  if (v.responsableId) responsable = libellesMembres(contexte.membres ?? [], isPt).get(v.responsableId) ?? (isPt ? 'colaborador já não ativo' : 'employé qui n’est plus actif')
  const selectionnes = contenu.filter(o => selection.has(o.id)).map(o => o.id)

  const basculer = (id: string) => setSelection(s => {
    const suite = new Set(s)
    if (suite.has(id)) suite.delete(id)
    else suite.add(id)
    return suite
  })

  async function charger() {
    const outil = chargeables.find(o => o.id === aCharger)
    if (!outil || envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'deplacer', ids: [outil.id], chantierId: null, pointId: null, viaturaId: v.id })
    setEnvoi(false)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${outil.nom} » carregada em « ${v.nom} ».` : `« ${outil.nom} » chargé dans « ${v.nom} ».`)
    setACharger('')
    await recharger()
  }

  async function retirer() {
    if (envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'retirer', id: v.id })
    setEnvoi(false)
    setARetirer(false)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${v.nom} » retirada do inventário.` : `« ${v.nom} » retiré du répertoire.`)
    await recharger()
  }

  let avertissementRetrait = ''
  if (contenu.length === 1) {
    avertissementRetrait = isPt ? ` A ferramenta que está nela fica em « ${ou} ».` : ` L’outil qu’il contient reste à « ${ou} ».`
  } else if (contenu.length > 1) {
    avertissementRetrait = isPt
      ? ` As ${contenu.length} ferramentas que estão nela ficam em « ${ou} ».`
      : ` Les ${contenu.length} outils qu’il contient restent à « ${ou} ».`
  }

  return (
    <div className="v5-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 700 }}>
            <span aria-hidden="true">🚐 </span>{v.nom}
            {v.reference && <span style={{ color: GRIS, fontWeight: 400 }}>{` · ${v.reference}`}</span>}
            {v.etat === 'en_panne' && <span className="v5-badge v5-badge-red" style={{ marginLeft: 6 }}>{isPt ? 'Avariada' : 'En panne'}</span>}
          </div>
          <div style={{ fontSize: 13, color: GRIS }}>{isPt ? `Localização: ${ouEst(v, contexte, isPt, parId)}` : `Emplacement : ${ouEst(v, contexte, isPt, parId)}`}</div>
          <div style={{ fontSize: 13, color: GRIS }}>{isPt ? `Responsável: ${responsable}` : `Responsable : ${responsable}`}</div>
          {v.notes && <div style={{ fontSize: 12, color: GRIS }}>{v.notes}</div>}
        </div>
        <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
          <BadgeMention outilId={v.id} verifications={contexte.verifications} isPt={isPt} />
          {aRetirer ? (
            <div style={{ fontSize: 13, textAlign: 'right' }}>
              <span>{isPt ? `Retirar esta viatura?${avertissementRetrait}` : `Retirer ce véhicule ?${avertissementRetrait}`}</span>{' '}
              <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={envoi} onClick={() => { void retirer() }}>{isPt ? 'Sim' : 'Oui'}</button>{' '}
              <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={() => setARetirer(false)}>{isPt ? 'Não' : 'Non'}</button>
            </div>
          ) : (
            <div>
              <button type="button" className="v5-btn v5-btn-sm" disabled={editionOuverte} onClick={onModifier}>{isPt ? 'Editar' : 'Modifier'}</button>{' '}
              <button type="button" className="v5-btn v5-btn-sm" onClick={() => setARetirer(true)}>{isPt ? 'Retirar' : 'Retirer'}</button>
            </div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 10, borderTop: '1px solid #eee', paddingTop: 8 }}>
        {!contexte.pointsDisponibles ? (
          <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>{messageErreurOutillage('migration_points', isPt)}</p>
        ) : (
          <>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              {isPt ? `Ferramentas nesta viatura (${contenu.length})` : `Outils dans ce véhicule (${contenu.length})`}
            </div>
            {contenu.length === 0 && (
              <p style={{ fontSize: 13, color: GRIS, margin: '0 0 6px' }}>{isPt ? 'Nenhuma ferramenta nesta viatura.' : 'Aucun outil dans ce véhicule.'}</p>
            )}
            {contenu.length > 0 && (
              <ul style={{ listStyle: 'none', margin: '0 0 6px', padding: 0, display: 'grid', gap: 4 }}>
                <li style={{ fontSize: 12, color: GRIS }}>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="checkbox" checked={selectionnes.length === contenu.length}
                      onChange={() => setSelection(selectionnes.length === contenu.length ? new Set() : new Set(contenu.map(o => o.id)))}
                    />
                    {isPt ? 'Selecionar todas (para descarregar)' : 'Tout sélectionner (pour décharger)'}
                  </label>
                </li>
                {contenu.map(o => (
                  <li key={o.id} style={{ fontSize: 13 }}>
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input type="checkbox" checked={selection.has(o.id)} onChange={() => basculer(o.id)} />
                      <span>
                        {o.nom}{o.quantite > 1 ? ` × ${o.quantite}` : ''}
                        <span style={{ color: GRIS }}>{` · ${libelleGroupe(groupeDe(o), isPt)}`}</span>
                        {o.etat === 'en_panne' && <span className="v5-badge v5-badge-red" style={{ marginLeft: 6 }}>{isPt ? 'Avariada' : 'En panne'}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <BarreDeplacement
              ids={selectionnes} contexte={contexte} isPt={isPt} envoyer={envoyer} exclure={v.id}
              onFait={() => { setSelection(new Set()); void recharger() }} onAnnuler={() => setSelection(new Set())}
            />
            {chargeables.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
                <select className="v5-filter-sel" value={aCharger} onChange={e => setACharger(e.target.value)} aria-label={isPt ? `Ferramenta a carregar em ${v.nom}` : `Outil à charger dans ${v.nom}`}>
                  <option value="">{isPt ? 'Carregar uma ferramenta…' : 'Charger un outil…'}</option>
                  {chargeables.map(o => <option key={o.id} value={o.id}>{`${o.nom} (${ouEst(o, contexte, isPt, parId)})`}</option>)}
                </select>
                <button type="button" className="v5-btn v5-btn-sm" disabled={!aCharger || envoi} onClick={() => { void charger() }}>{isPt ? 'Carregar' : 'Charger'}</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function OngletViaturas({ contexte, isPt, envoyer, recharger }: Readonly<Props>) {
  const [edition, setEdition] = useState<{ element: OutilEcran | null } | null>(null)
  const viaturas = useMemo(() => contexte.outils.filter(o => o.type === 'vehicule').sort((a, b) => a.nom.localeCompare(b.nom, 'pt')), [contexte.outils])

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, color: GRIS, flex: '1 1 240px' }}>
          {isPt
            ? 'Cada viatura pode levar ferramentas: seguem a viatura e são verificadas à sexta-feira na obra onde ela está.'
            : 'Chaque véhicule peut transporter des outils : ils le suivent et sont vérifiés le vendredi sur le chantier où il se trouve.'}
        </span>
        <button type="button" className="v5-btn v5-btn-p" disabled={edition !== null} onClick={() => setEdition({ element: null })}>
          {isPt ? '+ Adicionar viatura' : '+ Ajouter un véhicule'}
        </button>
      </div>

      {edition && (
        <FormulaireElement
          key={edition.element?.id ?? 'nouvelle'} type="vehicule" element={edition.element} initial={brouillonNeuf(valeurChoix({ type: 'depot' }))}
          contexte={contexte} isPt={isPt} envoyer={envoyer}
          onFini={(enregistre) => {
            setEdition(null)
            if (enregistre) void recharger()
          }}
        />
      )}

      {viaturas.length === 0 && !edition && (
        <div className="v5-card" style={{ fontSize: 13, color: GRIS }}>
          {isPt ? 'Nenhuma viatura registada. Adicione as carrinhas e camiões da empresa.' : 'Aucun véhicule enregistré. Ajoutez les camionnettes et camions de la société.'}
        </div>
      )}

      {viaturas.map(v => (
        <CarteViatura
          key={v.id} v={v} contexte={contexte} isPt={isPt} envoyer={envoyer} recharger={recharger}
          editionOuverte={edition !== null} onModifier={() => setEdition({ element: v })}
        />
      ))}
    </div>
  )
}
