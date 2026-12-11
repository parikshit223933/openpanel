import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getOrganizationAccess: vi.fn(),
  getProjectAccess: vi.fn(),
  getClientAccess: vi.fn(),
  getIsOrganizationCreationAllowed: vi.fn(),
  getIsRegistrationAllowed: vi.fn(),
  getUserAccount: vi.fn(),
  getUserById: vi.fn(),
  getOrganizationById: vi.fn(),
  getId: vi.fn(),
  projectFindUnique: vi.fn(),
  projectCreate: vi.fn(),
  projectUpdate: vi.fn(),
  clientFindUnique: vi.fn(),
  clientCreate: vi.fn(),
  clientUpdate: vi.fn(),
  clientDelete: vi.fn(),
  organizationCreate: vi.fn(),
  memberCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('@openpanel/db', () => ({
  db: {
    project: {
      findUnique: m.projectFindUnique,
      create: m.projectCreate,
      update: m.projectUpdate,
    },
    client: {
      findUnique: m.clientFindUnique,
      create: m.clientCreate,
      update: m.clientUpdate,
      delete: m.clientDelete,
    },
    organization: { create: m.organizationCreate },
    member: { create: m.memberCreate },
    $transaction: m.transaction,
  },
  getOrganizationAccess: m.getOrganizationAccess,
  getProjectAccess: m.getProjectAccess,
  getClientAccess: m.getClientAccess,
  getIsOrganizationCreationAllowed: m.getIsOrganizationCreationAllowed,
  getIsRegistrationAllowed: m.getIsRegistrationAllowed,
  getUserAccount: m.getUserAccount,
  getUserById: m.getUserById,
  getOrganizationById: m.getOrganizationById,
  getId: m.getId,
  runWithAlsSession: (_id: unknown, fn: () => unknown) => fn(),
  connectUserToOrganization: vi.fn(),
  decrypt: vi.fn(),
  encrypt: vi.fn(),
  getShareOverviewById: vi.fn(),
  getClientByIdCached: vi.fn(),
  getProjectByIdCached: vi.fn(),
  getProjects: vi.fn(),
  getProjectWithClients: vi.fn(),
}));

// No Redis in unit tests: the rate limiter becomes a pass-through.
vi.mock('@openpanel/redis', () => ({ getRedisCache: () => ({}) }));
vi.mock('@trpc-limiter/redis', () => ({
  createTrpcRedisLimiter:
    () =>
    ({ next }: { next: () => unknown }) =>
      next(),
  defaultFingerPrint: () => 'test',
}));
vi.mock('@openpanel/email', () => ({ sendEmail: vi.fn() }));

import { authRouter } from './auth';
import { clientRouter } from './client';
import { onboardingRouter } from './onboarding';
import { projectRouter } from './project';

const ORIGINAL_ENV = { ...process.env };

function ctx(userId: string | null = null) {
  return {
    req: { log: { info: vi.fn(), error: vi.fn() }, cookies: {} },
    res: {},
    session: userId
      ? { userId, session: { id: 'session-1' }, user: { id: userId } }
      : { userId: null, session: null, user: null },
    setCookie: vi.fn(),
    cookies: {},
  } as any;
}

const ADMIN = { role: 'org:admin' };
const MEMBER = { role: 'org:member' };

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV };
  delete process.env.AUTH_PROVIDERS;
  // Membership checks done by enforceAccess pass; role checks decide.
  m.getProjectAccess.mockResolvedValue(true);
  m.getOrganizationAccess.mockResolvedValue(MEMBER);
  m.getUserAccount.mockResolvedValue(null);
  m.getIsRegistrationAllowed.mockResolvedValue(true);
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('AUTH_PROVIDERS=google turns off password auth', () => {
  beforeEach(() => {
    process.env.AUTH_PROVIDERS = 'google';
  });

  it('rejects email sign-in before looking the user up', async () => {
    await expect(
      authRouter
        .createCaller(ctx())
        .signInEmail({ email: 'a@example.com', password: 'secret123' })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('email and password is disabled'),
    });
    expect(m.getUserAccount).not.toHaveBeenCalled();
  });

  it('rejects email sign-up', async () => {
    await expect(
      authRouter.createCaller(ctx()).signUpEmail({
        email: 'a@example.com',
        password: 'secret123',
        confirmPassword: 'secret123',
        firstName: 'A',
        lastName: 'B',
      } as any)
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(m.getIsRegistrationAllowed).not.toHaveBeenCalled();
  });

  it('rejects password reset requests', async () => {
    await expect(
      authRouter
        .createCaller(ctx())
        .requestResetPassword({ email: 'a@example.com' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('rejects GitHub sign-in', async () => {
    await expect(
      authRouter.createCaller(ctx()).signInOAuth({ provider: 'github' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('still starts Google sign-in', async () => {
    const res = await authRouter
      .createCaller(ctx())
      .signInOAuth({ provider: 'google' });
    expect(res.type).toBe('google');
    expect(res.url).toContain('accounts.google.com');
  });
});

describe('AUTH_PROVIDERS unset keeps every method', () => {
  it('lets email sign-in reach the user lookup', async () => {
    await expect(
      authRouter
        .createCaller(ctx())
        .signInEmail({ email: 'a@example.com', password: 'secret123' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(m.getUserAccount).toHaveBeenCalledOnce();
  });

  it('starts GitHub sign-in', async () => {
    const res = await authRouter
      .createCaller(ctx())
      .signInOAuth({ provider: 'github' });
    expect(res.type).toBe('github');
  });
});

describe('API clients are admin-only', () => {
  const input = {
    name: 'Backend',
    projectId: 'project-a',
    organizationId: 'org-a',
  };

  it('blocks a member from creating one', async () => {
    await expect(
      clientRouter.createCaller(ctx('user-1')).create(input)
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Only organization admins can create API clients',
    });
    expect(m.clientCreate).not.toHaveBeenCalled();
  });

  it('lets an admin create one for a project in the same organization', async () => {
    m.getOrganizationAccess.mockResolvedValue(ADMIN);
    m.projectFindUnique.mockResolvedValue({ organizationId: 'org-a' });
    m.clientCreate.mockResolvedValue({ id: 'client-1' });

    const res = await clientRouter.createCaller(ctx('user-1')).create(input);
    expect(res.id).toBe('client-1');
    expect(res.secret).toMatch(/^sec_/);
  });

  it('rejects a project from another organization', async () => {
    m.getOrganizationAccess.mockResolvedValue(ADMIN);
    m.projectFindUnique.mockResolvedValue({ organizationId: 'org-b' });

    await expect(
      clientRouter.createCaller(ctx('user-1')).create(input)
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(m.clientCreate).not.toHaveBeenCalled();
  });

  it('blocks a member from renaming or deleting one', async () => {
    m.clientFindUnique.mockResolvedValue({ organizationId: 'org-a' });
    const caller = clientRouter.createCaller(ctx('user-1'));

    await expect(
      caller.update({ id: 'client-1', name: 'x' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller.remove({ id: 'client-1' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(m.clientUpdate).not.toHaveBeenCalled();
    expect(m.clientDelete).not.toHaveBeenCalled();
  });

  it('lets an admin delete one', async () => {
    m.getOrganizationAccess.mockResolvedValue(ADMIN);
    m.clientFindUnique.mockResolvedValue({ organizationId: 'org-a' });

    await expect(
      clientRouter.createCaller(ctx('user-1')).remove({ id: 'client-1' })
    ).resolves.toBe(true);
    expect(m.clientDelete).toHaveBeenCalledOnce();
  });
});

describe('project deletion is admin-only', () => {
  beforeEach(() => {
    m.projectFindUnique.mockResolvedValue({ organizationId: 'org-a' });
  });

  it('blocks a member', async () => {
    await expect(
      projectRouter
        .createCaller(ctx('user-1'))
        .delete({ projectId: 'project-a' })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Only organization admins can delete projects',
    });
    expect(m.projectUpdate).not.toHaveBeenCalled();
  });

  it('lets an admin schedule it', async () => {
    m.getOrganizationAccess.mockResolvedValue(ADMIN);

    await expect(
      projectRouter
        .createCaller(ctx('user-1'))
        .delete({ projectId: 'project-a' })
    ).resolves.toBe(true);
    expect(m.projectUpdate).toHaveBeenCalledOnce();
  });
});

describe('onboarding', () => {
  const base = {
    project: 'Website',
    domain: null,
    cors: [],
    website: false,
    app: false,
    backend: true,
    timezone: 'UTC',
  };

  beforeEach(() => {
    m.getUserById.mockResolvedValue({ id: 'user-1', email: 'u@example.com' });
  });

  it('blocks a new organization when creation is turned off', async () => {
    m.getIsOrganizationCreationAllowed.mockResolvedValue(false);

    await expect(
      onboardingRouter
        .createCaller(ctx('user-1'))
        .project({ ...base, organization: 'New Org' } as any)
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: expect.stringContaining('Creating organizations is disabled'),
    });
    expect(m.transaction).not.toHaveBeenCalled();
    expect(m.projectCreate).not.toHaveBeenCalled();
  });

  it('allows a new organization when creation is on', async () => {
    m.getIsOrganizationCreationAllowed.mockResolvedValue(true);
    m.getId.mockResolvedValue('new-org');
    m.transaction.mockResolvedValue([{ id: 'new-org' }]);
    m.projectCreate.mockResolvedValue({ id: 'website', name: 'Website' });
    m.clientCreate.mockResolvedValue({ id: 'client-1', projectId: 'website' });

    const res = await onboardingRouter
      .createCaller(ctx('user-1'))
      .project({ ...base, organization: 'New Org' } as any);
    expect(res.projectId).toBe('website');
  });

  it('blocks a member from adding a project to an existing organization', async () => {
    await expect(
      onboardingRouter
        .createCaller(ctx('user-1'))
        .project({ ...base, organizationId: 'org-a' } as any)
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'Only organization admins can create projects',
    });
    expect(m.projectCreate).not.toHaveBeenCalled();
  });

  it('lets an admin add a project to an existing organization', async () => {
    m.getOrganizationAccess.mockResolvedValue(ADMIN);
    m.getOrganizationById.mockResolvedValue({ id: 'org-a' });
    m.getId.mockResolvedValue('website');
    m.projectCreate.mockResolvedValue({ id: 'website', name: 'Website' });
    m.clientCreate.mockResolvedValue({ id: 'client-1', projectId: 'website' });

    const res = await onboardingRouter
      .createCaller(ctx('user-1'))
      .project({ ...base, organizationId: 'org-a' } as any);
    expect(res.projectId).toBe('website');
    expect(m.getIsOrganizationCreationAllowed).not.toHaveBeenCalled();
  });
});
