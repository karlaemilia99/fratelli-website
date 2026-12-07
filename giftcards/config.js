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

  // Servicios que se pueden incluir en una gift card (se elige cuántos de cada uno).
  // Además, al crear se puede agregar un "monto libre" en dólares.
  SERVICES: [
    { name: 'Corte de cabello',   price: 12 },
    { name: 'Arreglo de barba',   price: 12 },
    { name: 'Combo pelo y barba', price: 22 }
  ],

  PAYMENT_METHODS: ['Efectivo', 'Transferencia', 'Tarjeta', 'De Una']
};
