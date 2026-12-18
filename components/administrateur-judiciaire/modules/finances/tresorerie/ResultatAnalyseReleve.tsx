'use client'

import type { Dispatch, SetStateAction } from 'react'
import {
  LIBELLES_FORMAT_RELEVE,
  MARCHES_A_SUIVRE_RELEVE_A_VERIFIER,
  PILL_CONFIANCE_RAPPROCHEMENT,
  textePourEcran,
  texteBlocage,
  type AnalyseReleve,
  type LimiteEmpreintes,
  type ReleveLu,
  type SelectionsImputation,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/analyse-releve'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { DataTable } from '@/components/administrateur-judiciaire/ui/DataTable'
import { Pill } from '@/components/administrateur-judiciaire/ui/Pill'
import { dateIsoVersFr } from '@/lib/administrateur-judiciaire/domain/dates'
import type { PersonneCopropriete } from '@/lib/administrateur-judiciaire/domain/fiche-360'
import { formatEurosCentimes, libelleLot } from '@/lib/administrateur-judiciaire/domain/format'

/**
 * Résultat de l'analyse d'un relevé (panneau « Importer un relevé ») : lignes non lues, doublons écartés, lignes
 * retenues avec le copropriétaire proposé (rendu déplacé tel quel de TresorerieModule.tsx) ; pour un relevé CFONB 120
 * ou camt.053 (mémo de branchement du 20/11/2026), en plus : format lu, relevés lus avec leurs soldes, blocage de
 * l'import et toutes les erreurs du fichier (un relevé refusé reste lisible en entier), avertissements.
 * Décision du 26/11/2026 du référent métier (PR 799, point 10 B) : un relevé déjà importé sur le compte lors d'un import
 * précédent est reconnu ; un bandeau sur le modèle de « Import bloqué » le dit, un message par relevé, avec la date de
 * cet import, et sa ligne de « Relevés lus » porte « Déjà importé ». L'ancien bandeau « non reconnu » ne reste que pour
 * un compte qui porte des lignes sans relevé gardé (CSV, import antérieur), avec un texte qui dit cette limite.
 * Retours de la relecture du 27/11/2026 : le message d'un relevé déjà importé dit sur quel compte (un autre compte de la
 * copropriété peut porter le même IBAN) ; un relevé de même identifiant qu'un relevé gardé, mais de contenu différent, a
 * son bandeau (« Relevé non repris, à vérifier ») et sa pastille : ce n'est pas un relevé déjà importé ; le bandeau des
 * lignes sans relevé gardé dit si elles sont de ce compte, non rattachées à un compte, ou les deux.
 * Réponses du référent métier du 28/11/2026 : point #858 · 2 A, le bandeau « Relevé non repris, à vérifier » dit quoi faire
 * après ses messages (une marche à suivre par motif : même identifiant, ou même période pour un relevé sans identifiant
 * commun, comme un CFONB 120) ; point #858 · 6 A, le bandeau des lignes sans relevé gardé ne s'affiche que si une de ces
 * lignes est datée dans la période d'un relevé analysé (analyse-releve.ts, `limiteEmpreintes`).
 * Retour de la relecture du 28/11/2026 : un relevé de même période ou de même identifiant qu'un relevé placé plus haut dans
 * le même fichier, mais d'un autre contenu, a le même bandeau et la même pastille « Non repris, à vérifier » ; « Déjà dans
 * le fichier » ne désigne plus que le même relevé répété.
 * Réponses du référent métier du 01/12/2026, sans élément d'écran nouveau ni texte changé (analyse-releve.ts,
 * `limiteEmpreintes`) : q858-07 B (#858 · 7 de la page du 01/12), le bandeau des lignes sans relevé gardé ne s'affiche que
 * pour la période des relevés nouveaux du fichier, ceux qui seront importés ; q858-08 C (#858 · 8 de la même page), il
 * s'affiche aussi pour les lignes des autres fiches du même IBAN, actives ou clôturées, dites « de ce compte » comme celles
 * de la fiche choisie.
 * Décision du 02/12/2026 (q858b-04, #858 · b4, choix B) : ce bandeau est masqué quand aucune ligne ne sera écrite.
 */

const STYLE_DISCRET = { fontSize: 11, color: 'var(--navy-300)' } as const
/** Un message par ligne dans un bandeau (texte du domaine, gardé en entier). */
const STYLE_LIGNE = { display: 'block' } as const

const enLignes = (textes: readonly string[]) =>
  textes.map((texte, index) => (
    // Clé avec l'index : deux relevés refusés peuvent donner le même message.
    <span key={`${index}-${texte}`} style={STYLE_LIGNE}>
      {textePourEcran(texte)}
    </span>
  ))

/** « Relevé déjà importé », « 2 relevés déjà importés ». */
const titreDejaImportes = (nombre: number): string => (nombre > 1 ? `${nombre} relevés déjà importés` : 'Relevé déjà importé')

/** « Relevé non repris, à vérifier », « 2 relevés non repris, à vérifier ». */
const titreAVerifier = (nombre: number): string => (nombre > 1 ? `${nombre} relevés non repris, à vérifier` : 'Relevé non repris, à vérifier')

/** Lignes sans relevé gardé, telles que le bandeau les nomme. */
const LIGNES_SANS_RELEVE: Record<LimiteEmpreintes, string> = {
  compte: 'Des lignes de ce compte',
  non_rattachees: 'Des lignes non rattachées à un compte',
  compte_et_non_rattachees: 'Des lignes de ce compte et des lignes non rattachées à un compte',
}

/**
 * Bandeaux de la lecture du fichier : blocage et erreurs, relevés déjà importés, relevés à vérifier, lignes non lues d'un
 * CSV, avertissements, limite.
 */
function BandeauxLecture({ analyse }: Readonly<{ analyse: AnalyseReleve }>) {
  const structure = analyse.format !== 'csv'
  const pluriel = (nombre: number) => (nombre > 1 ? 's' : '')
  return (
    <>
      {analyse.blocage && (
        <Alert kind="rust" icon="alert" title="Import bloqué">
          <span style={STYLE_LIGNE}>{texteBlocage(analyse.blocage)}</span>
          {structure && enLignes(analyse.erreurs)}
        </Alert>
      )}
      {analyse.relevesDejaImportes.length > 0 && (
        <Alert kind="rust" icon="alert" title={titreDejaImportes(analyse.relevesDejaImportes.length)}>
          {enLignes(analyse.relevesDejaImportes)}
          {analyse.relevesAImporter.length === 0 && analyse.relevesAVerifier.length === 0 && (
            <span style={STYLE_LIGNE}>Rien à importer : tous les relevés de ce fichier sont déjà enregistrés.</span>
          )}
        </Alert>
      )}
      {analyse.relevesAVerifier.length > 0 && (
        <Alert kind="rust" icon="alert" title={titreAVerifier(analyse.relevesAVerifier.length)}>
          {enLignes(analyse.relevesAVerifier)}
          {enLignes(analyse.motifsAVerifier.map((motif) => MARCHES_A_SUIVRE_RELEVE_A_VERIFIER[motif]))}
        </Alert>
      )}
      {!structure && analyse.erreurs.length > 0 && (
        <Alert
          kind="warn"
          icon="alert"
          title={`${analyse.erreurs.length} ligne${pluriel(analyse.erreurs.length)} non lue${pluriel(analyse.erreurs.length)}`}
        >
          {analyse.erreurs.slice(0, 5).join(' · ')}
        </Alert>
      )}
      {analyse.avertissements.length > 0 && (
        <Alert kind="warn" icon="alert" title={`${analyse.avertissements.length} avertissement${pluriel(analyse.avertissements.length)}`}>
          {enLignes(analyse.avertissements)}
        </Alert>
      )}
      {analyse.limiteEmpreintes && (
        <Alert kind="" icon="info" title="Lignes enregistrées sans relevé gardé">
          {LIGNES_SANS_RELEVE[analyse.limiteEmpreintes]} viennent d’un CSV ou d’un import fait avant que les relevés soient
          gardés : un relevé qui les contient n’est pas reconnu. Vérifier la période avant d’importer : un relevé importé deux
          fois compterait deux fois dans le solde du compte.
        </Alert>
      )}
    </>
  )
}

/** Pastille de l'état d'un relevé lu. */
const PILL_ETAT_RELEVE: Record<ReleveLu['etat'], { kind: string; label: string }> = {
  nouveau: { kind: 'sage', label: 'Contrôlé' },
  deja_importe: { kind: 'amber', label: 'Déjà dans le fichier' },
  importe_avant: { kind: 'amber', label: 'Déjà importé' },
  a_verifier: { kind: 'amber', label: 'Non repris, à vérifier' },
}

/**
 * Relevés lus d'un fichier CFONB 120 ou camt.053, dans l'ordre du fichier ; sur téléphone, une fiche par relevé, les valeurs
 * les unes sous les autres (rb-c04 A : classe vfx-fiches, étiquette de chaque valeur dans data-label).
 */
function TableauRelevesLus({ releves }: Readonly<{ releves: readonly ReleveLu[] }>) {
  return (
    <div className="tbl-wrap" style={{ marginBottom: 12 }}>
      <table className="tbl vfx-fiches" aria-label="Relevés lus" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">Relevé</th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Ancien solde
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Nouveau solde
            </th>
            <th role="columnheader" style={{ textAlign: 'right' }}>
              Mouvements
            </th>
            <th role="columnheader">État</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {releves.map((releve) => (
            <tr key={releve.rang} role="row">
              <td role="cell" data-label="Relevé">{releve.designation}</td>
              <td role="cell" className="num-cell" style={{ textAlign: 'right', whiteSpace: 'nowrap' }} data-label="Ancien solde">
                {releve.ancienSolde}
              </td>
              <td role="cell" className="num-cell" style={{ textAlign: 'right', whiteSpace: 'nowrap' }} data-label="Nouveau solde">
                {releve.nouveauSolde}
              </td>
              <td role="cell" className="num-cell" style={{ textAlign: 'right' }} data-label="Mouvements">
                {releve.mouvements}
              </td>
              <td role="cell" className="vfx-etat-releve" data-label="État">
                <Pill kind={PILL_ETAT_RELEVE[releve.etat].kind} noDot>
                  {PILL_ETAT_RELEVE[releve.etat].label}
                </Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export interface ResultatAnalyseReleveProps {
  analyse: AnalyseReleve
  personnes: readonly PersonneCopropriete[]
  selections: SelectionsImputation
  setSelections: Dispatch<SetStateAction<SelectionsImputation>>
}

/** Ligne retenue du tableau : proposition d'imputation et son rang. */
type LigneRetenue = AnalyseReleve['rapprochements'][number] & { i: number }

interface CelluleCoproprietaireProps {
  ligne: LigneRetenue
  personnes: readonly PersonneCopropriete[]
  selections: SelectionsImputation
  setSelections: Dispatch<SetStateAction<SelectionsImputation>>
}

/** Copropriétaire à imputer (encaissement) ; « débit » pour une sortie. */
function CelluleCoproprietaire({ ligne, personnes, selections, setSelections }: Readonly<CelluleCoproprietaireProps>) {
  if (ligne.ligne.montant <= 0)
    return (
      <span
        style={{
          color: 'var(--navy-300)',
          fontSize: 12,
        }}
      >
        débit
      </span>
    )
  const choisie = personnes.find((personne) => personne.id === selections[ligne.i])
  return (
    <>
      <select
        aria-label={`Copropriétaire ligne ${ligne.i + 1}`}
        value={selections[ligne.i] || ''}
        onChange={(evenement) =>
          setSelections((precedentes) => ({
            ...precedentes,
            [ligne.i]: evenement.target.value,
          }))
        }
      >
        <option value="">Ne pas imputer</option>
        {personnes.map((personne) => (
          <option value={personne.id} key={personne.id}>
            {personne.nom}
            {' · '}
            {personne.lot}
            {' · '}
            {formatEurosCentimes(personne.solde)}
          </option>
        ))}
      </select>
      {choisie && (
        <span className="vfx-copro-choisi" data-testid={`copro-choisi-ligne-${ligne.i + 1}`}>
          {`${libelleLot(choisie.lot)} · Solde : ${formatEurosCentimes(choisie.solde)}`}
        </span>
      )}
    </>
  )
}

/** Confiance et motif de l'imputation proposée. */
function CelluleImputationProposee({ ligne }: Readonly<{ ligne: LigneRetenue }>) {
  if (!ligne.confiance) return <span style={STYLE_DISCRET}>{ligne.motif}</span>
  return (
    <span className="vfx-fiche-valeur">
      <Pill kind={PILL_CONFIANCE_RAPPROCHEMENT[ligne.confiance].kind} noDot>
        {PILL_CONFIANCE_RAPPROCHEMENT[ligne.confiance].label}
      </Pill>{' '}
      <span style={STYLE_DISCRET}>{ligne.motif}</span>
    </span>
  )
}

/** Lignes retenues avec le copropriétaire proposé ; sur téléphone, une fiche par ligne (DataTable, prop fiches). */
function TableauLignesRetenues({ analyse, personnes, selections, setSelections }: Readonly<ResultatAnalyseReleveProps>) {
  return (
    <DataTable
      fiches="Lignes retenues du relevé"
      rowKey="i"
      columns={[
        {
          h: 'Date',
          render: (ligne) => <span className="mono">{dateIsoVersFr(ligne.ligne.date)}</span>,
        },
        {
          h: 'Libellé',
          render: (ligne) => ligne.ligne.libelle,
        },
        {
          h: 'Montant',
          render: (ligne) => (
            <span className="mono" style={{ color: ligne.ligne.montant < 0 ? 'var(--rust-500)' : 'var(--sage-600, inherit)' }}>
              {formatEurosCentimes(ligne.ligne.montant)}
            </span>
          ),
        },
        {
          h: 'Copropriétaire',
          pleineLargeur: true,
          render: (ligne) => <CelluleCoproprietaire ligne={ligne} personnes={personnes} selections={selections} setSelections={setSelections} />,
        },
        {
          // Imputation proposée à un copropriétaire : « Rapprochement » désigne le rapprochement bancaire (rb-19 A, décision du 26/11/2026).
          h: 'Imputation proposée',
          pleineLargeur: true,
          render: (ligne) => <CelluleImputationProposee ligne={ligne} />,
        },
      ]}
      rows={analyse.rapprochements.map((rapprochement, index): LigneRetenue => ({ ...rapprochement, i: index }))}
    />
  )
}

export function ResultatAnalyseReleve(props: Readonly<ResultatAnalyseReleveProps>) {
  const { analyse } = props
  const s = analyse.doublons.length > 1 ? 's' : ''
  return (
    <>
      <p className="muted" style={{ fontSize: 12, margin: '0 0 10px' }}>
        Format lu : {LIBELLES_FORMAT_RELEVE[analyse.format]}
      </p>
      <BandeauxLecture analyse={analyse} />
      {analyse.releves.length > 0 && <TableauRelevesLus releves={analyse.releves} />}
      {analyse.doublons.length > 0 && (
        <Alert kind="info" icon="history" title={`${analyse.doublons.length} doublon${s} déjà importé${s}, écarté${s}`}>
          {analyse.doublons.map((ligne) => `${dateIsoVersFr(ligne.date)} ${ligne.libelle}`).join(' · ')}
        </Alert>
      )}
      {analyse.retenues.length > 0 && <TableauLignesRetenues {...props} />}
    </>
  )
}
