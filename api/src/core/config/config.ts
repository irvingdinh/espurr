import { homedir } from 'os';
import { join } from 'path';

export interface AppConfig {
  http: {
    host: string;
    port: number;
  };
  dir: {
    data: string;
  };
}

export const config = (): { root: AppConfig } => ({
  root: {
    http: {
      host: process.env.ESPURR_HOST || '127.0.0.1',
      port: parseInt(process.env.ESPURR_PORT || '16770', 10),
    },
    dir: {
      data: process.env.ESPURR_DATA_DIR || join(homedir(), '.espurr'),
    },
  },
});
