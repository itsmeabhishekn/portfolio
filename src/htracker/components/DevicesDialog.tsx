"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { Smartphone, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { cleanCode, showCode } from "@htracker/lib/connect-code";

export type Device = {
  id: string;
  name: string;
  approved_at: string;
  last_seen_at: string | null;
};

function ago(time: string): string {
  const minutes = Math.round((Date.now() - Date.parse(time)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * Devices that can read the daily numbers: approve one by its code, see when
 * each last updated, remove it. Mount it to open it.
 */
export function DevicesDialog({
  supabase,
  devices,
  loadError,
  initialCode,
  onChanged,
  onAnswered,
  onClose,
}: {
  supabase: SupabaseClient;
  devices: Device[];
  loadError: string;
  /** From the link a device opened; looked up straight away. */
  initialCode: string;
  onChanged: () => Promise<void>;
  /** The code was approved or turned down, so it should not come back. */
  onAnswered: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [code, setCode] = useState(showCode(initialCode));
  /** The device found under a code, waiting for a yes or no. */
  const [request, setRequest] = useState<{ code: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [removeId, setRemoveId] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const find = useCallback(
    async (wanted: string) => {
      const { data, error } = await supabase.rpc("widget_device_waiting", { device_code: wanted });
      if (error) return { name: null, problem: error.message };
      return data
        ? { name: data as string, problem: "" }
        : { name: null, problem: "No device is waiting with that code. Codes last 10 minutes." };
    },
    [supabase],
  );

  const showFound = useCallback(
    (wanted: string, found: { name: string | null; problem: string }) => {
      setProblem(found.problem);
      setRequest(found.name ? { code: wanted, name: found.name } : null);
    },
    [],
  );

  useEffect(() => {
    if (!initialCode) return;
    let live = true;
    void find(initialCode).then((found) => live && showFound(initialCode, found));
    return () => {
      live = false;
    };
  }, [find, initialCode, showFound]);

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    const wanted = cleanCode(code);
    if (wanted.length < 6) return;
    setNote("");
    setBusy(true);
    showFound(wanted, await find(wanted));
    setBusy(false);
  }

  async function approve() {
    if (!request) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("widget_device_approve", {
      device_code: request.code,
    });
    setBusy(false);
    setRequest(null);
    onAnswered();
    if (error || data !== true) {
      setProblem(error?.message ?? "That code has expired. Tap Connect on the widget for a new one.");
      return;
    }
    setProblem("");
    setCode("");
    setNote(`${request.name} is connected. Tap Check on the widget to see your day.`);
    await onChanged();
  }

  async function remove(id: string) {
    setBusy(true);
    const { error } = await supabase.from("widget_devices").delete().eq("id", id);
    setBusy(false);
    setRemoveId(null);
    setProblem(error?.message ?? "");
    await onChanged();
  }

  return (
    <dialog
      ref={dialog}
      className="htr-dialog htr-devices"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{request ? "Connect this device?" : "Devices"}</h2>
        <button className="htr-icon-btn" type="button" aria-label="Close" onClick={onClose}>
          <X className="htr-ico" aria-hidden="true" />
        </button>
      </header>

      {problem || loadError ? (
        <p className="htr-problem" role="alert">
          {problem || loadError}
        </p>
      ) : null}
      {note ? <p role="status">{note}</p> : null}

      {request ? (
        <section className="htr-request">
          <p>
            <strong>{request.name}</strong> is asking with code
          </p>
          <p className="htr-code">{showCode(request.code)}</p>
          <p>
            Approve only if your widget shows this code right now. It will see your daily numbers,
            not your habit names, and it can’t change anything.
          </p>
          <footer>
            <button className="htr-btn" type="button" disabled={busy} onClick={() => void approve()}>
              Approve
            </button>
            <button className="htr-act" type="button" onClick={() => {
                setRequest(null);
                setCode("");
                onAnswered();
              }}>
              Not mine
            </button>
          </footer>
        </section>
      ) : (
        <>
          {devices.length > 0 ? (
            <ul className="htr-manage">
              {devices.map((device) => (
                <li key={device.id} className="htr-manage-row">
                  <Smartphone className="htr-ico" aria-hidden="true" />
                  <span className="htr-device">
                    <span className="htr-manage-name">{device.name}</span>
                    <span className="htr-sched">
                      {device.last_seen_at
                        ? `Last updated ${ago(device.last_seen_at)}`
                        : `Connected ${ago(device.approved_at)}`}
                    </span>
                  </span>
                  {removeId === device.id ? (
                    <>
                      <button
                        className="htr-act is-danger"
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(device.id)}
                      >
                        Remove
                      </button>
                      <button className="htr-act" type="button" onClick={() => setRemoveId(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      className="htr-act"
                      type="button"
                      aria-label={`Remove ${device.name}`}
                      onClick={() => setRemoveId(device.id)}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          <section className="htr-connect">
            <h3>Add the iPhone widget</h3>
            <ol>
              <li>
                In the Claude app on your iPhone, open the <strong>Habits left</strong> widget and
                add it to your Home or Lock Screen.
              </li>
              <li>Tap Connect on the widget. It shows a code.</li>
              <li>Tap Approve there to open this page, or type the code here.</li>
            </ol>
            <form onSubmit={(event) => void submitCode(event)}>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="K7M-42P"
                aria-label="Code from the device"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={9}
              />
              <button
                className="htr-btn"
                type="submit"
                disabled={busy || cleanCode(code).length < 6}
              >
                Find device
              </button>
            </form>
          </section>
        </>
      )}
    </dialog>
  );
}
