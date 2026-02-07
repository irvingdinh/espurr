import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';

import { SendMessageRequestDto } from '../../dtos';
import { SessionsService } from '../../services/sessions/sessions.service';

@Controller('/api/sessions')
export class MessageController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Post(':id/message')
  @HttpCode(HttpStatus.ACCEPTED)
  async invoke(@Param('id') id: string, @Body() dto: SendMessageRequestDto) {
    await this.sessionsService.sendMessage(id, dto.message);
  }
}
