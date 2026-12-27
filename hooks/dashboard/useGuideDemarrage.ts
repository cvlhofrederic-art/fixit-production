'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLectureDeLEcran, type EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { conditionsGardees } from '@/hooks/dashboard/useConditionsIntervention'
import { estLue, type MembrePainel, type ObraPainel } from '@/hooks/dashboard/usePainelBtp'
import { cleCatalogueBTP, lireCatalogueAuServeur, lireCatalogueLocal } from '@/lib/btp/catalogue-prestations'
import { documentsLisibles, estBrouillon } from '@/lib/btp/factures'
import type { PrestationItem } from '@/lib/btp/prestations'
import { rubriquesManquantes, type ComplementsDuProfil } from '@/lib/btp/profil-societe'
import { estFicheEnTeteSeulement, estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { estDuType } from '@/lib/documents/liste-effective'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { InfosPaiement } from '@/lib/rib-profil'
import { supabase } from '@/lib/supabase'
import type { Artisan, SavedDocument } from '@/lib/types'

export type EtapeDuGuide = 'profil' | 'equipe' | 'catalogue' | 'devis' | 'chantier'

/** « inconnu » : ce compte n'ouvre pas la liste, ou elle n'a pas été lue. L'étape n'annonce alors rien. */
export type EtatDeLEtape = 'fait' | 'à compléter' | 'inconnu'

export interface EntreeGuide {
  artisan: Artisan
  /** Droits du compte connecté : écrans qu'il ouvre, modules dont il reçoit la liste entière. */
  droits: { ouvre: (ecran: string) => boolean; modifie: (module: string) => boolean }
  /** Devis et factures chargés par la page, brouillons compris. */
  documents: readonly SavedDocument[]
  lectureDocuments: EtatLecture
  relireDocuments: () => void
}

/** Vrai, faux, ou indéfini tant qu'on ne sait pas. */
type Constat = boolean | undefined

const uneAuMoins = (...constats: Constat[]): Constat => constats.includes(true) || (constats.includes(undefined) ? undefined : false)
const toutes = (...constats: Constat[]): Constat => (constats.includes(undefined) ? undefined : !constats.includes(false))

function etatDe(constat: Constat): EtatDeLEtape {
  if (constat === undefined) return 'inconnu'
  return constat ? 'fait' : 'à compléter'
}

// ── Lectures ─────────────────────────────────────────────────────────────────

async function lireReponse(adresse: string): Promise<Record<string, unknown>> {
  const reponse = await fetchAuthentifie(adresse)
  if (!reponse.ok) throw new Error(`${adresse} : statut ${reponse.status}`)
  const corps: unknown = await reponse.json()
  if (typeof corps !== 'object' || corps === null) throw new TypeError(`${adresse} : réponse illisible`)
  return corps as Record<string, unknown>
}

async function lireListe(adresse: string, cle: string): Promise<unknown[]> {
  const { [cle]: liste } = await lireReponse(adresse)
  if (!Array.isArray(liste)) throw new TypeError(`${adresse} : réponse sans liste`)
  return liste
}

/**
 * Liste que la société tient dans son navigateur, recopiée sur le serveur. Sur un nouvel appareil, la copie n'est pas encore
 * revenue : le serveur est interrogé, pour ne pas prendre cette absence pour une liste vide.
 */
async function lireListeGardee(cle: string): Promise<unknown[]> {
  const locale = lireCatalogueLocal<unknown>(cle)
  if (locale.etat === 'present') return locale.catalogue
  const serveur = await lireCatalogueAuServeur<unknown>(cle)
  if (serveur.etat === 'inconnu') throw new Error(`${cle} : sauvegarde en ligne non lue`)
  return serveur.etat === 'present' ? serveur.catalogue : []
}

/** Un compte de la société autre que celui d'un gérant, que le serveur ajoute de lui-même à la liste. */
async function compteInvite(): Promise<boolean> {
  const comptes = await lireListe('/api/pro/team', 'members') as ({ role?: unknown } | null)[]
  return comptes.some((compte) => typeof compte?.role === 'string' && compte.role !== 'GERANT')
}

/** Un client saisi à la main, ou qui a un compte. */
async function clientEnregistre(ficheId: string): Promise<boolean> {
  const saisis = await lireListeGardee(`fixit_manual_clients_${ficheId}`)
  if (saisis.some(Boolean)) return true
  return (await lireListe(`/api/artisan-clients?artisan_id=${encodeURIComponent(ficheId)}`, 'clients')).some(Boolean)
}

/** Une prestation du catalogue qui a un prix ; un matériau n'en est pas une. */
async function prestationAvecPrix(ficheId: string): Promise<boolean> {
  const catalogue = await lireListeGardee(cleCatalogueBTP(ficheId)) as (Partial<PrestationItem> | null)[]
  return catalogue.some((element) => element?.type === 'prest' && [element.price?.min, element.price?.max].some((prix) => Number(prix) > 0))
}

/**
 * Zones et conditions s'enregistrent depuis « Mon profil » sans passer par la fiche que tient la page : elles se relisent.
 * Un compte invité n'a pas ce droit ; il reçoit celles de sa société avec le tableau de bord.
 */
async function lireComplements(artisan: Artisan): Promise<ComplementsDuProfil> {
  const paiement = await lireReponse('/api/artisan-payment-info') as InfosPaiement
  if (estSousCompteSociete(artisan)) {
    const { intervention_zones: zones, conditions_intervention: conditions } = artisan as { intervention_zones?: unknown; conditions_intervention?: unknown }
    return { paiement, zones, conditions: conditionsGardees(idFicheDocuments(artisan), conditions) }
  }
  const { data, error } = await supabase.from('profiles_artisan').select('intervention_zones, conditions_intervention').eq('id', artisan.id).single()
  if (error) throw new Error(`zones et conditions non lues : ${error.message}`)
  return { paiement, zones: data.intervention_zones, conditions: data.conditions_intervention }
}

/** Réponse d'une lecture ; indéfinie si elle n'est pas permise, pas arrivée, ou en échec. */
function useReponse<T>(permise: boolean, lire: () => Promise<T>): T | undefined {
  const [reponse, setReponse] = useState<T>()
  useEffect(() => {
    if (!permise) return
    let abandonne = false
    // L'aide se lit sans ces lectures : un échec laisse l'étape sans état, sans message à l'écran.
    void lire()
      .then((lue) => { if (!abandonne) setReponse(lue) })
      .catch((error_: unknown) => console.warn('[aide] étape du guide non vérifiée :', error_))
    return () => { abandonne = true }
  }, [permise, lire])
  return permise ? reponse : undefined
}

/** Une ligne au moins, parmi celles d'un module que ce compte reçoit en entier. */
function useUneLigne<L>(table: 'chantiers' | 'membres', { artisan, permise, convient }: { artisan: Artisan; permise: boolean; convient: (ligne: L) => boolean }): Constat {
  const compte = artisan.user_id || artisan.id
  const lecture = useBTPData<L | null>({ table, artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs: false })
  if (!permise || !estLue(lecture) || lecture.coupee) return undefined
  return lecture.items.some((ligne) => ligne !== null && convient(ligne))
}

const pasUnGerant = ({ type_compte: metier }: MembrePainel): boolean => metier !== 'gerant'
const toutChantier = (): boolean => true

// ── Guide ────────────────────────────────────────────────────────────────────

/** Où en est la société dans les cinq étapes du guide de démarrage, d'après ses vraies données. Rien ne s'écrit ici. */
export function useGuideDemarrage({ artisan, droits, documents, lectureDocuments, relireDocuments }: EntreeGuide): Readonly<Record<EtapeDuGuide, EtatDeLEtape>> {
  const { ouvre, modifie } = droits
  // Clients et catalogue se rangent par compte : ceux d'un compte invité ne disent rien de ceux de la société.
  const invite = estSousCompteSociete(artisan)
  // Sans droit sur les documents, la fiche reçue n'a que son en-tête : ses autres champs manquent sans être vides.
  const complements = useReponse(modifie('settings') && !estFicheEnTeteSeulement(artisan), useCallback(() => lireComplements(artisan), [artisan]))
  const comptes = useReponse(ouvre('gestion_comptes'), compteInvite)
  const employes = useUneLigne<MembrePainel>('membres', { artisan, permise: modifie('equipes'), convient: pasUnGerant })
  const clients = useReponse(!invite && ouvre('clients'), useCallback(() => clientEnregistre(artisan.id), [artisan.id]))
  const prestations = useReponse(!invite && ouvre('motifs'), useCallback(() => prestationAvecPrix(artisan.id), [artisan.id]))
  const chantiers = useUneLigne<ObraPainel>('chantiers', { artisan, permise: modifie('chantiers'), convient: toutChantier })

  const documentsLus = useLectureDeLEcran(lectureDocuments, relireDocuments) === 'faite' && ouvre('devis')
  const unDevisEmis = useMemo(() => documentsLisibles(documents).some((doc) => estDuType(doc, 'devis') && !estBrouillon(doc)), [documents])
  // Un compte invité n'a pas de copie des documents : la page vide sa liste quand elle les relit, encore dits « lus ». L'absence n'y prouve rien.
  const devisSu = documentsLus && (unDevisEmis || !invite)
  return {
    profil: etatDe(complements && rubriquesManquantes(artisan, complements).length === 0),
    equipe: etatDe(uneAuMoins(comptes, employes)),
    catalogue: etatDe(toutes(clients, prestations)),
    devis: etatDe(devisSu ? unDevisEmis : undefined),
    chantier: etatDe(chantiers),
  }
}
