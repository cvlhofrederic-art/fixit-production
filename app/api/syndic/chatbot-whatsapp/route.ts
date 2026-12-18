// POST /api/syndic/chatbot-whatsapp — DÉSACTIVÉE (constat du 01/12/2026) : réponse 410 fixe.
//
// La route répondait à tout appelant : aucun contrôle d'identité, seule une limite de 20 requêtes par minute et par
// adresse IP, et le middleware laisse passer une requête sans en-tête Origin (un script). L'appelant écrivait aussi les
// consignes du modèle (base de connaissances et contexte de l'immeuble lus dans le corps, sans taille bornée) : un
// relais d'IA ouvert sur la clé Groq commune aux agents artisan et BTP, dont il pouvait épuiser le quota.
// Aucun écran ne l'appelle : ModChatbot (Syndic v54) est une maquette statique, sans appel réseau, et
// ChatbotWhatsAppSection n'est importé nulle part.
//
// La rouvrir demande un contrôle de l'appelant AVANT la lecture du corps et tout appel d'IA : session syndic
// (getAuthUser + isSyndicRole, lib/auth-helpers) pour un essai depuis le tableau de bord, ou signature du fournisseur
// WhatsApp (webhook, avec son propre format de message), plus des tailles bornées (Zod). L'ancien code est dans
// l'historique git de ce fichier. Garde : tests/api/syndic-chatbot-whatsapp-desactive.test.ts.
// Le corps n'est pas lu, rien n'est appelé, rien n'est journalisé (les relevés de Cloudflare comptent les appels).
// Gestionnaire synchrone (Sonar S7503 : pas d'`async` sans `await`) : scripts/generate-api-docs.ts ne lit que les
// gestionnaires `async`, la ligne de docs/api-reference.md est donc tenue à la main.

import { NextResponse } from 'next/server'

export function POST(): NextResponse {
  return NextResponse.json({ error: 'Service indisponible' }, { status: 410 })
}
