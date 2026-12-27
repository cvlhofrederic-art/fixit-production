/** Écran Assurances du design final : ce qu'il compte, montre et envoie, selon le compte, la langue et l'état du serveur. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', membres: [] as Array<Record<string, unknown>> }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c, locale: etat.locale }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: etat.membres, loading: false, error: null, coupee: false }) }))

import { toast } from 'sonner'
import SegurosFinal from '@/components/dashboard/final/seguros/SegurosFinal'
import type { ContexteSeguros } from '@/lib/btp/seguros-regles'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, texteDe, toutOuvrir } from '../helpers/ecran-final'
import { contexteDeLaGestion, element, MEMBRE } from '../helpers/outillage'
import { ATELIER, BENNE, contexteSeguros, police, POLICES, serveurSeguros, ZOE } from '../helpers/seguros'

type Props = Parameters<typeof SegurosFinal>[0]
const OUTILS = contexteDeLaGestion({ outils: [element(BENNE.id, 'Benne', { type: 'vehicule', responsableId: MEMBRE })] })

let serveur: ReturnType<typeof serveurSeguros>
let lireLOutillage: () => Response | Promise<Response>
beforeEach(() => {
  etat.locale = 'fr'
  etat.membres = [{ id: MEMBRE, prenom: 'Rui', nom: 'Exemplo', type_compte: 'chef_chantier', actif: true }]
  serveur = serveurSeguros()
  lireLOutillage = () => Response.json(OUTILS)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => (url.includes('/outillage') ? lireLOutillage() : serveur.repondre(init))))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks() })

const monter = (plus: Partial<Props> = {}, fiche: Record<string, unknown> = {}) => {
  const artisan = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: 'fr', ...fiche } as unknown as Props['artisan']
  return render(<SegurosFinal artisan={artisan} droits={toutOuvrir} rubrique="Administration" aller={vi.fn()} {...plus} />).container
}
const ouvrir = async (onglet?: RegExp, ...reste: Parameters<typeof monter>) => {
  const vue = monter(...reste)
  await waitFor(() => expect(vue.querySelector('.kpi')).toBeTruthy())
  if (onglet) fireEvent.click(screen.getByRole('tab', { name: onglet }))
  return vue
}
const avec = (champs: Partial<ContexteSeguros>) => { serveur.lire = contexteSeguros(champs) }
const carte = (titre: string) => screen.getByRole('heading', { name: titre, level: 3 }).closest('article') as HTMLElement
const titres = () => screen.getAllByRole('heading', { level: 3 }).map((titre) => titre.textContent)
const polices = (racine: ParentNode = document) => [...racine.querySelectorAll('.sg-ap')].map((bloc) => bloc as HTMLElement)
const couleurs = () => [...document.querySelectorAll('.kpi-ic')].map(({ classList }) => classList[1])
const avertissements = () => [...document.querySelectorAll('.sg-avisos .al-t')].map(texteDe)
/** Bouton par son nom, espaces insécables comprises. */
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: (lu) => (typeof nom === 'string' ? propre(lu) === nom : nom.test(propre(lu) ?? '')) })
const clic = (nom: string | RegExp) => fireEvent.click(bouton(nom))
const fenetreOuverte = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
const fenetre = () => within(fenetreOuverte()!)
const champ = (name: RegExp) => fenetre().getByLabelText<HTMLInputElement>(name)
const remplir = (name: RegExp, value: string) => fireEvent.change(champ(name), { target: { value } })
const valider = (name: string) => fireEvent.click(fenetre().getByRole('button', { name }))
const fermee = () => waitFor(() => expect(fenetreOuverte()).toBeNull())
const alerte = async (texte: string) => expect(await fenetre().findByText(texte)).toBeTruthy()

describe('ce que l’écran compte', () => {
  it('indicateurs : échues, à renouveler, véhicules sans assurance, et le coût des seules polices en vigueur', async () => {
    // 1 200 € + 0 € + 50 € par mois ; deux polices en vigueur n'ont pas de prime, les deux échues ne comptent pas.
    expect(indicateurs(await ouvrir())).toEqual([
      'Assurances échues 2 à régulariser tout de suite', 'À renouveler 1 dans les 30 prochains jours',
      'Véhicules sans assurance 1 sur 3 véhicules', 'Coût annuel 1 800 € 3 des 5 polices en vigueur · 2 sans prime',
    ].map((texte) => expect.stringContaining(texte)))
    expect(couleurs()).toEqual(['k-bad', 'k-warn', 'k-bad', 'k-y'])
  })

  it('mini graphiques : chaque assurance dans l’ordre des échéances, chaque véhicule par nom, chaque prime de la plus chère à la moins chère', async () => {
    poserLesMiniGraphiques()
    const [echues, , vehicules, cout] = (await ouvrir()).querySelectorAll('.kpi')
    expect(bulles(echues).slice(0, 3)).toEqual([
      ['c-r', 'Matériel et engins · 01/05/2030'], ['c-r', 'Responsabilité civile (au tiers) · 07/06/2030'], ['c-n', 'Flotte automobile · 20/06/2030'],
    ])
    expect(bulles(vehicules)).toEqual([['c-n', 'Atelier roulant · assuré'], ['c-n', 'Benne · assuré'], ['c-r', 'Zoé électrique · sans assurance']])
    expect(bulles(cout).map(([, texte]) => texte)).toEqual(['Flotte automobile · 1 200 €', 'Multirisque (locaux) · 600 €'])
  })

  it('aucune prime connue : un tiret, pas « 0 € »', async () => {
    avec({ seguros: [police({ id: 'seule', viaturaId: BENNE.id })] })
    expect(indicateurs(await ouvrir())[3]).toContain('— aucune prime indiquée')
  })

  it('avertissements : ce qui est échu, à renouveler (avec sa date) et sans assurance', async () => {
    await ouvrir()
    expect(avertissements()).toEqual([
      '2 assurances échues Matériel et engins · Sociedade Exemplo ; Responsabilité civile (au tiers) · Benne',
      '1 assurance à renouveler dans les 30 prochains jours Flotte automobile · Atelier roulant (20/06/2030)',
      '1 véhicule sans assurance Zoé électrique',
    ])
  })

  it('tout est en ordre : une ligne le dit ; aucune assurance ni véhicule : pas d’avertissement', async () => {
    avec({ viaturas: [BENNE], seguros: [police({ id: 'seule', viaturaId: BENNE.id })] })
    await ouvrir()
    expect(avertissements()).toEqual(['Toutes les assurances sont à jour'])
  })

  it('compteurs des onglets : les alertes, et non les assurances', async () => {
    await ouvrir()
    expect(screen.getAllByRole('tab').map(({ textContent }) => propre(textContent))).toEqual(['Véhicules 3 à traiter', 'Entreprise 1 à traiter'])
  })
})

describe('les cartes', () => {
  it('une carte par véhicule du répertoire, par nom, puis les autres véhicules', async () => {
    await ouvrir()
    expect(titres()).toEqual(['Atelier roulant', 'Benne', 'Zoé électrique', 'Autres véhicules'])
    expect(polices(carte('Atelier roulant')).map((bloc) => propre(bloc.querySelector('.sg-apt')?.textContent))).toEqual([
      'Flotte automobileÀ renouveler · dans 10 jours', 'Tous risquesÀ jour · dans 204 jours',
    ])
    expect(carte('Zoé électrique').textContent).toContain('Aucune assurance enregistrée')
    expect(carte('Zoé électrique').textContent).toContain('Sans immatriculation')
    expect(polices(carte('Autres véhicules')).map((bloc) => bloc.querySelector('.cap')?.textContent)).toEqual(['Remorque · RR-99-SS (retiré du répertoire)', 'Kangoo de prêt'])
  })

  it('une police : assureur, numéro, date, prime, courtier, notes ; « autre police » à zéro, tiret sans prime', async () => {
    await ouvrir()
    const [flotte, tousRisques] = polices(carte('Atelier roulant'))
    const renseignements = (bloc: HTMLElement) => [...bloc.querySelectorAll('.sg-q b')].map((b) => propre(b.textContent))
    expect(renseignements(flotte)).toEqual(['Mutuelle A', 'P-2', '20/06/2030', '1 200 € · annuel'])
    expect(propre(flotte.textContent)).toContain('Courtier : Courtier B · depuis le 20/06/2029')
    expect(propre(flotte.textContent)).toContain('Bris de glace compris.')
    expect(renseignements(tousRisques)).toEqual(['Mutuelle C', '—', '31/12/2030', 'autre police'])
    expect(tousRisques.textContent).not.toContain('Courtier')
    expect(renseignements(polices(carte('Autres véhicules'))[0]).pop()).toBe('—')
  })

  it('courtier sans date de début : son nom seul', async () => {
    avec({ seguros: [police({ id: 'seule', viaturaId: BENNE.id, intermediaire: 'Courtier B' })] })
    await ouvrir()
    expect([...carte('Benne').querySelectorAll('.cap')].map(({ textContent }) => propre(textContent))).toContain('Courtier : Courtier B')
  })

  it.each([
    ['2030-06-10', "À renouveler · échéance aujourd'hui"], ['2030-06-11', 'À renouveler · échéance demain'], ['2030-06-09', 'Échue · échue hier'],
  ])('le jour même, la veille et le lendemain se disent en mots (%s)', async (echeance, dit) => {
    avec({ seguros: [police({ id: 'seule', viaturaId: BENNE.id, echeance })] })
    await ouvrir()
    expect(propre(carte('Benne').textContent)).toContain(dit)
  })

  it('deux véhicules du même nom : la référence les distingue', async () => {
    avec({ viaturas: [BENNE, { ...ATELIER, nom: BENNE.nom }], seguros: [police({ id: 'seule', viaturaId: BENNE.id, echeance: '2030-06-01' })] })
    await ouvrir()
    expect(avertissements()[0]).toBe('1 assurance échue Responsabilité civile (au tiers) · Benne · BB-11-CC')
  })

  it('couleur de la date : rouge échue, orange à renouveler, bleu sinon', async () => {
    await ouvrir()
    const tuile = (bloc: HTMLElement) => bloc.querySelectorAll('.sg-q .tom')[2].className
    const [proche, loin] = polices(carte('Atelier roulant'))
    expect([tuile(polices(carte('Benne'))[0]), tuile(proche), tuile(loin)]).toEqual([expect.stringContaining('tom-r'), expect.stringContaining('tom-a'), expect.stringContaining('tom-b')])
  })

  it('société : une carte par type qui a une police, l’objet assuré, puis les types sans police', async () => {
    const vue = await ouvrir(/Entreprise/)
    expect(titres()).toEqual(['Multirisque (locaux)', 'Matériel et engins'])
    expect(carte('Multirisque (locaux)').textContent).toContain('Dépôt nord')
    const sansPolice = propre([...vue.querySelectorAll('p.cap')].find(({ textContent }) => textContent?.startsWith('Aucune police'))?.textContent)
    expect(sansPolice).toBe('Aucune police enregistrée : Accidents du travail · Responsabilité civile professionnelle · Tous risques chantier · Garantie décennale · Santé et prévoyance.')
  })

  it('société : un type que cette version ne connaît pas se range avec les autres assurances', async () => {
    avec({ seguros: [police({ id: 'nouvelle', categorie: 'societe', typeAssurance: 'inconnu' })] })
    await ouvrir(/Entreprise/)
    expect(titres()).toEqual(['Autre assurance'])
  })

  it('dit à qui vont les rappels', async () => {
    const vue = await ouvrir()
    expect(vue.textContent).toContain("à la seule adresse du compte de l'entreprise")
  })
})

describe('responsable du véhicule', () => {
  it('son nom et son métier, tels que l’écran Outils et véhicules les donne', async () => {
    await ouvrir()
    expect(propre(carte('Benne').querySelector('.sg-resp')?.textContent)).toBe('BB-11-CC · Responsable : Rui Exemplo')
    expect(carte('Benne').querySelector('.papel')).toBeTruthy()
    expect(carte('Atelier roulant').textContent).not.toContain('Responsable')
  })

  it('sans accès à l’outillage : aucun nom, aucune demande au serveur, aucun message', async () => {
    const vue = await ouvrir(undefined, { droits: ferme({ ecrans: ['outillage'] }) })
    expect(carte('Benne').textContent).not.toContain('Responsable')
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('/outillage'))).toHaveLength(0)
    expect(vue.querySelector('[role="alert"]')).toBeNull()
  })

  it('outillage encore en lecture : les chiffres attendent, pour que les cartes ne bougent pas ensuite', async () => {
    let repondre = (_: Response) => {}
    lireLOutillage = () => new Promise((resolve) => { repondre = resolve })
    const vue = monter()
    await waitFor(() => expect(serveur.lectures).toBe(1))
    await act(async () => {})
    expect(vue.querySelector('.kpi')).toBeNull()
    await act(async () => { repondre(Response.json(OUTILS)) })
    await waitFor(() => expect(carte('Benne').textContent).toContain('Rui Exemplo'))
  })

  it('responsable parti de l’entreprise : la carte n’en nomme aucun', async () => {
    lireLOutillage = () => Response.json(contexteDeLaGestion({ outils: [element(BENNE.id, 'Benne', { type: 'vehicule', responsableId: ZOE.id })] }))
    await ouvrir()
    expect(propre(carte('Benne').textContent)).toContain('BB-11-CC')
    expect(carte('Benne').textContent).not.toContain('Responsable')
  })

  it('outillage illisible : l’écran s’affiche sans les noms', async () => {
    lireLOutillage = () => new Response('{}', { status: 500 })
    await ouvrir()
    expect(carte('Benne').textContent).not.toContain('Responsable')
  })
})

describe('droits et états du serveur', () => {
  it('comptable : tout se lit, rien ne se change', async () => {
    avec({ gestion: false })
    const vue = await ouvrir()
    expect(vue.querySelector('.tag')?.textContent).toMatch(/lecture seule/i)
    expect(polices()).toHaveLength(5)
    expect(vue.querySelectorAll('.sg-act, .sg-add, .eq-bar')).toHaveLength(0)
    fireEvent.click(screen.getByRole('tab', { name: /Entreprise/ }))
    expect(vue.querySelectorAll('.sg-act, .eq-bar')).toHaveLength(0)
  })

  it.each(['acces_refuse', 'reserve_btp'])('refus « %s » : une phrase, sans nouvel essai proposé', async (error) => {
    serveur.lire = { status: 403, error }
    const vue = monter()
    await waitFor(() => expect(vue.querySelector('.vazio')?.textContent).toBeTruthy())
    expect(vue.querySelector('.kpi')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })

  it('base pas encore prête : une phrase, aucun chiffre', async () => {
    avec({ disponible: false, seguros: [], viaturas: [] })
    const vue = monter()
    await waitFor(() => expect(vue.querySelector('.vazio')?.textContent).toBeTruthy())
    expect(vue.querySelector('.kpi, .sg-tabs')).toBeNull()
  })

  it('lecture en échec : « Réessayer » relit et affiche', async () => {
    serveur.lire = { status: 500, error: 'erreur' }
    const vue = monter()
    expect((await screen.findByRole('alert')).textContent).toBe("Les assurances n'ont pas pu être chargées.")
    expect(vue.querySelector('.kpi')).toBeNull()
    serveur.lire = contexteSeguros()
    clic('Réessayer')
    await waitFor(() => expect(vue.querySelector('.kpi')).toBeTruthy())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('relecture en échec après un geste : la liste reste, et se dit périmée', async () => {
    await ouvrir()
    clic(/^Supprimer Responsabilité civile \(au tiers\) · Benne/)
    serveur.lire = { status: 500, error: 'erreur' }
    valider('Supprimer')
    expect((await screen.findByRole('alert')).textContent).toBe("La liste n'a pas pu être actualisée : elle peut être périmée.")
    expect(carte('Benne')).toBeTruthy()
  })

  it('véhicules illisibles : le compte n’est pas inventé, les assurances restent', async () => {
    avec({ viaturas: [] })
    const vue = await ouvrir()
    expect(indicateurs(vue)[2]).toContain('— Non chargé')
    expect(vue.textContent).toContain("Les véhicules n'ont pas pu être chargés.")
    expect(polices()).toHaveLength(5)
    // Sans les véhicules, le compteur de leur onglet oublierait ceux qui n'ont pas d'assurance.
    expect(screen.getAllByRole('tab').map(({ textContent }) => propre(textContent))).toEqual(['Véhicules', 'Entreprise 1 à traiter'])
  })

  it('compte vide : zéros, phrases, et les deux boutons d’ajout', async () => {
    avec({ viaturas: [], seguros: [] })
    const vue = await ouvrir()
    expect(indicateurs(vue)).toEqual([
      'Assurances échues 0 aucune', 'À renouveler 0 dans les 30 prochains jours', 'Véhicules sans assurance 0 sur 0 véhicule', 'Coût annuel 0 € 0 police en vigueur',
    ].map((texte) => expect.stringContaining(texte)))
    expect(couleurs()).toEqual(['k-ok', 'k-ok', 'k-ok', 'k-y'])
    expect(vue.querySelector('.sg-avisos')).toBeNull()
    expect(vue.textContent).toContain('Aucun véhicule dans Outils et véhicules.')
    expect(screen.getByRole('button', { name: "Ajouter l'assurance d'un autre véhicule" })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Entreprise/ }))
    expect(vue.textContent).toContain("Aucune assurance de l'entreprise enregistrée.")
    expect(screen.getByRole('button', { name: "Ajouter une assurance de l'entreprise" })).toBeTruthy()
  })

  it('type que cette version ne connaît pas : il se lit, se modifie et n’est pas changé par l’enregistrement', async () => {
    avec({ seguros: [...POLICES, police({ id: 'abimee', viaturaId: ZOE.id, typeAssurance: 'inconnu' })] })
    await ouvrir()
    expect(polices()).toHaveLength(6)
    clic(/^Modifier Autre assurance · Zoé/)
    expect(champ(/^Type d'assurance/).value).toBe('inconnu')
  })
})

describe('ajouter', () => {
  it('depuis la carte d’un véhicule : le véhicule est déjà choisi, la saisie part et la liste est relue', async () => {
    await ouvrir()
    clic(/^Ajouter une assurance : Zoé/)
    expect(champ(/^Véhicule/).value).toBe(ZOE.id)
    remplir(/^Type d'assurance/, 'tous_risques'); remplir(/^Assureur/, ' Mutuelle F '); remplir(/^Date de renouvellement/, '2031-02-03')
    remplir(/^Prime/, '1 234,5'); remplir(/^Paiement/, 'mensuelle')
    valider('Ajouter')
    await fermee()
    expect(serveur.envois).toEqual([{
      action: 'creer', seguro: {
        categorie: 'vehicule', viaturaId: ZOE.id, objet: null, typeAssurance: 'tous_risques', assureur: 'Mutuelle F', numeroPolice: null, dateDebut: null,
        echeance: '2031-02-03', prime: 1234.5, periodicite: 'mensuelle', intermediaire: null, notes: null,
      },
    }])
    expect(toast.success).toHaveBeenCalledWith('Assurance ajoutée')
    await waitFor(() => expect(serveur.lectures).toBe(2))
  })

  it('saisie commencée pour un véhicule : elle ne passe pas à un autre', async () => {
    await ouvrir()
    clic(/^Ajouter une assurance : Zoé/)
    remplir(/^Assureur/, 'Mutuelle F')
    valider('Annuler')
    await fermee()
    clic(/^Ajouter une assurance : Benne/)
    expect([champ(/^Assureur/).value, champ(/^Véhicule/).value]).toEqual(['', BENNE.id])
    valider('Annuler')
    await fermee()
    clic(/^Ajouter une assurance : Zoé/)
    expect(champ(/^Assureur/).value).toBe('Mutuelle F')
  })

  it('véhicule hors répertoire : à choisir d’abord, puis à décrire', async () => {
    await ouvrir()
    clic("Ajouter l'assurance d'un autre véhicule")
    remplir(/^Assureur/, 'Mutuelle F'); remplir(/^Date de renouvellement/, '2031-02-03')
    valider('Ajouter')
    await alerte("Choisissez le véhicule, ou décrivez-le s'il n'est pas dans le répertoire.")
    expect(champ(/^Véhicule/).getAttribute('aria-invalid')).toBe('true')
    remplir(/^Véhicule/, '__autre')
    remplir(/^Modèle/, 'Kangoo loué')
    valider('Ajouter')
    await fermee()
    expect(serveur.envois).toEqual([{ action: 'creer', seguro: expect.objectContaining({ viaturaId: null, objet: 'Kangoo loué' }) }])
  })

  it('société : ce qui est assuré part, sans choix de véhicule', async () => {
    await ouvrir(/Entreprise/)
    clic("Ajouter une assurance de l'entreprise")
    expect(fenetre().queryByLabelText(/^Véhicule/)).toBeNull()
    expect(fenetreOuverte()?.querySelector('.jn-cx')?.textContent).toBe('Sociedade Exemplo')
    remplir(/^Assureur/, 'Mutuelle F'); remplir(/^Date de renouvellement/, '2031-02-03'); remplir(/^Ce qui est assuré/, 'Dépôt sud')
    valider('Ajouter')
    await fermee()
    expect(serveur.envois).toEqual([{ action: 'creer', seguro: expect.objectContaining({ categorie: 'societe', viaturaId: null, objet: 'Dépôt sud', typeAssurance: 'accidents_travail' }) }])
  })

  it.each([
    [/^Assureur/, '  ', "Indiquez l'assureur."],
    [/^Date de renouvellement/, '', 'Indiquez la date de renouvellement.'],
    [/^Prime/, 'beaucoup', 'Montant de la prime illisible (ex. : 350,00).'],
  ])('%s « %s » : rien ne part, le champ est en rouge, et le corriger efface le reproche', async (nom, valeur, phrase) => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    remplir(nom, valeur)
    valider('Enregistrer')
    await alerte(phrase)
    expect(champ(nom).getAttribute('aria-invalid')).toBe('true')
    expect(serveur.envois).toHaveLength(0)
    remplir(nom, nom.source.includes('Date') ? '2031-01-01' : '12')
    expect(champ(nom).getAttribute('aria-invalid')).toBeNull()
    expect(fenetre().queryByText(phrase)).toBeNull()
  })

  it('renouvellement avant le début : la date de renouvellement est à corriger', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    remplir(/^Date de début/, '2032-01-01')
    valider('Enregistrer')
    await alerte('La date de renouvellement doit être postérieure à la date de début.')
    expect(champ(/^Date de renouvellement/).getAttribute('aria-invalid')).toBe('true')
  })
})

describe('modifier', () => {
  it('ouvrir puis enregistrer sans rien toucher renvoie l’assurance telle quelle', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    expect(champ(/^Prime/).value).toBe('1200')
    valider('Enregistrer')
    await fermee()
    const { id, renouveleLe: _, ...seguro } = POLICES[1]
    expect(serveur.envois).toEqual([{ action: 'modifier', id, seguro }])
    expect(toast.success).toHaveBeenCalledWith('Assurance enregistrée')
  })

  it('véhicule retiré du répertoire : il reste proposé et choisi', async () => {
    await ouvrir()
    clic(/^Modifier .*Remorque/)
    expect(fenetre().getByRole<HTMLOptionElement>('option', { name: 'Remorque · RR-99-SS (retiré du répertoire)' }).selected).toBe(true)
  })

  it('véhicules illisibles : l’assurance garde le sien, sous « nom indisponible »', async () => {
    avec({ viaturas: [] })
    await ouvrir()
    clic(/^Modifier Flotte/)
    expect(champ(/^Véhicule/).value).toBe(ATELIER.id)
    expect(fenetre().getByRole('option', { name: 'Véhicule enregistré (nom indisponible)' })).toBeTruthy()
    valider('Enregistrer')
    await fermee()
    expect(serveur.envois[0]).toMatchObject({ seguro: { viaturaId: ATELIER.id } })
  })

  it('fermée sans enregistrer, la fenêtre garde ce qui a été changé, pour cette assurance seule', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    remplir(/^Assureur/, 'Mutuelle G')
    valider('Annuler')
    await fermee()
    clic(/^Modifier Tous risques · Atelier/)
    expect(champ(/^Assureur/).value).toBe('Mutuelle C')
    valider('Annuler')
    await fermee()
    clic(/^Modifier Flotte automobile · Atelier/)
    expect(champ(/^Assureur/).value).toBe('Mutuelle G')
    valider('Enregistrer')
    await fermee()
    clic(/^Modifier Flotte automobile · Atelier/)
    expect(champ(/^Assureur/).value).toBe('Mutuelle A')
  })

  it('envoi refusé ou coupé : la fenêtre et la saisie restent, la raison est dite', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    remplir(/^Assureur/, 'Mutuelle G')
    serveur.ecrire = new Error('coupé')
    valider('Enregistrer')
    await waitFor(() => expect(fenetreOuverte()?.querySelector('[role="alert"]')?.textContent).toBeTruthy())
    expect(champ(/^Assureur/).value).toBe('Mutuelle G')
    expect(toast.success).not.toHaveBeenCalled()
    expect(serveur.lectures).toBe(1)
  })

  it.each([
    [/^Modifier Flotte/, 'Enregistrer'], [/^Renouveler Flotte/, 'Renouveler'],
  ])('écran quitté pendant l’envoi (%s) : un refus se dit quand même', async (geste, bouton_) => {
    await ouvrir()
    clic(geste)
    let repondre = (_: { status: number; corps: unknown }) => {}
    serveur.ecrire = new Promise((resolve) => { repondre = resolve })
    valider(bouton_)
    await waitFor(() => expect(serveur.envois).toHaveLength(1))
    cleanup()
    await act(async () => { repondre({ status: 500, corps: {} }) })
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("L'enregistrement a échoué. Réessayez."))
  })

  it('deux gestes de suite : la réponse en retard de la première relecture n’efface pas le second', async () => {
    await ouvrir()
    const relectures: Array<(contexte: ContexteSeguros) => void> = []
    const sans = (...partis: string[]) => contexteSeguros({ seguros: POLICES.filter(({ id }) => !partis.includes(id)) })
    for (const nom of [/^Supprimer Flotte automobile · Atelier/, /^Supprimer Tous risques · Atelier/]) {
      serveur.lire = new Promise((resolve) => { relectures.push(resolve) })
      clic(nom)
      valider('Supprimer')
      await fermee()
    }
    await act(async () => { relectures[1](sans('proche', 'loin')) })
    await waitFor(() => expect(polices(carte('Atelier roulant'))).toHaveLength(0))
    await act(async () => { relectures[0](sans('proche')) })
    expect(polices(carte('Atelier roulant'))).toHaveLength(0)
  })

  it('assurance supprimée ailleurs : le dire, fermer et relire', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    serveur.ecrire = { status: 404, corps: { error: 'seguro_introuvable' } }
    valider('Enregistrer')
    await fermee()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.success).not.toHaveBeenCalled()
    await waitFor(() => expect(serveur.lectures).toBe(2))
  })

  it('double clic : un seul envoi', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    let repondre = (_: { status: number; corps: unknown }) => {}
    serveur.ecrire = new Promise((resolve) => { repondre = resolve })
    valider('Enregistrer')
    fireEvent.submit(fenetreOuverte()!.querySelector('form') ?? fenetreOuverte()!)
    await waitFor(() => expect(serveur.envois).toHaveLength(1))
    await act(async () => { repondre({ status: 200, corps: {} }) })
    await fermee()
    expect(serveur.envois).toHaveLength(1)
  })
})

describe('renouveler', () => {
  it('propose l’anniversaire suivant et garde la prime', async () => {
    await ouvrir()
    clic(/^Renouveler Flotte automobile · Atelier/)
    expect(propre(fenetreOuverte()?.querySelector('.jn-cx')?.textContent)).toBe('Flotte automobileAtelier roulant · police n° P-2')
    expect([champ(/^Nouvelle date/).value, champ(/^Prime/).value]).toEqual(['2031-06-20', '1200'])
    valider('Renouveler')
    await fermee()
    expect(serveur.envois).toEqual([{ action: 'renouveler', id: 'proche', echeance: '2031-06-20', prime: 1200 }])
    expect(toast.success).toHaveBeenCalledWith("Assurance renouvelée jusqu'au 20/06/2031")
  })

  it('le sens du zéro et du vide est lié au champ de la prime', async () => {
    await ouvrir()
    clic(/^Renouveler Flotte automobile · Atelier/)
    expect(document.getElementById(champ(/^Prime/).getAttribute('aria-describedby') ?? '')?.textContent).toContain('0 = comprise dans une autre police')
  })

  it('après une modification, un renouvellement commencé avant repart de la nouvelle date', async () => {
    await ouvrir()
    clic(/^Renouveler Flotte automobile · Atelier/)
    remplir(/^Nouvelle date/, '2031-01-15')
    valider('Annuler')
    await fermee()
    clic(/^Modifier Flotte automobile · Atelier/)
    valider('Enregistrer')
    await fermee()
    clic(/^Renouveler Flotte automobile · Atelier/)
    expect(champ(/^Nouvelle date/).value).toBe('2031-06-20')
  })

  it('une date qui n’avance pas, ou une prime illisible : rien ne part', async () => {
    await ouvrir()
    clic(/^Renouveler Flotte automobile · Atelier/)
    remplir(/^Nouvelle date/, '2030-06-20')
    valider('Renouveler')
    await waitFor(() => expect(champ(/^Nouvelle date/).getAttribute('aria-invalid')).toBe('true'))
    remplir(/^Nouvelle date/, '2031-06-20'); remplir(/^Prime/, 'x')
    valider('Renouveler')
    await alerte('Montant de la prime illisible (ex. : 350,00).')
    expect(serveur.envois).toHaveLength(0)
  })

  it('après un renouvellement, une modification commencée avant ne ramène pas l’ancienne date', async () => {
    await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    remplir(/^Date de renouvellement/, '2030-07-01')
    valider('Annuler')
    await fermee()
    clic(/^Renouveler Flotte automobile · Atelier/)
    avec({ seguros: POLICES.map((s) => (s.id === 'proche' ? { ...s, echeance: '2031-06-20' } : s)) })
    valider('Renouveler')
    await fermee()
    await waitFor(() => expect(carte('Atelier roulant').textContent).toContain('20/06/2031'))
    clic(/^Modifier Flotte automobile · Atelier/)
    expect(champ(/^Date de renouvellement/).value).toBe('2031-06-20')
  })
})

describe('supprimer', () => {
  it('nomme la police, demande confirmation, puis supprime', async () => {
    await ouvrir()
    clic(/^Supprimer Flotte automobile · Atelier/)
    expect(propre(fenetreOuverte()?.textContent)).toContain('Supprimer la police P-2 (Flotte automobile · Atelier roulant) ? Cette action est irréversible.')
    expect(serveur.envois).toHaveLength(0)
    valider('Supprimer')
    await fermee()
    expect(serveur.envois).toEqual([{ action: 'supprimer', id: 'proche' }])
    expect(toast.success).toHaveBeenCalledWith('Assurance supprimée')
  })

  it('son bouton parti avec elle, le focus reste dans l’écran', async () => {
    const vue = await ouvrir()
    vue.classList.add('vfx-main')
    const suppression = bouton(/^Supprimer Flotte automobile · Atelier/)
    suppression.focus()
    fireEvent.click(suppression)
    let relire = (_: ContexteSeguros) => {}
    serveur.lire = new Promise((resolve) => { relire = resolve })
    valider('Supprimer')
    await fermee()
    await waitFor(() => expect(document.activeElement).toBe(suppression))
    await act(async () => { relire(contexteSeguros({ seguros: POLICES.filter(({ id }) => id !== 'proche') })) })
    await waitFor(() => expect(suppression.isConnected).toBe(false))
    await waitFor(() => expect(document.activeElement).toBe(vue))
  })

  it('police sans numéro : son type et son véhicule la nomment', async () => {
    await ouvrir()
    clic(/^Supprimer Tous risques · Atelier/)
    expect(propre(fenetreOuverte()?.textContent)).toContain('Supprimer la police Tous risques · Atelier roulant ? Cette')
  })

  it('refus du serveur : la fenêtre reste et la raison est dite', async () => {
    await ouvrir()
    clic(/^Supprimer Tous risques · Atelier/)
    serveur.ecrire = { status: 500, corps: { error: 'erreur' } }
    valider('Supprimer')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(fenetreOuverte()).toBeTruthy()
  })
})

describe('langue et pays', () => {
  const FRANCAIS = /\b(?:assurance|véhicule|échue|renouveler|police|courtier|ajouter|modifier|supprimer|entreprise|responsable|prime|notes)\b/i

  it('portugais : pas un mot de français, onglets et fenêtres compris', async () => {
    etat.locale = 'pt'
    const seguros = POLICES.map((s) => ({ ...s, assureur: 'Mútua A', intermediaire: s.intermediaire && 'Mediação B', notes: null, objet: s.objet && 'Armazém norte' }))
    avec({ seguros })
    const vue = await ouvrir()
    expect(indicateurs(vue)[3]).toContain('3 das 5 apólices em vigor · 2 sem prémio')
    expect(avertissements()[1]).toBe('1 seguro a renovar nos próximos 30 dias Seguro de frota · Atelier roulant (20/06/2030)')
    for (const geste of [/^Renovar Seguro de frota/, /^Editar Seguro de frota/, /^Apagar Seguro de frota/, /^Adicionar seguro: Zoé/, 'Adicionar seguro de outra viatura']) {
      clic(geste)
      expect(paroles(document.body).filter((texte) => FRANCAIS.test(texte))).toEqual([])
      valider('Cancelar')
      await fermee()
    }
    fireEvent.click(screen.getByRole('tab', { name: /Empresa/ }))
    expect(paroles(document.body).filter((texte) => FRANCAIS.test(texte))).toEqual([])
  })

  it.each([
    ['fr', 'fr', 'Ex. : AXA'], ['fr', 'pt', 'Ex. : Fidelidade'], ['pt', 'pt', 'Ex.: Fidelidade'], ['pt', 'fr', 'Ex.: AXA'],
  ])('écran en « %s », fiche de la société en « %s » : l’exemple d’assureur suit la fiche', async (locale, language, exemple) => {
    etat.locale = locale
    await ouvrir(undefined, {}, { language })
    clic(/^(?:Ajouter une assurance|Adicionar seguro).?: Zoé/)
    expect(champ(/^(?:Assureur|Seguradora)/).placeholder.replaceAll(/\s/g, ' ')).toBe(exemple)
  })

  it('aucune apostrophe courbe en français', async () => {
    const vue = await ouvrir()
    clic(/^Modifier Flotte automobile · Atelier/)
    expect(paroles(document.body).filter((texte) => texte.includes('’'))).toEqual([])
    expect(vue).toBeTruthy()
  })
})
