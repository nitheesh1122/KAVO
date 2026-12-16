import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

/**
 * Starts an in-memory MongoDB for the calling test file, builds every model's
 * indexes (unique email, token hashes, TTLs) and empties collections between tests.
 */
export function useTestDb(): void {
  let server: MongoMemoryServer | undefined;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    await mongoose.connect(server.getUri(), { dbName: 'kavo-test' });
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  }, 120_000);

  afterEach(async () => {
    const collections = await mongoose.connection.db?.collections();
    await Promise.all((collections ?? []).map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server?.stop();
  });
}
