import type { SessionDetail } from "@/services/api/map";
import type { Rpe, SetType } from "@/types/domain";

/** What a set edit changes. Fields left out are left alone. */
export interface SetPatch {
  weightKg?: number;
  reps?: number;
  rpe?: Rpe | null;
  completed?: boolean;
  type?: SetType;
  /** When the lifter tapped, so a late sync keeps the real time. */
  completedAt?: string;
}

/** A write made on the device that the server has not confirmed yet. */
export type PendingOp =
  | {
      id: string;
      kind: "set";
      sessionId: string;
      setId: string;
      patch: SetPatch;
    }
  | {
      id: string;
      kind: "complete";
      sessionId: string;
      completedAt: string;
    }
  | {
      id: string;
      kind: "liftNote";
      sessionId: string;
      sessionExerciseId: string;
      note: string | null;
    }
  | {
      id: string;
      kind: "sessionNote";
      sessionId: string;
      note: string | null;
    }
  | {
      /** Removes an unlogged warm-up (the only set removable offline). */
      id: string;
      kind: "removeSet";
      sessionId: string;
      setId: string;
    };

/** Notes are trimmed; an empty one is no note (as the server stores it). */
export function cleanNote(note: string | null): string | null {
  const trimmed = note?.trim() ?? "";
  return trimmed.length === 0 ? null : trimmed;
}

/** An op before it has an id (the queue assigns one). */
export type NewOp = PendingOp extends infer Op
  ? Op extends PendingOp
    ? Omit<Op, "id"> & { id?: string }
    : never
  : never;

/**
 * Applies an op to a session the way the server will. Applying the same op
 * twice gives the same result, so a snapshot that already contains an op can
 * safely have it laid over again.
 */
export function applyOp(detail: SessionDetail, op: PendingOp): SessionDetail {
  if (op.sessionId !== detail.session.id) {
    return detail;
  }

  if (op.kind === "complete") {
    return {
      session: {
        ...detail.session,
        status: "completed",
        completedAt: op.completedAt,
        // Whether it can be reopened is the server's call, once it has synced.
        canResume: false,
      },
      blocks: detail.blocks,
    };
  }

  if (op.kind === "sessionNote") {
    return {
      session: { ...detail.session, notes: cleanNote(op.note) },
      blocks: detail.blocks,
    };
  }

  if (op.kind === "liftNote") {
    return {
      session: detail.session,
      blocks: detail.blocks.map((block) =>
        block.item.id === op.sessionExerciseId
          ? { ...block, note: cleanNote(op.note) }
          : block,
      ),
    };
  }

  if (op.kind === "removeSet") {
    return {
      session: detail.session,
      blocks: detail.blocks.map((block) =>
        block.sets.some((set) => set.id === op.setId)
          ? { ...block, sets: block.sets.filter((set) => set.id !== op.setId) }
          : block,
      ),
    };
  }

  const { patch } = op;
  return {
    session: detail.session,
    blocks: detail.blocks.map((block) => {
      if (!block.sets.some((set) => set.id === op.setId)) {
        return block;
      }
      return {
        ...block,
        sets: block.sets.map((set) => {
          if (set.id !== op.setId) {
            return set;
          }
          const completed = patch.completed ?? set.completed;
          return {
            ...set,
            weightKg: patch.weightKg ?? set.weightKg,
            reps: patch.reps ?? set.reps,
            rpe: patch.rpe !== undefined ? patch.rpe : set.rpe,
            type: patch.type ?? set.type,
            completed,
            completedAt: !completed
              ? null
              : (patch.completedAt ?? set.completedAt),
          };
        }),
      };
    }),
  };
}

/** The session as the lifter left it: server state plus their unsynced writes. */
export function overlay(
  detail: SessionDetail,
  ops: readonly PendingOp[],
): SessionDetail {
  return ops.reduce(applyOp, detail);
}
