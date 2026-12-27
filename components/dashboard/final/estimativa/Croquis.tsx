import type { Geometry, Recipe } from '@/lib/estimation-materiaux'
import type { Trade } from '@/lib/btp/estimation-materiaux'
import { INSECABLE } from '../commun/formats'
import { reperesDuMetier } from './metiers'
import { quantite } from './textes'

const LARGEUR = 280
const HAUTEUR = 132

/** Dessin d'une face : lignes, dalles, briques… `rouleau` : une partie déjà peinte. */
type Motif = 'plein' | 'grille' | 'lames' | 'bandes' | 'tuiles' | 'briques' | 'carreaux' | 'rouleau'
/** Ouvrage posé à plat, en pente, debout, ou compté au mètre et à la pièce. */
type Forme = { genre: 'plat' | 'pente' | 'mur'; motif: Motif } | { genre: 'reseau' | 'points' }

const A_PLAT: Readonly<Partial<Record<Trade, Motif>>> = {
  placo: 'grille', carrelage: 'grille', terrasse_ext: 'grille', revetement_sol: 'lames', revetements_sols: 'lames', menuiserie_int: 'lames', etancheite: 'bandes', isolation: 'bandes',
}
const EN_PENTE: Readonly<Partial<Record<Trade, Motif>>> = { couverture: 'tuiles', charpente: 'bandes', zinguerie: 'bandes' }
/** Surfaces qui se posent sur un mur même quand elles n'ont pas d'ouvertures à déduire. */
const AU_MUR: Readonly<Partial<Record<Trade, Motif>>> = { peinture: 'rouleau', revetement_mural: 'carreaux', facade: 'plein' }
const MURS: Readonly<Partial<Record<Trade, Motif>>> = { ...AU_MUR, maconnerie: 'briques', carrelage: 'carreaux' }

function formeDe({ geometryMode, trade }: Recipe): Forme {
  if (geometryMode === 'count') return { genre: 'points' }
  if (geometryMode === 'length') return { genre: 'reseau' }
  if (geometryMode === 'area_minus_openings') return { genre: 'mur', motif: MURS[trade] ?? 'plein' }
  const pente = EN_PENTE[trade]
  if (pente) return { genre: 'pente', motif: pente }
  const auMur = AU_MUR[trade]
  return auMur && geometryMode === 'area' ? { genre: 'mur', motif: auMur } : { genre: 'plat', motif: A_PLAT[trade] ?? 'plein' }
}

const mesure = (valeur: number | undefined, unite: string): string | undefined => (valeur ? `${quantite(valeur)}${INSECABLE}${unite}` : undefined)
const abscisses = (nombre: number, marge: number): number[] => Array.from({ length: nombre }, (_, i) => marge + ((i + 0.5) * (LARGEUR - 2 * marge)) / nombre)

interface CroquisProps {
  recette: Recipe
  /** Dimensions déjà tapées ; celles qui manquent prennent une valeur courante, sans être écrites. */
  geometrie: Geometry
}

/** Croquis de l'ouvrage à l'échelle de ses dimensions : il se redessine pendant la saisie. */
export function Croquis({ recette, geometrie }: Readonly<CroquisProps>) {
  const forme = formeDe(recette)
  return (
    <div className="es-sk">
      <svg className={`tom-${reperesDuMetier(recette.trade).teinte}`} viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} aria-hidden="true">
        {forme.genre === 'points' && <Points nombre={geometrie.count} />}
        {forme.genre === 'reseau' && <Reseau longueur={geometrie.length} />}
        {'motif' in forme && <Volume forme={forme} geometrie={geometrie} />}
      </svg>
    </div>
  )
}

/** Au-delà, les points se touchent : le nombre est écrit dessous. */
const POINTS_DESSINES = 24

function Points({ nombre }: Readonly<{ nombre?: number }>) {
  const total = Math.max(1, Math.min(POINTS_DESSINES, Math.round(nombre ?? 8)))
  const parRang = Math.ceil(total / 2)
  const places = abscisses(parRang, 20)
  return (
    <>
      <path className="ln" d={`M20 66H${LARGEUR - 20}`} />
      {Array.from({ length: total }, (_, i) => {
        const x = places[i % parRang].toFixed(1)
        const enHaut = i < parRang
        return (
          <g key={i}>
            <path className="ln" d={`M${x} 66V${enHaut ? 40 : 92}`} />
            <circle className="tp" cx={x} cy={enHaut ? 34 : 98} r="7" />
          </g>
        )
      })}
      {nombre !== undefined && <text x={LARGEUR / 2} y="124" textAnchor="middle">{quantite(nombre)}</text>}
    </>
  )
}

function Reseau({ longueur }: Readonly<{ longueur?: number }>) {
  return (
    <>
      <path className="tb" d={`M18 92H${LARGEUR - 18}`} />
      {abscisses(5, 18).map((x) => (
        <g key={x}>
          <path className="tb f" d={`M${x.toFixed(1)} 92V46`} />
          <circle className="tp" cx={x.toFixed(1)} cy="40" r="7" />
        </g>
      ))}
      <text x={LARGEUR / 2} y="116" textAnchor="middle">{mesure(longueur, 'm')}</text>
    </>
  )
}

type Point = readonly [x: number, y: number]
type FormePleine = Extract<Forme, { motif: Motif }>

/** Côtés dessinés, en mètres : `a` vers la droite, `b` vers la gauche, `h` vers le haut, et la montée d'une pente. */
interface Cotes { a: number; b: number; h: number; montee: number }

/** Les épaisseurs et les hauteurs trop fines pour se voir sont grossies. */
function cotesDe({ genre }: FormePleine, { length, width, height, area, thickness }: Geometry): Cotes {
  const surface = area ?? 20
  if (genre === 'pente') {
    const a = length ?? Math.sqrt(surface * 1.5)
    const b = width ?? (length ? length * 0.7 : surface / a)
    return { a, b, h: 0.05 * (a + b), montee: b * 0.5 }
  }
  if (genre === 'plat') {
    const a = length ?? Math.sqrt(surface * 1.4)
    const b = width ?? (length ? length * 0.7 : surface / a)
    return { a, b, h: Math.max(thickness ?? 0.04, 0.045 * (a + b)), montee: 0 }
  }
  const a = length ?? Math.sqrt(surface * 1.8)
  return { a, b: Math.max(thickness ?? 0.11, 0.05 * a), h: height ?? width ?? (area ? area / a : 2.7), montee: 0 }
}

/** Vue de trois quarts, agrandie pour remplir le cadre. */
function projection({ a, b, h, montee }: Cotes) {
  const parX = 0.87
  const parY = 0.5
  const largeur = (a + b) * parX
  const hauteur = (a + b) * parY + h + montee
  const echelle = Math.min((LARGEUR - 84) / largeur, (HAUTEUR - 40) / hauteur)
  const origineX = (LARGEUR - largeur * echelle) / 2 + b * parX * echelle
  const origineY = 12 + (h + montee) * echelle
  return (x: number, y: number, z: number): Point => [origineX + (x - y) * parX * echelle, origineY + (x + y) * parY * echelle - z * echelle]
}

const ecrirePoints = (points: readonly Point[]): string => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
const trait = (de: Point, a: Point): string => `M${de.map((n) => n.toFixed(1)).join(' ')}L${a.map((n) => n.toFixed(1)).join(' ')}`
const milieu = ([ax, ay]: Point, [bx, by]: Point): Point => [(ax + bx) / 2, (ay + by) / 2]

/** Nombre de parts de chaque côté : dessus pour un ouvrage à plat ou en pente, face pour un mur. */
const DIVISIONS: Readonly<Partial<Record<Motif, readonly [number, number]>>> = { grille: [6, 4], lames: [1, 8], bandes: [6, 1], tuiles: [12, 6], briques: [9, 7], carreaux: [9, 5] }

function traitsDuMotif({ genre, motif }: FormePleine, { a, b, h, montee }: Cotes, point: (x: number, y: number, z: number) => Point): string {
  const divisions = DIVISIONS[motif]
  if (!divisions) return ''
  const [colonnes, rangs] = divisions
  const suite = (nombre: number) => Array.from({ length: nombre - 1 }, (_, i) => i + 1)
  if (genre !== 'mur') {
    const z = (y: number) => h + montee * (1 - y / b)
    return [
      ...suite(colonnes).map((i) => trait(point((a * i) / colonnes, 0, z(0)), point((a * i) / colonnes, b, h))),
      ...suite(rangs).map((j) => trait(point(0, (b * j) / rangs, z((b * j) / rangs)), point(a, (b * j) / rangs, z((b * j) / rangs)))),
    ].join('')
  }
  const joints = Array.from({ length: rangs }, (_, j) => Array.from({ length: colonnes }, (__, i) => {
    // Une rangée de briques sur deux est décalée d'une demi-brique.
    const x = (i + 1 - (motif === 'briques' && j % 2 ? 0.5 : 0)) / colonnes
    return x < 1 ? trait(point(a * x, b, (h * j) / rangs), point(a * x, b, (h * (j + 1)) / rangs)) : ''
  }))
  return [...suite(rangs).map((j) => trait(point(0, b, (h * j) / rangs), point(a, b, (h * j) / rangs))), ...joints.flat()].join('')
}

function Volume({ forme, geometrie }: Readonly<{ forme: FormePleine; geometrie: Geometry }>) {
  const cotes = cotesDe(forme, geometrie)
  const { a, b, h, montee } = cotes
  const point = projection(cotes)
  const motif = traitsDuMotif(forme, cotes, point)
  return (
    <>
      <polygon className="fe" points={ecrirePoints([point(0, b, h), point(a, b, h), point(a, b, 0), point(0, b, 0)])} />
      <polygon className="fd" points={ecrirePoints([point(a, 0, h + montee), point(a, b, h), point(a, b, 0), point(a, 0, montee)])} />
      <polygon className="ft" points={ecrirePoints([point(0, 0, h + montee), point(a, 0, h + montee), point(a, b, h), point(0, b, h)])} />
      {forme.motif === 'rouleau' && <polygon className="pt" points={ecrirePoints([point(0, b, 0), point(a * 0.62, b, 0), point(a * 0.62, b, h), point(0, b, h)])} />}
      {motif !== '' && <path className="tx" d={motif} />}
      {geometrie.openings !== undefined && <Ouverture surface={geometrie.openings} cotes={cotes} point={point} />}
      <Cotations geometrie={geometrie} cotes={cotes} point={point} />
    </>
  )
}

interface DansLeDessin {
  cotes: Cotes
  point: (x: number, y: number, z: number) => Point
}

/** Une seule ouverture, de la surface totale, sans dépasser la moitié du mur. */
function Ouverture({ surface, cotes: { a, b, h }, point }: Readonly<DansLeDessin & { surface: number }>) {
  const hauteur = Math.min(2.05, h * 0.8)
  const largeur = Math.min(a * 0.5, surface / hauteur)
  const x = a * 0.56 + largeur > a ? a - largeur : a * 0.56
  return <polygon className="vao" points={ecrirePoints([point(x, b, 0), point(x + largeur, b, 0), point(x + largeur, b, hauteur), point(x, b, hauteur)])} />
}

function Cotations({ geometrie: { length, width, height, area }, cotes: { a, b, h }, point }: Readonly<DansLeDessin & { geometrie: Geometry }>) {
  if (area && !length) return <text x={LARGEUR / 2} y={HAUTEUR - 2} textAnchor="middle">{mesure(area, 'm²')}</text>
  const devant = milieu(point(0, b, 0), point(a, b, 0))
  const cote = milieu(point(a, b, 0), point(a, 0, 0))
  const gauche = point(0, b, h / 2)
  return (
    <>
      <text x={(devant[0] - 8).toFixed(1)} y={(devant[1] + 15).toFixed(1)} textAnchor="end">{mesure(length, 'm')}</text>
      {width !== undefined && <text x={(cote[0] + 8).toFixed(1)} y={(cote[1] + 15).toFixed(1)}>{mesure(width, 'm')}</text>}
      {height !== undefined && <text x={(gauche[0] - 7).toFixed(1)} y={(gauche[1] + 4).toFixed(1)} textAnchor="end">{mesure(height, 'm')}</text>}
    </>
  )
}
