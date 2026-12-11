export const AUTH_PROVIDERS = ['email', 'google', 'github'] as const;

export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const AUTH_PROVIDER_LABELS: Record<AuthProvider, string> = {
  email: 'email and password',
  google: 'Google',
  github: 'GitHub',
};

/**
 * The sign-in methods this instance accepts, read from AUTH_PROVIDERS
 * (comma-separated, e.g. "google" or "google,github").
 *
 * Unset or empty means every method is on, which is the behaviour without
 * this setting. Unknown names are ignored; if nothing valid is left the
 * value is treated as unset, so a typo cannot lock every user out.
 */
export function getEnabledAuthProviders(
  value: string | undefined = process.env.AUTH_PROVIDERS
): AuthProvider[] {
  const requested = (value ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  const enabled = AUTH_PROVIDERS.filter((provider) =>
    requested.includes(provider)
  );

  return enabled.length > 0 ? enabled : [...AUTH_PROVIDERS];
}

export function isAuthProviderEnabled(
  provider: AuthProvider,
  value: string | undefined = process.env.AUTH_PROVIDERS
): boolean {
  return getEnabledAuthProviders(value).includes(provider);
}
