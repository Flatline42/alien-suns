/**
 * A "Report a bug" tool in the scene controls, for the development period only. It opens the issue tracker's
 * new-ticket page in a new tab (testers log in there first). Before a public release, delete this file, its import and
 * hook line in alien-suns.mjs, the `.bug-report` rule in the stylesheet and the "BugReport" language strings.
 */
const NEW_TICKET_URL = "https://tracker.southsouthwest.net/alien-suns/tracker/issues/new";

/** Add the tool to the Token controls (the group every player sees first). */
export function addBugReportTool(controls) {
  const group = controls.tokens;
  if ( !group ) return;
  group.tools.bugReport = {
    name: "bugReport",
    title: "ALIENSUN.BugReport.Title",
    icon: "fa-solid fa-bug bug-report",
    order: Object.keys(group.tools).length,
    button: true,
    onChange: () => window.open(NEW_TICKET_URL, "_blank", "noopener,noreferrer")
  };
}
