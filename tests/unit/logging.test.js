import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { describe, test, expect, afterEach, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import logRequest from '../../src/common/logRequest.js';
import {
  createAppLogger,
  flushLogger,
  logger,
  stripAnsi
} from '../../src/config/winston-config.js';
import { httpClient } from '../helpers/http-client.js';

const tempDirs = [];

function createTempLogDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'submission-logs-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

describe('Winston logger and logRequest middleware', () => {
  test('stripAnsi removes ANSI color codes while preserving text', () => {
    const colored = '\u001b[33m🡶\u001b[39m \u001b[32mGET\u001b[39m /health \u001b[32m200\u001b[39m';
    expect(stripAnsi(colored)).toBe('🡶 GET /health 200');
    expect(stripAnsi('plain message')).toBe('plain message');
  });

  test('createAppLogger persists info and error logs into combined.log and error.log without ANSI codes', async () => {
    const logDir = createTempLogDir();
    const testLogger = createAppLogger({
      logDir,
      enableConsole: false,
      enableFile: true
    });

    testLogger.info('\u001b[32mServer started cleanly\u001b[39m');
    testLogger.error('\u001b[31mUnhandled failure\u001b[39m');
    await flushLogger(testLogger);

    const combinedLog = fs.readFileSync(path.join(logDir, 'combined.log'), 'utf8');
    const errorLog = fs.readFileSync(path.join(logDir, 'error.log'), 'utf8');

    expect(combinedLog).toContain('[INFO]: Server started cleanly');
    expect(combinedLog).toContain('[ERROR]: Unhandled failure');
    expect(combinedLog).not.toContain('\u001b[');

    expect(errorLog).toContain('[ERROR]: Unhandled failure');
    expect(errorLog).not.toContain('Server started cleanly');
    expect(errorLog).not.toContain('\u001b[');
  });

  test('logRequest logs incoming requests and completed responses to Winston log files', async () => {
    const logDir = createTempLogDir();
    const testLogger = createAppLogger({
      logDir,
      enableConsole: false,
      enableFile: true
    });

    const app = express();
    logRequest(app, testLogger);
    app.get('/ping', (_req, res) => res.status(200).json({ ok: true }));
    app.get('/empty', (_req, res) => res.status(204).end());

    const client = httpClient(app);
    const pingRes = await client.get('/ping');
    expect(pingRes.status).toBe(200);

    const emptyRes = await client.get('/empty');
    expect(emptyRes.status).toBe(204);

    await flushLogger(testLogger);

    const combinedLog = fs.readFileSync(path.join(logDir, 'combined.log'), 'utf8');
    expect(combinedLog).toContain('🡶');
    expect(combinedLog).toContain('🡴');
    expect(combinedLog).toContain('GET /ping 200');
    expect(combinedLog).toContain('GET /empty 204 0b -');
    expect(combinedLog).not.toContain('NaN');
    expect(combinedLog).not.toContain('\u001b[');
  });

  test('LOG_TO_FILE=false disables file logging even outside test environment', async () => {
    const logDir = path.join(createTempLogDir(), 'nested-disabled');
    const prevNodeEnv = process.env.NODE_ENV;
    const prevLogToFile = process.env.LOG_TO_FILE;

    try {
      process.env.NODE_ENV = 'development';
      process.env.LOG_TO_FILE = 'false';

      const testLogger = createAppLogger({
        logDir,
        enableConsole: false
      });

      testLogger.info('Should not create file');
      await flushLogger(testLogger);

      expect(fs.existsSync(logDir)).toBe(false);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevLogToFile === undefined) delete process.env.LOG_TO_FILE;
      else process.env.LOG_TO_FILE = prevLogToFile;
    }
  });

  test('LOG_REQUESTS=false disables request logging middleware in createApp', async () => {
    const prevLogRequests = process.env.LOG_REQUESTS;
    const infoSpy = jest.spyOn(logger, 'info').mockImplementation(() => logger);

    try {
      process.env.LOG_REQUESTS = 'false';
      const disabledAppClient = httpClient(createApp());
      const disabledRes = await disabledAppClient.get('/health');
      expect(disabledRes.status).toBe(200);
      expect(infoSpy).not.toHaveBeenCalled();

      delete process.env.LOG_REQUESTS;
      const enabledAppClient = httpClient(createApp());
      const enabledRes = await enabledAppClient.get('/health');
      expect(enabledRes.status).toBe(200);
      expect(infoSpy).toHaveBeenCalledTimes(2);
    } finally {
      infoSpy.mockRestore();
      if (prevLogRequests === undefined) delete process.env.LOG_REQUESTS;
      else process.env.LOG_REQUESTS = prevLogRequests;
    }
  });
});
