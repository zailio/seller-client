// Lets `node --test` load the app's extensionless imports (the bundler resolves them in the app).
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); } catch (e) {
    if (spec.startsWith('.') && !/\\.[mc]?jsx?$/.test(spec)) return next(spec + '.js', ctx);
    throw e;
  }
}`));
