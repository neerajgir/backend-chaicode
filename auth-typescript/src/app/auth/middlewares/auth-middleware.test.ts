process.env.JWT_SECRET = "test-secret";

import { expect, test } from "bun:test";

test("authentication middleware rejects invalid bearer token", async () => {
  const { authenticationMiddleware } = await import("./auth-middleware");
  const middleware = authenticationMiddleware();
  const res = makeRes();
  let calledNext = false;

  await middleware({ headers: { authorization: "Bearer bad" } } as any, res as any, () => { calledNext = true });

  expect(res.statusCode).toBe(401);
  expect(calledNext).toBeFalse();
});

test("authentication middleware sets user for valid bearer token", async () => {
  const { authenticationMiddleware } = await import("./auth-middleware");
  const { createUserToken } = await import("../utils/token");
  const middleware = authenticationMiddleware();
  const res = makeRes();
  let calledNext = false;
  const req: any = { headers: { authorization: `Bearer ${createUserToken({ id: "user-1" })}` } };

  await middleware(req, res as any, () => { calledNext = true });

  expect(calledNext).toBeTrue();
  expect(req.user.id).toBe("user-1");
});

function makeRes() {
  return {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}