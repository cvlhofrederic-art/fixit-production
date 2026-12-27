import { TEXTES_LEGAUX } from '@/components/dashboard/reglages-textes-legaux'
import type { Country } from '@/lib/config/companyTypes'
import { apostropheDroite } from '../commun/formats'

type Langue = 'fr' | 'pt'

/** Titres et mots de la maquette, écrite pour une société portugaise ; une société française garde les siens. */
const DE_LA_MAQUETTE: Readonly<Record<Langue, { titre: string; registre: string }>> = {
  fr: { titre: 'Informations légales (extrait du registre du commerce)', registre: 'Registre du commerce' },
  pt: { titre: 'Informações legais (Certidão permanente)', registre: 'Registo comercial' },
}
const ASSURANCE: Readonly<Record<Country, Record<Langue, string>>> = {
  PT: { fr: 'Assurance et règlement des litiges', pt: 'Seguro e resolução de litígios' },
  FR: { fr: 'Assurance et médiation', pt: 'Seguro e mediação' },
}

/** Le pays de la fiche décide du registre, des codes et des exemples ; la langue de l'écran, des mots. */
export function motsLegaux(pays: Country, isPt: boolean) {
  const langue = isPt ? 'pt' : 'fr'
  const mots = { ...TEXTES_LEGAUX[pays][langue], ...(pays === 'PT' ? DE_LA_MAQUETTE[langue] : undefined), titreAssurance: ASSURANCE[pays][langue] }
  return Object.fromEntries(Object.entries(mots).map(([cle, texte]) => [cle, apostropheDroite(texte)])) as typeof mots
}
