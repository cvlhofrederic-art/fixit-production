/** Bourse d'opportunités : ce que l'écran lit dans une annonce, une candidature ou une erreur du serveur (lib/marches). */
import { describe, expect, it, vi } from 'vitest'
import {
  bilanDeLaBourse, budgetDe, categorieConnue, estComplete, estDansLaCategorie, estExpiree, estNouvelle, estUrgente, jourDe, lireAnnonce, lireTrouvee,
  rangerAnnonces, reunir, type AnnonceLue,
} from '@/lib/marches/annonces'
import { candidatureParAnnonce, lireCandidatures, missionsGagnees } from '@/lib/marches/candidatures'
import { erreurDeLaBourse } from '@/lib/marches/erreurs'
import type { AnnonceMarche, CandidatureMarche } from '@/lib/marches/types'

const JOUR = '2030-05-10'
const annonce = (plus: Partial<AnnonceMarche> = {}): AnnonceLue => lireAnnonce({ id: 'a1', title: 'Muro', created_at: '2030-05-09T10:00:00', deadline: '2030-05-20', ...plus }, JOUR)
const PERSONNE = new Set<string>()

describe('lire une annonce', () => {
  it.each([
    ['client', {}, 'cli'],
    ['sous-traitance', { source_type: 'btp_sous_traitance' }, 'sub'],
    ['synchronisée', { source: 'boamp' }, 'pub'],
    ['trouvée par la recherche', { source_type: 'scan_ted' }, 'pub'],
  ])('%s', (_nom, plus, genre) => {
    expect(annonce(plus).genre).toBe(genre)
  })
  it.each([[{ source: 'base-gov-pt' }], [{ source: 'base_gov' }], [{ source_type: 'scan_base_gov' }]])('BASE.gov ne donne que des contrats déjà signés : %j', (plus) => {
    expect(annonce(plus).contratSigne).toBe(true)
  })
  it.each([[{ source: 'boamp' }], [{ source_type: 'scan_ted' }], [{}]])('les autres sources, des annonces ouvertes : %j', (plus) => {
    expect(annonce(plus).contratSigne).toBe(false)
  })
  it('un budget à zéro ou illisible est un budget non donné', () => {
    const { budgetMin, budgetMax } = annonce({ budget_min: 0, budget_max: 'mil' as unknown as number })
    expect([budgetMin, budgetMax]).toEqual([null, null])
  })
  it('le budget qui compte est le plus haut, sinon le seul donné', () => {
    expect([budgetDe(annonce({ budget_min: 100, budget_max: 300 })), budgetDe(annonce({ budget_min: 100 })), budgetDe(annonce())]).toEqual([300, 100, null])
  })
  it('les mots de remplissage de la recherche ne sont pas une donnée', () => {
    const lue = annonce({ source: 'boamp', location_city: 'Non précisé', publisher_name: 'Source publique' })
    expect([lue.ville, lue.annonceur]).toEqual(['', ''])
  })
  it('la commune s’ajoute à la ville si elle est différente', () => {
    expect([annonce({ location_city: 'Vila A', concelho: 'Concelho B' }).ville, annonce({ location_city: 'Vila A', concelho: 'vila a' }).ville]).toEqual(['Vila A, Concelho B', 'Vila A'])
  })
  it('la société qui sous-traite passe devant le nom de contact', () => {
    expect(annonce({ source_type: 'btp_sous_traitance', btp_company_name: 'Sociedade B', publisher_name: 'Contacto' }).annonceur).toBe('Sociedade B')
  })
  it('la note et le lien ajoutés à la fin d’une description en sortent', () => {
    const { description, note, lien } = annonce({ source_type: 'scan_ted', description: 'Obra de teste\n\n📊 Score: 72/100 | Source: TED\n🔗 https://exemplo.test/42' })
    expect({ description, note, lien }).toEqual({ description: 'Obra de teste', note: 72, lien: 'https://exemplo.test/42' })
  })
  it('un lien qui n’est pas une adresse de site ne s’ouvre pas', () => {
    expect([annonce({ url_source: 'javascript:alert(1)' }).lien, annonce({ url_source: '#' }).lien]).toEqual(['', ''])
  })
  it('les exigences du donneur d’ordre', () => {
    const { decennale, exigences } = annonce({ require_decennale: true, require_rc_pro: true, require_rge: true, require_qualibat: true })
    expect([decennale, exigences]).toEqual([true, ['RC Pro', 'RGE', 'Qualibat']])
  })
  it('cinq places si l’annonce n’en dit rien, et complète une fois toutes prises', () => {
    expect([annonce().places, estComplete(annonce({ candidatures_count: 4 })), estComplete(annonce({ candidatures_count: 5 }))]).toEqual([{ recues: 0, total: 5 }, false, true])
  })
  it('une annonce publique n’a pas de places dans le logiciel', () => {
    const publique = annonce({ source: 'boamp', candidatures_count: 9 })
    expect([publique.places, estComplete(publique)]).toEqual([null, false])
  })
  it('une ligne vide ne casse rien', () => {
    expect(lireAnnonce({ id: 'a2', photos: 'x' as unknown as string[], description: null, deadline: 'amanhã', created_at: null }, JOUR)).toMatchObject({
      titre: '', description: '', categorie: '', annonceur: '', ville: '', limite: '', jours: null, publiee: '', age: null, photos: [],
    })
  })
})

describe('jours et catégories', () => {
  it.each([['2030-05-10', '2030-05-10'], ['2030-05-10T09:00:00', '2030-05-10'], ['2030-02-31', ''], ['ontem', ''], [null, '']])('%s se lit « %s »', (valeur, jour) => {
    expect(jourDe(valeur)).toBe(jour)
  })
  it('une annonce publiée après minuit est de ce jour-là, pas de la veille', () => {
    vi.stubEnv('TZ', 'Europe/Paris')
    expect(jourDe('2030-05-09T22:30:00Z')).toBe('2030-05-10')
    vi.unstubAllEnvs()
  })
  it.each([['telhados', 'telhados'], ['plombier', 'canalizacao'], ['menuiserie', 'carpintaria'], ['macon', 'construcao'], ['desconhecida', ''], [null, '']])('catégorie %s → « %s »', (nom, categorie) => {
    expect(categorieConnue(nom)).toBe(categorie)
  })
  it('une annonce trouvée pour deux métiers sort sous l’un et l’autre', () => {
    const trouvee = lireTrouvee({ title: 'Lote', scoring: { matchedMetiers: ['plombier', 'peintre'] } }, 0, JOUR)
    expect(['canalizacao', 'pintura', 'telhados'].map((id) => estDansLaCategorie(trouvee, id))).toEqual([true, true, false])
  })
  it.each([[-1, true, false], [0, false, true], [3, false, true], [4, false, false]])('%i jours : expirée %s, urgente %s', (jours, expiree, urgente) => {
    const lue = { ...annonce(), jours }
    expect([estExpiree(lue), estUrgente(lue)]).toEqual([expiree, urgente])
  })
  it('un contrat déjà signé n’est jamais urgent', () => {
    expect(estUrgente({ ...annonce({ source: 'base_gov' }), jours: 1 })).toBe(false)
  })
  it('nouvelle : deux jours au plus, encore ouverte, sans candidature', () => {
    const cas = [annonce(), annonce({ created_at: '2030-05-08T23:00:00' }), annonce({ created_at: '2030-05-07T10:00:00' }), annonce({ deadline: '2030-05-09' }), annonce({ created_at: null }), annonce({ source: 'base_gov' })]
    expect([...cas.map((lue) => estNouvelle(lue, PERSONNE)), estNouvelle(annonce(), new Set(['a1']))]).toEqual([true, true, false, false, false, false, false])
  })
})

describe('la liste', () => {
  const trouvee = (title: string, buyer?: string) => lireTrouvee({ title, buyer, source: 'ted' }, 0, JOUR)
  it('une annonce trouvée et déjà en base ne se montre qu’une fois', () => {
    const base = [annonce({ source: 'boamp', title: 'Obra  Nova', publisher_name: 'Comuna A' })]
    expect(reunir(base, [trouvee('obra nova', 'comuna a'), trouvee('Obra nova'), trouvee('Obra nova', 'Comuna B'), trouvee('Outra')])).toHaveLength(3)
  })
  it('une annonce privée du même nom ne cache pas un marché public', () => {
    expect(reunir([annonce({ title: 'Obra nova' })], [trouvee('Obra nova')])).toHaveLength(2)
  })
  it('publiques par date, privées avec les expirées en dernier', () => {
    const { publiques, privees } = rangerAnnonces([
      annonce({ id: 'p1', source: 'ted', created_at: '2030-05-01' }), annonce({ id: 'p2', source: 'ted', created_at: '2030-05-03', deadline: '2030-05-04' }),
      annonce({ id: 'c1', created_at: '2030-05-09', deadline: '2030-05-09' }), annonce({ id: 'c2', created_at: '2030-05-01' }), annonce({ id: 'c3', created_at: '2030-05-02' }),
    ])
    expect([publiques.map(({ id }) => id), privees.map(({ id }) => id)]).toEqual([['p2', 'p1'], ['c3', 'c2', 'c1']])
  })
  it('les chiffres : ni expirée, ni contrat signé ; le délai le plus proche d’abord', () => {
    const { disponibles, nouvelles, urgentes, avecBudget } = bilanDeLaBourse([
      annonce({ id: 'sans', deadline: null, created_at: '2030-04-01' }), annonce({ id: 'loin', deadline: '2030-06-01', budget_max: 50 }),
      annonce({ id: 'hoje', deadline: JOUR, budget_max: 20, created_at: '2030-04-01' }), annonce({ id: 'passada', deadline: '2030-05-09', budget_max: 900 }),
      annonce({ id: 'assinado', source: 'base_gov', budget_max: 800 }),
    ], new Set(['outra']))
    expect([disponibles.map(({ id }) => id), nouvelles.map(({ id }) => id), urgentes.map(({ id }) => id), avecBudget.map(({ budget }) => budget)])
      .toEqual([['hoje', 'loin', 'sans'], ['loin'], ['hoje'], [20, 50]])
  })
})

describe('les candidatures', () => {
  const candidature = (id: string, plus: Partial<CandidatureMarche> = {}): CandidatureMarche => ({
    id, marche_id: `m-${id}`, price: 100, status: 'pending', created_at: '2030-05-01T10:00:00', updated_at: '2030-05-02T10:00:00', timeline: '2_weeks',
    marche: { id: `m-${id}`, title: 'Muro', publisher_name: 'Cliente A' }, ...plus,
  })
  const lire = (...lignes: CandidatureMarche[]) => lireCandidatures(lignes, [], true)
  it.each([['pending', 'envoyee'], ['accepted', 'acceptee'], ['rejected', 'refusee'], ['withdrawn', 'retiree'], ['autre', null], [null, null]])('statut %s → %s', (status, statut) => {
    expect(lire(candidature('1', { status }))[0].statut).toBe(statut)
  })
  it('un code de délai se dit dans la langue de l’écran, un texte libre se garde', () => {
    const lignes = [candidature('1'), candidature('2', { timeline: ' 9 dias ' }), candidature('3', { timeline: null })]
    expect([true, false].map((isPt) => lireCandidatures(lignes, [], isPt).map(({ delai }) => delai))).toEqual([['2 semanas', '9 dias', ''], ['2 semaines', '9 dias', '']])
  })
  it('l’origine vient de l’annonce si elle est encore dans la liste, sinon de l’annonceur', () => {
    const entreprise = { marche: { id: 'x', publisher_type: 'entreprise' } }
    const lues = lireCandidatures([candidature('1', entreprise), candidature('2'), candidature('3')], [annonce({ id: 'm-3', source_type: 'btp_sous_traitance' })], true)
    expect(lues.map(({ genre }) => genre)).toEqual(['sub', 'cli', 'sub'])
  })
  it('la plus récente d’abord, une ligne sans annonce ni prix ne casse rien', () => {
    const lues = lire(candidature('1'), candidature('2', { created_at: '2030-05-03', price: null, marche: null }))
    expect(lues.map(({ id, prix, titre }) => [id, prix, titre])).toEqual([['2', null, ''], ['1', 100, 'Muro']])
  })
  it('les missions gagnées, la dernière d’abord', () => {
    const lues = lire(candidature('1', { status: 'accepted' }), candidature('2'), candidature('3', { status: 'accepted', updated_at: '2030-05-08' }))
    expect(missionsGagnees(lues).map(({ id }) => id)).toEqual(['3', '1'])
  })
  it('chaque annonce retrouve sa candidature', () => {
    expect(candidatureParAnnonce(lire(candidature('1'))).get('m-1')?.id).toBe('1')
  })
})

describe('les erreurs du serveur', () => {
  it('se disent dans la langue de l’écran, avec ou sans accents', () => {
    expect([erreurDeLaBourse('Vous avez déjà soumis une candidature pour ce marché', true), erreurDeLaBourse('Marche non trouve', false)])
      .toEqual(['Já enviou uma proposta para este anúncio.', "Cette annonce n'existe plus."])
  })
  it.each([[true, 'Ocorreu um erro. Tente novamente.'], [false, 'Une erreur est survenue. Réessayez.']])('une phrase inconnue n’est jamais montrée telle quelle (portugais : %s)', (isPt, phrase) => {
    expect(erreurDeLaBourse('Erreur interne 42P01', isPt)).toBe(phrase)
  })
})
