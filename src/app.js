import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';

import logRequest from './common/logRequest.js';
import { buildCorsOptions, getEnvironment } from './config/environment.js';
import { mountSwagger } from './config/swagger.js';
import { errorMiddleware } from './middleware/error.middleware.js';
import { notFoundMiddleware } from './middleware/not-found.middleware.js';
import rootRouter from './routes/index.js';

const BODY_LIMIT = '1mb';

const isRequestLoggingEnabled = () =>
  String(process.env.LOG_REQUESTS ?? 'true').trim().toLowerCase() !== 'false';

/**
 * Builds the Express application:
 *   logRequest -> helmet -> cors -> compression -> cookies -> body parsing -> routes -> swagger -> 404 -> error handler.
 * Does NOT listen — server.js owns the HTTP server lifecycle.
 */
export const createApp = () => {
  const env = getEnvironment();
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');

  if (isRequestLoggingEnabled()) {
    logRequest(app);
  }

  app.use(helmet({ contentSecurityPolicy: false, crossOriginOpenerPolicy: false }));
  app.use(cors(buildCorsOptions(env.CORS_ORIGIN)));
  app.use(compression());
  app.use(cookieParser());

  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

  app.use(rootRouter);

  mountSwagger(app);

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
};

export const app = createApp();
