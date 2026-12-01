'use client'

import { useState } from 'react'
import { textePourEcran } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import {
  RELEVES_MONTRES,
  type LigneReleveImporte,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'

/**
 * Liste « Relevés importés », en bas du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A) : les relevés CFONB 120 et camt.053 gardés pour la copropriété, du dernier importé au premier, avec
 * le bouton « Annuler ce relevé » d'un relevé en place et la mention « Annulé le … » d'un relevé annulé. Tableau sur le
 * modèle de « Arrêtés du compte » ; sur téléphone, une fiche par relevé (classe vfx-fiches, étiquette de chaque valeur
 * dans data-label : décision du 26/11/2026, rb-c04 A). Aucune règle ici : le clic est rendu à l'appelant, qui contrôle
 * l'annulation avant d'ouvrir la confirmation.
 * Sans relevé gardé, rien n'est affiché. Au-delà de dix relevés, les suivants s'affichent sur demande (un fichier CFONB
 * peut porter un relevé par jour).
 */

const STYLE_TITRE = { fontSize: 12, fontWeight: 700, color: 'var(--navy-300)', margin: '0 0 6px', textTransform: 'uppercase' } as const
const STYLE_MONTANT = { textAlign: 'right', whiteSpace: 'nowrap' } as const
/** « Annuler ce relevé » tient sur une ligne, dans le tableau comme dans la fiche du téléphone. */
const STYLE_BOUTON = { whiteSpace: 'nowrap' } as const
/** Relevé annulé : ligne en gris, comme les textes secondaires voisins. */
const STYLE_ANNULE = { color: 'var(--navy-300)' } as const

const COLONNES = ['Compte', 'Période', 'Format', 'Lignes', 'Ancien solde', 'Nouveau solde', 'Importé le', 'État'] as const
const A_DROITE: ReadonlySet<string> = new Set(['Lignes', 'Ancien solde', 'Nouveau solde'])

export interface RelevesImportesListeProps {
  /** Relevés gardés de la copropriété, dans l'ordre de l'affichage (lignesRelevesImportes). */
  lignes: readonly LigneReleveImporte[]
  /** Vrai pendant un import ou une annulation : les boutons sont inactifs. */
  occupe: boolean
  onAnnuler: (ligne: LigneReleveImporte) => void
}

export function RelevesImportesListe({ lignes, occupe, onAnnuler }: Readonly<RelevesImportesListeProps>) {
  const [toutMontrer, setToutMontrer] = useState(false)
  if (lignes.length === 0) return null
  const montrees = toutMontrer ? lignes : lignes.slice(0, RELEVES_MONTRES)
  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <h4 style={STYLE_TITRE}>{`Relevés importés (${lignes.length})`}</h4>
      <p className="muted" style={{ fontSize: 12.5, margin: '0 0 10px' }}>
        Relevés CFONB 120 et camt.053 gardés pour cette copropriété, du dernier importé au premier. Un import CSV n’est pas
        gardé : il n’apparaît pas ici.
      </p>
      <div className="tbl-wrap">
        <table className="tbl vfx-fiches" aria-label="Relevés importés" role="table">
          <thead role="rowgroup">
            <tr role="row">
              {COLONNES.map((colonne) => (
                <th key={colonne} role="columnheader" style={A_DROITE.has(colonne) ? { textAlign: 'right' } : undefined}>
                  {colonne}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {montrees.map((ligne) => (
              <tr key={ligne.id} role="row" style={ligne.annulation ? STYLE_ANNULE : undefined}>
                <td role="cell" data-label="Compte">
                  {/* « … » et la fin de l'IBAN restent sur la même ligne (joint insécable, comme dans les messages de l'analyse). */}
                  {textePourEcran(ligne.compte)}
                </td>
                <td role="cell" data-label="Période">
                  {ligne.periode}
                </td>
                <td role="cell" data-label="Format">
                  {ligne.format}
                </td>
                <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Lignes">
                  {ligne.lignes}
                </td>
                <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Ancien solde">
                  {ligne.ancienSolde}
                </td>
                <td role="cell" className="num-cell" style={STYLE_MONTANT} data-label="Nouveau solde">
                  {ligne.nouveauSolde}
                </td>
                <td role="cell" className="num-cell" data-label="Importé le">
                  {ligne.importeLe}
                </td>
                <td role="cell" data-label="État">
                  {ligne.annulation ? (
                    <span>
                      <span style={{ display: 'block' }}>{`Annulé le ${ligne.annulation.le}`}</span>
                      <span style={{ display: 'block', fontSize: 11 }}>{ligne.annulation.motif}</span>
                    </span>
                  ) : (
                    <button type="button" className="btn sm" style={STYLE_BOUTON} aria-label={ligne.nomBouton} disabled={occupe} onClick={() => onAnnuler(ligne)}>
                      <Icon name="ban" />
                      Annuler ce relevé
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lignes.length > RELEVES_MONTRES && !toutMontrer && (
        <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => setToutMontrer(true)}>
          {`Voir les ${lignes.length} relevés`}
        </button>
      )}
    </div>
  )
}
