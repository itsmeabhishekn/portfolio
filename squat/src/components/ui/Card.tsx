import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { ChevronRightIcon } from "@/components/navigation/NavIcons";
import { cx } from "@/lib/cx";
import styles from "./Card.module.css";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div className={cx(styles.card, className)} {...props}>
      {children}
    </div>
  );
}

export interface InteractiveCardProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export function InteractiveCard({
  className,
  children,
  type = "button",
  ...props
}: InteractiveCardProps) {
  return (
    <button
      type={type}
      className={cx(styles.card, styles.interactive, className)}
      {...props}
    >
      {children}
    </button>
  );
}

export interface CardLinkProps extends LinkProps {
  children: ReactNode;
}

/** A whole card that navigates, with a chevron so it reads as tappable. */
export function CardLink({ className, children, ...props }: CardLinkProps) {
  return (
    <Link className={cx(styles.card, styles.interactive, styles.link, className)} {...props}>
      <div className={styles.linkBody}>{children}</div>
      <ChevronRightIcon className={styles.chevron} />
    </Link>
  );
}
