# Faturas certifiées par InvoiceXpress (VITFIX CONSTRUÇÕES, LDA)

Depuis le 30/11/2026, les faturas de la société listée dans `lib/invoicexpress/societes.ts` sont émises par
InvoiceXpress (API v2, https://docs.invoicexpress.com/v2), programme certifié AT n.º 192. Vitfix Pro ne numérote plus
aucune de ses faturas : numéro, date, ATCUD, signature et QR viennent d'InvoiceXpress. Ses orçamentos gardent la
numérotation de Vitfix Pro (ORC-). Toute autre société : rien ne change.

## Configuration (serveur seulement)

| Variable | Rôle |
|---|---|
| `INVOICEXPRESS_ACCOUNT_NAME` | sous-domaine du compte (`https://<compte>.app.invoicexpress.com`) |
| `INVOICEXPRESS_API_KEY` | clé de l'API (paramètre `api_key`, seule forme documentée) |
| `INVOICEXPRESS_SEQUENCE_ID` | facultatif : série à utiliser ; à défaut, la série par défaut du compte |

En production : `wrangler secret put INVOICEXPRESS_ACCOUNT_NAME`, puis de même pour les deux autres. Jamais dans le
dépôt, jamais côté navigateur. Sans configuration, l'émission répond 503 `nao_configurado` et la fatura reste en
brouillon : aucun numéro local de repli.

## Parcours de « Validar e guardar »

`hooks/dashboard/devis-btp/useEnregistrementDevis.ts` (éditeur, ancien et nouveau design) → `POST /api/btp/invoicexpress/faturas` → `lib/invoicexpress/emissao.ts` :

1. série : son code de validation AT des faturas (`current_invoice_validation_code`) doit exister ; « N/D » (série non
   communiquée à l'AT) → refus `serie_nao_comunicada` avant toute écriture ;
2. taxes du compte (`GET /taxes.json`) : nom de la taxe de chaque taux (région PT) ;
3. client retrouvé par son code (le NIF ; sans NIF, une empreinte du nom et de l'adresse), créé s'il n'existe pas, mis à
   jour si son nom, son adresse, sa ville ou son code postal ont changé, et seulement pour un brouillon (même client sur
   la fatura certifiée et sur le PDF) ; un professionnel sans NIF (9 chiffres pour un Portugais) est refusé avant ;
4. fatura créée en brouillon, `proprietary_uid` = identifiant stable du document (une seconde demande rend le document
   d'origine) ; un brouillon rendu ainsi est toujours remplacé (PUT) par le contenu actuel, date du jour comprise ;
5. totaux d'InvoiceXpress comparés à ceux de Vitfix Pro, au centime : un écart laisse la fatura en brouillon des deux
   côtés (`totais_divergentes`) ;
6. `change-state` → `finalized`, relecture : numéro imprimé « FT <série>/<n.º> », ATCUD (refus de « N/D »), 4
   caractères de `saft_hash` ;
7. QR (`/api/qr_codes/<id>.json`, 202 tant qu'il est en génération) : son PNG est gardé dans le document
   (`invoicexpress.qrPng`) ; s'il manque (ou si InvoiceXpress a échoué sur le QR seul, ce qui ne fait plus échouer une
   fatura finalisée), `POST /api/btp/invoicexpress/qr` le redemande avant chaque PDF (droit de lecture des factures).

Une fatura déjà finalisée par une demande précédente (réponse perdue) n'est reprise que si client, lignes, référence et
motif d'exonération sont ceux du document ; sinon refus avec son numéro. Depuis les listes, le brouillon « émission en
cours » est envoyé en base avant l'appel et sa suppression avertit. Un adiantamento sur une fatura (déjà au montant
total) est refusé, et son bouton masqué.

Avant tout envoi, une fenêtre de confirmation (client, NIF, total, IVA) rappelle que la fatura part aux Finanças et ne
s'efface plus ; annuler n'écrit ni n'envoie rien. Un particulier peut donner son NIF (champ facultatif, pour les sociétés
InvoiceXpress seulement) : envoyé à InvoiceXpress et imprimé sur le PDF.

Le navigateur enregistre `docNumber`, `docDate` et `invoicexpress` (numéro, ATCUD, signature, QR) dans le document,
synchronisé comme les autres. « Faturar » depuis un orçamento et les faturas de adiantamento passent par la même route
(`emitDocument`, option `emitirInvoiceXpress`) ; un brouillon marqué `emissaoInvoiceXpressPendente` est écrit avant l'appel,
pour que le clic suivant, après un échec, réutilise le même identifiant (donc la même fatura). `/api/doc-number` refuse
tout numéro de fatura, d'adiantamento ou de nota de crédito à cette société (409 `numeracao_invoicexpress`). Un
orçamento émis ne peut pas être basculé en fatura dans le formulaire (« Faturar » depuis la liste). La clé d'API est
effacée des événements Sentry (`effacerJetonsServeurSentryQr`, lib/vitfixsignal/sentry-desinscription.ts).

## PDF (`lib/pdf/devis-pdf-v3.ts`, entrée `certificacaoAt`)

« ATCUD:<code>-<n.º> » juste au-dessus du QR (30 × 30 mm), puis « <4 caractères>-Processado por programa certificado
n.º 192/AT », sur la dernière page ; l'ATCUD au pied de chaque autre page (FAQ 4325 de l'AT). La phrase « Documento
gerado por Vitfix Pro » disparaît de ces faturas. Le PDF refuse des données certifiées dont le numéro ou le total TTC ne
sont pas ceux du document. Une fatura certifiée rouverte dans le formulaire est figée : son PDF est celui du document
enregistré, jamais celui de l'écran.

La société garde son gabarit Vitfix (lib/pdf/modele-vitfix-fatura.ts) : même bloc en bas à droite de la dernière
page, l’ATCUD au pied des autres, et « (Vitfix Pro) » retiré du pied. Ce PDF est le nôtre, pas celui que produit
InvoiceXpress : faire confirmer par le comptable qu’il peut être remis au client.

## Pas encore pris en charge (refus explicite, rien n'est numéroté localement)

- notas de crédito : à émettre directement dans InvoiceXpress ;
- faturas avec lignes négatives (déduction d'adiantamentos) : idem ;
- désignations de plus de 200 caractères ou 20 lignes (InvoiceXpress les tronquerait en silence), lignes chiffrées
  sans désignation ;
- annuler une fatura certifiée depuis Vitfix Pro : à faire dans InvoiceXpress.

## Essai sur un compte d'essai

`node scripts/invoicexpress-essai.mjs` (lecture : séries et taxes), puis `--emitir` (une fatura de test de 10 € + IVA
23 %, confirmation par le nom du compte). La clé est saisie au clavier, masquée, et n'est enregistrée nulle part.
