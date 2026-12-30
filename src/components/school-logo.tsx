import lightLogo from '@/assets/sultan-school-light.svg';
import darkLogo from '@/assets/sultan-school-dark-transparent.svg';
import { cn } from '@/lib/utils';

export function Logo({ className, onBrand = false, print = false }: { className?: string; onBrand?: boolean; print?: boolean }) {
  if (print) return <img src={onBrand ? darkLogo : lightLogo} alt="منصة السلطان المدرسية" className={cn('h-auto w-full object-contain', className)} crossOrigin="anonymous" />;
  if (onBrand) return <img src={darkLogo} alt="منصة السلطان المدرسية" className={cn('h-auto w-full object-contain', className)} />;
  return <><img src={lightLogo} alt="منصة السلطان المدرسية" className={cn('h-auto w-full object-contain dark:hidden', className)} /><img src={darkLogo} alt="منصة السلطان المدرسية" className={cn('hidden h-auto w-full object-contain dark:block', className)} /></>;
}
export const SchoolLogo = Logo;
