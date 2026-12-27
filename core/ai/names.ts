export const PROVIDERS = [
  { id: 'anthropic', name: 'Claude (Anthropic)', keys: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', name: 'OpenAI', keys: 'https://platform.openai.com/api-keys' },
  { id: 'google', name: 'Gemini (Google)', keys: 'https://aistudio.google.com/apikey' },
  { id: 'custom', name: 'Another service', keys: '' },
] as const
