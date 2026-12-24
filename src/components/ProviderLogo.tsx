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
  const brand = PROVIDER_BRANDS[provider] ?? PROVIDER_BRANDS.nvidia;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center shadow-sm ${BOX_SIZE[size]} ${brand.iconBg} ${brand.iconText} ${className}`}
      aria-hidden="true"
    >
      {provider === 'gemini' ? (
        <svg viewBox="0 0 24 24" className={SVG_SIZE[size]} fill="none">
          <path
            d="M12 2.5C12.8 8.1 15.9 11.2 21.5 12c-5.6.8-8.7 3.9-9.5 9.5-.8-5.6-3.9-8.7-9.5-9.5 5.6-.8 8.7-3.9 9.5-9.5Z"
            fill="currentColor"
          />
        </svg>
      ) : provider === 'groq' ? (
        <svg viewBox="0 0 24 24" className={SVG_SIZE[size]} fill="none">
          <path
            d="M13.5 2.5 5 13h6l-1 8.5L19 11h-6l.5-8.5Z"
            fill="currentColor"
          />
        </svg>
      ) : provider === 'openrouter' ? (
        <svg viewBox="0 0 24 24" className={SVG_SIZE[size]} fill="none">
          <path
            d="M4 12h6.5m0 0L16 6.5m-5.5 5.5L16 17.5M16 6.5h4m-4 0v3.5m0 7.5h4m-4 0V14"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className={SVG_SIZE[size]} fill="none">
          <path
            d="M3 12c2.2-4.2 5.4-6 9-6s6.8 1.8 9 6c-2.2 4.2-5.4 6-9 6s-6.8-1.8-9-6Zm9-3.2A3.2 3.2 0 1 0 12 15.2 3.2 3.2 0 0 0 12 8.8Zm0 1.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2Z"
            fill="currentColor"
          />
        </svg>
      )}
    </span>
  );
}
