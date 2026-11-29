"use client";

import type { MemberSummary } from "@/lib/api";

type PersonSwitcherProps = {
  members: MemberSummary[];
  currentMemberId: string;
  pending?: boolean;
  onSwitch: (memberId: string) => void;
};

/** "Who am I?" switcher in the TopBar — demo family only; real accounts never see it. */
export function PersonSwitcher({ members, currentMemberId, pending = false, onSwitch }: PersonSwitcherProps) {
  const demoMembers = members.filter((m) => m.isDemo);
  if (demoMembers.length === 0 || !demoMembers.some((m) => m.id === currentMemberId)) return null;

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="who-am-i" className="text-nav-link text-body">
        I am
      </label>
      <select
        id="who-am-i"
        name="memberId"
        title="Switch which family member you are using Ninaivu as"
        value={currentMemberId}
        disabled={pending}
        onChange={(e) => onSwitch(e.target.value)}
        className="min-h-tap max-w-36 rounded-pill border border-hairline bg-surface-strong pl-4 pr-3 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
      >
        {demoMembers.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </div>
  );
}
