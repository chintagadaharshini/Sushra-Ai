import "server-only";
import type { TimelineFilter, TimelineItem } from "./health-timeline";

// Replaced by the care-task module (P05).
export async function tasksForTimeline(_patientId: string, _f: TimelineFilter, _limit: number): Promise<TimelineItem[]> {
  return [];
}
