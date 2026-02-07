import type { CliType } from './cli.type.js';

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
}
