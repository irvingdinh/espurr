import { appendFileSync } from 'node:fs';

import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { DirectoryService } from '../../core/services';
import { SessionEvents } from '../events/constants';
import { SessionOutputEvent } from '../events/payloads';

@Injectable()
export class HistoryProcessor {
  constructor(private readonly directoryService: DirectoryService) {}

  @OnEvent(SessionEvents.OUTPUT)
  handleOutput(event: SessionOutputEvent): void {
    const historyPath = this.directoryService.sessionHistoryPath(
      event.sessionId,
    );
    appendFileSync(historyPath, event.line + '\n');
  }
}
