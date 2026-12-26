// Mon profil d'une société BTP : informations légales, assurance et médiation. Le pays de la fiche décide du registre, des
// codes, des obligations et des exemples ; la langue de l'écran, des mots. Les valeurs enregistrées ne changent pas.

import type { Country } from '@/lib/config/companyTypes'

interface TextesLegaux {
  titre: string
  registre: string
  exempleRegistre: string
  activite: string
  exempleActivite: string
  exempleTva: string
  assurance: string
  exempleAssureur: string
  exempleCouverture: string
  mediateur: string
  exempleMediateur: string
  siteMediateur: string
  exempleSite: string
}

export const TEXTES_LEGAUX: Readonly<Record<Country, Readonly<Record<'fr' | 'pt', TextesLegaux>>>> = {
  FR: {
    fr: {
      titre: 'Informations légales (Kbis)', registre: 'RCS / RM', exempleRegistre: 'RM Marseille 953951589',
      activite: 'Code APE / NAF', exempleActivite: '4339Z', exempleTva: 'FR00 123456789',
      assurance: 'Mention obligatoire BTP : RC Pro / Décennale (Loi Pinel 2014) + médiateur de la consommation.',
      exempleAssureur: 'Ex : MAAF Assurances', exempleCouverture: 'France métropolitaine',
      mediateur: 'Nom du médiateur conso', exempleMediateur: 'Ex : Médiation de la consommation — CNPM',
      siteMediateur: 'Site web du médiateur', exempleSite: 'https://www.cnpm-mediation.fr',
    },
    pt: {
      titre: 'Informações legais (Kbis)', registre: 'Registo francês (RCS / RM)', exempleRegistre: 'Ex.: RM Marseille 953951589',
      activite: 'Código de atividade (APE / NAF)', exempleActivite: 'Ex.: 4339Z', exempleTva: 'FR00 123456789',
      assurance: 'Menção obrigatória na construção em França: RC profissional / garantia decenal (lei Pinel de 2014) e mediador do consumo.',
      exempleAssureur: 'Ex.: MAAF Assurances', exempleCouverture: 'France métropolitaine',
      mediateur: 'Nome do mediador do consumo', exempleMediateur: 'Ex.: Médiation de la consommation, CNPM',
      siteMediateur: 'Sítio web do mediador', exempleSite: 'https://www.cnpm-mediation.fr',
    },
  },
  // Aucune loi citée : la mention française (loi Pinel 2014) ne vaut pas au Portugal.
  PT: {
    fr: {
      titre: 'Informations légales (certidão permanente)', registre: 'Registre du commerce portugais', exempleRegistre: 'Ex : Conservatória de Lisboa 12345',
      activite: 'Code d’activité (CAE)', exempleActivite: 'Ex : 43390', exempleTva: 'PT123456789',
      assurance: 'Repris sur tous vos devis et factures : assurance de responsabilité civile professionnelle / garantie décennale et organisme de règlement extrajudiciaire des litiges (RAL).',
      exempleAssureur: 'Ex : Fidelidade', exempleCouverture: 'Portugal continental',
      mediateur: 'Organisme de règlement des litiges (RAL)', exempleMediateur: 'Ex : Centro de Arbitragem de Conflitos de Consumo',
      siteMediateur: 'Site web de l’organisme RAL', exempleSite: 'https://www.example.com',
    },
    pt: {
      titre: 'Informações legais (Certidão permanente)', registre: 'Registo comercial', exempleRegistre: 'Ex.: Conservatória de Lisboa 12345',
      activite: 'Código de atividade (CAE)', exempleActivite: 'Ex.: 43390', exempleTva: 'PT123456789',
      assurance: 'Retomados em todos os seus orçamentos e faturas: seguro de responsabilidade civil profissional / garantia decenal e entidade de resolução alternativa de litígios (RAL).',
      exempleAssureur: 'Ex.: Fidelidade', exempleCouverture: 'Portugal continental',
      mediateur: 'Entidade de resolução de litígios (RAL)', exempleMediateur: 'Ex.: Centro de Arbitragem de Conflitos de Consumo',
      siteMediateur: 'Sítio web da entidade RAL', exempleSite: 'https://www.example.com',
    },
  },
}
