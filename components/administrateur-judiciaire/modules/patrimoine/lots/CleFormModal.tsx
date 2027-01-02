'use client'

import { useState } from 'react'
import { STYLE_ENCADRE, entierSaisi } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/LotFormModal'
import { ABSENT_DE_LA_CLE } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/lots-vue'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Champ, Grille } from '@/components/administrateur-judiciaire/ui/FicheBlocs'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { CODE_CLE_GENERALE } from '@/lib/administrateur-judiciaire/db/appels-de-fonds'
import { formatNombre, lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import {
  MESSAGE_CLE_VERROUILLEE,
  codeSuivant,
  lotsAbsentsDeLaCleGenerale,
  phraseLotsAbsentsDeLaCle,
  type CleAvecBase,
  type SaisieCle,
} from '@/lib/administrateur-judiciaire/domain/saisie-cles'
import { trierLotsParNumero, type LotLu } from '@/lib/administrateur-judiciaire/domain/saisie-lots'

/**
 * Saisie ou correction d'une clé de répartition (écran « Lots & copropriétaires » en données réelles, décision du
 * 18/12/2026) : code (figé après création), libellé, base déclarée, tantièmes de chaque lot du syndicat (vide : le lot
 * n'est pas dans la clé). « Reprendre les quotes-parts des parties communes » remplit la grille ; rien n'est écrit avant
 * « Enregistrer ». Clé verrouillée par un appel écrit : grille en lecture, libellé et base déclarée corrigibles. La
 * saisie est validée à l'enregistrement, dans la transaction (db/lots.enregistrerCle) : le verrou y est relu.
 * Avertissements avant l'enregistrement (relecture du 19/12/2026), sans refus : clé 001 où manque un lot du syndicat,
 * total différent de la base déclarée ; l'appel sur cette clé, lui, est refusé (saisie-cles.anomaliesClesDeLAppel).
 * Ce qui ne se corrige pas s'écrit en texte, pas dans un champ désactivé, que rien ne distinguait d'un champ actif
 * (captures du 19/12/2026) : le code d'une clé existante, les tantièmes d'une clé verrouillée.
 */

const LIBELLE_CLE_GENERALE = 'Charges communes générales'

const libelleTantiemes = (numero: string | null): string =>
  numero === null ? 'Tantièmes d’un lot absent de la liste' : `Tantièmes du ${lotDansUnePhrase(numero.trim())}`

/** Tantièmes d'une clé verrouillée, en lecture ; un lot du syndicat hors de la clé : « Absent de la clé ». */
function GrilleEnLecture({ lignes, dansLaCle }: Readonly<{ lignes: readonly { lotId: string; numero: string | null }[]; dansLaCle: ReadonlyMap<string, number> }>) {
  return (
    <div style={{ marginTop: 12 }}>
      <Grille>
        {lignes.map((ligne) => {
          const valeur = dansLaCle.get(ligne.lotId)
          return (
            <Champ
              key={ligne.lotId}
              k={libelleTantiemes(ligne.numero)}
              v={valeur === undefined ? ABSENT_DE_LA_CLE : <span className="mono">{formatNombre(valeur)}</span>}
            />
          )
        })}
      </Grille>
    </div>
  )
}

export interface CleFormModalProps {
  /** Clé à corriger ; null : nouvelle clé. */
  cle: CleAvecBase | null
  verrouillee: boolean
  /** Codes des clés du syndicat (le code proposé les suit). */
  codesPris: readonly string[]
  lotsDuSyndicat: readonly LotLu[]
  onClose: () => void
  /** Rend vrai si l'enregistrement a réussi (la fenêtre se ferme), faux s'il est refusé (elle reste ouverte). */
  onEnregistrer: (saisie: SaisieCle) => Promise<boolean>
}

export function CleFormModal({ cle, verrouillee, codesPris, lotsDuSyndicat, onClose, onEnregistrer }: Readonly<CleFormModalProps>) {
  const codePropose = cle?.code ?? codeSuivant(codesPris)
  // Ordre de la grille : celui de la clé (il départage les arrondis des appels), puis les autres lots par numéro.
  const dansLaCle = new Map(cle?.lots.map((l) => [l.lotId, l.tantiemes]))
  const parNumero = trierLotsParNumero(lotsDuSyndicat)
  const lignes = [
    ...(cle?.lots ?? []).map((l) => ({ lotId: l.lotId, numero: lotsDuSyndicat.find((lot) => lot.id === l.lotId)?.numero ?? null })),
    ...parNumero.filter((lot) => !dansLaCle.has(lot.id)).map((lot) => ({ lotId: lot.id, numero: lot.numero })),
  ]
  const [code, setCode] = useState(codePropose)
  const [libelle, setLibelle] = useState(cle?.libelle ?? (codePropose === CODE_CLE_GENERALE ? LIBELLE_CLE_GENERALE : ''))
  const [base, setBase] = useState(cle?.baseDeclaree ? String(cle.baseDeclaree) : '')
  const [tantiemes, setTantiemes] = useState<Record<string, string>>(() => Object.fromEntries([...dansLaCle].map(([lotId, valeur]) => [lotId, String(valeur)])))
  const [enCours, setEnCours] = useState(false)

  const saisis = lignes.filter((l) => (tantiemes[l.lotId] ?? '').trim() !== '')
  const total = saisis.reduce((somme, l) => somme + entierSaisi(tantiemes[l.lotId]), 0)

  // Lots de la liste laissés vides dans une clé 001 libre ; total différent de la base déclarée saisie.
  const absents = verrouillee
    ? []
    : lotsAbsentsDeLaCleGenerale(
        { code: code.trim(), lots: saisis.map((l) => ({ lotId: l.lotId, tantiemes: 0 })) },
        lotsDuSyndicat,
      )
  const baseSaisie = base.trim() === '' ? null : entierSaisi(base)
  const ecartAvecLaBase = saisis.length > 0 && baseSaisie !== null && !Number.isNaN(baseSaisie) && !Number.isNaN(total) && baseSaisie !== total

  const reprendreQuotesParts = () =>
    setTantiemes(Object.fromEntries(lotsDuSyndicat.filter((lot) => lot.tantiemes?.numerateur > 0).map((lot) => [lot.id, String(lot.tantiemes.numerateur)])))

  const enregistrer = async () => {
    if (enCours) return
    setEnCours(true)
    const reussi = await onEnregistrer({
      code,
      libelle,
      baseDeclaree: base.trim() === '' ? null : entierSaisi(base),
      lots: saisis.map((l) => ({ lotId: l.lotId, tantiemes: entierSaisi(tantiemes[l.lotId]) })),
    })
    if (!reussi) setEnCours(false)
  }

  return (
    <Modal open onClose={onClose} labelledBy="cle-saisie-titre" size="lg">
      <ModalHeader id="cle-saisie-titre" icon="key" title={cle ? `Corriger la clé ${cle.code}` : 'Saisir une clé de répartition'} onClose={onClose} />
      <ModalBody>
        {verrouillee && <Alert kind="info" icon="info" title="Clé verrouillée par un appel écrit">{MESSAGE_CLE_VERROUILLEE}</Alert>}
        <FieldRow>
          {cle ? (
            <div>
              <Champ k="Code" v={cle.code} />
              <p className="field-hint">Le code d’une clé ne se modifie pas.</p>
            </div>
          ) : (
            <Field label="Code" name="cle-code" required hint={'Trois chiffres\u00A0; il ne se modifie plus ensuite.'}>
              <input value={code} inputMode="numeric" autoComplete="off" onChange={(evenement) => setCode(evenement.target.value)} />
            </Field>
          )}
          <Field label="Base déclarée" name="cle-base" hint={'Facultative\u00A0: total de la clé selon l’état de répartition des charges.'}>
            <input value={base} inputMode="numeric" autoComplete="off" onChange={(evenement) => setBase(evenement.target.value)} />
          </Field>
          <Field label="Libellé" name="cle-libelle" required full>
            <input value={libelle} autoComplete="off" onChange={(evenement) => setLibelle(evenement.target.value)} />
          </Field>
        </FieldRow>
        {verrouillee ? (
          <GrilleEnLecture lignes={lignes} dansLaCle={dansLaCle} />
        ) : (
          <>
            <p className="muted" style={{ fontSize: 13, margin: '12px 0 8px' }}>
              Tantièmes de chaque lot dans la clé. Un lot laissé vide n’est pas dans la clé.
            </p>
            {lotsDuSyndicat.length > 0 && (
              <button type="button" className="btn ghost sm" style={{ marginBottom: 12 }} onClick={reprendreQuotesParts}>
                <Icon name="refresh" />
                Reprendre les quotes-parts des parties communes
              </button>
            )}
            {lignes.length === 0 ? (
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                {'Aucun lot enregistré dans ce syndicat\u00A0: saisir les lots d’abord.'}
              </p>
            ) : (
              <FieldRow>
                {lignes.map((ligne) => (
                  <Field key={ligne.lotId} label={libelleTantiemes(ligne.numero)} name={`cle-lot-${ligne.lotId}`}>
                    <input
                      value={tantiemes[ligne.lotId] ?? ''}
                      inputMode="numeric"
                      autoComplete="off"
                      onChange={(evenement) => setTantiemes((avant) => ({ ...avant, [ligne.lotId]: evenement.target.value }))}
                    />
                  </Field>
                ))}
              </FieldRow>
            )}
          </>
        )}
        <p className="mono" style={{ fontSize: 13, margin: '12px 0 0' }}>
          {Number.isNaN(total) ? 'Tantièmes illisibles' : `${saisis.length} lot${saisis.length > 1 ? 's' : ''}, ${formatNombre(total)} tantièmes`}
        </p>
        {absents.length > 0 && saisis.length > 0 && (
          <div style={STYLE_ENCADRE}>
            <Alert kind="warn" icon="alert" title={`${phraseLotsAbsentsDeLaCle(code.trim(), absents)} Un appel sur cette clé est refusé tant qu’un lot du syndicat en est absent.`} />
          </div>
        )}
        {ecartAvecLaBase && (
          <div style={STYLE_ENCADRE}>
            <Alert kind="warn" icon="alert" title={'Total différent de la base déclarée\u00A0: un appel sur cette clé est refusé tant que l’écart n’est pas levé.'} />
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="btn gold" onClick={() => void enregistrer()} disabled={enCours}>
          <Icon name="check" />
          Enregistrer
        </button>
      </ModalFooter>
    </Modal>
  )
}
