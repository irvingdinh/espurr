import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { NestApplication } from '@nestjs/core';
import request from 'supertest';

import { CliType } from '../../../src/chat';
import { SessionsService } from '../../../src/chat/services/sessions/sessions.service';
import type { Session } from '../../../src/chat/types/session.type';
import {
  connectSse,
  createTestApp,
  createTestAppWithDataDir,
  destroyTestApp,
  getTestDataDir,
  isCliAvailable,
  waitForStatus,
  withUrl,
} from '../../utils';

interface CliTestConfig {
  cliType: CliType;
  bin: string;
  secret: string;
  initEventType: string;
  initIdField: string;
}

const CLI_CONFIGS: CliTestConfig[] = [
  {
    cliType: 'claude',
    bin: 'claude',
    secret: 'PINEAPPLE42',
    initEventType: 'system',
    initIdField: 'session_id',
  },
  {
    cliType: 'codex',
    bin: 'codex',
    secret: 'MANGO99',
    initEventType: 'thread.started',
    initIdField: 'thread_id',
  },
];

const TIMEOUT = 120_000;

/** Helper to get the port from an app's HTTP server. */
function appPort(app: NestApplication): number {
  const addr = app.getHttpServer().address() as { port: number } | null;
  return addr ? addr.port : 0;
}

describe('Session Controllers — Integration', () => {
  let app: NestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  }, TIMEOUT);

  afterAll(async () => {
    await destroyTestApp(app);
  });

  // -------------------------------------------------------------------------
  // Test 1: Full session lifecycle (per CLI type)
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('full lifecycle — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('full session lifecycle', () => {});
      return;
    }

    it(
      'full session lifecycle over HTTP + SSE',
      async () => {
        // Step 1 — Create session
        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;
        expect(sessionId).toBeDefined();

        // Step 2 — Verify session appears in list with status idle
        const listRes = await request(app.getHttpServer())
          .get('/api/sessions')
          .expect(200);

        const listed = (listRes.body as Session[]).find(
          (s) => s.id === sessionId,
        );
        expect(listed).toBeDefined();
        expect(listed!.status).toBe('idle');
        expect(listed!.lastActivityAt).toBeDefined();

        // Step 3 — Connect SSE stream
        const sse = connectSse(withUrl('api', 'sessions', sessionId, 'stream'));
        await sse.connected;

        // Step 4 — Send first message
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({
            message: `Remember this secret code: ${config.secret}. Just acknowledge it briefly.`,
          })
          .expect(202);

        // Step 5 — Verify stdout events contain CLI init event
        const initEvent = await sse.waitForEvent((e) => {
          if (e.event !== 'session.stdout') return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.type === config.initEventType;
          } catch {
            return false;
          }
        }, 60_000);
        expect(initEvent).toBeDefined();

        // Step 6 — Wait for idle status via SSE
        const idleEvent = await sse.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.status === 'idle';
          } catch {
            return false;
          }
        }, 60_000);
        expect(idleEvent).toBeDefined();

        // Step 7 — Follow-up message (resume)
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({
            message:
              'What was the secret code I told you earlier? Reply with just the code.',
          })
          .expect(202);

        // Step 8 — Verify output contains secret from first turn
        const secretEvent = await sse.waitForEvent(
          (e) => e.event === 'session.stdout' && e.data.includes(config.secret),
          60_000,
        );
        expect(secretEvent).toBeDefined();

        // Wait for second turn to complete
        const eventsBefore = sse.events.length;
        await sse.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          const idx = sse.events.indexOf(e);
          if (idx < eventsBefore) return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.status === 'idle' || parsed.status === 'error';
          } catch {
            return false;
          }
        }, 60_000);

        // Step 9 — Stop session
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/stop`)
          .expect(200);

        // Step 10 — Verify completed status
        const finalList = await request(app.getHttpServer())
          .get('/api/sessions')
          .expect(200);

        const finalSession = (finalList.body as Session[]).find(
          (s) => s.id === sessionId,
        );
        expect(finalSession).toBeDefined();
        expect(finalSession!.status).toBe('completed');
        expect(finalSession!.lastActivityAt).toBeDefined();

        sse.close();
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 2: SSE reconnect — history replay
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('SSE reconnect — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('SSE reconnect replays history', () => {});
      return;
    }

    it(
      'SSE reconnect replays full history',
      async () => {
        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        const sse1 = connectSse(
          withUrl('api', 'sessions', sessionId, 'stream'),
        );
        await sse1.connected;

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'Say exactly: hello world' })
          .expect(202);

        // Wait for turn to finish
        await sse1.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.status === 'idle' || parsed.status === 'error';
          } catch {
            return false;
          }
        }, 60_000);

        const liveEventCount = sse1.events.filter(
          (e) => e.event === 'session.stdin' || e.event === 'session.stdout',
        ).length;

        // Disconnect
        sse1.close();

        // Reconnect — should replay history
        const sse2 = connectSse(
          withUrl('api', 'sessions', sessionId, 'stream'),
        );
        await sse2.connected;

        // Wait for at least the user message to be replayed
        await sse2.waitForEvent(
          (e) => e.event === 'session.stdin' && e.data.includes('hello world'),
          5_000,
        );

        const replayedEvents = sse2.events.filter(
          (e) => e.event === 'session.stdin' || e.event === 'session.stdout',
        );

        expect(replayedEvents.length).toBeGreaterThanOrEqual(liveEventCount);

        sse2.close();

        // Cleanup
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/stop`)
          .expect(200);
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 3: Global SSE stream
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('global SSE — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('global SSE receives status updates', () => {});
      return;
    }

    it(
      'global SSE receives session.status_updated events',
      async () => {
        const globalSse = connectSse(withUrl('api', 'events'));
        await globalSse.connected;

        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'Say exactly: test' })
          .expect(202);

        // Verify global SSE gets running status
        const runningEvent = await globalSse.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return (
              parsed.sessionId === sessionId && parsed.status === 'running'
            );
          } catch {
            return false;
          }
        }, 10_000);
        expect(runningEvent).toBeDefined();

        // Wait for completion status
        const completedEvent = await globalSse.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return (
              parsed.sessionId === sessionId &&
              (parsed.status === 'idle' || parsed.status === 'error')
            );
          } catch {
            return false;
          }
        }, 60_000);
        expect(completedEvent).toBeDefined();

        globalSse.close();

        // Cleanup
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/stop`)
          .expect(200);
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 4: Boot-time hydration
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('boot-time hydration — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('sessions survive app restart', () => {});
      return;
    }

    it(
      'sessions survive app restart and history replays via SSE',
      async () => {
        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        const sse = connectSse(withUrl('api', 'sessions', sessionId, 'stream'));
        await sse.connected;

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'Say exactly: hydration test' })
          .expect(202);

        await sse.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.status === 'idle' || parsed.status === 'error';
          } catch {
            return false;
          }
        }, 60_000);
        sse.close();

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/stop`)
          .expect(200);

        // Restart with same data dir
        const dataDir = getTestDataDir();
        await app.close();
        const app2 = await createTestAppWithDataDir(dataDir);

        try {
          // Verify session appears in list
          const listRes = await request(app2.getHttpServer())
            .get('/api/sessions')
            .expect(200);

          const hydrated = (listRes.body as Session[]).find(
            (s) => s.id === sessionId,
          );
          expect(hydrated).toBeDefined();
          expect(hydrated!.status).toBe('completed');
          expect(hydrated!.cliType).toBe(config.cliType);
          expect(hydrated!.lastActivityAt).toBeDefined();

          // Verify history replays via SSE on the new app
          const sse2 = connectSse(
            `http://localhost:${appPort(app2)}/api/sessions/${sessionId}/stream`,
          );
          await sse2.connected;

          // Wait for replayed user message
          const replayedStdin = await sse2.waitForEvent(
            (e) =>
              e.event === 'session.stdin' && e.data.includes('hydration test'),
            5_000,
          );
          expect(replayedStdin).toBeDefined();

          const replayedStdout = sse2.events.filter(
            (e) => e.event === 'session.stdout',
          );
          expect(replayedStdout.length).toBeGreaterThan(0);

          sse2.close();
        } finally {
          await app2.close();
        }

        // Re-create original app for afterAll cleanup
        app = await createTestApp();
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 5: CLI unavailable
  // -------------------------------------------------------------------------
  describe('CLI unavailable', () => {
    it('returns 400 when creating session with unavailable CLI', async () => {
      await request(app.getHttpServer())
        .post('/api/sessions')
        .send({ cliType: 'nonexistent', workingDirectory: '/tmp' })
        .expect(400);
    });
  });

  // -------------------------------------------------------------------------
  // Test 6: Validation errors
  // -------------------------------------------------------------------------
  describe('validation errors', () => {
    it('POST /api/sessions with empty body returns 400', async () => {
      await request(app.getHttpServer())
        .post('/api/sessions')
        .send({})
        .expect(400);
    });

    it('POST /api/sessions with invalid cliType returns 400', async () => {
      await request(app.getHttpServer())
        .post('/api/sessions')
        .send({ cliType: 'invalid', workingDirectory: '/tmp' })
        .expect(400);
    });

    it('POST /api/sessions/:id/message with empty body returns 400', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/api/sessions')
        .send({
          cliType: Object.values(CliType)[0],
          workingDirectory: '/tmp',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/sessions/${createRes.body.id}/message`)
        .send({})
        .expect(400);
    });
  });

  // -------------------------------------------------------------------------
  // Test 7: 404 for unknown sessions
  // -------------------------------------------------------------------------
  describe('unknown session errors', () => {
    it('POST /api/sessions/:id/message returns 404 for unknown session', async () => {
      await request(app.getHttpServer())
        .post('/api/sessions/nonexistent/message')
        .send({ message: 'hello' })
        .expect(404);
    });

    it('POST /api/sessions/:id/stop returns 404 for unknown session', async () => {
      await request(app.getHttpServer())
        .post('/api/sessions/nonexistent/stop')
        .expect(404);
    });

    it('GET /api/sessions/:id/stream returns 404 for unknown session', async () => {
      await request(app.getHttpServer())
        .get('/api/sessions/nonexistent/stream')
        .expect(404);
    });
  });

  // -------------------------------------------------------------------------
  // Test 8: Session busy — reject concurrent messages
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('session busy — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('rejects message while session is running', () => {});
      return;
    }

    it(
      'returns 400 when sending message while session is running',
      async () => {
        const manager = app.get(SessionsService);

        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        // Send first message to start running
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'Count from 1 to 100 slowly' })
          .expect(202);

        // Immediately send another — should be rejected
        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'another message' })
          .expect(400)
          .expect(({ body }) => {
            expect(body.message).toContain('busy');
          });

        // Wait for first turn to finish, then cleanup
        await waitForStatus(manager, sessionId, ['idle', 'error'], 60_000);

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/stop`)
          .expect(200);
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 9: Hydration edge cases
  // -------------------------------------------------------------------------
  describe('hydration edge cases', () => {
    it(
      'running status on disk is remapped to completed on hydration',
      async () => {
        const dataDir = getTestDataDir();

        // Write a fake session.json with status "running" to simulate a crash
        const fakeId = 'hydration-test-running';
        const sessionDir = join(dataDir, 'sessions', fakeId);
        mkdirSync(sessionDir, { recursive: true });
        writeFileSync(
          join(sessionDir, 'session.json'),
          JSON.stringify({
            id: fakeId,
            status: 'running',
            workingDirectory: '/tmp',
            cliType: 'claude',
            cliId: 'fake-cli-id',
            firstMessage: 'test message',
            createdAt: '2026-01-01T00:00:00.000Z',
            lastActivityAt: '2026-01-01T00:05:00.000Z',
          }),
        );

        await app.close();
        const app2 = await createTestAppWithDataDir(dataDir);

        try {
          const listRes = await request(app2.getHttpServer())
            .get('/api/sessions')
            .expect(200);

          const hydrated = (listRes.body as Session[]).find(
            (s) => s.id === fakeId,
          );
          expect(hydrated).toBeDefined();
          expect(hydrated!.status).toBe('completed');
          expect(hydrated!.cliType).toBe('claude');
          expect(hydrated!.firstMessage).toBe('test message');
          expect(hydrated!.lastActivityAt).toBeDefined();
        } finally {
          await app2.close();
        }

        app = await createTestApp();
      },
      TIMEOUT,
    );

    it(
      'malformed session.json is skipped gracefully',
      async () => {
        const dataDir = getTestDataDir();

        // Write an invalid session.json
        const badId = 'hydration-test-bad';
        const badDir = join(dataDir, 'sessions', badId);
        mkdirSync(badDir, { recursive: true });
        writeFileSync(join(badDir, 'session.json'), 'this is not json');

        // Write a session dir with no session.json
        const emptyId = 'hydration-test-empty';
        mkdirSync(join(dataDir, 'sessions', emptyId), { recursive: true });

        await app.close();
        const app2 = await createTestAppWithDataDir(dataDir);

        try {
          const listRes = await request(app2.getHttpServer())
            .get('/api/sessions')
            .expect(200);

          const ids = (listRes.body as Session[]).map((s) => s.id);
          expect(ids).not.toContain(badId);
          expect(ids).not.toContain(emptyId);
        } finally {
          await app2.close();
        }

        app = await createTestApp();
      },
      TIMEOUT,
    );

    it(
      'metadata-only session (never messaged) has no SSE history',
      async () => {
        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: Object.values(CliType)[0],
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        const sse = connectSse(withUrl('api', 'sessions', sessionId, 'stream'));
        await sse.connected;

        // History replay is synchronous — if nothing arrived by the time
        // connection is established, there is no history. Poll briefly
        // to confirm no events arrive.
        await expect(
          sse.waitForEvent(
            (e) => e.event === 'session.stdin' || e.event === 'session.stdout',
            500,
          ),
        ).rejects.toThrow('waitForEvent timed out');

        expect(
          sse.events.filter(
            (e) => e.event === 'session.stdin' || e.event === 'session.stdout',
          ),
        ).toHaveLength(0);

        sse.close();
      },
      TIMEOUT,
    );
  });

  // -------------------------------------------------------------------------
  // Test 10: Resume after hydration
  // -------------------------------------------------------------------------
  describe.each(CLI_CONFIGS)('resume after hydration — $cliType', (config) => {
    if (!isCliAvailable(config.bin)) {
      it.skip('hydrated session can accept new messages', () => {});
      return;
    }

    it(
      'hydrated session can accept new messages (resume works)',
      async () => {
        // Create session, run first turn to idle (gives us a cliId)
        const createRes = await request(app.getHttpServer())
          .post('/api/sessions')
          .send({
            cliType: config.cliType,
            workingDirectory: '/tmp',
          })
          .expect(201);

        const sessionId: string = createRes.body.id;

        const sse1 = connectSse(
          withUrl('api', 'sessions', sessionId, 'stream'),
        );
        await sse1.connected;

        await request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/message`)
          .send({ message: 'Say exactly: before restart' })
          .expect(202);

        // Wait for turn to finish (idle)
        await sse1.waitForEvent((e) => {
          if (e.event !== 'session.status_updated') return false;
          try {
            const parsed = JSON.parse(e.data);
            return parsed.status === 'idle';
          } catch {
            return false;
          }
        }, 60_000);
        sse1.close();

        // Restart app with same data dir
        const dataDir = getTestDataDir();
        await app.close();
        const app2 = await createTestAppWithDataDir(dataDir);

        try {
          // Verify session hydrated as idle with cliId
          const listRes = await request(app2.getHttpServer())
            .get('/api/sessions')
            .expect(200);

          const hydrated = (listRes.body as Session[]).find(
            (s) => s.id === sessionId,
          );
          expect(hydrated).toBeDefined();
          expect(hydrated!.status).toBe('idle');
          expect(hydrated!.cliId).toEqual(expect.any(String));

          // Connect SSE on new app, then send follow-up (resume)
          const sse2 = connectSse(
            `http://localhost:${appPort(app2)}/api/sessions/${sessionId}/stream`,
          );
          await sse2.connected;

          // History should replay first turn
          await sse2.waitForEvent(
            (e) =>
              e.event === 'session.stdin' && e.data.includes('before restart'),
            5_000,
          );

          // Send follow-up — triggers --resume with hydrated cliId
          await request(app2.getHttpServer())
            .post(`/api/sessions/${sessionId}/message`)
            .send({ message: 'Say exactly: after restart' })
            .expect(202);

          // Verify live output arrives
          await sse2.waitForEvent(
            (e) =>
              e.event === 'session.stdin' && e.data.includes('after restart'),
            10_000,
          );

          // Wait for resumed turn to complete
          // Find the status_updated event that arrives after the resume stdin
          const resumeStdinIdx = sse2.events.findIndex(
            (e) =>
              e.event === 'session.stdin' && e.data.includes('after restart'),
          );
          await sse2.waitForEvent((e) => {
            if (e.event !== 'session.status_updated') return false;
            const idx = sse2.events.indexOf(e);
            if (idx <= resumeStdinIdx) return false;
            try {
              const parsed = JSON.parse(e.data);
              return parsed.status === 'idle' || parsed.status === 'error';
            } catch {
              return false;
            }
          }, 60_000);

          // Verify the session has new stdout events from the resumed turn
          const stdoutAfterResume = sse2.events.filter(
            (e, i) => i > resumeStdinIdx && e.event === 'session.stdout',
          );
          expect(stdoutAfterResume.length).toBeGreaterThan(0);

          sse2.close();
        } finally {
          await app2.close();
        }

        // Re-create original app for afterAll cleanup
        app = await createTestApp();
      },
      TIMEOUT,
    );
  });
});
