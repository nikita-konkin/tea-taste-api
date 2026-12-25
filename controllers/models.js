const fs = require('fs');
const path = require('path');

const DEFAULT_MANIFEST = {
  version: 1,
  runtime: {
    speech: 'sherpa-onnx-2.0.4',
    llm: 'llama.cpp-b13171',
  },
  models: [
    {
      id: 'gigaam-v4-ctc-int8',
      kind: 'speech',
      name: 'GigaAM v4 CTC (int8) + Silero VAD',
      license: 'MIT',
      minRamGb: 6,
      sizeBytes: 254000000,
      available: false,
      files: [],
    },
    {
      id: 'qwen3-1.7b-q4_k_m',
      kind: 'llm',
      name: 'Qwen3 1.7B Instruct (Q4_K_M)',
      license: 'Apache-2.0',
      minRamGb: 6,
      sizeBytes: 1180000000,
      available: false,
      files: [],
    },
    {
      id: 'qwen3-4b-q4_k_m',
      kind: 'llm',
      name: 'Qwen3 4B Instruct (Q4_K_M)',
      license: 'Apache-2.0',
      minRamGb: 8,
      sizeBytes: 2680000000,
      available: false,
      files: [],
    },
  ],
};

function readManifest() {
  const configured = process.env.MODEL_MANIFEST_PATH;
  if (!configured) return DEFAULT_MANIFEST;
  try {
    const raw = fs.readFileSync(path.resolve(configured), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.models)) return parsed;
  } catch (err) {
    console.warn('Could not read MODEL_MANIFEST_PATH, serving default manifest:', err.message);
  }
  return DEFAULT_MANIFEST;
}

module.exports.getManifest = (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  return res.send(readManifest());
};
