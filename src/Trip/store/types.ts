import type { DbAccommodationWithTrip } from '../../Accommodation/db';
import type { AccommodationRoom } from '../../Accommodation/roomPlan';
import type { DbActivity } from '../../Activity/db';
import type { DbCommentGroupObjectType } from '../../Comment/db';
import type { DbExpense } from '../../Expense/db';
import type { ExpenseLedger, ExpenseLedgerData } from '../../Expense/ledger';
import type { DbMacroplanWithTrip } from '../../Macroplan/db';
import type { TripUserRole } from '../../User/TripUserRole';
import type { DbTrip } from '../db';
import type { TripDestination } from '../destinations/destinations';
import type { TripPerson } from '../people/types';

export type TripSliceTrip = Omit<
  DbTrip,
  'accommodation' | 'activity' | 'macroplan' | 'tripUser' | 'commentGroup'
> & {
  accommodationIds: string[];
  activityIds: string[];
  macroplanIds: string[];
  /** This is TripUser's id, not User's id! */
  tripUserIds: string[];
  commentGroupIds: string[];
  expenseIds: string[];
  expenseLedger?: ExpenseLedgerData | null;
  people?: TripPerson[];
  taskListIds: string[];

  currentUserRole: TripUserRole;
  /** true when the current user has a tripUser record (is an invited member) */
  isCurrentUserTripMember: boolean;
  adminAccess?: boolean;
};
export type TripSliceTripMeta = {
  loading: boolean;
  error: string | undefined;
};
export type TripSliceTripLocalState = {
  /* For next entry of expense: save last used currency, currency conversion factor, and timestamp inccured, use it again */
  expenseCurrency: string;
  displayTimeZone?: string;
  expenseCurrencyConversionFactor: number | undefined;
  expenseTimestampIncurred: number;

  /* For next entry of activity: save last timestamp end, use it as new timestamp start */
  activityTimestampStart: number;
};
export type TripSliceActivity = Omit<DbActivity, 'trip' | 'commentGroup'> & {
  tripId: string;
  commentGroupId: string | undefined;
};
export type TripSliceActivityWithTime = Omit<
  TripSliceActivity,
  'timestampStart' | 'timestampEnd'
> & {
  timestampStart: number;
  timestampEnd: number;
};
export type TripSliceAccommodation = Omit<
  DbAccommodationWithTrip,
  'trip' | 'commentGroup'
> & {
  tripId: string;
  commentGroupId: string | undefined;
};
export type TripSliceMacroplan = Omit<
  DbMacroplanWithTrip,
  'trip' | 'commentGroup'
> & {
  tripId: string;
  commentGroupId: string | undefined;
};
export type TripSliceCommentGroup = {
  id: string;
  createdAt: number;
  lastUpdatedAt: number;
  /** 0: unresolved; 1: resolved; */
  status: number;

  tripId: string;
  objectType: DbCommentGroupObjectType;
  objectId: string;
  objectName: string;

  commentIds: string[];
};
export type TripSliceComment = {
  id: string;
  content: string;
  createdAt: number;
  lastUpdatedAt: number;
  commentGroupId: string;
  userId: string;
};
export type TripSliceCommentUser = {
  id: string;
  handle: string;
  activated: boolean;
};
export type TripSliceCommentWithUser = TripSliceComment & {
  user: TripSliceCommentUser;
};
export type TripSliceExpense = Omit<DbExpense, 'trip' | 'commentGroup'> & {
  tripId: string;
  commentGroupId: string | undefined;
};
export type TripSliceTripUser = {
  id: string;
  tripId: string;
  userId: string;
  role: TripUserRole;
  activated: boolean;
  handle: string;
  email: string;
  accountType?: 'guest' | 'registered' | null;
};

export type TripSliceTask = {
  id: string;
  index: number;
  title: string;
  description: string;
  status: number;
  /** ms */
  createdAt: number;
  /** ms */
  lastUpdatedAt: number;
  /** ms */
  dueAt?: number | null | undefined;
  /** ms */
  completedAt?: number | null | undefined;
  taskListId: string;
  tripId: string;
  commentGroupId: string | undefined;
};
export type TripSliceTaskList = {
  id: string;
  title: string;
  /** ms */
  createdAt: number;
  /** ms */
  lastUpdatedAt: number;
  index: number;
  status: number;
  tripId: string;
  taskIds: string[];
};

export type DbTripQueryReturnType = {
  id: string;
  adminAccess?: boolean;
  title: string;
  timestampStart: number;
  timestampEnd: number;
  currency: string;
  region: string;
  originCurrency: string;
  destinations?: TripDestination[];
  originRegion?: string | null;
  originTimeZone?: string | null;
  archivedAt?: number;
  timeZone: string;
  sharingLevel: number;
  publicShowExpenses?: boolean | null;
  publicShowTasks?: boolean | null;
  publicShowComments?: boolean | null;
  viewerShowExpenses?: boolean | null;
  viewerShowTasks?: boolean | null;
  viewerShowComments?: boolean | null;
  accommodation: {
    id: string;
    createdAt: number;
    lastUpdatedAt: number;
    name: string;
    address: string;
    timestampCheckIn: number;
    timestampCheckOut: number;
    phoneNumber: string;
    notes: string;
    locationLat?: number | null | undefined;
    locationLng?: number | null | undefined;
    locationZoom?: number | null | undefined;
    timeZoneCheckIn?: string | null | undefined;
    timeZoneCheckOut?: string | null | undefined;
    roomPlan?: AccommodationRoom[];
  }[];
  activity: {
    id: string;
    dayPlanId?: string | null;
    planningStatus?: string | null;
    title: string;
    description: string;
    createdAt: number;
    lastUpdatedAt: number;
    timestampStart?: number | null | undefined;
    timestampEnd?: number | null | undefined;
    timeZoneStart?: string | null | undefined;
    timeZoneEnd?: string | null | undefined;
    location: string;
    locationLat?: number | null | undefined;
    locationLng?: number | null | undefined;
    locationZoom?: number | null | undefined;
    locationDestination?: string | null | undefined;
    locationDestinationLat?: number | null | undefined;
    locationDestinationLng?: number | null | undefined;
    locationDestinationZoom?: number | null | undefined;
    flags?: number | null | undefined;
    icon?: string | null | undefined;
  }[];
  macroplan: {
    id: string;
    createdAt: number;
    lastUpdatedAt: number;
    name: string;
    notes: string;
    timestampStart: number;
    timestampEnd: number;
    timeZoneStart?: string | null | undefined;
    timeZoneEnd?: string | null | undefined;
  }[];
  expenseLedger?: ExpenseLedgerData | null;
  people?: TripPerson[];
  expense: {
    ledger?: ExpenseLedger | null;
    ledgerRevision?: number;
    id: string;
    title: string;
    currency: string;
    description: string;
    createdAt: number;
    lastUpdatedAt: number;
    timestampIncurred: number;
    timeZoneIncurred?: string | null | undefined;
    amount: number;
    currencyConversionFactor: number;
    amountInOriginCurrency: number;
  }[];
  taskList: {
    id: string;
    title: string;
    createdAt: number;
    lastUpdatedAt: number;
    index: number;
    status: number;
    task: {
      id: string;
      index: number;
      title: string;
      description: string;
      status: number;
      createdAt: number;
      lastUpdatedAt: number;
      dueAt?: number | null | undefined;
      completedAt?: number | null | undefined;
    }[];
  }[];
  tripUser: {
    id: string;
    createdAt: number;
    lastUpdatedAt: number;
    role: string;
    user: {
      id: string;
      email: string | undefined;
      accountType?: 'guest' | 'registered' | null;
      activated: boolean;
      handle: string;
    }[];
  }[];
  commentGroup: {
    id: string;
    createdAt: number;
    lastUpdatedAt: number;
    status: number;
    comment: {
      id: string;
      createdAt: number;
      lastUpdatedAt: number;
      content: string;
      user:
        | {
            id: string;
            activated: boolean;
            handle: string;
          }
        | undefined;
    }[];
    object:
      | {
          id: string;
          createdAt: number;
          lastUpdatedAt: number;
          type: string;
          activity:
            | {
                id: string;
                title: string;
              }[]
            | undefined;
          accommodation:
            | {
                id: string;
                name: string;
              }[]
            | undefined;
          expense:
            | {
                id: string;
                title: string;
              }[]
            | undefined;
          trip:
            | {
                id: string;
                title: string;
              }[]
            | undefined;
          macroplan:
            | {
                id: string;
                name: string;
              }[]
            | undefined;
          task:
            | {
                id: string;
                title: string;
              }[]
            | undefined;
        }
      | undefined;
  }[];
};

export interface TripSlice {
  trip: {
    [id: string]: TripSliceTrip;
  };
  tripMeta: {
    [id: string]: TripSliceTripMeta;
  };
  tripLocalState: {
    [id: string]: TripSliceTripLocalState;
  };
  activity: {
    [id: string]: TripSliceActivity;
  };
  accommodation: {
    [id: string]: TripSliceAccommodation;
  };
  macroplan: {
    [id: string]: TripSliceMacroplan;
  };
  expense: {
    [id: string]: TripSliceExpense;
  };
  commentGroup: {
    [id: string]: TripSliceCommentGroup;
  };
  tripUser: {
    [tripUserId: string]: TripSliceTripUser;
  };
  comment: {
    [commentId: string]: TripSliceComment;
  };
  commentUser: {
    [userId: string]: TripSliceCommentUser;
  };
  task: {
    [taskId: string]: TripSliceTask;
  };
  taskList: {
    [taskListId: string]: TripSliceTaskList;
  };
  currentTripId: string | undefined;
  timetableDragging: {
    dragging: boolean;
    source: {
      activityId: string | undefined;
      mode: 'drag' | 'resize' | undefined;
    };
  };
  setTimetableDragging: (
    dragging: boolean,
    source:
      | {
          activityId: string;
          mode: 'drag' | 'resize' | undefined;
        }
      | undefined,
  ) => void;
  setCurrentTripId: (tripId: string | undefined) => void;
  getCurrentTrip: () => TripSliceTrip | undefined;
  getCurrentTripMeta: () => TripSliceTripMeta;
  getCurrentTripLocalState: () => TripSliceTripLocalState | undefined;
  getTripLocalState: (
    tripId: string | undefined,
  ) => TripSliceTripLocalState | undefined;
  setTripLocalState: (
    tripId: string,
    state: Partial<TripSliceTripLocalState>,
  ) => void;

  /** return: unsubscribe function */
  subscribeTrip: (id: string) => () => void;
  /** Re-fetch a backend trip and merge changes into the store (no loading flash). */
  refreshTrip: (id: string) => Promise<void>;
  /** Load a trip on demand and make it the current non-visual tool context. */
  loadTrip: (id: string) => Promise<TripSliceTrip>;

  getTrip: (id: string | undefined) => TripSliceTrip | undefined;
  getTripMeta: (id: string | undefined) => TripSliceTripMeta | undefined;
  getActivity: (id: string) => TripSliceActivity | undefined;
  getActivities: (ids: string[]) => TripSliceActivity[];
  getAccommodation: (id: string) => TripSliceAccommodation | undefined;
  getMacroplan: (id: string) => TripSliceMacroplan | undefined;
  getCommentGroup: (
    id: string | undefined,
  ) => TripSliceCommentGroup | undefined;
  getAllComments: (tripId: string | undefined) => TripSliceCommentWithUser[];
  getAllCommentsWithLimit: (
    tripId: string | undefined,
    limit: number,
  ) => TripSliceCommentWithUser[];
  getComments: (
    ids: string[],
  ) => Array<TripSliceComment & { user: TripSliceCommentUser }>;
  getExpense: (id: string) => TripSliceExpense | undefined;
  getExpenses: (ids: string[]) => TripSliceExpense[];

  getTripUsers: (ids: string[]) => TripSliceTripUser[];
  getAccommodations: (ids: string[]) => TripSliceAccommodation[];
  getMacroplans: (ids: string[]) => TripSliceMacroplan[];
  getTask: (id: string) => TripSliceTask | undefined;
  getTasks: (ids: string[]) => TripSliceTask[];
  getTaskList: (id: string) => TripSliceTaskList | undefined;
  getAllTaskLists: (tripId: string | undefined) => TripSliceTaskList[];
}
