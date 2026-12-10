import HourlySubmissionAggregateModel from '../../model/analytics.model.js';

let HourlySubmissionAggregate = HourlySubmissionAggregateModel;

export const setAnalyticsModel = (model) => {
  HourlySubmissionAggregate = model;
};

export const resetAnalyticsModel = () => {
  HourlySubmissionAggregate = HourlySubmissionAggregateModel;
};

const formatHourlyAggregate = (record) => {
  const plain = typeof record.get === 'function' ? record.get({ plain: true }) : record;
  const hourIso =
    plain.window_start instanceof Date
      ? plain.window_start.toISOString()
      : new Date(plain.window_start).toISOString();

  return {
    form_id: plain.form_id,
    hour: hourIso,
    submission_count: record.submission_count ?? Number(plain.submission_count)
  };
};

export const getHourlyCountsService = async (query = {}) => {
  const where = query.form_id ? { form_id: query.form_id } : {};

  const rows = await HourlySubmissionAggregate.findAll({
    where,
    order: [
      ['window_start', 'DESC'],
      ['form_id', 'ASC']
    ],
    limit: query.limit ?? 50
  });

  return {
    results: rows.map(formatHourlyAggregate)
  };
};
