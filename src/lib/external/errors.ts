/** Failure of an external anime API. `message` is safe to show to the user. */
export class ExternalApiError extends Error {}

export class NotFoundError extends ExternalApiError {}
