import { Injectable } from '@nestjs/common';

import { DirectoryService } from '../../../core/services';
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
  readonly bin = 'claude';

  constructor(private readonly directoryService: DirectoryService) {
    super();
  }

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

    return { bin: this.bin, args };
  }

  async version(cwd?: string): Promise<string | null> {
    const result = await this.exec({
      bin: this.bin,
      args: ['--version'],
      cwd: cwd ?? this.directoryService.tempDir(),
    });

    if (result.exitCode !== 0) return null;
    const version = result.stdout.split('\n')[0]?.trim() ?? '';
    return version === '' ? null : version;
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
