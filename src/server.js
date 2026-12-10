import { loadEnvironment } from './config/environment.js';
import {
  testDatabaseConnection,
  closeDatabaseConnection
} from './config/database.js';
import { logger, flushLogger } from './config/winston-config.js';
import { getModels } from './model/index.js';
import { createApp } from './app.js';

async function startServer() {
  const env = loadEnvironment();
  await testDatabaseConnection();
  logger.info('Database connected successfully');
  getModels();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Server listening on port ${env.PORT} in ${env.NODE_ENV} mode`);
    logger.info(`Swagger UI available at http://localhost:${env.PORT}/api-docs`);
  });

  // Tune HTTP keep-alive timeouts for sustained high-concurrency k6 connections
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closeDatabaseConnection();
      await flushLogger();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch(async (error) => {
  logger.error(`Failed to start server: ${error?.message || error}`);
  await closeDatabaseConnection().catch(() => {});
  await flushLogger();
  process.exit(1);
});
