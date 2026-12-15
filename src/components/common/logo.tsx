import Image from "next/image";

/** Company logo (public/logo.jpg, 4:3). `size` is the rendered height in px. */
export function Logo({ size = 40, className = "", priority = false }: { size?: number; className?: string; priority?: boolean }) {
  return (
    <Image
      src={size > 160 ? "/logo@2x.jpg" : "/logo.jpg"}
      alt="Premier Transport Group Inc."
      width={Math.round((size * 4) / 3)}
      height={size}
      priority={priority}
      className={`shrink-0 rounded-md object-contain ${className}`}
    />
  );
}
