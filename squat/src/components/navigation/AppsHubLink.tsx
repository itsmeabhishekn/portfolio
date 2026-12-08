import { APPS_HUB_URL } from "@/config/app";
import { cx } from "@/lib/cx";
import styles from "./AppsHubLink.module.css";

/** Small pill that leaves Squat for the portfolio's apps hub. */
export function AppsHubLink({ className }: { className?: string }) {
  return (
    <a href={APPS_HUB_URL} className={cx(styles.link, className)}>
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5M12 19l-7-7 7-7" />
      </svg>
      All apps
    </a>
  );
}
