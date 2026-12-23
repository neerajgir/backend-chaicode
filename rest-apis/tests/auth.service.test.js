import { describe, it, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

// Ensure JWT secrets exist before jwt.utils.js loads
process.env.JWT_ACCESS_SECRET ??= "test-access-secret";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret";
process.env.JWT_ACCESS_EXPIRES_IN ??= "15m";
process.env.JWT_REFRESH_EXPIRES_IN ??= "7d";

let capturedVerifyToken;
let capturedResetToken;

await mock.module("../src/common/config/email.js", {
  exports: {
    sendVerificationEmail: async (_email, token) => {
      capturedVerifyToken = token;
    },
    sendResetPasswordEmail: async (_email, token) => {
      capturedResetToken = token;
    },
  },
});

const { default: User } = await import("../src/modules/auth/auth.model.js");
const authService = await import("../src/modules/auth/auth.service.js");

let mongod;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  capturedVerifyToken = undefined;
  capturedResetToken = undefined;
});

describe("Auth Service Security Flows", () => {
  it("register -> verify -> login -> refresh -> refresh reuse fails", async () => {
    // 1. Register
    const created = await authService.register({
      name: "Alice",
      email: "alice@example.com",
      password: "Password1",
    });
    assert.equal(created.email, "alice@example.com");
    assert.equal(created.password, undefined);
    assert.ok(capturedVerifyToken, "Verification token should be sent");

    // 2. Verify email
    await authService.verifyEmail(capturedVerifyToken);

    // 3. Login
    const loginRes = await authService.login({
      email: "alice@example.com",
      password: "Password1",
    });
    assert.ok(loginRes.accessToken);
    assert.ok(loginRes.refreshToken);

    // 4. Refresh (rotates token)
    const rotated = await authService.refresh(loginRes.refreshToken);
    assert.ok(rotated.accessToken);
    assert.notEqual(rotated.refreshToken, loginRes.refreshToken);

    // 5. Refresh again with old token (reuse detection revokes session & rejects)
    await assert.rejects(
      () => authService.refresh(loginRes.refreshToken),
      (err) => err.statusCode === 401
    );
  });

  it("password reset: happy path succeeds and expired token fails", async () => {
    await User.create({
      name: "Bob",
      email: "bob@example.com",
      password: "Password1",
      isVerified: true,
    });

    // Happy path: forgotPassword -> resetPassword -> login with new password
    await authService.forgotPassword("bob@example.com");
    assert.ok(capturedResetToken, "Reset token should be sent");

    await authService.resetPassword(capturedResetToken, "NewPassword1");

    const loginRes = await authService.login({
      email: "bob@example.com",
      password: "NewPassword1",
    });
    assert.ok(loginRes.accessToken);

    // Expired-token path
    await authService.forgotPassword("bob@example.com");
    const expiredToken = capturedResetToken;

    await User.updateOne(
      { email: "bob@example.com" },
      { $set: { resetPasswordExpires: new Date(Date.now() - 60_000) } }
    );

    await assert.rejects(
      () => authService.resetPassword(expiredToken, "AnotherPass1"),
      (err) => err.statusCode === 400
    );
  });
});

