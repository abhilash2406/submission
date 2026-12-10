import { goodResponse } from '../../common/response.js';
import {
  createSubmissionService,
  getFormSubmissionsService
} from './submission.service.js';

// create a new submission
export const createSubmission = async (req, res) => {
  const submission = await createSubmissionService(req.validated.body);
  const statusCode = submission.duplicate ? 200 : 201;
  const message = submission.duplicate
    ? 'Existing submission retrieved successfully'
    : 'Submission created successfully';
  return res.status(statusCode).json(goodResponse(submission, message, statusCode));
};

// get submissions for a specific form
export const getFormSubmissions = async (req, res) => {
  const result = await getFormSubmissionsService({
    form_id: req.validated.params.form_id,
    page: req.validated.query.page
  });
  return res.json(goodResponse(result, 'Submissions retrieved successfully'));
};
