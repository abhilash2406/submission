import express from 'express';
import { goodResponse } from '../common/response.js';
import submissionRoutes from '../modules/submissions/submission.routes.js';
import analyticsRoutes from '../modules/analytics/analytics.routes.js';

const rootRouter = express.Router();

rootRouter.get('/health', (_req, res) =>
  res.status(200).json(goodResponse({ status: 'ok' }, 'Service healthy'))
);

rootRouter.use(submissionRoutes);
rootRouter.use(analyticsRoutes);

export default rootRouter;
