import type { SessionStatus } from '../types/session.type';

export class SessionStdinEvent {
  constructor(
    public readonly sessionId: string,
    public readonly message: string,
  ) {}
}

export class SessionStdoutEvent {
  constructor(
    public readonly sessionId: string,
    public readonly line: string,
  ) {}
}

export class SessionStatusUpdatedEvent {
  constructor(
    public readonly sessionId: string,
    public readonly status: SessionStatus,
    public readonly exitCode?: number,
  ) {}
}
