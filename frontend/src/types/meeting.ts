export type RsvpStatus = "ACCEPTED" | "DECLINED" | "PENDING"

export type MeetingEvent = {
  id: number
  title: string
  description: string
  start: Date
  end: Date
  isOwner: boolean
  ownerName: string
  status: RsvpStatus
  participantCount: number
  starred: boolean
}
