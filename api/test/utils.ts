import { execSync } from 'node:child_process';

import { NestApplication, NestFactory } from '@nestjs/core';
import { mkdtempSync, rmSync } from 'fs';
import { createServer } from 'net';
import { tmpdir } from 'os';
import { join, posix } from 'path';

import { AppModule } from '../src/app.module';
import type { SessionManagerService } from '../src/chat/services/sessions/session-manager.service';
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
  await app.listen(env.PORT);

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
  manager: SessionManagerService,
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
