import express, { Router } from 'express';
import AuthenticationController from './controller';
import { restrictToAuthUser } from './middlewares/auth-middleware';

export const authRouter: Router = express.Router();

const authenticationController = new AuthenticationController();

authRouter.post('/sign-up', authenticationController.handleSignup.bind(authenticationController));
authRouter.post('/sign-in', authenticationController.handleSignin.bind(authenticationController));
authRouter.get('/me', restrictToAuthUser(), authenticationController.handleMe.bind(authenticationController))