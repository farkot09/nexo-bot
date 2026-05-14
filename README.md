# 🤖 Nexo Bot

**Bot de turnos por WhatsApp** construido con Node.js, TypeScript, whatsapp-web.js y SQLite.

Permite a tus clientes agendar, cancelar y recibir recordatorios de citas directamente desde WhatsApp, con un panel web incluido para gestión interna.

![Nexo Bot — Panel operativo](project-images/img1.png)

---

## ✨ Características

- 📲 **Registro automático** — el bot solicita nombre, NIT y razón social una sola vez por usuario.
- 📅 **Agendamiento por WhatsApp** — el cliente elige fecha y hora en formato `AAAA-MM-DD HH:00`.
- ⏰ **Recordatorios automáticos** — 30, 20 y 5 minutos antes de cada cita.
- 🚫 **Validación de cupo** — controla la capacidad por hora y el máximo de turnos diarios por usuario.
- ❌ **Cancelación** — los clientes pueden cancelar sus propios turnos.
- 🔢 **Numeración diaria** — turnos enumerados desde `001` cada día.
- 🌐 **Panel web local** — visualiza citas del día, clientes y marca citas como cumplidas desde el navegador.
- 🔑 **QR desde el navegador** — escanea el código QR de WhatsApp desde `http://localhost:3000/api/whatsapp/qr`.
- 📡 **API REST completa** — endpoints JSON con CORS para consumo externo.

---

## 📋 Requisitos previos

Antes de empezar, asegúrate de tener instalado lo siguiente:

| Herramienta | Versión mínima | Notas |
|---|---|---|
| **Node.js** | `18.x` o superior | [Descargar Node.js](https://nodejs.org/) |
| **npm** | `9.x` o superior | Viene incluido con Node.js |
| **Google Chrome** | Última versión estable | Requerido por `whatsapp-web.js` / Puppeteer |

> **Nota:** El bot usa `whatsapp-web.js` que controla una instancia de Chrome con Puppeteer. Chrome debe estar instalado en el sistema.

---

## 🚀 Instalación paso a paso

### 1. Clonar el repositorio

```bash
git clone https://github.com/tu-usuario/nexo-bot.git
cd nexo-bot
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar las variables de entorno

Copia el archivo de ejemplo y edítalo con tus valores:

```bash
cp .env.example .env
```

En **Windows (PowerShell)**:

```powershell
Copy-Item .env.example .env
```

Abre `.env` y ajusta los valores según tu necesidad:

```env
# Puerto donde corre la API y el panel web
APP_PORT=3000

# Zona horaria para fechas y recordatorios
APP_TIMEZONE=America/Bogota

# Máximo de citas que se pueden agendar en una misma hora
TURN_CAPACITY_PER_HOUR=5

# Máximo de citas por usuario por día
MAX_TURNS_PER_USER_PER_DAY=1

# Horarios disponibles para citas (lunes a viernes)
APPOINTMENT_WEEKDAY_HOURS=08:00-11:00,14:00-17:00

# Horarios disponibles para citas (sábado)
APPOINTMENT_SATURDAY_HOURS=08:00-11:00

# Horarios disponibles para citas (domingo) — vacío = sin disponibilidad
APPOINTMENT_SUNDAY_HOURS=

# Ruta del archivo SQLite (se crea automáticamente)
SQLITE_PATH=data/nexo-bot.sqlite

# ID del cliente de WhatsApp (útil si ejecutas múltiples instancias)
WHATSAPP_CLIENT_ID=nexo-bot
```

### 4. Ejecutar en modo desarrollo

```bash
npm run dev
```

### 5. Vincular WhatsApp

Al iniciar, verás un **código QR en la terminal**. Escanéalo desde tu teléfono:

1. Abre **WhatsApp** en tu celular.
2. Ve a **Configuración → Dispositivos vinculados → Vincular dispositivo**.
3. Escanea el QR de la terminal.

También puedes escanear el QR desde el navegador visitando:

```
http://localhost:3000/api/whatsapp/qr
```

### 6. ¡Listo!

El bot ya está activo. El panel web estará disponible en:

```
http://localhost:3000
```

---

## 🏗️ Scripts disponibles

| Script | Comando | Descripción |
|---|---|---|
| **Desarrollo** | `npm run dev` | Ejecuta con hot-reload usando `tsx watch` |
| **Build** | `npm run build` | Compila TypeScript a JavaScript en `dist/` |
| **Producción** | `npm start` | Ejecuta la versión compilada desde `dist/` |
| **Type check** | `npm run typecheck` | Verifica tipos sin compilar |

Para ejecutar en **producción**:

```bash
npm run build
npm start
```

---

## 📁 Estructura del proyecto

```
nexo-bot/
├── src/
│   ├── index.ts                 # Punto de entrada principal
│   ├── api/
│   │   └── server.ts            # Servidor HTTP, API REST y panel web
│   ├── bot/
│   │   └── whatsapp.ts          # Cliente de WhatsApp y manejo de mensajes
│   ├── config/
│   │   └── env.ts               # Validación de variables de entorno (Zod)
│   ├── db/
│   │   ├── pool.ts              # Conexión a SQLite (better-sqlite3)
│   │   └── schema.ts            # Creación de tablas al inicio
│   ├── models/
│   │   └── conversation.ts      # Modelo de sesión de conversación
│   ├── services/
│   │   ├── appointment.service.ts   # Lógica de citas
│   │   ├── conversation.service.ts  # Manejo de estado de conversación
│   │   ├── customer.service.ts      # Gestión de clientes
│   │   └── reminder.service.ts      # Recordatorios automáticos
│   ├── state/
│   │   └── whatsapp-qr.ts       # Estado global del QR de WhatsApp
│   └── utils/
│       └── datetime.ts          # Utilidades de fecha y zona horaria
├── data/                        # Base de datos SQLite (se crea automáticamente)
├── project-images/              # Capturas del proyecto
├── .env.example                 # Plantilla de variables de entorno
├── package.json
└── tsconfig.json
```

---

## 🌐 API REST

Todos los endpoints responden en JSON y aceptan CORS.

### Salud

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/health` | Estado del servidor |

### WhatsApp

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/whatsapp/qr` | Página HTML con el QR para vincular |

### Clientes

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/customers` | Listar todos los clientes |
| `POST` | `/api/customers` | Crear un cliente |
| `GET` | `/api/customers/:id` | Obtener un cliente por ID |
| `PUT` | `/api/customers/:id` | Actualizar un cliente |
| `DELETE` | `/api/customers/:id` | Eliminar un cliente |

### Citas

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/appointments` | Listar todas las citas |
| `POST` | `/api/appointments` | Crear una cita |
| `GET` | `/api/appointments/:id` | Obtener una cita por ID |
| `PUT` | `/api/appointments/:id` | Actualizar una cita |
| `DELETE` | `/api/appointments/:id` | Eliminar una cita |

---

## 💬 Flujo del bot

```
Usuario escribe "turno"
        │
        ▼
┌─ ¿Cliente registrado? ─┐
│                         │
│ NO                      │ SÍ
▼                         ▼
Solicita nombre,     Solicita fecha y hora
NIT y razón social   (AAAA-MM-DD HH:00)
│                         │
└────────┬────────────────┘
         ▼
   Valida cupo por hora
   y límite diario del usuario
         │
    ┌────┴────┐
    │         │
  ERROR     OK
    │         │
    ▼         ▼
 Informa   Guarda turno
 al user   y crea recordatorios
```

---

## 📊 Estados de las citas

| Estado | Descripción |
|---|---|
| `pending` | Asignado al crear la cita |
| `completed` | Marcado manualmente desde el panel web |
| `expired` | Asignado automáticamente 1 hora después de la hora programada |
| `canceled` | Cancelación manual por el usuario o desde la API |

Las citas vencidas (`expired`) dejan de recibir recordatorios y no cuentan como activas.

---

## 🗄️ Base de datos

La aplicación crea automáticamente estas tablas en el archivo SQLite al iniciar:

| Tabla | Propósito |
|---|---|
| `customers` | Datos del usuario/empresa (nombre, NIT, razón social, teléfono) |
| `appointments` | Turnos reservados con estado, fecha, hora y número diario |
| `appointment_reminders` | Recordatorios programados (30, 20 y 5 min antes) |
| `conversation_sessions` | Estado de la conversación activa de WhatsApp por usuario |

---

## 🛠️ Stack tecnológico

| Tecnología | Uso |
|---|---|
| [TypeScript](https://www.typescriptlang.org/) | Lenguaje principal |
| [Node.js](https://nodejs.org/) | Runtime |
| [whatsapp-web.js](https://github.com/pedroslopez/whatsapp-web.js) | Integración con WhatsApp |
| [Puppeteer](https://pptr.dev/) | Control del navegador para WhatsApp |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | Base de datos local |
| [Luxon](https://moment.github.io/luxon/) | Manejo de fechas y zonas horarias |
| [Zod](https://zod.dev/) | Validación de variables de entorno |
| [tsx](https://github.com/privatenumber/tsx) | Ejecución de TypeScript en desarrollo |

---

## 🤝 Contribuir

¡Las contribuciones son bienvenidas! Si quieres aportar al proyecto:

1. Haz un **fork** del repositorio.
2. Crea una rama para tu feature: `git checkout -b feature/mi-mejora`.
3. Haz commit de tus cambios: `git commit -m "Agrega mi mejora"`.
4. Sube tu rama: `git push origin feature/mi-mejora`.
5. Abre un **Pull Request**.

---

## 📜 Licencia

Este proyecto es de código abierto. Consulta el archivo [LICENSE](LICENSE) para más detalles.
