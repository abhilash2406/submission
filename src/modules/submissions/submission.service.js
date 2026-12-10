import Conflict from '../../common/exceptions/conflict.js';
import SubmissionModel from '../../model/submission.model.js';
import { parsePagination, paginatedResponse } from '../../utils/pagination.js';
import { isJsonDeepEqual } from '../../utils/json.js';

const SUBMISSION_ATTRIBUTES = [
  'id',
  'form_id',
  'idempotency_key',
  'email',
  'data',
  'created_at',
  'updated_at',
];

let Submission = SubmissionModel;

export const setSubmissionModel = (model) => {
  Submission = model;
};

export const resetSubmissionModel = () => {
  Submission = SubmissionModel;
};

const toPlain = (record) =>
  record && typeof record.get === 'function' ? record.get({ plain: true }) : record;

const serializeSubmission = (record) => {
  const plain = toPlain(record);
  return {
    id: plain.id,
    form_id: plain.form_id,
    idempotency_key: plain.idempotency_key,
    email: plain.email,
    data: plain.data,
    created_at: plain.created_at,
    updated_at: plain.updated_at,
  };
};

const hasMatchingIdempotencyPayload = (existing, payload) =>
  existing.form_id === payload.form_id &&
  existing.email === payload.email &&
  isJsonDeepEqual(existing.data, payload.data);


// create a new submission, ensuring idempotency
export const createSubmissionService = async (payload, Model = Submission) => {
  const { record, created } = await Model.sequelize.transaction(async (transaction) => {
    const [inserted] = await Model.bulkCreate([payload], {
      ignoreDuplicates: true,
      returning: true,
      transaction,
    });

    const insertedId = toPlain(inserted)?.id;
    if (insertedId !== null && insertedId !== undefined) {
      return { record: inserted, created: true };
    }

    const existing = await Model.findOne({
      where: { idempotency_key: payload.idempotency_key },
      transaction,
    });

    if (!existing) {
      throw new Error(
        `Failed to resolve existing submission for idempotency_key "${payload.idempotency_key}"`
      );
    }

    return { record: existing, created: false };
  });

  const plainRecord = toPlain(record);

  if (created) {
    return {
      ...serializeSubmission(plainRecord),
      duplicate: false,
    };
  }

  if (!hasMatchingIdempotencyPayload(plainRecord, payload)) {
    throw new Conflict(
      'Idempotency key has already been used with a different submission payload',
      'IDEMPOTENCY_KEY_CONFLICT'
    );
  }

  return {
    ...serializeSubmission(plainRecord),
    duplicate: true,
  };
};


// get submissions for a specific form with pagination
export const getFormSubmissionsService = async (query, Model = Submission) => {
  const { page, limit, offset } = parsePagination(query);

  const { count, rows } = await Model.findAndCountAll({
    where: { form_id: query.form_id },
    attributes: SUBMISSION_ATTRIBUTES,
    order: [
      ['created_at', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset,
  });

  return paginatedResponse({
    form_id: query.form_id,
    rows: rows.map(serializeSubmission),
    total: Number(count),
    page,
    limit,
  });
};