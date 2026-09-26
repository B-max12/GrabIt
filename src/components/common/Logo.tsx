export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.5 27 16 4.5 25.5 27"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 12v10M12.3 18.3 16 22l3.7-3.7"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LogoImage({ className }: { className?: string }) {
  return (
    <img
      src="/icons/logo-mark-dark.png"
      alt="AURELIS"
      className={className}
    />
  );
}
