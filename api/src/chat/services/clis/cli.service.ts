import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';

import type { CliProcess, CliSpawnOptions } from './cli.types.js';

/**
 * Line-buffered reader for a child process stdout.
 * Handles fragmented chunks across data events, skips empty lines.
 */
export function readLines(
  proc: ChildProcess,
  onLine: (line: string) => void,
  onEnd?: () => void,
): void {
  let partial = '';

  proc.stdout?.on('data', (chunk: Buffer) => {
    partial += chunk.toString();
    const lines = partial.split('\n');
    partial = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      onLine(line);
    }
  });

  proc.stdout?.on('end', () => {
    if (partial.trim()) {
      onLine(partial);
    }
    onEnd?.();
  });
}

/**
 * Abstract base for CLI services. Each CLI provides its own
 * buildCommand() implementation; spawn() is shared.
 */
export abstract class CliService {
  abstract buildCommand(options: CliSpawnOptions): {
    bin: string;
    args: string[];
  };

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
