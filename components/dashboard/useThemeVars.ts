/**
 * useThemeVars — Returns CSS variable strings for v5 or v22 theme.
 *
 * Usage:
 *   const tv = useThemeVars(isV5)
 *   <div style={{ color: tv.text, borderColor: tv.border }}>
 *
 * V5 (artisan et société BTP) : chaque couleur est une variable --tv-* avec la couleur du design Rétro en repli. Le
 * nouveau design (design-nouveau.css, sous .v5-app.dn-app) donne à ces variables la palette de la maquette ; ailleurs
 * (design Rétro), la valeur de repli s'applique et rien ne change. Ces valeurs ne servent qu'en style CSS : jamais en
 * attribut SVG, canvas ou PDF, qui ne lisent pas var().
 */

export interface ThemeVars {
  // Text
  text: string
  textMuted: string
  textMid: string
  textSecondary: string
  // Backgrounds
  bg: string
  cardBg: string
  contentBg: string
  // Borders
  border: string
  borderDark: string
  // Accents
  primary: string
  primaryDark: string
  primaryLight: string
  primaryBorder: string
  primaryBg: string
  /**
   * Aplat d'accent qui porte un texte sombre (bouton, bulle, puce choisie) : l'orangé en Rétro, le jaune de la maquette
   * dans le nouveau design, où primary devient l'encre (un texte sombre y serait illisible).
   */
  primaryFill: string
  /**
   * Statut métier « en attente » (rendez-vous de l'agenda) et son fond : un statut ne prend pas l'encre de l'accent ;
   * l'orangé du design Rétro, l'ambre de la maquette dans le nouveau design.
   */
  pending: string
  pendingBg: string
  // Semantic
  green: string
  red: string
  redBg: string
  // Extra
  greenLight: string
  surface: string
  // Shadows
  shadow: string
  shadowHover: string
}

/** Couleur V5 : la variable du nouveau design, sinon celle du design Rétro. */
const v5 = (variable: string, retro: string): string => `var(--tv-${variable}, ${retro})`

const v5Vars: ThemeVars = {
  text: v5('text', '#1a1a1a'),
  textMuted: v5('text-muted', '#BBB'),
  textMid: v5('text-mid', '#999'),
  textSecondary: v5('text-secondary', '#666'),
  bg: v5('bg', '#FAFAFA'),
  cardBg: v5('card-bg', '#fff'),
  contentBg: v5('content-bg', '#FAFAFA'),
  border: v5('border', '#E0E0E0'),
  borderDark: v5('border-dark', '#CCC'),
  primary: v5('primary', '#F57C00'),
  primaryDark: v5('primary-dark', '#EF6C00'),
  primaryLight: v5('primary-light', '#FFF3E0'),
  primaryBorder: v5('primary-border', '#F57C00'),
  primaryBg: v5('primary-bg', '#FFF8E1'),
  primaryFill: v5('primary-fill', '#F57C00'),
  pending: v5('pending', '#F57C00'),
  pendingBg: v5('pending-bg', '#FFF3E0'),
  green: v5('green', '#4CAF50'),
  red: v5('red', '#E53935'),
  redBg: v5('red-bg', '#FFEBEE'),
  greenLight: v5('green-light', '#E8F5E9'),
  surface: v5('surface', '#fff'),
  shadow: '0 1px 3px rgba(0,0,0,.06)',
  shadowHover: '0 2px 8px rgba(0,0,0,.1)',
}

const v22Vars: ThemeVars = {
  text: 'var(--v22-text)',
  textMuted: 'var(--v22-text-muted)',
  textMid: 'var(--v22-text-mid)',
  textSecondary: 'var(--v22-text-mid)',
  bg: 'var(--v22-bg)',
  cardBg: 'var(--v22-card-bg, #fff)',
  contentBg: 'var(--v22-bg)',
  border: 'var(--v22-border)',
  borderDark: 'var(--v22-border-dark)',
  primary: 'var(--v22-yellow)',
  primaryDark: 'var(--v22-yellow-dark, #F5A623)',
  primaryLight: 'var(--v22-yellow-light)',
  primaryBorder: 'var(--v22-yellow-border)',
  primaryBg: 'var(--v22-yellow-bg, #FFFDE7)',
  primaryFill: 'var(--v22-yellow)',
  pending: 'var(--v22-yellow)',
  pendingBg: 'var(--v22-yellow-light)',
  green: 'var(--v22-green, #4CAF50)',
  red: 'var(--v22-red, #E53935)',
  redBg: 'var(--v22-red-bg, #FFEBEE)',
  greenLight: 'var(--v22-green-light, #E8F5E9)',
  surface: 'var(--v22-surface, #fff)',
  shadow: '0 1px 3px rgba(0,0,0,.06)',
  shadowHover: '0 2px 8px rgba(0,0,0,.1)',
}

export function useThemeVars(isV5: boolean): ThemeVars {
  return isV5 ? v5Vars : v22Vars
}
