# Artisan vs BTP Pro — Séparation stricte

**RÈGLE #1 :** Ne JAMAIS modifier le côté BTP Pro (`orgRole === 'pro_societe'`) quand l'utilisateur demande une modif côté Artisan (`orgRole === 'artisan'`), et inversement. Sans demande explicite, la modif s'applique à UN seul côté.

## Matrice des fichiers

| Zone | Artisan | BTP Pro | Partagé (⚠️ conditionner) |
|---|---|---|---|
| Formulaire devis/facture | `components/DevisFactureForm.tsx` | `final/editeur/` ; Rétro : `components/DevisFactureFormBTP.tsx` | — |
| Générateur PDF | `lib/pdf/devis-generator-v2.ts` (V2) | `lib/pdf/devis-pdf-v3.ts` (V3) | `lib/pdf/build-v2-input.ts` |
| Téléchargement PDF | `downloadSavedDevis` avec `useBtpDesign: false` | `downloadSavedDevis` avec `useBtpDesign: true` | `lib/pdf/download-saved-devis.ts` |
| Section Devis | `DevisSection` branche artisan | `final/devis/` ; Rétro : `DevisSection` branche pro_societe | `components/dashboard/DevisSection.tsx` |
| Section Factures | `FacturesSectionV5` branche artisan | `final/factures/` ; Rétro : `FacturesSectionV5` branche pro_societe | `components/dashboard/FacturesSection.tsx` |
| Section Prestations | `components/dashboard/PrestationsSection.tsx` | `final/prestations/` ; Rétro : `PrestationsBTPSection` | — |
| Listes Devis/Factures V5 : recherche, cases à cocher, téléchargement groupé (ZIP) | `useBtpDesign: false` (PDF V2) | `useBtpDesign: true` (PDF V3, mode `action: 'fichier'`) | `components/dashboard/documents/OutilsListeDocuments.tsx`, `lib/documents/recherche-documents.ts`, `lib/pdf/telechargement-groupe.ts` |

`final/` = `components/dashboard/final/`, les écrans que voient les sociétés depuis le 27/12/2026 ; « Rétro » = ceux d'avant,
gardés au choix dans Mon profil. Une correction d'affichage BTP se regarde dans les deux.

## Règles de modification

1. **Fichier 100 % Artisan** (ex: `DevisFactureForm.tsx`) → modifier librement, aucun impact BTP.
2. **Fichier 100 % BTP** (ex: `DevisFactureFormBTP.tsx`, `devis-pdf-v3.ts`) → NE PAS TOUCHER sauf demande explicite BTP.
3. **Fichier partagé** (ex: `FacturesSectionV5`, `DevisSection`, `download-saved-devis.ts`) → conditionner avec `orgRole === 'artisan'` ou `useBtpDesign: false` selon le cible. TOUJOURS vérifier que les deux branches restent cohérentes.

## Pièges connus

- **Layout V5 est partagé** : `isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'`. Toucher V5 sans condition impacte les deux. Exemple : bouton Télécharger ajouté dans `FacturesSectionV5` conditionné par `orgRole === 'artisan'`.
- **`useBtpDesign` flag** : `downloadSavedDevis` route vers V2 (artisan) ou V3 (BTP) selon ce flag. Par défaut `false` → V2.
- **Franchise 293B** : Artisan EI/auto/micro. Adapter les mentions PDF V2 en conséquence (`PRIX U.` au lieu de `PRIX U. TTC`, pas de TVA calculée dans la liste factures, etc.). Le V3 BTP gère sa propre logique.
- **Numérotation** : séquence partagée via RPC `next_doc_number`, par `docType` et `artisan_id`. Pas de différenciation artisan/BTP à ce niveau. Préfixes selon le marché du titulaire de la série (migrations 20261122, 20261122b et 20261201) : une fiche en portugais → ORC/FT/NC/AD (AD = fatura de adiantamento, FA avant le 01/12/2026), sinon DEV/FACT/AV/AC ; le repli local des artisans suit la langue de la fiche (`lib/numerotation-prefixes.ts`).

## Check-list avant commit

- [ ] Quel(s) rôle(s) (`orgRole`) la modif impacte-t-elle ?
- [ ] Si fichier partagé, la condition (`orgRole === 'artisan'` / `useBtpDesign`) est-elle présente ?
- [ ] Le préfixe de commit reflète-t-il le scope ? (`feat(artisan):`, `fix(btp):`, `feat(shared):`)
- [ ] En cas de doute, tester les deux côtés (artisan + pro_societe) avant de pousser.

## Préfixes commit

- `feat(artisan):` / `fix(artisan):` — modif dashboard artisan uniquement
- `feat(btp):` / `fix(btp):` — modif dashboard BTP pro uniquement
- `feat(shared):` / `fix(shared):` — modif fichier partagé, impact les deux
