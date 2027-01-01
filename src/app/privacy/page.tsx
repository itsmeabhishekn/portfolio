import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { APPS_HUB_PATH } from "@/data/apps";
import { contact, site } from "@/data/portfolio";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for Abhishek's Apps: Squat, Habit Logs, the job tracker, the watch log and Throttle Club at abhishekn.dev.",
  alternates: { canonical: "/privacy/" },
};

/** Must match the app name on the Google OAuth consent screen (Branding page). */
const APP_NAME = "Abhishek's Apps";
const UPDATED = "1 January 2027";
const GOOGLE_POLICY =
  "https://developers.google.com/terms/api-services-user-data-policy";

const apps = [
  {
    name: "Squat",
    url: "https://abhishekn.dev/squat/",
    what: "Training programs, workouts, exercises and the sets you log (weight, reps and effort).",
    where: "Squat's own server and PostgreSQL database on Amazon Web Services (AWS).",
  },
  {
    name: "Habit Logs",
    url: "https://abhishekn.dev/htracker/",
    what: "The habits you track, the days you check them off, and your task lists and tasks (titles, notes and due dates).",
    where: "Supabase, a hosted PostgreSQL database.",
  },
  {
    name: "Job tracker",
    url: "https://abhishekn.dev/job-tracker/",
    what: "Your job search profile (keywords, skills, preferred locations) and the jobs you track, with their status and your notes.",
    where: "Supabase, a hosted PostgreSQL database.",
  },
  {
    name: "Watch log",
    url: "https://abhishekn.dev/watch/",
    what: "The films and series you mark as seen, saved or not for you, with your ratings, when you watched them and how well you remember them.",
    where: "Supabase, a hosted PostgreSQL database. Your last recommendations are also kept in your browser, so the next visit can ask about them.",
  },
  {
    name: "Throttle Club",
    url: "https://abhishekn.dev/throttle/",
    what: "Nothing unless you sign in, which is optional. Signed in, it keeps your game settings (such as sound, weather and riding help), your progress (credits, bikes and paint), your best scores and your rider name. Graphics and controls stay on your device.",
    where: "Supabase, a hosted PostgreSQL database.",
  },
];

const linkClass =
  "font-medium text-[var(--accent)] underline-offset-4 hover:underline";

function Section({
  id,
  title,
  children,
}: Readonly<{ id: string; title: string; children: React.ReactNode }>) {
  return (
    <section id={id} className="mt-10 scroll-mt-6">
      <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--foreground)]">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-base leading-relaxed text-[var(--muted)] [&_li]:mt-2 [&_strong]:text-[var(--foreground)] [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  const mail = (
    <a href={`mailto:${contact.email}`} className={linkClass}>
      {contact.email}
    </a>
  );

  return (
    <div className="site min-h-screen">
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 lg:px-8">
        <Link
          href={APPS_HUB_PATH}
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to apps
        </Link>

        <header className="mt-14 sm:mt-20">
          <p className="text-sm font-medium tracking-wide text-[var(--accent)]">
            {APP_NAME}
          </p>
          <h1 className="font-display mt-3 text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm text-[var(--muted)]">
            Effective and last updated {UPDATED}
          </p>
        </header>

        <Section id="who" title="1. Who we are">
          <p>
            {APP_NAME} is a set of free web apps at{" "}
            <a href="https://abhishekn.dev" className={linkClass}>
              abhishekn.dev
            </a>
            , built and operated by {site.name}, an individual developer in
            India (&ldquo;we&rdquo;, &ldquo;us&rdquo;). This Privacy Policy
            explains what information the apps collect, including information
            received from Google, how it is used, stored and shared, and the
            choices you have. It covers these apps:
          </p>
          <ul>
            {apps.map((app) => (
              <li key={app.name}>
                <strong>{app.name}</strong> (
                <a href={app.url} className={linkClass}>
                  {app.url.replace("https://", "")}
                </a>
                )
              </li>
            ))}
          </ul>
          <p>Contact: {mail}</p>
        </Section>

        <Section id="google-data" title="2. Information we receive from Google">
          <p>
            You sign in to {APP_NAME} with Google Sign-In. We request only the
            basic <strong>openid</strong>, <strong>email</strong> and{" "}
            <strong>profile</strong> scopes. With your permission, Google shares
            the following with us:
          </p>
          <ul>
            <li>your Google account ID (a unique number that identifies your account)</li>
            <li>your email address and whether Google has verified it</li>
            <li>your name</li>
            <li>a link to your profile picture</li>
          </ul>
          <p>
            We do <strong>not</strong> request or receive your Google password,
            contacts, Gmail, Google Drive, Calendar or any other Google data.
          </p>
        </Section>

        <Section id="your-data" title="3. Information you enter">
          <p>
            Each app stores the content you create in it, linked to your
            account:
          </p>
          <ul>
            {apps.map((app) => (
              <li key={app.name}>
                <strong>{app.name}:</strong> {app.what}
              </li>
            ))}
          </ul>
          <p>
            The job tracker also collects public job listings and public company
            details (such as a company&apos;s website and published careers
            contact) from job boards and careers pages. This is not information
            about you.
          </p>
        </Section>

        <Section id="use" title="4. How we use information">
          <p>We use the information above only to:</p>
          <ul>
            <li>create your account and sign you in</li>
            <li>show your name and email inside the app so you know which account is signed in</li>
            <li>store, display and chart the data you enter (programs, workouts, habits, tasks, jobs and game progress)</li>
            <li>keep the apps secure and fix problems</li>
            <li>reply when you contact us</li>
          </ul>
          <p>
            We do <strong>not</strong> use your information for advertising,
            sell it, build marketing profiles, or use it to train artificial
            intelligence or machine learning models.
          </p>
        </Section>

        <Section id="google-policy" title="5. Google API Services User Data Policy">
          <p>
            {APP_NAME}&apos;s use and transfer of information received from
            Google APIs adheres to the{" "}
            <a href={GOOGLE_POLICY} className={linkClass}>
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements. Information received from
            Google is used only to provide and improve the sign-in and account
            features described here. It is not transferred to others except as
            needed to provide those features, to comply with the law, or as
            part of a merger or acquisition with your notice. No person reads
            it except with your consent, for security purposes, or to comply
            with the law.
          </p>
        </Section>

        <Section id="sharing" title="6. How we share information">
          <p>
            We do not sell, rent or trade your information. It is shared only
            with these service providers, who host or operate parts of the apps
            on our behalf and may use it only for that purpose:
          </p>
          <ul>
            <li>
              <strong>Google</strong>: signs you in.
            </li>
            <li>
              <strong>Amazon Web Services (AWS)</strong>: hosts the website and
              Squat&apos;s server and database.
            </li>
            <li>
              <strong>Supabase</strong>: hosts sign-in and the database for
              Habit Logs, the job tracker and the watch log.
            </li>
            <li>
              <strong>TMDB</strong>: supplies film data, streaming services and posters
              for the watch log. Your browser loads posters from TMDB directly, so TMDB
              sees your IP address. It is not sent your account details or
              ratings. Trailers play from YouTube, and only when you press
              Trailer.{" "}
              Film data and artwork are from{" "}
              <a href="https://www.themoviedb.org/" className={linkClass}>
                TMDB
              </a>. This product uses
              the TMDB API but is not endorsed or certified by TMDB.
            </li>
            <li>
              <strong>GitHub</strong>: runs the scheduled job tracker crawler,
              which reads your job search profile to collect matching listings.
            </li>
          </ul>
          <p>
            We may also disclose information if required by law, or to protect
            the safety and security of users and the apps.
          </p>
        </Section>

        <Section id="storage" title="7. How we store and protect information">
          <ul>
            {apps.map((app) => (
              <li key={app.name}>
                <strong>{app.name}:</strong> {app.where}
              </li>
            ))}
            <li>
              If you connect the Habit Logs iPhone widget, its device name and
              last update time are stored with your habits. It can read daily
              totals only, shows them through the Claude app on your phone, and
              you can remove it at any time in Habit Logs.
            </li>
            <li>All connections to the apps are encrypted with HTTPS.</li>
            <li>
              Access is limited to your own account: every request is checked
              so that one account can never read or change another
              account&apos;s data.
            </li>
            <li>
              Your browser keeps a sign-in token and a few display settings
              (such as light or dark theme) in local storage so you stay signed
              in. Habit Logs also keeps check-ins there until they are saved.
              We use no advertising or tracking cookies and no analytics.
            </li>
          </ul>
          <p>
            No method of storage or transmission is completely secure, but we
            take reasonable steps to protect your information.
          </p>
        </Section>

        <Section id="retention" title="8. Retention and deletion">
          <p>
            We keep your information for as long as your account exists. To
            delete your account, email {mail} from the address you sign in
            with. We will delete your account and all data linked to it,
            including information received from Google, within 30 days.
          </p>
          <p>
            In Throttle Club you can delete your saved game data yourself:
            Settings, Account, Delete my saved data. It is removed straight
            away and you are signed out.
          </p>
          <p>
            You can also remove {APP_NAME}&apos;s access to your Google account
            at any time from your{" "}
            <a
              href="https://myaccount.google.com/connections"
              className={linkClass}
            >
              Google Account connections page
            </a>
            . This stops future sign-ins. Your stored app data remains until
            you ask us to delete it.
          </p>
        </Section>

        <Section id="rights" title="9. Your choices and rights">
          <p>
            You can ask us to access, correct, export or delete your
            information by emailing {mail}. We will reply within 30 days.
          </p>
        </Section>

        <Section id="children" title="10. Children">
          <p>
            The apps are not intended for children under 13, and we do not
            knowingly collect information from them. If you believe a child has
            given us information, contact us and we will delete it.
          </p>
        </Section>

        <Section id="disclaimer" title="11. No guarantees">
          <p>
            The apps are provided free of charge and as is. They may change,
            have downtime or shut down. Squat is a logging tool, not medical or
            training advice.
          </p>
        </Section>

        <Section id="changes" title="12. Changes to this policy">
          <p>
            If we change this policy, we will update the date at the top of
            this page. If a change significantly affects how we use your
            information, we will post a notice at the top of this page before
            it takes effect.
          </p>
        </Section>

        <Section id="contact" title="13. Contact">
          <p>
            Questions or requests about this policy or your data: {mail}.
          </p>
        </Section>
      </main>
    </div>
  );
}
