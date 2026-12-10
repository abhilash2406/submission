import express from 'express';
import {
  validateCreateSubmission,
  validateGetSubmissions
} from './submission.validation.js';
import {
  createSubmission,
  getFormSubmissions
} from './submission.controller.js';

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Submissions
 *   description: APIs for idempotent form submission ingestion and paginated retrieval
 */

/**
 * @swagger
 * /submissions:
 *   post:
 *     tags: [Submissions]
 *     summary: Submit form data with idempotency protection
 *     description: Stores a new form submission or returns the existing record when an identical idempotency_key is replayed.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SubmissionInput'
 *     responses:
 *       201:
 *         description: Submission created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubmissionResponse'
 *       200:
 *         description: Duplicate idempotency_key with matching payload (existing submission returned)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubmissionResponse'
 *       400:
 *         description: Invalid JSON or validation failure (missing form_id, invalid email, missing idempotency_key)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Existing idempotency_key reused with a different submission payload
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post(
  '/submissions',
  validateCreateSubmission,
  createSubmission
);

/**
 * @swagger
 * /forms/{form_id}/submissions:
 *   get:
 *     tags: [Submissions]
 *     summary: Get paginated submissions for a specific form
 *     description: Returns 10 submissions per page ordered newest-first along with pagination metadata.
 *     parameters:
 *       - in: path
 *         name: form_id
 *         required: true
 *         schema:
 *           type: string
 *         example: contact-form
 *       - in: query
 *         name: page
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         example: 1
 *     responses:
 *       200:
 *         description: Paginated list of submissions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PaginatedSubmissionsResponse'
 *       400:
 *         description: Invalid form_id or invalid page query parameter
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get(
  '/forms/:form_id/submissions',
  validateGetSubmissions,
  getFormSubmissions
);

export default router;
