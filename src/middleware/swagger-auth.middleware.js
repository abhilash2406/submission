import crypto from 'node:crypto';
import { parse as parseBasicAuth } from 'basic-auth';

const PROTECTED_ENVS = new Set(['production', 'staging']);

/**
 * Constant-time string comparison to avoid timing side channels.
 */
function safeEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') {
    return false;
  }
  const leftBuf = Buffer.from(left, 'utf8');
  const rightBuf = Buffer.from(right, 'utf8');
  return leftBuf.length === rightBuf.length && crypto.timingSafeEqual(leftBuf, rightBuf);
}

function rejectUnauthorized(res) {
  res.setHeader('WWW-Authenticate', 'Basic realm="Swagger UI"');
  res.status(401).send('Authentication required.');
}

/**
 * Basic Authentication middleware to protect Swagger documentation in production/staging environments.
 * Requires `SWAGGER_USERNAME` and `SWAGGER_PASSWORD` from environment variables.
 */
export const swaggerAuth = (req, res, next) => {
  if (!PROTECTED_ENVS.has(process.env.NODE_ENV)) {
    return next();
  }

  const username = process.env.SWAGGER_USERNAME;
  const password = process.env.SWAGGER_PASSWORD;
  const authHeader = req.headers?.authorization;
  const credentials = typeof authHeader === 'string' ? parseBasicAuth(authHeader) : null;

  const isValid =
    Boolean(username && password && credentials) &&
    safeEqual(credentials.name, username) &&
    safeEqual(credentials.pass, password);

  if (!isValid) {
    return rejectUnauthorized(res);
  }

  return next();
};

export default swaggerAuth;