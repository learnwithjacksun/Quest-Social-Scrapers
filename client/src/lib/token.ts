/**
 * The sign-in token. Kept in localStorage and sent as a header, not a cookie:
 * the API is on another domain, and Safari (iOS) blocks cross-site cookies.
 */
const KEY = 'session-token'

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(KEY, token)
    else localStorage.removeItem(KEY)
  } catch {
    /* storage blocked: the person stays signed out */
  }
}
