import { env, ENV_HINT, type ServiceName } from '../config/env.js';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = 'bad_request') => new AppError(400, code, message);
export const unauthorized = (message = 'Please log in') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have access to this') => new AppError(403, 'forbidden', message);
export const notFound = (what = 'Resource') => new AppError(404, 'not_found', `${what} not found`);
export const conflict = (message: string, code = 'conflict') => new AppError(409, code, message);
export const tooMany = (message: string) => new AppError(429, 'limit_reached', message);

export function notConfigured(service: ServiceName) {
  void env;
  return new AppError(503, 'not_configured', `Not configured: add ${ENV_HINT[service]} to .env`);
}
