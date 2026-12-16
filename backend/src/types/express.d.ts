declare global {
  namespace Express {
    interface Request {
      requestId: string;
      /** Set by `requireAuth` from a verified access JWT; the only source of `userId`. */
      auth?: { userId: string };
    }
  }
}

export {};
