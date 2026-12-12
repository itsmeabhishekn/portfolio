import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** Small facts shown as chips under the title, e.g. muscles and duration. */
  meta?: readonly string[];
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  meta,
}: PageHeaderProps) {
  return (
    <header className={`band ${styles.header}`}>
      <div className={styles.row}>
        <div className={styles.titles}>
          {eyebrow ? <p className="t-meta">{eyebrow}</p> : null}
          <h1 className="t-page-title">{title}</h1>
        </div>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
      {description ? (
        <p className={`t-secondary ${styles.description}`}>{description}</p>
      ) : null}
      {meta && meta.length > 0 ? (
        <ul className={styles.meta}>
          {meta.map((item) => (
            <li key={item} className={styles.chip}>
              {item}
            </li>
          ))}
        </ul>
      ) : null}
    </header>
  );
}
