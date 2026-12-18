# Birthday Tracker

A Discord bot that stores birthdays by `DD-MM` and sends one scheduled reminder using the configured delivery method.

## Setup

1. Install Node.js 18 or later.
2. Run `npm install`.
3. Copy `.env.template` to `.env` and set `TOKEN`, `CLIENT_ID`, and `OWNER_ID`.
4. In the Discord Developer Portal, enable the **User Install** integration type. Use an install link with the `applications.commands` scope; user-installed commands can be used in servers, bot DMs, and private channels. The app also supports a guild installation for channel delivery.
5. Set `OWNER_ID` to the Discord ID of the person who administers the allowlist. The owner is automatically allowed. Add other allowed IDs with `/access add user:<member>`.
6. Run `npm run register-commands` once, then start it with `npm start`.

Every command is restricted to the user allowlist, regardless of server permissions. `OWNER_ID` is always allowed; additional users are stored in `src/data/access.json`. The owner can use `/access add`, `/access remove`, and `/access list`; allowed users can use `/access list`. No Manage Server permission is required for access.

`/birthday all` lists every record, `/birthday next` shows the nearest birthday or birthdays, `/birthday upcoming` shows the next 30 days by default (or a chosen range up to 365 days), and `/birthday find user:<member>` looks up one member.

## Data and behavior

Birthday records are JSON arrays in `src/data/DD-MM.json`. Settings are stored in `src/data/settings.json`. Both paths are resolved relative to the project files, so starting the bot from another working directory does not change where it reads data.

This version uses one shared birthday list and one shared notification configuration for the bot process. If the bot is installed in multiple servers, those servers currently share birthday records and settings. Keep it in one server unless that shared behavior is intended.

Time uses 24-hour `HH:mm`; timezone uses an IANA timezone such as `Europe/Oslo`. The scheduler checks once per minute, so the process must be running around the configured delivery time.

## Tests

- `npm test` runs the JSON manager test. It restores the birthday files it temporarily changes.
- `npm run test:scheduler` exercises scheduled channel delivery with a mock channel.
- `npm run test:scheduler:discord` sends a real test message to `TEST_CHANNEL_ID`; configure those variables in `.env` before running it.
