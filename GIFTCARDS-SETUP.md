# Gift Cards Fratelli · Guía de instalación

Las gift cards se guardan en una hoja de Google Sheets de tu cuenta. La web solo muestra las tarjetas y le pide a la hoja que cree, verifique o canjee códigos.

Lo que hay en el repositorio:

| Archivo | Para qué sirve |
|---|---|
| `apps-script/Code.gs` | El "cerebro": va dentro de la hoja de Google (paso 2) |
| `giftcards/staff.html` | Área del barbero: crear, canjear y ver las últimas tarjetas |
| `giftcards/tarjeta.html` | Página pública de cada gift card (la que abre el QR) |
| `giftcards/config.js` | Aquí va la URL del Apps Script, los servicios, precios y fecha de vencimiento |
| `index.html` | Nueva sección "Gift Cards" en la página principal |

Mientras `config.js` no tenga la URL, el área del staff funciona en **modo de prueba** (PIN `123456`, las tarjetas solo se guardan en ese navegador).

---

## 1. Crear la hoja

1. Entra a [sheets.new](https://sheets.new) con la cuenta de Google de la barbería.
2. Ponle de nombre **Fratelli Gift Cards**.

## 2. Pegar el código

1. En la hoja: **Extensiones → Apps Script**.
2. Borra lo que aparece en `Código.gs` y pega todo el contenido de [`apps-script/Code.gs`](apps-script/Code.gs).
3. Haz clic en el engranaje (**Configuración del proyecto**) y en **Zona horaria** elige `(GMT-05:00) Ecuador` (America/Guayaquil).
4. Guarda (ícono de disquete).

## 3. Preparar la hoja y elegir el PIN

1. Vuelve a la pestaña de la hoja y **recárgala**. Aparece un menú nuevo: **Gift Cards**.
2. **Gift Cards → 1. Preparar la hoja**. Google pedirá permisos:
   - Elige tu cuenta.
   - Si sale "Google no ha verificado esta aplicación", toca **Configuración avanzada → Ir a … (no seguro)**. Es normal: el script es tuyo y solo usa esta hoja.
3. **Gift Cards → 2. Cambiar PIN del staff** y escribe un PIN de al menos 6 caracteres. Ese PIN lo usan los barberos. No lo pongas en ningún archivo del repositorio (es público).

## 4. Publicar el script como aplicación web

1. En Apps Script: **Implementar → Nueva implementación**.
2. En "Tipo" (engranaje) elige **Aplicación web**.
3. **Ejecutar como:** Yo. **Quién tiene acceso:** Cualquier usuario.
4. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

## 5. Conectar la web

Pega la URL en `giftcards/config.js`:

```js
API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec',
```

y publica la web como siempre. (También puedes pasarle la URL a Claude y lo hace por ti.)

---

## Uso diario

**Vender una gift card**
1. Abre `fratellibarberia.com/giftcards/staff.html` en el celular (la primera vez pon tu nombre y el PIN). Tip: "Agregar a pantalla de inicio" para tenerla como app.
2. Pestaña **Crear**: con − y + elige cuántos de cada servicio incluye (por ejemplo 3 cortes, o 1 corte + 1 barba). Si quieres, agrega un monto libre en dólares.
3. Completa para quién, de quién y un mensaje → **Generar gift card**.
4. Toca **Compartir** para mandar la imagen por WhatsApp, o **Descargar imagen**.

**Usar un servicio (canjear de a uno)**
- Escanea el QR con la cámara del celular: se abre la tarjeta con la lista de servicios y un botón **Usar 1** en cada uno (solo en celulares donde ya se ingresó el PIN).
- O en **Canjear** escribe el código y toca **Verificar**.
- Toca **Usar 1** en el servicio que se hace hoy y vuelve a tocar para confirmar. Se descuenta solo ese servicio; los demás quedan pendientes para otra visita.
- Cuando ya no quedan servicios, la tarjeta pasa a `CANJEADA` (en la web dice "Ya se usó por completo") y no se puede volver a usar.

**En la hoja**
- Pestaña **Gift Cards**: una fila por tarjeta, con lo que incluye (**Servicios**), lo que le **Queda**, valor, fechas y quién la creó.
- Pestaña **Usos**: una fila por cada servicio usado, con fecha, código, servicio, lo que quedó y quién la atendió.
- Para **anular** una tarjeta, cambia su Estado a `ANULADA`.
- No cambies las columnas **Código** ni **Detalle (no editar)**: ahí el sistema lleva la cuenta.

**Cambiar el PIN:** menú Gift Cards → Cambiar PIN del staff. Los celulares tendrán que ingresar el nuevo.

**Si se actualiza el código del script:** pega el nuevo `Code.gs`, guarda, corre **Gift Cards → 1. Preparar la hoja**, y luego **Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. La URL no cambia.

## Seguridad

- Los códigos tienen 8 caracteres aleatorios (más de 800 mil millones de combinaciones), así que no se pueden adivinar.
- Crear y usar servicios exige el PIN. Tras 8 intentos fallidos se bloquea 15 minutos.
- La página pública solo muestra los servicios, lo que queda, el historial de fechas, los nombres, el mensaje y si la tarjeta es válida. El teléfono y la forma de pago quedan solo en la hoja.
- Quien tenga la imagen o el link puede usar la tarjeta (como un billete). Recomienda enviarla solo a quien la va a recibir.
