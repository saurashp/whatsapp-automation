import app from './app';
import { prisma } from './config/db';
import { env } from './config/env';
import { startQueueWorker, stopQueueWorker } from './workers/queue.worker';
import { startSchedulerWorker, stopSchedulerWorker } from './workers/scheduler.worker';

let server: ReturnType<typeof app.listen> | null = null;

async function bootstrap(): Promise<void> {
  await prisma.$connect();
  console.log('[DB] Connected to PostgreSQL');

  server = app.listen(env.PORT, () => {
    console.log(
      `[Server] Listening on http://localhost:${env.PORT} (provider=${env.WHATSAPP_PROVIDER})`
    );
    startSchedulerWorker(10_000);
    startQueueWorker(1_500);
  });
}

async function shutdown(signal: string): Promise<void> {
  console.log(`[Server] Received ${signal}, shutting down gracefully...`);
  stopSchedulerWorker();
  stopQueueWorker();

  if (server) {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  } else {
    await prisma.$disconnect();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

bootstrap().catch(async (err) => {
  console.error('[Server] Failed to start:', err);
  await prisma.$disconnect();
  process.exit(1);
});
