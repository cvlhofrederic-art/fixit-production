#!/usr/bin/env node
// Prépare une photo réelle de chantier pour les pages PT (data/seo/local-proof.json : champ `foto` d'un chantier, ou
// photo de la galerie des travaux de l'équipe, clé `fotos_equipa`).
//
//   node scripts/seo/preparar-fotos-obras.mjs --origem <fichier> --nome <nom-en-portugais> [--foco centro|0-100]
//        [--rotacao <degrés>] [--sem-retoque] [--substituir]
//
// Ce que fait le script, et seulement cela (ce qu'un photographe ferait, jamais d'IA générative : aucun pixel inventé,
// règle 0.2 du plan SEO PT ; Google demande des photos « qui représentent la réalité ») :
// 1. remet la photo à l'endroit (orientation de l'appareil) et, sur demande, redresse l'horizon (--rotacao, 10° au plus,
//    puis recadre au plus grand rectangle sans coin vide, moins une marge de 2 px qui écarte les bords adoucis) ;
// 2. recadre en 4:3, la proportion des cartes. --foco place la fenêtre 4:3 dans la photo : centro, topo, baixo (photo en
//    hauteur), esquerda, direita (photo en largeur), ou un pourcentage de 0 à 100 (0 = tout en haut ou tout à gauche) ;
// 3. corrige légèrement la lumière et le contraste (niveaux étirés entre le pixel le plus sombre et le 99e centile ; sharp
//    n'accepte que des centiles entiers) et la netteté (--sem-retoque pour s'en passer) ;
// 4. écrit des WebP en 480, 960 et 1440 px de large sous public/images/obras/<nome>-<largeur>.webp, jamais agrandis : une
//    photo de moins de 1440 px utiles s'arrête aux largeurs standard qu'elle atteint, plus sa largeur utile si celle-ci
//    dépasse la dernière d'au moins 120 px ; et un JPEG de partage (og:image : les réseaux sociaux n'affichent pas tous le
//    WebP) de 1200 px de large au plus, public/images/obras/<nome>-partilha.jpg. Tous sans couche alpha et SANS aucune
//    métadonnée : ni position GPS, ni appareil, ni date ;
// 5. note les largeurs produites dans data/seo/fotos-obras.json, que lit lib/seo/fotos-obras.ts. Avec --substituir, retire
//    les largeurs d'une version précédente que la nouvelle ne produit plus (aucun fichier orphelin).
//
// Le nom (--nome) décrit la photo en portugais, en minuscules et tirets (« fachada-pedra-granito-moradia-em-obra ») : un indice
// léger pour Google, pas une liste de mots-clés, et jamais un lieu qui n'est pas celui du chantier. Une photo déjà publiée
// se remplace de préférence sous un nouveau nom : les images sont gardées 24 h en cache (max-age=86400).
// Format d'origine : JPEG, PNG ou WebP (les binaires de sharp ne lisent pas le HEIC des iPhone : l'exporter en JPEG).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const LARGURAS_PADRAO = [480, 960, 1440]
/** Largeur maximale du JPEG de partage (og:image), comme LARGURA_PARTILHA_FOTOS_OBRAS de lib/seo/fotos-obras.ts. */
export const LARGURA_PARTILHA = 1200
const ROTACAO_MAX = 10
const MARGEM_ROTACAO = 2
const NOME_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const FOCOS = { centro: 50, topo: 0, baixo: 100, esquerda: 0, direita: 100 }
const BRANCO = { r: 255, g: 255, b: 255 }

/** Largeurs à produire pour une largeur utile (recadrée en 4:3) donnée : jamais d'agrandissement. */
export function largurasPara(larguraUtil) {
  const larguras = LARGURAS_PADRAO.filter((l) => l <= larguraUtil)
  if (larguras.length === 0) throw new Error(`photo trop petite : ${larguraUtil} px utiles en 4:3, il en faut au moins ${LARGURAS_PADRAO[0]}`)
  const ultima = larguras.at(-1)
  const extra = larguraUtil - (larguraUtil % 2)
  if (ultima < LARGURAS_PADRAO.at(-1) && extra - ultima >= 120) larguras.push(Math.min(extra, LARGURAS_PADRAO.at(-1)))
  return larguras
}

/** Largeur du JPEG de partage d'une photo dont la plus grande largeur produite est `maior`. */
export const larguraPartilha = (maior) => Math.min(LARGURA_PARTILHA, maior)

/** Plus grand rectangle centré, de mêmes proportions, contenu dans l'image tournée de `graus` (sans coin vide). */
export function retanguloInterior(largura, altura, graus) {
  const t = (Math.abs(graus) * Math.PI) / 180
  const c = Math.cos(t)
  const s = Math.sin(t)
  const escala = Math.min(largura / (largura * c + altura * s), altura / (largura * s + altura * c))
  const larguraRodada = largura * c + altura * s
  const alturaRodada = largura * s + altura * c
  const w = Math.floor(largura * escala)
  const h = Math.floor(altura * escala)
  return { left: Math.floor((larguraRodada - w) / 2), top: Math.floor((alturaRodada - h) / 2), width: w, height: h }
}

/** Taille utile en 4:3 (paysage) d'une image de `largura` x `altura`. */
export function recorte43(largura, altura) {
  return largura * 3 >= altura * 4
    ? { width: Math.floor((altura * 4) / 3), height: altura }
    : { width: largura, height: Math.floor((largura * 3) / 4) }
}

/** Position (0 à 100) de la fenêtre 4:3 : nom de --foco ou pourcentage. */
export function posicaoFoco(foco) {
  if (typeof foco === 'string' && Object.hasOwn(FOCOS, foco)) return FOCOS[foco]
  const n = typeof foco === 'number' ? foco : Number(foco)
  if (foco !== '' && foco !== null && Number.isFinite(n) && n >= 0 && n <= 100) return n
  throw new Error(`--foco : ${Object.keys(FOCOS).join(', ')} ou un pourcentage de 0 à 100`)
}

/** Fenêtre 4:3 d'une image `largura` x `altura`, placée à `pct` % de la place libre (de haut en bas, ou de gauche à droite). */
export function janela43(largura, altura, pct) {
  const { width, height } = recorte43(largura, altura)
  return { left: Math.round(((largura - width) * pct) / 100), top: Math.round(((altura - height) * pct) / 100), width, height }
}

function lerArgs(argv) {
  const args = { foco: 'centro', rotacao: 0, retoque: true, substituir: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--origem') args.origem = argv[++i]
    else if (a === '--nome') args.nome = argv[++i]
    else if (a === '--foco') args.foco = argv[++i]
    else if (a === '--rotacao') args.rotacao = Number(argv[++i])
    else if (a === '--sem-retoque') args.retoque = false
    else if (a === '--substituir') args.substituir = true
    else throw new Error(`option inconnue : ${a}`)
  }
  return args
}

async function verificarSemMetadados(destino) {
  const meta = await sharp(destino).metadata()
  if (meta.exif || meta.xmp || meta.iptc) throw new Error(`métadonnées restées dans ${destino}`)
  if (meta.hasAlpha) throw new Error(`couche alpha restée dans ${destino}`)
}

/**
 * Prépare une photo. `opcoes.racine` (dossier du dépôt) sert aux tests ; par défaut, ce dépôt.
 * Renvoie les largeurs produites, le chemin à mettre dans le champ `foto` et celui du JPEG de partage.
 */
export async function prepararFoto({ origem, nome, foco = 'centro', rotacao = 0, retoque = true, substituir = false }, opcoes = {}) {
  const racine = opcoes.racine ?? RACINE
  // Sans cache de fichiers : sous Windows, libvips garderait les fichiers ouverts (remplacement et nettoyage refusés).
  sharp.cache(false)
  if (!origem || !existsSync(origem)) throw new Error(`fichier d'origine introuvable : ${origem}`)
  if (!nome || !NOME_VALIDO.test(nome) || nome.length > 80) throw new Error(`nom invalide (minuscules, chiffres, tirets, 80 caractères au plus) : ${nome}`)
  const pct = posicaoFoco(foco)
  if (!Number.isFinite(rotacao) || Math.abs(rotacao) > ROTACAO_MAX) throw new Error(`--rotacao : entre -${ROTACAO_MAX} et ${ROTACAO_MAX} degrés`)

  const caminhoManifesto = path.join(racine, 'data', 'seo', 'fotos-obras.json')
  const manifesto = JSON.parse(readFileSync(caminhoManifesto, 'utf8'))
  manifesto.fotos ??= {}
  if (manifesto.fotos[nome] && !substituir) throw new Error(`« ${nome} » existe déjà dans le manifeste (--substituir pour la remplacer)`)

  // 1. Orientation de l'appareil, puis redressement éventuel, dans une image intermédiaire PNG (sans perte).
  let base = await sharp(origem).rotate().png().toBuffer()
  if (rotacao !== 0) {
    const { width, height } = await sharp(base).metadata()
    const rodada = await sharp(base).rotate(rotacao, { background: { ...BRANCO, alpha: 0 } }).png().toBuffer()
    const r = retanguloInterior(width, height, rotacao)
    const interior = { left: r.left + MARGEM_ROTACAO, top: r.top + MARGEM_ROTACAO, width: r.width - 2 * MARGEM_ROTACAO, height: r.height - 2 * MARGEM_ROTACAO }
    base = await sharp(rodada).extract(interior).png().toBuffer()
  }
  const { width, height } = await sharp(base).metadata()
  const janela = janela43(width, height, pct)
  const larguras = largurasPara(janela.width)

  // 2 à 4. Recadrage 4:3, retouche légère, fichiers sans alpha ni métadonnées (sharp n'en recopie aucune sans
  // keepMetadata/withMetadata ; flatten fond un éventuel reste de transparence sur du blanc et retire la couche alpha).
  const pasta = path.join(racine, 'public', 'images', 'obras')
  mkdirSync(pasta, { recursive: true })
  const pipeline = (largura) => {
    let p = sharp(base).extract(janela).resize({ width: largura, height: Math.round((largura * 3) / 4), fit: 'fill' }).flatten({ background: BRANCO })
    if (retoque) p = p.normalise({ lower: 0, upper: 99 }).sharpen({ sigma: 0.5 })
    return p
  }
  for (const largura of larguras) {
    const destino = path.join(pasta, `${nome}-${largura}.webp`)
    await pipeline(largura).webp({ quality: 80, effort: 5 }).toFile(destino)
    await verificarSemMetadados(destino)
  }
  const destinoPartilha = path.join(pasta, `${nome}-partilha.jpg`)
  await pipeline(larguraPartilha(larguras.at(-1))).jpeg({ quality: 82, mozjpeg: true }).toFile(destinoPartilha)
  await verificarSemMetadados(destinoPartilha)

  // Remplacement : largeurs d'une version précédente que celle-ci ne produit plus.
  for (const f of readdirSync(pasta)) {
    const largura = f.startsWith(`${nome}-`) && f.endsWith('.webp') ? f.slice(nome.length + 1, -'.webp'.length) : ''
    if (/^\d+$/.test(largura) && !larguras.includes(Number(largura))) rmSync(path.join(pasta, f))
  }

  // 5. Manifeste : clés triées, pour des diffs lisibles.
  manifesto.fotos[nome] = { larguras }
  manifesto.fotos = Object.fromEntries(Object.entries(manifesto.fotos).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(caminhoManifesto, `${JSON.stringify(manifesto, null, 2)}\n`)

  return { larguras, foto: `/images/obras/${nome}-${larguras.at(-1)}.webp`, partilha: `/images/obras/${nome}-partilha.jpg` }
}

const lancadoDiretamente = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (lancadoDiretamente) {
  try {
    const r = await prepararFoto(lerArgs(process.argv.slice(2)))
    console.log(`largeurs : ${r.larguras.join(', ')} px ; partage : ${r.partilha}`)
    console.log(`champ foto : ${r.foto}`)
  } catch (e) {
    console.error(`Erreur : ${e.message}`)
    process.exit(1)
  }
}
