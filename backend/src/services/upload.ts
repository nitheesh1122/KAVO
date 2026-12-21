import {
  type BatchRowView,
  type ColumnMapping,
  columnMappingSchema,
  type ConfirmMappingRequest,
  type DateOrder,
  PRIVACY_NOTICE,
  type UploadBatchView,
} from '@kavo/shared';
import { isValidObjectId, mongo, Types } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { AppError } from '../errors.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { type BatchFailureCode, UploadBatch, type UploadBatchDoc } from '../models/UploadBatch.js';
import { UploadStaging } from '../models/UploadStaging.js';
import { User } from '../models/User.js';
import { detectDateOrder } from './ingest/dates.js';
import { decodeStatement } from './ingest/decode.js';
import { dedupeHash } from './ingest/dedupe.js';
import { INGEST_LIMITS } from './ingest/limits.js';
import { findLayout, mappingFor, STATEMENT_LAYOUTS } from './ingest/layouts.js';
import { ownMerchantKey } from './ingest/merchantKey.js';
import { normalizeRows } from './ingest/normalize.js';
import { headerFingerprint, parseStatement } from './ingest/parseCsv.js';
import { loadCategorizeContext } from './categorizeContext.js';
import { createDuplicateService } from './duplicates.js';
import type { DecisionLayer, DecisionStats } from './jev/decisionLayer.js';

export interface UploadedFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

type BatchDoc = UploadBatchDoc;

const notFound = () => new AppError('NOT_FOUND', 404, 'Upload not found');

/** Shared ownership guard: a foreign or malformed id is indistinguishable from a missing one (§9.2). */
async function ownedBatch(userId: string, batchId: string): Promise<BatchDoc> {
  if (!isValidObjectId(batchId)) throw notFound();
  const batch = await UploadBatch.findOne({ _id: batchId, userId });
  if (!batch) throw notFound();
  return batch;
}

function toView(batch: BatchDoc, preview?: string[][]): UploadBatchView {
  return {
    id: String(batch._id),
    filename: batch.filename,
    fileSize: batch.fileSize,
    status: batch.status,
    failureCode: batch.failureCode ?? null,
    confirmationReasons: [...batch.confirmationReasons],
    headers: [...batch.headers],
    columnMapping: (batch.columnMapping ?? {}) as Record<string, string>,
    mappingConfidence: (batch.mappingConfidence ?? {}) as Record<string, number>,
    dateFormat: batch.dateFormat ?? null,
    layout: STATEMENT_LAYOUTS.find((l) => l.id === batch.layoutId)?.name ?? null,
    counts: {
      total: batch.counts?.total ?? 0,
      imported: batch.counts?.imported ?? 0,
      duplicates: batch.counts?.duplicates ?? 0,
      failed: batch.counts?.failed ?? 0,
    },
    rowErrors: batch.rowErrors.map((e) => ({
      line: e.line,
      code: e.code,
      column: e.column ?? null,
    })),
    decisionStats: {
      calls: batch.decisionStats?.calls ?? 0,
      cacheHits: batch.decisionStats?.cacheHits ?? 0,
      costUsd: batch.decisionStats?.costUsd ?? 0,
      reviewCount: batch.decisionStats?.reviewCount ?? 0,
      degraded: batch.decisionStats?.degraded ?? false,
    },
    createdAt: (batch.get('createdAt') as Date).toISOString(),
    finishedAt: batch.finishedAt?.toISOString() ?? null,
    ...(preview ? { preview } : {}),
  };
}

function addStats(batch: BatchDoc, stats: DecisionStats) {
  batch.decisionStats ??= { calls: 0, cacheHits: 0, costUsd: 0, reviewCount: 0, degraded: false };
  batch.decisionStats.calls += stats.calls;
  batch.decisionStats.cacheHits += stats.cacheHits;
  batch.decisionStats.costUsd += stats.costUsd;
  batch.decisionStats.degraded ||= stats.degraded;
}

export interface UploadServiceDeps {
  decisionLayer: Pick<DecisionLayer, 'mapColumns' | 'categorizeRows' | 'checkDuplicates'>;
  logger: Logger;
  /** Schedules `processBatch` (the in-process queue in production; inline in tests). */
  enqueue: (batchId: string) => void;
  maxBytes: number;
}

export function createUploadService(deps: UploadServiceDeps) {
  const { decisionLayer, logger, enqueue } = deps;
  const duplicates = createDuplicateService({ decisionLayer, logger });

  async function pauseForConfirmation(
    batch: BatchDoc,
    reasons: BatchDoc['confirmationReasons'],
    mapping: Partial<ColumnMapping>,
    confidence: Record<string, number>,
  ) {
    batch.status = 'needs_confirmation';
    batch.confirmationReasons = reasons;
    batch.columnMapping = mapping;
    batch.mappingConfidence = confidence;
    await batch.save();
  }

  async function fail(batch: BatchDoc, code: BatchFailureCode) {
    batch.status = 'failed';
    batch.failureCode = code;
    batch.finishedAt = new Date();
    await batch.save();
    await UploadStaging.deleteOne({ batchId: batch._id });
  }

  /**
   * The upload job (§2.4 flow B): mapping → date order → normalise → dedupe →
   * categorise → insert → review items → done. Idempotent: re-running a batch
   * after a crash re-imports nothing thanks to the unique dedupe index.
   */
  async function processBatch(batchId: string): Promise<void> {
    const batch = await UploadBatch.findOneAndUpdate(
      { _id: batchId, status: 'queued' },
      { $set: { status: 'processing', startedAt: new Date(), confirmationReasons: [] } },
      { returnDocument: 'after' },
    );
    if (!batch) return; // already taken, finished or waiting for the user

    try {
      const staging = await UploadStaging.findOne({ batchId: batch._id }).lean();
      if (!staging) {
        await fail(batch, 'STAGING_EXPIRED');
        return;
      }
      const userId = String(batch.userId);
      const headers = staging.headers;
      const rows = staging.rows.map((r) => ({ line: r.line, cells: [...r.cells] }));

      // 1. Column mapping: the user's confirmation wins, then a preset layout (A21),
      //    otherwise ask D1.
      let mapping: ColumnMapping;
      const layout = batch.mappingConfirmedByUser ? null : findLayout(headers);
      if (batch.mappingConfirmedByUser) {
        mapping = columnMappingSchema.parse(batch.columnMapping);
      } else if (layout) {
        mapping = columnMappingSchema.parse(mappingFor(layout, headers));
        batch.columnMapping = mapping;
        batch.layoutId = layout.id;
        batch.dateFormat ??= layout.dateFormat;
      } else {
        const d1 = await decisionLayer.mapColumns({
          headers,
          sampleRows: rows.slice(0, INGEST_LIMITS.mappingSampleRows).map((r) => r.cells),
          fingerprint: batch.headerFingerprint ?? headerFingerprint(headers),
        });
        addStats(batch, d1.stats);
        if (d1.status === 'unavailable') {
          await pauseForConfirmation(batch, ['MAPPING_UNAVAILABLE'], {}, {});
          return;
        }
        const parsed = columnMappingSchema.safeParse(d1.suggestion);
        if (!parsed.success || d1.band === 'needs_confirmation') {
          await pauseForConfirmation(batch, ['MAPPING_UNCERTAIN'], d1.suggestion, d1.confidence);
          return;
        }
        mapping = parsed.data;
        batch.columnMapping = mapping;
        batch.mappingConfidence = d1.confidence;
        if (d1.band === 'auto_with_review') {
          await ReviewItem.create({
            userId: batch.userId,
            type: 'mapping',
            batchId: batch._id,
            reason: 'MAPPING_UNCERTAIN',
            confidence: Math.min(...Object.values(d1.confidence)),
          });
        }
      }

      // 2. Date order: proven from the data or confirmed by the user — never guessed.
      let dateOrder: DateOrder | null = batch.dateFormat ?? null;
      if (!dateOrder) {
        const dateIdx = headers.indexOf(mapping.date);
        const detection = detectDateOrder(rows.map((r) => r.cells[dateIdx] ?? ''));
        if (detection.kind === 'ambiguous' || detection.kind === 'conflicting') {
          await pauseForConfirmation(
            batch,
            [detection.kind === 'ambiguous' ? 'DATE_AMBIGUOUS' : 'DATE_CONFLICTING'],
            mapping,
            (batch.mappingConfidence ?? {}) as Record<string, number>,
          );
          return;
        }
        dateOrder = detection.kind === 'proven' ? detection.order : null;
        batch.dateFormat = dateOrder;
      }

      // 3. Normalise: every row becomes a transaction candidate or a reported error.
      const normalized = normalizeRows(headers, rows, mapping, dateOrder);
      batch.counts = {
        total: rows.length,
        imported: 0,
        duplicates: 0,
        failed: normalized.errors.length,
      };
      batch.set(
        'rowErrors',
        normalized.errors
          .slice(0, INGEST_LIMITS.storedRowErrors)
          .map((e) => ({ line: e.line, code: e.code, column: e.column ?? null })),
      );
      if (normalized.rows.length === 0) {
        await fail(batch, 'NO_VALID_ROWS');
        return;
      }

      // 4. Exact duplicates: within the file, then against what is already stored.
      const seen = new Set<string>();
      const candidates = [];
      for (const row of normalized.rows) {
        const hash = dedupeHash(userId, row);
        if (seen.has(hash)) {
          batch.counts.duplicates += 1;
          continue;
        }
        seen.add(hash);
        candidates.push({ ...row, hash });
      }
      const existing = new Set(
        (
          await Transaction.find(
            { userId: batch.userId, dedupeHash: { $in: [...seen] } },
            { dedupeHash: 1 },
          ).lean()
        ).map((t) => t.dedupeHash),
      );
      const fresh = candidates.filter((c) => !existing.has(c.hash));
      batch.counts.duplicates += candidates.length - fresh.length;

      // 5. Categorise (D2/D3/D4) with the user's own corrections as examples.
      const { decisions, stats } = await decisionLayer.categorizeRows(
        fresh.map((r) => ({
          description: r.description,
          structuralKind: r.structuralKind,
          ownMerchantKey: ownMerchantKey(r.description),
        })),
        await loadCategorizeContext(batch.userId, Boolean(mapping.debit ?? mapping.credit)),
      );
      addStats(batch, stats);

      // 6. Insert. The unique index settles races with a concurrent upload.
      const docs = fresh.map((row, i) => {
        const decision = decisions[i];
        if (!decision) throw new Error('categorisation returned fewer rows than requested');
        const unavailable = decision.category.review === 'JEV_UNAVAILABLE';
        return {
          _id: new Types.ObjectId(),
          userId: batch.userId,
          batchId: batch._id,
          date: row.date,
          description: row.description,
          merchantKey: decision.merchantKey,
          amountMinor: row.amountMinor,
          currency: 'INR' as const,
          kind: decision.kind,
          category: decision.category.category,
          categorySource: unavailable ? ('import' as const) : ('jev' as const),
          jevCategory: unavailable ? null : decision.category.category,
          categoryConfidence: decision.category.confidence,
          reviewStatus: decision.category.review ? ('pending' as const) : ('none' as const),
          dedupeHash: row.hash,
          review: decision.category,
        };
      });
      const failedIdx = new Set<number>();
      if (docs.length > 0) {
        try {
          await Transaction.insertMany(
            docs.map(({ review: _review, ...doc }) => doc),
            { ordered: false },
          );
        } catch (err) {
          if (!(err instanceof mongo.MongoBulkWriteError)) throw err;
          const writeErrors = Array.isArray(err.writeErrors) ? err.writeErrors : [err.writeErrors];
          for (const w of writeErrors) {
            if (w.code !== 11000) throw err;
            failedIdx.add(w.index);
          }
        }
      }
      const inserted = docs.filter((_, i) => !failedIdx.has(i));
      batch.counts.duplicates += failedIdx.size;
      batch.counts.imported = inserted.length;

      // 7. Review items for every row the decision layer did not settle.
      const reviews = inserted
        .filter((d) => d.review.review)
        .map((d) => ({
          userId: batch.userId,
          type: 'category' as const,
          transactionId: d._id,
          batchId: batch._id,
          reason: d.review.review ?? 'JEV_UNAVAILABLE',
          confidence: d.review.confidence,
          candidates: d.review.candidates,
        }));
      if (reviews.length > 0) await ReviewItem.insertMany(reviews);
      batch.decisionStats ??= {
        calls: 0,
        cacheHits: 0,
        costUsd: 0,
        reviewCount: 0,
        degraded: false,
      };
      batch.decisionStats.reviewCount = reviews.length;

      batch.status = 'done';
      batch.finishedAt = new Date();
      await batch.save();
      await UploadStaging.deleteOne({ batchId: batch._id });

      // 8. Near-duplicate sweep (D7). Its failure never undoes a finished import.
      try {
        await duplicates.checkBatch(batch._id);
      } catch (err) {
        logger.error(
          { batchId, err: err instanceof Error ? err.message : 'unknown' },
          'near-duplicate check failed',
        );
      }
    } catch (err) {
      // Never leave a batch stuck in `processing` after an unexpected error.
      logger.error(
        {
          batchId,
          err: err instanceof Error ? { name: err.name, message: err.message } : 'unknown',
        },
        'upload batch failed',
      );
      await fail(batch, 'PROCESSING_ERROR');
    }
  }

  return {
    processBatch,

    /**
     * Validates, decodes and parses the file in the request (it never reaches
     * disk, §9.4), stages the parsed rows and queues the batch.
     */
    async createBatch(userId: string, file: UploadedFile): Promise<UploadBatchView> {
      // Consent is enforced here, not only shown by the UI (DECISIONS.md A15).
      const user = await User.findById(userId, { prefs: 1 }).lean();
      if (user?.prefs?.privacyNoticeVersion !== PRIVACY_NOTICE.version) {
        throw new AppError(
          'PRIVACY_NOTICE_REQUIRED',
          403,
          'Read and accept the privacy notice before uploading',
        );
      }
      if (!/\.csv$/i.test(file.originalname)) {
        throw new AppError(
          'UPLOAD_INVALID_TYPE',
          400,
          'Upload a .csv file exported from your bank',
        );
      }
      if (file.size > deps.maxBytes) {
        throw new AppError('UPLOAD_TOO_LARGE', 413, 'That file is too large');
      }
      const decoded = decodeStatement(file.buffer);
      if (!decoded.ok) {
        throw new AppError('UPLOAD_PARSE_FAILED', 400, 'We could not read that file', {
          reason: decoded.code,
        });
      }
      const parsed = parseStatement(decoded.text);
      if (!parsed.ok) {
        throw new AppError('UPLOAD_PARSE_FAILED', 400, 'We could not read that file', {
          reason: parsed.code,
        });
      }

      const batch = await UploadBatch.create({
        userId,
        filename: file.originalname.slice(0, 255),
        fileSize: file.size,
        encoding: decoded.encoding,
        headers: parsed.headers,
        headerFingerprint: headerFingerprint(parsed.headers),
        status: 'queued',
      });
      await UploadStaging.create({
        batchId: batch._id,
        userId,
        headers: parsed.headers,
        rows: parsed.rows,
      });
      enqueue(String(batch._id));
      return toView(batch);
    },

    async list(
      userId: string,
      cursor?: string,
    ): Promise<{ items: UploadBatchView[]; nextCursor: string | null }> {
      const PAGE = 20;
      const filter: Record<string, unknown> = { userId };
      if (cursor) {
        if (!isValidObjectId(cursor))
          throw new AppError('VALIDATION_FAILED', 400, 'Invalid cursor');
        filter._id = { $lt: new Types.ObjectId(cursor) };
      }
      const docs = await UploadBatch.find(filter)
        .sort({ _id: -1 })
        .limit(PAGE + 1);
      const page = docs.slice(0, PAGE);
      return {
        items: page.map((b) => toView(b)),
        nextCursor: docs.length > PAGE ? String(page.at(-1)?._id) : null,
      };
    },

    /**
     * A batch's imported rows for the onboarding confirm screen (DECISIONS.md A17):
     * lowest confidence first, with undecided rows (no confidence) ahead of all.
     */
    async rows(userId: string, batchId: string, limit: number): Promise<BatchRowView[]> {
      const batch = await ownedBatch(userId, batchId);
      const docs = await Transaction.find({ userId, batchId: batch._id })
        .sort({ categoryConfidence: 1, date: 1, _id: 1 })
        .limit(limit)
        .lean();
      return docs.map((t) => ({
        id: String(t._id),
        date: t.date.toISOString(),
        description: t.description,
        amountMinor: t.amountMinor,
        kind: t.kind,
        category: t.category,
        categorySource: t.categorySource,
        categoryConfidence: t.categoryConfidence ?? null,
        reviewStatus: t.reviewStatus,
      }));
    },

    async get(userId: string, batchId: string): Promise<UploadBatchView> {
      const batch = await ownedBatch(userId, batchId);
      if (batch.status !== 'needs_confirmation') return toView(batch);
      const staging = await UploadStaging.findOne(
        { batchId: batch._id },
        { rows: { $slice: INGEST_LIMITS.mappingSampleRows } },
      ).lean();
      return toView(batch, staging?.rows.map((r) => [...r.cells]) ?? []);
    },

    /** The user's mapping (and date order) for a paused batch; processing resumes. */
    async confirmMapping(
      userId: string,
      batchId: string,
      input: ConfirmMappingRequest,
    ): Promise<UploadBatchView> {
      const batch = await ownedBatch(userId, batchId);
      if (batch.status !== 'needs_confirmation') {
        throw new AppError('VALIDATION_FAILED', 409, 'This upload is not waiting for confirmation');
      }
      const unknown = Object.values(input.mapping).filter(
        (column) => typeof column === 'string' && !batch.headers.includes(column),
      );
      if (unknown.length > 0) {
        throw new AppError('VALIDATION_FAILED', 400, 'Choose columns from this file', { unknown });
      }
      const needsDate = batch.confirmationReasons.some((r) => r.startsWith('DATE_'));
      if (needsDate && !input.dateFormat) {
        throw new AppError('VALIDATION_FAILED', 400, 'Choose how dates are written in this file', {
          fields: [{ path: 'dateFormat', message: 'Choose a date format' }],
        });
      }

      batch.columnMapping = input.mapping;
      batch.mappingConfirmedByUser = true;
      if (input.dateFormat) batch.dateFormat = input.dateFormat;
      batch.status = 'queued';
      batch.confirmationReasons = [];
      await batch.save();
      enqueue(String(batch._id));
      return toView(batch);
    },
  };
}

export type UploadService = ReturnType<typeof createUploadService>;
