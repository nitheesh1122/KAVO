import { confirmMappingRequestSchema } from '@kavo/shared';
import { type RequestHandler, Router } from 'express';
import multer from 'multer';

import type { createUploadsController } from '../controllers/uploads.js';
import { AppError } from '../errors.js';
import { validateBody } from '../middleware/validate.js';

/** MIME types browsers and OSes report for .csv files; the content is checked anyway. */
const CSV_MIME_TYPES = new Set([
  'text/csv',
  'text/plain',
  'text/comma-separated-values',
  'application/csv',
  'application/vnd.ms-excel',
  'application/octet-stream',
  '',
]);

/**
 * Multipart handling (§9.4): memory storage only (no file ever reaches disk),
 * one file, size capped at UPLOAD_MAX_MB. Multer errors become API error codes.
 */
function singleCsv(maxBytes: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 4, parts: 6 },
    fileFilter: (_req, file, cb) => {
      cb(null, CSV_MIME_TYPES.has(file.mimetype.toLowerCase()));
    },
  }).single('file');

  return (req, res, next) => {
    upload(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError('UPLOAD_TOO_LARGE', 413, 'That file is too large'));
        return;
      }
      next(new AppError('UPLOAD_INVALID_TYPE', 400, 'Upload a single .csv file'));
    });
  };
}

export function uploadRoutes(
  controller: ReturnType<typeof createUploadsController>,
  requireAuth: RequestHandler,
  uploadLimiter: RequestHandler,
  maxBytes: number,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.post('/', uploadLimiter, singleCsv(maxBytes), controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  router.get('/:id/rows', controller.rows);
  router.post('/:id/mapping', validateBody(confirmMappingRequestSchema), controller.confirmMapping);
  return router;
}
