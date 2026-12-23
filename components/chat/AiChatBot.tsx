'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { toast } from 'sonner'
import { MessageSquare, Send, X, Calendar, FileText, Loader2, Mic, Camera } from 'lucide-react'
import { FixyAvatar } from '@/components/common/RobotAvatars'
import ReceiptScanner, { type DevisReceiptLine } from '@/components/common/ReceiptScanner'
import { useLocale } from '@/lib/i18n/context'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import {
  parseDate, parseTime, parseClientName, parseServiceMatch, parseAmount, parseAddress,
  detectIntent, formatDateFr, formatRecordingTime,
  findClientByName, findServiceByVoice,
  type ClientData, type ServiceItem, type Intent, type LangueMessage,
} from '@/lib/chat-parsers'
import DocumentPreviewCard from './DocumentPreviewCard'
import type { Artisan } from '@/lib/types'
import { reservationsPourFixy } from '@/lib/agenda/reservations-fixy'
import { cleDate } from '@/lib/agenda/dates'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { lignesDemandeesAFixy, prestationDeMemeNom, prixUniqueDuCatalogue, type PrestationCatalogue } from '@/lib/devis-prerempli'

// Réponses tapées à une demande de confirmation, selon la langue de l'interface (le français reste celui d'origine).
const REPONSES_OUI: Record<LangueMessage, readonly string[]> = {
  fr: ['oui', 'o', 'yes', 'ok', 'confirme', 'confirmer', 'c\'est bon', 'go', 'valide'],
  pt: ['sim', 's', 'ok', 'yes', 'confirmo', 'confirmar', 'confirma', 'está bem', 'esta bem', 'certo', 'validar', 'pode ser'],
}
const REPONSES_NON: Record<LangueMessage, readonly string[]> = {
  fr: ['non', 'n', 'no', 'annule', 'annuler'],
  pt: ['não', 'nao', 'n', 'no', 'cancela', 'cancelar', 'cancelo'],
}

// Pastille d'une action exécutée : [sujet, ce qui est fait], pour chaque action de app/api/fixy-ai/tools.ts. En échec,
// « non » ou « não » se place entre les deux : « ✗ Prestation non modifiée ».
type LibelleAction = Record<LangueMessage, readonly [sujet: string, fait: string]>
const LIBELLES_ACTIONS: Record<string, LibelleAction> = {
  list_availability: { fr: ['Disponibilités', 'consultées'], pt: ['Disponibilidades', 'consultadas'] },
  set_day_availability: { fr: ['Jours d’ouverture', 'modifiés'], pt: ['Dias de abertura', 'alterados'] },
  update_availability_hours: { fr: ['Horaires', 'modifiés'], pt: ['Horários', 'alterados'] },
  list_services: { fr: ['Prestations', 'consultées'], pt: ['Serviços', 'consultados'] },
  toggle_service_active: { fr: ['Statut des prestations', 'modifié'], pt: ['Estado dos serviços', 'alterado'] },
  create_service: { fr: ['Prestation', 'créée'], pt: ['Serviço', 'criado'] },
  update_service: { fr: ['Prestation', 'modifiée'], pt: ['Serviço', 'alterado'] },
  delete_service: { fr: ['Prestation', 'supprimée'], pt: ['Serviço', 'eliminado'] },
  link_services_to_days: { fr: ['Jours des prestations', 'modifiés'], pt: ['Dias dos serviços', 'alterados'] },
  list_bookings: { fr: ['Rendez-vous', 'consultés'], pt: ['Marcações', 'consultadas'] },
  confirm_booking: { fr: ['Rendez-vous', 'confirmé'], pt: ['Marcação', 'confirmada'] },
  cancel_booking: { fr: ['Rendez-vous', 'annulé'], pt: ['Marcação', 'cancelada'] },
  reschedule_booking: { fr: ['Rendez-vous', 'déplacé'], pt: ['Marcação', 'reagendada'] },
  create_rdv: { fr: ['Rendez-vous', 'créé'], pt: ['Marcação', 'criada'] },
  update_profile: { fr: ['Profil', 'modifié'], pt: ['Perfil', 'alterado'] },
  list_clients: { fr: ['Liste des clients', 'consultée'], pt: ['Lista de clientes', 'consultada'] },
  get_client_details: { fr: ['Recherche client', 'effectuée'], pt: ['Pesquisa de cliente', 'efetuada'] },
  list_booking_messages: { fr: ['Messages', 'consultés'], pt: ['Mensagens', 'consultadas'] },
  send_booking_message: { fr: ['Message', 'envoyé'], pt: ['Mensagem', 'enviada'] },
  get_booking_detail: { fr: ['Rendez-vous', 'consulté'], pt: ['Marcação', 'consultada'] },
  get_revenue_summary: { fr: ['Revenus', 'consultés'], pt: ['Receitas', 'consultadas'] },
  get_quarterly_data: { fr: ['Revenus trimestriels', 'consultés'], pt: ['Receitas trimestrais', 'consultadas'] },
  get_company_info: { fr: ['Infos entreprise', 'consultées'], pt: ['Dados da empresa', 'consultados'] },
  update_settings: { fr: ['Paramètres', 'modifiés'], pt: ['Definições', 'alteradas'] },
  navigate_to: { fr: ['Page', 'ouverte'], pt: ['Página', 'aberta'] },
  create_absence: { fr: ['Absence', 'ajoutée'], pt: ['Ausência', 'adicionada'] },
  list_absences: { fr: ['Absences', 'consultées'], pt: ['Ausências', 'consultadas'] },
  delete_absence: { fr: ['Absence', 'supprimée'], pt: ['Ausência', 'eliminada'] },
  create_devis: { fr: ['Devis', 'préparé'], pt: ['Orçamento', 'preparado'] },
  create_facture: { fr: ['Facture', 'préparée'], pt: ['Fatura', 'preparada'] },
  create_rapport: { fr: ['Rapport', 'préparé'], pt: ['Relatório', 'preparado'] },
}
// Action inconnue (le modèle en invente) : jamais son nom technique. Son détail le cite : pas d'infobulle.
const ACTION_SANS_LIBELLE: LibelleAction = { fr: ['Action', 'effectuée'], pt: ['Ação', 'efetuada'] }

function libelleAction(outil: string, reussie: boolean, langue: LangueMessage): string {
  const [sujet, fait] = (LIBELLES_ACTIONS[outil] ?? ACTION_SANS_LIBELLE)[langue]
  if (reussie) return `${sujet} ${fait}`
  return `${sujet} ${langue === 'pt' ? 'não' : 'non'} ${fait}`
}

type DocumentPreview = {
  type: 'devis' | 'facture' | 'rapport'
  clientName: string
  address?: string
  time?: string
  service?: string
  amount?: string
  status: string
  data: Record<string, unknown>
}

type Message = {
  id: string
  role: 'user' | 'assistant'
  content: string
  action?: {
    type: 'create_rdv' | 'create_devis' | 'create_facture' | 'info'
    data?: Record<string, unknown>
    confirmed?: boolean
  }
  actionsExecuted?: Array<{ tool: string; result: string; detail: string }>
  pendingConfirmation?: { tool: string; params: Record<string, unknown>; description: string; confirm_token: string }
  documentPreview?: DocumentPreview
}

type ArtisanProfile = Artisan

interface BookingItem {
  id: string
  booking_date: string
  booking_time: string
  status: string
  client_name?: string
  address?: string
  service_id?: string
  price_ttc?: number
  notes?: string
  services?: { name: string }
  [key: string]: unknown
}

interface AvailabilitySlot {
  day_of_week: number
  start_time: string
  end_time: string
  is_available: boolean
  [key: string]: unknown
}

interface AbsenceItem {
  start_date: string
  end_date: string
  reason?: string
  [key: string]: unknown
}

type AiChatBotProps = {
  artisan: ArtisanProfile
  bookings: BookingItem[]
  services: ServiceItem[]
  availability?: AvailabilitySlot[]
  dayServices?: Record<string, string[]>
  absences?: AbsenceItem[]
  onCreateRdv: (data: { client_name: string; date: string; time: string; service_id?: string; address?: string; notes?: string }) => void
  onCreateDevis: (data: Record<string, unknown>) => void
  onNavigate: (page: string) => void
  onDataRefresh?: () => void
  /** Image de Fixy (bouton, en-tête, messages) ; sans valeur, l'avatar habituel. Le tableau de bord donne celui du BTP
   *  Pro à une société (lib/btp/agents/avatars.ts) ; l'artisan garde le sien. */
  avatarFixy?: string
}

// Parser utilities imported from lib/chat-parsers.ts

const ARTISAN_BTN_SIZE = 64
const ARTISAN_BTN_KEY = 'fixy_artisan_btn_pos'

export default function AiChatBot({ artisan, bookings, services, availability, dayServices, absences, onCreateRdv, onCreateDevis, onNavigate, onDataRefresh, avatarFixy }: AiChatBotProps) {
  const locale = useLocale()
  const dateFmtLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  // Ligne du devis ou de la facture que prépare Fixy (lib/devis-prerempli.ts), réponse de l'IA comme lecture locale du
  // message : taux normal du pays de l'écran (23 % sur /pt, 20 % en France), montant dicté = ce que paie le client (TTC).
  // Le formulaire de l'artisan la passe à 0 % au prix TTC en franchise ; la société BTP, au taux de ses documents.
  const lignesDeFixy = (demande: { montant?: unknown; prestation?: PrestationCatalogue | null; intitule?: string }) => lignesDemandeesAFixy({
    id: Date.now(),
    tauxTva: tauxTvaParDefaut(localeTva(locale)),
    intituleParDefaut: locale === 'pt' ? 'Serviço' : 'Prestation',
    ...demande,
  })
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [processing, setProcessing] = useState(false)
  const [pendingAction, setPendingAction] = useState<Message | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Draggable button state ──
  const [btnPos, setBtnPos] = useState<{ x: number; y: number }>({ x: -1, y: -1 })
  const dragRef = useRef<{ startX: number; startY: number; startBtnX: number; startBtnY: number; dragging: boolean; moved: boolean }>({
    startX: 0, startY: 0, startBtnX: 0, startBtnY: 0, dragging: false, moved: false,
  })

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ARTISAN_BTN_KEY)
      if (saved) {
        const pos = JSON.parse(saved)
        const vw = window.innerWidth
        const vh = window.innerHeight
        setBtnPos({ x: Math.min(Math.max(0, pos.x), vw - ARTISAN_BTN_SIZE), y: Math.min(Math.max(0, pos.y), vh - ARTISAN_BTN_SIZE) })
        return
      }
    } catch { /* ignore */ }
    setBtnPos({ x: window.innerWidth - ARTISAN_BTN_SIZE - 24, y: window.innerHeight - ARTISAN_BTN_SIZE - 24 })
  }, [])

  useEffect(() => {
    const onResize = () => {
      setBtnPos(prev => {
        if (prev.x < 0) return prev
        return { x: Math.min(prev.x, window.innerWidth - ARTISAN_BTN_SIZE), y: Math.min(prev.y, window.innerHeight - ARTISAN_BTN_SIZE) }
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handleArtisanDragStart = (clientX: number, clientY: number) => {
    dragRef.current = { startX: clientX, startY: clientY, startBtnX: btnPos.x, startBtnY: btnPos.y, dragging: true, moved: false }
  }
  const handleArtisanDragMove = (clientX: number, clientY: number) => {
    const d = dragRef.current
    if (!d.dragging) return
    const dx = clientX - d.startX
    const dy = clientY - d.startY
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) d.moved = true
    if (!d.moved) return
    setBtnPos({
      x: Math.min(Math.max(0, d.startBtnX + dx), window.innerWidth - ARTISAN_BTN_SIZE),
      y: Math.min(Math.max(0, d.startBtnY + dy), window.innerHeight - ARTISAN_BTN_SIZE),
    })
  }
  const handleArtisanDragEnd = () => {
    const d = dragRef.current
    d.dragging = false
    if (d.moved) {
      try { localStorage.setItem(ARTISAN_BTN_KEY, JSON.stringify(btnPos)) } catch { /* ignore */ }
    } else {
      setIsOpen(true)
    }
  }
  const onArtisanMouseDown = (e: React.MouseEvent) => { e.preventDefault(); handleArtisanDragStart(e.clientX, e.clientY) }
  const onArtisanTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; handleArtisanDragStart(t.clientX, t.clientY) }

  useEffect(() => {
    const onMM = (e: MouseEvent) => handleArtisanDragMove(e.clientX, e.clientY)
    const onMU = () => { if (dragRef.current.dragging) handleArtisanDragEnd() }
    const onTM = (e: TouchEvent) => { const t = e.touches[0]; handleArtisanDragMove(t.clientX, t.clientY) }
    const onTE = () => { if (dragRef.current.dragging) handleArtisanDragEnd() }
    window.addEventListener('mousemove', onMM)
    window.addEventListener('mouseup', onMU)
    window.addEventListener('touchmove', onTM, { passive: true })
    window.addEventListener('touchend', onTE)
    return () => { window.removeEventListener('mousemove', onMM); window.removeEventListener('mouseup', onMU); window.removeEventListener('touchmove', onTM); window.removeEventListener('touchend', onTE) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [btnPos])

  const getArtisanChatStyle = (): React.CSSProperties => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const chatW = Math.min(400, vw - 32)
    const chatH = Math.min(600, vh - 48)
    const btnCenterX = btnPos.x + ARTISAN_BTN_SIZE / 2
    const btnCenterY = btnPos.y + ARTISAN_BTN_SIZE / 2
    const style: React.CSSProperties = { width: chatW, height: chatH, position: 'fixed', zIndex: 50 }
    if (btnCenterX > vw / 2) { style.right = Math.max(16, vw - btnPos.x - ARTISAN_BTN_SIZE) } else { style.left = Math.max(16, btnPos.x) }
    if (btnCenterY > vh / 2) { style.bottom = Math.max(16, vh - btnPos.y + 8) } else { style.top = Math.max(16, btnPos.y + ARTISAN_BTN_SIZE + 8) }
    return style
  }

  // ─── Client database ───
  const [clients, setClients] = useState<ClientData[]>([])
  const [clientsLoaded, setClientsLoaded] = useState(false)

  // ─── Voice Recording (Push-to-Talk) ───
  const [showReceiptScanner, setShowReceiptScanner] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const [voiceTranscript, setVoiceTranscript] = useState('')
  const [recordingDuration, setRecordingDuration] = useState(0)
  const recognitionRef = useRef<ReturnType<typeof Object> | null>(null)
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null)

  // Check if Web Speech API is available
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    const SpeechRecognition = w.SpeechRecognition || w.webkitSpeechRecognition
    if (SpeechRecognition) {
      setVoiceSupported(true)
    }
  }, [])

  // Load artisan's client database
  useEffect(() => {
    if (artisan?.id && !clientsLoaded) {
      // Appel authentifié (Bearer) : un fetch nu recevait 401 à chaque chargement du dashboard, sans que rien ne
      // le signale (lot 4 Sentry du 28/10/2026). Un 403 (compte sans fiche artisan) n'a simplement pas de clients.
      fetchAuthentifie(`/api/artisan-clients?artisan_id=${artisan.id}`)
        .then(async (res) => {
          const data = await res.json().catch(() => ({}))
          if (res.status === 403) return
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
          if (data.clients) setClients(data.clients)
        })
        .catch((e: unknown) => {
          console.warn('[AiChatBot] liste des clients non chargée :', e instanceof Error ? e.message : e)
          toast.error(locale === 'pt' ? 'Não foi possível carregar a lista de clientes' : 'Impossible de charger la liste des clients')
        })
        .finally(() => setClientsLoaded(true))
    }
  }, [artisan?.id, clientsLoaded, locale])

  const startVoiceRecording = useCallback(() => {
    const w = window as unknown as Record<string, unknown>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Web Speech API constructor
    const SpeechRecognition = w.SpeechRecognition || w.webkitSpeechRecognition as any
    if (!SpeechRecognition) return

    const recognition = new SpeechRecognition()
    // Dictée dans la langue de l'interface : un artisan portugais dicte en portugais.
    recognition.lang = locale === 'pt' ? 'pt-PT' : 'fr-FR'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    let finalTranscript = ''
    let interimTranscript = ''

    recognition.onresult = (event: { results: { length: number; [i: number]: { isFinal: boolean; [j: number]: { transcript: string } } } }) => {
      finalTranscript = ''
      interimTranscript = ''
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript
        } else {
          interimTranscript += event.results[i][0].transcript
        }
      }
      const full = (finalTranscript + interimTranscript).trim()
      setVoiceTranscript(full)
      setInput(full)
    }

    recognition.onerror = (event: { error: string }) => {
      console.error('Speech recognition error:', event.error)
      if (event.error === 'not-allowed') {
        setVoiceSupported(false)
        toast.error(locale === 'pt' ? 'Permissão do microfone recusada. Ative-a nas definições do seu navegador.' : 'Permission microphone refusée. Activez-la dans les paramètres de votre navigateur.')
      }
      setIsRecording(false)
      setRecordingDuration(0)
    }

    recognition.onend = () => {
      // Will be handled by stopVoiceRecording
    }

    try {
      recognition.start()
      recognitionRef.current = recognition
      setIsRecording(true)
      setVoiceTranscript('')
      setRecordingDuration(0)

      // Start duration timer
      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1)
      }, 1000)
    } catch (e) {
      console.error('Failed to start speech recognition:', e)
    }
  }, [locale])

  const [voicePendingSend, setVoicePendingSend] = useState(false)

  const stopVoiceRecording = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current)
      recordingTimerRef.current = null
    }
    setIsRecording(false)
    setRecordingDuration(0)

    // Flag that we need to auto-send the transcribed text
    setVoicePendingSend(true)
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Auto-send voice transcript when recording stops
  useEffect(() => {
    if (voicePendingSend && !isRecording) {
      setVoicePendingSend(false)
      // Small delay to ensure final transcript is captured
      const timer = setTimeout(() => {
        setInput(prev => {
          if (prev.trim()) {
            processMessage(prev.trim())
            return ''
          }
          return prev
        })
      }, 400)
      return () => clearTimeout(timer)
    }
  }, [voicePendingSend, isRecording])

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: locale === 'pt'
          ? `Olá! Sou o Fixy, o seu assistente pessoal! 🔧\n\nGiro **tudo** na sua conta:\n\n📅 **Marcações**: "Marcação terça 14h Sr. Silva"\n⏰ **Disponibilidades**: "Ativa segunda a sexta 9h-18h"\n🔧 **Serviços**: "Ativa todos os meus serviços"\n📄 **Orçamentos/Faturas**: "Orçamento poda 150€ Silva"\n👥 **Clientes**: "A minha lista de clientes"\n💰 **Receitas**: "Quanto ganhei este mês?"\n📊 **Declaração**: "A minha declaração trimestral"\n💬 **Mensagens**: "Mensagens da marcação de Silva"\n🏢 **Empresa**: "O meu NIF"\n🧭 **Navegação**: "Abre a contabilidade"\n\n💡 Escreva como quiser, mesmo com erros, eu percebo!\n\nO que fazemos?`
          : `Salut ! Moi c'est Fixy, votre assistant personnel ! 🔧\n\nJe gère **tout** votre compte :\n\n📅 **RDV** : "RDV mardi 14h Mme Dupont"\n⏰ **Dispos** : "Active lundi à vendredi 9h-18h"\n🔧 **Motifs** : "Active tous mes motifs"\n📄 **Devis/Factures** : "Devis élagage 150€ Dupont"\n👥 **Clients** : "Ma liste de clients"\n💰 **Revenus** : "Combien j'ai gagné ce mois ?"\n📊 **URSSAF** : "Ma déclaration trimestrielle"\n💬 **Messages** : "Messages du RDV de Dupont"\n🏢 **Entreprise** : "Mon SIRET"\n🧭 **Navigation** : "Ouvre la comptabilité"\n\n💡 Écrivez comme vous voulez, même avec des fautes, je comprends !\n\nQu'est-ce qu'on fait ?\n\n📋 **Pour créer un devis/rapport par commande vocale, suivez cet ordre :**\n👤 1. Nom du client\n📍 2. À [adresse ou résidence]\n🕐 3. À [heure] ← optionnel\n🔧 4. [Type d'intervention]\n💶 5. [Prix]€\n\n✅ **Exemple** : "Devis Dupont à la Résidence Les Pins à 14h ${services[0]?.name || 'élagage'} 850€"\n➕ **Nouveau motif** : "Devis Martin rue des Lilas nettoyage de façade 600€"\n\nJe confirmerai toujours ce que j'ai compris avant d'agir !`
      }])
      setTimeout(() => inputRef.current?.focus(), 300)
    }
  }, [isOpen])

  const addMessage = (role: 'user' | 'assistant', content: string, action?: Message['action']): Message => {
    const msg: Message = { id: Date.now().toString(), role, content, action }
    setMessages(prev => [...prev, msg])
    return msg
  }

  // ─── Conversation history for AI context (persisted in localStorage) ───
  const conversationHistoryRef = useRef<Array<{ role: string; content: string }>>([])

  // Load conversation history from localStorage on mount
  useEffect(() => {
    if (artisan?.id) {
      try {
        const saved = localStorage.getItem(`fixy_conv_${artisan.id}`)
        if (saved) conversationHistoryRef.current = JSON.parse(saved)
      } catch (e) { console.warn('[AiChatBot] Failed to load conversation history:', e) }
    }
  }, [artisan?.id])

  const saveConversationHistory = () => {
    if (artisan?.id) {
      try {
        // Keep last 20 messages max in storage
        const toSave = conversationHistoryRef.current.slice(-20)
        localStorage.setItem(`fixy_conv_${artisan.id}`, JSON.stringify(toSave))
      } catch (e) { console.warn('[AiChatBot] Failed to save conversation history:', e) }
    }
  }

  // ─── AI-powered message processing (Fixy v2) ───
  const processMessageWithAI = async (text: string): Promise<boolean> => {
    try {
      // Build full context for server-side execution
      // Date du jour dans le fuseau de l'utilisateur : la route en tire l'agenda d'une société BTP (« mes rendez-vous
      // aujourd'hui »), et les réservations envoyées sont celles à venir d'abord (lib/agenda/reservations-fixy.ts).
      const aujourdhui = cleDate(new Date())
      const context = {
        aujourdhui,
        artisan_name: artisan?.company_name || 'Artisan',
        // Description : son étiquette [unit|min|max] donne le prix que Fixy annonce (app/api/fixy-ai/route.ts).
        services: services.map((s: ServiceItem) => ({
          id: s.id, name: s.name, active: s.active !== false,
          price_ht: s.price_ht, price_ttc: s.price_ttc, duration_minutes: s.duration_minutes, description: s.description,
        })),
        // Plage RDV directe seulement : c'est celle que Fixy lit et modifie (app/api/fixy-ai/tools.ts).
        availability: (availability || []).filter((a) => (a.slot_type || 'rdv') === 'rdv').map((a: AvailabilitySlot) => ({
          id: a.id, day_of_week: a.day_of_week, is_available: a.is_available,
          start_time: a.start_time, end_time: a.end_time,
        })),
        dayServices: dayServices || {},
        bookings: reservationsPourFixy(bookings, aujourdhui).map((b: BookingItem) => ({
          id: b.id, booking_date: b.booking_date, booking_time: b.booking_time,
          status: b.status, service_name: b.services?.name || (locale === 'pt' ? 'Intervenção' : 'Intervention'),
          client_name: coordonneesDeLaNote(b.notes).nom || (locale === 'pt' ? 'Cliente' : 'Client'),
        })),
        clients: clients.map(c => ({ name: c.name, email: c.email, phone: c.phone, address: c.address })),
        absences: (absences || []).map((a: AbsenceItem) => ({
          id: a.id, start_date: a.start_date, end_date: a.end_date, reason: a.reason, label: a.label,
        })),
      }

      // Add to conversation history
      conversationHistoryRef.current.push({ role: 'user', content: text })

      // Fetch with 30s timeout
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 30000)

      // La route exige le Bearer (getAuthUser) : appel authentifié.
      const res = await fetchAuthentifie('/api/fixy-ai', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          artisan_id: artisan?.id,
          context,
          conversation_history: conversationHistoryRef.current.slice(-12),
          locale,
        }),
      })
      clearTimeout(timeout)

      const data = await res.json()

      // If API not configured or error, fallback to regex
      if (!data.success && !data.response) return false

      const { response, actions_executed, pending_confirmation, client_actions } = data

      // Save assistant response in conversation history
      if (response) {
        // Une phrase d'échec ou une question ne dit pas ce qui a abouti : sans ce bilan, « réessaie » referait tout.
        const faites: Array<{ tool: string; result: string }> = actions_executed ?? []
        const bilan = faites.length > 0 && (pending_confirmation || faites.some(a => a.result === 'error'))
          ? ` (${faites.map(a => `${a.result === 'success' ? '✓' : '✗'} ${a.tool}`).join(', ')})`
          : ''
        conversationHistoryRef.current.push({ role: 'assistant', content: `${response}${bilan}` })
        saveConversationHistory()
      }

      // Handle pending_confirmation (destructive action needing user approval)
      if (pending_confirmation) {
        const msg: Message = {
          id: Date.now().toString(),
          role: 'assistant',
          content: response || `⚠️ ${pending_confirmation.description}`,
          actionsExecuted: actions_executed?.length ? actions_executed : undefined,
          pendingConfirmation: pending_confirmation,
        }
        setMessages(prev => [...prev, msg])
        setPendingAction(msg)
        // Les actions faites avec la question sont déjà en base, quelle que soit la réponse.
        if (Array.isArray(client_actions) && client_actions.some(ca => ca.type === 'refresh_data')) onDataRefresh?.()
        return true
      }

      // Handle client_actions (open forms, navigate, refresh)
      let docPreview: DocumentPreview | undefined
      if (client_actions && Array.isArray(client_actions)) {
        for (const ca of client_actions) {
          if (ca.type === 'open_devis_form' || ca.type === 'open_facture_form' || ca.type === 'open_rapport_form') {
            const docType = ca.type === 'open_facture_form' ? 'facture' : ca.type === 'open_rapport_form' ? 'rapport' : 'devis'
            const caData: Record<string, unknown> = { ...(ca.data || {}) }
            // Devis ou facture : la prestation, le montant et la description donnés par l'IA deviennent la ligne du
            // formulaire, qui ne lit que `lines` (ils n'y arrivaient jamais). Même règle que la lecture locale du message.
            // Seule la prestation nommée est cherchée au catalogue, sous son nom exact (son prix sans montant dicté ; un
            // mot commun prenait une autre prestation, un nom seulement contenu donnait son prix à toute la ligne) : une
            // description libre reste l'intitulé de la ligne.
            if (docType !== 'rapport' && !Array.isArray(caData.lines)) {
              const prestationDictee = typeof caData.service === 'string' ? caData.service.trim() : ''
              const description = typeof caData.description === 'string' ? caData.description.trim() : ''
              const lignes = lignesDeFixy({
                montant: caData.amount ?? caData.price,
                prestation: prestationDictee ? prestationDeMemeNom(prestationDictee, services) : null,
                intitule: prestationDictee || description,
              })
              if (lignes) caData.lines = lignes
            }
            // Build preview card instead of opening form immediately
            docPreview = {
              type: docType as 'devis' | 'facture' | 'rapport',
              clientName: (caData.clientName as string) || '',
              address: (caData.clientAddress as string) || (caData.address as string) || '',
              time: (caData.interventionDate as string) || '',
              service: (caData.service as string) || (caData.motif as string) || (caData.description as string) || '',
              amount: caData.amount ? `${caData.amount}€` : caData.price ? `${caData.price}€` : '',
              status: 'Brouillon',
              data: { ...caData, docType },
            }
          } else if (ca.type === 'navigate' && ca.page) {
            onNavigate(ca.page)
          } else if (ca.type === 'refresh_data' && onDataRefresh) {
            onDataRefresh()
          }
        }
      }

      // Display response with action badges + document preview card
      const msg: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: response || (locale === 'pt' ? 'Ação efetuada.' : 'Action effectuée.'),
        actionsExecuted: actions_executed?.length ? actions_executed : undefined,
        documentPreview: docPreview,
      }
      setMessages(prev => [...prev, msg])
      return true
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        addMessage('assistant', locale === 'pt' ? "⏱️ O Fixy está a demorar demasiado. Tente com um pedido mais simples." : "⏱️ Fixy met trop de temps à répondre. Réessayez avec une demande plus simple.")
        return true
      }
      console.error('AI processing error:', err)
      toast.error(locale === 'pt' ? 'Erro no processamento pela IA' : 'Erreur de traitement IA')
      return false
    }
  }

  // ─── Fallback regex-based processing ───
  const processMessageFallback = async (text: string) => {
    // Le message se lit dans la langue de l'interface : le portugais n'est jamais essayé sur un message français.
    const langue: LangueMessage = locale === 'pt' ? 'pt' : 'fr'
    const intent = detectIntent(text, langue)

    switch (intent) {
      case 'create_rdv': {
        const date = parseDate(text, langue)
        const time = parseTime(text, langue)
        const clientName = parseClientName(text, langue)
        const service = parseServiceMatch(text, services, langue)
        const address = parseAddress(text, langue)

        if (!date && !time && !clientName) {
          addMessage('assistant', locale === 'pt'
            ? 'Percebo que quer criar uma marcação. Pode dar-me mais detalhes?\n\nExemplo: **Marcação terça 15h Sr. Silva**\n\nPreciso, no mínimo, de:\n• Um **dia** (terça, amanhã, 17/03...)\n• Uma **hora** (14h, 15h30...)\n• O **nome do cliente**'
            : "Je comprends que vous voulez créer un RDV. Pouvez-vous me donner plus de détails ?\n\nExemple : **RDV mardi 15h Mme Dupont**\n\nIl me faut au minimum :\n• Un **jour** (mardi, demain, 17/03...)\n• Une **heure** (14h, 15h30...)\n• Un **nom de client**")
          break
        }

        const missing: string[] = []
        if (!date) missing.push(locale === 'pt' ? 'a **data** (ex.: terça, amanhã, 15/03)' : 'la **date** (ex: mardi, demain, 15/03)')
        if (!time) missing.push(locale === 'pt' ? 'a **hora** (ex.: 14h, 9h30)' : "l'**heure** (ex: 14h, 9h30)")
        if (!clientName) missing.push(locale === 'pt' ? 'o **nome do cliente** (ex.: Sr. Silva)' : 'le **nom du client** (ex: Mme Dupont)')

        if (missing.length > 0) {
          addMessage('assistant', locale === 'pt'
            ? `Faltam algumas informações para criar a marcação:\n\n${missing.map(m => `• ${m}`).join('\n')}\n\nPode completar?`
            : `Il me manque quelques informations pour créer le RDV :\n\n${missing.map(m => `• ${m}`).join('\n')}\n\nPouvez-vous compléter ?`)
          break
        }

        const rdvData = {
          client_name: clientName!,
          date: date!,
          time: time!,
          service_id: service?.id || '',
          address: address || '',
          notes: '',
        }

        const summary = locale === 'pt'
          ? `Esta é a marcação que vou criar:\n\n📅 **Data**: ${formatDateFr(date!, dateFmtLocale)}\n⏰ **Hora**: ${time}\n👤 **Cliente**: ${clientName}${service ? `\n🔧 **Serviço**: ${service.name}` : ''}${address ? `\n📍 **Morada**: ${address}` : ''}\n\n**Confirma?** (sim/não)`
          : `Voici le RDV que je vais créer :\n\n📅 **Date** : ${formatDateFr(date!, dateFmtLocale)}\n⏰ **Heure** : ${time}\n👤 **Client** : ${clientName}${service ? `\n🔧 **Service** : ${service.name}` : ''}${address ? `\n📍 **Adresse** : ${address}` : ''}\n\n**Confirmez-vous ?** (oui/non)`

        const msg = addMessage('assistant', summary, { type: 'create_rdv', data: rdvData })
        setPendingAction(msg)
        break
      }

      case 'create_devis':
      case 'create_facture': {
        const clientName = parseClientName(text, langue)
        const service = parseServiceMatch(text, services, langue)
        const amount = parseAmount(text, langue)
        const address = parseAddress(text, langue)
        const isFacture = intent === 'create_facture'
        const docType = isFacture ? 'facture' : 'devis'

        const matchedClient = clientName ? findClientByName(clientName, clients) : null

        const devisData: Record<string, unknown> = {
          docType,
          clientName: matchedClient?.name || clientName || '',
          clientEmail: matchedClient?.email || '',
          clientPhone: matchedClient?.phone || '',
          clientAddress: matchedClient?.address || address || '',
          clientSiret: matchedClient?.siret || '',
          service: service?.name || '',
          amount: amount || service?.price_ttc || 0,
          address: matchedClient?.address || address || '',
          clientFound: !!matchedClient,
        }

        // Montant dicté (TTC) ou prix de la prestation reconnue ; ni l'un ni l'autre : le formulaire ouvre une ligne vide.
        if (amount || service) devisData.lines = lignesDeFixy({ montant: amount, prestation: service })

        const pt = locale === 'pt'
        const libelleDoc = pt ? (isFacture ? 'fatura' : 'orçamento') : docType
        let summary = pt
          ? `Vou preparar ${isFacture ? 'uma fatura' : 'um orçamento'}:\n\n`
          : `Je vais préparer ${isFacture ? 'une facture' : 'un devis'} :\n\n`
        const ligne = (icone: string, titre: string, valeur: string) => `${icone} **${titre}**${pt ? ':' : ' :'} ${valeur}\n`

        if (matchedClient) {
          summary += ligne('👤', pt ? 'Cliente' : 'Client', `${matchedClient.name} ✅ (${pt ? 'encontrado na sua base' : 'trouvé dans votre base'})`)
          if (matchedClient.phone) summary += ligne('📞', pt ? 'Tel.' : 'Tél', matchedClient.phone)
          if (matchedClient.email) summary += ligne('📧', pt ? 'E-mail' : 'Email', matchedClient.email)
          if (matchedClient.address) summary += ligne('📍', pt ? 'Morada' : 'Adresse', matchedClient.address)
        } else if (clientName) {
          summary += ligne('👤', pt ? 'Cliente' : 'Client', `${clientName} (${pt ? 'não encontrado na base' : 'non trouvé dans la base'})`)
        }

        if (service) summary += ligne('🔧', pt ? 'Serviço' : 'Service', service.name)
        // Sans montant dicté : le prix unique de la prestation, celui de la ligne (une fourchette reste à chiffrer). Ce
        // n'est pas un montant TTC : l'artisan qui facture la TVA l'ajoute à ce prix, comme au choix de la prestation.
        const prixCatalogue = prixUniqueDuCatalogue(service)
        if (amount) summary += ligne('💰', pt ? 'Valor c/ IVA' : 'Montant TTC', `${amount.toFixed(2)}€`)
        else if (prixCatalogue) summary += ligne('💰', pt ? 'Preço do catálogo' : 'Prix du catalogue', `${prixCatalogue.toFixed(2)}€`)
        if (address && !matchedClient?.address) summary += ligne('📍', pt ? 'Morada' : 'Adresse', address)

        if (!clientName && !service && !amount) {
          summary = pt
            ? `Vou abrir o formulário de ${libelleDoc}. Pode preencher os detalhes diretamente.\n\n**Abrir o formulário?** (sim/não)`
            : `Je vais ouvrir le formulaire de ${docType}. Vous pourrez remplir les détails directement.\n\n**Ouvrir le formulaire ?** (oui/non)`
        } else {
          summary += pt ? `\n**Abrir o formulário pré-preenchido?** (sim/não)` : `\n**Ouvrir le formulaire pré-rempli ?** (oui/non)`
        }

        const msg = addMessage('assistant', summary, { type: intent, data: devisData })
        setPendingAction(msg)
        break
      }

      case 'list_rdv': {
        const upcoming = bookings
          .filter(b => b.booking_date >= new Date().toISOString().split('T')[0] && b.status !== 'cancelled')
          .sort((a, b) => a.booking_date.localeCompare(b.booking_date) || (a.booking_time || '').localeCompare(b.booking_time || ''))
          .slice(0, 5)

        if (upcoming.length === 0) {
          addMessage('assistant', locale === 'pt' ? 'Não tem nenhuma marcação agendada. Quer criar uma?' : "Vous n'avez aucun rendez-vous à venir. Voulez-vous en créer un ?")
        } else {
          let list = locale === 'pt' ? '📋 **As suas próximas marcações**:\n\n' : '📋 **Vos prochains RDV** :\n\n'
          upcoming.forEach((b, i) => {
            const notes = b.notes || ''
            const clientMatch = notes.match(/Client:\s*([^|]+)/)
            const clientName = clientMatch ? clientMatch[1].trim() : (locale === 'pt' ? 'Cliente' : 'Client')
            list += locale === 'pt'
              ? `${i + 1}. **${formatDateFr(b.booking_date, dateFmtLocale)}** às ${b.booking_time?.substring(0, 5) || '?'}\n   ${b.services?.name || 'Intervenção'} · ${clientName}\n\n`
              : `${i + 1}. **${formatDateFr(b.booking_date, dateFmtLocale)}** à ${b.booking_time?.substring(0, 5) || '?'}\n   ${b.services?.name || 'Intervention'} — ${clientName}\n\n`
          })
          addMessage('assistant', list)
        }
        break
      }

      case 'help': {
        addMessage('assistant', locale === 'pt'
          ? `É o Fixy! Aqui está tudo o que sei fazer 💪\n\n🗓️ **Criar marcação**:\n• "Marcação terça 14h Sr. Silva"\n• "Visita amanhã 10h casa do Sr. Costa"\n\n📄 **Criar orçamento**:\n• "Orçamento poda 150€ para Carlos Silva"\n• "Cria orçamento motivo canalização preço 250€ cliente Ferreira"\n\n🧾 **Criar fatura**:\n• "Fatura intervenção Sra. Santos 180€"\n\n📋 **Ver agenda**:\n• "As minhas próximas marcações"\n• "A minha agenda"\n\n💡 **Base de clientes**: Encontro automaticamente os seus clientes e preencho as informações!\n\nFale comigo naturalmente, percebo tudo!`
          : `C'est Fixy ! Voici tout ce que je sais faire 💪\n\n🗓️ **Créer un RDV** :\n• "RDV mardi 14h Mme Dupont"\n• "Rendez-vous demain 10h chez M. Martin"\n\n📄 **Créer un devis** :\n• "Devis élagage 150€ pour Julien Moreau"\n• "Crée le devis motif plomberie prix 250€ pour le client Dupont"\n\n🧾 **Créer une facture** :\n• "Facture intervention Mme Legrand 180€"\n\n📋 **Voir le planning** :\n• "Mes prochains RDV"\n• "Mon agenda"\n\n💡 **Base clients** : Je retrouve automatiquement vos clients et pré-remplis leurs infos !\n\nParlez-moi naturellement, je comprends !`)
        break
      }

      default: {
        addMessage('assistant', locale === 'pt'
          ? "Não percebi bem. Pode reformular?\n\nExemplos:\n• **Marcação terça 15h Sr. Silva**\n• **Orçamento canalização 200€ Sr. Costa**\n• **As minhas próximas marcações**\n\nEscreva **ajuda** para ver todos os comandos."
          : "Je n'ai pas bien compris. Pouvez-vous reformuler ?\n\nExemples :\n• **RDV mardi 15h Mme Dupont**\n• **Devis plomberie 200€ M. Martin**\n• **Mes prochains RDV**\n\nDites **aide** pour voir toutes les commandes.")
      }
    }
  }

  const processMessage = async (text: string) => {
    if (!text.trim()) return
    addMessage('user', text)
    setInput('')
    setProcessing(true)

    try {
      // Try AI-powered processing first
      const handled = await processMessageWithAI(text)
      if (!handled) {
        // Fallback to regex-based processing
        await processMessageFallback(text)
      }
    } catch (error) {
      console.error('[AiChatBot] AI processing failed, using fallback:', error instanceof Error ? error.message : error)
      await processMessageFallback(text)
    }

    setProcessing(false)
  }

  const handleConfirmation = async (confirmed: boolean) => {
    if (!pendingAction) return

    // Server-side confirmation (new Fixy v2 flow)
    if (pendingAction.pendingConfirmation) {
      const pc = pendingAction.pendingConfirmation
      if (!confirmed) {
        addMessage('assistant', locale === 'pt' ? "Sem problema, cancelado! O que posso fazer mais?" : "Pas de problème, c'est annulé ! Que puis-je faire d'autre ?")
        setPendingAction(null)
        return
      }

      setProcessing(true)
      try {
        const res = await fetchAuthentifie('/api/fixy-ai', {
          method: 'PUT',
          body: JSON.stringify({
            artisan_id: artisan?.id,
            confirm_token: pc.confirm_token,
            confirmed: true,
            locale,
          }),
        })
        const result = await res.json()
        if (result.success) {
          addMessage('assistant', locale === 'pt' ? `✅ **${pc.description}**: ${result.detail || 'Feito!'}` : `✅ **${pc.description}** — ${result.detail || 'Fait !'}`)
          onDataRefresh?.()
        } else {
          addMessage('assistant', `❌ ${result.detail || (locale === 'pt' ? 'Erro na execução.' : 'Erreur lors de l\'exécution.')}`)
          // Supprimé ailleurs entre-temps : la page le montre encore.
          if (result.detail?.endsWith('introuvable.')) onDataRefresh?.()
        }
      } catch (error) {
        console.error('[AiChatBot] Confirmation request failed:', error instanceof Error ? error.message : error)
        addMessage('assistant', locale === 'pt' ? "❌ Erro de ligação. Tente novamente." : "❌ Erreur de connexion. Réessayez.")
      }
      setProcessing(false)
      setPendingAction(null)
      return
    }

    // Legacy client-side confirmation (create_rdv, create_devis from fallback)
    if (!pendingAction.action) return

    if (!confirmed) {
      addMessage('assistant', locale === 'pt' ? "Sem problema, cancelado! O que posso fazer mais?" : "Pas de problème, c'est annulé ! Que puis-je faire d'autre ?")
      setPendingAction(null)
      return
    }

    const { type, data } = pendingAction.action
    const rdvData = data as { client_name: string; date: string; time: string; service_id?: string; address?: string; notes?: string; docType?: string } | undefined

    switch (type) {
      case 'create_rdv': {
        try {
          if (!rdvData) throw new Error('Missing data')
          onCreateRdv(rdvData)
          addMessage('assistant', locale === 'pt'
            ? `✅ **Marcação criada com sucesso!**\n\n${formatDateFr(rdvData.date, dateFmtLocale)} às ${rdvData.time} com ${rdvData.client_name}.\n\nA marcação foi adicionada à sua agenda.`
            : `✅ **RDV créé avec succès !**\n\n${formatDateFr(rdvData.date, dateFmtLocale)} à ${rdvData.time} avec ${rdvData.client_name}.\n\nLe rendez-vous a été ajouté à votre agenda.`)
        } catch (error) {
          console.error('[AiChatBot] RDV creation failed:', error instanceof Error ? error.message : error)
          addMessage('assistant', locale === 'pt' ? "❌ Ocorreu um erro ao criar a marcação. Por favor tente novamente." : "❌ Une erreur est survenue lors de la création du RDV. Veuillez réessayer.")
        }
        break
      }

      case 'create_devis':
      case 'create_facture': {
        onCreateDevis(rdvData || {})
        addMessage('assistant', locale === 'pt'
          ? `✅ **Formulário de ${rdvData?.docType || type} aberto!**\n\nAs informações foram pré-preenchidas. Complete os detalhes e valide.`
          : `✅ **Formulaire de ${rdvData?.docType || type} ouvert !**\n\nLes informations ont été pré-remplies. Complétez les détails et validez.`)
        setTimeout(() => setIsOpen(false), 1500)
        break
      }
    }

    setPendingAction(null)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || processing) return

    // Check if this is a confirmation response
    if (pendingAction) {
      const lower = input.toLowerCase().trim()
      const langue: LangueMessage = locale === 'pt' ? 'pt' : 'fr'
      if (REPONSES_OUI[langue].includes(lower)) {
        addMessage('user', input)
        setInput('')
        handleConfirmation(true)
        return
      }
      if (REPONSES_NON[langue].includes(lower)) {
        addMessage('user', input)
        setInput('')
        handleConfirmation(false)
        return
      }
      // If not a clear yes/no, treat as a new message
      setPendingAction(null)
    }

    // Check if user is selecting a document to link to a rapport
    const pendingLinkRaw = sessionStorage.getItem('fixit_pending_rapport_link')
    if (pendingLinkRaw) {
      try {
        const pendingLink = JSON.parse(pendingLinkRaw) as { type: 'devis' | 'facture'; rapportMsgId: string; docs: Array<{ id: string; clientName?: string; service?: string; totalTTC?: number; [k: string]: unknown }> }
        const num = parseInt(input.trim(), 10)
        if (num >= 1 && num <= pendingLink.docs.length) {
          const selectedDoc = pendingLink.docs[num - 1]
          addMessage('user', input)
          setInput('')
          sessionStorage.removeItem('fixit_pending_rapport_link')
          // Update the rapport in localStorage with the linked document ID
          const rapportsKey = `fixit_rapports_${artisan.id}`
          try {
            const rapports: Array<{ id: string; linkedDevisId?: string | null; linkedFactureId?: string | null; linkedDevisRef?: string; linkedFactureRef?: string; [k: string]: unknown }> = JSON.parse(localStorage.getItem(rapportsKey) || '[]')
            // Find the most recently added rapport (the one just confirmed)
            const lastRapport = rapports[rapports.length - 1]
            if (lastRapport) {
              const docLabel = selectedDoc.service || selectedDoc.clientName || selectedDoc.id
              if (pendingLink.type === 'devis') {
                lastRapport.linkedDevisId = selectedDoc.id
                lastRapport.linkedDevisRef = `${locale === 'pt' ? 'Orçamento' : 'Devis'} ${docLabel}`
              } else {
                lastRapport.linkedFactureId = selectedDoc.id
                lastRapport.linkedFactureRef = `${locale === 'pt' ? 'Fatura' : 'Facture'} ${docLabel}`
              }
              localStorage.setItem(rapportsKey, JSON.stringify(rapports))
            }
          } catch { /* ignore localStorage errors */ }
          // Update preview status to Lié
          setMessages(prev => prev.map(m =>
            m.id === pendingLink.rapportMsgId && m.documentPreview
              ? { ...m, documentPreview: { ...m.documentPreview!, status: 'Envoi?' } }
              : m
          ))
          const docTypeLabel = pendingLink.type === 'devis' ? 'devis' : 'facture'
          addMessage('assistant', locale === 'pt'
            ? `${pendingLink.type === 'devis' ? '📋' : '🧾'} **Relatório associado ${pendingLink.type === 'devis' ? 'ao orçamento' : 'à fatura'}: ${selectedDoc.clientName} · ${selectedDoc.service || 'Serviço'} · ${selectedDoc.totalTTC ?? '—'}€**\n\nQuer enviar este relatório ao cliente agora?`
            : `${pendingLink.type === 'devis' ? '📋' : '🧾'} **Rapport lié à la ${docTypeLabel} : ${selectedDoc.clientName} — ${selectedDoc.service || 'Service'} — ${selectedDoc.totalTTC ?? '—'}€**\n\nVoulez-vous envoyer ce rapport au client maintenant ?`)
          return
        }
      } catch { /* ignore parse errors */ }
      sessionStorage.removeItem('fixit_pending_rapport_link')
    }

    processMessage(input)
  }

  // Quick action buttons
  const quickActions = locale === 'pt' ? [
    { label: 'Nova marcação', icon: '📅', prompt: 'Quero criar uma marcação' },
    { label: 'Disponibilidades', icon: '⏰', prompt: 'Quais são as minhas disponibilidades?' },
    { label: 'Fazer orçamento', icon: '📄', prompt: 'Quero fazer um orçamento' },
    { label: 'Planeamento', icon: '📋', prompt: 'As minhas próximas marcações' },
  ] : [
    { label: 'Nouveau RDV', icon: '📅', prompt: 'Je veux créer un rendez-vous' },
    { label: 'Mes dispos', icon: '⏰', prompt: 'C\'est quoi mes disponibilités ?' },
    { label: 'Faire un devis', icon: '📄', prompt: 'Je veux faire un devis' },
    { label: 'Mon planning', icon: '📋', prompt: 'Mes prochains RDV' },
  ]

  return (
    <>
      {/* Floating draggable button */}
      {!isOpen && btnPos.x >= 0 && (
        <div
          onMouseDown={onArtisanMouseDown}
          onTouchStart={onArtisanTouchStart}
          // Repère du nouveau design du tableau de bord pro (design-nouveau.css) : ombre portée, sans anneau jaune.
          data-fixy-bulle=""
          className="fixed z-50 bg-white hover:bg-amber-50 rounded-full shadow-lg hover:shadow-xl transition-shadow flex items-center justify-center cursor-grab active:cursor-grabbing select-none border-2 border-[#FFC107]"
          style={{ left: btnPos.x, top: btnPos.y, width: ARTISAN_BTN_SIZE, height: ARTISAN_BTN_SIZE, touchAction: 'none' }}
          title={locale === 'pt' ? 'Fixy, o seu assistente' : 'Fixy — votre assistant'}
          role="button"
          tabIndex={0}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setIsOpen(true) }}
        >
          <div className="pointer-events-none">
            <FixyAvatar size={42} src={avatarFixy} />
          </div>
          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-green-500 rounded-full border-2 border-white animate-pulse pointer-events-none"></span>
        </div>
      )}

      {/* Chat window — positioned relative to button */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={locale === 'pt' ? 'Fixy, assistente IA' : 'Fixy — Assistant IA'}
          // Échap ferme Fixy seul : preventDefault, que respecte l'écouteur des fenêtres de l'écran (useFermetureParEchap).
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setIsOpen(false) } }}
          className="bg-white rounded-2xl shadow-2xl flex flex-col border border-gray-200 overflow-hidden max-w-[calc(100vw-2rem)] fixy-fenetre" style={getArtisanChatStyle()}>
          {/* Header */}
          <div className="bg-gradient-to-r from-[color:var(--tv-primary-fill,#FFC107)] to-[color:var(--tv-primary-fill,#FFD54F)] px-4 py-3 flex items-center justify-between flex-shrink-0 fixy-entete">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center shadow-sm">
                <FixyAvatar size={32} src={avatarFixy} />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 text-sm">Fixy</h3>
                <p className="text-[11px] text-gray-700 opacity-80">{locale === 'pt' ? 'O seu assistente pessoal' : 'Votre assistant personnel'}</p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              aria-label={locale === 'pt' ? 'Fechar o Fixy' : 'Fermer Fixy'}
              className="p-1.5 hover:bg-white/20 rounded-lg transition"
            >
              <X className="w-5 h-5 text-gray-900" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-gray-50" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} gap-2`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 flex-shrink-0 mt-1">
                    <FixyAvatar size={28} src={avatarFixy} />
                  </div>
                )}
                <div className="max-w-[80%]">
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[color:var(--tv-primary-fill,#FFC107)] text-gray-900 rounded-br-md'
                        : 'bg-white text-gray-800 shadow-sm border border-gray-100 rounded-bl-md'
                    }`}
                  >
                    {msg.content.split(/(\*\*.*?\*\*)/).map((part, i) => {
                      if (part.startsWith('**') && part.endsWith('**')) {
                        return <strong key={i}>{part.slice(2, -2)}</strong>
                      }
                      return <span key={i}>{part}</span>
                    })}
                  </div>
                  {/* Action result badges */}
                  {msg.actionsExecuted && msg.actionsExecuted.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {msg.actionsExecuted.map((a, i) => (
                        <span
                          key={i}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bot-action ${
                            a.result === 'success'
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                          }`}
                          title={LIBELLES_ACTIONS[a.tool] && a.detail}
                        >
                          {a.result === 'success' ? '✓' : '✗'} {libelleAction(a.tool, a.result === 'success', locale === 'pt' ? 'pt' : 'fr')}
                        </span>
                      ))}
                    </div>
                  )}
                  {/* Document preview card */}
                  {msg.documentPreview && (
                    <DocumentPreviewCard
                      msg={msg}
                      artisanId={artisan.id}
                      onCreateDevis={onCreateDevis}
                      onNavigate={onNavigate}
                      setMessages={setMessages}
                      addMessage={addMessage}
                    />
                  )}
                </div>
              </div>
            ))}

            {/* Confirmation buttons when action is pending */}
            {pendingAction && (
              <div className="flex justify-start">
                <div className="flex gap-2 ml-1">
                  <button
                    onClick={() => {
                      addMessage('user', locale === 'pt' ? 'Sim' : 'Oui')
                      handleConfirmation(true)
                    }}
                    className="px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg text-sm font-semibold transition flex items-center gap-1.5"
                  >
                    {locale === 'pt' ? '✓ Confirmar' : '✓ Confirmer'}
                  </button>
                  <button
                    onClick={() => {
                      addMessage('user', locale === 'pt' ? 'Não' : 'Non')
                      handleConfirmation(false)
                    }}
                    className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg text-sm font-semibold transition flex items-center gap-1.5"
                  >
                    {locale === 'pt' ? '✗ Cancelar' : '✗ Annuler'}
                  </button>
                </div>
              </div>
            )}

            {processing && (
              <div className="flex justify-start gap-2">
                <div className="w-7 h-7 flex-shrink-0 mt-1">
                  <FixyAvatar size={28} src={avatarFixy} />
                </div>
                <div className="bg-white px-4 py-3 rounded-2xl rounded-bl-md shadow-sm border border-gray-100 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[color:var(--tv-primary-border,#FFC107)]" />
                  <span className="text-sm text-gray-500">{locale === 'pt' ? 'Fixy a pensar...' : 'Fixy réfléchit...'}</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick actions (only show at beginning) */}
          {messages.length <= 1 && (
            <div className="px-4 py-2 flex gap-2 border-t border-gray-100 bg-white flex-shrink-0">
              {quickActions.map((qa) => (
                <button
                  key={qa.label}
                  onClick={() => processMessage(qa.prompt)}
                  className="flex-1 py-2 px-2 bg-gray-50 hover:bg-amber-50 hover:border-[color:var(--tv-primary-border,#FFC107)] border border-gray-200 rounded-lg text-xs font-medium text-gray-700 transition flex items-center justify-center gap-1.5"
                >
                  <span>{qa.icon}</span>
                  {qa.label}
                </button>
              ))}
            </div>
          )}

          {/* Recording overlay */}
          {isRecording && (
            <div className="px-4 py-2 bg-red-50 border-t border-red-200 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></div>
                <span className="text-sm text-red-700 font-medium flex-1">
                  {'🎙️'} {locale === 'pt' ? 'A gravar...' : 'Enregistrement en cours...'} {formatRecordingTime(recordingDuration)}
                </span>
                {voiceTranscript && (
                  <span className="text-xs text-red-500 italic truncate max-w-[150px]">{voiceTranscript}</span>
                )}
              </div>
            </div>
          )}

          {/* Input */}
          <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-gray-200 bg-white flex-shrink-0">
            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isRecording ? (locale === 'pt' ? '🎙️ Fale agora...' : '🎙️ Parlez maintenant...') : pendingAction ? (locale === 'pt' ? 'Responda sim ou não...' : 'Répondez oui ou non...') : (locale === 'pt' ? 'Ex: Marcação terça 15h Sr. Silva...' : 'Ex: RDV mardi 14h Mme Dupont...')}
                aria-label={locale === 'pt' ? 'Mensagem para o assistente IA' : "Message pour l'assistant IA"}
                className={`flex-1 px-3.5 py-2.5 border-2 rounded-xl focus:outline-none transition text-sm ${
                  isRecording
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-gray-200 focus:border-[color:var(--tv-primary,#FFC107)]'
                }`}
                disabled={processing || isRecording}
              />

              {/* Receipt scanner button */}
              {!processing && !isRecording && (
                <button
                  type="button"
                  onClick={() => setShowReceiptScanner(true)}
                  className="p-2.5 bg-gray-100 hover:bg-amber-100 text-gray-600 hover:text-amber-700 rounded-xl transition flex-shrink-0"
                  title={locale === 'pt' ? 'Digitalizar um talão de compra' : 'Scanner un ticket de caisse'}
                >
                  <Camera className="w-4 h-4" />
                </button>
              )}

              {/* Voice button (toggle: clic = start, reclic = stop & send) */}
              {!voiceSupported && !processing && (
                <button
                  type="button"
                  disabled
                  className="p-2.5 rounded-xl bg-gray-100 text-gray-300 flex-shrink-0 cursor-not-allowed"
                  title={locale === 'pt' ? 'Ditado por voz não suportado por este navegador' : 'Dictée vocale non supportée par ce navigateur'}
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
              {voiceSupported && !processing && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    if (isRecording) {
                      stopVoiceRecording()
                    } else {
                      startVoiceRecording()
                    }
                  }}
                  className={`p-2.5 rounded-xl transition flex-shrink-0 select-none ${
                    isRecording
                      ? 'bg-red-500 hover:bg-red-600 text-white scale-110 shadow-lg shadow-red-200'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-800'
                  }`}
                  title={locale === 'pt' ? (isRecording ? 'Clique para parar' : 'Clique para ditar') : (isRecording ? 'Cliquez pour arrêter' : 'Cliquez pour dicter')}
                >
                  <Mic className={`w-4 h-4 ${isRecording ? 'animate-pulse' : ''}`} />
                </button>
              )}

              {/* Send button */}
              <button
                type="submit"
                disabled={processing || !input.trim() || isRecording}
                className="p-2.5 bg-[color:var(--tv-primary-fill,#FFC107)] hover:bg-[color:var(--tv-primary-fill-hover,#FFD54F)] text-gray-900 rounded-xl transition disabled:opacity-40 flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            {voiceSupported && !isRecording && (
              <p className="text-[10px] text-gray-500 mt-1 text-center bot-aide">
                {'🎤'} {locale === 'pt' ? 'Clique no microfone para ditar a sua mensagem' : 'Cliquez sur le micro pour dicter votre message'}
              </p>
            )}
          </form>
        </div>
      )}
      {/* Receipt Scanner Modal */}
      {showReceiptScanner && (
        <ReceiptScanner
          mode="modal"
          onClose={() => setShowReceiptScanner(false)}
          onInject={(lines: DevisReceiptLine[], storeName?: string) => {
            setShowReceiptScanner(false)
            // Add a message showing what was scanned
            const summary = lines.map(l => locale === 'pt'
              ? `• ${l.description} (x${l.qty}): ${l.priceHT.toFixed(2)} EUR s/ IVA`
              : `• ${l.description} (x${l.qty}) — ${l.priceHT.toFixed(2)} EUR HT`).join('\n')
            const totalHT = lines.reduce((s, l) => s + l.totalHT, 0)
            setMessages(prev => [
              ...prev,
              {
                id: `scan-${Date.now()}`,
                role: 'assistant',
                content: locale === 'pt'
                  ? `📋 **Talão digitalizado${storeName ? `: ${storeName}` : ''}**\n\n${summary}\n\n**Total s/ IVA (com margem): ${totalHT.toFixed(2)} EUR**\n\n${lines.length === 1 ? 'O artigo foi preparado' : `Os ${lines.length} artigos foram preparados`}. Encontra-os no separador Orçamentos.`
                  : `📋 **Ticket scanné${storeName ? ` — ${storeName}` : ''}**\n\n${summary}\n\n**Total HT (avec marge) : ${totalHT.toFixed(2)} EUR**\n\nLes ${lines.length} article(s) ont été préparés. Rendez-vous dans l'onglet Devis pour les retrouver.`,
                action: {
                  type: 'create_devis',
                  data: { receiptLines: lines, storeName },
                },
              },
            ])
            // Store in localStorage for DevisFactureForm to pick up
            try {
              const key = `fixit_receipt_pending_${artisan?.id || 'unknown'}`
              const pending = JSON.parse(localStorage.getItem(key) || '[]')
              pending.push({ lines, storeName, scannedAt: new Date().toISOString() })
              localStorage.setItem(key, JSON.stringify(pending))
            } catch { /* ignore */ }
          }}
        />
      )}
    </>
  )
}
