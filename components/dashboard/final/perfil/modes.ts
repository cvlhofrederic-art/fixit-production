import { Banknote, FilePenLine, FileText, Landmark, Layers, Link, Pencil, Smartphone, type LucideIcon } from 'lucide-react'
import { formatIban, type PaymentMode } from '@/hooks/dashboard/useModesDePaiement'
import type { Country } from '@/lib/config/companyTypes'
import type { TeinteTuile } from '../commun/Etiquettes'

type Mots = Readonly<{ fr: string; pt: string }>

interface ChampDuMode {
  cle: 'iban' | 'bic' | 'titulaire' | 'lien' | 'ordre' | 'description'
  libelle: Mots
  icone: LucideIcon
  couleur: TeinteTuile
  exemple?: (pays: Country, isPt: boolean) => string
  aide?: Mots
}

interface ModeDecrit {
  nom: Mots
  /** Dans la légende de l'indicateur. */
  court: Mots
  icone: LucideIcon
  couleur: TeinteTuile
  champs: readonly ChampDuMode[]
  /** Ligne imprimée sur le document. */
  apercu: (mode: PaymentMode, isPt: boolean) => string
}

const A_REMPLIR = '…'

const MODES: Readonly<Record<PaymentMode['type'], ModeDecrit>> = {
  virement: {
    nom: { fr: 'Virement bancaire', pt: 'Transferência bancária' }, court: { fr: 'Virement', pt: 'Transferência' }, icone: Landmark, couleur: 'g',
    champs: [
      { cle: 'iban', libelle: { fr: 'IBAN', pt: 'IBAN' }, icone: Landmark, couleur: 'g', exemple: (pays) => (pays === 'PT' ? 'PT50 XXXX XXXX XXXX' : 'FR76 XXXX XXXX XXXX') },
      { cle: 'bic', libelle: { fr: 'BIC', pt: 'BIC' }, icone: Pencil, couleur: 'a', exemple: (pays) => (pays === 'PT' ? 'XXXXPTPL' : 'XXXXFRPP') },
      { cle: 'titulaire', libelle: { fr: 'Titulaire', pt: 'Titular' }, icone: Pencil, couleur: 'a' },
    ],
    apercu: ({ iban, titulaire }, isPt) => `${isPt ? 'Transferência bancária:' : 'Virement :'} ${iban ? formatIban(iban) : A_REMPLIR}, ${titulaire || A_REMPLIR}`,
  },
  stripe: {
    nom: { fr: 'Paiement en ligne Stripe', pt: 'Pagamento online Stripe' }, court: { fr: 'Stripe', pt: 'Stripe' }, icone: Smartphone, couleur: 'v',
    champs: [{
      cle: 'lien', libelle: { fr: 'Lien de paiement', pt: 'Link de pagamento' }, icone: Link, couleur: 'b', exemple: () => 'https://',
      aide: { fr: 'Le client paiera directement depuis ce lien.', pt: 'O cliente pagará diretamente a partir desta ligação.' },
    }],
    apercu: ({ lien }, isPt) => `${isPt ? 'Pagamento online:' : 'Paiement en ligne :'} ${lien || A_REMPLIR}`,
  },
  cheque: {
    nom: { fr: 'Chèque', pt: 'Cheque' }, court: { fr: 'Chèque', pt: 'Cheque' }, icone: FilePenLine, couleur: 'b',
    champs: [{ cle: 'ordre', libelle: { fr: "À l'ordre de", pt: 'À ordem de' }, icone: Pencil, couleur: 'a' }],
    apercu: ({ ordre }, isPt) => `${isPt ? 'Cheque à ordem de:' : "Chèque à l'ordre de :"} ${ordre || A_REMPLIR}`,
  },
  especes: {
    nom: { fr: 'Espèces', pt: 'Numerário' }, court: { fr: 'Espèces', pt: 'Numerário' }, icone: Banknote, couleur: 'y', champs: [],
    apercu: (_, isPt) => (isPt ? 'Numerário' : 'Espèces'),
  },
  autre: {
    nom: { fr: 'Autre', pt: 'Outro' }, court: { fr: 'Autre', pt: 'Outro' }, icone: Layers, couleur: 'm',
    champs: [{
      cle: 'description', libelle: { fr: 'Description', pt: 'Descrição' }, icone: FileText, couleur: 'a',
      exemple: (_, isPt) => (isPt ? 'PayPal, MB WAY, transferência internacional…' : 'PayPal, Lydia, virement étranger…'),
    }],
    apercu: ({ description }, isPt) => description || (isPt ? 'Outro modo de pagamento' : 'Autre mode de paiement'),
  },
}

/** Un moyen que ce logiciel ne connaît pas reste enregistré, sans être montré. */
export const modeDecrit = (type: string): ModeDecrit | undefined => (Object.hasOwn(MODES, type) ? MODES[type as PaymentMode['type']] : undefined)
