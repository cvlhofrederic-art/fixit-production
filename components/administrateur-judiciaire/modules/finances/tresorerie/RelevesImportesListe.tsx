'use client'

import { useState, type RefObject } from 'react'
import { STYLE_INACTIF } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/AnnulationReleveModal'
import { textePourEcran } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import {
  DATE_DEBUT_CONSERVATION_CSV,
  RELEVES_MONTRES,
  type LigneReleveImporte,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'

/**
 * Liste « Relevés importés », en bas du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point
 * #858 · 9, choix A) : les relevés CFONB 120 et camt.053 gardés pour la copropriété, du dernier importé au premier, avec
 * le bouton « Annuler ce relevé » d'un relevé en place et la mention « Annulé le … » d'un relevé annulé. Tableau sur le
 * modèle de « Arrêtés du compte » ; sur téléphone, une fiche par relevé (classe vfx-fiches, étiquette de chaque valeur
 * dans data-label : décision du 26/11/2026, rb-c04 A). Aucune règle ici : le clic est rendu à l'appelant, qui contrôle
 * l'annulation avant d'ouvrir la confirmation.
 * Décision du 02/12/2026 (point 913 · 4, choix A) : « Annuler tout l'import », sous « Annuler ce relevé », sur le premier
 * relevé en place d'un fichier qui en a au moins deux (releves-importes-vue.ts).
 * Retours de la relecture du 02/12/2026 : pendant un constat ou une confirmation, les boutons gardent le focus (dits
 * inactifs par aria-disabled, le clic étant gardé ici) : Chrome retire le focus d'un bouton désactivé, et il n'y revenait
 * plus. Le titre de la liste peut recevoir le focus (tabIndex -1), quand le bouton cliqué a disparu.
 * Sans relevé gardé, rien n'est affiché. Au-delà de dix relevés, les suivants s'affichent sur demande (un fichier CFONB
 * peut porter un relevé par jour).
 * Décision du 02/12/2026 (point #913 · 5, choix A) : un import CSV fait depuis l'écran est gardé et listé ici comme un
 * relevé, avec le même bouton ; le nom de son fichier est dit sous « CSV », sur sa propre ligne, et peut se couper (nom
 * long, fiche du téléphone). La phrase sous le titre le dit ; les CSV importés avant n'ont pas de trace. Réponse du
 * 09/12/2026 du référent métier (point #985 · c1, choix B) : la phrase dit le jour depuis lequel ils sont gardés
 * (DATE_DEBUT_CONSERVATION_CSV, date de mise en ligne de #985).
 */

const STYLE_TITRE = { fontSize: 12, fontWeight: 700, color: 'var(--navy-300)', margin: '0 0 6px', textTransform: 'uppercase' } as const
const STYLE_MONTANT = { textAlign: 'right', whiteSpace: 'nowrap' } as const
/** « Annuler ce relevé » tient sur une ligne, dans le tableau comme dans la fiche du téléphone. */
const STYLE_BOUTON = { whiteSpace: 'nowrap' } as const
const STYLE_BOUTON_EN_PAUSE = { ...STYLE_BOUTON, ...STYLE_INACTIF } as const
/** Les deux boutons d'un relevé, l'un sous l'autre, à la même largeur : la colonne et la fiche du téléphone ne s'élargissent pas. */
const STYLE_BOUTONS = { display: 'inline-flex', flexDirection: 'column', alignItems: 'stretch', gap: 6 } as const
/** Relevé annulé : ligne en gris, comme les textes secondaires voisins. */
const STYLE_ANNULE = { color: 'var(--navy-300)' } as const
/** Deux lignes d'une cellule (état et motif, format et fichier) : la seconde en petit, comme le motif d'une annulation. */
const STYLE_LIGNE = { display: 'block' } as const
const STYLE_SOUS_LIGNE = { display: 'block', fontSize: 11 } as const
/** Nom du fichier d'un import CSV : il peut se couper n'importe où, un nom long n'élargit pas la colonne. */
const STYLE_FICHIER = { ...STYLE_SOUS_LIGNE, overflowWrap: 'anywhere' } as const

const COLONNES = ['Compte', 'Période', 'Format', 'Lignes', 'Ancien solde', 'Nouveau solde', 'Importé le', 'État'] as const
const A_DROITE: ReadonlySet<string> = new Set(['Lignes', 'Ancien solde', 'Nouveau solde'])

export interface RelevesImportesListeProps {
  /** Relevés gardés de la copropriété, dans l'ordre de l'affichage (lignesRelevesImportes). */
  lignes: readonly LigneReleveImporte[]
  /** Vrai pendant un import : les boutons sont désactivés. */
  occupe: boolean
  /** Vrai pendant un constat ou une confirmation : les boutons sont dits inactifs et un clic n'y fait rien. */
  enPause: boolean
  /** Titre de la liste, pour lui donner le focus. */
  refTitre?: RefObject<HTMLHeadingElement | null>
  onAnnuler: (ligne: LigneReleveImporte) => void
  onAnnulerImport: (importId: string) => void
}

/** Boutons d'un relevé en place : « Annuler ce relevé » et, s'il y a lieu, « Annuler tout l'import ». */
function BoutonsReleve({
  ligne,
  occupe,
  enPause,
  onAnnuler,
  onAnnulerImport,
}: Readonly<Omit<RelevesImportesListeProps, 'lignes' | 'refTitre'> & { ligne: LigneReleveImporte }>) {
  const { importEntier } = ligne,
    etat = { type: 'button', className: 'btn sm', style: enPause ? STYLE_BOUTON_EN_PAUSE : STYLE_BOUTON, disabled: occupe, 'aria-disabled': enPause } as const,
    siLibre = (agir: () => void) => () => {
      if (!enPause) agir()
    },
    annuler = (
      <button {...etat} aria-label={ligne.nomBouton} onClick={siLibre(() => onAnnuler(ligne))}>
        <Icon name="ban" />
        Annuler ce relevé
      </button>
    )
  if (!importEntier) return annuler
  return (
    <span style={STYLE_BOUTONS}>
      {annuler}
      <button {...etat} aria-label={importEntier.nomBouton} onClick={siLibre(() => onAnnulerImport(importEntier.importId))}>
        <Icon name="ban" />
        Annuler tout l’import
      </button>
    </span>
  )
}

export function RelevesImportesListe({ lignes, occupe, enPause, refTitre, onAnnuler, onAnnulerImport }: Readonly<RelevesImportesListeProps>) {
  const [toutMontrer, setToutMontrer] = useState(false)
  if (lignes.length === 0) return null
  const montrees = toutMontrer ? lignes : lignes.slice(0, RELEVES_MONTRES)
  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <h4 ref={refTitre} tabIndex={-1} style={STYLE_TITRE}>{`Relevés importés (${lignes.length})`}</h4>
      <p className="muted" style={{ fontSize: 12.5, margin: '0 0 10px' }}>
        Relevés CFONB 120, camt.053 et CSV gardés pour cette copropriété, du dernier importé au premier. Un CSV importé avant
        le {dateIsoVersFr(DATE_DEBUT_CONSERVATION_CSV)} n’a pas été gardé : il n’apparaît pas ici.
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
                  {ligne.fichier ? (
                    <span>
                      <span style={STYLE_LIGNE}>{ligne.format}</span>
                      <span style={STYLE_FICHIER}>{ligne.fichier}</span>
                    </span>
                  ) : (
                    ligne.format
                  )}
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
                      <span style={STYLE_LIGNE}>{`Annulé le ${ligne.annulation.le}`}</span>
                      <span style={STYLE_SOUS_LIGNE}>{ligne.annulation.motif}</span>
                    </span>
                  ) : (
                    <BoutonsReleve ligne={ligne} occupe={occupe} enPause={enPause} onAnnuler={onAnnuler} onAnnulerImport={onAnnulerImport} />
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
