import { resolveApiOrigin } from './app/api-origin';

export function register() {
  if (process.env.NODE_ENV === 'production') {
    resolveApiOrigin(process.env);
  }
}
