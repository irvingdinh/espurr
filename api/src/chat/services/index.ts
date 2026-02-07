import { cliServices } from './clis/index';
import { sessionServices } from './sessions/index';

export const services = [...cliServices, ...sessionServices];
