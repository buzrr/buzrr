export default function SettingsCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-white dark:bg-card-dark rounded-xl p-6 ${className ?? ""}`}
    >
      <h2 className="text-lg font-black text-dark dark:text-white">{title}</h2>
      <p className="text-xs text-off-dark dark:text-off-white mt-1">
        {description}
      </p>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  );
}
