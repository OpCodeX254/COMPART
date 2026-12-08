import { BadRequestException } from "@nestjs/common";
import { ObjectId } from "mongodb";

/** Fisher–Yates shuffle (in place). Returns the same array. */
export function shuffleArray<T>(array: T[]): T[] {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

/** Throws a 400 when `id` is not a valid MongoDB ObjectId. */
export function assertObjectId(id: string, label = "id"): void {
  if (!id || !ObjectId.isValid(id) || String(new ObjectId(id)) !== id.toLowerCase()) {
    throw new BadRequestException(`Invalid ${label}`);
  }
}

/** Splits an array into chunks, e.g. to insert many rows in several batches. */
export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/**
 * Runs a query for a long list of ids in batches and joins the results.
 * MongoDB gets slow (quadratically) on very large `in` lists, so queries by
 * id list should go through this helper.
 */
export async function inChunks<T>(
  ids: string[],
  query: (batch: string[]) => Promise<T[]>,
  size = 500,
): Promise<T[]> {
  const results: T[] = [];
  for (const batch of chunk([...new Set(ids)], size)) results.push(...(await query(batch)));
  return results;
}

/**
 * Calls `fn` for every item with at most `limit` calls running at once, so a
 * long list (e.g. thousands of emails) never piles up in memory.
 */
export async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
