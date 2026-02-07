import { Injectable } from '@nestjs/common';

import type { CliSpawnOptions } from '../../types/cli.type';
import { CliType } from '../../types/cli.type';
import { CliService } from './cli.service';

/**
 * Claude Code CLI service.
 *
 * Spawns one process per turn. Message is piped via stdin as stream-json
 * JSONL, then stdin is closed so the process completes and exits.
 * For follow-up turns, spawn again with --resume <session_id>.
 *
 * Init event: {"type":"system","subtype":"init","session_id":"..."}
 */
@Injectable()
export class ClaudeService extends CliService {
  readonly type = CliType.Claude;

  extractId(line: Record<string, unknown>): string | null {
    if (line.type === 'system' && line.subtype === 'init') {
      return line.session_id as string;
    }
    return null;
  }

  buildCommand(options: CliSpawnOptions) {
    const args = [
      '--dangerously-skip-permissions',
      '--include-partial-messages',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '-p',
      '--verbose',
    ];

    if (options.resume) {
      args.push('--resume', options.resume);
    }

    return { bin: 'claude', args };
  }

  override spawn(options: CliSpawnOptions) {
    const proc = super.spawn(options);

    // Pipe message via stdin, then close to signal end of input
    const input = JSON.stringify({
      type: 'user',
      message: { role: 'user', content: options.message },
    });
    proc.stdin.write(input + '\n');
    proc.stdin.end();

    return proc;
  }
}
