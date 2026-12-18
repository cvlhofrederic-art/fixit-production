// Photos de chantier réelles des pages PT (data/seo/local-proof.json : champ `foto` des chantiers, et photos des travaux
// de l'équipe sans lieu, clé `fotos_equipa`).
//
// En production, l'optimiseur d'images de Next (/_next/image) ne redimensionne ni ne convertit rien sur ce déploiement
// (OpenNext sans liaison Cloudflare Images : il renvoie le fichier d'origine, après une redirection 308 due à
// trailingSlash ; relevé du 06/12/2026). Les photos sont donc préparées à l'avance par
// scripts/seo/preparar-fotos-obras.mjs : recadrées en 4:3, en WebP, en plusieurs largeurs, sans métadonnées de l'appareil
// ni position GPS, sous public/images/obras/<nome>-<largeur>.webp, et le manifeste data/seo/fotos-obras.json donne les
// largeurs produites. Le chantier pointe vers la plus grande (`foto`) ; la page sert les autres par srcset. Chaque photo a
// aussi un JPEG de partage (<nome>-partilha.jpg, 1200 px au plus) pour og:image : les réseaux sociaux n'affichent pas tous
// le WebP. Une même photo garde la même adresse sur toutes les pages qui l'affichent (guide « Image SEO » de Google).
//
// Ces fichiers sont des Static Assets de Cloudflare : ils ne comptent pas dans la taille du Worker.

import manifesto from '@/data/seo/fotos-obras.json'

/** Dossier public des photos préparées. */
export const PASTA_FOTOS_OBRAS = '/images/obras/'

/** Proportion des photos préparées (cartes de chantier en 4:3). */
export const PROPORCAO_FOTOS_OBRAS = { largura: 4, altura: 3 } as const

interface EntradaFoto {
  /** Largeurs produites, en pixels, de la plus petite à la plus grande. */
  larguras: number[]
}

const FOTOS = (manifesto as unknown as { fotos?: Record<string, EntradaFoto> }).fotos ?? {}

/** Chemin d'une photo préparée : /images/obras/<nome>-<largeur>.webp (nom en minuscules, chiffres et tirets). */
const CAMINHO_PREPARADO = /^\/images\/obras\/([a-z0-9]+(?:-[a-z0-9]+)*)-(\d+)\.webp$/

/** Nom et largeur d'une photo préparée, ou null pour toute autre adresse (URL Supabase, ancien chemin). */
export function partesFotoObra(foto: string): { nome: string; largura: number } | null {
  const m = CAMINHO_PREPARADO.exec(foto)
  return m ? { nome: m[1], largura: Number(m[2]) } : null
}

/** Largeurs produites d'une photo préparée, d'après le manifeste (tableau vide si elle n'y est pas). */
export function largurasFotoObra(nome: string): number[] {
  const larguras = FOTOS[nome]?.larguras ?? []
  return [...larguras].filter((l) => Number.isInteger(l) && l > 0).sort((a, b) => a - b)
}

export const caminhoFotoObra = (nome: string, largura: number) => `${PASTA_FOTOS_OBRAS}${nome}-${largura}.webp`

/** Largeur maximale du JPEG de partage (LARGURA_PARTILHA de scripts/seo/preparar-fotos-obras.mjs). */
export const LARGURA_PARTILHA_FOTOS_OBRAS = 1200

/** JPEG de partage (og:image) d'une photo préparée : /images/obras/<nome>-partilha.jpg. */
export const caminhoPartilhaFotoObra = (nome: string) => `${PASTA_FOTOS_OBRAS}${nome}-partilha.jpg`

/**
 * Sources d'une photo de chantier pour la balise img : `src` = la plus grande largeur produite (repli pour les robots qui
 * ignorent srcset, comme le demande Google), `srcSet` = toutes les largeurs. Une adresse hors du dossier préparé ou absente
 * du manifeste est servie telle quelle, sans srcset.
 */
export function fontesFotoObra(foto: string): { src: string; srcSet?: string; largura?: number } {
  const partes = partesFotoObra(foto)
  const larguras = partes ? largurasFotoObra(partes.nome) : []
  if (!partes || larguras.length === 0) return { src: foto }
  const maior = larguras.at(-1) as number
  return {
    src: caminhoFotoObra(partes.nome, maior),
    srcSet: larguras.map((l) => `${caminhoFotoObra(partes.nome, l)} ${l}w`).join(', '),
    largura: maior,
  }
}

/** Adresse absolue d'une photo (balises de partage, JSON-LD). */
export const urlAbsolutaFoto = (foto: string) => (/^https?:\/\//.test(foto) ? foto : `https://vitfix.io${foto}`)

interface ComFoto {
  foto?: string
  foto_alt?: string
}

/** Premier chantier qui a une photo décrite, dans l'ordre d'affichage de la page (le plus récent d'abord). */
export function primeiraFotoObra<T extends ComFoto>(chantiers: readonly T[]): (T & { foto: string; foto_alt: string }) | undefined {
  return chantiers.find((c): c is T & { foto: string; foto_alt: string } => Boolean(c.foto?.trim() && c.foto_alt?.trim()))
}

export interface ImagemPartilha {
  url: string
  alt: string
  width?: number
  height?: number
}

/**
 * Image de partage d'une photo : son JPEG de partage préparé, avec ses dimensions (4:3, 1200 px de large au plus) ; une
 * adresse hors du dossier préparé ou absente du manifeste est donnée telle quelle.
 */
export function imagemPartilhaFoto(foto: string, alt: string): ImagemPartilha {
  const partes = partesFotoObra(foto)
  const larguras = partes ? largurasFotoObra(partes.nome) : []
  if (!partes || larguras.length === 0) return { url: urlAbsolutaFoto(foto), alt }
  const largura = Math.min(LARGURA_PARTILHA_FOTOS_OBRAS, larguras.at(-1) as number)
  const altura = Math.round((largura * PROPORCAO_FOTOS_OBRAS.altura) / PROPORCAO_FOTOS_OBRAS.largura)
  return { url: urlAbsolutaFoto(caminhoPartilhaFotoObra(partes.nome)), alt, width: largura, height: altura }
}

/**
 * Image de partage (og:image) d'une page qui affiche des photos réelles (chantiers ou travaux de l'équipe) : la première
 * qui a une description, dans l'ordre d'affichage (la plus récente d'abord) ; sinon null, et la page garde l'image
 * générique. Google la lit pour choisir la vignette du résultat : une photo représentative, sans texte ni logo, vaut mieux
 * que la bannière générée (guide « Image SEO », mars 2026).
 */
export function imagemPartilhaChantiers(chantiers: readonly ComFoto[]): ImagemPartilha[] | null {
  const c = primeiraFotoObra(chantiers)
  return c ? [imagemPartilhaFoto(c.foto, c.foto_alt.trim())] : null
}

/** Adresse absolue de la photo principale d'une page (propriété `image` du Service), ou undefined. */
export function imagemPrincipalChantiers(chantiers: readonly ComFoto[]): string | undefined {
  const c = primeiraFotoObra(chantiers)
  return c ? urlAbsolutaFoto(fontesFotoObra(c.foto).src) : undefined
}
