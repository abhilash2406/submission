import { goodResponse, failedResponse } from '../../common/response.js';
import { isCommonException } from '../../middleware/error.middleware.js';
import {
  createSubmissionService,
  getFormSubmissionsService
} from './submission.service.js';

// create a new submission
export const createSubmission = async (req, res, next) => {
  try {
    const submission = await createSubmissionService(req.validated.body);
    const statusCode = submission.duplicate ? 200 : 201;
    const message = submission.duplicate
      ? 'Existing submission retrieved successfully'
      : 'Submission created successfully';
    return res.status(statusCode).json(goodResponse(submission, message, statusCode));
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


// get submissions for a specific form
export const getFormSubmissions = async (req, res, next) => {
  try {
    const result = await getFormSubmissionsService({
      form_id: req.validated.params.form_id,
      page: req.validated.query.page
    });
    return res.json(goodResponse(result, 'Submissions retrieved successfully'));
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
