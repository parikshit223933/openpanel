import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { FullPageErrorState } from '@/components/full-page-error-state';
import { useAppContext } from '@/hooks/use-app-context';
import { PAGE_TITLES, createTitle } from '@/utils/title';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/_login/reset-password')({
  head: () => ({
    meta: [
      { title: createTitle(PAGE_TITLES.RESET_PASSWORD) },
      { name: 'robots', content: 'noindex, follow' },
    ],
  }),
  component: Component,
  validateSearch: z.object({
    token: z.string(),
  }),
  errorComponent: () => (
    <FullPageErrorState description="Missing reset password token" />
  ),
});

function Component() {
  const { token } = Route.useSearch();
  const { authProviders } = useAppContext();

  if (!authProviders.includes('email')) {
    return (
      <FullPageErrorState description="Password sign-in is turned off on this instance. Sign in with your identity provider instead." />
    );
  }

  return (
    <div className="col gap-8 w-full text-left">
      <ResetPasswordForm token={token} />
    </div>
  );
}
