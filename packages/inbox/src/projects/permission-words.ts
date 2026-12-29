// Each permission in everyday words (11.6), in the order the role editor lists them, grouped by
// what they are about.
import type { Permission } from "@pinpointjs/shared/account";

export const PERMISSION_GROUPS: { title: string; items: { permission: Permission; words: string }[] }[] = [
  {
    title: "Comments",
    items: [
      { permission: "view", words: "See the comments, their pictures and replies" },
      { permission: "comment", words: "Leave comments" },
      { permission: "reply", words: "Reply to comments" },
    ],
  },
  {
    title: "Fixing",
    items: [
      { permission: "claim", words: "Take a comment to work on, and let it go" },
      { permission: "release_any", words: "Act on anyone's comment, not only their own or one passed to them" },
      { permission: "fix", words: "Mark a comment fixed" },
      { permission: "answer", words: "Answer a question" },
      { permission: "wont_do", words: "Close a comment as won't do, with a reason" },
      { permission: "accept", words: "Accept a fix, or send it back: on their own comments, or anyone's with Act on anyone's comment" },
      { permission: "accept_own", words: "Accept a fix to their own comments, or send it back" },
      { permission: "pass_on", words: "Pass a comment on to someone else, with a note" },
      { permission: "report", words: "Report new versions of the app (for CI)" },
    ],
  },
  {
    title: "Managing",
    items: [
      { permission: "people", words: "Invite and remove people, and give roles" },
      { permission: "roles", words: "Make, change and delete roles" },
      { permission: "keys", words: "See and turn off anyone's agent keys" },
      { permission: "settings", words: "Change the project's settings" },
    ],
  },
];

const SHORT: Record<Permission, string> = {
  view: "see",
  comment: "comment",
  reply: "reply",
  claim: "take on",
  release_any: "let go of any",
  fix: "fix",
  answer: "answer",
  wont_do: "won't do",
  accept: "accept",
  accept_own: "accept own",
  pass_on: "pass on",
  report: "report versions",
  people: "people",
  roles: "roles",
  keys: "keys",
  settings: "settings",
};

// A permission as a short tag: "take on", "accept own".
export function shortWords(permission: Permission): string {
  return SHORT[permission];
}
