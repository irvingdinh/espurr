import type { ChildProcess } from 'node:child_process';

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
