import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { DirectoryService } from '../../../core/services';
import type { Session } from '../../types/session.type';
import { SessionStatus } from '../../types/session.type';
import { SessionsService } from './sessions.service';

@Injectable()
export class SessionBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SessionBootstrapService.name);

  constructor(
    private readonly directoryService: DirectoryService,
    private readonly sessionsService: SessionsService,
  ) {}

  onApplicationBootstrap(): void {
    const sessionsDir = this.directoryService.dataDir('sessions');
    if (!existsSync(sessionsDir)) return;

    const entries = readdirSync(sessionsDir, { withFileTypes: true });
    let count = 0;

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const metaPath = this.directoryService.dataDir(
        'sessions',
        entry.name,
        'session.json',
      );
      if (!existsSync(metaPath)) continue;

      try {
        const raw = readFileSync(metaPath, 'utf-8');
        const parsed = JSON.parse(raw) as Session;

        const session: Session = {
          ...parsed,
          createdAt: new Date(parsed.createdAt),
          lastActivityAt: parsed.lastActivityAt
            ? new Date(parsed.lastActivityAt)
            : new Date(parsed.createdAt),
          status:
            parsed.status === SessionStatus.Running
              ? SessionStatus.Completed
              : parsed.status,
        };

        this.sessionsService.hydrateSession(session);
        count++;
      } catch (err) {
        this.logger.warn(
          `Skipping malformed session ${entry.name}: ${(err as Error).message}`,
        );
      }
    }

    this.logger.log(`Hydrated ${count} session(s) from disk`);
  }
}
