import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';

import type { CliType } from '../../types/cli.type';
import type { CliService } from './cli.service';

export const CLI_SERVICES = 'CLI_SERVICES';

interface CliDetectionResult {
  available: boolean;
  version: string | null;
}

@Injectable()
export class CliRegistryService implements OnApplicationBootstrap {
  private readonly detections = new Map<CliType, CliDetectionResult>();

  constructor(@Inject(CLI_SERVICES) private readonly services: CliService[]) {}

  async onApplicationBootstrap(): Promise<void> {
    const results = await Promise.all(
      this.services.map(async (cli) => {
        const version = await cli.version();
        return {
          type: cli.type,
          result: { available: version !== null, version },
        };
      }),
    );

    for (const entry of results) {
      this.detections.set(entry.type, entry.result);
    }
  }

  getAll(): CliService[] {
    return this.services;
  }

  getByType(type: CliType): CliService | undefined {
    return this.services.find((service) => service.type === type);
  }

  isAvailable(type: CliType): boolean {
    return this.detections.get(type)?.available ?? false;
  }

  listAvailable() {
    return this.services.map((cli) => {
      const detected = this.detections.get(cli.type) ?? {
        available: false,
        version: null,
      };
      return {
        type: cli.type,
        available: detected.available,
        version: detected.version,
      };
    });
  }
}
