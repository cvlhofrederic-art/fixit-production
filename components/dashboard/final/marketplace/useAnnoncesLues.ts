import { useMemo } from 'react'
import { useFichesPubliques } from '@/hooks/dashboard/useTelephonesPublics'
import { LIMITE_DEMANDES, LIMITE_MIENNES, LIMITE_PUBLIQUES, type useMarketplace } from '@/hooks/dashboard/useMarketplace'
import { cleDate } from '@/lib/agenda/dates'
import { annoncesEnLigne, bilanDesAnnonces, lireAnnonces, lireDemandes, SANS_FILTRE, type AnnonceLue } from '@/lib/marketplace/annonces'
import type { Artisan } from '@/lib/types'
import { donneeOuManque, estManque, type Manque } from '../commun/manque'

/** Annonces et demandes telles que l'écran les montre ; ce qui n'est pas lu, ou pas en entier, le dit. */
export function useAnnoncesLues(marketplace: ReturnType<typeof useMarketplace>, { user_id: societe }: Artisan, pays: string) {
  const { listings, sansFiltre, loading, lecture, filterCat, filterType, myListings, lectureMiennes, demandes, lectureDemandes, compte } = marketplace
  const aujourdhui = cleDate(new Date())
  const qui = useMemo(() => ({ compte, societe: societe ?? '', aujourdhui }), [compte, societe, aujourdhui])
  const filtres = useMemo(() => ({ categorie: filterCat, type: filterType }), [filterCat, filterType])

  const miennes = useMemo(() => lireAnnonces(myListings, qui), [myListings, qui])
  const miennesLues = lectureMiennes === 'ok'
  const aMoi = miennesLues ? miennes : undefined
  const sansFiltreLues = useMemo(() => sansFiltre && lireAnnonces(sansFiltre, qui), [sansFiltre, qui])
  // Sous de nouveaux filtres, la liste entière déjà lue répond en attendant celle du serveur.
  const publiques = useMemo(() => (loading && sansFiltreLues ? sansFiltreLues : lireAnnonces(listings, qui)), [loading, sansFiltreLues, listings, qui])

  const explorees = useMemo(() => annoncesEnLigne(publiques, aMoi, filtres, pays), [publiques, aMoi, filtres, pays])
  const enLigne = useMemo(() => bilanDesAnnonces(annoncesEnLigne(sansFiltreLues ?? [], aMoi, SANS_FILTRE, pays)), [sansFiltreLues, aMoi, pays])
  const duCompte = useMemo(() => bilanDesAnnonces(miennes), [miennes])

  const recues = useMemo(() => lireDemandes(demandes), [demandes])
  const demandesLues = miennesLues && lectureDemandes === 'ok'
  const demandesCoupees = recues.length >= LIMITE_DEMANDES
  const parAnnonce = useMemo(() => {
    const nombres = new Map<string, number>()
    for (const { annonceId } of recues) nombres.set(annonceId, (nombres.get(annonceId) ?? 0) + 1)
    return nombres
  }, [recues])
  const noms = useFichesPubliques('nomParCompte', useMemo(() => recues.map(({ acheteurId }) => acheteurId), [recues]))
  // Seulement pour une demande acceptée : c'est la promesse faite au demandeur.
  const telephones = useFichesPubliques('telephoneParCompte', useMemo(() => recues.filter(({ statut }) => statut === 'acceptee').map(({ acheteurId }) => acheteurId), [recues]))

  return {
    explorees: annoncesOuManque(explorees, loading, lecture),
    exploreesCoupees: publiques.length >= LIMITE_PUBLIQUES,
    enLigne: donneeOuManque(true, sansFiltre !== null, enLigne, (sansFiltre?.length ?? 0) >= LIMITE_PUBLIQUES),
    miennes: donneeOuManque(true, miennesLues, miennes),
    miennesCoupees: miennes.length >= LIMITE_MIENNES,
    duCompte: donneeOuManque(true, miennesLues, duCompte, miennes.length >= LIMITE_MIENNES),
    demandes: donneeOuManque(true, demandesLues, recues),
    /** Pour les compter : une liste coupée ne donne pas un total. */
    demandesComptees: donneeOuManque(true, demandesLues, recues, demandesCoupees),
    demandesDe: (annonceId: string) => (demandesLues && !demandesCoupees ? parAnnonce.get(annonceId) ?? 0 : undefined),
    titreDe: (annonceId: string) => miennes.find(({ id }) => id === annonceId)?.titre ?? '',
    nomDe: (acheteur: string) => noms.get(acheteur) ?? '',
    telephoneDe: (acheteur: string) => telephones.get(acheteur) ?? '',
  }
}
export type AnnoncesLues = ReturnType<typeof useAnnoncesLues>

/** `undefined` : première lecture, ou sa reprise après un échec. */
function annoncesOuManque(annonces: readonly AnnonceLue[], loading: boolean, lecture: string): readonly AnnonceLue[] | Manque | undefined {
  if (lecture === 'ok') return annonces
  return loading || lecture === 'en-cours' ? undefined : 'non lue'
}

export const annonceDans = (annonces: readonly AnnonceLue[] | Manque | undefined, id: string): AnnonceLue | undefined =>
  (annonces === undefined || estManque(annonces) ? undefined : annonces.find((annonce) => annonce.id === id))
