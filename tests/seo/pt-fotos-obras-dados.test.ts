// Garde des photos réellement publiées (data/seo/local-proof.json : chantiers et fotos_equipa ; data/seo/fotos-obras.json ;
// public/images/obras/) et du script qui les prépare (scripts/seo/preparar-fotos-obras.mjs).
//
// Données réelles : chaque photo pointe vers une photo préparée, présente sur le disque dans toutes ses largeurs WebP et en
// JPEG de partage, en 4:3, sans couche alpha ni aucune métadonnée (position GPS, appareil, date) ; aucun fichier orphelin ;
// une description réelle (texte alternatif) et une date de mise en production. Photos des travaux de l'équipe sans lieu
// connu (fotos_equipa) : jamais de lieu dans le texte alternatif ni dans la légende, une à trois pages pertinentes (hubs
// métier qui existent). Script : largeurs jamais agrandies, cadrage choisi, redressement sans coin vide, métadonnées
// retirées, manifeste tenu à jour, largeurs d'une version remplacée retirées.

import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import provas from '@/data/seo/local-proof.json'
import manifesto from '@/data/seo/fotos-obras.json'
import { CITIES } from '@/lib/data/seo-pages-data'
import { caminhoFotoObra, caminhoPartilhaFotoObra, partesFotoObra } from '@/lib/seo/fotos-obras'
import { dataIsoValida, fotosEquipaPara, todasFotosEquipa } from '@/lib/seo/pt-provas-locais'
import { getAllPtSitemapUrls } from '@/lib/sitemap-pt-pages'
import { janela43, larguraPartilha, largurasPara, posicaoFoco, prepararFoto, recorte43, retanguloInterior } from '../../scripts/seo/preparar-fotos-obras.mjs'

const RACINE = path.resolve(__dirname, '..', '..')
const PASTA = path.join(RACINE, 'public', 'images', 'obras')
const FOTOS = (manifesto as { fotos: Record<string, { larguras: number[] }> }).fotos
const TODOS_CHANTIERS = (provas as { chantiers?: Array<Record<string, string | undefined>> }).chantiers ?? []
const CHANTIERS = TODOS_CHANTIERS.filter((c) => c.foto)
const EQUIPA = todasFotosEquipa()
const HOJE = new Date().toISOString().slice(0, 10)

/** Photo préparée : chemin conforme, dans le manifeste, à sa plus grande largeur. */
function verificarFotoPreparada(foto: string) {
  const partes = partesFotoObra(foto)
  expect(partes, `chemin non conforme : ${foto}`).not.toBeNull()
  const larguras = FOTOS[partes!.nome]?.larguras
  expect(larguras, `${partes!.nome} absente du manifeste`).toBeDefined()
  expect(partes!.largura, foto).toBe(Math.max(...larguras))
}

describe('photos de chantier publiées (données réelles)', () => {
  it('une photo locale d’un chantier est une photo préparée (/images/obras/), dans le manifeste, à sa plus grande largeur', () => {
    for (const c of CHANTIERS) {
      if (!c.foto!.startsWith('/')) continue
      expect(c.foto!.startsWith('/images/obras/'), `photo locale hors de /images/obras/ (métadonnées non vérifiées) : ${c.foto}`).toBe(true)
      verificarFotoPreparada(c.foto!)
    }
  })

  it('chaque chantier a sa date de mise en production ; un chantier photographié, une description réelle', () => {
    for (const c of TODOS_CHANTIERS) expect(dataIsoValida(c.publicado), `publicado manquant : ${c.cidade} ${c.metier}`).toBe(true)
    for (const c of CHANTIERS) {
      const alt = c.foto_alt?.trim() ?? ''
      expect(alt.length, `texte alternatif trop court ou absent : ${c.foto}`).toBeGreaterThanOrEqual(10)
      expect(alt.length, `texte alternatif trop long : ${c.foto}`).toBeLessThanOrEqual(150)
    }
  })

  it('chaque photo du manifeste existe dans toutes ses largeurs WebP et en JPEG de partage, en 4:3, sans alpha ni métadonnées ; aucun fichier orphelin', async () => {
    const attendus = new Set<string>()
    const verificar = async (fichier: string, formato: string, largura: number) => {
      attendus.add(path.basename(fichier))
      expect(existsSync(fichier), `fichier manquant : ${fichier}`).toBe(true)
      const meta = await sharp(fichier).metadata()
      expect([meta.format, meta.width, meta.height], fichier).toEqual([formato, largura, Math.round((largura * 3) / 4)])
      expect(meta.exif ?? meta.xmp ?? meta.iptc, `métadonnées dans ${fichier}`).toBeUndefined()
      expect(meta.hasAlpha, `couche alpha dans ${fichier}`).toBe(false)
    }
    for (const [nome, { larguras }] of Object.entries(FOTOS)) {
      for (const l of larguras) await verificar(path.join(RACINE, 'public', caminhoFotoObra(nome, l)), 'webp', l)
      await verificar(path.join(RACINE, 'public', caminhoPartilhaFotoObra(nome)), 'jpeg', larguraPartilha(Math.max(...larguras)))
    }
    const presentes = existsSync(PASTA) ? readdirSync(PASTA) : []
    expect(presentes.filter((f) => !attendus.has(f)), 'fichiers hors manifeste dans public/images/obras').toEqual([])
  }, 30_000)

  it('chaque photo du manifeste sert à un chantier ou à une entrée fotos_equipa : aucune image publique inutilisée', () => {
    const affichees = new Set([...CHANTIERS.map((c) => c.foto!), ...EQUIPA.map((f) => f.foto)].map((foto) => partesFotoObra(foto)?.nome))
    expect(Object.keys(FOTOS).filter((nome) => !affichees.has(nome)), 'photos préparées mais utilisées nulle part').toEqual([])
  })
})

describe('photos des travaux de l’équipe sans lieu connu (fotos_equipa, données réelles)', () => {
  // Noms de lieu interdits : villes du site et leurs freguesias (noms composés découpés, parenthèses retirées), formes
  // courtes d'usage, grandes villes hors de la zone. Mot entier, majuscule comprise : « telhado » n'est pas un lieu.
  // « Paredes » est aussi le nom commun (les murs) : lieu seulement après une préposition (« em Paredes »).
  const decouper = (nome: string) => nome.replace(/\s*\([^)]*\)/g, '').split(/,\s*|\s+e\s+/).map((n) => n.trim()).filter((n) => n.length >= 3)
  const LUGARES = [...new Set([
    ...CITIES.flatMap((c) => [c.name, ...c.freguesias]).flatMap(decouper),
    'Gaia', 'Póvoa', 'Varzim', 'Tirso', 'Paços', 'Canaveses', 'Lisboa', 'Coimbra', 'Viseu', 'Guimarães', 'Barcelos', 'Famalicão', 'Viana do Castelo', 'Vila Real', 'Leiria', 'Faro',
  ])].filter((n) => n !== 'Paredes')
  const escapar = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
  const NOME_DE_LUGAR = new RegExp(String.raw`(?<!\p{L})(${LUGARES.map(escapar).join('|')})(?!\p{L})`, 'u')
  const EM_PAREDES = /(?<!\p{L})(em|de|do|da|no|na|para)\s+Paredes(?!\p{L})/u
  const temLugar = (texto: string) => /\b(distrito|concelho|freguesia)\b/i.test(texto) || NOME_DE_LUGAR.test(texto) || EM_PAREDES.test(texto)
  const PAGINAS = new Set(getAllPtSitemapUrls('https://vitfix.io').map((u) => u.url.replace('https://vitfix.io', '')))

  it('chaque entrée est complète et s’affiche : photo préparée, texte alternatif, légende, mois, date de mise en production', () => {
    expect(EQUIPA.length).toBeGreaterThan(0)
    for (const f of EQUIPA) {
      verificarFotoPreparada(f.foto)
      expect(f.foto_alt.trim().length, f.foto).toBeGreaterThanOrEqual(10)
      expect(f.foto_alt.trim().length, f.foto).toBeLessThanOrEqual(150)
      expect(f.legenda.trim().length, f.foto).toBeGreaterThanOrEqual(10)
      expect(f.legenda.trim().length, f.foto).toBeLessThanOrEqual(90)
      expect(f.mes, f.foto).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/)
      expect(dataIsoValida(f.publicado), f.foto).toBe(true)
      expect(f.publicado <= HOJE, `date future : ${f.foto}`).toBe(true)
      expect(f.mes <= f.publicado.slice(0, 7), f.foto).toBe(true)
      // Une entrée incomplète serait ignorée sans bruit : chacune doit s'afficher sur toutes ses pages.
      for (const p of f.paginas) expect(fotosEquipaPara(p), `${f.foto} absente de ${p}`).toContain(f)
    }
  })

  it('la garde de lieu reconnaît un lieu (ville, forme courte, freguesia, grande ville, « em Paredes ») et laisse passer les murs', () => {
    for (const exemplo of ['Telhado renovado em Gaia', 'Obra na Póvoa', 'Reboco numa moradia em Paredes', 'Moradia em Alpendorada', 'Capoto em Vila Nova de Gaia', 'Pintura em Lisboa', 'Obra no concelho']) {
      expect(temLugar(exemplo), exemplo).toBe(true)
    }
    for (const exemplo of ['Paredes pintadas de branco', 'Parede rebocada com argamassa de cimento', 'Telhado com telha cerâmica nova', 'Pormenor da cumeeira']) {
      expect(temLugar(exemplo), exemplo).toBe(false)
    }
  })

  it('jamais de lieu : ni ville ou freguesia de la zone, ni grande ville, ni distrito, concelho ou freguesia, dans le texte alternatif ou la légende', () => {
    for (const f of EQUIPA) {
      for (const texto of [f.foto_alt, f.legenda]) expect(temLugar(texto), `lieu dans « ${texto} »`).toBe(false)
    }
  })

  it('une à trois pages par photo, des hubs métier qui existent ; aucune photo listée deux fois', () => {
    const fotos = EQUIPA.map((f) => f.foto)
    expect(new Set(fotos).size, 'photo listée deux fois').toBe(fotos.length)
    for (const f of EQUIPA) {
      expect(f.paginas.length, f.foto).toBeGreaterThanOrEqual(1)
      expect(f.paginas.length, f.foto).toBeLessThanOrEqual(3)
      expect(new Set(f.paginas).size, f.foto).toBe(f.paginas.length)
      for (const p of f.paginas) {
        // Seuls les hubs affichent la section « Trabalhos da equipa VITFIX » (app/pt/perto-de-mim/[slug]/page.tsx).
        expect(p, f.foto).toMatch(/^\/pt\/perto-de-mim\/[a-z0-9-]+\/$/)
        expect(PAGINAS.has(p), `${p} absente du sitemap`).toBe(true)
      }
    }
  })
})

describe('script de préparation (scripts/seo/preparar-fotos-obras.mjs)', () => {
  it('largeurs : jamais agrandies, la largeur d’origine en plus quand elle dépasse nettement la dernière ; partage 1200 px au plus', () => {
    expect(largurasPara(2000)).toEqual([480, 960, 1440])
    expect(largurasPara(1080)).toEqual([480, 960, 1080])
    expect(largurasPara(1000)).toEqual([480, 960])
    expect(() => largurasPara(400)).toThrow(/trop petite/)
    expect([larguraPartilha(1440), larguraPartilha(1080), larguraPartilha(960)]).toEqual([1200, 1080, 960])
  })

  it('recadrage 4:3, cadrage (--foco) et rectangle intérieur après redressement', () => {
    expect(recorte43(1920, 1080)).toEqual({ width: 1440, height: 1080 })
    expect(recorte43(1080, 1920)).toEqual({ width: 1080, height: 810 })
    expect(['topo', 'centro', 'baixo', 'esquerda', 'direita'].map(posicaoFoco)).toEqual([0, 50, 100, 0, 100])
    expect([posicaoFoco(27), posicaoFoco('27'), posicaoFoco('0')]).toEqual([27, 27, 0])
    for (const errado of ['meio', '', '101', -1]) expect(() => posicaoFoco(errado), String(errado)).toThrow(/--foco/)
    // Portrait : fenêtre placée de haut en bas selon le pourcentage ; paysage : de gauche à droite.
    expect(janela43(1080, 1920, 0)).toEqual({ left: 0, top: 0, width: 1080, height: 810 })
    expect(janela43(1080, 1920, 27)).toEqual({ left: 0, top: 300, width: 1080, height: 810 })
    expect(janela43(1080, 1920, 100)).toEqual({ left: 0, top: 1110, width: 1080, height: 810 })
    expect(janela43(1920, 1080, 100)).toEqual({ left: 480, top: 0, width: 1440, height: 1080 })
    const r = retanguloInterior(1600, 1200, 3)
    expect(r.width / r.height).toBeCloseTo(4 / 3, 2)
    expect(r.width).toBeLessThan(1600)
    expect(retanguloInterior(1600, 1200, 0)).toEqual({ left: 0, top: 0, width: 1600, height: 1200 })
  })

  it('produit des WebP 4:3 et un JPEG de partage sans alpha ni métadonnées, et tient le manifeste à jour', async () => {
    const racine = mkdtempSync(path.join(tmpdir(), 'fotos-obras-'))
    try {
      mkdirSync(path.join(racine, 'data', 'seo'), { recursive: true })
      writeFileSync(path.join(racine, 'data', 'seo', 'fotos-obras.json'), JSON.stringify({ _: 'teste', fotos: {} }))
      // Photo d'essai en portrait, avec des métadonnées d'appareil qui ne doivent pas survivre.
      const origem = path.join(racine, 'origem.jpg')
      await sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#a65d3a' } })
        .jpeg()
        .withExif({ IFD0: { Make: 'TesteMarca', Model: 'TesteModelo' } })
        .toFile(origem)
      expect((await sharp(origem).metadata()).exif).toBeDefined()

      const r = await prepararFoto({ origem, nome: 'telhado-teste', rotacao: 2 }, { racine })
      expect(r.larguras).toEqual([480, 960])
      expect(r.foto).toBe('/images/obras/telhado-teste-960.webp')
      for (const l of r.larguras) {
        const meta = await sharp(path.join(racine, 'public', 'images', 'obras', `telhado-teste-${l}.webp`)).metadata()
        expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual(['webp', l, Math.round((l * 3) / 4), false])
        expect(meta.exif).toBeUndefined()
      }
      expect(r.partilha).toBe('/images/obras/telhado-teste-partilha.jpg')
      const partilha = await sharp(path.join(racine, 'public', r.partilha)).metadata()
      expect([partilha.format, partilha.width, partilha.height, partilha.hasAlpha]).toEqual(['jpeg', 960, 720, false])
      expect(partilha.exif ?? partilha.xmp ?? partilha.iptc).toBeUndefined()
      const m = JSON.parse(readFileSync(path.join(racine, 'data', 'seo', 'fotos-obras.json'), 'utf8'))
      expect(m).toEqual({ _: 'teste', fotos: { 'telhado-teste': { larguras: [480, 960] } } })

      await expect(prepararFoto({ origem, nome: 'telhado-teste' }, { racine })).rejects.toThrow(/existe déjà/)
      await expect(prepararFoto({ origem, nome: 'Telhado Teste' }, { racine })).rejects.toThrow(/nom invalide/)
      await expect(prepararFoto({ origem, nome: 'outro', rotacao: 15 }, { racine })).rejects.toThrow(/--rotacao/)
      await expect(prepararFoto({ origem, nome: 'outro', foco: 'meio' }, { racine })).rejects.toThrow(/--foco/)
    } finally {
      rmSync(racine, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }, 30_000)

  it('cadre selon --foco, redresse sans coin vide (--sem-retoque : couleurs intactes) et retire les largeurs d’une version remplacée', async () => {
    const racine = mkdtempSync(path.join(tmpdir(), 'fotos-obras-'))
    try {
      mkdirSync(path.join(racine, 'data', 'seo'), { recursive: true })
      writeFileSync(path.join(racine, 'data', 'seo', 'fotos-obras.json'), JSON.stringify({ fotos: {} }))
      const pasta = path.join(racine, 'public', 'images', 'obras')
      const VERMELHO = { r: 200, g: 30, b: 30 }
      const AZUL = { r: 30, g: 30, b: 200 }
      // Moyenne rouge, vert, bleu d'une zone (toute l'image par défaut) d'un fichier produit.
      const media = async (fichier: string, zona?: { left: number; top: number; width: number; height: number }) => {
        const imagem = sharp(path.join(pasta, fichier))
        const buffer = await (zona ? imagem.extract(zona) : imagem).png().toBuffer()
        return (await sharp(buffer).stats()).channels.slice(0, 3).map((c) => Math.round(c.mean))
      }

      // Portrait : moitié haute rouge, moitié basse bleue. « topo » garde le haut, « baixo » le bas.
      const portrait = path.join(racine, 'portrait.png')
      await sharp({ create: { width: 1080, height: 1920, channels: 3, background: AZUL } })
        .composite([{ input: { create: { width: 1080, height: 960, channels: 3, background: VERMELHO } }, left: 0, top: 0 }])
        .png()
        .toFile(portrait)
      await prepararFoto({ origem: portrait, nome: 'topo-teste', foco: 'topo', retoque: false }, { racine })
      await prepararFoto({ origem: portrait, nome: 'baixo-teste', foco: 'baixo', retoque: false }, { racine })
      const [rTopo, , bTopo] = await media('topo-teste-960.webp')
      const [rBaixo, , bBaixo] = await media('baixo-teste-960.webp')
      expect(rTopo).toBeGreaterThan(180)
      expect(bTopo).toBeLessThan(50)
      expect(bBaixo).toBeGreaterThan(180)
      expect(rBaixo).toBeLessThan(50)

      // Redressement de 3° d'une photo unie : aucun coin blanc ni transparent.
      const unie = path.join(racine, 'unie.png')
      await sharp({ create: { width: 1600, height: 1200, channels: 3, background: VERMELHO } }).png().toFile(unie)
      const rodada = await prepararFoto({ origem: unie, nome: 'rodada-teste', rotacao: 3, retoque: false }, { racine })
      expect(rodada.larguras).toEqual([480, 960, 1440])
      expect((await sharp(path.join(pasta, 'rodada-teste-960.webp')).metadata()).hasAlpha).toBe(false)
      for (const [left, top] of [[0, 0], [952, 0], [0, 712], [952, 712]]) {
        const [r, g] = await media('rodada-teste-960.webp', { left, top, width: 8, height: 8 })
        expect(r, `coin ${left},${top}`).toBeGreaterThan(170)
        expect(g, `coin ${left},${top}`).toBeLessThan(70)
      }

      // Remplacement par une photo plus petite : la largeur 1440 de la version précédente disparaît, le manifeste suit.
      const nova = await prepararFoto({ origem: portrait, nome: 'rodada-teste', substituir: true }, { racine })
      expect(nova.larguras).toEqual([480, 960, 1080])
      expect(readdirSync(pasta).filter((f) => f.startsWith('rodada-teste-')).sort((a, b) => a.localeCompare(b))).toEqual([
        'rodada-teste-1080.webp', 'rodada-teste-480.webp', 'rodada-teste-960.webp', 'rodada-teste-partilha.jpg',
      ])
      expect((await sharp(path.join(pasta, 'rodada-teste-partilha.jpg')).metadata()).width).toBe(1080)
      const m = JSON.parse(readFileSync(path.join(racine, 'data', 'seo', 'fotos-obras.json'), 'utf8'))
      expect(Object.keys(m.fotos)).toEqual(['baixo-teste', 'rodada-teste', 'topo-teste'])
      expect(m.fotos['rodada-teste']).toEqual({ larguras: [480, 960, 1080] })
    } finally {
      rmSync(racine, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }, 60_000)
})
