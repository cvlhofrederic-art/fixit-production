'use client'

import { useState, useCallback, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import { lignePreremplie, montantEstUnTotal, preremplissageSociete } from '@/lib/devis-prerempli'
import { montantAnnonce, prestationAuPrixClient } from '@/lib/prix-client'
import { parseServiceRange } from '@/lib/service-utils'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { devisLinkFields } from '@/lib/devis-utils'
import { formaterDateCourte } from '@/lib/dates/date-courte'
import type { Booking, Service } from '@/lib/types'

/**
 * Note d'un devis créé depuis un rendez-vous (03/12/2026) : visible par le client sur le PDF, donc dans la langue du
 * document (société BTP : celle de ses documents ; artisan : celle de l'écran) et avec une date lisible :
 * « Demande du 16/12/2026 à 09:30 », « Pedido de 16/12/2026 às 09:30 ».
 */
export function noteDuRendezVous(booking: Pick<Booking, 'booking_date' | 'booking_time'>, langue: 'fr' | 'pt'): string {
  const jour = String(booking.booking_date || '').slice(0, 10)
  const heure = booking.booking_time ? booking.booking_time.substring(0, 5) : ''
  const liaison = langue === 'pt' ? ' às ' : ' à '
  return (langue === 'pt' ? 'Pedido de ' : 'Demande du ') + (formaterDateCourte(jour) || jour) + (heure ? liaison + heure : '')
}

export function useBookings(
  artisan: any,
  services: any[],
  isPt: boolean,
) {
  const [bookings, setBookings] = useState<any[]>([])
  const [showNewRdv, setShowNewRdv] = useState(false)
  const [newRdv, setNewRdv] = useState({ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' })
  const [selectedBooking, setSelectedBooking] = useState<any>(null)
  const [showBookingDetail, setShowBookingDetail] = useState(false)
  const [convertingDevis, setConvertingDevis] = useState<any>(null)
  const [showDevisForm, setShowDevisForm] = useState(false)
  const [showFactureForm, setShowFactureForm] = useState(false)
  const [savedDocuments, setSavedDocuments] = useState<any[]>([])

  const completedBookings = useMemo(() => bookings.filter((b) => b.status === 'completed'), [bookings])
  const pendingBookings = useMemo(() => bookings.filter((b) => b.status === 'pending'), [bookings])
  const totalRevenue = useMemo(() => completedBookings.reduce((sum, b) => sum + (b.price_ttc || 0), 0), [completedBookings])

  const autoAddClientFromBooking = useCallback((booking: any) => {
    if (!artisan?.id || !booking) return
    const storageKey = `fixit_manual_clients_${artisan.id}`
    let existing: any[] = []
    try { existing = JSON.parse(localStorage.getItem(storageKey) || '[]') } catch {}

    const notes = booking.notes || ''
    const { nom, tel: clientPhone, email: clientEmail } = coordonneesDeLaNote(notes)
    const clientName = nom || booking.client_name || ''
    const clientSiret = notes.match(/SIRET:\s*([^|.\n]+)/i)?.[1]?.trim() || ''
    const clientType = notes.match(/Type:\s*([^|.\n]+)/i)?.[1]?.trim() || ''

    if (!clientName) return

    const alreadyExists = existing.some((c: any) =>
      (c.name && c.name.toLowerCase() === clientName.toLowerCase()) ||
      (c.email && clientEmail && c.email.toLowerCase() === clientEmail.toLowerCase())
    )
    if (alreadyExists) {
      if (booking.address) {
        const updated = existing.map((c: any) => {
          if ((c.name && c.name.toLowerCase() === clientName.toLowerCase()) || (c.email && clientEmail && c.email.toLowerCase() === clientEmail.toLowerCase())) {
            const addrs = c.interventionAddresses || []
            const addrExists = addrs.some((a: any) => a.address === booking.address)
            if (!addrExists && booking.address) {
              return { ...c, interventionAddresses: [...addrs, { id: `addr_${Date.now()}`, label: booking.services?.name || 'Intervention', address: booking.address }] }
            }
          }
          return c
        })
        localStorage.setItem(storageKey, JSON.stringify(updated))
      }
      return
    }

    const newClient = {
      id: `auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clientName,
      email: clientEmail || undefined,
      phone: clientPhone || undefined,
      type: clientType || (clientSiret ? 'professionnel' : 'particulier'),
      siret: clientSiret || undefined,
      mainAddress: booking.address || undefined,
      mainAddressLabel: clientSiret ? 'Siège social' : 'Domicile',
      interventionAddresses: booking.address ? [{ id: `addr_${Date.now()}`, label: booking.services?.name || 'Intervention', address: booking.address }] : [],
      notes: `Ajouté automatiquement depuis réservation du ${booking.booking_date || new Date().toISOString().split('T')[0]}`,
      source: 'auto' as const,
    }
    const updated = [newClient, ...existing]
    localStorage.setItem(storageKey, JSON.stringify(updated))
  }, [artisan])

  const createRdvManual = useCallback(async () => {
    if (!artisan || !newRdv.date || !newRdv.time || !newRdv.service_id) return
    const service = services.find((s) => s.id === newRdv.service_id)
    const prixClient = service && prestationAuPrixClient(service, artisan)
    const status = 'confirmed'
    const durationMap: Record<string, number> = {
      '30': 30, '45': 45, '60': 60, '90': 90, '120': 120, '180': 180, '240': 240, '480': 480,
    }
    const manualDuration = newRdv.duration ? durationMap[newRdv.duration] : null
    const durationMinutes = manualDuration || service?.duration_minutes || 60
    let notesStr = ''
    if (newRdv.client_name) notesStr += `Client: ${newRdv.client_name}`
    if (newRdv.phone) notesStr += ` | Tél: ${newRdv.phone}`
    if (newRdv.notes) notesStr += notesStr ? ` | ${newRdv.notes}` : newRdv.notes
    const { data, error } = await supabase.from('bookings').insert({
      artisan_id: artisan.id,
      service_id: newRdv.service_id,
      status,
      confirmed_at: new Date().toISOString(),
      booking_date: newRdv.date,
      booking_time: newRdv.time,
      duration_minutes: durationMinutes,
      address: newRdv.address || 'A definir',
      notes: notesStr,
      price_ht: prixClient?.price_ht,
      price_ttc: prixClient?.price_ttc,
    }).select('*, services(name)').single()
    if (!error && data) {
      setBookings(prev => [data, ...prev])
      setShowNewRdv(false)
      setNewRdv({ client_name: '', service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' })
    }
  }, [artisan, newRdv, services])

  const updateBookingStatus = useCallback(async (bookingId: string, newStatus: string) => {
    const updates: any = { status: newStatus }
    if (newStatus === 'confirmed') updates.confirmed_at = new Date().toISOString()
    if (newStatus === 'cancelled') updates.cancelled_at = new Date().toISOString()
    if (newStatus === 'completed') updates.completed_at = new Date().toISOString()
    await supabase.from('bookings').update(updates).eq('id', bookingId)
    setBookings(prev => {
      const updated = prev.map(b => b.id === bookingId ? { ...b, ...updates } : b)
      if (newStatus === 'confirmed') {
        const booking = updated.find(b => b.id === bookingId)
        if (booking) autoAddClientFromBooking(booking)
      }
      return updated
    })
    setShowBookingDetail(false)
    setSelectedBooking(null)
  }, [autoAddClientFromBooking])

  const handleEmptyCellClick = useCallback((date: Date, hour: string) => {
    const dateStr = date.toISOString().split('T')[0]
    setNewRdv({ client_name: '', service_id: '', date: dateStr, time: hour, address: '', notes: '', phone: '', duration: '' })
    setShowNewRdv(true)
  }, [])

  const handleBookingClick = useCallback((booking: Booking) => {
    setSelectedBooking(booking)
    setShowBookingDetail(true)
  }, [])

  /**
   * Devis prérempli depuis une réservation. `dateDuRendezVous: false` (société BTP) : le devis ne reprend pas la date du
   * rendez-vous comme date de prestation / début du chantier. `langueDocument` : langue du devis (société BTP : celle de
   * ses documents ; artisan : celle de l'écran, comme son formulaire et ses taux ; son PDF V2 reste en français au
   * 03/12/2026, faute de langue transmise) ; elle commande la note du rendez-vous, l'intitulé par défaut de la ligne et le
   * taux normal du pays, celui des prix que lit le client (lib/prix-client.ts). Absente : l'écran.
   */
  const transformBookingToDevis = useCallback((
    booking: Booking,
    options: { dateDuRendezVous?: boolean; langueDocument?: 'fr' | 'pt' } = {},
  ) => {
    const langue = options.langueDocument ?? (isPt ? 'pt' : 'fr')
    const serviceName = booking.services?.name || (langue === 'pt' ? 'Serviço' : 'Prestation')
    const { nom: clientName, tel: clientPhone, email: clientEmail, reste } = coordonneesDeLaNote(booking.notes)

    const linkedService = services.find(s => s.id === booking.service_id)
    let lineUnit = 'u'
    if (linkedService) {
      const { unit: svcUnit } = parseServiceRange(linkedService)
      // Unités du catalogue (artisan et société BTP) écrites comme dans les formulaires de devis ; les autres le sont déjà.
      const unitMap: Record<string, string> = {
        'm²': 'm2', 'm³': 'm3', 'heure': 'h', 'jour': 'j', 'semaine': 'sem',
        'forfait': 'f', 'unite': 'u', 'arbre': 'u', 'tonne': 't',
      }
      lineUnit = montantEstUnTotal(booking, prestationAuPrixClient(linkedService, artisan)) ? 'f' : unitMap[svcUnit] ?? svcUnit
    }

    // Part hors taxe du montant annoncé au client : le devis retombe dessus. Sans montant (quantité non donnée) : prix
    // unique du catalogue, sinon 0, à chiffrer.
    const tauxTva = tauxTvaParDefaut(localeTva(langue))
    const lines = [lignePreremplie({
      id: 1, description: serviceName, unite: lineUnit, tauxTva, montantTtc: montantAnnonce(booking), prestation: linkedService,
    })]

    const donnees = {
      docType: 'devis' as const,
      docTitle: serviceName,
      clientName,
      clientEmail,
      clientPhone,
      clientAddress: booking.address || '',
      interventionAddress: booking.address || '',
      // Société BTP (options.dateDuRendezVous === false) : sur son devis, ce champ est le début du chantier
      // (« Início da obra ») ; la date d'un rendez-vous (souvent une visite) n'en est pas un (décision de Frédéric
      // du 02/12/2026 : « pas cohérent »). Elle reste dans les notes (« Demande du … »). Artisan : inchangé.
      prestationDate: options.dateDuRendezVous === false ? '' : booking.booking_date || '',
      lines,
      notes: [
        noteDuRendezVous(booking, langue),
        reste,
      ].filter(Boolean).join(' — '),
    }
    // Société BTP (options.langueDocument) : son formulaire applique toujours la TVA, la ligne lui arrive sans repère.
    const devisData = options.langueDocument ? preremplissageSociete(donnees, tauxTva) : donnees
    setConvertingDevis(devisData)
    setShowDevisForm(true)
    return devisData
  }, [artisan, services, isPt])

  const convertDevisToFacture = useCallback((
    devis: Record<string, unknown>,
    overrideId?: string,
    suggestedSubType?: 'standard' | 'acompte' | 'situation' | null,
  ) => {
    const {
      id: _id,
      docNumber: _dn,
      docType: _dt,
      status: _st,
      savedAt: _sa,
      sentAt: _se,
      signatureData: _sig,
      docDate: _dd,
      ...rest
    } = devis as Record<string, unknown>
    // Cohérence devis → facture : si acomptes désactivés sur devis (ou non
    // renseignés), la facture correspondante hérite du même état pour éviter
    // de bloquer la validation (total acomptes != 100 %).
    const srcAcomptesEnabled = (devis as { acomptesEnabled?: boolean }).acomptesEnabled
    const inheritedAcomptesEnabled = srcAcomptesEnabled === true
    // Antidatage interdit (art. 1737-II CGI, pénalité jusqu'à 50 %) : la
    // facture ne peut hériter du docDate du devis. La date d'émission est la
    // date de génération (today), conformément à l'art. 289 CGI et à la
    // pratique pro (Henrri, EBP, Pennylane, Sage).
    const factureDocDate = new Date().toISOString().split('T')[0]
    setConvertingDevis({
      ...rest,
      id: overrideId,
      docType: 'facture',
      docDate: factureDocDate,
      // Lien devis → facture (méthode pro 2026) : la facture garde la référence
      // du devis source → traçabilité + reprise de l'échéancier d'acomptes côté
      // « → Acompte » du module Factures.
      ...devisLinkFields(devis),
      // Sous-type suggéré par le garde-fou prestation future (méthode pro 2026)
      factureSubType: suggestedSubType || 'standard',
      acomptesEnabled: inheritedAcomptesEnabled,
      acomptes: inheritedAcomptesEnabled ? (rest as { acomptes?: unknown }).acomptes : undefined,
    })
    setShowFactureForm(true)
  }, [])

  return {
    bookings, setBookings,
    showNewRdv, setShowNewRdv,
    newRdv, setNewRdv,
    selectedBooking, setSelectedBooking,
    showBookingDetail, setShowBookingDetail,
    convertingDevis, setConvertingDevis,
    showDevisForm, setShowDevisForm,
    showFactureForm, setShowFactureForm,
    savedDocuments, setSavedDocuments,
    completedBookings, pendingBookings, totalRevenue,
    autoAddClientFromBooking,
    createRdvManual, updateBookingStatus,
    handleEmptyCellClick, handleBookingClick,
    transformBookingToDevis, convertDevisToFacture,
  }
}
