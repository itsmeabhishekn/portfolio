import { Outlet } from "react-router-dom";
import { AppsHubLink } from "@/components/navigation/AppsHubLink";
import styles from "./AuthShell.module.css";

export function AuthShell() {
  return (
    <div className={styles.shell}>
      <AppsHubLink className={styles.hubLink} />
      <div className={styles.inner}>
        <Outlet />
      </div>
    </div>
  );
}
