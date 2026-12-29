'use client'

import { useTranslation, useLocale } from '@/lib/i18n/context'
import type { ModuleDef, ModuleConfig } from '@/hooks/useModulesConfig'
import type { ModCategory, CatMod } from '@/hooks/useModuleCategories'
import { nomDeRubrique } from '@/hooks/useModuleCategories'
import { useOrganisationMenu } from '@/hooks/dashboard/useOrganisationMenu'
import ModulesArtisan from '@/components/dashboard/ModulesArtisan'
import { estRoleV22, menuV22, type RoleV22 } from '@/components/dashboard/menu-pro/menu-v22'

interface ModulesSectionProps {
  orgRole?: string
  ALL_MODULES: ModuleDef[]
  modulesConfig: ModuleConfig[]
  saveModulesConfig: (config: ModuleConfig[]) => void
  reorderModuleTo: (moduleId: string, newPos: number) => void
  // Shared categories state (from useModuleCategories hook in the dashboard)
  categories?: ModCategory[]
  setCategories?: (next: ModCategory[]) => void
  // Unused props kept for interface compat
  moveModule?: unknown
  categoriesOrder?: unknown
  saveCategoriesOrder?: unknown
  moveCategory?: unknown
  reorderCategoryTo?: unknown
  CATEGORIES_DEFAULT?: unknown
}

/** Infobulle du ✕ d'une rubrique : refus quand c'est la dernière, sinon l'action. */
const TITRE_SUPPRESSION_RUBRIQUE = {
  gardee: { pt: 'Mantenha pelo menos uma categoria', fr: 'Gardez au moins une catégorie' },
  supprimer: { pt: 'Eliminar a categoria', fr: 'Supprimer la catégorie' },
} as const

/**
 * Page « Modules » du tableau de bord pro. L'artisan, la conciergerie et le gestionnaire n'y voient que les modules de
 * leur menu (ModulesArtisan) : leur menu est figé, ils n'ont ni rubriques à organiser ni modules de la société BTP. La
 * société BTP garde l'organisation du menu par rubriques.
 */
export default function ModulesSection(props: Readonly<ModulesSectionProps>) {
  if (props.orgRole === 'artisan') {
    return <ModulesArtisan ALL_MODULES={props.ALL_MODULES} modulesConfig={props.modulesConfig} saveModulesConfig={props.saveModulesConfig} />
  }
  if (estRoleV22(props.orgRole)) {
    return <ModulesV22 orgRole={props.orgRole} ALL_MODULES={props.ALL_MODULES} modulesConfig={props.modulesConfig} saveModulesConfig={props.saveModulesConfig} />
  }
  return <OrganisationDuMenu {...props} />
}

type ModulesV22Props = Pick<ModulesSectionProps, 'ALL_MODULES' | 'modulesConfig' | 'saveModulesConfig'> & { orgRole: RoleV22 }

/** Page Modules de la conciergerie et du gestionnaire : les interrupteurs de leur menu (menu-pro/menu-v22.ts). */
function ModulesV22({ orgRole, ...reglage }: Readonly<ModulesV22Props>) {
  const { t, locale } = useTranslation()
  const { rubriques, compte } = menuV22(orgRole, t, locale === 'pt')
  return <ModulesArtisan menu={[...rubriques, compte]} {...reglage} />
}

function OrganisationDuMenu({
  orgRole,
  ALL_MODULES,
  saveModulesConfig,
  categories: extCategories,
  setCategories: extSetCategories,
}: Readonly<ModulesSectionProps>) {
  const { t: _t } = useTranslation()
  const locale = useLocale()
  const isPt = locale === 'pt'
  void _t
  void orgRole
  const primary = 'var(--tv-primary-border, #FFC107)'

  const {
    categories, derniereRubriqueGardee, renameCat, toggleCatOpen, deleteCategory, addCategory: ajouterRubrique,
    toggleMod, moveModUp, moveModDown, moveModToPos, resetAll,
    dragType, dragHoverCat, dragHoverRow, draggingRow, clearDrag,
    onCatDragStart, onModDragStart, onBlockDragOver, onBlockDragLeave, onBlockDrop, onRowDragOver,
  } = useOrganisationMenu({ ALL_MODULES, categories: extCategories, setCategories: extSetCategories, saveModulesConfig, isPt })

  const addCategory = () => {
    ajouterRubrique()
    setTimeout(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>('.mc-cat-name')
      const last = inputs[inputs.length - 1]
      if (last) { last.select(); last.focus() }
    }, 50)
  }

  return (
    <div className="v5-fade">
      <style>{`
        .mc-cat { border: 1px solid #E8E8E8; border-radius: 8px; background: #fff; margin-bottom: .75rem; overflow: hidden; transition: box-shadow .2s; }
        .mc-cat.drag-over { box-shadow: 0 0 0 2px ${primary}; border-color: ${primary}; }
        .mc-cat-hdr { display: flex; align-items: center; gap: 8px; padding: .6rem .75rem; background: #FAFAFA; border-bottom: 1px solid #E8E8E8; cursor: grab; user-select: none; }
        .mc-cat-hdr:active { cursor: grabbing; }
        .mc-cat-drag { color: #CCC; font-size: 15px; flex-shrink: 0; }
        .mc-cat-name { flex: 1; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #555; border: none; background: transparent; font-family: inherit; outline: none; min-width: 60px; padding: 2px 4px; border-radius: 3px; }
        .mc-cat-name:focus { background: var(--tv-primary-bg, #FFF8E1); color: #333; box-shadow: 0 0 0 2px ${primary}; }
        .mc-cat-count { font-size: 10px; color: #BBB; font-weight: 400; }
        .mc-cat-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }
        .mc-cat-toggle, .mc-cat-del { font-size: 11px; cursor: pointer; padding: 2px 6px; border-radius: 3px; border: none; background: none; transition: all .15s; }
        .mc-cat-toggle { color: #BBB; }
        .mc-cat-toggle:hover { background: #F0F0F0; color: #555; }
        .mc-cat-del { color: #DDD; }
        .mc-cat-del:hover { color: #E53935; background: #FFEBEE; }
        .mc-cat-del:disabled, .mc-cat-del:disabled:hover { color: #DDD; background: none; cursor: not-allowed; }
        .mc-mod-list { padding: .4rem .5rem; min-height: 44px; transition: background .15s; }
        .mc-mod-list.drop-target { background: var(--tv-primary-bg, #FFF8E1); }
        .mc-mod-empty { text-align: center; color: #BBB; font-size: 11px; padding: 10px; font-style: italic; }
        .mc-row { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 5px; border: 1px solid transparent; background: #fff; margin-bottom: 3px; cursor: grab; user-select: none; transition: all .15s; }
        .mc-row:hover { border-color: #E8E8E8; box-shadow: 0 1px 4px rgba(0,0,0,.05); }
        .mc-row.dragging { opacity: .4; border-style: dashed; }
        .mc-row.drag-above { border-top: 2px solid ${primary}; }
        .mc-row.drag-below { border-bottom: 2px solid ${primary}; }
        .mc-drag { color: #CCC; font-size: 13px; flex-shrink: 0; }
        .mc-icon { font-size: 15px; width: 22px; text-align: center; flex-shrink: 0; }
        .mc-label { flex: 1; font-size: 13px; font-weight: 600; color: #1a1a1a; }
        .mc-off .mc-label { color: #BBB; text-decoration: line-through; }
        .mc-arrows { display: flex; flex-direction: row; gap: 2px; flex-shrink: 0; }
        .mc-arrow { background: none; border: 1px solid #E8E8E8; border-radius: 3px; cursor: pointer; font-size: 10px; color: #999; padding: 2px 5px; transition: all .1s; }
        .mc-arrow:hover:not(:disabled) { color: var(--tv-primary, #FFA000); border-color: ${primary}; background: var(--tv-primary-bg, #FFF8E1); }
        .mc-arrow:disabled { opacity: .25; cursor: default; }
        .mc-pos { width: 22px; text-align: center; padding: 1px 0; border: 1px solid #E8E8E8; border-radius: 3px; font-size: 10px; font-weight: 400; font-family: inherit; color: #AAA; outline: none; flex-shrink: 0; }
        .mc-pos:focus { border-color: ${primary}; box-shadow: 0 0 0 2px var(--tv-primary-light, #FFF8E1); }
        .mc-tgl { position: relative; display: inline-block; width: 36px; height: 20px; flex-shrink: 0; }
        .mc-tgl input { opacity: 0; width: 0; height: 0; position: absolute; }
        .mc-tgl .sl { position: absolute; inset: 0; background: #E0E0E0; border-radius: 10px; cursor: pointer; transition: .3s; }
        .mc-tgl .sl::before { content: ''; position: absolute; width: 16px; height: 16px; background: #fff; border-radius: 50%; left: 2px; bottom: 2px; transition: .3s; }
        .mc-tgl input:checked + .sl { background: var(--tv-toggle-on, ${primary}); }
        .mc-tgl input:checked + .sl::before { left: 18px; }
      `}</style>

      <div className="v5-pg-t">
        <div style={{ flex: 1 }}>
          <h1>{isPt ? 'Módulos' : 'Modules'}</h1>
          <p>{isPt ? 'Ative, desative e reorganize os seus módulos por categoria: o menu lateral é atualizado em tempo real' : 'Activez, désactivez et réorganisez vos modules par catégorie — la sidebar se met à jour en temps réel'}</p>
        </div>
      </div>

      <div>
        <div className="v5-card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: 8 }}>
            <div>
              <span className="titre-modules" style={{ fontSize: 13, fontWeight: 700 }}><span className="emoji-retro emoji-titre">📦</span> {isPt ? 'ORGANIZAÇÃO DO MENU' : 'ORGANISATION DU MENU'}</span>
              <br />
              <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #999)' }}>
                {isPt ? 'Arraste e largue, escreva um número para reordenar ou utilize as setas' : 'Glissez-déposez, tapez un numéro pour réordonner, ou utilisez les flèches'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={addCategory} className="v5-btn v5-btn-sm v5-btn-p">{isPt ? '+ Categoria' : '+ Catégorie'}</button>
              <button onClick={resetAll} className="v5-btn v5-btn-sm">{isPt ? '↻ Repor' : '↻ Réinitialiser'}</button>
            </div>
          </div>

          <div id="catList">
            {categories.map(cat => {
              const activeCount = cat.modules.filter(m => m.on).length
              const totalCount = cat.modules.length
              const listClass = `mc-mod-list${dragType.current === 'mod' && dragHoverCat === cat.id ? ' drop-target' : ''}`
              return (
                <div
                  key={cat.id}
                  className={`mc-cat${dragHoverCat === cat.id && dragType.current === 'cat' ? ' drag-over' : ''}`}
                  onDragOver={(e) => onBlockDragOver(e, cat.id)}
                  onDragLeave={(e) => onBlockDragLeave(e, cat.id)}
                  onDrop={(e) => onBlockDrop(e, cat.id)}
                >
                  <div
                    className="mc-cat-hdr"
                    draggable
                    onDragStart={(e) => onCatDragStart(e, cat.id)}
                    onDragEnd={clearDrag}
                  >
                    <span className="mc-cat-drag">⠿</span>
                    <input
                      className="mc-cat-name"
                      defaultValue={nomDeRubrique(cat, isPt)}
                      key={`${cat.id}-${cat.name}`}
                      title={isPt ? 'Clique para mudar o nome' : 'Cliquez pour renommer'}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => renameCat(cat.id, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onDragStart={(e) => { e.preventDefault(); e.stopPropagation() }}
                    />
                    <span className="mc-cat-count">({activeCount}/{totalCount} {isPt ? 'ativos' : 'actifs'})</span>
                    <div className="mc-cat-actions">
                      <button className="mc-cat-toggle" onClick={() => toggleCatOpen(cat.id)} title={isPt ? (cat.open ? 'Recolher' : 'Expandir') : (cat.open ? 'Réduire' : 'Développer')}>
                        {cat.open ? '▲' : '▼'}
                      </button>
                      <button
                        className="mc-cat-del"
                        onClick={() => deleteCategory(cat.id)}
                        disabled={derniereRubriqueGardee}
                        title={TITRE_SUPPRESSION_RUBRIQUE[derniereRubriqueGardee ? 'gardee' : 'supprimer'][isPt ? 'pt' : 'fr']}
                      >✕</button>
                    </div>
                  </div>
                  {cat.open && (
                    <div className={listClass} data-cat-id={cat.id}>
                      {cat.modules.length === 0 && (
                        <div className="mc-mod-empty">{isPt ? 'Nenhum módulo: arraste um para aqui' : 'Aucun module — glissez-en un ici'}</div>
                      )}
                      {cat.modules.map((mod: CatMod, i: number) => {
                        const isFirst = i === 0
                        const isLast = i === cat.modules.length - 1
                        const hoverCls = dragHoverRow && dragHoverRow.catId === cat.id && dragHoverRow.modId === mod.id
                          ? ` drag-${dragHoverRow.pos}` : ''
                        const draggingCls = draggingRow === mod.id ? ' dragging' : ''
                        return (
                          <div
                            key={mod.id}
                            className={`mc-row${mod.on ? '' : ' mc-off'}${hoverCls}${draggingCls}`}
                            draggable
                            onDragStart={(e) => onModDragStart(e, cat.id, mod.id)}
                            onDragEnd={clearDrag}
                            onDragOver={(e) => onRowDragOver(e, cat.id, mod.id)}
                          >
                            <span className="mc-drag">⠿</span>
                            <span className="mc-icon">{mod.icon}</span>
                            <span className="mc-label">{mod.name}</span>
                            <div className="mc-arrows">
                              <button
                                className="mc-arrow"
                                disabled={isFirst}
                                onClick={() => moveModUp(cat.id, mod.id)}
                                title={isPt ? 'Subir' : 'Monter'}
                              >▲</button>
                              <button
                                className="mc-arrow"
                                disabled={isLast}
                                onClick={() => moveModDown(cat.id, mod.id)}
                                title={isPt ? 'Descer' : 'Descendre'}
                              >▼</button>
                            </div>
                            <input
                              type="number"
                              className="mc-pos"
                              defaultValue={i + 1}
                              key={`pos-${mod.id}-${i}-${cat.modules.length}`}
                              min={1}
                              max={cat.modules.length}
                              title={isPt ? 'Escreva um número e confirme para mover' : 'Tapez un numéro et validez pour déplacer'}
                              onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
                              onBlur={(e) => {
                                const val = parseInt(e.target.value, 10)
                                if (!isNaN(val) && val !== i + 1) moveModToPos(cat.id, mod.id, val)
                              }}
                              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                              onMouseDown={(e) => e.stopPropagation()}
                              onDragStart={(e) => { e.preventDefault(); e.stopPropagation() }}
                            />
                            <label className="mc-tgl" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={mod.on}
                                onChange={(e) => toggleMod(cat.id, mod.id, e.target.checked)}
                              />
                              <span className="sl" />
                            </label>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
