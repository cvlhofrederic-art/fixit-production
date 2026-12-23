// Textes de la page d'invitation d'un résident, en français et en portugais du Portugal, côte à côte : TEXTES.titre[langue].
// Les clés de MESSAGES et d'ERREURS sont les codes de /api/coproprietaire/invitation, plus ceux que la page constate
// elle-même.

import type { LangueCopro } from '@/lib/coproprietaire/textes'
import type { DefautMotDePasse } from '@/lib/equipe/mot-de-passe-invitation'

export interface Invitation {
  /** E-mail en partie masqué. */
  email: string
  nom: string
  cabinet: string
  immeuble: string
  /** Vrai : le mot de passe de ce compte est demandé ; faux : le résident en choisit un. */
  compteExistant: boolean
}

/** Écran sans formulaire : lien refusé, page non chargée (reseau), ou espace ouvert sans session (ouvert). */
export type CleMessage = 'invalide' | 'expiree' | 'deja_utilisee' | 'autre_espace' | 'reseau' | 'ouvert'

/** Message sous le formulaire, qui reste affiché. */
export type CleErreur = DefautMotDePasse | 'differents' | 'mot_de_passe_refuse' | 'mot_de_passe_incorrect' | 'trop' | 'reseau' | 'erreur'

type Bilingue = Record<LangueCopro, string>

export const TEXTES = {
  titre: { fr: 'Ouvrir votre espace', pt: 'Abrir o seu espaço' },
  verification: { fr: 'Vérification de votre invitation…', pt: 'A verificar o seu convite…' },
  ouverture: { fr: 'Ouverture de votre espace…', pt: 'A abrir o seu espaço…' },
  intro: {
    fr: ({ nom, cabinet, immeuble }: Invitation) =>
      `${nom ? `Bonjour ${nom}. ` : ''}${cabinet || 'Votre syndic'} vous donne accès à votre espace en ligne${immeuble ? `, pour l’immeuble ${immeuble}` : ''}.`,
    pt: ({ nom, cabinet, immeuble }: Invitation) =>
      `${nom ? `Olá ${nom}. ` : ''}${cabinet || 'O administrador do seu condomínio'} dá-lhe acesso ao seu espaço online${immeuble ? `, para o edifício ${immeuble}` : ''}.`,
  },
  compteNeuf: {
    fr: (email: string) => `Vous vous connecterez avec l’adresse ${email} et le mot de passe que vous choisissez ici.`,
    pt: (email: string) => `Vai iniciar sessão com o e-mail ${email} e a palavra-passe que escolher aqui.`,
  },
  compteExistant: {
    fr: (email: string) => `Vous avez déjà un compte VITFIX avec l’adresse ${email}. Tapez son mot de passe pour ouvrir cet accès.`,
    pt: (email: string) => `Já tem uma conta VITFIX com o e-mail ${email}. Escreva a palavra-passe dessa conta para abrir este acesso.`,
  },
  motDePasse: { fr: 'Votre mot de passe', pt: 'A sua palavra-passe' },
  motDePasseAide: { fr: '8 caractères au moins, avec une majuscule et un chiffre.', pt: 'Pelo menos 8 caracteres, com uma maiúscula e um número.' },
  confirmation: { fr: 'Le même mot de passe, une seconde fois', pt: 'A mesma palavra-passe, uma segunda vez' },
  motDePasseDuCompte: { fr: 'Mot de passe de votre compte', pt: 'Palavra-passe da sua conta' },
  ouvrir: { fr: 'Ouvrir mon espace', pt: 'Abrir o meu espaço' },
  envoi: { fr: 'Ouverture…', pt: 'A abrir…' },
  oublie: { fr: 'Mot de passe oublié ?', pt: 'Esqueceu-se da palavra-passe?' },
  // Le nouveau mot de passe se choisit sur une autre page, qui ne ramène pas ici.
  oublieSuite: {
    fr: 'Touchez aussi ce lien si vous n’en avez jamais choisi (connexion avec Google, par exemple). Une fois le mot de passe choisi, rouvrez le lien de votre invitation.',
    pt: 'Toque também aqui se nunca escolheu nenhuma (início de sessão com o Google, por exemplo). Depois de escolher a palavra-passe, abra novamente o link do seu convite.',
  },
  seConnecter: { fr: 'Se connecter', pt: 'Iniciar sessão' },
  reessayer: { fr: 'Réessayer', pt: 'Tentar novamente' },
}

export const MESSAGES: Record<CleMessage, { titre: Bilingue; texte: Bilingue }> = {
  invalide: {
    titre: { fr: 'Ce lien n’est plus valable', pt: 'Este link já não é válido' },
    texte: {
      fr: 'Ouvrez le dernier e-mail d’invitation que vous avez reçu, ou demandez à votre syndic de vous en renvoyer un.',
      pt: 'Abra o último e-mail de convite que recebeu ou peça ao seu administrador que lhe envie outro.',
    },
  },
  expiree: {
    titre: { fr: 'Cette invitation a expiré', pt: 'Este convite expirou' },
    texte: {
      fr: 'Elle était valable 7 jours. Demandez à votre syndic de vous la renvoyer.',
      pt: 'Era válido por 7 dias. Peça ao seu administrador que lho reenvie.',
    },
  },
  deja_utilisee: {
    titre: { fr: 'Votre espace est déjà ouvert', pt: 'O seu espaço já está aberto' },
    texte: {
      fr: 'Connectez-vous avec votre adresse e-mail et votre mot de passe.',
      pt: 'Inicie sessão com o seu e-mail e a sua palavra-passe.',
    },
  },
  autre_espace: {
    titre: { fr: 'Cette adresse a déjà un autre compte VITFIX', pt: 'Este e-mail já tem outra conta VITFIX' },
    texte: {
      fr: 'Un compte client ou professionnel existe déjà avec votre adresse e-mail : il ne peut pas devenir un compte de résident. Donnez une autre adresse à votre syndic, qui vous y renverra l’invitation.',
      pt: 'Já existe uma conta de cliente ou de profissional com o seu e-mail: não pode passar a ser uma conta de residente. Indique outro e-mail ao seu administrador, que lhe reenviará o convite.',
    },
  },
  reseau: {
    titre: { fr: 'Votre invitation n’a pas pu être vérifiée', pt: 'Não foi possível verificar o seu convite' },
    texte: {
      fr: 'Réessayez dans un instant. Si cela continue, vérifiez votre connexion à Internet.',
      pt: 'Tente novamente dentro de instantes. Se o problema persistir, verifique a sua ligação à Internet.',
    },
  },
  ouvert: {
    titre: { fr: 'Votre espace est ouvert', pt: 'O seu espaço está aberto' },
    texte: {
      fr: 'Connectez-vous avec votre adresse e-mail et votre mot de passe.',
      pt: 'Inicie sessão com o seu e-mail e a sua palavra-passe.',
    },
  },
}

export const ERREURS: Record<CleErreur, Bilingue> = {
  longueur: { fr: 'Le mot de passe doit avoir au moins 8 caractères.', pt: 'A palavra-passe deve ter pelo menos 8 caracteres.' },
  majuscule: { fr: 'Le mot de passe doit contenir une majuscule.', pt: 'A palavra-passe deve conter uma maiúscula.' },
  chiffre: { fr: 'Le mot de passe doit contenir un chiffre.', pt: 'A palavra-passe deve conter um número.' },
  differents: { fr: 'Les deux mots de passe sont différents.', pt: 'As duas palavras-passe são diferentes.' },
  mot_de_passe_refuse: {
    fr: 'Ce mot de passe n’est pas accepté : choisissez-en un autre, plus difficile à deviner et de 72 caractères au plus.',
    pt: 'Esta palavra-passe não é aceite: escolha outra, mais difícil de adivinhar e com 72 caracteres no máximo.',
  },
  mot_de_passe_incorrect: {
    fr: 'Ce n’est pas le mot de passe de votre compte. Réessayez, ou touchez « Mot de passe oublié ? ».',
    pt: 'Não é a palavra-passe da sua conta. Tente novamente ou toque em « Esqueceu-se da palavra-passe? ».',
  },
  trop: {
    fr: 'Trop d’essais en peu de temps. Patientez quelques minutes, puis réessayez.',
    pt: 'Demasiadas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
  },
  reseau: {
    fr: 'La connexion a été coupée. Vérifiez votre accès à Internet, puis réessayez.',
    pt: 'A ligação foi interrompida. Verifique o seu acesso à Internet e tente novamente.',
  },
  erreur: {
    fr: 'Votre espace n’a pas pu être ouvert. Réessayez dans un instant.',
    pt: 'Não foi possível abrir o seu espaço. Tente novamente dentro de instantes.',
  },
}
