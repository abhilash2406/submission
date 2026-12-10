export const DEFAULT_PAGE_SIZE = 10;

/**
 * Normalizes pagination inputs into limit and offset.
 * @param {{ page?: number, limit?: number }} [query]
 * @returns {{ page: number, limit: number, offset: number }}
 */
export const parsePagination = ({ page = 1, limit = DEFAULT_PAGE_SIZE } = {}) => {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const safeLimit = Number.isInteger(limit) && limit >= 1 ? limit : DEFAULT_PAGE_SIZE;
  return {
    page: safePage,
    limit: safeLimit,
    offset: (safePage - 1) * safeLimit
  };
};

/**
 * Formats paginated results with total and totalPages metadata.
 * @param {{ form_id: string, rows: unknown[], total: number, page: number, limit?: number }} params
 */
export const paginatedResponse = ({
  form_id,
  rows,
  total,
  page,
  limit = DEFAULT_PAGE_SIZE
}) => ({
  form_id,
  page,
  limit,
  total,
  totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  submissions: rows
});
