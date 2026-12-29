import sharp from 'sharp';
import { operationError } from './policy.js';
import { detectMediaMime } from '../mediaValidation.js';
export async function normalisePhotograph(file) {
  try {
    if (
      !file ||
      file.buffer.length > 3 * 1024 * 1024 ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ||
      detectMediaMime(file.buffer) !== file.mimetype
    )
      throw new Error();
    const image = sharp(file.buffer, { limitInputPixels: 24000000, failOn: 'warning' }),
      metadata = await image.metadata();
    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width > 6000 ||
      metadata.height > 6000 ||
      (metadata.pages || 1) > 1
    )
      throw new Error();
    const buffer = await image
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
    return { buffer, mimetype: 'image/jpeg', size: buffer.length };
  } catch {
    throw operationError(422, 'Upload a decodable JPEG, PNG or WebP photo up to 3 MB and 24 megapixels.');
  }
}
export async function photoForPdf(buffer) {
  if (!buffer) return null;
  return sharp(buffer, { limitInputPixels: 24000000, failOn: 'warning' })
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
}
