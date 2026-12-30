# AQUA OS en Linux: desarrollo, servicios y modo kiosk

Esta guía cubre todo el ciclo en terminal: instalar dependencias, compilar, ejecutar la interfaz y el backend, administrar los servicios, revisar registros, arrancar automáticamente con systemd y dejar la pantalla en modo kiosk. Los comandos principales están escritos para **Fedora** (la distribución con la que trabaja el equipo) y cada sección indica las diferencias para Debian, Ubuntu, Raspberry Pi OS y Arch.

Ninguno de estos comandos se ejecutó en tus equipos: todo se probó en un entorno aislado. Los que llevan `sudo` modifican el sistema; cada uno indica cómo revertirlo. Revísalos con tu equipo de sistema operativo antes de usarlos en la máquina final.

## 1. Qué se instala y dónde

El proyecto tiene tres piezas. La **interfaz** (`frontend/`) se compila una sola vez a archivos estáticos en `frontend/dist`; el equipo final solo necesita servir esos archivos, y para eso basta Python 3, que ya viene en todas las distribuciones mencionadas. Node.js hace falta únicamente en la computadora donde se compila y para correr el **backend simulado** (`backend-mock/`), que reemplaza al backend real mientras no exista. La tercera pieza es la carpeta **`deploy/`**, con las unidades de systemd y el lanzador del navegador.

En el equipo final la convención es:

| Ruta | Contenido |
| --- | --- |
| `/opt/aqua-os/frontend/dist` | interfaz compilada, incluido `config.json` |
| `/opt/aqua-os/backend-mock` | API simulada (opcional) |
| `/opt/aqua-os/deploy` | lanzador kiosk y plantillas |
| `/etc/systemd/system/aqua-os-*.service` | servicios |
| `/var/lib/aqua-os-mock` | datos que guarda la API simulada |

## 2. Instalar dependencias

La versión de compilación (Vite 8) requiere **Node.js 20.19 o superior**. Comprueba la tuya con `node -v` después de instalar.

En **Fedora** (41 o posterior trae Node 22):

```bash
sudo dnf install nodejs npm python3 git
```

En **Debian 13, Raspberry Pi OS basado en Debian 13 o Ubuntu 25.04+**:

```bash
sudo apt update
sudo apt install nodejs npm python3 git
```

Debian 12 y Ubuntu 24.04 traen Node 18, que es demasiado antiguo para compilar. Tienes dos salidas: compilar en otra computadora (por ejemplo tu Fedora) y copiar solo `frontend/dist`, que no necesita Node, o instalar Node 22 desde los repositorios oficiales de NodeSource siguiendo sus instrucciones.

En **Arch Linux**: `sudo pacman -S nodejs npm python git`.

Para el modo kiosk hacen falta además un compositor mínimo y un navegador. En Fedora: `sudo dnf install cage chromium` (el ejecutable se llama `chromium-browser`). En Debian y Raspberry Pi OS: `sudo apt install cage chromium`. En Ubuntu el paquete `chromium` instala un *snap*, que no funciona bien como servicio del sistema; ahí conviene usar Firefox desde el repositorio APT oficial de Mozilla o el paquete `.deb` de Google Chrome. El lanzador detecta automáticamente cuál está disponible.

## 3. Desarrollo en tu computadora

Desde la carpeta del proyecto, instala las dependencias de la interfaz una sola vez:

```bash
cd aqua-os/frontend
npm install
```

Para trabajar con **datos DEMO** (sin backend) basta con levantar el servidor de desarrollo, que recarga la página en cuanto guardas un archivo:

```bash
npm run dev
```

Abre `http://127.0.0.1:5173`. La cabecera mostrará el aviso "DEMO: datos simulados".

Para trabajar contra la **API**, abre una segunda terminal y levanta el backend simulado; el servidor de desarrollo ya reenvía todo lo que empiece con `/api` al puerto 8080:

```bash
npm run mock          # en una terminal: API simulada en 127.0.0.1:8080
npm run dev           # en otra terminal
```

Luego abre `http://127.0.0.1:5173/?source=api`. El script `scripts/dev.sh` hace ambas cosas en una sola terminal y detiene la API al salir con Ctrl+C. Cuando el backend real esté listo, apúntale el servidor de desarrollo con la variable `AQUA_API`, por ejemplo `AQUA_API=http://127.0.0.1:9000 npm run dev`.

Para comprobar tipos sin compilar: `npm run typecheck`.

## 4. Compilar para producción

```bash
cd aqua-os/frontend
npm ci
npm run build
```

`npm ci` instala exactamente las versiones de `package-lock.json`, lo que evita sorpresas entre computadoras. El resultado queda en `frontend/dist`. Para probarlo tal como se verá en el equipo final, sírvelo con Python y abre `http://127.0.0.1:4173`:

```bash
npm run serve
```

El archivo `dist/config.json` se lee en cada arranque, así que el equipo de sistema operativo puede cambiar la fuente de datos o la dirección de la API **sin recompilar**. `deploy/config.production.json` es la versión pensada para el equipo final (fuente `api`, modo kiosk activado). También se pueden forzar opciones desde la dirección: `?source=api`, `?source=demo`, `?kiosk=1` y `?boot=0` (sin pantalla de inicio).

## 5. Instalar en el equipo final

Estos pasos copian archivos a `/opt` y a `/etc/systemd/system`. Se deshacen borrando esas rutas y ejecutando `sudo systemctl daemon-reload`.

Primero crea un usuario de sistema sin contraseña ni acceso por terminal, que será el dueño de los servicios y de la pantalla:

```bash
sudo useradd --system --create-home --home-dir /var/lib/aquaos --shell /usr/sbin/nologin aquaos
```

Después copia los archivos desde la carpeta del proyecto (ya compilado):

```bash
sudo mkdir -p /opt/aqua-os/frontend
sudo cp -r frontend/dist /opt/aqua-os/frontend/
sudo cp -r backend-mock deploy docs /opt/aqua-os/
sudo cp deploy/config.production.json /opt/aqua-os/frontend/dist/config.json
sudo chmod -R a+rX /opt/aqua-os
sudo chmod +x /opt/aqua-os/deploy/kiosk/aqua-os-kiosk.sh
```

En Fedora, con SELinux activo, conviene restaurar las etiquetas de los archivos copiados: `sudo restorecon -Rv /opt/aqua-os`. No desactives SELinux; si algo se bloquea, la causa aparece con `sudo ausearch -m avc -ts recent`.

Por último instala las unidades y recarga systemd:

```bash
sudo cp deploy/systemd/aqua-os-ui.service deploy/systemd/aqua-os-mock-api.service /etc/systemd/system/
sudo systemctl daemon-reload
```

## 6. Iniciar, detener y revisar los servicios

`aqua-os-ui` sirve la interfaz en `127.0.0.1:4173` y `aqua-os-mock-api` levanta la API simulada en `127.0.0.1:8080`. Ambos escuchan solo en la propia máquina, así que no hay que abrir puertos en el firewall.

```bash
sudo systemctl start aqua-os-ui aqua-os-mock-api     # iniciar ahora
sudo systemctl stop aqua-os-ui aqua-os-mock-api      # detener
sudo systemctl restart aqua-os-ui                    # reiniciar tras copiar una versión nueva
systemctl status aqua-os-ui                          # estado y últimas líneas del registro
systemctl list-units 'aqua-os*'                      # todos los servicios del proyecto
```

Para que arranquen solos con el sistema se habilitan; `enable --now` además los inicia en el momento:

```bash
sudo systemctl enable --now aqua-os-ui aqua-os-mock-api
```

Cuando el backend real exista, se deshabilita el simulado (`sudo systemctl disable --now aqua-os-mock-api`) y se habilita el servicio que entregue ese equipo, escuchando en el mismo puerto o actualizando `apiBaseUrl` en `config.json`.

## 7. Registros y errores

Todo lo que los servicios escriben va al diario de systemd. Estos son los comandos que más vas a usar:

```bash
journalctl -u aqua-os-ui -f                 # seguir el registro en vivo
journalctl -u aqua-os-mock-api -n 100       # últimas 100 líneas
journalctl -u aqua-os-kiosk -b              # todo lo del kiosk desde el último arranque
journalctl -p err -b                        # solo errores del sistema desde el arranque
```

La API simulada registra cada petición con su código y su tiempo de respuesta, lo que ayuda a comparar con el backend real. Dentro de la interfaz, la cabecera muestra el estado de la conexión en todo momento, y la sección Sensores dibuja la ruta equipo → servicio de datos → canales con el punto exacto donde se corta.

Si la interfaz no carga, revisa en orden: `systemctl status aqua-os-ui`, luego `curl -I http://127.0.0.1:4173/` y por último `curl http://127.0.0.1:8080/api/v1/health`. Si la API responde pero la interfaz dice "Sin conexión", lo más probable es que `apiBaseUrl` en `config.json` apunte a otra dirección o que el backend no envíe los encabezados CORS.

## 8. Arranque automático en modo kiosk

Hay dos caminos según el tipo de instalación. Ambos abren el navegador a pantalla completa con `?kiosk=1`, que oculta el cursor tras cuatro segundos sin moverlo y bloquea el menú contextual.

### Opción A: equipo sin escritorio (recomendada para el SO del proyecto)

Para una instalación mínima (Fedora Server o Minimal, Debian sin escritorio, Raspberry Pi OS Lite o el SO propio del equipo), el servicio `aqua-os-kiosk` inicia el compositor Wayland `cage` en la terminal virtual tty1 y dentro de él el navegador. No hay escritorio, barra de tareas ni forma de salir por accidente. La unidad se basa en el ejemplo oficial de la wiki de Cage y necesita un archivo PAM propio para que logind le asigne la pantalla y el teclado al usuario `aquaos`:

```bash
sudo cp /opt/aqua-os/deploy/pam/aqua-os-kiosk /etc/pam.d/aqua-os-kiosk
sudo cp /opt/aqua-os/deploy/systemd/aqua-os-kiosk.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable aqua-os-kiosk
sudo systemctl set-default graphical.target
sudo systemctl reboot
```

Este servicio reemplaza el inicio de sesión de texto de tty1. Para volver a la consola normal: `sudo systemctl disable --now aqua-os-kiosk && sudo systemctl start getty@tty1`. Desde otra terminal virtual (Ctrl+Alt+F2) o por SSH siempre puedes administrar el equipo. No uses esta opción en una computadora que tenga GNOME o KDE con su gestor de inicio de sesión, porque ambos compiten por tty1; para eso está la opción B.

### Opción B: equipo con escritorio (por ejemplo Fedora Workstation)

Si el equipo ya tiene GNOME, el kiosk se monta como una aplicación de inicio automático de un usuario que entra sin contraseña. Activa el inicio de sesión automático para ese usuario desde Configuración → Usuarios, y luego, con esa sesión abierta:

```bash
mkdir -p ~/.config/autostart
cp /opt/aqua-os/deploy/kiosk/aqua-os-kiosk.desktop ~/.config/autostart/
gsettings set org.gnome.desktop.session idle-delay 0
gsettings set org.gnome.desktop.screensaver lock-enabled false
```

Las dos últimas líneas evitan que la pantalla se apague o se bloquee; se revierten con `gsettings reset` sobre las mismas claves. Para quitar el kiosk basta con borrar el archivo de `~/.config/autostart`.

### Cómo se comporta en la pantalla

Al arrancar aparece la pantalla de inicio de AQUA OS con las comprobaciones reales (configuración, servicio de datos, sensores, historial de pruebas, evaluación del ecosistema) y luego la vista general. Si la API todavía no responde, la interfaz igual arranca, lo dice claramente y reintenta con espera creciente; cuando el servicio vuelve, se reconecta sola. Si se desconecta un sensor, solo ese canal pasa a "Sin comunicación" y todo lo demás sigue funcionando. Con un teclado conectado, las teclas 1 a 7 cambian de sección y Esc salta la pantalla de inicio.

## 9. Actualizar a una versión nueva

Compila en tu computadora, copia la carpeta `dist` nueva sobre la del equipo conservando su `config.json` y reinicia la interfaz:

```bash
sudo cp /opt/aqua-os/frontend/dist/config.json /tmp/aqua-config.json
sudo rm -rf /opt/aqua-os/frontend/dist
sudo cp -r frontend/dist /opt/aqua-os/frontend/
sudo cp /tmp/aqua-config.json /opt/aqua-os/frontend/dist/config.json
sudo systemctl restart aqua-os-ui aqua-os-kiosk
```

La segunda línea borra la versión anterior de la interfaz, así que verifica la ruta antes de ejecutarla. Si usas la opción B del kiosk, omite `aqua-os-kiosk` en la última línea y recarga la página del navegador.
