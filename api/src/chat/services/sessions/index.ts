import { SessionService } from './session.service';
import { SessionBootstrapService } from './session-bootstrap.service';
import { SessionEmitterService } from './session-emitter.service';
import { SessionsService } from './sessions.service';

export const sessionServices = [
  SessionBootstrapService,
  SessionEmitterService,
  SessionService,
  SessionsService,
];
