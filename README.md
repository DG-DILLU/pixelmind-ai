# PIXELMIND AI

**A local-first image editing workspace with a pluggable set of AI image providers.** Bring an image, describe an edit, choose a configured provider, then review and download the result.

> Provider terms, model availability, and content policies apply to every request. PIXELMIND AI does not bypass provider safeguards. Keep API credentials on the server and never commit real secrets.

## Overview

PIXELMIND AI is a small self-hosted web application for prompt-guided edits to a reference image. The browser handles the workspace and local preview; a dependency-free Node.js server validates submissions and calls the selected provider. The project is intentionally transparent about where an image goes: it remains in the browser until Generate is pressed, then it is sent through the local server to the configured provider.

The app currently supports OpenAI Images, Stability AI Stable Image transform, and Replicate's FLUX Kontext Pro model. Configure one or more provider credentials to enable them in the provider selector.

## Features

- Image upload and drag-and-drop for PNG, JPEG, and WEBP, up to 10 MB.
- Prompt-guided edits from a selected source image.
- Provider selector with server-reported setup status.
- Original/result preview switch and generated-image download.
- Credentials stay in the local server environment; they are never returned to the browser.
- Input validation, request-size limits, basic per-address throttling, and security headers.
- No frontend framework, runtime package dependencies, database, or build step.

## Screenshots

Add real screenshots to `docs/images/` before publication. Suggested captures:

<!-- Screenshot placeholder: docs/images/workspace.png -->
<!-- Screenshot placeholder: docs/images/edit-result.png -->

Capture the workspace with a non-sensitive sample image and redact any local paths or account information.

## Technology Stack

- Node.js 20 or newer, using built-in HTTP, fetch, FormData, and test modules.
- HTML, CSS, and browser JavaScript modules.
- OpenAI Images edit endpoint, Stability AI Stable Image transform endpoint, and Replicate HTTP predictions API.
- GitHub Actions for syntax and API tests.

## Architecture

```text
Browser (public/)
  | same-origin JSON: image + prompt + provider id
  v
Node HTTP server (server.js)
  | validation, size/rate limits, credential lookup
  +--> OpenAI adapter (src/providers/openai.js)
  +--> Stability adapter (src/providers/stability.js)
  +--> Replicate adapter (src/providers/replicate.js)
  | normalized image response
  v
Browser preview and download
```

Provider keys are read only by the server from process environment or the ignored local `.env` file. No image is uploaded before the user submits a generation request. Once submitted, the chosen provider receives the source image and prompt under its own API terms and retention practices.

## How Image Editing Works

1. Select a supported image. The browser validates its declared type and size, creates a local preview, and keeps the original as a browser `File` object.
2. Enter an edit prompt and select a configured provider. The browser reads the file only after Generate is clicked.
3. The browser sends the image as base64 JSON to the local server. The server validates the base64 data, file signature, prompt length, and request size.
4. The provider adapter translates the normalized request into that provider's API format. The server adds the provider credential and calls the provider endpoint.
5. The adapter converts provider output to a normalized image response. The browser displays the result and offers a download.

Provider safeguards and terms are not overridden. Provider/model access, cost, request limits, image handling, and output formats vary. Replicate's configured adapter currently sends data URLs and therefore limits its input image to 256 KB; use OpenAI or Stability for larger supported uploads.

## Installation

### Requirements

- Node.js 20 or newer and npm.
- At least one API credential from a supported provider for live image edits. Provider accounts may require billing or model access.

### Fresh clone setup

```sh
git clone https://github.com/YOUR-USERNAME/pixelmind-ai.git
cd pixelmind-ai
npm ci
```

Copy `.env.example` to `.env`, then add at least one provider credential. Keep `.env` private and untracked.

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS/Linux:

```sh
cp .env.example .env
```

## Run Locally

```sh
npm run dev
```

Open <http://127.0.0.1:3000>. For a production-style local start, use `npm start`. There is no separate build step. Run `npm run check` and `npm test` to validate the source and API behavior.

By default, the server binds to loopback (`127.0.0.1`) only. Do not expose it to a public network without adding authentication, HTTPS, durable abuse controls, and a deployment-specific secret manager.

## API Key Configuration

Create `.env` from `.env.example` and fill in one or more credentials:

```dotenv
OPENAI_API_KEY=your-key-from-provider
STABILITY_API_KEY=your-key-from-provider
REPLICATE_API_TOKEN=your-token-from-provider
```

The strings above are examples, not valid credentials. Restart the server after changing `.env`. Do not paste keys into frontend code, issue reports, screenshots, or commits. If a key is exposed, revoke it with the provider and create a replacement.

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Local HTTP port. |
| `HOST` | No | `127.0.0.1` | Bind address; loopback is the safe local default. |
| `OPENAI_API_KEY` | For OpenAI | Empty | Server-side OpenAI credential. |
| `OPENAI_IMAGE_MODEL` | No | `gpt-image-2.6-sunburst` | OpenAI image-edit model id; use one enabled for your account. |
| `STABILITY_API_KEY` | For Stability AI | Empty | Server-side Stability AI credential. |
| `REPLICATE_API_TOKEN` | For Replicate | Empty | Server-side Replicate token. |
| `REPLICATE_IMAGE_MODEL` | No | `black-forest-labs/flux-kontext-pro` | Replicate `owner/model` identifier supported by the adapter's input schema. |

The Stability adapter uses the Stable Image transform endpoint, which selects the model through that endpoint; it does not accept a configurable model field here.

## Usage

1. Configure one or more provider keys in `.env`, then restart the app.
2. Choose a PNG, JPEG, or WEBP image or drop it in the source area.
3. Describe the requested changes and select a ready provider.
4. Review the disclosure, then press **Generate edit**. The image is sent to that provider.
5. Switch between Original and Result, then download the generated result.

The app does not save images or edit history on the server. Download any result you want to keep before leaving or refreshing the page.

## Troubleshooting

- **No providers configured:** Add at least one provider key to `.env` and restart the server.
- **`npm` or `node` not found:** Install Node.js 20+ from the official Node.js distribution, reopen the terminal, then rerun the setup commands.
- **Provider returns an error:** Check the key, account billing/access, selected model, prompt, provider status, and provider terms. Error responses intentionally do not echo raw provider payloads or credentials.
- **Replicate rejects the source image size:** This adapter currently accepts data URLs up to 256 KB. Resize the input or choose another configured provider.
- **Request is too large:** Use a supported image smaller than 10 MB. The JSON/base64 transport also has server-side overhead.
- **Image type mismatch:** Re-export the source as a non-animated PNG, JPEG, or WEBP.
- **Port is already in use:** Set another `PORT` in `.env`, for example `PORT=3001`, and restart.
- **Provider option stays disabled:** Confirm the corresponding key is in the project-root `.env` and restart the local server.

## API Integration

Provider-specific request and response notes are in [docs/api/README.md](docs/api/README.md). To add a provider, implement the normalized adapter contract, register it in `src/providers/index.js`, add its environment variable to `.env.example`, document its data handling, and add tests without using real credentials.

## Roadmap

- Add image masks and region-specific edits where provider APIs support them.
- Add configurable output size and quality controls per provider.
- Add optional local edit history with an explicit user-controlled storage location.
- Add accessibility and cross-browser checks to CI.
- Expand provider adapters and automated tests as upstream APIs stabilize.
- Add authenticated deployment support before enabling non-local network access.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Never include API keys, private source images, or personal data in commits, fixtures, logs, or screenshots. Provider additions must follow the provider's published API contract and terms.

## License

Released under the MIT License. See [LICENSE](LICENSE).

## GitHub Repository Details

- Suggested description: `A local-first AI image editing workspace with pluggable provider adapters.`
- Suggested topics: `ai-image-editing`, `image-editor`, `openai`, `stability-ai`, `replicate`, `nodejs`, `self-hosted`.