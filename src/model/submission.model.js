import { DataTypes } from 'sequelize';
import { getSequelize } from '../config/database.js';

/**
 * Converts PostgreSQL BIGINT string values into JS numbers when safe.
 * @param {string | number | null | undefined} rawValue
 * @returns {string | number | null | undefined}
 */
export function parseSafeBigInt(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return rawValue;
  }
  const numericValue = Number(rawValue);
  return Number.isSafeInteger(numericValue) ? numericValue : rawValue;
}

/**
 * Defines the Submission Sequelize model mapped to the `submissions` table.
 * @param {import('sequelize').Sequelize} sequelize
 */
export function defineSubmissionModel(sequelize) {
  return sequelize.define(
    'Submission',
    {
      id: {
        type: DataTypes.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
        get() {
          return parseSafeBigInt(this.getDataValue('id'));
        }
      },
      form_id: {
        type: DataTypes.STRING(128),
        allowNull: false
      },
      idempotency_key: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true
      },
      email: {
        type: DataTypes.STRING(320),
        allowNull: false
      },
      data: {
        type: DataTypes.JSONB,
        allowNull: false
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false
      }
    },
    {
      tableName: 'submissions',
      timestamps: true,
      underscored: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      indexes: [
        {
          name: 'uq_submissions_idempotency_key',
          unique: true,
          fields: ['idempotency_key']
        },
        {
          name: 'idx_submissions_form_created_id',
          fields: [
            'form_id',
            { name: 'created_at', order: 'DESC' },
            { name: 'id', order: 'DESC' }
          ]
        },
        {
          name: 'idx_submissions_created_id',
          fields: [
            { name: 'created_at', order: 'ASC' },
            { name: 'id', order: 'ASC' }
          ]
        }
      ]
    }
  );
}

const Submission = defineSubmissionModel(getSequelize());

export { Submission };
export default Submission;
