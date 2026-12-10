import { Outlet } from "react-router-dom";
import { AppsHubLink } from "@/components/navigation/AppsHubLink";
import styles from "./AuthShell.module.css";

export function AuthShell() {
  return (
    <div className={styles.shell}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <AppsHubLink />
        </div>
        <div className={styles.body}>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
