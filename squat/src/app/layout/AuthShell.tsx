import { Outlet } from "react-router-dom";
import { SiteHeader } from "@/app/layout/SiteHeader";
import styles from "./AuthShell.module.css";

export function AuthShell() {
  return (
    <div className={styles.shell}>
      <SiteHeader />
      <div className={styles.inner}>
        <div className={styles.body}>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
