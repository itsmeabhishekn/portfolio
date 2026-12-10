import { Button, Card, PageHeader, SegmentedControl } from "@/components/ui";
import { APPS_HUB_URL } from "@/config/app";
import type { ThemePreference } from "@/config/theme";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import styles from "./pages.module.css";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const letters = (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "");
  return letters.toUpperCase() || "?";
}

export function ProfilePage() {
  const { user, signOut } = useAuth();
  const { preference, setPreference } = useTheme();

  if (!user) {
    return <p className={styles.error}>Not signed in.</p>;
  }

  return (
    <div>
      <PageHeader title="Profile" />

      <div className={styles.settings}>
        <Card className={styles.account}>
          <span className={styles.avatar} aria-hidden="true">
            {initials(user.displayName)}
          </span>
          <div className={styles.accountCopy}>
            <p className="t-exercise">{user.displayName}</p>
            <p className={`t-secondary ${styles.email}`}>{user.email}</p>
            <p className="t-meta">
              {user.readOnly ? "Demo account · read-only" : "Signed in with Google"}
            </p>
          </div>
        </Card>

        <Card>
          <h2 className="t-section">Appearance</h2>
          <p className={`t-secondary ${styles.settingNote}`}>
            System follows your phone or computer setting.
          </p>
          <SegmentedControl
            label="Theme preference"
            value={preference}
            onChange={(value: ThemePreference) => setPreference(value)}
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
          />
        </Card>

        <Card>
          <h2 className="t-section">More apps</h2>
          <p className={`t-secondary ${styles.settingNote}`}>
            Squat is one of several small apps on this site.
          </p>
          <a className={styles.buttonLink} href={APPS_HUB_URL}>
            Open all apps
          </a>
        </Card>

        <Button variant="secondary" size="lg" onClick={signOut}>
          {user.readOnly ? "Leave the demo" : "Sign out"}
        </Button>
      </div>
    </div>
  );
}
