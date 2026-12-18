/** A message that is safe and useful to show the person on screen. */
export class UserError extends Error {
  readonly name = 'UserError'
}

/** A server setting (an .env value) is missing or wrong. Fix it in .env; people don't need the details. */
export class ConfigError extends Error {
  readonly name = 'ConfigError'
}
