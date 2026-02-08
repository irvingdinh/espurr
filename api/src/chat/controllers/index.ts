import { clisControllers } from './clis';
import { sessionsControllers } from './sessions';

export const controllers = [...clisControllers, ...sessionsControllers];
