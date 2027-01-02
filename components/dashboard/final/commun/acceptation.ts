/**
 * Pour une société, ce réglage ne confirme que les rendez-vous créés par Fixy : la demande d'un client attend toujours sa
 * validation (app/api/bookings). La phrase le dit dans les deux positions.
 */
export const ACCEPTATION = {
  automatique: { pt: 'Marcações do Fixy confirmadas, pedidos dos clientes por validar', fr: 'Rendez-vous de Fixy confirmés, demandes des clients à valider' },
  manuel: { pt: 'Validação manual pelo responsável', fr: 'Validation manuelle par le responsable' },
}
