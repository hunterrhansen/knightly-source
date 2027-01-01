import { SignIn } from '@clerk/expo/web';
import type { ComponentProps } from 'react';
import { peekReturnRoute } from '../../lib/auth/return-route';
import { bevel } from '../../theme/bevel';
import { useTheme } from '../../theme/theme';

// Clerk renders plain HTML, where React Native's 'System' name means nothing.
const deviceFont = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function SignInAction() {
  const { theme } = useTheme();
  const { primary } = theme.bevels;
  const face = `linear-gradient(180deg, ${primary.top}, ${primary.bottom})`;
  const appearance: ComponentProps<typeof SignIn>['appearance'] = {
    variables: {
      colorPrimary: theme.colors.brandText,
      colorBackground: theme.colors.surface,
      colorForeground: theme.colors.ink,
      colorMutedForeground: theme.colors.inkMuted,
      fontFamily: deviceFont,
      fontSize: '16px',
      borderRadius: `${theme.radius.control}px`,
    },
    elements: {
      rootBox: { width: '100%' },
      cardBox: {
        width: '100%',
        boxShadow: 'none !important',
        borderRadius: '0',
        overflow: 'visible',
      },
      card: {
        padding: '0',
        boxShadow: 'none !important',
        background: 'transparent',
        gap: '24px',
        borderRadius: '0',
        overflow: 'visible',
      },
      // As on the original Knightly sign-in: a centred "Continue to Knightly".
      headerTitle: {
        ...theme.typography.heading,
        fontSize: '20px',
        color: theme.colors.ink,
        textAlign: 'center',
      },
      headerSubtitle: { display: 'none' },
      socialButtonsBlockButton: {
        minHeight: '48px',
        border: `2px solid ${theme.colors.line} !important`,
        borderRadius: `${theme.radius.control}px`,
        background: theme.colors.surface,
        color: theme.colors.ink,
        boxShadow: 'none !important',
        '&:hover': { background: theme.colors.surfaceMuted },
        '&:focus-visible': {
          outline: `2px solid ${theme.colors.focus}`,
          outlineOffset: '2px',
        },
      },
      socialButtonsBlockButtonText: {
        fontWeight: theme.typography.bold.fontWeight,
        fontSize: '16px',
      },
      formFieldLabel: {
        fontWeight: theme.typography.bold.fontWeight,
        fontSize: '14px',
        color: theme.colors.ink,
      },
      formFieldInput: {
        minHeight: '48px',
        padding: '12px 16px',
        fontSize: '16px',
        background: theme.colors.page,
        color: theme.colors.ink,
        border: `2px solid ${theme.colors.line} !important`,
        borderRadius: `${theme.radius.control}px`,
        boxShadow: 'none !important',
        '&:focus': {
          borderColor: `${theme.colors.focus} !important`,
          outline: `2px solid ${theme.colors.focus}`,
          outlineOffset: '2px',
          boxShadow: 'none !important',
        },
      },
      formButtonPrimary: {
        minHeight: '52px',
        padding: '10px 24px',
        ...theme.typography.heading,
        fontSize: `${theme.typography.size.button}px`,
        background: face,
        color: theme.onPrimary,
        textShadow: '0 1px 0 rgba(0, 0, 0, 0.25)',
        border: 'none !important',
        borderRadius: `${theme.radius.control}px`,
        boxShadow: `${bevel(primary).boxShadow} !important`,
        '&:hover': { background: face },
        '&::after': { display: 'none' },
        '&:active': {
          transform: 'translateY(1px)',
          filter: 'brightness(0.84)',
        },
        '&:focus-visible': {
          outline: `2px solid ${theme.colors.focus}`,
          outlineOffset: '2px',
        },
        '&:disabled': { opacity: 0.5 },
      },
      footer: {
        background: 'transparent',
        backgroundImage: 'none',
        boxShadow: 'none !important',
      },
      footerActionLink: {
        color: theme.colors.brandText,
        fontWeight: theme.typography.bold.fontWeight,
      },
      dividerLine: { background: theme.colors.line },
      dividerText: { color: theme.colors.inkMuted },
    },
  };
  // One combined flow, as on the original Knightly: new emails sign up.
  return (
    <SignIn
      appearance={appearance}
      routing="hash"
      forceRedirectUrl={peekReturnRoute()}
      withSignUp
    />
  );
}
