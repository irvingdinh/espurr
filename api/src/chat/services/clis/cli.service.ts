import { spawn } from 'node:child_process';

import type {
  CliProcess,
  CliSpawnOptions,
  CliType,
} from '../../types/cli.type';

/**
 * Abstract base for CLI services. Each CLI provides its own
 * buildCommand() implementation; spawn() is shared.
 */
export abstract class CliService {
  abstract readonly type: CliType;

  abstract buildCommand(options: CliSpawnOptions): {
    bin: string;
    args: string[];
  };

  abstract extractId(firstLine: Record<string, unknown>): string | null;

  spawn(options: CliSpawnOptions): CliProcess {
    const { bin, args } = this.buildCommand(options);

    const child = spawn(bin, args, {
      cwd: options.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const exited = new Promise<number | null>((resolve) => {
      child.on('exit', (code) => resolve(code));
      child.on('error', () => resolve(null));
    });

    return {
      child,
      stdin: child.stdin,
      stdout: child.stdout,
      stderr: child.stderr,
      kill: () => {
        try {
          child.kill();
        } catch {
          // already dead
        }
      },
      exited,
    };
  }
}
