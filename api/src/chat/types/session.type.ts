import type { CliProcess, CliType } from './cli.type';

export const SessionStatus = {
  Running: 'running',
  Idle: 'idle',
  Completed: 'completed',
  Error: 'error',
} as const;

export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];

export interface Session {
  id: string;
  status: SessionStatus;
  workingDirectory: string;
  cliType: CliType;
  cliId: string | null;
  firstMessage: string;
  createdAt: Date;
  lastActivityAt: Date;
}

export interface SessionEntry extends Session {
  process: CliProcess | null;
}
