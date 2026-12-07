import type { JSX } from 'react';

import { FormScreen } from '@/components/form/form-screen';
import { PasswordForm } from '@/features/profile/password-form';

/** M5 dedicated password change screen without bottom tabs. */
export default function ChangePasswordScreen(): JSX.Element {
  return (
    <FormScreen>
      <PasswordForm />
    </FormScreen>
  );
}
