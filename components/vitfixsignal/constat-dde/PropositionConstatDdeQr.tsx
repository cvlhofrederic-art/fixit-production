'use client'

// ── Vitfix Signal — constat amiable dégât des eaux : proposition, reprise, ouverture (BROUILLON soumis pour accord) ─
//
// Décision du 07/12/2026 — trois petits écrans de la page publique du QR code, en français seulement :
//   - PropositionConstatDdeQr : la carte de l'écran de confirmation, quand les quatre conditions sont réunies
//     (lib/vitfixsignal/constat-dde/declenchement.ts). Type « plomberie » : dès qu'elle s'affiche, le code de l'outil,
//     pdf-lib et le modèle sont chargés, que la personne clique ou non. Type « sinistre » (demande du 08/12/2026 : il
//     couvre aussi l'incendie, le bris de glace…) : la carte demande d'abord de quel sinistre il s'agit ; le constat
//     n'est proposé, et chargé d'avance, que pour un dégât des eaux ; la réponse n'est ni envoyée ni gardée ;
//   - RepriseConstatDdeQr : la carte de la page du QR code quand un constat est resté en cours sur l'appareil (les
//     réponses y sont gardées 30 jours) : reprendre, ou effacer (si l'appareil refuse l'effacement, la carte reste et le dit) ;
//   - ChargeurOutilConstatDdeQr : ouvre l'outil dans la page (code déjà chargé par la proposition ; sinon chargé ici,
//     avec un message et « Réessayer » si le réseau manque).
// Rien n'est enregistré ni compté côté serveur : ni l'affichage de la carte, ni le clic.
// Composants du module (Carte, Bouton, Encadre, ChoixCartes) : aucune apparence nouvelle. Textes : propositions à valider.

import { useCallback, useEffect, useId, useState, type ComponentType } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Bouton, Carte, ChoixCartes, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { chargerOutilConstatDde, prechargerConstatDde } from '@/components/vitfixsignal/constat-dde/chargementConstatDde'
import type { PropsOutilConstatDdeQr } from '@/components/vitfixsignal/constat-dde/OutilConstatDdeQr'
import { JOURS_ANNONCES_CONSTAT_DDE, TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

interface PropsPropositionConstatDdeQr {
  cabinetNom: string
  onPreparer: () => void
  /** Type « sinistre » du signalement : la carte demande d'abord de quel sinistre il s'agit. */
  sinistre?: boolean
  className?: string
}

/** Carte de l'écran de confirmation : « Dégât des eaux dans votre logement ? », ou d'abord « quel sinistre ? ». */
export function PropositionConstatDdeQr({ sinistre = false, ...props }: Readonly<PropsPropositionConstatDdeQr>) {
  return sinistre ? <PropositionSinistreQr {...props} /> : <PropositionDegatDesEauxQr {...props} />
}

type PropsCarte = Omit<PropsPropositionConstatDdeQr, 'sinistre'>

/** Le texte de la proposition et son bouton : communs aux deux cartes. */
function TexteEtBoutonConstat({ onPreparer, autreSinistre }: Readonly<{ onPreparer: () => void; autreSinistre: boolean }>) {
  return (
    <>
      <div className="space-y-2">
        <p className="text-base text-[#333333]">{T.proposition.texte}</p>
        {autreSinistre && <p className="text-base text-[#333333]">{T.proposition.autreSinistre}</p>}
      </div>
      <div className="mt-4">
        <Bouton variante="secondaire" icone="documents" onClick={onPreparer}>{T.proposition.bouton}</Bouton>
      </div>
    </>
  )
}

const RappelDelai = ({ cabinetNom }: Readonly<{ cabinetNom: string }>) => (
  <p className="mt-4 text-sm text-[#555555]">{remplir(T.proposition.delai, { cabinet: cabinetNom })}</p>
)

/** Type « plomberie » : la proposition directement. */
function PropositionDegatDesEauxQr({ cabinetNom, onPreparer, className = '' }: Readonly<PropsCarte>) {
  // Chargement d'avance, que la personne clique ou non (le clic ne doit déclencher aucune requête).
  useEffect(() => { void prechargerConstatDde() }, [])
  return (
    <Carte titre={T.proposition.titre} className={className}>
      <TexteEtBoutonConstat onPreparer={onPreparer} autreSinistre />
      <RappelDelai cabinetNom={cabinetNom} />
    </Carte>
  )
}

type ReponseSinistre = keyof typeof T.proposition.sinistre.options
const OPTIONS_SINISTRE = (Object.keys(T.proposition.sinistre.options) as ReponseSinistre[])
  .map((valeur) => ({ valeur, libelle: T.proposition.sinistre.options[valeur] }))

/** Type « sinistre » : de quel sinistre s'agit-il ? Le constat n'est proposé que pour un dégât des eaux. */
function PropositionSinistreQr({ cabinetNom, onPreparer, className = '' }: Readonly<PropsCarte>) {
  const nom = useId()
  const [reponse, setReponse] = useState<ReponseSinistre | ''>('')
  const degatDesEaux = reponse === 'degatDesEaux'
  // Chargement d'avance une fois « Dégât des eaux » choisi seulement : inutile pour un incendie.
  useEffect(() => { if (degatDesEaux) void prechargerConstatDde() }, [degatDesEaux])
  return (
    <Carte titre={T.proposition.sinistre.titre} className={className}>
      <p className="text-base text-[#333333]">{T.proposition.sinistre.texte}</p>
      <div className="mt-4">
        <ChoixCartes nom={nom} legende={T.proposition.sinistre.legende} options={OPTIONS_SINISTRE} valeur={reponse} onChange={setReponse} />
      </div>
      {degatDesEaux && <div className="mt-4"><TexteEtBoutonConstat onPreparer={onPreparer} autreSinistre={false} /></div>}
      {/* Zone annoncée présente dès l'affichage : le message est lu quand il y apparaît. */}
      <div role="status">
        {reponse !== '' && !degatDesEaux && <Encadre ton="info" className="mt-4">{T.proposition.sinistre.sansConstat}</Encadre>}
      </div>
      <RappelDelai cabinetNom={cabinetNom} />
    </Carte>
  )
}

/** Carte de la page du QR code : un constat est resté en cours sur cet appareil. */
export function RepriseConstatDdeQr({ onReprendre, onEffacer, className = '' }: Readonly<{
  onReprendre: () => void
  /** Efface les réponses de l'appareil ; faux si l'appareil a refusé. */
  onEffacer: () => boolean
  className?: string
}>) {
  const [question, setQuestion] = useState(false)
  const [refuse, setRefuse] = useState(false)
  // Même chargement d'avance que la proposition : « Reprendre » n'émet aucune requête.
  useEffect(() => { void prechargerConstatDde() }, [])
  return (
    <Carte titre={T.reprise.titre} className={className}>
      <p className="text-base text-[#333333]">{remplir(T.reprise.texte, { jours: JOURS_ANNONCES_CONSTAT_DDE })}</p>
      {question ? (
        <Encadre ton="avertissement" role="alert" className="mt-4">
          <p>{T.effacement.question}</p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Bouton variante="danger" onClick={() => { setQuestion(false); setRefuse(!onEffacer()) }}>{T.effacement.confirmer}</Bouton>
            <Bouton variante="secondaire" onClick={() => setQuestion(false)}>{T.effacement.annuler}</Bouton>
          </div>
        </Encadre>
      ) : (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <Bouton variante="secondaire" icone="documents" onClick={onReprendre}>{T.reprise.reprendre}</Bouton>
          <Bouton variante="discret" onClick={() => setQuestion(true)}>{T.reprise.effacer}</Bouton>
        </div>
      )}
      {refuse && <Encadre ton="erreur" role="alert" className="mt-4">{T.effacement.incomplet}</Encadre>}
    </Carte>
  )
}

type EtatOutil = { etat: 'chargement' } | { etat: 'erreur' } | { etat: 'pret'; Outil: ComponentType<PropsOutilConstatDdeQr> }

/** L'outil, ouvert dans la page : son code est déjà chargé (proposition) ; sinon il l'est ici. */
export function ChargeurOutilConstatDdeQr(props: Readonly<PropsOutilConstatDdeQr>) {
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
