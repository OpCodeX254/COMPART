import { BadRequestException } from "@nestjs/common";
import { assertObjectId, chunk, inChunks, mapLimited, shuffleArray } from "./utils";

describe("shuffleArray", () => {
  it("returns the same array with the same items", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const result = shuffleArray(items);
    expect(result).toBe(items);
    expect([...result].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("handles empty and single-item arrays", () => {
    expect(shuffleArray([])).toEqual([]);
    expect(shuffleArray(["a"])).toEqual(["a"]);
  });

  it("uses Math.random to pick positions", () => {
    const spy = jest.spyOn(Math, "random").mockReturnValue(0);
    // With random() = 0 every element swaps with index 0: [1,2,3] -> [2,3,1].
    expect(shuffleArray([1, 2, 3])).toEqual([2, 3, 1]);
    spy.mockRestore();
  });
});

describe("assertObjectId", () => {
  it("accepts lower- and upper-case ObjectIds", () => {
    expect(() => assertObjectId("507f1f77bcf86cd799439011")).not.toThrow();
    expect(() => assertObjectId("507F1F77BCF86CD799439011")).not.toThrow();
  });

  it.each(["", "abc", "507f1f77bcf86cd79943901", "507f1f77bcf86cd79943901z", "123456789012"])(
    "rejects %p with a 400",
    (id) => {
      expect(() => assertObjectId(id)).toThrow(BadRequestException);
    },
  );

  it("uses the label in the message", () => {
    expect(() => assertObjectId("nope", "survey id")).toThrow("Invalid survey id");
  });
});

describe("chunk", () => {
  it("splits into batches of the given size", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns no batches for an empty list", () => {
    expect(chunk([], 3)).toEqual([]);
  });
});

describe("inChunks", () => {
  it("queries in batches, removes duplicate ids and joins the results", async () => {
    const query = jest.fn(async (batch: string[]) => batch.map((id) => ({ id })));
    const result = await inChunks(["a", "b", "a", "c", "d", "e"], query, 2);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls.map((c) => c[0])).toEqual([["a", "b"], ["c", "d"], ["e"]]);
    expect(result.map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("does not query for an empty list", async () => {
    const query = jest.fn();
    expect(await inChunks([], query)).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("uses batches of 500 by default", async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `id${i}`);
    const query = jest.fn(async (_batch: string[]) => [] as unknown[]);
    await inChunks(ids, query);
    expect(query.mock.calls.map((c) => c[0].length)).toEqual([500, 500, 1]);
  });
});

describe("mapLimited", () => {
  it("keeps result order and never runs more than `limit` calls at once", async () => {
    let running = 0;
    let peak = 0;
    const result = await mapLimited([5, 1, 4, 2, 3, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, n));
      running--;
      return n * 10;
    });
    expect(result).toEqual([50, 10, 40, 20, 30, 60, 70]);
    expect(peak).toBe(3);
  });

  it("returns an empty list without calling fn", async () => {
    const fn = jest.fn();
    expect(await mapLimited([], 5, fn)).toEqual([]);
    expect(fn).not.toHaveBeenCalled();
  });

  it("rejects when a call rejects", async () => {
    await expect(
      mapLimited([1, 2], 2, async (n) => {
        if (n === 2) throw new Error("boom");
        return n;
      }),
    ).rejects.toThrow("boom");
  });
});
