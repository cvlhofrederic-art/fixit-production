'use client'

import { useState, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import type { ProductLine } from '@/lib/devis-types'
import { lireRemise, montantNetLigne, type Remise } from '@/lib/remise-commerciale'
import type { DocumentInitial, CategorieTable, TableDevis, LanguesDevis } from './types'

/** Lignes de prestations, de matériaux et de frais, tables ajoutées, remise sur le total. */
export function useLignesDevis({ initialData, langueDoc, tauxTvaDefaut, tauxTvaTableAjoutee, tx }: {
  initialData: DocumentInitial
} & Pick<LanguesDevis, 'langueDoc' | 'tauxTvaDefaut' | 'tauxTvaTableAjoutee' | 'tx'>) {
  // Lignes prestations
  const [lines, setLines] = useState<ProductLine[]>(
    initialData?.lines && initialData.lines.length > 0
      ? initialData.lines
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )
  // Lignes matériaux (section séparée)
  //
  // Bug fix 2026-05-12 : avant, ces 2 useState ignoraient `initialData` et
  // partaient toujours sur un placeholder vide. Symptôme reporté : "quand
  // j'enregistre le devis et que je le rouvre, la table matériaux et frais
  // annexes qui étaient remplis disparaissent". Résultat en cascade : si
  // l'utilisateur cliquait Aperçu après réouverture, le PDF V3 ne voyait que
  // des lignes vides → section "Frais annexes" absente du PDF, identique pour
  // matériaux. Fix : hydrater depuis `initialData.materialLines` /
  // `.fraisLines` au mount (même pattern que `lines` ligne 476).
  const _initialMaterial = (initialData as { materialLines?: ProductLine[] } | undefined)?.materialLines
  const _initialFrais = (initialData as { fraisLines?: ProductLine[] } | undefined)?.fraisLines
  const [materialLines, setMaterialLines] = useState<ProductLine[]>(
    Array.isArray(_initialMaterial) && _initialMaterial.length > 0
      ? _initialMaterial
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )
  // Lignes frais annexes (déplacements, etc.)
  const [fraisLines, setFraisLines] = useState<ProductLine[]>(
    Array.isArray(_initialFrais) && _initialFrais.length > 0
      ? _initialFrais
      : [{ id: 1, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }]
  )

  // Tables BTP : noms personnalisables, désactivation douce et tables custom additionnelles.
  // L'artisan peut renommer un titre, masquer Matériaux/Frais (la 1ère reste obligatoire),
  // ou créer ses propres sections (corps d'état, sous-traitants, etc.).
  const _initialTables = initialData as Record<string, unknown> | undefined
  const [linesName, setLinesName] = useState<string>((_initialTables?.linesName as string) || (langueDoc === 'pt' ? 'Mão de obra' : "Main d'œuvre"))
  const [materialLinesName, setMaterialLinesName] = useState<string>((_initialTables?.materialLinesName as string) || (langueDoc === 'pt' ? 'Materiais' : 'Matériaux'))
  const [fraisLinesName, setFraisLinesName] = useState<string>((_initialTables?.fraisLinesName as string) || (langueDoc === 'pt' ? 'Despesas acessórias' : 'Frais annexes'))
  const [materialLinesEnabled, setMaterialLinesEnabled] = useState<boolean>(
    typeof _initialTables?.materialLinesEnabled === 'boolean' ? (_initialTables.materialLinesEnabled as boolean) : true
  )
  const [fraisLinesEnabled, setFraisLinesEnabled] = useState<boolean>(
    typeof _initialTables?.fraisLinesEnabled === 'boolean' ? (_initialTables.fraisLinesEnabled as boolean) : true
  )
  const [customTables, setCustomTables] = useState<TableDevis[]>(
    Array.isArray(_initialTables?.customTables) ? (_initialTables.customTables as TableDevis[]) : []
  )
  const [showAddTableMenu, setShowAddTableMenu] = useState(false)
  // Modal "Nouvelle table custom" — remplace l'ancien window.prompt() natif
  // (bloquant, non stylable, non automatable). Pattern SaaS pro 2026 : modal React.
  const [newTableModal, setNewTableModal] = useState<{ open: boolean; cat: CategorieTable; catLabel: string; name: string }>({
    open: false, cat: 'labor', catLabel: "Main d'œuvre", name: '',
  })

  // Dropdown prestation ouvert (lineId ou null)
  const [openPrestaDrop, setOpenPrestaDrop] = useState<number | null>(null)
  useEffect(() => {
    if (!openPrestaDrop) return
    const close = () => setOpenPrestaDrop(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [openPrestaDrop])

  // Remise commerciale sur le total (lib/remise-commerciale.ts), en % ou en € HT. Saisie pour une
  // société française seulement (le Portugal relève d'un autre droit, hors de ce lot) ; une remise posée en
  // français reste appliquée, affichée et enregistrée si le document est rouvert en portugais.
  const remiseDisponible = langueDoc !== 'pt'
  const [remiseGlobale, setRemiseGlobale] = useState<Remise | undefined>(
    () => lireRemise((initialData as { remiseGlobale?: unknown } | undefined)?.remiseGlobale) ?? undefined,
  )
  const langueRemise = langueDoc

  // Recalcule totalHT à chaque modif d'une ligne — `mulMoney` arrondit à 2
  // décimales et garantit l'absence de drift IEEE 754 (cf. lib/money.ts).
  const recalcLine = useCallback((line: ProductLine): ProductLine => {
    // Remise de la ligne déduite (lib/remise-commerciale.ts) ; sans remise : quantité × prix.
    const totalHT = montantNetLigne(line.qty || 0, line.priceHT || 0, line.remise)
    return { ...line, totalHT }
  }, [])

  /* ──────── Handlers tableau prestations ──────── */

  const addLine = () => {
    const nextId = Math.max(0, ...lines.map((l) => l.id)) + 1
    setLines([...lines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeLine = (id: number) => {
    if (lines.length === 1) {
      toast.error(tx('Au moins une ligne est requise'))
      return
    }
    // Supprimer uniquement la première occurrence par index : si des IDs dupliqués
    // existent (imports multiples, drafts restaurés), on ne supprime qu'une ligne
    setLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateLine = (id: number, patch: Partial<ProductLine>) => {
    setLines(lines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Handlers matériaux ──────── */

  const addMaterialLine = () => {
    const nextId = Math.max(0, ...materialLines.map((l) => l.id)) + 1
    setMaterialLines([...materialLines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeMaterialLine = (id: number) => {
    // UX pro 2026 : si on supprime la dernière ligne d'une table optionnelle,
    // on désactive toute la table au lieu d'afficher une erreur. L'utilisateur
    // peut toujours réactiver via "+ Ajouter une table → Réactiver Matériaux".
    if (materialLines.length === 1) {
      setMaterialLinesEnabled(false)
      toast.success(tx('Section Matériaux masquée (réactivable via + Ajouter une table)'))
      return
    }
    // Suppression par index : robuste aux IDs dupliqués (cf. removeLine)
    setMaterialLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateMaterialLine = (id: number, patch: Partial<ProductLine>) => {
    setMaterialLines(materialLines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Handlers frais annexes ──────── */

  const addFraisLine = () => {
    const nextId = Math.max(0, ...fraisLines.map((l) => l.id)) + 1
    setFraisLines([...fraisLines, { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }])
  }

  const removeFraisLine = (id: number) => {
    // UX pro 2026 : dernière ligne supprimée → désactive la section Frais annexes
    // (réactivable via "+ Ajouter une table → Réactiver Frais annexes").
    if (fraisLines.length === 1) {
      setFraisLinesEnabled(false)
      toast.success(tx('Section Frais annexes masquée (réactivable via + Ajouter une table)'))
      return
    }
    setFraisLines(prev => {
      const idx = prev.findIndex((l) => l.id === id)
      if (idx < 0) return prev
      return prev.filter((_, i) => i !== idx)
    })
  }

  const updateFraisLine = (id: number, patch: Partial<ProductLine>) => {
    setFraisLines(fraisLines.map((l) => (l.id === id ? recalcLine({ ...l, ...patch }) : l)))
  }

  /* ──────── Helpers tables custom (corps d'état, sous-traitance, etc.) ──────── */

  const updateCustomTableName = (tableId: string, name: string) => {
    setCustomTables(prev => prev.map(t => t.id === tableId ? { ...t, name } : t))
  }

  const removeCustomTable = (tableId: string) => {
    setCustomTables(prev => prev.filter(t => t.id !== tableId))
  }

  const addCustomLine = (tableId: string) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      const nextId = (t.lines?.reduce((m, l) => Math.max(m, l.id), 0) || 0) + 1
      return { ...t, lines: [...(t.lines || []), { id: nextId, description: '', qty: 1, unit: 'u', priceHT: 0, tvaRate: tauxTvaDefaut, totalHT: 0 }] }
    }))
  }

  const removeCustomLine = (tableId: string, lineId: number) => {
    // UX pro 2026 : dernière ligne supprimée → supprime toute la table custom
    // (cohérent avec Matériaux/Frais qui se désactivent dans le même cas).
    setCustomTables(prev => {
      const target = prev.find(t => t.id === tableId)
      if (!target) return prev
      const remainingLines = (target.lines || []).filter(l => l.id !== lineId)
      if (remainingLines.length === 0) {
        toast.success(tx('Section "{nom}" supprimée', { nom: target.name }))
        return prev.filter(t => t.id !== tableId)
      }
      return prev.map(t => t.id === tableId ? { ...t, lines: remainingLines } : t)
    })
  }

  const updateCustomLine = (tableId: string, lineId: number, patch: Partial<ProductLine>) => {
    setCustomTables(prev => prev.map(t => {
      if (t.id !== tableId) return t
      return { ...t, lines: (t.lines || []).map(l => l.id === lineId ? recalcLine({ ...l, ...patch }) : l) }
    }))
  }

  /** Table nommée dans la fenêtre « Nouvelle table » : ajoutée avec une première ligne, fenêtre fermée. */
  const creerTable = () => {
    const cat = newTableModal.cat
    setCustomTables(prev => [...prev, {
      id: `ct_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
      name: newTableModal.name.trim().toUpperCase(),
      category: cat,
      lines: [{ id: 1, description: '', qty: 1, unit: cat === 'labor' ? 'f' : 'u', priceHT: 0, tvaRate: tauxTvaTableAjoutee, totalHT: 0 }],
    }])
    setNewTableModal(m => ({ ...m, open: false, name: '' }))
  }

  return {
    lines, setLines, materialLines, setMaterialLines, fraisLines, setFraisLines, customTables, setCustomTables,
    linesName, setLinesName, materialLinesName, setMaterialLinesName, fraisLinesName, setFraisLinesName,
    materialLinesEnabled, setMaterialLinesEnabled, fraisLinesEnabled, setFraisLinesEnabled,
    showAddTableMenu, setShowAddTableMenu, newTableModal, setNewTableModal, openPrestaDrop, setOpenPrestaDrop,
    remiseDisponible, remiseGlobale, setRemiseGlobale, langueRemise,
    addLine, removeLine, updateLine, addMaterialLine, removeMaterialLine, updateMaterialLine,
    addFraisLine, removeFraisLine, updateFraisLine,
    updateCustomTableName, removeCustomTable, addCustomLine, removeCustomLine, updateCustomLine, creerTable,
  }
}
