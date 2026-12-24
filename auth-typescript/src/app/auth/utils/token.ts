import JWT from "jsonwebtoken";

export interface UserTokenPayLoad {
    id: string
}

const secret: JWT.Secret = (() => {
  if (!process.env.JWT_SECRET) {
    throw new Error("Missing required environment variable: JWT_SECRET");
  }
  return process.env.JWT_SECRET;
})();

export function createUserToken(payload: UserTokenPayLoad){
    const token = JWT.sign(payload, secret, {expiresIn: '15m'})
    return token;
}
export function verifyUserToken(token: string){
    try {
        const payload = JWT.verify(token, secret) as UserTokenPayLoad
        return payload
    } catch (error) {
        return null
    }
}