import type { IUser } from "../models/User";

declare global {
  namespace Express {
    interface Request {
      /** Authenticated DB user, attached by verifyAuth. Role always from DB. */
      user?: IUser;
    }
  }
}

export {};
