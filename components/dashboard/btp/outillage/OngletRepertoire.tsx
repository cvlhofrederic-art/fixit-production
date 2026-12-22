'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  CATEGORIES_OUTIL, ORDRE_GROUPES, correspondRecherche, groupeDe, parGroupe,
  type CategorieOutil, type ContexteOutillage, type GroupeOutil, type OutilEcran, type VerificationEcran,
} from '@/lib/btp/outillage-regles'
import { emplacementDuChoix } from '@/lib/btp/outillage-emplacements'
import type { EnvoyerOutillage } from './useOutillage'
import { BarreDeplacement, ChoixEmplacement, estA, ouEst, useParId } from './emplacements'
import { FormulaireElement, brouillonNeuf, type Brouillon } from './FormulaireElement'
import { iconeGroupe, jourEtDate, libelleGroupe, messageErreurOutillage } from './textes'

// Onglet « Ferramentas » (gestion) : les outils de la société (les viaturas ont leur onglet depuis le 28/11/2026),
// rangés par catégorie (ferramentas de mão, andaimes…), où ils sont (armazém, obra, ponto de obra ou viatura), leur
// état, et ce qu'en dit la dernière vérification du vendredi. Recherche par nom (sans tenir compte des accents), filtre
// par catégorie et par localização. Sélection de plusieurs outils pour les déslocar d'un coup (vers l'armazém, une
// viatura…). Ajout, modification et retrait : un élément retiré quitte la liste mais reste cité par les vérifications
// passées.

const GRIS = '#555'

/** Ce que dit de cet élément la vérification la plus récente qui le cite (les vérifications arrivent de la plus récente). */
export function derniereMention(outilId: string, verifications: readonly VerificationEcran[]): { vendredi: string; manque: boolean; enPanne: boolean; compte: string } | null {
  for (const v of verifications) {
    const ligne = v.lignes.find(l => l.outilId === outilId)
    // « 3/4 » pour un lot dont une partie seulement manque.
    const compte = ligne && ligne.attendus > 1 && ligne.presents < ligne.attendus ? ` ${ligne.presents}/${ligne.attendus}` : ''
    if (ligne) return { vendredi: v.vendredi, manque: ligne.presents < ligne.attendus, enPanne: ligne.enPanne, compte }
  }
  return null
}

/** Badge de la dernière vérification d'un élément, ou un tiret. */
export function BadgeMention({ outilId, verifications, isPt }: Readonly<{ outilId: string; verifications: readonly VerificationEcran[]; isPt: boolean }>) {
  const mention = derniereMention(outilId, verifications)
  if (mention === null) return <span style={{ color: GRIS }}>—</span>
  let couleur = 'green'
  let texte = isPt ? 'Presente' : 'Présent'
  if (mention.manque) {
    couleur = 'red'
    texte = `${isPt ? 'Em falta' : 'Manquant'}${mention.compte}`
  } else if (mention.enPanne) {
    couleur = 'orange'
    texte = isPt ? 'Avariada' : 'En panne'
  }
  return <span className={`v5-badge v5-badge-${couleur}`}>{`${texte} · ${jourEtDate(mention.vendredi, isPt)}`}</span>
}

interface Props {
  contexte: ContexteOutillage
  isPt: boolean
  envoyer: EnvoyerOutillage
  recharger: () => Promise<void>
}

export function OngletRepertoire({ contexte, isPt, envoyer, recharger }: Readonly<Props>) {
  const [recherche, setRecherche] = useState('')
  const [filtreGroupe, setFiltreGroupe] = useState<'' | GroupeOutil>('')
  const [filtreLieu, setFiltreLieu] = useState('')
  const [edition, setEdition] = useState<{ element: OutilEcran | null; initial?: Brouillon } | null>(null)
  const [aRetirer, setARetirer] = useState<string | null>(null)
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set())
  const [envoi, setEnvoi] = useState(false)

  const parId = useParId(contexte.outils)
  const outils = useMemo(() => contexte.outils.filter(o => o.type === 'outil'), [contexte.outils])
  // Lieu et recherche d'abord (le nombre de chaque catégorie en dépend), puis la catégorie choisie.
  const trouves = useMemo(() => {
    const lieu = filtreLieu ? emplacementDuChoix(filtreLieu) : null
    return outils
      .filter(o => !lieu || estA(o, lieu, parId))
      .filter(o => correspondRecherche(recherche, [o.nom, o.reference, o.notes, libelleGroupe(groupeDe(o), isPt)]))
  }, [outils, filtreLieu, parId, recherche, isPt])
  // Boutons de catégorie : celles qui ont au moins un outil. Une catégorie choisie qui s'est vidée (dernier outil
  // « Sem categoria » classé, dernier andaime retiré) ne filtre plus : l'écran revient à « Tudo ».
  const groupesDuRepertoire = ORDRE_GROUPES.filter(g => g !== 'vehicule' && outils.some(o => groupeDe(o) === g))
  const groupeActif: '' | GroupeOutil = filtreGroupe && groupesDuRepertoire.includes(filtreGroupe) ? filtreGroupe : ''
  const groupes = useMemo(() => parGroupe(trouves.filter(o => !groupeActif || groupeDe(o) === groupeActif)), [trouves, groupeActif])
  const affiches = groupes.flatMap(g => g.outils)
  const nombreDans = (g: GroupeOutil) => trouves.filter(o => groupeDe(o) === g).length
  const sansCategorie = outils.filter(o => groupeDe(o) === 'sans').length
  // La sélection ne garde que des outils encore affichés (un filtre changé les retire).
  const selectionnes = affiches.filter(o => selection.has(o.id)).map(o => o.id)
  const tousCoches = affiches.length > 0 && selectionnes.length === affiches.length

  const basculer = (id: string) => setSelection(s => {
    const suite = new Set(s)
    if (suite.has(id)) suite.delete(id)
    else suite.add(id)
    return suite
  })

  /** Nouvel outil : dans la catégorie et à l'emplacement que montrent les filtres, s'il y en a. */
  function nouveau() {
    const categorie = (CATEGORIES_OUTIL as readonly string[]).includes(groupeActif) ? groupeActif as CategorieOutil : null
    setEdition({ element: null, initial: brouillonNeuf(filtreLieu || undefined, categorie) })
  }

  async function retirer(o: OutilEcran) {
    if (envoi) return
    setEnvoi(true)
    const resultat = await envoyer({ action: 'retirer', id: o.id })
    setEnvoi(false)
    setARetirer(null)
    if (!resultat.ok) {
      toast.error(messageErreurOutillage(resultat.code, isPt))
      return
    }
    toast.success(isPt ? `« ${o.nom} » retirado do inventário.` : `« ${o.nom} » retiré du répertoire.`)
    await recharger()
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="search" className="v5-fi" style={{ flex: '1 1 180px' }} value={recherche} onChange={e => setRecherche(e.target.value)}
          placeholder={isPt ? 'Procurar (nome, categoria, referência)' : 'Rechercher (nom, catégorie, référence)'}
          aria-label={isPt ? 'Procurar nas ferramentas' : 'Rechercher dans les outils'}
        />
        <ChoixEmplacement
          contexte={contexte} isPt={isPt} valeur={filtreLieu} onChange={setFiltreLieu} filtre className="v5-filter-sel"
          ariaLabel={isPt ? 'Filtrar por localização' : 'Filtrer par emplacement'}
        />
        <button type="button" className="v5-btn v5-btn-p" disabled={edition !== null} onClick={nouveau}>
          {isPt ? '+ Adicionar ferramenta' : '+ Ajouter un outil'}
        </button>
      </div>

      {outils.length > 0 && (
        <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <legend className="sr-only">{isPt ? 'Filtrar por categoria' : 'Filtrer par catégorie'}</legend>
          <button type="button" className={`v5-btn v5-btn-sm${groupeActif === '' ? ' v5-btn-p' : ''}`} aria-pressed={groupeActif === ''} onClick={() => setFiltreGroupe('')}>
            {isPt ? `Tudo (${trouves.length})` : `Tout (${trouves.length})`}
          </button>
          {groupesDuRepertoire.map(g => (
            <button
              key={g} type="button" className={`v5-btn v5-btn-sm${groupeActif === g ? ' v5-btn-p' : ''}`} aria-pressed={groupeActif === g}
              onClick={() => setFiltreGroupe(groupeActif === g ? '' : g)}
            >
              <span aria-hidden="true">{iconeGroupe(g)} </span>{`${libelleGroupe(g, isPt)} (${nombreDans(g)})`}
            </button>
          ))}
        </fieldset>
      )}
      {sansCategorie > 0 && (
        <div style={{ fontSize: 12, color: GRIS }}>
          {isPt
            ? `${sansCategorie} ferramenta${sansCategorie > 1 ? 's' : ''} ainda sem categoria: escolha-a em « Editar ».`
            : `${sansCategorie} outil${sansCategorie > 1 ? 's' : ''} encore sans catégorie : choisissez-la dans « Modifier ».`}
        </div>
      )}

      {edition && (
        <FormulaireElement
          key={edition.element?.id ?? 'nouveau'} type="outil" element={edition.element} initial={edition.initial} contexte={contexte} isPt={isPt} envoyer={envoyer}
          onFini={(enregistre) => {
            setEdition(null)
            if (enregistre) void recharger()
          }}
        />
      )}

      <BarreDeplacement
        ids={selectionnes} contexte={contexte} isPt={isPt} envoyer={envoyer}
        onFait={() => { setSelection(new Set()); void recharger() }} onAnnuler={() => setSelection(new Set())}
      />

      {outils.length === 0 && !edition && (
        <div className="v5-card" style={{ fontSize: 13, color: GRIS }}>
          {isPt
            ? 'Ainda não há ferramentas. Adicione as ferramentas da empresa e indique onde estão (numa obra, no armazém, num ponto de obra ou numa viatura): o encarregado de cada obra verifica-as à sexta-feira.'
            : 'Aucun outil pour l’instant. Ajoutez les outils de la société et indiquez où ils sont (sur un chantier, au dépôt, à un point de chantier ou dans un véhicule) : le chef de chaque chantier les vérifie le vendredi.'}
        </div>
      )}

      {affiches.length > 0 && (
        <div className="v5-card carte-tableau" style={{ overflowX: 'auto', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--tv-border, #eee)' }}>
                <th style={{ padding: 8, width: 28 }}>
                  <input
                    type="checkbox" checked={tousCoches} aria-label={isPt ? 'Selecionar todas as ferramentas mostradas' : 'Sélectionner tous les outils affichés'}
                    onChange={() => setSelection(tousCoches ? new Set() : new Set(affiches.map(o => o.id)))}
                  />
                </th>
                <th style={{ padding: 8 }}>{isPt ? 'Ferramenta' : 'Outil'}</th>
                <th style={{ padding: 8 }}>{isPt ? 'Qtd.' : 'Qté'}</th>
                <th style={{ padding: 8 }}>{isPt ? 'Localização' : 'Emplacement'}</th>
                <th style={{ padding: 8 }}>{isPt ? 'Última verificação' : 'Dernière vérification'}</th>
                <th style={{ padding: 8 }}><span className="sr-only">{isPt ? 'Ações' : 'Actions'}</span></th>
              </tr>
            </thead>
            {groupes.map(g => (
              <tbody key={g.groupe}>
                <tr style={{ background: 'var(--tv-bg, #fafafa)', borderBottom: '1px solid var(--tv-border, #eee)' }}>
                  <th colSpan={6} scope="rowgroup" style={{ padding: '6px 8px', textAlign: 'left', fontSize: 12 }}>
                    <span aria-hidden="true">{iconeGroupe(g.groupe)} </span>{libelleGroupe(g.groupe, isPt)}
                    <span style={{ color: GRIS, fontWeight: 400 }}>{` (${g.outils.length})`}</span>
                  </th>
                </tr>
                {g.outils.map(o => (
                  <tr key={o.id} style={{ borderBottom: '1px solid #f3f3f3', background: selection.has(o.id) ? 'var(--tv-primary-bg, #eff6ff)' : undefined }}>
                    <td style={{ padding: 8 }}>
                      <input type="checkbox" checked={selection.has(o.id)} onChange={() => basculer(o.id)} aria-label={isPt ? `Selecionar ${o.nom}` : `Sélectionner ${o.nom}`} />
                    </td>
                    <td style={{ padding: 8 }}>
                      <div style={{ fontWeight: 600 }}><span aria-hidden="true">{iconeGroupe(g.groupe)} </span>{o.nom}</div>
                      {(o.reference || o.etat === 'en_panne') && (
                        <div style={{ fontSize: 12, color: GRIS }}>
                          {o.reference}
                          {o.etat === 'en_panne' && <span className="v5-badge v5-badge-red" style={{ marginLeft: o.reference ? 6 : 0 }}>{isPt ? 'Avariada' : 'En panne'}</span>}
                        </div>
                      )}
                      {o.notes && <div style={{ fontSize: 12, color: GRIS }}>{o.notes}</div>}
                    </td>
                    <td style={{ padding: 8 }}>{o.quantite}</td>
                    <td style={{ padding: 8 }}>{ouEst(o, contexte, isPt, parId)}</td>
                    <td style={{ padding: 8 }}><BadgeMention outilId={o.id} verifications={contexte.verifications} isPt={isPt} /></td>
                    <td style={{ padding: 8, whiteSpace: 'nowrap' }}>
                      {aRetirer === o.id ? (
                        <>
                          <span style={{ marginRight: 6 }}>{isPt ? 'Retirar?' : 'Retirer ?'}</span>
                          <button type="button" className="v5-btn v5-btn-sm v5-btn-d" disabled={envoi} onClick={() => { void retirer(o) }}>{isPt ? 'Sim' : 'Oui'}</button>{' '}
                          <button type="button" className="v5-btn v5-btn-sm" disabled={envoi} onClick={() => setARetirer(null)}>{isPt ? 'Não' : 'Non'}</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="v5-btn v5-btn-sm" disabled={edition !== null} onClick={() => setEdition({ element: o })}>{isPt ? 'Editar' : 'Modifier'}</button>{' '}
                          <button type="button" className="v5-btn v5-btn-sm" onClick={() => setARetirer(o.id)}>{isPt ? 'Retirar' : 'Retirer'}</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {outils.length > 0 && affiches.length === 0 && (
        <div className="v5-card" style={{ fontSize: 13, color: GRIS }}>{isPt ? 'Nenhuma ferramenta corresponde à pesquisa.' : 'Aucun outil ne correspond à la recherche.'}</div>
      )}
    </div>
  )
}
