import { describe, expect, it } from 'vitest';
import {
  AUTH_PROVIDERS,
  getEnabledAuthProviders,
  isAuthProviderEnabled,
} from './auth-providers';

describe('getEnabledAuthProviders', () => {
  it('enables every provider when unset', () => {
    expect(getEnabledAuthProviders(undefined)).toEqual([...AUTH_PROVIDERS]);
  });

  it('enables every provider when empty', () => {
    expect(getEnabledAuthProviders('')).toEqual([...AUTH_PROVIDERS]);
    expect(getEnabledAuthProviders(' , ')).toEqual([...AUTH_PROVIDERS]);
  });

  it('restricts to the listed providers', () => {
    expect(getEnabledAuthProviders('google')).toEqual(['google']);
    expect(getEnabledAuthProviders('github,google')).toEqual([
      'google',
      'github',
    ]);
  });

  it('ignores case and whitespace', () => {
    expect(getEnabledAuthProviders(' Google , EMAIL ')).toEqual([
      'email',
      'google',
    ]);
  });

  it('ignores unknown names', () => {
    expect(getEnabledAuthProviders('google,saml')).toEqual(['google']);
  });

  it('falls back to every provider when nothing valid is listed', () => {
    expect(getEnabledAuthProviders('gogle')).toEqual([...AUTH_PROVIDERS]);
  });
});

describe('isAuthProviderEnabled', () => {
  it('allows everything when unset', () => {
    for (const provider of AUTH_PROVIDERS) {
      expect(isAuthProviderEnabled(provider, undefined)).toBe(true);
    }
  });

  it('blocks email and github when only google is listed', () => {
    expect(isAuthProviderEnabled('google', 'google')).toBe(true);
    expect(isAuthProviderEnabled('email', 'google')).toBe(false);
    expect(isAuthProviderEnabled('github', 'google')).toBe(false);
  });
});
