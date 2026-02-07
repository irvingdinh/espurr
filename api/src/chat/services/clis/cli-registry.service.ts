import { Inject, Injectable } from '@nestjs/common';

import type { CliType } from '../../types/cli.type';
import type { CliService } from './cli.service';

export const CLI_SERVICES = 'CLI_SERVICES';

@Injectable()
export class CliRegistryService {
  constructor(@Inject(CLI_SERVICES) private readonly services: CliService[]) {}

  getAll(): CliService[] {
    return this.services;
  }

  getByType(type: CliType): CliService | undefined {
    return this.services.find((service) => service.type === type);
  }
}
