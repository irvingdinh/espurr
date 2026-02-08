import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { BrowseType } from '../dtos';

@Injectable()
export class BrowseService {
  async browse(path?: string, type?: BrowseType): Promise<string[]> {
    const resolved = path || homedir();

    if (!isAbsolute(resolved)) {
      throw new BadRequestException('Path must be absolute');
    }

    let entries;
    try {
      entries = await readdir(resolved, { withFileTypes: true });
    } catch {
      throw new NotFoundException('Path does not exist or is not a directory');
    }

    const results: string[] = [];
    const filter = type || BrowseType.All;

    for (const entry of entries) {
      if (filter === BrowseType.Directory && !entry.isDirectory()) continue;
      if (filter === BrowseType.File && !entry.isFile()) continue;
      results.push(join(resolved, entry.name as string));
    }

    results.sort();
    return results;
  }
}
