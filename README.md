# AQUA OS — Equipo frontend

AQUA OS es el sistema de monitoreo, análisis y simulación de un acuario inteligente que corre a pantalla completa sobre un sistema operativo Linux propio. Este repositorio es la parte del **equipo de frontend**. Contiene la interfaz completa, un backend simulado que cumple el contrato de API para que los demás equipos puedan probar su parte sin esperar a nadie, los servicios de systemd y el modo kiosk, y la documentación técnica.

Este README explica cómo encajan las cuatro partes del proyecto, cómo ejecutar la interfaz y qué le toca hacer a cada equipo: **hardware**, **backend** y **sistema operativo (Arch Linux)**.

## Cómo se conectan las partes

La información viaja en una sola dirección, desde el agua hasta la pantalla:

```
 Sensores en el agua ──► Placa de adquisición ──USB──► Backend ──HTTP /api/v1──► Interfaz (navegador kiosk)
 (temperatura, pH,       (Arduino, lee y envía       (guarda historial,       (este repositorio)
  TDS, turbidez)          una línea JSON cada 5 s)    expone la API)
                         └──────────────── todo corre en el equipo con Arch Linux ────────────────┘
```

Cada equipo trabaja contra un acuerdo fijo, así que puede avanzar por su lado:

| Equipo | Entrega | Acuerdo que debe respetar |
| --- | --- | --- |
| Hardware | Sensores conectados a una placa que envía lecturas por USB | El formato de mensaje descrito en la sección de hardware |
| Backend | Un servicio que lee esas lecturas y las sirve por HTTP | `docs/API_CONTRACT.md` |
| Sistema operativo | Arch Linux configurado para arrancar todo solo y mostrar la interfaz | Las unidades de `deploy/` y los pasos de la sección de sistema operativo |
| Frontend | Esta interfaz | `frontend/src/services/api/contracts.ts` |

Mientras el hardware y el backend no estén listos, la interfaz funciona con datos de demostración, siempre marcados como **DEMO**. Además, `backend-mock/server.mjs` imita al backend real para que los equipos prueben la integración.

## Qué hace la interfaz

La **vista general** dice de un vistazo si el acuario está bien. Muestra un corte del tanque con los peces a escala y cada sensor cableado a su lectura. También tiene el semáforo de carga biológica y la evolución de temperatura, pH, sólidos disueltos y turbidez.

**Análisis del agua** registra pruebas de tiras reactivas y muestra el historial y comparaciones. **Carga biológica** explica el semáforo factor por factor. **Sensores** muestra el estado de comunicación y el historial de cada canal. **Alertas** reúne lo que está fuera de rango, los sensores desconectados y las mediciones pendientes. El **simulador** prueba situaciones hipotéticas, como agregar peces, apagar el filtro o cambiar la temperatura, y compara escenarios sin tocar los datos reales. **Ajustes** cubre la conexión, el acuario, las unidades, los rangos y el modo kiosk.

---

## Ejecutar el proyecto

### Requisitos

Hace falta **Node.js 20.19 o superior** para compilar o para el modo desarrollo. Para servir la interfaz ya compilada basta con **Python 3**. Instalación según la distribución:

```bash
sudo pacman -S --needed git nodejs npm python          # Arch Linux
sudo dnf install git nodejs npm python3                # Fedora
sudo apt install git nodejs npm python3                # Debian 13 / Raspberry Pi OS / Ubuntu 25.04+
```

Clona el repositorio e instala las dependencias de la interfaz una sola vez:

```bash
git clone https://github.com/georgecodes376/Equipo-frontend.git
cd Equipo-frontend/frontend
npm install
```

### Ver la interfaz con datos DEMO

Este es el camino más rápido para verla, sin hardware ni backend:

```bash
npm run dev
```

Abre `http://127.0.0.1:5173`. La página se recarga sola cada vez que guardas un cambio en el código.

### Ver la interfaz conectada a la API simulada

En una segunda terminal, dentro de `frontend`, levanta el backend simulado:

```bash
npm run mock
```

Después abre `http://127.0.0.1:5173/?source=api`. La cabecera mostrará "En línea" con la latencia. El script `scripts/dev.sh` hace las dos cosas en una sola terminal.

### Compilar para el equipo final

```bash
npm ci
npm run build
npm run serve
```

`npm run build` revisa los tipos y genera la carpeta `frontend/dist`, que no se sube al repositorio porque se puede regenerar. `npm run serve` la sirve en `http://127.0.0.1:4173` tal como se verá en el equipo final.

Algunas opciones se pueden poner en la dirección:

- `?source=api` o `?source=demo` eligen la fuente de datos.
- `?kiosk=1` oculta el cursor cuando no se mueve.
- `?boot=0` se salta la pantalla de arranque.

Con teclado, las teclas 1 a 7 cambian de sección.

---

## Equipo de hardware: conectar los sensores

El objetivo del hardware es medir el agua y enviar las lecturas al equipo Linux por USB. La interfaz **solo muestra los sensores que realmente existan**. Si un sensor no se instala, por ejemplo el de oxígeno disuelto, aparece como "no instalado" y el sistema sigue funcionando. No hace falta tener todos para empezar.

### Configuración recomendada

Recomendamos usar una placa **Arduino Uno o Nano** como placa de adquisición, conectada por USB al equipo con Arch Linux:

- Su conversor analógico trabaja a 5 V, el mismo voltaje de salida de los módulos de pH, TDS y turbidez más comunes, así que no hacen falta divisores de voltaje.
- Aísla la parte eléctrica de los sensores del equipo principal.
- Funciona igual con cualquier distribución de Linux.

Una ESP32 también sirve, pero su conversor es de 3.3 V y menos lineal: requiere divisores y más calibración.

Los sensores que encajan con lo que la interfaz ya sabe mostrar son estos (los modelos son ejemplos comunes, no una compra obligatoria):

| Variable | Sensor de ejemplo | Conexión en el Arduino | Notas |
| --- | --- | --- | --- |
| Temperatura | DS18B20 sumergible | Pin digital 2, con una resistencia de 4.7 kΩ entre datos y 5 V | Digital (1‑Wire); es el más confiable y fácil |
| pH | Sonda pH con módulo analógico | A0 | Necesita calibración con soluciones de pH 4 y 7 |
| TDS (sólidos disueltos) | Módulo TDS analógico | A1 | Su lectura depende de la temperatura: compénsenla con la del DS18B20 |
| Turbidez | Módulo de turbidez analógico | A2 | Da una medida orientativa; conviértanla a NTU con la curva del fabricante |
| Oxígeno disuelto | Sonda analógica de OD (opcional) | A3 | Es costosa; si no la consiguen, la interfaz usa una estimación marcada como tal |

### Pasos

1. **Conectar y probar cada sensor por separado** en el Arduino. Imprimir su lectura en el monitor serie antes de juntar todo, para identificar a tiempo cuál falla.
2. **Calibrar el pH** con soluciones amortiguadoras de pH 4.00 y 7.00 (o 6.86, según el juego). Anoten la fecha: la sonda pierde precisión con las semanas y la interfaz puede avisar cuando toque recalibrar.
3. **Convertir cada lectura a su unidad final dentro del Arduino:** °C, pH, ppm (mg/L) y NTU. El backend y la interfaz esperan valores ya convertidos, nunca voltajes ni números del conversor.
4. **Detectar fallas en lugar de inventar valores.** Si un sensor no responde, envíen `null` en su campo, nunca un número falso:
   - El DS18B20 devuelve −127 °C cuando está desconectado y 85 °C cuando la lectura no está lista.
   - En los sensores analógicos, un valor pegado a 0 o al máximo suele indicar un cable suelto.
5. **Enviar una línea JSON cada 5 segundos** por el puerto serie, a **115200 baudios**, con este formato exacto:

   ```json
   {"temp":25.12,"ph":7.08,"tds":231,"ntu":1.4,"do":null}
   ```

   Cada línea termina con un salto de línea. Los campos de sensores que no existan se pueden omitir o enviar como `null`. El Arduino no necesita reloj: el backend pone la hora al recibir cada línea.
6. **Entregar al equipo de backend** el nombre del puerto en Linux. Conviene usar la ruta estable `/dev/serial/by-id/usb-…` en lugar de `/dev/ttyACM0`, porque esta última puede cambiar al reconectar. También deben entregar la lista de sensores instalados y la fecha de la última calibración del pH.

### Precauciones

- **Electricidad y agua:** el Arduino y los módulos van fuera del acuario, en un lugar seco. Solo entran al agua las partes sumergibles de las sondas.
- **Contacto con los peces:** no usen sondas que no sean sumergibles ni metales expuestos en el agua.
- **Interferencia entre pH y TDS:** si las dos sondas comparten agua y alimentación, pueden alterarse entre sí. Usen un aislador de señal para una de ellas, o léanlas por turnos apagando el módulo TDS mientras se lee el pH.

---

## Equipo de backend

El backend es el puente entre el Arduino y la interfaz. El contrato completo, con ejemplos de cada respuesta, está en `docs/API_CONTRACT.md`; `backend-mock/server.mjs` es una implementación de referencia con datos simulados.

1. **Leer el puerto serie** que entregue el equipo de hardware (por ejemplo con `pyserial` en Python o `serialport` en Node). Cada línea JSON se convierte en una lectura por sensor (`temp-1`, `ph-1`, `tds-1`, `turb-1`, `do-1`), con la hora de recepción en milisegundos.
2. **Guardar el historial**, por ejemplo en SQLite, para responder consultas de 1 hora a 7 días.
3. **Marcar el estado de cada sensor:**
   - `online` si llegan lecturas.
   - `stale` si no llega nada en 15 segundos.
   - `offline` si pasa más de un minuto o el puerto desaparece.
   - `not_installed` si el sensor no existe.
4. **Implementar las rutas en este orden,** porque es el orden en que la interfaz las necesita para arrancar: `/health`, `/system`, `/sensors`, `/readings/latest`, `/readings`, `/stream` (Server‑Sent Events), `/strip-tests`. Después vienen `/events`, `/config/aquarium` y `/alerts`.
5. **Escuchar solo en `127.0.0.1:8080`.** Si la interfaz se sirve desde otro puerto, envíen el encabezado CORS `Access-Control-Allow-Origin`.
6. **Probar con `curl`** comparando contra el mock. Por ejemplo, `curl http://127.0.0.1:8080/api/v1/sensors` debe devolver la misma forma de datos.
7. **Entregar un servicio de systemd** (`aqua-os-backend.service`) al equipo de sistema operativo, siguiendo el modelo de `deploy/systemd/aqua-os-mock-api.service`.

Si en algún momento envían datos de prueba en lugar de mediciones, respondan `"demo": true` en `/system`. Así la interfaz los marca como DEMO.

---

## Equipo de sistema operativo (Arch Linux)

El objetivo es que el equipo encienda directo en AQUA OS:

- sin escritorio,
- con el backend y la interfaz corriendo como servicios,
- y con el navegador a pantalla completa.

Estos pasos asumen que Arch ya está instalado con red, un usuario administrador con `sudo` y systemd (lo normal en Arch). Los comandos con `sudo` modifican el sistema; cada bloque indica cómo deshacerlo.

### 1. Paquetes

```bash
sudo pacman -S --needed git nodejs npm python cage chromium
```

`cage` es un compositor Wayland mínimo que muestra una sola aplicación a pantalla completa, y `chromium` es el navegador del kiosk. Si prefieren Firefox, el lanzador también lo detecta.

### 2. Hora y zona horaria

Las gráficas y las alertas dependen de la hora del sistema, así que hay que fijar la zona horaria y la sincronización automática:

```bash
sudo timedatectl set-timezone America/Mexico_City
sudo timedatectl set-ntp true
```

### 3. Usuario del sistema y permisos del puerto serie

Creen un usuario sin contraseña ni acceso por terminal, que será el dueño de los servicios y de la pantalla:

```bash
sudo useradd --system --create-home --home-dir /var/lib/aquaos --shell /usr/bin/nologin aquaos
```

En Arch, los puertos serie (`/dev/ttyACM0`, `/dev/ttyUSB0`) pertenecen al grupo **`uucp`**, no a `dialout` como en Debian o Fedora. El usuario que ejecute el backend necesita estar en ese grupo para leer el Arduino:

```bash
sudo usermod -aG uucp aquaos
```

Se deshace con `sudo gpasswd -d aquaos uucp`, y el usuario se borra con `sudo userdel -r aquaos`.

### 4. Compilar e instalar AQUA OS

```bash
git clone https://github.com/georgecodes376/Equipo-frontend.git
cd Equipo-frontend/frontend
npm ci
npm run build
cd ..
sudo mkdir -p /opt/aqua-os/frontend
sudo cp -r frontend/dist /opt/aqua-os/frontend/
sudo cp -r backend-mock deploy docs /opt/aqua-os/
sudo cp deploy/config.production.json /opt/aqua-os/frontend/dist/config.json
sudo chmod -R a+rX /opt/aqua-os
sudo chmod +x /opt/aqua-os/deploy/kiosk/aqua-os-kiosk.sh
```

`config.production.json` deja la interfaz apuntando a la API local en `127.0.0.1:8080` y con el modo kiosk activo. Ese archivo se puede editar en el equipo sin recompilar.

### 5. Servicios

Mientras el backend real no exista, usen el simulado. Cuando el equipo de backend entregue su servicio, se cambia uno por otro.

```bash
sudo cp deploy/systemd/aqua-os-ui.service deploy/systemd/aqua-os-mock-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aqua-os-ui aqua-os-mock-api
```

Para pasar al backend real:

```bash
sudo systemctl disable --now aqua-os-mock-api
sudo cp aqua-os-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aqua-os-backend
```

### 6. Pantalla kiosk al arrancar

El servicio `aqua-os-kiosk` arranca `cage` en la terminal virtual tty1 y abre la interfaz a pantalla completa. Necesita su archivo PAM para que el sistema le asigne la pantalla y el teclado al usuario `aquaos`:

```bash
sudo cp /opt/aqua-os/deploy/pam/aqua-os-kiosk /etc/pam.d/aqua-os-kiosk
sudo cp /opt/aqua-os/deploy/systemd/aqua-os-kiosk.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable aqua-os-kiosk
sudo systemctl set-default graphical.target
sudo reboot
```

Al reiniciar aparece la pantalla de arranque de AQUA OS con las comprobaciones reales y luego la vista general. Para volver a la consola normal: `sudo systemctl disable --now aqua-os-kiosk` y `sudo systemctl start getty@tty1`. Siempre pueden entrar por otra terminal virtual (Ctrl+Alt+F2) o por SSH. Esta opción es para un Arch **sin** entorno de escritorio. Si instalan GNOME o KDE, sus gestores de inicio de sesión compiten por tty1; `docs/LINUX.md` explica la alternativa.

### 7. Revisar que todo funcione

```bash
systemctl list-units 'aqua-os*'           # estado de todos los servicios
journalctl -u aqua-os-ui -f               # registro de la interfaz en vivo
journalctl -u aqua-os-kiosk -b            # registro del kiosk desde el arranque
curl http://127.0.0.1:8080/api/v1/health  # ¿responde la API?
```

Si la pantalla dice "Sin conexión con el servicio de datos", el backend no está respondiendo o `apiBaseUrl` en `config.json` apunta a otra dirección. La sección **Sensores** de la interfaz dibuja la ruta equipo → servicio de datos → sensores y marca el punto donde se corta.

### 8. Información del sistema para la interfaz

La ruta `/api/v1/system` debe incluir datos del sistema operativo: nombre del equipo, versión, kernel y hora de arranque. La interfaz los muestra en "Desde el arranque". El equipo de sistema operativo debe acordar con el de backend de dónde se leen; por ejemplo, `/proc/uptime` para la hora de arranque y `uname -r` para el kernel.

---

## Estructura del repositorio

```
├── frontend/          interfaz (React + TypeScript + Vite)
│   ├── src/           código fuente
│   └── public/        config.json, editable sin recompilar
├── backend-mock/      API simulada del contrato v1 (Node, sin dependencias)
├── deploy/            servicios systemd, PAM, lanzador kiosk, config de producción
├── scripts/           dev.sh y build.sh
└── docs/
    ├── API_CONTRACT.md      qué recibe y qué envía la interfaz
    ├── LINUX.md             instalación y servicios en detalle (Fedora, Debian, Arch)
    ├── ARCHITECTURE.md      cómo está organizado el código
    ├── SIMULATION_MODEL.md  supuestos del simulador
    └── DESIGN.md            dirección de diseño
```

La interfaz nunca controla actuadores (calentador, bomba, alimentador). El contrato los deja fuera hasta que el hardware los tenga, y se agregarán en una versión nueva del contrato antes de programarlos.
