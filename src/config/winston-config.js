import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import winston from 'winston';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_LOG_DIR = path.resolve(__dirname, '..', '..', 'logs');

// Strip ANSI SGR/CSI escape codes before persisting logs to plain-text files
const ANSI_ESCAPE_REGEX = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

/**
 * Strips ANSI color escape sequences from log lines for clean file output.
 * @param {string} value
 * @returns {string}
 */
export function stripAnsi(value) {
  return typeof value === 'string' ? value.replace(ANSI_ESCAPE_REGEX, '') : value;
}

const fileLineFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack }) => {
    const cleanMessage = stripAnsi(String(message ?? ''));
    const base = `${timestamp} [${level.toUpperCase()}]: ${cleanMessage}`;
    return stack ? `${base}\n${stripAnsi(String(stack))}` : base;
  })
);

const consoleLineFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack }) => {
    const base = `${timestamp} [${level.toUpperCase()}]: ${message}`;
    return stack ? `${base}\n${stack}` : base;
  })
);

/**
 * Resolves the target log directory, defaulting to `<project-root>/logs`.
 * @param {string} [logDir]
 * @returns {string}
 */
export function resolveLogDir(logDir = process.env.LOG_DIR) {
  if (logDir && String(logDir).trim().length > 0) {
    return path.resolve(String(logDir).trim());
  }
  return DEFAULT_LOG_DIR;
}

function resolveEnableFile(isTestEnv, rawValue = process.env.LOG_TO_FILE) {
  if (rawValue !== undefined && String(rawValue).trim() !== '') {
    return String(rawValue).trim().toLowerCase() === 'true';
  }
  return !isTestEnv;
}

/**
 * Creates a Winston logger configured for console and rotating file output under `logs/`.
 * In `NODE_ENV=test`, file and console transports stay disabled by default unless explicitly enabled.
 * @param {{
 *   logDir?: string,
 *   level?: string,
 *   enableConsole?: boolean,
 *   enableFile?: boolean,
 *   maxFileSizeBytes?: number,
 *   maxFiles?: number
 * }} [options]
 * @returns {import('winston').Logger}
 */
export function createAppLogger(options = {}) {
  const isTestEnv = process.env.NODE_ENV === 'test';
  const {
    logDir = resolveLogDir(),
    level = process.env.LOG_LEVEL || 'info',
    enableConsole = !isTestEnv,
    enableFile = resolveEnableFile(isTestEnv),
    maxFileSizeBytes = 10 * 1024 * 1024,
    maxFiles = 5
  } = options;

  const transports = [];

  if (enableConsole) {
    transports.push(
      new winston.transports.Console({
        level,
        format: consoleLineFormat
      })
    );
  }

  if (enableFile) {
    fs.mkdirSync(logDir, { recursive: true });

    transports.push(
      new winston.transports.File({
        filename: path.join(logDir, 'combined.log'),
        level,
        format: fileLineFormat,
        maxsize: maxFileSizeBytes,
        maxFiles,
        tailable: true
      }),
      new winston.transports.File({
        filename: path.join(logDir, 'error.log'),
        level: 'error',
        format: fileLineFormat,
        maxsize: maxFileSizeBytes,
        maxFiles,
        tailable: true
      })
    );
  }

  // Keep a silent fallback transport when both console and file are disabled
  // so Winston does not emit missing-transport warnings during unit tests.
  if (transports.length === 0) {
    transports.push(
      new winston.transports.Console({
        silent: true
      })
    );
  }

  return winston.createLogger({
    level,
    transports,
    exitOnError: false
  });
}

export const logger = createAppLogger();

/**
 * Ends the logger and waits for all transports to flush pending writes.
 * @param {import('winston').Logger} [targetLogger=logger]
 * @param {number} [timeoutMs=1000]
 * @returns {Promise<void>}
 */
export async function flushLogger(targetLogger = logger, timeoutMs = 1000) {
  const transports = Array.isArray(targetLogger.transports) ? targetLogger.transports : [];
  const pendingTransports = transports.filter((transport) => !transport.writableFinished);

  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };

    const timer = setTimeout(done, timeoutMs);

    if (pendingTransports.length === 0) {
      targetLogger.once('finish', done);
      targetLogger.end();
      return;
    }

    let remaining = pendingTransports.length;
    for (const transport of pendingTransports) {
      transport.once('finish', () => {
        remaining -= 1;
        if (remaining === 0) {
          done();
        }
      });
    }

    targetLogger.end();
  });
}
