Discord bot that rolls Overwatch heroes for you and your friends.

## Running with Docker Compose

Install Docker with the Compose plugin, then set `DISCORD_TOKEN` and `CLIENT_ID`
in your environment or in a `.env` file in the project directory:

```dotenv
DISCORD_TOKEN=your-bot-token
CLIENT_ID=your-discord-application-id
```

Run `docker compose up -d` to pull the latest published image and start the bot,
and `docker compose down` to stop it. Do not commit the `.env` file. If the
package is private, authenticate to GHCR before pulling it.

After CI succeeds on a push to `main`, the workflow checks whether the commit is
still current before publishing its image to `ghcr.io/feelthepover/ow-roll`
with `latest` and full commit SHA tags. The `latest` tag is the most recently
published image, not necessarily the current `main`: the branch can advance
during publication or a newer build can fail. Pin a published commit SHA tag
to identify its source commit, or an image digest for an immutable deployment.
Package visibility and access are controlled in GitHub Packages.

## Commands

Use `/roll` to roll a hero from each role for each comma-separated name. Use
`/roll-tank`, `/roll-damage`, or `/roll-support` to roll only that role.
Heroes are unique within each role for a given roll.
Provide non-empty names for up to 6 players with `/roll` or 12 players with a
single-role command. The number of players also cannot exceed the available
heroes in the selected role.
Command registration retries transient failures a bounded number of times;
permanent failures and exhausted retries are logged.

## Development

Use Node.js 24 and run `npm ci` followed by `npm run build`. Set the same
environment variables and run `npm start` to start the compiled bot, or
`npm run dev` for development. Run `npm run format` to format the project with
Prettier, `npm run format:check` to check formatting, and `npm test` to build
and run the tests.

The bundled hero list is a snapshot of the English role lists from the
[OverFast API](https://overfast-api.tekrop.fr/). The bot also refreshes those
lists from the API when a roll is requested, at most once per day after a
successful refresh. If a refresh fails, the bot logs the error, uses the last
available list, and retries on a later roll after an increasing, bounded delay.
The hero snapshot is checked against the API weekly by GitHub Actions and can
also be checked manually with `npm run check:heroes`. A failed check means the
snapshot differs or the API could not be reached; update the snapshot when
needed.
