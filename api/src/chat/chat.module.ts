import { Module } from '@nestjs/common';

import { CoreModule } from '../core/core.module';
import { controllers } from './controllers';
import { processors } from './processors';
import { services } from './services';
import { ClaudeService } from './services/clis/claude.service';
import { CLI_SERVICES } from './services/clis/cli-registry.service';
import { CodexService } from './services/clis/codex.service';

@Module({
  imports: [CoreModule],
  controllers: [...controllers],
  providers: [
    ...processors,
    ...services,
    {
      provide: CLI_SERVICES,
      useFactory: (claude: ClaudeService, codex: CodexService) => [
        claude,
        codex,
      ],
      inject: [ClaudeService, CodexService],
    },
  ],
})
export class ChatModule {}
