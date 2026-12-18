// tests/components/coproprietaire/socle-ui-html-fige.test.tsx
//
// Décision du 02/12/2026 : le socle du portail copropriétaire (components/coproprietaire-dashboard/ui.tsx) reçoit un
// thème par contexte pour Vitfix Signal. Sans fournisseur, le HTML de chaque composant reste celui d'avant, octet pour
// octet. Les instantanés ont été pris AVANT la modification du socle : ne pas les régénérer.

import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  Badge, Bouton, BoutonCopier, Carte, CLASSES_SAISIE, Champ, ChoixCartes, Deplie, Encadre, EtatVide, Frise, Icone, Ligne, Modale, Montant,
  type TonBadge, type TonCarte, type TonEncadre, type VarianteBouton,
} from '@/components/coproprietaire-dashboard/ui'

const html = (n: React.ReactElement) => renderToStaticMarkup(n)

const TONS_CARTE: TonCarte[] = ['neutre', 'or', 'vert', 'rouge', 'gris', 'ambre']
const TONS_BADGE: TonBadge[] = ['vert', 'ambre', 'rouge', 'gris', 'bleu', 'or']
const TONS_ENCADRE: TonEncadre[] = ['info', 'succes', 'erreur', 'avertissement']
const VARIANTES: VarianteBouton[] = ['principal', 'or', 'secondaire', 'discret', 'danger']

describe('socle du portail : HTML sans fournisseur de thème', () => {
  it('Icone', () => { expect(html(<Icone nom="qr" />)).toMatchSnapshot() })
  it.each(TONS_CARTE)('Carte %s avec titre, sous-titre et actions', (ton) => {
    expect(html(<Carte ton={ton} titre="Titre" sousTitre="Sous-titre" actions={<span>a</span>} className="x" id="c">corps</Carte>)).toMatchSnapshot()
  })
  it('Carte sans titre', () => { expect(html(<Carte>corps</Carte>)).toMatchSnapshot() })
  it('Ligne', () => { expect(html(<dl><Ligne etiquette="Nom">Valeur</Ligne></dl>)).toMatchSnapshot() })
  it.each(VARIANTES)('Bouton %s (bouton, lien, petit, pleine largeur, icône)', (variante) => {
    expect(html(<Bouton variante={variante} icone="check" petit pleineLargeur className="z">Ok</Bouton>)).toMatchSnapshot()
    expect(html(<Bouton variante={variante} href="/x" cible="_blank">Lien</Bouton>)).toMatchSnapshot()
    expect(html(<Bouton variante={variante} disabled>Ok</Bouton>)).toMatchSnapshot()
  })
  it('Bouton sans variante', () => { expect(html(<Bouton>Ok</Bouton>)).toMatchSnapshot() })
  it.each(TONS_BADGE)('Badge %s', (ton) => { expect(html(<Badge ton={ton} className="y">Texte</Badge>)).toMatchSnapshot() })
  it.each(TONS_ENCADRE)('Encadre %s', (ton) => {
    expect(html(<Encadre ton={ton} className="m">Message</Encadre>)).toMatchSnapshot()
    expect(html(<Encadre ton={ton} role="alert">Message</Encadre>)).toMatchSnapshot()
  })
  it('EtatVide', () => {
    expect(html(<EtatVide texte="Rien" action={<span>a</span>} />)).toMatchSnapshot()
    expect(html(<EtatVide texte="Rien" icone="qr" />)).toMatchSnapshot()
  })
  it('Montant', () => {
    expect(html(<Montant valeur="12 €" />)).toMatchSnapshot()
    expect(html(<Montant valeur="12 €" grand className="k" />)).toMatchSnapshot()
  })
  it('Frise', () => {
    expect(html(<Frise label="Étapes" etapes={[{ nom: 'A', etat: 'faite' }, { nom: 'B', etat: 'courante' }, { nom: 'C', etat: 'a_venir' }]} />)).toMatchSnapshot()
  })
  it('Deplie', () => {
    expect(html(<Deplie titre="T" titreOuvert="TO" ouvert className="d">c</Deplie>)).toMatchSnapshot()
    expect(html(<Deplie titre="T">c</Deplie>)).toMatchSnapshot()
  })
  it('Modale', () => { expect(html(<Modale titre="Titre" onFermer={() => {}} labelFermer="Fermer">corps</Modale>)).toMatchSnapshot() })
  it('ChoixCartes', () => {
    expect(html(<ChoixCartes nom="n" legende="Question" valeur="a" onChange={() => {}} options={[{ valeur: 'a', libelle: 'A', description: 'da' }, { valeur: 'b', libelle: 'B' }]} />)).toMatchSnapshot()
  })
  it('Champ', () => {
    expect(html(<Champ id="f" etiquette="Nom" aide="Aide"><input id="f" className={CLASSES_SAISIE} /></Champ>)).toMatchSnapshot()
    expect(html(<Champ id="f" etiquette="Nom" erreur="Erreur"><input id="f" /></Champ>)).toMatchSnapshot()
  })
  it('BoutonCopier (état initial)', () => { expect(html(<BoutonCopier texte="x" libelle="Copier" libelleCopie="Copié" />)).toMatchSnapshot() })
  it('Encadre : rôle status explicite sur les tons d’erreur et d’avertissement, rôle alert sur les autres', () => {
    for (const ton of TONS_ENCADRE) expect(html(<Encadre ton={ton} role="status">Message</Encadre>)).toMatchSnapshot()
    expect(html(<Encadre ton="info" role="alert">Message</Encadre>)).toMatchSnapshot()
  })
  it('Champ : aide ET erreur (l’erreur l’emporte), sans aide ni erreur', () => {
    expect(html(<Champ id="f" etiquette="Nom" aide="Aide" erreur="Erreur"><input id="f" /></Champ>)).toMatchSnapshot()
    expect(html(<Champ id="f" etiquette="Nom"><input id="f" /></Champ>)).toMatchSnapshot()
  })
  it('ChoixCartes : valeur vide (aucun choix coché), sans option', () => {
    expect(html(<ChoixCartes nom="n" legende="Question" valeur="" onChange={() => {}} options={[{ valeur: 'a', libelle: 'A' }, { valeur: 'b', libelle: 'B', description: 'db' }]} />)).toMatchSnapshot()
    expect(html(<ChoixCartes nom="n" legende="Question" valeur="" onChange={() => {}} options={[]} />)).toMatchSnapshot()
  })
  it('CLASSES_SAISIE', () => { expect(CLASSES_SAISIE).toMatchSnapshot() })
})
