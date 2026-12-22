import { ProviderId } from '../types';
import { PROVIDER_BRANDS } from '../lib/providerTheme';

interface ProviderLogoProps {
  provider: ProviderId;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const BOX_SIZE = {
  xs: 'h-4 w-4 rounded-[5px]',
  sm: 'h-5 w-5 rounded-md',
  md: 'h-7 w-7 rounded-lg',
  lg: 'h-10 w-10 rounded-xl',
} as const;

const SVG_SIZE = {
  xs: 'h-2.5 w-2.5',
  sm: 'h-3 w-3',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
} as const;

export function ProviderLogo({ provider, size = 'sm', className = '' }: ProviderLogoProps) {
  const brand = PROVIDER_BRANDS[provider];

  const glyph = () => {
    switch (provider) {
      case 'gemini':
        return (
          <path
            d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10Z"
            fill="currentColor"
          />
        );
      case 'nvidia':
        return (
          <path
            d="M3 12c2.2-4.2 5.4-6 9-6s6.8 1.8 9 6c-2.2 4.2-5.4 6-9 6s-6.8-1.8-9-6Zm9-3.2A3.2 3.2 0 1 0 12 15.2 3.2 3.2 0 0 0 12 8.8Zm0 1.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2Z"
            fill="currentColor"
          />
        );
      case 'openai':
        return (
          <path
            d="M12 3a4.5 4.5 0 0 1 4.2 2.9 4.5 4.5 0 0 1 3.7 6.1A4.5 4.5 0 0 1 17 19.6a4.5 4.5 0 0 1-5 1.4 4.5 4.5 0 0 1-4.2-2.9 4.5 4.5 0 0 1-3.7-6.1A4.5 4.5 0 0 1 7 4.4 4.5 4.5 0 0 1 12 3Zm0 5.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"
            fill="currentColor"
          />
        );
      case 'anthropic':
        return (
          <path
            d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        );
      case 'groq':
        return (
          <path
            d="M12 4a8 8 0 1 0 8 8h-3.2a4.8 4.8 0 1 1-4.8-4.8V4Zm1.5 0L19 9.5l-2.3 2.3L11.2 6.3 13.5 4Z"
            fill="currentColor"
          />
        );
      case 'deepseek':
        return (
          <path
            d="M4 13c0-4 3.6-7 8.4-7 2.5 0 4.8.8 6.4 2.2l2.2-.8-.9 2.7c.6 1 .9 2 .9 3.1 0 3.7-3.4 6.8-8.2 6.8C7.6 20 4 16.9 4 13Zm10.8-2.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z"
            fill="currentColor"
          />
        );
      case 'openrouter':
        return (
          <path
            d="M5 17 12 5l7 12M5 12h14"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        );
      case 'mistral':
        return (
          <path
            d="M4 5h4v4H4V5Zm12 0h4v4h-4V5ZM4 10h4v4H4v-4Zm6 0h4v4h-4v-4Zm6 0h4v4h-4v-4ZM4 15h4v4H4v-4Zm12 0h4v4h-4v-4Z"
            fill="currentColor"
          />
        );
      case 'xai':
        return (
          <path
            d="M5 19 19 5M9 5l10 14"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        );
      case 'ollama':
        return (
          <path
            d="M8.5 4.5a1.5 1.5 0 0 1 3 0V9h1V4.5a1.5 1.5 0 0 1 3 0V11a5.5 5.5 0 0 1 1 3.2V19a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7.5 19v-4.8A5.5 5.5 0 0 1 8.5 11V4.5Zm1.7 9a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm3.6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"
            fill="currentColor"
          />
        );
    }
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center shadow-sm ${BOX_SIZE[size]} ${brand.iconBg} ${brand.iconText} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className={SVG_SIZE[size]} fill="none">
        {glyph()}
      </svg>
    </span>
  );
}
