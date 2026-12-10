import { addDays } from "@htracker/lib/dates";
import type { Task, TaskList } from "@htracker/lib/types";

const DEMO_USER = "demo-user";

type Seed = {
  title: string;
  notes?: string;
  /** Days from today; omitted means no due date. */
  due?: number;
  starred?: boolean;
  /** Days ago it was completed; omitted means open. */
  doneAgo?: number;
  subtasks?: Array<{ title: string; doneAgo?: number }>;
};

const LISTS: Array<[name: string, seeds: Seed[]]> = [
  [
    "My Tasks",
    [
      { title: "Renew bike insurance", due: -1, starred: true },
      { title: "Book dentist appointment", due: 0 },
      {
        title: "Plan weekend trek",
        notes: "Check the forest office for permits first.",
        due: 3,
        subtasks: [
          { title: "Pick a trail" },
          { title: "Ask Arun and Meera" },
          { title: "Pack the rain gear", doneAgo: 1 },
        ],
      },
      { title: "Call the electrician about the fan", due: 9 },
      { title: "Pay credit card bill", doneAgo: 0 },
      { title: "Return library books", doneAgo: 2 },
    ],
  ],
  [
    "Portfolio",
    [
      {
        title: "Write the squat-api case study",
        notes: "Cover the outbox pattern and the deploy pipeline.",
        due: 0,
        starred: true,
        subtasks: [{ title: "Draw the architecture diagram" }, { title: "Outline", doneAgo: 3 }],
      },
      { title: "Lighthouse pass on the home page", due: 5 },
      { title: "Add Open Graph images for the apps", starred: true },
      { title: "Fix the favicon on Safari", doneAgo: 4 },
    ],
  ],
  [
    "Groceries",
    [
      { title: "Oats" },
      { title: "Eggs (2 dozen)" },
      { title: "Bananas" },
      { title: "Peanut butter", doneAgo: 1 },
    ],
  ],
];

/** Sample lists and tasks for /htracker/?demo=1, built relative to `today`. */
export function demoTaskBoard(today: string): { lists: TaskList[]; tasks: Task[] } {
  const created = `${addDays(today, -30)}T06:00:00.000Z`;
  const stamp = (ago: number) => `${addDays(today, -ago)}T09:00:00.000Z`;
  const lists: TaskList[] = [];
  const tasks: Task[] = [];

  LISTS.forEach(([name, seeds], listIndex) => {
    const listId = `demo-list-${listIndex + 1}`;
    lists.push({ id: listId, user_id: DEMO_USER, name, sort_order: listIndex, created_at: created });

    seeds.forEach((seed, index) => {
      const id = `${listId}-task-${index + 1}`;
      tasks.push({
        id,
        user_id: DEMO_USER,
        list_id: listId,
        parent_id: null,
        title: seed.title,
        notes: seed.notes ?? "",
        due: seed.due === undefined ? null : addDays(today, seed.due),
        starred: seed.starred ?? false,
        completed_at: seed.doneAgo === undefined ? null : stamp(seed.doneAgo),
        sort_order: index,
        created_at: created,
      });
      seed.subtasks?.forEach((sub, subIndex) => {
        tasks.push({
          id: `${id}-sub-${subIndex + 1}`,
          user_id: DEMO_USER,
          list_id: listId,
          parent_id: id,
          title: sub.title,
          notes: "",
          due: null,
          starred: false,
          completed_at: sub.doneAgo === undefined ? null : stamp(sub.doneAgo),
          sort_order: subIndex,
          created_at: created,
        });
      });
    });
  });

  return { lists, tasks };
}
