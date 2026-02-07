import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Response } from 'express';

import { SessionEvents } from '../../events/constants';
import type {
  SessionStatusUpdatedEvent,
  SessionStdinEvent,
  SessionStdoutEvent,
} from '../../events/payloads';
import { SessionService } from '../../services/sessions/session.service';
import { SessionsService } from '../../services/sessions/sessions.service';

@Controller('/api/sessions')
export class StreamController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly sessionService: SessionService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @Get('/:id/stream')
  invoke(@Param('id') id: string, @Res() res: Response) {
    const session = this.sessionsService.getSession(id);
    if (!session) {
      throw new NotFoundException(`Session not found: ${id}`);
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Replay history
    const history = this.sessionService.readHistory(id);
    for (const entry of history) {
      res.write(`event: ${entry.event}\ndata: ${entry.data}\n\n`);
    }

    // Live event listeners
    const onStdin = (event: SessionStdinEvent) => {
      if (event.sessionId !== id) return;
      res.write(
        `event: ${SessionEvents.STDIN}\ndata: ${JSON.stringify({ type: 'user', message: event.message })}\n\n`,
      );
    };

    const onStdout = (event: SessionStdoutEvent) => {
      if (event.sessionId !== id) return;
      res.write(`event: ${SessionEvents.STDOUT}\ndata: ${event.line}\n\n`);
    };

    const onStatus = (event: SessionStatusUpdatedEvent) => {
      if (event.sessionId !== id) return;
      const data = JSON.stringify({
        status: event.status,
        exitCode: event.exitCode,
      });
      res.write(`event: ${SessionEvents.STATUS_UPDATED}\ndata: ${data}\n\n`);
    };

    this.eventEmitter.on(SessionEvents.STDIN, onStdin);
    this.eventEmitter.on(SessionEvents.STDOUT, onStdout);
    this.eventEmitter.on(SessionEvents.STATUS_UPDATED, onStatus);

    // Cleanup on disconnect
    res.on('close', () => {
      this.eventEmitter.off(SessionEvents.STDIN, onStdin);
      this.eventEmitter.off(SessionEvents.STDOUT, onStdout);
      this.eventEmitter.off(SessionEvents.STATUS_UPDATED, onStatus);
    });
  }
}
