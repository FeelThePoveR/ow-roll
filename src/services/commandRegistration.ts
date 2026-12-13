import { DiscordAPIError, HTTPError, RateLimitError } from "@discordjs/rest";

const maxAttempts = 5;
const maxRateLimitWaitMs = 60_000;
const networkErrorCodes = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);

function isTransient(error: unknown): boolean {
  if (error instanceof RateLimitError) return true;
  if (error instanceof DiscordAPIError || error instanceof HTTPError) {
    return (
      error.status === 408 ||
      error.status === 429 ||
      (error.status >= 500 && error.status < 600)
    );
  }

  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    if (current.name === "AbortError" || current.name === "TimeoutError") {
      return true;
    }
    if (
      "code" in current &&
      typeof current.code === "string" &&
      networkErrorCodes.has(current.code)
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

export async function retryCommandRegistration(
  guildId: string,
  register: () => Promise<unknown>,
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await register();
      return;
    } catch (error) {
      if (attempt === maxAttempts || !isTransient(error)) throw error;

      const rateLimitWait =
        error instanceof RateLimitError ? error.retryAfter : 0;
      if (
        !Number.isFinite(rateLimitWait) ||
        rateLimitWait < 0 ||
        rateLimitWait > maxRateLimitWaitMs
      ) {
        throw error;
      }

      const backoff = Math.round(
        1000 * 2 ** (attempt - 1) * (0.5 + Math.random() * 0.5),
      );
      const delay = Math.max(backoff, rateLimitWait);
      console.error(
        `Failed to register commands for guild ${guildId}; retrying in ${delay}ms:`,
        error,
      );
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
}
