import { existsSync, readFileSync } from 'node:fs';

import { NestApplication } from '@nestjs/core';

import type { CliType } from '../../../src/chat';
import { SessionsService } from '../../../src/chat/services/sessions/sessions.service';
import { DirectoryService } from '../../../src/core/services';
import {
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
  let manager: SessionsService;
  let directoryService: DirectoryService;

  beforeAll(async () => {
    app = await createTestApp();
    manager = app.get(SessionsService);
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
        // Step 1 — Create session (metadata only, no spawn)
        const session = manager.createSession(config.cliType, '/tmp');

        expect(session.id).toBeDefined();
        expect(session.cliType).toBe(config.cliType);
        expect(session.workingDirectory).toBe('/tmp');
        expect(session.firstMessage).toBe('');
        expect(session.status).toBe('idle');
        expect(session.cliId).toBeNull();
        expect(session.lastActivityAt).toBeInstanceOf(Date);

        // Step 2 — Verify session.json written at creation
        const metaPath = directoryService.sessionMetaPath(session.id);
        expect(existsSync(metaPath)).toBe(true);
        const creationMeta = JSON.parse(readFileSync(metaPath, 'utf-8'));
        expect(creationMeta.status).toBe('idle');
        expect(creationMeta.cliId).toBeNull();
        expect(creationMeta.lastActivityAt).toBeDefined();

        // Step 3 — Send first message (spawns CLI)
        const firstMessage = `Remember this secret code: ${config.secret}. Just acknowledge it briefly.`;
        await manager.sendMessage(session.id, firstMessage);

        const afterSpawn = manager.getSession(session.id)!;
        expect(['running', 'idle']).toContain(afterSpawn.status);
        expect(afterSpawn.firstMessage).toBe(firstMessage);

        // Step 4 — Wait for turn 1 completion
        await waitForStatus(manager, session.id, ['idle', 'error'], 50_000);
        const afterTurn1 = manager.getSession(session.id)!;
        expect(afterTurn1.status).toBe('idle');
        expect(afterTurn1.cliId).toEqual(expect.any(String));
        expect(afterTurn1.cliId!.length).toBeGreaterThan(0);

        // Step 5 — Check history.jsonl
        const historyPath = directoryService.sessionHistoryPath(session.id);
        const historyContent = readFileSync(historyPath, 'utf-8').trim();
        const historyLines = historyContent.split('\n').filter((l) => l.trim());
        expect(historyLines.length).toBeGreaterThan(1);

        // First line is the user message
        const userEvent = JSON.parse(historyLines[0]);
        expect(userEvent.type).toBe('user');
        expect(userEvent.message).toBe(firstMessage);

        // Second line is the CLI init event
        const initEvent = JSON.parse(historyLines[1]);
        expect(initEvent.type).toBe(config.initEventType);
        expect(initEvent[config.initIdField]).toBe(afterTurn1.cliId);

        const lastEvent = JSON.parse(historyLines[historyLines.length - 1]);
        expect(lastEvent.type).toBe(config.lastEventType);

        // Step 6 — Resume with secret query (follow-up, uses --resume)
        await manager.sendMessage(
          session.id,
          'What was the secret code I told you earlier? Reply with just the code.',
        );

        const resumed = manager.getSession(session.id)!;
        expect(['running', 'idle']).toContain(resumed.status);

        // Step 7 — Wait for turn 2, verify context preserved
        await waitForStatus(manager, session.id, ['idle', 'error'], 50_000);

        const historyAfterResume = readFileSync(historyPath, 'utf-8').trim();
        const allLines = historyAfterResume.split('\n').filter((l) => l.trim());
        const resumeLines = allLines.slice(historyLines.length);
        const combined = resumeLines.join(' ');
        expect(combined).toContain(config.secret);

        // Step 8 — Stop session
        await manager.stopSession(session.id);
        const stopped = manager.getSession(session.id)!;
        expect(stopped.status).toBe('completed');

        // Step 9 — Verify lookups and persistence
        const lookedUp = manager.getSession(session.id)!;
        expect(lookedUp.id).toBe(session.id);
        expect(lookedUp.cliType).toBe(config.cliType);
        expect(lookedUp.status).toBe('completed');

        const allSessions = manager.listSessions();
        expect(allSessions.find((s) => s.id === session.id)).toBeDefined();

        const finalMeta = JSON.parse(readFileSync(metaPath, 'utf-8')) as Record<
          string,
          string
        >;
        expect(finalMeta.status).toBe('completed');
        expect(finalMeta.cliId).toBe(afterTurn1.cliId);
        expect(finalMeta.lastActivityAt).toBeDefined();
        expect(
          new Date(finalMeta.lastActivityAt).getTime(),
        ).toBeGreaterThanOrEqual(
          new Date(
            (creationMeta as Record<string, string>).lastActivityAt,
          ).getTime(),
        );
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
