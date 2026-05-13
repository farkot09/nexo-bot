import { ensureSchema } from './db/schema';
import { createWhatsAppClient, registerBotHandlers } from './bot/whatsapp';

async function main(): Promise<void> {
  await ensureSchema();

  const client = createWhatsAppClient();
  registerBotHandlers(client);

  await client.initialize();
}

main().catch((error) => {
  console.error('No se pudo iniciar Nexo Bot:', error);
  process.exit(1);
});
