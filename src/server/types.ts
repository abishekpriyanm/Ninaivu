/**
 * The member a server call acts as. Every module function that touches family data takes an Actor
 * and scopes its queries by `familyId` (ARCHITECTURE.md §10). Routes get it from auth.requireMember().
 */
export type Actor = {
  memberId: string;
  familyId: string;
};

export type MemberRef = { id: string; name: string };
