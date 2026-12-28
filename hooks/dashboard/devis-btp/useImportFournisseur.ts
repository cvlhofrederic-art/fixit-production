'use client'

import { useState, useCallback } from 'react'
import { toast } from 'sonner'
import type { ProductLine } from '@/lib/devis-types'
import { montantNetLigne } from '@/lib/remise-commerciale'
import { supabase } from '@/lib/supabase'
import type { LanguesDevis, LignesDevis } from './types'

/** Import d'un devis fournisseur (PDF ou image) dans les lignes de matériaux. */
export function useImportFournisseur({ tx, paysTva, materialLines, setMaterialLines }:
  Pick<LanguesDevis, 'tx' | 'paysTva'> & Pick<LignesDevis, 'materialLines' | 'setMaterialLines'>) {
  const [supplierScanning, setSupplierScanning] = useState(false)

  const supplierFileRef = useCallback((input: HTMLInputElement | null) => {
    if (input) input.value = ''
  }, [])

  const handleSupplierImport = useCallback(async (file: File) => {
    if (!file) return
    setSupplierScanning(true)

    try {
      // Convert file to base64 image — for PDF we render page 1 via canvas
      let imageBase64: string
      let mimeType = file.type || 'image/jpeg'

      if (file.type === 'application/pdf') {
        // Use pdfjs to render first page as image
        // pdf.js 6 : build « legacy » (la build moderne appelle Math.sumPrecise / Uint8Array.toHex sans garde) ;
        // public/pdf.worker.min.mjs est copié depuis legacy/build, à la version exacte de package.json.
        const arrayBuffer = await file.arrayBuffer()
        const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
        const page = await pdf.getPage(1)
        const viewport = page.getViewport({ scale: 2.0 })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        const ctx = canvas.getContext('2d')!
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        imageBase64 = canvas.toDataURL('image/png')
        mimeType = 'image/png'
      } else {
        // Image file — read as data URL
        imageBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
      }

      // Bearer requis (cf. /api/supplier-invoice-scan/route.ts getAuthUser)
      const { data: { session } } = await supabase.auth.getSession()
      const scanAuthHeader: Record<string, string> = session?.access_token
        ? { 'Authorization': `Bearer ${session.access_token}` }
        : {}
      const res = await fetch('/api/supplier-invoice-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...scanAuthHeader },
        // Pays des taux : une facture portugaise est lue aux taux d'IVA portugais (23 % par défaut)
        body: JSON.stringify({ image_base64: imageBase64, mime_type: mimeType, pays: paysTva }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || `HTTP ${res.status}`)
      }

      const { result, error } = await res.json()
      if (error) {
        toast.error(tx('Analyse échouée : {erreur}', { erreur: String(error) }))
        return
      }

      if (!result?.lines?.length) {
        toast.error(tx('Aucune ligne de matériau détectée dans ce document'))
        return
      }

      // Inject lines into materialLines
      const baseId = Math.max(0, ...materialLines.map(l => l.id)) + 1
      const newLines: ProductLine[] = result.lines.map((sl: { name: string; qty: number; unit: string; unitPriceHT: number; tvaRate: number }, i: number) => ({
        id: baseId + i,
        description: sl.name,
        qty: sl.qty,
        unit: sl.unit,
        priceHT: sl.unitPriceHT,
        tvaRate: sl.tvaRate,
        // Arrondi au centime comme toute autre ligne (recalcLine) : un total non arrondi faisait
        // diverger d'un centime le total enregistré et le total affiché.
        totalHT: montantNetLigne(sl.qty, sl.unitPriceHT),
      }))

      // Replace empty first line or append
      const hasOnlyEmptyLine = materialLines.length === 1 && !materialLines[0].description.trim() && materialLines[0].priceHT === 0
      setMaterialLines(hasOnlyEmptyLine ? newLines : [...materialLines, ...newLines])

      const confEmoji = result.confidence === 'haute' ? '🟢' : result.confidence === 'moyenne' ? '🟡' : '🔴'
      toast.success(`${confEmoji} ${tx('{nombre} matériaux importés', { nombre: result.lines.length })}${result.supplier ? ` — ${result.supplier}` : ''}`)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[DevisBTP] supplier import failed', err)
      toast.error(tx('Erreur import : {erreur}', { erreur: msg }))
    } finally {
      setSupplierScanning(false)
    }
  }, [materialLines, setMaterialLines, tx, paysTva])

  return {
    supplierScanning, supplierFileRef, handleSupplierImport,
  }
}
