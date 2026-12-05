import Image from "next/image";

/** The Bumerang logo, swapped for the light variant on a dark background. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={className}>
      <Image
        src="/bumerang-logo/bumerang-logo.svg"
        alt="Bumerang"
        width={160}
        height={36}
        className="h-9 w-auto dark:hidden"
        priority
      />
      <Image
        src="/bumerang-logo/bumerang-logo-za-tamnu-podlogu.svg"
        alt="Bumerang"
        width={160}
        height={36}
        className="hidden h-9 w-auto dark:block"
        priority
      />
    </span>
  );
}
