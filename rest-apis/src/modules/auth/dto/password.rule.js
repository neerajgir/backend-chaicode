import Joi from "joi";

export const PASSWORD_MIN_LENGTH = 8;

export const passwordRule = Joi.string()
  .min(PASSWORD_MIN_LENGTH)
  .max(72)
  .pattern(/[A-Z]/, "uppercase")
  .pattern(/\d/, "number")
  .required()
  .messages({
    "string.min": `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    "string.max": "Password must be at most 72 characters long.",
    "string.pattern.name": "Password must contain at least one {#name} character.",
    "any.required": "Password is required.",
  });
