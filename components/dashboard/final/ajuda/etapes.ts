import { Contact, FileText, HardHat, User, Users, type LucideIcon } from 'lucide-react'
import type { EtapeDuGuide } from '@/hooks/dashboard/useGuideDemarrage'
import { NUMERO_SOCIETE } from '@/lib/aide'
import type { Country } from '@/lib/config/companyTypes'
import type { TeinteTuile } from '../commun/Etiquettes'

interface Etape {
  cle: EtapeDuGuide
  icone: LucideIcon
  teinte: TeinteTuile
  titre: string
  texte: string
  /** Écran où l'étape se fait, et son nom dans le menu. */
  ecran: string
  lien: string
}

type Apparence = Pick<Etape, 'cle' | 'icone' | 'teinte' | 'ecran'>
type Mots = Pick<Etape, 'titre' | 'texte' | 'lien'>

const ETAPES: readonly Apparence[] = [
  { cle: 'profil', icone: User, teinte: 'y', ecran: 'settings' },
  { cle: 'equipe', icone: Users, teinte: 'b', ecran: 'gestion_comptes' },
  { cle: 'catalogue', icone: Contact, teinte: 'p', ecran: 'clients' },
  { cle: 'devis', icone: FileText, teinte: 'a', ecran: 'devis' },
  { cle: 'chantier', icone: HardHat, teinte: 't', ecran: 'chantiers' },
]

const motsPortugais = (numero: string): Readonly<Record<EtapeDuGuide, Mots>> => ({
  profil: {
    titre: 'Complete o perfil da empresa', lien: 'Abrir O meu perfil',
    texte: `Em O meu perfil, importe o logótipo e preencha as menções legais, o seguro e o IBAN: aparecem automaticamente nos PDF dos orçamentos e das faturas, com o ${numero} indicado no registo. Carregue os documentos da empresa em Conformidade.`,
  },
  equipe: {
    titre: 'Crie a equipa', lien: 'Abrir Contas de utilizadores',
    texte: 'Em Contas de utilizadores, crie as contas com o papel de cada pessoa; em Equipas, organize os encarregados e os operários.',
  },
  catalogue: {
    titre: 'Prepare clientes e catálogo', lien: 'Abrir Clientes',
    texte: 'Adicione os clientes em Clientes e os serviços e materiais, com os seus preços, em Serviços: ficam disponíveis ao preencher os orçamentos.',
  },
  devis: {
    titre: 'Faça o primeiro orçamento', lien: 'Abrir Orçamentos',
    texte: 'Em Orçamentos, crie o documento, verifique a conformidade legal e carregue em Validar e guardar; depois, crie a obra em Obras e escolha a equipa.',
  },
  chantier: {
    titre: 'Acompanhe a obra', lien: 'Abrir Obras',
    texte: 'Registe as horas, crie os autos de medição, emita as faturas e veja a margem de cada obra em Rentabilidade.',
  },
})

const motsFrancais = (numero: string): Readonly<Record<EtapeDuGuide, Mots>> => ({
  profil: {
    titre: "Complétez le profil de l'entreprise", lien: 'Ouvrir Mon profil',
    texte: `Dans Mon profil, importez le logo et renseignez les mentions légales, l'assurance et l'IBAN\u00a0: ils apparaissent automatiquement sur les PDF des devis et des factures, avec le ${numero} donné à l'inscription. Déposez les documents de l'entreprise dans Conformité.`,
  },
  equipe: {
    titre: "Créez l'équipe", lien: 'Ouvrir Comptes utilisateurs',
    texte: "Dans Comptes utilisateurs, créez les comptes avec le rôle de chacun\u00a0; dans Équipes, organisez les chefs d'équipe et les ouvriers.",
  },
  catalogue: {
    titre: 'Préparez clients et catalogue', lien: 'Ouvrir Clients',
    texte: 'Ajoutez les clients dans Clients et les prestations et matériaux, avec leurs prix, dans Prestations\u00a0: ils seront disponibles en remplissant les devis.',
  },
  devis: {
    titre: 'Faites le premier devis', lien: 'Ouvrir Devis',
    texte: "Dans Devis, créez le document, vérifiez la conformité légale et cliquez sur Valider et enregistrer\u00a0; ensuite, créez le chantier dans Chantiers et affectez-y l'équipe.",
  },
  chantier: {
    titre: 'Suivez le chantier', lien: 'Ouvrir Chantiers',
    texte: 'Pointez les heures, créez les situations de travaux, émettez les factures et suivez la marge de chaque chantier dans Rentabilité.',
  },
})

/** Étapes du guide, dans l'ordre. `pays` : celui de la société, qui dit son numéro. */
export function etapesDuGuide(isPt: boolean, pays: Country): Etape[] {
  const mots = (isPt ? motsPortugais : motsFrancais)(NUMERO_SOCIETE[pays])
  return ETAPES.map((etape) => ({ ...etape, ...mots[etape.cle] }))
}
