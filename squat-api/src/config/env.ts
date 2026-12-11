import { plainToInstance } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: string;

  @IsInt()
  @Min(1)
  PORT: number;

  @IsString()
  DATABASE_URL: string;

  @IsString()
  CORS_ORIGINS: string;

  /** The portfolio's Supabase project, whose access tokens sign users in. */
  @IsUrl({ require_tld: false, require_protocol: true })
  SUPABASE_URL: string;

  /**
   * Only for a project still on the legacy shared JWT secret. Unset, tokens
   * are checked against the project's published signing keys.
   */
  @IsOptional()
  @IsString()
  @MinLength(32)
  SUPABASE_JWT_SECRET?: string;

  /** Signs the read-only demo tokens. */
  @IsString()
  @MinLength(32)
  SESSION_JWT_SECRET: string;

  /** Turns on POST /auth/demo (read-only demo account). Off when unset. */
  @IsBoolean()
  DEMO_ENABLED: boolean;
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(
    EnvironmentVariables,
    {
      NODE_ENV: config.NODE_ENV,
      PORT: config.PORT,
      DATABASE_URL: config.DATABASE_URL,
      CORS_ORIGINS: config.CORS_ORIGINS,
      SUPABASE_URL: config.SUPABASE_URL,
      SUPABASE_JWT_SECRET: emptyToUndefined(config.SUPABASE_JWT_SECRET),
      SESSION_JWT_SECRET: config.SESSION_JWT_SECRET,
      DEMO_ENABLED: parseFlag(config.DEMO_ENABLED),
    },
    { enableImplicitConversion: true },
  );
  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  parseCorsOrigins(validated.CORS_ORIGINS);
  return validated;
}

export function parseCorsOrigins(value: string): string[] {
  const origins = value
    .split(',')
    .map(normalizeOrigin)
    .filter((origin) => origin.length > 0);
  if (origins.length === 0) {
    throw new Error(
      'Invalid environment configuration: CORS_ORIGINS must list at least one browser origin',
    );
  }
  return origins;
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/^['"]+|['"]+$/g, '').replace(/\/$/, '');
}

function emptyToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

/** "true"/"1" (any case) is on; anything else, including unset, is off. */
export function parseFlag(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  return typeof value === 'string' && ['true', '1'].includes(value.trim().toLowerCase());
}
