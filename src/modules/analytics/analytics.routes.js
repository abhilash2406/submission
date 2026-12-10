import express from 'express';
import {
  validateListHourlyAggregates,
  validateListFormHourlyAggregates
} from './analytics.validation.js';
import {
  listHourlyAggregates,
  listFormHourlyAggregates
} from './analytics.controller.js';

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Analytics
 *   description: APIs for querying live Apache Flink hourly submission aggregations
 */

/**
 * @swagger
 * /analytics/hourly:
 *   get:
 *     tags: [Analytics]
 *     summary: Get live hourly submission counts across forms
 *     parameters:
 *       - in: query
 *         name: form_id
 *         required: false
 *         schema:
 *           type: string
 *         example: contact-form
 *       - in: query
 *         name: limit
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 500
 *           default: 50
 *         example: 50
 *     responses:
 *       200:
 *         description: Hourly submission aggregate counts
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 results:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/HourlyAggregateItem'
 *       400:
 *         description: Invalid query parameter
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get(
  '/analytics/hourly',
  validateListHourlyAggregates,
  listHourlyAggregates
);

/**
 * @swagger
 * /forms/{form_id}/analytics/hourly:
 *   get:
 *     tags: [Analytics]
 *     summary: Get live hourly submission counts for a specific form
 *     parameters:
 *       - in: path
 *         name: form_id
 *         required: true
 *         schema:
 *           type: string
 *         example: contact-form
 *       - in: query
 *         name: limit
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 500
 *           default: 50
 *     responses:
 *       200:
 *         description: Hourly submission aggregate counts for the requested form
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 results:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/HourlyAggregateItem'
 *       400:
 *         description: Invalid form_id or limit parameter
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get(
  '/forms/:form_id/analytics/hourly',
  validateListFormHourlyAggregates,
  listFormHourlyAggregates
);

export default router;
