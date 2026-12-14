const ENDPOINT = 'https://api.stability.ai/v2beta/stable-image/edit/transform';

export async function editWithStability({ apiKey, prompt, imageBuffer, mimeType }) {
  const form = new FormData();
  form.set('image', new Blob([imageBuffer], { type: mimeType }), `source.${extensionFor(mimeType)}`);
  form.set('prompt', prompt);
  form.set('strength', '0.65');
  form.set('output_format', 'png');
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'image/*' },
    body: form,
    signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) {
    throw new Error(`Stability AI image transform failed (HTTP ${response.status}). Check account access and provider usage policies.`);
  }
  const result = Buffer.from(await response.arrayBuffer());
  const mimeTypeOut = response.headers.get('content-type')?.split(';')[0] || 'image/png';
  if (!mimeTypeOut.startsWith('image/') || !result.length) throw new Error('Stability AI returned no image.');
  return { imageBuffer: result, mimeType: mimeTypeOut };
}

function extensionFor(mimeType) {
  return mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png';
}