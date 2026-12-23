import Joi from "joi";
import BaseDto from "../../../common/dto/base-dto.js";
import { passwordRule } from './password.rule.js';

class RegisterDto extends BaseDto {
  static schema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required(),
    email: Joi.string().email().lowercase().required(),
    password: passwordRule,
    role: Joi.string().valid("customer", "seller").default("customer"),
  });
}

export default RegisterDto;
