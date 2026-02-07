import { readLines } from '../src/chat/services/clis/cli.service';
import type { CliProcess } from '../src/chat/services/clis/cli.types';

export interface CollectedOutput {
  lines: any[];
  rawLines: string[];
  stderr: string;
  exitCode: number | null;
}

/**
 * Collect all output from a CLI process until it exits or times out.
 * Used by integration tests that spawn real CLIs.
 */
export function collectOutput(
  proc: CliProcess,
  timeoutMs: number,
): Promise<CollectedOutput> {
  return new Promise((resolve) => {
    const lines: any[] = [];
    const rawLines: string[] = [];
    let stderr = '';
    let resolved = false;

    const done = (exitCode: number | null) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timer);
      resolve({ lines, rawLines, stderr, exitCode });
    };

    const timer = setTimeout(() => {
      proc.kill();
      done(null);
    }, timeoutMs);

    readLines(proc.child, (line) => {
      rawLines.push(line);
      try {
        lines.push(JSON.parse(line));
      } catch {
        // non-JSON line — still captured in rawLines
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    void proc.exited.then((code) => done(code));
  });
}
