import { execSync } from 'node:child_process';

import { ClaudeService } from '../../../../src/chat/services/clis/claude.service';
import { CodexService } from '../../../../src/chat/services/clis/codex.service';
import { SessionManagerService } from '../../../../src/chat/services/sessions/session-manager.service';
import { collectOutput } from '../../../utils';

const TIMEOUT = 120_000;

const claudeAvailable = (() => {
  try {
    execSync('which claude', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const codexAvailable = (() => {
  try {
    execSync('which codex', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

function createManager(): SessionManagerService {
  return new SessionManagerService(new ClaudeService(), new CodexService());
}

const describeClaude = claudeAvailable ? describe : describe.skip;
const describeCodex = codexAvailable ? describe : describe.skip;

describeClaude('SessionManagerService — Claude', () => {
  it(
    'should create a session and extract cliId',
    async () => {
      const manager = createManager();
      const session = await manager.createSession(
        'claude',
        '/tmp',
        'Reply with exactly "hello"',
      );

      expect(session.id).toBeDefined();
      expect(session.id.length).toBeGreaterThan(0);
      expect(session.cliType).toBe('claude');
      expect(session.workingDirectory).toBe('/tmp');
      expect(session.firstMessage).toBe('Reply with exactly "hello"');
      expect(session.cliId).toBeDefined();
      expect(typeof session.cliId).toBe('string');
      expect(session.cliId!.length).toBeGreaterThan(0);
      expect(session.status).toBe('running');

      console.log('=== Claude session id:', session.id, '===');
      console.log('=== Claude cliId:', session.cliId, '===');

      // Wait for process to finish so status transitions to idle
      // We need to get the internal process — use getSession to poll
      await new Promise((resolve) => setTimeout(resolve, 30_000));

      const after = manager.getSession(session.id);
      expect(after).not.toBeNull();
      expect(after!.status).toBe('idle');

      console.log('=== Claude status after exit:', after!.status, '===');
    },
    TIMEOUT,
  );

  it(
    'should resume a session with sendMessage and preserve context',
    async () => {
      const manager = createManager();

      // Turn 1: create session with a secret
      const session = await manager.createSession(
        'claude',
        '/tmp',
        'Remember this secret code: PAPAYA77. Just confirm you got it.',
      );
      expect(session.cliId).toBeDefined();

      // Wait for turn 1 to finish
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      expect(manager.getSession(session.id)!.status).toBe('idle');

      // Turn 2: resume and ask for the secret
      const proc = await manager.sendMessage(
        session.id,
        'What was the secret code I told you? Reply with just the code.',
      );

      expect(manager.getSession(session.id)!.status).toBe('running');

      const output = await collectOutput(proc, TIMEOUT);

      expect(output.exitCode).toBe(0);
      const allText = output.rawLines.join(' ');
      expect(allText).toContain('PAPAYA77');

      console.log('=== Claude resume verified: context preserved ===');

      // After process exits, status should be idle
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(manager.getSession(session.id)!.status).toBe('idle');
    },
    TIMEOUT,
  );

  it(
    'should stop a running session',
    async () => {
      const manager = createManager();
      const session = await manager.createSession(
        'claude',
        '/tmp',
        'Count from 1 to 1000 slowly, one number per line.',
      );

      expect(session.status).toBe('running');

      await manager.stopSession(session.id);

      const after = manager.getSession(session.id);
      expect(after!.status).toBe('completed');

      console.log('=== Claude stop verified ===');
    },
    TIMEOUT,
  );
});

describeCodex('SessionManagerService — Codex', () => {
  it(
    'should create a session and extract cliId',
    async () => {
      const manager = createManager();
      const session = await manager.createSession(
        'codex',
        '/tmp',
        'Reply with exactly "hello"',
      );

      expect(session.id).toBeDefined();
      expect(session.id.length).toBeGreaterThan(0);
      expect(session.cliType).toBe('codex');
      expect(session.workingDirectory).toBe('/tmp');
      expect(session.firstMessage).toBe('Reply with exactly "hello"');
      expect(session.cliId).toBeDefined();
      expect(typeof session.cliId).toBe('string');
      expect(session.cliId!.length).toBeGreaterThan(0);
      expect(session.status).toBe('running');

      console.log('=== Codex session id:', session.id, '===');
      console.log('=== Codex cliId:', session.cliId, '===');

      // Wait for process to finish
      await new Promise((resolve) => setTimeout(resolve, 15_000));

      const after = manager.getSession(session.id);
      expect(after).not.toBeNull();
      expect(after!.status).toBe('idle');

      console.log('=== Codex status after exit:', after!.status, '===');
    },
    TIMEOUT,
  );

  it(
    'should resume a session with sendMessage and preserve context',
    async () => {
      const manager = createManager();

      // Turn 1: create session with a secret
      const session = await manager.createSession(
        'codex',
        '/tmp',
        'Remember this secret code: KIWI55. Just confirm you got it.',
      );
      expect(session.cliId).toBeDefined();

      // Wait for turn 1 to finish
      await new Promise((resolve) => setTimeout(resolve, 15_000));
      expect(manager.getSession(session.id)!.status).toBe('idle');

      // Turn 2: resume and ask for the secret
      const proc = await manager.sendMessage(
        session.id,
        'What was the secret code I told you? Reply with just the code.',
      );

      expect(manager.getSession(session.id)!.status).toBe('running');

      const output = await collectOutput(proc, TIMEOUT);

      expect(output.exitCode).toBe(0);
      const allText = output.rawLines.join(' ');
      expect(allText).toContain('KIWI55');

      console.log('=== Codex resume verified: context preserved ===');

      // After process exits, status should be idle
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(manager.getSession(session.id)!.status).toBe('idle');
    },
    TIMEOUT,
  );

  it(
    'should stop a running session',
    async () => {
      const manager = createManager();
      const session = await manager.createSession(
        'codex',
        '/tmp',
        'Count from 1 to 1000 slowly, one number per line.',
      );

      expect(session.status).toBe('running');

      await manager.stopSession(session.id);

      const after = manager.getSession(session.id);
      expect(after!.status).toBe('completed');

      console.log('=== Codex stop verified ===');
    },
    TIMEOUT,
  );
});

describe('SessionManagerService — listSessions / getSession', () => {
  it('should return null for unknown session id', () => {
    const manager = createManager();
    expect(manager.getSession('nonexistent')).toBeNull();
  });

  it('should list all created sessions', async () => {
    const manager = createManager();

    // Create sessions with whichever CLIs are available
    const ids: string[] = [];

    if (claudeAvailable) {
      const s = await manager.createSession('claude', '/tmp', 'Say hi');
      ids.push(s.id);
    }
    if (codexAvailable) {
      const s = await manager.createSession('codex', '/tmp', 'Say hi');
      ids.push(s.id);
    }

    const list = manager.listSessions();
    for (const id of ids) {
      expect(list.find((s) => s.id === id)).toBeDefined();
    }

    console.log('=== listSessions count:', list.length, '===');

    // Cleanup: stop all
    for (const id of ids) {
      await manager.stopSession(id);
    }
  }, TIMEOUT);
});
