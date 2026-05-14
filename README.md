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
- `APP_PORT`: puerto HTTP donde expone la API JSON básica.
- `APPOINTMENT_WEEKDAY_HOURS`: rangos de horas para lunes a viernes. Valor sugerido: `08:00-11:00,14:00-17:00`.
- `APPOINTMENT_SATURDAY_HOURS`: rangos de horas para sábado. Valor sugerido: `08:00-11:00`.
- `APPOINTMENT_SUNDAY_HOURS`: rangos de horas para domingo. Valor sugerido: vacío para no mostrar disponibilidad.
- `SQLITE_PATH`: ruta del archivo local de la base de datos.

## Panel web local

La API HTTP también expone una página en `http://localhost:3000/` y `http://localhost:3000/dashboard` para operar el bot desde el navegador.

Desde ese panel puedes:

- ver las citas del día,
- revisar el listado de clientes,
- marcar una cita como cumplida.

El panel consume directamente los endpoints JSON existentes:

- `GET /api/customers`
- `GET /api/appointments`
- `PUT /api/appointments/:id`

## Estados de las citas

Las citas trabajan con estos estados:

- `pending`: se asigna al crear la cita,
- `completed`: lo marca manualmente el usuario desde el panel,
- `expired`: se asigna automáticamente 1 hora después de la hora programada,
- `canceled`: se usa para cancelaciones manuales.

Las citas vencidas dejan de recibir recordatorios y ya no cuentan como activas.

## Numeración diaria

Cada día los turnos se enumeran de forma secuencial desde `001`.

- El número se guarda en la cita para poder buscarlo en el panel.
- El panel web permite filtrar por ese número junto con cliente, empresa, teléfono y estado.
- La secuencia se reinicia cada día.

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

5. La API HTTP quedará disponible en `http://localhost:3000` por defecto.

## API básica

La app expone endpoints JSON sencillos para consultar y administrar los datos locales:

- `GET /health`
- `GET /api/whatsapp/qr`
- `GET /api/customers`
- `POST /api/customers`
- `GET /api/customers/:id`
- `PUT /api/customers/:id`
- `DELETE /api/customers/:id`
- `GET /api/appointments`
- `POST /api/appointments`
- `GET /api/appointments/:id`
- `PUT /api/appointments/:id`
- `DELETE /api/appointments/:id`

Todas las respuestas van en JSON y aceptan CORS para consumo desde frontend.
`GET /api/whatsapp/qr` devuelve una página HTML con el QR actual listo para escanear.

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
