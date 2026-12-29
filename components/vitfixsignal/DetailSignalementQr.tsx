'use client'

// ── Détail d'un signalement reçu : coordonnées, lieu, description, statut ──────────────────────────
//
// Contenu d'une fenêtre (Modale du socle UI). Téléphone et e-mail sont des liens (appel, courriel) ; qualité du
// déclarant, « même problème que le signalement n° X » et adresse proposée d'après sa position quand il y en a ;
// l'état de l'e-mail envoyé à l'administrateur et celui de la confirmation au déclarant sont rappelés ;
// les boutons de statut suivent ACTIONS_STATUT_QR et appellent la route PATCH ; l'erreur reste affichée,
// le statut ne bouge pas.
// PR 2, lot 5 : le statut affiché part avec la demande (statutAttendu, exigé pour un gestionnaire) ; changé entre-temps
// (409 conflit_statut) : « Le statut a été changé entre-temps » et la liste est rechargée (onConflit). Vue d'un
// gestionnaire (vueGestionnaire) : auteur du dernier changement sans nom (vous, un collègue, le cabinet), aucune erreur
// technique d'envoi (« E-mail non envoyé. »), messages propres (accès retiré…), toast si le réseau est coupé.
// PR 3, lot 8 (cahier § 7.1, BROUILLON pour Frédéric) : « Informer les déclarants de ce signalement » (portée
// « signalement ») et « Ne plus envoyer d'informations à ce déclarant (à sa demande) » (D-R7), seulement quand
// l'appelant les donne : le profil a le droit « diffuser » sur la copropriété (H11 pour un gestionnaire).
// Clôture (décision du 07/12/2026 ; écran : brouillon soumis pour accord) : « Marquer résolu » et « Classer sans
// suite » n'écrivent plus au clic, ils ouvrent PanneauClotureQr à la place des boutons de statut (prévenir le
// déclarant par e-mail, commentaire facultatif, rattachés, Confirmer / Retour). Statut changé mais e-mail demandé
// non parti : notification. Après toute clôture, l'appelant recharge sa liste (onCloture) : même suite qu'il y ait
// des rattachés ou non. Panneau refermé : le clavier revient sur le bouton d'origine, ou, s'il a disparu (statut
// changé), sur la ligne du statut en tête du détail. Sous l'état de la confirmation, tant que le signalement est clos
// (« terminee » ou « annulee » ; rouvert, ces lignes disparaissent) : l'état de l'e-mail de la dernière clôture (envoyé
// le …, ou non envoyé et pourquoi, en mots simples) et le commentaire adressé au déclarant.

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { remplir } from '@/lib/coproprietaire/textes'
import { Badge, Bouton, Encadre, Ligne } from '@/components/coproprietaire-dashboard/ui'
import OppositionDiffusionQr from '@/components/vitfixsignal/OppositionDiffusionQr'
import PanneauClotureQr from '@/components/vitfixsignal/PanneauClotureQr'
import { numeroSignalementQr, type SignalementQr, type StatutSignalementQr } from '@/lib/vitfixsignal/types'
import { changerStatutSignalementQr, type OptionsClotureQr } from '@/lib/vitfixsignal/api'
import {
  TEXTES_ETAT_EMAIL_CLOTURE_QR as TE, TEXTES_PANNEAU_CLOTURE_QR as TC, estStatutClotureQr, etatEmailClotureQr, type BilanClotureQr,
  type StatutClotureQr,
} from '@/lib/vitfixsignal/cloture'
import {
  ACTIONS_STATUT_QR, LIBELLE_PRIORITE_QR, LIBELLE_STATUT_QR, TEXTES_TABLEAU_QR as T, TON_STATUT_QR, dateHeureParis,
  etatConfirmationQr, libelleQualiteQr, lieuSignalementQr, nomDeclarantQr, situationLotQr, texteSignalementLieQr,
} from '@/lib/vitfixsignal/affichage'
import { TEXTES_ESPACE_CABINET_QR as EC, messageErreurGestionnaireQr, texteAuteurStatutQr } from '@/lib/vitfixsignal/affichage-gestionnaire'
import { TEXTES_ECRAN_DIFFUSION_QR as TD } from '@/lib/vitfixsignal/affichage-ecran-diffusion'

export interface PropsDetailSignalementQr {
  signalement: SignalementQr
  jeton: string | null
  onFermer: () => void
  onStatut: (id: string, statut: StatutSignalementQr, misAJourLe: string) => void
  /** Statut changé entre-temps (409) : l'appelant recharge la liste (la fenêtre reste ouverte, sur le statut à jour). */
  onConflit?: () => void
  /** PR 2 : vue d'un gestionnaire connecté (espace de son cabinet). */
  vueGestionnaire?: boolean
  /** PR 3 : « Informer les déclarants de ce signalement » (absent : pas le droit « diffuser » sur la copropriété). */
  onInformer?: () => void
  /** PR 3 : « Ne plus envoyer d'informations à ce déclarant (à sa demande) », même droit. */
  oppositionDiffusion?: boolean
  /** Le signalement vient d'être clôturé (avec ou sans rattachés) : l'appelant recharge sa liste. */
  onCloture?: () => void
}

/** Le statut a changé ; si un e-mail demandé n'est pas parti, le gestionnaire le sait (il peut appeler ou écrire). */
function signalerEmailsNonEnvoyesQr(bilan: BilanClotureQr): void {
  if (!bilan.declarantPrevenu) toast.warning(TC.emailNonEnvoye)
  const manquants = bilan.rattaches - bilan.rattachesPrevenus
  if (manquants > 0) toast.warning(remplir(TC.emailsRattachesNonEnvoyes, { n: manquants }))
}

type EchecChangementStatutQr = Extract<Awaited<ReturnType<typeof changerStatutSignalementQr>>, { ok: false }>

/** Lien tel: sans espaces ni ponctuation. */
const lienTelephone = (telephone: string): string => `tel:${telephone.replace(/[\s.()-]/g, '')}`

export default function DetailSignalementQr({
  signalement: s, jeton, onFermer, onStatut, onConflit, vueGestionnaire = false, onInformer, oppositionDiffusion = false, onCloture,
}: Readonly<PropsDetailSignalementQr>) {
  const [occupe, setOccupe] = useState<StatutSignalementQr | null>(null)
  // Panneau de clôture ouvert sur ce statut (rien n'est écrit avant « Confirmer »).
  const [cloture, setCloture] = useState<StatutClotureQr | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const ligneStatut = useRef<HTMLDivElement>(null)
  const boutonsStatut = useRef<HTMLDivElement>(null)
  // Où rendre le focus quand le panneau se referme : le bouton qui l'avait ouvert, ou la ligne du statut.
  const retourFocus = useRef<StatutClotureQr | 'statut' | null>(null)
  const d = T.detail
  const auteur = texteAuteurStatutQr(s.statutModifiePar)

  // Panneau refermé : ses commandes ont disparu, le clavier ne doit pas repartir du haut de la page.
  useEffect(() => {
    const origine = retourFocus.current
    if (cloture !== null || origine === null) return
    retourFocus.current = null
    const bouton = origine === 'statut' ? null : boutonsStatut.current?.querySelector<HTMLButtonElement>(`button[data-statut="${origine}"]`)
    const cible = bouton ?? ligneStatut.current
    cible?.focus()
  }, [cloture])

  /** Referme le panneau ; `vers` : où le focus revient (par défaut, le bouton qui l'avait ouvert). */
  const fermerPanneau = (vers: StatutClotureQr | 'statut' | null = cloture) => {
    retourFocus.current = vers
    setCloture(null)
  }

  const traiterEchecStatut = (resultat: EchecChangementStatutQr) => {
    if (resultat.code === 'conflit_statut') {
      // La liste va être relue et les boutons de statut vont changer : le focus va sur la ligne du statut.
      if (cloture !== null) fermerPanneau('statut')
      setErreur(d.conflitStatut)
      onConflit?.()
      return
    }
    const message = vueGestionnaire ? messageErreurGestionnaireQr(resultat.code) : d.erreurStatut
    if (vueGestionnaire && resultat.code === 'reseau') toast.error(message)
    setErreur(message)
  }

  const changer = async (statut: StatutSignalementQr, choix?: OptionsClotureQr) => {
    if (occupe) return
    setErreur(null)
    setOccupe(statut)
    const resultat = await changerStatutSignalementQr(s.id, statut, jeton, undefined, s.statut, choix)
    setOccupe(null)
    if (!resultat.ok) {
      traiterEchecStatut(resultat)
      return
    }
    if (cloture !== null) fermerPanneau()
    onStatut(s.id, resultat.statut, resultat.misAJourLe || new Date().toISOString())
    if (!estStatutClotureQr(resultat.statut)) return
    if (resultat.cloture && choix?.prevenirDeclarant) signalerEmailsNonEnvoyesQr(resultat.cloture)
    onCloture?.()
  }

  const choisir = (statut: StatutSignalementQr) => {
    if (!estStatutClotureQr(statut)) {
      void changer(statut)
      return
    }
    setErreur(null)
    setCloture(statut)
  }

  // Vue d'un gestionnaire : jamais le texte d'une erreur d'envoi (le serveur ne le rend pas).
  const texteEmailNonEnvoye = vueGestionnaire ? EC.emailNonEnvoye : remplir(d.emailNonEnvoye, { erreur: s.emailErreur || '—' })
  // L'e-mail de la dernière clôture ne se lit que sur un signalement clos : rouvert, il décrirait un état passé.
  const clotureAffichee = estStatutClotureQr(s.statut) ? s.cloture : null
  const etatEmailCloture = etatEmailClotureQr(clotureAffichee, dateHeureParis)

  return (
    <div className="space-y-4">
      <div ref={ligneStatut} tabIndex={-1} className="flex flex-wrap items-center gap-2">
        <Badge ton={TON_STATUT_QR[s.statut]}>{LIBELLE_STATUT_QR[s.statut]}</Badge>
        {s.priorite === 'urgente' && <Badge ton="rouge">{T.urgent}</Badge>}
        <span className="text-sm text-[#555555]">{remplir(d.titre, { numero: numeroSignalementQr(s.id) })}</span>
      </div>
      {auteur && <p className="text-sm text-[#555555]">{auteur}</p>}

      <div>
        <Ligne etiquette={d.declarant}><span className="font-semibold">{nomDeclarantQr(s)}</span></Ligne>
        {s.qualiteDeclarant && <Ligne etiquette={d.qualite}>{libelleQualiteQr(s.qualiteDeclarant)}</Ligne>}
        <Ligne etiquette={d.telephone}><a href={lienTelephone(s.telephone)} className="underline underline-offset-4">{s.telephone}</a></Ligne>
        <Ligne etiquette={d.email}><a href={`mailto:${s.email}`} className="break-all underline underline-offset-4">{s.email}</a></Ligne>
        <Ligne etiquette={d.lot}>{situationLotQr(s)}</Ligne>
        <Ligne etiquette={d.copropriete}>{s.coproprieteNom}</Ligne>
        {s.adresseProposee && <Ligne etiquette={d.adresseProposee}>{s.adresseProposee}</Ligne>}
        <Ligne etiquette={d.lieu}>{lieuSignalementQr(s)}</Ligne>
        {s.signalementLieId && <Ligne etiquette={d.signalementLie}><span className="font-semibold">{texteSignalementLieQr(s.signalementLieId)}</span></Ligne>}
        <Ligne etiquette={d.type}>{s.typeIntervention}</Ligne>
        <Ligne etiquette={d.urgence}>{LIBELLE_PRIORITE_QR[s.priorite]}</Ligne>
        <Ligne etiquette={d.deposeLe}>{dateHeureParis(s.creeLe)}</Ligne>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold text-[#555555]">{d.description}</p>
        <p className="whitespace-pre-wrap rounded-[14px] border-[1.5px] border-[#EFEFEF] bg-[#FAFAFA] px-4 py-3 text-base text-[#0D0D0D]">{s.description}</p>
      </div>

      {s.emailEnvoyeLe ? (
        <p className="text-sm text-[#555555]">{remplir(d.emailEnvoye, { date: dateHeureParis(s.emailEnvoyeLe) })}</p>
      ) : (
        <Encadre ton="avertissement">{texteEmailNonEnvoye}</Encadre>
      )}
      <p className="text-sm text-[#555555]">{etatConfirmationQr(s)}</p>
      {etatEmailCloture && <p className="text-sm text-[#555555]">{etatEmailCloture}</p>}
      {clotureAffichee?.commentaire && <p className="whitespace-pre-wrap text-sm text-[#555555]">{TE.commentaire} {clotureAffichee.commentaire}</p>}

      {(onInformer || oppositionDiffusion) && (
        <div className="space-y-3 border-t border-[#EFEFEF] pt-4">
          {onInformer && <Bouton variante="secondaire" petit icone="annonces" onClick={onInformer}>{TD.detail.informer}</Bouton>}
          {oppositionDiffusion && (
            <OppositionDiffusionQr coproprieteId={s.coproprieteId} signalementId={s.id} profil={vueGestionnaire ? 'gestionnaire' : 'super_admin'} />
          )}
        </div>
      )}

      {erreur && <Encadre ton="erreur">{erreur}</Encadre>}

      {cloture ? (
        <PanneauClotureQr
          signalementId={s.id} statut={cloture} jeton={jeton} occupe={occupe !== null}
          onConfirmer={(choix) => { void changer(cloture, choix) }} onRetour={() => fermerPanneau()}
        />
      ) : (
        <div ref={boutonsStatut} className="flex flex-wrap gap-2 border-t border-[#EFEFEF] pt-4">
          {ACTIONS_STATUT_QR[s.statut].map((action) => (
            <Bouton
              key={action.statut}
              variante={action.statut === 'annulee' ? 'danger' : action.statut === 'terminee' ? 'principal' : 'secondaire'}
              petit
              disabled={occupe !== null}
              data-statut={action.statut}
              onClick={() => choisir(action.statut)}
            >
              {occupe === action.statut ? '…' : action.libelle}
            </Bouton>
          ))}
          <Bouton variante="discret" petit onClick={onFermer}>{d.fermer}</Bouton>
        </div>
      )}
    </div>
  )
}
