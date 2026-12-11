import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Backend checkout used by cross-repo contract selftests. Override with MAWAHIB_BACKEND_DIR. */
export const backendRoot = resolve(process.env.MAWAHIB_BACKEND_DIR ?? join(root, '..', 'mawahib-backend'));

if (!existsSync(join(backendRoot, 'prisma', 'schema.prisma'))) {
  throw new Error(
    `Backend checkout not found at ${backendRoot}. Set MAWAHIB_BACKEND_DIR to the mawahib-backend directory.`,
  );
}

export const readBackend = (path) => readFileSync(join(backendRoot, path), 'utf8');
