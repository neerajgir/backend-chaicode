import Joi from "joi";
import BaseDto from "../../../common/dto/base-dto.js";
import { passwordRule } from './password.rule.js';

class ResetPasswordDto extends BaseDto {
  static schema = Joi.object({
    password: passwordRule
  });
}

export default ResetPasswordDto;
