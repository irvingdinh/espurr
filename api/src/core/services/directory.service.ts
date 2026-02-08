import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfig } from '../config/config';

@Injectable()
export class DirectoryService {
  private readonly config: AppConfig;

  constructor(private readonly configService: ConfigService) {
    this.config = this.configService.get<AppConfig>('root')!;
  }

  /** Returns the data directory, joining any additional path segments. */
  dataDir(...segments: string[]): string {
    return join(this.config.dir.data, ...segments);
  }

  /** Returns the process-scoped temp directory, joining any additional path segments. */
  tempDir(...segments: string[]): string {
    return join(this.config.dir.temp, ...segments);
  }

  /** Ensures the session directory exists. Returns `~/.espurr/sessions/<id>/`. */
  ensureSessionDir(id: string): string {
    const dirPath = this.dataDir('sessions', id);
    mkdirSync(dirPath, { recursive: true });
    return dirPath;
  }

  /** Returns the path to session metadata: `~/.espurr/sessions/<id>/session.json`. */
  sessionMetaPath(id: string): string {
    return join(this.ensureSessionDir(id), 'session.json');
  }

  /** Returns the path to session history: `~/.espurr/sessions/<id>/history.jsonl`. */
  sessionHistoryPath(id: string): string {
    return join(this.ensureSessionDir(id), 'history.jsonl');
  }
}
