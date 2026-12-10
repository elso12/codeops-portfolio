import { BadRequestException } from '@nestjs/common';
import {
  assertValidImageBuffer,
  detectImageMagicBytes,
} from './magic-bytes.util';

describe('magic-bytes.util', () => {
  it('detects valid JPEG magic bytes', () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    expect(detectImageMagicBytes(jpeg)).toBe('image/jpeg');
    expect(assertValidImageBuffer(jpeg, 'image/jpeg')).toBe('image/jpeg');
  });

  it('detects valid PNG magic bytes', () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(detectImageMagicBytes(png)).toBe('image/png');
  });

  it('detects valid WebP magic bytes', () => {
    const webp = Buffer.from('RIFF1234WEBP', 'ascii');
    expect(detectImageMagicBytes(webp)).toBe('image/webp');
  });

  it('rejects spoofed MIME type when magic bytes differ', () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(() => assertValidImageBuffer(png, 'image/jpeg')).toThrow(
      BadRequestException,
    );
  });

  it('rejects non-image executable/text payloads', () => {
    const text = Buffer.from('#!/bin/sh\necho pwned', 'ascii');
    expect(() => assertValidImageBuffer(text, 'image/png')).toThrow(
      BadRequestException,
    );
  });
});
