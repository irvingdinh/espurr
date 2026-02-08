import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { NestApplication } from '@nestjs/core';
import request from 'supertest';

import { createTestApp, destroyTestApp, getTestDataDir } from '../../utils';

describe('Browse Controller — Integration', () => {
  let app: NestApplication;
  let fixtureDir: string;

  beforeAll(async () => {
    app = await createTestApp();

    // Create a fixture directory with known contents
    fixtureDir = join(getTestDataDir(), 'browse-fixture');
    mkdirSync(fixtureDir, { recursive: true });
    mkdirSync(join(fixtureDir, 'dir-alpha'));
    mkdirSync(join(fixtureDir, 'dir-beta'));
    mkdirSync(join(fixtureDir, '.hidden-dir'));
    writeFileSync(join(fixtureDir, 'file-one.txt'), 'hello');
    writeFileSync(join(fixtureDir, 'file-two.ts'), 'world');
    writeFileSync(join(fixtureDir, '.hidden-file'), 'secret');
  });

  afterAll(async () => {
    await destroyTestApp(app);
  });

  it('returns home directory contents when no path provided', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    // Every entry should be an absolute path under homedir
    for (const entry of res.body) {
      expect(typeof entry).toBe('string');
      expect(entry.startsWith(homedir())).toBe(true);
    }
  });

  it('returns all entries (files and directories) by default', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir })
      .expect(200);

    expect(res.body).toEqual(
      expect.arrayContaining([
        join(fixtureDir, '.hidden-dir'),
        join(fixtureDir, '.hidden-file'),
        join(fixtureDir, 'dir-alpha'),
        join(fixtureDir, 'dir-beta'),
        join(fixtureDir, 'file-one.txt'),
        join(fixtureDir, 'file-two.ts'),
      ]),
    );
    expect(res.body).toHaveLength(6);
  });

  it('filters by type=directory', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir, type: 'directory' })
      .expect(200);

    expect(res.body).toEqual(
      expect.arrayContaining([
        join(fixtureDir, '.hidden-dir'),
        join(fixtureDir, 'dir-alpha'),
        join(fixtureDir, 'dir-beta'),
      ]),
    );
    expect(res.body).toHaveLength(3);
  });

  it('filters by type=file', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir, type: 'file' })
      .expect(200);

    expect(res.body).toEqual(
      expect.arrayContaining([
        join(fixtureDir, '.hidden-file'),
        join(fixtureDir, 'file-one.txt'),
        join(fixtureDir, 'file-two.ts'),
      ]),
    );
    expect(res.body).toHaveLength(3);
  });

  it('includes hidden entries', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir })
      .expect(200);

    expect(res.body).toContain(join(fixtureDir, '.hidden-dir'));
    expect(res.body).toContain(join(fixtureDir, '.hidden-file'));
  });

  it('returns sorted results', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir })
      .expect(200);

    const sorted = [...res.body].sort();
    expect(res.body).toEqual(sorted);
  });

  it('returns 400 for non-absolute path', async () => {
    await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: 'relative/path' })
      .expect(400);
  });

  it('returns 404 for non-existent path', async () => {
    await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: '/nonexistent/path/that/does/not/exist' })
      .expect(404);
  });

  it('returns 400 for invalid type', async () => {
    await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: fixtureDir, type: 'invalid' })
      .expect(400);
  });

  it('returns empty array for empty directory', async () => {
    const emptyDir = join(getTestDataDir(), 'browse-empty');
    mkdirSync(emptyDir, { recursive: true });

    const res = await request(app.getHttpServer())
      .get('/api/filesystem/browse')
      .query({ path: emptyDir })
      .expect(200);

    expect(res.body).toEqual([]);
  });
});
