import initialData from "../data/characters.json";

type Role = "tank" | "damage" | "support";
const subroles = [
  "flanker",
  "recon",
  "sharpshooter",
  "specialist",
  "medic",
  "survivor",
  "tactician",
  "bruiser",
  "initiator",
  "stalwart",
] as const;
const gamemodes = ["quickplay", "stadium"] as const;

export type ApiHero = {
  key: string;
  name: string;
  portrait: string;
  role: Role;
  subrole: (typeof subroles)[number];
  gamemodes: (typeof gamemodes)[number][];
};

type Hero = Pick<ApiHero, "name">;
type HeroData = Record<Role, Hero[]>;

const refreshIntervalMs = 24 * 60 * 60 * 1000;
const requestTimeoutMs = 10_000;
let cachedHeroes: HeroData = initialData;
let lastSuccessfulFetch: number | undefined;
let pendingRefresh: Promise<HeroData> | undefined;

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
    subroles.some((subrole) => subrole === value.subrole) &&
    "gamemodes" in value &&
    Array.isArray(value.gamemodes) &&
    value.gamemodes.length > 0 &&
    value.gamemodes.every((mode: unknown) =>
      gamemodes.some((gamemode) => gamemode === mode),
    )
  );
}

async function fetchRole(role: Role): Promise<ApiHero[]> {
  const response = await fetch(
    `https://overfast-api.tekrop.fr/heroes?role=${role}&locale=en-us`,
    { signal: AbortSignal.timeout(requestTimeoutMs) },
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

async function refreshHeroes(): Promise<HeroData> {
  const [tank, damage, support] = await Promise.all([
    fetchRole("tank"),
    fetchRole("damage"),
    fetchRole("support"),
  ]);
  return { tank, damage, support };
}

export async function getHeroData(): Promise<HeroData> {
  if (
    lastSuccessfulFetch !== undefined &&
    Date.now() - lastSuccessfulFetch < refreshIntervalMs
  ) {
    return cachedHeroes;
  }

  if (!pendingRefresh) {
    pendingRefresh = refreshHeroes()
      .then((heroes) => {
        cachedHeroes = heroes;
        lastSuccessfulFetch = Date.now();
        return heroes;
      })
      .catch((error: unknown) => {
        console.error("Failed to refresh hero data; using cached data:", error);
        return cachedHeroes;
      })
      .finally(() => {
        pendingRefresh = undefined;
      });
  }

  return pendingRefresh;
}
