import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 0 } });

export function createImageUpload(config) {
  return [upload.single('image'), async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Selecione uma imagem JPEG, PNG ou WebP.' });
      const image = sharp(req.file.buffer, { limitInputPixels: 24_000_000, failOn: 'warning', animated: false });
      const metadata = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(metadata.format) || !metadata.width || !metadata.height || metadata.width > 8000 || metadata.height > 8000 || (metadata.pages || 1) !== 1) {
        return res.status(400).json({ error: 'Arquivo inválido. Use JPEG, PNG ou WebP de até 8.000 pixels e 24 megapixels.' });
      }
      // A recodificação remove metadados e impede que o arquivo original seja servido.
      const result = await image.rotate().resize({ width: 1600, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      await mkdir(config.uploadsPath, { recursive: true });
      const filename = `${randomUUID()}.webp`;
      await writeFile(path.join(config.uploadsPath, filename), result, { flag: 'wx', mode: 0o600 });
      res.status(201).json({ url: `/media/${filename}` });
    } catch (error) {
      if (error.message?.includes('Input') || error.message?.includes('pixel') || error.message?.includes('unsupported')) {
        return res.status(400).json({ error: 'Não foi possível processar a imagem. Verifique o formato e as dimensões.' });
      }
      next(error);
    }
  }];
}
