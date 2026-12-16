"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { Smartphone } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { DevicesDialog, type Device } from "@htracker/components/DevicesDialog";
import { clearConnectCode, readConnectCode, subscribeConnectCode } from "@htracker/lib/connect-code";

/**
 * Phone icon in the header, with the number of connected devices. Opens by
 * itself when a device sent the owner here with a code.
 */
export function DevicesButton({ supabase, userId }: { supabase: SupabaseClient; userId: string }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loadError, setLoadError] = useState("");
  const [opened, setOpened] = useState(false);
  const linkCode = useSyncExternalStore(subscribeConnectCode, readConnectCode, () => "");
  const open = opened || linkCode !== "";

  const fetchDevices = useCallback(
    () =>
      supabase
        .from("widget_devices")
        .select("id, name, approved_at, last_seen_at")
        .eq("user_id", userId)
        .order("approved_at"),
    [supabase, userId],
  );

  const load = useCallback(async () => {
    const { data, error } = await fetchDevices();
    setLoadError(error?.message ?? "");
    if (data) setDevices(data as Device[]);
  }, [fetchDevices]);

  useEffect(() => {
    let live = true;
    // A failure only shows inside the dialog: the board works without devices.
    void fetchDevices().then(({ data, error }) => {
      if (!live) return;
      setLoadError(error?.message ?? "");
      if (data) setDevices(data as Device[]);
    });
    return () => {
      live = false;
    };
  }, [fetchDevices]);

  const label =
    devices.length === 0
      ? "Connect a device"
      : `${devices.length} connected device${devices.length === 1 ? "" : "s"}`;

  return (
    <>
      <button
        className="app-tool is-plain app-tool-end htr-devices-btn"
        type="button"
        aria-label={label}
        title={label}
        onClick={() => {
          setOpened(true);
          void load();
        }}
      >
        <Smartphone size={20} aria-hidden="true" />
        {devices.length > 0 ? <span aria-hidden="true">{devices.length}</span> : null}
      </button>
      {open ? (
        <DevicesDialog
          supabase={supabase}
          devices={devices}
          loadError={loadError}
          initialCode={linkCode}
          onChanged={load}
          onAnswered={() => {
            setOpened(true); // stays open without the link's code
            clearConnectCode();
          }}
          onClose={() => {
            setOpened(false);
            clearConnectCode();
          }}
        />
      ) : null}
    </>
  );
}
