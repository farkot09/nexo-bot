# nexo-bot

Bot de turnos por WhatsApp construido con Node.js, TypeScript, whatsapp-web.js y SQLite local.

## Qué resuelve

- Registra una sola vez por usuario: nombre, NIT y razón social.
- Permite solicitar un turno por fecha y hora.
- Valida capacidad por hora con una variable de entorno.
- Limita cuántos turnos puede tomar un usuario por día con otra variable de entorno.
- Envía recordatorios automáticos 30, 20 y 5 minutos antes del turno.
- Permite cancelar turnos.

## Variables de entorno

Copia `.env.example` a `.env` y ajusta estos valores:

- `TURN_CAPACITY_PER_HOUR`: capacidad por hora. Valor sugerido: `5`.
- `MAX_TURNS_PER_USER_PER_DAY`: máximo de turnos por usuario y día. Valor sugerido: `1`.
- `APP_TIMEZONE`: zona horaria usada para agendar y mostrar turnos.
- `SQLITE_PATH`: ruta del archivo local de la base de datos.

## Cómo ejecutar

1. Instala dependencias:

   ```bash
   npm install
   ```

2. Crea el archivo `.env` a partir de `.env.example`.

3. Ejecuta el bot en modo desarrollo:

   ```bash
   npm run dev
   ```

4. Escanea el QR que aparecerá en la terminal.

## Flujo del bot

1. El usuario escribe `turno`.
2. Si todavía no existe su ficha, el bot pide nombre, NIT y razón social.
3. El bot pide fecha y hora en formato `AAAA-MM-DD HH:00`.
4. El sistema valida si hay cupo y si el usuario ya excedió su límite diario.
5. Si todo está correcto, guarda el turno y crea los recordatorios.

## Tablas propuestas

La aplicación crea estas tablas al iniciar dentro del archivo SQLite local:

- `customers`: datos del usuario/empresa.
- `appointments`: turnos reservados.
- `appointment_reminders`: recordatorios programados.
- `conversation_sessions`: estado de la conversación de WhatsApp.

## Siguiente mejora recomendada

La primera versión ya soporta el flujo principal. Después conviene agregar:

- lista de turnos disponibles por día,
- reprogramación,
- panel administrativo,
- métricas y auditoría,
- persistencia de sesiones de conversación más avanzada si vas a escalar a varios agentes.
