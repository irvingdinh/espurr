import { appendFileSync } from 'node:fs';

import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { DirectoryService } from '../../core/services';
import { SessionEvents } from '../events/constants';
import { SessionStdinEvent, SessionStdoutEvent } from '../events/payloads';

@Injectable()
export class HistoryProcessor {
  constructor(private readonly directoryService: DirectoryService) {}

  @OnEvent(SessionEvents.STDIN)
  handleStdin(event: SessionStdinEvent): void {
    const historyPath = this.directoryService.sessionHistoryPath(
      event.sessionId,
    );
    const line = JSON.stringify({ type: 'user', message: event.message });
    appendFileSync(historyPath, line + '\n');
  }

  @OnEvent(SessionEvents.STDOUT)
  handleStdout(event: SessionStdoutEvent): void {
    const historyPath = this.directoryService.sessionHistoryPath(
      event.sessionId,
    );
    appendFileSync(historyPath, event.line + '\n');
  }
}
