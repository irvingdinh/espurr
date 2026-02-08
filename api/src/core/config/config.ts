import { mkdirSync, mkdtempSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { join } from 'path';

export interface AppConfig {
  http: {
    host: string;
    port: number;
  };
  dir: {
    data: string;
    temp: string;
  };
}

function ensureDataDir(): string {
  const dir = process.env.ESPURR_DATA_DIR || join(homedir(), '.espurr');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function ensureTempDir(): string {
  const env = process.env.ESPURR_TEMP_DIR;
  if (env) {
    mkdirSync(env, { recursive: true });
    return env;
  }
  return mkdtempSync(join(tmpdir(), 'espurr-'));
}

export const config = (): { root: AppConfig } => ({
  root: {
    http: {
      host: process.env.HOST || '127.0.0.1',
      port: parseInt(process.env.PORT || '16770', 10),
    },
    dir: {
      data: ensureDataDir(),
      temp: ensureTempDir(),
    },
  },
});
