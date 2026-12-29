'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import Image from 'next/image'
import { useParams, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { safeOpen, originesSupabase } from '@/lib/security/safe-url'
import { surActivationClavier } from '@/lib/a11y/activation-clavier'
import { useLocale } from '@/lib/i18n/context'
import { titleCaseAddress } from '@/lib/devis-utils'
import { getProfilePath, montantLisible } from '@/lib/utils'
import { SELECT_FICHE_PUBLIQUE } from '@/lib/fiche-publique'
import { noteArtisan } from '@/lib/note-artisan'
import { prestationAuPrixClient } from '@/lib/prix-client'
import { cleDate } from '@/lib/agenda/dates'
import { lireConditionsIntervention } from '@/lib/conditions-intervention-lecture'
import type { ConditionsIntervention } from '@/lib/conditions-intervention'
import { ConditionsInterventionAffichage } from '@/components/common/ConditionsInterventionAffichage'
import Link from 'next/link'
import {
  Star,
  MapPin,
  Check,
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
  Home,
  Search,
  Building2,
  Shield,
  FileText,
  ChevronDown,
} from 'lucide-react'
import {
  type PriceTier,
  type PriceInfo,
  getDayName,
  getMonthName,
  prixDuMotif,
  hauteursProposees,
  estElagage,
  prestationDeHauteur,
  uniteDemandee,
  quantiteAvecUnite,
  fourchette,
  cleanServiceDesc,
  estimationDemande,
  prestationPorteuse,
  getServiceEmoji,
  getArtisanInitials,
  groupServicesByCategory,
  UNIT_LABELS,
  UNIT_LABELS_PT,
} from '@/lib/artisan-profile-utils'
import { AvisSection } from '@/components/artisan-profile/AvisSection'
import { ServicesGrid } from '@/components/artisan-profile/ServicesGrid'
import { BookingForm } from '@/components/artisan-profile/BookingForm'
import { FR_DEPARTEMENTS } from '@/lib/geo/fr-geo-data'

type Step = 'profile' | 'motif' | 'calendar'

// Formate la zone d'intervention affichée publiquement.
// Priorité : intervention_zones (nouveau modèle régions / départements / villes)
// → fallback ville + rayon (ancien modèle zone_radius_km).

function formatInterventionZone(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  artisan: any,
  isPt: boolean,
  t: (fr: string, pt: string) => string
): string {
  const zones = artisan?.intervention_zones as
    | { regions?: string[]; departments?: string[]; cities?: string[] }
    | undefined
  const regions = Array.isArray(zones?.regions) ? zones!.regions : []
  const departments = Array.isArray(zones?.departments) ? zones!.departments : []
  const cities = Array.isArray(zones?.cities) ? zones!.cities : []
  const total = regions.length + departments.length + cities.length
  if (total > 0) {
    // Hiérarchie : région prime sur département, département prime sur villes
    // Si une région est sélectionnée, on retire ses départements et villes enfants
    const coveredDeptCodes = new Set<string>()
    for (const region of regions) {
      for (const d of FR_DEPARTEMENTS) {
        if (d.region === region) coveredDeptCodes.add(d.code)
      }
    }
    const filteredDepts = departments.filter(dept => {
      const code = (dept.match(/\b(\d{2,3})\b/) || [])[1]
      return !code || !coveredDeptCodes.has(code)
    })

    // Si un département est sélectionné, on retire les villes de ce département
    // (on compare le code postal des villes ou le préfixe du nom du département)
    const deptCodes = new Set<string>([...coveredDeptCodes])
    for (const dept of filteredDepts) {
      const code = (dept.match(/\b(\d{2,3})\b/) || [])[1]
      if (code) deptCodes.add(code)
    }
    // Les villes dans intervention_zones n'ont pas de code dept associé,
    // donc on garde toutes les villes sauf si toutes les régions/depts couvrent tout
    const filteredCities = regions.length > 0 || filteredDepts.length > 0
      ? [] // Si on a au moins une région ou département, les villes sont redondantes
      : cities

    const items: string[] = []
    for (const r of regions) items.push(r)
    for (const d of filteredDepts) items.push(d)
    for (const c of filteredCities) items.push(c)

    if (items.length === 0) {
      // Tout a été dédupliqué, afficher juste les régions
      return regions.join(' · ')
    }
    if (items.length <= 3) return items.join(' · ')
    const remaining = items.length - 3
    return `${items.slice(0, 3).join(' · ')} ${t(`+ ${remaining} autres`, `+ ${remaining} outros`)}`
  }
  // Fallback ancien modèle
  const city = artisan?.company_city || artisan?.city || (isPt ? 'Porto' : 'La Ciotat')
  const radius = artisan?.zone_radius_km || 30
  return `${city}, ${t('rayon', 'raio')} ${radius} km`
}

export default function ArtisanProfilePage() {
  const params = useParams()
  const router = useRouter()
  const locale = useLocale()
  const isPt = locale === 'pt'
  const t = (fr: string, pt: string) => (isPt ? pt : fr)
  const dateFmtLocale = isPt ? 'pt-PT' : 'fr-FR'
  const [artisan, setArtisan] = useState<any>(null)
  const [services, setServices] = useState<any[]>([])
  const [availability, setAvailability] = useState<any[]>([])
  const [existingBookings, setExistingBookings] = useState<any[]>([])
  const [conges, setConges] = useState<{ start_date: string; end_date: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [dayServicesConfig, setDayServicesConfig] = useState<Record<string, string[]>>({})
  const [conditions, setConditions] = useState<ConditionsIntervention | null>(null)

  // Connected user
  const [connectedUser, setConnectedUser] = useState<any>(null)

  // Flow state
  const [step, setStep] = useState<Step>('profile')
  const [isFavorited, setIsFavorited] = useState(false)
  const [selectedService, setSelectedService] = useState<any>(null)
  const [customMotif, setCustomMotif] = useState('')
  const [useCustomMotif, setUseCustomMotif] = useState(false)
  const [selectedPriceTier, setSelectedPriceTier] = useState<PriceTier | null>(null)
  const [selectedTreeWidth, setSelectedTreeWidth] = useState<{ label: string; price: string } | null>(null)
  // Pour les services au m² / ml : question superficie
  const [quantityKnown, setQuantityKnown] = useState<boolean | null>(null)

  // ── Multi-service cart ────────────────────────────────────────────
  const [selectedServices, setSelectedServices] = useState<any[]>([])
  const [serviceQuantities, setServiceQuantities] = useState<Record<string, string>>({})
  const [showEstimateModal, setShowEstimateModal] = useState(false)
  const [showBusinessCard, setShowBusinessCard] = useState(false)
  // ─────────────────────────────────────────────────────────────────

  // Calendar state
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null)
  const [currentMonth, setCurrentMonth] = useState(new Date())

  // Client form state
  const [bookingForm, setBookingForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
    cgu: false,
  })
  const [submitting, setSubmitting] = useState(false)
  const [bookingError, setBookingError] = useState<string | null>(null)
  const [addressSuggestions, setAddressSuggestions] = useState<{ label: string; value: string }[]>([])
  const [showAddrDropdown, setShowAddrDropdown] = useState(false)
  const addrDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchAddressSuggestions = (query: string) => {
    if (addrDebounceRef.current) clearTimeout(addrDebounceRef.current)
    if (query.length < 3) { setAddressSuggestions([]); return }
    addrDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(query)}&limit=5`)
        if (res.ok) {
          const data = await res.json()
          const suggestions = (data.features || []).map((f: any) => ({
            label: f.properties?.label || '',
            value: f.properties?.label || '',
          }))
          setAddressSuggestions(suggestions)
          setShowAddrDropdown(suggestions.length > 0)
        }
      } catch { /* silent */ }
    }, 300)
  }

  useEffect(() => {
    fetchArtisan()
    // Check if user is logged in to pre-fill booking form
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) {
        setConnectedUser(session.user)
      }
    }
    checkUser()

    // Browser back button: push a guard entry, intercept every back press
    window.history.pushState(null, '')
    const onPopState = () => {
      const cur = stepRef.current
      if (cur === 'calendar') {
        window.history.pushState(null, '')
        setStep('motif')
      } else if (cur === 'motif') {
        window.history.pushState(null, '')
        setStep('profile')
      } else {
        // On profile - go back for real (leave the page)
        window.history.back()
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Track current step in a ref so popstate handler always reads latest
  const stepRef = useRef(step)
  useEffect(() => { stepRef.current = step }, [step])

  // Après une réservation réussie, le bouton reste désactivé pendant le départ vers /confirmation/. Si le navigateur
  // ramène ensuite cette fiche depuis son cache (retour arrière, bfcache), il redevient utilisable.
  useEffect(() => {
    const auRetour = (evenement: PageTransitionEvent) => {
      if (evenement.persisted) setSubmitting(false)
    }
    window.addEventListener('pageshow', auRetour)
    return () => window.removeEventListener('pageshow', auRetour)
  }, [])

  // Check if artisan is favorited
  useEffect(() => {
    if (!artisan?.id) return
    const checkFav = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) return
        const res = await fetch('/api/favorites', { headers: { Authorization: `Bearer ${session.access_token}` } })
        if (res.ok) {
          const data = await res.json()
          if (data.favorites?.some((f: any) => f.artisan_id === artisan.id)) setIsFavorited(true)
        }
      } catch { /* silent */ }
    }
    checkFav()
  }, [artisan?.id])

  const fetchArtisan = async () => {
    // Segment « id » pour /fr/artisan/[id] et /pt/profissional/[id], « slug » pour /fr/societe/[slug] et
    // /pt/empresa/[slug] (lire seulement params.id y cherchait slug=eq.undefined : fiche toujours « non trouvée »).
    const paramId = (params.id ?? params.slug) as string

    // Résolution par slug OU par UUID
    // UUID = format 8-4-4-4-12 hex, sinon c'est un slug
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paramId)

    // Seules les colonnes affichées (lib/fiche-publique.ts) : la page est publique, la fiche entière ne doit pas
    // arriver dans le navigateur du visiteur.
    let artisanData: any = null
    if (isUuid) {
      const { data } = await supabase
        .from('profiles_artisan').select(SELECT_FICHE_PUBLIQUE).eq('id', paramId).single()
      artisanData = data
    } else {
      // Chercher par slug
      const { data } = await supabase
        .from('profiles_artisan').select(SELECT_FICHE_PUBLIQUE).eq('slug', paramId).single()
      artisanData = data
    }

    if (!artisanData) { setLoading(false); return }
    const artisanId = artisanData.id

    // Accès par UUID : redirection vers l'adresse publique de la fiche dans la langue de la route (getProfilePath) :
    // /fr/artisan/<slug> sous /fr/ (l'adresse du sitemap 4 pour une fiche FR), /pt/empresa/<slug> (société) ou
    // /pt/profissional/<slug> sous /pt/ ; aucune fiche PT n'est dans un sitemap. La cible porte le slug et seul un
    // accès par UUID est redirigé : jamais vers l'adresse courante, pas de boucle entre deux routes de fiche.
    if (typeof window !== 'undefined' && isUuid && artisanData.slug) {
      router.replace(getProfilePath(artisanData, locale))
      return
    }

    // Délai de visite, début des travaux… : lus à part, une lecture en échec laisse la fiche telle quelle.
    const conditionsPromise = lireConditionsIntervention(supabase, [artisanId], { page: 'fiche' })

    // Congés du pro (dates seules), lus à part eux aussi : ces jours ne se réservent pas.
    fetch(`/api/artisan-absences?artisan_id=${artisanId}`, { cache: 'no-store' })
      .then((reponse) => (reponse.ok ? reponse.json() : Promise.reject(new Error(`réponse ${reponse.status}`))))
      .then((corps) => setConges(corps.data || []))
      .catch((erreur) => console.warn('[fiche] congés illisibles :', erreur))

    const { data: servicesData } = await supabase
      .from('services')
      .select('*')
      .eq('artisan_id', artisanId)
      .eq('active', true)

    // Use API routes (server-side service_role key) to bypass RLS
    const [availRes, bookingsRes, dsRes] = await Promise.all([
      fetch(`/api/availability?artisan_id=${artisanId}`),
      fetch(`/api/bookings?artisan_id=${artisanId}`, { cache: 'no-store' }),
      fetch(`/api/availability-services?artisan_id=${artisanId}`),
    ])

    const availJson = await availRes.json()
    const bookingsJson = await bookingsRes.json()
    const dsJson = await dsRes.json()

    const availData = availJson.data || []
    const bookingsData = bookingsJson.data || []
    const parsedDayServices = dsJson.data || {}
    const conditionsParFiche = await conditionsPromise

    setArtisan(artisanData)
    setConditions(conditionsParFiche.get(artisanId) ?? null)
    // Prix que paiera le client : ceux d'un professionnel qui facture la TVA sont saisis hors taxe.
    setServices((servicesData || []).map((prestation) => prestationAuPrixClient(prestation, artisanData)))
    setAvailability(availData)
    setExistingBookings(bookingsData)
    setDayServicesConfig(parsedDayServices)
    setLoading(false)
  }

  // ---- Helpers ----

  const cleanBio = (bio: string) => {
    let text = (bio || '').replace(/\s*<!--DS:[\s\S]*?-->/, '').trim()
    // Retirer les adresses physiques: "- Bâtiment X, Rés. Y, 13600 Ville."
    text = text.replace(/\s*—\s*[\s\S]*?\d{5}\s*[^.]*\./g, '.')
    // Retirer les mentions "(rayon XX km)" redondantes avec le header
    text = text.replace(/\s*\(rayon\s*\d+\s*km\)\s*/gi, ' ')
    // Retirer les doubles espaces et points
    text = text.replace(/\.\s*\./g, '.').replace(/\s+/g, ' ').trim()
    return text
  }

  const isServiceAvailableOnDay = (serviceId: string, dayOfWeek: number): boolean => {
    const dayConfig = dayServicesConfig[String(dayOfWeek)]
    // If no config for this day, or empty array = all services available
    if (!dayConfig || dayConfig.length === 0) return true
    // If this service is not referenced in ANY day's config, it's available everywhere
    // (only restrict services that have been explicitly configured)
    const allConfiguredServices = new Set(Object.values(dayServicesConfig).flat())
    if (!allConfiguredServices.has(serviceId)) return true
    return dayConfig.includes(serviceId)
  }

  // Détermine la plage à utiliser pour un service :
  //   • validation_auto !== false → 'rdv' (réservation directe)
  //   • validation_auto === false → 'visite' (inspection sur place avant devis)
  // Les plages 'visite' sont créées fermées : tant que le pro n'en a ouvert aucune, ses plages 'rdv' servent aussi
  // aux visites, sinon aucun jour ne serait réservable. La demande reste à valider par lui.
  // Sans service sélectionné, default 'rdv' (créneaux directs sont la norme).
  const slotTypeForService = useCallback((service: any): 'rdv' | 'visite' => {
    if (service?.validation_auto !== false) return 'rdv'
    return availability.some((a) => a.is_available && a.slot_type === 'visite') ? 'visite' : 'rdv'
  }, [availability])

  const matchesSlot = (a: any, slotType: 'rdv' | 'visite') => (a.slot_type || 'rdv') === slotType

  // Au retour à l'étape du motif, tant que le client n'en choisit pas un autre, sa demande reste le panier.
  const porteuse = prestationPorteuse(selectedServices)
  const panierGarde = !!porteuse && selectedService?.id === porteuse.id
  // Une hauteur d'arbre désigne la prestation, parmi celles de la carte choisie. S'il n'y en a pas, la demande part à
  // valider, sans prestation ni montant, la hauteur et le nombre dans la note.
  const motifDemande = selectedPriceTier && !panierGarde
    ? prestationDeHauteur(services, selectedService?.id, selectedPriceTier)
      ?? { name: t('Élagage arbre', 'Poda de árvores'), description: '[unit:arbre|min:0|max:0]', validation_auto: false }
    : selectedService
  // Unité dont l'étape du motif demande la quantité ; d'un arbre, elle demande la hauteur.
  const uniteDuMotif = selectedService && !hauteursProposees(selectedService) ? uniteDemandee(selectedService) : null
  const aMesurer = !!uniteDuMotif && quantityKnown === false
  // Comparée, pas reprise telle quelle : le lint de React tient la valeur rendue par une fonction pour modifiable.
  const plage = slotTypeForService(motifDemande) === 'visite' ? 'visite' : 'rdv'
  // La demande : le panier de la fiche, sinon le motif choisi. Sa durée (8 h au plus) sert aux heures proposées et à l'envoi.
  const prestationsDemandees = selectedServices.length > 0 ? selectedServices : [motifDemande].filter(Boolean)
  const dureeDemandee = Math.min(prestationsDemandees.reduce((somme, p) => somme + (p.duration_minutes || 60), 0) || 60, 480)
  // Le nombre d'arbres donné pour la carte choisie suit la prestation que désigne la hauteur, sauf si elle a déjà le
  // sien ; les mètres d'une haie, non.
  const carteChoisie = services.find((s) => s.id === selectedService?.id)
  const compteDesArbres = !!carteChoisie && ['arbre', 'unite', 'pce'].includes(uniteDemandee(carteChoisie) ?? '')
  const quantiteDe = (p: { id?: string }): string => {
    const quantite = serviceQuantities[p.id ?? ''] || ''
    if (p !== motifDemande) return quantite
    // « Non / à estimer » : la quantité donnée au panier ne part pas, mais y reste si le client le garde.
    if (aMesurer) return ''
    return quantite || (compteDesArbres && serviceQuantities[carteChoisie.id]) || ''
  }
  const estimation = estimationDemande(prestationsDemandees, quantiteDe)

  const isDateAvailableForService = (date: Date, serviceId: string | null): boolean => {
    if (!isDateAvailable(date, serviceId)) return false
    // Un jour où toutes les prestations demandées se font ; sans jour commun, un jour de celle qui porte la demande.
    const seFont = (jour: number) => prestationsDemandees.every((p) => isServiceAvailableOnDay(p.id, jour))
    const jourCommun = availability.some((a) => a.is_available && matchesSlot(a, plage) && seFont(a.day_of_week))
    return jourCommun ? seFont(date.getDay()) : !serviceId || isServiceAvailableOnDay(serviceId, date.getDay())
  }

  const formatDuration = (minutes: number) => {
    const h = Math.floor(minutes / 60)
    const m = minutes % 60
    if (h === 0) return `${m}min`
    if (m === 0) return `${h}h`
    return `${h}h${m}`
  }

  const getTimeSlotsForDate = (date: Date) => {
    const dayOfWeek = date.getDay()
    const avail = availability.find((a) => a.day_of_week === dayOfWeek && a.is_available && matchesSlot(a, plage))
    if (!avail) return []

    const startParts = avail.start_time.substring(0, 5).split(':')
    const endParts = avail.end_time.substring(0, 5).split(':')
    const startMinutes = parseInt(startParts[0]) * 60 + parseInt(startParts[1])
    const endMinutes = parseInt(endParts[0]) * 60 + parseInt(endParts[1])

    // Un panier plus long que la journée ouverte commence à l'ouverture.
    const ouverture = endMinutes - startMinutes
    const slotDuration = selectedServices.length > 1 && ouverture > 0 ? Math.min(dureeDemandee, ouverture) : dureeDemandee
    // Un départ possible à chaque durée de la prestation la plus courte ; toute la durée doit être libre.
    const pas = Math.min(slotDuration, ...prestationsDemandees.map((p) => p.duration_minutes || 60))
    const slots: { time: string; available: boolean }[] = []
    const dateStr = cleDate(date)
    const dayBookings = existingBookings.filter((b) => b.booking_date === dateStr)
    const maintenant = new Date()

    for (let m = startMinutes; m + slotDuration <= endMinutes; m += pas) {
      const hours = Math.floor(m / 60)
      const mins = m % 60
      const timeStr = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`

      const slotEnd = m + slotDuration
      const hasConflict = dayBookings.some((b) => {
        if (!b.booking_time) return false
        const bParts = b.booking_time.substring(0, 5).split(':')
        const bStart = parseInt(bParts[0]) * 60 + parseInt(bParts[1])
        const bEnd = bStart + (b.duration_minutes || 60)
        return m < bEnd && slotEnd > bStart
      })

      const debut = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, mins)
      slots.push({ time: timeStr, available: !hasConflict && debut > maintenant })
    }

    return slots
  }

  const isDateAvailable = (date: Date, serviceId?: string | null) => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    if (date < today) return false
    const jour = cleDate(date)
    if (conges.some((conge) => conge.start_date <= jour && jour <= conge.end_date)) return false
    const dayOfWeek = date.getDay()
    const service = serviceId ? services.find(s => s.id === serviceId) : motifDemande
    const slotType = slotTypeForService(service)
    return availability.some((a) => a.day_of_week === dayOfWeek && a.is_available && matchesSlot(a, slotType))
  }

  // Un jour qui ne se réserve plus (congé reçu après son choix) n'a plus d'heure.
  const creneauxDu = (date: Date) => (isDateAvailableForService(date, motifDemande?.id || null) ? getTimeSlotsForDate(date) : [])

  const isToday = (date: Date) => {
    const today = new Date()
    return date.getDate() === today.getDate() && date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear()
  }

  // Active days of the week (display order Mon→Sun) - filtre par slot_type du service sélectionné.
  // Sans service choisi, on regarde 'rdv' par défaut (parcours direct).
  const activeDayIndices = useMemo(() => {
    const displayOrder = [1, 2, 3, 4, 5, 6, 0] // Mon=1 ... Sun=0
    if (!availability || availability.length === 0) return displayOrder // fallback: all 7 days
    const active = displayOrder.filter(dow =>
      availability.some(a => a.day_of_week === dow && a.is_available && (a.slot_type || 'rdv') === plage)
    )
    return active.length > 0 ? active : displayOrder // fallback if none active
  }, [availability, plage])

  const dayHeaders = useMemo(() => {
    const labels: Record<number, string> = isPt
      ? { 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb', 0: 'Dom' }
      : { 1: 'Lun', 2: 'Mar', 3: 'Mer', 4: 'Jeu', 5: 'Ven', 6: 'Sam', 0: 'Dim' }
    return activeDayIndices.map(dow => labels[dow])
  }, [activeDayIndices, isPt])

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    // Build week rows with only active day columns
    const rows: (Date | null)[][] = []
    const firstOfMonth = new Date(year, month, 1)
    const firstDow = firstOfMonth.getDay()
    const mondayOffset = firstDow === 0 ? -6 : 1 - firstDow
    let weekMonday = new Date(year, month, 1 + mondayOffset)

    while (rows.length < 7) {
      const row: (Date | null)[] = []
      for (const dow of activeDayIndices) {
        const dayOffset = dow === 0 ? 6 : dow - 1 // Mon=0 offset, Sun=6 offset
        const date = new Date(weekMonday.getFullYear(), weekMonday.getMonth(), weekMonday.getDate() + dayOffset)
        if (date.getMonth() === month) {
          row.push(date)
        } else {
          row.push(null)
        }
      }
      rows.push(row)
      weekMonday = new Date(weekMonday.getFullYear(), weekMonday.getMonth(), weekMonday.getDate() + 7)
      if (weekMonday.getMonth() > month || weekMonday.getFullYear() > year) break
    }

    return rows.flat()
  }, [currentMonth, activeDayIndices])

  const changeMonth = (dir: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + dir, 1))
  }

  // ---- Actions ----

  const selectMotif = (service: any) => {
    setUseCustomMotif(false)
    setCustomMotif('')
    setSelectedService(service)
    setSelectedPriceTier(null)
    setSelectedTreeWidth(null)
    // Une quantité déjà donnée, au panier ou ici, est reprise ; le client peut la changer.
    setQuantityKnown(parseFloat(serviceQuantities[service?.id]) > 0 ? true : null)
  }

  const toggleCustomMotif = () => {
    if (useCustomMotif) {
      setUseCustomMotif(false)
      setCustomMotif('')
    } else {
      selectMotif(null)
      setUseCustomMotif(true)
    }
  }

  const goToCalendar = () => {
    if (!selectedService && !useCustomMotif) return
    // Si service avec paliers, un palier doit être sélectionné
    if (selectedService && !panierGarde) {
      if (hauteursProposees(selectedService) && !selectedPriceTier) return
      if (selectedPriceTier?.widths && !selectedTreeWidth) return
      if (uniteDuMotif && quantityKnown === null) return
    }
    // Un autre motif remplace le panier, sinon la demande partait pour la prestation du panier.
    if (!panierGarde) setSelectedServices([])
    setStep('calendar')
    setSelectedDate(null)
    setSelectedSlot(null)

    // Pre-fill with connected user data if available
    if (connectedUser) {
      const meta = connectedUser.user_metadata || {}
      const addressParts = [meta.address, meta.postal_code, meta.city].filter(Boolean)
      setBookingForm({
        name: meta.full_name || '',
        email: connectedUser.email || '',
        phone: meta.phone || '',
        address: addressParts.join(', '),
        notes: '',
        cgu: false,
      })
    } else {
      setBookingForm({ name: '', email: '', phone: '', address: '', notes: '', cgu: false })
    }

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const selectDate = (date: Date) => {
    setSelectedDate(date)
    setSelectedSlot(null)
  }

  const submitBooking = async () => {
    if (!selectedDate || !selectedSlot || !bookingForm.name || !bookingForm.phone || !bookingForm.cgu) return
    // L'heure choisie a pu passer depuis le dernier affichage.
    if (!creneauxDu(selectedDate).some((slot) => slot.time === selectedSlot && slot.available)) {
      setSelectedSlot(null)
      setBookingError(t('Ce créneau n\'est plus disponible. Choisissez une autre heure.', 'Este horário já não está disponível. Escolha outra hora.'))
      return
    }
    setSubmitting(true)
    setBookingError(null)

    // Jour choisi en heure locale : toISOString donnait la veille en France, et au Portugal l'été.
    const dateStr = cleDate(selectedDate)

    const { min: totalMin, max: totalMax, partielle } = estimation

    // Note pour le pro, dans la langue de la page ; son tableau de bord y relit « Client: », « Tel: » et « Email: ».
    const quantites = prestationsDemandees.map((p) => quantiteAvecUnite(p, quantiteDe(p), locale))
    const noms = prestationsDemandees.map((p, i) => (quantites[i] ? `${p.name} (${quantites[i]})` : p.name))
    const panier = selectedServices.length > 0
    const demande = [
      panier && `${t('Services', 'Serviços')}: ${noms.join(', ')}`,
      // Sans prestation du catalogue, rien d'autre que la note ne dit le motif.
      !motifDemande?.id && `${t('Motif', 'Motivo')}: ${useCustomMotif ? customMotif : motifDemande?.name}`,
      selectedPriceTier && `${t('Arbre hauteur', 'Altura da árvore')} ${selectedPriceTier.label}`,
      !panier && quantites[0] && `${t('Quantité', 'Quantidade')}: ${quantites[0]}`,
      aMesurer && t('Quantité à mesurer sur place', 'Quantidade a medir no local'),
    ]
    if (totalMax > 0) {
      const titre = partielle ? t('Estimation partielle', 'Estimativa parcial') : t('Estimation', 'Estimativa')
      demande.push(`${titre}: ${montantLisible(totalMin, dateFmtLocale)}–${montantLisible(totalMax, dateFmtLocale)}€`)
    }
    const note = demande.filter(Boolean).map((partie) => `${partie}. `).join('')

    const insertData: any = {
      artisan_id: artisan.id,
      status: 'pending',
      booking_date: dateStr,
      booking_time: selectedSlot,
      duration_minutes: dureeDemandee,
      address: bookingForm.address || t('À définir', 'A definir'),
      notes: `${note}Client: ${bookingForm.name} | Tel: ${bookingForm.phone} | Email: ${bookingForm.email || '-'} | ${bookingForm.notes || ''}`.substring(0, 2000),
      price_ht: totalMin,
      price_ttc: totalMax,
    }

    // Link booking to connected client account
    if (connectedUser?.id) {
      insertData.client_id = connectedUser.id
    }

    if (motifDemande?.id) {
      insertData.service_id = motifDemande.id
    }

    // Get auth token for API call
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) {
      setBookingError(t('Vous devez être connecté pour réserver. Veuillez vous connecter.', 'Tem de iniciar sessão para reservar. Por favor, inicie sessão.'))
      setSubmitting(false)
      return
    }

    // Use API route to bypass RLS
    const bookingRes = await fetch('/api/bookings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(insertData),
    })
    const bookingJson = await bookingRes.json()

    if (!bookingJson.error && bookingJson.data) {
      // Le bouton reste désactivé : /confirmation/ est servie par app/(commun), sous un autre layout racine que cette page,
      // donc Next attend la réponse du serveur puis recharge la page. Le réactiver ici laissait un second clic créer une
      // seconde réservation pendant ce temps.
      router.push(`/confirmation?id=${bookingJson.data.id}`)
      return
    }
    const messageServeur = typeof bookingJson.error === 'string' ? bookingJson.error : null
    let errMsg = messageServeur ?? 'Erreur lors de la réservation. Veuillez réessayer.'
    if (isPt) {
      // La route répond en français (ou en anglais) : message portugais à la place. Le délai minimum de la prestation
      // garde son nombre d'heures ; une session expirée (401) demande de se reconnecter plutôt que de réessayer.
      const delaiMinimum = /délai minimum de (\d+)h/.exec(messageServeur ?? '')
      if (bookingRes.status === 401) errMsg = 'Sessão expirada, por favor inicie sessão novamente.'
      else if (delaiMinimum) errMsg = `Este horário não respeita a antecedência mínima de ${delaiMinimum[1]}h exigida para esta intervenção.`
      else errMsg = 'Erro ao efetuar a reserva. Tente novamente.'
    }
    setBookingError(errMsg)
    setSubmitting(false)
  }

  // ---- Derived ----

  const availableSlots = selectedDate ? creneauxDu(selectedDate) : []
  const canSubmitBooking =
    selectedDate &&
    availableSlots.some((slot) => slot.time === selectedSlot && slot.available) &&
    bookingForm.name.trim() !== '' &&
    bookingForm.phone.trim() !== '' &&
    bookingForm.cgu

  // ---- Loading / Not Found ----

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-yellow border-t-transparent mx-auto"></div>
          <p className="mt-4 text-gray-500">{isPt ? 'A carregar o perfil...' : 'Chargement du profil...'}</p>
        </div>
      </div>
    )
  }

  if (!artisan) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">{isPt ? 'Profissional não encontrado' : 'Artisan non trouvé'}</h1>
          <a href={isPt ? '/pt/pesquisar' : '/fr/recherche'} className="text-yellow hover:underline">
            {isPt ? 'Voltar à pesquisa' : 'Retour à la recherche'}
          </a>
        </div>
      </div>
    )
  }

  const initials = getArtisanInitials(artisan.company_name || '')
  const noteFiche = noteArtisan(artisan)
  const sansAvis = t('Pas encore d\'avis', 'Ainda sem avaliações')

  // =============================================
  // STEP: PROFILE
  // =============================================
  if (step === 'profile') {
    return (
      <div className="min-h-screen bg-warm-gray py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Back button */}
          <button
            onClick={() => router.back()}
            className="flex items-center gap-2 text-text-muted hover:text-yellow transition mb-6"
          >
            <ArrowLeft className="w-5 h-5" />
            {t('Retour', 'Voltar')}
          </button>

          {/* Header Card with gradient banner */}
          <div className="bg-white rounded-2xl shadow-[0_4px_30px_rgba(0,0,0,0.08)] border-[1.5px] border-[#EFEFEF] overflow-hidden mb-8">
            <div className="bg-gradient-to-r from-yellow to-yellow-light p-8">
              <div className="flex flex-col sm:flex-row items-start gap-6">
                {artisan.profile_photo_url ? (
                  <Image
                    src={artisan.profile_photo_url}
                    alt={artisan.company_name}
                    width={96}
                    height={96}
                    className="w-24 h-24 rounded-full object-cover shadow-lg flex-shrink-0 border-4 border-white"
                  />
                ) : (
                  <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center text-3xl font-bold text-yellow shadow-lg flex-shrink-0">
                    {initials}
                  </div>
                )}
                <div className="flex-1 text-white">
                  <h1 className="font-display text-3xl font-black mb-2 tracking-[-0.03em]">{artisan.company_name}</h1>
                  <div className="flex flex-wrap items-center gap-4 mb-3">
                    <div className="flex items-center gap-1">
                      {noteFiche === null ? <span className="opacity-90">{sansAvis}</span> : (<>
                        <Star className="w-5 h-5 fill-white" />
                        <span className="text-xl font-semibold">{noteFiche}</span>
                        <span className="opacity-90">({artisan.rating_count || 0} {t('avis', 'avaliações')})</span>
                      </>)}
                    </div>
                    {artisan.verified && (
                      <span className="bg-white text-yellow px-3 py-1 rounded-full text-sm font-semibold flex items-center gap-1">
                        <Check className="w-4 h-4" /> {t('Vérifié', 'Verificado')}
                      </span>
                    )}
                    <button
                      onClick={async () => {
                        try {
                          const { supabase: sb } = await import('@/lib/supabase')
                          const { data: { session } } = await sb.auth.getSession()
                          if (!session) { window.location.href = '/auth/login'; return }
                          if (isFavorited) {
                            await fetch(`/api/favorites?artisan_id=${artisan.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.access_token}` } })
                            setIsFavorited(false)
                          } else {
                            await fetch('/api/favorites', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ artisan_id: artisan.id }) })
                            setIsFavorited(true)
                          }
                        } catch { /* silent */ }
                      }}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition ${isFavorited ? 'bg-red-500 text-white' : 'bg-white/20 text-white hover:bg-white/30'}`}
                      title={isFavorited ? (isPt ? 'Remover dos favoritos' : 'Retirer des favoris') : (isPt ? 'Adicionar aos favoritos' : 'Ajouter aux favoris')}
                    >
                      {isFavorited ? '❤️' : '🤍'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 opacity-90">
                    <MapPin className="w-4 h-4" />
                    <span>{formatInterventionZone(artisan, isPt, t)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-8">
              {/* About */}
              <div className="mb-8">
                <h2 className="font-display text-2xl font-black text-dark mb-4 tracking-[-0.02em]">{t('À propos', 'Sobre')}</h2>
                <p className="text-mid leading-relaxed">
                  {cleanBio(artisan.bio) || t('Artisan professionnel disponible pour vos projets.', 'Profissional disponível para os seus projetos.')}
                </p>
              </div>

              {/* Délai de visite, visite gratuite ou payante, début des travaux, rapport pour l'assurance (choix du pro) */}
              <ConditionsInterventionAffichage conditions={conditions} langue={isPt ? 'pt' : 'fr'} variante="fiche" />

              {/* Carnet de visite */}
              <div className="mb-8">
                <button
                  onClick={() => setShowBusinessCard(!showBusinessCard)}
                  className="w-full flex items-center justify-between group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center">
                      <FileText className="w-5 h-5 text-yellow" />
                    </div>
                    <h2 className="font-display text-2xl font-black text-dark tracking-[-0.02em] group-hover:text-yellow transition">{t('Carnet de visite', 'Cartão de visita')}</h2>
                  </div>
                  <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform duration-300 ${showBusinessCard ? 'rotate-180' : ''}`} />
                </button>

                <div className={`overflow-hidden transition-all duration-300 ease-in-out ${showBusinessCard ? 'max-h-[800px] opacity-100 mt-6' : 'max-h-0 opacity-0'}`}>
                  <div className="bg-gradient-to-br from-gray-50 to-amber-50/30 rounded-2xl border border-gray-100 p-6">
                    <div className="grid sm:grid-cols-2 gap-4">
                      {/* Nom de l'entreprise */}
                      {artisan.company_name && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <Building2 className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Entreprise', 'Empresa')}</div>
                            <div className="font-semibold text-gray-900">{artisan.company_name}</div>
                          </div>
                        </div>
                      )}

                      {/* Forme juridique */}
                      {artisan.legal_form && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <FileText className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Forme juridique', 'Forma jurídica')}</div>
                            <div className="font-semibold text-gray-900">{artisan.legal_form}</div>
                          </div>
                        </div>
                      )}

                      {/* SIRET */}
                      {artisan.siret && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <Shield className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('SIRET', 'NIF')}</div>
                            <div className="font-semibold text-gray-900 font-mono text-sm">{artisan.siret}</div>
                          </div>
                        </div>
                      )}

                      {/* Code NAF */}
                      {artisan.naf_code && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <FileText className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Code NAF', 'Código CAE')}</div>
                            <div className="font-semibold text-gray-900">{artisan.naf_code}{artisan.naf_label ? `, ${artisan.naf_label}` : ''}</div>
                          </div>
                        </div>
                      )}

                      {/* Adresse - éviter la duplication CP/ville si déjà inclus dans company_address */}
                      {(artisan.company_address || artisan.company_city) && (() => {
                        const rawAddr = (artisan.company_address || '').trim()
                        const normalizedAddr = rawAddr && rawAddr === rawAddr.toUpperCase() ? titleCaseAddress(rawAddr) : rawAddr
                        const hasPostalInAddr = /\b\d{5}\b/.test(normalizedAddr)
                        const cityLine = hasPostalInAddr
                          ? ''
                          : [artisan.company_postal_code, artisan.company_city].filter(Boolean).join(' ')
                        return (
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                              <MapPin className="w-4.5 h-4.5 text-yellow" />
                            </div>
                            <div>
                              <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Adresse', 'Morada')}</div>
                              <div className="font-semibold text-gray-900 text-sm">
                                {normalizedAddr && <span>{normalizedAddr}{cityLine ? <br /> : null}</span>}
                                {cityLine && <span>{cityLine}</span>}
                              </div>
                            </div>
                          </div>
                        )
                      })()}

                      {/* Téléphone */}
                      {artisan.phone && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <Phone className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Téléphone', 'Telefone')}</div>
                            <a href={`tel:${artisan.phone.replace(/\s/g, '')}`} className="font-semibold text-gray-900 hover:text-yellow transition">
                              {artisan.phone}
                            </a>
                          </div>
                        </div>
                      )}

                      {/* Email */}
                      {artisan.email && (
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                            <Mail className="w-4.5 h-4.5 text-yellow" />
                          </div>
                          <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">Email</div>
                            <a href={`mailto:${artisan.email}`} className="font-semibold text-gray-900 hover:text-yellow transition text-sm break-all">
                              {artisan.email}
                            </a>
                          </div>
                        </div>
                      )}

                      {/* Zone d'intervention */}
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center shadow-sm flex-shrink-0 mt-0.5">
                          <Search className="w-4.5 h-4.5 text-yellow" />
                        </div>
                        <div>
                          <div className="text-xs text-gray-500 font-medium uppercase tracking-wide">{t('Zone d\'intervention', 'Zona de atuação')}</div>
                          <div className="font-semibold text-gray-900">{formatInterventionZone(artisan, isPt, t)}</div>
                        </div>
                      </div>
                    </div>

                    {/* Photos / Réalisations dans le carnet de visite */}
                    {artisan.portfolio_photos && Array.isArray(artisan.portfolio_photos) && artisan.portfolio_photos.length > 0 && (
                      <div className="mt-6 pt-5 border-t border-gray-200/60">
                        <h3 className="font-bold text-gray-900 mb-3 flex items-center gap-2">
                          📸 {t('Réalisations', 'Realizações')}
                          <span className="text-xs text-gray-500 font-normal">({artisan.portfolio_photos.length} {t('photo', 'foto')}{artisan.portfolio_photos.length > 1 ? 's' : ''})</span>
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {artisan.portfolio_photos.slice(0, 6).map((photo: any, idx: number) => (
                            <div
                              key={photo.id || idx}
                              className="relative aspect-square rounded-xl overflow-hidden bg-gray-100 group cursor-pointer"
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                // portfolio_photos est modifiable par l'artisan : seules les photos du stockage Supabase s'ouvrent (jamais d'URL javascript: ni de site tiers)
                                safeOpen(photo.url, { allowedOrigins: originesSupabase() })
                              }}
                              onKeyDown={surActivationClavier(() => safeOpen(photo.url, { allowedOrigins: originesSupabase() }))}
                            >
                              <Image
                                src={photo.url}
                                alt={photo.title || t('Réalisation', 'Realização')}
                                fill
                                sizes="(max-width: 768px) 50vw, 25vw"
                                className="object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all" />
                              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2 translate-y-full group-hover:translate-y-0 transition-transform">
                                <div className="text-white text-xs font-semibold truncate">{photo.title || t('Réalisation', 'Realização')}</div>
                                {photo.category && <div className="text-gray-300 text-[10px]">{photo.category}</div>}
                              </div>
                            </div>
                          ))}
                        </div>
                        {artisan.portfolio_photos.length > 6 && (
                          <p className="text-sm text-gray-500 mt-2.5 text-center">+ {artisan.portfolio_photos.length - 6} {t('autres réalisations', 'outras realizações')}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <ServicesGrid
                services={services}
                selectedServices={selectedServices}
                setSelectedServices={setSelectedServices}
                serviceQuantities={serviceQuantities}
                setServiceQuantities={setServiceQuantities}
                showEstimateModal={showEstimateModal}
                setShowEstimateModal={setShowEstimateModal}
                locale={locale}
                isPt={isPt}
                dateFmtLocale={dateFmtLocale}
                connectedUser={connectedUser}
                setSelectedService={selectMotif}
                setSelectedDate={setSelectedDate}
                setSelectedSlot={setSelectedSlot}
                setBookingForm={setBookingForm}
                setStep={setStep}
                t={t}
              />

              {/* ── Avis Clients (style Google) ── */}
              <AvisSection artisanId={artisan.id} locale={dateFmtLocale} ratingAvg={artisan.rating_avg} ratingCount={artisan.rating_count} />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // =============================================
  // STEP: MOTIF (Choix du motif d'intervention)
  // =============================================
  if (step === 'motif') {
    const hasSelection = selectedService !== null || (useCustomMotif && customMotif.trim() !== '')
    // Quantité donnée à cette étape et son montant ; vides si elle manque, ou pour une prestation « Sur devis ».
    const quantiteDuMotif = motifDemande ? quantiteAvecUnite(motifDemande, quantiteDe(motifDemande), locale) : ''
    const { min, max } = estimationDemande([motifDemande].filter(Boolean), quantiteDe)
    const montantDuMotif = max > 0 ? fourchette(min, max) : ''
    const surface = uniteDuMotif === 'm2' || uniteDuMotif === 'ml'
    const libellesUnites = isPt ? UNIT_LABELS_PT : UNIT_LABELS

    return (
      <div className="min-h-screen bg-warm-gray pb-32">
        {/* Breadcrumb */}
        <div className="bg-white border-b border-border">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
            <nav className="flex items-center gap-2 text-sm text-text-muted">
              <Link href={isPt ? '/pt/' : '/fr/'} className="hover:text-yellow transition flex items-center gap-1">
                <Home className="w-3.5 h-3.5" />
                {isPt ? 'Início' : 'Accueil'}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <Link href={isPt ? '/pt/pesquisar' : '/fr/recherche'} className="hover:text-yellow transition flex items-center gap-1">
                <Search className="w-3.5 h-3.5" />
                {isPt ? 'Pesquisar' : 'Recherche'}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-dark font-medium">{isPt ? 'Escolher o motivo' : 'Choisir le motif'}</span>
            </nav>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Page header */}
          <div className="text-center mb-8">
            <h1 className="font-display text-3xl md:text-4xl font-black text-dark mb-2 tracking-[-0.03em]">
              {'\uD83D\uDD27'} {t('Choisissez votre motif d\'intervention', 'Escolha o motivo da interven\u00E7\u00E3o')}
            </h1>
            <p className="text-text-muted text-lg">
              {t('S\u00E9lectionnez le service souhait\u00E9 pour continuer votre r\u00E9servation', 'Selecione o servi\u00E7o pretendido para continuar a sua reserva')}
            </p>
          </div>

          {/* Artisan recap card */}
          <div className="bg-white rounded-2xl border-[1.5px] border-[#EFEFEF] p-4 mb-8 flex items-center gap-4 max-w-lg mx-auto">
            <div className="w-14 h-14 bg-yellow rounded-full flex items-center justify-center text-lg font-bold text-white flex-shrink-0">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display font-bold text-dark truncate">{artisan.company_name}</h3>
              <p className="text-sm text-text-muted truncate">
                {artisan.categories?.[0] || t('Artisan professionnel', 'Profissional certificado')}
              </p>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              {noteFiche === null ? <span className="text-xs text-text-muted text-right max-w-16 sm:max-w-none">{sansAvis}</span> : (<>
                <Star className="w-4 h-4 fill-[#FFC107] text-yellow" />
                <span className="font-semibold text-sm">{noteFiche}</span>
              </>)}
            </div>
          </div>

          {/* Motifs grid - élagage dédupliqué en 1 seule carte */}
          {(() => {
            let elagSeen = false
            const displayedServices = services.reduce<any[]>((acc, svc) => {
              if (estElagage(svc.name)) {
                if (!elagSeen) {
                  elagSeen = true
                  acc.push({
                    // La taille d'arbre déjà choisie, sinon la première du catalogue
                    ...([selectedService, porteuse, ...selectedServices]
                      .find((choix) => services.some((s) => s.id === choix?.id && estElagage(s.name))) ?? svc),
                    name: t('Élagage arbre', 'Poda de árvores'),
                    description: t(
                      'Taille et soin de vos arbres selon leur hauteur et envergure de feuillage.',
                      'Poda e cuidados das suas árvores conforme altura e envergadura da folhagem.'
                    ),
                  })
                }
              } else {
                acc.push(svc)
              }
              return acc
            }, [])

            return (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {displayedServices.map((service) => {
              const isSelected = selectedService?.id === service.id && !useCustomMotif
              const priceInfo = prixDuMotif(service, locale)
              // Le panier gardé, la hauteur ne se demande plus, sauf d'un arbre sans taille : elle est alors facultative.
              const tiers = panierGarde && !hauteursProposees(porteuse) ? undefined : hauteursProposees(service)
              return (
                <div key={service.id} className="flex flex-col gap-2">
                  <div
                    onClick={() => selectMotif(service)}
                    className={`relative bg-white rounded-2xl p-5 cursor-pointer transition-all duration-200 border-[1.5px] ${
                      isSelected
                        ? 'border-yellow bg-warm-gray shadow-lg -translate-y-1'
                        : 'border-[#EFEFEF] hover:border-yellow hover:shadow-[0_4px_20px_rgba(255,214,0,0.15)] hover:-translate-y-0.5'
                    }`}
                  >
                    {isSelected && (
                      <div className="absolute top-3 right-3 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                    )}

                    <div className="text-3xl mb-3">{getServiceEmoji(service.name)}</div>
                    <h3 className="font-bold text-dark mb-1">{service.name}</h3>
                    <p className="text-sm text-text-muted mb-4 line-clamp-2">{(service.description || '').replace(/\s*\[(?:unit|scope|min|max):[^\]]*\]\s*/g, '').trim()}</p>

                    {/* Smart price */}
                    <div className="pt-3 border-t border-gray-100">
                      {priceInfo.type === 'devis' && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-1 rounded-full">
                          📋 {isPt ? 'Sob orçamento, entraremos em contacto' : 'Sur devis, nous vous contacterons'}
                        </span>
                      )}
                      {priceInfo.type === 'per_sqm' && (
                        <span className="text-sm font-semibold text-yellow">📐 {priceInfo.label}</span>
                      )}
                      {priceInfo.type === 'per_ml' && (
                        <span className="text-sm font-semibold text-yellow">📏 {priceInfo.label}</span>
                      )}
                      {priceInfo.type === 'hourly' && (
                        <span className="text-sm font-semibold text-yellow">⏱ {priceInfo.label}</span>
                      )}
                      {priceInfo.type === 'tiered' && (
                        <span className="text-sm font-semibold text-yellow">🌳 {t('Tarif selon hauteur & envergure', 'Preço conforme altura e envergadura')}</span>
                      )}
                      {priceInfo.type === 'fixed' && (
                        <span className="text-lg font-bold text-yellow">{priceInfo.label}</span>
                      )}
                    </div>

                    {/* Jour dispo */}
                    {Object.keys(dayServicesConfig).some(k => dayServicesConfig[k]?.length > 0) && (
                      <div className="mt-2 pt-2 border-t border-gray-50">
                        <div className="flex flex-wrap gap-1">
                          {(isPt ? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] : ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']).map((dayName, i) => {
                            const dayNum = i === 6 ? 0 : i + 1
                            // Filtrer la dispo par la plage qui correspond au mode du service
                            const avail = availability.find(a => a.day_of_week === dayNum && a.is_available && matchesSlot(a, slotTypeForService(service)))
                            const serviceOk = isServiceAvailableOnDay(service.id, dayNum)
                            return (
                              <span key={dayNum} className={`text-[10px] px-1.5 py-0.5 rounded ${avail && serviceOk ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                {dayName}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sélecteur hauteur × largeur (élagage) */}
                  {isSelected && tiers && (
                    <div className="bg-amber-50 border-2 border-yellow rounded-xl p-4 flex flex-col gap-4">

                      {/* ── Étape 1 : Hauteur ── */}
                      <div>
                        <p className="text-sm font-bold text-gray-900 mb-3">📏 {t('Hauteur de l\'arbre', 'Altura da árvore')}</p>
                        <div className="flex flex-col gap-2">
                          {tiers.map((tier) => (
                            <button
                              key={tier.label}
                              onClick={(e) => { e.stopPropagation(); setSelectedPriceTier(tier); setSelectedTreeWidth(null) }}
                              className={`flex items-center justify-between px-4 py-2.5 rounded-lg border-2 transition text-sm font-semibold ${
                                selectedPriceTier?.label === tier.label
                                  ? 'border-yellow bg-yellow text-gray-900'
                                  : 'border-gray-200 bg-white hover:border-yellow text-gray-700'
                              }`}
                            >
                              <span>🌳 {tier.label}</span>
                              {selectedPriceTier?.label !== tier.label && (
                                <span className="text-xs text-gray-500 font-normal">{isPt ? 'Selecionar' : 'Sélectionner'}</span>
                              )}
                            </button>
                          ))}
                        </div>
                        {!selectedPriceTier && !panierGarde && (
                          <p className="text-xs text-amber-700 mt-2">⚠️ {t('Sélectionnez une hauteur pour continuer', 'Selecione uma altura para continuar')}</p>
                        )}
                      </div>

                      {/* ── Étape 2 : Largeur/Envergure (affiché après hauteur) ── */}
                      {selectedPriceTier?.widths && (
                        <div>
                          <p className="text-sm font-bold text-gray-900 mb-3">📐 {t('Envergure du feuillage (largeur)', 'Envergadura da folhagem (largura)')}</p>
                          <div className="flex flex-col gap-2">
                            {selectedPriceTier.widths.map((w) => (
                              <button
                                key={w.label}
                                onClick={(e) => { e.stopPropagation(); setSelectedTreeWidth(w) }}
                                className={`flex items-center justify-between px-4 py-2.5 rounded-lg border-2 transition text-sm font-semibold ${
                                  selectedTreeWidth?.label === w.label
                                    ? 'border-yellow bg-yellow text-gray-900'
                                    : 'border-gray-200 bg-white hover:border-yellow text-gray-700'
                                }`}
                              >
                                <span>🌿 {w.label}</span>
                                <span className={`font-bold ${selectedTreeWidth?.label === w.label ? 'text-gray-900' : 'text-yellow'}`}>
                                  {w.price}
                                </span>
                              </button>
                            ))}
                          </div>
                          {!selectedTreeWidth && (
                            <p className="text-xs text-amber-700 mt-2">⚠️ {t('Sélectionnez l\'envergure pour obtenir le tarif', 'Selecione a envergadura para obter o preço')}</p>
                          )}
                        </div>
                      )}

                    </div>
                  )}

                  {/* ── Widget superficie / mètres linéaires / quantité ── */}
                  {isSelected && !panierGarde && uniteDuMotif && (
                    <div className="bg-amber-50 border-2 border-yellow rounded-xl p-4 flex flex-col gap-3">
                      <p className="text-sm font-bold text-gray-900">
                        📐 {surface
                          ? t('Connaissez-vous la superficie à traiter ?', 'Sabe qual é a área a tratar?')
                          : t('Connaissez-vous la quantité ?', 'Sabe qual é a quantidade?')}
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); setQuantityKnown(true) }}
                          className={`flex-1 py-2.5 rounded-lg border-2 text-sm font-semibold transition ${
                            quantityKnown === true
                              ? 'border-yellow bg-yellow text-gray-900'
                              : 'border-gray-200 bg-white hover:border-yellow text-gray-700'
                          }`}
                        >
                          ✅ {t('Oui, je connais', 'Sim, sei')}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setQuantityKnown(false) }}
                          className={`flex-1 py-2.5 rounded-lg border-2 text-sm font-semibold transition ${
                            quantityKnown === false
                              ? 'border-gray-600 bg-gray-600 text-white'
                              : 'border-gray-200 bg-white hover:border-gray-400 text-gray-700'
                          }`}
                        >
                          ❌ {t('Non / à estimer', 'Não / a estimar')}
                        </button>
                      </div>

                      {quantityKnown === true && (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            value={serviceQuantities[service.id] || ''}
                            onChange={(e) => setServiceQuantities((q) => ({ ...q, [service.id]: e.target.value }))}
                            onClick={(e) => e.stopPropagation()}
                            placeholder={surface ? 'ex: 150' : 'ex: 3'}
                            className="flex-1 px-4 py-2.5 border-2 border-gray-200 rounded-lg focus:border-yellow focus:outline-none text-sm"
                          />
                          <span className="text-sm font-semibold text-gray-700 whitespace-nowrap">
                            {uniteDuMotif === 'ml' ? t('mètres linéaires', 'metros lineares') : libellesUnites[uniteDuMotif] ?? uniteDuMotif}
                          </span>
                        </div>
                      )}

                      {quantityKnown === true && montantDuMotif && (
                        <div className="bg-white border-2 border-yellow rounded-lg px-4 py-3">
                          <p className="text-xs text-gray-500 mb-1">💰 {t('Estimation du prix', 'Estimativa do preço')}</p>
                          <p className="text-lg font-bold text-gray-900">
                            {montantDuMotif} {t('pour', 'para')} {quantiteDuMotif}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">{t('* Estimation indicative. Le montant final dépendra des conditions d\'accès et de la complexité des travaux.', '* Estimativa indicativa. O valor final dependerá das condições de acesso e da complexidade dos trabalhos.')}</p>
                        </div>
                      )}

                      {quantityKnown === false && (
                        <p className="text-sm text-gray-600 bg-white rounded-lg px-3 py-2 border border-gray-200">
                          {t('Pas de problème, l\'artisan mesurera et vous confirmera le prix sur place. ✓', 'Não há problema, o profissional fará a medição e confirmará o preço no local. ✓')}
                        </p>
                      )}

                      {quantityKnown === null && (
                        <p className="text-xs text-amber-700">⚠️ {t('Répondez pour continuer vers le calendrier', 'Responda para continuar para o calendário')}</p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            {/* "Autre intervention" card */}
            <div
              onClick={toggleCustomMotif}
              className={`bg-white rounded-xl p-5 cursor-pointer transition-all duration-200 border-2 border-dashed flex flex-col ${
                useCustomMotif
                  ? 'border-yellow bg-warm-gray shadow-lg -translate-y-1'
                  : 'border-gray-300 hover:border-yellow hover:shadow-md hover:-translate-y-0.5'
              }`}
            >
              {useCustomMotif && (
                <div className="absolute top-3 right-3 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                  <Check className="w-4 h-4 text-white" />
                </div>
              )}
              <div className="text-3xl mb-3">{'\u2795'}</div>
              <h3 className="font-bold text-gray-900 mb-1">{isPt ? 'Outra intervenção' : 'Autre intervention'}</h3>
              <p className="text-sm text-gray-500 mb-4">{isPt ? 'Descreva a sua necessidade abaixo' : 'Décrivez votre besoin ci-dessous'}</p>
              {useCustomMotif && (
                <textarea
                  value={customMotif}
                  onChange={(e) => setCustomMotif(e.target.value)}
                  maxLength={1500}
                  onClick={(e) => e.stopPropagation()}
                  placeholder={t('Décrivez votre problème ou le service souhaité...', 'Descreva o seu problema ou o serviço pretendido...')}
                  rows={3}
                  className="w-full p-3 border-2 border-gray-200 rounded-lg focus:border-yellow focus:outline-none transition resize-none text-sm mt-auto"
                />
              )}
            </div>
          </div>
            )
          })()}
        </div>

        {/* Fixed bottom bar */}
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] z-50">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              {hasSelection ? (
                <div>
                  <p className="text-sm text-gray-500">{t('Motif sélectionné', 'Motivo selecionado')}</p>
                  <p className="font-semibold text-gray-900 truncate">
                    {useCustomMotif
                      ? `${t('Autre :', 'Outro:')} ${customMotif || '...'}`
                      : selectedService?.name}
                  </p>
                  {selectedService && (() => {
                    const pi = prixDuMotif(selectedService, locale)
                    // Le barème et « Sur devis » viennent en français : sous /pt, « Sob orçamento » comme sur les cartes du motif.
                    let label = isPt && pi.label === 'Sur devis' ? 'Sob orçamento' : pi.label
                    if (selectedPriceTier) {
                      const envergure = selectedTreeWidth ? ` · ${selectedTreeWidth.label}, ${selectedTreeWidth.price}` : ', ?'
                      label = `🌳 ${selectedPriceTier.label}${selectedPriceTier.widths ? envergure : ''}`
                    } else if (quantiteDuMotif) {
                      label = `📐 ${quantiteDuMotif} → ${montantDuMotif || label}`
                    } else if (aMesurer) {
                      label = `📐 ${label} · ${surface ? t('superficie à mesurer sur place', 'área a medir no local') : t('quantité à évaluer sur place', 'quantidade a avaliar no local')}`
                    }
                    return <p className="text-sm text-yellow font-semibold">{label}</p>
                  })()}
                </div>
              ) : (
                <p className="text-gray-500 text-sm">{t('Aucun motif sélectionné', 'Nenhum motivo selecionado')}</p>
              )}
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                onClick={() => {
                  setStep('profile')
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className="px-5 py-2.5 bg-white text-gray-600 border-2 border-gray-200 rounded-lg font-semibold hover:bg-gray-50 transition text-sm"
              >
                {t('Annuler', 'Cancelar')}
              </button>
              <button
                onClick={goToCalendar}
                disabled={!hasSelection}
                className="px-6 py-2.5 bg-yellow hover:bg-yellow-light text-gray-900 rounded-lg font-semibold transition text-sm disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {t('Continuer vers le calendrier', 'Continuar para o calendário')}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // =============================================
  // STEP: CALENDAR (Choisissez votre créneau)
  // =============================================
  if (step === 'calendar') {
    return (
      <div className="min-h-screen bg-warm-gray">
        {/* Breadcrumb */}
        <div className="bg-white border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
            <nav className="flex items-center gap-2 text-sm text-text-muted">
              <Link href={isPt ? '/pt/' : '/fr/'} className="hover:text-yellow transition flex items-center gap-1">
                <Home className="w-3.5 h-3.5" />
                {isPt ? 'Início' : 'Accueil'}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <button
                onClick={() => {
                  setStep('motif')
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className="hover:text-yellow transition"
              >
                {isPt ? 'Escolher o motivo' : 'Choisir le motif'}
              </button>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-dark font-medium">{isPt ? 'Calendário' : 'Calendrier'}</span>
            </nav>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Page header */}
          <div className="text-center mb-8">
            <h1 className="font-display text-3xl md:text-4xl font-black text-dark mb-2 tracking-[-0.03em]">
              {t('Choisissez votre créneau', 'Escolha o seu horário')}
            </h1>
            <p className="text-text-muted text-lg">
              {t('Sélectionnez une date et un horaire disponible', 'Selecione uma data e um horário disponível')}
            </p>
          </div>

          {/* Bandeau visite & devis si motif en validation manuelle */}
          {motifDemande?.validation_auto === false && (
            <div className="max-w-3xl mx-auto mb-6 flex items-start gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl">
              <span className="text-xl flex-shrink-0">🔍</span>
              <div className="text-sm text-amber-900">
                <strong>{t('Visite & devis', 'Visita e orçamento')}</strong>, {t('Ce motif nécessite une inspection sur place. L’artisan vous confirmera le RDV après avoir validé votre demande, puis vous remettra un devis avant l’intervention.', 'este motivo requer uma inspeção no local. O profissional confirma a marcação depois de validar o seu pedido e envia-lhe um orçamento antes da intervenção.')}
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-3 gap-8">
            {/* Left column: Calendar + Time slots (2/3) */}
            <div className="lg:col-span-2 space-y-6">
              {/* Calendar */}
              <div className="bg-white rounded-2xl p-6 border-[1.5px] border-[#EFEFEF]">
                <div className="flex items-center justify-between mb-6">
                  <button
                    onClick={() => changeMonth(-1)}
                    className="p-2 hover:bg-gray-100 rounded-lg transition"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <h3 className="font-display font-bold text-xl text-dark">
                    {getMonthName(currentMonth.getMonth(), dateFmtLocale)} {currentMonth.getFullYear()}
                  </h3>
                  <button
                    onClick={() => changeMonth(1)}
                    className="p-2 hover:bg-gray-100 rounded-lg transition"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                {/* Day headers */}
                <div className="grid gap-1 mb-2" style={{ gridTemplateColumns: `repeat(${activeDayIndices.length}, 1fr)` }}>
                  {dayHeaders.map((d) => (
                    <div key={d} className="text-center text-sm font-semibold text-gray-500 py-2">
                      {d}
                    </div>
                  ))}
                </div>

                {/* Calendar grid */}
                <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${activeDayIndices.length}, 1fr)` }}>
                  {calendarDays.map((date, i) => {
                    if (!date) return <div key={`empty-${i}`} />
                    const available = isDateAvailableForService(date, motifDemande?.id || null)
                    const isSelected = selectedDate?.toDateString() === date.toDateString()
                    const isTodayDate = isToday(date)

                    return (
                      <button
                        key={date.toISOString()}
                        onClick={() => available && selectDate(date)}
                        disabled={!available}
                        className={`aspect-square rounded-lg flex items-center justify-center text-sm font-medium transition-all ${
                          isSelected
                            ? 'bg-yellow text-gray-900 shadow-md font-bold'
                            : available
                              ? isTodayDate
                                ? 'bg-blue-100 text-blue-700 hover:bg-yellow hover:text-gray-900 font-semibold'
                                : 'hover:bg-amber-100 text-gray-700'
                              : 'text-gray-300 cursor-not-allowed line-through'
                        }`}
                      >
                        {date.getDate()}
                      </button>
                    )
                  })}
                </div>

                {/* Legend */}
                <div className="mt-5 pt-4 border-t border-gray-100 flex flex-wrap items-center gap-4 text-xs text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-blue-100 border border-blue-300"></span>
                    {t('Aujourd\'hui', 'Hoje')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-yellow"></span>
                    {t('Sélectionné', 'Selecionado')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-gray-200"></span>
                    {t('Indisponible', 'Indisponível')}
                  </span>
                </div>
              </div>

              {/* Time slots */}
              <div className="bg-white rounded-2xl p-6 border-[1.5px] border-[#EFEFEF]">
                {selectedDate ? (
                  <>
                    <h3 className="font-bold text-lg mb-1">
                      {t('Créneaux du', 'Horários de')} {getDayName(selectedDate.getDay(), dateFmtLocale)} {selectedDate.getDate()}{' '}
                      {isPt && 'de '}{getMonthName(selectedDate.getMonth(), dateFmtLocale)}
                    </h3>
                    {selectedPriceTier && (
                      <p className="text-sm text-amber-700 font-semibold mb-3">
                        🌳 {t('Élagage', 'Poda')} {selectedPriceTier.label}{selectedTreeWidth ? ` · ${selectedTreeWidth.label}, ${selectedTreeWidth.price}` : ''}
                      </p>
                    )}
                    <p className="text-sm text-gray-500 mb-5">
                      {t('Sélectionnez l\'heure de début d\'intervention', 'Selecione a hora de início da intervenção')}
                    </p>

                    {availableSlots.length > 0 ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                        {availableSlots.map((slot) => (
                          <button
                            key={slot.time}
                            onClick={() => { if (slot.available) { setSelectedSlot(slot.time); setBookingError(null) } }}
                            disabled={!slot.available}
                            className={`p-3 rounded-xl text-center font-semibold text-sm transition-all ${
                              !slot.available
                                ? 'bg-gray-100 text-gray-400 cursor-not-allowed line-through'
                                : selectedSlot === slot.time
                                  ? 'bg-yellow text-dark shadow-md'
                                  : 'bg-warm-gray hover:bg-amber-100 text-mid border-[1.5px] border-[#E0E0E0] hover:border-yellow'
                            }`}
                          >
                            {slot.time}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <Calendar className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p className="font-medium">{t('Aucun créneau disponible', 'Nenhum horário disponível')}</p>
                        <p className="text-sm">{t('Tous les créneaux sont pris ce jour', 'Todos os horários estão ocupados neste dia')}</p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-16 text-gray-500">
                    <Calendar className="w-16 h-16 mx-auto mb-4 opacity-40" />
                    <p className="font-medium text-lg">{t('Sélectionnez une date', 'Selecione uma data')}</p>
                    <p className="text-sm">{t('Choisissez un jour disponible dans le calendrier ci-dessus', 'Escolha um dia disponível no calendário acima')}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Booking summary sidebar (1/3) */}
            <div className="lg:col-span-1">
              <div className="sticky top-8 space-y-6">
                {/* Artisan card */}
                <div className="bg-white rounded-2xl border-[1.5px] border-yellow p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-12 h-12 bg-yellow rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                      {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-display font-bold text-dark truncate">{artisan.company_name}</h4>
                      <div className="flex items-center gap-1 text-sm">
                        {noteFiche === null ? <span className="text-gray-500">{sansAvis}</span> : (<>
                          <Star className="w-3.5 h-3.5 fill-[#FFC107] text-yellow" />
                          <span className="font-medium">{noteFiche}</span>
                          <span className="text-gray-500">({artisan.rating_count || 0})</span>
                        </>)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Summary card */}
                <div className="bg-white rounded-2xl p-5 border-[1.5px] border-[#EFEFEF]">
                  <h4 className="font-display font-bold text-dark mb-4">{t('Récapitulatif', 'Resumo')}</h4>
                  <div className="space-y-3 text-sm">

                    {/* ── Services détaillés ── */}
                    {(() => {
                      const serviceList = prestationsDemandees
                      if (serviceList.length === 0 && !useCustomMotif) {
                        return (
                          <div className="flex justify-between">
                            <span className="text-text-muted">{t('Service', 'Serviço')}</span>
                            <span className="font-medium">-</span>
                          </div>
                        )
                      }
                      if (useCustomMotif) {
                        return (
                          <div className="flex justify-between">
                            <span className="text-text-muted">{t('Service', 'Serviço')}</span>
                            <span className="font-medium text-right max-w-[65%]">{t('Autre intervention', 'Outra intervenção')}{customMotif ? t(` : ${customMotif}`, `: ${customMotif}`) : ''}</span>
                          </div>
                        )
                      }
                      return (
                        <div>
                          <span className="text-text-muted text-xs uppercase tracking-wider font-semibold">{t('Service', 'Serviço')}{serviceList.length > 1 ? 's' : ''}</span>
                          <div className="mt-2 space-y-2">
                            {serviceList.map(svc => {
                              // Sa part du total : rien si elle est « Sur devis » ou si sa quantité manque.
                              const { min: minVal, max: maxVal } = estimationDemande([svc], quantiteDe)

                              const detail = [
                                selectedPriceTier && svc.id === motifDemande?.id && `${t('Hauteur', 'Altura')} ${selectedPriceTier.label}`,
                                selectedTreeWidth?.label,
                                quantiteAvecUnite(svc, quantiteDe(svc), locale),
                                aMesurer && t('À mesurer sur place', 'A medir no local'),
                              ].filter(Boolean).join(' · ')

                              return (
                                <div key={svc.id} className="bg-[#FAFAFA] rounded-lg px-3 py-2">
                                  <div className="flex justify-between items-start gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="font-semibold text-dark text-[13px] leading-tight">{getServiceEmoji(svc.name)} {svc.name}</p>
                                      {detail && <p className="text-[11px] text-gray-500 mt-0.5">{detail}</p>}
                                    </div>
                                    <div className="text-right flex-shrink-0">
                                      {maxVal === 0 ? (
                                        <span className="text-blue-600 text-xs font-semibold">{isPt ? 'Sob orçamento' : 'Sur devis'}</span>
                                      ) : minVal === maxVal ? (
                                        <span className="text-yellow font-bold text-xs">{montantLisible(minVal, dateFmtLocale)} &euro;</span>
                                      ) : (
                                        <span className="text-yellow font-bold text-xs">{montantLisible(minVal, dateFmtLocale)} – {montantLisible(maxVal, dateFmtLocale)} &euro;</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}

                    <div className="flex justify-between">
                      <span className="text-gray-500">{t('Date', 'Data')}</span>
                      <span className="font-medium">
                        {selectedDate
                          ? t(`${selectedDate.getDate()} ${getMonthName(selectedDate.getMonth(), dateFmtLocale)} ${selectedDate.getFullYear()}`,
                            `${selectedDate.getDate()} de ${getMonthName(selectedDate.getMonth(), dateFmtLocale)} de ${selectedDate.getFullYear()}`)
                          : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">{isPt ? 'Hora' : 'Heure'}</span>
                      <span className="font-medium">{selectedSlot || '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">{isPt ? 'Duração' : 'Durée'}</span>
                      <span className="font-medium">
                        {prestationsDemandees.length > 0 ? formatDuration(dureeDemandee) : '~1h'}
                      </span>
                    </div>

                    {/* ── Total avec fourchette de prix ── */}
                    {(() => {
                      if (prestationsDemandees.length === 0 && !useCustomMotif) {
                        return (
                          <div className="border-t border-border pt-3 flex justify-between items-center">
                            <span className="text-text-muted font-medium">Total</span>
                            <span className="text-lg font-bold text-yellow">{isPt ? 'Sob orçamento' : 'Sur devis'}</span>
                          </div>
                        )
                      }
                      if (useCustomMotif) {
                        return (
                          <div className="border-t border-border pt-3 flex justify-between items-center">
                            <span className="text-text-muted font-medium">Total</span>
                            <span className="text-lg font-bold text-yellow">{isPt ? 'Sob orçamento' : 'Sur devis'}</span>
                          </div>
                        )
                      }
                      const { min: totalMin, max: totalMax, partielle } = estimation
                      const hasTotal = totalMin > 0 || totalMax > 0
                      return (
                        <div className="border-t border-border pt-3">
                          <div className="flex justify-between items-start">
                            <span className="text-text-muted font-medium text-xs">{t('Total TTC', 'Total c/ IVA')}</span>
                            <div className="text-right">
                              {hasTotal ? (
                                <>
                                  {totalMin === totalMax ? (
                                    <p className="text-xl font-bold text-yellow">{montantLisible(totalMin, dateFmtLocale)} &euro;</p>
                                  ) : (
                                    <p className="text-lg font-bold text-yellow leading-tight">
                                      {montantLisible(totalMin, dateFmtLocale)} – {montantLisible(totalMax, dateFmtLocale)} &euro;
                                    </p>
                                  )}
                                  <p className="text-[10px] text-gray-400 mt-0.5">
                                    {partielle ? t('Estimation partielle', 'Estimativa parcial') : t('Estimation indicative', 'Estimativa indicativa')}
                                  </p>
                                </>
                              ) : (
                                <p className="text-lg font-bold text-yellow">{isPt ? 'Sob orçamento' : 'Sur devis'}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                </div>

                {/* Client info form */}
                <BookingForm
                  bookingForm={bookingForm}
                  setBookingForm={setBookingForm}
                  addressSuggestions={addressSuggestions}
                  showAddrDropdown={showAddrDropdown}
                  setShowAddrDropdown={setShowAddrDropdown}
                  bookingError={bookingError}
                  submitting={submitting}
                  canSubmitBooking={canSubmitBooking}
                  connectedUser={connectedUser}
                  onSubmit={submitBooking}
                  fetchAddressSuggestions={fetchAddressSuggestions}
                  setStep={setStep}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return null
}
