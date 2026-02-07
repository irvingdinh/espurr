import { writeFileSync } from 'node:fs';

import { Injectable, Logger } from '@nestjs/common';
import { nanoid } from 'nanoid';

import { DirectoryService } from '../../../core/services';
import type { CliProcess, CliType } from '../../types/cli.type';
import type { Session } from '../../types/session.type';
import { SessionStatus } from '../../types/session.type';
import { readLines } from '../../utils/cli.util';
import { ClaudeService } from '../clis/claude.service';
import type { CliService } from '../clis/cli.service';
import { CodexService } from '../clis/codex.service';
import { SessionHistoryService } from './session-history.service';

interface SessionEntry extends Session {
  process: CliProcess | null;
}

@Injectable()
export class SessionManagerService {
  private readonly logger = new Logger(SessionManagerService.name);
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly cliMap: Map<CliType, CliService>;

  constructor(
    private readonly directoryService: DirectoryService,
    private readonly sessionHistoryService: SessionHistoryService,
    private readonly claudeService: ClaudeService,
    private readonly codexService: CodexService,
  ) {
    this.cliMap = new Map<CliType, CliService>([
      ['claude', this.claudeService],
      ['codex', this.codexService],
    ]);
  }

  /**
   * Create a new session. Spawns the first CLI turn, extracts the
   * CLI-native session ID from the init event, and registers the
   * session in the in-memory registry. Writes session.json and
   * starts recording stdout to history.jsonl.
   */
  async createSession(
    cliType: CliType,
    workingDirectory: string,
    message: string,
  ): Promise<Session> {
    const id = nanoid();
    const cli = this.cliMap.get(cliType);
    if (!cli) {
      throw new Error(`Unsupported CLI type: ${cliType}`);
    }

    const entry: SessionEntry = {
      id,
      status: SessionStatus.Running,
      workingDirectory,
      cliType,
      cliId: null,
      firstMessage: message,
      createdAt: new Date(),
      process: null,
    };
    this.sessions.set(id, entry);

    const proc = cli.spawn({ cliType, cwd: workingDirectory, message });
    entry.process = proc;

    this.pipeStderr(id, proc);
    this.sessionHistoryService.teeProcess(id, proc);

    entry.cliId = await this.awaitCliId(cli, proc);

    this.writeSessionMeta(entry);
    this.watchExit(id, proc);

    return this.toSession(entry);
  }

  /**
   * Send a follow-up message to an existing session. Kills any
   * still-running process, then spawns a new CLI turn with
   * --resume using the stored CLI-native ID.
   */
  async sendMessage(id: string, message: string): Promise<CliProcess> {
    const entry = this.sessions.get(id);
    if (!entry) {
      throw new Error(`Session not found: ${id}`);
    }
    if (!entry.cliId) {
      throw new Error(`Session ${id} has no CLI ID yet`);
    }

    // Kill existing process if still running
    if (entry.process) {
      entry.process.kill();
      await entry.process.exited;
    }

    const cli = this.cliMap.get(entry.cliType)!;
    const proc = cli.spawn({
      cliType: entry.cliType,
      cwd: entry.workingDirectory,
      message,
      resume: entry.cliId,
    });

    entry.process = proc;
    entry.status = SessionStatus.Running;

    this.pipeStderr(id, proc);
    this.sessionHistoryService.teeProcess(id, proc);
    this.watchExit(id, proc);

    return proc;
  }

  /**
   * Force-stop a session. Kills the CLI process if running and
   * marks the session as completed.
   */
  async stopSession(id: string): Promise<void> {
    const entry = this.sessions.get(id);
    if (!entry) {
      throw new Error(`Session not found: ${id}`);
    }

    if (entry.process) {
      entry.process.kill();
      await entry.process.exited;
    }

    entry.status = SessionStatus.Completed;
    entry.process = null;
    this.writeSessionMeta(entry);
  }

  /** Look up a session by Espurr session ID. Returns null if not found. */
  getSession(id: string): Session | null {
    const entry = this.sessions.get(id);
    if (!entry) return null;
    return this.toSession(entry);
  }

  /** Return all sessions in the registry. */
  listSessions(): Session[] {
    return [...this.sessions.values()].map((e) => this.toSession(e));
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

  /** Write session metadata to session.json. */
  private writeSessionMeta(entry: SessionEntry): void {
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
  private watchExit(sessionId: string, proc: CliProcess): void {
    void proc.exited.then((code) => {
      const entry = this.sessions.get(sessionId);
      if (!entry || entry.process !== proc) return;

      if (entry.status === SessionStatus.Completed) return;

      entry.status =
        code === 0 || code === null ? SessionStatus.Idle : SessionStatus.Error;
      entry.process = null;
      this.writeSessionMeta(entry);
    });
  }

  /** Strip the internal process ref and return a plain Session. */
  private toSession(entry: SessionEntry): Session {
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
}
