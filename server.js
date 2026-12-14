import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { editImage, getProviderOptions } from './src/providers/index.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_BODY_BYTES = 14 * 1024 * 1024;
const MAX_PROMPT_CHARS = 3000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 8;
const rateBuckets = new Map();

loadEnvFile(path.join(ROOT, '.env'));

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const contents = readFileSync(filePath, 'utf8');
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] in process.env) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(payload));
}

function consumeRateLimit(request) {
  const address = request.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = (rateBuckets.get(address) || []).filter((time) => now - time < RATE_WINDOW_MS);
  if (bucket.length >= RATE_LIMIT) {
    rateBuckets.set(address, bucket);
    return false;
  }
  bucket.push(now);
  rateBuckets.set(address, bucket);
  return true;
}

async function readJsonBody(request) {
  if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    const error = new Error('Send the request as application/json.');
    error.status = 415;
    throw error;
  }
  const declaredLength = Number(request.headers['content-length'] || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    const error = new Error('The request is too large. Use an image under 10 MB.');
    error.status = 413;
    throw error;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) {
      const error = new Error('The request is too large. Use an image under 10 MB.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.status = 400;
    throw error;
  }
}

function decodeImage(image) {
  if (!image || !['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType)) {
    const error = new Error('Choose a PNG, JPEG, or WEBP image.');
    error.status = 400;
    throw error;
  }
  if (typeof image.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data) || image.data.length % 4 !== 0) {
    const error = new Error('The uploaded image data is invalid.');
    error.status = 400;
    throw error;
  }
  const buffer = Buffer.from(image.data, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES || buffer.toString('base64') !== image.data) {
    const error = new Error('Use an image smaller than 10 MB.');
    error.status = 413;
    throw error;
  }
  const validSignature = image.mimeType === 'image/png'
    ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : image.mimeType === 'image/jpeg'
      ? buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
      : buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!validSignature) {
    const error = new Error('The image content does not match its file type.');
    error.status = 400;
    throw error;
  }
  return buffer;
}

function serveStatic(request, response, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: 'Invalid request path.' });
    return;
  }
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`) || !existsSync(filePath)) {
    sendJson(response, 404, { error: 'Not found.' });
    return;
  }
  const contentTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml'
  };
  response.writeHead(200, {
    'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  });
  createReadStream(filePath).pipe(response);
}

export function createServer() {
  const server = createHttpServer(async (request, response) => {
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      sendJson(response, 400, { error: 'Invalid request URL.' });
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/providers') {
      sendJson(response, 200, { providers: getProviderOptions() });
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/edit') {
      if (!consumeRateLimit(request)) {
        sendJson(response, 429, { error: 'Too many edit requests. Wait a minute and try again.' });
        return;
      }
      try {
        const body = await readJsonBody(request);
        const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
        if (!prompt || prompt.length > MAX_PROMPT_CHARS) {
          sendJson(response, 400, { error: `Enter an editing prompt of 1-${MAX_PROMPT_CHARS} characters.` });
          return;
        }
        const imageBuffer = decodeImage(body.image);
        const result = await editImage({
          providerId: body.provider,
          prompt,
          imageBuffer,
          mimeType: body.image.mimeType
        });
        sendJson(response, 200, {
          provider: result.provider,
          model: result.model,
          image: {
            mimeType: result.mimeType,
            data: result.imageBuffer.toString('base64')
          }
        });
      } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 502;
        sendJson(response, status, { error: error.publicMessage || error.message || 'The edit request failed.' });
      }
      return;
    }

    if (request.method === 'GET' && !url.pathname.startsWith('/api/')) {
      serveStatic(request, response, url.pathname);
      return;
    }
    sendJson(response, 404, { error: 'Not found.' });
  });
  server.requestTimeout = 180_000;
  server.headersTimeout = 10_000;
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createServer();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => {
    console.log(`PIXELMIND AI ready at http://${host}:${port}`);
  });
}