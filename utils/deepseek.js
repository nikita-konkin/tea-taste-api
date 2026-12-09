// DeepSeek chat completions, used to turn a tasting transcript into form fields.
//
// DeepSeek has no schema-constrained output, only a JSON mode that guarantees
// the reply parses. So the schema travels inside the system prompt, which is
// also what JSON mode asks for: the prompt must say "JSON" and show the shape.
//
// Thinking is switched off. It is on by default, and an extraction is answered
// inside one HTTP request: a minute of reasoning would outlast the proxy.
const base = () => process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
const model = () => process.env.DEEPSEEK_MODEL || 'deepseek-flash';

const isConfigured = () => Boolean(process.env.DEEPSEEK_API_KEY);

const instruction = (system, schema) => (schema
  ? `${system || ''}\n\nОтветь одним JSON-объектом строго по этой JSON Schema. Все ключи обязательны; если данных нет — null:\n${JSON.stringify(schema)}`
  : system);

const complete = async ({
  system, user, schema, maxTokens = 4000, temperature = 0,
}) => {
  if (!isConfigured()) return { ok: false, reason: 'DeepSeek не настроен (DEEPSEEK_API_KEY)' };
  const prompt = instruction(system, schema);
  const body = {
    model: model(),
    messages: [...(prompt ? [{ role: 'system', content: prompt }] : []), { role: 'user', content: user }],
    thinking: { type: 'disabled' },
    temperature,
    max_tokens: maxTokens,
    stream: false,
    ...(schema ? { response_format: { type: 'json_object' } } : {}),
  };
  let res;
  try {
    res = await fetch(`${base()}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55000),
    });
  } catch (err) {
    return { ok: false, reason: `DeepSeek недоступен: ${err.message}` };
  }
  const text = await res.text();
  if (!res.ok) return { ok: false, reason: `DeepSeek ${res.status}: ${text.slice(0, 300)}` };
  let json;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'DeepSeek вернул неразборчивый ответ' };
  }
  const choice = json.choices && json.choices[0];
  if (!choice) return { ok: false, reason: 'DeepSeek не вернул вариантов ответа' };
  // "length" means max_tokens cut the reply off: the JSON is incomplete and
  // parsing it would silently drop the tail of the brewings array.
  if (choice.finish_reason === 'length') return { ok: false, reason: 'Ответ модели обрезан — не хватило max_tokens' };
  const content = (choice.message && choice.message.content) || '';
  // JSON mode answers with nothing but spaces when it could not produce JSON,
  // even with finish_reason "stop".
  if (schema && !content.trim()) return { ok: false, reason: 'DeepSeek вернул пустой ответ' };
  return {
    ok: true, text: content, usage: json.usage || {}, modelVersion: json.model || '',
  };
};

module.exports = { complete, isConfigured };
