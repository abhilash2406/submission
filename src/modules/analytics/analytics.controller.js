import { goodResponse, failedResponse } from '../../common/response.js';
import { isCommonException } from '../../middleware/error.middleware.js';
import { getHourlyCountsService } from './analytics.service.js';

export const listHourlyAggregates = async (req, res, next) => {
  try {
    const data = await getHourlyCountsService({
      form_id: req.validated.query.form_id,
      limit: req.validated.query.limit
    });
    return res.json(goodResponse(data, 'Hourly analytics retrieved successfully'));
  } catch (e) {
    if (isCommonException(e)) {
      const status = e.statusCode || 400;
      return res
        .status(status)
        .json(failedResponse(e.message, status, e.code || e.name, e.details));
    }
    return next(e);
  }
};

export const listFormHourlyAggregates = async (req, res, next) => {
  try {
    const data = await getHourlyCountsService({
      form_id: req.validated.params.form_id,
      limit: req.validated.query.limit
    });
    return res.json(goodResponse(data, 'Form hourly analytics retrieved successfully'));
  } catch (e) {
    if (isCommonException(e)) {
      const status = e.statusCode || 400;
      return res
        .status(status)
        .json(failedResponse(e.message, status, e.code || e.name, e.details));
    }
    return next(e);
  }
};
