import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import swaggerAuth from '../middleware/swagger-auth.middleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const routesGlob = path
  .resolve(__dirname, '..', 'modules', '**', '*.routes.js')
  .replace(/\\/g, '/');

const swaggerDefinition = {
  openapi: '3.0.3',
  info: {
    title: 'Form Submissions & Live Analytics API',
    version: '1.0.0',
    description:
      'Modular monolithic REST API for idempotent form submissions, pagination, and Apache Flink live hourly aggregations.'
  },
  servers: [
    {
      url: '/',
      description: 'Current server'
    }
  ],
  components: {
    schemas: {
      SubmissionInput: {
        type: 'object',
        required: ['form_id', 'idempotency_key', 'email', 'data'],
        properties: {
          form_id: {
            type: 'string',
            maxLength: 128,
            example: 'contact-form'
          },
          idempotency_key: {
            type: 'string',
            maxLength: 255,
            example: 'abc-123'
          },
          email: {
            type: 'string',
            format: 'email',
            maxLength: 320,
            example: 'user@example.com'
          },
          data: {
            type: 'object',
            additionalProperties: true,
            example: {
              name: 'John',
              message: 'Hello'
            }
          }
        }
      },
      SubmissionRecord: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          form_id: { type: 'string', example: 'contact-form' },
          idempotency_key: { type: 'string', example: 'abc-123' },
          email: { type: 'string', format: 'email', example: 'user@example.com' },
          data: {
            type: 'object',
            additionalProperties: true,
            example: { name: 'John', message: 'Hello' }
          },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' }
        }
      },
      SubmissionResponse: {
        allOf: [
          { $ref: '#/components/schemas/SubmissionRecord' },
          {
            type: 'object',
            properties: {
              duplicate: { type: 'boolean', example: false }
            }
          }
        ]
      },
      PaginatedSubmissionsResponse: {
        type: 'object',
        properties: {
          form_id: { type: 'string', example: 'contact-form' },
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          total: { type: 'integer', example: 100 },
          totalPages: { type: 'integer', example: 10 },
          submissions: {
            type: 'array',
            items: { $ref: '#/components/schemas/SubmissionRecord' }
          }
        }
      },
      HourlyAggregateItem: {
        type: 'object',
        properties: {
          form_id: { type: 'string', example: 'contact-form' },
          hour: { type: 'string', format: 'date-time', example: '2026-12-09T10:00:00.000Z' },
          submission_count: { type: 'integer', example: 150 }
        }
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validation failed' },
          statusCode: { type: 'integer', example: 400 },
          errorName: { type: 'string', example: 'VALIDATION_ERROR' },
          details: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                location: { type: 'string', example: 'body' },
                field: { type: 'string', example: 'email' },
                message: { type: 'string', example: 'email must be a valid email address' }
              }
            }
          }
        }
      }
    }
  }
};

export const swaggerSpec = swaggerJsdoc({
  definition: swaggerDefinition,
  apis: [routesGlob]
});

/**
 * Mounts OpenAPI JSON and Swagger UI endpoints behind environment-aware Basic Auth.
 * @param {import('express').Express} app
 */
export const mountSwagger = (app) => {
  app.get('/api-docs.json', swaggerAuth, (_req, res) => res.status(200).json(swaggerSpec));
  app.use('/api-docs', swaggerAuth, swaggerUi.serve, swaggerUi.setup(swaggerSpec));
};
