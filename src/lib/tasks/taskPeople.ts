// Assignee display for follow-up tasks (people come from the staff_directory() RPC).
export interface TaskPerson { user_id: string; name: string }

/** Assignee name; a user no longer in the staff directory reads "Former staff", no assignee "Unassigned". */
export const personName = (people: readonly TaskPerson[], id: string | null | undefined): string =>
  (id ? people.find((p) => p.user_id === id)?.name ?? 'Former staff' : 'Unassigned');
