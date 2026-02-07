import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { DirectoryService } from '../../../core/services';
import { SessionEvents } from '../../events/constants';
import {
  SessionStatusUpdatedEvent,
  SessionStdoutEvent,
} from '../../events/payloads';
import type { CliProcess } from '../../types/cli.type';
import type { Session, SessionEntry } from '../../types/session.type';
import { SessionStatus } from '../../types/session.type';
import { readLines } from '../../utils/cli.util';
import type { CliService } from '../clis/cli.service';

/**
 * Manages a single session's process lifecycle: spawning, messaging,
 * stopping, stderr piping, history recording, and metadata persistence.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly directoryService: DirectoryService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Spawn the first CLI process for a session. Attaches stderr logging,
   * history tee-ing, extracts the CLI-native session ID from the init
   * event, writes metadata, and watches for process exit.
   */
  async spawn(
    entry: SessionEntry,
    cli: CliService,
    message: string,
  ): Promise<void> {
    const proc = cli.spawn({
      cliType: entry.cliType,
      cwd: entry.workingDirectory,
      message,
    });
    entry.process = proc;

    this.pipeStderr(entry.id, proc);
    this.emitOutput(entry.id, proc);

    entry.cliId = await this.awaitCliId(cli, proc);

    this.writeSessionMeta(entry);
    this.watchExit(entry);
  }

  /**
   * Send a follow-up message. Kills any existing process, then spawns
   * a new CLI turn with --resume using the stored CLI-native ID.
   */
  async sendMessage(
    entry: SessionEntry,
    cli: CliService,
    message: string,
  ): Promise<CliProcess> {
    if (entry.process) {
      entry.process.kill();
      await entry.process.exited;
    }

    const proc = cli.spawn({
      cliType: entry.cliType,
      cwd: entry.workingDirectory,
      message,
      resume: entry.cliId!,
    });

    entry.process = proc;
    entry.status = SessionStatus.Running;

    this.pipeStderr(entry.id, proc);
    this.emitOutput(entry.id, proc);
    this.watchExit(entry);

    return proc;
  }

  /**
   * Force-stop a session. Kills the CLI process if running and
   * marks the session as completed.
   */
  async stop(entry: SessionEntry): Promise<void> {
    if (entry.process) {
      entry.process.kill();
      await entry.process.exited;
    }

    entry.status = SessionStatus.Completed;
    entry.process = null;
    this.writeSessionMeta(entry);
    this.eventEmitter.emit(
      SessionEvents.STATUS_UPDATED,
      new SessionStatusUpdatedEvent(entry.id, SessionStatus.Completed),
    );
  }

  /** Strip the internal process ref and return a plain Session. */
  toSession(entry: SessionEntry): Session {
    return {
      id: entry.id,
      status: entry.status,
      workingDirectory: entry.workingDirectory,
      cliType: entry.cliType,
      cliId: entry.cliId,
      firstMessage: entry.firstMessage,
      createdAt: entry.createdAt,
    };
  }

  /**
   * Listen to the CLI process stdout for the init event and extract
   * the CLI-native session ID. Resolves null if the process exits
   * before emitting a recognizable init event.
   */
  private awaitCliId(
    cli: CliService,
    proc: CliProcess,
  ): Promise<string | null> {
    return new Promise((resolve) => {
      let resolved = false;

      readLines(proc.child, (line) => {
        if (resolved) return;
        try {
          const parsed = JSON.parse(line);
          const cliId = cli.extractId(parsed as Record<string, unknown>);
          if (cliId) {
            resolved = true;
            resolve(cliId);
          }
        } catch {
          // non-JSON line, skip
        }
      });

      void proc.exited.then(() => {
        if (!resolved) {
          resolved = true;
          resolve(null);
        }
      });
    });
  }

  /** Emit each stdout line as a session.stdout event. */
  private emitOutput(sessionId: string, proc: CliProcess): void {
    readLines(proc.child, (line) => {
      this.eventEmitter.emit(
        SessionEvents.STDOUT,
        new SessionStdoutEvent(sessionId, line),
      );
    });
  }

  /**
   * Read history.jsonl for a session. Returns an array of
   * `{ event, data }` entries suitable for SSE replay.
   */
  readHistory(id: string): { event: string; data: string }[] {
    const historyPath = this.directoryService.sessionHistoryPath(id);
    if (!existsSync(historyPath)) return [];

    const content = readFileSync(historyPath, 'utf-8');
    const lines = content.split('\n').filter((l) => l.length > 0);

    return lines.map((line) => {
      const event = line.startsWith('{"type":"user"')
        ? SessionEvents.STDIN
        : SessionEvents.STDOUT;
      return { event, data: line };
    });
  }

  /** Write session metadata to session.json. */
  writeSessionMeta(entry: SessionEntry): void {
    const metaPath = this.directoryService.sessionMetaPath(entry.id);
    const meta = this.toSession(entry);
    writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
  }

  /** Pipe CLI stderr to the NestJS logger. Not forwarded to clients. */
  private pipeStderr(sessionId: string, proc: CliProcess): void {
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) {
        this.logger.warn(`[${sessionId}] stderr: ${text}`);
      }
    });
  }

  /**
   * Watch for CLI process exit. Transitions status to idle (exit 0)
   * or error (non-zero). Skips if the session was already stopped
   * or a newer process replaced this one.
   */
  private watchExit(entry: SessionEntry): void {
    const proc = entry.process!;
    void proc.exited.then((code) => {
      if (entry.process !== proc) return;
      if (entry.status === SessionStatus.Completed) return;

      entry.status =
        code === 0 || code === null ? SessionStatus.Idle : SessionStatus.Error;
      entry.process = null;
      this.writeSessionMeta(entry);
      this.eventEmitter.emit(
        SessionEvents.STATUS_UPDATED,
        new SessionStatusUpdatedEvent(
          entry.id,
          entry.status,
          code ?? undefined,
        ),
      );
    });
  }
}
