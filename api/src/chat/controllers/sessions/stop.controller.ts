import { Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';

import { SessionsService } from '../../services/sessions/sessions.service';

@Controller('/api/sessions')
export class StopController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post(':id/stop')
  @HttpCode(HttpStatus.OK)
  async invoke(@Param('id') id: string) {
    await this.sessionsService.stopSession(id);
  }
}
