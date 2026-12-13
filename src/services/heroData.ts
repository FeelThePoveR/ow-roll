import initialData from "../data/characters.json";

type Role = "tank" | "damage" | "support";

export type ApiHero = {
  key: string;
  name: string;
  portrait: string;
  role: Role;
  subrole: string;
  gamemodes: string[];
};

type Hero = Pick<ApiHero, "name">;
type HeroData = Record<Role, Hero[]>;

const refreshIntervalMs = 24 * 60 * 60 * 1000;
const requestTimeoutMs = 10_000;
const initialRetryDelayMs = 5_000;
const maxRetryDelayMs = 5 * 60 * 1000;
let cachedHeroes: HeroData = initialData;
let lastSuccessfulFetch: number | undefined;
let pendingRefresh: Promise<HeroData> | undefined;
let retryAfter = 0;
let consecutiveFailures = 0;

function isApiHero(value: unknown, role: Role): value is ApiHero {
  return (
    typeof value === "object" &&
    value !== null &&
    "key" in value &&
    typeof value.key === "string" &&
    value.key.length > 0 &&
    "name" in value &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    value.name.length <= 1024 &&
    "portrait" in value &&
    typeof value.portrait === "string" &&
    value.portrait.length <= 2083 &&
    URL.canParse(value.portrait) &&
    "role" in value &&
    value.role === role &&
    "subrole" in value &&
    typeof value.subrole === "string" &&
    value.subrole.trim().length > 0 &&
    "gamemodes" in value &&
    Array.isArray(value.gamemodes) &&
    value.gamemodes.length > 0 &&
    value.gamemodes.every(
      (mode: unknown) => typeof mode === "string" && mode.trim().length > 0,
    )
  );
}

async function fetchRole(role: Role, signal: AbortSignal): Promise<ApiHero[]> {
  const response = await fetch(
    `https://overfast-api.tekrop.fr/heroes?role=${role}&locale=en-us`,
    {
      signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]),
    },
  );
  if (!response.ok) {
    throw new Error(`Hero API returned ${response.status} for ${role}`);
  }

  const heroes: unknown = await response.json();
  if (
    !Array.isArray(heroes) ||
    heroes.length === 0 ||
    !heroes.every((hero: unknown) => isApiHero(hero, role))
  ) {
    throw new Error(`Hero API returned invalid data for ${role}`);
  }
  return heroes;
}

export async function fetchLatestHeroData(): Promise<HeroData> {
  const controller = new AbortController();
  const requests = [
    fetchRole("tank", controller.signal),
    fetchRole("damage", controller.signal),
    fetchRole("support", controller.signal),
  ] as const;
  try {
    const [tank, damage, support] = await Promise.all(requests);
    return { tank, damage, support };
  } catch (error) {
    controller.abort();
    await Promise.allSettled(requests);
    throw error;
  }
}

export async function getHeroData(): Promise<HeroData> {
  if (
    (lastSuccessfulFetch !== undefined &&
      Date.now() - lastSuccessfulFetch < refreshIntervalMs) ||
    Date.now() < retryAfter
  ) {
    return cachedHeroes;
  }

  if (!pendingRefresh) {
    pendingRefresh = fetchLatestHeroData()
      .then((heroes) => {
        cachedHeroes = heroes;
        lastSuccessfulFetch = Date.now();
        consecutiveFailures = 0;
        retryAfter = 0;
        return heroes;
      })
      .catch((error: unknown) => {
        consecutiveFailures = Math.min(consecutiveFailures + 1, 7);
        const delay = Math.min(
          initialRetryDelayMs * 2 ** (consecutiveFailures - 1),
          maxRetryDelayMs,
        );
        const retryDelay = Math.round(delay * (0.5 + Math.random() * 0.5));
        retryAfter = Date.now() + retryDelay;
        console.error(
          `Failed to refresh hero data; using cached data and retrying after ${retryDelay}ms:`,
          error,
        );
        return cachedHeroes;
      })
      .finally(() => {
        pendingRefresh = undefined;
      });
  }

  return pendingRefresh;
}
