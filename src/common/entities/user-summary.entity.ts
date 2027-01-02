// Just enough of a user account for staff to tell accounts apart when linking
// one to an attendee: never superAdmin or pronouns.
export class UserSummaryEntity {
  id: number;
  email: string;
  name: string | null;
  username: string | null;
}
