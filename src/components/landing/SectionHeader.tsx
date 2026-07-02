export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  center = true,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  center?: boolean;
}) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow && (
        <p className="ios-eyebrow text-muted-foreground/80">{eyebrow}</p>
      )}
      <h2 className="ios-title-1 mt-2 text-balance sm:text-3xl md:text-4xl">{title}</h2>
      {subtitle && (
        <p className="ios-body mt-3 text-balance text-muted-foreground">{subtitle}</p>
      )}
    </div>
  );
}
