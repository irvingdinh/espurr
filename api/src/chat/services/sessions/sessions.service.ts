import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { nanoid } from 'nanoid';

import type { CliType } from '../../types/cli.type';
import type { Session, SessionEntry } from '../../types/session.type';
import { SessionStatus } from '../../types/session.type';
import { CliRegistryService } from '../clis/cli-registry.service';
import { SessionService } from './session.service';
import { SessionEmitterService } from './session-emitter.service';

/**
 * Manages the collection of sessions. Owns the in-memory session
 * registry and delegates single-session lifecycle to SessionService.
 */
@Injectable()
export class SessionsService {
  private readonly sessions = new Map<string, SessionEntry>();

  constructor(
    private readonly sessionService: SessionService,
    private readonly cliRegistryService: CliRegistryService,
    private readonly sessionEmitter: SessionEmitterService,
  ) {}

  /**
   * Create a new session (metadata only). No CLI process is spawned.
   * Writes session.json and returns the session with status idle.
   */
  createSession(cliType: CliType, workingDirectory: string): Session {
    const id = nanoid();
    const cli = this.cliRegistryService.getByType(cliType);
    if (!cli) {
      throw new BadRequestException(`Unsupported CLI type: ${cliType}`);
    }
    if (!this.cliRegistryService.isAvailable(cliType)) {
      throw new BadRequestException(`CLI not available: ${cliType}`);
    }

    const now = new Date();
    const entry: SessionEntry = {
      id,
      status: SessionStatus.Idle,
      workingDirectory,
      cliType,
      cliId: null,
      firstMessage: '',
      createdAt: now,
      lastActivityAt: now,
      process: null,
    };
    this.sessions.set(id, entry);

    this.sessionService.writeSessionMeta(entry);

    return this.sessionService.toSession(entry);
  }

  /**
   * Send a message to a session. On first message (no cliId),
   * spawns a fresh CLI process. On follow-up (has cliId),
   * respawns with --resume.
   */
  async sendMessage(id: string, message: string): Promise<void> {
    const entry = this.sessions.get(id);
    if (!entry) {
      throw new NotFoundException(`Session not found: ${id}`);
    }

    if (entry.status === SessionStatus.Running) {
      throw new BadRequestException(
        'Session is busy — wait for the current turn to finish',
      );
    }

    const cli = this.cliRegistryService.getByType(entry.cliType)!;
    entry.status = SessionStatus.Running;
    entry.lastActivityAt = new Date();

    this.sessionEmitter.emitStatusUpdated(id, SessionStatus.Running);
    this.sessionEmitter.emitStdin(id, message);

    if (!entry.cliId) {
      entry.firstMessage = message;
      await this.sessionService.spawn(entry, cli, message);
    } else {
      await this.sessionService.sendMessage(entry, cli, message);
    }
  }

  /**
   * Force-stop a session. Kills the CLI process if running and
   * marks the session as completed.
   */
  async stopSession(id: string): Promise<void> {
    const entry = this.sessions.get(id);
    if (!entry) {
      throw new NotFoundException(`Session not found: ${id}`);
    }
    await this.sessionService.stop(entry);
  }

  /** Look up a session by Espurr session ID. Returns null if not found. */
  getSession(id: string): Session | null {
    const entry = this.sessions.get(id);
    if (!entry) return null;
    return this.sessionService.toSession(entry);
  }

  /**
   * Hydrate a session from disk into the in-memory registry.
   * Used at boot time — does not write back to disk.
   */
  hydrateSession(session: Session): void {
    if (this.sessions.has(session.id)) return;

    const entry: SessionEntry = {
      ...session,
      process: null,
    };
    this.sessions.set(session.id, entry);
  }

  /** Return all sessions in the registry. */
  listSessions(): Session[] {
    return [...this.sessions.values()].map((e) =>
      this.sessionService.toSession(e),
    );
  }
}
