'use client'

import { useId, useState } from 'react'
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@/components/administrateur-judiciaire/ui/Modal'
import type { ChoixNom, ChoixNoms, Doute, OrigineRefus } from '@/lib/administrateur-judiciaire/ia/envoi-ia'

/**
 * Endroit d'où vient une graphie que la personne n'a pas écrite à l'instant. Le contrôle ne sait que « saisie »,
 * « conversation » ou « base » : un texte de la base n'est pas précisé (tâche, notification, échéance…).
 */
const ORIGINES: Readonly<Record<OrigineRefus, string>> = {
  saisie: '',
  conversation: 'plus haut dans la discussion',
  base: 'dans un texte de la base joint à la question',
}

/** Endroits en plus des extraits montrés. */
const autresEndroits = (nombre: number): string => `et ${nombre} ${nombre > 1 ? 'autres endroits' : 'autre endroit'}`

/** Graphie tranchée comme il faut : « C'est un nom » seulement pour deux mots d'un même nom (C3). */
const tranchee = ({ nomSeulement }: Doute, choisi: ChoixNom | undefined): boolean => (nomSeulement ? choisi === 'nom' : choisi !== undefined)

export interface FenetreNomsDouteuxProps {
  doutes: readonly Doute[]
  /** Vrai si l'écran est une discussion : « Revenir au message ». Ailleurs (courrier, PV, devis, facture) : « Annuler ». */
  discussion: boolean
  /** Choix de chaque graphie (« Envoyer »), ou null (« Revenir au message » ou « Annuler », Échap, « Fermer », clic sur le fond). */
  onTerminer: (choix: ChoixNoms | null) => void
}

/**
 * Fenêtre « Avant d'envoyer à l'IA » (décision du 23/12/2026) : une ligne par graphie douteuse, avec ses extraits (trois au
 * plus, puis le nombre d'autres endroits), le nom lu pour un mot en morceaux et l'endroit d'où elle vient. Aucun choix
 * n'est fait d'avance ; « Envoyer » ne s'active qu'une fois chaque ligne tranchée. Deux mots d'un même nom n'offrent que
 * « C'est un nom » (C3). Les choix ne vivent que dans cette fenêtre, jusqu'à sa fermeture.
 * Fenêtre du module (ui/Modal.tsx) : focus piégé, Échap = « Revenir au message » ou « Annuler », focus rendu à l'élément
 * d'avant. Textes validés par le référent métier le 28/12/2026.
 */
export function FenetreNomsDouteux({ doutes, discussion, onTerminer }: FenetreNomsDouteuxProps) {
  const id = useId()
  const [choix, setChoix] = useState<ReadonlyMap<string, ChoixNom>>(() => new Map())
  const toutTranche = doutes.every((doute) => tranchee(doute, choix.get(doute.ecrit)))
  const choisir = (ecrit: string, choisi: ChoixNom) => setChoix((precedents) => new Map(precedents).set(ecrit, choisi))
  const revenir = () => onTerminer(null)
  const envoyer = () => {
    if (!toutTranche) return
    const rendus = new Map<string, ChoixNom>()
    for (const { ecrit } of doutes) {
      const choisi = choix.get(ecrit)
      if (choisi) rendus.set(ecrit, choisi)
    }
    onTerminer(rendus)
  }

  return (
    <Modal open onClose={revenir} labelledBy={`${id}-titre`} describedBy={`${id}-consigne ${id}-effet`}>
      <ModalHeader id={`${id}-titre`} title="Avant d'envoyer à l'IA" onClose={revenir} />
      <ModalBody>
        <p id={`${id}-consigne`} className="form-lede">Ces mots ressemblent à des noms de la base. Lesquels sont des noms ?</p>
        <p id={`${id}-effet`} className="form-lede">Un nom est remplacé avant l’envoi. Un mot ordinaire part tel quel.</p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {doutes.map((doute, rang) => {
            const { ecrit, affiche, extraits, autres, origine, lu, nomSeulement } = doute
            const idGraphie = `${id}-graphie-${rang}`
            const choisi = choix.get(ecrit)
            return (
              <li key={ecrit} style={{ padding: '12px 0', borderTop: rang > 0 ? '1px solid var(--line)' : undefined }}>
                <p style={{ margin: 0 }}>
                  <b id={idGraphie}>« {affiche ?? ecrit} »</b>
                  {lu !== undefined && ` (lu comme « ${lu} »)`}
                  {ORIGINES[origine] && ` (${ORIGINES[origine]})`}
                </p>
                {extraits.map((extrait, numero) => (
                  <p key={numero} style={{ margin: '4px 0 0' }}>
                    « {extrait} »
                  </p>
                ))}
                {autres > 0 && (
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    {autresEndroits(autres)}
                  </p>
                )}
                {nomSeulement && (
                  <p style={{ margin: '4px 0 0' }}>Deux mots d&apos;un même nom de la base : ils partiront sous pseudonyme.</p>
                )}
                <div role="group" aria-labelledby={idGraphie} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className={`btn sm${choisi === 'nom' ? ' primary' : ''}`}
                    aria-pressed={choisi === 'nom'}
                    onClick={() => choisir(ecrit, 'nom')}
                  >
                    C&apos;est un nom
                  </button>
                  {!nomSeulement && (
                    <button
                      type="button"
                      className={`btn sm${choisi === 'ordinaire' ? ' primary' : ''}`}
                      aria-pressed={choisi === 'ordinaire'}
                      onClick={() => choisir(ecrit, 'ordinaire')}
                    >
                      Mot ordinaire
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn" onClick={revenir}>
          {discussion ? 'Revenir au message' : 'Annuler'}
        </button>
        <button type="button" className="btn gold" disabled={!toutTranche} onClick={envoyer}>
          Envoyer
        </button>
      </ModalFooter>
    </Modal>
  )
}
