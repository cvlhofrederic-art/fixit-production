'use client'

import { useMemo, useCallback } from 'react'
import type { DevisEtape, ServiceBasic } from '@/lib/devis-types'
import { prixUniqueDuCatalogue } from '@/lib/devis-prerempli'
import { descriptionAvecFourchette } from '@/lib/service-utils'
import { montantNetLigne } from '@/lib/remise-commerciale'
import { lireCatalogueBTPNavigateur } from '@/lib/btp/catalogue-prestations'
import { mapCatalogueUnit, type ElementCatalogueFormulaire } from '@/lib/btp/editeur-devis'
import type { ArtisanEditeur, LignesDevis, PropsEditeurDevis } from './types'

/** Prestations et matériaux proposés dans les lignes, reprise d'une prestation avec ses étapes. */
export function useCatalogueDevis({ artisan, services, tauxTvaDefaut, setLines }: {
  artisan: ArtisanEditeur; services: PropsEditeurDevis['services']; tauxTvaDefaut: number; setLines: LignesDevis['setLines']
}) {
  // Catalogue du module Prestations, lu une fois : la liste des prestations, celle des matériaux et les étapes reprises
  // viennent de la même lecture (sinon une ligne pourrait recevoir le nom d'une prestation et les étapes d'une autre).
  // Clé du module, à défaut l'ancienne copie ; rien d'enregistré : aucun catalogue, jamais d'exemple (catalogue vierge
  // à la création du compte, demande de Frédéric du 17/11/2026). Lecture seule, rien n'est écrit (constat
  // stockage-local-miroir-10, lib/btp/catalogue-prestations.ts).
  const catalogueBTP = useMemo(() => lireCatalogueBTPNavigateur<ElementCatalogueFormulaire>(artisan?.id), [artisan?.id])

  const allServices = useMemo(() => {
    const supaServices: ServiceBasic[] = (services as ServiceBasic[]) || []
    const localPrest: ServiceBasic[] = catalogueBTP
      .filter(p => p.type === 'prest')
      .map(p => {
        // Unité du catalogue → identifiant court du devis (UNIT_CATALOGUE_TO_DEVIS), notée pour selectMotif
        const descWithUnit = `${p.description || ''} [unit:${mapCatalogueUnit(p.unit)}]`.trim()
        // Fourchette du module (minimum, maximum), lue comme celle des prestations publiées (prixUniqueDuCatalogue).
        return {
          id: `btp_${p.id}`,
          name: p.name,
          price_ht: p.price?.min || 0,
          price_ttc: p.price?.max || 0,
          description: descWithUnit,
        }
      })

    const names = new Set(supaServices.map(s => s.name.toLowerCase()))
    return [...supaServices, ...localPrest.filter(lp => !names.has(lp.name.toLowerCase()))]
  }, [services, catalogueBTP])

  // Matériaux du même catalogue (type === 'mat'). Leur fourchette est notée dans l'étiquette de la description, comme
  // celle d'une prestation publiée : la liste l'affiche (nomEtPrixCatalogue) ; price_ht est le prix que la ligne
  // reprend, une fourchette ou « sur devis » restant à chiffrer (prixUniqueDuCatalogue).
  const allMaterials = useMemo(() => catalogueBTP
    .filter(p => p.type === 'mat')
    .map(p => {
      const description = descriptionAvecFourchette('', { unit: mapCatalogueUnit(p.unit), min: p.price?.min || 0, max: p.price?.max || 0 })
      return { id: `btp_mat_${p.id}`, name: p.name, description, price_ht: prixUniqueDuCatalogue({ description }) }
    }), [catalogueBTP])

  const selectMotif = useCallback(async (lineId: number, serviceId: string) => {
    if (serviceId === 'custom' || !serviceId) {
      if (serviceId === 'custom') setLines(prev => prev.map(l => l.id === lineId ? { ...l, description: '' } : l))
      return
    }
    const service = allServices.find(s => s.id === serviceId)
    if (!service) return

    // Le catalogue enregistre une fourchette (minimum dans price_ht, maximum dans price_ttc) : un prix unique est repris
    // tel quel ; une fourchette ou « sur devis » reste à chiffrer, comme sur les lignes préremplies (lib/devis-prerempli.ts).
    const price = prixUniqueDuCatalogue(service)
    // Parse unit from description metadata [unit:m2]
    const descRaw = service.description || ''
    const unitMatch = descRaw.match(/\[unit:(\w+)\]/)
    let serviceUnit = unitMatch ? unitMatch[1] : 'u'
    if (!unitMatch) {
      const name = service.name.toLowerCase()
      if (name.includes('m²') || name.includes('m2') || name.includes('carrelage') || name.includes('peinture')) serviceUnit = 'm2'
      else if (name.includes('ml') || name.includes('mètre linéaire')) serviceUnit = 'ml'
      else if (name.includes('m³') || name.includes('m3')) serviceUnit = 'm3'
      else if (name.includes('heure') || name.includes('/h')) serviceUnit = 'h'
      else if (name.includes('jour')) serviceUnit = 'j'
      else if (name.includes('forfait')) serviceUnit = 'f'
    }

    // Fetch etapes + description: try API first, then fallback to localStorage BTP prestations
    let copiedEtapes: DevisEtape[] = []
    let prestDescription = ''
    if (serviceId.startsWith('btp_')) {
      // Prestation du catalogue de la société : description et étapes prises dans la lecture qui a produit la liste
      // (catalogueBTP), donc celles de la prestation choisie.
      try {
        const numId = Number.parseInt(serviceId.replace('btp_', ''), 10)
        const prest = catalogueBTP.find(p => p.id === numId)
        if (prest?.description) prestDescription = prest.description
        if (prest?.etapes?.length) {
          copiedEtapes = prest.etapes.map((et, i) => {
            // Backward compat: old format was string[], new is {label, price?, unit?}[]
            const label = typeof et === 'string' ? et : et.label
            const price = typeof et === 'string' ? undefined : et.price
            const unit = typeof et === 'string' ? undefined : et.unit
            return {
              id: `etape_${Date.now()}_${i}`,
              ordre: i + 1,
              designation: label,
              ...(price != null ? { prixHT: price } : {}),
              ...(unit ? { unit: mapCatalogueUnit(unit) } : {}),
            }
          })
        }
      } catch (erreur) {
        // Étapes mal formées dans le catalogue : la ligne reprend la prestation sans elles, comme avant.
        console.warn('[devis BTP] étapes du catalogue illisibles :', erreur)
      }
    } else {
      try {
        const res = await fetch(`/api/service-etapes?service_id=${serviceId}`)
        const json = await res.json()
        if (json.etapes?.length) {
          copiedEtapes = json.etapes.map((et: { id: string; ordre: number; designation: string }, i: number) => ({
            id: `etape_${Date.now()}_${i}`, ordre: i + 1,
            designation: et.designation, source_etape_id: et.id,
          }))
        }
      } catch { /* pas d'étapes = pas grave */ }
    }

    // Only put the service name in the description field (title).
    // Description goes to lineDetail, étapes as structured data.
    setLines(prev => prev.map(line => {
      if (line.id !== lineId) return line
      return { ...line, description: service.name, lineDetail: prestDescription || line.lineDetail || '',
               unit: serviceUnit, priceHT: price,
               // Total = quantité déjà saisie × prix (et non 1 × prix), remise de la ligne déduite :
               // sinon le total stocké diverge du total affiché et part tel quel dans la liste, la
               // base et le PDF téléchargé.
               tvaRate: tauxTvaDefaut, totalHT: montantNetLigne(line.qty || 0, price, line.remise),
               etapes: copiedEtapes.length > 0 ? copiedEtapes : undefined }
    }))
  }, [allServices, catalogueBTP, tauxTvaDefaut, setLines])

  return {
    allServices, allMaterials, selectMotif,
  }
}
