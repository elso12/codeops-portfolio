import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import { StorageProvider } from './storage-provider.interface';

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(config: ConfigService) {
    const dir = config.get<string>('UPLOAD_LOCAL_DIR') ?? 'uploads';
    this.baseDir = path.resolve(process.cwd(), dir);
  }

  private resolveSafePath(key: string): string {
    const normalized = key.replace(/^\/+/, '');
    const target = path.resolve(this.baseDir, normalized);
    if (
      !target.startsWith(this.baseDir + path.sep) &&
      target !== this.baseDir
    ) {
      throw new Error('Invalid storage key path traversal');
    }
    return target;
  }

  async putObject(key: string, body: Buffer): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
  }

  async getObject(key: string): Promise<Buffer> {
    const target = this.resolveSafePath(key);
    try {
      return await fs.readFile(target);
    } catch {
      throw new NotFoundException(`Stored object not found: ${key}`);
    }
  }

  async deleteObject(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.rm(target, { force: true });
  }
}
