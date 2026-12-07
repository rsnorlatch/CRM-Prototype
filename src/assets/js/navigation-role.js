import { SUPABASE_URL } from '../../../config.js';

const roleCacheLifetime = 10 * 60 * 1000;
const roleCacheKey = userId => `suna:navigation-role:${userId}`;

function useStorage(operation) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof DOMException && ['SecurityError', 'QuotaExceededError'].includes(error.name)) {
      console.warn('Navigation role cache is unavailable.', error);
      return null;
    }
    throw error;
  }
}

export function rememberNavigationRole(userId, role) {
  if (!userId) return;
  const key = roleCacheKey(userId);
  if (typeof role !== 'string' || !role) {
    useStorage(() => localStorage.removeItem(key));
    return;
  }
  useStorage(() => localStorage.setItem(key, `${role}:${Date.now() + roleCacheLifetime}`));
}

export function clearNavigationRole(userId) {
  if (!userId) return;
  useStorage(() => localStorage.removeItem(roleCacheKey(userId)));
}

export function getCachedNavigationRole(userId) {
  if (!userId) return null;
  const key = roleCacheKey(userId);
  const cachedValue = useStorage(() => localStorage.getItem(key));
  if (!cachedValue) return null;
  const [role, expiresAtValue] = cachedValue.split(':');
  const expiresAt = Number(expiresAtValue);
  if (!role || !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    useStorage(() => localStorage.removeItem(key));
    return null;
  }
  return role;
}

export function getCachedNavigationContext() {
  let projectRef;
  try {
    projectRef = new URL(SUPABASE_URL).hostname.split('.')[0];
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
  const rawSession = useStorage(() => localStorage.getItem(`sb-${projectRef}-auth-token`));
  if (!rawSession) return null;

  let authSession;
  try {
    authSession = JSON.parse(rawSession);
  } catch (error) {
    if (error instanceof SyntaxError) {
      console.warn('Ignoring invalid Supabase session cache.', error);
      return null;
    }
    throw error;
  }

  const userId = authSession?.user?.id;
  const sessionExpiresAt = Number(authSession?.expires_at);
  if (!userId || (Number.isFinite(sessionExpiresAt) && sessionExpiresAt <= Date.now() / 1000)) return null;

  return { userId, role: getCachedNavigationRole(userId) };
}
