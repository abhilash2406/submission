export const goodResponse = (response = {}, message = '', statusCode = 200) => ({
  ...response,
  success: true,
  message,
  statusCode
});

export const failedResponse = (
  message = '',
  statusCode = 400,
  errorName = '',
  details = null
) => {
  const payload = {
    success: false,
    message,
    statusCode,
    errorName
  };
  if (details) {
    payload.details = details;
  }
  return payload;
};

export const badRequest = (
  message = '',
  statusCode = 400,
  errorName = 'BadRequest',
  details = null
) => failedResponse(message, statusCode, errorName, details);
