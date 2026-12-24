import { expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "./password";

test("hashPassword returns scrypt hash and salt", async () => {
  const { hash, salt } = await hashPassword("Password1!");
  expect(hash).toHaveLength(64);
  expect(salt).toHaveLength(64);
});

test("verifyPassword accepts correct password and rejects wrong password", async () => {
  const { hash, salt } = await hashPassword("Password1!");
  expect(await verifyPassword("Password1!", hash, salt)).toBeTrue();
  expect(await verifyPassword("wrong", hash, salt)).toBeFalse();
});