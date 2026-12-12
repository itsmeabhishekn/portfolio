import type { ReactNode } from "react";
import { ChevronLeftIcon } from "@/components/navigation/NavIcons";
import { paths } from "@/config/paths";
import { useGoBack } from "@/hooks/useGoBack";
import styles from "./BackBar.module.css";

/** Top row of a detail page: back on the left, optional actions on the right. */
export function BackBar({
  label = "Back",
  fallback = paths.dashboard,
  children,
}: {
  label?: string;
  fallback?: string;
  children?: ReactNode;
}) {
  const goBack = useGoBack(fallback);
  return (
    <div className={`band ${styles.bar}`}>
      <button type="button" className={styles.back} onClick={goBack}>
        <ChevronLeftIcon />
        <span>{label}</span>
      </button>
      {children ? <div className={styles.actions}>{children}</div> : null}
    </div>
  );
}
