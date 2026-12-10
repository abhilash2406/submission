import { getSequelize } from '../config/database.js';
import Submission, { defineSubmissionModel } from './submission.model.js';
import HourlySubmissionAggregate, {
  defineHourlySubmissionAggregateModel
} from './analytics.model.js';

const modelCache = new WeakMap();
modelCache.set(
  getSequelize(),
  Object.freeze({
    Submission,
    HourlySubmissionAggregate
  })
);

/**
 * Returns Sequelize models bound to the given Sequelize instance.
 * @param {import('sequelize').Sequelize} [sequelize]
 * @returns {{
 *   Submission: import('sequelize').ModelStatic<import('sequelize').Model>,
 *   HourlySubmissionAggregate: import('sequelize').ModelStatic<import('sequelize').Model>
 * }}
 */
export function getModels(sequelize = getSequelize()) {
  if (modelCache.has(sequelize)) {
    return modelCache.get(sequelize);
  }

  const models = Object.freeze({
    Submission: defineSubmissionModel(sequelize),
    HourlySubmissionAggregate: defineHourlySubmissionAggregateModel(sequelize)
  });

  modelCache.set(sequelize, models);
  return models;
}

export { Submission, HourlySubmissionAggregate };
