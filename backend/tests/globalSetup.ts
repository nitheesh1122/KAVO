import { MongoBinary } from 'mongodb-memory-server';

/**
 * Runs once before any test file. Test files start their in-memory MongoDB in
 * parallel; on a machine without the binary cached (a fresh CI runner) they
 * would all download it at once and race on mongodb-memory-server's lockfile.
 * Fetching it here first means every file finds it already in place. The
 * version comes from `config.mongodbMemoryServer` in backend/package.json.
 */
export default async function setup(): Promise<void> {
  await MongoBinary.getPath();
}
