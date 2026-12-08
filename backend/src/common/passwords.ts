/**
 * Passwords that appear as examples in the docs, .env.example files and the
 * API documentation. They are refused everywhere a password is set.
 */
export const EXAMPLE_PASSWORD = /^(change-me.*|a-strong-password|a-new-strong-password|new-password)$/i;

export const isExamplePassword = (password: string) => EXAMPLE_PASSWORD.test(password);

/** class-validator pattern: matches any password that is not an example. */
export const NOT_EXAMPLE_PASSWORD = /^(?!(change-me.*|a-strong-password|a-new-strong-password|new-password)$)/i;
