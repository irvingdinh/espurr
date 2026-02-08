import { Controller, Get } from '@nestjs/common';

import { CliRegistryService } from '../../services/clis/cli-registry.service';

@Controller('/api/clis')
export class IndexController {
  constructor(private readonly cliRegistryService: CliRegistryService) {}

  @Get()
  invoke() {
    return this.cliRegistryService.listAvailable();
  }
}
