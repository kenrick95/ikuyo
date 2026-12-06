import type { AccommodationRoom, RoomAssignment } from '../roomPlan';

export type RoomPlanAction =
  | { type: 'room.add'; roomId: string }
  | { type: 'room.remove'; roomId: string }
  | {
      type: 'room.update';
      roomId: string;
      fields: Pick<AccommodationRoom, 'name' | 'capacity'>;
    }
  | { type: 'guest.select'; roomId: string; personId: string }
  | { type: 'guest.add'; roomId: string; assignment: RoomAssignment }
  | { type: 'guest.remove'; roomId: string; assignmentId: string }
  | {
      type: 'guest.update';
      roomId: string;
      assignmentId: string;
      dates: Pick<RoomAssignment, 'checkIn' | 'checkOut'>;
    };

type RoomPlanDraft = {
  rooms?: AccommodationRoom[];
  selectedGuests: Record<string, string>;
};

export const initialRoomPlanDraft: RoomPlanDraft = { selectedGuests: {} };

export function roomPlanDraftReducer(
  draft: RoomPlanDraft,
  {
    savedRooms,
    action,
  }: { savedRooms: AccommodationRoom[]; action: RoomPlanAction },
): RoomPlanDraft {
  const rooms = draft.rooms ?? savedRooms;
  const { roomId } = action;
  function updateRoom(update: (room: AccommodationRoom) => AccommodationRoom) {
    return rooms.map((room) => (room.id === roomId ? update(room) : room));
  }

  switch (action.type) {
    case 'room.add':
      return { ...draft, rooms: [...rooms, { id: roomId, assignments: [] }] };
    case 'room.remove': {
      const { [roomId]: _, ...selectedGuests } = draft.selectedGuests;
      return {
        rooms: rooms.filter((room) => room.id !== roomId),
        selectedGuests,
      };
    }
    case 'room.update':
      return {
        ...draft,
        rooms: updateRoom((room) => ({ ...room, ...action.fields })),
      };
    case 'guest.select':
      return {
        ...draft,
        selectedGuests: { ...draft.selectedGuests, [roomId]: action.personId },
      };
    case 'guest.add':
      return {
        rooms: updateRoom((room) => ({
          ...room,
          assignments: [...room.assignments, action.assignment],
        })),
        selectedGuests: { ...draft.selectedGuests, [roomId]: '' },
      };
    case 'guest.remove':
      return {
        ...draft,
        rooms: updateRoom((room) => ({
          ...room,
          assignments: room.assignments.filter(
            (assignment) => assignment.id !== action.assignmentId,
          ),
        })),
      };
    case 'guest.update':
      return {
        ...draft,
        rooms: updateRoom((room) => ({
          ...room,
          assignments: room.assignments.map((assignment) =>
            assignment.id === action.assignmentId
              ? { ...assignment, ...action.dates }
              : assignment,
          ),
        })),
      };
  }
}
