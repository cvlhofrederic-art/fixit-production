'use client'

import { useState } from 'react'
import { ImmeubleFondsTravauxModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ImmeubleFondsTravauxModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerDonneesFondsTravauxImmeuble } from '@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux'
import type { ObligationFondsTravaux } from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
import {
  resumeDonneesFondsTravauxImmeuble,
  type DonneesFondsTravauxImmeuble,
} from '@/lib/administrateur-judiciaire/domain/immeuble-juridique'

/**
 * Bandeau de l'obligation du fonds de travaux du panneau « Comptes bancaires du mandat », et saisie des données de
 * l'immeuble qu'il ouvre (décision du 30/11/2026, validation de l'écran de trésorerie, point 6 de la PR 758 :
 * destination, date de réception, lots de bureaux ; ni case « fonds constitué », ni déduction depuis un compte).
 * Le bandeau montre ce que répond le domaine sur les données saisies (motif, alertes, fondements), rappelle ce qui est
 * saisi, et ouvre le formulaire (ImmeubleFondsTravauxModal). Obligation non établie : le contrôle « fonds de travaux à
 * ouvrir » n'est pas lancé, et le bandeau le dit. L'enregistrement (db/immeuble-fonds-travaux.ts) est confirmé ou
 * refusé par un toast, puis la base est relue.
 * Décisions du 02/12/2026 (réponses du référent métier) : la saisie reste ici, dans le bandeau (#920 · 1, choix A) ;
 * lots de logements, lots de commerces et année de construction se saisissent aussi, la fiche de copropriété n'est pas
 * lue (#920 · 2, choix A) ; le bandeau reste affiché une fois l'immeuble renseigné (#920 · 3, choix A) ; textes validés,
 * avec deux retouches (#920 · 4, choix A).
 * Relecture du 03/12/2026 : fonds peut-être déjà obligatoire (réception supposée, dix ans finissant dans l'année en
 * cours) : le bandeau prend le titre et la phrase « non établie », déjà validés, au lieu de « pas encore obligatoire ».
 */

/**
 * Obligation non établie : le contrôle du compte à ouvrir n'est pas lancé. Guillemet fermant attaché au mot d'avant
 * (espace insécable), pour ne pas passer seul au début d'une ligne sur téléphone (#920 · 4, retouche 2) ; guillemet
 * ouvrant attaché au mot d'après, pour ne pas rester seul en bout de ligne (décision du 03/12/2026, point #920 · c4 A,
 * retouche 3).
 */
const CONTROLE_NON_LANCE = "Le contrôle «\u00a0fonds de travaux à ouvrir\u00a0» n'est donc pas lancé."

const STYLE_LIGNE = { display: 'block', fontSize: 12, marginTop: 4 } as const

const estRienDeSaisi = (donnees: DonneesFondsTravauxImmeuble): boolean => Object.values(donnees).every((valeur) => valeur === null)

/** Obligation établie à ce jour : le domaine répond, et sa réponse « pas encore obligatoire » est sûre. */
const estEtablie = ({ obligatoire, peutEtreDejaObligatoire }: ObligationFondsTravaux): boolean =>
  obligatoire !== null && !peutEtreDejaObligatoire

/**
 * Titre du bandeau. « Non obligatoire » est réservé à la sortie de l'obligation sans date (aucune habitation) ; quand le
 * domaine annonce la date à laquelle le fonds deviendra obligatoire (`depuis`), le titre dit « pas encore », sauf si
 * le fonds est peut-être déjà obligatoire : titre « non établie » et phrases « au plus tard » gardés (décision du
 * 03/12/2026, point #920 · c3 A).
 */
function titreObligation(obligation: ObligationFondsTravaux): string {
  const { obligatoire, depuis } = obligation
  if (!estEtablie(obligation)) return 'Obligation du fonds de travaux non établie'
  if (obligatoire) return 'Fonds de travaux obligatoire'
  return depuis === null ? 'Fonds de travaux non obligatoire' : 'Fonds de travaux pas encore obligatoire'
}

export interface BandeauObligationFondsProps {
  coproprieteId: string
  /** Réponse du domaine sur les données saisies (vue du panneau). */
  obligation: ObligationFondsTravaux
  /** Données saisies de l'immeuble, lues par l'écran (useImmeubleFondsTravaux). */
  donnees: DonneesFondsTravauxImmeuble
  /** Relit la base après un enregistrement. */
  relire: () => void
}

export function BandeauObligationFonds({ coproprieteId, obligation, donnees, relire }: Readonly<BandeauObligationFondsProps>) {
  const { push } = useToast()
  const [saisieOuverte, setSaisieOuverte] = useState(false)
  const repondue = obligation.obligatoire !== null
  const rienDeSaisi = estRienDeSaisi(donnees)

  const enregistrer = async (saisie: DonneesFondsTravauxImmeuble): Promise<boolean> => {
    try {
      await enregistrerDonneesFondsTravauxImmeuble(coproprieteId, saisie)
      push({
        kind: 'success',
        title: 'Données de l’immeuble enregistrées',
        desc: `${resumeDonneesFondsTravauxImmeuble(saisie)} : enregistré dans la base locale.`,
      })
      setSaisieOuverte(false)
      relire()
      return true
    } catch (erreur) {
      push({ kind: 'warn', title: 'Enregistrement impossible', desc: erreur instanceof Error ? erreur.message : String(erreur) })
      return false
    }
  }

  return (
    <>
      <Alert kind="" icon="info" title={titreObligation(obligation)}>
        {estEtablie(obligation) ? obligation.motif : `${obligation.motif} ${CONTROLE_NON_LANCE}`}
        {obligation.alertes.map((alerte) => (
          <span key={alerte.code} style={STYLE_LIGNE}>
            {alerte.message}
          </span>
        ))}
        {!rienDeSaisi && <span style={STYLE_LIGNE}>{`Saisi : ${resumeDonneesFondsTravauxImmeuble(donnees)}.`}</span>}
        {repondue && <span style={STYLE_LIGNE}>{`Fondement : ${obligation.fondements.join(' ; ')}`}</span>}
        <span style={{ display: 'block', marginTop: 8 }}>
          <button type="button" className="btn ghost sm" onClick={() => setSaisieOuverte(true)}>
            <Icon name="pencil" />
            {rienDeSaisi ? 'Renseigner l’immeuble' : 'Modifier ces données'}
          </button>
        </span>
      </Alert>
      {saisieOuverte && (
        <ImmeubleFondsTravauxModal donnees={donnees} onClose={() => setSaisieOuverte(false)} onEnregistrer={enregistrer} />
      )}
    </>
  )
}
