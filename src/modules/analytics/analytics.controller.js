import { goodResponse } from '../../common/response.js';
import { getHourlyCountsService } from './analytics.service.js';

export const listHourlyAggregates = async (req, res) => {
  const data = await getHourlyCountsService({
    form_id: req.validated.query.form_id,
    limit: req.validated.query.limit
  });
  return res.json(goodResponse(data, 'Hourly analytics retrieved successfully'));
};

export const listFormHourlyAggregates = async (req, res) => {
  const data = await getHourlyCountsService({
    form_id: req.validated.params.form_id,
    limit: req.validated.query.limit
  });
  return res.json(goodResponse(data, 'Form hourly analytics retrieved successfully'));
};
