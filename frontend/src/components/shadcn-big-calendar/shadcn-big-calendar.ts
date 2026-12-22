import { Calendar } from "react-big-calendar"
import dragAndDropModule from "react-big-calendar/lib/addons/dragAndDrop"

import type { MeetingEvent } from "@/types/meeting"

// The addon is CommonJS, so some bundlers hand back the module instead of its default export.
const withDragAndDrop =
  (dragAndDropModule as unknown as { default?: typeof dragAndDropModule }).default ??
  dragAndDropModule

const ShadcnBigCalendar = withDragAndDrop<MeetingEvent>(Calendar)

export default ShadcnBigCalendar
