# Contrato de API — AQUA OS v1

Este documento es el acuerdo entre los cuatro frentes del proyecto: hardware (sensores), sistema operativo, backend y frontend. La interfaz ya está programada contra este contrato, y el servidor simulado de `backend-mock/server.mjs` lo implementa completo, de modo que cada equipo puede avanzar sin esperar a los demás. Los tipos exactos, con los mismos nombres de campo, están en `frontend/src/services/api/contracts.ts`; si este documento y ese archivo llegan a diferir, se corrige el documento.

## Convenciones generales

Todas las rutas cuelgan de `/api/v1` y responden JSON en UTF-8. Los instantes se expresan siempre como milisegundos Unix en UTC (el campo se llama `t` o termina en `At`), porque así JavaScript, Python y C los manejan sin ambigüedad de zona horaria; la interfaz se encarga de mostrarlos en hora local.

El backend envía siempre **unidades base** y nunca convierte para presentación: temperatura en °C, pH sin unidad, sólidos disueltos en mg/L (ppm), conductividad en µS/cm, turbidez en NTU, oxígeno disuelto en mg/L, resultados de tiras en mg/L y durezas en grados alemanes (°dGH, °dKH). Si el usuario prefiere °F o µS/cm, la conversión ocurre en el frontend.

Un valor que no se pudo medir se envía como `null` con calidad `"missing"`; nunca como cero ni como el último valor repetido, porque la interfaz dibuja los huecos honestamente y un cero falso dispararía alertas.

Si el backend entrega datos de prueba en lugar de mediciones reales, `GET /system` debe responder `"demo": true`. Con eso la interfaz marca todo como DEMO aunque esté conectada a la API, que es exactamente lo que pasa con el servidor simulado.

Los errores usan los códigos HTTP habituales con un cuerpo `{ "error": "mensaje legible" }`: 400 para parámetros inválidos, 404 para recursos inexistentes, 422 para cuerpos que no cumplen el formato y **501 para funciones que el contrato prevé pero todavía no existen** (por ejemplo la lectura de tiras por cámara). La interfaz trata el 501 como "aún no disponible" y lo explica al usuario.

Si la interfaz y la API se sirven desde puertos distintos (por ejemplo 4173 y 8080), el backend debe enviar los encabezados CORS `Access-Control-Allow-Origin` con el origen de la interfaz. Si el backend sirve también los archivos de la interfaz, no hace falta.

## Lo que el frontend necesita recibir

### `GET /health`

Comprobación rápida que la interfaz consulta cada diez segundos para saber si hay conexión y medir la latencia.

```json
{ "status": "ok", "version": "1.0.0", "time": 1765640000000 }
```

`status` puede ser `"ok"` o `"degraded"` (el servicio responde pero algo interno falla). Cualquier otra respuesta, o ninguna en seis segundos, se interpreta como desconexión y la interfaz reintenta con espera creciente de 2 a 30 segundos.

### `GET /system`

Información del sistema operativo, que alimenta la sección "Desde el arranque" y el pie de la navegación. Es responsabilidad del equipo de sistema operativo decidir de dónde sale cada dato (por ejemplo `/proc/uptime`, `/sys/class/thermal`, `hostnamectl`).

```json
{
  "hostname": "aquaos-lab",
  "os": { "name": "AQUA Linux", "version": "1.0", "kernel": "6.12.4" },
  "appVersion": "1.0.0",
  "apiVersion": "v1",
  "bootTime": 1765380000000,
  "serviceStartTime": 1765380042000,
  "readingsSinceBoot": 187340,
  "cpuTempC": 48.2,
  "memory": { "usedMb": 412, "totalMb": 1906 },
  "disk": { "usedGb": 3.1, "totalGb": 29.7 },
  "network": { "ip": "192.168.1.40", "online": true },
  "kiosk": true,
  "demo": false
}
```

Solo `hostname`, `os.name`, `appVersion`, `apiVersion` y `bootTime` son obligatorios; el resto se muestra si existe.

### `GET /sensors`

La lista de canales que el sistema conoce. **El frontend no inventa sensores**: muestra exactamente lo que esté aquí. Un canal previsto pero sin hardware se reporta con `installed: false` y estado `"not_installed"`, y la interfaz lo presenta como tal (hoy es el caso del oxígeno disuelto en el modo DEMO).

```json
[
  {
    "id": "temp-1",
    "kind": "temperature",
    "label": "Temperatura del agua",
    "unit": "°C",
    "installed": true,
    "state": "online",
    "model": "modelo-que-reporte-el-driver",
    "bus": "1-Wire",
    "address": "direccion-del-bus",
    "sampleIntervalS": 5,
    "lastSeen": 1765640000000,
    "latencyMs": 12,
    "calibration": { "lastAt": 1763000000000, "dueAt": 1778000000000, "note": "Sin calibración necesaria" },
    "lastReading": { "sensorId": "temp-1", "t": 1765640000000, "v": 25.12, "q": "ok" }
  }
]
```

Los valores de los ejemplos son ilustrativos y no describen el hardware del proyecto. `kind` toma uno de estos valores: `temperature`, `ph`, `tds`, `conductivity`, `turbidity`, `dissolved_oxygen`. Si se agrega otro tipo en el futuro, hay que añadirlo también en `contracts.ts` y en `domain/parameters.ts`.

`state` describe la comunicación del canal: `online` (llegan lecturas a tiempo), `stale` (la última tiene más de tres intervalos), `offline` (no hay comunicación con el bus o el driver), `calibrating` (sus valores no son válidos en este momento), `error` (el driver reporta un fallo, descrito en `error`) y `not_installed`. Como protección adicional, la interfaz también degrada a `stale` u `offline` por su cuenta si deja de recibir lecturas, aunque el backend siga diciendo `online`.

Los campos `model`, `bus` y `address` son informativos; si el backend no los conoce, se omiten y la interfaz escribe "no reportado".

### `GET /readings/latest`

La última lectura de cada canal instalado, con la misma forma que `lastReading`. Se usa como respaldo cuando el flujo en vivo no está disponible.

### `GET /readings?sensor=temp-1&from=…&to=…&step=300`

Historial de un canal entre `from` y `to` (milisegundos) con una muestra cada `step` segundos. El backend decide cómo agregar (promedio por intervalo es lo recomendable) y marca con `null` los intervalos sin datos.

```json
{
  "sensorId": "temp-1",
  "unit": "°C",
  "from": 1765553600000,
  "to": 1765640000000,
  "stepS": 300,
  "points": [ { "t": 1765553700000, "v": 25.04, "q": "ok" }, { "t": 1765554000000, "v": null, "q": "missing" } ]
}
```

La interfaz pide como máximo unos dos mil puntos por consulta: 1 h a 15 s, 6 h a 60 s, 24 h a 300 s y 7 días a 1800 s.

### `GET /stream` (Server-Sent Events)

Flujo en vivo. Se eligió SSE en lugar de WebSocket porque es HTTP plano, el navegador reconecta solo y se implementa en pocas líneas en Python, Node o Go. Cada mensaje lleva un nombre de evento y un JSON:

```
event: reading
data: {"sensorId":"ph-1","t":1765640005000,"v":7.11,"q":"ok"}

event: sensor_state
data: {"sensorId":"turb-1","state":"offline","at":1765640010000}

event: alert
data: {"id":"backend:filter-flow","severity":"warning","category":"system","title":"…","raisedAt":1765640010000,"source":"backend"}

event: heartbeat
data: {"t":1765640015000}
```

Conviene enviar `heartbeat` cada 15 segundos para que proxies o firewalls no cierren la conexión. Si el flujo se cae, la interfaz pasa sola a consultar `/readings/latest` cada `pollIntervalMs` y lo indica en la cabecera como "sin flujo en vivo (sondeo)".

### `GET /strip-tests?limit=100`

Historial de pruebas de tiras reactivas, de la más reciente a la más antigua.

```json
[
  {
    "id": "a8f3k2",
    "takenAt": 1765220000000,
    "createdAt": 1765220400000,
    "method": "manual",
    "stripBrand": "Tiras 7 en 1",
    "values": { "nitrate": 25, "nitrite": 0, "ammonia": 0.25, "ph": 7.2, "gh": 7, "kh": 6, "chlorine": 0 },
    "note": "Antes del cambio de agua"
  }
]
```

Solo se incluyen en `values` los parámetros que se leyeron. Las claves posibles son `nitrate`, `nitrite`, `ammonia` (amonio total, NH₃+NH₄⁺), `ph`, `gh`, `kh` y `chlorine`.

### `GET /alerts?status=all`

Alertas que genera el backend (por ejemplo, un fallo de la bomba que detecte el hardware). Son opcionales: la interfaz ya tiene su propio motor de reglas para rangos, sensores desconectados, cambios bruscos y mediciones pendientes, y combina ambas fuentes. El `id` debe ser estable para la misma condición, para que no se dupliquen.

```json
{ "id": "backend:filter-flow", "severity": "warning", "category": "system", "title": "Caudal del filtro bajo", "detail": "…", "raisedAt": 1765640010000, "resolvedAt": null, "source": "backend" }
```

`severity` es `info`, `warning` o `critical`; `category` es `out_of_range`, `sensor`, `sudden_change`, `pending`, `ecosystem` o `system`.

### `GET /events`

Bitácora del ecosistema: cambios de agua, mantenimiento del filtro, peces agregados o retirados, tratamientos y notas. `kind` es uno de `water_change`, `feeding`, `filter_maintenance`, `fish_added`, `fish_removed`, `treatment`, `note`; `amount` lleva el porcentaje, los gramos o el número de peces según el caso.

### `GET /config/aquarium`

Configuración física del acuario: volumen neto, dimensiones, filtro, plantas, fotoperiodo, alimentación, rutina de cambios de agua y población (con los `speciesId` del catálogo de `frontend/src/simulation/species.ts`). Si el backend todavía no lo implementa, puede responder 404 y la interfaz guardará esta configuración localmente en el equipo.

## Lo que el frontend envía

La interfaz solo escribe en cuatro lugares, todos de datos capturados por personas. No envía órdenes a ningún actuador.

`POST /strip-tests` registra una prueba de tiras con el cuerpo `StripTestInput` (los campos de arriba sin `id` ni `createdAt`). El backend responde 201 con la prueba completa.

`POST /strip-tests/scan` queda reservado para la lectura por cámara. El frontend enviará la foto como cuerpo binario (`image/jpeg`) y espera de vuelta un `StripTestInput` con `method: "camera"`, que mostrará marcado para que el usuario lo confirme antes de guardarlo. Mientras no exista, el backend debe responder **501**.

`POST /alerts/{id}/ack` marca una alerta del backend como reconocida (las reglas locales se reconocen en el propio frontend).

`POST /events` agrega un evento a la bitácora, y `PUT /config/aquarium` reemplaza la configuración del acuario.

## Lo que el simulador NO envía

Los escenarios del simulador se calculan y guardan solo en el navegador (`localStorage`, clave `aquaos.sim.v1`). No se mandan al backend, no cambian la configuración real y "Restablecer simulación" los borra sin tocar nada más. Esta separación es deliberada: el profesor pidió que los modos en vivo y de simulación nunca se mezclen.

## Fuera de alcance por ahora

No existen rutas para actuadores (calentador, bomba, alimentador, iluminación), porque esos componentes no se han implementado. Cuando el equipo de hardware los tenga, la propuesta es agregarlos bajo `/api/v1/actuators` con un `GET` de estado y un `POST` de órdenes que requiera confirmación explícita en la interfaz; se documentará en una versión 1.1 del contrato antes de programarlo.

## Lista de verificación por equipo

**Hardware.** Definir qué sensores existen realmente, su intervalo de muestreo y cómo se detecta una desconexión (para reportar `offline` en lugar de valores congelados). Documentar el procedimiento y la vigencia de la calibración de pH, que es el sensor que más la necesita.

**Sistema operativo.** Proveer los datos de `GET /system`, instalar las unidades de `deploy/systemd`, crear el usuario `aquaos` y decidir el método de kiosk (ver `docs/LINUX.md`).

**Backend.** Implementar las rutas en el orden en que la interfaz las usa: `/health`, `/system`, `/sensors`, `/readings/latest`, `/readings`, `/stream`, `/strip-tests`; después `/events`, `/config/aquarium` y `/alerts`. Usar `backend-mock/server.mjs` como referencia de comportamiento y comparar respuestas con `curl`.

**Frontend.** Mantener `contracts.ts` sincronizado con este documento y no consumir campos que no estén aquí.
