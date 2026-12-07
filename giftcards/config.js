/* Configuración de las Gift Cards de Fratelli.
 * Después de publicar el Apps Script (ver GIFTCARDS-SETUP.md),
 * pega aquí la URL que termina en /exec.
 */
window.GIFTCARD_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbytgv9R3u6iSaptWrnnanwNY6q8HglFfCkvmv-w0Sthj0Ld2fGmCvC1v8qLOXohtqTC/exec',

  // Dirección pública de la página de la tarjeta (va dentro del QR y del link de WhatsApp).
  CARD_PAGE_URL: 'https://fratellibarberia.com/giftcards/tarjeta.html',

  WHATSAPP: '593979096771',

  // Título que aparece en la tarjeta.
  CAMPAIGN: 'Navidad 2026',

  // Fecha de vencimiento que se propone al crear una tarjeta (se puede cambiar en cada una).
  DEFAULT_EXPIRES: '2027-03-31',

  // Opciones rápidas al crear la tarjeta. "Monto libre" deja escribir cualquier valor.
  SERVICES: [
    { label: 'Corte de cabello',   amount: 12 },
    { label: 'Arreglo de barba',   amount: 12 },
    { label: 'Combo pelo y barba', amount: 22 },
    { label: 'Monto libre',        amount: null }
  ],

  PAYMENT_METHODS: ['Efectivo', 'Transferencia', 'Tarjeta', 'De Una']
};
