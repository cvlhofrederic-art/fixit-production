/** Exemple de relevé bancaire CSV (séparateur « ; », virgule décimale, débit négatif). */
export const EXEMPLE_RELEVE_BANCAIRE_CSV = `Date;Libellé;Montant
04/06/2026;VIR SEPA GARNIER SOPHIE CHARGES T2;1840,00
05/06/2026;PRLV ELECTRICITE PARTIES COMMUNES;-312,40`

/** Exemple de liste de copropriétaires CSV (tiret cadratin dans les lots, champs vides « ;; »). */
export const EXEMPLE_LISTE_COPROPRIETAIRES_CSV = `Nom;Lot;Tantièmes;Solde;Téléphone;E-mail
Garnier Sophie;Lot 27 — Apt 4G;308/10000;-1840;06 22 11 90 04;sophie.garnier@example.com
Benali Karim;Lot 5 — Apt 1B;250/10000;-620;;
Mercier Laurent;Lot 12 — Apt B3;412/10000;0;06 12 34 56 78;l.mercier@example.com`
