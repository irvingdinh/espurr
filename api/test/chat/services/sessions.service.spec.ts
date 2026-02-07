import { readFileSync } from 'node:fs';

import { NestApplication } from '@nestjs/core';

import type { CliType } from '../../../src/chat';
import { SessionManagerService } from '../../../src/chat/services/sessions/session-manager.service';
import { DirectoryService } from '../../../src/core/services';
import {
  collectOutput,
  createTestApp,
  destroyTestApp,
  isCliAvailable,
  waitForStatus,
} from '../../utils';

// ---------------------------------------------------------------------------
// CLI config table — every CLI-specific difference captured here
// ---------------------------------------------------------------------------

interface CliTestConfig {
  cliType: CliType;
  bin: string;
  secret: string;
  initEventType: string;
  initIdField: string;
  lastEventType: string;
}

const CLI_CONFIGS: CliTestConfig[] = [
  {
    cliType: 'claude',
    bin: 'claude',
    secret: 'PINEAPPLE42',
    initEventType: 'system',
    initIdField: 'session_id',
    lastEventType: 'result',
  },
  {
    cliType: 'codex',
    bin: 'codex',
    secret: 'MANGO99',
    initEventType: 'thread.started',
    initIdField: 'thread_id',
    lastEventType: 'turn.completed',
  },
];

const TIMEOUT = 60_000;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Chat Services — Integration', () => {
  let app: NestApplication;
  let manager: SessionManagerService;
  let directoryService: DirectoryService;

  beforeAll(async () => {
    app = await createTestApp();
    manager = app.get(SessionManagerService);
    directoryService = app.get(DirectoryService);
  }, TIMEOUT);

  afterAll(async () => {
    await destroyTestApp(app);
  });

  describe.each(CLI_CONFIGS)('$cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('full chat flow', () => {});
      return;
    }

    it.concurrent(
      'full chat flow',
      async () => {
        // Step 1 — Create session
        const session = await manager.createSession(
          config.cliType,
          '/tmp',
          `Remember this secret code: ${config.secret}. Just acknowledge it briefly.`,
        );

        expect(session.id).toBeDefined();
        expect(session.cliType).toBe(config.cliType);
        expect(session.workingDirectory).toBe('/tmp');
        expect(session.firstMessage).toContain(config.secret);
        expect(session.status).toBe('running');
        expect(session.cliId).toEqual(expect.any(String));
        expect(session.cliId!.length).toBeGreaterThan(0);

        // Step 2 — Wait for turn 1 completion
        await waitForStatus(manager, session.id, ['idle', 'error'], 50_000);
        const afterTurn1 = manager.getSession(session.id)!;
        expect(afterTurn1.status).toBe('idle');

        // Step 3 — Check history.jsonl
        const historyPath = directoryService.sessionHistoryPath(session.id);
        const historyContent = readFileSync(historyPath, 'utf-8').trim();
        const historyLines = historyContent.split('\n').filter((l) => l.trim());
        expect(historyLines.length).toBeGreaterThan(0);

        const firstEvent = JSON.parse(historyLines[0]);
        expect(firstEvent.type).toBe(config.initEventType);
        expect(firstEvent[config.initIdField]).toBe(session.cliId);

        const lastEvent = JSON.parse(historyLines[historyLines.length - 1]);
        expect(lastEvent.type).toBe(config.lastEventType);

        // Step 4 — Resume with secret query
        const proc = await manager.sendMessage(
          session.id,
          'What was the secret code I told you earlier? Reply with just the code.',
        );

        const resumed = manager.getSession(session.id)!;
        expect(resumed.status).toBe('running');

        const output = await collectOutput(proc, 50_000);
        expect(output.exitCode).toBe(0);
        expect(output.lines.length).toBeGreaterThan(0);

        // Step 5 — Verify context preserved
        const combined = output.rawLines.join(' ');
        expect(combined).toContain(config.secret);

        // Step 6 — Stop session
        await waitForStatus(manager, session.id, ['idle', 'error'], 10_000);
        await manager.stopSession(session.id);
        const stopped = manager.getSession(session.id)!;
        expect(stopped.status).toBe('completed');

        // Step 7 — Verify lookups and persistence
        const lookedUp = manager.getSession(session.id)!;
        expect(lookedUp.id).toBe(session.id);
        expect(lookedUp.cliType).toBe(config.cliType);
        expect(lookedUp.status).toBe('completed');

        const allSessions = manager.listSessions();
        expect(allSessions.find((s) => s.id === session.id)).toBeDefined();

        const metaPath = directoryService.sessionMetaPath(session.id);
        const meta = JSON.parse(readFileSync(metaPath, 'utf-8'));
        expect(meta.status).toBe('completed');
        expect(meta.cliId).toBe(session.cliId);
      },
      TIMEOUT,
    );
  });

  describe('lookups', () => {
    it('getSession returns null for unknown id', () => {
      expect(manager.getSession('nonexistent-id')).toBeNull();
    });
  });
});
