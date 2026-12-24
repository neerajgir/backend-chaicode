import {type Response, type Request} from 'express';
import { signinPayloadModel, signupPayloadModel } from './models';
import { db } from '../../db';
import { usersTable } from '../../db/schema';
import { eq } from 'drizzle-orm';
import { createUserToken } from './utils/token';
import type {UserTokenPayLoad} from './utils/token'
import { hashPassword, verifyPassword } from './utils/password';
import { RateLimiter } from './utils/rate-limiter';

const signInRateLimiter = new RateLimiter(10, 900_000);
const signUpRateLimiter = new RateLimiter(20, 900_000);

function normalizeEmail(email: string) {
    return email.toLowerCase().trim();
}

class AuthenticationController {
    public async handleSignup(req: Request, res: Response){
        const validationResult  = await signupPayloadModel.safeParseAsync(req.body);
        if(validationResult.error) return res.status(400).json({message: 'body validation failed', error: validationResult.error.issues});

        const {firstName, lastName, email, password} = validationResult.data
        const normalizedEmail = normalizeEmail(email);
        const signupLimit = await signUpRateLimiter.check(normalizedEmail);
        if (!signupLimit.success) return res.status(429).json({error: 'too many requests'});

        const userEmailResult = await db.select().from(usersTable).where(eq(usersTable.email, normalizedEmail));
        if(userEmailResult.length > 0) {
            await signUpRateLimiter.recordFailure(normalizedEmail);
            return res.status(409).json({error: "duplicate entry", message: `user with email ${normalizedEmail} already exists.`});
        }

        const {hash, salt} = await hashPassword(password);

        try {
            const [result] = await db.insert(usersTable).values({
                firstName, lastName, email: normalizedEmail, password: hash, salt
            }).returning({id: usersTable.id});
            await signUpRateLimiter.recordSuccess(normalizedEmail);
            return res.status(201).json({message: 'user has been created successfully', data: {id: result?.id}})
        } catch (error: unknown) {
            const isUniqueViolation = typeof error === 'object' && error !== null && 'code' in error && (error as {code?: string}).code === '23505';
            if (isUniqueViolation) {
                await signUpRateLimiter.recordFailure(normalizedEmail);
                return res.status(409).json({error: "duplicate entry", message: `user with email ${normalizedEmail} already exists.`});
            }
            throw error;
        }
    }

    public async handleSignin(req: Request, res:Response){
        const validationResult = await signinPayloadModel.safeParseAsync(req.body);
        if(validationResult.error) return res.status(400).json({message: "body validation failed.", error: validationResult.error.issues});

        const {email, password} = validationResult.data
        const normalizedEmail = normalizeEmail(email);
        const signinLimit = await signInRateLimiter.check(normalizedEmail);
        if(!signinLimit.success) return res.status(429).json({error: 'too many requests'});

        const [userSelect] = await db.select().from(usersTable).where(eq(usersTable.email, normalizedEmail));
        if(!userSelect || !userSelect.password || !userSelect.salt) {
            await signInRateLimiter.recordFailure(normalizedEmail);
            return res.status(401).json({message: 'email or password is incorrect.'});
        }

        const isValid = await verifyPassword(password, userSelect.password, userSelect.salt);
        if(!isValid) {
            await signInRateLimiter.recordFailure(normalizedEmail);
            return res.status(401).json({message: 'email or password is incorrect.'});
        }

        await signInRateLimiter.recordSuccess(normalizedEmail);
        const token = createUserToken({id: userSelect.id})
        return res.status(200).json({message: 'Signin Successful', data: {token: token}})
    }

    public async handleMe(req: Request, res:Response){
        //@ts-ignore
        const {id} = req.user! as UserTokenPayLoad

        const [userResult] = await db.select().from(usersTable).where(eq(usersTable.id, id))
        if (!userResult) return res.status(401).json({error: 'user not found'})
        return res.status(200).json({
            firstName: userResult.firstName,
            lastName: userResult.lastName,
            email: userResult.email
        })
    }
}


export default AuthenticationController;