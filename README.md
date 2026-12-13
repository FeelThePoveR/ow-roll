Discord bot that rolls Overwatch heroes for you and your friends.

## Running with Docker Compose

Install Docker with the Compose plugin, then set `DISCORD_TOKEN` and `CLIENT_ID`
in your environment or in a `.env` file in the project directory:

```dotenv
DISCORD_TOKEN=your-bot-token
CLIENT_ID=your-discord-application-id
```

Run `docker compose up --build -d` to start the bot and `docker compose down`
to stop it. Do not commit the `.env` file.

## Development

Use Node.js 24 and run `npm ci` followed by `npm run build`. Set the same
environment variables and run `npm start` to start the compiled bot, or
`npm run dev` for development.

The bundled hero list is a snapshot of the English role lists from the
[OverFast API](https://overfast-api.tekrop.fr/). The bot also refreshes those
lists from the API when a roll is requested, at most once per day.
