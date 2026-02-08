import { Controller, Get, Query } from '@nestjs/common';

import { BrowseRequestDto } from '../../dtos';
import { BrowseService } from '../../services/browse.service';

@Controller('/api/filesystem')
export class IndexController {
  constructor(private readonly browseService: BrowseService) {}

  @Get('browse')
  invoke(@Query() dto: BrowseRequestDto) {
    return this.browseService.browse(dto.path, dto.type);
  }
}
