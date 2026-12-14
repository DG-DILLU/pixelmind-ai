const ENDPOINT = 'https://api.openai.com/v1/images/edits';

export async function editWithOpenAI({ apiKey, model, prompt, imageBuffer, mimeType }) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      images: [{ image_url: `data:${mimeType};base64,${imageBuffer.toString('base64')}` }],
      model,
      prompt,
      output_format: 'png',
      size: 'auto'
    }),
    signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) {
    throw new Error(`OpenAI image edit failed (HTTP ${response.status}). Check the model, account access, and provider usage policies.`);
  }
  const payload = await response.json();
  const encoded = payload.data?.[0]?.b64_json;
  if (typeof encoded !== 'string' || !encoded) throw new Error('OpenAI returned no edited image.');
  return { imageBuffer: Buffer.from(encoded, 'base64'), mimeType: 'image/png' };
}