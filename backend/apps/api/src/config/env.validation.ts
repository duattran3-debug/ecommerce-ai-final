import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';

export const LLM_PROVIDERS = ['mock', 'gemini', 'claude', 'openai'] as const;

export class EnvVars {
  @IsString() @IsNotEmpty() DATABASE_URL!: string;
  @IsString() @IsNotEmpty() REDIS_URL!: string;
  @IsString() @IsNotEmpty() JWT_SECRET!: string;
  @IsString() @IsNotEmpty() JWT_EXPIRES_IN!: string;
  @IsString() @IsNotEmpty() CORS_ORIGIN!: string;
  @IsString() @IsNotEmpty() PAYMENT_MOCK_SECRET!: string;

  @IsIn(LLM_PROVIDERS) LLM_PROVIDER!: (typeof LLM_PROVIDERS)[number];

  // Key/model are only required once a real provider is selected (mock needs none).
  @ValidateIf((o: EnvVars) => o.LLM_PROVIDER !== 'mock')
  @IsString()
  @IsNotEmpty()
  LLM_API_KEY?: string;

  @ValidateIf((o: EnvVars) => o.LLM_PROVIDER !== 'mock')
  @IsString()
  @IsNotEmpty()
  LLM_MODEL?: string;

  @IsOptional() @IsInt() @Min(1) @Max(65535) PORT: number = 3000;

  @IsOptional() @IsIn(['true', 'false']) MOMO_ENABLED?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_PARTNER_CODE?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_ACCESS_KEY?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_SECRET_KEY?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_API_URL?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_REDIRECT_URL?: string;

  @ValidateIf((o: EnvVars) => o.MOMO_ENABLED === 'true')
  @IsString()
  @IsNotEmpty()
  MOMO_IPN_URL?: string;
}

// Fail fast: throw at boot listing every missing/invalid variable.
export function validateEnv(config: Record<string, unknown>): EnvVars {
  const parsed = plainToInstance(EnvVars, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(parsed, { skipMissingProperties: false });
  if (errors.length > 0) {
    const lines = errors.map(
      (e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
    );
    throw new Error(
      `Invalid environment configuration:\n- ${lines.join('\n- ')}`,
    );
  }
  return parsed;
}
