'use client'

// ── Apparence de « Vitfix Signal » ───────────────────────────────────────────
//
// Décision du 02/12/2026 (maquettes validées par écrit par le référent métier) : Vitfix Signal prend les couleurs et
// les polices du site vitfix.io. Seule l'identité visuelle change ; parcours, champs, ordre et libellés sont ceux d'avant.
//
// Le socle visuel est celui du portail copropriétaire (components/coproprietaire-dashboard/ui.tsx), qui ne doit pas
// changer d'un pixel : le thème ci-dessous est donc posé par un contexte React, à CHAQUE racine du module, par
// <EnveloppeApparenceQr> (page publique, connexion, espace, pages pleines, invitation, confirmation d'adresse,
// désinscription, fenêtre portée par createPortal). Aucune surcharge CSS globale.
//
// Jetons : jaune #FFD600, noir #0D0D0D, texte #333333, secondaire #555555, discret #6B6B6B, bord des cartes #EFEFEF,
// contour des champs #858585 (3,69:1 sur blanc), jaune doux #FFF5C4. Jamais de texte jaune sur fond clair ; focus visible ;
// cibles de 44 px au moins. Titres Montserrat 900, interface Montserrat 600 à 800 (variable --font-montserrat posée par
// la coquille racine), texte DM Sans (police du site).
//
// Priorité sur app/globals.css (commun au site, non modifié) : ses règles sans calque (contour de focus #FFC107, opacité des
// boutons désactivés, couleur des textes d'exemple, interligne des p et span) l'emportent sur les utilitaires Tailwind ;
// les classes qui doivent gagner portent donc « ! » (important).

import type { ReactNode } from 'react'
import { FournisseurThemeUi, THEME_UI_DEFAUT, type ThemeUi } from '@/components/coproprietaire-dashboard/ui'

/** Police des titres et de l'interface (Montserrat, servie par app/polices.css). */
export const POLICE_TITRE_QR = 'font-[family-name:var(--font-montserrat)]'

const ETIQUETTE_BASE = POLICE_TITRE_QR + ' mb-[7px] block font-bold uppercase leading-snug tracking-[0.08em] text-[#555555]'

/** Étiquettes de champ : 13 px sur les pages publiques (formulaire, connexion), 11,5 px dans l'espace professionnel. */
function themeSignal(tailleEtiquette: 'text-[13px]' | 'text-[11.5px]'): ThemeUi {
  const d = THEME_UI_DEFAUT
  return {
    carte: {
      base: 'rounded-2xl border',
      fonds: {
        neutre: 'border-[0.75px] border-[#EFEFEF] bg-white shadow-[0_4px_30px_rgba(0,0,0,0.10)]',
        or: 'border-2 border-[#0D0D0D] bg-[#FFF5C4]',
        vert: 'border-[1.5px] border-[#1E6B3A] bg-[#E3F2E7]',
        rouge: 'border-[1.5px] border-[#D93025] bg-[#FBE4E1]',
        gris: 'rounded-[14px] border-[1.5px] border-[#EFEFEF] bg-[#FAFAFA]',
        ambre: 'border-[1.5px] border-[#E8C27A] bg-[#FFF1D6]',
      },
      titre: POLICE_TITRE_QR + ' text-lg font-extrabold leading-snug tracking-[-0.02em] text-[#0D0D0D]',
      sousTitre: 'mt-1 text-sm text-[#555555]',
    },
    ligne: {
      rangee: 'flex flex-col py-2 border-b border-[#EFEFEF] last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4',
      etiquette: POLICE_TITRE_QR + ' shrink-0 text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#555555] sm:w-48',
      valeur: 'break-words text-base text-[#0D0D0D]',
    },
    bouton: {
      base: 'inline-flex items-center justify-center gap-2 rounded-lg ' + POLICE_TITRE_QR + ' font-bold leading-tight transition-colors',
      petit: 'min-h-[44px] px-3 text-sm',
      normal: 'min-h-[44px] px-[18px] text-sm',
      focus: 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg!',
      desactive: 'disabled:cursor-not-allowed disabled:border-[#EFEFEF] disabled:bg-[#EFEFEF] disabled:text-[#6B6B6B] disabled:opacity-100!',
      variantes: {
        principal: 'border-[1.5px] border-[#FFD600] bg-[#FFD600] text-[#0D0D0D] hover:bg-[#FFDE33]',
        fort: 'border-[1.5px] border-[#0D0D0D] bg-[#0D0D0D] text-white hover:bg-[#2A2A2A]',
        or: 'border-[1.5px] border-[#FFD600] bg-[#FFD600] text-[#0D0D0D] hover:bg-[#FFDE33]',
        secondaire: 'border-[1.5px] border-[#FFD600] bg-white text-[#0D0D0D] hover:bg-[#FFF5C4]',
        discret: 'border-[1.5px] border-transparent bg-transparent text-[#0D0D0D] underline-offset-4 hover:bg-[#FAFAFA]',
        danger: 'border-[1.5px] border-[#D93025] bg-white text-[#B3261E] hover:bg-[#FBE4E1]',
      },
    },
    badge: {
      base: 'inline-flex min-h-7 items-center gap-1.5 rounded-full border px-3 py-0.5 ' + POLICE_TITRE_QR + ' text-[13px] font-bold leading-tight',
      tons: {
        vert: 'border-[#E3F2E7] bg-[#E3F2E7] text-[#1E6B3A]',
        ambre: 'border-[#FFF1D6] bg-[#FFF1D6] text-[#7A4D00]',
        rouge: 'border-[#FBE4E1] bg-[#FBE4E1] text-[#8F2419]',
        gris: 'border-[#EFEFEF] bg-[#EFEFEF] text-[#333333]',
        bleu: 'border-[#E4EEF9] bg-[#E4EEF9] text-[#1F4E86]',
        or: 'border-[#FFF5C4] bg-[#FFF5C4] text-[#6B5000]',
      },
    },
    encadre: {
      base: 'flex items-start gap-3 rounded-[14px] border-2 px-4 py-3.5 text-base text-[#0D0D0D]',
      contenu: 'min-w-0 flex-1 pt-[5px]',
      tons: {
        // Icône noire dans un rond jaune (consigne permanente, informations) ; vert, rouge et ambre pour les autres cas.
        info: { fond: 'border-[#0D0D0D] bg-[#FFF5C4]', icone: 'info', pastille: 'h-9 w-9 rounded-full bg-[#FFD600] p-2 text-[#0D0D0D]' },
        succes: { fond: 'border-[#1E6B3A] bg-[#E3F2E7]', icone: 'check', pastille: 'h-9 w-9 rounded-full bg-[#1E6B3A] p-2 text-white' },
        erreur: { fond: 'border-[#D93025] bg-[#FBE4E1]', icone: 'alerte', pastille: 'h-9 w-9 rounded-full bg-[#B3261E] p-2 text-white' },
        avertissement: { fond: 'border-[#E8C27A] bg-[#FFF1D6]', icone: 'alerte', pastille: 'h-9 w-9 rounded-full bg-[#7A4D00] p-2 text-white' },
      },
    },
    etatVide: {
      conteneur: 'rounded-2xl border border-dashed border-[#858585] bg-[#FAFAFA] px-6 py-10 text-center',
      icone: 'mx-auto text-[#555555]',
      texte: 'mt-3 text-base text-[#555555]',
    },
    montant: POLICE_TITRE_QR + ' font-black tabular-nums text-[#0D0D0D]',
    deplie: {
      conteneur: 'group rounded-[14px] border-[1.5px] border-[#EFEFEF] bg-white',
      resume: 'flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 rounded-[14px] px-4 py-2 text-base ' + POLICE_TITRE_QR + ' font-bold text-[#0D0D0D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0D0D0D]!',
    },
    modale: {
      dialogue: d.modale.dialogue,
      titre: POLICE_TITRE_QR + ' text-xl font-black tracking-[-0.03em] text-[#0D0D0D] outline-none',
      fermer: 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#555555] hover:bg-[#FAFAFA]',
    },
    choix: {
      legende: POLICE_TITRE_QR + ' mb-2 text-base font-bold leading-snug tracking-[-0.01em] text-[#0D0D0D]',
      option: 'flex min-h-[52px] cursor-pointer items-start gap-3 rounded-lg border-2 px-4 py-3 transition-colors',
      actif: 'border-[#0D0D0D] bg-[#FFF5C4]',
      inactif: 'border-[#858585] bg-[#FAFAFA] hover:border-[#0D0D0D]',
      radio: 'mt-1 h-5 w-5 shrink-0 accent-[#0D0D0D]',
      libelle: 'block text-base font-medium text-[#0D0D0D]',
      description: 'block text-sm text-[#555555]',
    },
    champ: {
      etiquette: ETIQUETTE_BASE + ' ' + tailleEtiquette,
      // Les questions (« Où est le problème ? ») restent en bas de casse, 16 px : une phrase entière en capitales se lit mal.
      question: POLICE_TITRE_QR + ' mb-2 block text-base font-bold leading-snug tracking-[-0.01em] text-[#0D0D0D]',
      erreur: 'mt-1.5 text-sm font-medium text-[#B3261E]',
      aide: 'mt-1.5 text-sm text-[#555555]',
    },
  }
}

export const THEME_SIGNAL_ESPACE: ThemeUi = themeSignal('text-[11.5px]')
export const THEME_SIGNAL_PUBLIC: ThemeUi = themeSignal('text-[13px]')

// ── Classes propres au module ────────────────────────────────────────────────

/** Champ de saisie : fond #FAFAFA, contour #858585 de 1,5 px, 48 px, 16 px (pas de zoom automatique sur iPhone), focus noir + jaune. */
export const CLASSES_SAISIE_QR =
  'block min-h-[48px] w-full rounded-lg border-[1.5px] border-[#858585] bg-[#FAFAFA] px-4 py-[11px] text-base leading-snug text-[#0D0D0D] placeholder:text-[#6B6B6B]! focus:border-[#0D0D0D] focus:bg-white focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-[#0D0D0D]! focus-visible:outline-[#0D0D0D]! focus-visible:rounded-lg! focus:ring-2 focus:ring-[#FFD600]'

/** Surtitre : pastille jaune, texte noir, bas de casse (jamais de jaune sur fond clair, jamais de capitales forcées). */
export const CLASSES_PASTILLE_QR =
  'inline-flex min-h-[26px] max-w-full items-center rounded-full bg-[#FFD600] px-[13px] py-[3px] ' + POLICE_TITRE_QR + ' text-[12.5px] font-bold leading-snug text-[#0D0D0D]'

/** Lien souligné en noir (« Mot de passe oublié ? », liens des pages publiques). */
export const CLASSES_LIEN_QR =
  POLICE_TITRE_QR + ' inline-flex min-h-[44px] items-center text-sm font-bold text-[#0D0D0D] underline decoration-2 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D0D0D]!'

/** Étiquette de rubrique en capitales (« Afficher », « Lien ouvert par le QR code ») : même style que les étiquettes de champ de l'espace. */
export const CLASSES_ETIQUETTE_RUBRIQUE_QR =
  POLICE_TITRE_QR + ' text-[11.5px] font-bold uppercase leading-snug tracking-[0.08em] text-[#555555]'

/** Bouton « secondaire » posé dans un encadré jaune doux ou ambre : contour noir visible, et fond blanc au survol (le jaune doux serait invisible). */
export const CLASSES_BOUTON_SUR_ENCADRE_QR = 'border-[#0D0D0D]! hover:bg-white!'

/** Menus de l'espace (Montserrat). */
export const CLASSES_MENU_QR = {
  /** Barre latérale noire ; l'entrée ouverte est sur fond jaune. */
  lateral: {
    nav: 'flex-1 overflow-y-auto px-3 pb-[18px] pt-1',
    liste: 'space-y-1',
    lien: 'flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 ' + POLICE_TITRE_QR + ' text-[14.5px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD600]!',
    actif: 'bg-[#FFD600] font-bold text-[#0D0D0D] focus-visible:outline-white!',
    inactif: 'font-semibold text-[#ECECE8] hover:bg-white/10 hover:text-white',
  },
  /** Barre du bas (téléphone) : noire, vue ouverte en jaune. */
  bas: {
    nav: 'fixed inset-x-0 bottom-0 z-40 h-16 bg-[#0D0D0D] md:hidden',
    liste: 'flex h-full',
    actif: 'font-bold text-[#FFD600]',
    inactif: 'font-medium text-[#ECECE8]',
    puceActive: 'bg-[#FFD600] text-[#0D0D0D]',
    puce: 'flex h-[26px] w-11 items-center justify-center rounded-[13px]',
    focus: 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD600]!',
  },
} as const

// ── Logo ─────────────────────────────────────────────────────────────────────

/**
 * Logo en texte : « VIT » jaune + « FIX » blanc, puis « Signal » (Montserrat 800). À poser TOUJOURS sur un fond noir :
 * le jaune sur fond clair ne passe pas les contrastes (1,41:1). Remplace le nom du produit en capitales à l'écran.
 * `className` donne la taille (par exemple « text-[22px] »).
 */
export function LogoVitfixSignal({ className = '' }: Readonly<{ className?: string }>) {
  return (
    <span role="img" aria-label="Vitfix Signal" className={'inline-flex items-baseline gap-[0.3em] whitespace-nowrap leading-none ' + POLICE_TITRE_QR + ' ' + className}>
      <span aria-hidden="true" className="font-black leading-[1]! tracking-[-0.03em] text-white"><b className="font-black leading-[1]! text-[#FFD600]">VIT</b>FIX</span>
      <span aria-hidden="true" className="font-extrabold leading-[1]! tracking-[-0.02em] text-white">Signal</span>
    </span>
  )
}

/** Titre (h1) des pages sans coquille : Montserrat 900, 24 px. */
export const CLASSES_TITRE_PAGE_QR = POLICE_TITRE_QR + ' text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-[#0D0D0D]'

/** Carte centrée des pages sans coquille (connexion, invitation, confirmation d'adresse, désinscription). */
export const CLASSES_CARTE_PAGE_QR =
  'w-full max-w-lg overflow-hidden rounded-2xl border-[0.75px] border-[#EFEFEF] bg-white p-6 shadow-[0_4px_30px_rgba(0,0,0,0.10)] md:p-8'

const CLASSES_BANDE_QR = '-mx-6 -mt-6 mb-6 bg-[#0D0D0D] px-6 py-[18px] md:-mx-8 md:-mt-8 md:mb-8 md:px-8 md:py-[22px]'

/**
 * Bande noire en tête d'une carte de page (logo sur noir), à poser en premier dans une carte CLASSES_CARTE_PAGE_QR. Réservée à
 * la connexion générale et aux pages qui nomment déjà Vitfix et n'ont pas de logo de cabinet.
 */
export function BandeLogoQr() {
  return (
    <div className={CLASSES_BANDE_QR}>
      <LogoVitfixSignal className="text-2xl md:text-[27px]" />
    </div>
  )
}

/** Bande noire portant le nom d'un cabinet (connexion d'un cabinet sans logo) : aucune marque Vitfix. */
export function BandeNomQr({ nom }: Readonly<{ nom: string }>) {
  return (
    <div className={CLASSES_BANDE_QR}>
      <p className={POLICE_TITRE_QR + ' text-2xl font-black leading-[1.15]! tracking-[-0.03em] text-white md:text-[27px]'}>{nom}</p>
    </div>
  )
}

/** Bande noire neutre, sans texte ni logo (page qui ne porte aucune marque Vitfix : désinscription, décision F3). */
export function BandeNeutreQr() {
  return <div aria-hidden="true" className="-mx-6 -mt-6 mb-6 h-3 bg-[#0D0D0D] md:-mx-8 md:-mt-8 md:mb-8" />
}

// ── Enveloppe ────────────────────────────────────────────────────────────────

export interface PropsEnveloppeApparenceQr {
  /** « public » : étiquettes de champ de 13 px (formulaire du QR, connexion, pages sans compte) ; « espace » : 11,5 px. */
  variante?: 'public' | 'espace'
  /** Élément posé : « div » (par défaut) ou « main » (page sans coquille). */
  balise?: 'div' | 'main'
  id?: string
  lang?: string
  className?: string
  children: ReactNode
}

/**
 * Pose l'apparence de Vitfix Signal (thème du socle, par contexte) autour d'un écran ou d'une fenêtre. À poser à chaque
 * racine du module, y compris dans une fenêtre portée par createPortal (le contexte traverse le portail, mais pas le DOM
 * du fond de page : l'élément porte sa police et son repère data-apparence). Le repère est vérifié par les tests.
 */
export function EnveloppeApparenceQr({ variante = 'espace', balise = 'div', id, lang, className = '', children }: Readonly<PropsEnveloppeApparenceQr>) {
  const Balise = balise
  return (
    <FournisseurThemeUi value={variante === 'public' ? THEME_SIGNAL_PUBLIC : THEME_SIGNAL_ESPACE}>
      <Balise id={id} lang={lang} data-apparence="vitfixsignal" className={className}>{children}</Balise>
    </FournisseurThemeUi>
  )
}
