import { expect, test } from "bun:test";
import { RateLimiter } from "./rate-limiter";

test("rate limiter blocks after limit", async () => {
  const limiter = new RateLimiter(2, 1_000);
  expect((await limiter.check("a")).success).toBeTrue();
  await limiter.recordFailure("a");
  await limiter.recordFailure("a");
  expect((await limiter.check("a")).success).toBeFalse();
});