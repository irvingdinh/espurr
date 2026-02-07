import type { ChildProcess } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

export const CliType = {
  Claude: 'claude',
  Codex: 'codex',
} as const;

export type CliType = (typeof CliType)[keyof typeof CliType];

export interface CliSpawnOptions {
  cliType: CliType;
  cwd: string;
  message: string;
  resume?: string; // CLI native session ID
}

export interface CliProcess {
  child: ChildProcess;
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  kill: () => void;
  exited: Promise<number | null>;
}
