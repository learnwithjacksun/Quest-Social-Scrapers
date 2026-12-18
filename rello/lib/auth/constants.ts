// No 'server-only' here: proxy.ts reads the cookie name, and the sign-in form needs the code length.
export const SESSION_COOKIE = 'rello_session'

/**
 * How many digits the emailed sign-in code has. The one place to change it: the code generator, the
 * server-side check, the boxes in the form and the copy all follow this.
 */
export const CODE_LENGTH = 5
