import { Controller, Get, Res } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Response } from 'express';

import { SessionEvents, type SessionStatusUpdatedEvent } from '../../chat';

@Controller('/api/events')
export class IndexController {
  constructor(private readonly eventEmitter: EventEmitter2) {}

  @Get()
  invoke(@Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const onStatus = (event: SessionStatusUpdatedEvent) => {
      const data = JSON.stringify({
        sessionId: event.sessionId,
        status: event.status,
        exitCode: event.exitCode,
      });
      res.write(`event: ${SessionEvents.STATUS_UPDATED}\ndata: ${data}\n\n`);
    };

    this.eventEmitter.on(SessionEvents.STATUS_UPDATED, onStatus);

    res.on('close', () => {
      this.eventEmitter.off(SessionEvents.STATUS_UPDATED, onStatus);
    });
  }
}
