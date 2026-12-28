/** Analyses d'appels d'offres (lib/btp/analyse-dce.ts) : dossier prêt à partir, états, raisons d'échec. */
import { describe, expect, it } from 'vitest'
import { demandeDAnalyse, dossierNet, dossierVide, fauteDuDossier, lireAnalyses, raisonDeLErreur, type SaisieDossier } from '@/lib/btp/analyse-dce'

const DOSSIER: SaisieDossier = { titre: ' École ', country: 'PT', projectType: 'Rénovation', description: ' Toiture ', budget: '50000', deadline: '2030-02-01', lots: 'Peinture\n  \n Carrelage ' }
const faute = (plus: Partial<SaisieDossier>, isPt = false) => fauteDuDossier({ ...DOSSIER, ...plus }, isPt)

describe('dossier à envoyer', () => {
  it('sans espaces inutiles ; chaque lot part sous le nom que la route lit', () => {
    expect(demandeDAnalyse(dossierNet(DOSSIER), 'intitule')).toEqual({
      country: 'PT', projectType: 'Rénovation', projectDescription: 'Toiture', budget: 50000, deadline: '2030-02-01',
      lots: [{ numero: '1', intitule: 'Peinture' }, { numero: '2', intitule: 'Carrelage' }],
    })
  })

  it('complet : rien à corriger', () => {
    expect(faute({})).toBeUndefined()
  })

  it('vide : le premier champ du formulaire est montré', () => {
    expect(fauteDuDossier(dossierVide('FR'), false)).toEqual({ champ: 'titre', message: "Indiquez le titre de l'appel d'offres" })
  })

  it.each<[keyof SaisieDossier, string, string, string]>([
    ['titre', '   ', "Indiquez le titre de l'appel d'offres", 'Indique o título do concurso'],
    ['projectType', '', 'Choisissez le type de projet', 'Escolha o tipo de projeto'],
    ['budget', '', 'Indiquez le budget estimé', 'Indique o orçamento estimado'],
    ['budget', '0', 'Indiquez le budget estimé', 'Indique o orçamento estimado'],
    ['budget', 'abc', 'Indiquez le budget estimé', 'Indique o orçamento estimado'],
    ['budget', '-5', 'Indiquez le budget estimé', 'Indique o orçamento estimado'],
    ['deadline', '', 'Indiquez la date limite de remise', 'Indique a data limite de entrega'],
    ['deadline', '0030-02-01', 'Indiquez la date limite de remise', 'Indique a data limite de entrega'],
    ['description', ' \n ', 'Décrivez le projet', 'Descreva o projeto'],
    ['lots', '\n  \n', 'Indiquez au moins un lot', 'Indique pelo menos um lote'],
    ['lots', Array.from({ length: 51 }, (_, i) => `Lot ${i}`).join('\n'), 'Indiquez 50 lots au plus', 'Indique 50 lotes, no máximo'],
    ['lots', 'x'.repeat(301), 'Raccourcissez le nom du lot le plus long', 'Encurte o nome do lote mais longo'],
  ])('%s « %.12s » : arrêté avant l\'envoi', (champ, valeur, fr, pt) => {
    expect(faute({ [champ]: valeur })).toEqual({ champ, message: fr })
    expect(faute({ [champ]: valeur }, true)).toEqual({ champ, message: pt })
  })

  it('jusqu\'aux bornes de la route : accepté', () => {
    expect(faute({ lots: Array.from({ length: 50 }, () => 'x'.repeat(300)).join('\n') })).toBeUndefined()
  })
})

describe('analyses enregistrées', () => {
  const MAINTENANT = Date.parse('2030-01-10T12:00:00Z')
  const lire = (...lignes: unknown[]) => lireAnalyses(lignes, MAINTENANT)
  const analyse = (plus: Record<string, unknown>) => ({ id: 'a', titre: 'École', country: 'FR', projectType: 'VRD', status: 'done', createdAt: '2030-01-10T11:55:00Z', ...plus })

  it('de la plus récente à la plus ancienne', () => {
    const lues = lire(analyse({ id: 'vieille', createdAt: '2030-01-01T09:00:00Z' }), analyse({ id: 'sans date', createdAt: null }), analyse({ id: 'neuve' }))
    expect(lues.map(({ id }) => id)).toEqual(['neuve', 'vieille', 'sans date'])
  })

  it.each([
    ['done', '2030-01-10T11:55:00Z', 'terminee'], ['error', '2030-01-10T11:55:00Z', 'erreur'], ['pending', '2030-01-10T11:50:00Z', 'enCours'],
    ['pending', '2030-01-10T11:49:59Z', 'interrompue'], ['pending', 'illisible', 'interrompue'], ['pending', '2030-01-10T12:00:30Z', 'enCours'],
  ])('%s, demandée à %s : %s', (status, createdAt, etat) => {
    expect(lire(analyse({ status, createdAt }))[0].etat).toBe(etat)
  })

  it('lignes abîmées : lues quand même, sans rien inventer', () => {
    expect(lire(null, 'texte', { id: 7, titre: { a: 1 }, country: 'ES', status: 3 })).toEqual([
      { id: '7', titre: '', pays: null, type: '', jour: null, etat: 'interrompue', result: undefined }])
  })
})

describe("raison d'un échec", () => {
  it.each<[unknown, string, string]>([
    [{ error: 'Réponse vide du modèle IA. Réessayez.' }, 'Réponse vide du modèle IA. Réessayez.', 'A IA não respondeu. Tente novamente.'],
    [{ error: "L’analyse par IA est indisponible pour le moment. Réessayez plus tard." }, "L'analyse par IA est indisponible pour le moment. Réessayez plus tard.", 'A análise com IA está indisponível de momento. Tente mais tarde.'],
    [{ error: 'TypeError: Failed to fetch' }, 'La connexion a été coupée avant la réponse. Réessayez.', 'A ligação foi interrompida antes da resposta. Tente novamente.'],
    [{ error: 'Too many requests' }, 'Trop de demandes à la suite. Attendez une minute.', 'Demasiados pedidos seguidos. Aguarde um minuto.'],
    [{ error: 'lots.0.intitule: Required' }, "L'analyse a échoué. Lancez-en une nouvelle.", 'A análise falhou. Inicie uma nova.'],
    [null, "L'analyse a échoué. Lancez-en une nouvelle.", 'A análise falhou. Inicie uma nova.'],
    [{ error: { code: 1 } }, "L'analyse a échoué. Lancez-en une nouvelle.", 'A análise falhou. Inicie uma nova.'],
  ])('%j', (result, fr, pt) => {
    expect(raisonDeLErreur(result, false)).toBe(fr)
    expect(raisonDeLErreur(result, true)).toBe(pt)
  })
})
