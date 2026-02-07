import type { SessionStatus } from '../types/session.type';

export class SessionOutputEvent {
  constructor(
    public readonly sessionId: string,
    public readonly line: string,
  ) {}
}

export class SessionStatusEvent {
  constructor(
    public readonly sessionId: string,
    public readonly status: SessionStatus,
    public readonly exitCode?: number,
  ) {}
}
