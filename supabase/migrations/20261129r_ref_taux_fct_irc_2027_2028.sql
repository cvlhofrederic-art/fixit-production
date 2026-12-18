-- 20261129r — ref_taux (moteur de rentabilité BTP) : cotisations de l'ENI à 25,2 %, FCT à 0 en 2026, taux d'IRC
-- portugais de 2027 et 2028.
--
-- À LANCER APRÈS LE DÉPLOIEMENT de la PR qui choisit les tranches d'IS/IRC selon leur période de validité
-- (lib/rentabilite/charges.ts, tranchesValides). Avant elle, le moteur additionnait toutes les tranches de la table :
-- les lignes 2027 et 2028 tripleraient l'IRC.
--
-- Sources vérifiées le 29/11/2026 :
-- - FCT : Decreto-Lei n.º 115/2023, plus aucune entrega au Fundo de Compensação do Trabalho depuis le 01/05/2023 ; FGCT
--   (0,075 %) : entregas suspendues pendant l'Acordo de Médio Prazo de Melhoria dos Rendimentos (jusqu'à fin 2026). Le
--   seed 061 posait 1 % (« FCT + FGCT ») au 2026-01-01.
-- - IRC : Lei n.º 64/2025, de 7 de novembro — taux normal 19 % en 2026, 18 % en 2027, 17 % à partir de 2028 ; taux PME
--   de 15 % sur les premiers 50 000 € à partir de 2026 (CIRC art. 87.º). lib/fiscalite-pt.ts (tauxIrc) porte les mêmes
--   taux ; tests/lib/btp-pays-societe.test.ts vérifie l'accord.
-- - ENI : Código dos Regimes Contributivos (Lei n.º 110/2009) art. 168.º n.º 4 — 25,2 % pour les empresários em nome
--   individual et les titulaires d'EIRL (21,4 % = trabalhador independente simple, n.º 1). Le seed 061 posait 21,4 %.
--
-- Rejouable : chaque ordre ne touche que ce qui n'est pas encore fait (taux = 1, date de fin absente, ligne absente).

-- 0. Cotisations de l'ENI : 25,2 %
update public.ref_taux
set taux = 25.2,
    source_reglementaire = 'Código dos Regimes Contributivos art. 168.º n.º 4 (Lei n.º 110/2009)',
    description = 'Segurança Social ENI e titular de EIRL : 25,2 % do rendimento relevante'
where juridiction = 'PT'
  and type_charge = 'cotisations_sociales'
  and regime = 'eni'
  and taux = 21.4;

-- 1. FCT + FGCT : 0 % pour 2026
update public.ref_taux
set taux = 0,
    source_reglementaire = 'DL n.º 115/2023 (FCT: entregas eliminadas desde 01/05/2023), FGCT suspenso (Acordo de Rendimentos)',
    description = 'FCT + FGCT : 0 % (FCT fermé, FGCT suspendu)'
where juridiction = 'PT'
  and type_charge = 'fct'
  and date_debut_validite = '2026-01-01'
  and taux = 1;

-- 2. Les taux d'IRC 2026 s'arrêtent au 31/12/2026
update public.ref_taux
set date_fin_validite = '2026-12-31'
where juridiction = 'PT'
  and type_charge in ('irc', 'irc_seuil_pme')
  and date_debut_validite = '2026-01-01'
  and date_fin_validite is null;

-- 3. Taux d'IRC 2027 (18 %, PME 15 %) et à partir de 2028 (17 %, PME 15 %)
insert into public.ref_taux (juridiction, type_charge, regime, taux, seuil_min, seuil_max, date_debut_validite, date_fin_validite, source_reglementaire, description)
select v.juridiction, v.type_charge, v.regime, v.taux, v.seuil_min, v.seuil_max, v.date_debut_validite, v.date_fin_validite, v.source_reglementaire, v.description
from (values
  ('PT', 'irc_seuil_pme', 'all', 15.0::numeric, 0::numeric, 50000.00::numeric, '2027-01-01'::date, '2027-12-31'::date, 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME 2027', 'IRC 15 % sur les premiers 50 000 € — PME'),
  ('PT', 'irc_seuil_pme', 'all', 18.0, 50000.01, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal 2027', 'IRC 18 % au-delà de 50 000 €'),
  ('PT', 'irc', 'lda', 15.0, null, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME 2027', 'IRC taux réduit PME'),
  ('PT', 'irc', 'lda', 18.0, null, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal 2027', 'IRC taux normal'),
  ('PT', 'irc', 'unipessoal_lda', 15.0, null, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME 2027', 'IRC taux réduit PME'),
  ('PT', 'irc', 'unipessoal_lda', 18.0, null, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal 2027', 'IRC taux normal'),
  ('PT', 'irc', 'sa_pt', 18.0, null, null, '2027-01-01', '2027-12-31', 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal 2027', 'IRC taux normal'),
  ('PT', 'irc_seuil_pme', 'all', 15.0, 0, 50000.00, '2028-01-01', null, 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME a partir de 2028', 'IRC 15 % sur les premiers 50 000 € — PME'),
  ('PT', 'irc_seuil_pme', 'all', 17.0, 50000.01, null, '2028-01-01', null, 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal a partir de 2028', 'IRC 17 % au-delà de 50 000 €'),
  ('PT', 'irc', 'lda', 15.0, null, null, '2028-01-01', null, 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME a partir de 2028', 'IRC taux réduit PME'),
  ('PT', 'irc', 'lda', 17.0, null, null, '2028-01-01', null, 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal a partir de 2028', 'IRC taux normal'),
  ('PT', 'irc', 'unipessoal_lda', 15.0, null, null, '2028-01-01', null, 'CIRC art. 87.º n.º 2 (Lei n.º 64/2025) — taxa PME a partir de 2028', 'IRC taux réduit PME'),
  ('PT', 'irc', 'unipessoal_lda', 17.0, null, null, '2028-01-01', null, 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal a partir de 2028', 'IRC taux normal'),
  ('PT', 'irc', 'sa_pt', 17.0, null, null, '2028-01-01', null, 'CIRC art. 87.º n.º 1 (Lei n.º 64/2025) — taxa normal a partir de 2028', 'IRC taux normal')
) as v(juridiction, type_charge, regime, taux, seuil_min, seuil_max, date_debut_validite, date_fin_validite, source_reglementaire, description)
where not exists (
  select 1 from public.ref_taux r
  where r.juridiction = v.juridiction and r.type_charge = v.type_charge and r.regime = v.regime
    and r.taux = v.taux and r.date_debut_validite = v.date_debut_validite
);
