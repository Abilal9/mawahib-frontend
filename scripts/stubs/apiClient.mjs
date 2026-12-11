export { ApiError } from '../../src/lib/identityFences.ts';

export const apiCalls = [];
let handler = async () => {
  throw new Error('apiRequest stub has no handler');
};

export function setApiHandler(next) {
  handler = next;
}

export async function apiRequest(path, init) {
  apiCalls.push({ path, init });
  return handler(path, init);
}
