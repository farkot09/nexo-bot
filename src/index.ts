import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { appConfig } from './config/env';
import { ensureSchema } from './db/schema';
import { pool } from './db/pool';
import { createWhatsAppClient, registerBotHandlers } from './bot/whatsapp';
import { startApiServer } from './api/server';

async function main(): Promise<void> {
  let client: ReturnType<typeof createWhatsAppClient> | null = null;
  let apiServer: import('http').Server | null = null;
  let shuttingDown = false;

  const shutdown = async (exitCode = 0): Promise<void> => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;

    try {
      await client?.destroy();
    } catch (error) {
      console.error('Error al cerrar WhatsApp:', error);
    }

    try {
      await pool.end();
    } catch (error) {
      console.error('Error al cerrar la conexión a la base de datos:', error);
    }

    try {
      await new Promise<void>((resolve, reject) => {
        if (!apiServer) {
          resolve();
          return;
        }

        apiServer.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });
    } catch (error) {
      console.error('Error al cerrar la API HTTP:', error);
    }

    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  };

  process.once('SIGINT', () => {
    void shutdown(0);
  });

  process.once('SIGTERM', () => {
    void shutdown(0);
  });

  await cleanupWhatsAppSession();

  await ensureSchema();

  apiServer = await startApiServer();

  client = createWhatsAppClient();
  registerBotHandlers(client);

  try {
    await client.initialize();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const shouldRetry = message.includes('browser is already running') || message.includes('Use a different `userDataDir`');

    if (!shouldRetry) {
      throw error;
    }

    console.warn('Detecté una sesión de WhatsApp bloqueada. Limpio el perfil local y reintento una vez.');

    try {
      await client.destroy();
    } catch {
      // Ignorar errores al destruir un cliente que no llegó a iniciar.
    }

    await cleanupWhatsAppSession();
    await new Promise((resolve) => setTimeout(resolve, 2000));

    client = createWhatsAppClient();
    registerBotHandlers(client);
    await client.initialize();
  }
}

main().catch((error) => {
  console.error('No se pudo iniciar Nexo Bot:', error);
  process.exit(1);
});

async function cleanupWhatsAppSession(): Promise<void> {
  const sessionPath = path.resolve(process.cwd(), '.wwebjs_auth', `session-${appConfig.whatsappClientId}`);
  if (!fs.existsSync(sessionPath)) {
    return;
  }

  const retryDelays = [500, 750, 1000, 1250, 1500, 2000, 2500, 3000];

  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    killRunningSessionBrowsers(sessionPath);

    try {
      fs.rmSync(sessionPath, { recursive: true, force: true });
      return;
    } catch (error) {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      const canRetry = message.includes('EBUSY') || message.includes('EPERM') || message.includes('resource busy or locked');

      if (!canRetry || attempt === retryDelays.length) {
        console.warn(`No pude limpiar la sesión de WhatsApp en ${sessionPath}:`, error);
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}

function killRunningSessionBrowsers(sessionPath: string): void {
  const command = [
    '$sessionPath = @"',
    sessionPath.replace(/"/gu, '""'),
    '"@;',
    '$processes = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like ("*" + $sessionPath + "*") -and ($_.Name -match "chrome|msedge|chromium") }',
    'foreach ($process in $processes) {',
    '  Start-Process -FilePath taskkill -ArgumentList @("/F", "/T", "/PID", $process.ProcessId) -WindowStyle Hidden -Wait | Out-Null',
    '}'
  ].join('\n');

  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], { stdio: 'ignore' });
  } catch (error) {
    console.warn('No pude cerrar los procesos de Chrome asociados a la sesión de WhatsApp:', error);
  }
}
