'use client'

/**
 * Catalogue de prestations d'une société BTP : lecture, recherche, saisie, enregistrement, publication sur la fiche
 * publique et retrait de l'ancien exemple. Partagé par l'écran actuel (components/dashboard/PrestationsBTPSection.tsx) et
 * par celui du design final, qui ne gardent que leur rendu et leur focus. Règles pures : lib/btp/prestations.ts.
 *
 * Rien n'est enregistré ni publié tant que le catalogue de la société n'est pas chargé, et rien n'est écrit au chargement :
 * c'est ce qui évite d'écraser un catalogue pas encore revenu du serveur.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { separerExempleAncien } from '@/lib/btp/catalogue-exemple-ancien'
import {
  appliquerLiensServices, cleCatalogueBTP, cleCatalogueBTPAncienne, lireCatalogueAuServeur, lireCatalogueLocal, reporterLiensServices,
  type LienService,
} from '@/lib/btp/catalogue-prestations'
import {
  appliquerSaisie, filtrerPrestations, lotsAvecPrestations, lotsDeLaSociete, memeElement, premierLot, saisieDe, saisieVierge,
  texteBandeauExemple,
  type ChampsPrestation, type ContenuSaisie, type FourchettePrix, type LotPrestation, type PrestationItem, type TypePrestation,
} from '@/lib/btp/prestations'
import { publierPrestation, rattraperPublication, retirerServicePublie } from '@/lib/btp/publication-prestations'
import { tauxTvaCatalogue } from '@/lib/prix-client'
import type { Artisan } from '@/lib/types'

export interface EntreePrestationsBtp {
  artisan: Artisan
  /** Écran en portugais : langue des messages et du bandeau de l'ancien exemple. */
  isPt: boolean
  /**
   * Vrai : un lot qui contient une prestation est proposé, même hors des métiers de la société.
   * Faux, comme dans l'écran actuel : ses prestations ne s'affichent pas.
   */
  avecLotsRemplis?: boolean
  /**
   * Vrai : le catalogue du navigateur est relu juste avant d'écrire, pour ne pas écraser un élément arrivé entre-temps
   * (autre onglet, copie du serveur) ; la liste, la fenêtre et la fiche publique ne changent qu'une fois l'écriture faite.
   * Faux, comme dans l'écran actuel : la liste affichée est réécrite, et ce que le stockage plein refuse reste affiché.
   */
  relireAvantEcriture?: boolean
}

/**
 * « charge » : la liste est le catalogue de la société (navigateur ou serveur), vide si elle n'en a nulle part ;
 * « echec » : le serveur n'a pas pu dire ce qu'il détient ; « chargement » : pas encore de réponse, ou fiche sans identifiant.
 */
export type EtatCatalogue = 'chargement' | 'charge' | 'echec'

/**
 * Ce qu'a donné une action qui enregistre. « nom » : nom vide, rien n'est fait ; « refus » : rien n'est enregistré, un message
 * vient de le dire ; « stockage » : ce navigateur a refusé d'enregistrer (stockage plein ou bloqué) et aucun message ne l'a
 * dit ; la liste affichée est à jour, sauf avec `relireAvantEcriture`, où rien n'a changé.
 */
export type ResultatEnregistrement = { ok: true } | { ok: false; raison: 'nom' | 'refus' | 'stockage' }

/** Fenêtre d'ajout ou de modification : son contenu, et ce qu'on peut y changer. */
export interface SaisiePrestation extends ContenuSaisie {
  ouverte: boolean
  /** Élément en cours de modification ; null pour un ajout. */
  element: PrestationItem | null
  /** Ferme sans enregistrer. */
  fermer: () => void
  /** Contenu à l'ouverture : l'élément tel qu'il est enregistré, ou une fenêtre vide. */
  origine: ContenuSaisie
  /** Remplace tout le contenu : par celui d'une saisie laissée en cours, ou par celui de l'ouverture. */
  remplir: (contenu: ContenuSaisie) => void
  /** Nom, description, lot, unité, référence, fournisseur ; la catégorie et les prix ont leurs propres actions. */
  modifierChamps: (changement: Partial<Pick<ChampsPrestation, 'name' | 'description' | 'lot' | 'unit' | 'ref' | 'supplier'>>) => void
  /** Change la catégorie ; seul un matériau garde un prix d'achat. */
  changerType: (type: TypePrestation) => void
  /** Prix bas ou haut tel qu'il est tapé ; vide ou illisible : 0. */
  changerPrixVente: (borne: keyof FourchettePrix, texte: string) => void
  changerPrixAchat: (borne: keyof FourchettePrix, texte: string) => void
  choisirFourchetteVente: (active: boolean) => void
  choisirFourchetteAchat: (active: boolean) => void
  /** Ajoute une étape vide, à l'unité choisie. */
  ajouterEtape: () => void
  /** Change le texte d'une étape ; le prix et l'unité qu'elle porte restent. */
  renommerEtape: (rang: number, texte: string) => void
  retirerEtape: (rang: number) => void
}

/** Ancien catalogue d'exemple encore présent, que la société retire d'un clic, après confirmation. */
export interface ExempleARetirer {
  /** Éléments d'exemple jamais modifiés ; 0 : aucun bandeau. */
  nombre: number
  /** Texte du bandeau : ce qu'il reste à retirer, ou la question une fois le retrait demandé. */
  texte: string
  /** Retrait demandé pour cette fiche : la question est posée. */
  aConfirmer: boolean
  demander: () => void
  annuler: () => void
  /**
   * Retire les éléments d'exemple et l'annonce. `apresRetrait` est appelé dès que la liste est changée, avant le retrait des
   * services de la fiche publique : c'est le moment de placer le focus, le bandeau disparaissant.
   */
  retirer: (apresRetrait?: () => void) => Promise<ResultatEnregistrement>
}

export interface PrestationsBtp {
  /** Catalogue entier : prestations de tous les lots, même ceux qui ne sont pas proposés, matériaux et frais divers. */
  items: PrestationItem[]
  etat: EtatCatalogue
  /** Relit le catalogue, après un échec. */
  relire: () => void
  /** TVA que lit le client sur la fiche publique, en % ; 0 sans TVA. */
  tauxTva: number
  vue: TypePrestation
  changerVue: (vue: TypePrestation) => void
  /** Lots des métiers de la société ; avec `avecLotsRemplis`, tous ceux qui contiennent une prestation en plus. */
  lots: LotPrestation[]
  /** Clé du lot ouvert dans la vue des prestations ; un lot absent de `lots` est aussitôt ramené au premier. */
  lotActif: string
  changerLot: (cle: string) => void
  recherche: string
  rechercher: (texte: string) => void
  /** Éléments de la vue (du lot ouvert, pour les prestations) qui répondent à la recherche. */
  visibles: PrestationItem[]
  saisie: SaisiePrestation
  /** Ouvre la fenêtre vide, dans la vue et le lot ouverts. */
  ouvrirAjout: () => void
  /** Ouvre la fenêtre remplie avec cet élément. */
  ouvrirModification: (element: PrestationItem) => void
  /** Enregistre la saisie et ferme la fenêtre ; la publication sur la fiche publique suit, sans être attendue. */
  enregistrer: () => ResultatEnregistrement
  /** Supprime un élément, sans demander confirmation, et retire son service de la fiche publique. */
  supprimer: (id: number) => ResultatEnregistrement
  exemple: ExempleARetirer
}

const ENREGISTRE: ResultatEnregistrement = { ok: true }
const REFUS: ResultatEnregistrement = { ok: false, raison: 'refus' }

const MESSAGES = {
  indisponible: {
    fr: 'Catalogue de prestations indisponible : impossible de vérifier celui enregistré pour votre compte. Rechargez la page ; rien n\'a été modifié.',
    pt: 'Catálogo de serviços indisponível: não foi possível verificar o que está guardado na sua conta. Recarregue a página; nada foi alterado.',
  },
  relecture: {
    fr: 'Catalogue de prestations indisponible : nouvelle tentative de chargement en cours ; rien n\'a été modifié. Recommencez une fois le catalogue affiché.',
    pt: 'Catálogo de serviços indisponível: nova tentativa de carregamento em curso; nada foi alterado. Volte a tentar quando o catálogo aparecer.',
  },
  enCours: {
    fr: 'Catalogue en cours de chargement : patientez un instant avant de le modifier.',
    pt: 'Catálogo ainda a carregar: aguarde um instante antes de o alterar.',
  },
  perime: {
    fr: 'Cet élément ne correspond plus au catalogue affiché : rien n\'a été modifié. Annulez, puis rouvrez-le depuis la liste pour le modifier.',
    pt: 'Este elemento já não corresponde ao catálogo apresentado: nada foi alterado. Cancele e volte a abri-lo a partir da lista para o editar.',
  },
  disparu: {
    fr: 'Cet élément n\'est plus dans le catalogue : rien n\'a été supprimé.',
    pt: 'Este elemento já não está no catálogo: nada foi eliminado.',
  },
  illisible: {
    fr: 'Le catalogue enregistré dans ce navigateur est illisible : rien n\'a été retiré.',
    pt: 'O catálogo guardado neste navegador está ilegível: nada foi removido.',
  },
  sansExemple: {
    fr: 'Le catalogue ne contient plus d\'élément d\'exemple.',
    pt: 'O catálogo já não contém elementos de exemplo.',
  },
  servicesRestants: {
    fr: 'Exemple retiré du catalogue, mais certaines prestations restent visibles sur votre fiche publique : écrivez à contact@vitfix.io pour les retirer.',
    pt: 'Exemplo removido do catálogo, mas alguns serviços continuam visíveis no seu perfil público: escreva para contact@vitfix.io para os remover.',
  },
}
const message = (cle: keyof typeof MESSAGES, isPt: boolean): string => MESSAGES[cle][isPt ? 'pt' : 'fr']

/** Annonce le retrait de l'exemple, et ce que la base a refusé de retirer de la fiche publique. */
function annoncerRetrait(nombre: number, echecs: number, isPt: boolean): void {
  const s = nombre > 1 ? 's' : ''
  toast.success(isPt ? `Exemplo removido: ${nombre} elemento${s}.` : `Exemple retiré : ${nombre} élément${s}.`)
  if (echecs > 0) toast.error(message('servicesRestants', isPt))
}

/** Lots proposés et lot ouvert, ramené au premier quand celui qui l'était n'est plus proposé. */
function useLots(artisan: Artisan, items: readonly PrestationItem[], avecLotsRemplis: boolean) {
  const deLaSociete = useMemo(() => lotsDeLaSociete(artisan), [artisan])
  const lots = useMemo(() => (avecLotsRemplis ? lotsAvecPrestations(deLaSociete, items) : deLaSociete), [deLaSociete, items, avecLotsRemplis])
  const [lotActif, setLotActif] = useState<string>(() => premierLot(lots))
  useEffect(() => {
    if (!lots.some((l) => l.key === lotActif)) setLotActif(premierLot(lots))
  }, [lots, lotActif])
  return { lots, lotActif, changerLot: setLotActif }
}

/** Catalogue d'une fiche : lu au montage, enregistré dans ce navigateur, ses prestations reliées à la fiche publique. */
function useCatalogue(ficheId: string | undefined, isPt: boolean, relireAvantEcriture: boolean) {
  const cle = cleCatalogueBTP(ficheId || 'guest')
  const [items, setItems] = useState<PrestationItem[]>([])
  const [etat, setEtat] = useState<EtatCatalogue>('chargement')
  const charge = etat === 'charge'
  // Nombre de relectures demandées après un échec : chacune relance le chargement ci-dessous.
  const [relectures, setRelectures] = useState(0)
  const relire = () => setRelectures((n) => n + 1)
  // Vrai quand la liste affichée vient de la clé du module (navigateur ou serveur, lisible ou non) ; faux quand le module
  // n'a de catalogue nulle part : le formulaire de devis propose alors l'ancienne copie (lireCatalogueBTPNavigateur).
  const [duModule, setDuModule] = useState(true)

  // Le catalogue enregistré pour la fiche, tel quel. Rien n'est écrit : ni catalogue d'exemple, ni liste vide qui pourrait
  // remplacer, par le miroir du stockage, un catalogue pas encore revenu du serveur.
  useEffect(() => {
    if (!ficheId) return
    let annule = false
    setEtat('chargement')
    setDuModule(true)
    const local = lireCatalogueLocal<PrestationItem>(cle)
    if (local.etat === 'present') {
      setItems(local.catalogue)
      setEtat('charge')
      return
    }
    // Rien de lisible dans ce navigateur (compte neuf, appareil neuf, données du site effacées, restauration depuis le
    // serveur pas encore arrivée ou en échec) : le serveur dit s'il détient un catalogue pour ce compte. S'il en a un,
    // il s'affiche sans rien écrire ici (constat stockage-local-miroir-5) ; s'il n'en a aucun, la liste reste vide.
    void lireCatalogueAuServeur<PrestationItem>(cle).then((serveur) => {
      if (annule) return
      if (serveur.etat === 'present') {
        setItems(serveur.catalogue)
        setEtat('charge')
        return
      }
      if (serveur.etat === 'absent') {
        // La restauration a pu recopier le catalogue pendant la question au serveur. Sinon, catalogue vide, et rien
        // n'est écrit (une valeur illisible déjà enregistrée reste telle quelle).
        const relu = lireCatalogueLocal<PrestationItem>(cle)
        setItems(relu.etat === 'present' ? relu.catalogue : [])
        setDuModule(relu.etat !== 'absent')
        setEtat('charge')
        return
      }
      setEtat('echec')
      toast.error(message('indisponible', isPt))
    })
    return () => { annule = true }
  }, [ficheId, cle, isPt, relectures])

  // Publication des prestations du catalogue trouvé au chargement qui ne sont pas encore sur la fiche publique.
  const rattrapageFait = useRef(false)
  // Liste affichée à jour, lue par cette publication entre deux envois.
  const affichee = useRef<PrestationItem[]>([])
  useEffect(() => { affichee.current = items }, [items])
  useEffect(() => {
    if (!ficheId || !charge) return
    if (rattrapageFait.current) return
    if (items.length === 0) return
    rattrapageFait.current = true
    const aPublier = items.filter((p) => p.type === 'prest' && !p.supabase_id)
    if (aPublier.length === 0) return
    void rattraperPublication({
      artisanId: ficheId,
      catalogue: items,
      aPublier,
      encoreAffiche: (p) => affichee.current.some((i) => memeElement(i, p)),
      relier: (p, supabaseId) => {
        const lien: LienService[] = [{ id: p.id, name: p.name, type: p.type, supabase_id: supabaseId }]
        setItems((prev) => appliquerLiensServices(prev, lien))
        reporterLiensServices(cle, lien, () => items)
      },
    })
  }, [ficheId, items, cle, charge])

  /**
   * Rien ne s'enregistre tant que le catalogue de la société n'est pas chargé : l'écran l'écraserait. Après un échec du
   * chargement, la modification refusée relance la lecture (navigateur, puis serveur) : la restauration depuis le
   * serveur a pu arriver, ou le réseau revenir, entre-temps. Elle reste refusée : la liste affichée n'est pas celle de
   * la société, la modification est à refaire une fois son catalogue affiché.
   */
  function modifiable(): boolean {
    if (charge) return true
    if (etat === 'echec') {
      relire()
      toast.error(message('relecture', isPt))
    } else {
      toast.error(message('enCours', isPt))
    }
    return false
  }

  /** Catalogue à changer : celui de ce navigateur au moment d'écrire (`relireAvantEcriture`), à défaut celui affiché. */
  function aChanger(): PrestationItem[] {
    const enregistre = relireAvantEcriture ? lireCatalogueLocal<PrestationItem>(cle) : null
    return enregistre?.etat === 'present' ? enregistre.catalogue : items
  }

  /** Affiche cette liste et l'enregistre dans ce navigateur ; avec `relireAvantEcriture`, ne l'affiche qu'enregistrée. */
  function garder(suivant: PrestationItem[]): ResultatEnregistrement {
    // Le rattrapage ci-dessus ne vaut que pour le catalogue trouvé au chargement : passé la première saisie, chaque
    // enregistrement publie lui-même ce qu'il change. Sans cela, la première prestation d'un catalogue parti vide
    // serait publiée deux fois (par l'enregistrement et par le rattrapage, déclenché par la liste qui change).
    rattrapageFait.current = true
    if (!relireAvantEcriture) setItems(suivant)
    if (ficheId) {
      try {
        localStorage.setItem(cle, JSON.stringify(suivant))
        setItems(suivant)
        // La clé du module existe dès sa première écriture réussie : le formulaire de devis la lit désormais, plus
        // l'ancienne copie.
        setDuModule(true)
        return ENREGISTRE
      } catch (e) { console.warn('[prestations] persist', e) }
    }
    return { ok: false, raison: 'stockage' }
  }

  /** Affiche le catalogue du module tel qu'il vient d'être relu dans ce navigateur, sans rien écrire. */
  function reprendre(relu: PrestationItem[]): void {
    setItems(relu)
    setDuModule(true)
  }

  /** Publie une prestation, ou met à jour son service, puis note l'identifiant à l'écran et dans le catalogue enregistré. */
  async function publier(element: PrestationItem, affiche: PrestationItem[]): Promise<void> {
    if (!ficheId || element.type !== 'prest') return
    const supabaseId = await publierPrestation(element, ficheId)
    if (!supabaseId || supabaseId === element.supabase_id) return
    const liens: LienService[] = [{ id: element.id, name: element.name, type: element.type, supabase_id: supabaseId }]
    setItems((prev) => appliquerLiensServices(prev, liens))
    reporterLiensServices(cle, liens, () => affiche)
  }

  /** Rien n'a changé : l'écriture a été refusée, et la liste n'est pas affichée sans elle. */
  const rienChange = (resultat: ResultatEnregistrement): boolean => relireAvantEcriture && !resultat.ok

  return { ficheId, cle, items, etat, relire, charge, duModule, modifiable, aChanger, garder, rienChange, reprendre, publier }
}

/** Contenu de la fenêtre d'ajout ou de modification. */
function useSaisie(lots: LotPrestation[]) {
  const [saisie, setSaisie] = useState<ContenuSaisie & Pick<SaisiePrestation, 'ouverte' | 'element' | 'origine'>>(() => {
    const vierge = saisieVierge('prest', premierLot(lots))
    return { ouverte: false, element: null, origine: vierge, ...vierge }
  })
  const modifier = (changement: (contenu: ContenuSaisie) => Partial<ContenuSaisie>) => setSaisie((s) => ({ ...s, ...changement(s) }))
  const changerChamps = (changement: (champs: ChampsPrestation) => Partial<ChampsPrestation>) =>
    modifier(({ champs }) => ({ champs: { ...champs, ...changement(champs) } }))
  const prixTape = (texte: string) => Number.parseFloat(texte) || 0

  const fenetre: SaisiePrestation = {
    ...saisie,
    fermer: () => setSaisie((s) => ({ ...s, ouverte: false })),
    remplir: (contenu) => modifier(() => contenu),
    modifierChamps: (changement) => changerChamps(() => changement),
    changerType: (type) => changerChamps(({ priceAchat }) => ({
      type, priceAchat: type === 'mat' ? (priceAchat || { min: 0, max: 0 }) : null,
    })),
    changerPrixVente: (borne, texte) => changerChamps(({ price }) => ({ price: { ...price, [borne]: prixTape(texte) } })),
    changerPrixAchat: (borne, texte) => changerChamps(({ priceAchat }) => ({
      priceAchat: { min: priceAchat?.min ?? 0, max: priceAchat?.max ?? 0, [borne]: prixTape(texte) },
    })),
    choisirFourchetteVente: (active) => modifier(() => ({ fourchetteVente: active })),
    choisirFourchetteAchat: (active) => modifier(() => ({ fourchetteAchat: active })),
    ajouterEtape: () => modifier(({ champs, etapes }) => ({ etapes: [...etapes, { label: '', unit: champs.unit }] })),
    renommerEtape: (rang, texte) => modifier(({ etapes }) => ({ etapes: etapes.map((e, i) => (i === rang ? { ...e, label: texte } : e)) })),
    retirerEtape: (rang) => modifier(({ etapes }) => ({ etapes: etapes.filter((_, i) => i !== rang) })),
  }
  const ouvrir = (element: PrestationItem | null, contenu: ContenuSaisie) => setSaisie({ ouverte: true, element, origine: contenu, ...contenu })
  return { fenetre, ouvrir }
}

/**
 * Ancien catalogue d'exemple : retrait à la demande de la société. Les comptes créés avant le 17/11/2026 l'ont reçu
 * (lib/btp/catalogue-exemple-ancien.ts). Il n'est jamais retiré d'office : la société le retire d'un clic, et seuls partent
 * les éléments jamais modifiés ; ce qu'elle a créé ou modifié reste. Sans catalogue du module, c'est l'ancienne copie du
 * formulaire de devis (clé v4) que ses devis proposent : son contenu gardé devient alors le catalogue du module, et
 * l'ancienne copie n'est jamais écrite (le formulaire lit la clé du module en premier).
 */
function useExemple(catalogue: ReturnType<typeof useCatalogue>, isPt: boolean): ExempleARetirer {
  const { ficheId, cle, items, charge, duModule } = catalogue
  const ancienneCopie = useMemo<PrestationItem[]>(() => {
    if (!ficheId || !charge || duModule) return []
    const lecture = lireCatalogueLocal<PrestationItem>(cleCatalogueBTPAncienne(ficheId))
    return lecture.etat === 'present' ? lecture.catalogue : []
  }, [ficheId, charge, duModule])
  const nombre = useMemo(() => {
    if (!charge) return 0
    return separerExempleAncien(duModule ? items : ancienneCopie).exemples.length
  }, [charge, duModule, items, ancienneCopie])
  // Confirmation demandée pour cette fiche seulement : une autre fiche affichée ensuite repart sans question ouverte.
  const [confirmationPour, setConfirmationPour] = useState<string | null>(null)
  const aConfirmer = !!ficheId && confirmationPour === ficheId

  /**
   * Catalogue d'où retirer l'exemple, relu au moment du clic : celui enregistré par le module (une saisie ou un autre
   * onglet a pu l'écrire depuis l'affichage ; `relu` vaut alors vrai), à défaut celui affiché (venu du serveur, pas encore
   * recopié ici), à défaut l'ancienne copie du formulaire quand le module n'a de catalogue nulle part. Valeur enregistrée
   * illisible : null, rien n'est retiré ni écrit par-dessus.
   */
  function sourceDuRetrait(fiche: string): { liste: PrestationItem[]; relu: boolean } | null {
    const enregistre = lireCatalogueLocal<PrestationItem>(cle)
    if (enregistre.etat === 'present') return { liste: enregistre.catalogue, relu: true }
    if (enregistre.etat === 'illisible') return null
    if (duModule) return { liste: items, relu: false }
    const ancienne = lireCatalogueLocal<PrestationItem>(cleCatalogueBTPAncienne(fiche))
    return { liste: ancienne.etat === 'present' ? ancienne.catalogue : [], relu: false }
  }

  async function retirer(apresRetrait?: () => void): Promise<ResultatEnregistrement> {
    setConfirmationPour(null)
    if (!ficheId || !catalogue.modifiable()) return REFUS
    const source = sourceDuRetrait(ficheId)
    if (!source) {
      toast.error(message('illisible', isPt))
      return REFUS
    }
    const { gardes, exemples } = separerExempleAncien(source.liste)
    if (exemples.length === 0) {
      // Déjà retiré ailleurs (autre onglet) : l'écran reprend le catalogue enregistré, sans rien écrire.
      if (source.relu) catalogue.reprendre(source.liste)
      toast(message('sansExemple', isPt))
      return REFUS
    }
    const resultat = catalogue.garder(gardes)
    if (catalogue.rienChange(resultat)) return resultat
    apresRetrait?.()
    // Un élément d'exemple publié sur la fiche publique (table services) en est retiré, comme une suppression à l'unité.
    let echecs = 0
    for (const e of exemples) {
      if (e.supabase_id && !(await retirerServicePublie(e.supabase_id))) echecs++
    }
    annoncerRetrait(exemples.length, echecs, isPt)
    return resultat
  }

  return {
    nombre,
    texte: texteBandeauExemple({ nombre, duModule, confirmation: aConfirmer }, isPt),
    aConfirmer,
    demander: () => setConfirmationPour(ficheId ?? null),
    annuler: () => setConfirmationPour(null),
    retirer,
  }
}

/** Le module Prestations d'une société BTP, sans son affichage. */
export function usePrestationsBtp({ artisan, isPt, avecLotsRemplis = false, relireAvantEcriture = false }: EntreePrestationsBtp): PrestationsBtp {
  const [vue, changerVue] = useState<TypePrestation>('prest')
  const [recherche, rechercher] = useState('')
  const catalogue = useCatalogue(artisan?.id, isPt, relireAvantEcriture)
  const { items, etat, relire, modifiable, aChanger, garder, rienChange, publier } = catalogue
  const { lots, lotActif, changerLot } = useLots(artisan, items, avecLotsRemplis)
  const visibles = useMemo(
    () => filtrerPrestations(items, { type: vue, lot: lotActif, recherche }),
    [items, vue, lotActif, recherche],
  )
  const { fenetre: saisie, ouvrir } = useSaisie(lots)
  const exemple = useExemple(catalogue, isPt)

  /** L'élément n'est plus dans le catalogue à changer : rien n'est fait, et la liste relue le montre. */
  function perime(liste: PrestationItem[], raison: 'perime' | 'disparu'): ResultatEnregistrement {
    if (relireAvantEcriture) catalogue.reprendre(liste)
    toast.error(message(raison, isPt))
    return REFUS
  }

  function enregistrer(): ResultatEnregistrement {
    if (!saisie.champs.name.trim()) return { ok: false, raison: 'nom' }
    if (!modifiable()) return REFUS
    // Une modification ne s'applique qu'au même élément du catalogue à changer (même identifiant, même nom, même type,
    // comme appliquerLiensServices), repris avec ses données à jour, identifiant de service compris : jamais à un autre
    // élément, ni au service publié d'un élément qui n'y est plus (liste d'une fiche précédente).
    const liste = aChanger()
    const ouvert = saisie.element
    const actuel = ouvert ? liste.find((i) => memeElement(i, ouvert)) : undefined
    if (ouvert && !actuel) return perime(liste, 'perime')
    const suite = appliquerSaisie(liste, actuel, saisie)
    const resultat = garder(suite.catalogue)
    if (rienChange(resultat)) return resultat
    // Ferme la fenêtre tout de suite : la publication sur la fiche publique n'est pas attendue.
    saisie.fermer()
    void publier(suite.element, suite.catalogue)
    return resultat
  }

  function supprimer(id: number): ResultatEnregistrement {
    if (!modifiable()) return REFUS
    const liste = aChanger()
    const cible = items.find((i) => i.id === id)
    const actuel = cible && liste.find((i) => memeElement(i, cible))
    // Dans un catalogue relu, cet identifiant peut désigner un autre élément.
    if (relireAvantEcriture && !actuel) return perime(liste, 'disparu')
    const resultat = garder(liste.filter((i) => i.id !== id))
    if (rienChange(resultat)) return resultat
    if (actuel?.supabase_id) void retirerServicePublie(actuel.supabase_id)
    return resultat
  }

  return {
    items, etat, relire, tauxTva: tauxTvaCatalogue(artisan),
    vue, changerVue, lots, lotActif, changerLot, recherche, rechercher, visibles,
    saisie,
    ouvrirAjout: () => ouvrir(null, saisieVierge(vue, vue === 'prest' ? lotActif : premierLot(lots))),
    ouvrirModification: (element) => ouvrir(element, saisieDe(element)),
    enregistrer, supprimer, exemple,
  }
}
