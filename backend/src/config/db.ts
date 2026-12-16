import mongoose from 'mongoose';

/**
 * Strict schemas everywhere (§9.2 tampering control); queries never filter on
 * unknown keys. Request input reaches queries only after Zod has reduced it to
 * primitives, so no user-supplied object can smuggle in a `$` operator.
 */
mongoose.set('strictQuery', true);

export async function connectDb(uri: string): Promise<typeof mongoose> {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

export type DbState = 'up' | 'down';

export function dbState(): DbState {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected ? 'up' : 'down';
}
