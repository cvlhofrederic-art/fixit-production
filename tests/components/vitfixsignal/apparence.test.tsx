// tests/components/vitfixsignal/apparence.test.tsx
//
// Apparence de Vitfix Signal (maquettes validées par écrit par le référent métier le 02/12/2026) : thème du socle posé par
// contexte, logo en texte, enveloppe des racines. Le socle sans fournisseur reste celui du portail copropriétaire
// (tests/components/coproprietaire/socle-ui-html-fige.test.tsx). Données fictives.

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Badge, Bouton, Carte, Champ, Encadre, ChoixCartes } from '@/components/coproprietaire-dashboard/ui'
import {
  CLASSES_SAISIE_QR, EnveloppeApparenceQr, LogoVitfixSignal, THEME_SIGNAL_ESPACE, THEME_SIGNAL_PUBLIC,
} from '@/components/vitfixsignal/apparence'

describe('logo Vitfix Signal', () => {
  it('texte accessible « Vitfix Signal », « VIT » jaune, « FIX » et « Signal » blancs, sans capitales forcées', () => {
    const { container } = render(<LogoVitfixSignal className="text-2xl" />)
    expect(screen.getByRole('img', { name: 'Vitfix Signal' })).toBeInTheDocument()
    expect(container.textContent).toBe('VITFIXSignal')
    const vit = container.querySelector('b') as HTMLElement
    expect(vit).toHaveTextContent('VIT')
    expect(vit.className).toContain('text-[#FFD600]')
    expect(container.innerHTML).not.toMatch(/uppercase/)
    expect(container.innerHTML).toContain('text-white')
  })
})

describe('thème de Vitfix Signal', () => {
  const dedans = (n: React.ReactElement, variante: 'public' | 'espace' = 'espace') =>
    renderToStaticMarkup(<EnveloppeApparenceQr variante={variante}>{n}</EnveloppeApparenceQr>)

  it('l’enveloppe pose le repère de l’apparence et transmet id, lang et classes', () => {
    const { container } = render(<EnveloppeApparenceQr id="vitfixsignal" lang="fr" className="x">a</EnveloppeApparenceQr>)
    const racine = container.firstElementChild as HTMLElement
    expect(racine).toHaveAttribute('data-apparence', 'vitfixsignal')
    expect(racine).toHaveAttribute('id', 'vitfixsignal')
    expect(racine).toHaveAttribute('lang', 'fr')
    expect(racine).toHaveClass('x')
  })

  it('boutons : « principal » jaune à texte noir, « fort » noir ; sans fournisseur « fort » vaut « principal »', () => {
    expect(dedans(<Bouton variante="principal">a</Bouton>)).toMatch(/bg-\[#FFD600\][^"]*text-\[#0D0D0D\]/)
    expect(dedans(<Bouton variante="fort">a</Bouton>)).toMatch(/bg-\[#0D0D0D\][^"]*text-white/)
    expect(dedans(<Bouton variante="secondaire">a</Bouton>)).toMatch(/border-\[#FFD600\]/)
    expect(renderToStaticMarkup(<Bouton variante="fort">a</Bouton>)).toBe(renderToStaticMarkup(<Bouton variante="principal">a</Bouton>))
  })

  it('aucune couleur de l’ancienne apparence dans le thème', () => {
    const texte = JSON.stringify([THEME_SIGNAL_ESPACE, THEME_SIGNAL_PUBLIC, CLASSES_SAISIE_QR])
    for (const ancienne of ['#0D1B2E', '#C9A84C', '#F7F4EE', '#E4DDD0', '#6F5313', '#A8842A', 'font-serif']) {
      expect(texte).not.toContain(ancienne)
    }
  })

  it('étiquettes de champ en capitales : 13 px sur les pages publiques, 11,5 px dans l’espace ; questions en bas de casse', () => {
    const champ = <Champ id="f" etiquette="Prénom"><input id="f" /></Champ>
    expect(dedans(champ, 'public')).toMatch(/uppercase[^"]*text-\[13px\]|text-\[13px\][^"]*uppercase/)
    expect(dedans(champ, 'espace')).toMatch(/text-\[11\.5px\]/)
    const question = dedans(<Champ id="q" etiquette="Quel type ?" question><input id="q" /></Champ>, 'public')
    expect(question).not.toMatch(/uppercase/)
    expect(question).toMatch(/text-base/)
  })

  it('consigne permanente : jaune doux à contour noir ; consigne renforcée et erreurs : rouge', () => {
    expect(dedans(<Encadre ton="info">a</Encadre>)).toMatch(/border-\[#0D0D0D\][^"]*bg-\[#FFF5C4\]/)
    expect(dedans(<Encadre ton="erreur">a</Encadre>)).toMatch(/border-\[#D93025\]/)
  })

  it('choix coché : contour noir sur jaune doux ; contour des champs #858585', () => {
    const html = dedans(<ChoixCartes nom="n" legende="L" valeur="a" onChange={() => {}} options={[{ valeur: 'a', libelle: 'A' }, { valeur: 'b', libelle: 'B' }]} />)
    expect(html).toContain('border-[#0D0D0D] bg-[#FFF5C4]')
    expect(html).toContain('border-[#858585]')
    expect(CLASSES_SAISIE_QR).toContain('border-[#858585]')
    expect(CLASSES_SAISIE_QR).toContain('min-h-[48px]')
  })

  it('cartes et pastilles : jamais de texte jaune sur fond clair', () => {
    const html = dedans(<><Carte titre="T">c</Carte><Badge ton="or">b</Badge></>)
    expect(html).not.toMatch(/text-\[#FFD600\]/)
    expect(html).not.toMatch(/text-\[#C9A84C\]/)
  })

  it('le portail copropriétaire n’est pas touché : sans enveloppe, les classes d’origine', () => {
    expect(renderToStaticMarkup(<Bouton variante="principal">a</Bouton>)).toContain('bg-[#0D1B2E]')
    expect(renderToStaticMarkup(<Carte titre="T">c</Carte>)).toContain('border-[#E4DDD0]')
  })
})
