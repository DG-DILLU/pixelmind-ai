# Contributing

Thanks for helping improve PIXELMIND AI. Keep changes focused, document provider-specific behavior, and avoid committing user data or secrets.

## Development Setup

1. Install Node.js 20 or newer.
2. Run `npm ci`.
3. Copy `.env.example` to `.env` only if you need to exercise a provider locally. Use your own private credentials; never put them in tests or commits.
4. Run `npm run check` and `npm test` before opening a pull request.

No live provider key is needed for the automated tests. Keep test coverage focused on the changed behavior and mock provider network requests.

## Pull Requests

- Explain the user-visible change and any provider/API assumptions.
- Include tests for behavior changes and update the README/API docs when configuration or data handling changes.
- Check that `.env`, generated images, local logs, and personal information are not staged.
- Keep dependencies minimal and justify any new runtime dependency.
- Do not add code intended to evade provider safeguards, terms, or account controls.

## Reporting Issues

Include your operating system, Node version, steps to reproduce, and sanitized error messages. Do not attach API keys, private images, or raw request headers.