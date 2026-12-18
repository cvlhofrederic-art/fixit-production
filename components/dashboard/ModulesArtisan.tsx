'use client'

/**
 * Page « Modules » des menus figés : un interrupteur par entrée du menu liée à un module, sous la rubrique et le libellé
 * du menu. Rien d'autre : ni les modules de la société BTP, ni l'organisation en rubriques (ces menus sont figés), ni
 * interrupteur pour les entrées toujours présentes. Menu montré : celui de l'artisan (orgRole 'artisan',
 * components/dashboard/menu-pro/menu-artisan.ts) par défaut ; celui de la conciergerie ou du gestionnaire
 * (menu-pro/menu-v22.ts) quand ModulesSection le lui passe.
 *
 * L'état montré et enregistré est celui que lit le menu (modulesConfig, clé fixit_modules_config_<compte>, recopiée
 * dans user_storage) : la page ne peut plus montrer allumé un module que le menu cache.
 */

import { useLocale } from '@/lib/i18n/context'
import type { ModuleConfig, ModuleDef } from '@/hooks/useModulesConfig'
import { RUBRIQUES_ARTISAN } from '@/components/dashboard/menu-pro/menu-artisan'

/** Rubrique d'un menu telle que la page la montre : nom et libellés déjà dans la langue de la page. */
export interface RubriqueDeLaPage {
  id: string
  nom: string
  entrees: ReadonlyArray<{ libelle: string; module?: string }>
}

interface ModulesArtisanProps {
  ALL_MODULES: ModuleDef[]
  modulesConfig: ModuleConfig[]
  saveModulesConfig: (config: ModuleConfig[]) => void
  /** Menu dont la page montre les interrupteurs ; sans valeur, celui de l'artisan. */
  menu?: ReadonlyArray<RubriqueDeLaPage>
}

/** Menu de l'artisan dans la langue de la page. */
function menuArtisan(isPt: boolean): RubriqueDeLaPage[] {
  return RUBRIQUES_ARTISAN.map(rubrique => ({
    id: rubrique.id,
    nom: isPt ? rubrique.pt : rubrique.fr,
    entrees: rubrique.entrees.map(entree => ({ libelle: isPt ? entree.pt : entree.fr, module: entree.module })),
  }))
}

const JAUNE = '#FFC107'

/** Module allumé : même règle que isModuleEnabled (hooks/useModulesConfig.ts), que lit le menu. */
function estAllume(config: ReadonlyArray<ModuleConfig>, module: string): boolean {
  const reglage = config.find(c => c.id === module)
  return reglage ? Boolean(reglage.enabled) : true
}

/**
 * Réglage complet après le changement de quelques modules : les autres, ceux de la société BTP compris, gardent leur
 * état et leur place. Sans réglage chargé, on part de tous les modules allumés, comme le menu.
 */
function reglageAvec(config: ReadonlyArray<ModuleConfig>, ALL_MODULES: ReadonlyArray<ModuleDef>, modules: ReadonlyArray<string>, allume: boolean): ModuleConfig[] {
  const base = config.length > 0 ? config : ALL_MODULES.map((m, i) => ({ id: m.id, enabled: true, order: i }))
  const suivant = base.map(c => (modules.includes(c.id) ? { ...c, enabled: allume } : c))
  // Module absent du réglage chargé (le dictionnaire, après un passage au portugais en cours de session) : ajouté.
  for (const id of modules) {
    if (!suivant.some(c => c.id === id)) suivant.push({ id, enabled: allume, order: suivant.length })
  }
  return suivant
}

/** « A, B, C et D » ; « e » en portugais. */
function enumerer(mots: ReadonlyArray<string>, et: string): string {
  if (mots.length < 2) return mots.join('')
  return `${mots.slice(0, -1).join(', ')} ${et} ${mots[mots.length - 1]}`
}

export default function ModulesArtisan({ ALL_MODULES, modulesConfig, saveModulesConfig, menu }: Readonly<ModulesArtisanProps>) {
  const isPt = useLocale() === 'pt'
  const definitions = new Map(ALL_MODULES.map(m => [m.id, m]))
  const rubriquesDuMenu = menu ?? menuArtisan(isPt)
  // Rubriques du menu, réduites aux entrées à interrupteur dont le module existe dans cette langue (le dictionnaire
  // des matériaux n'existe qu'en portugais) ; une rubrique sans interrupteur (Compte) n'est pas montrée.
  const rubriques = rubriquesDuMenu
    .map(rubrique => ({
      id: rubrique.id,
      nom: rubrique.nom,
      lignes: rubrique.entrees.flatMap(entree => {
        const definition = entree.module ? definitions.get(entree.module) : undefined
        return definition ? [{ module: definition.id, icone: definition.icon, libelle: entree.libelle }] : []
      }),
    }))
    .filter(rubrique => rubrique.lignes.length > 0)
  const entreesFixes = rubriquesDuMenu.flatMap(r => r.entrees).filter(e => !e.module).map(e => e.libelle)
  const modulesDeLaPage = rubriques.flatMap(r => r.lignes.map(l => l.module))

  const basculer = (module: string, allume: boolean) => saveModulesConfig(reglageAvec(modulesConfig, ALL_MODULES, [module], allume))
  const toutReactiver = () => saveModulesConfig(reglageAvec(modulesConfig, ALL_MODULES, modulesDeLaPage, true))

  return (
    <div className="v5-fade">
      <style>{`
        .ma-rub { border: 1px solid #E8E8E8; border-radius: 8px; background: #fff; margin-bottom: .75rem; overflow: hidden; }
        .ma-rub-hdr { display: flex; align-items: center; gap: 8px; padding: .6rem .75rem; background: #FAFAFA; border-bottom: 1px solid #E8E8E8; }
        .ma-rub-nom { margin: 0; padding: 2px 4px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #555; }
        .ma-rub-compte { font-size: 10px; color: #BBB; font-weight: 400; }
        .ma-liste { padding: .4rem .5rem; }
        .ma-ligne { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 5px; border: 1px solid transparent; background: #fff; margin-bottom: 3px; transition: all .15s; }
        .ma-ligne:hover { border-color: #E8E8E8; box-shadow: 0 1px 4px rgba(0,0,0,.05); }
        .ma-icone { font-size: 15px; width: 22px; text-align: center; flex-shrink: 0; }
        .ma-libelle { flex: 1; font-size: 13px; font-weight: 600; color: #1a1a1a; }
        .ma-off .ma-libelle { color: #BBB; text-decoration: line-through; }
        .ma-tgl { position: relative; display: inline-block; width: 36px; height: 20px; flex-shrink: 0; }
        .ma-tgl input { opacity: 0; width: 0; height: 0; position: absolute; }
        .ma-tgl .ma-sl { position: absolute; inset: 0; background: #E0E0E0; border-radius: 10px; cursor: pointer; transition: .3s; }
        .ma-tgl .ma-sl::before { content: ''; position: absolute; width: 16px; height: 16px; background: #fff; border-radius: 50%; left: 2px; bottom: 2px; transition: .3s; }
        .ma-tgl input:checked + .ma-sl { background: var(--tv-toggle-on, ${JAUNE}); }
        .ma-tgl input:checked + .ma-sl::before { left: 18px; }
        .ma-tgl input:focus-visible + .ma-sl { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #FFA000; }
      `}</style>

      <div className="v5-pg-t">
        <div style={{ flex: 1 }}>
          <h1>{isPt ? 'Módulos' : 'Modules'}</h1>
          <p>{isPt ? 'Ative ou desative os módulos do seu menu: é atualizado em tempo real' : 'Activez ou désactivez les modules de votre menu : il se met à jour en temps réel'}</p>
        </div>
      </div>

      <div className="v5-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: 8 }}>
          <div>
            <span className="titre-modules" style={{ fontSize: 13, fontWeight: 700 }}><span className="emoji-retro emoji-titre">📦</span> {isPt ? 'MÓDULOS DO MENU' : 'MODULES DU MENU'}</span>
            <br />
            <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>
              {isPt ? `Sempre no menu: ${enumerer(entreesFixes, 'e')}` : `Toujours dans le menu : ${enumerer(entreesFixes, 'et')}`}
            </span>
          </div>
          <button type="button" onClick={toutReactiver} className="v5-btn v5-btn-sm">{isPt ? '↻ Reativar todos' : '↻ Tout réactiver'}</button>
        </div>

        {rubriques.map(rubrique => {
          const allumes = rubrique.lignes.filter(l => estAllume(modulesConfig, l.module)).length
          return (
            <section key={rubrique.id} className="ma-rub">
              <div className="ma-rub-hdr">
                <h2 className="ma-rub-nom">{rubrique.nom}</h2>
                <span className="ma-rub-compte">({allumes}/{rubrique.lignes.length} {isPt ? 'ativos' : 'actifs'})</span>
              </div>
              <div className="ma-liste">
                {rubrique.lignes.map(ligne => {
                  const allume = estAllume(modulesConfig, ligne.module)
                  return (
                    <div key={ligne.module} className={allume ? 'ma-ligne' : 'ma-ligne ma-off'}>
                      <span className="ma-icone" aria-hidden="true">{ligne.icone}</span>
                      <span className="ma-libelle">{ligne.libelle}</span>
                      <label className="ma-tgl">
                        <input type="checkbox" checked={allume} aria-label={ligne.libelle} onChange={(e) => basculer(ligne.module, e.target.checked)} />
                        <span className="ma-sl" />
                      </label>
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
