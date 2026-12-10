import { validateEnv } from './env.validation';

const base = {
  DATABASE_URL: 'postgresql://x',
  REDIS_URL: 'redis://x',
  JWT_SECRET: 's',
  JWT_EXPIRES_IN: '15m',
  CORS_ORIGIN: 'http://localhost:5173',
  PAYMENT_MOCK_SECRET: 'p',
  LLM_PROVIDER: 'mock',
};

describe('validateEnv', () => {
  it('accepts mock provider without key/model and defaults PORT', () => {
    expect(validateEnv({ ...base }).PORT).toBe(3000);
  });
  it('coerces PORT from string', () => {
    expect(validateEnv({ ...base, PORT: '4000' }).PORT).toBe(4000);
  });
  it('fails fast listing every missing variable', () => {
    expect(() =>
      validateEnv({ ...base, JWT_SECRET: '', DATABASE_URL: undefined }),
    ).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
  });
  it('requires key and model for a real provider', () => {
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'gemini' })).toThrow(
      /LLM_API_KEY/,
    );
    expect(
      validateEnv({
        ...base,
        LLM_PROVIDER: 'gemini',
        LLM_API_KEY: 'k',
        LLM_MODEL: 'm',
      }),
    ).toBeDefined();
  });
  it('rejects unknown provider', () => {
    expect(() => validateEnv({ ...base, LLM_PROVIDER: 'foo' })).toThrow(
      /LLM_PROVIDER/,
    );
  });
});
