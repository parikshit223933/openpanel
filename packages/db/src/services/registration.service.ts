import { db } from '../prisma-client';

/**
 * Whether a *new* user may be created right now.
 *
 * This must only be consulted at the point where we know the account does not
 * exist yet. Calling it before an identity is known (e.g. when kicking off an
 * OAuth redirect) would reject returning users too, since we cannot tell a
 * sign-in from a sign-up at that stage.
 */
export async function getIsRegistrationAllowed(inviteId?: string | null) {
  // ALLOW_REGISTRATION is always undefined in cloud
  if (process.env.ALLOW_REGISTRATION === undefined) {
    return true;
  }

  // Self-hosting logic
  // 1. First user is always allowed
  const count = await db.user.count();
  if (count === 0) {
    return true;
  }

  // 2. If there is an invite, check if it is valid
  if (inviteId) {
    if (process.env.ALLOW_INVITATION === 'false') {
      return false;
    }

    const invite = await db.invite.findUnique({
      where: {
        id: inviteId,
      },
    });

    return !!invite;
  }

  // 3. Otherwise, check if general registration is allowed
  return process.env.ALLOW_REGISTRATION !== 'false';
}

/**
 * Whether a user may create a new organization right now.
 *
 * With ALLOW_ORGANIZATION_CREATION="false" only the first organization of a
 * fresh install can be created; after that people join existing
 * organizations through invites. Unset keeps today's behaviour, where any
 * signed-in user can create one.
 */
export async function getIsOrganizationCreationAllowed() {
  if (process.env.ALLOW_ORGANIZATION_CREATION !== 'false') {
    return true;
  }

  const count = await db.organization.count();
  return count === 0;
}
