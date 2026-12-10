import { DataTypes } from 'sequelize';
import { getSequelize } from '../config/database.js';
import { parseSafeBigInt } from './submission.model.js';

/**
 * Defines the HourlySubmissionAggregate Sequelize model mapped to `hourly_submission_aggregates`.
 * @param {import('sequelize').Sequelize} sequelize
 */
export function defineHourlySubmissionAggregateModel(sequelize) {
  return sequelize.define(
    'HourlySubmissionAggregate',
    {
      form_id: {
        type: DataTypes.STRING(128),
        allowNull: false,
        primaryKey: true
      },
      window_start: {
        type: DataTypes.DATE,
        allowNull: false,
        primaryKey: true
      },
      window_end: {
        type: DataTypes.DATE,
        allowNull: false
      },
      submission_count: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0,
        get() {
          return parseSafeBigInt(this.getDataValue('submission_count'));
        }
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false
      }
    },
    {
      tableName: 'hourly_submission_aggregates',
      timestamps: true,
      underscored: true,
      createdAt: false,
      updatedAt: 'updated_at'
    }
  );
}

const HourlySubmissionAggregate = defineHourlySubmissionAggregateModel(getSequelize());

export { HourlySubmissionAggregate };
export default HourlySubmissionAggregate;
