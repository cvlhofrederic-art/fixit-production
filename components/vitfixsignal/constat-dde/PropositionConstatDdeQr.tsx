'use client'

// ── Vitfix Signal — constat amiable dégât des eaux : proposition, reprise, ouverture (BROUILLON soumis pour accord) ─
//
// Décision du 07/12/2026 — trois petits écrans de la page publique du QR code, en français seulement :
//   - PropositionConstatDdeQr : la carte de l'écran de confirmation, quand les quatre conditions sont réunies
//     (lib/vitfixsignal/constat-dde/declenchement.ts : types « plomberie » et « dégât des eaux » ; l'incendie et les
//     autres sinistres ont leur propre ligne dans la liste depuis le 09/12/2026). Dès qu'elle s'affiche, le code de
//     l'outil, pdf-lib et le modèle sont chargés, que la personne clique ou non ;
//   - RepriseConstatDdeQr : la carte de la page du QR code quand un constat est resté en cours sur l'appareil (les
//     réponses y sont gardées 30 jours) : reprendre, ou effacer (si l'appareil refuse l'effacement, la carte reste et le dit) ;
//     avec un lien de l'autre partie en cours (Signal'Eau, arbitrage 39), la question annonce son annulation, faite
//     avant l'effacement (boutons désactivés pendant ce temps) ; AnnulationLienEchoueeQr dit l'échec de l'annulation ;
//   - ChargeurOutilConstatDdeQr : ouvre l'outil Signal'Eau dans la page (code déjà chargé par la proposition ; sinon chargé ici,
//     avec un message et « Réessayer » si le réseau manque).
// Rien n'est enregistré ni compté côté serveur : ni l'affichage de la carte, ni le clic.
// Composants du module (Carte, Bouton, Encadre) : aucune apparence nouvelle. Textes : propositions à valider.

import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Bouton, Carte, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { chargerOutilConstatDde, prechargerConstatDde } from '@/components/vitfixsignal/constat-dde/chargementConstatDde'
import type { PropsOutilSignalEauQr } from '@/components/vitfixsignal/signaleau/OutilSignalEauQr'
import { dateHeureLienConstatQr } from '@/lib/vitfixsignal/constat-dde/annulation-lien'
import { JOURS_ANNONCES_CONSTAT_DDE, TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

/** Carte de l'écran de confirmation : « Dégât des eaux dans votre logement ? ». */
export function PropositionConstatDdeQr({ cabinetNom, onPreparer, className = '' }: Readonly<{ cabinetNom: string; onPreparer: () => void; className?: string }>) {
  // Chargement d'avance, que la personne clique ou non (le clic ne doit déclencher aucune requête).
  useEffect(() => { void prechargerConstatDde() }, [])
  return (
    <Carte titre={T.proposition.titre} className={className}>
      <p className="text-base text-[#333333]">{T.proposition.texte}</p>
      <div className="mt-4">
        <Bouton variante="secondaire" icone="documents" onClick={onPreparer}>{T.proposition.bouton}</Bouton>
      </div>
      <p className="mt-4 text-sm text-[#555555]">{remplir(T.proposition.delai, { cabinet: cabinetNom })}</p>
    </Carte>
  )
}

/** Carte de la page du QR code : un constat est resté en cours sur cet appareil. */
export function RepriseConstatDdeQr({ onReprendre, onEffacer, lienEnCours, className = '' }: Readonly<{
  onReprendre: () => void
  /** Annule le lien de l'autre partie s'il y en a un, puis efface les réponses de l'appareil ; faux si l'appareil a refusé. */
  onEffacer: () => Promise<boolean>
  /** Un lien de l'autre partie est-il en cours (lu à l'ouverture de la question) ? */
  lienEnCours: () => boolean
  className?: string
}>) {
  const [question, setQuestion] = useState(false)
  const [lien, setLien] = useState(false)
  const [enCours, setEnCours] = useState(false)
  const [refuse, setRefuse] = useState(false)
  const effacer = async () => {
    setEnCours(true)
    const complet = await onEffacer()
    setEnCours(false)
    setQuestion(false)
    setRefuse(!complet)
  }
  // Même chargement d'avance que la proposition : « Reprendre » n'émet aucune requête.
  useEffect(() => { void prechargerConstatDde() }, [])
  return (
    <Carte titre={T.reprise.titre} className={className}>
      <p className="text-base text-[#333333]">{remplir(T.reprise.texte, { jours: JOURS_ANNONCES_CONSTAT_DDE })}</p>
      {question ? (
        <Encadre ton="avertissement" role="alert" className="mt-4">
          <p>{T.effacement.question}</p>
          {lien && <p className="mt-2">{T.lienEnCours.effacement}</p>}
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Bouton variante="danger" disabled={enCours} onClick={() => { void effacer() }}>{T.effacement.confirmer}</Bouton>
            <Bouton variante="secondaire" disabled={enCours} onClick={() => setQuestion(false)}>{T.effacement.annuler}</Bouton>
          </div>
          {enCours && lien && <p role="status" className="mt-2 text-sm">{T.lienEnCours.annulation}</p>}
        </Encadre>
      ) : (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Bouton variante="secondaire" icone="documents" onClick={onReprendre}>{T.reprise.reprendre}</Bouton>
          <Bouton variante="discret" onClick={() => { setLien(lienEnCours()); setQuestion(true) }}>{T.reprise.effacer}</Bouton>
        </div>
      )}
      {refuse && <Encadre ton="erreur" role="alert" className="mt-4">{T.effacement.incomplet}</Encadre>}
    </Carte>
  )
}

/** Annulation du lien de l'autre partie échouée (réseau) : les réponses sont effacées, le lien reste ouvert jusqu'à `echeance`. */
export function AnnulationLienEchoueeQr({ echeance, className = '' }: Readonly<{ echeance: string; className?: string }>) {
  return (
    <Encadre ton="avertissement" role="alert" className={className}>
      {remplir(T.lienEnCours.annulationEchouee, { echeance: dateHeureLienConstatQr(echeance) })}
    </Encadre>
  )
}

type EtatOutil = { etat: 'chargement' } | { etat: 'erreur' } | { etat: 'pret'; Outil: ComponentType<PropsOutilSignalEauQr> }

/** L'outil, ouvert dans la page : son code est déjà chargé (proposition) ; sinon il l'est ici. */
export function ChargeurOutilConstatDdeQr(props: Readonly<PropsOutilSignalEauQr>) {
  const [outil, setOutil] = useState<EtatOutil>({ etat: 'chargement' })
  const charger = useCallback(() => {
    chargerOutilConstatDde().then(
      (module) => setOutil({ etat: 'pret', Outil: module.default }),
      () => setOutil({ etat: 'erreur' }),
    )
  }, [])
  useEffect(charger, [charger])

  if (outil.etat === 'pret') return <outil.Outil {...props} />
  if (outil.etat === 'erreur') {
    return (
      <Encadre ton="erreur" role="alert">
        <p>{T.erreurs.modele}</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <Bouton variante="secondaire" icone="actualiser" onClick={() => { setOutil({ etat: 'chargement' }); charger() }}>{T.erreurs.reessayer}</Bouton>
          <Bouton variante="discret" icone="retour" onClick={props.onRetour}>{props.retour === 'confirmation' ? T.aide.retour : T.aide.retourSignalement}</Bouton>
        </div>
      </Encadre>
    )
  }
  return <p role="status" className="py-10 text-center text-base text-[#555555]">{T.etapes.chargement}</p>
}
