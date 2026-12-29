export class MailError extends Error {
  constructor(message: string, readonly status = 400, readonly reconnect = false) {
    super(message);
  }
}
