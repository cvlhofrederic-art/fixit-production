-- ═══════════════════════════════════════════════════════════════════════════════
-- Contas BTP : la fatura porte-t-elle le NIF de la société ? (06/12/2026)
--
-- Décision du 06/12/2026 (« fais au mieux méthode pro ») : une conta dit si son justificatif est une fatura au NIF
-- de la société (au Portugal, CIVA art. 19.º n.º 2 et 36.º : seule l'IVA d'une fatura passée au nom et au NIF de
-- l'acquéreur se déduit ; sans lui, la dépense est aussi « não devidamente documentada » pour l'IRC, CIRC
-- art. 23.º-A n.º 1 c)). Sans NIF, l'IVA de la conta n'est pas récupérée dans la rentabilité de l'obra, et le bureau voit la conta marquée « Sem NIF ».
--
-- Une colonne, vraie par défaut : les contas déjà enregistrées gardent leur calcul. Idempotente (IF NOT EXISTS).
-- Avant cette migration, l'application lit les contas comme « avec NIF » et refuse seulement de décocher la case
-- (503 nif_indisponible).
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.contas_btp
  ADD COLUMN IF NOT EXISTS nif_empresa BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.contas_btp.nif_empresa IS
  'Justificatif = fatura au NIF de la société (IVA déductible) ; false : talão sans NIF, IVA non récupérée.';
