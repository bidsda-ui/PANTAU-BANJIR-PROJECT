import logoSda from '../assets/logo-sda.png';

interface BrandLogosProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'dark' | 'light';
}

export function BrandLogos({ size = 'md', variant = 'dark' }: BrandLogosProps) {
  const dimClass =
    size === 'xs'
      ? 'w-9 h-9'
      : size === 'sm'
        ? 'w-11 h-11'
        : size === 'lg'
          ? 'w-16 h-16 sm:w-24 sm:h-24 lg:w-28 lg:h-28'
          : 'w-14 h-14 sm:w-16 sm:h-16';

  const radiusClass =
    size === 'lg' ? 'rounded-xl border-2' : size === 'xs' ? 'rounded-md border' : 'rounded-lg border';

  const sdaFrameClass =
    variant === 'light'
      ? 'border-slate-200 overflow-hidden bg-white shadow-xs'
      : size === 'lg'
        ? 'border-[#facc15]/85 overflow-hidden bg-[#0b3d7a] shadow-md'
        : 'border-[#facc15]/75 overflow-hidden bg-[#0b3d7a] shadow-xs';

  return (
    <div
      className={`${dimClass} ${radiusClass} ${sdaFrameClass} flex items-center justify-center shrink-0`}
    >
      <img
        src={logoSda}
        alt="Logo Resmi Bidang Sumber Daya Air"
        className="w-full h-full object-cover"
      />
    </div>
  );
}
