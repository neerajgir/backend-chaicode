import crypto from "crypto";
import jwt from "jsonwebtoken";
import ApiError from "./api-error.js";

const verifyOrThrow = (token, secret, message) => {
  try {
    return jwt.verify(token, secret);
  } catch (err) {
    throw ApiError.unauthorized(message);
  }
};

const generateAccessToken = (payload) => {
  return jwt.sign(payload, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
  });
};

const verifyAccessToken = (token) => {
  return verifyOrThrow(token, process.env.JWT_ACCESS_SECRET, "Invalid or expired access token");
};

const generateRefreshToken = (payload) => {
  return jwt.sign(
    { ...payload, jti: crypto.randomUUID() },
    process.env.JWT_REFRESH_SECRET,
    {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
    }
  );
};

const verifyRefreshToken = (token) => {
  return verifyOrThrow(token, process.env.JWT_REFRESH_SECRET, "Invalid or expired refresh token");
};

const generateResetToken = () => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const hashedToken = crypto
    .createHash("sha256")
    .update(rawToken)
    .digest("hex");
  return { rawToken, hashedToken };
};

export {
  generateResetToken,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
};
