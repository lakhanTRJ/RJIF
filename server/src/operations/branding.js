import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { config } from '../config.js';
import { fail, json } from './transactions.js';
import { eventDateKey } from './policy.js';
const referenceRoot = fileURLToPath(new URL('../../../client/public/reference/', import.meta.url));
export function brandingLogoUrl(edition) {
  const configured = json(edition.branding)?.logo_url;
  if (configured) return configured;
  return edition.forum === 'india' && eventDateKey(edition.starts_at, edition.timezone).startsWith('2027-')
    ? '/reference/2027/india-forum-pass-logo.png'
    : null;
}
export function logoFile(value) {
  if (!value) return null;
  if (
    typeof value !== 'string' ||
    value.length > 500 ||
    !/^(?:\/reference\/[a-zA-Z0-9_ ./-]+|\/media\/[a-zA-Z0-9_.-]+)\.(?:png|jpg|jpeg|webp)$/.test(value) ||
    value.split('/').some((part) => part === '..' || part === '.') ||
    value.includes('\\')
  )
    fail(422, 'Choose a PNG, JPEG or WebP logo from the existing reference or media library.');
  const isMedia = value.startsWith('/media/'),
    root = isMedia ? path.resolve(config.uploadDir) : path.resolve(referenceRoot),
    file = path.resolve(root, value.slice(isMedia ? 7 : 11));
  if (!file.startsWith(root + path.sep)) fail(422, 'Invalid event logo path.');
  return file;
}
export async function logoBuffer(value) {
  const file = logoFile(value);
  if (!file) return null;
  try {
    const buffer = await fs.readFile(file);
    if (buffer.length > 12 * 1024 * 1024) throw new Error();
    return await sharp(buffer, { limitInputPixels: 24000000, failOn: 'warning' })
      .resize({ width: 1000, height: 500, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    fail(422, 'The event logo cannot be opened. Choose a valid uploaded image.');
  }
}
