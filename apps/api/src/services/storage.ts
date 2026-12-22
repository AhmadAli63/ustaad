import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { configured, env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

/**
 * File storage. Cloudinary when configured; otherwise a local-disk fallback (dev only, files under `.uploads/`)
 * so the upload → ingest → moderation flow works without keys. Public assets (teacher photos for LemonSlice)
 * require Cloudinary because LemonSlice must fetch them from a public URL.
 */
export type StoredFile = { url: string; publicId: string; resourceType: string; bytes: number; pages?: number };
export type Visibility = 'public' | 'private';

const LOCAL_DIR = path.resolve(process.env.UPLOAD_DIR ?? '.uploads');
const LOCAL_PREFIX = 'local:';

let cloudinaryReady = false;
function cdn() {
  if (!cloudinaryReady) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    cloudinaryReady = true;
  }
  return cloudinary;
}

export const storageMode = () => (configured().cloudinary ? 'cloudinary' : 'local');

export async function putFile(
  buffer: Buffer,
  opts: { folder: string; filename: string; mimeType: string; visibility: Visibility },
): Promise<StoredFile> {
  if (configured().cloudinary) {
    const resourceType = opts.mimeType.startsWith('image/')
      ? 'image'
      : opts.mimeType.startsWith('audio/') || opts.mimeType.startsWith('video/')
        ? 'video'
        : 'raw';
    const res = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cdn().uploader.upload_stream(
        {
          folder: `ustaad/${opts.folder}`,
          resource_type: resourceType,
          type: opts.visibility === 'public' ? 'upload' : 'authenticated',
          use_filename: false,
          unique_filename: true,
          // raw files keep their extension in the public id so downloads have the right type
          ...(resourceType === 'raw' ? { public_id: `${crypto.randomUUID()}${path.extname(opts.filename)}` } : {}),
        },
        (err, result) => (err || !result ? reject(err ?? new Error('Upload failed')) : resolve(result)),
      );
      stream.end(buffer);
    });
    return {
      url: res.secure_url,
      publicId: res.public_id,
      resourceType,
      bytes: res.bytes,
      pages: res.pages,
    };
  }

  if (opts.visibility === 'public') throw notConfigured('cloudinary');
  if (env.NODE_ENV === 'production') throw notConfigured('cloudinary');
  const id = `${crypto.randomUUID()}${path.extname(opts.filename) || ''}`;
  const dir = path.join(LOCAL_DIR, opts.folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, id), buffer);
  logger.warn('Cloudinary not configured: stored file on local disk (dev fallback)');
  return { url: '', publicId: `${LOCAL_PREFIX}${opts.folder}/${id}`, resourceType: 'raw', bytes: buffer.length };
}

/** Download a stored file's bytes (used by ingestion and voice cloning). */
export async function getFileBuffer(publicId: string, resourceType = 'raw', fallbackUrl?: string): Promise<Buffer> {
  if (publicId.startsWith(LOCAL_PREFIX)) {
    const rel = publicId.slice(LOCAL_PREFIX.length);
    const full = path.resolve(LOCAL_DIR, rel);
    if (!full.startsWith(LOCAL_DIR)) throw new Error('Invalid local path');
    return fs.readFile(full);
  }
  const url = signedUrl(publicId, resourceType, 600) ?? fallbackUrl;
  if (!url) throw new Error('No URL for file');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Short-lived signed URL for a private asset; null for local files (served via the API instead). */
export function signedUrl(publicId: string, resourceType = 'raw', ttlSeconds = 300): string | null {
  if (publicId.startsWith(LOCAL_PREFIX) || !configured().cloudinary) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  // Free Cloudinary accounts refuse to deliver PDF/ZIP through CDN links ("deny or ACL failure", 401).
  // The signed API download link is not affected, so raw files (PDFs, docs) go through it.
  if (resourceType === 'raw') {
    return cdn().utils.private_download_url(publicId, '', { resource_type: 'raw', type: 'authenticated', expires_at: expiresAt });
  }
  return cdn().url(publicId, {
    resource_type: resourceType,
    type: 'authenticated',
    sign_url: true,
    secure: true,
    expires_at: expiresAt,
  });
}

export async function deleteFile(publicId: string | undefined | null, resourceType = 'raw', visibility: Visibility = 'private') {
  if (!publicId) return;
  try {
    if (publicId.startsWith(LOCAL_PREFIX)) {
      const full = path.resolve(LOCAL_DIR, publicId.slice(LOCAL_PREFIX.length));
      if (full.startsWith(LOCAL_DIR)) await fs.rm(full, { force: true });
      return;
    }
    if (!configured().cloudinary) return;
    await cdn().uploader.destroy(publicId, {
      resource_type: resourceType,
      type: visibility === 'public' ? 'upload' : 'authenticated',
      invalidate: true,
    });
  } catch (err) {
    logger.error({ err, publicId }, 'Failed to delete stored file');
    throw err;
  }
}
