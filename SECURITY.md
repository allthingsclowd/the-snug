# Security

**Found a hole? Please don't open a public issue.** Use **Report a vulnerability** under this repo's **Security** tab, and say
what you did and what happened. This is one person's project, so allow a few days for a reply.

Only the newest version is looked after. If you run a copy, keep it up to date.

Please test on your own copy (`npm start` is enough), never on somebody's family card room.

## What to know before running it

- Messages are encrypted on the way to the server but **not end to end**. Whoever runs the server can read them.
- People sign in with one-time links and stay signed in on that phone. There are no passwords.
- The database holds everybody's messages. So does every copy of it.
- What protects each part is explained in the [architecture guide](docs/kubernetes/architecture.md) and
  [infra/README.md](infra/README.md).
