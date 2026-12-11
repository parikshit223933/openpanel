import { db, getOrganizationAccess } from '@openpanel/db';
import { TRPCForbiddenError } from './errors';

export {
  getOrganizationAccess,
  getProjectAccess,
  getClientAccess,
} from '@openpanel/db';

/**
 * Throws unless the user is an `org:admin` of the organization. Membership
 * alone (what `enforceAccess` checks) is not enough for admin-tier actions
 * such as minting API clients or deleting projects.
 */
export async function requireOrganizationAdmin({
  userId,
  organizationId,
  message,
}: {
  userId: string;
  organizationId: string;
  message: string;
}) {
  const access = await getOrganizationAccess({ userId, organizationId });

  if (access?.role !== 'org:admin') {
    throw new TRPCForbiddenError(message);
  }
}

/** `requireOrganizationAdmin` for the organization that owns the project. */
export async function requireProjectAdmin({
  userId,
  projectId,
  message,
}: {
  userId: string;
  projectId: string;
  message: string;
}) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { organizationId: true },
  });

  if (!project?.organizationId) {
    throw new TRPCForbiddenError('You do not have access to this project');
  }

  await requireOrganizationAdmin({
    userId,
    organizationId: project.organizationId,
    message,
  });
}
