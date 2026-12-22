interface VirtualCursorProps {
  visible: boolean;
  xPercent: number;
  yPercent: number;
  label?: string;
  clicking?: boolean;
}

export function VirtualCursor({ visible, xPercent, yPercent, label, clicking }: VirtualCursorProps) {
  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      <div
        className="absolute transition-transform duration-300 ease-out will-change-transform"
        style={{
          transform: `translate(${xPercent}vw, ${yPercent}vh)`,
        }}
      >
        <div className={`relative transition-transform duration-150 ${clicking ? 'scale-90' : 'scale-100'}`}>
          {clicking && (
            <span className="absolute -left-2 -top-2 h-8 w-8 rounded-full border-2 border-neutral-900 dark:border-white opacity-40" />
          )}
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            className="drop-shadow-md"
          >
            <path
              d="M5 3L19 11L12.5 13L10 19.5L5 3Z"
              className="fill-neutral-900 stroke-white dark:fill-white dark:stroke-neutral-950"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
          {label && (
            <span className="ms-4 -mt-1 inline-block whitespace-nowrap rounded-md bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm dark:bg-white dark:text-neutral-900">
              {label}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
