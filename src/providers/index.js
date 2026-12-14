import { editWithOpenAI } from './openai.js';
import { editWithStability } from './stability.js';
import { editWithReplicate } from './replicate.js';

const providers = {
  openai: {
    label: 'OpenAI',
    model: () => process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-sunburst',
    key: () => process.env.OPENAI_API_KEY,
    edit: editWithOpenAI,
    note: 'Image edit API'
  },
  stability: {
    label: 'Stability AI',
    model: () => 'Stable Image transform',
    key: () => process.env.STABILITY_API_KEY,
    edit: editWithStability,
    note: 'Image transform API'
  },
  replicate: {
    label: 'Replicate',
    model: () => process.env.REPLICATE_IMAGE_MODEL || 'black-forest-labs/flux-kontext-pro',
    key: () => process.env.REPLICATE_API_TOKEN,
    edit: editWithReplicate,
    note: 'Model-specific limits apply; data URL inputs up to 256 KB'
  }
};

export function getProviderOptions() {
  return Object.entries(providers).map(([id, provider]) => ({
    id,
    label: provider.label,
    model: provider.model(),
    configured: Boolean(provider.key()),
    note: provider.note
  }));
}

export async function editImage({ providerId, prompt, imageBuffer, mimeType }) {
  const provider = providers[providerId];
  if (!provider) {
    const error = new Error('Select a supported provider.');
    error.status = 400;
    throw error;
  }
  const apiKey = provider.key();
  if (!apiKey) {
    const error = new Error(`Add the ${provider.label} API credential to .env and restart the app.`);
    error.status = 503;
    throw error;
  }
  const result = await provider.edit({
    apiKey,
    model: provider.model(),
    prompt,
    imageBuffer,
    mimeType
  });
  return { ...result, provider: provider.label, model: provider.model() };
}