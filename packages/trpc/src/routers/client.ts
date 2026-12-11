import crypto from 'node:crypto';
import { z } from 'zod';

import type { Prisma } from '@openpanel/db';
import { db } from '@openpanel/db';

import { hashPassword } from '@openpanel/common/server';
import { requireOrganizationAdmin } from '../access';
import { TRPCBadRequestError, TRPCForbiddenError } from '../errors';
import { createTRPCRouter, protectedProcedure } from '../trpc';

async function getClientOrganizationId(clientId: string) {
  const client = await db.client.findUnique({
    where: { id: clientId },
    select: { organizationId: true },
  });

  if (!client?.organizationId) {
    throw new TRPCForbiddenError('You do not have access to this client');
  }

  return client.organizationId;
}

export const clientRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z.object({
        projectId: z.string(),
      }),
    )
    .query(async ({ input }) => {
      return db.client.findMany({
        where: {
          projectId: input.projectId,
        },
      });
    }),
  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        name: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const organizationId = await getClientOrganizationId(input.id);
      await requireOrganizationAdmin({
        userId: ctx.session.userId,
        organizationId,
        message: 'Only organization admins can rename API clients',
      });

      return db.client.update({
        where: {
          id: input.id,
        },
        data: {
          name: input.name,
        },
      });
    }),
  create: protectedProcedure
    .input(
      z.object({
        name: z.string(),
        projectId: z.string(),
        organizationId: z.string(),
        type: z.enum(['read', 'write', 'root']).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      // An API client is an ingestion credential (a `root` one can also read
      // data), so minting one is admin-tier, not something every member can do.
      await requireOrganizationAdmin({
        userId: ctx.session.userId,
        organizationId: input.organizationId,
        message: 'Only organization admins can create API clients',
      });

      const project = await db.project.findUnique({
        where: { id: input.projectId },
        select: { organizationId: true },
      });
      if (project?.organizationId !== input.organizationId) {
        throw new TRPCBadRequestError(
          'The project does not belong to this organization'
        );
      }

      const secret = `sec_${crypto.randomBytes(10).toString('hex')}`;
      const data: Prisma.ClientCreateArgs['data'] = {
        organizationId: input.organizationId,
        projectId: input.projectId,
        name: input.name,
        type: input.type ?? 'write',
        secret: await hashPassword(secret),
      };

      const client = await db.client.create({ data });

      return {
        ...client,
        secret,
      };
    }),
  remove: protectedProcedure
    .input(
      z.object({
        id: z.string(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const organizationId = await getClientOrganizationId(input.id);
      // Revoking a credential breaks ingestion for whoever is using it.
      await requireOrganizationAdmin({
        userId: ctx.session.userId,
        organizationId,
        message: 'Only organization admins can delete API clients',
      });

      await db.client.delete({
        where: {
          id: input.id,
        },
      });
      return true;
    }),
});
