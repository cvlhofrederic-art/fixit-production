-- 20261129a — ref_taux : taux d'IRC portugais de 2026 (moteur de rentabilité BTP).
--
-- Le seed 061 a posé pour le Portugal, valables au 1er janvier 2026, les taux d'IRC de 2024 : 17 % (taux PME sur les
-- premiers 50 000 € de matière imposable, CIRC art. 87.º n.º 2) et 21 % (taux normal, n.º 1). Les taux de 2026 sont
-- 15 % et 19 % (Lei n.º 64/2025 et Orçamento do Estado 2026 ; vérifiés le 29/11/2026 : oe.gov.pt, guides 2026). Relevé
-- de production du 29/11/2026 : lignes `irc_seuil_pme` (all) et `irc` (lda, unipessoal_lda, sa_pt), toutes au
-- 2026-01-01, encore à 17 et 21.
--
-- Les taux de 2026 n'ont jamais été 17 et 21 : ces lignes sont corrigées en place (pas de nouvelle période).
-- lib/services/tax-simulation.ts (IRC_PT) porte les mêmes taux ; tests/lib/btp-pays-societe.test.ts vérifie l'accord.
-- Rejouable : une seconde exécution ne trouve plus de ligne à 17 ou 21 et ne change rien.

update public.ref_taux
set taux = 15,
    source_reglementaire = 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME 2026',
    description = case when type_charge = 'irc_seuil_pme' then 'IRC 15 % sur les premiers 50 000 € — PME' else description end
where juridiction = 'PT'
  and type_charge in ('irc', 'irc_seuil_pme')
  and date_debut_validite = '2026-01-01'
  and taux = 17;

update public.ref_taux
set taux = 19,
    source_reglementaire = 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal 2026',
    description = case when type_charge = 'irc_seuil_pme' then 'IRC 19 % au-delà de 50 000 €' else description end
where juridiction = 'PT'
  and type_charge in ('irc', 'irc_seuil_pme')
  and date_debut_validite = '2026-01-01'
  and taux = 21;
