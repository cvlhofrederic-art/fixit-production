'use client'

import { useState } from 'react'
import { ImmeubleFondsTravauxModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/ImmeubleFondsTravauxModal'
import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerDonneesFondsTravauxImmeuble } from '@/lib/administrateur-judiciaire/db/immeuble-fonds-travaux'
import {
  saisieObligationDepuisImmeuble,
  type LotsLogementsEtCommerces,
  type ObligationFondsTravaux,
  type SaisieObligationFondsTravaux,
} from '@/lib/administrateur-judiciaire/domain/fonds-travaux'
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
 * L'emplacement de cette saisie reste au choix du référent métier (proposition soumise en captures).
 */

/**
 * Lots de logements et de commerces : la fiche de copropriété (0 par défaut, non saisis en données réelles) n'est pas
 * lue, choix provisoire gardé par la même décision. Le nombre de lots principaux reste donc inconnu, lots de bureaux
 * saisis ou non : depuis le 01/01/2025, il ne change que la date depuis laquelle le fonds est obligatoire (« au plus
 * tard depuis le… », à confirmer), jamais l'obligation.
 */
const LOTS_NON_LUS: LotsLogementsEtCommerces = { logements: null, commerces: null }

/** Entrée d'obligationFondsTravaux pour les données saisies de l'immeuble (passée à la vue du panneau). */
export const saisieObligationDeLImmeuble = (donnees: DonneesFondsTravauxImmeuble): SaisieObligationFondsTravaux =>
  saisieObligationDepuisImmeuble(donnees, LOTS_NON_LUS)

const STYLE_LIGNE = { display: 'block', fontSize: 12, marginTop: 4 } as const

const estRienDeSaisi = (donnees: DonneesFondsTravauxImmeuble): boolean =>
  donnees.destination === null && donnees.dateReception === null && donnees.lotsBureaux === null

/**
 * Titre du bandeau. « Non obligatoire » est réservé à la sortie de l'obligation sans date (aucune habitation) ; quand le
 * domaine annonce la date à laquelle le fonds deviendra obligatoire (`depuis`), le titre dit « pas encore ».
 */
function titreObligation({ obligatoire, depuis }: Pick<ObligationFondsTravaux, 'obligatoire' | 'depuis'>): string {
  if (obligatoire === null) return 'Obligation du fonds de travaux non établie'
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
  const etablie = obligation.obligatoire !== null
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
        {etablie ? obligation.motif : `${obligation.motif} Le contrôle « fonds de travaux à ouvrir » n'est donc pas lancé.`}
        {obligation.alertes.map((alerte) => (
          <span key={alerte.code} style={STYLE_LIGNE}>
            {alerte.message}
          </span>
        ))}
        {!rienDeSaisi && <span style={STYLE_LIGNE}>{`Saisi : ${resumeDonneesFondsTravauxImmeuble(donnees)}.`}</span>}
        {etablie && <span style={STYLE_LIGNE}>{`Fondement : ${obligation.fondements.join(' ; ')}`}</span>}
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
