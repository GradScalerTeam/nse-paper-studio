interface LogoProps {
  size?: number;
  className?: string;
}

/**
 * Zubi Dubi mark — two interlocking rings ("Zubi" + "Dubi") with the
 * overlap filled. Uses currentColor so it follows the light/dark theme.
 */
export function Logo({ size = 24, className = "" }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`logo ${className}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="zd-left">
          <circle cx="18.5" cy="24" r="10" />
        </clipPath>
      </defs>
      <circle cx="29.5" cy="24" r="10" fill="currentColor" clipPath="url(#zd-left)" />
      <circle cx="18.5" cy="24" r="10" fill="none" stroke="currentColor" strokeWidth="3.2" />
      <circle cx="29.5" cy="24" r="10" fill="none" stroke="currentColor" strokeWidth="3.2" />
    </svg>
  );
}
