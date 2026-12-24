import { verifyUserToken } from '../utils/token';

export function authenticationMiddleware() {
  return async function (req: any, res: any, next: any) {
    const header = req.headers['authorization'];
    
    if (!header) return next();

    if (!header.startsWith('Bearer ')) {
      return res.status(400).json({ error: 'Authorization header must start with Bearer' });
    }

    const token = header.split(' ')[1];
    if (!token) {
      return res.status(400).json({ error: 'Authorization header must be followed by a token' });
    }

    try {
      const user = await verifyUserToken(token);
      if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
      
      req.user = user;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

export function restrictToAuthUser() {
  return function (req: any, res: any, next: any) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication Required.' });
    }

    return next();
  };
}