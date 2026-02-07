import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';

import { CreateSessionRequestDto } from '../../dtos';
import { SessionsService } from '../../services/sessions/sessions.service';

@Controller('/api/sessions')
export class CreateController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  invoke(@Body() dto: CreateSessionRequestDto) {
    const session = this.sessionsService.createSession(
      dto.cliType,
      dto.workingDirectory,
    );
    return { id: session.id };
  }
}
