const bundledHeroes = require("../src/data/characters.json");
const { fetchLatestHeroData } = require("../dist/services/heroData");

function findDifferences(bundled, current) {
  return ["tank", "damage", "support"].flatMap((role) => {
    const snapshot = bundled[role].map((hero) => hero.name).sort();
    const live = current[role].map((hero) => hero.name).sort();
    return JSON.stringify(snapshot) === JSON.stringify(live)
      ? []
      : [{ role, snapshot, live }];
  });
}

async function checkHeroSnapshot() {
  return findDifferences(bundledHeroes, await fetchLatestHeroData());
}

if (require.main === module) {
  checkHeroSnapshot()
    .then((differences) => {
      if (differences.length === 0) {
        console.log("The bundled hero snapshot matches the OverFast API.");
        return;
      }
      for (const { role, snapshot, live } of differences) {
        console.error(
          `${role} differs:\n  snapshot: ${snapshot.join(", ")}\n  API: ${live.join(", ")}`,
        );
      }
      process.exitCode = 1;
    })
    .catch((error) => {
      console.error("Could not check the hero snapshot:", error);
      process.exitCode = 1;
    });
}

module.exports = { findDifferences, checkHeroSnapshot };
