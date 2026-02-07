import { Injectable } from '@nestjs/common';

import type { CliSpawnOptions } from '../../types/cli.type';
import { CliType } from '../../types/cli.type';
import { CliService } from './cli.service';

/**
 * Codex CLI service.
 *
 * Spawns one process per turn. The user message is passed as a positional
 * CLI argument, NOT via stdin. For follow-up turns, spawn again with
 * `codex exec resume ... <thread_id> "<message>"`.
 *
 * Init event: {"type":"thread.started","thread_id":"..."}
 */
@Injectable()
export class CodexService extends CliService {
  readonly type = CliType.Codex;

  extractId(line: Record<string, unknown>): string | null {
    if (line.type === 'thread.started') {
      return line.thread_id as string;
    }
    return null;
  }

  buildCommand(options: CliSpawnOptions) {
    const args = ['exec'];

    if (options.resume) {
      args.push(
        'resume',
        '--sandbox',
        'danger-full-access',
        '--dangerously-bypass-approvals-and-sandbox',
        '--skip-git-repo-check',
        '--json',
        options.resume,
      );
    } else {
      args.push(
        '--sandbox',
        'danger-full-access',
        '--dangerously-bypass-approvals-and-sandbox',
        '-C',
        options.cwd,
        '--skip-git-repo-check',
        '--json',
      );
    }

    args.push(options.message);

    return { bin: 'codex', args };
  }
}
