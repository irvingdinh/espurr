import { cliServices } from './clis/index.js';
import { sessionServices } from './sessions/index.js';

export const services = [...cliServices, ...sessionServices];
