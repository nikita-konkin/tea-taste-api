const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const app = require('../app');

describe('GET /models/manifest', () => {
  const prevPath = process.env.MODEL_MANIFEST_PATH;

  afterEach(() => {
    if (prevPath === undefined) delete process.env.MODEL_MANIFEST_PATH;
    else process.env.MODEL_MANIFEST_PATH = prevPath;
  });

  test('returns the default versioned manifest when MODEL_MANIFEST_PATH is unset', async () => {
    delete process.env.MODEL_MANIFEST_PATH;
    const res = await request(app).get('/models/manifest');
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(1);
    expect(res.body.models.map((m) => m.id)).toEqual(
      expect.arrayContaining(['gigaam-v4-ctc-int8', 'qwen3-1.7b-q4_k_m', 'qwen3-4b-q4_k_m']),
    );
  });

  test('serves a configured manifest file when MODEL_MANIFEST_PATH points to valid JSON', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tea-manifest-'));
    const file = path.join(dir, 'manifest.json');
    const custom = {
      version: 2,
      runtime: { speech: 'sherpa-onnx-2.0.4', llm: 'llama.cpp-b13171' },
      models: [{
        id: 'gigaam-v4-ctc-int8',
        kind: 'speech',
        name: 'GigaAM v4',
        license: 'MIT',
        minRamGb: 6,
        sizeBytes: 1234,
        available: true,
        files: [{ name: 'asr.json', url: '/models/files/asr.json', sha256: 'a'.repeat(64), sizeBytes: 1234 }],
      }],
    };
    fs.writeFileSync(file, JSON.stringify(custom));
    process.env.MODEL_MANIFEST_PATH = file;
    try {
      const res = await request(app).get('/models/manifest');
      expect(res.status).toBe(200);
      expect(res.body).toEqual(custom);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
