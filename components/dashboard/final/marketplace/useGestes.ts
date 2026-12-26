import { toast } from 'sonner'
import type { useMarketplace } from '@/hooks/dashboard/useMarketplace'
import { useLocale } from '@/lib/i18n/context'
import type { AnnonceLue, DemandeLue } from '@/lib/marketplace/annonces'
import type { MarketplaceDemande } from '@/lib/marketplace-btp-types'
import { rendreLeFocus } from '../commun/focus'
import { useEnvois } from '../commun/useEnvois'
import type { ReponseDuVendeur } from './DemandesRecues'
import { annonceAEnvoyer, type AnnonceEnSaisie } from './saisie'
import { enTeteDePhrase, motsDeLaDemande, refusEnMots } from './textes'

/** Clé de l'envoi d'une annonce : son identifiant, comme pour la mettre en pause ou la supprimer ; une nouvelle n'en a pas encore. */
export const cleDeLEnvoi = ({ origine }: AnnonceEnSaisie): string => origine?.id ?? 'publication'

/** `null` : enregistré ; sinon la phrase du refus. Sans réponse du serveur, rien n'est parti : la session a expiré. */
async function refusDe(envoi: () => Promise<Response | null>, isPt: boolean): Promise<string | null> {
  try {
    const reponse = await envoi()
    if (reponse?.ok) return null
    return refusEnMots(reponse?.status ?? 401, isPt)
  } catch (raison) {
    console.warn('[marketplace-btp] envoi raté :', raison)
    return refusEnMots(0, isPt)
  }
}

/** Grisé pendant l'envoi, le bouton a perdu le focus ; `null` s'il est parti avec le changement. */
const reprendreLeFocus = (bouton: HTMLButtonElement | null): void => {
  requestAnimationFrame(() => { if (document.activeElement === document.body) rendreLeFocus(bouton) })
}

/** Ce que l'écran enregistre. Il ne change qu'après la réponse du serveur, et un seul envoi à la fois part par annonce ou par demande. */
export function useGestes(marketplace: ReturnType<typeof useMarketplace>, pays: string) {
  const isPt = useLocale() === 'pt'
  const { enCours, envoyer } = useEnvois()
  const relire = () => {
    void marketplace.loadListings()
    return marketplace.loadMyListings()
  }
  const reussi = (message: string) => { toast.success(message) }

  /** Rend vrai une fois l'annonce publiée ou modifiée. */
  const enregistrer = async (saisie: AnnonceEnSaisie): Promise<boolean> => {
    const id = saisie.origine?.id
    const champs = annonceAEnvoyer(saisie, pays)
    const refus = await envoyer(cleDeLEnvoi(saisie), () => refusDe(() => marketplace.enregistrerAnnonce(champs, id), isPt))
    if (typeof refus === 'string') toast.error(refus)
    if (refus !== null) return false
    if (id) {
      marketplace.changerMienne(id, champs)
      reussi(isPt ? 'Anúncio atualizado' : 'Annonce mise à jour')
      void relire()
    } else {
      reussi(isPt ? 'Anúncio publicado no Marketplace' : 'Annonce publiée sur le Marketplace')
      void relire().then((relue) => {
        if (!relue) toast.warning(isPt ? 'A lista não foi atualizada: volte a abrir o ecrã para ver o novo anúncio.' : "La liste n'a pas été relue : rouvrez l'écran pour voir la nouvelle annonce.")
      })
    }
    return true
  }

  const basculer = async ({ id, statut }: AnnonceLue, bouton: HTMLButtonElement) => {
    const status = statut === 'active' ? 'paused' : 'active'
    const refus = await envoyer(id, () => refusDe(() => marketplace.changerStatut(id, status), isPt))
    if (refus === undefined) return
    reprendreLeFocus(bouton)
    if (refus !== null) {
      toast.error(refus)
      return
    }
    marketplace.changerMienne(id, { status })
    if (status === 'active') reussi(isPt ? 'Anúncio ativado' : 'Annonce activée')
    else reussi(isPt ? 'Anúncio pausado' : 'Annonce mise en pause')
    void relire()
  }

  /** Rend vrai une fois l'annonce supprimée ; un refus est déjà dit. */
  const supprimer = async ({ id }: AnnonceLue): Promise<boolean> => {
    const refus = await envoyer(id, () => refusDe(() => marketplace.supprimerAnnonce(id), isPt))
    if (typeof refus === 'string') toast.error(refus)
    if (refus !== null) return false
    marketplace.changerMienne(id, null)
    reussi(isPt ? 'Anúncio eliminado' : 'Annonce supprimée')
    void relire()
    return true
  }

  const repondre = async ({ id, annonceId, type }: DemandeLue, reponse: ReponseDuVendeur, bouton: HTMLButtonElement) => {
    const refus = await envoyer(id, () => refusDe(() => marketplace.repondre({ id, listing_id: annonceId }, reponse, isPt), isPt))
    if (refus === undefined) return
    if (refus !== null) {
      toast.error(refus)
      reprendreLeFocus(bouton)
      return
    }
    marketplace.changerDemande(id, reponse)
    reussi(reponseEnMots(reponse, type, isPt))
    reprendreLeFocus(null)
    void marketplace.loadDemandes()
  }

  /** Rend la phrase du refus, `null` une fois la demande enregistrée, `undefined` si une autre est déjà en route. */
  const contacter = async ({ id, vendeur }: AnnonceLue, demande: Partial<MarketplaceDemande>): Promise<string | null | undefined> => {
    const refus = await envoyer(`contact-${id}`, () => refusDe(() => marketplace.envoyerDemande(id, demande), isPt))
    if (refus === null) reussi(demandePartie(demande.type_demande === 'achat' ? 'achat' : 'location', vendeur, isPt))
    return refus
  }

  return { enCours, enregistrer, basculer, supprimer, repondre, contacter }
}

function reponseEnMots(reponse: ReponseDuVendeur, type: DemandeLue['type'], isPt: boolean): string {
  const demande = enTeteDePhrase(motsDeLaDemande(type, isPt))
  if (isPt) return `${demande} ${reponse === 'accepted' ? 'aceite' : 'recusado'} · resposta automática incluída`
  return `${demande} ${reponse === 'accepted' ? 'acceptée' : 'refusée'} · réponse automatique jointe`
}

function demandePartie(type: DemandeLue['type'], vendeur: string, isPt: boolean): string {
  const demande = enTeteDePhrase(motsDeLaDemande(type, isPt))
  if (isPt) return vendeur ? `${demande} enviado a ${vendeur}` : `${demande} enviado ao vendedor`
  return vendeur ? `${demande} envoyée à ${vendeur}` : `${demande} envoyée au vendeur`
}
