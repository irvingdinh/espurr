import { Controller, Get } from '@nestjs/common';

import { SessionsService } from '../../services/sessions/sessions.service';

@Controller('/api/sessions')
export class IndexController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Get()
  invoke() {
    return this.sessionsService.listSessions();
  }
}
