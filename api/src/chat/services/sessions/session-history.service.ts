import { appendFileSync } from 'node:fs';

import { Injectable } from '@nestjs/common';

import { DirectoryService } from '../../../core/services';
import type { CliProcess } from '../../types/cli.type';
import { readLines } from '../../utils/cli.util';

@Injectable()
export class SessionHistoryService {
  constructor(private readonly directoryService: DirectoryService) {}

  teeProcess(sessionId: string, proc: CliProcess): void {
    const historyPath = this.directoryService.sessionHistoryPath(sessionId);
    readLines(proc.child, (line) => {
      appendFileSync(historyPath, line + '\n');
    });
  }
}
