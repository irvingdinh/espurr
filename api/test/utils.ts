import { execSync } from 'node:child_process';
import http from 'node:http';

import { ValidationPipe } from '@nestjs/common';
import { NestApplication, NestFactory } from '@nestjs/core';
import { mkdtempSync, rmSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join, posix } from 'path';

import { AppModule } from '../src/app.module';
import type { SessionsService } from '../src/chat/services/sessions/sessions.service';
import type { CliProcess } from '../src/chat/types/cli.type';
import type { SessionStatus } from '../src/chat/types/session.type';
import { readLines } from '../src/chat/utils/cli.util';

const env = {
  PORT: 0,
  DATA_DIR: '',
};

export async function createTestApp(): Promise<NestApplication> {
  if (env.PORT === 0) env.PORT = await ensurePort();
  if (env.DATA_DIR === '') env.DATA_DIR = ensureDataDir();

  const app: NestApplication = await NestFactory.create(AppModule, {
    logger: ['error'],
  });
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  await app.listen(env.PORT);

  return app;
}

/**
 * Create a fresh test app that reuses the existing data directory.
 * Useful for testing boot-time hydration after restart.
 */
export async function createTestAppWithDataDir(
  dataDir: string,
): Promise<NestApplication> {
  const port = await ensurePort();
  process.env.ESPURR_DATA_DIR = dataDir;

  const app: NestApplication = await NestFactory.create(AppModule, {
    logger: ['error'],
  });
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  await app.listen(port);

  return app;
}

export async function destroyTestApp(app: NestApplication): Promise<void> {
  await app.close();
  removeTempDataDir();
}

function ensureDataDir(): string {
  const tempDir = mkdtempSync(join(tmpdir(), 'espurr-test-'));
  process.env.ESPURR_DATA_DIR = tempDir;
  return tempDir;
}

function removeTempDataDir(): void {
  if (env.DATA_DIR) {
    rmSync(env.DATA_DIR, { recursive: true, force: true });
    env.DATA_DIR = '';
  }
}

export const withUrl = (...paths: string[]) => {
  const pathname = posix.join('/', ...paths);
  return `http://localhost:${env.PORT}${pathname}`;
};

function ensurePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        const port = address.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Failed to get port')));
      }
    });
    server.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

export interface CollectedOutput {
  lines: unknown[];
  rawLines: string[];
  stderr: string;
  exitCode: number | null;
}

/**
 * Collects all stdout (line-buffered JSON), stderr, and exit code from a
 * CliProcess. Resolves when the process exits or kills it on timeout.
 */
export function collectOutput(
  proc: CliProcess,
  timeoutMs: number,
): Promise<CollectedOutput> {
  return new Promise((resolve) => {
    const lines: unknown[] = [];
    const rawLines: string[] = [];
    let stderr = '';

    readLines(proc.child, (line) => {
      rawLines.push(line);
      try {
        lines.push(JSON.parse(line));
      } catch {
        // non-JSON line, keep raw only
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    const timer = setTimeout(() => {
      proc.kill();
    }, timeoutMs);

    void proc.exited.then((code) => {
      clearTimeout(timer);
      resolve({ lines, rawLines, stderr, exitCode: code });
    });
  });
}

/**
 * Polls `manager.getSession(sessionId)` until the session reaches one of
 * the `target` statuses. Throws a descriptive error on timeout.
 */
export async function waitForStatus(
  manager: SessionsService,
  sessionId: string,
  target: SessionStatus | SessionStatus[],
  timeoutMs: number,
  intervalMs = 250,
): Promise<void> {
  const targets = Array.isArray(target) ? target : [target];
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const session = manager.getSession(sessionId);
    if (session && targets.includes(session.status)) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  const session = manager.getSession(sessionId);
  throw new Error(
    `waitForStatus timed out after ${timeoutMs}ms. ` +
      `Expected one of [${targets.join(', ')}], ` +
      `got "${session?.status ?? 'null'}"`,
  );
}

/**
 * Returns true if the given binary is available on $PATH.
 */
export function isCliAvailable(bin: string): boolean {
  try {
    execSync(`which ${bin}`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// SSE helpers
// ---------------------------------------------------------------------------

export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Connects to an SSE endpoint and collects events. Returns a handle
 * with the collected events array, a `waitForEvent` method, and a
 * `close` method to disconnect.
 */
export function connectSse(url: string): {
  events: SseEvent[];
  connected: Promise<void>;
  waitForEvent: (
    predicate: (e: SseEvent) => boolean,
    timeoutMs: number,
  ) => Promise<SseEvent>;
  close: () => void;
} {
  const events: SseEvent[] = [];
  let buffer = '';
  let resolveConnected: () => void;
  const connected = new Promise<void>((r) => {
    resolveConnected = r;
  });

  const req = http.get(url, (res) => {
    resolveConnected();
    res.setEncoding('utf-8');
    res.on('data', (chunk: string) => {
      buffer += chunk;
      const parts = buffer.split('\n\n');
      buffer = parts.pop()!;

      for (const part of parts) {
        const lines = part.split('\n');
        let event = 'message';
        let data = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) event = line.slice(7);
          else if (line.startsWith('data: ')) data = line.slice(6);
        }
        events.push({ event, data });
      }
    });
  });

  const waitForEvent = (
    predicate: (e: SseEvent) => boolean,
    timeoutMs: number,
  ): Promise<SseEvent> => {
    return new Promise((resolve, reject) => {
      const existing = events.find(predicate);
      if (existing) {
        resolve(existing);
        return;
      }

      const intervalId = setInterval(() => {
        const match = events.find(predicate);
        if (match) {
          clearInterval(intervalId);
          clearTimeout(timerId);
          resolve(match);
        }
      }, 100);

      const timerId = setTimeout(() => {
        clearInterval(intervalId);
        reject(
          new Error(
            `waitForEvent timed out after ${timeoutMs}ms. ` +
              `Collected ${events.length} event(s)`,
          ),
        );
      }, timeoutMs);
    });
  };

  const close = () => {
    req.destroy();
  };

  return { events, connected, waitForEvent, close };
}

/** Returns the current ESPURR_DATA_DIR used by the test environment. */
export function getTestDataDir(): string {
  return env.DATA_DIR;
}

/** Returns the HTTP server instance, typed for supertest. */
export function server(app: NestApplication): http.Server {
  return app.getHttpServer() as http.Server;
}
