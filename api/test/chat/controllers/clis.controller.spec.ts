import { NestApplication } from '@nestjs/core';
import request from 'supertest';

import { CliType } from '../../../src/chat';
import { CliRegistryService } from '../../../src/chat/services/clis/cli-registry.service';
import { createTestApp, destroyTestApp } from '../../utils';

describe('CLI Controllers — Integration', () => {
  let app: NestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await destroyTestApp(app);
  });

  it('GET /api/clis returns availability + version', async () => {
    const res = await request(app.getHttpServer()).get('/api/clis').expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(Object.values(CliType).length);

    for (const cli of res.body as unknown[]) {
      const item = cli as {
        type: string;
        available: boolean;
        version: string | null;
      };
      expect(Object.values(CliType)).toContain(item.type);
      expect(typeof item.available).toBe('boolean');
      if (item.available) {
        expect(typeof item.version).toBe('string');
        expect(item.version?.length).toBeGreaterThan(0);
      } else {
        expect(item.version).toBeNull();
      }
    }
  });

  it('POST /api/sessions returns 400 when requested CLI is unavailable', async () => {
    const registry = app.get(CliRegistryService);
    const spy = jest
      .spyOn(registry, 'isAvailable')
      .mockImplementation((type) => type !== CliType.Codex);

    await request(app.getHttpServer())
      .post('/api/sessions')
      .send({ cliType: CliType.Codex, workingDirectory: '/tmp' })
      .expect(400)
      .expect(({ body }) => {
        expect(body.message).toBe('CLI not available: codex');
      });

    spy.mockRestore();
  });
});
