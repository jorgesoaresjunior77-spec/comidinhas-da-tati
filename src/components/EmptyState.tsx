import type { ReactNode } from 'react';

/** Mensagem de estado vazio. Use level={1} quando ela for a página inteira (único título). */
export function EmptyState({
  icon,
  title,
  level = 2,
  children,
}: {
  icon: string;
  title: string;
  level?: 1 | 2;
  children?: ReactNode;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <div className="empty-state">
      <span className="icon" aria-hidden="true">
        {icon}
      </span>
      <Heading>{title}</Heading>
      {children}
    </div>
  );
}
