import express, { type Express, type Request, type Response } from 'express';
import {authRouter} from './auth/routes'
import { authenticationMiddleware } from './auth/middlewares/auth-middleware';

export function createApplication(): Express {
  const app = express();


  //middleware
  app.use(express.json());
  app.use(authenticationMiddleware());
  app.use('/auth', authRouter)
  
  app.get('/', (req: Request, res: Response) => {
    return res.json({ message: 'Welcome to auth service.' });
  });

  return app;
}
