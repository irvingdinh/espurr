# API Implementation Guide

This document describes the implementation patterns and conventions used in the API codebase. Follow these patterns when adding new code.

## Testing

- **Unit tests:** `pnpm run test` (runs tests in `src/`)
- **Integration tests:** `pnpm run test:e2e` (runs tests in `test/`). Always use this command to run integration tests — it invokes real CLI processes and may take several minutes. Cost and duration are acceptable.
- When verifying changes, always run `pnpm run test:e2e` to ensure nothing is broken.

## Module Structure

Each feature lives in its own NestJS module under `src/`. Module directories use **singular** names (e.g., `src/chat/`, `src/event/`), while subfolders within a module use **plural** names (e.g., `controllers/`, `services/`, `processors/`). Current modules:

- `CoreModule` — shared infrastructure (config, event emitter, directory service)
- `ChatModule` — session management, CLI orchestration, per-session SSE
- `EventModule` — global SSE stream

Modules import barrel arrays and spread them into `@Module()` metadata:

```typescript
import { controllers } from './controllers';
import { services } from './services';

@Module({
  imports: [CoreModule],
  controllers: [...controllers],
  providers: [...services],
})
export class FeatureModule {}
```

## Barrel Exports (index.ts)

Every folder containing controllers, services, or processors has an `index.ts` that exports a named array. Modules consume these arrays — never import individual classes directly into the module.

### Subfolder barrel

```typescript
// controllers/sessions/index.ts
import { CreateController } from './create.controller';
import { IndexController } from './index.controller';

export const sessionsControllers = [CreateController, IndexController];
```

### Parent barrel (combines subfolders)

```typescript
// controllers/index.ts
import { sessionsControllers } from './sessions';

export const controllers = [...sessionsControllers];
```

### Naming convention

| Scope | Export name | Example |
|-------|-----------|---------|
| Subfolder | `<domain><Type>` | `sessionsControllers`, `cliServices`, `sessionServices` |
| Parent | `<type>` | `controllers`, `services`, `processors` |

### Adding a new service or controller

1. Create the file in the appropriate subfolder.
2. Add it to that subfolder's `index.ts` array.
3. Done — no changes needed in the module file.

## Controllers: One Action Per Controller

Each controller class handles exactly one HTTP action with a single method named `invoke()`.

```typescript
@Controller('/api/sessions')
export class CreateController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  invoke(@Body() dto: CreateSessionRequestDto) {
    return this.sessionsService.createSession(dto.cliType, dto.workingDirectory);
  }
}
```

- Class name: `<Action>Controller` (e.g., `CreateController`, `MessageController`, `StopController`)
- `IndexController` for listing/GET endpoints
- Route path on `@Controller()`, HTTP method on `invoke()`

### SSE endpoints

SSE controllers inject `EventEmitter2` directly, use `@Res()` for raw response control, and clean up listeners on `close`:

```typescript
@Get()
invoke(@Res() res: Response) {
  res.setHeader('Content-Type', 'text/event-stream');
  // ... set up listeners
  res.on('close', () => { /* remove listeners */ });
}
```

## Services

### File and class naming

File name and class name must match: `session-emitter.service.ts` → `SessionEmitterService`.

### Event emitter wrapper

`SessionEmitterService` centralizes all event emissions. Services use this instead of injecting `EventEmitter2` directly:

```typescript
this.sessionEmitter.emitStatusUpdated(id, SessionStatus.Running);
this.sessionEmitter.emitStdin(id, message);
```

### Custom injection tokens

For dynamic provider arrays, use a string token with `useFactory`:

```typescript
// Definition
export const CLI_SERVICES = 'CLI_SERVICES';

// Module registration
{
  provide: CLI_SERVICES,
  useFactory: (claude: ClaudeService, codex: CodexService) => [claude, codex],
  inject: [ClaudeService, CodexService],
}

// Consumer
constructor(@Inject(CLI_SERVICES) private readonly services: CliService[]) {}
```

## Processors

Event listeners that react to internal events. Use `@OnEvent()` decorator with `handle<Event>()` method names:

```typescript
@Injectable()
export class HistoryProcessor {
  @OnEvent(SessionEvents.STDIN)
  handleStdin(event: SessionStdinEvent): void { /* ... */ }
}
```

## Events

### Constants

Exported as a `const` object with `as const`:

```typescript
export const SessionEvents = {
  STDIN: 'session.stdin',
  STDOUT: 'session.stdout',
  STATUS_UPDATED: 'session.status_updated',
} as const;
```

### Payloads

Class-based with constructor parameter properties:

```typescript
export class SessionStdinEvent {
  constructor(
    public readonly sessionId: string,
    public readonly message: string,
  ) {}
}
```

## Types

Use const object + type extraction pattern (not enums):

```typescript
export const SessionStatus = {
  Running: 'running',
  Idle: 'idle',
} as const;

export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];
```

## Cross-Module Imports

Each module exposes a public API via its root `index.ts`. Other modules import from the barrel, not internal paths:

```typescript
// Good — uses chat module's public API
import { SessionEvents, type SessionStatusUpdatedEvent } from '../../chat';

// Bad — reaches into internal paths
import { SessionEvents } from '../../chat/events/constants';
```

## Import Ordering

Enforced by `eslint-plugin-simple-import-sort` (errors, not warnings). Groups:

1. Node built-ins (`node:fs`, `node:path`)
2. _(blank line)_
3. External packages (`@nestjs/common`, `nanoid`)
4. _(blank line)_
5. Internal relative imports (by path depth, then alphabetical)

Type-only imports use `import type { ... }` or inline `type` keyword.

## Module Configuration

Pre-configured modules are exported as lowercase instances:

```typescript
// modules/config.module.ts
export const configModule = ConfigModule.forRoot({ isGlobal: true, load: [config] });

// modules/index.ts
export const modules = [configModule, eventEmitterModule];
```
