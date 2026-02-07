import { execSync } from 'node:child_process';

import { ClaudeService } from '../../../../src/chat/services/clis/claude.service';
import { collectOutput } from '../../../utils';

const TIMEOUT = 120_000;
const claude = new ClaudeService();

let available;
try {
  execSync('which claude', { stdio: 'ignore' });
  available = true;
} catch {
  available = false;
}

const describeIfAvailable = available ? describe : describe.skip;

describeIfAvailable('ClaudeService — real CLI', () => {
  it(
    'should spawn, receive JSONL, and every line is valid JSON',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Reply with exactly the word "hello" and nothing else.',
      });

      const output = await collectOutput(proc, TIMEOUT);

      console.log('=== Claude raw JSONL ===');
      for (const line of output.rawLines) console.log(line);
      console.log('=== stderr ===');
      console.log(output.stderr || '(empty)');
      console.log('=== exit code:', output.exitCode, '===');

      expect(output.lines.length).toBeGreaterThan(0);
      expect(output.lines.length).toBe(output.rawLines.length);
    },
    TIMEOUT,
  );

  it(
    'should emit system init as first event with session_id',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const init = output.lines[0];
      expect(init.type).toBe('system');
      expect(init.subtype).toBe('init');
      expect(typeof init.session_id).toBe('string');
      expect(init.session_id.length).toBeGreaterThan(0);

      console.log('=== Claude session_id:', init.session_id, '===');
    },
    TIMEOUT,
  );

  it(
    'should emit result as last event',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const last = output.lines[output.lines.length - 1];
      expect(last.type).toBe('result');
    },
    TIMEOUT,
  );

  it(
    'should include system, stream_event, and result event types',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const types = new Set(output.lines.map((e: any) => e.type));
      expect(types).toContain('system');
      expect(types).toContain('stream_event');
      expect(types).toContain('result');

      console.log('=== Claude unique event types:', [...types], '===');
    },
    TIMEOUT,
  );

  it(
    'should exit with code 0 and stderr should be non-fatal',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      expect(output.exitCode).toBe(0);

      if (output.stderr) {
        console.log('=== Claude stderr (non-fatal) ===');
        console.log(output.stderr);
      }
    },
    TIMEOUT,
  );

  it(
    'should produce streaming text deltas with --include-partial-messages',
    async () => {
      const proc = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message: 'Reply with exactly the word "hello" and nothing else.',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const streamDeltas = output.lines.filter(
        (e: any) =>
          e.type === 'stream_event' &&
          e.event?.type === 'content_block_delta' &&
          e.event?.delta?.type === 'text_delta',
      );

      expect(streamDeltas.length).toBeGreaterThan(0);

      console.log('=== stream text deltas:', streamDeltas.length, '===');
    },
    TIMEOUT,
  );

  it(
    'should resume a session and preserve context (2-turn conversation)',
    async () => {
      // Turn 1: tell Claude a secret
      const proc1 = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message:
          'Remember this secret code: PINEAPPLE42. Just confirm you got it.',
      });

      const output1 = await collectOutput(proc1, TIMEOUT);

      // Extract session_id from init event
      const init = output1.lines[0];
      expect(init.type).toBe('system');
      const sessionId = init.session_id;
      expect(typeof sessionId).toBe('string');

      console.log('=== Turn 1 session_id:', sessionId, '===');
      console.log('=== Turn 1 exit code:', output1.exitCode, '===');
      expect(output1.exitCode).toBe(0);

      // Turn 2: resume and ask for the secret back
      const proc2 = claude.spawn({
        cliType: 'claude',
        cwd: '/tmp',
        message:
          'What was the secret code I told you? Reply with just the code.',
        resume: sessionId,
      });

      const output2 = await collectOutput(proc2, TIMEOUT);

      console.log('=== Turn 2 raw JSONL ===');
      for (const line of output2.rawLines) console.log(line);
      console.log('=== Turn 2 exit code:', output2.exitCode, '===');

      expect(output2.exitCode).toBe(0);
      expect(output2.lines.length).toBeGreaterThan(0);

      // The init event on resume should have the same session_id
      const init2 = output2.lines[0];
      expect(init2.type).toBe('system');
      expect(init2.session_id).toBe(sessionId);

      // The response should contain the secret code
      const allText = output2.rawLines.join(' ');
      expect(allText).toContain('PINEAPPLE42');

      console.log('=== Resume verified: context preserved ===');
    },
    TIMEOUT,
  );
});
