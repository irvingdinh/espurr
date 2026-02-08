import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { SessionEvents } from '../../events/constants';
import {
  SessionStatusUpdatedEvent,
  SessionStdinEvent,
  SessionStdoutEvent,
} from '../../events/payloads';
import type { SessionStatus } from '../../types/session.type';

@Injectable()
export class SessionEmitterService {
  constructor(private readonly eventEmitter: EventEmitter2) {}

  emitStdin(sessionId: string, message: string): void {
    this.eventEmitter.emit(
      SessionEvents.STDIN,
      new SessionStdinEvent(sessionId, message),
    );
  }

  emitStdout(sessionId: string, line: string): void {
    this.eventEmitter.emit(
      SessionEvents.STDOUT,
      new SessionStdoutEvent(sessionId, line),
    );
  }

  emitStatusUpdated(
    sessionId: string,
    status: SessionStatus,
    exitCode?: number,
  ): void {
    this.eventEmitter.emit(
      SessionEvents.STATUS_UPDATED,
      new SessionStatusUpdatedEvent(sessionId, status, exitCode),
    );
  }
}
