export default function PageHeader({ title, children, action }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-8">
      <div>
        <h1 className="font-display text-4xl md:text-6xl leading-none tracking-[-0.01em] text-cream">{title}</h1>
        <p className="mt-3 text-lg text-latte max-w-prose">{children}</p>
      </div>
      {action}
    </header>
  )
}
