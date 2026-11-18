/** An error that carries the HTTP status to answer with. `code` lets the browser react (for example `reauth_required`). */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export const fail = (status: number, message: string, code?: string): never => { throw new HttpError(status, message, code); };
