/**
 * « Fixit » est l'ancien nom du logiciel, et fixit.fr n'est pas un domaine de Vitfix. Le 26/12/2026, l'écran mobile des
 * artisans affichait encore « FIXIT PRO », public/llms.txt publiait support@fixit.fr et les recherches de SIRET étaient
 * signées « fixit » auprès de l'État. Rien de ce qui est affiché, envoyé ou publié ne doit plus porter ce nom.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const RACINE = join(__dirname, '..', '..')
/** « * » suivi d'une espace ou de « / » : une ligne « **gras** » est du texte, celui des consignes des agents IA. */
const COMMENTAIRE = /^[^\S\n]*(?:\/\/|\/\*|\*(?=[\s/]|$)).*|[^\S\n]\/\/\s.*/gm
/** Ancien espace syndic, que plus aucune page ne charge, et liste des noms qu'un cabinet ne peut pas prendre. */
const PERMIS = /^components\/syndic-dashboard\/(?!v54|config\.ts|types\.tsx)|^lib\/vitfixsignal\/chemin-cabinet\.ts$/
const MOTIFS = {
  nom: /(?<![a-z])fixit(?![a-z_]|:[a-z])/gi,
  adresse: /(?<![\w.-])(?!(?:contact|dpo|conformite|noreply|sync)@vitfix\.io\b)[\w.-]+@vitfix\.[a-z]+/gi,
  logo: /\blogo['"]?\s*:\s*(?:\{[^}]*?\burl['"]?\s*:\s*)?['"`](?:https?:|\/|\$\{)/g,
}

const fichiers = ['app', 'components', 'data', 'hooks', 'lib', 'locales', 'public', 'worker']
  .flatMap(dossier => readdirSync(join(RACINE, dossier), { recursive: true, withFileTypes: true }))
  .filter(e => e.isFile() && /\.(tsx?|m?js|json|txt|md|html|css|svg|xml|webmanifest)$/.test(e.name))
  .map(e => relative(RACINE, join(e.parentPath, e.name)).split(sep).join('/'))
  .filter(f => !PERMIS.test(f))

/** « motif fichier:ligne », commentaires du code retirés et échappements (\n, \u2019) lus comme des espaces. Une seule lecture. */
const releves = fichiers.flatMap(f => {
  const brut = readFileSync(join(RACINE, f), 'utf8')
  const texte = (/\.tsx?$/.test(f) ? brut.replace(COMMENTAIRE, '') : brut).replace(/\\(?:[nrt]|u[\da-f]{4})/gi, ' ')
  return Object.entries(MOTIFS).flatMap(([motif, regex]) =>
    [...texte.matchAll(regex)].map(m => `${motif} ${f}:${texte.slice(0, m.index).split('\n').length}`))
})
const restes = (motif: keyof typeof MOTIFS) => releves.filter(r => r.startsWith(`${motif} `))

describe('nom, adresse et logo de Vitfix', () => {
  it('l’ancien nom « Fixit » ne se lit plus nulle part (hors clés fixit_*, préfixes fixit:cache et identifiants du code)', () => {
    expect(fichiers.length).toBeGreaterThan(1000)
    expect(restes('nom')).toEqual([])
  })

  it('l’adresse de contact est contact@vitfix.io (à part : données personnelles, conformité, envois automatiques)', () => {
    expect(restes('adresse')).toEqual([])
  })

  it('aucune page ne déclare aux moteurs de recherche un logo écrit en dur, à la place de LOGO_URL', () => {
    expect(restes('logo')).toEqual([])
  })
})
