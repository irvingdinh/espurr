import { execSync } from 'node:child_process';

import { CodexService } from '../../../../src/chat/services/clis/codex.service';
import { collectOutput } from '../../../utils';

const TIMEOUT = 120_000;
const codex = new CodexService();

let available;
try {
  execSync('which codex', { stdio: 'ignore' });
  available = true;
} catch {
  available = false;
}

const describeIfAvailable = available ? describe : describe.skip;

describeIfAvailable('CodexService — real CLI', () => {
  it(
    'should spawn, receive JSONL, and every line is valid JSON',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Reply with exactly the word "hello" and nothing else.',
      });

      const output = await collectOutput(proc, TIMEOUT);

      console.log('=== Codex raw JSONL ===');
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
    'should emit thread.started as first event with thread_id',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const init = output.lines[0];
      expect(init.type).toBe('thread.started');
      expect(typeof init.thread_id).toBe('string');
      expect(init.thread_id.length).toBeGreaterThan(0);

      console.log('=== Codex thread_id:', init.thread_id, '===');
    },
    TIMEOUT,
  );

  it(
    'should emit turn.completed as last event with usage data',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const last = output.lines[output.lines.length - 1];
      expect(last.type).toBe('turn.completed');

      console.log('=== Codex turn.completed:', JSON.stringify(last), '===');
    },
    TIMEOUT,
  );

  it(
    'should include thread.started and turn.completed in event types at minimum',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const types = new Set(output.lines.map((e: any) => e.type));
      expect(types).toContain('thread.started');
      expect(types).toContain('turn.completed');

      console.log('=== Codex unique event types:', [...types], '===');
    },
    TIMEOUT,
  );

  it(
    'should exit with code 0 and stderr should be non-fatal',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Say hi',
      });

      const output = await collectOutput(proc, TIMEOUT);

      expect(output.exitCode).toBe(0);

      if (output.stderr) {
        console.log('=== Codex stderr (non-fatal) ===');
        console.log(output.stderr);
      }
    },
    TIMEOUT,
  );

  it(
    'should include an agent_message item with text content',
    async () => {
      const proc = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Reply with exactly the word "hello" and nothing else.',
      });

      const output = await collectOutput(proc, TIMEOUT);

      const agentMessage = output.lines.find(
        (e: any) =>
          e.type === 'item.completed' && e.item?.type === 'agent_message',
      );

      expect(agentMessage).toBeDefined();
      expect(typeof agentMessage.item.text).toBe('string');
      expect(agentMessage.item.text.length).toBeGreaterThan(0);

      console.log(
        '=== Codex agent_message text:',
        agentMessage.item.text,
        '===',
      );
    },
    TIMEOUT,
  );

  it(
    'should resume a session and preserve context (2-turn conversation)',
    async () => {
      // Turn 1: tell Codex a secret
      const proc1 = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message: 'Remember this secret code: MANGO99. Just confirm you got it.',
      });

      const output1 = await collectOutput(proc1, TIMEOUT);

      // Extract thread_id from init event
      const init = output1.lines[0];
      expect(init.type).toBe('thread.started');
      const threadId = init.thread_id;
      expect(typeof threadId).toBe('string');

      console.log('=== Turn 1 thread_id:', threadId, '===');
      console.log('=== Turn 1 exit code:', output1.exitCode, '===');
      expect(output1.exitCode).toBe(0);

      // Turn 2: resume and ask for the secret back
      const proc2 = codex.spawn({
        cliType: 'codex',
        cwd: '/tmp',
        message:
          'What was the secret code I told you? Reply with just the code.',
        resume: threadId,
      });

      const output2 = await collectOutput(proc2, TIMEOUT);

      console.log('=== Turn 2 raw JSONL ===');
      for (const line of output2.rawLines) console.log(line);
      console.log('=== Turn 2 exit code:', output2.exitCode, '===');

      expect(output2.exitCode).toBe(0);
      expect(output2.lines.length).toBeGreaterThan(0);

      // On resume, Codex should still emit thread.started with the same thread_id
      const init2 = output2.lines[0];
      expect(init2.type).toBe('thread.started');
      expect(init2.thread_id).toBe(threadId);

      // The response should contain the secret code
      const allText = output2.rawLines.join(' ');
      expect(allText).toContain('MANGO99');

      console.log('=== Resume verified: context preserved ===');
    },
    TIMEOUT,
  );
});
