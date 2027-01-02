'use client'

import { useEffect, useRef, useState } from 'react'
import { STYLE_ENCADRE } from '@/components/administrateur-judiciaire/modules/patrimoine/lots/LotFormModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Field, FieldRow } from '@/components/administrateur-judiciaire/ui/Field'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import { lireCompteDuRattachement, lireIdentitesDuCabinet, type CompteDuRattachement, type SaisieRattachement } from '@/lib/administrateur-judiciaire/db/lots'
import type { IdentiteEnregistree } from '@/lib/administrateur-judiciaire/db/schema'
import { lotDansUnePhrase } from '@/lib/administrateur-judiciaire/domain/format'
import { refusDateAVenir } from '@/lib/administrateur-judiciaire/domain/rattachement-lot'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Rattachement minimal d'un lot sans copropriétaire à une personne déjà enregistrée (écran « Lots & copropriétaires » en
 * données réelles, décision du 18/12/2026) : choix de la personne (recherche par nom), date d'entrée obligatoire. Avant
 * l'enregistrement, la fenêtre dit si le compte que la personne tient déjà dans le syndicat est repris ou si un compte
 * sera créé, avec sa série. Indivision, démembrement et mutation : hors de cette fenêtre. Une date d'entrée postérieure au
 * jour est refusée (relecture du 19/12/2026) ; la fenêtre dit qu'un rattachement ne se corrige pas, et quand il s'annule
 * (décision du 22/12/2026, point 1043 · Q26). Un refus que la fenêtre affiche déjà désactive « Rattacher » : date
 * postérieure au jour, dite dès la saisie sans annonce de compte, ou refus de la lecture du compte. Après un refus à
 * l'enregistrement, la fenêtre relit la base, comme l'écran : elle a pu changer depuis un autre onglet (décisions du
 * 22/12/2026).
 */

const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))
/** Nom affiché d'une personne enregistrée. */
export const nomDe = (identite: Pick<IdentiteEnregistree, 'nom' | 'prenom'>): string => [identite.nom, identite.prenom].filter(Boolean).join(' ')
const sansAccent = (texte: string): string => texte.normalize('NFD').replaceAll(/[\u0300-\u036f]/g, '').toLowerCase()

export interface RattachementModalProps {
  coproprieteId: string
  lot: { id: string; numero: string }
  onClose: () => void
  /** Lecture des personnes impossible : signalée par l'écran (message), jamais avalée. */
  onErreur: (message: string) => void
  /** Rend vrai si le rattachement a réussi (la fenêtre se ferme), faux s'il est refusé (elle reste ouverte). */
  onRattacher: (saisie: SaisieRattachement, nom: string) => Promise<boolean>
}

type CompteAnnonce = { identiteId: string; compte: CompteDuRattachement | null; refus: string | null }

export function RattachementModal({ coproprieteId, lot, onClose, onErreur, onRattacher }: Readonly<RattachementModalProps>) {
  const [identites, setIdentites] = useState<IdentiteEnregistree[] | null>(null)
  const [recherche, setRecherche] = useState('')
  const [identiteId, setIdentiteId] = useState('')
  const [dateEntree, setDateEntree] = useState('')
  const [annonce, setAnnonce] = useState<CompteAnnonce | null>(null)
  const [enCours, setEnCours] = useState(false)
  /** Nombre de relectures demandées : une par refus à l'enregistrement. */
  const [relectures, setRelectures] = useState(0)
  const refAnnuler = useRef<HTMLButtonElement>(null)
  const refRattacher = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let abandonnee = false
    lireIdentitesDuCabinet().then(
      (lues) => {
        if (!abandonnee) setIdentites(lues)
      },
      (erreur: unknown) => {
        if (abandonnee) return
        // Relecture en échec : la liste déjà lue reste, les personnes existent toujours.
        setIdentites((lues) => lues ?? [])
        onErreur(messageErreur(erreur))
      },
    )
    return () => {
      abandonnee = true
    }
    // Lecture à l'ouverture et après un refus seulement : onErreur change à chaque rendu de l'écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relectures])

  useEffect(() => {
    if (!identiteId) return
    let abandonnee = false
    lireCompteDuRattachement(coproprieteId, lot.id, identiteId).then(
      (compte) => {
        if (!abandonnee) setAnnonce({ identiteId, compte, refus: null })
      },
      (erreur: unknown) => {
        if (!abandonnee) setAnnonce({ identiteId, compte: null, refus: messageErreur(erreur) })
      },
    )
    return () => {
      abandonnee = true
    }
  }, [coproprieteId, lot.id, identiteId, relectures])

  const cherche = sansAccent(recherche.trim())
  const trouvees = (identites ?? []).filter((identite) => identite.id === identiteId || sansAccent(nomDe(identite)).includes(cherche))
  const annonceCourante = annonce?.identiteId === identiteId ? annonce : null
  const refusDate = refusDateAVenir(dateEntree, AUJOURDHUI_ISO)
  const compteAnnonce = refusDate ? null : annonceCourante?.compte
  const refusAffiche = refusDate !== null || Boolean(annonceCourante?.refus)

  // « Rattacher » grisé par la relecture alors qu'il avait le focus : le focus passe à « Annuler », pas sur la page derrière.
  useEffect(() => {
    const actif = document.activeElement
    if (refusAffiche && (actif === refRattacher.current || actif === document.body)) refAnnuler.current?.focus()
  }, [refusAffiche])

  const rattacher = async () => {
    if (enCours) return
    setEnCours(true)
    const choisie = identites?.find((identite) => identite.id === identiteId)
    if (await onRattacher({ lotId: lot.id, identiteId, dateEntree }, choisie ? nomDe(choisie) : '')) return
    setEnCours(false)
    setRelectures((n) => n + 1)
  }

  const titre = `Rattacher un copropriétaire au ${lotDansUnePhrase(lot.numero.trim())}`
  return (
    <Modal open onClose={onClose} labelledBy="rattachement-titre">
      <ModalHeader id="rattachement-titre" icon="users" title={titre} onClose={onClose} />
      <ModalBody>
        {identites === null && (
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Lecture des personnes enregistrées…
          </p>
        )}
        {identites?.length === 0 && (
          <Alert kind="info" icon="info" title="Aucune personne enregistrée">
            {'Importer la liste des copropriétaires à l’écran «\u00A0Reprise judiciaire\u00A0», puis «\u00A0Reprendre les fiches\u00A0»\u00A0: les personnes sont alors enregistrées.'}
          </Alert>
        )}
        {identites !== null && identites.length > 0 && (
          <>
            <FieldRow>
              <Field label="Rechercher par nom" name="rattachement-recherche" full>
                <input value={recherche} autoComplete="off" onChange={(evenement) => setRecherche(evenement.target.value)} />
              </Field>
              <Field label="Personne enregistrée" name="rattachement-personne" required full>
                <select value={identiteId} onChange={(evenement) => setIdentiteId(evenement.target.value)}>
                  <option value="">Choisir…</option>
                  {trouvees.map((identite) => (
                    <option key={identite.id} value={identite.id}>
                      {nomDe(identite)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Date d’entrée"
                name="rattachement-date"
                required
                full
                hint="Date à laquelle cette personne est devenue copropriétaire du lot."
                error={refusDate}
              >
                <input type="date" value={dateEntree} max={AUJOURDHUI_ISO} onChange={(evenement) => setDateEntree(evenement.target.value)} />
              </Field>
            </FieldRow>
            <p className="muted" style={{ fontSize: 13, margin: '12px 0 0' }}>
              La personne devient seule copropriétaire du lot (part 1/1). Indivision, démembrement et vente ne se saisissent pas ici.
            </p>
            <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>
              {'Un rattachement ne se corrige pas\u00A0: vérifier la personne et la date avant d’enregistrer. Fait par erreur, il s’annule sur la ligne du lot, tant que rien ne s’appuie sur lui ni sur son compte (appel écrit, encaissement, relance, courrier).'}
            </p>
            {annonceCourante?.refus && (
              <div style={STYLE_ENCADRE}>
                <Alert kind="rust" icon="alert" title={annonceCourante.refus} />
              </div>
            )}
            {compteAnnonce?.existant && (
              <div style={STYLE_ENCADRE}>
                <Alert kind="info" icon="info" title={`Cette personne tient déjà le compte ${compteAnnonce.existant.serie} dans ce syndicat\u00A0: la position prend ce compte.`} />
              </div>
            )}
            {compteAnnonce && !compteAnnonce.existant && (
              <div style={STYLE_ENCADRE}>
                <Alert kind="info" icon="info" title={`Un compte copropriétaire sera créé dans ce syndicat, série ${compteAnnonce.serie ?? ''}.`} />
              </div>
            )}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        <button ref={refAnnuler} type="button" className="btn ghost" onClick={onClose}>
          {identites?.length === 0 ? 'Fermer' : 'Annuler'}
        </button>
        {identites !== null && identites.length > 0 && (
          <button ref={refRattacher} type="button" className="btn gold" onClick={() => void rattacher()} disabled={enCours || !identiteId || refusAffiche}>
            <Icon name="check" />
            Rattacher
          </button>
        )}
      </ModalFooter>
    </Modal>
  )
}
