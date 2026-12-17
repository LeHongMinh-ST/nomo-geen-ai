import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class LocalMediaStorage {
  constructor(private readonly config: ConfigService) {}

  root(): string {
    return resolve(this.config.get<string>('MEDIA_DIR') ?? './storage/media');
  }

  async save(storageKey: string, data: Buffer): Promise<void> {
    const path = this.resolveKey(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }

  read(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveKey(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    await rm(this.resolveKey(storageKey), { force: true });
  }

  private resolveKey(storageKey: string): string {
    const root = this.root();
    const path = resolve(join(root, storageKey));
    if (!path.startsWith(root)) {
      throw new Error('Invalid media storage key');
    }
    return path;
  }
}
