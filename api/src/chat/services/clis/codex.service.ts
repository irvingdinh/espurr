import { Injectable } from '@nestjs/common';

import { CliService } from './cli.service.js';
import type { CliSpawnOptions } from './cli.types.js';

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
  buildCommand(options: CliSpawnOptions) {
    const args = ['exec'];

    if (options.resume) {
      args.push(
        'resume',
        '--json',
        '--dangerously-bypass-approvals-and-sandbox',
        '--skip-git-repo-check',
        options.resume,
      );
    } else {
      args.push(
        '--json',
        '--dangerously-bypass-approvals-and-sandbox',
        '--skip-git-repo-check',
        '-C',
        options.cwd,
      );
    }

    args.push(options.message);

    return { bin: 'codex', args };
  }
}
