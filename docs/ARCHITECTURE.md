# Arquitectura del frontend

AQUA OS es una aplicación de una sola página construida con **React 19, TypeScript y Vite 8**, sin librerías de componentes ni de gráficas: los iconos, las gráficas y la vista del acuario están hechos a medida en SVG y Canvas. Así la identidad visual no depende de una plantilla, el paquete final pesa unos 130 kB comprimidos más la tipografía, y funciona sin internet en el equipo kiosk. La única tipografía, Archivo, se instala desde npm y viaja dentro de `dist`.

No había un proyecto previo que respetar, así que la estructura se definió desde cero con tres reglas: la interfaz nunca habla directamente con la red, la lógica de dominio no conoce React, y todo dato lleva su procedencia.

## Capas

La comunicación vive en **`src/services`**. `api/contracts.ts` contiene los tipos del contrato; `datasource.ts` define una interfaz `DataSource` con todas las operaciones (salud, sistema, sensores, lecturas, historial, tiras, alertas, eventos, configuración y suscripción en vivo). Hay dos implementaciones intercambiables: `api/http-source.ts`, que habla con el backend por REST y Server-Sent Events, y `demo/demo-source.ts`, que genera datos simulados en el navegador con funciones deterministas del tiempo (`demo/generator.ts`). Cambiar de una a otra es cambiar un ajuste.

La lógica pura está en **`src/domain`** y **`src/simulation`**: catálogo de parámetros y rangos, clasificación de estados, química (amoníaco libre, saturación de oxígeno, conversiones), reglas de alertas, la clasificación de carga biológica y el motor de simulación con su catálogo de especies. Son funciones sin efectos secundarios, fáciles de probar por separado.

El estado y la orquestación están en **`src/state`**. `runtime.ts` es el único lugar que llama a la fuente de datos: ejecuta el arranque paso a paso (lo que ve la pantalla de inicio), mantiene el flujo en vivo con respaldo por sondeo, reconecta con espera exponencial, detecta sensores retrasados o desconectados y recalcula carga biológica y alertas. Los componentes leen un almacén mínimo basado en `useSyncExternalStore` (`store.ts`, `app-store.ts`) y los ajustes persistentes (`settings.ts`).

La presentación está en **`src/components`** (piezas reutilizables: iconos, marcas de estado y procedencia, semáforo, gráfica de series temporales en filas, medidor de rango, vista del acuario) y **`src/features`**, una carpeta por sección con su propia hoja de estilos.

```
frontend/src
├── services/   api/ (contrato, cliente HTTP)  demo/ (generador DEMO)  datasource.ts
├── domain/     parameters  status  chemistry  bioload  alerts
├── simulation/ engine  model  compat  species  sim-store
├── state/      store  app-store  runtime  settings  hooks  selectors
├── components/ Icon  Logo  ui  TrafficLight  TankCanvas  charts/TimeChart
├── features/   boot  shell  overview  water  bioload  sensors  alerts  simulator  settings
└── styles/     tokens  base  components  pages
```

## Flujo de un dato

Un sensor publica una lectura en el backend, que la envía por `GET /stream` como evento `reading`. `HttpSource` la recibe y se la pasa al runtime, que agrupa las que llegan juntas en una sola actualización del almacén, la añade al búfer de las últimas dos horas y programa el recálculo de derivados. Los componentes suscritos (lecturas, gráficas, cabecera) se vuelven a dibujar; las gráficas de 24 h y 7 días piden su historial a `GET /readings` y le añaden la cola en vivo.

## Separación de modos

El monitoreo en vivo usa `appStore`. El simulador usa su propio almacén (`simulation/sim-store.ts`), guardado en otra clave de `localStorage`, y nunca escribe en el del monitoreo ni en el backend. Al entrar en la sección Simulador, la raíz del documento recibe `data-mode="simulation"`, lo que cambia el acento de color, la cabecera y el fondo en toda la aplicación.

## Cómo extender

Para **agregar un tipo de sensor**, se añade el `kind` en `contracts.ts`, su parámetro en `domain/parameters.ts` (unidad, decimales, rango, escala) y su posición en `SENSOR_ORDER`; el backend lo reporta en `/sensors` y aparece en todas las secciones. Para **conectar el backend real**, no hay que tocar código: se pone `"dataSource": "api"` y la `apiBaseUrl` correcta en `config.json`. Para **agregar una especie** al simulador, se añade una entrada en `simulation/species.ts` con sus datos de referencia. Para **cambiar una regla de alerta**, se edita `domain/alerts.ts`; los umbrales de rango y de cambio brusco ya son ajustables en la interfaz.

## Calidad

`npm run build` verifica tipos con TypeScript en modo estricto antes de compilar. La interfaz se revisó con capturas en 1024×600, 1366×768, 1440×900 y 1920×1080, en modo DEMO, contra la API simulada, con un sensor desconectado y con el servicio de datos caído, sin errores de la aplicación en la consola. Respeta la preferencia del sistema de reducir animaciones, el foco de teclado es visible en todos los controles, cada gráfica tiene su vista de tabla y ningún estado se comunica solo con color.
