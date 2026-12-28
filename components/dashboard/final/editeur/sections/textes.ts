// Textes de droit des sections du devis et de la facture, et de quoi les choisir.
import { useLocale } from '@/lib/i18n/context'
import { useCadre } from '../cadre'

/**
 * Le droit suit le pays de la société, les mots suivent la langue de l'écran. `cle` : le texte français du formulaire actuel,
 * que son dictionnaire (lib/devis-btp-traduction) donne aussi en portugais pour une société portugaise. Les deux autres
 * sont les cas croisés : le formulaire y citait la loi de l'autre pays.
 */
export interface TexteDeDroit {
  cle: string
  /** Société portugaise, écran en français. */
  frAuPortugal: string
  /** Société française, écran en portugais. */
  ptEnFrance: string
}

export const CONFORMITE: TexteDeDroit = {
  cle: 'Ce document respecte les obligations légales françaises (Code de commerce, Code de la consommation). Toutes les mentions obligatoires sont incluses.',
  frAuPortugal: 'Ce document respecte les obligations légales portugaises. Toutes les mentions obligatoires sont incluses.',
  ptEnFrance: 'As menções exigidas pela lei francesa (Code de commerce, Code de la consommation) são acrescentadas automaticamente ao documento.',
}

export const AIDES_DES_TYPES: Readonly<Record<'standard' | 'acompte' | 'situation' | 'avoir', TexteDeDroit>> = {
  standard: {
    cle: 'Émise après prestation (cas général, art. 289 CGI)',
    frAuPortugal: 'Émise après la prestation (cas général)',
    ptEnFrance: 'Emitida após a prestação (caso geral, art. 289 do CGI)',
  },
  acompte: {
    cle: 'Versement reçu avant prestation — TVA exigible à l’encaissement',
    frAuPortugal: "Versement reçu avant la prestation : TVA exigible à l'encaissement",
    ptEnFrance: 'Pagamento recebido antes da prestação: IVA devido no recebimento',
  },
  situation: {
    cle: 'BTP chantier long — facturation à l’avancement',
    frAuPortugal: "Chantier long : facturation à l'avancement",
    ptEnFrance: 'Obra de longa duração: faturação por avanço',
  },
  avoir: {
    cle: 'Annulation totale ou partielle d’une facture — montants négatifs (art. 272 CGI)',
    frAuPortugal: "Annulation totale ou partielle d'une facture : montants négatifs",
    ptEnFrance: 'Anulação total ou parcial de uma fatura: montantes negativos (art. 272 do CGI)',
  },
}

export const LIMITES_DU_MOTIF: TexteDeDroit = {
  cle: '(5–500 chars, preuve fiscale L123-22)',
  frAuPortugal: '(5 à 500 caractères)',
  ptEnFrance: '(5 a 500 caracteres, prova fiscal L123-22)',
}

export const AUTOLIQUIDATION: TexteDeDroit = {
  cle: "La TVA n'est pas collectée par votre société — elle est due par le donneur d'ordre. Les taux TVA des lignes sont ignorés au PDF, le total apparaît comme «\u00a0TOTAL NET\u00a0» avec la mention obligatoire «\u00a0Autoliquidation : article 283, 2 nonies du CGI\u00a0».",
  frAuPortugal: "La TVA n'est pas collectée par votre société : elle est due par l'acquéreur. Les taux des lignes sont ignorés au PDF et le total apparaît sans TVA, avec la mention d'autoliquidation.",
  ptEnFrance: 'O IVA não é liquidado pela sua empresa: é devido pelo adjudicante. As taxas das linhas são ignoradas no PDF e o total aparece líquido, com a menção obrigatória do artigo 283, 2 nonies do CGI.',
}

export const CONDITIONS_DE_L_AUTOLIQUIDATION: TexteDeDroit = {
  cle: 'client professionnel, SIRET renseigné, votre N° TVA intracom renseigné.',
  frAuPortugal: 'client professionnel, NIF renseigné, votre N° TVA intracom renseigné.',
  ptEnFrance: 'cliente profissional, número fiscal do cliente indicado, o seu n.º de IVA intracomunitário indicado.',
}

export const SOUS_TRAITANCE: TexteDeDroit = {
  cle: "Ces informations caractérisent la sous-traitance (loi n° 75-1334) et apparaissent sur le devis. Le donneur d'ordre est automatiquement renseigné depuis le client. Si laissé vide, le PDF utilise l'adresse d'intervention comme maître d'ouvrage final.",
  frAuPortugal: "Ces informations caractérisent la sous-traitance. Le donneur d'ordre est automatiquement renseigné depuis le client.",
  ptEnFrance: 'Estas informações caracterizam a subempreitada (lei francesa n.º 75-1334) e aparecem no orçamento. O adjudicante é preenchido a partir do cliente. Se ficar vazio, o PDF usa o local de intervenção como dono da obra final.',
}

export const VERROUILLES: TexteDeDroit = {
  cle: 'Raison sociale et SIRET verrouillés — données issues du Kbis',
  frAuPortugal: "Dénomination et NIF verrouillés : données de l'inscription",
  ptEnFrance: 'Denominação social e número fiscal bloqueados: dados da inscrição',
}

export const STATUT_VERROUILLE: TexteDeDroit = {
  cle: "Défini à l'inscription (Kbis) — non modifiable",
  frAuPortugal: "Défini à l'inscription, non modifiable",
  ptEnFrance: 'Definida na inscrição, não editável',
}

export const ASSURANCE_OBLIGATOIRE: readonly [titre: TexteDeDroit, texte: TexteDeDroit] = [
  {
    cle: 'OBLIGATOIRE : Assurance Décennale / RC Pro (Loi Pinel 2014)',
    frAuPortugal: 'OBLIGATOIRE : Assurance de responsabilité civile',
    ptEnFrance: 'OBRIGATÓRIO: Seguro decenal / RC profissional (lei francesa Pinel de 2014)',
  },
  {
    cle: "Mention obligatoire sur tous les devis et factures BTP — Absence sanctionnée jusqu'à 75 000 €",
    frAuPortugal: 'Mention obligatoire sur tous les devis et factures de construction',
    ptEnFrance: 'Menção obrigatória em todos os orçamentos e faturas de construção: a sua falta é punida até 75 000 €',
  },
]

export const MEDIATEUR_OBLIGATOIRE: readonly [titre: TexteDeDroit, texte: TexteDeDroit] = [
  {
    cle: 'OBLIGATOIRE : Médiateur de la consommation (depuis 01/01/2016)',
    frAuPortugal: 'OBLIGATOIRE : Entité de résolution alternative des litiges (RAL)',
    ptEnFrance: 'OBRIGATÓRIO: Mediador de consumo (desde 01/01/2016)',
  },
  {
    cle: "Tout professionnel doit communiquer les coordonnées de son médiateur — Absence sanctionnée jusqu'à 15 000 €",
    frAuPortugal: 'Tout professionnel doit indiquer une entité RAL (loi n° 144/2015)',
    ptEnFrance: 'Todo o profissional deve comunicar os contactos do seu mediador: a sua falta é punida até 15 000 €',
  },
]

/** Exemple d'un champ : une donnée du pays de la société. Le portugais du dictionnaire est écrit pour une société portugaise. */
interface Exemples { FR: string; PT: string }
const EXEMPLES = {
  registre: { FR: 'RCS Marseille 123 456 789', PT: 'Alvará IMPIC n.º 12345' },
  taxe: { FR: 'FR 00 123456789', PT: 'PT 123456789' },
  activite: { FR: '4339Z', PT: '43390' },
  email: { FR: 'contact@example.com', PT: 'contacto@example.com' },
  telephone: { FR: '06 12 34 56 78', PT: '912 345 678' },
  capital: { FR: '10 000 €', PT: '5 000 €' },
  assureur: { FR: 'MAAF Assurances', PT: 'Fidelidade Seguros' },
  police: { FR: 'RC-2024-123456', PT: 'RC-2024-123456' },
  mediateur: { FR: 'Médiation de la consommation — CNPM', PT: 'CNIACC' },
  siteMediateur: { FR: 'https://www.cnpm-mediation.fr', PT: 'https://www.cniacc.pt' },
  lieu: { FR: 'Résidence Le Mail, 15 rue des Lilas, 13001 Marseille', PT: 'Edifício Atlântico, Rua das Flores 15, 4050-262 Porto' },
  facture: { FR: 'FACT-2026-013', PT: 'FT-2026-013' },
} as const satisfies Record<string, Exemples>

/** Langue de l'écran, pays de la société, et les textes qui en dépendent. */
export function useTextes() {
  const isPt = useLocale() === 'pt'
  const { ed: { langueDoc, tx } } = useCadre()
  const enPortugal = langueDoc === 'pt'
  return {
    isPt, enPortugal, tx,
    droit: ({ cle, frAuPortugal, ptEnFrance }: TexteDeDroit): string => {
      if (isPt === enPortugal) return tx(cle)
      return isPt ? ptEnFrance : frAuPortugal
    },
    exemple: (nom: keyof typeof EXEMPLES): string => `${isPt ? 'Ex.: ' : 'Ex.\u00a0: '}${EXEMPLES[nom][enPortugal ? 'PT' : 'FR']}`,
    /** Exemple du formulaire actuel (« Ex : 3 »), écrit comme les autres de l'écran. */
    exempleDe: (cle: string): string => tx(cle).replace(/^Ex\s?:\s?/, isPt ? 'Ex.: ' : 'Ex.\u00a0: '),
    /** Numéro fiscal d'une société ou d'un client professionnel : le nom que son pays lui donne. */
    numeroFiscal: isPt || enPortugal ? 'NIF' : 'SIRET',
  }
}

/** Numéro fiscal par groupes de trois chiffres, les cinq derniers d'un SIRET ensemble ; toute autre écriture reste telle quelle. */
export function numeroLisible(numero: string): string {
  const ecrit = numero.replaceAll(/\s/g, '')
  if (!/^(?:\d{9}|\d{14})$/.test(ecrit)) return numero
  return [ecrit.slice(0, 3), ecrit.slice(3, 6), ecrit.slice(6, 9), ecrit.slice(9)].filter(Boolean).join(' ')
}
