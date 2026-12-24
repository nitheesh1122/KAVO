import { batchRowsQuerySchema, type ConfirmMappingRequest } from '@kavo/shared';

import { AppError } from '../errors.js';
import type { UploadService } from '../services/upload.js';
import { handle, idParam, userIdOf } from './http.js';

export function createUploadsController(uploads: UploadService) {
  return {
    create: handle(async (req, res) => {
      if (!req.file) {
        throw new AppError('UPLOAD_INVALID_TYPE', 400, 'Choose a .csv file to upload');
      }
      const batch = await uploads.createBatch(userIdOf(req), req.file);
      res.status(202).json({ data: { batchId: batch.id, status: batch.status } });
    }),

    list: handle(async (req, res) => {
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const page = await uploads.list(userIdOf(req), cursor);
      res.json({ data: page.items, meta: { nextCursor: page.nextCursor } });
    }),

    get: handle(async (req, res) => {
      res.json({ data: await uploads.get(userIdOf(req), idParam(req)) });
    }),

    rows: handle(async (req, res) => {
      const query = batchRowsQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError('VALIDATION_FAILED', 400, 'Limit must be between 1 and 50');
      }
      res.json({ data: await uploads.rows(userIdOf(req), idParam(req), query.data.limit) });
    }),

    confirmMapping: handle(async (req, res) => {
      const batch = await uploads.confirmMapping(
        userIdOf(req),
        idParam(req),
        req.body as ConfirmMappingRequest,
      );
      res.status(202).json({ data: { batchId: batch.id, status: batch.status } });
    }),
  };
}
