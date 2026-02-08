import { SessionService } from './session.service';
import { SessionEmitterService } from './session-emitter.service';
import { SessionsService } from './sessions.service';

export const sessionServices = [
  SessionEmitterService,
  SessionService,
  SessionsService,
];
