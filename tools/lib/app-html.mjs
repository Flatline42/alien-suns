/**
 * Reading the author's web companion app (one HTML file) from our own tools and tests.
 * The app is not part of this repository; see docs/ROADMAP.md.
 */

/**
 * Read the two JSON objects passed to UI.start(...) at the end of the page.
 * The first holds the careers and the second the reference tables (skills, talents, gear, Break tables and so on).
 * @param {string} html  The whole page.
 * @returns {[object, object]}
 */
export function readStartArguments(html) {
  let i = html.lastIndexOf("UI.start(") + "UI.start(".length;
  const out = [];
  for ( let n = 0; n < 2; n++ ) {
    while ( html[i] !== "{" ) i++;
    let depth = 0, inString = false, j = i;
    for ( ; j < html.length; j++ ) {
      const c = html[j];
      if ( inString ) {
        if ( c === "\\" ) j++;
        else if ( c === '"' ) inString = false;
      } else if ( c === '"' ) inString = true;
      else if ( c === "{" ) depth++;
      else if ( c === "}" && --depth === 0 ) break;
    }
    out.push(JSON.parse(html.slice(i, j + 1)));
    i = j + 1;
  }
  return out;
}
