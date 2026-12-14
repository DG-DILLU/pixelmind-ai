const byId = (id) => document.getElementById(id);
const state = { file: null, sourceUrl: '', resultUrl: '', resultMimeType: '', providers: [], view: 'source' };

const fileInput = byId('imageFile');
const dropZone = byId('dropZone');
const promptInput = byId('promptInput');
const providerSelect = byId('providerSelect');
const generateButton = byId('generateButton');
const displayImage = byId('displayImage');

function setError(message = '') {
  const element = byId('errorMessage');
  element.textContent = message;
  element.hidden = !message;
}

function selectedProvider() {
  return state.providers.find((provider) => provider.id === providerSelect.value);
}

function updateGenerateButton() {
  const provider = selectedProvider();
  generateButton.disabled = !state.file || !promptInput.value.trim() || !provider?.configured;
}

function setImage(file) {
  setError();
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    setError('Choose a PNG, JPEG, or WEBP image.');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    setError('This image is over 10 MB. Choose a smaller file.');
    return;
  }
  clearImageUrls();
  state.file = file;
  state.sourceUrl = URL.createObjectURL(file);
  state.resultUrl = '';
  state.resultMimeType = '';
  state.resultMimeType = '';
  byId('emptyCanvas').hidden = true;
  byId('imageView').hidden = false;
  displayImage.src = state.sourceUrl;
  byId('imageCaption').textContent = 'SOURCE IMAGE';
  byId('canvasLabel').textContent = file.name;
  byId('uploadTitle').textContent = file.name;
  byId('uploadDetail').textContent = `${formatBytes(file.size)} · ready to edit`;
  byId('clearImage').hidden = false;
  byId('imageDimensions').textContent = `${file.type.replace('image/', '').toUpperCase()} · ${formatBytes(file.size)}`;
  byId('resultMeta').textContent = 'LOCAL PREVIEW · SUBMIT TO SEND';
  byId('downloadButton').disabled = true;
  document.querySelector('[data-view="result"]').disabled = true;
  document.querySelector('[data-view="source"]').click();
  updateGenerateButton();
}

function clearImageUrls() {
  if (state.sourceUrl) URL.revokeObjectURL(state.sourceUrl);
  if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  state.sourceUrl = '';
  state.resultUrl = '';
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function showView(view) {
  state.view = view;
  const isResult = view === 'result' && Boolean(state.resultUrl);
  const imageUrl = isResult ? state.resultUrl : state.sourceUrl;
  if (imageUrl) displayImage.src = imageUrl;
  byId('imageCaption').textContent = isResult ? 'GENERATED RESULT' : 'SOURCE IMAGE';
  document.querySelectorAll('[data-view]').forEach((button) => {
    const active = button.dataset.view === (isResult ? 'result' : 'source');
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

async function loadProviders() {
  try {
    const response = await fetch('/api/providers');
    if (!response.ok) throw new Error('Provider status could not be loaded.');
    const payload = await response.json();
    state.providers = payload.providers || [];
    providerSelect.replaceChildren();
    for (const provider of state.providers) {
      const option = document.createElement('option');
      option.value = provider.id;
      option.textContent = provider.configured ? `${provider.label} · ready` : `${provider.label} · not configured`;
      option.disabled = !provider.configured;
      providerSelect.append(option);
    }
    const firstReady = state.providers.find((provider) => provider.configured);
    if (firstReady) {
      providerSelect.value = firstReady.id;
      providerSelect.disabled = false;
      byId('providerStatus').textContent = `${state.providers.filter((provider) => provider.configured).length} provider${state.providers.filter((provider) => provider.configured).length === 1 ? '' : 's'} ready`;
      byId('providerNote').textContent = firstReady.note;
    } else {
      providerSelect.disabled = true;
      providerSelect.innerHTML = '<option>No providers configured</option>';
      byId('providerStatus').textContent = 'Setup required';
      byId('providerNote').textContent = 'Add a provider API key to .env, then restart the local server.';
    }
  } catch (error) {
    byId('providerStatus').textContent = 'Server unavailable';
    byId('providerNote').textContent = error.message;
  }
  updateGenerateButton();
}

async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function generateEdit() {
  const provider = selectedProvider();
  if (!provider || !state.file) return;
  setError();
  generateButton.disabled = true;
  byId('loadingState').hidden = false;
  byId('imageView').hidden = true;
  byId('loadingProvider').textContent = `Sending image to ${provider.label}`;
  try {
    const data = await fileToBase64(state.file);
    const response = await fetch('/api/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: provider.id,
        prompt: promptInput.value.trim(),
        image: { mimeType: state.file.type, data }
      }),
      signal: AbortSignal.timeout(180_000)
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'The edit request failed.');
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    const imageBytes = Uint8Array.from(atob(payload.image.data), (character) => character.charCodeAt(0));
    state.resultUrl = URL.createObjectURL(new Blob([imageBytes], { type: payload.image.mimeType }));
    state.resultMimeType = payload.image.mimeType;
    byId('imageView').hidden = false;
    document.querySelector('[data-view="result"]').disabled = false;
    byId('downloadButton').disabled = false;
    byId('resultMeta').textContent = `${payload.provider.toUpperCase()} · ${payload.model}`;
    showView('result');
  } catch (error) {
    setError(error.name === 'TimeoutError' ? 'The provider took too long to respond. Check its status and try again.' : error.message);
    byId('imageView').hidden = false;
    showView(state.resultUrl ? 'result' : 'source');
  } finally {
    byId('loadingState').hidden = true;
    updateGenerateButton();
  }
}

fileInput.addEventListener('change', () => setImage(fileInput.files?.[0]));
promptInput.addEventListener('input', () => {
  byId('promptCount').textContent = `${promptInput.value.length} / 3000`;
  updateGenerateButton();
});
providerSelect.addEventListener('change', () => {
  const provider = selectedProvider();
  if (provider) byId('providerNote').textContent = provider.note;
  updateGenerateButton();
});
generateButton.addEventListener('click', generateEdit);
byId('chooseImageButton').addEventListener('click', () => fileInput.click());
byId('clearImage').addEventListener('click', () => {
  clearImageUrls();
  state.file = null;
  state.resultMimeType = '';
  fileInput.value = '';
  byId('emptyCanvas').hidden = false;
  byId('imageView').hidden = true;
  byId('clearImage').hidden = true;
  byId('uploadTitle').textContent = 'Choose an image';
  byId('uploadDetail').textContent = 'or drop it here';
  byId('canvasLabel').textContent = 'Waiting for an image';
  byId('imageDimensions').textContent = 'NO IMAGE LOADED';
  byId('resultMeta').textContent = 'LOCAL PREVIEW · SUBMIT TO SEND';
  byId('downloadButton').disabled = true;
  document.querySelector('[data-view="result"]').disabled = true;
  showView('source');
  updateGenerateButton();
});
byId('downloadButton').addEventListener('click', () => {
  if (!state.resultUrl) return;
  const link = document.createElement('a');
  link.href = state.resultUrl;
  const extension = state.resultMimeType === 'image/jpeg' ? 'jpg' : state.resultMimeType === 'image/webp' ? 'webp' : 'png';
  link.download = `pixelmind-edit-${Date.now()}.${extension}`;
  link.click();
});
document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => showView(button.dataset.view)));

dropZone.addEventListener('dragover', (event) => {
  event.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (event) => {
  event.preventDefault();
  dropZone.classList.remove('drag-over');
  setImage(event.dataTransfer.files?.[0]);
});

window.addEventListener('beforeunload', clearImageUrls);
loadProviders();