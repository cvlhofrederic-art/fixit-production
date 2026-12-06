// Entité légale VITFIX au Portugal : source unique pour le JSON-LD (nœud `#business`),
// les pages légales et les pages de contact. Phase 1 du plan SEO PT (13/10/2026).
//
// Adresse postale fournie par le propriétaire le 13/10/2026. NIPC : lib/constants.ts.
// Entité légale (06/12/2026, décision du propriétaire) : VITFIX CONSTRUÇÕES, LDA, société par quotas,
// et non plus l'entrepreneur individuel. « VITFIX » reste le nom commercial.
// Données du registre : certidão permanente de registo comercial (publique, code d'accès 0351-7551-6018,
// valable jusqu'au 28/12/2026) ; seules les mentions utiles aux avis légaux y sont reprises.
// Aucun établissement dans les 22 concelhos couverts : les pages métier x ville décrivent
// un `Service` avec `areaServed`, jamais un `LocalBusiness` par ville.

import { CONTACT_EMAIL, PHONE_PT, PT_NIF_EMPRESA } from '@/lib/constants'

/** Raison sociale (firma) de l'entité légale, telle qu'elle figure sur la certidão permanente. */
export const RAISON_SOCIALE_PT = 'VITFIX CONSTRUÇÕES, LDA'

/** Forme juridique : société par quotas (suffixe « Lda. » obligatoire dans la firma, CSC art. 200). */
export const FORME_JURIDIQUE_PT = 'Sociedade por Quotas'

/** NIPC affiché (519 618 300). */
export const NIPC_PT_TEXTE = PT_NIF_EMPRESA.replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

/** Siège tel qu'inscrit au registre commercial : pour les avis légaux (l'adresse postale courte reste `ADRESSE_PT_TEXTE`). */
export const SEDE_REGISTADA_PT_TEXTE = 'Avenida Doutor Artur de Melo e Castro, 109, Bloco B, 6.º Dto. Frente, 4630-204 Marco de Canaveses'

/** Capital social inscrit au registre. */
export const CAPITAL_SOCIAL_PT_TEXTE = '5.000,00 €'

/** Conservatória qui tient la matrícula (le numéro de matrícula est le NIPC). */
export const CONSERVATORIA_PT_TEXTE = 'Conservatória do Registo Predial/Comercial de Odivelas'

/** Constitution de la société (délibération et demande d'inscription du 08/09/2026) : `foundingDate` du JSON-LD. */
export const DATA_CONSTITUICAO_PT = '2026-09-08'

export const ENTITE_PT = {
  /** Identifiant du nœud entreprise commun à tout le site (components/common/CoquilleRacine.tsx, rendu par chaque layout racine). */
  id: 'https://vitfix.io/#business',
  nome: 'VITFIX',
  legalName: RAISON_SOCIALE_PT,
  nif: PT_NIF_EMPRESA,
  taxID: `PT${PT_NIF_EMPRESA}`,
  telephone: PHONE_PT,
  email: CONTACT_EMAIL,
  url: 'https://vitfix.io',
  foundingDate: DATA_CONSTITUICAO_PT,
  adresse: {
    '@type': 'PostalAddress',
    streetAddress: 'Av. Dr. Artur Melo e Castro 109',
    postalCode: '4630-204',
    addressLocality: 'Marco de Canaveses',
    addressRegion: 'Porto',
    addressCountry: 'PT',
  },
} as const

/** Adresse sur une ligne, pour les pages légales et de contact. */
export const ADRESSE_PT_TEXTE = `${ENTITE_PT.adresse.streetAddress}, ${ENTITE_PT.adresse.postalCode} ${ENTITE_PT.adresse.addressLocality}`

/** Numéro affiché (+351 912 014 971). */
export const TELEFONE_PT_TEXTE = PHONE_PT.replace(/^\+351(\d{3})(\d{3})(\d{3})$/, '+351 $1 $2 $3')
