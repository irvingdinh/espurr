import type { CliType } from '../types/cli.type';
import type { SessionStatus } from '../types/session.type';

export class SessionResponseDto {
  id: string;
  status: SessionStatus;
  cliType: CliType;
  workingDirectory: string;
  cliId: string | null;
  firstMessage: string;
  createdAt: Date;
  lastActivityAt: Date;
}
