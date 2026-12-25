// Fourchette de prix d'une prestation du catalogue (lib/service-utils.ts) : l'étiquette [unit:…|min:…|max:…] de la
// description fait foi (parseServiceRange). Fixy l'écrit désormais comme l'écran des prestations
// (hooks/dashboard/useServices.ts) : son ancien outil update_service changeait price_ht et price_ttc sans elle, et le
// prix demandé n'apparaissait ni à l'écran Prestations ni sur les devis préremplis (18/12/2026).
import { describe, expect, it } from 'vitest'
import { descriptionAvecFourchette, descriptionAvecTexte, parseServiceRange } from '@/lib/service-utils'

describe('parseServiceRange : étiquette lue sans crochet ni barre dans l’unité', () => {
  it('ancienne étiquette courte suivie de la fourchette : l’unité de la fourchette (elle était lue « m2] [unit:forfait »)', () => {
    expect(parseServiceRange({ description: 'Carrelage [unit:m2] [unit:forfait|min:1|max:2]' })).toEqual({ unit: 'forfait', min: 1, max: 2 })
  })

  it('description très longue et mal formée, envoyée par le navigateur à Fixy : lue sans délai', () => {
    // 96 000 caractères : environ 2 s avec l'ancienne expression, qui pouvait reculer jusqu'au bout à chaque « [unit: ».
    const description = '[unit:'.repeat(16_000)
    const debut = performance.now()
    expect(parseServiceRange({ description, price_ht: 5, price_ttc: 9 })).toEqual({ unit: 'forfait', min: 5, max: 9 })
    expect(performance.now() - debut).toBeLessThan(250)
  })
})

describe('descriptionAvecFourchette', () => {
  it('remplace la fourchette, garde le texte, l’unité choisie et les autres étiquettes', () => {
    const description = descriptionAvecFourchette('Évier ou WC [unit:m2|min:120|max:150] [scope:mo]', { unit: 'm2', min: 90, max: 90 })
    expect(description).toBe('Évier ou WC [unit:m2|min:90|max:90] [scope:mo]')
    expect(parseServiceRange({ description })).toEqual({ unit: 'm2', min: 90, max: 90 })
  })

  it('ajoute la fourchette à une description qui n’en a pas', () => {
    expect(descriptionAvecFourchette('Taille de haies', { unit: 'forfait', min: 80, max: 120 })).toBe('Taille de haies [unit:forfait|min:80|max:120]')
  })

  it('description vide : la fourchette seule', () => {
    expect(descriptionAvecFourchette('', { unit: 'forfait', min: 0, max: 0 })).toBe('[unit:forfait|min:0|max:0]')
    expect(descriptionAvecFourchette(null, { unit: 'heure', min: 45, max: 45 })).toBe('[unit:heure|min:45|max:45]')
  })
})

describe('descriptionAvecTexte', () => {
  it.each<[string, string | null, string, string]>([
    ['étiquettes d’un matériau gardées', 'Rouleau [unit:forfait|min:0|max:0] [scope:mat] [cost:12|margin:30]', 'Rouleau de 100 m',
      'Rouleau de 100 m [unit:forfait|min:0|max:0] [scope:mat] [cost:12|margin:30]'],
    // Texte entre crochets de l'artisan : il fait partie de l'ancien texte, la fiche publique l'affiche.
    ['crochets du texte remplacés avec lui', 'Pose [hors fourniture] [unit:m2|min:30|max:40] [scope:mo]', 'Pose fourniture comprise',
      'Pose fourniture comprise [unit:m2|min:30|max:40] [scope:mo]'],
    ['unité d’un ancien format gardée', 'Ancien texte [m²]', 'Nouveau texte', 'Nouveau texte [m²]'],
    ['aucune étiquette : le nouveau texte seul', 'Ancien texte', ' Nouveau texte ', 'Nouveau texte'],
    ['nouveau texte vide : les étiquettes seules', 'Ancien [unit:heure|min:45|max:45]', '', '[unit:heure|min:45|max:45]'],
    ['aucune description', null, 'Nouveau texte', 'Nouveau texte'],
  ])('%s', (_cas, ancienne, texte, attendue) => {
    expect(descriptionAvecTexte(ancienne, texte)).toBe(attendue)
  })
})
