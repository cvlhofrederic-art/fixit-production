/** Calculs de l'écran Marketplace du design final : lignes lues, abîmées comprises, ordre, bilans, mots et saisie. */
import { describe, expect, it } from 'vitest'
import {
  annonceTrouvee, annoncesEnLigne, bilanDesAnnonces, demandesEnAttente, lireAnnonces, lireDemandes, SANS_FILTRE, type AnnonceLue,
} from '@/lib/marketplace/annonces'
import { annonceAEnvoyer, annonceAModifier, annonceVide, fauteDeLAnnonce, type AnnonceEnSaisie, type TextesDeLAnnonce } from '@/components/dashboard/final/marketplace/saisie'
import { anciennete, nomDuPays, prixEnMots, refusEnMots } from '@/components/dashboard/final/marketplace/textes'
import { propre } from '../helpers/ecran-final'

const QUI = { compte: 'moi', societe: 'patron', aujourdhui: '2030-05-10' }
const ligne = (id: string, plus: Record<string, unknown> = {}) => ({ id, user_id: 'autre', title: `Annonce ${id}`, status: 'active', country: 'PT', categorie: 'camions', type_annonce: 'vente', etat: 'bon', created_at: '2030-05-01T10:00:00Z', ...plus })
const lire = (...lignes: unknown[]) => lireAnnonces(lignes, QUI)
const une = (plus: Record<string, unknown> = {}): AnnonceLue => lire(ligne('a', plus))[0]
const ids = (annonces: readonly { id: string }[]) => annonces.map(({ id }) => id)
const ARTISAN = { id: 'f', company_name: 'Société Exemple', phone: '00 11 22', company_city: 'Ville A' } as unknown as Parameters<typeof annonceVide>[0]
const saisie = (textes: Partial<TextesDeLAnnonce> = {}, origine?: AnnonceLue): AnnonceEnSaisie => {
  const depart = origine ? annonceAModifier(origine) : annonceVide(ARTISAN)
  return { ...depart, textes: { ...depart.textes, ...(origine ? {} : { title: 'Benne', categorie: 'camions', type_annonce: 'vente_location', etat: 'bon' }), ...textes } }
}
const faute = (s: AnnonceEnSaisie, malTape?: string) => fauteDeLAnnonce(s, (champ) => champ === malTape, false)

describe('lignes lues', () => {
  it('une ligne abîmée ne casse rien : ce qui ne se lit pas est absent', () => {
    const [lue, ...autres] = lire(null, {}, 'texte', { id: 7 }, {
      id: 'a', title: null, categorie: 'inconnue', type_annonce: 3, etat: {}, prix_vente: 'cher', prix_location_jour: -4, vues: 'beaucoup', annee: 'x', photos: 'non', country: 5, status: 'bizarre', created_at: 'hier',
    })
    expect(autres).toHaveLength(0)
    expect(lue).toMatchObject({ id: 'a', titre: '', categorie: null, type: null, etat: null, prixVente: null, vues: 0, annee: null, photo: '', pays: '', statut: null, age: null, publiee: '', mienne: false, maison: false })
    expect(lireAnnonces('panne', QUI)).toHaveLength(0)
    expect(lireDemandes({ demandes: [] })).toHaveLength(0)
  })
  it('les siennes, et celles de la société : on ne s’écrit pas à soi-même', () => {
    expect([une({ user_id: 'moi' }), une({ user_id: 'patron' }), une()].map(({ mienne, maison }) => [mienne, maison])).toEqual([[true, true], [false, true], [false, false]])
    // Avant de connaître la session, une annonce sans propriétaire n'est à personne.
    expect(lireAnnonces([ligne('a', { user_id: null })], { ...QUI, compte: '', societe: '' })[0].maison).toBe(false)
  })
  it('une photo sans adresse web n’est pas montrée', () => {
    expect([une({ photos: ['javascript:alert(1)'] }).photo, une({ photos: ['https://exemple.test/a.jpg'] }).photo]).toEqual(['', 'https://exemple.test/a.jpg'])
  })
})

describe('annonces en ligne', () => {
  const publiques = lire(
    ligne('ici', { created_at: '2030-05-02T10:00:00Z' }), ligne('ailleurs', { country: 'fr', created_at: '2030-05-09T10:00:00Z' }), ligne('recente', { created_at: '2030-05-08T10:00:00Z' }),
    ligne('vieille-copie', { user_id: 'moi' }),
  )
  it('le pays de la société d’abord, puis la plus récente', () => {
    expect(ids(annoncesEnLigne(publiques, undefined, SANS_FILTRE, 'PT'))).toEqual(['recente', 'ici', 'vieille-copie', 'ailleurs'])
    expect(ids(annoncesEnLigne(publiques, undefined, SANS_FILTRE, 'FR'))[0]).toBe('ailleurs')
  })
  it('pour ses annonces, sa propre lecture remplace la liste publique, gardée cinq minutes par le serveur', () => {
    const miennes = lire(ligne('vieille-copie', { user_id: 'moi', status: 'paused' }), ligne('neuve', { user_id: 'moi', created_at: '2030-05-10T08:00:00Z' }))
    expect(ids(annoncesEnLigne(publiques, miennes, SANS_FILTRE, 'PT'))).toEqual(['neuve', 'recente', 'ici', 'ailleurs'])
  })
  it('les filtres valent aussi pour les siennes ; vente ou location répond aux deux', () => {
    const miennes = lire(ligne('louer', { user_id: 'moi', type_annonce: 'location' }), ligne('deux', { user_id: 'moi', type_annonce: 'vente_location', categorie: 'autre_pro' }))
    expect(ids(annoncesEnLigne([], miennes, { categorie: '', type: 'vente' }, 'PT'))).toEqual(['deux'])
    expect(ids(annoncesEnLigne([], miennes, { categorie: '', type: 'location' }, 'PT')).sort((a, b) => a.localeCompare(b))).toEqual(['deux', 'louer'])
    expect(ids(annoncesEnLigne([], miennes, { categorie: 'camions', type: '' }, 'PT'))).toEqual(['louer'])
  })
  it('la recherche lit le titre, la marque, le lieu, le vendeur, la catégorie dans les deux langues et le type', () => {
    const annonce = une({ title: 'Grue', marque: 'Marque', localisation: 'Évora', vendeur_nom: 'Vendeur' })
    const trouve = (recherche: string) => annonceTrouvee(annonce, recherche, 'Vente')
    expect(['grue', 'MARQUE', 'evora', 'vendeur', 'camions', 'camiões', 'vente', ''].map(trouve)).toEqual(Array(8).fill(true))
    expect(trouve('nacelle')).toBe(false)
  })
  it('le bilan compte, additionne et range', () => {
    const bilan = bilanDesAnnonces(lire(
      ligne('a', { vues: 3, type_annonce: 'location' }), ligne('b', { vues: 9, status: 'paused', user_id: 'moi' }), ligne('c', { vues: null, type_annonce: 'vente_location', categorie: 'autre_pro' }), ligne('d', { type_annonce: 'troc', vues: 1 }),
    ))
    expect(bilan).toMatchObject({ total: 4, actives: 3, aLouer: 2, miennes: 1, vues: 13, parCategorie: [{ categorie: 'camions', nombre: 3 }, { categorie: 'autre_pro', nombre: 1 }] })
    expect(ids(bilan.parVues)).toEqual(['b', 'a', 'd', 'c'])
  })
})

describe('demandes reçues', () => {
  it('celles à traiter d’abord, puis la plus récente', () => {
    const demandes = lireDemandes([
      { id: 'refusee', status: 'rejected', created_at: '2030-05-09T10:00:00Z' }, { id: 'vieille', status: 'pending', created_at: '2030-05-01T10:00:00Z' },
      { id: 'recente', status: 'pending', created_at: '2030-05-02T10:00:00Z' }, { id: 'acceptee', status: 'accepted' }, null, { id: 'etrange', status: 'autre', created_at: '2030-05-10T10:00:00Z' },
    ])
    expect(ids(demandes)).toEqual(['recente', 'vieille', 'etrange', 'refusee', 'acceptee'])
    expect(demandesEnAttente(demandes)).toBe(2)
    expect(demandes[2].statut).toBeNull()
  })
})

describe('mots', () => {
  it('le prix de vente, puis la plus courte location ; seulement ce que le type propose', () => {
    const prix = { prix_vente: 900, prix_location_jour: 0, prix_location_semaine: 50, prix_location_mois: 150 }
    const mots = (plus: Record<string, unknown>, isPt = false) => propre(prixEnMots(une({ ...prix, ...plus }), isPt))
    expect(mots({ type_annonce: 'vente_location' })).toBe('900 € (vente) · 50 €/semaine')
    expect(mots({ type_annonce: 'vente_location' }, true)).toBe('900 € (venda) · 50 €/semana')
    expect(mots({ type_annonce: 'location' })).toBe('50 €/semaine')
    expect(mots({ type_annonce: 'vente' })).toBe('900 € (vente)')
    expect(mots({ type_annonce: 'vente', prix_vente: 0 })).toBe('Prix à négocier')
    expect(mots({ type_annonce: 'vente', prix_vente: null }, true)).toBe('Preço a negociar')
  })
  it('l’ancienneté, même avec une horloge en avance', () => {
    expect([null, -1, 0, 1, 12].map((age) => propre(anciennete(age, false)))).toEqual(['—', "Publiée aujourd'hui", "Publiée aujourd'hui", 'Il y a 1 jour', 'Il y a 12 jours'])
    expect([0, 1, 2].map((age) => propre(anciennete(age, true)))).toEqual(['Publicado hoje', 'Há 1 dia', 'Há 2 dias'])
  })
  it('un pays inconnu se montre tel quel', () => {
    expect([nomDuPays('ES', false), nomDuPays('ES', true), nomDuPays('X1Z9', false)]).toEqual(['Espagne', 'Espanha', 'X1Z9'])
  })
  it('un refus définitif n’invite pas à réessayer', () => {
    for (const statut of [401, 403, 404]) expect(refusEnMots(statut, false)).not.toMatch(/Réessayez/)
    for (const statut of [0, 429, 500]) expect([refusEnMots(statut, false), refusEnMots(statut, true)].join()).toMatch(/Réessayez.*Tente novamente/)
  })
})

describe('saisie', () => {
  it('une nouvelle annonce part de la fiche de la société', () => {
    expect(annonceVide(ARTISAN).textes).toMatchObject({ localisation: 'Ville A', vendeur_nom: 'Société Exemple', vendeur_phone: '00 11 22', type_annonce: '' })
  })
  it('le premier champ à corriger, dans l’ordre du formulaire', () => {
    expect(faute(annonceVide(ARTISAN))?.champ).toBe('title')
    expect(faute(saisie({ title: '   ' }))?.champ).toBe('title')
    expect([saisie({ categorie: '' }), saisie({ type_annonce: '' }), saisie({ etat: '' })].map((s) => faute(s)?.champ)).toEqual(['categorie', 'type_annonce', 'etat'])
    expect(faute(saisie())).toBeUndefined()
  })
  it('prix, année et dates : mal tapés, hors bornes ou inversés', () => {
    expect([faute(saisie(), 'prix_location_jour'), faute(saisie(), 'annee'), faute(saisie(), 'disponible_de')].map((f) => f?.champ)).toEqual(['prix_location_jour', 'annee', 'disponible_de'])
    expect([{ prix_vente: '-1' }, { prix_vente: '1e12' }, { annee: '1899' }, { annee: '2000.5' }, { disponible_jusqu: '2030-02-30' }].map((plus) => faute(saisie(plus))?.champ)).toEqual(['prix_vente', 'prix_vente', 'annee', 'annee', 'disponible_jusqu'])
    expect(faute(saisie({ disponible_de: '2030-06-02', disponible_jusqu: '2030-06-01' }))?.message).toBe('La fin de la disponibilité précède son début')
    expect(faute(saisie({ disponible_de: '2030-06-01', disponible_jusqu: '2030-06-01' }))).toBeUndefined()
  })
  it('un champ que le type ne montre pas n’arrête rien, et ne part pas', () => {
    const vente = saisie({ type_annonce: 'vente', prix_vente: '100', prix_location_jour: '-5', disponible_de: '2030-06-02', disponible_jusqu: '2030-06-01' })
    expect(faute(vente)).toBeUndefined()
    expect(JSON.parse(JSON.stringify(annonceAEnvoyer(vente, 'PT')))).toEqual({
      title: 'Benne', categorie: 'camions', type_annonce: 'vente', etat: 'bon', prix_vente: 100, country: 'PT', localisation: 'Ville A', vendeur_nom: 'Société Exemple', vendeur_phone: '00 11 22',
    })
  })
  it('en modification, un texte ou un prix vidé est vraiment effacé', () => {
    const avant = une({ prix_vente: 100, prix_location_jour: 10, type_annonce: 'vente_location', description: 'Texte', marque: 'Marque' })
    expect(annonceAEnvoyer(saisie({ description: ' ', marque: '', prix_vente: '' }, avant), 'PT')).toMatchObject({ description: '', marque: '', prix_vente: 0, prix_location_jour: 10 })
    // De vente à location : l'ancien prix de vente ne reste pas en base.
    expect(annonceAEnvoyer(saisie({ type_annonce: 'location' }, avant), 'PT')).toMatchObject({ prix_vente: 0, prix_location_jour: 10 })
  })
  it('une année ou une date ne s’efface pas : c’est dit, au lieu d’un faux enregistrement', () => {
    const avant = une({ annee: 2020, type_annonce: 'location', disponible_de: '2030-06-01' })
    expect([faute(saisie({ annee: '' }, avant)), faute(saisie({ disponible_de: '' }, avant))].map((f) => f?.champ)).toEqual(['annee', 'disponible_de'])
    expect(faute(saisie({ disponible_de: '', type_annonce: 'vente' }, avant))).toBeUndefined()
    expect(annonceAEnvoyer(saisie({}, une()), 'PT')).toMatchObject({ disponible_de: undefined, annee: undefined })
  })
})
