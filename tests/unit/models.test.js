import { describe, test, expect } from '@jest/globals';
import { Sequelize } from 'sequelize';
import { getModels } from '../../src/model/index.js';
import { parseSafeBigInt } from '../../src/model/submission.model.js';

describe('Sequelize models', () => {
  test('defines Submission and HourlySubmissionAggregate with expected schema metadata', () => {
    const dummySequelize = new Sequelize('postgres://user:pass@localhost:5432/load', {
      dialect: 'postgres',
      logging: false
    });

    const { Submission, HourlySubmissionAggregate } = getModels(dummySequelize);

    expect(Submission.getTableName()).toBe('submissions');
    expect(Submission.primaryKeyAttributes).toEqual(['id']);
    expect(Submission.rawAttributes.idempotency_key.unique).toBe(true);
    expect(Submission.rawAttributes.data.type.key).toBe('JSONB');

    expect(HourlySubmissionAggregate.getTableName()).toBe('hourly_submission_aggregates');
    expect(HourlySubmissionAggregate.primaryKeyAttributes).toEqual([
      'form_id',
      'window_start'
    ]);

    expect(getModels(dummySequelize).Submission).toBe(Submission);
  });

  test('parseSafeBigInt converts safe integer strings to numbers while preserving unsafe values', () => {
    expect(parseSafeBigInt('42')).toBe(42);
    expect(parseSafeBigInt(100)).toBe(100);
    expect(parseSafeBigInt(null)).toBeNull();
    expect(parseSafeBigInt('9007199254740999')).toBe('9007199254740999');
  });
});
