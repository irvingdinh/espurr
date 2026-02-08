import { spawn } from 'node:child_process';

import type {
  CliProcess,
  CliSpawnOptions,
  CliType,
} from '../../types/cli.type';

export interface CliExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Abstract base for CLI services. Each CLI provides its own
 * buildCommand() implementation; spawn() is shared.
 */
export abstract class CliService {
  abstract readonly type: CliType;
  abstract readonly bin: string;

  abstract buildCommand(options: CliSpawnOptions): {
    bin: string;
    args: string[];
  };

  abstract extractId(firstLine: Record<string, unknown>): string | null;
  abstract version(cwd?: string): Promise<string | null>;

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

  protected exec(options: {
    bin: string;
    args: string[];
    cwd?: string;
  }): Promise<CliExecResult> {
    const { bin, args, cwd } = options;

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let exitCode = 1;

      try {
        const child = spawn(bin, args, {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        child.stdout.on('data', (chunk: Buffer) => {
          stdout += chunk.toString();
        });

        child.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString();
        });

        child.on('close', (code) => {
          exitCode = code ?? 1;
          resolve({
            stdout: stdout.trim(),
            stderr: stderr.trim(),
            exitCode,
          });
        });

        child.on('error', (err) => {
          stderr += err.message;
          resolve({
            stdout: stdout.trim(),
            stderr: stderr.trim(),
            exitCode,
          });
        });
      } catch (err) {
        stderr += err instanceof Error ? err.message : String(err);
        resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode,
        });
      }
    });
  }
}
