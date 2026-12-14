const API_ROOT = 'https://api.replicate.com/v1';
const MAX_DATA_URL_BYTES = 256 * 1024;
const POLL_INTERVAL_MS = 1200;
const MAX_WAIT_MS = 120_000;

export async function editWithReplicate({ apiKey, model, prompt, imageBuffer, mimeType }) {
  if (imageBuffer.length > MAX_DATA_URL_BYTES) {
    const error = new Error('Replicate data URL inputs are limited to 256 KB in this app. Choose a smaller image or use another configured provider.');
    error.status = 413;
    throw error;
  }
  const response = await fetch(`${API_ROOT}/models/${encodeURIComponentModel(model)}/predictions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Prefer: 'wait=60'
    },
    body: JSON.stringify({
      input: {
        input_image: `data:${mimeType};base64,${imageBuffer.toString('base64')}`,
        prompt,
        output_format: 'png'
      }
    }),
    signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) {
    throw new Error(`Replicate prediction could not be started (HTTP ${response.status}). Check the model, account access, and provider usage policies.`);
  }
  let prediction = await response.json();
  const deadline = Date.now() + MAX_WAIT_MS;
  while (['starting', 'processing'].includes(prediction.status) && prediction.urls?.get && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const poll = await fetch(prediction.urls.get, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000)
    });
    if (!poll.ok) throw new Error(`Replicate prediction status failed (HTTP ${poll.status}).`);
    prediction = await poll.json();
  }
  if (prediction.status !== 'succeeded') {
    throw new Error(prediction.status === 'failed'
      ? 'Replicate could not complete this edit. Check the selected model and its input schema.'
      : 'Replicate is still processing. Try again in a moment.');
  }
  const outputUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  const output = safeReplicateUrl(outputUrl);
  const imageResponse = await fetch(output, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  if (!imageResponse.ok) throw new Error('The generated image could not be downloaded from Replicate.');
  const imageBufferOut = Buffer.from(await imageResponse.arrayBuffer());
  if (!imageResponse.headers.get('content-type')?.startsWith('image/') || !imageBufferOut.length) {
    throw new Error('Replicate returned an invalid image response.');
  }
  return {
    imageBuffer: imageBufferOut,
    mimeType: imageResponse.headers.get('content-type').split(';')[0]
  };
}

function encodeURIComponentModel(model) {
  const parts = model.split('/');
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part))) {
    const error = new Error('REPLICATE_IMAGE_MODEL must use the owner/model format.');
    error.status = 500;
    throw error;
  }
  return parts.map(encodeURIComponent).join('/');
}

function safeReplicateUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Replicate returned an invalid output URL.');
  }
  const allowedHost = url.hostname === 'replicate.delivery' || url.hostname.endsWith('.replicate.delivery');
  if (url.protocol !== 'https:' || !allowedHost) throw new Error('Replicate returned an unexpected output host.');
  return url;
}