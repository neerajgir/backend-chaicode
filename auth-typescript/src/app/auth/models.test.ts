import { expect, test } from "bun:test";
import { signinPayloadModel, signupPayloadModel } from "./models";

test("signup rejects names longer than database columns", () => {
  expect(signupPayloadModel.safeParse({
    firstName: "x".repeat(46),
    lastName: null,
    email: "user@example.com",
    password: "Password1!"
  }).success).toBeFalse();

  expect(signupPayloadModel.safeParse({
    firstName: "x".repeat(2),
    lastName: "y".repeat(46),
    email: "user@example.com",
    password: "Password1!"
  }).success).toBeFalse();
});

test("signin validates email and password", () => {
  expect(signinPayloadModel.safeParse({ email: "bad", password: "Password1!" }).success).toBeFalse();
  expect(signinPayloadModel.safeParse({ email: "user@example.com", password: "short" }).success).toBeFalse();
});