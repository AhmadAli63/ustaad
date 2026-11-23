import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { prepareAnamImage } from '../src/services/anam.js';

describe('prepareAnamImage', () => {
  it('produces a 1152×1152 JPEG under 4.5 MB from a portrait photo', async () => {
    const portrait = await sharp({ create: { width: 900, height: 1400, channels: 3, background: '#a0a' } }).jpeg().toBuffer();
    const out = await prepareAnamImage(portrait);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ width: 1152, height: 1152, format: 'jpeg' });
    expect(out.length).toBeLessThan(4.5 * 1024 * 1024);
  });
});
